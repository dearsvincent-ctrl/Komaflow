// The encoders produce elementary streams. Local muxers add container headers and indexes.
const FastExport=(()=>{
  const rate=48000;
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const micros=seconds=>Math.round(seconds*1e6);
  async function probe(width,height,fps,sound) {
    if (!window.VideoEncoder || !window.VideoFrame ||
        (sound && (!window.AudioEncoder || !window.AudioData || !window.OfflineAudioContext))) return null;
    for (const mp4 of [true,false]) {
      const lib=mp4 ? window.Mp4Muxer : window.WebMMuxer;
      if (!lib) continue;
      const audio=sound ? {codec:mp4?'mp4a.40.2':'opus',sampleRate:rate,numberOfChannels:2,bitrate:160000} : null;
      if (audio && !(await AudioEncoder.isConfigSupported(audio).catch(()=>null))?.supported) continue;
      const level=width*height>1280*720 ? (fps>30?'2a':'28') : (fps>30?'20':'1f');
      for (const hardwareAcceleration of ['prefer-hardware','no-preference']) {
        const video={codec:mp4?'avc1.4200'+level:'vp8',width,height,framerate:fps,
          bitrate:Math.round(width*height*fps*.16),latencyMode:'realtime',hardwareAcceleration};
        if (mp4) video.avc={format:'avc'};
        if ((await VideoEncoder.isConfigSupported(video).catch(()=>null))?.supported)
          return {mp4,lib,video,audio,label:(mp4?'MP4 · H.264':'WebM · VP8')+(sound?(mp4?' + AAC':' + Opus'):' · picture only')};
      }
    }
    return null;
  }

  // Blob pages let Chrome spool compressed output to disk. Support muxer header
  // rewrites without rebuilding the entire movie in a contiguous ArrayBuffer.
  function output(lib) {
    const chunkSize=1024*1024, pages=[];
    const target=new lib.StreamTarget({chunked:true,chunkSize,onData(data,position) {
      const i=Math.floor(position/chunkSize), offset=position%chunkSize;
      const old=pages[i] || new Blob();
      pages[i]=new Blob([old.slice(0,offset),new Uint8Array(Math.max(0,offset-old.size)),
        data,old.slice(offset+data.byteLength)]);
    }});
    return {target,finish(type) {
      // Reserved fast-start space can span untouched pages. Preserve absolute
      // file offsets even when the writer only emits the free box header.
      const parts=[];
      for (let i=0;i<pages.length;i++) {
        const page=pages[i];
        if (page) parts.push(page);
        const gap=chunkSize-(page?.size||0);
        if (gap && i<pages.length-1) parts.push(new Blob([new Uint8Array(gap)]));
      }
      return new Blob(parts,{type});
    }};
  }

  class CacheError extends Error {}
  async function render(options) {
    try { return await run(options); }
    catch (error) {
      if (!(error instanceof CacheError) || !options.optimized || options.signal.aborted) throw error;
      RenderPlan.clear();
      return run({...options,optimized:false});
    }
  }
  async function run({config,scale,studio,project,paint,locate,signal,progress,captionLines,optimized,features={}}) {
    const {video,audio,mp4,lib}=config;
    const {width,height,framerate:fps}=video;
    const duration=studio.length(), total=studio.timeline().frames(fps);
    const plan=optimized && RenderPlan.create(project,video,total,studio.timeline(),captionLines,features);
    const stats={decodeMs:0,paintMs:0,mixMs:0,queueMs:0,muxMs:0,draws:0,reused:0,hits:0,stage:'Rendering'};
    const mix=studio.offlineMix();
    const sink=output(lib);
    // Reserve a front index, stream mdat and backfill moov after both
    // encoders flush. AAC-LC has 1024 samples per packet plus possible priming.
    const fastStart={expectedVideoChunks:total,
      ...(audio?{expectedAudioChunks:Math.ceil(duration*rate/1024)+8}:{})};
    const mux=new lib.Muxer({target:sink.target,
      video:{codec:mp4?'avc':'V_VP8',width,height,frameRate:fps},
      ...(audio?{audio:{codec:mp4?'aac':'A_OPUS',sampleRate:rate,numberOfChannels:2}}:{}),
      firstTimestampBehavior:'offset',...(mp4?{fastStart}:{})});
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.scale(1/scale,1/scale);
    const pictures=new Map(), footage=KomaVideo.reader();
    const release=img=>img.close ? img.close() : img.removeAttribute('src');
    let codecHeader, dispose, v,a,failure,encoded=0,encodedAudio=0;
    const fail=error=>{failure ??= error;};
    const check=()=>{
      signal.throwIfAborted();
      if (failure) throw failure;
      if (ctx.isContextLost?.()) throw Error('Drawing surface lost. Try 720p or close other tabs.');
    };
    const close=()=>{
      for (const encoder of [v,a]) if (encoder && encoder.state!=='closed') encoder.close();
    };
    async function flush(encoder) {
      let timer;
      try {
        await Promise.race([encoder.flush(),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Encoder did not finish. Try real-time recording.')),30000);
        })]);
      } finally { clearTimeout(timer); }
    }
    function write(chunk,meta,cached=false) {
      if (mp4 && meta?.decoderConfig?.description) {
        const header=String(new Uint8Array(meta.decoderConfig.description));
        if (codecHeader && header!==codecHeader && plan) throw new CacheError();
        codecHeader=header;
      }
      const t=performance.now();
      if (chunk.timestamp!==micros(encoded/fps) && plan) throw new CacheError();
      mux.addVideoChunk(chunk,meta);
      stats.muxMs+=performance.now()-t;
      if (!cached && plan) plan.remember(encoded,chunk,meta);
      encoded++;
    }
    async function ready(encoder) {
      const deadline=performance.now()+30000;
      const bound=plan && !plan.low ? 5 : 3;
      while (encoder.encodeQueueSize>=bound) {
        check();
        if (performance.now()>deadline) throw Error('Encoder stalled. Try the real-time recorder.');
        const t=performance.now();
        if (plan && !features.poll) await new Promise(resolve=>{
          function wake(){
            clearTimeout(timer);
            encoder.removeEventListener('dequeue',wake);
            resolve();
          }
          const timer=setTimeout(wake,50);
          encoder.addEventListener('dequeue',wake);
        });
        else await delay(4);
        stats.queueMs+=performance.now()-t;
      }
      check();
    }
    const started=performance.now();
    let lastUpdate=started;
    const update=()=>{
      const seconds=(performance.now()-started)/1000;
      stats.cacheBytes=plan ? plan.usage() : 0;
      progress(encoded,total,seconds,stats);
      lastUpdate=performance.now();
    };
    try {
      signal.addEventListener('abort',close,{once:true});
      check();
      v=new VideoEncoder({error:fail,output:(chunk,meta)=>{
        try { write(chunk,meta); } catch(e) { fail(e); }
      }});
      v.configure(video);
      if (audio) {
        a=new AudioEncoder({error:fail,output:(chunk,meta)=>{
          try { mux.addAudioChunk(chunk,meta); encodedAudio++; } catch(e) { fail(e); }
        }});
        a.configure(audio);
      }
      update();
      let offset=0;
      const samples=Math.round(duration*rate);
      // Feed at most one second ahead of video, in codec-sized packets.
      async function soundBlock() {
        const packet=mp4?1024:960;
        const {frames,pcm,error}=await (nextMix || mixAhead());
        if (error) throw error;
        const base=offset;
        offset+=frames;
        nextMix=plan && !features.serial && offset<samples ? mixAhead() : null;
        for (let j=0;j<frames;j+=packet) {
          await ready(a);
          const n=Math.min(packet,frames-j),data=new Float32Array(n*2);
          if (pcm) for (let ch=0;ch<2;ch++) data.set(pcm.getChannelData(ch).subarray(j,j+n),ch*n);
          const sample=new AudioData({format:'f32-planar',sampleRate:rate,numberOfFrames:n,
            numberOfChannels:2,timestamp:micros((base+j)/rate),data});
          try { a.encode(sample); } finally { sample.close(); }
        }
      }
      let current=-1, lastVisible=null, group;
      let nextImage, nextMix;
      async function decode(index) {
        const src=project.panels[index].image;
        const start=performance.now();
        try {
          if (window.createImageBitmap && /^data:image\/(png|jpeg|webp);base64,/i.test(src)) {
            const body=src.slice(src.indexOf(',')+1);
            const bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(body) :
              Uint8Array.from(atob(body),c=>c.charCodeAt(0));
            return await createImageBitmap(new Blob([bytes]));
          }
          const img=new Image();
          img.src=src;
          await img.decode();
          return img;
        } catch { throw Error('Cannot decode panel '+(index+1)+'. Replace its artwork.'); }
        finally { stats.decodeMs+=performance.now()-start; }
      }
      function prefetch(index) {
        const task={index};
        task.result=decode(index).then(img=>({img}),error=>({error}));
        return task;
      }
      async function picture(index) {
        if (pictures.has(index) || project.panels[index].video) return;
        if (nextImage?.index===index) {
          const {img,error}=await nextImage.result;
          nextImage=null;
          if (error) throw error;
          pictures.set(index,img);
        } else pictures.set(index,await decode(index));
      }
      dispose=()=>{
        nextImage?.result.then(({img})=>{if(img)release(img);});
      };
      function mixAhead() {
        const packet=mp4?1024:960;
        const frames=Math.min(packet*Math.floor(rate/packet),samples-offset);
        const started=performance.now();
        return mix(offset,frames,rate,signal).then(pcm=>{
          stats.mixMs+=performance.now()-started;
          return {pcm,frames};
        },error=>({error}));
      }
      if (audio && plan && !features.serial) nextMix=mixAhead();
      for (let i=0;i<total;i++) {
        check();
        if (audio && offset<samples && offset<=i*rate/fps) await soundBlock();
        let index,part,visible=null;
        if (plan) {
          if (!(i%plan.span)) {
            group=plan.plan(i);
            if (group.hit && encoded<i) await flush(v);
            if (group.hit && encoded!==i) throw new CacheError();
          }
          if (group.hit) {
            const {chunk,meta}=group.hit[i%plan.span];
            write(chunk,meta,true);
            lastVisible=null;
            stats.hits++;
            if (performance.now()-lastUpdate>100) { update(); await delay(0); }
            continue;
          }
          ({index,part,visible}=group.frames[i%plan.span]);
        } else [index,part]=locate(i/fps);
        if (current!==index) {
          current=index;
          for (const [id,img] of pictures) if (id!==index-1) {
            release(img);
            pictures.delete(id);
          }
          const tr=project.panels[index].transition;
          if (index && tr?.durationSec && ['crossfade','dissolve'].includes(tr.type))
            await picture(index-1);
          await picture(index);
          if (plan && !features.serial && !plan.low && index+1<project.panels.length && !project.panels[index+1].video && !nextImage)
            nextImage=prefetch(index+1);
        }
        await ready(v);
        const beforePaint=performance.now();
        if (visible===null || visible!==lastVisible) {
          const source=await footage.at(project,index,part,id=>pictures.get(id));
          check();
          paint(ctx,index,part,source,i/fps);
          stats.draws++;
        } else stats.reused++;
        lastVisible=visible;
        const timestamp=micros(i/fps);
        const frame=new VideoFrame(canvas,{timestamp,duration:micros((i+1)/fps)-timestamp});
        stats.paintMs+=performance.now()-beforePaint;
        try { v.encode(frame,{keyFrame:i%(fps*2)===0}); } finally { frame.close(); }
        if (performance.now()-lastUpdate>125) { update(); await delay(0); }
      }
      while (audio && offset<samples) await soundBlock();
      stats.stage='Finishing';
      await Promise.all([flush(v),a && flush(a)]);
      check();
      if (encoded!==total || (audio && !encodedAudio)) throw Error('Incomplete encoded output. Try real-time recording.');
      mux.finalize();
      update();
      console.info('[KomaFlow] profile',JSON.stringify({...stats,optimized:!!plan,frames:total,elapsedMs:performance.now()-started}));
      return sink.finish(mp4?'video/mp4':'video/webm');
    } finally {
      signal.removeEventListener('abort',close);
      close();
      footage.close();
      dispose?.();
      for (const img of pictures.values()) release(img);
      canvas.width=canvas.height=0;
    }
  }
  return {probe,render};
})();
