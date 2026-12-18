// Read ordinary single-disk ZIPs locally. Nothing is extracted to disk.
async function readEpisodeZip(file) {
  const limit = 64 * 1024 * 1024;
  if (file.size > limit) throw Error('ZIP exceeds the 64 MiB mobile limit.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = i => view.getUint16(i, true);
  const u32 = i => view.getUint32(i, true);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const check = condition => {
    if (!condition) throw Error('Invalid or damaged ZIP. Rebuild the package and try again.');
  };
  let end = bytes.length - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end+20) !== bytes.length)) end--;
  check(end >= min);
  const count = u16(end+10);
  let cursor = u32(end+16);
  const directory = cursor;
  if (count > 512 || u32(end+4) || u16(end+8) !== count || directory === 0xffffffff)
    throw Error('Use a single standard ZIP with up to 512 entries, without ZIP64.');
  check(directory + u32(end+12) === end);
  let total = 0;
  const entries = [];
  const seen = new Set();
  for (let i=0; i<count; i++) {
    check(cursor+46 <= end && u32(cursor) === 0x02014b50);
    const flags = u16(cursor+8), method = u16(cursor+10);
    const crc = u32(cursor+16), compressed = u32(cursor+20), size = u32(cursor+24);
    const local = u32(cursor+42), length = u16(cursor+28);
    const name = decoder.decode(bytes.subarray(cursor+46,cursor+46+length));
    cursor += 46 + length + u16(cursor+30) + u16(cursor+32);
    check(cursor <= end);
    if (flags & 1 || ![0,8].includes(method)) throw Error('Use an unencrypted ZIP with Store or Deflate compression.');
    const path = name.replaceAll('\\','/').replace(/^(\.\/)+/,'').normalize();
    if (/^(\/|[a-z]:)|[\x00-\x1f]/i.test(path) || path.split('/').includes('..'))
      throw Error('Unsafe ZIP path. Use relative paths inside the episode folder.');
    if (path.endsWith('/') || /(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(path)) continue;
    if (seen.has(path.toLowerCase())) throw Error('Duplicate ZIP path: '+path);
    seen.add(path.toLowerCase());
    total += size;
    if (total > limit) throw Error('Unpacked episode exceeds 64 MiB. Reduce the size of your assets.');
    check(local+30 <= directory && u32(local) === 0x04034b50 && u16(local+8) === method);
    const start = local+30+u16(local+26)+u16(local+28);
    check(start+compressed <= directory && (method || size === compressed));
    entries.push({path,method,crc,size,start,compressed});
  }
  check(cursor === end);
  const manifests = entries.filter(e=>/(^|\/)episode\.json$/i.test(e.path));
  if (manifests.length !== 1) throw Error('Include exactly one episode.json in the ZIP.');
  const manifest = manifests[0];
  const folder = manifest.path.slice(0,manifest.path.lastIndexOf('/')+1);
  const table = Uint32Array.from({length:256},(_,n)=>{
    for (let i=0;i<8;i++) n = (n>>>1) ^ ((n&1) ? 0xedb88320 : 0);
    return n;
  });
  async function unpack(entry) {
    const {start,compressed,method,size,crc} = entry;
    let result = bytes.subarray(start,start+compressed);
    if (method === 8) {
      if (!window.DecompressionStream) throw Error('Use current Chrome or make a ZIP without compression.');
      const stream = new Blob([result]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      result = new Uint8Array(size);
      let offset = 0;
      try {
        while (true) {
          const {done,value} = await reader.read();
          if (done) break;
          check(offset+value.length <= size);
          result.set(value,offset);
          offset += value.length;
        }
        check(offset === size);
      } finally { await reader.cancel().catch(()=>{}); }
    }
    let sum = 0xffffffff;
    for (const byte of result) sum = (sum>>>8) ^ table[(sum^byte)&255];
    check(((~sum)>>>0) === crc);
    return result;
  }
  const text = decoder.decode(await unpack(manifest));
  const types = {jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',
    avif:'image/avif',gif:'image/gif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',
    opus:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac',flac:'audio/flac',vtt:'text/vtt',srt:'text/plain'};
  const paths = new Set();
  const files = [];
  for (const entry of entries) {
    if (entry === manifest) continue;
    const path = entry.path.startsWith(folder) ? entry.path.slice(folder.length) : entry.path;
    if (paths.has(path.toLowerCase())) throw Error('Ambiguous package path: '+path);
    paths.add(path.toLowerCase());
    const ext = path.split('.').pop().toLowerCase();
    const type = Object.hasOwn(types,ext) ? types[ext] : 'application/octet-stream';
    files.push({path,file:new File([await unpack(entry)],path,{type})});
  }
  return {text,files};
}
