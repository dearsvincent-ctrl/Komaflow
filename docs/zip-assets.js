// Store already compressed media byte-for-byte. Compute CRC while its bytes are hot.
const zipAssets=(()=>{
  const table=Uint32Array.from({length:256},(_,n)=>{
    for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  function pack(src) {
    let bytes;
    if (typeof src==='string') {
      const comma=src.indexOf(','),body=src.slice(comma+1);
      if (!src.slice(0,comma).endsWith(';base64')) bytes=new TextEncoder().encode(decodeURIComponent(body));
      else if (Uint8Array.fromBase64) bytes=Uint8Array.fromBase64(body);
      else {
        const raw=atob(body);
        bytes=new Uint8Array(raw.length);
        for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
      }
    } else bytes=src;
    let crc=0xffffffff;
    for (let i=0;i<bytes.length;i++) crc=(crc>>>8)^table[(crc^bytes[i])&255];
    return {blob:new Blob([bytes]),crc};
  }
  if (typeof document==='undefined') {
    self.onmessage=e=>self.postMessage(e.data.map(pack));
    return;
  }
  const cache=new Map();
  let size=0;
  async function prepare(entries,signal,progress) {
    const start=performance.now();
    let worker,hits=0,index=0,total=0;
    const items=[...entries.values()];
    try {
      while (index<items.length) {
        signal.throwIfAborted();
        const batch=[];
        let cost=0;
        while (index<items.length && cost<1024*1024 && batch.length<128) {
          const item=items[index++], prior=cache.get(item.src);
          if (prior) {Object.assign(item,prior);hits++;total+=prior.blob.size;}
          else {batch.push(item);cost+=item.src.length;}
        }
        if (batch.length) {
          const sources=batch.map(item=>item.src);
          let result;
          if (window.Worker && location.protocol!=='file:' && cost>256*1024) {
            try {
              worker ??= new Worker('./zip-assets.js');
              result=await new Promise((resolve,reject)=>{
                const cancel=()=>reject(signal.reason);
                signal.addEventListener('abort',cancel,{once:true});
                worker.onmessage=e=>{signal.removeEventListener('abort',cancel);resolve(e.data);};
                worker.onerror=e=>{signal.removeEventListener('abort',cancel);e.preventDefault();reject(Error('Worker unavailable'));};
                worker.postMessage(sources);
              });
            } catch { signal.throwIfAborted(); worker?.terminate(); worker=null; }
          }
          result ??= sources.map(pack);
          batch.forEach((item,i)=>{
            const packed=result[i];
            Object.assign(item,packed);
            total+=item.blob.size;
            if (typeof item.src==='string' && !cache.has(item.src) && packed.blob.size<=32*1024*1024) {
              cache.set(item.src,packed);
              size+=packed.blob.size;
              while (size>32*1024*1024) {
                const oldest=cache.keys().next().value;
                size-=cache.get(oldest).blob.size;
                cache.delete(oldest);
              }
            }
          });
        }
        if (total>64*1024*1024) throw Error('Backup exceeds 64 MiB. Download JSON instead.');
        progress(index,items.length+1);
        if (performance.now()-start>30 && !worker) await new Promise(resolve=>setTimeout(resolve,0));
      }
      signal.throwIfAborted();
      console.info('[KomaFlow] profile',JSON.stringify({zipStoreMs:performance.now()-start,hits,files:index,bytes:total}));
    } finally {worker?.terminate();}
  }
  return {prepare,clear(){cache.clear();size=0;}};
})();
