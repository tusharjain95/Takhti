import {verifyOwner,verifyOwnerAccessToken} from '../server/owner.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({ok:false});
 const auth=req.headers.authorization, domain=process.env.TAKHTI_ALLOWED_ORIGIN;
 if(!domain||req.headers.origin!==domain||typeof auth!=='string'||!auth.startsWith('Bearer '))return res.status(403).json({ok:false});
 const credential=auth.slice(7), clientId=process.env.GOOGLE_OAUTH_CLIENT_ID, ownerEmail=process.env.TAKHTI_OWNER_EMAIL;
 const owner=credential.split('.').length===3
   ? await verifyOwner(credential,{clientId,androidClientId:process.env.TAKHTI_ANDROID_CLIENT_ID,ownerEmail})
   : await verifyOwnerAccessToken(credential,{clientId,ownerEmail,scopes:['https://www.googleapis.com/auth/drive.appdata']});
 if(!owner)return res.status(401).json({ok:false});
 const accessToken=req.body?.googleAccessToken;
 if(accessToken!==undefined){
  if(typeof accessToken!=='string'||accessToken.length<8||accessToken.length>4096)return res.status(400).json({ok:false});
  try{const g=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization:`Bearer ${accessToken}`},signal:AbortSignal.timeout(4000)});
  if(!g.ok)return res.status(401).json({ok:false});const u=await g.json();if(u.sub!==owner||u.email_verified!==true)return res.status(403).json({ok:false});}
  catch{return res.status(503).json({ok:false});}
 }
 return res.status(200).json({ok:true});
}
