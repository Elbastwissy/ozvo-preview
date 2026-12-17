/* OZVO films: path-traced frames drawn on a canvas. Portrait and landscape are separate renders.
   Nothing plays on arrival: the first paint is the finished, sharp picture, and the frames only follow the scroll.
   Phones (v2, 17 Dec 2026): while the finger moves the film is drawn from small "motion" frames (m/, 540 px wide) that are
   decoded off the main thread a few frames ahead; when the finger rests, the sharp 1080 frame of that moment fades in above.
   Loader: 12 at a time, timeout, 3 retries, then an in-place "Load again". */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lite = !!(navigator.connection && navigator.connection.saveData);
  function isTall() { return innerWidth <= innerHeight; }
  var films = [], lastScroll = 0, LANES = 12, canBM = typeof createImageBitmap === 'function';
  window.__films = films;
  if (reduce || lite) {
    /* one still for each film: the frame the film rests on */
    document.documentElement.classList.add('still');
    [].forEach.call(document.querySelectorAll('[data-film]'), function (f) {
      var n = f.getAttribute('data-film'), k = '100'; if (n === 'f') return;
      f.querySelector('.poster source').srcset = n + '/p/' + k + '.webp'; f.querySelector('.poster img').src = n + '/l/' + k + '.webp';
    });
  }
  function pad(f) { return ('00' + f).slice(-3); }

  function Film(root) {
    var self = this;
    this.root = root; this.name = root.getAttribute('data-film');
    this.n = +root.getAttribute('data-n') * 2 - 1; /* every second one is a frame between two frames: 050, 050b, 051 */ this.from = +root.getAttribute('data-from') || 1;
    this.hiList = (root.getAttribute('data-hi') || '').split(',').filter(Boolean).map(Number);
    this.cv = root.querySelector('canvas'); this.ctx = this.cv.getContext('2d');
    this.sharp = new Image(); this.sharp.className = 'sharp'; this.sharp.alt = ''; this.sharp.decoding = 'async'; this.sharp.setAttribute('aria-hidden', 'true');
    this.cv.parentNode.insertBefore(this.sharp, this.cv.nextSibling);
    this.poster = root.querySelector('.poster'); this.bar = root.querySelector('.prog');
    this.msg = root.querySelector('.state span'); this.btn = root.querySelector('.state button');
    this.steps = [].slice.call(root.querySelectorAll('.st5 > li')); this.pips = [].slice.call(root.querySelectorAll('.pips i'));
    this.pips.forEach(function (e, k) {
      e.parentNode.addEventListener('click', function () {
        var r = self.root, span = r.offsetHeight - innerHeight;
        scrollTo({ top: r.getBoundingClientRect().top + scrollY + span * (k + .85) / self.pips.length, behavior: 'smooth' });
      });
    });
    this.step = -1; this.gen = 0; this.raf = 0; this.started = false; this.bm = {}; this.fill = [];
    this.btn.addEventListener('click', function () {
      self.btn.hidden = true; self.msg.textContent = 'Loading the film again.';
      var l = self.failed.slice(); self.failed = []; self.load(l);
    });
    addEventListener('online', function () { if (self.failed && self.failed.length) self.btn.click(); });
    this.reset();
  }
  var F = Film.prototype;
  F.reset = function () {
    this.gen++; this.tall = isTall();
    this.dir = this.name + (this.tall ? '/m/' : '/l/'); /* what the canvas draws */
    this.sdir = this.name + (this.tall ? '/p/' : '/l/'); /* the sharp picture shown at rest */
    this.frames = new Array(this.n).fill(null); this.failed = []; this.loaded = 0;
    this.trim(-99, 0); this.bp = {}; this.bq = 0; this.iw = 0; this.ih = 0;
    this.cur = 0; this.drawn = null; this.ready = false; this.lastDraw = 0;
    this.unrest();
    this.poster.style.visibility = ''; this.msg.textContent = ''; this.btn.hidden = true;
  };
  F.src = function (i) { return this.dir + pad((i >> 1) + this.from) + (i & 1 ? 'b' : '') + '.webp'; };
  /* the sharp picture of a whole frame: a 1170 still where one was rendered, the 1080 frame on phones. Wide frames are already sharp */
  F.sharpSrc = function (i) {
    if (i & 1) return '';
    var f = (i >> 1) + this.from;
    if (this.hiList.indexOf(f) >= 0) return this.sdir + 'h' + pad(f) + '.webp';
    return this.tall ? this.sdir + pad(f) + '.webp' : '';
  };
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
        if (!self.iw) { self.iw = img.naturalWidth; self.ih = img.naturalHeight; self.size(); }
        self.tick(); cb();
      };
      img.onerror = fail; img.decoding = 'async';
      img.src = self.src(i) + (attempt ? '?r=' + attempt : '');
    }
    for (var w = 0; w < LANES; w++) next();
  };
  F.finish = function () {
    if (this.failed.length) { this.msg.textContent = 'Part of the film did not load.'; this.btn.hidden = false; return; }
    this.msg.textContent = '';
    if (this.ready) return; this.ready = true;
    this.took = performance.now() - this.t0; this.tick();
  };
  /* the canvas holds no more pixels than a frame has: the browser scales it up, which costs nothing */
  F.size = function () {
    var r = this.cv.getBoundingClientRect(); if (!r.width || !r.height) return;
    var iw = this.iw || (this.tall ? 540 : 1600), ih = this.ih || (this.tall ? 960 : 900);
    var s = this.tall ? r.width / iw : Math.max(r.width / iw, r.height / ih), k = Math.min(devicePixelRatio || 1, 1 / s);
    var w = Math.round(r.width * k), h = Math.round(r.height * k);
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
  /* decoded frames around the one on screen, more of them in the direction of travel. A resting or distant film keeps almost none */
  F.trim = function (c, keep) {
    for (var k in this.bm) if (Math.abs(k - c) > keep) { if (this.bm[k].close) this.bm[k].close(); delete this.bm[k]; }
  };
  F.warm = function (c, d) {
    if (!canBM || this.nobm) return;
    var self = this, gen = this.gen, ahead = this.tall ? 10 : 4, o, i;
    this.trim(c, ahead + 1);
    for (o = 0; o <= ahead + 3 && this.bq < 4; o++) {
      i = o <= ahead ? c + o * d : c - (o - ahead) * d;
      if (i < 0 || i >= this.n || !this.frames[i] || this.bm[i] || this.bp[i]) continue;
      this.bp[i] = 1; this.bq++;
      (function (i) {
        createImageBitmap(self.frames[i]).then(function (b) {
          if (gen !== self.gen) { if (b.close) b.close(); return; }
          self.bq--; delete self.bp[i];
          if (Math.abs(i - self.cur) > ahead + 1) { if (b.close) b.close(); } else self.bm[i] = b;
          self.tick();
        }, function () { if (gen === self.gen) { self.bq--; delete self.bp[i]; self.nobm = true; self.tick(); } });
      })(i);
    }
  };
  F.put = function (im) {
    /* tall: full width, top aligned (the film fades to black below). wide: cover, held on the subject */
    var W = this.cv.width, H = this.cv.height, iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, s = this.tall ? W / iw : Math.max(W / iw, H / ih), dw = iw * s, dh = ih * s;
    this.ctx.drawImage(im, this.tall ? 0 : (W - dw) * .72, this.tall ? 0 : (H - dh) * .5, dw, dh);
  };
  F.draw = function (now, moving) {
    var r = Math.round(this.cur), i = this.nearest(r), j = i, im, d;
    if (i < 0 || !this.cv.offsetWidth) return;
    /* at the top the sharp poster stays until the film is moved */
    if (this.drawn === null && this.cur < .5) return;
    im = this.bm[i];
    if (!im && canBM && !this.nobm) {
      /* a decoded neighbour, or one more frame of the same picture, is better than a decode that blocks the finger */
      for (d = 1; d <= 2 && !im; d++) { if (this.bm[i - d]) { im = this.bm[j = i - d]; } else if (this.bm[i + d]) { im = this.bm[j = i + d]; } }
      if (!im && moving && this.drawn !== null && this.bq && now - this.lastDraw < 90) return;
    }
    if (!im) { im = this.frames[i]; j = i; }
    if (j === this.drawn) return;
    this.put(im);
    if (this.drawn === null) this.poster.style.visibility = 'hidden';
    this.drawn = j; this.lastDraw = now;
  };
  /* at rest: the sharp picture of this exact frame fades in above the canvas. On the first move it is gone in the same frame */
  F.rest = function (i) {
    if (this.want === i || this.drawn === null) return;
    var self = this, gen = this.gen, u = this.sharpSrc(i), im = this.sharp;
    clearTimeout(this.rt); this.want = i; if (!u) return;
    this.rt = setTimeout(function () {
      function show() { if (gen === self.gen && self.want === i && self.drawn === i) im.classList.add('on'); }
      if (im.getAttribute('src') === u && im.complete && im.naturalWidth) return show();
      im.onload = function () { if (im.decode) im.decode().then(show, show); else show(); };
      im.src = u;
    }, 110);
  };
  F.unrest = function () {
    if (this.want === -1) return;
    clearTimeout(this.rt); this.want = -1; this.sharp.onload = null; this.sharp.classList.remove('on');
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
    var p = this.progress(), fill = this.fill;
    this.pips.forEach(function (e, k, all) { var v = Math.min(Math.max(p * all.length - k, 0), 1).toFixed(3); if (fill[k] !== v) { fill[k] = v; e.style.setProperty('--f', v); } });
    this.setStep(p);
    if (p > 0 && this.ready && !this.half) this.between();
    /* the same feel on 60 and 120 Hz screens: ease by elapsed time. When the finger rests the film settles on one whole frame */
    var now = performance.now(), dt = Math.min(now - (this.at || now - 16), 64), t = p * (this.n - 1), moving = now - lastScroll < 130, was = this.cur;
    this.at = now; if (!moving) t = Math.round(t / 2) * 2;
    this.cur += (t - this.cur) * (1 - Math.exp(-dt / 62)); if (Math.abs(t - this.cur) < .012) this.cur = t;
    var still = !moving && this.cur === t, c = Math.round(this.cur);
    if (still && this.drawn === c && this.bm[c]) this.trim(c, 2); else this.warm(c, t < was ? -1 : 1);
    this.draw(now, moving);
    if (still && this.drawn === c) this.rest(c); else this.unrest();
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
