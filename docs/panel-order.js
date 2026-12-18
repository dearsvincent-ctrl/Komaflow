// Order is editorial. Keep panel object identities, IDs and audio offsets intact.
function createPanelOrder({project, current, select, stop, refresh, toast, picker, readImage, makePanel, asset}) {
  const $ = id => document.getElementById(id);
  const panels = () => project().panels;
  const history = [];
  const dialog = $('panelActions');
  const grid = $('panelGrid');
  const main = document.querySelector('main');
  let target;
  const label = i => 'Panel '+(i+1);

  function controls() {
    $('orderBar').classList.toggle('hidden',!panels().length);
    $('openActions').textContent = label(current())+' · Move / insert';
    $('undoOrder').disabled = !history.length;
    $('undoOrder').textContent = history.at(-1)?.insert ? 'Undo insert' : 'Undo move';
  }
  function reset() {
    history.length=0;
    target=null;
    $('syncAlert').hidden=true;
    controls();
  }

  // Only the interval from the first to the last changed panel can change sound alignment.
  function warn(before,after) {
    const clips=project().audio?.clips || [];
    const box=$('syncAlert');
    box.hidden=true;
    let first=0, left=0;
    while (first<before.length && before[first]===after[first]) left+=before[first++].durationSec;
    let last=before.length;
    if (before.length===after.length) {
      while (last>first && before[last-1]===after[last-1]) last--;
    }
    const span=before.length>=after.length ? before.slice(first,last) : after.slice(first);
    const right=left+span.reduce((n,p)=>n+p.durationSec,0);
    const affected=clips.filter(c=>c.panelId==null && c.startSec<right-1e-6 &&
      c.startSec+c.durationSec>left+1e-6);
    if (!affected.length) return;
    const names=affected.slice(0,2).map(c=>c.file.split('/').pop()).join(', ');
    $('syncMessage').textContent='Check sync in Audio. '+affected.length+' fixed-time clip'+
      (affected.length===1?' stayed':'s stayed')+' in place while panels shifted ('+names+
      (affected.length>2?'…':'')+').';
    box.hidden=false;
  }
  $('dismissSync').onclick=()=>{ $('syncAlert').hidden=true; };

  function commit(before,focus,message) {
    panels().forEach((p,i)=>p.order=i+1);
    select(panels().indexOf(focus));
    warn(before,panels());
    if ($('tab-panels').classList.contains('hidden')) document.querySelector('[data-tab=panels]').click();
    refresh();
    const card=grid.children[current()];
    card?.scrollIntoView({block:'center'});
    toast(message);
  }
  function move(panel,index,insert=false,poolIndex=-1) {
    stop(false);
    const list=panels(), from=list.indexOf(panel);
    if (!Number.isInteger(index) || index<0 || index>=list.length+Number(insert) ||
        (insert ? from!==-1 : from===-1)) return toast('Select a valid panel position.');
    if (from===index) return toast('Already at '+label(index));
    const before=list.slice();
    history.push({panel,from,insert,poolIndex,previous:list[current()]});
    if (history.length>30) history.shift();
    if (!insert) list.splice(from,1);
    if (poolIndex>=0) project().unassigned.splice(poolIndex,1);
    list.splice(index,0,panel);
    commit(before,panel,insert ? 'Inserted as '+label(index) : label(from)+' moved to '+(index+1));
  }
  $('undoOrder').onclick=()=>{
    const change=history.at(-1);
    if (!change) return;
    stop(false);
    const {panel,from,insert,previous,poolIndex}=change;
    const list=panels(), index=list.indexOf(panel);
    if (index<0) return reset();
    if (insert && project().audio?.clips.some(c=>c.panelId===panel.id))
      return toast('Move or unanchor audio on this panel before undoing its insertion.');
    const before=list.slice();
    history.pop();
    list.splice(index,1);
    if (insert) {
      // Return the complete panel to Import so later edits and local files survive undo.
      const pool=project().unassigned ??= [];
      pool.splice(poolIndex<0 ? pool.length : poolIndex,0,panel);
    } else list.splice(from,0,panel);
    commit(before,insert ? previous : panel,insert ? 'Artwork returned to Import' : 'Panel move undone');
  };

  function open(i) {
    stop(false);
    target=panels()[i];
    if (!target) return;
    $('actionTitle').textContent=label(i)+' of '+panels().length;
    const list=$('movePosition');
    list.replaceChildren(...panels().map((p,j)=>new Option(String(j+1),String(j+1))));
    list.value=String(i+1);
    $('movePanel').disabled=panels().length===1;
    dialog.showModal();
  }
  $('openActions').onclick=()=>open(current());
  $('closeActions').onclick=()=>dialog.close();
  $('movePanel').onclick=()=>{
    dialog.close();
    move(target,Number($('movePosition').value)-1);
  };
  for (const [id,offset] of [['beforeInput',0],['afterInput',1]]) {
    picker(id,'Insert failed',async ([file])=>{
      dialog.close();
      const index=panels().indexOf(target);
      if (index<0) throw Error('Select a panel first.');
      const image=await readImage(file);
      move(makePanel({image,assetPath:file.name}),index+offset,true);
    });
  }

  function poolControls() {
    const pool=project().unassigned || [];
    $('insertPool').classList.toggle('hidden',!pool.length || !panels().length);
    const artwork=$('poolArtwork'), position=$('poolPosition');
    artwork.replaceChildren(...pool.map((p,i)=>new Option((i+1)+' · '+asset(p),String(i))));
    position.replaceChildren(...Array.from({length:panels().length+1},(_,i)=>
      new Option((i+1)+(i===0?' · First':i===panels().length?' · Last':' · After panel '+i),String(i+1))));
    position.value=String(Math.min(current()+2,panels().length+1));
    artwork.onchange=()=>{
      const p=pool[artwork.value];
      if (p) $('poolPreview').src=p.image;
      else $('poolPreview').removeAttribute('src');
    };
    artwork.onchange();
    $('approveInsert').onclick=()=>{
      const i=Number(artwork.value);
      if (pool[i]) move(makePanel(pool[i]),Number(position.value)-1,true,i);
    };
  }

  // Native HTML drag events are unreliable on mobile. Only the grip captures
  // touches, leaving the thumbnail available for ordinary scrolling and selection.
  function handle(card,i) {
    const grip=document.createElement('button');
    grip.className='grip';
    grip.type='button';
    grip.setAttribute('aria-label','Move or insert at '+label(i));
    grip.innerHTML='<svg width="20" height="24" viewBox="0 0 20 24" fill="currentColor" aria-hidden="true">'+
      [5,12,19].flatMap(y=>[6,14].map(x=>'<circle cx="'+x+'" cy="'+y+'" r="2"/>')).join('')+'</svg>';
    grip.onclick=e=>{e.stopPropagation(); if (e.detail===0) open(i);};
    grip.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
    grip.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0 || grid.classList.contains('sorting')) return;
      e.stopPropagation();
      stop(false);
      const panel=panels()[i];
      grip.setPointerCapture(e.pointerId);
      let x=e.clientX,y=e.clientY,frame,drag=false,destination=null;
      const hint=$('dropHint');
      const update=()=>{
        const rect=main.getBoundingClientRect();
        if (x>=rect.left && x<=rect.right && y>=rect.top && y<=rect.bottom) {
          const edge=Math.min(48,rect.height/4);
          main.scrollTop+=Math.ceil(Math.max(0,y-rect.bottom+edge)/4)-Math.ceil(Math.max(0,rect.top+edge-y)/4);
        }
        const r=grid.getBoundingClientRect();
        let next=null;
        if (x>=r.left && x<=r.right && y>=Math.max(rect.top,r.top) && y<=Math.min(rect.bottom,r.bottom)) {
          for (const child of grid.children) {
            const b=child.getBoundingClientRect();
            if (x>=b.left-5 && x<=b.right+5 && y>=b.top-5 && y<=b.bottom+5) {next=child;break;}
          }
        }
        if (next!==destination) {
          destination?.classList.remove('drop-target');
          destination=next;
          destination?.classList.add('drop-target');
        }
        hint.textContent=destination ? 'Move '+(i+1)+' to '+(Number(destination.dataset.index)+1) : 'Release to cancel';
        hint.style.left=clamp(x,82,innerWidth-82)+'px';
        hint.style.top=Math.max(8,y-65)+'px';
      };
      const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
      const loop=()=>{update();frame=requestAnimationFrame(loop);};
      grip.onpointermove=ev=>{
        x=ev.clientX;y=ev.clientY;
        if (!drag && Math.hypot(x-e.clientX,y-e.clientY)>7) {
          drag=true;
          grid.classList.add('sorting');
          card.classList.add('moving-panel');
          hint.hidden=false;
          loop();
        }
      };
      const finish=ev=>{
        if (drag && ev.type==='pointerup') { x=ev.clientX;y=ev.clientY;update(); }
        cancelAnimationFrame(frame);
        grid.classList.remove('sorting');
        card.classList.remove('moving-panel');
        destination?.classList.remove('drop-target');
        hint.hidden=true;
        grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
        if (ev.type!=='pointerup') return;
        if (!drag) open(i);
        else if (destination) move(panel,Number(destination.dataset.index));
      };
      grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish;
    };
    card.dataset.index=i;
    card.append(grip);
  }
  return {controls,reset,handle,poolControls};
}
