import { getStore } from "@netlify/blobs";
import { increment,openStore,pages,shouldCount } from "../counter.mjs";
import type { Config, Context } from "@netlify/edge-functions";
export default async (req:Request, context:Context) => {
  const res=await context.next();
  if(Netlify.env.get("PORTFOLIO_COUNTER_ENABLED")==="yes" && shouldCount(req,res)) {
    const now=Date.now();
    context.waitUntil(Promise.resolve().then(()=>increment(openStore(getStore),now)).catch(()=>{}));
  }
  return res;
};
export const config:Config={path:pages};
