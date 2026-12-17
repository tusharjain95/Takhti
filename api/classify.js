import {classify} from '../server/gemini.mjs';
import {verifyOwner} from '../server/owner.mjs';
import {makeLimiter} from '../server/policy.mjs';
const permit=makeLimiter();
function dayKey(){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({mode:'method'});
  if(!process.env.GEMINI_API_KEY)return res.status(503).json({mode:'off'});
  const auth=req.headers.authorization;
  const domain=process.env.TAKHTI_ALLOWED_ORIGIN;
  if(!domain||req.headers.origin!==domain||typeof auth!=='string'||!auth.startsWith('Bearer '))return res.status(403).json({mode:'login'});
  const owner=await verifyOwner(auth.slice(7),{clientId:process.env.GOOGLE_OAUTH_CLIENT_ID,ownerEmail:process.env.TAKHTI_OWNER_EMAIL});
  if(!owner)return res.status(401).json({mode:'login'});
  if(!permit())return res.status(429).json({mode:'rate-limited'});
  const {status,...out}=await classify({image:req.body?.image,apiKey:process.env.GEMINI_API_KEY,today:dayKey()});
  return res.status(status).json(out);
}
