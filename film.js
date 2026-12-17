/* OZVO films: path-traced frames drawn on a canvas. Portrait and landscape are separate renders.
   Nothing plays on arrival: the first paint is the finished, sharp picture, and the frames only follow the scroll.
   Loader: 16 at a time, timeout, 3 retries, then an in-place "Load again". */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lite = !!(navigator.connection && navigator.connection.saveData);
  function isTall() { return innerWidth <= innerHeight; }
  var films = [], lastScroll = 0, LANES = 16;
  window.__films = films;
  if (reduce || lite) {
    /* one still for each film: the frame the film rests on */
    document.documentElement.classList.add('still');
    [].forEach.call(document.querySelectorAll('[data-film]'), function (f) {
      var n = f.getAttribute('data-film'), k = '100'; if (n === 'f') return;
      f.querySelector('.poster source').srcset = n + '/p/' + k + '.webp'; f.querySelector('.poster img').src = n + '/l/' + k + '.webp';
    });
  }

  function Film(root) {
    var self = this;
    this.root = root; this.name = root.getAttribute('data-film');
    this.n = +root.getAttribute('data-n') * 2 - 1; /* every second one is a frame between two frames: 050, 050b, 051 */ this.from = +root.getAttribute('data-from') || 1;
    this.hiList = (root.getAttribute('data-hi') || '').split(',').filter(Boolean).map(Number);
    this.cv = root.querySelector('canvas'); this.ctx = this.cv.getContext('2d');
    this.poster = root.querySelector('.poster'); this.bar = root.querySelector('.prog');
    this.msg = root.querySelector('.state span'); this.btn = root.querySelector('.state button');
    this.steps = [].slice.call(root.querySelectorAll('.st5 > li')); this.pips = [].slice.call(root.querySelectorAll('.pips i'));
    this.pips.forEach(function (e, k) {
      e.parentNode.addEventListener('click', function () {
        var r = self.root, span = r.offsetHeight - innerHeight;
        scrollTo({ top: r.getBoundingClientRect().top + scrollY + span * (k + .85) / self.pips.length, behavior: 'smooth' });
      });
    });
    this.mix = root.hasAttribute('data-mix'); /* only where neighbours are so close that no double edge shows */
    this.step = -1; this.gen = 0; this.raf = 0; this.started = false;
    this.btn.addEventListener('click', function () {
      self.btn.hidden = true; self.msg.textContent = 'Loading the film again.';
      var l = self.failed.slice(); self.failed = []; self.load(l);
    });
    addEventListener('online', function () { if (self.failed && self.failed.length) self.btn.click(); });
    this.reset();
  }
  var F = Film.prototype;
  F.reset = function () {
    this.gen++; this.tall = isTall(); this.dir = this.name + (this.tall ? '/p/' : '/l/');
    this.frames = new Array(this.n).fill(null); this.hi = {}; this.failed = []; this.loaded = 0;
    this.cur = 0; this.drawn = null; this.ready = false;
    this.poster.style.visibility = ''; this.msg.textContent = ''; this.btn.hidden = true;
  };
  F.src = function (i) { return this.dir + ('00' + ((i >> 1) + this.from)).slice(-3) + (i & 1 ? 'b' : '') + '.webp'; };
  F.start = function () {
    if (this.started) return; this.started = true;
    var o = [], seen = {}, i, n = this.n, add = function (k) { if (!seen[k]) { seen[k] = 1; o.push(k); } };
    for (i = 0; i < n; i += 12) add(i);
    add(n - 1);
    for (i = 0; i < n; i += 2) add(i);
    this.t0 = performance.now(); this.half = false;
    this.load(o);
  };
  /* the frames in between come last: only once the reader moves the film, and only when the connection kept up.
     Without them the film still runs */
  F.between = function () {
    this.half = true; if (!this.root.hasAttribute('data-half') || this.took > 12000) return;
    for (var o = [], i = 1; i < this.n; i += 2) o.push(i);
    this.load(o);
  };
  F.load = function (list) {
    var self = this, k = 0, gen = this.gen, busy = 0, waiting = 0;
    function next() {
      if (gen !== self.gen) return;
      if (k >= list.length) { if (!busy && !waiting) self.finish(); return; }
      busy++;
      one(list[k++], 0, function () { busy--; next(); });
    }
    function one(i, attempt, cb) {
      var img = new Image(), done = false, timer = setTimeout(fail, 15000);
      function fail() {
        if (done) return; done = true; clearTimeout(timer);
        if (gen !== self.gen) return;
        if (attempt < 3) { /* wait without holding a slot: the other frames keep coming */
          waiting++;
          setTimeout(function () { waiting--; if (gen !== self.gen) return; busy++; one(i, attempt + 1, function () { busy--; next(); }); }, [500, 1500, 4000][attempt]);
        } else if (!(i & 1)) self.failed.push(i); /* a missing in-between frame is not a fault: its neighbour is drawn */
        cb();
      }
      img.onload = function () {
        if (done) return; done = true; clearTimeout(timer);
        if (gen !== self.gen) return;
        self.frames[i] = img; self.loaded++;
        self.tick(); cb();
      };
      img.onerror = fail; img.decoding = 'async';
      img.src = self.src(i) + (attempt ? '?r=' + attempt : '');
    }
    for (var w = 0; w < LANES; w++) next();
  };
  F.finish = function () {
    var self = this;
    if (this.failed.length) { this.msg.textContent = 'Part of the film did not load.'; this.btn.hidden = false; return; }
    this.msg.textContent = '';
    if (this.ready) return; this.ready = true;
    var gen = this.gen;
    this.hiList.forEach(function (f) {
      var im = new Image();
      im.onload = function () { if (gen === self.gen) { self.hi[(f - self.from) * 2] = im; self.tick(); } };
      im.src = self.dir + 'h' + ('00' + f).slice(-3) + '.webp';
    });
    this.took = performance.now() - this.t0; this.tick();
  };
  F.size = function () {
    var dpr = Math.min(devicePixelRatio || 1, this.tall ? 3 : 2), r = this.cv.getBoundingClientRect();
    var w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h) return;
    if (w !== this.cv.width || h !== this.cv.height) { this.cv.width = w; this.cv.height = h; this.drawn = null; }
    this.tick();
  };
  F.nearest = function (i) {
    for (var d = 0; d < this.n; d++) {
      if (i - d >= 0 && this.frames[i - d]) return i - d;
      if (i + d < this.n && this.frames[i + d]) return i + d;
    }
    return -1;
  };
  F.put = function (im, alpha) {
    /* tall: full width, top aligned (the film fades to black below). wide: cover, held on the subject */
    var W = this.cv.width, H = this.cv.height, iw = im.naturalWidth, ih = im.naturalHeight, s = this.tall ? W / iw : Math.max(W / iw, H / ih), dw = iw * s, dh = ih * s;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(im, this.tall ? 0 : (W - dw) * .72, this.tall ? 0 : (H - dh) * .5, dw, dh);
    this.ctx.globalAlpha = 1;
  };
  F.draw = function () {
    var r = Math.round(this.cur), i = this.nearest(r);
    if (i < 0 || !this.cv.offsetWidth) return;
    /* at the top the sharp poster stays until its own sharp frame is ready */
    if (this.drawn === null && r === 0 && this.hiList[0] === this.from && !this.hi[0]) return;
    var lo = Math.floor(this.cur), mix = this.cur - lo, two = mix > .04 && mix < .96 && this.slow && this.frames[lo] && this.frames[lo + 1];
    var rest = !two && i === r && Math.abs(this.cur - r) < .001 && this.hi[i];
    var key = two ? 'm' + this.cur.toFixed(2) : (rest ? 'h' : 'f') + i; if (key === this.drawn) return;
    this.put(two ? this.frames[lo] : rest || this.frames[i], 1);
    if (two) this.put(this.frames[lo + 1], mix);
    if (this.drawn === null) this.poster.style.visibility = 'hidden';
    this.drawn = key;
  };
  F.progress = function () {
    var span = this.root.offsetHeight - innerHeight;
    return span > 0 ? Math.min(Math.max(-this.root.getBoundingClientRect().top / span, 0), 1) : 0;
  };
  F.tick = function () { var self = this; if (!this.raf) this.raf = requestAnimationFrame(function () { self.frame(); }); };
  F.setStep = function (p) {
    if (!this.steps.length) return;
    var s = Math.min(this.steps.length - 1, Math.floor(p * this.steps.length));
    if (s === this.step) return; this.step = s;
    this.steps.forEach(function (e, k) { e.classList.toggle('on', k === s); });
    this.pips.forEach(function (e, k) { e.classList.toggle('on', k <= s); if (k === s) e.parentNode.setAttribute('aria-current', 'step'); else e.parentNode.removeAttribute('aria-current'); });
  };
  F.frame = function () {
    this.raf = 0;
    var p = this.progress();
    this.pips.forEach(function (e, k, all) { e.style.setProperty('--f', Math.min(Math.max(p * all.length - k, 0), 1).toFixed(3)); });
    this.setStep(p);
    if (p > 0 && this.ready && !this.half) this.between();
    /* the same feel on 60 and 120 Hz screens: ease by elapsed time. In between two frames both are mixed;
       when the finger rests the film settles on one whole, sharp frame */
    var now = performance.now(), dt = Math.min(now - (this.at || now - 16), 64), t = p * (this.n - 1), moving = now - lastScroll < 130;
    this.at = now; if (!moving) t = Math.round(t / 2) * 2;
    this.slow = this.mix && Math.abs(t - this.cur) < 5;
    this.cur += (t - this.cur) * (1 - Math.exp(-dt / 62)); if (Math.abs(t - this.cur) < .012) this.cur = t;
    this.draw();
    if (moving || this.cur !== t) this.tick(); else this.at = 0;
  };

  if (reduce || lite) return;
  films = window.__films = [].slice.call(document.querySelectorAll('[data-film]')).map(function (r) { return new Film(r); });
  /* a film loads when it is about one screen away */
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) films.forEach(function (f) { if (f.root === e.target) { f.size(); f.start(); } }); });
  }, { rootMargin: '110% 0px' }) : null;
  films.forEach(function (f) { f.size(); if (io) io.observe(f.root); else f.start(); });
  addEventListener('scroll', function () { lastScroll = performance.now(); films.forEach(function (f) { if (f.started) f.tick(); }); }, { passive: true });
  function refit() {
    films.forEach(function (f) { if (f.tall !== isTall()) { var on = f.started; f.started = false; f.reset(); f.size(); if (on) f.start(); } else f.size(); });
  }
  addEventListener('resize', refit);
  addEventListener('orientationchange', function () { setTimeout(refit, 60); setTimeout(refit, 400); });
  addEventListener('ozvo:view', function () { films.forEach(function (f) { f.size(); }); });
})();
