import {capture,digest,freshState,idleDelay,resume,writingDays} from './model.js';
import {readState,writeState} from './storage.js';
const $=id=>document.getElementById(id), ink=$('ink'), caption=$('caption'), status=$('status');
const captureDialog=$('capture-dialog'), detail=$('entry-dialog'), form=$('capture-form');
const baseStatus='Saved on this device. AI and Google sync are off.';
let state=freshState(), active=null, timer, inkFrame=0, flashId=null,saving=Promise.resolve(), view='all', selected=null, lock=null, installPrompt=null, writable=true;
try{const stored=await readState();if(stored?.version===1)state=stored;else if(stored!==undefined)throw Error('Unsupported notebook version');}catch{writable=false;message('Local storage is unavailable. Reload before writing.',true);}
caption.value=state.text;
function message(text,warning=false){status.textContent=text;status.classList.toggle('warning',warning);}
function persist(){if(!writable)return;const snapshot=structuredClone(state);saving=saving.catch(()=>{}).then(()=>writeState(snapshot)).catch(()=>message('Could not save on this device. Keep this tab open.',true));}
function draw(canvas,strokes){const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return;const dpr=Math.min(devicePixelRatio||1,3);const w=Math.round(width*dpr), h=Math.round(height*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle=ctx.strokeStyle='#254637';ctx.lineCap=ctx.lineJoin='round';
 for(const stroke of strokes){const [first,...rest]=stroke;if(!first)continue;if(!rest.length){ctx.beginPath();ctx.arc(first.x*width,first.y*height,1+first.p,0,2*Math.PI);ctx.fill();continue;}
 let prev=first;for(let i=0;i<rest.length;i++){const p=rest[i], next=rest[i+1];ctx.lineWidth=1.15+3.1*Math.pow((p.p+prev.p)/2,.8);ctx.beginPath();const sx=i?(prev.x+p.x)/2:prev.x,sy=i?(prev.y+p.y)/2:prev.y;ctx.moveTo(sx*width,sy*height);if(next)ctx.quadraticCurveTo(p.x*width,p.y*height,(p.x+next.x)/2*width,(p.y+next.y)/2*height);else ctx.lineTo(p.x*width,p.y*height);ctx.stroke();prev=p;}}
}
function updateInk(){draw(ink,active?[...state.draft,active.points]:state.draft);$('guide').hidden=!!(state.draft.length||active);$('undo').disabled=!state.draft.length||!writable;$('save').disabled=!(state.draft.length||state.text.trim())||!writable;}
function point(e){const r=ink.getBoundingClientRect();const clamp=x=>Math.max(0,Math.min(1,x));return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height),p:e.pressure>0?e.pressure:.5};}
function requestInk(){if(!inkFrame)inkFrame=requestAnimationFrame(()=>{inkFrame=0;updateInk();});}
function quiet(){clearTimeout(timer);if(writable&&(state.draft.length||state.text.trim())){timer=setTimeout(()=>{if(!active&&!status.classList.contains('warning'))message('Capture ready. AI is off; save it to sort it.');},idleDelay);}}
ink.addEventListener('pointerdown',e=>{if(!writable||active||e.button!==0)return;clearTimeout(timer);if(!status.classList.contains('warning'))message('Writing…');ink.setPointerCapture(e.pointerId);active={id:e.pointerId,points:[point(e)]};updateInk();});
ink.addEventListener('pointermove',e=>{if(active?.id!==e.pointerId)return;const samples=e.getCoalescedEvents?.();for(const p of samples?.length?samples:[e])active.points.push(point(p));requestInk();});
function finish(e){if(active?.id!==e.pointerId)return;if(e.type==='pointerup')active.points.push(point(e));state.draft.push(active.points);active=null;persist();updateInk();quiet();}
for(const event of ['pointerup','pointercancel','lostpointercapture'])ink.addEventListener(event,finish);
new ResizeObserver(updateInk).observe(ink);
caption.disabled=!writable;
caption.addEventListener('input',()=>{state.text=caption.value;persist();updateInk();quiet();});
$('undo').addEventListener('click',()=>{state.draft.pop();persist();updateInk();quiet();});
function focusMode(on){document.body.classList.toggle('focus-mode',on);$('focus').setAttribute('aria-pressed',String(on));$('focus').textContent=on?'Exit focus':'Focus';}
$('focus').addEventListener('click',()=>focusMode(!document.body.classList.contains('focus-mode')));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!captureDialog.open&&!detail.open)focusMode(false);});
$('save').addEventListener('click',()=>{form.reset();$('due-row').hidden=true;captureDialog.showModal();});
$('cancel').addEventListener('click',()=>captureDialog.close());
form.addEventListener('change',()=>{$('due-row').hidden=new FormData(form).get('kind')!=='task';});
form.addEventListener('submit',e=>{e.preventDefault();const fields=new FormData(form);try{
 const saved=capture({kind:fields.get('kind'),text:state.text,strokes:state.draft,due:fields.get('kind')==='task'?fields.get('due'):''});state.records.unshift(saved);flashId=saved.id;state.draft=[];state.text=caption.value='';clearTimeout(timer);captureDialog.close();persist();updateInk();render();if(!status.classList.contains('warning'))message(baseStatus);
 }catch(err){captureDialog.close();message(err.message,true);}});
