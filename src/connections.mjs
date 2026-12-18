import {makeGoogleClient,sessionRemembered} from './cloud-client.mjs';
const nativeAi=null; // TAKHTI_NATIVE_AI
const ai=nativeAi;
const nativeFiles=null; // TAKHTI_NATIVE_FILES
const files=nativeFiles;
import {downloadRevisions,uploadRevision,mergeRevisions,createCalendar,getCalendarPointer,setCalendarPointer,schedule,makeCalendarEvent,probeDrive,probeCalendar,uploadAttachment,downloadAttachment} from './google-records.mjs';
import {presentInk,makeVisionGate} from './vision-client.mjs';
const $=x=>document.getElementById(x);
export async function connectNotebook({state,persist,render,autoSave,cancelVision,onStatus}){
 state.cloud??={revisions:{},outbox:[],calendarId:'',unsavedCalendarId:''};
 const cache=state.cloud;
 const notify=text=>{$('cloud-status').textContent=text;};
 let google=null,config=null,driveLinked=false,canSchedule=false,busy=false,safeToMakeCalendar=false;
 let visionEpoch=-1,aiKey=false,visionChoice=null,driveOk=false,calendarOk=false,stateTimer=0,alertState=null;
 const alerts=files?.notify||null;
 const gate=makeVisionGate(ai?{classify:ai.classify}:{});
 const keyPanel=$('ai-key-panel'),keyForm=$('ai-key-form'),keyState=$('ai-key-state'),keyRemove=$('ai-key-remove'),aiNote=$('ai-off-note');
 function visionEnabled(){return !!$('auto-vision')?.checked&&(ai?aiKey:!!(config?.aiAvailable&&google?.idToken));}
 function aiOffMessage(){
  if(visionEnabled())return '';
  if(ai&&!aiKey)return 'Auto-sort is off. Add your own Gemini API key in Settings to sort new ink and photos.';
  return 'Auto-sort is off. Turn it on in Settings.';
 }
 async function readKey(){if(!ai){aiKey=false;return;}try{aiKey=await ai.status();}catch{aiKey=false;}}
 function paintAi(){
  if(!ai){if(keyPanel)keyPanel.hidden=true;if(aiNote)aiNote.hidden=true;update();return;}
  if(keyPanel)keyPanel.hidden=false;
  if(keyState)keyState.textContent=aiKey?'Key saved on this device.':'No key saved yet. Auto-sort needs your own Gemini key.';
  if(keyForm)keyForm.hidden=aiKey;
  if(keyRemove)keyRemove.hidden=!aiKey;
  if(aiNote)aiNote.hidden=aiKey;
  update();
 }
 function summary(){
  const parts=[driveOk?'Synced to your Takhti Drive folder.':'Saved on this device. Sync is off.'];
  if(visionEnabled())parts.push('Auto-sort is on.');
  else if(ai&&!aiKey)parts.push('Auto-sort needs your Gemini key.');
  else parts.push('Auto-sort is off.');
  return parts.join(' ');
 }
 function publishStatus(text){
  if(!text||typeof onStatus!=='function')return;
  if($('status')?.classList.contains('warning'))return;
  onStatus(text);
 }
 function setRow(id,on,hint){
  const value=$(id+'-value'),hintEl=$(id+'-hint'),row=$(id);
  if(value){value.textContent=on?'Connected':'Not connected';value.dataset.state=on?'on':'off';}
  if(hintEl){hintEl.textContent=hint||'';hintEl.hidden=!hint;}
  if(row)row.setAttribute('aria-pressed',String(!!on));
 }
 function paintState(){
  const panel=$('cloud-state');if(!panel)return;
  panel.hidden=false;
  const signed=!!google?.idToken;
  setRow('state-drive',driveOk,signed?(driveOk?'':'Drive is not connected. Takhti only ever sees its own hidden app folder.'):'Sign in with Google to sync between devices.');
  setRow('state-calendar',calendarOk,signed?(calendarOk?'':(canSchedule?'Calendar access is allowed, but the Takhti calendar is not set up yet.':'Calendar is not connected. Dated tasks and reminders need it.')):'Sign in with Google to add reminders.');
  const driveAction=$('state-drive-action'),calendarAction=$('state-calendar-action');
  if(driveAction){driveAction.hidden=!signed||driveOk;driveAction.textContent='Connect Drive';}
  if(calendarAction){calendarAction.hidden=!signed||calendarOk;calendarAction.textContent=(canSchedule&&driveOk&&!cache.calendarId)?'Create Takhti calendar':'Connect Calendar';}
  const login=$('google-login');if(login)login.hidden=signed;
  publishStatus(summary());
 }
 async function refreshState(){
  const token=google?.accessToken;
  if(!token){driveOk=calendarOk=false;paintState();return;}
  driveOk=await probeDrive(token).catch(()=>false);
  calendarOk=false;
  if(driveOk&&canSchedule){
   try{const id=cache.calendarId||await getCalendarPointer(token);if(id)calendarOk=await probeCalendar(token,id).catch(()=>false);}catch{calendarOk=false;}
  }
  paintState();
 }
 function refreshSoon(){clearTimeout(stateTimer);stateTimer=setTimeout(()=>{void refreshState();},350);}
 function update(){
  $('cloud-buttons').hidden=!google?.idToken;
  $('sync-drive').disabled=!driveLinked||busy;
  $('make-calendar').hidden=true;
  const available=ai?aiKey:!!(config?.aiAvailable&&google?.idToken);
  $('vision-settings').hidden=!available&&!ai;
  const box=$('auto-vision');
  if(box){if(visionChoice===null)box.checked=available;box.disabled=!available;}
  paintState();
 }
 function recordRevision(record){
  const r={version:1,revisionId:crypto.randomUUID(),updatedAt:new Date().toISOString(),record:structuredClone(record)};
  cache.revisions[record.id]=r;cache.outbox=cache.outbox.filter(r=>r.record.id!==record.id);cache.outbox.push(r);persist();
 }
 function stageLocal(){for(const r of state.records)if(!cache.revisions[r.id])recordRevision(r);}
 async function flush({pull=false}={}){
  if(!driveLinked||busy||!google?.accessToken)return;
  busy=true;update();const token=google.accessToken;
  try{
   stageLocal();
   if(pull){
    const remote=await downloadRevisions(token);
    const rows=mergeRevisions(remote,Object.values(cache.revisions));
    cache.revisions=Object.fromEntries(rows.map(r=>[r.record.id,r]));
    cache.outbox=cache.outbox.filter(r=>cache.revisions[r.record.id]?.revisionId===r.revisionId);
    state.records=rows.map(r=>r.record);persist();render();
   }
   for(const r of [...cache.outbox]){
    if(!driveLinked)break;
    await uploadRevision(token,r);cache.outbox=cache.outbox.filter(x=>x.revisionId!==r.revisionId);persist();
   }
   if(canSchedule&&pull){
    const pointed=await getCalendarPointer(token);
    cache.calendarId=pointed||cache.unsavedCalendarId||'';
    if(!pointed&&cache.unsavedCalendarId){cache.calendarId=await setCalendarPointer(token,cache.unsavedCalendarId);cache.unsavedCalendarId='';}
    safeToMakeCalendar=true;persist();
   }
   if(driveLinked)notify(cache.outbox.length?'Some changes are waiting to sync.':'Saved to your Takhti folder in Drive.');
  }catch(e){safeToMakeCalendar=false;notify(e.status===401?'Reconnect Google to sync. Your captures are still here.':'Drive sync paused. Your captures are still here.');}
  finally{busy=false;update();refreshSoon();}
 }
 async function grant(calendar,target){
  try{
   await google.requestData({calendar});driveLinked=true;canSchedule=calendar||canSchedule;safeToMakeCalendar=false;update();await flush({pull:true});
  }catch{
   const hint=target?$(target+'-hint'):null;
   if(hint){hint.textContent='Google did not grant access. Tap the button again and allow it.';hint.hidden=false;}
   notify('Google access was not granted. Your notebook still works on this device.');
  }
  finally{refreshSoon();}
 }
 function paintAlerts(){
  const line=$('alert-state'),button=$('alert-fix');
  if(!line||!button)return;
  if(!alerts){line.hidden=true;button.hidden=true;return;}
  line.hidden=false;
  if(alertState?.granted){line.textContent='Phone alerts are on for dated tasks.';button.hidden=true;return;}
  line.textContent=alertState?.askable?'Phone alerts are off. Android is blocking Takhti notifications.':'Phone alerts are off. Turn notifications for Takhti on in Android settings.';
  button.hidden=false;
  button.textContent=alertState?.askable?'Allow notifications':'Open Android settings';
 }
 async function refreshAlerts(){
  if(!alerts){paintAlerts();return;}
  try{alertState=await alerts.status();}catch{alertState={granted:false,askable:false};}
  paintAlerts();
 }
 async function askAlerts(){
  if(!alerts)return null;
  try{alertState=await alerts.ask();}catch{}
  paintAlerts();
  return alertState;
 }
 function reminderAt(record){
  const time=record?.taskTime||state.timing?.taskTime;
  const lead=Number(state.timing?.lead);
  if(!record?.due||!time||!Number.isFinite(lead))return 0;
  const start=Date.parse(`${record.due}T${time}:00+05:30`);
  return Number.isFinite(start)?start-lead*60000:0;
 }
 async function syncReminder(record){
  if(!alerts||!record)return;
  try{
   const at=reminderAt(record);
   if(record.kind==='task'&&!record.done&&at>Date.now())await alerts.set({id:record.id,title:record.title||'Takhti task',at});
   else await alerts.cancel({id:record.id});
  }catch{}
 }
 async function pickWebFiles(){
  return new Promise(resolve=>{
   const input=document.createElement('input');
   input.type='file';input.multiple=true;
   input.onchange=()=>resolve([...(input.files||[])]);
   input.oncancel=()=>resolve([]);
   input.click();
  });
 }
 async function attachTo(record){
  if(!record)return {ok:false,message:'Open a note first.'};
  const token=google?.accessToken;
  if(!driveLinked||!token)return {ok:false,message:'Connect Google Drive first so files travel with the note.'};
  let picked=[];
  try{
   if(files){const out=await files.attach();picked=Array.isArray(out?.files)?out.files:[];}
   else picked=(await pickWebFiles()).map(f=>({name:f.name,mime:f.type||'application/octet-stream',size:f.size,blob:f}));
  }catch{return {ok:false,message:'Files could not be picked on this device.'};}
  if(!picked.length)return {ok:false,message:''};
  const added=[];
  for(const file of picked.slice(0,10)){
   try{
    const driveId=file.driveId||await uploadAttachment(token,{name:file.name,mime:file.mime,blob:file.blob});
    added.push({id:crypto.randomUUID(),name:String(file.name||'file').slice(0,200),mime:file.mime||'application/octet-stream',size:Number(file.size)||0,driveId});
   }catch{}
  }
  if(!added.length)return {ok:false,message:'Those files could not be saved to Drive.'};
  record.attachments=[...(Array.isArray(record.attachments)?record.attachments:[]),...added];
  recordRevision(record);persist();await flush();
  return {ok:true,added:added.length,failed:picked.length-added.length};
 }
 async function openAttachment(file){
  if(!file?.driveId)return {ok:false,message:'This file is not in Drive yet.'};
  if(files)return files.open({driveId:file.driveId,name:file.name,mime:file.mime});
  const token=google?.accessToken;
  if(!token)return {ok:false,message:'Connect Google Drive to open this file.'};
  try{
   const blob=await downloadAttachment(token,file.driveId);
   const url=URL.createObjectURL(blob);
   window.open(url,'_blank','noopener');
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   return {ok:true};
  }catch{return {ok:false,message:'That file could not be opened.'};}
 }
 async function sharePdf(record,base64){
  const clean=String(record?.title||'Takhti note').replace(/[^\w\s-]/g,'').trim().slice(0,60)||'Takhti note';
  const name=`${clean}.pdf`;
  if(files)return files.share({name,mime:'application/pdf',base64});
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  return {ok:true};
 }
 async function sortRecord(record){
  if(!record?.photo||!visionEnabled())return false;
  let result;
  try{result=await gate({ink:record.photo,idToken:google?.idToken,current:()=>true});}catch{return false;}
  if(result.mode==='key-rejected'){notify(result.message||'Google rejected your Gemini key. Paste a new one in Settings.');return false;}
  if(result.mode!=='classified'||!result.result)return false;
  const r=result.result;
  record.kind=r.kind;record.title=String(r.title||'').slice(0,240);
  record.due=r.kind==='task'&&r.dueDate?r.dueDate:'';record.taskTime='';record.unsorted=false;
  persist();recordRevision(record);if(driveLinked)void flush();
  if(record.kind==='task'&&record.due&&canSchedule&&cache.calendarId&&google?.accessToken){
   const chosen=state.timing.taskTime, lead=state.timing.lead;
   if(chosen&&lead!=='')void (async()=>{try{await schedule(google.accessToken,cache.calendarId,makeCalendarEvent(record,{localTime:chosen,reminderMinutes:Number(lead)}));}catch{}})();
  }
  notify(`Photo sorted as a ${record.kind}.`);
  return true;
 }
 if(files?.stylus)Promise.resolve(files.stylus()).then(present=>{if(present)window.dispatchEvent(new CustomEvent('takhti:stylus',{detail:{present:true}}));}).catch(()=>{});
 void refreshAlerts();
 $('alert-fix')?.addEventListener('click',()=>{if(alertState?.askable)void askAlerts();else void alerts?.settings();});
 await readKey();
 paintAi();
 keyForm?.addEventListener('submit',async e=>{
  e.preventDefault();const input=$('ai-key');const value=(input?.value||'').trim();
  if(value.length<20||/[^\x21-\x7e]/.test(value)){if(keyState)keyState.textContent='Paste the whole key from AI Studio, with no spaces.';return;}
  if(keyState)keyState.textContent='Checking the key with Google…';
  const result=await ai.save(value);if(input)input.value='';
  if(!result?.ok){if(keyState)keyState.textContent=result?.message||'Google rejected this key.';return;}
  await readKey();paintAi();notify('Gemini key saved on this device. Auto-sort can run now.');
 });
 keyRemove?.addEventListener('click',async()=>{await ai.clear();await readKey();paintAi();notify('Gemini key removed from this device. Auto-sort is off.');});
 $('auto-vision')?.addEventListener('change',()=>{visionChoice=$('auto-vision').checked;cancelVision();});
 $('state-drive-action')?.addEventListener('click',()=>{void grant(true,'state-drive');});
 $('state-calendar-action')?.addEventListener('click',()=>{
  if(driveOk&&canSchedule&&!cache.calendarId){$('make-calendar').click();return;}
  void grant(true,'state-calendar');
 });
 try{
  const req=await fetch('/api/features',{cache:'no-store',signal:AbortSignal.timeout(4000)});if(!req.ok)return local();config=await req.json();
  if(!config.googleClientId)return local();
  $('cloud-panel').hidden=false;
  google=await makeGoogleClient(config,$('google-login'),()=>{update();notify('Verified Google account. Choose which service to connect.');},e=>notify(e.message));
  if(sessionRemembered()){
   const back=await google.restore();
   if(back.linked){driveLinked=true;canSchedule=back.calendar;update();await flush({pull:true});if(!$('status').classList.contains('warning'))notify('Reconnected to Google Drive.');}
  }
  $('sync-drive').onclick=()=>flush({pull:true});
  $('cloud-logout').onclick=()=>{cancelVision();google.clear();driveLinked=canSchedule=safeToMakeCalendar=driveOk=calendarOk=false;notify('Disconnected for this tab. Local captures are retained.');update();};
  $('make-calendar').onclick=async()=>{
   const token=google.accessToken;if(!canSchedule||!safeToMakeCalendar||cache.calendarId||busy||!token)return;
   busy=true;update();$('make-calendar').disabled=true;
   try{
    const existing=await getCalendarPointer(token);
    if(existing)cache.calendarId=existing;
    else {
     if(!cache.unsavedCalendarId){const c=await createCalendar(token);cache.unsavedCalendarId=c.id;persist();}
     cache.calendarId=await setCalendarPointer(token,cache.unsavedCalendarId);cache.unsavedCalendarId='';
    }
    persist();notify('Takhti calendar is ready. New dated tasks can be added there.');
   }catch{notify('Could not finish Calendar setup. If it was created, Takhti will reuse it when you retry.');}
   finally{busy=false;$('make-calendar').disabled=false;update();refreshSoon();}
  };
  update();refreshSoon();
 }catch{notify('Google is unavailable. Your local notebook still works.');return local();}
 function local(){return {saved:r=>recordRevision(r),idle:()=>{},visionEnabled:()=>visionEnabled(),sortPhoto:sortRecord,aiOffMessage:()=>aiOffMessage()};}
 return {saved(r,{edited=false}={}){
  recordRevision(r);if(driveLinked)void flush();
  if(edited||r.kind!=='task'||!r.due){if(r.kind==='task'&&r.done)void syncReminder(r);return;}
  void syncReminder(r);
  if(alerts&&alertState&&!alertState.granted&&alertState.askable)void askAlerts();
  if(!canSchedule||!cache.calendarId||!google?.accessToken){notify('Task saved. Connect Calendar so dated tasks reach your calendar.');refreshSoon();return;}
  const chosen=r.taskTime||state.timing.taskTime, lead=state.timing.lead;
  if(!chosen||lead===''){notify('Task saved. Set the time and reminder first to schedule future captures.');return;}
  void (async()=>{
   try{await schedule(google.accessToken,cache.calendarId,makeCalendarEvent(r,{localTime:chosen,reminderMinutes:Number(lead)}));notify('Task added to your Takhti calendar.');}
   catch{notify('Task saved locally, but Calendar did not accept it.');}
  })();
 },sortPhoto:sortRecord,remove:async id=>{
  const index=state.records.findIndex(r=>r.id===id);
  if(index<0)return;
  const [record]=state.records.splice(index,1);
  const tombstone={version:1,revisionId:crypto.randomUUID(),updatedAt:new Date().toISOString(),record:structuredClone(record),deleted:true};
  cache.revisions[id]=tombstone;cache.outbox=cache.outbox.filter(r=>r.record.id!==id);cache.outbox.push(tombstone);
  persist();render();
  if(driveLinked)await flush();
  if(alerts)void alerts.cancel({id});
  notify(driveLinked?'Deleted. Other devices drop it on its next sync.':'Deleted from this device.');
 },summary:()=>summary(),
 visionEnabled:()=>visionEnabled(),aiOffMessage:()=>aiOffMessage(),refreshState:()=>refreshState(),attachTo,openAttachment,sharePdf,filesAvailable:()=>!!(driveLinked&&google?.accessToken),refreshAlerts,askAlerts,syncReminder,
 async idle({strokes,epoch,current}){
  if(!visionEnabled()||!strokes.length||epoch===visionEpoch||!current())return;
  visionEpoch=epoch;const ink=presentInk(strokes);const result=await gate({ink,idToken:google?.idToken,current:()=>current()&&visionEnabled()});
  if(!current())return;
  if(result.mode==='classified'&&result.result){autoSave(result.result);notify('New handwriting sorted.');}
  else if(result.mode==='key-rejected')notify(result.message||'Google rejected your Gemini key. Paste a new one in Settings.');
  else if(result.mode==='rate-limited'||result.mode==='cooldown')notify('Auto-sort is taking a break. Your draft is saved here; you can sort it manually.');
  else if(!['superseded','off'].includes(result.mode))notify('Auto-sort couldn’t read this capture. Your draft is still here.');
 }};
}
