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
    return {target,finish:type=>new Blob(pages,{type})};
  }

  async function render({config,scale,studio,project,paint,locate,signal,progress}) {
    const {video,audio,mp4,lib}=config;
    const {width,height,framerate:fps}=video;
    const duration=studio.length(), total=Math.ceil(duration*fps-1e-7);
    const mix=studio.offlineMix();
    const sink=output(lib);
    const mux=new lib.Muxer({target:sink.target,
      video:{codec:mp4?'avc':'V_VP8',width,height,frameRate:fps},
      ...(audio?{audio:{codec:mp4?'aac':'A_OPUS',sampleRate:rate,numberOfChannels:2}}:{}),
      firstTimestampBehavior:'offset',...(mp4?{fastStart:'fragmented'}:{})});
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.scale(1/scale,1/scale);
    const pictures=new Map();
    const release=img=>img.close ? img.close() : img.removeAttribute('src');
    let v,a,failure,encoded=0,encodedAudio=0;
    const fail=error=>{failure ??= error;};
    const check=()=>{
      signal.throwIfAborted();
      if (failure) throw failure;
      if (ctx.isContextLost?.()) throw Error('Drawing surface lost. Try 720p or close other tabs.');
    };
    const close=()=>{
      for (const encoder of [v,a]) if (encoder && encoder.state!=='closed') encoder.close();
    };
    async function ready(encoder) {
      const deadline=performance.now()+30000;
      while (encoder.encodeQueueSize>=3) {
        check();
        if (performance.now()>deadline) throw Error('Encoder stalled. Try the real-time recorder.');
        await delay(4);
      }
      check();
    }
    const started=performance.now();
    let lastUpdate=started;
    const update=()=>{
      const seconds=(performance.now()-started)/1000;
      progress(encoded,total,seconds);
      lastUpdate=performance.now();
    };
    try {
      signal.addEventListener('abort',close,{once:true});
      check();
      v=new VideoEncoder({error:fail,output:(chunk,meta)=>{
        try { mux.addVideoChunk(chunk,meta); encoded++; } catch(e) { fail(e); }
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
        const frames=Math.min(packet*Math.floor(rate/packet),samples-offset);
        const pcm=await mix(offset,frames,rate,signal);
        for (let j=0;j<frames;j+=packet) {
          await ready(a);
          const n=Math.min(packet,frames-j),data=new Float32Array(n*2);
          if (pcm) for (let ch=0;ch<2;ch++) data.set(pcm.getChannelData(ch).subarray(j,j+n),ch*n);
          const sample=new AudioData({format:'f32-planar',sampleRate:rate,numberOfFrames:n,
            numberOfChannels:2,timestamp:micros((offset+j)/rate),data});
          try { a.encode(sample); } finally { sample.close(); }
        }
        offset+=frames;
      }
      let current=-1;
      for (let i=0;i<total;i++) {
        check();
        if (audio && offset<samples && offset<=i*rate/fps) await soundBlock();
        const [index,part]=locate(i/fps);
        if (current!==index) {
          current=index;
          for (const [id,img] of pictures) if (id!==index-1) {
            release(img);
            pictures.delete(id);
          }
          const src=project.panels[index].image;
          try {
            if (window.createImageBitmap && /^data:image\/(png|jpeg|webp);base64,/i.test(src)) {
              const body=src.slice(src.indexOf(',')+1);
              const bytes=Uint8Array.fromBase64 ? Uint8Array.fromBase64(body) :
                Uint8Array.from(atob(body),c=>c.charCodeAt(0));
              const blob=new Blob([bytes]);
              pictures.set(index,await createImageBitmap(blob));
            } else {
              const img=new Image();
              pictures.set(index,img);
              img.src=src;
              await img.decode();
            }
          } catch { throw Error('Cannot decode panel '+(index+1)+'. Replace its artwork.'); }
        }
        await ready(v);
        paint(ctx,index,part,id=>pictures.get(id));
        const timestamp=micros(i/fps);
        const frame=new VideoFrame(canvas,{timestamp,duration:micros((i+1)/fps)-timestamp});
        try { v.encode(frame,{keyFrame:i%(fps*2)===0}); } finally { frame.close(); }
        if (performance.now()-lastUpdate>125) { update(); await delay(0); }
      }
      while (audio && offset<samples) await soundBlock();
      let timer;
      try {
        await Promise.race([Promise.all([v.flush(),a?.flush()]),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Encoder did not finish. Try real-time recording.')),30000);
        })]);
      } finally { clearTimeout(timer); }
      check();
      if (encoded!==total || (audio && !encodedAudio)) throw Error('Incomplete encoded output. Try real-time recording.');
      mux.finalize();
      update();
      return sink.finish(mp4?'video/mp4':'video/webm');
    } finally {
      signal.removeEventListener('abort',close);
      close();
      for (const img of pictures.values()) release(img);
      canvas.width=canvas.height=0;
    }
  }
  return {probe,render};
})();
