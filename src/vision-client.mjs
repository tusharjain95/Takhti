export function presentInk(strokes){
  const points=strokes.flat(); if(!points.length) return null;
  const bound=points.reduce((d,p)=>[Math.min(d[0],p.x),Math.min(d[1],p.y),Math.max(d[2],p.x),Math.max(d[3],p.y)],[1,1,0,0]);
  const x0=Math.max(0,bound[0]-.05),y0=Math.max(0,bound[1]-.06),x1=Math.min(1,bound[2]+.05),y1=Math.min(1,bound[3]+.06);
  const w=Math.max(.08,x1-x0),h=Math.max(.08,y1-y0), width=768, height=Math.max(160,Math.min(600,Math.round(width*h/w)));
  const bitmap=document.createElement('canvas');bitmap.width=width;bitmap.height=height;
  const c=bitmap.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,width,height);c.strokeStyle=c.fillStyle='#202a24';c.lineCap=c.lineJoin='round';
  const pos=p=>[15+(p.x-x0)/w*(width-30),15+(p.y-y0)/h*(height-30)];
  for(const s of strokes){if(!s.length)continue;const a=pos(s[0]);c.beginPath();if(s.length===1){c.arc(...a,3,0,Math.PI*2);c.fill();continue;}c.lineWidth=4;c.moveTo(...a);for(const p of s.slice(1))c.lineTo(...pos(p));c.stroke();}
  return bitmap.toDataURL('image/png');
}
// UI owns draft revisions; only commit a result if it still matches the exact revision uploaded.
// `classify` replaces the server call when the device sorts with the user's own key.
export function makeVisionGate({clock=Date.now,fetchImpl=fetch,minimumGap=30_000,classify=null}={}) {
 let lastAttempt=-Infinity,unhealthyUntil=0,active=false;
 return async ({ink,idToken,paused=false,current=()=>true})=>{
   if(paused||!ink||!current())return {mode:'off'};
   if(!classify&&!idToken)return {mode:'off'};
   const now=clock();if(active||now<unhealthyUntil||now-lastAttempt<minimumGap)return {mode:'cooldown'};
   lastAttempt=now;active=true;
   try{
     let out;
     if(classify){
       out=await classify({ink});
     }else{
       const r=await fetchImpl('/api/classify',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${idToken}`},signal:AbortSignal.timeout(10_000),body:JSON.stringify({image:ink})});
       if(r.status===429){unhealthyUntil=clock()+120_000;return {mode:'rate-limited'};}
       if(!current())return {mode:'superseded'};
       if(!r.ok)out={mode:r.status===422?'unclear':r.status===401?'login':'unavailable'};
       else out=await r.json();
     }
     if(out?.mode==='rate-limited')unhealthyUntil=clock()+120_000;
     return current()?(out||{mode:'unavailable'}):{mode:'superseded'};
   }catch{return {mode:'unavailable'};}finally{active=false;}
 };
}
