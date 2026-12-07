import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
const script=readFileSync(new URL("../client.js",import.meta.url),"utf8");
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
function run({storage=store(),session=store(),search="",gpc=false,key="a".repeat(32),path="/"}={}){
  const sends=[],buttons=[],listeners={};
  const control={tagName:"BUTTON",closest:s=>s==="article[id]"?{id:"mercuryo"}:null};
  const make=tag=>({tagName:tag.toUpperCase(),append(...a){for(const x of a)if(x.tagName==="BUTTON")buttons.push(x);},replaceChildren(...a){buttons.length=0;this.append(...a);},addEventListener(_,fn){this.cb=fn;}});
  vm.runInNewContext(script,{window:{PORTFOLIO_AMPLITUDE:{apiKey:key,region:"EU"}},location:{search,pathname:path,hostname:"anleokiselev.github.io"},
    URL,URLSearchParams,crypto:webcrypto,navigator:{globalPrivacyControl:gpc},localStorage:storage,sessionStorage:session,
    document:{visibilityState:"visible",referrer:"https://www.linkedin.com/private?q=never",documentElement:{lang:"en"},body:make("body"),createElement:make,querySelectorAll:()=>[control],addEventListener:(k,cb)=>listeners[k]=cb},
    fetch:(url,opts)=>{sends.push({url,opts,body:JSON.parse(opts.body)});return Promise.resolve();}});
  return {sends, storage, session, listeners,control, click:label=>buttons.find(x=>x.textContent===label).cb()};
}
test("before consent and after reject, disabled endpoint, GPC and owner opt-out",()=>{
  const a=run();assert.equal(a.sends.length,0);a.click("Reject");assert.equal(a.sends.length,0);
  a.storage.setItem("portfolio-metrics-choice","yes");
  assert.equal(run({storage:a.storage,key:""}).sends.length,0);
  assert.equal(run({storage:a.storage,gpc:true}).sends.length,0);
  assert.equal(run({storage:a.storage,search:"?analytics=off"}).sends.length,0);
  assert.equal(a.storage.getItem("portfolio-metrics-choice"),"no");
});
test("one visit per tab; click/expand only after opt-in and no raw data",()=>{
  const a=run();a.click("Allow analytics");
  const element={tagName:"DETAILS",open:true,closest:s=>s==="article[id]"?{id:"mercuryo"}:null};
  a.listeners.toggle({target:element});a.listeners.toggle({target:element});
  a.listeners.click({target:{closest:()=>a.control}});
  const b=run({storage:a.storage,session:a.session,path:"/mercuryo.html"});
  assert.equal(b.sends.length,1);assert.equal(b.sends[0].body.events[0].event_type,"Portfolio Case Opened");
  assert.deepEqual(a.sends.map(i=>i.body.events[0].event_type),["Portfolio Visit","Portfolio Case Opened","Portfolio Control Clicked"]);
  const e=a.sends[2].body.events[0];assert.equal(e.event_properties.source,"linkedin");assert.equal(e.event_properties.case,"mercuryo");
  assert.equal(e.time%60000,0);assert.deepEqual(Object.keys(e),["event_type","device_id","time","insert_id","event_properties"]);assert.equal(a.sends[0].opts.referrerPolicy,"no-referrer");
  a.click("Analytics settings");a.click("Reject");a.listeners.click({target:{closest:()=>a.control}});assert.equal(a.sends.length,3);
});
