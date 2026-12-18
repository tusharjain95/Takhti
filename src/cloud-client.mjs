export const scopes=Object.freeze({identity:'openid email',drive:'https://www.googleapis.com/auth/drive.appdata',calendar:'https://www.googleapis.com/auth/calendar.app.created'});
const SESSION_KEY='takhti.session';
let loading;
function loadIdentity(){
 if(window.google?.accounts?.id&&window.google?.accounts?.oauth2)return Promise.resolve(window.google.accounts);
 return loading??=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=()=>window.google?.accounts?resolve(window.google.accounts):reject(Error('Google sign-in did not load'));
  s.onerror=()=>reject(Error('Unable to load Google sign-in'));
  document.head.append(s);
 });
}
function remembered(){try{return localStorage.getItem(SESSION_KEY)==='1';}catch{return false;}}
function remember(on){try{localStorage.setItem(SESSION_KEY,on?'1':'0');}catch{}}
export function sessionRemembered(){return remembered();}
export async function makeGoogleClient(config, button, onSignedIn, onError) {
 if(!config.googleClientId)throw Error('Google sign-in is not set up');
 const accounts=await loadIdentity(); let idToken=null, authToken=null, expiresAt=0, settleRestore=null;
 accounts.id.initialize({client_id:config.googleClientId,auto_select:true,callback:async response=>{
   const token=response.credential;
   if(!token){settleRestore?.(false);onError(Error('No sign-in credential'));return;}
   try{
    const check=await fetch('/api/owner-session',{method:'POST',headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(4500)});
    if(!check.ok)throw Error('This Google account is not the Takhti owner');
    idToken=token;remember(true);onSignedIn();settleRestore?.(true);
   }catch(e){settleRestore?.(false);onError(e);}
   settleRestore=null;
 }});
 accounts.id.renderButton(button,{theme:'outline',size:'medium',text:'continue_with',shape:'pill'});
 const authGrant=accounts.oauth2.initTokenClient({client_id:config.googleClientId,scope:scopes.identity,include_granted_scopes:true,callback:()=>{}});
 const silentGrant=wanted=>new Promise((resolve,reject)=>{
  let settled=false;const done=(fn,v)=>{if(settled)return;settled=true;fn(v);};
  const client=accounts.oauth2.initTokenClient({client_id:config.googleClientId,scope:wanted,include_granted_scopes:true,callback:r=>done(resolve,r)});
  client.error_callback=()=>done(reject,Error('Google permission was not granted'));
  try{client.requestAccessToken({prompt:'none'});}catch(e){done(reject,e);}
  setTimeout(()=>done(reject,Error('Google did not renew access')),9000);
 });
 const accept=async r=>{
  if(!r||r.error||!r.access_token)throw Error('Google permission was not granted');
  if(!accounts.oauth2.hasGrantedAllScopes(r,scopes.drive,...(r.__calendar?[scopes.calendar]:[])))throw Error('The requested permission was not granted');
  const own=await fetch('/api/owner-session',{method:'POST',headers:{authorization:`Bearer ${idToken}`,'content-type':'application/json'},body:JSON.stringify({googleAccessToken:r.access_token}),signal:AbortSignal.timeout(6000)});
  if(!own.ok)throw Error('Choose the same Google account for sign-in and data access');
  authToken=r.access_token;expiresAt=Date.now()+Math.max(1,Number(r.expires_in)||0)*1000;
 };
 return {get idToken(){return idToken;},get accessToken(){return expiresAt>Date.now()+8_000?authToken:null;},
  async restore(){
   if(!remembered())return {linked:false,calendar:false};
   const attempts=[[scopes.identity,scopes.drive,scopes.calendar],[scopes.identity,scopes.drive]];
   for(const wanted of attempts){
    try{
     const r=await silentGrant(wanted.join(' '));
     if(!r?.access_token)continue;
     const own=await fetch('/api/owner-session',{method:'POST',headers:{authorization:`Bearer ${r.access_token}`,'content-type':'application/json'},body:JSON.stringify({googleAccessToken:r.access_token}),signal:AbortSignal.timeout(6000)});
     if(!own.ok)continue;
     authToken=r.access_token;expiresAt=Date.now()+Math.max(1,Number(r.expires_in)||0)*1000;
     return {linked:true,calendar:wanted.includes(scopes.calendar)&&accounts.oauth2.hasGrantedAllScopes(r,scopes.calendar)};
    }catch{}
   }
   return {linked:false,calendar:false};
  },
  requestData({calendar=false,silent=false}={}){
  if(!idToken)return Promise.reject(Error('Sign in to Takhti before connecting Drive'));
  const wanted=[scopes.identity,scopes.drive,...(calendar?[scopes.calendar]:[])].join(' ');
  const withCalendar=r=>{r.__calendar=calendar;return accept(r);};
  if(silent)return silentGrant(wanted).then(withCalendar);
  return new Promise((resolve,reject)=>{
    authGrant.error_callback=()=>reject(Error('Google permission was not granted'));
    authGrant.callback=async r=>{try{await withCalendar(r);resolve();}catch(e){reject(e);}};
    authGrant.requestAccessToken({scope:wanted,prompt:'select_account'});
  });
 },clear(){idToken=authToken=null;expiresAt=0;remember(false);accounts.id.disableAutoSelect();}};
}
