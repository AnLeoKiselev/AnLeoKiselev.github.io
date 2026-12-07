(() => {
  "use strict";
  const config = window.PORTFOLIO_ANALYTICS_ENDPOINT;
  if (!config) return;
  let endpoint, local, tab;
  try {
    endpoint = new URL(config);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return;
    if (new URLSearchParams(location.search).get("analytics") === "off") {
      localStorage.setItem("portfolio-metrics-choice", "no");
      sessionStorage.removeItem("portfolio-metrics-visit");
      return;
    }
    if (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1" || navigator.webdriver) return;
    local = localStorage; tab = sessionStorage;
    local.getItem("portfolio-metrics-choice");
    tab.getItem("portfolio-metrics-visit");
  } catch { return; }
  const projects = new Set(["gazprom-pay","sber-id-business","mercuryo","qr-cash","plati-qr","sber-id","delivery-dashboard"]);
  const current = location.pathname.split("/").pop().replace(/\.html$/, "");
  const here = projects.has(current) ? current : "home";
  const key = "portfolio-metrics-choice";
  const skey = "portfolio-metrics-visit";
  const lifetime = 30 * 60 * 1000;
  let reporting = false, firstSource = "direct";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    const match = d => host === d || host.endsWith("." + d);
    firstSource = host === location.hostname ? "direct" : match("linkedin.com") ? "linkedin"
      : match("hh.ru") ? "hh" : match("github.com") ? "github"
      : match("bing.com") || match("duckduckgo.com") || ["google.com","google.it","google.co.uk","google.de","google.fr"].some(match)
      ? "search" : "other";
  } catch {}
  const lang = () => document.documentElement.lang === "ru" ? "ru" : "en";
  const button = (label, action) => {
    const el = document.createElement("button");
    el.type = "button"; el.textContent = label;
    el.addEventListener("click", action);
    return el;
  };
  function report(page) {
    if (!reporting || local.getItem(key) !== "yes" || document.visibilityState === "hidden") return;
    const now = Date.now();
    let v;
    try { v = JSON.parse(tab.getItem(skey)); } catch {}
    if (!v || !v.id || !Array.isArray(v.seen) || now >= v.until) {
      v = { id: crypto.randomUUID(), until: now + lifetime, seen: [], source: firstSource };
    }
    if (v.seen.includes(page)) return;
    v.seen.push(page);
    tab.setItem(skey, JSON.stringify(v));
    fetch(endpoint.href, { method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ id: v.id, project: page, source: v.source }), keepalive: true
    }).catch(() => {});
  }
  function start() {
    reporting = true;
    if (document.visibilityState !== "hidden") report(here);
  }
  const label = (en, ru) => lang() === "ru" ? ru : en;
  const settings = document.createElement("div");
  settings.className = "portfolio-analytics-settings";
  document.body.append(settings);
  function paint(force = false) {
    settings.replaceChildren();
    settings.append(button(label("Analytics settings", "Настройки аналитики"), () => paint(true)));
    if (!force && local.getItem(key)) return;
    const p = document.createElement("p");
    p.textContent = label(
      "Optional analytics: allow the portfolio owner to receive an alert with the visit time, broad referral source and case studies you open? No cookies, IP addresses stored by the analytics app, or cross-site tracking. The site works without analytics.",
      "Необязательная аналитика: разрешить владельцу получать сообщение о времени визита, категории источника и открытых кейсах? Без cookies, хранения IP приложением и межсайтового отслеживания. Сайт работает и без аналитики."
    );
    const link = document.createElement("a");
    link.href = "/analytics/privacy.html"; link.textContent = label("Details", "Подробнее");
    settings.append(p, link, button(label("Reject", "Отклонить"), () => {
      reporting = false;
      const previous = tab.getItem(skey);
      if (previous) {
        try {
          const id = JSON.parse(previous).id;
          fetch(endpoint.href, { method: "POST", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
            headers: { "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify({id, cancel:true}), keepalive: true
          }).catch(() => {});
        } catch {}
      }
      local.setItem(key, "no"); tab.removeItem(skey); paint();
    }), button(label("Allow analytics", "Разрешить аналитику"), () => {
      local.setItem(key, "yes"); paint(); start();
      for (const panel of document.querySelectorAll("article.project details[open]")) {
        const id = panel.closest("article.project")?.id;
        if (projects.has(id)) report(id);
      }
    }));
  }
  paint();
  if (local.getItem(key) === "yes") start();
  document.addEventListener("toggle", e => {
    if (e.target.tagName !== "DETAILS" || !e.target.open) return;
    const id = e.target.closest("article.project")?.id;
    if (projects.has(id)) report(id);
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") report(here); });
  document.addEventListener("click", e => {
    const demo = e.target.closest('#delivery-dashboard a[href*="youtube"]');
    if (demo) report("delivery-dashboard");
  }, true);
})();
