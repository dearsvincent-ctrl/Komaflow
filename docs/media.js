// Native blobs keep binary data outside JSON and the editor's JS heap.
const MediaStore=(()=>{
  const blobs=new Map();
  function link(blob) {
    const url=URL.createObjectURL(blob);
    blobs.set(url,blob);
    return url;
  }
  function releaseExcept(sources) {
    for (const url of blobs.keys()) if (!sources.has(url)) {
      URL.revokeObjectURL(url);
      blobs.delete(url);
    }
  }
  function visit(item,fn) {
    if (typeof item==='string') fn(item);
    else if (item && typeof item==='object') for (const value of Object.values(item)) visit(value,fn);
  }
  function small(project) {
    let cost=0;
    visit(project,s=>{cost+=blobs.has(s)?Infinity:s.length;});
    return cost<24*1024*1024;
  }
  function timeline(project) {
    // Leave panel IDs, filenames, library paths and all cue references intact.
    const body=JSON.stringify({...project,timelineOnly:1},(_,s)=>
      typeof s==='string' && (blobs.has(s)||/^data:[^,]*,/i.test(s))?null:s);
    return new Blob([body],{type:'application/json'});
  }
  return {get:s=>blobs.get(s),link,releaseExcept,visit,small,timeline};
})();

// Keep undo records as compact metadata, sharing immutable media and source manifests.
function editHistory() {
  let current,back=[],forward=[],cost=0;
  const encode=project=>{
    const media=[];
    const body=JSON.stringify(project,(k,v)=>{
      if (typeof v==='string' && v.startsWith('\0')) return '\0!'+v;
      if (k==='sourceManifest' || typeof v==='string' && (v.startsWith('data:') || MediaStore.get(v)))
        return '\0'+(media.push(v)-1);
      return v;
    });
    return {body,media};
  };
  const decode=s=>JSON.parse(s.body,(_,v)=>typeof v==='string' && v.startsWith('\0')
    ?v[1]==='!'?v.slice(2):s.media[+v.slice(1)]:v);
  function controls() {
    document.querySelectorAll('[data-undo]').forEach(b=>b.disabled=!back.length);
    document.querySelectorAll('[data-redo]').forEach(b=>b.disabled=!forward.length);
  }
  function capture(project,reset=false) {
    const next=encode(project);
    if (reset) {back=[];forward=[];cost=0;}
    else if (current) {
      if (next.body===current.body && next.media.every((v,i)=>v===current.media[i])) return false;
      back.push(current);
      forward=[];
      cost+=current.body.length;
      while (back.length>1 && (cost>6000000 || back.length>32)) cost-=back.shift().body.length;
    }
    current=next;
    controls();
    return true;
  }
  function move(redo) {
    const next=(redo?forward:back).pop();
    if (!next) return;
    (redo?back:forward).push(current);
    cost+=redo?current.body.length:-next.body.length;
    current=next;
    controls();
    return decode(current);
  }
  function collect() {
    const live=new Set();
    for (const s of [current,...back,...forward]) if (s)
      MediaStore.visit(s.media,v=>{if (MediaStore.get(v)) live.add(v);});
    MediaStore.releaseExcept(live);
  }
  return {capture,move,collect};
}
