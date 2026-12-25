/* A switchable showcase, not running apps: screenshots change inside pre-rendered devices.
   Every angle was path-traced in advance; an HTML layer is mapped onto the glass with a homography.
   If anything here fails, the `js` class is removed and the page shows flat screenshots instead. */
(async () => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const lean = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
  const scenes = [...document.querySelectorAll('[data-scene]')];
  if (!scenes.length) return;
  const META = window.SCENE_META;

  // matrix3d that maps a w×h box onto four corners (tl, tr, br, bl), in pixels
  function quad(w, h, p) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, k = (dx1 * sy - sx * dy1) / d;
    const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
    return `matrix3d(${m.map(v => +v.toFixed(8)).join(',')})`;
  }
  // the homography that carries one quad onto another, so a rendered angle can be nudged to an in-between one
  function warp(from, to) {
    const basis = p => { const m = quad(1, 1, p).slice(9, -1).split(',').map(Number); return [m[0], m[4], m[12], m[1], m[5], m[13], m[3], m[7], 1]; };
    const [a, b, c, d, e, f, g, h, i] = basis(from), t = basis(to);
    const inv = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
    const r = [0, 1, 2].flatMap(y => [0, 1, 2].map(x => t[y * 3] * inv[x] + t[y * 3 + 1] * inv[3 + x] + t[y * 3 + 2] * inv[6 + x])), n = v => +(v / r[8]).toFixed(8);
    return `matrix3d(${[n(r[0]), n(r[3]), 0, n(r[6]), n(r[1]), n(r[4]), 0, n(r[7]), 0, 0, 1, 0, n(r[2]), n(r[5]), 0, 1].join(',')})`;
  }
  const place = (el, w, h, q, W, H) => {
    el.style.transform = quad(w, h, q.map(([x, y]) => [x * W / 100, y * H / 100]));
    el.style.visibility = 'visible';
  };
  const box = (el, c) => { el.style.left = c[0] + '%'; el.style.top = c[1] + '%'; el.style.width = c[2] + '%'; el.style.height = c[3] + '%'; };

  const SWAY = 9000; // one sway there and back, ms

  class Scene {
    constructor(root) {
      this.root = root; this.stage = root.querySelector('.stage'); this.tabs = [...root.querySelectorAll('[role=tab]')];
      this.panels = [...root.querySelectorAll('.panel')]; this.n = this.tabs.length; this.cur = 0; this.timer = 0;
      this.bodies = [...root.querySelectorAll('.body3d')].map(el => {
        const m = META[el.dataset.body]; box(el, m.crop);
        const screen = root.querySelector(`.screen[data-for="${el.dataset.body}"]`);
        const b = { el, m, screen, w: +screen.dataset.w, h: +screen.dataset.h, still: el.querySelector('img'), frames: [el.querySelector('img')], at: +el.dataset.start || 0, rest: +el.dataset.start || 0, count: m.q.length };
        b.frames[b.at] = b.frames[0]; if (b.at) delete b.frames[0];
        return b;
      });
      this.sides = [...root.querySelectorAll('.side')]; // phones that take the laptop's place on one of the tabs
      this.tiles = [...root.querySelectorAll('.stage>.tile')]; this.depth = [...this.stage.querySelectorAll('[data-depth]')];
      this.turns = this.bodies.some(b => b.el.dataset.turn !== undefined);
      this.tiles.forEach(t => { box(t, META.tiles[t.dataset.tile].box); t.addEventListener('click', () => this.pick(+t.dataset.go)); });
      this.tabs.forEach((t, i) => t.addEventListener('click', () => this.pick(i)));
      root.querySelector('[role=tablist]').addEventListener('keydown', e => {
        const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key], at = Math.max(0, this.tabs.indexOf(e.target.closest('[role=tab]'))), j = e.key === 'Home' ? 0 : e.key === 'End' ? this.n - 1 : k ? (at + k + this.n) % this.n : -1;
        if (j < 0) return; e.preventDefault(); this.pick(j); this.tabs[j].focus();
      });
      // `paused` is only what the visitor chose; the system motion setting is checked separately
      this.pauseBtn = root.querySelector('.pause'); this.paused = false; this.hover = this.focus = false; this.seen = false;
      this.pauseBtn.addEventListener('click', () => { this.paused = !this.paused; this.sync(); });
      this.bodies.forEach(b => { const im = b.frames[b.rest], bad = () => root.classList.add('nopic'); im.addEventListener('error', bad); if (im.complete && !im.naturalWidth) bad(); });
      root.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { this.hover = true; this.sync(); } });
      root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { this.hover = false; this.sync(); this.aim(0); } });
      root.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { this.focus = true; this.sync(); } });
      root.addEventListener('focusout', e => { if (root.contains(e.relatedTarget)) return; this.focus = false; this.sync(); });
      // the finger (or a pressed mouse) turns the phone; a turn far enough also changes the case
      let sx = null, sy = 0; this.stage.addEventListener('dragstart', e => e.preventDefault());
      this.stage.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; if (this.turns) { this.load(); this.wake(); } });
      const release = () => { sx = null; if (this.held) { this.held = false; this.target = 0; this.run(); } };
      addEventListener('pointercancel', release);
      addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx, dy = e.clientY - sy; release(); if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) this.pick((this.cur + (dx < 0 ? 1 : -1) + this.n) % this.n, dx < 0 ? 1 : -1, true); });
      this.stage.addEventListener('pointermove', e => {
        if (calm.matches) return;
        if (sx !== null && this.turns) { const dx = e.clientX - sx; if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - sy)) { this.held = true; this.swingT = 0; this.target = Math.max(-9, Math.min(9, dx / this.W * 24)); this.run(); } }
        else if (e.pointerType === 'mouse') { const r = this.stage.getBoundingClientRect(); this.aim((e.clientX - r.left) / r.width * 2 - 1); }
      });
      new ResizeObserver(() => this.layout()).observe(this.stage);
      new IntersectionObserver(e => { this.seen = e[0].isIntersecting; if (this.seen) { if (this.phase >= SWAY * 2) this.phase = 0; if (this.turns) setTimeout(() => { this.wake(); this.run(); }, 2500); else this.wake(); } this.sync(); }, { threshold: .3 }).observe(this.stage);
      new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); this.load(); } }, { rootMargin: '500px' }).observe(this.stage);
      this.lid = root.dataset.lid !== undefined && !calm.matches && !lean; this.scrollLid = () => this.openLid();
      this.offset = 0; this.swing = 0; this.amp = this.phase = 0; this.show(0, 1, true); this.layout();
      calm.addEventListener('change', () => this.motion());
    }
    load() { this.root.classList.add('near'); this.layout(); if (this.lid) { this.wake(); this.bodies[0].at = 0; addEventListener('scroll', this.scrollLid, { passive: true }); this.openLid(); } }
    endLid() { // laptop fully open, no longer tied to scrolling
      removeEventListener('scroll', this.scrollLid); if (!this.lid) return; this.lid = false;
      const b = this.bodies[0]; b.screen.style.opacity = 1; this.frame(b, b.count - 1); this.settle();
    }
    motion() { // the visitor switched "reduce motion" while the page is open
      if (calm.matches) {
        this.endLid(); cancelAnimationFrame(this.raf); this.raf = 0; this.swingT = 0; this.offset = this.target = this.amp = 0;
        this.bodies.forEach(b => this.frame(b, b.rest)); this.settle(); this.depth.forEach(l => { l.style.transform = ''; });
      } else if (this.seen) this.wake();
      this.sync(true);
    }
    wake() { // the other angles, only when the scene is really on screen
      if (this.awake || calm.matches || lean) return; this.awake = true;
      this.bodies.forEach(b => { if (b.count < 2) return; const base = b.el.dataset.frames;
        // nearest angles first, four at a time; decoded once, away from the main thread
        const queue = [...Array(b.count).keys()].filter(i => !b.frames[i]).sort((x, y) => Math.abs(x - b.rest) - Math.abs(y - b.rest));
        const lane = async () => { while (queue.length) { const i = queue.shift(), url = base.replace(/#+/, m => String(i).padStart(m.length, '0'));
          try { b.frames[i] = await createImageBitmap(await (await fetch(url)).blob()); if (this.lid) this.openLid(); } catch { /* the nearest loaded angle is used instead */ } } };
        for (let n = 0; n < 4; n++) lane(); });
    }
    draw(b, k) { // while a device moves, all angles share one canvas: one layer per device instead of one per angle
      const src = b.frames[k], ready = src !== b.still || (src.complete && src.naturalWidth);
      if (!b.cv) { if (src === b.still) return; b.cv = document.createElement('canvas'); const z = Math.min(1, this.W * b.m.crop[2] / 100 * devicePixelRatio / src.width); b.cv.width = src.width * z; b.cv.height = src.height * z; b.cx = b.cv.getContext('2d'); b.el.append(b.cv); }
      if (b.drawn !== k && ready) { b.cx.clearRect(0, 0, b.cv.width, b.cv.height); b.cx.drawImage(src, 0, 0, b.cv.width, b.cv.height); b.drawn = k; }
      b.cv.style.display = ''; b.still.classList.remove('on');
    }
    settle() { // at rest the plain picture comes back, because even an idle canvas costs time on every scrolled frame
      this.bodies.forEach(b => { if (!b.cv || Math.abs(b.at - b.rest) > .02 || !b.still.complete) return; b.still.style.transform = b.cv.style.transform; b.still.classList.add('on'); b.cv.style.display = 'none'; });
    }
    frame(b, i) { // nearest angle that has already loaded; a turning phone is also warped to the exact angle
      const want = Math.max(0, Math.min(b.count - 1, i)); let k = Math.round(want), s = 0;
      while (!b.frames[k] && s < b.count) { s++; k = b.frames[k + s] ? k + s : b.frames[k - s] ? k - s : k; if (b.frames[k]) break; }
      if (!b.frames[k]) return;
      let q = b.screen && b.m.q[k];
      if (b.el.dataset.turn !== undefined) {
        const lo = Math.floor(want), hi = Math.ceil(want), f = want - lo;
        q = b.m.q[lo].map((p, c) => p.map((v, a) => v + (b.m.q[hi][c][a] - v) * f));
        const { W, H } = this, local = p => p.map(([x, y]) => [(x - b.m.crop[0]) * W / 100, (y - b.m.crop[1]) * H / 100]);
        this.draw(b, k); (b.cv || b.still).style.transform = Math.abs(want - k) < .002 ? '' : warp(local(b.m.q[k]), local(q));
      } else this.draw(b, k);
      b.at = want; if (b.screen) { place(b.screen, b.w, b.h, q, this.W, this.H); b.screen.classList.add('ready'); }
    }
    layout() { // the only place that measures the stage, so moving frames never force a reflow
      this.W = this.stage.clientWidth; this.H = this.stage.clientHeight; if (!this.W) return;
      this.bodies.forEach(b => this.frame(b, b.at)); if (!this.raf && !this.lid) this.settle();
      this.sides.forEach(d => { const w = d.offsetWidth; place(d.querySelector('.sidescr'), 390, 842, META.phone.q[+d.dataset.angle], w, w); });
      this.tiles.forEach(t => place(t.nextElementSibling, 200, 200, META.tiles[t.dataset.tile].q, this.W, this.H));
    }
    openLid() {
      const r = this.stage.getBoundingClientRect(), v = innerHeight, b = this.bodies[0], p = Math.max(0, Math.min(1, (v * .72 - r.top) / (v * .5)));
      const e = p * p * (3 - 2 * p); this.frame(b, e * (b.count - 1)); b.screen.style.opacity = Math.max(0, Math.min(1, (e - .3) / .4));
      if (p >= 1 && b.frames[b.count - 1]) this.endLid();
    }
    // the phone sways twice after it appears and then rests: an endless sway keeps the processor and battery busy; a pressed pause stops it as well
    idle() { return this.turns && this.awake && this.seen && !this.paused && this.phase < SWAY * 2 && !document.hidden && !calm.matches; }
    aim(x) { this.target = x * (this.turns ? 4 : 1.6); this.run(); } // in frames: 5° each for the phone
    run() { if (this.raf || calm.matches || this.lid) return; let last = performance.now(); const tick = now => {
        const steps = Math.min(4, Math.max(0, now - last) / 16.7); last = now; // the same speed at 30, 60 and 120 Hz
        this.offset += ((this.target || 0) - this.offset) * (1 - Math.pow(1 - (this.held ? .25 : .09), steps)); let s = 0;
        if (this.swingT) { const t = (performance.now() - this.swingT) / 1500; if (t >= 1) this.swingT = 0; else s = -Math.sin(Math.PI * (t * t * (3 - 2 * t))) * (this.turns ? 9 : 4) * this.dir; }
        let w = 0;
        const sway = this.idle();
        if (sway || this.amp > .01) { // slow sine, about 11° each way; the last half-swing eases to a stop; fades out under a finger and back in after it
          this.amp += ((sway && !this.held ? 1 : 0) - this.amp) * (1 - Math.pow(.97, steps)); this.phase = Math.min(SWAY * 2, this.phase + steps * 16.7);
          w = Math.sin(this.phase / SWAY * 2 * Math.PI) * 2.2 * this.amp * Math.min(1, (SWAY * 2 - this.phase) / (SWAY / 2)); if (this.phase >= SWAY * 2) this.amp = 0; } else this.amp = 0;
        const b = this.bodies.find(b => b.el.dataset.turn !== undefined); if (b) this.frame(b, b.rest + s + this.offset + w);
        this.depth.forEach(l => { l.style.transform = `translate3d(${(-(this.offset * .5 + s * .2) * +l.dataset.depth).toFixed(2)}px,0,0)`; });
        this.raf = this.idle() || this.amp || this.swingT || Math.abs((this.target || 0) - this.offset) > .01 ? requestAnimationFrame(tick) : 0; if (!this.raf) this.settle(); };
      this.raf = requestAnimationFrame(tick); }
    pick(i, dir, byHand) { this.byHand = byHand; this.show(i, dir || (i > this.cur ? 1 : -1)); this.byHand = false; this.sync(true); }
    show(i, dir, first) {
      const prev = this.cur, tab = this.tabs[i], list = tab.parentElement; this.cur = i;
      if (!first) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
      this.tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; });
      this.panels.forEach((p, k) => { p.classList.toggle('on', k === i); p.toggleAttribute('inert', k !== i); });
      this.tiles.forEach(t => t.classList.toggle('on', +t.dataset.go === i));
      this.sides.forEach(d => d.classList.toggle('on', +d.dataset.tab === i)); this.stage.classList.toggle('phones', this.sides.some(d => +d.dataset.tab === i));
      this.root.querySelectorAll('.screen').forEach(s => [...s.querySelectorAll('.scr')].forEach((c, k) => { c.classList.toggle('out', dir > 0 ? k === prev && k !== i : false); c.classList.toggle('on', k === i); }));
      if (!first && i !== prev && !this.byHand) { this.dir = dir; this.swingT = performance.now(); this.run(); }
    }
    sync(restart) {
      const go = this.seen && this.root.dataset.manual === undefined && !this.paused && !this.hover && !this.focus && !calm.matches && !document.hidden;
      this.pauseBtn.setAttribute('aria-pressed', this.paused);
      if (this.idle()) this.run();
      if (go && this.timer && !restart) return;
      clearTimeout(this.timer); this.timer = 0; this.root.classList.remove('playing'); this.fill?.cancel(); this.fill = null;
      if (!go) return; this.root.classList.add('playing');
      this.fill = this.tabs[this.cur].querySelector('i').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 6000);
      this.timer = setTimeout(() => { this.timer = 0; this.show((this.cur + 1) % this.n, 1); this.sync(true); }, 6000);
    }
  }
  const all = scenes.map(s => new Scene(s));
  // wide screens: the phone switcher sits level with the last line of the first case, not below the tallest one
  const shell = document.querySelector('#mobile .shell'), bar = shell?.querySelector('.bar'), line = shell?.querySelector('.panel p.t');
  function level() {
    if (!bar || !line) return;
    bar.style.marginBottom = '';
    if (innerWidth <= 1060) return;
    let y = 0; for (let e = line; e && e !== shell; e = e.offsetParent) y += e.offsetTop;
    bar.style.marginBottom = Math.max(0, shell.offsetHeight - y - line.offsetHeight + 4) + 'px';
  }
  if (shell) { new ResizeObserver(level).observe(shell); addEventListener('resize', level); document.fonts.ready.then(level); }
  const words = () => { const ru = document.documentElement.lang === 'ru';
    document.querySelectorAll('.pause').forEach(b => b.setAttribute('aria-label', ru ? 'Остановить автоматический показ' : 'Pause the slideshow'));
    document.querySelectorAll('[role=tablist][data-ru]').forEach(t => t.setAttribute('aria-label', ru ? t.dataset.ru : t.dataset.en));
    document.querySelectorAll('.flat').forEach(i => { i.alt = (ru ? 'Экран: ' : 'Screen: ') + [...i.parentElement.querySelectorAll('h3 .' + (ru ? 'ru' : 'en'))].map(x => x.textContent).join(''); }); };
  words(); new MutationObserver(words).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.addEventListener('visibilitychange', () => all.forEach(s => s.sync()));
  window.__scenes = all;
})().catch(e => { document.documentElement.classList.remove('js'); throw e; });
