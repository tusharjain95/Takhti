import {capture,digest,freshState,idleDelay,resume,writingDays} from './model.js';
import {readState,writeState} from './storage.js';
import {noteToPdf} from './export.mjs';
const $=id=>document.getElementById(id), ink=$('ink'), caption=$('caption'), status=$('status');
const captureDialog=$('capture-dialog'), detail=$('entry-dialog'), form=$('capture-form');
const baseStatus='Saved on this device. AI and Google sync are off.';
let tab='breadcrumb', state=freshState(), active=null, timer, inkFrame=0, flashId=null,saving=Promise.resolve(), view='all', selected=null, lock=null, installPrompt=null, writable=true, cloud=null, draftEpoch=0, visionAllowedForDraft=false;
try{const stored=await readState();if(stored?.version===1)state=stored;else if(stored!==undefined)throw Error('Unsupported notebook version');}catch{writable=false;message('Local storage is unavailable. Reload before writing.',true);}
caption.value=state.text;
function message(text,warning=false){status.textContent=text;status.classList.toggle('warning',warning);}
function persist(){if(!writable)return Promise.resolve(false);const snapshot=structuredClone(state);saving=saving.then(()=>writeState(snapshot)).then(()=>true,()=>{message('Could not save on this device. Keep this tab open.',true);return false;});return saving;}
function draw(canvas,strokes){const {width,height}=canvas.getBoundingClientRect();if(!width||!height)return;const dpr=Math.min(devicePixelRatio||1,3);const w=Math.round(width*dpr), h=Math.round(height*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle=ctx.strokeStyle='#254637';ctx.lineCap=ctx.lineJoin='round';
 for(const stroke of strokes){const [first,...rest]=stroke;if(!first)continue;if(!rest.length){ctx.beginPath();ctx.arc(first.x*width,first.y*height,1+first.p,0,2*Math.PI);ctx.fill();continue;}
 let prev=first;for(let i=0;i<rest.length;i++){const p=rest[i], next=rest[i+1];ctx.lineWidth=1.15+3.1*Math.pow((p.p+prev.p)/2,.8);ctx.beginPath();const sx=i?(prev.x+p.x)/2:prev.x,sy=i?(prev.y+p.y)/2:prev.y;ctx.moveTo(sx*width,sy*height);if(next)ctx.quadraticCurveTo(p.x*width,p.y*height,(p.x+next.x)/2*width,(p.y+next.y)/2*height);else ctx.lineTo(p.x*width,p.y*height);ctx.stroke();prev=p;}}
}
function updateInk(){draw(ink,active?[...state.draft,active.points]:state.draft);$('guide').hidden=!!(state.draft.length||active);$('undo').disabled=!state.draft.length||!writable;$('save').disabled=!(state.draft.length||state.text.trim())||!writable;}
function point(e){const r=ink.getBoundingClientRect();const clamp=x=>Math.max(0,Math.min(1,x));return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height),p:e.pressure>0?e.pressure:.5};}
function requestInk(){if(!inkFrame)inkFrame=requestAnimationFrame(()=>{inkFrame=0;updateInk();});}
function quiet(){clearTimeout(timer);if(writable&&(state.draft.length||state.text.trim())){const epoch=draftEpoch;timer=setTimeout(()=>{
 if(active||epoch!==draftEpoch)return;
 if(visionAllowedForDraft&&cloud?.visionEnabled())void cloud.idle({strokes:state.draft,epoch,current:()=>!active&&draftEpoch===epoch&&visionAllowedForDraft});
 else if(!status.classList.contains('warning'))message('Capture ready. Save it to sort it.');
},idleDelay);}}
function cancelVision(){visionAllowedForDraft=false;draftEpoch++;}
function finishCapture(record){
 state.records.unshift(record);flashId=record.id;state.draft=[];state.text=caption.value='';clearTimeout(timer);cancelVision();const epoch=draftEpoch;const saved=persist();updateInk();render();cloud?.saved(record);
 if(!status.classList.contains('warning'))message('Saving on this device…');
 void saved.then(ok=>{if(ok&&epoch===draftEpoch&&!status.classList.contains('warning'))message(cloud?.summary?.()||baseStatus);});
}
function autoSave(result){if(!visionAllowedForDraft||active||!state.draft.length)return;
 try{finishCapture(capture({kind:result.kind,text:result.title,strokes:state.draft,due:result.dueDate}));}
 catch{message('Could not sort automatically. Your draft is still here.');}
}

