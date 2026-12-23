/* The GateDesk board on the front page: a made-up airport, everything in the browser, nothing saved or sent.
   The checks and the way gates are worked out follow the real board (gate_desk.py, gate_desk_plan.py), cut down. */
(function (root) {
  'use strict';
  var NOW = 785, T0 = 720, T1 = 1200, BUFFER = 15;
  var AIR = { NX: ['Northline', '#3D7DF5', '#07111C'], SL: ['Solano Air', '#F2713C', '#07111C'], PB: ['Palisade', '#8F6BF2', '#07111C'], RW: ['Redwood Regional', '#1FA98A', '#07111C'] };
  // rank: 0 regional jet, 1 narrow-body, 3 wide-body
  var GATES = [
    { g: 'A1', cap: 1, own: 'NX' }, { g: 'A2', cap: 1, own: 'NX' }, { g: 'A3', cap: 1, own: 'NX' }, { g: 'A4', cap: 3, own: 'NX', stand: 'A5' },
    { g: 'A5', cap: 1, own: '', stand: 'A4' }, { g: 'A6', cap: 1, own: '' }, { g: 'A7', cap: 1, own: 'SL' }, { g: 'A8', cap: 1, own: 'SL' },
    { g: 'A9', cap: 3, own: '' }, { g: 'A10', cap: 0, own: 'RW', only: 'RW' }, { g: 'R1', cap: 3, own: '', spot: 1 }, { g: 'R2', cap: 3, own: '', spot: 1 }];
  var SIZE = ['a regional jet', 'a narrow-body', 'a 757/767', 'a wide-body'];
  var FLIGHTS = [
    ['NX 214', 'ORD', '737-800', 1, 730, 800, 'A1'], ['NX 640', 'SEA', 'A320', 1, 840, 905, 'A1'], ['NX 118', 'DEN', '737-800', 1, 970, 1040, 'A1'], ['NX 702', 'BOS', 'A321', 1, 1110, 1180, 'A1'],
    ['NX 331', 'PHX', '737-800', 1, 760, 825, 'A2'], ['NX 452', 'ATL', 'A321', 1, 870, 940, 'A2'], ['NX 87', 'IAH', '737-800', 1, 1010, 1080, 'A2'],
    ['NX 905', 'SFO', 'A320', 1, 810, 875, 'A3'], ['NX 276', 'MSP', '737-800', 1, 910, 975, 'A3'], ['NX 560', 'EWR', 'A321', 1, 1060, 1130, 'A3'],
    ['NX 8', 'LHR', '787-9', 3, 740, 890, 'A4'], ['NX 44', 'HND', 'A350-900', 3, 980, 1120, 'A4'],
    ['SL 610', 'AUS', 'A320', 1, 910, 965, 'A5'], ['PB 218', 'YYZ', 'A220-300', 1, 1020, 1085, 'A5'],
    ['PB 101', 'YUL', 'A220-300', 1, 750, 810, 'A6'], ['PB 145', 'YVR', 'A321', 1, 850, 915, 'A6', 55], ['SL 388', 'DAL', 'A320', 1, 940, 995, 'A6'],
    ['SL 502', 'LAS', 'A320', 1, 770, 830, 'A7'], ['SL 519', 'OAK', 'A320', 1, 850, 915, 'A7'], ['SL 540', 'SMF', 'A320', 1, 1025, 1090, 'A7'],
    ['SL 733', 'BUR', 'A320', 1, 795, 860, 'A8'], ['SL 761', 'PDX', 'A320', 1, 980, 1040, 'A8'], ['SL 790', 'SJC', 'A320', 1, 1100, 1170, 'A8'],
    ['PB 12', 'FRA', 'A330-300', 3, 820, 960, 'A9'], ['PB 62', 'CDG', '787-8', 3, 1050, 1200, 'A9'],
    ['RW 4432', 'FAT', 'E175', 0, 815, 855, 'A10'], ['RW 4458', 'RNO', 'E175', 0, 900, 940, 'A10'], ['RW 4471', 'SBA', 'E175', 0, 985, 1025, 'A10'], ['RW 4490', 'MRY', 'E175', 0, 1085, 1125, 'A10'],
    ['SL 655', 'SAN', 'A321', 1, 895, 960, '']];
  var byG = {}; GATES.forEach(function (x, i) { x.i = i; byG[x.g] = x; });
  var hm = function (m) { return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  var fresh = function () { return { closed: [], storm: false, s: FLIGHTS.map(function (f, i) { return { id: i, al: f[0].slice(0, 2), n: f[0], to: f[1], ty: f[2], r: f[3], a: f[4] + (f[7] || 0), d: f[5] + (f[7] || 0), late: f[7] || 0, g: f[6] }; }) }; };
  var copy = function (S) { return { closed: S.closed.slice(), storm: S.storm, s: S.s.map(function (x) { return Object.assign({}, x); }) }; };
  var on = function (s) { return s.a <= NOW && s.d > NOW; };

  // [[kind, words, the other plane]] of putting s at gate g; 'tight' is only said, the rest need a person's yes
  function check(S, s, g) {
    var G = byG[g], out = [];
    if (!G) return out;
    if (s.r > G.cap) out.push(['big', g + ' takes up to ' + SIZE[G.cap] + ', and this is ' + SIZE[s.r]]);
    if (G.only && G.only !== s.al) out.push(['rule', g + ' is kept for ' + AIR[G.only][0]]);
    S.closed.forEach(function (c) { if (c.g === g && c.a < s.d && c.b > s.a) out.push(['closed', g + ' is closed ' + hm(c.a) + '–' + hm(c.b) + ': ' + c.why]); });
    S.s.forEach(function (o) {
      if (o.id === s.id || !o.g) return;
      if (o.g === g) {
        if (o.a < s.d && o.d > s.a) out.push(['busy', o.n + ' is at ' + g + ' ' + hm(o.a) + '–' + hm(o.d), o]);
        else { var gap = o.a >= s.d ? o.a - s.d : s.a - o.d; if (gap < BUFFER) out.push(['tight', 'Only ' + gap + ' min between it and ' + o.n, o]); }
      } else if (G.stand === o.g && (s.r === 3 || o.r === 3) && o.a < s.d && o.d > s.a) out.push(['stand', g + ' shares its wide-body stand with ' + o.g + ', where ' + o.n + ' is ' + hm(o.a) + '–' + hm(o.d), o]);
    });
    return out;
  }
  var hard = function (w) { return w.filter(function (x) { return x[0] !== 'tight'; }); };
  var done = function (s) { return s.d <= NOW; };
  // of two planes in each other's way only the one that comes in later is called the problem
  function trouble(S, s) {
    if (done(s)) return [];
    if (!s.g) return [['none', 'It has no gate yet']];
    return hard(check(S, s, s.g)).filter(function (w) { if (w[0] === 'stand' && s.r !== w[2].r) return s.r !== 3; return !w[2] || w[2].a < s.a || (w[2].a === s.a && w[2].id < s.id); });
  }
  var problems = function (S) { return S.s.filter(function (s) { return trouble(S, s).length; }); };

  function price(S, s, g, loose) {
    var G = byG[g], c = G.spot ? 60 : G.own === s.al ? 0 : !G.own ? 6 : 26;
    if (G.spot && !loose) return Infinity;
    if (G.own && G.own !== s.al && !loose && G.only) return Infinity;
    c += (G.cap - s.r) * 1.5;
    check(S, s, g).forEach(function (w) { if (w[0] === 'tight') c += 7; });
    return c;
  }
  // gates for every plane with a problem, moving as few others as it can. Nothing changes until someone applies it.
  function plan(S0, loose) {
    var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var best = null, bad = problems(S0).filter(function (s) { return !on(s); });
    for (var t = 0; t < 700; t++) {
      var S = copy(S0), q = bad.map(function (s) { return s.id; }), n = 0, seen = {}, i;
      for (i = q.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), x = q[i]; q[i] = q[j]; q[j] = x; }
      q.forEach(function (id) { S.s[id].g = ''; });
      while (q.length && n++ < 24) {
        var s = S.s[q.shift()], opts = [];
        GATES.forEach(function (G) {
          var p = price(S, s, G.g, loose), w = hard(check(S, s, G.g));
          if (p === Infinity) return;
          var out = w.filter(function (y) { return y[2]; }).map(function (y) { return y[2]; });
          if (w.length !== out.length || out.length > 1 || out.some(function (o) { return on(o) || o.a <= NOW + 10 || seen[o.id]; })) return;
          opts.push([p + out.length * 14 + rnd() * (t % 5) * 9, G.g, out]);
        });
        if (!opts.length) { continue; }
        opts.sort(function (a, b) { return a[0] - b[0]; });
        s.g = opts[0][1]; seen[s.id] = 1;
        opts[0][2].forEach(function (o) { S.s[o.id].g = ''; q.push(o.id); });
      }
      S.s.forEach(function (s, k) { var was = S0.s[k].g; if (s.g !== was && was) { var now = s.g; s.g = was; if (hard(check(S, s, was)).length) s.g = now; } });
      var cost = 0, mv = 0;
      S.s.forEach(function (s, k) { if (done(s)) return; if (!s.g) cost += 1000; else if (s.g !== S0.s[k].g) { mv++; cost += 16 + price(S, s, s.g, true); } });
      cost += 400 * S.s.filter(function (s) { return s.g && trouble(S, s).length && !on(s); }).length;
      if (!best || cost < best.cost) best = { cost: cost, S: S };
    }
    var moves = [];
    best.S.s.forEach(function (s, k) {
      var o = S0.s[k]; if (s.g === o.g || !s.g) return;
      var w = trouble(S0, o), G = byG[s.g];
      var why = w.length ? (w[0][0] === 'none' ? 'Had no gate' : w[0][1]) : 'Makes room for another plane';
      moves.push({ id: k, from: o.g, to: s.g, why: why, how: G.spot ? 'remote spot' : G.own === s.al ? 'one of its own gates' : G.own ? 'free just then' : 'a shared gate' });
    });
    return { moves: moves, left: problems(best.S).length, S: best.S };
  }
  // a storm: every arrival due 14:00-17:00 comes 30 to 90 min later, and its departure waits for it
  function storm(S) { S.storm = true; var n = 0; S.s.forEach(function (s) { if (s.a >= 840 && s.a <= 1020) { var m = [75, 30, 60, 45, 90][s.id % 5]; s.a += m; s.d += m; s.late += m; n++; } }); return n; }
  var api = { fresh: fresh, copy: copy, check: check, hard: hard, problems: problems, plan: plan, storm: storm, trouble: trouble, GATES: GATES, NOW: NOW, on: on };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ------------------------------------------------------------------ the page
  var box = document.getElementById('board'); if (!box) return;
  var $ = function (q) { return box.querySelector(q); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var S = fresh(), back = [], sel = null, ask = null, prop = null, tick = NOW, LOG = [], H = 32;
  var touch = matchMedia('(pointer: coarse)').matches;
  var pct = function (m) { return (m - T0) / (T1 - T0) * 100; };
  var track = function (name, p) { if (window.gtag) window.gtag('event', name, p || {}); };
  var bars = {};

  function build() {
    var rows = $('.b-rows'), html = '<div class="b-row b-tray" data-g=""><button type="button" class="b-gate" data-gate="" tabindex="-1">No gate</button><div class="b-lane"></div></div>';
    GATES.forEach(function (G) {
      html += '<div class="b-row' + (G.spot ? ' b-spot' : '') + '" data-g="' + G.g + '"><button type="button" class="b-gate" data-gate="' + G.g + '"><b>' + G.g + '</b><small>' + (G.spot ? 'remote' : G.own || 'shared') + '</small></button><div class="b-lane"></div></div>';
    });
    rows.insertAdjacentHTML('afterbegin', html);
    var ax = ''; for (var h = T0; h < T1; h += 60) ax += '<span style="left:' + pct(h) + '%">' + hm(h) + '</span>';
    $('.b-axis').innerHTML = ax;
    var L = $('.b-bars');
    S.s.forEach(function (s) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'b-bar'; b.dataset.id = s.id;
      b.style.background = AIR[s.al][1]; b.style.color = AIR[s.al][2]; b.innerHTML = '<span>' + esc(s.n) + (s.d - s.a < 50 ? '' : ' <i>' + s.to + '</i>') + '</span>';
      L.appendChild(b); bars[s.id] = b;
    });
    $('.b-now').style.left = pct(NOW) + '%';
  }
  function draw() {
    var bad = problems(S), badId = {}, cur = sel != null && S.s[sel];
    bad.forEach(function (s) { badId[s.id] = 1; });
    box.querySelectorAll('.b-row').forEach(function (r) {
      var g = r.dataset.g, c = 'b-row' + (g === '' ? ' b-tray' : byG[g].spot ? ' b-spot' : '');
      if (cur && g && g !== cur.g && !done(cur)) { var w = check(S, cur, g); c += hard(w).length ? ' no' : w.length ? ' tight' : ' ok'; }
      r.className = c;
      r.querySelector('.b-lane').innerHTML = S.closed.filter(function (x) { return x.g === g; }).map(function (x) { return '<em style="left:' + pct(x.a) + '%;width:' + (pct(x.b) - pct(x.a)) + '%">Closed: ' + esc(x.why) + '</em>'; }).join('');
    });
    S.s.forEach(function (s) {
      var b = bars[s.id], row = s.g ? byG[s.g].i + 1 : 0, a = Math.max(T0, s.a), d = Math.min(T1, s.d), w = trouble(S, s), soft = s.g && !w.length && !done(s) && check(S, s, s.g).some(function (x) { return x[0] === 'tight'; });
      b.style.left = pct(a) + '%'; b.style.width = Math.max(.8, pct(d) - pct(a)) + '%'; b.style.top = row * H + 4 + 'px'; b.hidden = d <= a;
      b.className = 'b-bar' + (badId[s.id] ? ' bad' : soft ? ' soft' : '') + (done(s) ? ' gone' : on(s) ? ' on' : '') + (s.id === sel ? ' sel' : '');
      b.setAttribute('aria-label', AIR[s.al][0] + ' ' + s.n + ', ' + (s.g ? 'gate ' + s.g : 'no gate') + ', ' + hm(s.a) + ' to ' + hm(s.d) + (w.length ? '. Problem: ' + w[0][1] : ''));
    });
    var none = S.s.filter(function (s) { return !s.g; }).length;
    $('.b-sum').innerHTML = '<b>' + S.s.length + '</b> planes <span>·</span> ' + (bad.length ? '<b class="x">' + bad.length + ' to sort out</b>' : '<b class="y">every plane has a gate that works</b>') + (none ? ' <span>·</span> <b class="x">' + none + ' without a gate</b>' : '');
    $('.b-storm').hidden = !S.storm;
    $('[data-do=undo]').disabled = !back.length;
    $('[data-do=storm]').disabled = S.storm; $('[data-do=close]').disabled = !!S.closed.length;
    $('[data-do=plan]').classList.toggle('call', !!bad.length && !prop);
    panel(bad); log();
  }
  function panel(bad) {
    var P = $('.b-panel'), s = sel != null && S.s[sel], h = '';
    if (prop) {
      h = '<h3>' + (prop.moves.length ? prop.moves.length + ' move' + (prop.moves.length > 1 ? 's' : '') + ' would do it' : 'Nothing to move') + '</h3><p>Nothing has moved yet. Untick any you don’t want.</p><ul class="b-moves">' +
        prop.moves.map(function (m, i) { return '<li><label><input type="checkbox" data-m="' + i + '" checked><span><b>' + esc(S.s[m.id].n) + '</b> ' + (m.from || 'no gate') + ' → <b>' + m.to + '</b><small>' + esc(m.why) + '. ' + m.to + ' is ' + m.how + '.</small></span></label></li>'; }).join('') + '</ul>' +
        (prop.left ? '<p class="b-bad">' + prop.left + ' would still need a person: no gate is free for the whole stay.</p>' : '') +
        '<div class="b-btns">' + (prop.moves.length ? '<button type="button" class="b-go" data-do="apply">Make these moves</button>' : '') + '<button type="button" data-do="drop">Not now</button></div>';
    } else if (ask) {
      h = '<h3>This needs your yes</h3>' + ask.why.map(function (w) { return '<p class="b-bad">' + esc(w[1]) + '.</p>'; }).join('') +
        '<label class="b-why">Why? It’s kept in the record.<input maxlength="80" id="b-why" placeholder="Agreed with the airline"></label><div class="b-btns"><button type="button" class="b-red" data-do="yes">Do it anyway</button><button type="button" data-do="no">Leave it</button></div>';
    } else if (s) {
      var w = trouble(S, s), soft = s.g ? check(S, s, s.g).filter(function (x) { return x[0] === 'tight'; }) : [];
      var free = GATES.filter(function (G) { return G.g !== s.g && !G.spot && !hard(check(S, s, G.g)).length; }).sort(function (a, b) { return price(S, s, a.g, 1) - price(S, s, b.g, 1); }).slice(0, 6);
      h = '<button type="button" class="b-x" data-do="shut" aria-label="Close">×</button><p class="b-al"><i style="background:' + AIR[s.al][1] + '"></i>' + AIR[s.al][0] + '</p><h3>' + s.n + ' to ' + s.to + '</h3><dl><dt>Gate</dt><dd>' + (s.g || 'none yet') + '</dd><dt>In</dt><dd>' + hm(s.a) + (s.late ? ' <s>' + hm(s.a - s.late) + '</s>' : '') + '</dd><dt>Out</dt><dd>' + hm(s.d) + '</dd><dt>Plane</dt><dd>' + s.ty + '</dd></dl>' +
        w.map(function (x) { return '<p class="b-bad">' + esc(x[1]) + '.</p>'; }).join('') + soft.map(function (x) { return '<p class="b-soft">' + esc(x[1]) + '.</p>'; }).join('') +
        (done(s) ? '' : '<p class="b-lab">' + (free.length ? 'Gates that work' : 'No gate is free for its whole stay') + '</p><div class="b-gates">' + free.map(function (G) { return '<button type="button" data-to="' + G.g + '"' + (check(S, s, G.g).length ? ' class="tight"' : '') + '>' + G.g + '</button>'; }).join('') + '</div>');
    } else {
      h = bad.length ? '<h3>' + bad.length + ' to sort out</h3><ul class="b-prob">' + bad.map(function (x) { return '<li><button type="button" data-pick="' + x.id + '"><b>' + x.n + '</b> ' + esc(trouble(S, x)[0][1]) + '</button></li>'; }).join('') + '</ul><p>' + (touch ? 'Tap a plane, then a green gate. Or press <b>Work out gates</b>.' : 'Drag a plane to a green row, or press <b>Work out gates</b>.') + '</p>'
        : '<h3>The board is clean</h3><p>' + (S.storm && S.closed.length ? 'A storm and a lost gate, and every plane still has a place. Look at the record below: that is what the next shift reads.' : 'Now break it: ' + (S.storm ? '' : 'bring in the storm, ') + (S.closed.length ? '' : 'close a gate, ') + 'or drag a wide-body to A10 and see what it says.') + '</p>';
    }
    if (P.dataset.h !== h) { P.innerHTML = h; P.dataset.h = h; }
  }
  function log() {
    $('.b-log').innerHTML = LOG.length ? LOG.slice(-5).reverse().map(function (x) { return '<li><time>' + hm(x.t) + '</time> <b>' + x.u + '</b> ' + esc(x.x) + (x.y ? ' <q>' + esc(x.y) + '</q>' : '') + '</li>'; }).join('') : '<li class="b-none">Nothing changed yet. Every move you make lands here, and on the real board no one can edit or delete a line.</li>';
  }
  function note(u, x, y) { tick += 1; LOG.push({ t: Math.floor(NOW + (tick - NOW) / 2), u: u, x: x, y: y }); }
  function keep() { back.push(copy(S)); if (back.length > 30) back.shift(); }
  function move(id, g, yes, why) {
    var s = S.s[id]; if (g === s.g || !byG[g] || done(s)) return draw();
    var w = hard(check(S, s, g)); if (on(s)) w.push(['tow', s.n + ' is on ' + s.g + ' now: moving it means a tow']);
    sel = id;
    if (w.length && !yes) { ask = { id: id, g: g, why: w }; draw(); var i = document.getElementById('b-why'); if (i && !touch) i.focus({ preventScroll: true }); return; }
    keep(); note('You', s.n + (s.g ? ' moved ' + s.g + ' → ' : ' given gate ') + g, why); s.g = g; ask = null; sel = null; track('gatedesk_demo', { did: 'move' }); draw();
  }
  function act(a) {
    var n;
    if (a === 'plan') { sel = null; ask = null; prop = plan(S, S.storm); track('gatedesk_demo', { did: 'plan' }); }
    else if (a === 'apply') {
      var on1 = {}; box.querySelectorAll('[data-m]').forEach(function (c) { on1[c.dataset.m] = c.checked; });
      var mv = prop.moves.filter(function (m, i) { return on1[i]; }); prop = null;
      if (mv.length) { keep(); mv.forEach(function (m) { S.s[m.id].g = m.to; }); note('GateDesk', mv.length + ' planes moved to work out gates: ' + mv.map(function (m) { return S.s[m.id].n + ' → ' + m.to; }).join(', '), 'approved by you'); }
    }
    else if (a === 'drop') prop = null;
    else if (a === 'yes') { var q = document.getElementById('b-why'), v = q ? q.value.trim() : ''; if (!v) { q.focus(); q.placeholder = 'A reason is needed'; return; } return move(ask.id, ask.g, true, v); }
    else if (a === 'no') { ask = null; sel = null; }
    else if (a === 'shut') sel = null;
    else if (a === 'storm') { keep(); prop = ask = null; sel = null; n = storm(S); note('You', 'Disruption on: ' + n + ' arrivals 30 to 90 min later', 'Thunderstorms, ground stop'); track('gatedesk_demo', { did: 'storm' }); }
    else if (a === 'close') { keep(); prop = ask = null; sel = null; S.closed.push({ g: 'A3', a: 840, b: 1080, why: 'jet bridge out' }); note('You', 'Gate A3 closed 14:00–18:00', 'jet bridge out'); track('gatedesk_demo', { did: 'close' }); }
    else if (a === 'undo') { if (back.length) { S = back.pop(); note('You', 'Took the last change back'); } prop = ask = null; sel = null; }
    else if (a === 'reset') { S = fresh(); back = []; LOG = []; tick = NOW; prop = ask = null; sel = null; }
    draw();
  }
  box.addEventListener('click', function (e) {
    var t = e.target.closest('button,.b-row'); if (!t || dragged) return;
    if (t.dataset.do) return act(t.dataset.do);
    if (t.dataset.to) return move(sel, t.dataset.to);
    if (t.dataset.pick) { sel = +t.dataset.pick; prop = ask = null; return draw(); }
    if (t.dataset.id) { var id = +t.dataset.id; if (sel != null && sel !== id && !ask) { /* another plane picked */ } sel = sel === id ? null : id; ask = prop = null; return draw(); }
    var g = t.dataset.gate || t.dataset.g; if (g && sel != null) return move(sel, g);
  });
  // dragging, mouse only: on a touch screen a plane is tapped, then its gate, so the page can still scroll
  var drag = null, dragged = false;
  box.addEventListener('pointerdown', function (e) {
    var b = e.target.closest('.b-bar'); dragged = false; if (!b || e.pointerType === 'touch' || e.button) return;
    var s = S.s[+b.dataset.id]; if (done(s)) return;
    drag = { b: b, id: s.id, y: e.clientY, x: e.clientX, go: false };
  });
  addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (!drag.go) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return; drag.go = true; sel = drag.id; ask = prop = null; draw(); drag.b.classList.add('lift'); document.body.style.cursor = 'grabbing'; }
    e.preventDefault(); drag.b.style.transform = 'translateY(' + (e.clientY - drag.y) + 'px)';
    var r = rowAt(e); box.querySelectorAll('.b-row.over').forEach(function (x) { x.classList.remove('over'); }); if (r) r.classList.add('over');
    var tip = $('.b-tip'), g = r && r.dataset.g, w = g && g !== S.s[drag.id].g ? check(S, S.s[drag.id], g) : null;
    tip.hidden = !w; if (w) { tip.textContent = w.length ? w[0][1] : g + ' is free, with time to spare'; var R = box.getBoundingClientRect(); tip.style.left = Math.min(e.clientX - R.left + 14, R.width - 250) + 'px'; tip.style.top = e.clientY - R.top + 18 + 'px'; }
  });
  addEventListener('pointerup', function (e) {
    if (!drag) return; var d = drag; drag = null; if (!d.go) return;
    dragged = true; setTimeout(function () { dragged = false; }, 0); document.body.style.cursor = ''; $('.b-tip').hidden = true;
    d.b.classList.remove('lift'); d.b.style.transform = '';
    var r = rowAt(e); if (r && r.dataset.g) move(d.id, r.dataset.g); else draw();
  });
  addEventListener('pointercancel', function () { if (drag) { drag.b.classList.remove('lift'); drag.b.style.transform = ''; drag = null; document.body.style.cursor = ''; $('.b-tip').hidden = true; draw(); } });
  function rowAt(e) { var hit = null; box.querySelectorAll('.b-row').forEach(function (r) { var q = r.getBoundingClientRect(); if (e.clientY >= q.top && e.clientY < q.bottom && e.clientX >= q.left && e.clientX <= q.right) hit = r; }); return hit; }
  box.addEventListener('keydown', function (e) { if (e.key === 'Escape') { sel = null; ask = prop = null; draw(); } if (e.key === 'Enter' && e.target.id === 'b-why') act('yes'); });
  build(); draw(); box.classList.add('ready');
  root.__board = { get S() { return S; }, act: act, move: move };
})(typeof window !== 'undefined' ? window : globalThis);
