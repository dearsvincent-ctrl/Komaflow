// Shared source clock. Project data holds paths and seconds, never decoders or decoded frames.
const KomaVideo=(()=>{
  const add=EpisodeTime.add,source=Symbol('source video');
  const path=s=>s.replaceAll('\\','/').replace(/^(\.\/)+/,'').normalize().toLowerCase();
  function fileFor(files,name) {
    const matches=files.filter(f=>path(f.path)===path(name));
    if (matches.length!==1) throw Error('Expected one video file named '+name+'. Include it in the episode ZIP.');
    return matches[0].data;
  }
  function open(url) {
    if (!window.Mediabunny || !window.VideoDecoder) throw Error('Video needs WebCodecs. Use current Chrome on the hosted site.');
    const blob=MediaStore.get(url);
    if (!blob) throw Error('Missing video media. Open the complete ZIP.');
    const {Input,BlobSource,MP4,WEBM}=Mediabunny;
    return new Input({formats:[MP4,WEBM],source:new BlobSource(blob,{maxCacheSize:2*1048576})});
  }
  async function inspect(url) {
    const input=open(url);
    try {
      const track=await input.getPrimaryVideoTrack();
      if (!track || !await track.canDecode()) throw Error('Unsupported video codec. Try H.264 MP4 or VP9 WebM.');
      const first=await track.getFirstTimestamp();
      const duration=add(await track.computeDuration(),-first);
      if (!(duration>0 && Number.isFinite(duration))) throw Error('Video has no readable duration.');
      const audio=await input.getPrimaryAudioTrack();
      const supported=audio && await audio.canDecode();
      return {duration,first,hasAudio:!!audio,audioSupported:!!supported};
    } finally {input.dispose();}
  }
  async function thumbnail(url,v) {
    const input=open(url);
    try {
      const track=await input.getPrimaryVideoTrack();
      const sink=new Mediabunny.CanvasSink(track,{width:240});
      const frame=await sink.getCanvas(v.first+v.inSec+1e-8);
      if (!frame) throw Error('Cannot decode the video thumbnail.');
      const thumb=document.createElement('canvas');
      thumb.width=frame.canvas.width;
      thumb.height=frame.canvas.height;
      thumb.getContext('2d').drawImage(frame.canvas,0,0);
      return thumb.toDataURL('image/jpeg',.82);
    } finally {input.dispose();}
  }
  function length(v) {return add(v.outSec,-v.inSec)/v.speed;}
  function validate(v) {
    if (![v.inSec,v.outSec,v.speed,v.volume].every(Number.isFinite) ||
        !(v.inSec>=0 && v.outSec>v.inSec && v.outSec<=v.duration+1e-7 &&
          v.speed>=.25 && v.speed<=4 && v.volume>=0 && v.volume<=2 && typeof v.mute==='boolean'))
      throw Error('Check source trim, speed (0.25–4×) and volume (0–200%).');
  }
  async function resolve(panel,files,metadata=new Map()) {
    const raw=panel.video;
    if (!raw) return;
    const spec=typeof raw==='string'?{file:raw}:raw;
    if (!spec.file || typeof spec.file!=='string') throw Error('Set video.file to an MP4 or WebM path.');
    const url=fileFor(files,spec.file);
    if (!metadata.has(url)) metadata.set(url,await inspect(url));
    const info=metadata.get(url);
    const v={inSec:0,outSec:info.duration,speed:1,volume:1,mute:false,...spec,...info};
    validate(v);
    if (panel.image!=null && typeof panel.image!=='string') throw Error('Invalid video thumbnail.');
    if (panel.durationSec!=null && Math.abs(Number(panel.durationSec)-length(v))>1e-7)
      throw Error('Duration conflicts with video trim and speed for '+spec.file+'. Omit durationSec to detect it.');
    panel.video=v;
    panel.durationSec??=length(v);
    panel.assetPath=v.file;
    if (!panel.image?.startsWith('data:image/') && !MediaStore.get(panel.image))
      panel.image=await thumbnail(url,v);
  }

  // Retain only the active decoder and, during a dissolve, the outgoing frame.
  // Always pick by presentation timestamp, including variable-rate footage.
  function reader() {
    const cursors=new Map();
    function drop(id) {
      const c=cursors.get(id);
      c.iter?.return().catch(()=>{});
      c.input.dispose();
      cursors.delete(id);
    }
    function close() {for (const id of cursors.keys()) drop(id);}
    async function frame(project,id,fraction) {
      const v=project.panels[id].video;
      const t=v.first+Math.min(v.outSec-1e-7,v.inSec+(v.outSec-v.inSec)*fraction)+1e-9;
      let c=cursors.get(id);
      if (!c || c.v!==v || t<c.t || t>c.t+.6) {
        if (c) drop(id);
        const input=open(fileFor(project.packageFiles,v.file));
        c={v,input,t};
        cursors.set(id,c);
        const track=await input.getPrimaryVideoTrack();
        const sink=new Mediabunny.CanvasSink(track,{poolSize:3});
        c.iter=sink.canvases(Math.max(t,v.first));
        c.next=(await c.iter.next()).value;
      }
      c.t=t;
      while (c.next && (c.next.timestamp<=t+1e-8 || !c.last)) {
        c.last=c.next;
        c.next=(await c.iter.next()).value;
      }
      if (!c.last) throw Error('Frame unavailable for '+v.file+' at '+t.toFixed(4)+' s.');
      return c.last.canvas;
    }
    async function at(project,i,part,fallback) {
      const p=project.panels[i],tr=p?.transition;
      const blend=i>0 && tr?.durationSec>part*p.durationSec && ['crossfade','dissolve'].includes(tr.type);
      for (const id of cursors.keys()) if (id!==i && !(blend && id===i-1)) drop(id);
      const main=p?.video?await frame(project,i,part):null;
      const prev=blend && project.panels[i-1].video?await frame(project,i-1,1):null;
      return id=>(id===i?main:prev)||fallback(id);
    }
    return {at,close};
  }

  // Split long soundtracks into small scheduling jobs. No full recording PCM is retained.
  function sound(project) {
    const result=[];
    for (const p of project.panels) {
      const v=p.video;
      if (!v?.hasAudio || v.mute || !v.volume) continue;
      for (let s=0;s<p.durationSec;s+=1) {
        result.push({panelId:p.id,startSec:s,durationSec:Math.min(1,p.durationSec-s),volume:v.volume,
          offsetSec:0,file:v.file,[source]:v});
      }
    }
    return result;
  }
  async function pcm(project,c,signal) {
    const v=c[source];
    if (!v.audioSupported) throw Error('Source sound unsupported for '+v.file+'. Mute it in Edit or use another codec.');
    const input=open(fileFor(project.packageFiles,v.file));
    try {
      const audio=await input.getPrimaryAudioTrack(),sink=new Mediabunny.AudioBufferSink(audio);
      const begin=v.first+v.inSec+c.startSec*v.speed,span=c.durationSec*v.speed;
      let output;
      for await (const {timestamp,buffer} of sink.buffers(begin,begin+span)) {
        signal?.throwIfAborted();
        const rate=buffer.sampleRate;
        output??=new AudioBuffer({length:Math.ceil(span*rate),sampleRate:rate,numberOfChannels:buffer.numberOfChannels});
        const pos=Math.round((timestamp-begin)*rate),skip=Math.max(0,-pos);
        if (skip>=buffer.length || pos>=output.length) continue;
        for (let ch=0;ch<output.numberOfChannels;ch++)
          output.copyToChannel(buffer.getChannelData(ch).subarray(skip),ch,Math.max(0,pos));
      }
      return output||new AudioBuffer({length:Math.ceil(span*48000),sampleRate:48000});
    } finally {input.dispose();}
  }
  return {source,resolve,thumbnail,validate,length,reader,sound,pcm,fileFor,path};
})();
