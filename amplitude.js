/* Amplitude analytics, shared by every page of the site.
 * Paste the project's browser API key below (Amplitude > Settings > Projects > API Key).
 * The key is public by design (browser key). If it is emptied, nothing is loaded or sent.
 * No consent banner by design, so the setup keeps a small footprint:
 *  - identityStorage 'sessionStorage': no cookies; the visitor id lives only until the tab is closed;
 *  - trackingOptions.ipAddress true: the IP is sent so Amplitude can derive country and city;
 *  - autocapture: page views, sessions, referrer/UTM, file downloads; no click or form capture.
 */
(function () {
  var AMPLITUDE_API_KEY = '14ee6423e9db20f6bb624bd9265b0c53';
  if (!AMPLITUDE_API_KEY) return;

  !function(){"use strict";!function(e,t){var r=e.amplitude||{_q:[],_iq:{}};if(r.invoked)e.console&&console.error&&console.error("Amplitude snippet has been loaded.");else{var n=function(e,t){e.prototype[t]=function(){return this._q.push({name:t,args:Array.prototype.slice.call(arguments,0)}),this}},s=function(e,t,r){return function(n){e._q.push({name:t,args:Array.prototype.slice.call(r,0),resolve:n})}},o=function(e,t,r){e[t]=function(){if(r)return{promise:new Promise(s(e,t,Array.prototype.slice.call(arguments)))};!function(e,t,r){e._q.push({name:t,args:Array.prototype.slice.call(r,0)})}(e,t,Array.prototype.slice.call(arguments))}},i=function(e){for(var t=0;t<y.length;t++)o(e,y[t],!1);for(var r=0;r<m.length;r++)o(e,m[r],!0)};r.invoked=!0;var c=t.createElement("script");c.type="text/javascript",c.integrity="sha384-/7YRo5rXmhs+28OCzzI159LYVptUrPxdMl87rAm3U7U/VTxh997P0r1/8zJ/bRBt",c.crossOrigin="anonymous",c.async=!0,c.src="https://cdn.amplitude.com/libs/analytics-browser-2.52.0-min.js.gz",c.onload=function(){e.amplitude.runQueuedFunctions||console.log("[Amplitude] Error: could not load SDK")};var a=t.getElementsByTagName("script")[0];a.parentNode.insertBefore(c,a);for(var u=function(){return this._q=[],this},p=["add","append","clearAll","prepend","set","setOnce","unset","preInsert","postInsert","remove","getUserProperties"],l=0;l<p.length;l++)n(u,p[l]);r.Identify=u;for(var d=function(){return this._q=[],this},f=["getEventProperties","setProductId","setQuantity","setPrice","setRevenue","setRevenueType","setReceipt","setReceiptSig","setCurrency","setEventProperties"],v=0;v<f.length;v++)n(d,f[v]);r.Revenue=d;var y=["getDeviceId","setDeviceId","getSessionId","setSessionId","getUserId","setUserId","setOptOut","setTransport","reset","extendSession"],m=["init","add","remove","track","logEvent","identify","groupIdentify","setGroup","revenue","flush"];i(r),r.createInstance=function(e){return r._iq[e]={_q:[]},i(r._iq[e]),r._iq[e]},e.amplitude=r}}(window,document)}();

  // Which resume version of the site the visitor is on, added to every event (Page Viewed included).
  var seg = (location.pathname.match(/^\/(a|b|c)(\/|$)/) || [])[1] || 'root';
  var VARIANT = { a: 'A · Product Payments', b: 'B · Project', c: 'C · Product Apps', root: 'Root · Delivery' }[seg];
  window.amplitude.add({
    name: 'site-variant',
    type: 'enrichment',
    execute: function (event) {
      event.event_properties = Object.assign({}, event.event_properties, { site_variant: VARIANT, site_lang: document.documentElement.lang });
      return Promise.resolve(event);
    }
  });

  window.amplitude.init(AMPLITUDE_API_KEY, {
    serverZone: 'US',
    identityStorage: 'sessionStorage',
    trackingOptions: { ipAddress: true },
    autocapture: {
      pageViews: true,
      sessions: true,
      attribution: true,
      fileDownloads: true,
      formInteractions: false,
      elementInteractions: false,
      frustrationInteractions: false,
      webVitals: false,
      networkTracking: false
    }
  });
})();
