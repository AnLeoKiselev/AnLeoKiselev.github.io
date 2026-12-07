export const pages=["/","/index.html","/mercuryo.html","/gazprom-pay.html","/sber-id-business.html","/delivery-dashboard.html"];
export const openStore=(getStore)=>getStore({name:"portfolio-hourly-loads",consistency:"strong",region:"eu-central-1"});
const hourMs=3600000;
export const bucket=(now)=>Math.floor(now/hourMs)*hourMs;
export function shouldCount(req,res) {
  const u=new URL(req.url), h=req.headers;
  return req.method==="GET" && res.status===200 && res.headers.get("content-type")?.startsWith("text/html") &&
    pages.includes(u.pathname) && u.searchParams.get("analytics")!=="off" &&
    h.get("sec-gpc")!=="1" && h.get("dnt")!=="1" &&
    (!h.has("sec-fetch-dest")||h.get("sec-fetch-dest")==="document") &&
    !/bot\b|crawl|spider|preview|headless|curl\b|wget\b/i.test(h.get("user-agent")||"") &&
    !/prefetch|prerender/i.test((h.get("purpose")||"")+" "+(h.get("sec-purpose")||""));
}
export async function increment(store,now) {
  const key="h"+bucket(now);
  for(let i=0;i<5;i++){
    const current=await store.getWithMetadata(key,{type:"json"});
    if(current?.data?.closed)return false;
    const result=await store.setJSON(key,{loads:(current?.data?.loads??0)+1,closed:false},
      current?{onlyIfMatch:current.etag}:{onlyIfNew:true});
    if(result.modified)return true;
  }
  return false;
}
export async function closeHour(store,start,notify) {
  const key="h"+start;
  for(let i=0;i<4;i++){
    const old=await store.getWithMetadata(key,{type:"json"});
    if(!old?.data?.loads||old.data.closed)return false;
    const claim=await store.setJSON(key,{loads:old.data.loads,closed:true},{onlyIfMatch:old.etag});
    if(!claim.modified)continue;
    await notify({hour_utc:new Date(start).toISOString(),loads:old.data.loads});
    return true;
  }
  return false;
}