ink.addEventListener('pointerdown',e=>{if(!writable||active||e.button!==0)return;clearTimeout(timer);draftEpoch++;if(!state.draft.length&&!state.text.trim())visionAllowedForDraft=cloud?.visionEnabled()===true;else if(!cloud?.visionEnabled())visionAllowedForDraft=false;if(!status.classList.contains('warning'))message('Writing…');ink.setPointerCapture(e.pointerId);active={id:e.pointerId,points:[point(e)]};updateInk();});
ink.addEventListener('pointermove',e=>{if(active?.id!==e.pointerId)return;const samples=e.getCoalescedEvents?.();for(const p of samples?.length?samples:[e])active.points.push(point(p));requestInk();});
function finish(e){if(active?.id!==e.pointerId)return;if(e.type==='pointerup')active.points.push(point(e));state.draft.push(active.points);active=null;persist();updateInk();quiet();}
for(const event of ['pointerup','pointercancel','lostpointercapture'])ink.addEventListener(event,finish);
new ResizeObserver(updateInk).observe(ink);
caption.disabled=!writable;
caption.addEventListener('input',()=>{cancelVision();state.text=caption.value;persist();updateInk();quiet();});
$('undo').addEventListener('click',()=>{draftEpoch++;state.draft.pop();persist();updateInk();quiet();});
function focusMode(on){document.body.classList.toggle('focus-mode',on);$('focus').setAttribute('aria-pressed',String(on));$('focus').textContent=on?'Exit focus':'Focus';}
$('focus').addEventListener('click',()=>focusMode(!document.body.classList.contains('focus-mode')));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!captureDialog.open&&!detail.open)focusMode(false);});
const sheets=[captureDialog,detail];
function syncSheets(){try{window.TakhtiNative?.postMessage(JSON.stringify({id:'ui-'+Date.now(),command:'ui-state',dialog:sheets.some(d=>d.open)}));}catch{}}
for(const sheet of sheets){
 sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close();});
 sheet.addEventListener('close',syncSheets);
}
function openCapture(kind){form.reset();if(kind){const radio=[...form.querySelectorAll('input[name=kind]')].find(r=>r.value===kind);if(radio)radio.checked=true;}$('due-row').hidden=(new FormData(form).get('kind')||'note')!=='task';cancelVision();captureDialog.showModal();syncSheets();}
$('save').addEventListener('click',()=>openCapture());
$('cancel').addEventListener('click',()=>captureDialog.close());
form.addEventListener('change',()=>{$('due-row').hidden=new FormData(form).get('kind')!=='task';});
form.addEventListener('submit',e=>{e.preventDefault();const fields=new FormData(form);try{
 const saved=capture({kind:fields.get('kind'),text:state.text,strokes:state.draft,due:fields.get('kind')==='task'?fields.get('due'):'',taskTime:fields.get('kind')==='task'?fields.get('task-time'):''});
 if(captureDialog.open)captureDialog.close();finishCapture(saved);
 }catch(err){captureDialog.close();message(err.message,true);}});
