/* The schedule sandbox's page (sandbox.js does the work). window.SB = {app, sample | rows, gates, H, brands, note} */
(function () {
  'use strict';
  var box = document.getElementById('sandbox'); if (!box) return;
  var B = window.GDSandbox, C = window.SB || {}, esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var $ = function (q) { return box.querySelector(q); }, track = function (n, p) { if (window.gtag) window.gtag('event', n, p || {}); };
  var plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };

  // a made-up day for the public page: one airline, 12 gates, records made up too
  function sample() {
    var x = 20261224, rnd = function () { x = (x * 48271) % 2147483647; return x / 2147483647; }, pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
    var G = [['A1', 1, 9, 6], ['A2', 1, 9, 6], ['A3', 1, 10, 6], ['A4', 3, 11, 7], ['A5', 1, 10, 6], ['A6', 1, 9, 6], ['A7', 1, 17, 12], ['A8', 1, 19, 13], ['A9', 3, 18, 12], ['A10', 1, 17, 12], ['A11', 1, 11, 7], ['A12', 1, 10, 7]];
    // place, how often it leaves 25+ min late, share of those days the whole city ran late
    var PL = [['SFO', .36, .57], ['EWR', .33, .61], ['ORD', .26, .44], ['BOS', .21, .4], ['DEN', .17, .3], ['ATL', .14, .2], ['SEA', .13, .2], ['LAS', .12, .1], ['PHX', .08, .1], ['SLC', .06, .1], ['AUS', .1, .1], ['MSP', .11, .2]];
    var far = [['LHR', .19, .3], ['HND', .09, .1], ['FRA', .16, .2]], rows = [], H = { out: {}, 'in': {}, to: {}, days: 83 }, no = 200, used = {};
    var shape = function (p) { return [.38, .30, .25, .21, .16, .11, .07, .04].map(function (s) { return Math.round(Math.min(.95, s * p / .16) * 1000) / 1000; }); };
    H.all = { n: 4100, s: shape(.17) };
    PL.concat(far).forEach(function (p) { H.to[p[0]] = { n: 300, s: shape(p[1]) }; });
    G.forEach(function (g, i) {
      var t = 340 + Math.floor(rnd() * 26) * 5, wide = g[1] === 3;
      if (i % 3 === 0) { rows.push(go(null, 360 + i * 7, wide && i < 6 ? '787-9' : pick(['737-800', 'A321']), wide && i < 6 ? far[0] : pick(PL))); t = 360 + i * 7 + 45; }
      while (t < 1290) {
        var big = wide && rnd() < .45 && t < 1080, len = big ? 110 + Math.floor(rnd() * 8) * 5 : 45 + Math.floor(rnd() * 7) * 5;
        rows.push(go(t, t + len, big ? pick(['787-9', 'A330-300']) : pick(['737-800', '737-800', 'A320', 'A321', '737 MAX 8']), big ? pick(far) : pick(PL)));
        t += len + 35 + Math.floor(rnd() * 17) * 5;
      }
      if (i % 4 === 1) rows.push(go(1300 + i * 5, null, 'A321', pick(PL)));
    });
    function go(a, d, ty, p) {
      var fi = '', fo = '', from = '', q = pick(PL), num = function () { do no = 100 + Math.floor(rnd() * 880); while (used[no]); used[no] = 1; return 'NX' + no; };
      if (a != null) { fi = num(); from = ty === '787-9' || ty === 'A330-300' ? pick(far)[0] : q[0]; H['in'][fi] = { n: 70, s: shape(q[1]), e: rnd() < .3 ? 5 + Math.floor(rnd() * 9) : 0 }; }
      if (d != null) { fo = num(); var r = Math.max(.03, p[1] * (.7 + rnd() * .6)); H.out[fo] = { n: 58 + Math.floor(rnd() * 25), s: shape(r), sp: p[2] }; }
      return { fin: fi, fout: fo, from: from, to: d != null ? p[0] : '', a: a, d: d, ty: ty, r: B.rank(ty), g: '', al: 'NX', tail: '' };
    }
    return { rows: rows, H: H, gates: G.map(function (g) { return { g: g[0], cap: g[1], plan: g[2], least: g[3], own: true }; }) };
  }

  var home = C.rows ? { rows: C.rows, H: C.H, gates: C.gates } : sample();
  var S = [], GATES = [], H = null, P = null, pins = {}, sel = null, own = false, notes = [], bad = [], table = null, G0 = null, cmp = null;
  var copy = function (a) { return a.map(function (x) { return Object.assign({}, x); }); };

  function start() {
    own = false; H = home.H; var f = B.finish(copy(home.rows)); S = f.stays; notes = C.app ? f.notes : []; bad = []; table = null; G0 = 'home';
    GATES = copy(home.gates).map(function (g) { g.on = !!g.own; return g; }); pins = {}; sel = null; read(); run();
  }
  // gates picked, planes read -> the plan. A moment later, so the page can say it is working
  var due = 0;
  function run(keep) {
    clearTimeout(due); box.classList.add('busy');
    due = setTimeout(function () {
      var g = GATES.filter(function (x) { return x.on; }).map(function (x) { return Object.assign({}, x, { pri: x.own === false ? 1 : 0 }); });
      if (!keep) sel = null;
      S.forEach(function (s, i) { s.key = i; s.pin = pins[i] && g.some(function (x) { return x.g === pins[i]; }) ? pins[i] : null; });
      P = B.work(S, g, H);
      var given = S.filter(function (s) { return s.g; }).length >= S.length * .6 ? B.asGiven(S, copy(g), H).numbers() : null;
      cmp = { ours: P.numbers(), first: B.firstOpen(S, copy(g), H).numbers(), given: given };
      if (sel == null) { var t = telling() || P.top(1)[0]; sel = t ? id(P.S[t.i]) : P.S.length ? id(P.S[0]) : null; }
      box.classList.remove('busy'); draw();
    }, 30);
  }
  // the plane to open on: one that was kept off an open gate because the flight before it there often leaves late
  function telling() {
    var got = null; if (P.S.length > 400) return null;
    P.S.forEach(function (s, i) { if (P.at[i] < 0 || s.leg) return; var w = P.why(i), n = w.lines.filter(function (l) { return l.k === 'not' && / leaves 25 or more/.test(l.t) && /is due out only/.test(l.t) && !/nearly every day/.test(l.t); }).length, risk = w.lines.some(function (l) { return l.k === 'risk'; }); if (n && !risk && (!got || n > got.n)) got = { i: i, n: n }; });
    return got;
  }
  var id = function (s) { return s.key + (s.leg || ''); };
  var at = function () { for (var i = 0; i < P.S.length; i++) if (id(P.S[i]) === sel) return i; for (i = 0; i < P.S.length; i++) if (String(P.S[i].key) === String(parseInt(sel, 10))) return i; return -1; };

  function shell() {
    box.innerHTML = '<div class="sb-in"><label class="sb-drop" tabindex="0"><input type="file" accept=".csv,.txt,.tsv,.xlsx" hidden><b>Drop your schedule here</b><span>or click to pick an Excel or CSV file</span></label>'
      + '<div class="sb-side"><button type="button" data-do="paste">Paste rows from a spreadsheet</button><button type="button" data-do="home">' + (C.app ? 'Back to the day we hold' : 'Use the made-up day') + '</button><button type="button" data-do="example">Download an example file</button><p>One day at one airport. Your file stays in this browser: nothing is uploaded or kept.</p></div></div>'
      + '<div class="sb-paste" hidden><textarea rows="7" spellcheck="false" aria-label="Your schedule" placeholder="' + esc(B.HEAD.join('\t')) + '"></textarea><button type="button" data-do="read" class="sb-go">Plan this</button></div>'
      + '<div class="sb-err" role="alert" hidden></div><div class="sb-read"></div>'
      + '<div class="sb-res"><div class="sb-figs"></div><div class="sb-main"><div class="sb-grid" tabindex="-1"></div><div class="sb-panel" role="region" aria-label="Why the plane is there" aria-live="polite"></div></div>'
      + '<div class="sb-key"><span><i class="k1"></i>A plane at its gate</span><span><i class="k2"></i>Often late: 25+ min on 22% of days or more</span><span><i class="k3"></i>How late it can run (9 days in 10 it is gone by the end)</span><span><i class="k4"></i>Time the gate needs to clear</span></div>'
      + '<div class="sb-two"><section class="sb-top"></section><section class="sb-cmp"></section></div>'
      + '<div class="sb-foot"><button type="button" data-do="csv" class="sb-go">Download the plan with its reasons (CSV)</button><button type="button" data-do="unpin" hidden>Take back my moves</button></div>'
      + '<details class="sb-gates"><summary>Gates <span></span></summary><div></div></details></div>';
  }
  // what we made of the file, and the columns to correct
  function read() {
    var el = $('.sb-read'), h = '';
    if (own) {
      h = '<p><b>' + plural(S.length, 'plane') + '</b> read from your schedule' + (table.station ? ' at ' + esc(table.station) : '') + (G0 === 'file' ? ', on the ' + GATES.length + ' gates it names' : G0 === 'made' ? '. It names no gates, so we set up ' + GATES.length + ': the fewest the day needs, and one spare' : '') + '. <button type="button" class="link" data-do="gates">Change the gates</button></p>';
      var cols = Object.keys(B.FIELD), head = table.rows[table.g.head] || [];
      h += '<details><summary>How we read your columns</summary><div class="sb-cols">' + cols.map(function (f) { return '<label>' + esc(B.FIELD[f][0]) + '<select data-col="' + f + '"><option value="">not in the file</option>' + head.map(function (c, i) { return '<option value="' + i + '"' + (table.g.cols[f] === i ? ' selected' : '') + '>' + esc(String(c).slice(0, 30) || 'column ' + (i + 1)) + '</option>'; }).join('') + '</select></label>'; }).join('')
        + (table.perFlight ? '<label>Your airport<input data-station maxlength="4" value="' + esc(table.station) + '"></label>' : '') + '</div></details>';
      if (!C.app || !matched()) h += '<p class="sb-dim">Late records: ' + (S.some(function (s) { return s.late != null; }) ? 'from the “% late” column in your file.' : C.app ? 'we have none for these flight numbers, so each uses the record of flights to its city from here, or of the whole airport.' : 'your flights have none here, so each counts as an ordinary flight (25+ min late on 1 day in 6). ' + ('With an account we use each flight’s own record at your airport. Or add a column called “late_pct”: the share of days it leaves 25+ minutes late.')) + '</p>';
    } else h = C.note || '<p class="sb-dim">This day, its airline and its late records are made up. Drop in your own to see it done with yours.</p>';
    if (notes.length) h += '<ul>' + notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
    if (bad.length) h += '<details class="sb-bad"><summary>' + plural(bad.length, 'row') + ' left out</summary><ul>' + bad.slice(0, 60).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></details>';
    el.innerHTML = h;
  }
  var matched = function () { return H && S.some(function (s) { return H.out && H.out[s.fout]; }); };

  function draw() {
    var n = cmp.ours, f = cmp.first, L = P.S, r1 = function (x) { return x < 10 ? Math.round(x * 10) / 10 : Math.round(x); };
    $('.sb-figs').innerHTML = '<div><b>' + S.length + '</b>planes on ' + n.gates + ' gates</div><div class="' + (n.none ? 'x' : 'y') + '"><b>' + n.none + '</b>without a gate</div><div><b>' + r1(n.wait) + '</b>' + (r1(n.wait) === 1 ? 'arrival' : 'arrivals') + ' likely to wait on a usual day</div>'
      + '<div><b>' + P.tows + '</b>towed off to make room</div>';
    // the timeline
    var mv = [], T0, T1; L.forEach(function (s) { if (s.a > 0) mv.push(s.a); if (s.d > 0) mv.push(s.d); });
    T0 = Math.max(0, Math.floor((Math.min.apply(null, mv) - 30) / 60) * 60); T1 = Math.min(1560, Math.max(T0 + 360, Math.ceil((Math.max.apply(null, mv.filter(function (m) { return m <= 1560; })) + 30) / 60) * 60));
    var X = function (m) { return (Math.max(T0, Math.min(T1, m)) - T0) / (T1 - T0) * 100; }, step = T1 - T0 > 1000 ? 120 : 60, ax = '';
    for (var t = T0; t < T1; t += step) ax += '<span style="left:' + X(t) + '%">' + B.hm(t) + '</span>';
    var cur = at(), other = {}; if (cur >= 0) P.why(cur).others.forEach(function (o) { other[o.k] = o.level; });
    var bar = function (i) {
      var s = L[i], g = P.at[i], late = P.rec[i].s[4] >= .22 && s.fout && s.leg !== 'in', w = X(s.d) - X(s.a), h = '';
      if (g >= 0 && s.d < T1 && s.leg !== 'in') { var q = B.lateOn(P.rec[i], .1), nx = P.beside(i, g)[1], stop = nx == null ? T1 : L[nx].a, e = Math.min(stop, s.d + q), c = Math.min(stop, e + P.G[g].plan); h = '<i class="sb-late" style="left:' + X(s.d) + '%;width:' + (X(e) - X(s.d)) + '%"></i><i class="sb-clear" style="left:' + X(e) + '%;width:' + (X(c) - X(e)) + '%"></i>'; }
      return h + '<button type="button" class="sb-bar' + (late ? ' often' : '') + (i === cur ? ' sel' : '') + (s.pin ? ' pin' : '') + (s.leg ? ' leg' : '') + '" data-id="' + id(s) + '" style="left:' + X(s.a) + '%;width:' + Math.max(.5, w) + '%" aria-label="' + esc(B.goes(s) + ', ' + (g < 0 ? 'no gate' : 'gate ' + P.G[g].g) + ', ' + B.hm(s.a) + ' to ' + B.hm(s.d)) + '"><span>' + esc(B.name(s)) + (s.to && s.leg !== 'in' ? ' <em>' + esc(s.to) + '</em>' : '') + '</span></button>';
    };
    var none = []; P.at.forEach(function (g, i) { if (g < 0) none.push(i); });
    var tray = '', lanes = []; none.forEach(function (i) { var k = 0; while (lanes[k] && lanes[k] > L[i].a) k++; lanes[k] = L[i].d + 5; (tray = tray || []); (tray[k] = tray[k] || []).push(i); });
    var keepX = ($('.sb-scroll') || {}).scrollLeft || 0, keepY = ($('.sb-scroll') || {}).scrollTop || 0;
    $('.sb-grid').innerHTML = '<div class="sb-scroll"><div class="sb-day"><div class="sb-axis"><div>' + ax + '</div></div>'
      + (tray || []).map(function (l, k) { return '<div class="sb-row tray"><b>' + (k ? '' : 'No gate') + '</b><div>' + l.map(bar).join('') + '</div></div>'; }).join('')
      + P.G.map(function (g, k) { return '<div class="sb-row' + (cur >= 0 && P.at[cur] !== k ? ' ' + (other[k] || '') : cur >= 0 ? ' here' : '') + '" data-g="' + esc(g.g) + '"><b title="' + esc('Up to ' + B.SIZE[g.cap] + '. ' + g.plan + ' min between planes, never under ' + g.least) + '">' + esc(g.g) + (g.cap >= 2 ? '<small>wide</small>' : '') + '</b><div>' + P.on[k].map(bar).join('') + '</div></div>'; }).join('') + '</div></div>';
    $('.sb-scroll').scrollLeft = keepX; $('.sb-scroll').scrollTop = keepY;
    panel(cur);
    var top = P.top(6);
    $('.sb-top').innerHTML = '<h3>What the late records changed</h3>' + (top.length ? '<ul>' + top.map(function (x) { return '<li><button type="button" class="link" data-id="' + id(L[x.i]) + '">' + esc(x.t) + '</button></li>'; }).join('') + '</ul>' : '<p>No flight here has a record bad enough to plan around.' + (own && !matched() ? ' Your flights have no records of their own here.' : '') + '</p>');
    var line = function (w, v) { return '<tr><th>' + w + '</th><td>' + v.none + '</td><td>' + v.bad + '</td><td>' + r1(v.wait) + '</td><td>' + Math.round(v.min) + '</td></tr>'; };
    $('.sb-cmp').innerHTML = '<h3>Against other ways to do it</h3><div class="sb-over"><table><thead><tr><th></th><th>Without a gate</th><th>Clash or too close</th><th>Arrivals that wait</th><th>Minutes waited</th></tr></thead><tbody>' + line('This plan', n) + (cmp.given ? line(own ? 'The gates in your file' : 'The gates used that day', cmp.given) : '') + line('Always the first open gate', f) + '</tbody></table></div><p class="sb-dim">On a usual day, worked out from how late each flight runs' + (cmp.given ? '. Planes at gates that aren’t in the list below count as without one, and times are the scheduled ones' : '') + '.</p>';
    $('[data-do=unpin]').hidden = !Object.keys(pins).length;
    gates();
  }
  function panel(i) {
    var el = $('.sb-panel'); if (i < 0) { el.innerHTML = '<p>Pick a plane to see why it is where it is.</p>'; return; }
    var s = P.S[i], g = P.at[i], w = P.why(i), can = w.others.filter(function (o) { return o.level !== 'no'; }), no = w.others.filter(function (o) { return o.level === 'no'; }), here = g < 0 ? '' : P.G[g].g;
    var row = function (o) { return '<li class="' + o.level + '"><b>' + esc(o.g) + '</b><span>' + esc(o.t) + '.</span>' + (o.level !== 'no' && !s.leg ? '<button type="button" data-to="' + esc(o.g) + '">Put it here</button>' : '') + '</li>'; };
    el.innerHTML = '<h3>' + esc(B.goes(s)) + '</h3><p class="sb-dim">' + (g < 0 ? 'No gate' : 'Gate <b>' + esc(here) + '</b>') + ' · ' + (s.a <= 0 ? 'here overnight' : B.hm(s.a)) + '–' + (s.d >= 1440 && s.over ? 'overnight' : B.hm(s.d)) + (s.ty ? ' · ' + esc(s.ty) : '') + (s.fin && s.fout && !s.leg ? ' · in as ' + esc(s.fin) + (s.from ? ' from ' + esc(s.from) : '') : '') + '</p>'
      + '<h4>' + (g < 0 ? 'Why it has none' : 'Why ' + esc(here)) + '</h4><ul class="sb-why">' + w.lines.map(function (l) { return '<li class="' + l.k + '">' + esc(l.t) + '</li>'; }).join('') + '</ul>'
      + (can.length ? '<h4>Other gates open then</h4><ul class="sb-oth">' + can.slice(0, 5).map(row).join('') + '</ul>' + (can.length > 5 ? '<p class="sb-dim">and ' + (can.length - 5) + ' more.</p>' : '') : '')
      + (no.length ? '<details><summary>' + plural(no.length, 'gate') + ' it couldn’t have</summary><ul class="sb-oth">' + no.slice(0, 40).map(row).join('') + '</ul></details>' : '')
      + (s.pin ? '<button type="button" data-do="unpin1">Let the plan decide again</button>' : '');
  }
  function gates() {
    var on = GATES.filter(function (g) { return g.on; }).length, el = $('.sb-gates');
    el.querySelector('summary span').textContent = '(' + on + ' in use' + (GATES.length > on ? ' of ' + GATES.length : '') + ')';
    if (el.contains(document.activeElement) && document.activeElement !== el.querySelector('summary')) return;
    el.lastChild.innerHTML = '<p>Which gates you have, the largest plane each takes, and the minutes it needs between one plane leaving and the next coming in.' + (C.app ? ' These are ' + (own ? '' : 'measured from past days or ') + 'set in the Gate Editor; a change here is only for this page.' : '') + '</p><div class="sb-over"><table><thead><tr><th>Use</th><th>Gate</th><th>Largest plane</th><th>Usually needs</th><th>Never under</th></tr></thead><tbody>'
      + GATES.map(function (g, i) { return '<tr data-i="' + i + '"><td><input type="checkbox" data-f="on"' + (g.on ? ' checked' : '') + ' aria-label="Use gate ' + esc(g.g) + '"></td><td>' + esc(g.g) + (g.own === false ? ' <small>shared</small>' : '') + '</td><td><select data-f="cap" aria-label="Largest plane at ' + esc(g.g) + '">' + B.SIZE.map(function (w, k) { return '<option value="' + k + '"' + (k === g.cap ? ' selected' : '') + '>' + w + '</option>'; }).join('') + '</select></td><td><input type="number" min="0" max="120" data-f="plan" value="' + g.plan + '" aria-label="Usual minutes at ' + esc(g.g) + '"> min</td><td><input type="number" min="0" max="120" data-f="least" value="' + g.least + '" aria-label="Least minutes at ' + esc(g.g) + '"> min</td></tr>'; }).join('')
      + '</tbody></table></div><form class="sb-add"><label>Add gates <input placeholder="B1-B6, C4" maxlength="200"></label><button type="submit">Add</button></form>';
  }

  // ------------------------------------------------------------------ a file, a paste
  function fail(e) { var el = $('.sb-err'); el.textContent = e.message || String(e); el.hidden = false; box.classList.remove('busy'); }
  function take(rows, g) {
    $('.sb-err').hidden = true;
    if (!rows || rows.length < 2) throw new Error('There are no rows in that. The first line should name the columns, with a row for each plane or flight under it.');
    g = g || B.guess(rows);
    var r = B.stays(rows, g, { station: table && table.rows === rows ? table.want : '' });
    if (!r.stays.length) throw new Error('We read the columns, but found no plane with a time we could use. ' + (r.bad[0] ? 'The first row says: ' + r.bad[0] + '.' : ''));
    var was = own; table = { rows: rows, g: g, station: r.station, perFlight: r.perFlight, want: table && table.rows === rows ? table.want : '' }; S = r.stays; notes = r.notes; bad = r.bad; own = true; pins = {};
    if (C.app) { if (!was) { GATES = copy(home.gates).map(function (x) { x.on = !!x.own; return x; }); G0 = 'home'; } H = home.H; }
    else { var m = B.makeGates(S); GATES = m.gates.map(function (x) { x.on = true; return x; }); G0 = m.from; H = null; }
    read(); run(); track('sandbox_schedule', { planes: S.length < 30 ? 'under 30' : S.length < 100 ? '30-99' : '100 or more' });
    $('.sb-read').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  async function file(f) {
    try {
      if (!f) return; if (f.size > 6e6) throw new Error('That file is over 6 MB. One day at one airport is what this needs.');
      box.classList.add('busy');
      if (/\.xls$/i.test(f.name)) throw new Error('That is the old .xls format. Save it as .xlsx or CSV and drop it again.');
      if (/\.xlsx$/i.test(f.name)) { var sheets = await B.readXlsx(await f.arrayBuffer()), best = null; sheets.forEach(function (r) { if (r.length < 2) return; var g = B.guess(r); if (!best || g.score > best.g.score) best = { r: r, g: g }; }); take(best && best.r, best && best.g); }
      else take(B.readText(await f.text()));
    } catch (e) { fail(e); }
  }
  function save(name, text) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }

  shell();
  box.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) { sel = b.dataset.id; draw(); if (innerWidth < 900 || b.classList.contains('link')) $('.sb-main').scrollIntoView({ block: innerWidth < 900 ? 'end' : 'nearest' }); return; }
    if (b.dataset.to) { var i = at(), s = P.S[i]; pins[s.key] = b.dataset.to; sel = String(s.key); run(true); track('sandbox_move'); return; }
    var d = b.dataset.do;
    if (d === 'home') { $('.sb-paste').hidden = true; $('.sb-err').hidden = true; start(); }
    else if (d === 'paste') { $('.sb-paste').hidden = !$('.sb-paste').hidden; if (!$('.sb-paste').hidden) $('.sb-paste textarea').focus(); }
    else if (d === 'read') { try { take(B.readText($('.sb-paste textarea').value)); $('.sb-paste').hidden = true; } catch (x) { fail(x); } }
    else if (d === 'example') save('gatedesk-example-schedule.csv', B.HEAD.join(',') + '\r\n' + sample().rows.slice(0, 30).map(function (r) { return [r.al, r.fin, r.from, r.a == null ? '' : B.hm(r.a), r.fout, r.to, r.d == null ? '' : B.hm(r.d), r.ty, '', ''].join(','); }).join('\r\n') + '\r\n');
    else if (d === 'csv') { save('gate-plan.csv', P.csv()); track('sandbox_download'); }
    else if (d === 'unpin') { pins = {}; run(true); }
    else if (d === 'unpin1') { delete pins[P.S[at()].key]; run(true); }
    else if (d === 'gates') { $('.sb-gates').open = true; $('.sb-gates').scrollIntoView({ behavior: 'smooth' }); }
  });
  box.addEventListener('change', function (e) {
    var t = e.target;
    if (t.type === 'file') { file(t.files[0]); t.value = ''; return; }
    if (t.dataset.col) { if (t.value === '') delete table.g.cols[t.dataset.col]; else table.g.cols[t.dataset.col] = +t.value; try { take(table.rows, table.g); } catch (x) { fail(x); } return; }
    if ('station' in t.dataset) { table.want = t.value.trim().toUpperCase(); try { take(table.rows, table.g); } catch (x) { fail(x); } return; }
    var f = t.dataset.f; if (!f) return;
    var g = GATES[+t.closest('tr').dataset.i]; if (f === 'on') g.on = t.checked; else { var v = Math.max(0, Math.min(120, Math.round(+t.value || 0))); g[f] = v; if (f === 'plan') g.least = Math.min(g.least, v); if (f === 'least') g.plan = Math.max(g.plan, v); var tr = t.closest('tr'); tr.querySelector('[data-f=plan]').value = g.plan; tr.querySelector('[data-f=least]').value = g.least; }
    run(true);
  });
  box.addEventListener('submit', function (e) {
    e.preventDefault(); var x = e.target.querySelector('input'), have = {}; GATES.forEach(function (g) { have[g.g] = 1; });
    x.value.toUpperCase().split(/[\s,;]+/).forEach(function (w) {
      var m = /^([A-Z]*)(\d{1,3})-([A-Z]*)(\d{1,3})$/.exec(w), names = [];
      if (m && (m[3] === m[1] || !m[3]) && +m[4] >= +m[2] && +m[4] - +m[2] < 80) for (var k = +m[2]; k <= +m[4]; k++) names.push(m[1] + k); else if (/^[A-Z0-9]{1,6}$/.test(w)) names.push(w);
      names.forEach(function (n) { if (!have[n] && GATES.length < 300) { have[n] = 1; GATES.push({ g: n, cap: 1, plan: B.PLAN, least: B.LEAST, on: true }); } });
    });
    x.blur(); run(true);
  });
  var drop = $('.sb-drop');
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.querySelector('input').click(); } });
  ['dragenter', 'dragover'].forEach(function (n) { addEventListener(n, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); drop.classList.add('over'); } }); });
  addEventListener('dragleave', function (e) { if (!e.relatedTarget) drop.classList.remove('over'); });
  addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); drop.classList.remove('over'); file(e.dataTransfer.files[0]); } });
  window.__sb = function () { return { P: P, S: S, G: GATES, cmp: cmp }; };
  start();
})();
