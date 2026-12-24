// Preserve the original v1 "current" record and database version for rollback.
// Checkpoints and their media are committed or aborted together in one transaction.
function localSaves(open) {
  let revision, known=new Map(), writing=null;
  const key='checkpoints-v2';
  const nextID=()=>crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-');
  const versions=state=>[state.current,state.previous,state.draft,...state.history||[]].filter(Boolean);
  const refs=state=>new Set(versions(state).flatMap(s=>s.ids));
  function describe(p) {
    if (p.komaflowSequences) {
      const parts=[p,...Production.keys.map(k=>p.komaflowSequences[k].content)];
      return {count:parts.reduce((n,q)=>n+q.panels.length,0),duration:Production.layout(p).end,
        clips:parts.reduce((n,q)=>n+(q.audio?.clips.length||0),0),title:p.title,
        first:p.panels[0]?.title,last:p.panels.at(-1)?.title};
    }
    return {count:p.panels.length,duration:EpisodeTime.build(p.panels).end,clips:p.audio?.clips?.length||0,
      title:p.title,first:p.panels[0]?.title,last:p.panels.at(-1)?.title};
  }
  function summaries(state) {
    return ['current','previous','draft',...(state.history||[]).map(s=>s.id)].flatMap(slot=>{
      const s=state[slot]||state.history?.find(v=>v.id===slot);
      return s?[{slot,kind:s.kind||slot,date:s.date,...(s.info||describe(JSON.parse(s.body)))}]:[];
    }).sort((a,b)=>(b.date||0)-(a.date||0));
  }

  async function load(slot='current') {
    if (writing) await writing;
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('projects'), store=tx.objectStore('projects');
      let result,error;
      const request=store.get(key);
      request.onsuccess=()=>{
        const state=request.result||{};
        if (slot!=='current' && revision!==state.revision) {
          error=Error('Another tab saved changes. Download a backup and reload before recovery.');
          return tx.abort();
        }
        revision=state.revision;
        if (slot==='hasDraft') {result=!!state.draft;return;}
        if (slot==='list') {
          result=summaries(state);
          const legacy=store.get('current');
          legacy.onsuccess=()=>{
            if (legacy.result?.panels) result.push({slot:'legacy',kind:'legacy',...describe(legacy.result)});
          };
          return;
        }
        const saved=state[slot]||state.history?.find(v=>v.id===slot);
        if (!saved) {
          if (slot==='current' || slot==='legacy' || slot==='previous' && state.current?.legacyPrior) {
            const legacy=store.get('current');
            legacy.onsuccess=()=>{result=legacy.result;};
          }
          return;
        }
        const blocks=new Map();
        result=()=>{
          const urls=new Map();
          return JSON.parse(saved.body,(_,value)=>{
            if (typeof value!=='string' || !value.startsWith('\0')) return value;
            if (value[1]==='!') return value.slice(2);
            const [id,i]=value.slice(1).split('/');
            let src=blocks.get(id)?.[i];
            if (src instanceof Blob) {
              if (!urls.has(value)) urls.set(value,MediaStore.link(src));
              src=urls.get(value);
            }
            if (typeof src!=='string') throw Error('A saved asset is missing. Restore the previous save or ZIP.');
            known.set(src,value);
            return src;
          });
        };
        for (const id of saved.ids) {
          const read=store.get('asset/'+id);
          read.onsuccess=()=>blocks.set(id,read.result);
        }
      };
      tx.oncomplete=()=>{
        db.close();
        try { resolve(typeof result==='function'?result():result); }
        catch(e) { reject(e); }
      };
      tx.onabort=()=>{db.close();reject(error||tx.error);};
    });
  }
  async function commit(project,slot,signal,progress) {
    const start=performance.now(), ids=new Set(), incoming=new Map(), blocks=new Map();
    // Group small files to amortize IndexedDB requests. Never rewrite a block to add a file.
    // Escape user strings beginning with NUL so arbitrary metadata round-trips unambiguously.
    let id,list,size=0;
    const body=JSON.stringify(project,(_,value)=>{
      if (typeof value!=='string') return value;
      if (value.startsWith('\0')) return '\0!'+value;
      const blob=MediaStore.get(value);
      if (!blob && !value.startsWith('data:')) return value;
      let ref=known.get(value)||incoming.get(value);
      if (!ref) {
        if (!list || list.length>=64 || size+value.length>512*1024) {
          id=nextID();
          list=[];
          blocks.set(id,list);
          size=0;
        }
        ref='\0'+id+'/'+list.length;
        list.push(blob||value);
        size+=value.length;
        incoming.set(value,ref);
      }
      ids.add(ref.slice(1,ref.indexOf('/')));
      return ref;
    });
    const snapshot={body,ids:[...ids],kind:slot,date:Date.now(),id:nextID(),info:describe(project)};
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('projects','readwrite'),store=tx.objectStore('projects');
      let error,remaining,version,done=0;
      const abort=()=>{try {tx.abort();} catch {}};
      signal?.addEventListener('abort',abort,{once:true});
      const finish=()=>{db.close();signal?.removeEventListener('abort',abort);};
      tx.onabort=()=>{finish();reject(error||signal?.reason||tx.error||Error('Local write aborted.'));};
      tx.oncomplete=()=>{
        finish();
        revision=version;
        for (const [src,id] of incoming) known.set(src,id);
        for (const [src,id] of known) if (!(remaining||ids).has(id.slice(1,id.indexOf('/'))) || src.startsWith('blob:') && !MediaStore.get(src)) known.delete(src);
        console.info('[KomaFlow] profile',JSON.stringify({slot,newAssets:incoming.size,blocks:snapshot.ids.length,writeMs:performance.now()-start}));
        resolve();
      };
      if (signal?.aborted) return abort();
      const read=store.get(key);
      read.onsuccess=()=>{
        const state=read.result||{};
        if (revision!==state.revision) {
          error=Error('Another tab saved changes. Back up this tab as a ZIP before reloading.');
          return abort();
        }
        const old=refs(state);
        const history=state.history??=[];
        function retain(saved,kind) {
          if (saved && saved.body!==body) history.unshift({kind,id:nextID(),...saved});
        }
        if (slot==='draft' && (state.draft||state.current)?.body===body) {
          version=state.revision;
          return;
        }
        if (slot==='safety') {
          if (!history.some(s=>s.kind==='safety' && s.body===body)) history.unshift(snapshot);
        } else if (slot==='draft') retain(state.draft,'draft');
        if (slot==='current') {
          const same=state.current?.body===body;
          snapshot.legacyPrior=!state.current || (same && state.current.legacyPrior);
          if (!same) {
            retain(state.previous,'previous');
            state.previous=state.current;
          }
          retain(state.draft,'draft');
          delete state.draft;
        }
        if (slot!=='safety') state[slot]=snapshot;
        // A burst of edits must never evict a pre-restore or manual checkpoint.
        const limits={draft:10,safety:5,current:5,previous:5};
        state.history=history.filter(s=>limits[s.kind]-- > 0);
        state.revision=version=nextID();
        remaining=refs(state);
        for (const id of old) if (!remaining.has(id)) store.delete('asset/'+id);
        for (const [id,values] of blocks) store.add(values,'asset/'+id).onsuccess=()=>progress(++done,blocks.size+1);
        store.put(state,key);
      };
    });
  }
  async function save(project,slot='current',signal,progress=()=>{}) {
    while (writing) await writing.catch(()=>{});
    writing=commit(project,slot,signal,progress);
    try {await writing;} finally {writing=null;}
  }
  return {save,load,describe,hasDraft:()=>load('hasDraft')};
}
