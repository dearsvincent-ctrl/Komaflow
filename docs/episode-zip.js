// Read ordinary single-disk ZIPs locally. Nothing is extracted to disk.
async function readEpisodeZip(file) {
  const limit = 64 * 1024 * 1024;
  if (file.size > limit) throw Error('ZIP exceeds the 64 MiB mobile limit.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = i => view.getUint16(i, true);
  const u32 = i => view.getUint32(i, true);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const check = condition => {
    if (!condition) throw Error('Invalid or damaged ZIP. Rebuild the package and try again.');
  };
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end+20) !== bytes.length)) end--;
  check(end >= min);
  const count = u16(end+10);
  let cursor = u32(end+16);
  const directory = cursor;
  if (count > 512 || u32(end+4) || u16(end+8) !== count || directory === 0xffffffff)
    throw Error('Use a single standard ZIP with up to 512 entries, without ZIP64.');
  check(directory + u32(end+12) === end);
  let total = 0;
  const entries = [];
  const seen = new Set();
  for (let i=0; i<count; i++) {
    check(cursor+46 <= end && u32(cursor) === 0x02014b50);
    const flags = u16(cursor+8), method = u16(cursor+10);
    const crc = u32(cursor+16), compressed = u32(cursor+20), size = u32(cursor+24);
    const local = u32(cursor+42), length = u16(cursor+28);
    const name = decoder.decode(bytes.subarray(cursor+46,cursor+46+length));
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
    if (total > limit) throw Error('Unpacked episode exceeds 64 MiB. Reduce the size of your assets.');
    check(local+30 <= directory && u32(local) === 0x04034b50 && u16(local+8) === method);
    const start = local+30+u16(local+26)+u16(local+28);
    check(start+compressed <= directory && (method || size === compressed));
    entries.push({path,method,crc,size,start,compressed});
  }
  check(cursor === end);
  const manifests = entries.filter(e=>/(^|\/)episode\.json$/i.test(e.path));
  if (manifests.length !== 1) throw Error('Include exactly one episode.json in the ZIP.');
  const manifest = manifests[0];
  const folder = manifest.path.slice(0,manifest.path.lastIndexOf('/')+1);
  const table = Uint32Array.from({length:256},(_,n)=>{
    for (let i=0;i<8;i++) n = (n>>>1) ^ ((n&1) ? 0xedb88320 : 0);
    return n;
  });
  async function unpack(entry) {
    const {start,compressed,method,size,crc} = entry;
    let result = bytes.subarray(start,start+compressed);
    if (method === 8) {
      if (!window.DecompressionStream) throw Error('Use current Chrome or make a ZIP without compression.');
      const stream = new Blob([result]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      result = new Uint8Array(size);
      let offset = 0;
      try {
        while (true) {
          const {done,value} = await reader.read();
          if (done) break;
          check(offset+value.length <= size);
          result.set(value,offset);
          offset += value.length;
        }
        check(offset === size);
      } finally { await reader.cancel().catch(()=>{}); }
    }
    let sum = 0xffffffff;
    for (const byte of result) sum = (sum>>>8) ^ table[(sum^byte)&255];
    check(((~sum)>>>0) === crc);
    return result;
  }
  const text = decoder.decode(await unpack(manifest));
  const types = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',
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
  return {text,files};
}

// Write a portable, uncompressed ZIP. Keep each binary asset once and preserve the
// original panel reference separately from its archive path for exact restoration.
async function episodeBackup(project) {
  if (!project.panels.length) throw Error('Add a panel before exporting an episode.');
  const encoder=new TextEncoder();
  const entries=new Map();
  function add(path,blob) {
    const id=path.normalize().toLowerCase();
    if (!path || /^(\/|[a-z]:)|[\\\x00-\x1f]/i.test(path) || path.split('/').includes('..') ||
        path.endsWith('/') || /(^|\/)episode\.json$/i.test(path) && id!=='episode.json' ||
        encoder.encode(path).length>65535 || entries.has(id)) throw Error('Invalid or duplicate backup path: '+path);
    entries.set(id,{path,blob});
  }
  function fromURL(src) {
    const comma=src.indexOf(','),header=src.slice(0,comma),body=src.slice(comma+1);
    if (!header.endsWith(';base64')) return new Blob([decodeURIComponent(body)]);
    const raw=atob(body);
    const bytes=new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    return new Blob([bytes]);
  }
  const {packageFiles=[],panels,unassigned=[],...meta}=project;
  for (const file of packageFiles) add(file.path,fromURL(file.data));
  const images=new Map();
  function portable(p) {
    if (!p.image || !/^data:image\/(png|jpeg|webp|gif|avif)[;,]/i.test(p.image)) return p;
    if (!images.has(p.image)) {
      const ext=p.image.split(/[;,]/)[0].split('/')[1];
      let n=images.size+1, path;
      do { path='artwork/image-'+n++ +'.'+ext; } while (entries.has(path.toLowerCase()));
      add(path,fromURL(p.image));
      images.set(p.image,path);
    }
    const {assetPath,...rest}=p;
    return {...rest,image:images.get(p.image),backupAssetPath:assetPath};
  }
  const data={...meta,schemaVersion:'1.1',komaflowBackup:1,panels:panels.map(portable),
    unassigned:unassigned.map(portable)};
  add('episode.json',new Blob([JSON.stringify(data)]));
  const local=[],directory=[];
  let offset=0,dirSize=0;
  if (entries.size>512) throw Error('ZIP exceeds 512 entries. Download JSON instead.');
  const table=Uint32Array.from({length:256},(_,n)=>{
    for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  for (const {path,blob} of entries.values()) {
    const name=encoder.encode(path);
    const head=new Uint8Array(30),dir=new Uint8Array(46);
    const h=new DataView(head.buffer),d=new DataView(dir.buffer);
    let crc=0xffffffff;
    for (const byte of new Uint8Array(await blob.arrayBuffer())) crc=(crc>>>8)^table[(crc^byte)&255];
    h.setUint32(0,0x04034b50,true);
    h.setUint16(4,20,true);
    h.setUint16(6,0x800,true);
    h.setUint16(12,33,true);
    h.setUint32(14,~crc,true);
    h.setUint32(18,blob.size,true);
    h.setUint32(22,blob.size,true);
    h.setUint16(26,name.length,true);
    d.setUint32(0,0x02014b50,true);
    d.setUint16(4,20,true);
    dir.set(head.subarray(4),6);
    d.setUint32(42,offset,true);
    local.push(head,name,blob);
    directory.push(dir,name);
    offset+=30+name.length+blob.size;
    dirSize+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,entries.size,true);
  end.setUint16(10,entries.size,true);
  end.setUint32(12,dirSize,true);
  end.setUint32(16,offset,true);
  const blob=new Blob([...local,...directory,end],{type:'application/zip'});
  if (blob.size>64*1024*1024) throw Error('ZIP exceeds the 64 MiB import limit. Download JSON instead.');
  return blob;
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
  const {komaflowBackup,...meta}=data;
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
      else clip.startSec+=offset;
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
