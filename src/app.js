import {capture,digest,freshState,idleDelay,resume,writingDays} from './model.js';
import {readState,writeState} from './storage.js';
import {noteToPdf} from './export.mjs';
import {escapeText,firstLine,safeHref,sanitizeRich} from './rich.js';
const $=id=>document.getElementById(id), ink=$('ink'), caption=$('caption'), status=$('status');
const captureDialog=$('capture-dialog'), detail=$('entry-dialog'), form=$('capture-form');
const baseStatus='Saved on this device. AI and Google sync are off.';
let tab='breadcrumb', state=freshState(), active=null, timer, inkFrame=0, flashId=null,saving=Promise.resolve(), view='all', selected=null, lock=null, installPrompt=null, writable=true, cloud=null, draftEpoch=0, visionAllowedForDraft=false, penOnly=false, lastPenAt=0, conversionUndo=null;
try{const stored=await readState();if(stored?.version===1)state=stored;else if(stored!==undefined)throw Error('Unsupported notebook version');}catch{writable=false;message('Local storage is unavailable. Reload before writing.',true);}
caption.value=state.text;
function message(text,warning=false){status.textContent=text;status.classList.toggle('warning',warning);}
function persist(){if(!writable)return Promise.resolve(false);const snapshot=structuredClone(state);saving=saving.then(()=>writeState(snapshot)).then(()=>true,()=>{message('Could not save on this device. Keep this tab open.',true);return false;});return saving;}
function smoothPoints(points){
 if(points.length<3)return points;
 const out=[points[0]];
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1];
  out.push({x:(a.x+b.x*2+c.x)/4,y:(a.y+b.y*2+c.y)/4,p:((a.p??.5)+(b.p??.5)*2+(c.p??.5))/4});
 }
 out.push(points[points.length-1]);
 return out;
}
function strokeWidths(points){
 const raw=points.map(p=>1.35+3.4*Math.pow(Math.min(1,Math.max(0,p.p??.5)),.72));
 const out=raw.slice();
 for(let i=1;i<raw.length-1;i++)out[i]=(raw[i-1]+raw[i]*2+raw[i+1])/4;
 return out;
}
function draw(canvas,strokes){
 const rect=canvas.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const dpr=Math.min(devicePixelRatio||1,3);
 const w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 const ctx=canvas.getContext('2d');
 ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.clearRect(0,0,rect.width,rect.height);
 ctx.strokeStyle='#254637';ctx.fillStyle='#254637';ctx.lineCap='round';ctx.lineJoin='round';
 for(const raw of strokes){
  if(!raw||!raw.length)continue;
  const pts=smoothPoints(raw.filter(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)));
  if(!pts.length)continue;
  const X=p=>p.x*rect.width, Y=p=>p.y*rect.height;
  if(pts.length===1){ctx.beginPath();ctx.arc(X(pts[0]),Y(pts[0]),1.7,0,2*Math.PI);ctx.fill();continue;}
  const widths=strokeWidths(pts);
  for(let i=1;i<pts.length;i++){
   const prev=pts[i-1],cur=pts[i],next=pts[i+1];
   ctx.lineWidth=widths[i];
   ctx.beginPath();
   ctx.moveTo(X(prev),Y(prev));
   if(next)ctx.quadraticCurveTo(X(cur),Y(cur),((cur.x+next.x)/2)*rect.width,((cur.y+next.y)/2)*rect.height);
   else ctx.lineTo(X(cur),Y(cur));
   ctx.stroke();
  }
 }
}
function updateInk(){draw(ink,active?[...state.draft,active.points]:state.draft);$('guide').hidden=!!(state.draft.length||active);$('undo').disabled=!state.draft.length||!writable;$('save').disabled=!(state.draft.length||state.text.trim())||!writable;}
function point(e){const r=ink.getBoundingClientRect();const clamp=x=>Math.max(0,Math.min(1,x));return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height),p:e.pressure>0?e.pressure:.5};}
function isPalm(e){
 if(e.pointerType!=='touch')return false;
 if(penOnly||(lastPenAt>0&&performance.now()-lastPenAt<1200))return true;
 const size=Math.max(e.width||0,e.height||0);
 return size>26||(e.pressure>0.92&&size>16);
}
function near(a,b,min){return Math.abs(a.x-b.x)<min&&Math.abs(a.y-b.y)<min;}
function requestInk(){if(!inkFrame)inkFrame=requestAnimationFrame(()=>{inkFrame=0;updateInk();});}
function quiet(){clearTimeout(timer);if(writable&&(state.draft.length||state.text.trim())){const epoch=draftEpoch;timer=setTimeout(()=>{
 if(active||epoch!==draftEpoch)return;
 if(visionAllowedForDraft&&cloud?.visionEnabled())void cloud.idle({strokes:state.draft,epoch,current:()=>!active&&draftEpoch===epoch&&visionAllowedForDraft});
 else if(!status.classList.contains('warning'))message('Capture ready. Save it to sort it.');
},idleDelay);}}
function cancelVision(){visionAllowedForDraft=false;draftEpoch++;}
window.addEventListener('takhti:stylus',event=>{if(event.detail?.present)penOnly=true;});
function finishCapture(record){
 state.records.unshift(record);flashId=record.id;state.draft=[];state.text=caption.value='';clearTimeout(timer);cancelVision();const epoch=draftEpoch;const saved=persist();updateInk();render();cloud?.saved(record);
 if(!status.classList.contains('warning'))message('Saving on this device…');
 void saved.then(ok=>{if(ok&&epoch===draftEpoch&&!status.classList.contains('warning'))message(cloud?.summary?.()||baseStatus);});
}
function autoSave(result){if(!visionAllowedForDraft||active||!state.draft.length)return;
 try{finishCapture(capture({kind:result.kind,text:result.title,strokes:state.draft,due:result.dueDate}));}
 catch{message('Could not sort automatically. Your draft is still here.');}
}

