// Best-effort per-process server limit + separate provider-set free-project quota.
export function makeLimiter({minuteLimit=2,dayLimit=30,clock=Date.now}={}){
  let lastMinute=[],dayStart=0,dayCount=0;
  return ()=>{
    const now=clock(),day=Math.floor(now/86_400_000);if(day!==dayStart){dayStart=day;dayCount=0;}
    lastMinute=lastMinute.filter(t=>now-t<60_000);
    if(lastMinute.length>=minuteLimit||dayCount>=dayLimit)return false;
    lastMinute.push(now);dayCount++;return true;
  };
}
