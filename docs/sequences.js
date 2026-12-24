// Only the editor document is persisted. Render views share immutable media strings.
const Production=(()=>{
  const region=Symbol('sequence'), dynamic=Symbol('join'), regions=Symbol('regions');
  const cacheOwner=Symbol('production cache');
  const keys=['intro','outro'];
  function blank(aspectRatio) {
    return {enabled:false,fadeSec:0,carry:false,content:{aspectRatio,panels:[],packageFiles:[],unassigned:[]}};
  }
  function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v==='object') return Object.fromEntries(Object.entries(v).map(([k,item])=>[k,clone(item)]));
    return v;
  }
  function populated(p) {
    return [p,...keys.map(k=>p.komaflowSequences?.[k]?.content)].some(q=>q &&
      (q.panels.length || q.packageFiles?.length || q.unassigned?.length));
  }
  function layout(root) {
    const s=root.komaflowSequences, list=[];
    let end=0;
    for (const key of ['intro','main','outro']) {
      const p=key==='main'?root:s?.[key]?.enabled?s[key].content:null;
      if (!p?.panels.length) continue;
      const start=end, duration=EpisodeTime.build(p.panels).end;
      end=EpisodeTime.add(start,duration);
      const r={key,p,start,end,duration,inFade:0,outFade:0,carry:false,audioIn:0,audioOut:0};
      const prev=list.at(-1);
      if (prev) {
        const join=s[key==='outro'?'outro':'intro'];
        prev.outFade=r.inFade=Math.min(join.fadeSec,prev.duration,duration)/2;
        prev.carry=join.carry;
        prev.limit=join.carry?end:start;
        if (!join.carry) prev.audioOut=r.audioIn=r.inFade;
      }
      list.push(r);
    }
    const offset=list.find(r=>r.key==='intro')?.end||0;
    return {list,end,offset};
  }
  function tailEnd(r) {
    const a=r.p.audio;
    if (!r.carry || !a) return r.end;
    const solo=a.tracks.some(t=>t.solo);
    const audible=new Set(a.tracks.filter(t=>!t.mute && (!solo||t.solo) && t.volume>0).map(t=>t.id));
    let end=r.end;
    for (const [i,c] of EpisodeTime.snapshot(r.p).clips.entries()) {
      const source=a.clips[i];
      if (source.volume && audible.has(source.trackId) && c.start<r.duration)
        end=Math.max(end,EpisodeTime.add(r.start,EpisodeTime.add(c.start,c.durationSec)));
    }
    return Math.min(end,r.limit);
  }
  function opacity(r,t) {
    return Math.max(0,r.inFade?1-(t-r.start)/r.inFade:0,r.outFade?1-(r.end-t)/r.outFade:0);
  }
  function compile(root) {
    const {list}=layout(root);
    const audio={master:1,tracks:[],clips:[]};
    const view={...root,panels:[],subtitles:[],appendedEpisodes:[],packageFiles:[],audio,[regions]:list};
    view[cacheOwner]=root.komaflowSequences;
    delete view.komaflowSequences;
    for (const r of list) {
      const {p,start,end}=r, a=p.audio, solo=a?.tracks.some(t=>t.solo);
      const id=x=>r.key+'/'+x, path=x=>id(x.replaceAll('\\','/').replace(/^(\.\/)+/,''));
      const time=EpisodeTime.build(p.panels);
      for (const [i,panel] of p.panels.entries()) {
        const q={...panel,id:id(panel.id),[region]:r};
        if (!i && ['crossfade','dissolve'].includes(q.transition?.type)) q.transition=null;
        if (time.starts[i]<r.inFade || time.starts[i+1]>r.duration-r.outFade) q[dynamic]=true;
        if (q.video) q.video={...q.video,file:path(q.video.file),mute:solo||q.video.mute,[region]:r};
        view.panels.push(q);
      }
      for (const f of p.packageFiles||[]) view.packageFiles.push({...f,path:path(f.path)});
      for (const l of [{subtitles:p.subtitles},...(Array.isArray(p.appendedEpisodes)?p.appendedEpisodes:[])])
        view.appendedEpisodes.push({subtitles:l.subtitles,startSec:EpisodeTime.add(start,Number(l.startSec)||0),[region]:r});
      if (!a) continue;
      for (const t of a.tracks) audio.tracks.push({...t,id:id(t.id),mute:t.mute||(solo&&!t.solo),solo:false,[region]:r});
      for (const c of a.clips) {
        const relative=c.panelId!=null;
        const local=EpisodeTime.add(relative?time.starts[time.ids.get(c.panelId)]:0,c.startSec);
        if (local>=r.duration) continue;
        audio.clips.push({...c,id:id(c.id),file:path(c.file),trackId:id(c.trackId),[region]:r,
          panelId:relative?id(c.panelId):null,startSec:relative?c.startSec:EpisodeTime.add(start,c.startSec)});
      }
    }
    return view;
  }
  return {blank,clone,cacheOwner,tailEnd,keys,populated,layout,compile,opacity,region,regions,dynamic};
})();
