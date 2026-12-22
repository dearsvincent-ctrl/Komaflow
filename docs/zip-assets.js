// Store already compressed media byte-for-byte. Compute CRC while its bytes are hot.
const zipAssets=(()=>{
  const table=Uint32Array.from({length:256},(_,n)=>{
    for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  function update(crc,bytes) {
    let state=crc|0;
    for (let j=0;j<bytes.length;j++) state=(state>>>8)^table[(state^bytes[j])&255];
    return state;
  }
  async function checksum(blob,signal) {
    let crc=-1;
    if (blob.size<=524288) return update(crc,new Uint8Array(await blob.arrayBuffer()));
    const reader=blob.stream().getReader();
    try {
      for (;;) {
        signal?.throwIfAborted();
        const {done,value}=await reader.read();
        if (done) return crc;
        crc=update(crc,value);
      }
    } finally { await reader.cancel().catch(()=>{}); }
  }
  async function legacyBlob(src,signal) {
    // A pre-upgrade project can contain one enormous data URL. Avoid sending
    // that string to a worker or allocating an atob copy of the entire file.
    const comma=src.indexOf(',');
    if (!src.slice(0,comma).endsWith(';base64')) return;
    const chunks=[];
    for (let i=comma+1;i<src.length;i+=524288) {
      signal.throwIfAborted();
      const block=src.slice(i,i+524288);
      if (Uint8Array.fromBase64) chunks.push(new Blob([Uint8Array.fromBase64(block)]));
      else chunks.push(new Blob([Uint8Array.from(atob(block),c=>c.charCodeAt(0))]));
      if (chunks.length%16===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    return new Blob(chunks);
  }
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
    return {blob:new Blob([bytes]),crc:update(-1,bytes)};
  }
  if (typeof document==='undefined') {
    self.onmessage=e=>self.postMessage(e.data.map(pack));
    return;
  }
  const cache=new Map();
  let size=0;
  async function prepare(entries,signal,progress,emit) {
    const start=performance.now();
    let worker,hits=0,index=0,total=0;
    const items=[...entries.values()];
    try {
      while (index<items.length) {
        signal.throwIfAborted();
        const batch=[],first=index;
        let cost=0;
        while (index<items.length && cost<1024*1024 && batch.length<128) {
          const item=items[index++], prior=cache.get(item.src);
          let native=MediaStore.get(item.src);
          if (typeof item.src==='string' && item.src.length>2*1048576)
            native=await legacyBlob(item.src,signal);
          if (native) {
            item.blob=native;
            item.crc=await checksum(native,signal);
            cost+=native.size;
            total+=native.size;
          } else if (prior) {Object.assign(item,prior);hits++;total+=prior.blob.size;}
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
        for (let i=first;i<index;i++) {
          await emit(items[i]);
          delete items[i].blob;
        }
        progress(index,items.length+1);
        if (performance.now()-start>30 && !worker) await new Promise(resolve=>setTimeout(resolve,0));
      }
      signal.throwIfAborted();
      console.info('[KomaFlow] profile',JSON.stringify({zipStoreMs:performance.now()-start,hits,files:index,bytes:total}));
    } finally {worker?.terminate();}
  }
  return {prepare,checksum,clear(){cache.clear();size=0;}};
})();