function title(r){return r.title||`Handwritten ${r.kind}`;}
function open(r){selected=r.id;$('detail-title').textContent=title(r);$('detail-kind').textContent=r.kind;$('detail-date').textContent=r.due?`Due ${r.due}`:new Date(r.createdAt).toLocaleString();$('detail-paper').hidden=!r.strokes.length;$('detail-done').hidden=!writable||r.kind==='note';$('detail-done').textContent=r.done?'Reopen':'Mark done';detail.showModal();if(r.strokes.length)draw($('detail-ink'),r.strokes);}
new ResizeObserver(()=>{if(detail.open&&selected){const r=state.records.find(r=>r.id===selected);if(r?.strokes.length)draw($('detail-ink'),r.strokes);}}).observe($('detail-ink'));
$('detail-close').addEventListener('click',()=>detail.close());
$('detail-done').addEventListener('click',()=>{const r=state.records.find(r=>r.id===selected);if(!r||!writable)return;r.done=!r.done;persist();render();detail.close();});
$('resume').addEventListener('click',()=>{const r=resume(state.records);if(r)open(r);else if(!status.classList.contains('warning'))message('No open breadcrumb yet. Save where you left off as a breadcrumb.');});
function entry(r){const b=document.createElement('button');b.className='entry';b.dataset.kind=r.kind;if(r.id===flashId)b.classList.add('new-entry');b.textContent=title(r);const sub=document.createElement('small');sub.textContent=[r.kind,r.due&&`due ${r.due}`,r.done&&'done'].filter(Boolean).join(' · ');b.append(sub);b.onclick=()=>open(r);return b;}
function empty(text){const p=document.createElement('p');p.className='empty';p.textContent=text;return p;}
function heading(text){const el=document.createElement('h3');el.textContent=text;return el;}
function renderRhythm(){const days=writingDays(state.records), n=days.filter(d=>d.wrote).length;$('rhythm-summary').textContent=n?`${n} writing ${n===1?'day':'days'} this week.`:'Make a mark whenever you have something to keep.';const items=days.map(d=>{const li=document.createElement('li');li.className=`day${d.wrote?' wrote':''}${d.today?' today':''}`;li.setAttribute('aria-label',`${d.date}: ${d.wrote?'wrote':'no capture'}`);const dot=document.createElement('i');dot.setAttribute('aria-hidden','true');const label=document.createElement('span');label.textContent=d.label;li.append(dot,label);return li;});$('rhythm-days').replaceChildren(...items);const latest=resume(state.records);$('resume-preview').textContent=latest?title(latest):'Your latest breadcrumb';}
function render(){renderRhythm();const rows=$('records');rows.replaceChildren();$('library-title').textContent=view==='all'?'Recent captures':'Morning digest';$('count').textContent=`${state.records.length} saved`;
 if(view==='all'){const list=state.records.map(entry);rows.append(...(list.length?list:[empty('Nothing saved yet. Your captures will show up here.')]));}
 else{const d=digest(state.records);rows.append(heading('Today’s three'),...(d.today.length?d.today.map(entry):[empty('No dated tasks due today.')]));rows.append(heading('Left unfinished yesterday'),...((d.yesterday.length||d.breadcrumb)?[...d.yesterday.map(entry),...(d.breadcrumb?[entry(d.breadcrumb)]:[])]:[empty('Nothing recorded for yesterday.')]));}flashId=null;}
for(const button of document.querySelectorAll('[data-view]'))button.addEventListener('click',()=>{view=button.dataset.view;for(const b of document.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b===button));render();});
async function keepAwake(){if(!state.keepAwake||document.hidden||lock||!navigator.wakeLock)return;try{lock=await navigator.wakeLock.request('screen');if(!state.keepAwake){await lock.release();lock=null;return;}lock.addEventListener('release',()=>{lock=null;awakeLabel();});}catch{if(!status.classList.contains('warning'))message('This device couldn’t keep the screen awake right now.');}awakeLabel();}
function awakeLabel(){$('awake').setAttribute('aria-pressed',String(state.keepAwake));$('awake').textContent=lock?'Awake':state.keepAwake?'Keep awake: on':'Keep awake';}
$('awake').disabled=!navigator.wakeLock||!writable;
$('awake').addEventListener('click',async()=>{state.keepAwake=!state.keepAwake;persist();if(state.keepAwake)await keepAwake();else if(lock)await lock.release();awakeLabel();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void keepAwake();if(view==='digest')render();}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').addEventListener('click',async()=>{if(!installPrompt)return;await installPrompt.prompt();installPrompt=null;$('install').hidden=true;});
window.addEventListener('appinstalled',()=>{$('install').hidden=true;});
const standaloneAndroid=location.hostname==='appassets.androidplatform.net';
if(standaloneAndroid){$('awake').hidden=true;}
if('serviceWorker' in navigator&&!standaloneAndroid)navigator.serviceWorker.register('/sw.js').catch(()=>{if(!status.classList.contains('warning'))message('Offline app setup unavailable in this browser.');});
updateInk();render();awakeLabel();void keepAwake();
