import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { randomUUID, webcrypto } from "node:crypto";
import worker, { Visit } from "./worker.mjs";
const origin = "https://anleokiselev.github.io";
const endpoint = "https://example.workers.dev/visit";
const linked = "https://www.linkedin.com/path?private=ignored";
const script = readFileSync(new URL("../analytics/client.js",import.meta.url),"utf8");
const store = () => { const m = new Map(); return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}; };
function client({q="",gpc=false,webdriver=false,path="/", config=endpoint,local=store(),tab=store()}={}) {
  const calls = [], buttons = [], listeners={};
  const make = tag => ({tagName:tag.toUpperCase(), append(...args) { for(const el of args) if(el.tagName==="BUTTON") buttons.push(el); }, replaceChildren(){buttons.length=0;}, addEventListener(_type,cb){this.cb=cb;}});
  vm.runInNewContext(script,{window:{PORTFOLIO_ANALYTICS_ENDPOINT:config},location:{search:q,pathname:path,hostname:"anleokiselev.github.io"},
    URL,URLSearchParams,crypto:webcrypto,navigator:{globalPrivacyControl:gpc,webdriver},localStorage:local,sessionStorage:tab,
    document:{visibilityState:"visible",referrer:linked,documentElement:{lang:"en"},body:make("body"),createElement:make,querySelectorAll:()=>[],addEventListener:(k,cb)=>listeners[k]=cb},
    fetch:(url,opts)=>{calls.push({url,...opts,body:JSON.parse(opts.body)});return Promise.resolve();}});
  return {calls,buttons,listeners,local,tab, click:label=>buttons.find(x=>x.textContent===label).cb()};
}
test("client: off, reject, owner exclusion, bot and global privacy cause no network requests",()=>{
  assert.equal(client({config:""}).calls.length,0);
  const a=client();assert.equal(a.calls.length,0);a.click("Reject");assert.equal(a.calls.length,0);
  a.local.setItem("portfolio-metrics-choice","yes");
  assert.equal(client({local:a.local,q:"?analytics=off"}).calls.length,0);
  assert.equal(a.local.getItem("portfolio-metrics-choice"),"no");
  assert.equal(client({gpc:true}).buttons.length,0);
  assert.equal(client({webdriver:true}).buttons.length,0);
});
test("client: accepted visit sends only allowed data; reload and repeated case do not report twice",()=>{
  const a=client();a.click("Allow analytics");assert.equal(a.calls.length,1);
  const b=client({local:a.local,tab:a.tab,path:"/mercuryo.html"});
  const c=client({local:a.local,tab:a.tab,path:"/mercuryo.html"});
  assert.equal(c.calls.length,0);
  assert.equal(b.calls[0].body.project,"mercuryo");
  assert.equal(b.calls[0].body.id,a.calls[0].body.id);
  assert.equal(b.calls[0].body.source,"linkedin");
  assert.deepEqual(Object.keys(b.calls[0].body),["id","project","source"]);
  assert.equal(b.calls[0].referrerPolicy,"no-referrer");
  b.click("Analytics settings");b.click("Reject");assert.equal(b.calls[1].body.cancel,true);
});
function runtime() {
  const records = new Map();
  const env = {SITE_ORIGIN:origin,RELAY_REPOSITORY:"test-user/portfolio-visit-relay",RELAY_PR:"1",RELAY_TOKEN:"mock-token",INGRESS:{limit:async()=>({success:true})}};
  env.VISITS = {idFromName:k=>k,get(k) {
    if (!records.has(k)) {
      let value, alarm;
      const s={get:async()=>value, put:async(_k,v)=>{value=structuredClone(v);}, delete:async()=>{value=undefined;}, setAlarm:async t=>{alarm=t;},transaction:async f=>f(s)};
      const visit = new Visit({storage:s},env);
      records.set(k,{fetch:(url,opt)=>visit.fetch(new Request(url,opt)),alarm:()=>visit.alarm(), next:()=>alarm, peek:()=>value});
    }
    return records.get(k);
  }};
  const send=(b,headers={})=>worker.fetch(new Request(endpoint,{method:"POST",body:JSON.stringify(b),headers:{origin,"user-agent":"Mozilla/5.0", "content-type":"text/plain",...headers}}),env);
  return {records,send,env};
}
test("worker: rejects forged origins and fields, strips known bots, honors rate and byte limits",async()=>{
  const r=runtime(), id=randomUUID(), valid={id,source:"linkedin",project:"home"};
  assert.equal((await r.send(valid,{origin:"https://outside.example"})).status,403);
  assert.equal((await r.send({...valid,ip:"192.0.2.1"})).status,400);
  assert.equal((await r.send({...valid,source:"https://outside.example"})).status,400);
  assert.equal((await r.send({...valid,source:"x".repeat(500)})).status,413);
  assert.equal((await r.send(valid,{"user-agent":"ExampleBot crawler"})).status,204);
  assert.equal((await r.send(valid,{"sec-gpc":"1"})).status,204);
  r.env.INGRESS.limit=async()=>({success:false});
  assert.equal((await r.send(valid)).status,429);
  assert.equal(r.records.size,0);
});
test("local client → worker → one private GitHub comment with projects and minute, no referrer or client ID",async t=>{
  const a=client(), r=runtime(), deliveries=[];
  t.mock.method(globalThis,"fetch",async (u,o)=>{if(!o.method) return Response.json({private:true,full_name:r.env.RELAY_REPOSITORY});deliveries.push({u,body:JSON.parse(o.body)});return new Response("ok");});
  a.click("Allow analytics");
  a.listeners.toggle({target:{tagName:"DETAILS",open:true,closest:()=>({id:"mercuryo"})}});
  a.listeners.toggle({target:{tagName:"DETAILS",open:true,closest:()=>({id:"mercuryo"})}});
  a.listeners.toggle({target:{tagName:"DETAILS",open:true,closest:()=>({id:"sber-id-business"})}});
  assert.equal(a.calls.length,3);
  for (const x of a.calls) assert.equal((await r.send(x.body)).status,204);
  assert.equal((await r.send(a.calls[1].body)).status,204);
  const id=a.calls[0].body.id, v=r.records.get(id);
  assert.ok(v.next() > Date.now());
  await v.alarm();
  assert.equal((await r.send(a.calls[1].body)).status,204);
  assert.deepEqual(v.peek(),{closed:true});
  assert.equal(deliveries.length,1);
  const text=deliveries[0].body.body;
  const notice=JSON.parse(text.replace(/^PORTFOLIO_VISIT v1 /,""));
  assert.deepEqual(notice.projects,["mercuryo","sber-id-business"]);assert.equal(notice.source,"linkedin");
  assert.equal(new Date(notice.time).getUTCSeconds(),0);assert.ok(!text.includes(id));assert.ok(!text.includes(linked));
  await v.alarm();assert.equal(v.peek(),undefined);assert.equal(deliveries.length,1);
});
test("worker: withdrawal tombstone prevents delayed sends and re-creation",async()=>{
  const r=runtime(), id=randomUUID(), page={id,source:"direct",project:"home"};
  await r.send({id,cancel:true});await r.send(page);
  assert.deepEqual(r.records.get(id).peek(),{closed:true});
});

test("fail closed for public or wrong repositories",async t=>{
  const r=runtime();
  const calls=t.mock.method(globalThis,"fetch",async ()=>Response.json({private:false,full_name:r.env.RELAY_REPOSITORY}));
  const id=randomUUID();await r.send({id,source:"direct",project:"home"});await r.records.get(id).alarm();
  assert.equal(calls.mock.callCount(),1);
  r.env.RELAY_REPOSITORY="test-user/test-user.github.io";
  const second=randomUUID();await r.send({id:second,source:"direct",project:"home"});await r.records.get(second).alarm();
  assert.equal(calls.mock.callCount(),1);
});
