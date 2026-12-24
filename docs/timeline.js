// Keep project numbers untouched. Sum their decimal representations before converting
// each absolute boundary to a browser clock value. No rounded frame durations in the model.
const EpisodeTime=(()=>{
  function decimal(n) {
    const [digits,exp='0']=String(n).split('e');
    const places=(digits.split('.')[1]?.length||0)-Number(exp);
    return [BigInt(digits.replace('.','')),places];
  }
  const seconds=(ticks,scale)=>Number(ticks+'e'+(-scale));
  function add(a,b) {
    if (!a || !b) return a+b;
    const [x,i]=decimal(a),[y,j]=decimal(b),k=Math.max(i,j);
    return seconds(x*10n**BigInt(k-i)+y*10n**BigInt(k-j),k);
  }
  function build(panels) {
    const parts=panels.map(p=>decimal(p.durationSec));
    const scale=parts.reduce((k,v)=>Math.max(k,v[1]),0);
    const unit=10n**BigInt(scale);
    let ticks=0n;
    const starts=[0], ids=new Map();
    for (const [i,[value,places]] of parts.entries()) {
      ticks+=value*10n**BigInt(scale-places);
      starts.push(seconds(ticks,scale));
      ids.set(panels[i].id,i);
    }
    function locate(time) {
      let lo=0,hi=panels.length;
      while (hi-lo>1) {
        const mid=Math.floor((hi+lo)/2);
        if (time>=starts[mid]) lo=mid;
        else hi=mid;
      }
      return [lo,Math.min(1,Math.max(0,(time-starts[lo])/(panels[lo]?.durationSec||1)))];
    }
    return {starts,ids,locate,end:starts.at(-1),
      frames:fps=>Number((ticks*BigInt(fps)+unit-1n)/unit)};
  }
  function snapshot(p) {
    const t=build(p.panels);
    return {
      panels:p.panels.map(({id,durationSec},i)=>({id,durationSec,start:t.starts[i]})),
      clips:(p.audio?.clips||[]).map(({id,panelId=null,startSec,offsetSec=0,durationSec})=>({
        id,panelId,startSec,offsetSec,durationSec,
        start:add(panelId==null?0:t.starts[t.ids.get(panelId)],startSec)
      })),end:t.end
    };
  }
  function compare(before,after) {
    const lines=[];
    const delta=(a,b)=>{const n=add(b,-a);return (n>0?'+':'')+n+' s';};
    for (const [field,label] of [['panels','Panel'],['clips','Audio']]) {
      const old=new Map(before[field].map(v=>[v.id,v]));
      for (const v of after[field]) {
        const a=old.get(v.id);
        const name=label+' '+v.id;
        if (!a) { lines.push(name+' added'); continue; }
        old.delete(v.id);
        if (a.panelId!==v.panelId) lines.push(name+' anchor '+(a.panelId??'absolute')+' → '+(v.panelId??'absolute'));
        for (const [k,text] of [['durationSec','duration'],['start','episode start'],['startSec','stored start'],['offsetSec','source offset']]) {
          if (a[k]!==v[k]) lines.push(name+' '+text+' '+a[k]+' → '+v[k]+' s ('+delta(a[k],v[k])+')');
        }
      }
      for (const id of old.keys()) lines.push(label+' '+id+' removed');
    }
    const prefix=before.panels.every((v,i)=>after.panels[i]?.id===v.id);
    const priorEnd=after.panels[before.panels.length]?.start??after.end;
    return ['Total length '+before.end+' → '+after.end+' s ('+delta(before.end,after.end)+')',
      prefix?'Cumulative change across original panels '+delta(before.end,priorEnd):'Panel order or membership changed.',
      ...(lines.length?lines:['No timing changes.'])].join('\n');
  }
  return {add,build,snapshot,compare};
})();

function bindIntegrity(project) {
  const $=id=>document.getElementById(id), key='komaflow-timing-reference-v1';
  let reference;
  try { reference=JSON.parse(localStorage.getItem(key)); } catch {}
  function info() {
    $('timingSource').textContent=reference ?
      'Reference · '+reference.data.panels.length+' panels · '+reference.date :
      'Pin approved timing before editing, appending or updating. No media is copied.';
  }
  info();
  $('pinTiming').onclick=()=>{
    const p=project();
    if (!p.panels.length) return $('timingReport').textContent='Open a project first.';
    if (reference && !confirm('Replace the timing reference? Your project and saves will stay unchanged.')) return;
    reference={offset:Production.layout(p).offset,date:new Date().toLocaleString(),data:EpisodeTime.snapshot(p)};
    info();
    try {
      localStorage.setItem(key,JSON.stringify(reference));
      $('timingReport').textContent='Timing reference saved on this device.';
    } catch { $('timingReport').textContent='Storage unavailable. Reference lasts only in this tab.'; }
  };
  $('checkTiming').onclick=()=>{
    $('timingReport').textContent=reference ? EpisodeTime.compare(reference.data,EpisodeTime.snapshot(project())) + (project().komaflowSequences || reference.offset ? "\nMain local timing compared independently. Global Intro offset " + (reference.offset||0) + " → " + Production.layout(project()).offset + " s." : "") :
      'Pin a timing reference first.';
  };
}
