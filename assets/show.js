/* The pictures on the GateDesk pages, drawn from day.js (a made-up airport): <div data-show="day|storm|stress|use|asks|...">. */
(function () {
  'use strict';
  var D = window.GDDAY; if (!D) return;
  var hm = D.hm, still = matchMedia('(prefers-reduced-motion: reduce)').matches, all = function (q, r) { return Array.prototype.slice.call((r || document).querySelectorAll(q)); };
  var count = function (o) { return Object.keys(o).length; }, col = function (al) { return D.AIR[al][1]; };
  var seen = function (el, f, part) { var o = new IntersectionObserver(function (e) { if (e.some(function (x) { return x.isIntersecting; })) { o.disconnect(); f(); } }, { threshold: part || .35 }); o.observe(el); };
  // planes with no gate share the tray: the first line where each fits
  function lanes(S, n) { var end = []; return S.slice().sort(function (a, b) { return a.a - b.a; }).map(function (s) { var i = 0; while (end[i] > s.a - 4 && i < n - 1) i++; end[i] = s.d; return [s, i]; }); }
  function grid(t0, t1, spots) {
    var rows = D.G22.filter(function (G) { return spots || !G.spot; }), h = '<div class="g-axis">'; for (var t = Math.ceil(t0 / 60) * 60; t < t1; t += 60) h += '<span style="left:' + (t - t0) / (t1 - t0) * 100 + '%">' + String(t / 60).padStart(2, '0') + '</span>';
    return h + '</div><div class="g-rows">' + rows.map(function (G) { return '<div class="g-row' + (G.spot ? ' spot' : '') + (G.i % 2 ? ' odd' : '') + '"><b>' + G.g + '</b></div>'; }).join('') + '</div>';
  }
  function bars(S, t0, t1, off) {
    var bad = D.problems(S), tray = lanes(S.filter(function (s) { return !s.g; }), 3), where = {}; tray.forEach(function (x) { where[x[0].id] = x[1]; });
    return S.map(function (s) { var a = Math.max(t0, s.a), d = Math.min(t1, s.d), y = s.g ? D.byG[s.g].i + off : where[s.id], w = d - a; return '<i data-id="' + s.id + '" class="' + (bad[s.id] ? 'bad' : '') + (w < 44 ? ' s' : '') + '" ' + (d <= a ? 'hidden ' : '') + 'style="--c:' + col(s.al) + ';left:' + (a - t0) / (t1 - t0) * 100 + '%;width:' + Math.max(0, w) / (t1 - t0) * 100 + '%;--y:' + y + '" title="' + s.n + ', ' + (s.g ? 'gate ' + s.g : 'no gate') + ', ' + hm(s.a) + ' to ' + (s.d >= 1440 ? 'overnight' : hm(s.d)) + '">' + s.n + '</i>'; }).join('');
  }
  var show = {};

  // a whole day at 22 gates. The handle starts at the left with the schedule as it was loaded; every plane it passes goes to
  // the gate worked out for it, and the numbers over it are counted on what is on the screen at that moment
  show.day = function (el) {
    var t0 = 300, t1 = 1440, S1 = {}, B = {}, v = 0, touched = 0; D.SOLVED.S.forEach(function (s) { S1[s.id] = s; });
    el.innerHTML = '<div class="split" style="--v:0"><div class="g-layer"><div class="g-done"></div><div class="g-tray"><b>No gate</b><span>Every plane has a gate</span></div>' + grid(t0, t1) + '<div class="g-bars">' + bars(D.LOADED, t0, t1, 3) + '</div></div><div class="handle" aria-hidden="true"><span></span><em>Slide right to sort it out</em></div><input type="range" min="0" max="100" step="0.5" value="0" aria-label="Slide right to work out the gates"></div>';
    var x = el.querySelector('.split'), r = el.querySelector('input'), sect = el.closest('section'), out = {}; all('.g-bars i', el).forEach(function (b) { B[b.dataset.id] = [b, b.style.getPropertyValue('--y'), b.title]; }); all('[data-n]', sect).forEach(function (b) { out[b.dataset.n] = b; });
    function put(n) {
      v = Math.max(0, Math.min(100, n)); x.style.setProperty('--v', v / 100); r.value = v;
      var S = D.sorted(v / 100, t0, t1), bad = D.problems(S), left = count(bad), moved = 0, none = 0;
      S.forEach(function (s, i) { var b = B[s.id], was = D.LOADED[i].g, go = s.g !== was; if (go) moved++; if (!s.g) none++; b[0].classList.toggle('bad', !!bad[s.id]); b[0].classList.toggle('new', go); b[0].style.setProperty('--y', go ? D.byG[s.g].i + 3 : b[1]); b[0].title = go ? b[2].replace(was ? 'gate ' + was : 'no gate', 'gate ' + s.g + (was ? ' (was ' + was + ')' : ' (had none)')) : b[2]; });
      out.planes.textContent = S.length; out.bad.textContent = left; out.none.textContent = none; out.moved.textContent = moved;
      out.bad.parentNode.className = left ? 'r' : 'k'; out.bad.nextElementSibling.textContent = left ? 'with a problem' : 'problems left'; out.none.parentNode.className = none ? 'r' : 'k';
      x.classList.toggle('all', !left); x.classList.toggle('go', v > 4); r.setAttribute('aria-valuetext', left ? left + ' planes with a problem, ' + moved + ' moved' : 'No problems left, ' + moved + ' planes moved');
    }
    // a mouse puts the handle where it points; a finger moves it from where it is, so scrolling past never jumps it
    var from = null, lab = function () { return parseFloat(getComputedStyle(x).getPropertyValue('--l')); }, at = function (e) { var b = x.getBoundingClientRect(), l = lab(); return (e.clientX - b.left - l) / (b.width - l) * 100; };
    x.addEventListener('pointerdown', function (e) { if (e.button) return; touched = 1; from = e.pointerType === 'touch' ? v - at(e) : 0; x.setPointerCapture(e.pointerId); if (!from) put(at(e)); r.focus({ preventScroll: true }); if (e.pointerType !== 'touch') e.preventDefault(); });
    x.addEventListener('pointermove', function (e) { if (from !== null) put(at(e) + from); });
    ['pointerup', 'pointercancel'].forEach(function (k) { x.addEventListener(k, function () { from = null; }); });
    r.addEventListener('input', function () { touched = 1; put(+r.value); });
    put(0);
    if (!still) seen(el, function () { var a = null; requestAnimationFrame(function f(t) { if (touched) return; a = a || t; var k = Math.min(1, (t - a) / 2200); put(3.6 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k * .4)); if (k < 1) requestAnimationFrame(f); else put(0); }); }, .4);
  };

  // the storm: the plan, everything late, planned again. The bars slide between the three.
  show.storm = function (el) {
    var t0 = 720, t1 = 1380, sets = [D.SOLVED.S, D.WET, D.DRY.S], p = sets.map(function (S) { return count(D.problems(S)); }), late = D.WET.filter(function (s) { return s.late > 14; }).length, spots = D.DRY.S.filter(function (s) { return s.g && D.byG[s.g].spot; }).length;
    var words = [['13:40', 'The plan', p[0] + ' problems', 'Every plane has a gate. The radar says that won’t last.'], ['14:05', 'The storm', p[1] + ' clashes', late + ' arrivals pushed back, each by its own delay. Their departures wait for them.'], ['14:07', 'Planned again', p[2] + ' clashes', D.DRY.moved + ' planes moved, ' + spots + ' of them to remote spots. Everyone else stays put.']];
    var blob = function (x, y, r, c, o) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '" opacity="' + o + '"/>'; }, R = ''; [[-34, -26, 26], [-8, -44, 21], [-52, 6, 23], [-22, 2, 17], [14, -56, 15], [-66, 34, 18]].forEach(function (b) { R += blob(b[0], b[1], b[2], '#1FA971', .55); }); [[-34, -26, 17], [-9, -44, 13], [-52, 6, 15], [-66, 34, 10]].forEach(function (b) { R += blob(b[0], b[1], b[2], '#FFC21A', .75); }); [[-35, -26, 9], [-10, -45, 6], [-53, 7, 8]].forEach(function (b) { R += blob(b[0], b[1], b[2], '#E8443A', .95); });
    el.innerHTML = '<div class="st-side"><svg class="radar" viewBox="-104 -104 208 208" role="img" aria-label="Weather radar: a line of storms moving over the airport"><defs><clipPath id="rc"><circle r="100"/></clipPath><filter id="rb"><feGaussianBlur stdDeviation="3.2"/></filter></defs><circle r="100" fill="#07121C"/><g clip-path="url(#rc)"><g class="cells" filter="url(#rb)">' + R + '</g><path class="sweep" d="M0 0L0-100A100 100 0 0 1 64-77Z" fill="#59DDA6" opacity=".16"/></g>' + [25, 50, 75, 100].map(function (r) { return '<circle r="' + r + '" fill="none" stroke="#2F4A60" stroke-width=".8"/>'; }).join('') + '<path d="M-100 0H100M0-100V100" stroke="#2F4A60" stroke-width=".6"/><path d="M-9-3L9 3M-3 8L3-8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg><ol class="st-steps">' +
      words.map(function (w, i) { return '<li><button type="button" data-k="' + i + '"><time>' + w[0] + '</time><b>' + w[1] + '</b><em>' + w[2] + '</em><span>' + w[3] + '</span></button></li>'; }).join('') + '</ol></div><div class="st-grid">' + grid(t0, t1, true) + '<div class="g-bars">' + bars(sets[0], t0, t1, 0) + '</div><div class="front" aria-hidden="true"></div></div>';
    var B = {}, timer; all('i', el).forEach(function (b) { B[b.dataset.id] = b; });
    function go(k) {
      el.dataset.k = k; all('[data-k]', el).forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.k === k); }); var S = sets[k], bad = D.problems(S);
      S.forEach(function (s, i) { var b = B[s.id], a = Math.max(t0, s.a), d = Math.min(t1, s.d); b.hidden = d <= a; b.style.left = (a - t0) / (t1 - t0) * 100 + '%'; b.style.width = Math.max(0, d - a) / (t1 - t0) * 100 + '%'; b.style.setProperty('--y', D.byG[s.g].i); b.className = (bad[s.id] ? 'bad' : '') + (k === 2 && s.g !== D.WET[i].g ? ' new' : '') + (k && s.late > 14 ? ' late' : '') + (d - a < 44 ? ' s' : ''); });
    }
    el.addEventListener('click', function (e) { var b = e.target.closest('button[data-k]'); if (b) { clearInterval(timer); go(+b.dataset.k); } });
    go(still ? 2 : 0); if (!still) seen(el, function () { var k = 0; timer = setInterval(function () { go(++k); if (k === 2) clearInterval(timer); }, 2300); });
  };

  // the same day flown 100 times
  show.stress = function (el) {
    var f = D.fly(D.SOLVED.S, 100), top = Object.keys(f.gate).map(function (g) { return [g, f.gate[g]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6), step = function (n) { return n === 0 ? 0 : n < 3 ? 1 : n < 7 ? 2 : n < 13 ? 3 : 4; }, ok = f.wait.filter(function (n) { return n < 3; }).length;
    el.innerHTML = '<div><h3>100 versions of tomorrow</h3><div class="days">' + f.wait.map(function (n, i) { return '<i class="d' + step(n) + '" style="--i:' + i + '" title="Day ' + (i + 1) + ': ' + n + (n === 1 ? ' plane waits' : ' planes wait') + '">' + n + '</i>'; }).join('') + '</div><p class="key">Planes waiting for a gate: <span><i class="d0"></i>0</span><span><i class="d1"></i>1–2</span><span><i class="d2"></i>3–6</span><span><i class="d3"></i>7–12</span><span><i class="d4"></i>13 or more</span></p><p class="say">On ' + ok + ' of the 100 days the plan holds, with two planes waiting at most. When it doesn’t, it usually starts at ' + top[0][0] + ' or ' + top[1][0] + ', so that is where the extra minutes go.</p></div>' +
      '<div><h3>The gates that fail first</h3><div class="fails">' + top.map(function (g) { return '<div><b>' + g[0] + '</b><span><i style="width:' + g[1] / top[0][1] * 100 + '%"></i></span><em>' + g[1] + ' days</em></div>'; }).join('') + '</div></div>';
    seen(el, function () { el.classList.add('in'); });
  };

  // the record turned into a report: how full each gate is by hour, what each airline used, what it owes
  show.use = function (el) {
    var S = D.SOLVED.S, h0 = 5, H = 19, rows = D.G22.filter(function (G) { return !G.spot; }), rate = [90, 150, 0, 420], by = {}, all4 = 0, tot = [0, 0, 0];
    var cell = rows.map(function (G) { var a = []; for (var h = 0; h < H; h++) { var m = 0; S.forEach(function (s) { if (s.g === G.g) m += Math.max(0, Math.min(s.d, (h0 + h + 1) * 60) - Math.max(s.a, (h0 + h) * 60)); }); a.push(Math.min(60, Math.round(m))); } return a; });
    S.forEach(function (s) { var b = by[s.al] = by[s.al] || { h: 0, use: 0, night: 0, owe: 0 }; b.h += (Math.min(s.d, 1440) - s.a) / 60; if (s.d < 1440) { b.use++; b.owe += rate[s.k]; } else { b.night++; b.owe += 120; } });
    Object.keys(by).forEach(function (a) { all4 = Math.max(all4, by[a].h); tot[0] += by[a].use; tot[1] += by[a].night; tot[2] += by[a].owe; });
    var usd = function (n) { return '$' + n.toLocaleString('en-US'); }, mean = Math.round(cell.reduce(function (t, r) { return t + r.reduce(function (a, b) { return a + b; }, 0); }, 0) / (rows.length * H * 60) * 100);
    var peak = 0, ph = 0; for (var h = 1; h < 17; h++) { var t = cell.reduce(function (x, r) { return x + r[h]; }, 0) / rows.length / 60; if (t > peak) { peak = t; ph = h; } }
    el.innerHTML = '<div class="r-heat"><h3>How full each gate is</h3><p><b>' + mean + '%</b> of the day in use. Fullest at ' + (h0 + ph) + ':00, with ' + Math.round(peak * 100) + '%.</p><div class="heat"><div class="hr"><b></b>' + cell[0].map(function (_, i) { return '<span>' + (i % 3 ? '' : h0 + i) + '</span>'; }).join('') + '</div>' + rows.map(function (G, i) { return '<div class="hr"><b>' + G.g + '</b>' + cell[i].map(function (m, j) { return '<i style="--v:' + (m / 60).toFixed(2) + '" title="' + G.g + ', ' + (h0 + j) + ':00: a plane there ' + m + ' of 60 minutes"></i>'; }).join('') + '</div>'; }).join('') + '</div></div>' +
      '<div class="r-side"><h3>Gate hours by airline</h3><div class="hbars">' + Object.keys(D.AIR).map(function (a) { return '<div><span>' + D.AIR[a][0] + '</span><u><i style="width:' + by[a].h / all4 * 100 + '%;background:' + col(a) + '"></i></u><em>' + Math.round(by[a].h) + ' h</em></div>'; }).join('') + '</div>' +
      '<h3>What each airline owes</h3><table><thead><tr><th>Airline</th><th>Gate uses</th><th>Overnight</th><th>Owes</th></tr></thead><tbody>' + Object.keys(D.AIR).map(function (a) { return '<tr><td>' + D.AIR[a][0] + '</td><td>' + by[a].use + '</td><td>' + by[a].night + '</td><td>' + usd(by[a].owe) + '</td></tr>'; }).join('') + '<tr class="t"><td>All airlines</td><td>' + tot[0] + '</td><td>' + tot[1] + '</td><td>' + usd(tot[2]) + '</td></tr></tbody></table><p class="fine">A draft from your own rates, down to flight and tail. Your billing system sends the invoice.</p></div>';
  };

  // an airline's own view: its flights in color, everyone else's as grey blocks
  show.mine = function (el) {
    var t0 = 540, t1 = window.innerWidth < 700 ? 840 : 1080, S = D.SOLVED.S, mine = 'SL', rows = D.G22.filter(function (G) { return G.i >= 7 && G.i <= 15; }), h = '<div class="g-axis">'; for (var t = t0; t < t1; t += 60) h += '<span style="left:' + (t - t0) / (t1 - t0) * 100 + '%">' + String(t / 60).padStart(2, '0') + ':00</span>';
    el.innerHTML = '<div class="m-head"><b>Solano Air</b><span>Your flights, 09:00 to ' + hm(t1) + '</span><em>3 changes today</em></div><div class="st-grid mine">' + h + '</div><div class="g-rows">' + rows.map(function (G, i) { return '<div class="g-row' + (i % 2 ? ' odd' : '') + '"><b>' + G.g + '</b></div>'; }).join('') + '</div><div class="g-bars">' +
      S.filter(function (s) { return s.d > t0 && s.a < t1 && D.byG[s.g].i >= 7 && D.byG[s.g].i <= 15; }).map(function (s, n) { var a = Math.max(t0, s.a), d = Math.min(t1, s.d); return '<i class="' + (s.al === mine ? 'me' : 'other') + (s.al === mine && [9, 21, 33].indexOf(n) >= 0 ? ' new' : '') + '" style="--c:' + col(s.al) + ';left:' + (a - t0) / (t1 - t0) * 100 + '%;width:' + (d - a) / (t1 - t0) * 100 + '%;--y:' + (D.byG[s.g].i - 7) + '">' + (s.al === mine ? s.n : '') + '</i>'; }).join('') + '</div></div>';
  };
  all('[data-show]').forEach(function (el) { var f = show[el.dataset.show]; if (f) f(el); });
})();
