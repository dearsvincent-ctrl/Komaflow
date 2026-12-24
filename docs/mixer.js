// Persistent values are plain seconds, gains, IDs and paths. Decoded PCM never enters a backup.
function createMixer({project, stop, seek, time, toast, busy, readFile, redraw, edited, engineOnly=false}) {
  const $ = id => document.getElementById(id);
  const types = {narration:'Narration', dialogue:'Dialogue', music:'Music', sfx:'Sound effects', ambience:'Ambience'};
  const colors = {narration:'#6654c5',dialogue:'#166b86',music:'#11725a',sfx:'#98491f',ambience:'#635377'};
  const uid = () => crypto.randomUUID?.() || crypto.getRandomValues(new Uint32Array(4)).join('-');
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const round = v => Math.round(v*1000)/1000;
  const key = path => path.replaceAll('\\','/').replace(/^(\.\/)+/,'').normalize().toLowerCase();
  const track = (kind,name) => ({id:uid(),kind,name,volume:1,mute:false,solo:false});
  const defaults = () => ({master:1,ducking:false,tracks:Object.entries(types).map(([k,n])=>({...track(k,n),id:k})),clips:[]});
  function mix() {
    const p=project();
    if (!p.schemaVersion || p.schemaVersion==='1.0') p.schemaVersion='1.1';
    return p.audio ??= defaults();
  }
  let timeline=EpisodeTime.build([]);
  const rebuild=()=>{timeline=EpisodeTime.build(project().panels);};
  const panelStart=i=>timeline.starts[i]??0;
  const length=()=>timeline.end;
  const base=c=>c.panelId==null ? 0 : panelStart(timeline.ids.get(c.panelId));
  const start=c=>EpisodeTime.add(base(c),c.startSec);
  const place=(c,t)=>{ c.startSec=Math.max(0,EpisodeTime.add(t,-base(c))); };
  let selectedTrack, selectedClip, context, decoder, pixels=46;
  const peaks = new Map(), cache = new Map();
  let cacheSize=0;
  const bytes = b => b.length*b.numberOfChannels*4;
  function remember(path,b) {
    if (!peaks.has(path)) {
      const step = Math.max(1,Math.ceil(b.length/Math.min(16000,Math.ceil(b.duration*120))));
      const values = new Float32Array(Math.ceil(b.length/step));
      for (let ch=0;ch<b.numberOfChannels;ch++) {
        const pcm = b.getChannelData(ch);
        for (let i=0;i<pcm.length;i++) {
          const j=Math.floor(i/step);
          if (Math.abs(pcm[i])>values[j]) values[j]=Math.abs(pcm[i]);
        }
      }
      peaks.set(path,{values,duration:b.duration});
    }
    if (cache.has(path)) return;
    cache.set(path,b);
    cacheSize += bytes(b);
    while (cacheSize>48*1024*1024 && cache.size>1) {
      const oldest=cache.keys().next().value;
      cacheSize-=bytes(cache.get(oldest));
      cache.delete(oldest);
    }
  }
  async function decode(data) {
    decoder ??= new OfflineAudioContext(2,1,44100);
    const blob=MediaStore.get(data);
    if (blob) return decoder.decodeAudioData(await blob.arrayBuffer());
    const raw=atob(data.slice(data.indexOf(',')+1));
    const input=new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) input[i]=raw.charCodeAt(i);
    return decoder.decodeAudioData(input.buffer);
  }
  async function buffer(path) {
    if (cache.has(path)) return cache.get(path);
    const file=project().packageFiles?.find(f=>key(f.path)===key(path));
    if (!file) throw Error('Missing audio: '+path+'. Replace the clip in Audio.');
    let b;
    try { b=await decode(file.data); }
    catch { throw Error('Cannot decode '+path+'. Replace it with a supported audio file.'); }
    remember(path,b);
    return b;
  }
  function newClip(trackId,file,startSec,durationSec,panelId=null) {
    return {id:uid(),trackId,file,panelId,startSec,offsetSec:0,durationSec,volume:1,fadeIn:0,fadeOut:0};
  }
  // A supplied arrangement is authoritative. Only migrate v1 cues when there is no arrangement.
  function validate(p) {
    const a=p.audio;
    if (a==null) return;
    const check = valid=>{ if (!valid) throw Error('Invalid audio layout. Check track IDs, panel anchors, volumes and clip times.'); };
    check(Array.isArray(a.tracks) && a.tracks.length && Array.isArray(a.clips));
    const ids=new Set();
    function unique(id) {
      check(typeof id==='string' && id.length && !ids.has(id));
      ids.add(id);
    }
    const gain=v=>Number.isFinite(v) && v>=0 && v<=2;
    a.master ??= 1;
    check(gain(a.master) && (a.ducking==null || typeof a.ducking==='boolean'));
    for (const t of a.tracks) {
      unique(t.id);
      t.volume ??= 1;
      check(Object.hasOwn(types,t.kind) && typeof t.name==='string' && gain(t.volume));
      check([t.mute,t.solo,t.locked].every(v=>v==null || typeof v==='boolean'));
    }
    for (const c of a.clips) {
      unique(c.id);
      check(c.locked==null || typeof c.locked==='boolean');
      c.volume ??= 1;
      c.offsetSec ??= 0;
      c.fadeIn ??= 0;
      c.fadeOut ??= 0;
      check(a.tracks.some(t=>t.id===c.trackId) && typeof c.file==='string' && c.file && gain(c.volume));
      check(c.panelId==null || p.panels.filter(q=>q.id===c.panelId).length===1);
      check([c.startSec,c.offsetSec,c.durationSec,c.fadeIn,c.fadeOut].every(v=>Number.isFinite(v)&&v>=0));
      check(c.durationSec>0 && c.fadeIn+c.fadeOut<=c.durationSec+1e-6);
    }
  }
  async function importCues(p,load=async path=>{
    const file=p.packageFiles.find(f=>key(f.path)===key(path));
    if (!file) throw Error('Missing audio: '+path);
    return decode(file.data);
  },warnings=new Set()) {
    if (!p.audio) {
      for (const panel of p.panels) {
        for (const [kind,cues] of [['narration',panel.narration],['dialogue',panel.audioCues]]) {
          if (!Array.isArray(cues)) continue;
          for (const cue of cues) {
            const file=cue?.file || cue?.audioFile;
            if (typeof file!=='string' || !file) continue;
            const role=Object.hasOwn(types,cue.type) ? cue.type : kind;
            p.audio ??= defaults();
            p.schemaVersion='1.1';
            const t=p.audio.tracks.find(t=>t.kind===role);
            const offset=Number(cue.offsetSec??0);
            const at=Number(cue.startSec??0);
            if (![offset,at].every(n=>Number.isFinite(n)&&n>=0))
              throw Error('Invalid cue timing on '+panel.id+'. Check startSec and offsetSec.');
            let duration=Number(cue.durationSec);
            try {
              const b=await load(file);
              if (!(duration>0)) duration=b.duration-offset;
            } catch(e) { warnings.add(e.message); }
            const c=newClip(t.id,file,at,duration>0 ? duration : Math.max(.01,panel.durationSec-at),panel.id);
            c.offsetSec=offset;
            c.id='cue-'+p.audio.clips.length;
            p.audio.clips.push(c);
          }
        }
      }
    }
  }
  async function reset(append=false) {
    // Appends reserve a new asset folder, so the existing waveforms stay valid.
    if (!append) {
      peaks.clear(); cache.clear(); cacheSize=0;
      selectedTrack=selectedClip=null;
    }
    const p=project();
    const warnings=new Set();
    const converting=!p.audio;
    await importCues(p,buffer,warnings);
    if (converting && p.audio) warnings.add('Legacy audio cues opened as panel-relative clips. Save explicitly to keep this arrangement.');
    for (const file of new Set(p.audio?.clips.map(c=>c.file))) {
      if (!peaks.has(file)) try { await buffer(file); } catch(e) { warnings.add(e.message); }
    }
    if (!append || !selectedTrack) {
      selectedClip=p.audio?.clips[0]?.id;
      selectedTrack=p.audio?.clips[0]?.trackId;
    }
    $('audioNotice').textContent=[...warnings].join(' ');
    if (warnings.size) console.warn('[KomaFlow] unavailable audio files',warnings.size);
  }
  function active() {
    const a=project().audio;
    const footage=KomaVideo.sound(project());
    if (!a) return footage;
    const solo=a.tracks.some(t=>t.solo);
    const audible=new Set(a.tracks.filter(t=>!t.mute && (!solo||t.solo) && t.volume>0).map(t=>t.id));
    return a.clips.filter(c=>audible.has(c.trackId) && c.volume>0 && start(c)<length()).concat(solo?[]:footage);
  }
  // Schedule the remaining part of an envelope, including the exact value at a mid-fade seek.
  function automate(param,points,from,when) {
    let [last,value]=points[0];
    for (const [t,v] of points.slice(1)) {
      if (t>from) {
        if (last<=from) param.setValueAtTime(value+(v-value)*(from-last)/(t-last),when);
        param.linearRampToValueAtTime(v,when+t-from);
      }
      last=t; value=v;
    }
    if (last<=from) param.setValueAtTime(value,when);
  }
  function duckCurve(clips,a) {
    const voices=new Set(a.tracks.filter(t=>['narration','dialogue'].includes(t.kind)).map(t=>t.id));
    const ranges=[];
    for (const c of clips.filter(c=>voices.has(c.trackId)).sort((a,b)=>start(a)-start(b))) {
      const last=ranges.at(-1), t=start(c), end=t+c.durationSec;
      if (last && last[1]+.4>=t) last[1]=Math.max(last[1],end);
      else ranges.push([t,end]);
    }
    const points=[[-1,1]];
    for (const [s,e] of ranges) points.push([s-.08,1],[s,.28],[e,.28],[e+.3,1]);
    return points;
  }
  // Same signal path for playback, recording and sample-aligned offline blocks.
  async function prepare(from,record=false,block=null) {
    if (!block) document.querySelectorAll('audio').forEach(el=>el.pause());
    const a=project().audio||defaults();
    const end=Math.min(length(),block ? from+block.frames/block.rate : Infinity);
    const all=block?.clips || active();
    const limit=c=>c[Production.region]?.limit??Infinity;
    const clips=all.filter(c=>Math.min(limit(c),start(c)+c.durationSec)>from && start(c)<end);
    if (!clips.length) return null;
    if (!block) {
      context ??= new AudioContext({latencyHint:'interactive'});
      await context.resume();
    }
    const ctx=block ? new OfflineAudioContext(2,block.frames,block.rate) : context;
    // Preflight all clip bounds against the saved peaks, then keep only a short
    // scheduling window in flight. Repeated uses share the same PCM while active.
    const jobs=clips.map(c=>({c,t:start(c)})).sort((x,y)=>x.t-y.t);
    const held=new Map(), nodes=new Set();
    for (const {c} of jobs) {
      if (c[KomaVideo.source]) continue;
      const duration=peaks.get(c.file)?.duration;
      if (!duration && engineOnly) continue;
      if (!duration) throw Error('Cannot play '+c.file+'. Replace or mute this clip in Audio.');
      if (c.offsetSec+c.durationSec>duration+.01)
        throw Error('Clip exceeds '+c.file+'. Shorten or replace it in Audio.');
    }
    async function acquire(c) {
      if (c[KomaVideo.source]) {
        if (!held.has(c)) held.set(c,{pcm:await KomaVideo.pcm(project(),c,block?.signal),uses:0});
        return held.get(c);
      }
      const file=c.file;
      if (!held.has(file)) held.set(file,{pcm:await buffer(file),uses:0});
      if (engineOnly && c.offsetSec+c.durationSec>held.get(file).pcm.duration+.01)
        throw Error('Clip exceeds '+file+'. Shorten or replace it in Audio.');
      return held.get(file);
    }
    const horizon=block ? Infinity : 5;
    for (const {c,t} of jobs) {
      if (t>from+horizon) break;
      block?.signal.throwIfAborted();
      await acquire(c);
    }
    const output=record ? ctx.createMediaStreamDestination() : ctx.destination;
    const master=ctx.createGain(), limiter=ctx.createWaveShaper();
    master.gain.value=a.master;
    // Unity through the quiet range, smooth saturation below digital full scale.
    // Reserve headroom for peaks reconstructed by lossy codecs after encoding.
    limiter.curve=Float32Array.from({length:4097},(_,i)=>{
      const x=i/2048-1;
      return Math.abs(x)<=.75 ? x : Math.sign(x)*(.75+.09*Math.tanh((Math.abs(x)-.75)/.09));
    });
    master.connect(limiter).connect(output);
    const joins=new Map();
    for (const r of project()[Production.regions]||[]) {
      const bus=ctx.createGain(), points=[[-1,1]];
      bus.gain.value=r.p.audio?.master??1;
      const envelope=ctx.createGain();
      if (r.audioIn) points.push([r.start,0],[r.start+r.audioIn,1]);
      if (r.audioOut) points.push([r.end-r.audioOut,1],[r.end,0]);
      bus.connect(envelope).connect(master);
      const curve=r.p.audio?.ducking?duckCurve(all.filter(c=>c[Production.region]===r),a):null;
      joins.set(r,{bus,envelope,points,curve});
    }
    const destination=v=>joins.get(v?.[Production.region])?.bus||master;
    const buses=new Map();
    for (const t of a.tracks) {
      const bus=ctx.createGain(), duck=ctx.createGain();
      bus.gain.value=t.volume;
      bus.connect(duck).connect(destination(t));
      buses.set(t.id,{bus,duck});
    }
    let origin, timer, closed=false, error;
    const curve=block?.curve || duckCurve(all,a);
    // Scheduling and recorder capture use graph time. The preview follows the
    // sample estimated to be reaching the device, which can be several buffers behind.
    const graphNow=()=>from+Math.max(0,ctx.currentTime-origin);
    let last=from;
    function now() {
      if (record || block) return graphNow();
      const stamp=ctx.getOutputTimestamp?.();
      const audible=stamp?.performanceTime>0 ?
        stamp.contextTime+(performance.now()-stamp.performanceTime)/1000 :
        ctx.currentTime-(ctx.outputLatency||0)-(ctx.baseLatency||0);
      last=Math.max(last,Math.min(graphNow(),from+audible-origin));
      return last;
    }
    function schedule({c,t},entry) {
      const source=ctx.createBufferSource(), gain=ctx.createGain();
      source.buffer=entry.pcm;
      source.connect(gain).connect(c[KomaVideo.source]?destination(c[KomaVideo.source]):buses.get(c.trackId).bus);
      entry.uses++;
      nodes.add(source);
      source.onended=()=>{
        nodes.delete(source);
        source.disconnect();
        gain.disconnect();
        if (!--entry.uses) held.delete(c[KomaVideo.source]?c:c.file);
      };
      const skip=Math.max(0,from-t);
      const when=origin+Math.max(0,t-from);
      const points=[[0,c.fadeIn ? 0 : c.volume]];
      if (c.fadeIn) points.push([c.fadeIn,c.volume]);
      if (c.fadeOut) points.push([c.durationSec-c.fadeOut,c.volume],[c.durationSec,0]);
      automate(gain.gain,points,skip,when);
      const speed=c[KomaVideo.source]?.speed||1;
      source.playbackRate.value=speed;
      source.start(when,c.offsetSec+skip*speed,(Math.min(c.durationSec,end-t,limit(c)-t)-skip)*speed);
    }
    let index=0;
    async function pump() {
      try {
        while (!closed && index<jobs.length && jobs[index].t<=graphNow()+horizon) {
          const job=jobs[index++];
          const entry=await acquire(job.c);
          if (closed) return;
          if (graphNow()>job.t+.04) throw Error('Audio decoding fell behind. Shorten the source files and retry.');
          schedule(job,entry);
        }
        if (!closed && index<jobs.length) timer=setTimeout(pump,250);
      } catch(e) { error=e; }
    }
    return {
      offline:block ? ()=>ctx.startRendering() : null,
      stream:record ? output.stream : null,
      begin() {
        origin=block ? 0 : ctx.currentTime+.025;
        for (const j of joins.values()) automate(j.envelope.gain,j.points,from,origin);
        for (const t of a.tracks) {
          const duck=a.ducking?curve:joins.get(t[Production.region])?.curve;
          if (duck && t.kind==='music') automate(buses.get(t.id).duck.gain,duck,from,origin);
        }
        while (index<jobs.length && jobs[index].t<=from+horizon) {
          const job=jobs[index++];
          schedule(job,held.get(job.c[KomaVideo.source]?job.c:job.c.file));
        }
        if (index<jobs.length) timer=setTimeout(pump,250);
      },
      now() {
        if (error) throw error;
        return now();
      },
      close() {
        closed=true;
        clearTimeout(timer);
        for (const source of nodes) {
          try { source.stop(); } catch {}
          source.disconnect();
        }
        held.clear();
        limiter.disconnect();
        if (record) output.stream.getTracks().forEach(t=>t.stop());
      }
    };
  }
  if (engineOnly) return {rebuild,timeline:()=>timeline,prepare,offlineMix,hasAudio:()=>active().length>0,
    panelStart,length,dispose:()=>context?.close()};
  const clip = () => mix().clips.find(c=>c.id===selectedClip);
  const current = () => mix().tracks.find(t=>t.id===selectedTrack) || mix().tracks[0];
  const files = () => (project().packageFiles || []).filter(f=>MediaStore.get(f.data)?.type.startsWith('audio/')||/^data:audio\//.test(f.data)||/\.(mp3|wav|ogg|m4a|opus|aac|flac)$/i.test(f.path));
  function options(id,items,value) {
    const el=$(id);
    el.replaceChildren(...items.map(([v,label])=>new Option(label,v)));
    if (value!=null) el.value=value;
  }
  function element(parent,tag,cls,text) {
    const el=document.createElement(tag);
    el.className=cls;
    if (text!=null) el.textContent=text;
    parent.append(el);
    return el;
  }
  function waveform(el,c) {
    const peak=peaks.get(c.file);
    if (!peak) { el.style.background='#813b42'; return; }
    const canvas=element(el,'canvas','');
    canvas.width=Math.min(1800,Math.ceil(c.durationSec*pixels*2));
    canvas.height=72;
    const ctx=canvas.getContext('2d');
    const scale=peak.values.length/peak.duration;
    ctx.fillStyle='#ffffffc9';
    for (let x=0;x<canvas.width;x+=3) {
      const index=dx=>(c.offsetSec+c.durationSec*(x+dx)/canvas.width)*scale;
      let amp=0;
      for (let i=Math.floor(index(0));i<index(3) && i<peak.values.length;i++) amp=Math.max(amp,peak.values[i]);
      const v=Math.max(1,Math.sqrt(amp)*35);
      ctx.fillRect(x,36-v,2,2*v);
    }
    ctx.fillStyle='#0005';
    for (const [edge,width] of [[0,c.fadeIn],[canvas.width,-c.fadeOut]]) {
      ctx.beginPath();ctx.moveTo(edge,0);ctx.lineTo(edge,72);
      ctx.lineTo(edge+width*canvas.width/c.durationSec,0);ctx.fill();
    }
  }
  function snapped(t,c) {
    if (!$('snap').checked) return t;
    const marks=project().panels.map((_,i)=>panelStart(i));
    for (const other of mix().clips) if (other!==c) marks.push(start(other),start(other)+other.durationSec);
    const best=marks.reduce((prev,v)=>Math.abs(t-v)<Math.abs(t-prev)?v:prev,Infinity);
    return Math.abs(best-t)*pixels<=7 ? best : Math.round(t*10)/10;
  }
  const lockedTrack=id=>mix().tracks.some(t=>t.id===id && t.locked);
  const locked=c=>c.locked || lockedTrack(c.trackId);
  const hasLockedAnchor=p=>project().audio?.clips.some(c=>c.panelId===p.id && locked(c));
  $('lockClip').onclick=()=>{
    const c=clip();
    if (c && !lockedTrack(c.trackId)) {c.locked=!c.locked;render();}
  };
  $('lockTrack').onclick=()=>{
    const t=current();
    t.locked=!t.locked;
    render();
  };
  function drag(el,c) {
    el.addEventListener("touchstart",e=>e.preventDefault(),{passive:false});
    el.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return;
      stop();
      if (locked(c)) {select(c);toast('Unlock before moving this clip.');return;}
      const bed=el.parentElement, lane=bed.parentElement;
      const box=$('timeline'), scroll=box.scrollLeft, top=box.scrollTop;
      const original=start(c), x=e.clientX, y=e.clientY;
      let at=original, dest=c.trackId, horizontal=false;
      el.setPointerCapture(e.pointerId);
      lane.classList.add('dragging');
      el.classList.add('moving');
      el.onpointermove=ev=>{
        const rect=box.getBoundingClientRect();
        if (Math.abs(ev.clientX-x)>=4) horizontal=true;
        if (horizontal && ev.clientX>rect.right-20) box.scrollLeft+=10;
        if (horizontal && ev.clientX<rect.left+116) box.scrollLeft-=10;
        if (ev.clientY<rect.top+55) box.scrollTop-=8;
        if (ev.clientY>rect.bottom-14) box.scrollTop+=8;
        const dx=ev.clientX-x+box.scrollLeft-scroll;
        const dy=ev.clientY-y+box.scrollTop-top;
        at=Math.max(base(c),!horizontal || Math.abs(dx)<4 ? original : snapped(original+dx/pixels,c));
        for (const other of document.querySelectorAll('.lane[data-track]')) {
          const r=other.getBoundingClientRect();
          if (ev.clientY>=r.top && ev.clientY<r.bottom) dest=other.dataset.track;
        }
        el.style.transform='translate('+((at-original)*pixels)+'px,'+dy+'px)';
        $('audioTime').value=round(at);
      };
      el.onpointerup=()=>{
        if (locked(c) || lockedTrack(dest)) {render();return toast('Track or clip is locked.');}
        if (at!==original) place(c,at);
        c.trackId=dest;
        edited();
        requestAnimationFrame(()=>{ if (project().audio?.clips.includes(c)) select(c); });
      };
      el.onpointercancel=render;
    };
    el.onclick=e=>{ if (!e.detail) select(c); };
  }
  function select(c) {
    selectedClip=c.id; selectedTrack=c.trackId; render();
  }
  function render() {
    if ($('tab-audio').classList.contains('hidden')) return;
    const a=mix(), tracks=a.tracks, panels=project().panels;
    const t=current();
    selectedTrack=t.id;
    const c=clip();
    $('lockTrack').textContent=t.locked?'Unlock track':'Lock track';
    for (const id of ['trackRole','trackName','trackVolume','audioFiles','addExisting']) $(id).disabled=!!t.locked;
    if (c) {
      $('lockClip').textContent=c.locked?'Unlock clip':'Lock clip';
      $('lockClip').disabled=lockedTrack(c.trackId);
      for (const el of $('clipTools').querySelectorAll('input,select,button'))
        if (!['lockClip','clipPick'].includes(el.id)) el.disabled=!!locked(c);
    }
    const trackOptions=tracks.map(t=>[t.id,t.name]);
    options('trackPick',trackOptions,t.id);
    options('trackRole',Object.entries(types),t.kind);
    $('trackName').value=t.name;
    $('masterVolume').value=Math.round(a.master*100);
    $('trackVolume').value=Math.round(t.volume*100);
    $('duckMusic').checked=!!a.ducking;
    const library=files();
    $('libraryRow').classList.toggle('hidden',!library.length);
    options('library',library.map(f=>[f.path,f.path]),$('library').value||null);
    $('clipTools').classList.toggle('hidden',!c);
    if (c) {
      options('clipPick',a.clips.map((v,i)=>[v.id,(i+1)+' · '+round(start(v))+'s · '+v.file.split('/').pop()]),c.id);
      options('clipTrack',trackOptions,c.trackId);
      for (const opt of $('clipTrack').options) opt.disabled=lockedTrack(opt.value);
      options('anchor',[['','Absolute'],...panels.map((p,i)=>[String(i+1),'Panel '+(i+1)])],
        c.panelId==null ? '' : String(1+panels.findIndex(p=>p.id===c.panelId)));
      for (const [id,n] of Object.entries({clipStart:start(c),clipVolume:c.volume*100,
        trimIn:c.offsetSec,trimOut:c.offsetSec+c.durationSec,fadeIn:c.fadeIn,fadeOut:c.fadeOut})) $(id).value=id==='clipVolume'?round(n):n;
      const peak=peaks.get(c.file);
      $('clipDetails').textContent=(peak?'Source '+round(peak.duration)+'s':'Audio unavailable · replace file')+
        ' · Ends at '+round(start(c)+c.durationSec)+'s'+(start(c)+c.durationSec>length()+.001?' · Extends past episode end':'');
      $('fitNarration').classList.toggle('hidden',tracks.find(v=>v.id===c.trackId).kind!=='narration');
    }
    const lanes=$('lanes');
    lanes.replaceChildren();
    const extent=a.clips.reduce((v,c)=>Math.max(v,start(c)+c.durationSec),length());
    lanes.style.width=104+Math.max(5,extent+2)*pixels+'px';
    const ruler=element(lanes,'div','lane ruler');
    element(ruler,'div','lane-head','Panels · s');
    const bars=element(ruler,'div','lane-bed');
    panels.forEach((p,i)=>{
      const at=panelStart(i);
      const btn=element(bars,'button','',p.durationSec*pixels<65 ? String(i+1) : (i+1)+' · '+round(at)+'s');
      btn.style.left=at*pixels+'px';
      btn.style.width=p.durationSec*pixels+'px';
    });
    bars.onclick=e=>seek(clamp((e.clientX-bars.getBoundingClientRect().left)/pixels,0,length()));
    for (const tr of tracks) {
      const lane=element(lanes,'div','lane'+(tr===t?' active':''));
      lane.dataset.track=tr.id;
      const head=element(lane,'div','lane-head');
      element(head,'button','',tr.name).onclick=()=>pickTrack(tr.id);
      for (const prop of ['mute','solo']) {
        const btn=element(head,'button','',prop==='mute'?'M':'S');
        btn.setAttribute('aria-label',prop+' '+tr.name);
        btn.setAttribute('aria-pressed',!!tr[prop]);
        btn.disabled=!!tr.locked;
        btn.onclick=()=>{ tr[prop]=!tr[prop]; update(); edited(); };
      }
      const bed=element(lane,'div','lane-bed');
      bed.style.backgroundSize=pixels+'px 100%';
      bed.onclick=e=>{
        if (e.target!==bed) return;
        seek(clamp((e.clientX-bed.getBoundingClientRect().left)/pixels,0,length()));
        pickTrack(tr.id);
      };
      for (const v of a.clips.filter(v=>v.trackId===tr.id)) {
        const el=element(bed,'button','wave'+(c===v?' chosen':''));
        el.dataset.id=v.id;
        if (locked(v)) el.style.outline='2px dashed #fc6';
        el.style.background=colors[tr.kind];
        el.style.left=start(v)*pixels+'px';
        el.style.width=Math.max(12,v.durationSec*pixels)+'px';
        element(el,'strong','',v.file.split('/').pop());
        waveform(el,v);
        drag(el,v);
      }
    }
    element(lanes,'div','').id='needle';
    $('episodeEnd').textContent='/ '+round(length())+'s';
    tick(time());
  }
  function tick(seconds,follow=false) {
    if (!$('needle') || $('tab-audio').classList.contains('hidden')) return;
    if (document.activeElement!==$('audioTime')) $('audioTime').value=round(seconds);
    const x=seconds*pixels+104;
    $('needle').style.left=x+'px';
    const box=$('timeline');
    if (follow && (x-box.scrollLeft>box.clientWidth-12 || x-box.scrollLeft<104)) box.scrollLeft=x-125;
  }
  function pickTrack(id) {
    selectedTrack=id;
    selectedClip=mix().clips.find(c=>c.trackId===id)?.id;
    render();
  }
  function update() { seek(time()); render(); }
  function number(id,apply) {
    $(id).onchange=()=>{
      const value=$(id).valueAsNumber;
      if (!Number.isFinite(value) || value<0) { toast('Enter a non-negative number.'); render(); return; }
      apply(value);
      update();
    };
  }
  function trim(c) {
    c.fadeIn=Math.min(c.fadeIn,c.durationSec);
    c.fadeOut=Math.min(c.fadeOut,Math.max(0,c.durationSec-c.fadeIn));
  }
  $('audioTime').onchange=()=>{
    const v=$('audioTime').valueAsNumber;
    $('audioTime').blur();
    seek(clamp(v||0,0,length()));
    tick(time(),true);
  };
  $('rewind').onclick=()=>{seek(0);$('timeline').scrollLeft=0;};
  for (const id of ['zoomIn','zoomOut']) $(id).onclick=()=>{
    pixels=clamp(pixels*(id==='zoomIn'?1.5:1/1.5),4,500);
    render(); $('timeline').scrollLeft=time()*pixels-25;
  };
  $('newTrack').onclick=()=>{
    const t=track(current().kind,'Track '+(mix().tracks.length+1));
    mix().tracks.push(t); pickTrack(t.id);
    $('timeline').scrollTop=$('lanes').offsetHeight;
  };
  $('trackPick').onchange=e=>pickTrack(e.target.value);
  $('trackName').onchange=e=>{current().name=e.target.value.trim()||types[current().kind];render();};
  $('trackRole').onchange=e=>{current().kind=e.target.value;update();};
  $('duckMusic').onchange=e=>{mix().ducking=e.target.checked;update();};
  number('trackVolume',n=>current().volume=Math.min(2,n/100));
  number('masterVolume',n=>mix().master=Math.min(2,n/100));
  number('clipVolume',n=>clip().volume=Math.min(2,n/100));
  number('clipStart',n=>place(clip(),n));
  number('trimIn',n=>{
    const c=clip(),end=c.offsetSec+c.durationSec;
    if (n>=end) return toast('Trim in must precede trim out.');
    c.offsetSec=n;c.durationSec=end-n;trim(c);
  });
  number('trimOut',n=>{
    const c=clip(),max=peaks.get(c.file)?.duration;
    if (!max || n<=c.offsetSec || n>max+.001) return toast('Trim out must be inside the source.');
    c.durationSec=Math.min(n,max)-c.offsetSec;trim(c);
  });
  for (const id of ['fadeIn','fadeOut']) number(id,n=>{
    const c=clip(),other=id==='fadeIn'?'fadeOut':'fadeIn';
    c[id]=Math.min(n,Math.max(0,c.durationSec-c[other]));
  });
  $('clipPick').onchange=e=>select(mix().clips.find(c=>c.id===e.target.value));
  $('clipTrack').onchange=e=>{stop();clip().trackId=e.target.value;select(clip());};
  $('anchor').onchange=e=>{
    stop();
    const c=clip(),t=start(c);
    const i=Number(e.target.value)-1;
    if (i>=0 && panelStart(i)>t && !confirm('This panel starts after the clip. Move audio from '+t+' s to '+panelStart(i)+' s?')) {
      render();
      return;
    }
    c.panelId=i>=0 ? project().panels[i].id : null;
    place(c,t);render();
  };
  $('splitClip').onclick=()=>{
    stop();
    const c=clip(),cut=time()-start(c);
    if (cut<.001 || cut>=c.durationSec-.001) return toast('Move the playhead inside the selected clip.');
    const right={...c,id:uid(),startSec:c.startSec+cut,offsetSec:c.offsetSec+cut,durationSec:c.durationSec-cut,fadeIn:0};
    c.durationSec=cut;c.fadeOut=0;trim(c);trim(right);
    mix().clips.push(right); select(right);
  };
  $('duplicateClip').onclick=()=>{
    stop();
    const c=clip(),copy={...c,id:uid(),startSec:c.startSec+c.durationSec};
    mix().clips.push(copy); select(copy);
  };
  $('deleteClip').onclick=()=>{
    stop();
    mix().clips=mix().clips.filter(c=>c!==clip());
    pickTrack(selectedTrack);
  };
  $('crossfade').onclick=()=>{
    const c=clip(),n=$('overlap').valueAsNumber;
    const next=mix().clips.filter(v=>v.trackId===c.trackId && start(v)>start(c)).sort((x,y)=>start(x)-start(y))[0];
    if (next && locked(next)) return toast('Unlock the next clip first.');
    if (!next) return toast('Add a later clip on this track first.');
    const target=start(c)+c.durationSec-n;
    if (!(n>0 && n<=c.durationSec-c.fadeIn && n<=next.durationSec-next.fadeOut && target>=base(next)))
      return toast('Shorten the overlap or change the next clip’s anchor.');
    place(next,target);c.fadeOut=n;next.fadeIn=n;update();
  };
  $('fitNarration').onclick=()=>{
    stop();
    const c=clip(),p=project().panels.find(v=>v.id===c.panelId);
    if (p?.video) return toast('Use video trim or speed in Edit to change this duration.');
    if (!p) return toast('Anchor narration to a panel first.');
    const voices=mix().tracks.filter(t=>t.kind==='narration');
    const end=Math.max(...mix().clips.filter(v=>v.panelId===p.id && voices.some(t=>t.id===v.trackId)).map(v=>v.startSec+v.durationSec));
    if (!Number.isFinite(end)) return toast('No narration is anchored here.');
    const duration=Math.max(.5,Math.ceil(end*1000)/1000);
    if (duration>60) return toast('Narration exceeds the 60 second panel limit.');
    if (confirm('Change '+p.title+' from '+p.durationSec+'s to '+duration+'s? This replaces its current timing.')) {
      p.durationSec=duration;redraw();render();
    }
  };
  async function insert(paths) {
    let at=time(), first;
    const t=current();
    for (const path of paths) {
      const duration=peaks.get(path)?.duration ?? (await buffer(path)).duration;
      const c=newClip(t.id,path,at,duration);
      mix().clips.push(c);
      first ??= c;
      at=EpisodeTime.add(at,duration);
    }
    if (first) select(first);
  }
  $('addExisting').onclick=()=>busy('Audio insert failed',()=>insert([$('library').value]));
  for (const id of ['audioFiles','replaceClip']) $(id).onchange=async e=>{
    const list=Array.from(e.target.files);
    e.target.value='';
    if (!list.length || (id==='replaceClip'?locked(clip()):current().locked)) return;
    await busy('Audio import failed',async()=>{
      const paths=[],errors=[];
      for (const file of list) {
        try {
          const data=await readFile(file);
          const b=await decode(data);
          const assets=project().packageFiles ??= [];
          let path=assets.find(f=>f.data===data)?.path;
          if (!path) {
            const name=file.name.replace(/[\\/]/g,'_');
            path='audio/'+name;
            let i=1;
            while (assets.some(f=>key(f.path)===key(path))) path='audio/'+i+++'-'+name;
            assets.push({path,data});
          }
          remember(path,b);
          paths.push(path);
        } catch { errors.push(file.name); }
      }
      if (id==='replaceClip' && paths.length) {
        const c=clip();
        c.file=paths[0];c.offsetSec=0;c.durationSec=peaks.get(c.file).duration;trim(c);
      } else await insert(paths);
      $('audioNotice').textContent=paths.length+' decoded'+(errors.length?' · Cannot decode: '+errors.join(', '):'');
      render();
    });
  };
  function detach(panel) {
    for (const c of project().audio?.clips||[]) if (c.panelId===panel.id) {
      c.startSec=start(c);c.panelId=null;
    }
  }
  function offlineMix() {
    const clips=active();
    if (!clips.length) return null;
    const curve=duckCurve(clips,project().audio||defaults());
    return async (offset,frames,rate,signal)=>{
      const session=await prepare(offset/rate,false,{frames,rate,signal,clips,curve});
      if (!session) return null; // Emit silence in gaps to keep encoder timestamps continuous.
      try {
        signal.throwIfAborted();
        session.begin();
        return await session.offline();
      } finally { session.close(); }
    };
  }
  return {snapped,hasLockedAnchor,rebuild,timeline:()=>timeline,prepare,offlineMix,hasAudio:()=>active().length>0,validate,importCues,reset,render,tick,detach,panelStart,length};
}
