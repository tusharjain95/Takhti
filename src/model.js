export const categories=['breadcrumb','task','note'];
export const idleDelay=4000;
export const freshState=()=>({version:1,records:[],draft:[],text:'',keepAwake:false});
export function dayKey(time=new Date(),zone='Asia/Kolkata') {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(time).map(({type,value})=>[type,value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function digest(records,time=new Date(),zone='Asia/Kolkata') {
  const today=dayKey(time,zone), previous=new Date(`${today}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate()-1);
  const yesterday=previous.toISOString().slice(0,10);
  const pending=records.filter(r=>r.kind==='task'&&!r.done);
  return {today:pending.filter(r=>r.due&&r.due<=today).sort((a,b)=>a.due.localeCompare(b.due)||a.createdAt.localeCompare(b.createdAt)).slice(0,3),yesterday:pending.filter(r=>r.due&&r.due<=yesterday),breadcrumb:records.find(r=>r.kind==='breadcrumb'&&!r.done&&dayKey(new Date(r.createdAt),zone)===yesterday)??null};
}
export function capture({kind,text,strokes,photo='',due='',taskTime='',attachments=[],id=crypto.randomUUID(),createdAt=new Date().toISOString()}) {
  const title=text.trim();
  const files=Array.isArray(attachments)?attachments.filter(f=>f&&typeof f.name==='string'):[];
  if (!categories.includes(kind)||(!title&&!strokes.length&&!photo&&!files.length)) throw new Error('Write, type, add a photo or attach a file before saving.');
  if (due && (!/^\d{4}-\d{2}-\d{2}$/.test(due)||Number.isNaN(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)) throw new Error('Choose a real date.');
  if(taskTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(taskTime))throw new Error('Choose a valid task time.');
  return {id,kind,title,strokes:structuredClone(strokes),...(photo?{photo}:{}),...(files.length?{attachments:files}:{}),due:kind==='task'?due:'',taskTime:kind==='task'&&due?taskTime:'',done:false,createdAt};
}
export function resume(records) {return records.find(r=>r.kind==='breadcrumb'&&!r.done)??null;}

export function writingDays(records, time=new Date(), zone='Asia/Kolkata') {
  const used = new Set(records.map(r=>dayKey(new Date(r.createdAt),zone)));
  const today = new Date(`${dayKey(time,zone)}T00:00:00Z`);
  return Array.from({length:7},(_,i)=>{const day=new Date(today);day.setUTCDate(day.getUTCDate()+i-6);const date=day.toISOString().slice(0,10);return {date,label:new Intl.DateTimeFormat('en',{timeZone:'UTC',weekday:'short'}).format(day),wrote:used.has(date),today:i===6};});
}
