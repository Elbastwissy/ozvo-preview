/* OZVO desk day. One clock (UTC+3), four windows, and the line that is drawn when the night closes.
   Everything here comes from the device clock. No prices, no levels, no network, nothing is stored. */
(function () {
  'use strict';
  var doc = document, win = window, NS = 'http://www.w3.org/2000/svg';
  var reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var HOUSE = 180, MIN = 6e4, DAY = 1440;
  /* minutes of the desk day */
  var W = [
    { id: 'asi', name: 'Asia', r: 176, a: 60, b: 480 },
    { id: 'fra', name: 'Frankfurt', r: 164, a: 540, b: 600 },
    { id: 'lon', name: 'London', r: 152, a: 600, b: 720 },
    { id: 'nyc', name: 'New York', r: 140, a: 840, b: 1020 }
  ];
  var LINE_R = 128, LINE_AT = 480;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(m) { return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60); }
  function set(e, t) { if (e && e.textContent !== t) e.textContent = t; }
  function f2(n) { return Math.round(n * 100) / 100; }
  function dur(m) {
    var d = Math.floor(m / DAY), h = Math.floor(m % DAY / 60), x = m % 60;
    if (d) return d + 'd ' + h + 'h';
    return h ? h + 'h' + (x ? ' ' + pad(x) + 'm' : '') : x + 'm';
  }
  function el(n, at, p) { var e = doc.createElementNS(NS, n); for (var k in at) e.setAttribute(k, at[k]); if (p) p.appendChild(e); return e; }
  function pt(a, r) { var t = a * Math.PI / 180; return [200 + r * Math.sin(t), 200 - r * Math.cos(t)]; }
  function arc(r, a1, a2) { var p = pt(a1, r), q = pt(a2, r); return 'M' + f2(p[0]) + ' ' + f2(p[1]) + 'A' + r + ' ' + r + ' 0 ' + (a2 - a1 > 180 ? 1 : 0) + ' 1 ' + f2(q[0]) + ' ' + f2(q[1]); }

  /* the state of the day at a moment: pure, so it can be tested */
  function dayAt(ms) {
    var h = new Date(ms + HOUSE * MIN), wd = h.getUTCDay(), m = h.getUTCHours() * 60 + h.getUTCMinutes(), work = wd > 0 && wd < 6;
    function until(at) { for (var d = 0; d < 8; d++) { var x = (wd + d) % 7; if (x > 0 && x < 6 && (d || at > m)) return d * DAY + at - m; } return null; }
    var o = { m: m, s: h.getUTCSeconds(), wd: wd, work: work, w: {}, open: null, next: null };
    W.forEach(function (w) {
      var on = work && m >= w.a && m < w.b, t = on ? w.b - m : until(w.a);
      o.w[w.id] = { open: on, t: t };
      if (on) o.open = w; else if (!o.next || t < o.next.t) o.next = { w: w, t: t };
    });
    o.line = { on: work && m >= LINE_AT, t: until(LINE_AT) };
    return o;
  }
  win.__day = dayAt;

  var svg, dial, hand, segs = {}, labs = {}, stn = {}, blip = {}, lineP, big = [], small = [], cLine;
  var lastKey = '', fs = 14;

  /* Safari paints a text outline letter by letter over its neighbours, so the outline is a second text behind */
  function label(id, txt, a, r, g) { var at = { dy: '0.35em', 'text-anchor': 'middle', 'class': 'lnl-b' }, h = el('text', at, g); at['class'] = 'lnl'; var t = el('text', at, g); t.textContent = h.textContent = txt; t._h = h; t._a = a; t._r = r; t._n = txt.length; labs[id] = t; }
  function placeLabels() {
    for (var k in labs) {
      var t = labs[k], a = t._a + (t._n * .56 * fs / 2 + 7) / t._r * 180 / Math.PI * (t._s || 1), p = pt(a, t._r), n = (a % 360 + 360) % 360, rot = n > 90 && n < 270 ? n - 180 : n;
      var tr = 'translate(' + f2(p[0]) + ' ' + f2(p[1]) + ') rotate(' + f2(rot) + ')'; t.setAttribute('transform', tr); t._h.setAttribute('transform', tr);
    }
  }
  function build() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    var g = el('g', {}, svg);
    ['00', '06', '12', '18'].forEach(function (t, k) { var p = pt(k * 90, 208), e = el('text', { x: f2(p[0]), y: f2(p[1]), dy: '0.35em', 'text-anchor': 'middle', 'class': 'rl' }, g); e.textContent = t; });
    W.forEach(function (w) { segs[w.id] = el('path', { 'class': 'ln', d: arc(w.r, w.a / 4, w.b / 4) }, g); });
    lineP = el('path', { 'class': 'line', d: '' }, g);
    var sg = el('g', {}, svg);
    W.forEach(function (w) {
      var p = pt((w.a + w.b) / 8, w.r), e = el('g', { 'class': 'stn', transform: 'translate(' + f2(p[0]) + ' ' + f2(p[1]) + ')' }, sg);
      el('circle', { r: 10, 'class': 'stn-h' }, e); el('circle', { r: 4, 'class': 'stn-c' }, e); stn[w.id] = e;
    });
    hand = el('g', {}, svg);
    el('line', { x1: 200, y1: 100, x2: 200, y2: 8, 'class': 'hand' }, hand);
    el('path', { d: 'M200 6L196 -1L204 -1Z', 'class': 'idx' }, hand);
    W.forEach(function (w) { blip[w.id] = el('circle', { cx: 200, cy: 200 - w.r, r: 4.4, 'class': 'blip' }, hand); });
    blip.lin = el('circle', { cx: 200, cy: 200 - LINE_R, r: 4.4, 'class': 'blip' }, hand);
    el('circle', { cx: 200, cy: 94, r: 4.4, 'class': 'blip on' }, hand);
    var lg = el('g', {}, svg);
    W.forEach(function (w) { label(w.id, w.name, w.b / 4, w.r, lg); });
    label('lin', 'The line', LINE_AT / 4, LINE_R, lg); labs.lin._s = -1;
  }
  function digits(host, n, sepAt) {
    var cols = [];
    for (var i = 0; i < n; i++) {
      if (i === sepAt) { var s = doc.createElement('span'); s.className = 'sep'; s.textContent = ':'; host.appendChild(s); }
      var w = doc.createElement('span'), c = doc.createElement('span'); w.className = 'dg';
      for (var d = 0; d < 10; d++) { var x = doc.createElement('span'); x.textContent = d; c.appendChild(x); }
      w.appendChild(c); host.appendChild(w); cols.push({ c: c, v: -1 });
    }
    return cols;
  }
  function roll(cols, str) { cols.forEach(function (o, i) { var v = +str.charAt(i); if (o.v !== v) { o.v = v; o.c.style.transform = 'translateY(' + (-v) + 'em)'; } }); }

  function paint(d) {
    W.forEach(function (w) {
      var on = d.w[w.id].open;
      [segs, labs, stn].forEach(function (m) { m[w.id].classList.toggle('open', on); m[w.id].classList.toggle('on', on); });
      blip[w.id].classList.toggle('on', on);
    });
    lineP.setAttribute('d', d.line.on && d.m > LINE_AT ? arc(LINE_R, LINE_AT / 4, d.m / 4) : '');
    labs.lin.classList.toggle('open', d.line.on);
    blip.lin.classList.toggle('on', d.line.on);
    var now = d.open ? d.open.name : 'Next: ' + d.next.w.name + (d.next.t >= DAY ? ', Monday' : ', ' + hm(d.next.w.a));
    set(cLine, now); cLine.classList.toggle('is-on', !!d.open);
    dial.setAttribute('aria-label', 'Desk clock, UTC+3, ' + hm(d.m) + '. ' + now + '.');
    board(d);
  }
  function board(d) {
    var pc = (d.m / 14.4).toFixed(2) + '%';
    W.forEach(function (w) {
      var row = $('#mk-' + w.id), s = d.w[w.id]; if (!row) return;
      row.classList.toggle('is-on', s.open);
      set($('.st', row), (s.open ? 'Closes in ' : 'Opens in ') + dur(s.t));
    });
    var l = $('#mk-lin');
    if (l) { l.classList.toggle('is-on', d.line.on); set($('.st', l), d.line.on ? 'Drawn today' : 'Drawn in ' + dur(d.line.t)); $('.mk-bar i', l).style.width = d.line.on ? Math.max(0, (d.m - LINE_AT) / 14.4).toFixed(2) + '%' : '0'; }
    $$('.mk-now').forEach(function (e) { e.style.left = pc; });
  }
  /* look ahead: turn the dial, or touch a window. off = minutes away from now; it always comes back to now */
  var off = 0, hold = false, back, anim = 0;
  function look(v) { off = Math.max(-DAY, Math.min(DAY * 3, v)); $('.dial-w').classList.toggle('look', off !== 0); tick(); }
  function glide(to, ms, done) {
    cancelAnimationFrame(anim); if (reduce) { look(to); if (done) done(); return; }
    var from = off, t0 = performance.now();
    (function step(now) { var k = Math.min(Math.max(now - t0, 0) / ms, 1); look(k < 1 ? from + (to - from) * (1 - Math.pow(1 - k, 3)) : to); if (k < 1) anim = requestAnimationFrame(step); else if (done) done(); })(t0);
  }
  function home(wait) { clearTimeout(back); back = setTimeout(function () { if (!hold) glide(0, 800); }, wait); }
  function lookAt(id) {
    var d = dayAt(Date.now()), at = id === 'lin' ? (d.line.on ? 0 : d.line.t) : d.w[id].open ? 0 : d.w[id].t;
    glide(at, 700, function () { home(4000); });
  }
  function turn() {
    var w = $('.dial-w'), st = null;
    function ang(e) { var b = w.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; return { a: Math.atan2(y, x) * 180 / Math.PI, far: Math.hypot(x, y) > b.width * .14 }; }
    w.addEventListener('pointerdown', function (e) { if (e.button) return; st = { x: e.clientX, y: e.clientY, p: ang(e), id: e.pointerId, on: e.pointerType === 'mouse' }; if (st.on) grab(); });
    function grab() { hold = true; clearTimeout(back); cancelAnimationFrame(anim); try { w.setPointerCapture(st.id); } catch (_) {} }
    w.addEventListener('pointermove', function (e) {
      if (!st || e.pointerId !== st.id) return;
      if (!st.on) { var dx = Math.abs(e.clientX - st.x), dy = Math.abs(e.clientY - st.y); if (dx < 7 || dx < dy) return; st.on = true; grab(); st.p = ang(e); return; }
      var n = ang(e), d = n.a - st.p.a; if (d > 180) d -= 360; if (d < -180) d += 360;
      if (n.far && st.p.far) look(off + d * 4); st.p = n;
    });
    function end(e) { if (!st || e.pointerId !== st.id) return; st = null; if (hold) { hold = false; home(1400); } }
    w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end);
    w.addEventListener('dragstart', function (e) { e.preventDefault(); });
    $$('tr[data-w]').forEach(function (e) { e.addEventListener('click', function () { lookAt(e.getAttribute('data-w')); }); });
  }
  function tick(force) {
    var real = dayAt(Date.now()), d = off ? dayAt(Date.now() + off * MIN) : real, key = d.wd + ':' + d.m + (off ? '+' : '');
    if (force || key !== lastKey) { lastKey = key; paint(d); $$('.x-house').forEach(function (e) { set(e, hm(real.m)); }); set($('.c-utc'), off ? DAYS[d.wd] : 'Desk time'); }
    hand.setAttribute('transform', 'rotate(' + f2((d.m * 60 + d.s) / 240) + ' 200 200)');
    roll(big, pad(Math.floor(d.m / 60)) + pad(d.m % 60)); roll(small, pad(d.s));
  }
  function fit() {
    var w = svg.getBoundingClientRect().width; if (!w) return;
    fs = Math.max(13, 11.4 * 448 / w); svg.style.setProperty('--rl', f2(fs) + 'px'); dial.style.setProperty('--cf', Math.round(w * .1) + 'px'); placeLabels();
  }
  function start() {
    svg = $('#dial-svg'); dial = $('#dial'); if (!svg || !dial) return;
    big = digits($('.c-big'), 4, 2); small = digits($('.c-small'), 2, 0); cLine = $('.c-line');
    build();
    fit(); tick(true); turn();
    var pw = 0, later = function () { var w = dial.offsetWidth; if (w && w !== pw) { pw = w; fit(); tick(true); } };
    if ('ResizeObserver' in win) new ResizeObserver(function () { win.requestAnimationFrame(later); }).observe(dial); else win.addEventListener('resize', later);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fit);
    var timer;
    (function loop() { clearTimeout(timer); if (!doc.hidden) tick(); timer = setTimeout(loop, 1000 - Date.now() % 1000 + 8); })();
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) tick(true); });
  }
  start();
})();