ink.addEventListener('pointerdown',e=>{
 if(!writable||active||e.button!==0)return;
 if(e.pointerType==='pen'){lastPenAt=performance.now();penOnly=true;}
 if(isPalm(e)){e.preventDefault();return;}
 clearTimeout(timer);draftEpoch++;
 if(!state.draft.length&&!state.text.trim())visionAllowedForDraft=cloud?.visionEnabled()===true;else if(!cloud?.visionEnabled())visionAllowedForDraft=false;
 if(!status.classList.contains('warning'))message('Writing…');
 try{ink.setPointerCapture(e.pointerId);}catch{}
 active={id:e.pointerId,points:[point(e)],startedAt:performance.now(),travel:0};
 updateInk();
});
ink.addEventListener('pointermove',e=>{
 if(active?.id!==e.pointerId)return;
 if(e.pointerType==='pen')lastPenAt=performance.now();
 const samples=e.getCoalescedEvents?.();
 for(const sample of (samples?.length?samples:[e])){
  const next=point(sample);
  const prev=active.points[active.points.length-1];
  if(prev){
   if(near(prev,next,.0009))continue;
   active.travel+=Math.hypot(next.x-prev.x,next.y-prev.y);
   next.x=prev.x+(next.x-prev.x)*.7;
   next.y=prev.y+(next.y-prev.y)*.7;
  }
  active.points.push(next);
 }
 requestInk();
});
function finish(e){
 if(active?.id!==e.pointerId)return;
 if(e.type==='pointerup')active.points.push(point(e));
 const stroke=active.points;
 const duration=performance.now()-(active.startedAt||performance.now());
 const travel=active.travel||0;
 const dab=stroke.length===1?duration<220:travel<.004;
 active=null;
 if(!dab)state.draft.push(stroke);
 persist();updateInk();quiet();
}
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
function renderConvert(r){
 const box=$('detail-convert');
 if(!box)return;
 const canUndo=!!(conversionUndo&&conversionUndo.id===r?.id);
 const breadcrumb=!!r&&r.kind==='breadcrumb';
 box.hidden=!(breadcrumb||canUndo);
 $('detail-convert-hint').hidden=!breadcrumb;
 $('convert-note').hidden=!breadcrumb;
 $('convert-task').hidden=!breadcrumb;
 $('convert-due').hidden=true;
 $('convert-undo').hidden=!canUndo;
}
function convertTo(kind,due=''){
 const r=state.records.find(x=>x.id===selected);
 if(!r||!writable)return;
 conversionUndo={id:r.id,kind:r.kind,due:r.due||'',taskTime:r.taskTime||''};
 r.kind=kind;
 if(kind==='task'){
  r.due=due;
  r.taskTime=state.timing?.taskTime||'';
 }else{
  r.due='';r.taskTime='';
 }
 persist();cloud?.saved(r);void cloud?.syncReminder?.(r);render();open(r);
 message(kind==='task'?'Breadcrumb is now a task.':'Breadcrumb is now a note.');
}
function undoConvert(){
 const saved=conversionUndo;
 if(!saved)return;
 const r=state.records.find(x=>x.id===saved.id);
 if(!r)return;
 r.kind=saved.kind;r.due=saved.due;r.taskTime=saved.taskTime;
 conversionUndo=null;
 persist();cloud?.saved(r,{edited:true});render();open(r);
 message('Back to a breadcrumb.');
}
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
let bodyTimer=0,linkRange=null;
function listen(el,type,fn){if(el)el.addEventListener(type,fn);}
function settingsFailure(error){
 const text=String(error?.message||error||'Unknown error');
 console.error('Takhti settings failed',error);
 const panel=$('cloud-state');
 if(!panel)return;
 panel.hidden=false;
 const note=document.createElement('p');
 note.className='warning';
 note.textContent='Settings could not load: '+text+'. Reload the app; if it stays empty, tell us and use the previous build.';
 panel.replaceChildren(note);
}
window.addEventListener('error',event=>{const panel=$('cloud-state');if(!panel||!panel.hidden)return;if(event.error)settingsFailure(event.error);});
window.addEventListener('unhandledrejection',event=>{const panel=$('cloud-state');if(!panel||!panel.hidden)return;settingsFailure(event.reason);});
function bodyRecord(){return state.records.find(r=>r.id===selected);}
function openBody(r){const box=$('detail-body');box.innerHTML=sanitizeRich(r?.body||'');box.contentEditable=writable?'true':'false';$('rich-toolbar').hidden=!writable;$('link-row').hidden=true;$('link-url').value='';linkRange=null;$('detail-body-hint').textContent=r?.strokes?.length?'The handwriting above stays part of this note. Text and ink both go into the PDF.':'Headings, bold, lists, checklists and links. Everything here goes into the PDF too.';}
function saveBody(){
 clearTimeout(bodyTimer);
 const r=bodyRecord();if(!r||!writable)return;
 const clean=sanitizeRich($('detail-body').innerHTML);
 if((r.body||'')===clean)return;
 r.body=clean;persist();cloud?.saved(r,{edited:true});render();
}
function syncToolbar(){const bar=$('rich-toolbar');if(!bar||bar.hidden)return;for(const button of bar.querySelectorAll('[data-format]')){const name=button.dataset.format;if(name!=='bold'&&name!=='italic')continue;let on=false;try{on=document.queryCommandState(name);}catch{}button.setAttribute('aria-pressed',String(on));}}
function inBody(node){return !!node&&$('detail-body').contains(node.nodeType===1?node:node.parentElement);}
function rememberRange(){const sel=window.getSelection();if(sel&&sel.rangeCount&&inBody(sel.anchorNode))linkRange=sel.getRangeAt(0).cloneRange();}
document.addEventListener('selectionchange',()=>{if(document.activeElement===$('detail-body')){rememberRange();syncToolbar();}});
function closestInBody(node,name){let el=node?.nodeType===1?node:node?.parentElement;while(el&&el!==$('detail-body')){if(el.tagName?.toLowerCase()===name)return el;el=el.parentElement;}return null;}
function toggleCheck(){restoreRange();const sel=window.getSelection();let item=sel?.anchorNode?closestInBody(sel.anchorNode,'li'):null;if(item&&item.classList.contains('check')){item.classList.remove('check');item.removeAttribute('data-checked');return;}if(!item){try{document.execCommand('insertUnorderedList');}catch{}item=closestInBody(window.getSelection()?.anchorNode,'li');}if(!item){try{document.execCommand('insertHTML',false,'<ul><li class="check" data-checked="false"><br></li></ul>');}catch{}return;}item.classList.add('check');item.setAttribute('data-checked','false');}
function restoreRange(){
 const sel=window.getSelection();
 if(linkRange&&inBody(linkRange.startContainer)){sel.removeAllRanges();sel.addRange(linkRange);return true;}
 return false;
}
function applyFormat(name){
 const box=$('detail-body');if(box.contentEditable!=='true')return;
 box.focus();
 restoreRange();
 try{
  if(name==='h1')document.execCommand('formatBlock',false,'h1');
  else if(name==='h2')document.execCommand('formatBlock',false,'h2');
  else if(name==='bold')document.execCommand('bold');
  else if(name==='italic')document.execCommand('italic');
  else if(name==='bullet')document.execCommand('insertUnorderedList');
  else if(name==='number')document.execCommand('insertOrderedList');
  else if(name==='check')toggleCheck();
  else if(name==='link'){rememberRange();$('link-row').hidden=false;$('link-url').focus();return;}
 }catch{}
 saveBody();syncToolbar();
}
listen($('rich-toolbar'),'click',event=>{const button=event.target.closest('[data-format]');if(button)applyFormat(button.dataset.format);});
listen($('detail-body'),'input',()=>{saveBody();syncToolbar();});
listen($('detail-body'),'blur',()=>saveBody());
listen($('detail-body'),'paste',event=>{const text=event.clipboardData?.getData('text/plain');if(text===undefined)return;event.preventDefault();try{document.execCommand('insertText',false,text);}catch{}saveBody();});
listen($('detail-body'),'keydown',event=>{
 if(event.key!=='Enter')return;
 const current=closestInBody(window.getSelection()?.anchorNode,'li');
 if(!current||!current.classList.contains('check'))return;
 requestAnimationFrame(()=>{
  const next=closestInBody(window.getSelection()?.anchorNode,'li');
  if(next&&next!==current&&next.classList.contains('check'))next.setAttribute('data-checked','false');
 });
});
listen($('detail-body'),'mousedown',event=>{const item=event.target.closest?.('li.check');if(!item)return;const rect=item.getBoundingClientRect();if(event.clientX-rect.left>34)return;event.preventDefault();});
listen($('detail-body'),'click',event=>{const item=event.target.closest?.('li.check');if(!item)return;const rect=item.getBoundingClientRect();if(event.clientX-rect.left>34)return;event.preventDefault();item.setAttribute('data-checked',item.getAttribute('data-checked')==='true'?'false':'true');saveBody();});
listen(detail,'close',()=>saveBody());
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveBody();});
window.addEventListener('pagehide',()=>saveBody());
listen($('link-add'),'click',()=>{
 const url=safeHref($('link-url').value);
 if(!url){message('Enter a web address, like example.com.',true);return;}
 $('detail-body').focus();
 restoreRange();
 const sel=window.getSelection();
 try{
  if(sel&&!sel.isCollapsed)document.execCommand('createLink',false,url);
  else document.execCommand('insertHTML',false,`<a href="${escapeText(url)}" target="_blank" rel="noreferrer noopener">${escapeText(url.replace(/^https?:\/\//i,''))}</a>`);
 }catch{}
 $('link-row').hidden=true;$('link-url').value='';linkRange=null;
 saveBody();
});
listen($('link-remove'),'click',()=>{$('detail-body').focus();try{document.execCommand('unlink');}catch{}$('link-row').hidden=true;saveBody();});
function title(r){return r.title||firstLine(r.body)||(r.photo?`Photo ${r.kind}`:`Handwritten ${r.kind}`);}
function open(r){selected=r.id;$('detail-title').textContent=title(r);$('detail-kind').textContent=r.kind;$('detail-date').textContent=r.due?`Due ${r.due}`:new Date(r.createdAt).toLocaleString();$('detail-paper').hidden=!r.strokes.length;const pw=$('detail-photo-wrap');if(r.photo){pw.hidden=false;$('detail-photo').src=r.photo;}else{pw.hidden=true;$('detail-photo').removeAttribute('src');}$('detail-done').hidden=!writable||r.kind==='note';$('detail-delete').hidden=!writable;openBody(r);renderFiles(r);renderConvert(r);$('detail-done').textContent=r.done?'Reopen':'Mark done';detail.showModal();syncSheets();if(r.strokes.length)draw($('detail-ink'),r.strokes);}
new ResizeObserver(()=>{if(detail.open&&selected){const r=state.records.find(r=>r.id===selected);if(r?.strokes.length)draw($('detail-ink'),r.strokes);}}).observe($('detail-ink'));
$('detail-close').addEventListener('click',()=>detail.close());
$('convert-note').addEventListener('click',()=>convertTo('note'));
$('convert-task').addEventListener('click',()=>{$('convert-due').hidden=false;const input=$('convert-date');if(input){input.value='';input.focus();}});
$('convert-task-save').addEventListener('click',()=>{
 const due=$('convert-date').value;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(due)){message('Choose a date for the task.',true);return;}
 convertTo('task',due);
});
$('convert-undo').addEventListener('click',()=>undoConvert());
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
window.takhtiOpenRecord=id=>{const record=state.records.find(r=>r.id===id);if(record)open(record);};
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
 if(state.timing.taskTime||state.timing.lead!=='')void cloud?.askAlerts?.();
 const ok=await persist();$('cloud-status').textContent=ok?'Reminder times saved on this device.':'Reminder times could not be saved on this device.';
});
window.addEventListener('focus',morning);document.addEventListener('visibilitychange',morning);setInterval(morning,60_000);morning();
if(!standaloneAndroid&&writable)void import('./connections.mjs').then(m=>m.connectNotebook({state,persist,render,autoSave,cancelVision,onStatus:message})).then(x=>{cloud=x;}).catch(settingsFailure);
