/* The front page's moving scene: a concourse from above, each gate in line with its own row of the gate timeline.
   A bar reaches the yellow line, its plane parks; the bar runs out, the plane pushes back. All of it from day.js. */
(function () {
  'use strict';
  var box = document.getElementById('live'), D = window.GDDAY; if (!box || !D) return;
  var cv = box.querySelector('canvas'), cx = cv.getContext('2d'), feed = box.querySelector('.feed ol'), tip = box.querySelector('.tip'), play = box.querySelector('[data-play]'), slide = box.querySelector('input'), clock = box.querySelector('.clock');
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches, hm = D.hm, SPEED = 2.4, T = D.FROM + 9, run = !still, seen = true, last = 0, W, H, dpr, L = {}, hits = [], hot = null, F = 'Archivo,system-ui,sans-serif';
  var ease = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, mix = function (a, b, x) { return a + (b - a) * x; };
  var P = function (d) { return new Path2D(d); };
  // a plane one unit long, nose to the right
  var BODY = P('M.5 0C.48-.036.42-.052.35-.052L-.28-.052C-.4-.046-.47-.02-.5-.006L-.5.006C-.47.02-.4.046-.28.052L.35.052C.42.052.48.036.5 0Z'),
    WING = P('M.15-.04L-.075-.45L-.125-.47L-.15-.465L-.075-.17L-.085-.04ZM.15.04L-.075.45L-.125.47L-.15.465L-.075.17L-.085.04Z'), ENG = P('M.095-.185h-.1a.012.012 0 0 1-.012-.012v-.026a.012.012 0 0 1 .012-.012h.1a.02.025 0 0 1 0 .05ZM.095.185h-.1a.012.012 0 0 0-.012.012v.026a.012.012 0 0 0 .012.012h.1a.02.025 0 0 0 0-.05Z'),
    TAIL = P('M-.36-.03L-.455-.175L-.495-.175L-.465-.015ZM-.36.03L-.455.175L-.495.175L-.465.015Z'), REAR = P('M-.2-.052L-.28-.052C-.4-.046-.47-.02-.5-.006L-.5.006C-.47.02-.4.046-.28.052L-.14.052Z'), FIN = P('M-.3-.006L-.52-.012L-.52.012L-.3.006Z'), GLASS = P('M.425-.032C.45-.024.465-.012.468 0C.465.012.45.024.425.032L.41.024C.422.01.422-.01.41-.024Z');

  function size() {
    var r = cv.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr;
    var small = W < 700; L.small = small; L.top = 30; L.map = small ? 104 : Math.round(Math.min(360, W * .33)); L.term = small ? 40 : 66; L.x0 = L.map + L.term; L.now = L.x0 + (small ? 14 : 58); L.px = (W - L.now) / (small ? 128 : 292);
    var u = D.ROWS.map(function (R) { return R.spot ? 1.3 : R.k === 3 ? 1.62 : R.k === 0 ? .92 : 1; }), sum = u.reduce(function (a, b) { return a + b; }, 0), y = L.top, s = (H - L.top - 6) / sum;
    L.s = s; L.row = {}; D.ROWS.forEach(function (R, i) { var h = u[i] * s; L.row[R.g] = { y: y + h / 2, h: h, top: y }; y += h; if (R.g === 'A10') L.end = y + 2; });
    L.row[''] = { y: L.top - 40, h: s, top: L.top - 40 }; L.lane1 = small ? 14 : L.map * .24; L.lane2 = small ? 34 : L.map * .47;
  }
  var len = function (k) { return (k === 3 ? 1.66 : k === 1 ? 1.03 : .84) * L.s; };
  var bay = function (g, k) { var R = L.row[g]; return { x: L.map - (g[0] === 'R' ? L.s * .5 : L.s * .34) - len(k) / 2, y: R.y }; };
  var bez = function (p, t) { var q = 1 - t; return [q * q * q * p[0][0] + 3 * q * q * t * p[1][0] + 3 * q * t * t * p[2][0] + t * t * t * p[3][0], q * q * q * p[0][1] + 3 * q * q * t * p[1][1] + 3 * q * t * t * p[2][1] + t * t * t * p[3][1]]; };
  // along: [[points of a curve, share of the time, tail first]] at 0..1 -> x, y, heading
  function along(legs, t) {
    var i = 0; while (i < legs.length - 1 && t > legs[i][1]) { t -= legs[i][1]; i++; } var q = Math.max(0, Math.min(1, t / legs[i][1])), p = legs[i][0]; q = legs[i][3] ? 1 - Math.pow(1 - q, 1.7) : q;
    var a = bez(p, q), b = bez(p, Math.min(1, q + .02)), c = bez(p, Math.max(0, q - .02)), h = Math.atan2(b[1] - c[1], b[0] - c[0]); return [a[0], a[1], legs[i][2] ? h + Math.PI : h];
  }
  var line = function (a, b, c, d) { return [[a, b], [mix(a, c, .33), mix(b, d, .33)], [mix(a, c, .67), mix(b, d, .67)], [c, d]]; };
  var IN = 7, OUT = 9;
  function where(seg, k, prev, next, t) {
    var b = bay(seg.g, k), R = L.s * 1.25, l = L.lane2, turn;
    if (t >= seg.a && t < seg.d) return [b.x, b.y, 0, 'at'];
    if (t < seg.a && !prev && t > seg.a - IN) { turn = [[L.lane1, b.y - R], [L.lane1, b.y - R * .1], [L.lane1 + R * .5, b.y], [b.x, b.y]]; return along([[line(L.lane1, -60, L.lane1, b.y - R), .55], [turn, .45, 0, 1]], 1 - (seg.a - t) / IN).concat('in'); }
    if (t >= seg.d) {
      var push = [[b.x, b.y], [l + R * .35, b.y], [l, b.y - R * .1], [l, b.y - R * .95]];
      if (next && t < next.a) { var c = bay(next.g, k), y1 = b.y - R * .95, dn = c.y > y1, S = c.y - (dn ? R : -R); return along([[push, .34, 1], [line(l, y1, l, S), .34], [[[l, S], [l, c.y - (dn ? R * .1 : -R * .1)], [l + R * .4, c.y], [c.x, c.y]], .32, 0, 1]], (t - seg.d) / (next.a - seg.d)).concat('tow'); }
      if (!next && t < seg.d + OUT) return along([[push, .42, 1], [line(l, b.y - R * .95, l, H + 70), .58]], (t - seg.d) / OUT).concat(t < seg.d + OUT * .42 ? 'push' : 'out');
    }
    return null;
  }
  function plane(p, f) {
    var s = len(f.k), c = D.AIR[f.al][1]; cx.save(); cx.translate(p[0] + s * .05, p[1] + s * .07); cx.rotate(p[2]); cx.scale(s, s); cx.fillStyle = 'rgba(2,8,14,.42)'; cx.fill(WING); cx.fill(BODY); cx.fill(TAIL); cx.restore();
    cx.save(); cx.translate(p[0], p[1]); cx.rotate(p[2]); cx.scale(s, s);
    cx.fillStyle = '#6F7F8E'; cx.fill(ENG); cx.fillStyle = '#C6D0D9'; cx.fill(WING); cx.fillStyle = c; cx.fill(TAIL); cx.scale(1, 1.22); cx.fillStyle = '#fff'; cx.fill(BODY); cx.fillStyle = c; cx.fill(REAR); cx.fillStyle = 'rgba(5,14,24,.55)'; cx.fill(FIN); cx.fillStyle = '#1B2C3D'; cx.fill(GLASS);
    if (hot === f.id) { cx.strokeStyle = '#FFC21A'; cx.lineWidth = 2.2 / s; cx.stroke(BODY); cx.stroke(WING); }
    cx.restore();
    if (p[3] !== 'at') { var on = Math.floor(performance.now() / 380) % 3 === 0; cx.fillStyle = on ? '#FF5A4D' : '#7A2520'; cx.beginPath(); cx.arc(p[0], p[1], 2, 0, 7); cx.fill(); }
    if (p[3] === 'push' || p[3] === 'tow') { cx.save(); cx.translate(p[0], p[1]); cx.rotate(p[2]); cx.fillStyle = '#FFC21A'; cx.fillRect(s * .5 + 2, -3.5, 10, 7); cx.fillStyle = '#0A131D'; cx.fillRect(s * .5 + 5, -2.5, 3, 5); cx.restore(); }
  }
  function rr(x, y, w, h, r) { cx.beginPath(); cx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }
  function ground() {
    var day = ease((T - 400) / 190), m = L.map, g = cx.createLinearGradient(0, 0, m, 0); g.addColorStop(0, day > .5 ? '#1A2A39' : '#152331'); g.addColorStop(1, '#263B4E'); cx.fillStyle = g; cx.fillRect(0, 0, m, H);
    cx.strokeStyle = 'rgba(255,255,255,.035)'; cx.lineWidth = 1; cx.beginPath(); for (var x = m; x > 0; x -= 26) { cx.moveTo(x, 0); cx.lineTo(x, H); } for (var y = L.top; y < H; y += 26) { cx.moveTo(0, y); cx.lineTo(m, y); } cx.stroke();
    if (!L.small) { cx.fillStyle = '#12261F'; cx.fillRect(0, 0, L.lane1 - L.s * .95, H); for (y = 14; y < H; y += 46) { cx.fillStyle = '#5B8CFF'; cx.globalAlpha = .9 - day * .4; cx.beginPath(); cx.arc(L.lane1 - L.s * .95 + 4, y, 2, 0, 7); cx.fill(); cx.globalAlpha = 1; } }
    cx.strokeStyle = '#E0AC1B'; cx.globalAlpha = .75; cx.lineWidth = 1.6; [L.lane1, L.lane2].forEach(function (l) { cx.beginPath(); cx.moveTo(l, 0); cx.lineTo(l, H); cx.stroke(); });
    D.ROWS.forEach(function (R) { var b = bay(R.g, R.k), e = b.x + len(R.k) * .34, r = L.s * 1.0; cx.beginPath(); cx.moveTo(L.lane1, b.y - r); cx.quadraticCurveTo(L.lane1, b.y, L.lane1 + r, b.y); cx.lineTo(e, b.y); cx.moveTo(e, b.y - 6); cx.lineTo(e, b.y + 6); cx.stroke(); });
    cx.globalAlpha = 1;
    // floodlight on each stand, fading as the day comes
    D.ROWS.forEach(function (R) { var q = L.row[R.g], X = L.map - 12, f = cx.createRadialGradient(X, q.y, 4, X, q.y, L.s * 1.9); f.addColorStop(0, 'rgba(255,226,160,' + (.11 - day * .06) + ')'); f.addColorStop(1, 'rgba(255,226,160,0)'); cx.fillStyle = f; cx.fillRect(X - L.s * 2, q.y - L.s * 1.9, L.s * 2 + 12, L.s * 3.8); });
  }
  function terminal(here, st) {
    var x = L.map, w = L.term, g = cx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#0C1722'); g.addColorStop(1, '#0F1D2A'); cx.fillStyle = g; cx.fillRect(x, 0, w, H);
    cx.fillStyle = '#D5DEE6'; cx.fillRect(x, 0, w * .2, L.end); cx.fillStyle = '#AAB9C6'; cx.fillRect(x + w * .2, 0, w * .8, L.end); cx.fillStyle = '#8397A8'; cx.fillRect(x + w - 3, 0, 3, L.end); cx.fillStyle = '#FFE9B0'; cx.fillRect(x, 0, 2.5, L.end);
    cx.fillStyle = 'rgba(12,28,42,.16)'; for (var y = 8; y < L.end - 14; y += 22) cx.fillRect(x + w * .82, y, w * .1, 13);
    D.ROWS.forEach(function (R) {
      var q = L.row[R.g], f = here[R.g], b = bay(R.g, f ? f.k : R.k), shut = st.closed.some(function (c) { return c.g === R.g && T >= c.a && T < c.b; });
      if (!R.spot) {      // the jet bridge: out to the door when a plane is in
        var s = len(f ? f.k : R.k), want = f ? f.on : 0, X = mix(x - L.s * .22, b.x + s * .33, want), Y = mix(q.y - L.s * .36, q.y - s * .075, want), ry = q.y - L.s * .4; cx.lineCap = 'round';
        cx.strokeStyle = 'rgba(2,8,14,.4)'; cx.lineWidth = L.s * .16; cx.beginPath(); cx.moveTo(x, ry + 3); cx.lineTo(X + 2, Y + 3); cx.stroke();
        cx.strokeStyle = shut ? '#D8352A' : '#EDF2F6'; cx.lineWidth = L.s * .15; cx.beginPath(); cx.moveTo(x + 1, ry); cx.lineTo(X, Y); cx.stroke(); cx.strokeStyle = 'rgba(12,28,42,.3)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, ry); cx.lineTo(X, Y); cx.stroke();
        cx.fillStyle = shut ? '#A8261D' : '#8DA0B0'; cx.beginPath(); cx.arc(X, Y, L.s * .1, 0, 7); cx.fill(); cx.lineCap = 'butt';
      }
      if (f && f.on > .9) {     // belt loader and carts by the hold
        var z = len(f.k), bx = b.x - z * .24, by = q.y + z * .075; cx.fillStyle = '#FFC21A'; cx.fillRect(bx, by, 5, L.s * .2); cx.fillStyle = '#C9D4DD'; for (var i = 0; i < (L.small ? 1 : 3); i++) cx.fillRect(bx - 1 + i * 9, by + L.s * .24, 7, 5);
      }
      var sel = hot != null && st.segs[hot].some(function (s) { return s.g === R.g; }), pw = L.small ? 32 : 42, ph = 21, px = x + w / 2 - pw / 2 + 1; cx.fillStyle = shut ? '#D8352A' : R.spot ? '#25394B' : '#0A131D'; rr(px, q.y - ph / 2, pw, ph, 4); cx.fill(); if (sel) { cx.strokeStyle = '#0A131D'; cx.lineWidth = 2; cx.stroke(); }
      cx.fillStyle = shut ? '#fff' : R.spot ? '#D5DEE6' : '#FFC21A'; cx.font = '700 14px B612,' + F; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(R.g, px + pw / 2, q.y + 1);
    });
  }
  function bar(f, s, row, a, d, o) {
    var x = L.now + (a - T) * L.px, w = (d - a) * L.px - 2, x1 = Math.max(L.x0, x), w1 = x + w - x1, h = Math.min(L.s * .74, 34); if (w1 < 1 || x > W) return;
    var y = row - h / 2, c = D.AIR[f.al][1], on = T >= a && T < d, big = f.k === 3; if (big) { h = Math.min(L.s * 1.16, 52); y = row - h / 2; }
    cx.save(); cx.beginPath(); cx.rect(L.x0, L.top, W - L.x0, H); cx.clip(); cx.globalAlpha = o.ghost ? .3 : T >= d ? .32 : 1;
    if (o.ghost) { cx.strokeStyle = c; cx.setLineDash([4, 4]); cx.lineWidth = 1.5; rr(x1, y, w1, h, 6); cx.stroke(); cx.restore(); return; }
    cx.fillStyle = c; rr(x1, y, w1, h, 6); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fillRect(x1 + 3, y + 1, Math.max(0, w1 - 6), 1.5);
    if (on) { cx.save(); rr(x1, y, w1, h, 6); cx.clip(); cx.fillStyle = 'rgba(5,14,24,.34)'; cx.fillRect(x1, y, L.now - x1, h); cx.restore(); }
    if (o.bad) { cx.strokeStyle = '#FF5A4D'; cx.lineWidth = 3; rr(x1 - 3, y - 3, w1 + 6, h + 6, 8); cx.stroke(); }
    if (hot === f.id) { cx.strokeStyle = '#fff'; cx.lineWidth = 2; rr(x1 - 1, y - 1, w1 + 2, h + 2, 7); cx.stroke(); }
    var tx = Math.max(x1 + 8, on ? L.now + 9 : x1 + 8), room = x1 + w1 - tx - 6; cx.fillStyle = '#07111C'; cx.textAlign = 'left'; cx.textBaseline = 'middle';
    cx.beginPath(); cx.rect(tx, y, Math.max(0, room), h); cx.clip(); cx.font = '700 ' + (L.small ? 12 : 13) + 'px ' + F; var one = L.small || !big, ty = one ? row + .5 : row - 8; cx.fillText(f.n, tx, ty); var nw = cx.measureText(f.n).width;
    cx.font = '500 ' + (L.small ? 11.5 : 12.5) + 'px ' + F; var say = s.note || (on && !L.small ? f.to + ', out in ' + Math.max(1, Math.round(d - T)) + ' min' : f.to); if (room > nw + 30) cx.fillText(say, tx + nw + 7, ty); if (!one) cx.fillText(f.ty + (s.note ? '' : '  ' + hm(a) + '–' + hm(d)), tx, row + 9);
    cx.restore(); hits.push([x1, y, w1, h, f.id, a, d, s.g]);
  }
  function draw() {
    var st = D.at(T); hits = []; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    var here = {}, pos = []; ground();
    D.FL.forEach(function (f) { var ss = st.segs[f.id]; ss.forEach(function (s, i) { if (!s.g) return; var p = where(s, f.k, i ? ss[i - 1] : null, ss[i + 1], T); if (!p || (T < s.a && i)) return; pos.push([p, f, s]); if (p[3] === 'at') here[s.g] = { k: f.k, on: s.g[0] === 'R' ? 0 : ease(Math.min((T - s.a) / 2.2, (s.d - T) / 2)), id: f.id }; }); });
    terminal(here, st); pos.forEach(function (x) { plane(x[0], x[1]); var z = len(x[1].k); hits.push([x[0][0] - z / 2, x[0][1] - z / 2, z, z, x[1].id, x[2].a, x[2].d, x[2].g]); });
    // the timeline
    cx.fillStyle = '#0D1925'; cx.fillRect(L.x0, 0, W - L.x0, H);
    D.ROWS.forEach(function (R, i) { var q = L.row[R.g]; if (i % 2) { cx.fillStyle = 'rgba(255,255,255,.022)'; cx.fillRect(L.x0, q.top, W - L.x0, q.h); } });
    cx.font = '600 12.5px ' + F; cx.textAlign = 'left'; cx.textBaseline = 'middle'; for (var h = Math.floor(T / 30) * 30 - 30; h < T + 330; h += 30) { var X = L.now + (h - T) * L.px; if (X < L.x0) continue; cx.fillStyle = h % 60 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.13)'; cx.fillRect(X, h % 60 ? L.top : 0, 1, H); if (h % 60 === 0 && X > L.now + 40) { cx.fillStyle = '#9DB0C2'; cx.fillText(hm(h), X + 6, 15); } }
    st.closed.forEach(function (c) { var q = L.row[c.g], a = Math.max(L.x0, L.now + (c.a - T) * L.px), b = L.now + (c.b - T) * L.px; if (b <= a) return; cx.save(); cx.beginPath(); cx.rect(a, q.top + 2, b - a, q.h - 4); cx.clip(); cx.fillStyle = 'rgba(216,53,42,.2)'; cx.fillRect(a, q.top, b - a, q.h); cx.strokeStyle = 'rgba(255,106,94,.4)'; cx.lineWidth = 4; for (var x = a - q.h - (T * L.px) % 14; x < b; x += 14) { cx.beginPath(); cx.moveTo(x, q.top + q.h); cx.lineTo(x + q.h, q.top); cx.stroke(); } cx.font = '600 12.5px ' + F; cx.fillStyle = '#FFD3CF'; cx.fillText('Closed: ' + c.why, Math.max(a, L.now) + 9, q.y); cx.restore(); });
    var moving = [];
    D.FL.forEach(function (f) {
      var o = st.old[f.id], ss = st.segs[f.id], k = o ? ease((T - o.t) / 3.2) : 1;
      ss.forEach(function (s, i) {
        if (!s.g) return; var y = L.row[s.g].y, a = s.a, d = s.d, y0 = y, z = {}; Object.keys(s).forEach(function (q) { z[q] = s[q]; }); if (s.g[0] === 'R' && f.n === 'NX 8') z.note = 'parked, tow back 11:14';
        if (k < 1) { var w = o.s[0]; y0 = L.row[w.g].y; if (ss.length === 1 && w.g) { a = mix(w.a, a, k); d = mix(w.d, d, k); } if (w.g !== s.g) bar(f, w, y0, w.a, w.d, { ghost: 1 }); moving.push([f, z, mix(y0, y, k), a, d, { bad: st.bad[f.id] }]); return; }
        (st.bad[f.id] ? moving : [[]]).push([f, z, y, a, d, { bad: st.bad[f.id] }]); if (!st.bad[f.id]) bar(f, z, y, a, d, {});
      });
    });
    moving.forEach(function (m) { if (m.length) bar.apply(null, m); });
    cx.fillStyle = '#FFC21A'; cx.shadowColor = '#FFC21A'; cx.shadowBlur = 12; cx.fillRect(L.now - 1.25, L.top - 4, 2.5, H); cx.shadowBlur = 0; rr(L.now - 26 < L.x0 ? L.x0 : L.now - 26, 4, 52, 22, 5); cx.fill(); cx.fillStyle = '#0A131D'; cx.font = '700 14px ' + F; cx.textAlign = 'center'; cx.fillText(hm(T), (L.now - 26 < L.x0 ? L.x0 : L.now - 26) + 26, 15.5);
    clock.textContent = hm(T); slide.value = Math.round(T); news();
  }
  var said = null;
  function news() {
    var list = D.EV.filter(function (e) { return T >= e.t; }).slice(-3).reverse(), key = list.map(function (e) { return e.t + (T >= e.fix ? 'd' : 'a'); }).join(); if (key === said) return; said = key;
    feed.innerHTML = list.length ? list.map(function (e) { var ok = T >= e.fix; return '<li class="' + (ok ? 'ok' : 'bad') + '"><time>' + hm(ok ? e.fix : e.t) + '</time><b>' + (ok ? e.done : e.ask) + '</b><span>' + (ok ? e.why : e.body) + '</span>' + (ok || e.kind === 'ask' ? '' : '<em>Working out a gate…</em>') + '</li>'; }).join('') : '<li class="ok"><time>06:56</time><b>The plan holds</b><span>Every plane has a gate that fits it.</span></li>';
  }
  function step(now) {
    var dt = Math.min(.1, (now - last) / 1000); last = now; if (run && seen && !document.hidden) { T += dt * SPEED; if (T > D.TO) T = D.FROM; draw(); } if (run && seen) requestAnimationFrame(step);
  }
  // for a check by hand: planes on the move closer to another than their wings allow
  function near() { var out = {}; for (var t = D.FROM; t < D.TO; t += .1) { var st = D.at(t), p = []; D.FL.forEach(function (f) { var ss = st.segs[f.id]; ss.forEach(function (s, i) { if (!s.g || (t < s.a && i)) return; var q = where(s, f.k, i ? ss[i - 1] : null, ss[i + 1], t); if (q) p.push([q, f]); }); }); for (var i = 0; i < p.length; i++) for (var j = 0; j < i; j++) { if (p[i][0][3] === 'at' && p[j][0][3] === 'at') continue; var d = Math.hypot(p[i][0][0] - p[j][0][0], p[i][0][1] - p[j][0][1]), w = (len(p[i][1].k) + len(p[j][1].k)) * .42; if (d < w) { var k = p[j][1].n + ' ' + p[j][0][3] + ' / ' + p[i][1].n + ' ' + p[i][0][3]; if (!out[k]) out[k] = [hm(t), Math.round(d), Math.round(w)]; } } } return out; }
  function go(on) { run = on; play.textContent = on ? 'Pause' : 'Play'; play.classList.toggle('on', on); if (on) { last = performance.now(); requestAnimationFrame(step); } }
  play.addEventListener('click', function () { go(!run); }); slide.addEventListener('input', function () { go(false); T = +slide.value; draw(); });
  cv.addEventListener('pointermove', function (e) {
    var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = null; for (var i = hits.length - 1; i >= 0; i--) { var q = hits[i]; if (x >= q[0] && x <= q[0] + q[2] && y >= q[1] && y <= q[1] + q[3]) { h = q; break; } }
    var was = hot; hot = h ? h[4] : null; cv.style.cursor = h ? 'pointer' : ''; tip.hidden = !h; if (h) { var f = D.FL[h[4]]; tip.innerHTML = '<b>' + f.n + ' to ' + f.to + '</b><br>' + D.AIR[f.al][0] + ', ' + f.ty + '<br>Gate ' + h[7] + ', ' + hm(h[5]) + ' to ' + hm(h[6]); tip.style.left = Math.min(x + 16, W - 190) + 'px'; tip.style.top = Math.min(y + 16, H - 84) + 'px'; } if (was !== hot && !run) draw();
  });
  cv.addEventListener('pointerleave', function () { hot = null; tip.hidden = true; if (!run) draw(); });
  slide.min = D.FROM; slide.max = D.TO; size(); new ResizeObserver(function () { size(); draw(); }).observe(cv);
  new IntersectionObserver(function (e) { var was = seen; seen = e[e.length - 1].isIntersecting; if (seen && !was && run) { last = performance.now(); requestAnimationFrame(step); } }).observe(cv);
  if (still) T = 498; draw(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw); go(run); window.__live = { near: near, set: function (t) { go(false); T = t; draw(); } };
})();
