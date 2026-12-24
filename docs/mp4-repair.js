// Lossless conversion of the specific iso5 fragments written by KomaFlow's
// mp4-muxer 5.2.2. Only metadata enters JS. Media stays in source Blob slices.
const MP4Repair=(()=>{
  const u32=(b,i)=>new DataView(b.buffer,b.byteOffset,b.length).getUint32(i);
  const name=(b,i)=>String.fromCharCode(...b.subarray(i,i+4));
  const ascii=s=>new TextEncoder().encode(s);
  function requireMP4(ok,reason='Invalid or incomplete MP4 structure.') {
    if (!ok) throw Error(reason);
  }
  function words(values) {
    const b=new Uint8Array(values.length*4), v=new DataView(b.buffer);
    for (let i=0;i<values.length;i++) {
      requireMP4(Number.isInteger(values[i]) && values[i]>=0 && values[i]<=0xffffffff,'MP4 table value out of range.');
      v.setUint32(4*i,values[i]);
    }
    return b;
  }
  const wide=n=>[Math.floor(n/4294967296),n>>>0];
  const box=(type,...parts)=>new Blob([words([8+parts.reduce((n,b)=>n+(b.size??b.length),0)]),ascii(type),...parts]);
  const table=(type,values,width=1)=>box(type,words([0,values.length/width]),words(values));
  function children(b,type) {
    const found=[];
    for (let i=8;i<b.length;) {
      const size=u32(b,i);
      requireMP4(size>=8 && i+size<=b.length);
      if (name(b,i+4)===type) found.push(b.subarray(i,i+size));
      i+=size;
    }
    return found;
  }
  function one(b,type) {
    const found=children(b,type);
    requireMP4(found.length===1,'Expected one '+type+' box in this KomaFlow MP4.');
    return found[0];
  }
  function track(trak) {
    const tkhd=one(trak,'tkhd'), mdia=one(trak,'mdia'), mdhd=one(mdia,'mdhd');
    const hdlr=one(mdia,'hdlr'), minf=one(mdia,'minf'), stbl=one(minf,'stbl'), stsd=one(stbl,'stsd');
    const video=name(hdlr,16)==='vide', scale=u32(mdhd,20);
    requireMP4(!tkhd[8] && !mdhd[8] && !children(trak,'edts').length && scale &&
      u32(stsd,12)===1 && name(stsd,20)===(video?'avc1':'mp4a') && !u32(one(stbl,'stsz'),16),
      'Expected a fragmented H.264 export with optional AAC. Other layouts are unsupported.');
    return {id:u32(tkhd,20),tkhd,mdhd,hdlr,mediaHeader:one(minf,video?'vmhd':'smhd'),
      dinf:one(minf,'dinf'),stsd,video,scale,ticks:0,sizes:[],times:[],keys:[],chunks:[],offsets:[]};
  }
  // Each legacy traf contains one contiguous run. Verify decode continuity
  // against tfdt instead of deriving timing from rounded frame rates.
  function readRun(traf,tracks,relative,offset) {
    const h=one(traf,'tfhd'), d=one(traf,'tfdt'), run=one(traf,'trun');
    const t=tracks.find(x=>x.id===u32(h,12)), flags=u32(run,8)&0xffffff;
    requireMP4(t && u32(h,8)===0x20038 && d[8]===1 && (flags&1) && !(flags&~0xf05),
      'Unsupported fragment layout. Choose an original KomaFlow Fast Export MP4.');
    requireMP4(u32(d,12)*4294967296+u32(d,16)===t.ticks,
      'Discontinuous track timestamps. Repair stopped to protect synchronisation.');
    const count=u32(run,12);
    requireMP4(count>0 && count<=65536 && t.sizes.length+count<=2000000 && u32(run,16)===relative,
      'Missing, oversized or out-of-order media run.');
    t.offsets.push(offset);
    if (t.chunks.at(-2)!==count) t.chunks.push(t.offsets.length,count,1);
    let pos=20,bytes=0;
    function take() {const n=u32(run,pos);pos+=4;return n;}
    const first=flags&4?take():null;
    for (let i=0;i<count;i++) {
      const delta=flags&256?take():u32(h,16);
      const size=flags&512?take():u32(h,20);
      const sample=flags&1024?take():i===0 && first!=null?first:u32(h,24);
      requireMP4(delta && size && (!(flags&2048) || take()===0),
        'Unsupported sample timing or empty sample. No output created.');
      t.sizes.push(size);
      if (t.video && !(sample&0x10000)) t.keys.push(t.sizes.length);
      if (t.times.at(-1)===delta) t.times[t.times.length-2]++;
      else t.times.push(1,delta);
      bytes+=size;
      t.ticks+=delta;
    }
    requireMP4(pos===run.length);
    return bytes;
  }
  function writeDuration(header,at,n) {
    requireMP4(n>0 && n<=0xffffffff,'Invalid or unsupported MP4 duration.');
    new DataView(header.buffer,header.byteOffset,header.length).setUint32(at,n);
  }
  function movie(mvhd,tracks,base,use64) {
    const scale=u32(mvhd,20);
    let longest=0;
    const traks=tracks.map(t=>{
      const duration=Math.round(t.ticks*scale/t.scale);
      requireMP4(!t.video || t.keys[0]===1,'Video has no starting keyframe.');
      writeDuration(t.tkhd,28,duration);
      writeDuration(t.mdhd,24,t.ticks);
      longest=Math.max(longest,duration);
      const offsets=t.offsets.map(n=>n+base);
      const stbl=box('stbl',t.stsd,table('stts',t.times,2),
        ...(t.video?[table('stss',t.keys)]:[]),table('stsc',t.chunks,3),
        box('stsz',words([0,0,t.sizes.length]),words(t.sizes)),
        use64?table('co64',offsets.flatMap(wide),2):table('stco',offsets));
      return box('trak',t.tkhd,box('mdia',t.mdhd,t.hdlr,box('minf',t.mediaHeader,t.dinf,stbl)));
    });
    writeDuration(mvhd,24,longest);
    return box('moov',mvhd,...traks);
  }
  async function repair(file,signal,progress) {
    let pos=0;
    async function read(type,media=false) {
      signal.throwIfAborted();
      const start=pos, head=new Uint8Array(await file.slice(start,start+8).arrayBuffer());
      requireMP4(head.length===8 && name(head,4)===type,'Missing '+type+'. Select a complete original KomaFlow MP4.');
      const size=u32(head,0);
      pos+=size;
      requireMP4(size>=8 && pos<=file.size && (media || size<=8388608),'Truncated file or unsupported MP4 box size.');
      if (media) return file.slice(start+8,pos);
      return new Uint8Array(await file.slice(start,pos).arrayBuffer());
    }
    const brand=await read('ftyp');
    requireMP4(name(brand,8)==='iso5',name(brand,8)==='isom'?
      'This is not an older fragmented KomaFlow export. Check the original file.':
      'Unsupported MP4 brand. Choose a KomaFlow Fast Export MP4.');
    const header=await read('moov'),mvhd=one(header,'mvhd');
    one(header,'mvex');
    const tracks=children(header,'trak').map(track);
    requireMP4(!mvhd[8] && tracks.filter(t=>t.video).length===1 && tracks.length<=2);
    const media=[];
    let bytes=0;
    do {
      const fragment=await read('moof');
      requireMP4(u32(one(fragment,'mfhd'),12)===media.length+1,'Missing or reordered movie fragment.');
      const data=await read('mdat',true);
      let used=0;
      for (const run of children(fragment,'traf')) {
        used+=readRun(run,tracks,fragment.length+8+used,bytes+used);
      }
      requireMP4(used && used===data.size,'Fragment sizes do not match the media payload.');
      media.push(data);
      bytes+=used;
      progress(pos/file.size);
      if (!(media.length%32)) await new Promise(resolve=>setTimeout(resolve,0));
    } while (name(new Uint8Array(await file.slice(pos,pos+8).arrayBuffer()),4)==='moof');
    const index=await read('mfra');
    requireMP4(pos===file.size && u32(one(index,'mfro'),12)===index.length,'Missing or incomplete final MP4 index.');
    signal.throwIfAborted();
    const ftyp=box('ftyp',ascii('isom'),words([512]),ascii('isomavc1mp41'));
    const large=bytes+8>0xffffffff;
    const mdat=large?[words([1]),ascii('mdat'),words(wide(bytes+16))]:[words([bytes+8]),ascii('mdat')];
    const prefix=ftyp.size+(large?16:8);
    let size=movie(mvhd,tracks,0,large).size;
    const use64=large || prefix+size+bytes>0xffffffff;
    if (use64 && !large) size=movie(mvhd,tracks,0,true).size;
    const moov=movie(mvhd,tracks,prefix+size,use64);
    const fileOut=new Blob([ftyp,moov,...mdat,...media],{type:'video/mp4'});
    requireMP4(fileOut.size===prefix+size+bytes);
    return {fileOut,seconds:u32(mvhd,24)/u32(mvhd,20),tracks:tracks.length};
  }
  return {repair};
})();
