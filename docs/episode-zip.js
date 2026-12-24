// Read ordinary single-disk ZIPs locally. Nothing is extracted to disk.
async function readEpisodeZip(file) {
  // Read the tail, directory and local headers by range. Stored files remain slices.
  async function range(start,length) {
    const bytes=new Uint8Array(await file.slice(start,start+length).arrayBuffer());
    const view=new DataView(bytes.buffer);
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    const u64=i=>{
      const n=Number(view.getBigUint64(i,true));
      if (!Number.isSafeInteger(n)) throw Error('Invalid ZIP64 size.');
      return n;
    };
    return {bytes,u16,u32,u64};
  }
  const tail=Math.max(0,file.size-65633);
  let {bytes,u16,u32,u64}=await range(tail,file.size);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const check = condition => {
    if (!condition) throw Error('Invalid or damaged ZIP. Rebuild the package and try again.');
  };
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end+20) !== bytes.length)) end--;
  check(end >= min);
  let count=u16(end+10),directory=u32(end+16),length=u32(end+12);
  check(!u32(end+4) && u16(end+8)===count);
  if (end>=20 && u32(end-20)===0x07064b50) {
    check(!u32(end-16) && u32(end-4)===1);
    end=u64(end-12)-tail;
    check(end>=0 && u32(end)===0x06064b50 && !u32(end+16) && !u32(end+20));
    count=u64(end+32);
    check(count===u64(end+24));
    length=u64(end+40);
    directory=u64(end+48);
  }
  check(directory+length===tail+end && count<=100000 && length<=32*1024*1024);
  ({bytes,u16,u32,u64}=await range(directory,length));
  end=length;
  let cursor=0;
  let total = 0;
  const entries = [];
  const seen = new Set();
  for (let i=0; i<count; i++) {
    check(cursor+46 <= end && u32(cursor) === 0x02014b50);
    const flags = u16(cursor+8), method = u16(cursor+10);
    let crc = u32(cursor+16), compressed = u32(cursor+20), size = u32(cursor+24);
    let local = u32(cursor+42), length = u16(cursor+28);
    const name = decoder.decode(bytes.subarray(cursor+46,cursor+46+length));
    if ([size,compressed,local].includes(0xffffffff)) {
      let j=cursor+46+length,last=j+u16(cursor+30);
      while (j+4<=last && u16(j)!==1) j+=4+u16(j+2);
      check(j+4<=last);
      const stop=j+4+u16(j+2);
      j+=4;
      if (size===0xffffffff) {size=u64(j);j+=8;}
      if (compressed===0xffffffff) {compressed=u64(j);j+=8;}
      if (local===0xffffffff) {local=u64(j);j+=8;}
      check(j<=stop && stop<=last);
    }
    cursor += 46 + length + u16(cursor+30) + u16(cursor+32);
    check(cursor <= end);
    if (flags & 1 || ![0,8].includes(method)) throw Error('Use an unencrypted ZIP with Store or Deflate compression.');
    const path = name.replaceAll('\\','/').replace(/^(\.\/)+/,'').normalize();
    if (/^(\/|[a-z]:)|[\x00-\x1f]/i.test(path) || path.split('/').includes('..'))
      throw Error('Unsafe ZIP path. Use relative paths inside the episode folder.');
    if (path.endsWith('/') || /(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(path)) continue;
    if (seen.has(path.toLowerCase())) throw Error('Duplicate ZIP path: '+path);
    seen.add(path.toLowerCase());
    total += size;
    check(local+30<=directory);
    const header=await range(local,30);
    check(header.u32(0)===0x04034b50 && header.u16(8)===method);
    const start=local+30+header.u16(26)+header.u16(28);
    check(start+compressed <= directory && (method || size === compressed));
    entries.push({path,method,crc,size,start,compressed});
  }
  check(cursor === end);
  const manifests = entries.filter(e=>/(^|\/)episode\.json$/i.test(e.path));
  if (manifests.length !== 1) throw Error('Include exactly one episode.json in the ZIP.');
  const manifest = manifests[0];
  const folder = manifest.path.slice(0,manifest.path.lastIndexOf('/')+1);
  const ranges=entries.slice().sort((a,b)=>a.start-b.start);
  let previous=0,expanded=0;
  for (const e of ranges) {
    check(e.start>=previous);
    previous=e.start+e.compressed;
    expanded+=Math.max(0,e.size-e.compressed);
  }
  if (expanded>256*1024*1024 && total>file.size*8 &&
      !confirm('Highly compressed archive expands to '+Math.ceil(total/1048576)+' MiB. Only continue for trusted files.')) throw Error('Unpacking cancelled.');
  async function unpack({start,compressed,method,size,crc}) {
    let result=file.slice(start,start+compressed);
    if (method===8) {
      if (!window.DecompressionStream) throw Error('Use current Chrome or a stored ZIP.');
      let n=0;
      const stream=result.stream().pipeThrough(new DecompressionStream('deflate-raw'))
        .pipeThrough(new TransformStream({transform(chunk,controller){
          n+=chunk.length;
          check(n<=size);
          controller.enqueue(chunk);
        }}));
      result=await new Response(stream).blob();
    }
    check(result.size===size && (~await zipAssets.checksum(result)>>>0)===crc);
    return result;
  }
  if (manifest.size>32*1024*1024) throw Error('episode.json exceeds 32 MiB. Store media separately.');
  const text=decoder.decode(await (await unpack(manifest)).arrayBuffer());
  const types = {mp4:'video/mp4',webm:'video/webm',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',
    avif:'image/avif',gif:'image/gif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',
    opus:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac',flac:'audio/flac',vtt:'text/vtt',srt:'text/plain'};
  const paths = new Set();
  const files = [];
  for (const entry of entries) {
    if (entry === manifest) continue;
    const path = entry.path.startsWith(folder) ? entry.path.slice(folder.length) : entry.path;
    if (paths.has(path.toLowerCase())) throw Error('Ambiguous package path: '+path);
    paths.add(path.toLowerCase());
    const ext = path.split('.').pop().toLowerCase();
    const type = Object.hasOwn(types,ext) ? types[ext] : 'application/octet-stream';
    files.push({path,file:new File([await unpack(entry)],path,{type})});
  }
  return {text,files,total};
}

// Write a portable, uncompressed ZIP. Keep each binary asset once and preserve the
// original panel reference separately from its archive path for exact restoration.
async function episodeBackup(project,signal=new AbortController().signal,progress=()=>{},sink=null) {
  if (!project.panels.length && !project.komaflowSequences) throw Error('Add a panel before exporting an episode.');
  const encoder=new TextEncoder();
  const entries=new Map();
  function add(path,src) {
    const id=path.normalize().toLowerCase();
    if (!path || /^(\/|[a-z]:)|[\\\x00-\x1f]/i.test(path) || path.split('/').includes('..') ||
        path.endsWith('/') || /(^|\/)episode\.json$/i.test(path) && id!=='episode.json' ||
        encoder.encode(path).length>65535 || entries.has(id)) throw Error('Invalid or duplicate backup path: '+path);
    entries.set(id,{path,src});
  }
  const {packageFiles=[],panels,unassigned=[],...meta}=project;
  for (const file of packageFiles) add(file.path,file.data);
  const images=new Map();
  function portable(p) {
    const native=MediaStore.get(p.image);
    if (!p.image || !native && !/^data:image\/(png|jpeg|webp|gif|avif)[;,]/i.test(p.image)) return p;
    if (!images.has(p.image)) {
      const ext=native?native.type.split('/')[1]:p.image.slice(0,32).split(/[;,]/)[0].split('/')[1];
      let n=images.size+1, path;
      do { path='artwork/image-'+n++ +'.'+ext; } while (entries.has(path.toLowerCase()));
      add(path,p.image);
      images.set(p.image,path);
    }
    const {assetPath,...rest}=p;
    return {...rest,image:images.get(p.image),backupAssetPath:assetPath};
  }
  const data={...meta,schemaVersion:'1.1',komaflowBackup:1,panels:panels.map(portable),
    unassigned:unassigned.map(portable)};
  // Source manifests can contain a second embedded copy of the media.
  const references=new Map([...entries.values()].map(e=>[e.src,e.path]));
  const marker='\0media/';
  const typeOf=src=>MediaStore.get(src)?.type || (MediaStore.get(src)?'application/octet-stream':src.slice(5,src.indexOf(';')));
  data.backupFiles=packageFiles.map(({data,...rest})=>({fields:rest,typeHint:typeOf(data)}));
  // Embedded originals can survive in a manifest even after replacing a panel.
  MediaStore.visit(data,v=>{
    if (references.has(v) || !(MediaStore.get(v) || /^data:[\w.+/-]+;base64,/.test(v))) return;
    let n=entries.size,path;
    do { path='metadata/original-'+(n++)+'.bin'; } while (entries.has(path));
    add(path,v);
    references.set(v,path);
    data.backupFiles.push({original:path,typeHint:typeOf(v)});
  });
  data.backupRefs=true;
  const metadata=encoder.encode(JSON.stringify(data,(_,v)=>{
    if (typeof v!=='string') return v;
    if (v.startsWith('\0')) return '\0!'+v;
    if (references.has(v)) return marker+references.get(v);
    if (MediaStore.get(v)) throw Error('Unlinked media in metadata.');
    return v;
  }));
  if (metadata.length>32*1024*1024) throw Error('Metadata exceeds 32 MiB. Check embedded media.');
  add('episode.json',metadata);
  const local=[],directory=[];
  let offset=0,dirSize=0;
  const max=0xffffffff;
  if (entries.size>100000) throw Error('Too many ZIP entries.');
  const write=async blob=>{signal.throwIfAborted(); if (sink) await sink(blob); else local.push(blob);};
  function extra(numbers) {
    if (!numbers.length) return new Uint8Array();
    const d=new DataView(new ArrayBuffer(4+numbers.length*8));
    d.setUint16(0,1,true);
    d.setUint16(2,numbers.length*8,true);
    numbers.forEach((n,i)=>d.setBigUint64(4+8*i,BigInt(n),true));
    return d;
  }
  await zipAssets.prepare(entries,signal,progress,async ({path,blob,crc})=>{
    const sizes=blob.size>=max?[blob.size,blob.size]:[];
    const lh=extra(sizes),cd=extra(offset>=max?[...sizes,offset]:sizes);
    const name=encoder.encode(path);
    const head=new Uint8Array(30),dir=new Uint8Array(46);
    const h=new DataView(head.buffer),d=new DataView(dir.buffer);
    h.setUint32(0,0x04034b50,true);
    h.setUint16(4,cd.byteLength?45:20,true);
    h.setUint16(6,0x800,true);
    h.setUint16(12,33,true);
    h.setUint32(14,~crc,true);
    h.setUint32(18,Math.min(blob.size,max),true);
    h.setUint32(22,Math.min(blob.size,max),true);
    h.setUint16(26,name.length,true);
    d.setUint32(0,0x02014b50,true);
    d.setUint16(4,20,true);
    dir.set(head.subarray(4),6);
    h.setUint16(28,lh.byteLength,true);
    d.setUint16(30,cd.byteLength,true);
    d.setUint32(42,Math.min(offset,max),true);
    await write(new Blob([head,name,lh,blob]));
    directory.push(dir,name,cd);
    offset+=30+name.length+lh.byteLength+blob.size;
    dirSize+=46+name.length+cd.byteLength;
  });
  if (dirSize>32*1024*1024) throw Error('ZIP directory too large.');
  if (offset>=max || entries.size>=65535) {
    const z=new DataView(new ArrayBuffer(76));
    z.setUint32(0,0x06064b50,true);
    z.setUint32(4,44,true);
    z.setUint16(12,45,true);
    z.setUint16(14,45,true);
    for (const [i,n] of [[24,entries.size],[32,entries.size],[40,dirSize],[48,offset],[64,offset+dirSize]])
      z.setBigUint64(i,BigInt(n),true);
    z.setUint32(56,0x07064b50,true);
    z.setUint32(72,1,true);
    directory.push(z);
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,Math.min(entries.size,65535),true);
  end.setUint16(10,Math.min(entries.size,65535),true);
  end.setUint32(12,dirSize,true);
  end.setUint32(16,Math.min(offset,max),true);
  await write(new Blob([...directory,end]));
  if (!sink) return new Blob(local,{type:'application/zip'});
}

function unpackBackup(data,images,extras) {
  const paths=new Map(images.map(im=>[im.assetPath,im.image]));
  function restore(panel) {
    if (!panel.image || panel.image.startsWith('data:image/')) return panel;
    const {backupAssetPath,...rest}=panel;
    const image=paths.get(panel.image);
    if (!image) throw Error('Backup artwork is missing: '+panel.image);
    return {...rest,image,assetPath:backupAssetPath};
  }
  const {komaflowBackup,backupFiles,backupRefs,...meta}=data;
  if (backupRefs===true) {
    for (const f of extras) paths.set(f.path,f.data);
    function resolve(obj) {
      for (const [k,v] of Object.entries(obj)) {
        if (typeof v==='string' && v.startsWith('\0media/')) {
          if (!paths.has(v.slice(7))) throw Error('Missing referenced media.');
          obj[k]=paths.get(v.slice(7));
        } else if (typeof v==='string' && v.startsWith('\0!')) obj[k]=v.slice(2);
        else if (v && typeof v==='object') resolve(v);
      }
    }
    resolve(meta);
    resolve(backupFiles);
    extras=backupFiles.filter(f=>!f.original).map(({fields:f})=>{
      if (!paths.has(f.path)) throw Error('Missing asset '+f.path);
      return {...f,data:paths.get(f.path)};
    });
  }
  return {...meta,panels:data.panels.map(restore),unassigned:data.unassigned.map(restore),packageFiles:extras};
}

// Build the entire append separately. Only incoming panels and audio may be
// rewritten. Existing panels may still be referenced by the order undo stack.
async function appendEpisode(current,incoming,studio,pathKey) {
  if (!incoming.panels.length) throw Error('There are no panels to append.');
  const offset=studio.length();
  const existing=new Set(current.panels.map(p=>String(p.id)));
  if (existing.size!==current.panels.length)
    throw Error('The current episode has duplicate panel IDs. Resolve them before appending.');
  function reserve(used,id) {
    let result=id, suffix=2;
    while (used.has(String(result))) result=id+'-'+suffix++;
    used.add(String(result));
    return result;
  }

  // An explicit anchor must identify one incoming panel before any IDs change.
  if (incoming.audio) incoming={...incoming,audio:structuredClone(incoming.audio)};
  studio.validate(incoming);
  const panelIDs=new Map();
  const files=current.packageFiles || [];
  const occupied=new Set();
  const mark=path=>{ if (path) occupied.add(pathKey(path).split('/')[0]); };
  for (const f of files) mark(f.path);
  for (const c of current.audio?.clips || []) mark(c.file);
  function forEachCue(panel,visit) {
    for (const cues of [panel.narration,panel.audioCues]) {
      if (!Array.isArray(cues)) continue;
      for (const cue of cues) {
        for (const field of ['file','audioFile']) {
          if (typeof cue?.[field]==='string' && cue[field]) visit(cue,field);
        }
      }
    }
  }
  for (const panel of [...current.panels,...(current.unassigned||[])]) {
    mark(panel.assetPath);
    forEachCue(panel,(cue,field)=>mark(cue[field]));
  }
  let serial=1;
  while (occupied.has('append-'+serial)) serial++;
  const folder='append-'+serial+'/';
  const prefix=path=>folder+path.replaceAll('\\','/').replace(/^(\.\/)+/,'');
  const extras=(incoming.packageFiles||[]).map(f=>({...f,path:prefix(f.path)}));
  const panels=incoming.panels.map((p,i)=>{
    if (!['string','number'].includes(typeof p.id)) throw Error('Invalid incoming panel ID.');
    const id=reserve(existing,p.id);
    panelIDs.set(p.id,id);
    return {...p,id,order:current.panels.length+i+1};
  });
  const unassigned=incoming.unassigned || [];
  for (const p of [...panels,...unassigned]) {
    if (p.assetPath) p.assetPath=prefix(p.assetPath);
    if (p.video) p.video={...p.video,file:prefix(p.video.file)};
    // Normalized panels still share cue arrays with their original source manifest.
    for (const field of ['narration','audioCues']) {
      if (Array.isArray(p[field])) p[field]=structuredClone(p[field]);
    }
    forEachCue(p,(cue,field)=>{ cue[field]=prefix(cue[field]); });
  }

  const next={...current,panels:[...current.panels,...panels],
    packageFiles:[...files,...extras],unassigned:[...(current.unassigned||[]),...unassigned],
    appendedEpisodes:[...(current.appendedEpisodes||[]),{
      folder, startSec:offset, panelIds:panels.map(p=>p.id),
      sourceManifest:incoming.sourceManifest ?? null,
      title:incoming.title,episodeId:incoming.episodeId,subtitles:incoming.subtitles
    }]};

  // Legacy cues use the newly allocated IDs. Explicit layouts still refer to
  // source IDs, so remap those before combining the two sets of tracks.
  const source={panels,packageFiles:extras};
  if (incoming.audio) {
    source.audio=incoming.audio;
    for (const clip of source.audio.clips) {
      clip.file=prefix(clip.file);
      if (clip.panelId!=null) clip.panelId=panelIDs.get(clip.panelId);
      else clip.startSec=EpisodeTime.add(offset,clip.startSec);
    }
  } else await studio.importCues(source);
  if (source.audio) {
    const original=current.audio;
    const tracks=original?.tracks || [], clips=original?.clips || [];
    const ids=new Set([...tracks,...clips].map(item=>item.id));
    const names=new Set(tracks.map(t=>t.name));
    const remap=new Map();
    const localSolo=source.audio.tracks.some(t=>t.solo);
    const added=source.audio.tracks.map(t=>{
      const id=reserve(ids,t.id);
      remap.set(t.id,id);
      const result={...t,id,name:reserve(names,t.name)};
      // An incoming solo switch must never silence the original episode.
      if (original && localSolo) {
        result.mute=!!t.mute || !t.solo;
        result.solo=false;
      }
      return result;
    });
    const addedClips=source.audio.clips.map(c=>({...c,id:reserve(ids,c.id),trackId:remap.get(c.trackId)}));
    next.audio={...(original || source.audio),tracks:[...tracks,...added],clips:[...clips,...addedClips]};
    next.schemaVersion='1.1';
  }
  return next;
}

// Each part carries a set ID and sequence number independent of Android filenames.
// Only the final part has the end flag. The concatenated payload is a normal ZIP.
function partWriter(savePart,signal,limit=32*1024*1024) {
  const id=crypto.getRandomValues(new Uint8Array(16));
  const short=Array.from(id.slice(0,5),x=>x.toString(16).padStart(2,'0')).join('');
  let chunks=[],size=0,index=0;
  async function flush(last) {
    signal.throwIfAborted();
    const header=new Uint8Array(25);
    header.set([75,70,80,49,...id]);
    new DataView(header.buffer).setUint32(20,++index,true);
    header[24]=+last;
    await savePart(new Blob([header,...chunks]),'KomaFlow-'+short+'-'+index+'.kfpart',index,last);
    chunks=[];
    size=0;
  }
  async function write(blob) {
    let pos=0;
    while (pos<blob.size) {
      if (size===limit) await flush(false);
      const n=Math.min(limit-size,blob.size-pos);
      chunks.push(blob.slice(pos,pos+n));
      size+=n;
      pos+=n;
    }
  }
  return {write,finish:()=>flush(true)};
}

async function joinParts(files) {
  const parts=new Map();
  let id,last;
  for (const file of files) {
    const h=new Uint8Array(await file.slice(0,25).arrayBuffer());
    const key=h.slice(4,20).join('.');
    if (h.length!==25 || h.slice(0,4).join('.')!=='75.70.80.49' || (id && id!==key))
      throw Error('Select parts from a single KomaFlow backup.');
    id=key;
    const index=new DataView(h.buffer).getUint32(20,true);
    if (!index || index>files.length || parts.has(index) || h[24]>1 || h[24] && last)
      throw Error('Missing or duplicate backup part. Select every part once.');
    parts.set(index,file.slice(25));
    if (h[24]) last=index;
  }
  if (last!==files.length) throw Error('Incomplete backup. Include the final part.');
  return new Blob(Array.from({length:last},(_,i)=>parts.get(i+1)));
}
