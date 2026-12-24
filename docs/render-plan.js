// Session-only compressed video cache. Each entry begins on a requested keyframe.
// Never persist the user's artwork or mix in the video cache.
const RenderPlan=(()=>{
  let owner,format,bytes=0;
  const groups=new Map();
  const low=(navigator.deviceMemory||4)<=4 || (navigator.hardwareConcurrency||2)<4;
  const limit=(low?24:64)*1024*1024;
  function clear() {
    owner=null;
    bytes=0;
    groups.clear();
  }
  function drop(i){
    if (groups.has(i)) bytes-=groups.get(i).size;
    groups.delete(i);
  }
  function create(project,video,total,{locate,starts},captionLines,features={}) {
    const fps=video.framerate, span=fps*2;
    const key=JSON.stringify(video);
    const identity=project[Production.cacheOwner]||project;
    if (owner!==identity || format!==key) clear();
    owner=identity;
    format=key;
    const visuals=[];
    for (const p of project.panels) {
      const camera=p.camera||{}, fx=p.fx;
      const moving=['zoom','x','y'].some(k=>camera.start?.[k]!==camera.end?.[k]) ||
        !!(fx?.shake || fx==='shake' || fx?.flash || fx==='flash');
      // GIF and SVG may have their own time base. Never reuse their output.
      const stable=!p[Production.dynamic] && !p.video && /^data:image\/(png|jpeg|webp);base64,/i.test(p.image);
      visuals.push({moving,stable,image:p.image,settings:JSON.stringify([
        p.durationSec,camera,p.fit,p.bubbles,p.fx,p.transition,p.dialogue,p.audioCues
      ])});
    }
    const pending=new Map();
    function plan(first) {
      const end=Math.min(total,first+span);
      const refs=new Map(),frames=[],captions=[];
      let safe=!features.noCache;
      for (let i=first;i<end;i++) {
        const [index,part]=locate(i/fps);
        const p=project.panels[index], visual=visuals[index], sec=p.durationSec*part;
        const blend=p.transition?.durationSec>sec && p.transition.type!=='cut';
        refs.set(index,visual);
        if (index && blend) refs.set(index-1,visuals[index-1]);
        const caption=JSON.stringify(captionLines(i/fps));
        captions.push(caption);
        const dynamic=features.noReuse || !visual.stable || visual.moving || blend;
        const visible=dynamic ? null : JSON.stringify([index,caption,p.bubbles.map(b=>
          !(sec<(b.startSec??0) || sec>(b.endSec??Infinity)))]);
        frames.push({index,part,visible});
      }
      const signature=JSON.stringify([end,frames[0].part,Array.from(refs.keys(),id=>[id,starts[id]]),captions]);
      const prev=groups.get(first);
      for (const ref of refs.values()) if (!ref.stable) safe=false;
      if (safe && prev?.signature===signature && [...refs].every(([i,v])=>
        prev.refs.get(i)?.image===v.image && prev.refs.get(i)?.settings===v.settings)) {
        return {frames,hit:prev.packets};
      }
      drop(first);
      if (safe) pending.set(first,{signature,refs,packets:[],size:0,count:end-first});
      return {frames};
    }
    function remember(i,chunk,meta) {
      const first=i-i%span, item=pending.get(first);
      if (!item) return;
      if (chunk.timestamp!==Math.round(i/fps*1e6) || i!==first+item.packets.length ||
          (i===first && chunk.type!=='key')) {
        pending.delete(first);
        return;
      }
      item.packets.push({chunk,meta});
      item.size+=chunk.byteLength+160;
      if (item.packets.length===item.count) {
        pending.delete(first);
        if (item.size>limit) return;
        if (bytes+item.size>limit) return;
        groups.set(first,item);
        bytes+=item.size;
      }
    }
    return {span,plan,remember,low,usage:()=>bytes};
  }
  return {create,clear,releaseOld:project=>{if (owner && owner!==project) clear();}};
})();
