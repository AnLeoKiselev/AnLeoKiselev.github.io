import test from "node:test";import assert from "node:assert/strict";
import { increment,closeHour,shouldCount } from "./counter.mjs";
const start=3600000;
function mock() {
  const data=new Map();
  return {async getWithMetadata(k){return data.get(k)??null;},async setJSON(k,v,o){
    if(o.onlyIfNew&&data.has(k)||o.onlyIfMatch&&o.onlyIfMatch!==data.get(k)?.etag)return {modified:false};
    data.set(k,{data:v,etag:Math.random().toString()});return {modified:true};
  }};
}
test("count just loaded HTML, no presence of browser identifiers required",()=>{
  const ok=new Response("ok",{headers:{"content-type":"text/html"}}),base="https://example.test/";
  assert.ok(shouldCount(new Request(base),ok));
  for(const [suffix,opts] of [["?analytics=off",{}],["style.css",{}],["",{method:"HEAD"}],["",{headers:{"user-agent":"ExampleBot"}}],["",{headers:{purpose:"prefetch"}}]])assert.ok(!shouldCount(new Request(base+suffix,opts),ok));
});
test("atomic aggregation, no empty-hour alert, one delivery per closed hour",async()=>{
  const s=mock(), out=[];
  assert.equal(await closeHour(s,start,m=>out.push(m)),false);
  assert.deepEqual(await Promise.all([increment(s,start+1),increment(s,start+2)]),[true,true]);
  await Promise.all([closeHour(s,start,m=>out.push(m)),closeHour(s,start,m=>out.push(m))]);
  assert.deepEqual(out,[{hour_utc:"1970-01-01T01:00:00.000Z",loads:2}]);
  assert.equal(await increment(s,start+1),false);
});
