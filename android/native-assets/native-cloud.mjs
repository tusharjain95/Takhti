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
 let owner=false,authorized=false;const enter=document.createElement('button');enter.textContent='Continue with Google';button.append(enter);
 enter.onclick=async()=>{
  if(enter.disabled)return;enter.disabled=true;owner=authorized=false;
  try{const r=await invoke('login',{},180000);if(r.status!==200){let why='';try{why=JSON.parse(r.body||'{}').error||'';}catch{}throw Error(why?`Google sign-in failed (${why}).`:'Google sign-in was not completed or is not the Takhti owner.');}owner=true;signed();}
  catch(e){error(e);}finally{enter.disabled=false;}
 };
 return {get idToken(){return owner?'native-owner-session':null;},
  async restore(){
   try{const r=await invoke('restore',{},20000);const body=JSON.parse(r.body||'{}');if(!body.linked)return {linked:false,calendar:false};
    owner=true;authorized=true;signed();return {linked:true,calendar:!!body.calendar};}catch{return {linked:false,calendar:false};}
  },get accessToken(){return authorized?'native-google-session':null;},async requestData({calendar=false}={}){
  if(!owner)throw Error('Sign in first');const r=await invoke('connect',{calendar},180000);if(r.status!==200)throw Error('Google access not granted');authorized=true;
 },clear(){owner=authorized=false;void invoke('logout').catch(()=>{});}};
}
