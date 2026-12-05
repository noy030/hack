// ═══════════════════════════════════════════════════════════════════
//  DEATH STATION FX — מנוע אנימציה קטן ודטרמיניסטי לשתי הסצנות
//  כל מה שעל המסך הוא פונקציה של הזמן t (שניות) — אפשר לקפוץ לכל רגע.
//  ES5 בלבד (WebView ישנים).
// ═══════════════════════════════════════════════════════════════════
var DFX = (function () {
  var W = 540, H = 960;

  // ── easing (strong curves, never ease-in on entrances) ──
  function bez(p1x, p1y, p2x, p2y) {
    return function (x) {
      if (x <= 0) return 0; if (x >= 1) return 1;
      var t = x, i, cx, dx;
      for (i = 0; i < 8; i++) {
        cx = 3 * (1 - t) * (1 - t) * t * p1x + 3 * (1 - t) * t * t * p2x + t * t * t - x;
        dx = 3 * (1 - t) * (1 - t) * p1x + 6 * (1 - t) * t * (p2x - p1x) + 3 * t * t * (1 - p2x);
        if (Math.abs(cx) < 1e-5 || dx === 0) break;
        t -= cx / dx;
      }
      return 3 * (1 - t) * (1 - t) * t * p1y + 3 * (1 - t) * t * t * p2y + t * t * t;
    };
  }
  var E = {
    lin: function (x) { return x; },
    out: bez(0.23, 1, 0.32, 1),          // entering / arriving
    io: bez(0.77, 0, 0.175, 1),          // moving on screen
    heavy: bez(0.65, 0, 0.35, 1),        // big machine moving its mass
    back: function (x) { var c = 1.4; x = x - 1; return 1 + (c + 1) * x * x * x + c * x * x; },
    step: function (x) { return x < 1 ? 0 : 1; },
    fall: function (x) { return x * x; }
  };

  // keyframe track: keys = [[t, v, ease?], ...] ease applies to segment ENDING at that key
  function K(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (var i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        var a = keys[i - 1], b = keys[i], f = (t - a[0]) / (b[0] - a[0]);
        var e = E[b[2] || 'io'] || E.io;
        return a[1] + (b[1] - a[1]) * e(f);
      }
    }
    return keys[keys.length - 1][1];
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function prog(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }
  function rnd(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  // deterministic flicker: 0/1 noise that changes every `rate` seconds
  function flick(t, rate, seed, on) { return rnd(Math.floor(t / rate) + (seed || 0)) < (on == null ? 0.5 : on) ? 1 : 0; }

  function $(id) { return document.getElementById(id); }
  function tr(id, x, y, r, px, py, s) {
    var el = typeof id === 'string' ? $(id) : id; if (!el) return;
    var v = 'translate(' + (x || 0).toFixed(2) + ' ' + (y || 0).toFixed(2) + ')';
    if (r) v += ' rotate(' + r.toFixed(3) + ' ' + (px || 0) + ' ' + (py || 0) + ')';
    if (s != null && s !== 1) v += ' translate(' + (px || 0) + ' ' + (py || 0) + ') scale(' + s.toFixed(4) + ') translate(' + (-(px || 0)) + ' ' + (-(py || 0)) + ')';
    el.setAttribute('transform', v);
  }
  function op(id, v) { var el = typeof id === 'string' ? $(id) : id; if (el) el.style.opacity = clamp(v, 0, 1).toFixed(3); }
  function attr(id, k, v) { var el = $(id); if (el) el.setAttribute(k, v); }

  // reveal a path by stroke length (draw-on)
  var lens = {};
  function draw(id, f) {
    var el = $(id); if (!el) return;
    if (!lens[id]) { lens[id] = el.getTotalLength ? el.getTotalLength() : 1000; el.style.strokeDasharray = lens[id] + ' ' + lens[id]; }
    el.style.strokeDashoffset = (lens[id] * (1 - clamp(f, 0, 1))).toFixed(1);
  }

  // ── canvas particles ──
  function sparks(ctx, t, o) {
    if (t < o.start || t > o.end + 0.7) return;
    var rate = o.rate || 60, n = Math.floor((Math.min(t, o.end) - o.start) * rate);
    for (var i = Math.max(0, n - 50); i <= n; i++) {
      var born = o.start + i / rate, age = t - born, life = 0.35 + rnd(o.seed + i * 7) * 0.35;
      if (age < 0 || age > life) continue;
      var a = (o.dir || -Math.PI / 2) + (rnd(o.seed + i) - 0.5) * (o.spread || 2.6);
      var sp = 90 + rnd(o.seed + i * 3) * 260;
      var vx = Math.cos(a) * sp, vy = Math.sin(a) * sp;
      var x = o.x + vx * age, y = o.y + vy * age + 420 * age * age;
      var tvx = vx, tvy = vy + 840 * age;
      var k = 1 - age / life;
      ctx.globalAlpha = k;
      ctx.strokeStyle = k > 0.6 ? '#fff6dc' : o.color;
      ctx.lineWidth = 1.2 + k * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - tvx * 0.022, y - tvy * 0.022); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function dust(ctx, t, o) {
    for (var i = 0; i < o.n; i++) {
      var bx = o.x + rnd(i + o.seed) * o.w, by = o.y + rnd(i * 3 + o.seed) * o.h;
      var sp = 4 + rnd(i * 5 + o.seed) * 10;
      var y = o.y + ((by - o.y + t * sp) % o.h);
      var x = bx + Math.sin(t * 0.6 + i) * 6;
      var a = (0.25 + 0.5 * rnd(i * 9 + o.seed)) * (0.6 + 0.4 * Math.sin(t * 1.3 + i * 2.1));
      ctx.globalAlpha = a * (o.alpha || 1);
      ctx.fillStyle = o.color;
      var r = 0.6 + rnd(i * 11 + o.seed) * 1.4;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ── typed log ──
  function log(el, t, lines) {
    var html = '';
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i]; if (t < L[0]) continue;
      var n = Math.floor((t - L[0]) * 45), txt = L[1].slice(0, n);
      var caret = n < L[1].length ? '<i class="caret">▌</i>' : '';
      html += '<div class="ln ' + (L[2] || '') + '">' + txt + caret + '</div>';
    }
    if (el._h !== html) { el.innerHTML = html; el._h = html; }
  }
  function text(id, s) { var el = $(id); if (el && el._t !== s) { el.textContent = s; el._t = s; } }

  // ── stage: fit 540×960 into any screen, run clock or seek ──
  // ── stage: the scene is designed at 540×960. On any phone it fills the width,
  //    and on taller screens the scene grows up/down (pad) instead of leaving black bars.
  //    Elements with class "anch" (bands, subtitles) stay locked to the scene, not the screen edge.
  var api0 = { pad: 0 };
  function stage(render, dur) {
    var st = $('stage'), cv = $('fx'), ctx = cv.getContext('2d'), svg = $('world');
    var dpr = Math.min(window.devicePixelRatio || 1, 2), lastT = 0, HH = H;
    var anch = document.querySelectorAll('.anch');
    function fit() {
      var vp = $('vp') || document.documentElement;
      var vw = vp.clientWidth || window.innerWidth, vh = vp.clientHeight || window.innerHeight;
      var s = vw / W;
      if (H * s > vh) s = vh / H;                 // wide screen: fit height, centre horizontally
      HH = Math.max(H, Math.round(vh / s));       // tall screen: extend the scene
      var pad = Math.floor((HH - H) / 2);
      api0.pad = pad;
      st.style.height = HH + 'px';
      st.style.transform = 'scale(' + s + ')';
      st.style.left = Math.max(0, (vw - W * s) / 2) + 'px';
      st.style.top = Math.max(0, (vh - HH * s) / 2) + 'px';
      svg.setAttribute('viewBox', '0 ' + (-pad) + ' ' + W + ' ' + HH);
      svg.style.height = HH + 'px';
      cv.width = W * dpr; cv.height = HH * dpr; cv.style.height = HH + 'px';
      for (var i = 0; i < anch.length; i++) {
        var el = anch[i];
        if (el._top == null) el._top = parseFloat(window.getComputedStyle(el).top) || 0;
        el.style.top = (el._top + pad) + 'px';
      }
      frame(lastT);
    }
    function frame(t) {
      if (t > dur) t = dur;
      lastT = t;
      ctx.setTransform(dpr, 0, 0, dpr, 0, dpr * api0.pad);
      ctx.clearRect(0, -api0.pad, W, HH);
      render(t, ctx);
    }
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', function () { setTimeout(fit, 250); });
    fit();
    window.__seek = frame;
    var m = /[?&]t=([\d.]+)/.exec(location.search);
    if (m) { frame(parseFloat(m[1])); return { play: function () {} }; }
    var t0 = null, raf = window.requestAnimationFrame || function (f) { return setTimeout(function () { f(Date.now()); }, 16); };
    var api = {
      onEnd: null,
      // clock(): optional — returns seconds (e.g. audio.currentTime) so picture and sound stay in sync
      play: function (clock) {
        t0 = null; api.stopped = false;
        var lastT = 0, stall = 0;
        function loop(now) {
          if (api.stopped) return;
          if (t0 === null) t0 = now;
          var t = (now - t0) / 1000;
          if (clock) {
            var c = clock();
            // audio stuck (blocked / not loaded)? fall back to wall time after a moment
            if (c > lastT || c >= dur) { lastT = c; stall = 0; t = c; }
            else if (++stall < 90) t = lastT; else { clock = null; t0 = now - lastT * 1000; t = lastT; }
          }
          frame(Math.min(t, dur));
          if (t < dur) raf(loop); else if (api.onEnd) api.onEnd();
        }
        raf(loop);
      },
      stop: function () { api.stopped = true; },
      seek: frame
    };
    frame(0);
    return api;
  }

  return { view: api0, E: E, K: K, prog: prog, clamp: clamp, rnd: rnd, flick: flick, tr: tr, op: op, attr: attr,
    draw: draw, sparks: sparks, dust: dust, log: log, text: text, stage: stage, $: $ };
})();
