/* The made-up airport behind the pictures: a morning for the front page's moving scene, and a whole day at 22 gates that is
   really worked out here (clashes counted, gates found, a storm, 100 days flown). No real airline, flight or airport. */
(function (root) {
  'use strict';
  var AIR = { NX: ['Northline', '#3D7DF5'], SL: ['Solano Air', '#F2713C'], PB: ['Palisade', '#8F6BF2'], RW: ['Redwood Regional', '#1FA98A'] };
  var hm = function (m) { m = Math.round(m); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  var rng = function (s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

  // ---------------------------------------------------------------- the morning (minutes after midnight)
  var ROWS = [{ g: 'A1', own: 'NX', k: 1 }, { g: 'A2', own: 'NX', k: 1 }, { g: 'A3', own: 'NX', k: 1 }, { g: 'A4', own: 'NX', k: 3 }, { g: 'A5', own: '', k: 1 }, { g: 'A6', own: '', k: 1 },
    { g: 'A7', own: 'SL', k: 1 }, { g: 'A8', own: 'SL', k: 1 }, { g: 'A9', own: '', k: 3 }, { g: 'A10', own: 'RW', k: 0 }, { g: 'R1', own: '', k: 3, spot: 1 }, { g: 'R2', own: '', k: 3, spot: 1 }];
  var M = [   // gate, then [flight, to, plane, size, in, out]
    ['A1', ['NX 101', 'ORD', '737-800', 1, 350, 430], ['NX 214', 'DEN', '737-800', 1, 460, 522], ['NX 640', 'SEA', 'A320', 1, 552, 604], ['NX 118', 'PHX', 'A321', 1, 632, 698], ['NX 702', 'BOS', 'A321', 1, 724, 792]],
    ['A2', ['NX 331', 'ATL', 'A321', 1, 384, 446], ['NX 452', 'MSP', '737-800', 1, 480, 541], ['NX 87', 'IAH', '737-800', 1, 582, 648], ['NX 366', 'EWR', 'A321', 1, 682, 745]],
    ['A3', ['NX 905', 'SFO', 'A320', 1, 362, 421], ['NX 276', 'DTW', '737-800', 1, 437, 496], ['NX 560', 'CLT', 'A320', 1, 524, 584], ['NX 735', 'SLC', 'A320', 1, 606, 662], ['NX 148', 'MIA', 'A321', 1, 700, 765]],
    ['A4', ['NX 8', 'LHR', '787-9', 3, 420, 752]],
    ['A5', ['PB 101', 'YUL', 'A220-300', 1, 372, 436], ['SL 610', 'AUS', 'A320', 1, 622, 681], ['PB 218', 'YYZ', 'A220-300', 1, 712, 774]],
    ['A6', ['PB 145', 'YVR', 'A220-300', 1, 392, 455], ['PB 62', 'YOW', 'A220-300', 1, 566, 628], ['SL 388', 'DAL', 'A320', 1, 660, 722]],
    ['A7', ['SL 502', 'LAS', 'A320', 1, 402, 456], ['SL 519', 'OAK', 'A320', 1, 478, 536], ['SL 761', 'PDX', 'A320', 1, 556, 590], ['SL 790', 'SJC', 'A320', 1, 676, 738]],
    ['A8', ['SL 733', 'BUR', 'A320', 1, 371, 426], ['SL 540', 'SMF', 'A320', 1, 452, 517], ['SL 655', 'SAN', 'A321', 1, 547, 612], ['SL 677', 'ONT', 'A320', 1, 630, 689], ['SL 704', 'RNO', 'A320', 1, 718, 778]],
    ['A9', ['PB 12', 'FRA', 'A330-300', 3, 426, 534]],
    ['A10', ['RW 4405', 'FAT', 'E175', 0, 376, 412], ['RW 4432', 'RNO', 'E175', 0, 444, 480], ['RW 4458', 'SBA', 'E175', 0, 494, 529], ['RW 4471', 'MRY', 'E175', 0, 558, 593], ['RW 4490', 'EUG', 'E175', 0, 629, 664], ['RW 4502', 'BOI', 'E175', 0, 684, 720], ['RW 4519', 'MFR', 'E175', 0, 744, 780]],
    ['R2', ['PB 90', 'CDG', '787-8', 3, 604, 722]],
    ['', ['NX 44', 'HND', 'A350-900', 3, 540, 664]]];
  var FL = [];
  M.forEach(function (r) { r.slice(1).forEach(function (f) { FL.push({ n: f[0], al: f[0].slice(0, 2), to: f[1], ty: f[2], k: f[3], segs: [{ g: r[0], a: f[4], d: f[5] }] }); }); });
  // and later planes, so the timeline never runs dry: the same pattern at every gate until 18:40
  (function () {
    var last = {}, r = rng(4242), to = ['ORD', 'DEN', 'PHX', 'BOS', 'IAH', 'LAX', 'SEA', 'MCO', 'DFW', 'BNA'], n = { NX: 1200, SL: 1500, PB: 300, RW: 4600 };
    FL.forEach(function (f) { var s = f.segs[0]; last[s.g] = Math.max(last[s.g] || 0, s.d); });
    ROWS.forEach(function (R) {
      if (R.spot) return; var t = (R.g === 'A9' ? 722 : last[R.g] || 540) + 26 + r() * 20, sh = ['PB', 'SL', 'NX'], i = 0;
      while (t < 1110) { var al = R.g === 'A9' ? 'PB' : R.own || sh[i++ % 3], len = R.k === 3 ? 120 + r() * 60 : R.k === 0 ? 36 : 55 + r() * 14; n[al] += 7;
        FL.push({ n: al + ' ' + n[al], al: al, to: to[Math.floor(r() * 10)], ty: R.k === 3 ? '787-9' : R.k === 0 ? 'E175' : al === 'PB' ? 'A220-300' : 'A320', k: R.k, segs: [{ g: R.g, a: Math.round(t), d: Math.round(t + len) }] }); t += len + 22 + r() * 24; }
    });
  })();
  var by = {}; FL.forEach(function (f, i) { f.id = i; by[f.n] = f; });
  // what happens that morning: seen at t, put right at fix. set = the flight's stays from then on
  var EV = [
    { t: 430, fix: 441, kind: 'late', now: { 'SL 502': [{ g: 'A7', a: 402, d: 508 }] }, bad: ['SL 519'], set: { 'SL 519': [{ g: 'A6', a: 478, d: 536 }] },
      ask: 'SL 502 leaves 52 min late', body: 'It is still on A7 when SL 519 needs it.', done: 'SL 519 moved to A6', why: 'A shared gate, free from 07:35. One plane moved.' },
    { t: 484, fix: 494, kind: 'closed', close: { g: 'A3', a: 500, b: 675, why: 'jet bridge out' }, bad: ['NX 560', 'NX 735'], set: { 'NX 560': [{ g: 'A5', a: 524, d: 584 }], 'NX 735': [{ g: 'A7', a: 606, d: 662 }] },
      ask: 'Gate A3 closed until 11:15', body: 'The jet bridge is out. Two planes were due there.', done: 'NX 560 to A5, NX 735 to A7', why: 'Both free for the whole stay.' },
    { t: 512, fix: 516, kind: 'tow', bad: ['NX 44'], set: { 'NX 8': [{ g: 'A4', a: 420, d: 518 }, { g: 'R1', a: 530, d: 674, tow: 1 }, { g: 'A4', a: 686, d: 752, tow: 1 }], 'NX 44': [{ g: 'A4', a: 540, d: 664 }] },
      ask: 'NX 44 has no gate', body: 'An A350 lands at 08:54. NX 8 is parked on A4 until 12:32.', done: 'NX 8 towed to R1, back at 11:26', why: 'NX 44 gets A4 while NX 8 waits.' },
    { t: 574, fix: 583, kind: 'ask', bad: [], set: { 'PB 90': [{ g: 'A9', a: 604, d: 722 }] },
      ask: 'Palisade asks for A9', body: 'PB 90 is planned on remote spot R2. “Passengers with short connections.”', done: 'Approved: PB 90 to A9', why: 'Palisade sees the answer at once.' },
    { t: 640, fix: 640, kind: 'open', bad: [], set: {}, unclose: 'A3', done: 'Gate A3 is open again', why: 'Reopened 35 min early by Maintenance.' }];
  // every flight's stays, the closures and the clashes at minute t
  function at(t) {
    var segs = FL.map(function (f) { return f.segs; }), old = {}, bad = {}, closed = [];
    EV.forEach(function (e) {
      if (t < e.t) return;
      if (e.now) Object.keys(e.now).forEach(function (n) { var f = by[n]; old[f.id] = { s: segs[f.id], t: e.t }; segs[f.id] = e.now[n]; });
      if (e.close) closed.push(Object.assign({}, e.close, { from: e.t }));
      if (e.unclose) closed.forEach(function (c) { if (c.g === e.unclose) c.b = Math.min(c.b, e.t); });
      if (t < e.fix) e.bad.forEach(function (n) { bad[by[n].id] = 1; });
      else Object.keys(e.set).forEach(function (n) { var f = by[n]; old[f.id] = { s: segs[f.id], t: e.fix }; segs[f.id] = e.set[n]; });
    });
    return { segs: segs, old: old, bad: bad, closed: closed };
  }
  // the clashes in a set of stays, for the tests: [flight, flight, gate]
  function clashes(st) {
    var out = [], all = []; st.segs.forEach(function (ss, i) { ss.forEach(function (s) { all.push([i, s]); }); });
    for (var i = 0; i < all.length; i++) for (var j = i + 1; j < all.length; j++) { var a = all[i][1], b = all[j][1]; if (a.g && a.g === b.g && a.a < b.d + 8 && b.a < a.d + 8) out.push([FL[all[i][0]].n, FL[all[j][0]].n, a.g]); }
    st.closed.forEach(function (c) { all.forEach(function (x) { if (x[1].g === c.g && x[1].a < c.b && x[1].d > c.a) out.push([FL[x[0]].n, 'closed', c.g]); }); });
    return out;
  }

  // ---------------------------------------------------------------- a whole day at 22 gates and 6 remote spots
  var G22 = [], own = ['NX', 'NX', 'NX', 'NX', 'NX', 'NX', 'NX', '', '', '', '', 'SL', 'SL', 'SL', 'SL', 'SL', 'PB', 'PB', 'PB', 'RW', 'RW', 'RW'];
  own.forEach(function (o, i) { G22.push({ g: 'B' + (i + 1), own: o, k: [3, 4, 9, 16].indexOf(i) >= 0 ? 3 : o === 'RW' ? 0 : 1, i: i }); });
  ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].forEach(function (g, i) { G22.push({ g: g, own: '', k: 3, spot: 1, i: 22 + i }); });
  var byG = {}; G22.forEach(function (x) { byG[x.g] = x; });
  function make() {
    var r = rng(20261223), S = [], n = { NX: 100, SL: 500, PB: 20, RW: 4400 };
    var add = function (G, al, a, d) { n[al] += 1 + Math.floor(r() * 9); S.push({ id: S.length, al: al, n: al + ' ' + n[al], k: G.k === 3 && r() < .3 ? 1 : G.k, a: Math.round(a), d: Math.round(d), g: G.g }); };
    G22.forEach(function (G) {
      if (G.spot) return; var t, sh = ['NX', 'SL', 'PB', 'SL'], j = G.i, al = function () { return G.own || sh[j++ % 4]; };
      if (r() < .72) { t = 330 + r() * 110; add(G, al(), 0, t); } else t = 330 + r() * 60;     // here since last night
      for (;;) {
        var gap = 24 + r() * (G.own ? 38 : 74); if (t > 720 && t < 800) gap += r() * 60; t += gap;
        var len = G.k === 3 ? 95 + r() * 95 : G.k === 0 ? 32 + r() * 12 : 48 + r() * 34; if (t + len > 1330) break; add(G, al(), t, t + len); t += len;
      }
      if (t < 1390 && r() < .8) add(G, al(), Math.max(t, 1290 + r() * 60), 1440);
    });
    return S;
  }
  var over = function (a, b, buf) { return a.a < b.d + buf && b.a < a.d + buf; };
  // the planes with a problem: no gate, or on a gate another plane has first
  function problems(S) {
    var out = {};
    S.forEach(function (s) { if (!s.g) { out[s.id] = 'none'; return; } if (s.k > byG[s.g].k) out[s.id] = 'big'; S.forEach(function (o) { if (o.id !== s.id && o.g === s.g && over(s, o, 0) && (o.a < s.a || (o.a === s.a && o.id < s.id))) out[s.id] = 'busy'; }); });
    return out;
  }
  // the schedule as it was loaded: last week's gates, which no longer fit
  function asLoaded(S) {
    var r = rng(77), T = S.map(function (s) { return Object.assign({}, s); }), day = T.filter(function (s) { return s.a > 0 && s.d < 1440; });
    for (var i = 0; i < 13; i++) day[Math.floor(r() * day.length)].g = '';
    for (i = 0; i < 24; i++) { var s = day[Math.floor(r() * day.length)]; if (!s.g) continue; var same = G22.filter(function (G) { return !G.spot && G.k >= s.k && (G.own === s.al || !G.own) && G.g !== s.g; }); s.g = same[Math.floor(r() * same.length)].g; }
    return T;
  }
  // a gate for every plane that has a problem; the others stay where they are. loose = any airline's gate and the spots too
  function workOut(S0, opt) {
    opt = opt || {}; var buf = opt.buf == null ? 12 : opt.buf, r = rng(5), best = null;
    for (var t = 0; t < (opt.tries || 260); t++) {
      var S = S0.map(function (s) { return Object.assign({}, s); }), bad = problems(S), q = S.filter(function (s) { return bad[s.id] && !(opt.now && s.a <= opt.now); }), miss = 0, cost = 0;
      q.forEach(function (s) { s.g = ''; s.key = -s.k * 300 - (s.d - s.a) + r() * 260 * (t ? 1 : 0); }); q.sort(function (a, b) { return a.key - b.key; });
      q.forEach(function (s) {
        var pick = null, low = 1e9;
        G22.forEach(function (G) {
          if (G.k < s.k || (G.spot && !opt.loose) || (!opt.loose && G.own && G.own !== s.al)) return;
          if (S.some(function (o) { return o.g === G.g && over(s, o, buf); })) return;
          var c = (G.spot ? 60 : G.own === s.al ? 0 : G.own ? 30 : 8) + (G.k - s.k) * 6 + r() * 5; if (c < low) { low = c; pick = G; }
        });
        if (pick) { s.g = pick.g; cost += low; } else { miss++; cost += 1000; }
      });
      if (!best || cost < best.cost) best = { cost: cost, S: S, miss: miss };
      if (!miss && t > 40) break;
    }
    best.moved = best.S.filter(function (s, i) { return s.g !== S0[i].g && s.g; }).length; return best;
  }
  var LOADED = asLoaded(make()), SOLVED = workOut(LOADED);
  // a storm over the field from 14:00: arrivals 25 to 120 min later, each leaving as much later as it came
  function storm(S) {
    var r = rng(31); return S.map(function (s) { var x = Object.assign({}, s), m = 0; if (s.a >= 820 && s.a <= 1080) m = Math.round(25 + r() * 95); else if (s.a > 1080 && s.a < 1200) m = Math.round(r() * 40); if (m) { x.a += m; x.d = s.d >= 1440 ? 1440 : Math.min(1440, x.d + m); x.late = m; } return x; });
  }
  var WET = storm(SOLVED.S), DRY = workOut(WET, { loose: true, now: 830, buf: 8 });
  // the same day flown 100 times with everyday delays: how many planes wait for their gate, and at which gates
  function fly(S, n) {
    var r = rng(9), wait = [], gate = {}, g = {}; S.forEach(function (s) { (g[s.g] = g[s.g] || []).push(s); });
    Object.keys(g).forEach(function (k) { g[k].sort(function (a, b) { return a.a - b.a; }); gate[k] = 0; });
    for (var i = 0; i < n; i++) {
      var w = 0, mood = .55 + r() * r() * 1.9;
      Object.keys(g).forEach(function (k) { var free = -99, hit = 0; g[k].forEach(function (s) {
        var lateIn = s.a ? (r() < .24 * mood ? 12 + -Math.log(1 - r()) * 26 * mood : -8 + r() * 14) : 0, a = Math.max(0, s.a + lateIn), stop = Math.max(a, free);
        if (free - a > 10) { w++; hit = 1; } free = Math.max(s.d + r() * 8, stop + (s.k === 3 ? 70 : 36)); }); gate[k] += hit; });
      wait.push(w);
    }
    return { wait: wait, gate: gate };
  }
  // the day with the handle at `v` (0 to 1) of t0..t1: the planes it has passed are at their new gates, the rest as loaded
  function sorted(v, t0, t1) { var T = t0 + v * (t1 - t0); return LOADED.map(function (s, i) { return v > 0 && Math.max(t0, s.a) <= T ? SOLVED.S[i] : s; }); }
  var api = { AIR: AIR, hm: hm, ROWS: ROWS, FL: FL, EV: EV, at: at, clashes: clashes, G22: G22, byG: byG, problems: problems, LOADED: LOADED, SOLVED: SOLVED, sorted: sorted, WET: WET, DRY: DRY, fly: fly, FROM: 416, TO: 668 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GDDAY = api;
})(typeof window !== 'undefined' ? window : globalThis);
