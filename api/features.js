export default function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).json({error:'method'});
  const clientId=process.env.GOOGLE_OAUTH_CLIENT_ID||'';
  const ownerConfigured=!!(clientId&&process.env.TAKHTI_OWNER_EMAIL);
  return res.status(200).json({googleClientId:ownerConfigured?clientId:'',aiAvailable:ownerConfigured&&!!process.env.GEMINI_API_KEY,geminiConfigured:!!process.env.GEMINI_API_KEY});
}
