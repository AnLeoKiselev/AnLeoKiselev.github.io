(() => {
  "use strict";
  const config = window.PORTFOLIO_AMPLITUDE;
  if (!config || !/^[a-fA-F0-9]{32}$/.test(config.apiKey) || !["EU", "US"].includes(config.region)) return;
  const endpoint = config.region === "EU" ? "https://api.eu.amplitude.com/2/httpapi" : "https://api2.amplitude.com/2/httpapi";
  const key = "portfolio-metrics-choice", skey = "portfolio-amplitude-session";
  const projects = new Set(["gazprom-pay","sber-id-business","mercuryo","qr-cash","plati-qr","sber-id","delivery-dashboard"]);
  const current = location.pathname.split("/").pop().replace(/\.html$/, "");
  const here = projects.has(current) ? current : "home";
  if (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || navigator.webdriver ||
      /bot\b|crawl|spider|preview|headless/i.test(navigator.userAgent || "")) return;
  try {
    if (new URLSearchParams(location.search).get("analytics") === "off") {
      localStorage.setItem(key,"no");sessionStorage.removeItem(skey);return;
    }
    localStorage.getItem(key);sessionStorage.getItem(skey);
  } catch { return; }
  let source = "direct_or_unknown";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    const is = d => host === d || host.endsWith("." + d);
    source = host === location.hostname ? "direct_or_unknown" : is("linkedin.com") ? "linkedin"
      : is("hh.ru") ? "hh" : is("github.com") ? "github" :
      ["google.com","google.it","google.co.uk","bing.com","duckduckgo.com"].some(is) ? "search" : "other";
  } catch {}
  const lang = () => document.documentElement.lang === "ru" ? "ru" : "en";
  const label = (en,ru)=>lang()==="ru"?ru:en;
  let active = false, dedicatedPageTracked = false;
  const seen = new Map();
  function track(type, properties = {}) {
    if (!active || localStorage.getItem(key) !== "yes" || document.visibilityState === "hidden") return;
    const now = Date.now();
    let v;
    try { v = JSON.parse(sessionStorage.getItem(skey)); } catch {}
    if (!v || typeof v.id !== "string" || now >= v.until) {
      v = { id:crypto.randomUUID(), until:now+30*60_000, source, sentVisit:false };
    }
    const events = [];
    const event = (event_type, more) => ({
      event_type, device_id:v.id, time:Math.floor(now/60_000)*60_000, insert_id:crypto.randomUUID(),
      event_properties:{ page:here, source:v.source, ...more }
    });
    if (!v.sentVisit) {
      events.push(event("Portfolio Visit",{}));v.sentVisit=true;
    }
    if (type !== "Portfolio Visit") {
      const signature = JSON.stringify([type,properties]);
      if (!seen.has(signature) || now-seen.get(signature)>1000) {
        seen.set(signature,now);events.push(event(type,properties));
      }
    }
    if (!events.length) return;
    sessionStorage.setItem(skey,JSON.stringify(v));
    fetch(endpoint,{method:"POST",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",keepalive:true,
      headers:{"content-type":"application/json"},body:JSON.stringify({api_key:config.apiKey,events})}).catch(()=>{});
  }
  function trackVisiblePage() {
    if (!active || document.visibilityState === "hidden") return;
    track("Portfolio Visit");
    if (here !== "home" && !dedicatedPageTracked) {
      dedicatedPageTracked=true;track("Portfolio Case Opened",{case:here});
    }
  }
  const start = () => {active=true;trackVisiblePage();};
  const button = (text, action)=>{
    const b=document.createElement("button");b.type="button";b.textContent=text;b.addEventListener("click",action);return b;
  };
  const settings=document.createElement("div");settings.className="portfolio-analytics-settings";document.body.append(settings);
  function paint(force=false){
    settings.replaceChildren(button(label("Analytics settings","Настройки аналитики"),()=>paint(true)));
    if(!force && localStorage.getItem(key)) return;
    const p=document.createElement("p");
    p.textContent=label("Optional analytics: allow the portfolio owner to count visits, button clicks and case studies opened? The site works without analytics.",
      "Необязательная аналитика: разрешить владельцу считать посещения, нажатия кнопок и открытия кейсов? Сайт работает и без аналитики.");
    const link=document.createElement("a");link.href="/analytics/privacy.html";link.textContent=label("Details","Подробнее");
    settings.append(p,link,button(label("Reject","Отклонить"),()=>{
      active=false;localStorage.setItem(key,"no");sessionStorage.removeItem(skey);paint();
    }),button(label("Allow analytics","Разрешить аналитику"),()=>{
      const wasActive=active;localStorage.setItem(key,"yes");paint();if(!wasActive)start();
    }));
  }
  paint();if(localStorage.getItem(key)==="yes")start();
  document.addEventListener("visibilitychange",trackVisiblePage);
  document.addEventListener("toggle",e=>{
    if(e.target.tagName!=="DETAILS"||!e.target.open||e.target.closest(".portfolio-analytics-settings"))return;
    const holder=e.target.closest("article[id]"), slug=holder?.id;
    const section=projects.has(slug)?slug:here!=="home"?here:null;
    if(section)track("Portfolio Case Opened",{case:section});
    else track("Portfolio Control Clicked",{control:"details", target:Array.from(document.querySelectorAll("details")).indexOf(e.target)+1});
  },true);
  document.addEventListener("click",e=>{
    const el=e.target.closest?.('button,a[href],[role="button"],input[type="button"],input[type="submit"]');
    if(!el||el.closest(".portfolio-analytics-settings"))return;
    const slug=el.closest("article[id]")?.id;
    const props={control:el.tagName==="A"?"link":"button",target:Array.from(document.querySelectorAll('button,a[href],[role="button"],input[type="button"],input[type="submit"]')).filter(x=>!x.closest(".portfolio-analytics-settings")).indexOf(el)+1};
    if(projects.has(slug))props.case=slug;
    track("Portfolio Control Clicked",props);
  },true);
})();
