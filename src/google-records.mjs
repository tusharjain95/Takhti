// Browser-side Google Workspace transport. Receives an access token from the user's consent flow.
// Immutable revisions avoid clobbering another device's offline changes. Send only Takhti records.
const DRIVE='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3';
const CAL='https://www.googleapis.com/calendar/v3';
const NAME='takhti-revision-v1.json';
const revisionLimit=500;
export async function googleJson(url,token,opts={},fetchImpl=fetch) {
  const r=await fetchImpl(url,{...opts,headers:{authorization:`Bearer ${token}`,...opts.headers},signal:AbortSignal.timeout(10_000)});
  if(!r.ok){const e=new Error(`Google request failed (${r.status})`);e.status=r.status;throw e;}
  return r.status===204?null:r.json();
}
export function mergeRevisions(...batches){
  const latest=new Map();
  for(const rows of batches)for(const r of rows){if(!validRevision(r))continue;const current=latest.get(r.record.id);
    if(!current||r.updatedAt>current.updatedAt||(r.updatedAt===current.updatedAt&&r.revisionId>current.revisionId))latest.set(r.record.id,r);
  }
  return [...latest.values()].filter(r=>r.deleted!==true).sort((a,b)=>b.record.createdAt.localeCompare(a.record.createdAt)||b.revisionId.localeCompare(a.revisionId));
}
function validRevision(r){return r?.version===1&&typeof r.revisionId==='string'&&/^[a-f0-9-]{36}$/i.test(r.revisionId)&&typeof r.updatedAt==='string'&&Number.isFinite(Date.parse(r.updatedAt))&&typeof r.record?.id==='string'&&typeof r.record.createdAt==='string'&&['breadcrumb','task','note'].includes(r.record.kind)&&Array.isArray(r.record.strokes)&&typeof r.record.title==='string';}
export async function downloadRevisions(token,fetchImpl=fetch){
  let page,files=[];
  do{
    const q=new URLSearchParams({spaces:'appDataFolder',q:`name = '${NAME}'`,fields:'nextPageToken,files(id,appProperties)',pageSize:'100'});
    if(page)q.set('pageToken',page);
    const r=await googleJson(`${DRIVE}/files?${q}`,token,{},fetchImpl);files.push(...(r.files||[]));page=r.nextPageToken;
    if(files.length>revisionLimit)throw Error('Takhti Drive revision limit reached; no new data downloaded');
  }while(page);
  const revisions=[];
  for(let i=0;i<files.length;i+=6){const part=await Promise.all(files.slice(i,i+6).map(({id})=>googleJson(`${DRIVE}/files/${encodeURIComponent(id)}?alt=media`,token,{},fetchImpl)));revisions.push(...part.filter(validRevision));}
  return revisions;
}
export async function uploadRevision(token,rev,fetchImpl=fetch){
  if(!validRevision(rev))throw Error('Invalid revision');
  const body=JSON.stringify(rev);if(body.length>1_000_000)throw Error('Capture is too large for sync');
  const q=new URLSearchParams({spaces:'appDataFolder',q:`appProperties has { key='takhtiRevision' and value='${rev.revisionId}' }`,fields:'files(id)',pageSize:'1'});
  const found=await googleJson(`${DRIVE}/files?${q}`,token,{},fetchImpl);if(found.files?.length)return found.files[0];
  const b=`takhti-${crypto.randomUUID()}`;
  const meta={name:NAME,parents:['appDataFolder'],mimeType:'application/json',appProperties:{takhtiRevision:rev.revisionId}};
  return googleJson(`${UPLOAD}/files?uploadType=multipart&fields=id`,token,{method:'POST',headers:{'content-type':`multipart/related; boundary=${b}`},body:`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`},fetchImpl);
}
export async function probeDrive(token,fetchImpl=fetch){
 const q=new URLSearchParams({spaces:'appDataFolder',fields:'files(id)',pageSize:'1'});
 try{const r=await fetchImpl(`${DRIVE}/files?${q}`,{headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(8000)});return r.ok;}catch{return false;}
}
export async function probeCalendar(token,calendarId,fetchImpl=fetch){
 if(!calendarId)return false;
 try{const r=await fetchImpl(`${CAL}/calendars/${encodeURIComponent(calendarId)}/events?maxResults=1`,{headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(8000)});return r.ok;}catch{return false;}
}
export async function uploadAttachment(token,{name,mime,blob},fetchImpl=fetch){
 if(!(blob instanceof Blob))throw Error('Nothing to upload');
 const type=mime||'application/octet-stream';
 const boundary=`takhti-${crypto.randomUUID()}`;
 const meta={name:String(name||'file').slice(0,200),parents:['appDataFolder'],mimeType:type,appProperties:{takhtiAttachment:'1'}};
 const body=new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${type}\r\n\r\n`,blob,`\r\n--${boundary}--`],{type:`multipart/related; boundary=${boundary}`});
 const r=await fetchImpl(`${UPLOAD}/files?uploadType=multipart&fields=id`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':`multipart/related; boundary=${boundary}`},body});
 if(!r.ok)throw Error(`Upload failed (${r.status})`);
 const saved=await r.json();
 if(!saved?.id)throw Error('Upload failed');
 return saved.id;
}
export async function downloadAttachment(token,driveId,fetchImpl=fetch){
 const r=await fetchImpl(`${DRIVE}/files/${encodeURIComponent(driveId)}?alt=media`,{headers:{authorization:`Bearer ${token}`}});
 if(!r.ok)throw Error(`Download failed (${r.status})`);
 return r.blob();
}
export async function createCalendar(token,fetchImpl=fetch){
  return googleJson(`${CAL}/calendars`,token,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({summary:'Takhti',description:'Tasks captured in Takhti',timeZone:'Asia/Kolkata'})},fetchImpl);
}
export function makeCalendarEvent(record,{localTime,reminderMinutes}){
  if(record.kind!=='task'||!/^\d{4}-\d{2}-\d{2}$/.test(record.due)||!Number.isInteger(reminderMinutes)||reminderMinutes<0||reminderMinutes>40_320||!/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime))throw Error('A confirmed date, time and reminder are required');
  const safeId=record.id.replaceAll('-','').toLowerCase(); if(!/^[0-9a-v]{5,1024}$/.test(safeId))throw Error('Invalid event ID');
  const iso=`${record.due}T${localTime}:00+05:30`;const start=new Date(iso);if(!Number.isFinite(+start)||new Date(`${record.due}T00:00Z`).toISOString().slice(0,10)!==record.due)throw Error('Invalid event date');
  return {id:safeId,summary:record.title.slice(0,240),start:{dateTime:iso,timeZone:'Asia/Kolkata'},end:{dateTime:new Date(+start+15*60_000).toISOString(),timeZone:'Asia/Kolkata'},reminders:{useDefault:false,overrides:[{method:'popup',minutes:reminderMinutes}]}};
}
export async function schedule(token,calendarId,event,fetchImpl=fetch){
  const base=`${CAL}/calendars/${encodeURIComponent(calendarId)}/events`;
  try{return await googleJson(base,token,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(event)},fetchImpl);}
  catch(e){if(e.status!==409)throw e;return googleJson(`${base}/${encodeURIComponent(event.id)}`,token,{},fetchImpl);}
}
const CALENDAR_FILE='takhti-calendar-v1.json';
export async function getCalendarPointer(token,fetchImpl=fetch){
 const q=new URLSearchParams({spaces:'appDataFolder',q:`name = '${CALENDAR_FILE}'`,fields:'files(id)',orderBy:'createdTime',pageSize:'2'});
 const r=await googleJson(`${DRIVE}/files?${q}`,token,{},fetchImpl);
 if(!r.files?.length)return '';
 const data=await googleJson(`${DRIVE}/files/${encodeURIComponent(r.files[0].id)}?alt=media`,token,{},fetchImpl);
 return typeof data?.calendarId==='string'?data.calendarId:'';
}
export async function setCalendarPointer(token,calendarId,fetchImpl=fetch){
 const existing=await getCalendarPointer(token,fetchImpl);if(existing)return existing;
 const b=`takhti-${crypto.randomUUID()}`, meta={name:CALENDAR_FILE,parents:['appDataFolder'],mimeType:'application/json'};
 await googleJson(`${UPLOAD}/files?uploadType=multipart&fields=id`,token,{method:'POST',headers:{'content-type':`multipart/related; boundary=${b}`},body:`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({calendarId})}\r\n--${b}--`},fetchImpl);return calendarId;
}
