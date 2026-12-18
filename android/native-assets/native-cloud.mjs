const bridge=window.TakhtiNative;
const pending=new Map();
if(bridge)bridge.onmessage=e=>{
 try{const r=JSON.parse(e.data), cb=pending.get(r.id);if(!cb)return;pending.delete(r.id);clearTimeout(cb.timer);cb.ok(r);}
 catch{}
};
function invoke(command,args={},timeout=15000){
 return new Promise((ok,bad)=>{
  if(!bridge){bad(Error('Native service not available'));return;}
  const id=crypto.randomUUID();const timer=setTimeout(()=>{pending.delete(id);bad(Error('Native request timed out'));},timeout);
  pending.set(id,{ok,bad,timer});try{bridge.postMessage(JSON.stringify({id,command,...args}));}catch(e){clearTimeout(timer);pending.delete(id);bad(e);}
 });
}
export async function nativeFetch(url,opts={}){
 if(opts.signal?.aborted)throw Error('Cancelled');
 const contentType=new Headers(opts.headers||{}).get('content-type')||'application/json';
 const r=await invoke('request',{url:String(url),method:opts.method||'GET',body:opts.body||'',contentType});
 if(opts.signal?.aborted)throw Error('Cancelled');
 return new Response(r.status===204?null:r.body,{status:r.status,headers:{'Content-Type':'application/json'}});
}
export function sessionRemembered(){return !!bridge;}
export async function makeGoogleClient(config,button,signed,error){
 if(!config.googleClientId||!bridge)throw Error('Native Google sign-in is unavailable');
 let signedIn=false,authorized=false;const enter=document.createElement('button');enter.textContent='Continue with Google';button.append(enter);
 enter.onclick=async()=>{
  if(enter.disabled)return;enter.disabled=true;signedIn=authorized=false;
  try{
   const r=await invoke('login',{},180000);
   if(r.status!==200){let why='';try{why=JSON.parse(r.body||'{}').error||'';}catch{}throw Error(why?`Google sign-in failed (${why}).`:'Google sign-in was not completed.');}
   signedIn=true;signed();
  }catch(e){error(e);}finally{enter.disabled=false;}
 };
 return {get idToken(){return signedIn?'native-owner-session':null;},
  async restore(){
   try{const r=await invoke('restore',{},20000);const body=JSON.parse(r.body||'{}');if(!body.linked)return {linked:false,calendar:false};
    signedIn=true;authorized=true;signed();return {linked:true,calendar:!!body.calendar};}catch{return {linked:false,calendar:false};}
  },get accessToken(){return authorized?'native-google-session':null;},async requestData({calendar=false}={}){
  if(!signedIn)throw Error('Sign in first');const r=await invoke('connect',{calendar},180000);if(r.status!==200)throw Error('Google access not granted');authorized=true;
 },clear(){signedIn=authorized=false;void invoke('logout').catch(()=>{});}};
}
function todayInIndia(){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const m={};for(const x of p)m[x.type]=x.value;return `${m.year}-${m.month}-${m.day}`;
}
export async function aiKeyStatus(){try{const r=await invoke('ai-key-status',{},10000);return !!JSON.parse(r.body||'{}').saved;}catch{return false;}}
export async function aiKeySave(key){
 try{
  const r=await invoke('ai-key-save',{key:String(key)},30000);
  if(r.status===200)return {ok:true};
  let message='';try{message=JSON.parse(r.body||'{}').error||'';}catch{}
  return {ok:false,message:message||'Google rejected this key.'};
 }catch{return {ok:false,message:'The key could not be saved on this device.'};}
}
export async function aiKeyClear(){try{const r=await invoke('ai-key-clear',{},10000);return r.status===200;}catch{return false;}}
export async function aiClassify({ink}){
 if(!bridge)return {mode:'off'};
 try{
  const r=await invoke('ai-classify',{image:String(ink||''),today:todayInIndia()},40000);
  if(r.status===200){const o=JSON.parse(r.body||'{}');return o.mode?o:{mode:'unavailable'};}
  if(r.status===403){let message='';try{message=JSON.parse(r.body||'{}').message||'';}catch{}return {mode:'key-rejected',message};}
  if(r.status===429)return {mode:'rate-limited'};
  if(r.status===503)return {mode:'off'};
  if(r.status===422)return {mode:'unclear'};
  return {mode:'unavailable'};
 }catch{return {mode:'unavailable'};}
}
export async function fileAttach(){
 try{
  const r=await invoke('attach',{},180000);
  if(r.status!==200)return {files:[]};
  return JSON.parse(r.body||'{}');
 }catch{return {files:[]};}
}
export async function fileOpen({driveId,name,mime}){
 try{
  const r=await invoke('open-attachment',{driveId:String(driveId||''),name:String(name||'file'),mime:String(mime||'application/octet-stream')},60000);
  const o=JSON.parse(r.body||'{}');
  return {ok:!!o.ok,message:o.message||''};
 }catch{return {ok:false,message:'That file could not be opened.'};}
}
export async function fileShare({name,mime,base64}){
 try{
  const r=await invoke('share-file',{name:String(name||'file'),mime:String(mime||'application/octet-stream'),base64:String(base64||'')},120000);
  const o=JSON.parse(r.body||'{}');
  return {ok:!!o.ok,message:o.message||''};
 }catch{return {ok:false,message:'The file could not be shared.'};}
}
export async function stylusPresent(){
 try{
  const r=await invoke('stylus',{},8000);
  return !!JSON.parse(r.body||'{}').present;
 }catch{return false;}
}
export async function notifyStatus(){
 try{const r=await invoke('notify-status',{},8000);return JSON.parse(r.body||'{}');}catch{return {granted:false,askable:false};}
}
export async function notifyAsk(){
 try{const r=await invoke('notify-ask',{},120000);return JSON.parse(r.body||'{}');}catch{return {granted:false};}
}
export async function notifySettings(){
 try{await invoke('notify-settings',{},10000);return true;}catch{return false;}
}
export async function reminderSet({id,title,at}){
 try{const r=await invoke('reminder-set',{id:String(id),title:String(title||'Takhti task'),at:Number(at)||0},10000);return JSON.parse(r.body||'{}');}catch{return {scheduled:false};}
}
export async function reminderCancel({id}){
 try{await invoke('reminder-cancel',{id:String(id)},10000);return true;}catch{return false;}
}
