import {makeGoogleClient,sessionRemembered} from './cloud-client.mjs';
import {downloadRevisions,uploadRevision,mergeRevisions,createCalendar,getCalendarPointer,setCalendarPointer,schedule,makeCalendarEvent} from './google-records.mjs';
import {presentInk,makeVisionGate} from './vision-client.mjs';
const $=x=>document.getElementById(x);
export async function connectNotebook({state,persist,render,autoSave,cancelVision}){
 state.cloud??={revisions:{},outbox:[],calendarId:'',unsavedCalendarId:''};
 const cache=state.cloud;
 const notify=text=>{$('cloud-status').textContent=text;};
 let google=null,config=null,driveLinked=false,canSchedule=false,busy=false,safeToMakeCalendar=false;
 let visionEpoch=-1;
 const gate=makeVisionGate();
 function update(){
  $('cloud-buttons').hidden=!google?.idToken;
  $('sync-drive').disabled=!driveLinked||busy;
  $('make-calendar').hidden=!canSchedule||!safeToMakeCalendar||!!cache.calendarId;
  $('vision-settings').hidden=!(google?.idToken&&config?.aiAvailable);
  if(!google?.idToken)$('auto-vision').checked=false;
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
  finally{busy=false;update();}
 }
 async function grant(calendar){
  try{
   await google.requestData({calendar});driveLinked=true;canSchedule=calendar;safeToMakeCalendar=false;update();await flush({pull:true});
  }catch{notify('Google access was not granted. Your notebook still works on this device.');}
 }
 try{
  const req=await fetch('/api/features',{cache:'no-store',signal:AbortSignal.timeout(4000)});if(!req.ok)return local();config=await req.json();
  if(!config.googleClientId)return local();
  $('cloud-panel').hidden=false;
  google=await makeGoogleClient(config,$('google-login'),()=>{update();notify('Verified Google account. Choose which service to connect.');},e=>notify(e.message));
  if(sessionRemembered()){
   const back=await google.restore();
   if(back.linked){driveLinked=true;canSchedule=back.calendar;update();await flush({pull:true});if(!$('status').classList.contains('warning'))notify('Reconnected to Google Drive.');}
  }
  $('connect-drive').onclick=()=>grant(true);$('connect-calendar').onclick=()=>grant(true);$('sync-drive').onclick=()=>flush({pull:true});
  $('auto-vision').addEventListener('change',cancelVision);
  $('cloud-logout').onclick=()=>{cancelVision();google.clear();driveLinked=canSchedule=safeToMakeCalendar=false;notify('Disconnected for this tab. Local captures are retained.');update();};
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
   finally{busy=false;$('make-calendar').disabled=false;update();}
  };
 }catch{notify('Google is unavailable. Your local notebook still works.');return local();}
 function local(){return {saved:r=>recordRevision(r),idle:()=>{},visionEnabled:()=>false};}
 return {saved(r,{edited=false}={}){
  recordRevision(r);if(driveLinked)void flush();
  if(edited||r.kind!=='task'||!r.due)return;
  if(!canSchedule||!cache.calendarId||!google?.accessToken){notify('Task saved. Connect Calendar so dated tasks reach your calendar.');const cc=$('connect-calendar');if(cc)cc.hidden=false;return;}
  const chosen=r.taskTime||state.timing.taskTime, lead=state.timing.lead;
  if(!chosen||lead===''){notify('Task saved. Set the time and reminder first to schedule future captures.');return;}
  void (async()=>{
   try{await schedule(google.accessToken,cache.calendarId,makeCalendarEvent(r,{localTime:chosen,reminderMinutes:Number(lead)}));notify('Task added to your Takhti calendar.');}
   catch{notify('Task saved locally, but Calendar did not accept it.');}
  })();
 },sortPhoto:async record=>{
  if(!record?.photo||!google?.idToken||!config?.aiAvailable||!$('auto-vision').checked)return false;
  let result;
  try{result=await gate({ink:record.photo,idToken:google.idToken,current:()=>true});}catch{return false;}
  if(result.mode!=='classified'||!result.result)return false;
  const r=result.result;
  record.kind=r.kind;record.title=String(r.title||'').slice(0,240);
  record.due=r.kind==='task'&&r.dueDate?r.dueDate:'';record.taskTime='';record.unsorted=false;
  persist();recordRevision(record);if(driveLinked)void flush();
  if(record.kind==='task'&&record.due&&canSchedule&&cache.calendarId){
   const chosen=state.timing.taskTime, lead=state.timing.lead;
   if(chosen&&lead!=='')void (async()=>{try{await schedule(google.accessToken,cache.calendarId,makeCalendarEvent(record,{localTime:chosen,reminderMinutes:Number(lead)}));}catch{}})();
  }
  notify(`Photo sorted as a ${record.kind}.`);
  return true;
 },remove:async id=>{
  const index=state.records.findIndex(r=>r.id===id);
  if(index<0)return;
  const [record]=state.records.splice(index,1);
  const tombstone={version:1,revisionId:crypto.randomUUID(),updatedAt:new Date().toISOString(),record:structuredClone(record),deleted:true};
  cache.revisions[id]=tombstone;cache.outbox=cache.outbox.filter(r=>r.record.id!==id);cache.outbox.push(tombstone);
  persist();render();
  if(driveLinked)await flush();
  notify(driveLinked?'Deleted. Other devices drop it on their next sync.':'Deleted from this device.');
 },summary:()=>driveLinked?'Saved on this device. Drive sync is connected.':'Saved on this device. Drive sync is off.',
 visionEnabled:()=>!!(config?.aiAvailable&&google?.idToken&&$('auto-vision').checked),async idle({strokes,epoch,current}){
  if(!this.visionEnabled()||!strokes.length||epoch===visionEpoch||!current())return;
  visionEpoch=epoch;const ink=presentInk(strokes);const result=await gate({ink,idToken:google.idToken,current:()=>current()&&this.visionEnabled()});
  if(!current())return;
  if(result.mode==='classified'&&result.result){autoSave(result.result);notify('New handwriting sorted.');}
  else if(result.mode==='rate-limited'||result.mode==='cooldown')notify('Auto-sort is taking a break. Your draft is saved here; you can sort it manually.');
  else if(!['superseded','off'].includes(result.mode))notify('Auto-sort couldn’t read this capture. Your draft is still here.');
 }};
}
