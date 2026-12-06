// ═══════════════════════════════════════════════════════════════════
//  עמדת המוות — זרימה: מסך פתיחה → ספירת מוות → הגרלה → סרטון → תוצאה → דיווח ל-GM
//  אותה זהות כמו Hack The Box (htb_uid / htb_name), אותו Firebase.
//  עובד בלי קליטה: התוצאה נשמרת בטלפון ונשלחת לבד כשחוזרת קליטה.
//  דורש: death-data.js, deathfx.js, וסצנה שמגדירה window.__player + window.DEATH_SIDE
//  ES5 בלבד.
// ═══════════════════════════════════════════════════════════════════
(function () {
  var FB_URL = 'https://hack-the-box-larp-default-rtdb.europe-west1.firebasedatabase.app';
  var FB_API_KEY = 'AIzaSyBQylFseHge48iq3U5CqgJJZPdHM5QHbtA';
  var SIDE = window.DEATH_SIDE === 'android' ? 'android' : 'machine';
  var CFG = DEATH_CFG;
  var ROUTED = false, testKey0 = /[?&]test=/.test(location.search);
  // content: what the GM saved in the admin panel (cached on the phone), else the draft in death-data.js
  function pool() {
    var p = J('dth_pool', null), list = [], k, it;
    if (p && p[SIDE]) for (k in p[SIDE]) {
      it = p[SIDE][k];
      if (it && it.on !== false && it.title && it.type) list.push({ id: k, type: it.type, title: it.title, text: it.text || '' });
    }
    return list.length ? list : DEATH_POOL[SIDE];
  }
  function pullPool() {
    if (navigator.onLine === false) return;
    http('GET', FB_URL + '/deathPool.json', null, null, function (st, x) { if (st === 200) P('dth_pool', x || {}); }, 8000);
    http('GET', FB_URL + '/deadNames.json', null, null, function (st, x) { if (st === 200) P('dth_dead', x || {}); }, 8000);
  }
  // names of other fallen units of this camp — the factory rebuilds you from their parts
  function donors() {
    var all = J('dth_dead', {}), me = (g('htb_name') || '').toLowerCase(), list = [], k, x;
    for (k in all) { x = all[k]; if (x && x.name && x.side === SIDE && String(x.name).toLowerCase() !== me && k !== auth.uid) list.push(x); }
    list.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var out = [];
    for (var i = 0; i < list.length && out.length < 8; i++) if (out.indexOf(list[i].name) < 0) out.push(list[i].name);
    return out;
  }
  var LS = window.localStorage;
  var TXT = SIDE === 'machine'
    ? { unit: 'RECOVERY AFTER BATTLE // FACTORY-07', down: 'UNIT DOWN', sub: 'המפעל מוכן לשחזור מכונה.',
        from: 'מסר מה-NETWORK', report: 'דווח ל-NETWORK בהשלמת המשימה' }
    : { unit: 'RECOVERY AFTER BATTLE // BUNKER', down: 'UNIT DOWN', sub: 'הגוף הושמד. הקופסה השחורה מוכנה להעלאה.',
        from: 'מסר ממקור לא ידוע', report: 'דווח לאופרייטור בהשלמת המשימה' };
  var TYPES = {
    Q: { en: 'NEW DIRECTIVE', he: 'קווסט חדש', color: '#a5410e' },
    I: { en: 'DATA FRAGMENT', he: 'פריט מידע', color: '#3d5f6a' },
    C: { en: 'SYSTEM ANOMALY', he: 'השלכה', color: '#6a4a2a' }
  };

  // ── utils ──
  function g(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  function s(k, v) { try { LS.setItem(k, v); } catch (e) {} }
  function d(k) { try { LS.removeItem(k); } catch (e) {} }
  function J(k, def) { try { return JSON.parse(g(k) || 'null') || def; } catch (e) { return def; } }
  function P(k, v) { s(k, JSON.stringify(v)); }
  function $(id) { return document.getElementById(id); }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function vibe(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  // ── Firebase REST (same anonymous identity as the box games) ──
  function http(method, url, body, ctype, cb, timeout) {
    var r = new XMLHttpRequest();
    r.open(method, url, true); r.timeout = timeout || 10000;
    if (body != null) r.setRequestHeader('Content-Type', ctype || 'application/json');
    r.onload = function () { var x = null; try { x = JSON.parse(r.responseText); } catch (e) {} cb(r.status, x); };
    r.onerror = r.ontimeout = function () { cb(0, null); };
    r.send(body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body)));
  }
  var auth = { uid: g('htb_uid'), refresh: g('htb_refresh'), token: null, exp: 0 }, waiting = null;
  function setAuth(uid, refresh, token, exp) {
    auth.uid = uid; auth.refresh = refresh; auth.token = token;
    auth.exp = Date.now() + (parseInt(exp, 10) || 3600) * 1000 - 60000;
    s('htb_uid', uid); s('htb_refresh', refresh);
  }
  function getToken(cb) {
    if (auth.token && Date.now() < auth.exp) return cb(auth.token);
    if (waiting) { waiting.push(cb); return; }
    waiting = [cb];
    function done(t) { var w = waiting; waiting = null; for (var i = 0; i < w.length; i++) w[i](t); }
    if (auth.refresh) {
      http('POST', 'https://securetoken.googleapis.com/v1/token?key=' + FB_API_KEY,
        'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refresh), 'application/x-www-form-urlencoded',
        function (st, x) {
          if (st === 200 && x && x.id_token) { setAuth(x.user_id, x.refresh_token, x.id_token, x.expires_in); done(auth.token); }
          else if (st === 0) done(null);
          else { auth.refresh = null; d('htb_refresh'); waiting = null; getToken(cb); }
        });
      return;
    }
    http('POST', 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + FB_API_KEY, { returnSecureToken: true }, null,
      function (st, x) { if (st === 200 && x && x.idToken) { setAuth(x.localId, x.refreshToken, x.idToken, x.expiresIn); done(auth.token); } else done(null); });
  }
  function db(method, path, data, cb) {
    if (navigator.onLine === false) { if (cb) cb(0); return; }
    getToken(function (tok) {
      if (!tok) { if (cb) cb(0); return; }
      http(method, FB_URL + '/' + path + '.json?auth=' + tok, data, null, function (st, x) { if (cb) cb(st, x); });
    });
  }

  // ── offline queue → deathLog/{id} ──
  var flushing = false;
  function flush() {
    var pend = J('dth_pending', {}), ids = Object.keys(pend);
    if (!ids.length || flushing || navigator.onLine === false) { status(); return; }
    flushing = true;
    getToken(function (tok) {
      if (!tok) { flushing = false; status(); return; }
      var left = ids.length;
      ids.forEach(function (id) {
        var rec = pend[id]; rec.uid = auth.uid;
        db('PUT', 'deathLog/' + id, rec, function (st) {
          if (st === 200) {
            var p = J('dth_pending', {}); delete p[id]; P('dth_pending', p);
            if (!rec.test) {
              db('PATCH', 'players/' + auth.uid, { name: rec.name, deaths: rec.n, lastDeath: rec.ts, lastSeen: Date.now() });
              db('PUT', 'deadNames/' + auth.uid, { name: rec.name, side: rec.side, ts: rec.ts });
            }
          }
          if (--left === 0) { flushing = false; status(); }
        });
      });
    });
  }
  var burst = [];
  function retryBurst() {
    for (var i = 0; i < burst.length; i++) clearTimeout(burst[i]);
    burst = [];
    var ds = [0, 1500, 4000, 8000, 15000, 25000, 40000];
    for (var j = 0; j < ds.length; j++) burst.push(setTimeout(flush, ds[j]));
  }

  // ── the draw ──
  function chanceFor(n) { var c = CFG.chance; return c[Math.min(n, c.length - 1)] || 0; }
  function pickType(avail) {
    var tot = 0, k, r;
    for (k in avail) if (avail[k]) tot += CFG.weights[k] || 0;
    if (!tot) return null;
    r = Math.random() * tot;
    for (k in avail) if (avail[k]) { r -= CFG.weights[k] || 0; if (r < 0) return k; }
    return null;
  }
  function roll(n) {
    if (Math.random() >= chanceFor(n)) return null;
    var POOL = pool(), seen = J('dth_seen', {}), avail = { Q: [], I: [], C: [] };
    for (var i = 0; i < POOL.length; i++) if (!seen[POOL[i].id] && avail[POOL[i].type]) avail[POOL[i].type].push(POOL[i]);
    var has = { Q: avail.Q.length > 0, I: avail.I.length > 0, C: avail.C.length > 0 };
    var t = pickType(has); if (!t) return null;
    var list = avail[t], it = list[Math.floor(Math.random() * list.length)];
    seen[it.id] = 1; P('dth_seen', seen);
    return it;
  }
  function rollTest() {
    var POOL = pool(), has = { Q: false, I: false, C: false }, by = { Q: [], I: [], C: [] };
    for (var i = 0; i < POOL.length; i++) if (by[POOL[i].type]) { by[POOL[i].type].push(POOL[i]); has[POOL[i].type] = true; }
    var t = pickType(has); if (!t) return null;
    return by[t][Math.floor(Math.random() * by[t].length)];
  }
  function code() {
    var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', c = '';
    for (var i = 0; i < 4; i++) c += a.charAt(Math.floor(Math.random() * a.length));
    return (SIDE === 'machine' ? 'M-' : 'A-') + c;
  }

  // ── UI ──
  var css = '' +
    '#dG,#dO{position:fixed;left:0;top:0;width:100%;height:100%;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;font-family:STM,monospace;color:#dad4bb;text-align:center;}' +
    '#dG{background:#0b0a08;}' +
    '#dG .eye{font-size:10px;letter-spacing:5px;color:#6a6458;margin-bottom:14px;}' +
    '#dG h1{font-family:Raj,sans-serif;font-weight:700;font-size:44px;letter-spacing:8px;color:#c43000;line-height:1;}' +
    '#dG .dSub{font-family:Heb,sans-serif;direction:rtl;font-size:16px;color:#c8c2b5;margin:14px 0 6px;line-height:1.6;max-width:320px;}' +
    '#dG .cnt{font-size:12px;letter-spacing:3px;color:#8a8478;margin:6px 0 22px;}' +
    '#dG input{background:rgba(218,212,187,.07);border:1px solid rgba(218,212,187,.25);color:#dad4bb;font-family:inherit;font-size:15px;letter-spacing:2px;padding:9px 12px;width:200px;text-align:center;outline:none;margin-bottom:16px;}' +
    '.dBtn{background:#dad4bb;color:#0e0d0b;border:none;padding:13px 34px;font-family:STM,monospace;font-size:13px;letter-spacing:4px;cursor:pointer;clip-path:polygon(9px 0,100% 0,calc(100% - 9px) 100%,0 100%);}' +
    '.dBtn.ghost{background:none;color:#dad4bb;border:1px solid rgba(218,212,187,.35);clip-path:none;margin-top:12px;padding:9px 20px;font-size:11px;}' +
    '#dG .note{font-family:Heb,sans-serif;direction:rtl;font-size:13px;color:#a89060;margin:0 0 16px;max-width:300px;line-height:1.6;}' +
    '#dSkip{position:fixed;right:14px;bottom:70px;z-index:40;background:rgba(11,10,8,.7);color:#dad4bb;border:1px solid rgba(218,212,187,.4);font-family:STM,monospace;font-size:11px;letter-spacing:3px;padding:8px 14px;display:none;}' +
    '#dO{background:rgba(8,7,6,.72);display:none;}' +
    '#dO .card{width:min(360px,100%);background:rgba(218,212,187,.96);color:#3d382c;box-shadow:5px 5px 0 rgba(0,0,0,.45);text-align:right;direction:rtl;animation:dIn .45s cubic-bezier(.23,1,.32,1);}' +
    '@keyframes dIn{from{opacity:0;transform:translateY(14px) scale(.97);}to{opacity:1;transform:none;}}' +
    '#dO .hd{background:#4a4535;color:#dad4bb;padding:6px 12px;font-size:11px;letter-spacing:3px;display:flex;justify-content:space-between;direction:ltr;}' +
    '#dO .ty{padding:14px 16px 0;font-size:11px;letter-spacing:3px;direction:ltr;text-align:left;}' +
    '#dO .tt{font-family:Heb,sans-serif;font-weight:700;font-size:23px;padding:4px 16px 0;}' +
    '#dO .tx{font-family:Heb,sans-serif;font-size:16px;line-height:1.7;padding:8px 16px 14px;}' +
    '#dO .cd{margin:0 16px;border-top:1px dashed rgba(61,56,44,.35);padding:10px 0;display:flex;justify-content:space-between;align-items:center;direction:ltr;}' +
    '#dO .cd b{font-size:22px;letter-spacing:4px;}' +
    '#dO .cd span{font-size:10px;letter-spacing:2px;color:#6e6860;}' +
    '#dO .rp{font-family:Heb,sans-serif;font-size:14px;font-weight:700;line-height:1.6;margin:0 16px 14px;padding:10px 0 0;border-top:1px dashed rgba(61,56,44,.35);color:#a5410e;}' +
    '#dO .rp.ok{color:#3f6a35;} #dO .rp.wait{color:#8a6a2a;}' +
    '#dO .ft{padding:0 16px 16px;text-align:center;direction:ltr;}' +
    '#dO .none{padding:22px 16px 8px;text-align:center;}' +
    '#dO .none b{display:block;font-family:Raj,sans-serif;font-size:26px;letter-spacing:4px;direction:ltr;}' +
    '#dO .none span{font-family:Heb,sans-serif;font-size:15px;display:block;margin-top:8px;}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ── which video: every camp has several scenes. Each phone deals them like a shuffled deck —
  //    the first death is always the original scene; after that all of them before any repeats,
  //    never the same one twice in a row. A repeat looks different: damage/lines follow the death number.
  //    The QR opens death-machine.html / death-android.html, which forwards to the dealt scene.
  var SCENES = {
    machine: ['death-machine.html', 'death-scene-m-network.html', 'death-scene-m-village.html', 'death-scene-m-theater.html', 'death-scene-m-market.html'],
    android: ['death-android.html', 'death-scene-a-drop.html', 'death-scene-a-debrief.html', 'death-scene-a-archive.html', 'death-scene-a-sim.html']
  };
  function here() { var m = /([^\/?#]+\.html)/.exec(location.pathname); return m ? m[1] : SCENES[SIDE][0]; }
  function nextScene() {
    var list = SCENES[SIDE], bag = J('dth_bag_' + SIDE, []), last = g('dth_scene_' + SIDE), ok = [], i;
    for (i = 0; i < bag.length; i++) if (list.indexOf(bag[i]) >= 0) ok.push(bag[i]);
    // first death: everyone gets the original scene, then the other four shuffled
    if (!testKey0 && !parseInt(g('dth_count') || '0', 10) && !g('dth_scene_' + SIDE) && ok[0] !== list[0]) {
      ok = list.slice(1);
      for (i = ok.length - 1; i > 0; i--) { var j0 = Math.floor(Math.random() * (i + 1)), q0 = ok[i]; ok[i] = ok[j0]; ok[j0] = q0; }
      ok.unshift(list[0]);
    }
    if (!ok.length) {
      ok = list.slice();
      for (i = ok.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), q = ok[i]; ok[i] = ok[j]; ok[j] = q; }
      if (ok.length > 1 && ok[0] === last) { q = ok[0]; ok[0] = ok[ok.length - 1]; ok[ok.length - 1] = q; }
    }
    P('dth_bag_' + SIDE, ok);
    return ok[0];
  }
  function useScene(sc) {
    var bag = J('dth_bag_' + SIDE, []), i = bag.indexOf(sc);
    if (i >= 0) bag.splice(i, 1);
    P('dth_bag_' + SIDE, bag); s('dth_scene_' + SIDE, sc);
  }
  (function route() {
    if (/[?&]stay=1/.test(location.search)) return;
    var last = parseInt(g('dth_last') || '0', 10), lo = J('dth_last_out', null);
    var replay = !testKey0 && last && Date.now() - last < CFG.cooldownMin * 60000 && lo;
    var want = replay && lo.scene ? lo.scene : nextScene();
    if (want && want !== here() && SCENES[SIDE].indexOf(want) >= 0) { ROUTED = true; location.replace(want + location.search); }
  })();
  if (ROUTED) return;

  var gate = document.createElement('div'); gate.id = 'dG'; document.body.appendChild(gate);
  var out = document.createElement('div'); out.id = 'dO'; document.body.appendChild(out);
  var skip = document.createElement('button'); skip.id = 'dSkip'; skip.textContent = 'SKIP ▸'; document.body.appendChild(skip);

  var current = null, audio = null, player = window.__player;
  // ── GM test mode: death-*.html?test=KEY — the key is checked against Firebase (testKeys/KEY) ──
  var TEST = false, testKey = (/[?&]test=([A-Za-z0-9]+)/.exec(location.search) || [])[1] || null;

  function minutesAgo(ts) { return Math.max(0, Math.round((Date.now() - ts) / 60000)); }

  function showGate() {
    var n = parseInt(g('dth_count') || '0', 10), last = parseInt(g('dth_last') || '0', 10);
    // a rescan inside the cooldown isn't a new death — the player isn't told, it just replays the last result
    var fresh = !(last && Date.now() - last < CFG.cooldownMin * 60000 && J('dth_last_out', null));
    var name = g('htb_name') || '';
    var h = '<div class="eye">' + esc(TXT.unit) + '</div><h1>' + TXT.down + '</h1>' +
      '<div class="dSub">' + esc(TXT.sub) + '</div>' +
      '<div class="cnt">' + (n ? 'DEATHS SO FAR: ' + n : 'FIRST DEATH') + '</div>';
    if (!name) h += '<input id="dName" maxlength="20" placeholder="שם / מספר יחידה" autocomplete="off"/>';
    if (testKey) h += '<div class="note" id="dTest">🧪 בודק קישור בדיקה...</div>';
    h += '<button class="dBtn" id="dGo">TAP TO REBOOT</button>';
    gate.innerHTML = h; gate.style.display = 'flex';
    $('dGo').onclick = function () { start(TEST || fresh); };
    if (testKey) checkTest();
  }
  function checkTest() {
    http('GET', FB_URL + '/testKeys/' + testKey + '.json', null, null, function (st, x) {
      var el = $('dTest'); if (!el) return;
      if (st === 200 && x === true) {
        TEST = true;
        el.innerHTML = '🧪 <b>מצב בדיקה</b> — תמיד יוצאת תוצאה, לא נספר כמוות, ומסומן בלוח כבדיקה.';
        el.style.color = '#9fd6cf';
      } else el.innerHTML = st === 0 ? '🧪 אין קליטה — מצב בדיקה צריך אינטרנט' : '🧪 קישור הבדיקה לא תקין';
    }, 8000);
  }

  function start(fresh) {
    var ni = $('dName');
    if (ni) {
      var nm = ni.value.replace(/^\s+|\s+$/g, '').slice(0, 20);
      if (!nm) { ni.style.borderColor = '#c43000'; ni.focus(); return; }
      s('htb_name', nm);
    }
    var name = g('htb_name') || '?';
    if (fresh) {
      var n = parseInt(g('dth_count') || '0', 10) + 1, now = Date.now();
      var it;
      if (TEST) { n = 0; it = rollTest(); }
      else { s('dth_count', String(n)); s('dth_last', String(now)); it = roll(n); }
      var rec = {
        name: name, side: SIDE, n: n, ts: now,
        type: it ? it.type : null, itemId: it ? it.id : null, title: it ? it.title : null, text: it ? it.text : null,
        code: it ? code() : null
      };
      var id = now.toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      rec.id = id;
      rec.scene = here(); useScene(rec.scene);
      if (TEST) rec.test = true;
      var pend = J('dth_pending', {}); pend[id] = rec; P('dth_pending', pend);   // queue first: never lost
      if (!TEST) P('dth_last_out', rec);
      current = rec;
      retryBurst();
    } else current = J('dth_last_out', null);

    gate.style.display = 'none';
    // sound: started inside the tap so phones allow it
    try {
      audio = new Audio('sfx/death-' + (window.DEATH_SCENE || SIDE) + '.mp3');
      audio.preload = 'auto';
      var pp = audio.play(); if (pp && pp['catch']) pp['catch'](function () {});
    } catch (e) { audio = null; }
    // every death looks different: damage / memories / lines follow the death number
    if (window.__setVariant && current) {
      var vn = current.test ? 1 + Math.floor(Math.random() * 5) : (current.n || 1);
      window.__setVariant({ n: vn, seed: (current.ts || Date.now()) % 233280, donors: donors() });
    }
    player.onEnd = function () { showOutcome(current); };
    player.play(audio ? function () { return audio.currentTime || 0; } : null);
    var canSkip = TEST;   // the video is the respawn timer — players can't skip it
    if (canSkip) setTimeout(function () { if (out.style.display !== 'flex') skip.style.display = 'block'; }, CFG.skipAfterSec * 1000);
  }
  skip.onclick = function () {
    skip.style.display = 'none';
    player.stop(); if (audio) try { audio.pause(); } catch (e) {}
    player.seek(1e3);
    showOutcome(current);
  };

  function status() {}

  function showOutcome(rec) {
    skip.style.display = 'none';
    if (!rec) return;
    var h = '<div class="card"><div class="hd" style="direction:rtl;font-family:Heb,sans-serif;letter-spacing:1px;font-size:13px"><span>' + (rec.test ? '🧪 בדיקה · ' : '') + esc(TXT.from) + '</span><span style="font-family:STM,monospace;letter-spacing:2px;font-size:11px">' + esc(rec.name) + '</span></div>';
    if (rec.type) {
      var T = TYPES[rec.type];
      h += '<div class="ty" style="color:' + T.color + '">■ ' + T.en + ' · <span style="font-family:Heb,sans-serif">' + T.he + '</span></div>' +
        '<div class="tt">' + esc(rec.title) + '</div>' +
        '<div class="tx">' + esc(rec.text) + '</div>' +
        (rec.type === 'Q' ? '<div class="rp">' + esc(TXT.report) + '</div>' : '');
    } else {
      h += '<div class="none"><b>NO ANOMALIES</b><span>המערכת תקינה. חזור/י לשדה.</span></div>';
    }
    h += '<div class="ft"><button class="dBtn" id="dBack">חזרה לשדה</button></div></div>';
    out.innerHTML = h; out.style.display = 'flex';
    vibe(rec.type ? [60, 40, 120] : [40]);
    status();
    $('dBack').onclick = function () {
      out.innerHTML = '<div class="card"><div class="none"><b>READY FOR COMBAT</b><span>אפשר לסגור את הדף.</span></div>' +
        '<div class="ft"><button class="dBtn ghost" id="dAgain">הצג שוב</button></div></div>';
      $('dAgain').onclick = function () { showOutcome(rec); };
    };
  }

  // ── boot ──
  if ('serviceWorker' in navigator && location.protocol !== 'file:') { try { navigator.serviceWorker.register('sw.js')['catch'](function () {}); } catch (e) {} }
  window.addEventListener('online', retryBurst);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) retryBurst(); });
  setInterval(flush, 6000);
  showGate();
  pullPool();
  flush();
})();
