const groups = new Set(["direct","linkedin","hh","github","search","other"]);
const projects = new Set(["home","gazprom-pay","sber-id-business","mercuryo","qr-cash","plati-qr","sber-id","delivery-dashboard"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const windowMs = 3 * 60_000, tombstoneMs = 30 * 60_000;
const empty = status => new Response(null, {status});
export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== "/visit") return empty(404);
    if (req.method !== "POST") return empty(405);
    if (req.headers.get("origin") !== env.SITE_ORIGIN) return empty(403);
    if (req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1" ||
        /bot\b|crawl|spider|preview|headless|curl\b|wget\b/i.test(req.headers.get("user-agent") || "")) return empty(204);
    const rate = await env.INGRESS.limit({key:"portfolio"}); // per location, never keyed by IP.
    if (!rate.success) return empty(429);
    if (!req.headers.get("content-type")?.toLowerCase().startsWith("text/plain")) return empty(415);
    if (!req.body) return empty(400);
    const reader = req.body.getReader();
    let size = 0, raw = "";
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 320) { await reader.cancel(); return empty(413); }
        raw += decoder.decode(value, {stream:true});
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    let body;
    try { body = JSON.parse(raw); } catch { return empty(400); }
    if (!body || typeof body.id !== "string" || !uuid.test(body.id)) return empty(400);
    let data;
    if (body.cancel === true && Object.keys(body).length === 2) data = {cancel:true};
    else if (Object.keys(body).length === 3 && projects.has(body.project) && groups.has(body.source)) data = {project:body.project,source:body.source};
    else return empty(400);
    // Do not forward any visitor headers, UUID body fields, or raw request metadata.
    const stub = env.VISITS.get(env.VISITS.idFromName(body.id.toLowerCase()));
    const result = await stub.fetch("https://visit.internal/event", {method:"POST",body:JSON.stringify(data)});
    return new Response(null, {status:result.status,headers:{"access-control-allow-origin":env.SITE_ORIGIN,"cache-control":"no-store","vary":"Origin"}});
  }
};
export class Visit {
  constructor(ctx, env) { this.storage = ctx.storage; this.env = env; }
  async fetch(req) {
    const data = await req.json();
    const s = this.storage;
    await s.transaction(async t => {
      const current = await t.get("visit");
      if (current?.closed) return;
      if (data.cancel) {
        await t.put("visit", {closed:true});
        await t.setAlarm(Date.now()+tombstoneMs);
        return;
      }
      if (!current) {
        await t.put("visit", { minute: Math.floor(Date.now()/60_000)*60_000,
          source:data.source, projects:[data.project] });
        await t.setAlarm(Date.now()+windowMs);
      } else if (!current.projects.includes(data.project)) {
        await t.put("visit", {...current,projects:[...current.projects,data.project]});
      }
    });
    return empty(204);
  }
  async alarm() {
    const s = this.storage;
    const event = await s.transaction(async t => {
      const current = await t.get("visit");
      if (!current) return;
      if (current.closed) { await t.delete("visit"); return; }
      // Mark attempted before sending. Never repeat an ambiguous webhook delivery.
      await t.put("visit", {closed:true});
      await t.setAlarm(Date.now()+tombstoneMs);
      return current;
    });
    if (!event) return;
    const repo = this.env.RELAY_REPOSITORY || "";
    const pr = this.env.RELAY_PR || "";
    const token = this.env.RELAY_TOKEN;
    // Refuse to post to the public portfolio repo, even if misconfigured.
    if (!/^[A-Za-z0-9-]+\/portfolio-visit-relay$/i.test(repo) || !/^[1-9][0-9]{0,8}$/.test(pr) || !token) return;
    try {
      const headers = {authorization:"Bearer "+token, accept:"application/vnd.github+json",
        "x-github-api-version":"2026-03-10","user-agent":"portfolio-visit-relay"};
      // Fail closed on absence of an authoritative private flag, including after a visibility change.
      const api = "https://api.github.com/repos/"+repo;
      const response = await fetch(api,{headers,redirect:"error",signal:AbortSignal.timeout(6000)});
      if (!response.ok) return;
      const metadata = await response.json();
      if (metadata.private !== true || metadata.full_name?.toLowerCase() !== repo.toLowerCase()) return;
      const body = "PORTFOLIO_VISIT v1 " + JSON.stringify({
        event_id:crypto.randomUUID(), time:new Date(event.minute).toISOString(),
        source:event.source, projects:event.projects.filter(p => p !== "home")
      });
      await fetch(api+"/issues/"+pr+"/comments",{method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
        headers:{...headers,"content-type":"application/json"},body:JSON.stringify({body})});
    } catch { /* Do not retry an ambiguous delivery or log visit data. */ }
  }
}
