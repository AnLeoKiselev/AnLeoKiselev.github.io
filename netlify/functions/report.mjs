import { getStore } from "@netlify/blobs";
import { bucket,closeHour,openStore } from "../counter.mjs";
const stop=()=>new Response(null,{status:204});
async function post(summary) {
  const repo=process.env.PORTFOLIO_RELAY_REPO||"",num=process.env.PORTFOLIO_RELAY_PR||"";
  if(!/^[A-Za-z0-9-]+\/portfolio-visit-relay$/i.test(repo)||!/^\d+$/.test(num))throw Error("Private relay settings missing");
  const headers={"authorization":"Bearer "+process.env.PORTFOLIO_RELAY_TOKEN,"accept":"application/vnd.github+json","content-type":"application/json","x-github-api-version":"2026-03-10","user-agent":"portfolio-hourly-counter"};
  const base="https://api.github.com/repos/"+repo;
  let r=await fetch(base,{headers,redirect:"error",signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error("Cannot verify relay");
  const meta=await r.json();
  if(meta.private!==true||meta.full_name?.toLowerCase()!==repo.toLowerCase())throw Error("Relay is not private");
  r=await fetch(base+"/issues/"+num+"/comments",{method:"POST",headers,redirect:"error",
    signal:AbortSignal.timeout(6000),body:JSON.stringify({body:"PORTFOLIO_LOADS v1 "+JSON.stringify(summary)})});
  if(r.status!==201)throw Error("Relay delivery failed");
}
export default async ()=>{
  if(process.env.PORTFOLIO_COUNTER_ENABLED!=="yes"||!process.env.PORTFOLIO_RELAY_TOKEN)return stop();
  const s=openStore(getStore), now=bucket(Date.now());
  try{await closeHour(s,now-3600000,post);}
  finally{await s.delete("h"+(now-48*3600000));}
  return stop();
};
export const config={schedule:"5 * * * *"};
