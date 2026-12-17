export const scopes=Object.freeze({identity:'openid email',drive:'https://www.googleapis.com/auth/drive.appdata',calendar:'https://www.googleapis.com/auth/calendar.app.created'});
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
export async function makeGoogleClient(config, button, onSignedIn, onError) {
 if(!config.googleClientId)throw Error('Google sign-in is not set up');
 const accounts=await loadIdentity(); let idToken=null, authToken=null, expiresAt=0;
 accounts.id.initialize({client_id:config.googleClientId,auto_select:false,callback:async response=>{
   const token=response.credential;
   if(!token){onError(Error('No sign-in credential'));return;}
   try{
    const check=await fetch('/api/owner-session',{method:'POST',headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(4500)});
    if(!check.ok)throw Error('This Google account is not the Takhti owner');
    idToken=token;onSignedIn();
   }catch(e){onError(e);}
 }});
 accounts.id.renderButton(button,{theme:'outline',size:'medium',text:'continue_with',shape:'pill'});
 const authGrant=accounts.oauth2.initTokenClient({client_id:config.googleClientId,scope:scopes.identity,include_granted_scopes:true,callback:()=>{}});
 return {get idToken(){return idToken;},get accessToken(){return expiresAt>Date.now()+8_000?authToken:null;},requestData({calendar=false}={}){
  if(!idToken)return Promise.reject(Error('Sign in to Takhti before connecting Drive'));
  const wanted=[scopes.identity,scopes.drive,...(calendar?[scopes.calendar]:[])].join(' ');
  return new Promise((resolve,reject)=>{
    authGrant.error_callback=()=>reject(Error('Google permission was not granted'));
    authGrant.callback=async r=>{
      if(r.error||!r.access_token){reject(Error('Google permission was not granted'));return;}
      if(!accounts.oauth2.hasGrantedAllScopes(r,scopes.drive,...(calendar?[scopes.calendar]:[]))){reject(Error('The requested permission was not granted'));return;}
      try{
        const own=await fetch('/api/owner-session',{method:'POST',headers:{authorization:`Bearer ${idToken}`,'content-type':'application/json'},body:JSON.stringify({googleAccessToken:r.access_token}),signal:AbortSignal.timeout(6000)});
        if(!own.ok)throw Error('Choose the same Google account for sign-in and data access');
        authToken=r.access_token;expiresAt=Date.now()+Math.max(1,Number(r.expires_in)||0)*1000;resolve();
      }catch(e){reject(e);}
    };
    authGrant.requestAccessToken({scope:wanted,prompt:'select_account'});
  });
 },clear(){idToken=authToken=null;expiresAt=0;accounts.id.disableAutoSelect();}};
}
