// Only accept an IETF-standard Google RS256 ID token for Takhti's own OAuth client.
// A phone-issued token keeps aud on the web client while azp names the Android client, so both are allowed there.
import { createPublicKey, verify } from 'node:crypto';
let jwks;
export async function verifyOwner(token,{clientId,androidClientId,ownerEmail,clock=Date.now,fetchImpl=fetch}={}) {
  if(!clientId||!ownerEmail||typeof token!=='string'||token.length>6000)return null;
  try{
    const parts=token.split('.'); if(parts.length!==3)return null;
    const [header,body]=parts.slice(0,2).map(s=>JSON.parse(Buffer.from(s,'base64url').toString('utf8')));
    const now=Math.trunc(clock()/1000);
    if(header.alg!=='RS256'||typeof header.kid!=='string'||typeof body.sub!=='string'||!body.sub||body.aud!==clientId||(body.azp&&body.azp!==clientId&&body.azp!==androidClientId)||!['accounts.google.com','https://accounts.google.com'].includes(body.iss)||!Number.isFinite(body.exp)||body.exp<=now||!Number.isFinite(body.iat)||body.iat>now+60||body.email_verified!==true||body.email?.toLowerCase()!==ownerEmail.toLowerCase())return null;
    if(!jwks||jwks.expires<=now){
      const r=await fetchImpl('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(3000)}); if(!r.ok)return null;
      const v=await r.json(); if(!Array.isArray(v.keys))return null;
      jwks={keys:v.keys,expires:now+Math.min(3600,Math.max(60,Number(r.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300)))};
    }
    const key=jwks.keys.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig'));
    if(!key||!verify('RSA-SHA256',Buffer.from(`${parts[0]}.${parts[1]}`),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url')))return null;
    return body.sub;
  }catch{return null;}
}

// Accept a Google OAuth access token for the same owner and client, so a returning
// device can refresh access without showing a sign-in prompt again.
export async function verifyOwnerAccessToken(token,{clientId,ownerEmail,scopes=[],clock=Date.now,fetchImpl=fetch}={}) {
  if(!clientId||!ownerEmail||typeof token!=='string'||token.length<20||token.length>4096)return null;
  try{
    const r=await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,{signal:AbortSignal.timeout(4000)});
    if(!r.ok)return null;
    const info=await r.json();
    const now=Math.trunc(clock()/1000);
    const audience=info.azp||info.aud;
    if(audience!==clientId||typeof info.sub!=='string'||!info.sub||info.email_verified!=='true'&&info.email_verified!==true)return null;
    if(String(info.email||'').toLowerCase()!==ownerEmail.toLowerCase())return null;
    if(Number.isFinite(Number(info.exp))&&Number(info.exp)<=now)return null;
    const granted=String(info.scope||'').split(/\s+/);
    for(const scope of scopes)if(!granted.includes(scope))return null;
    return info.sub;
  }catch{return null;}
}