async function shrinkPhoto(file){const bitmap=await createImageBitmap(file);const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(bitmap,0,0,w,h);bitmap.close?.();return c.toDataURL('image/jpeg',.82);}
$('photo-btn').addEventListener('click',()=>{if(!writable)return;$('photo-input').value='';$('photo-input').click();});
$('photo-input').addEventListener('change',async e=>{
 const file=e.target.files?.[0];if(!file)return;
 if(!file.type.startsWith('image/')){message('That file is not a picture.',true);return;}
 if(!status.classList.contains('warning'))message('Adding your photo…');
 try{
  const photo=await shrinkPhoto(file);
  const saved=capture({kind:'note',text:'',strokes:[],photo});
  saved.unsorted=true;
  state.records.unshift(saved);flashId=saved.id;persist();render();
  if(!status.classList.contains('warning'))message('Photo added to the Inbox. Sorting it now…');
  const sorted=await cloud?.sortPhoto?.(saved);
  if(sorted)render();
  if(!sorted&&!status.classList.contains('warning'))message(cloud?.aiOffMessage?.()||'Photo saved in the Inbox. Sort it by hand if you like.');
 }catch{message('That photo could not be added.',true);}
});
function sizeLabel(bytes){const n=Number(bytes)||0;if(n<1024)return n?`${n} B`:'';if(n<1048576)return `${Math.round(n/1024)} KB`;return `${(n/1048576).toFixed(1)} MB`;}
function renderFiles(r){
 const list=$('detail-files');if(!list)return;
 const files=Array.isArray(r?.attachments)?r.attachments:[];
 list.replaceChildren();
 for(const file of files){
  const row=document.createElement('button');row.type='button';row.className='file-row';
  const name=document.createElement('span');name.textContent=file.name||'File';
  const meta=document.createElement('small');
  const kind=String(file.mime||'').split('/').pop();
  meta.textContent=[kind,sizeLabel(file.size)].filter(Boolean).join(' · ')||'Saved with this note';
  row.append(name,meta);
  row.onclick=async()=>{
   if(!status.classList.contains('warning'))message('Opening…');
   const out=await cloud?.openAttachment?.(file);
   if(out&&!out.ok&&!status.classList.contains('warning'))message(out.message||'That file could not be opened.',true);
  };
  list.append(row);
 }
 $('detail-files-empty').hidden=files.length>0;
}
function title(r){return r.title||(r.photo?`Photo ${r.kind}`:`Handwritten ${r.kind}`);}
function open(r){selected=r.id;$('detail-title').textContent=title(r);$('detail-kind').textContent=r.kind;$('detail-date').textContent=r.due?`Due ${r.due}`:new Date(r.createdAt).toLocaleString();$('detail-paper').hidden=!r.strokes.length;const pw=$('detail-photo-wrap');if(r.photo){pw.hidden=false;$('detail-photo').src=r.photo;}else{pw.hidden=true;$('detail-photo').removeAttribute('src');}$('detail-done').hidden=!writable||r.kind==='note';$('detail-delete').hidden=!writable;renderFiles(r);$('detail-done').textContent=r.done?'Reopen':'Mark done';detail.showModal();syncSheets();if(r.strokes.length)draw($('detail-ink'),r.strokes);}
new ResizeObserver(()=>{if(detail.open&&selected){const r=state.records.find(r=>r.id===selected);if(r?.strokes.length)draw($('detail-ink'),r.strokes);}}).observe($('detail-ink'));
$('detail-close').addEventListener('click',()=>detail.close());
$('detail-add-files').addEventListener('click',async()=>{
 const r=state.records.find(x=>x.id===selected);if(!r)return;
 if(!cloud?.attachTo){message('Files need Google Drive. Connect it in Settings.',true);return;}
 message('Adding files…');
 const out=await cloud.attachTo(r);
 if(!out?.ok){if(out?.message)message(out.message,true);else message('No files were added.');renderFiles(r);return;}
 renderFiles(r);render();
 message(out.failed?`${out.added} file${out.added===1?'':'s'} saved; ${out.failed} could not be added.`:`${out.added} file${out.added===1?'':'s'} saved with this note.`);
});
$('detail-export').addEventListener('click',async()=>{
 const r=state.records.find(x=>x.id===selected);if(!r)return;
 const button=$('detail-export');if(button.disabled)return;
 button.disabled=true;message('Building the PDF…');
 try{
  const pdf=await noteToPdf(r,{title:title(r)});
  const out=await cloud?.sharePdf?.(r,pdf.base64);
  if(out&&!out.ok&&!status.classList.contains('warning'))message(out.message||'The PDF could not be shared.',true);
  else if(!status.classList.contains('warning'))message('PDF ready to share.');
 }catch{if(!status.classList.contains('warning'))message('The PDF could not be built.',true);}
 finally{button.disabled=false;}
});
$('detail-delete').addEventListener('click',async()=>{const r=state.records.find(r=>r.id===selected);if(!r||!writable)return;detail.close();if(cloud?.remove)await cloud.remove(r.id);else{state.records=state.records.filter(x=>x.id!==r.id);persist();render();message('Deleted from this device.');}});
$('detail-done').addEventListener('click',()=>{const r=state.records.find(r=>r.id===selected);if(!r||!writable)return;r.done=!r.done;persist();cloud?.saved(r,{edited:true});render();detail.close();});
$('resume').addEventListener('click',()=>{const r=resume(state.records);if(r)open(r);else if(!status.classList.contains('warning'))message('No open breadcrumb yet. Save where you left off as a breadcrumb.');});
function entry(r){const b=document.createElement('button');b.className='entry';b.dataset.kind=r.kind;if(r.id===flashId)b.classList.add('new-entry');b.textContent=title(r);if(r.photo){const img=document.createElement('img');img.className='thumb';img.src=r.photo;img.alt='';b.append(img);}const sub=document.createElement('small');sub.textContent=[r.kind,r.due&&`due ${r.due}`,r.done&&'done',r.unsorted&&'needs sorting'].filter(Boolean).join(' · ');b.append(sub);b.onclick=()=>open(r);return b;}
function empty(text){const p=document.createElement('p');p.className='empty';p.textContent=text;return p;}
function heading(text){const el=document.createElement('h3');el.textContent=text;return el;}
function renderRhythm(){const days=writingDays(state.records), n=days.filter(d=>d.wrote).length;$('rhythm-summary').textContent=n?`${n} writing ${n===1?'day':'days'} this week.`:'Make a mark whenever you have something to keep.';const items=days.map(d=>{const li=document.createElement('li');li.className=`day${d.wrote?' wrote':''}${d.today?' today':''}`;li.setAttribute('aria-label',`${d.date}: ${d.wrote?'wrote':'no capture'}`);const dot=document.createElement('i');dot.setAttribute('aria-hidden','true');const label=document.createElement('span');label.textContent=d.label;li.append(dot,label);return li;});$('rhythm-days').replaceChildren(...items);const latest=resume(state.records);$('resume-preview').textContent=latest?title(latest):'Your latest breadcrumb';}
function render(){renderRhythm();const rows=$('records');rows.replaceChildren();$('library-title').textContent=view==='all'?'Recent captures':view==='digest'?'Morning digest':'Notebook';$('count').textContent=`${state.records.length} saved`;
 if(view==='all'){const list=state.records.map(entry);rows.append(...(list.length?list:[empty('Nothing saved yet. Your captures will show up here.')]));}
 else if(view==='notebook'){
  const tabs=document.createElement('div');tabs.className='tabs';
  for(const [key,label] of [['breadcrumb','Breadcrumbs'],['note','Notes'],['task','Tasks']]){
   const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-pressed',String(tab===key));b.onclick=()=>{tab=key;render();};tabs.append(b);
  }
  const add=document.createElement('button');add.type='button';add.className='tab-add primary';add.textContent=`Add ${tab==='breadcrumb'?'breadcrumb':tab}`;
  add.onclick=()=>openCapture(tab);
  const list=state.records.filter(r=>r.kind===tab).map(entry);
  rows.append(tabs,add,...(list.length?list:[empty(`No ${tab}s yet. Use Add ${tab} above.`)]));
 }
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
if(standaloneAndroid){$('awake').hidden=true;$('privacy-link').hidden=true;}
let reloading=false;
if('serviceWorker' in navigator&&!standaloneAndroid){
 const showUpdate=()=>{const b=$('update');if(b)b.hidden=false;};
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading){reloading=false;location.reload();}});
 navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
  if(reg.waiting)showUpdate();
  reg.addEventListener('updatefound',()=>{const w=reg.installing;if(!w)return;w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)showUpdate();});});
  void reg.update().catch(()=>{});
 }).catch(()=>{if(!status.classList.contains('warning'))message('Offline app setup unavailable in this browser.');});
 $('update').addEventListener('click',async()=>{const reg=await navigator.serviceWorker.getRegistration();if(reg?.waiting){reloading=true;reg.waiting.postMessage({type:'SKIP_WAITING'});}else location.reload();});
}
updateInk();render();awakeLabel();void keepAwake();
state.timing??={digestTime:'',taskTime:'',lead:''};
const timingForm=$('timing-form');
for(const k of ['digestTime','taskTime','lead'])timingForm.elements.namedItem(k).value=state.timing[k];
function morning(){
 const target=state.timing.digestTime;
 if(!target||document.hidden)return;
 const now=new Date(), day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const wall=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
 if(wall>=target&&state.lastDigest!==day){state.lastDigest=day;persist();const button=document.querySelector('[data-view=digest]');button.click();$('cloud-status').textContent='Today’s digest is ready.';}
}
timingForm.addEventListener('submit',async e=>{e.preventDefault();if(!timingForm.reportValidity()||!writable)return;const data=new FormData(timingForm);
 state.timing={digestTime:data.get('digestTime'),taskTime:data.get('taskTime'),lead:data.get('lead')};$('cloud-status').textContent='Saving reminder times…';
 const ok=await persist();$('cloud-status').textContent=ok?'Reminder times saved on this device.':'Reminder times could not be saved on this device.';
});
window.addEventListener('focus',morning);document.addEventListener('visibilitychange',morning);setInterval(morning,60_000);morning();
if(!standaloneAndroid&&writable)void import('./connections.mjs').then(m=>m.connectNotebook({state,persist,render,autoSave,cancelVision,onStatus:message})).then(x=>{cloud=x;}).catch(()=>{});
