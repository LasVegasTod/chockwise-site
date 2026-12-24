/* The schedule sandbox: read an airline's day (CSV, a paste from a spreadsheet, or Excel), give every plane a gate and say
   why. All of it happens in the browser: nothing is uploaded or saved. gatedesk.io/sandbox runs it on a made-up day;
   the client app (schedule_sandbox.py) runs it on real gates and real late records. */
(function (root) {
  'use strict';
  var STEPS = [0, 5, 10, 15, 25, 40, 60, 90], LATE = 4;            // schedule_sandbox.py STEPS; STEPS[4] = 25
  var DAY = 1440, MAX_ROWS = 1500, LONG = 240, PLAN = 15, LEAST = 8;
  var LEAD = [35, 50, 60, 90, 90], TURN = [25, 35, 50, 60, 75], AFTER = 45;   // before leaving; shortest turn; after arriving
  var SIZE = ['regional jet', 'narrow-body', '757/767', 'wide-body', '747/A380'];
  // a flight with no record of its own: every departure at eight big airports, autumn 2026
  var USUAL = { n: 0, s: [.38, .30, .25, .21, .16, .11, .07, .04] };

  // ------------------------------------------------------------------ small things
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var hm = function (m) { var x = ((m % DAY) + DAY) % DAY; return pad(Math.floor(x / 60)) + ':' + pad(x % 60); };
  var pct = function (x) { return Math.round(x * 100) + '%'; };
  var dur = function (m) { return m < 90 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); };
  var odds = function (w) { return w < .03 ? 'almost never' : w > .9 ? 'nearly every day' : w > .45 ? 'about ' + Math.round(w * 10) + ' days in 10' : 'about 1 day in ' + Math.round(1 / w); };
  var list = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  var clean = function (s, n) { return String(s == null ? '' : s).replace(/[\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 40); };
  var flightNo = function (s) { s = clean(s, 12).toUpperCase().replace(/\s/g, ''); return /^[A-Z0-9]{2}0*\d{1,4}[A-Z]?$/.test(s) ? s.slice(0, 2) + s.slice(2).replace(/^0+(?=\d)/, '') : s; };

  // the size of a plane from any of its usual names: B738, 73H, 737-800, A321neo, E75L, CRJ9
  function rank(t) {
    t = clean(t, 24).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!t) return null;
    if (/WIDE/.test(t)) return 3;
    if (/NARROW/.test(t)) return 1;
    if (/REGIONAL|^RJ$/.test(t)) return 0;
    if (/^(B?748|7478|747LCF|A?38[08])/.test(t)) return 4;
    if (/^B?74/.test(t)) return 3;
    if (/^(B?77|B?78|A?33|A?34|A?35|IL9|7[78]|3[345])/.test(t) && !/^73/.test(t)) return 3;
    if (/^(B?75|B?76|A?30[06]|A?310|7[56])/.test(t)) return 2;
    if (/^(B?73|B?72|B?71|7M|B?3[789]M|73|A?31[89]|A?32|A?(19|20|21)N|32|31[89]|A?22[013]|22[0-3]|BCS|CS[13]|MAX|MD[89]|E?29|E19[05]E2|C919|MC2)/.test(t)) return 1;
    if (/^(E|CR|C?RJ|AT|DH|Q4|DASH|SF|ERJ|EMB|EM|J3|F[17]0|BE|PC|C208|S20)/.test(t)) return 0;
    return null;
  }

  // ------------------------------------------------------------------ reading a file
  function readText(text) {
    text = String(text || '').replace(/^\ufeff/, '');
    var first = text.split(/\r?\n/).filter(function (l) { return l.trim(); })[0] || '';
    var sep = ['\t', ';', ','].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim(); }); });
  }
  // Excel (.xlsx): a zip of XML files. Returns every sheet's rows; dates and times stay numbers (days since 1900)
  async function readXlsx(buf) {
    var v = new DataView(buf), n = buf.byteLength, end = -1, files = {}, total = 0;
    for (var i = n - 22; i >= Math.max(0, n - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('That doesn’t look like an Excel .xlsx file. Save it as .xlsx or CSV and try again.');
    var at = v.getUint32(end + 16, true), count = v.getUint16(end + 10, true), dec = new TextDecoder();
    for (i = 0; i < count && at + 46 <= n; i++) {
      var nl = v.getUint16(at + 28, true), name = dec.decode(new Uint8Array(buf, at + 46, nl));
      files[name] = { how: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), big: v.getUint32(at + 24, true), at: v.getUint32(at + 42, true) };
      at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    var get = async function (name) {
      var f = files[name]; if (!f) return null;
      total += f.big; if (total > 60e6) throw new Error('That file is too big to read here.');
      var from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, from, f.size);
      if (f.how === 0) return new DOMParser().parseFromString(dec.decode(raw), 'text/xml');
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t open Excel files. Save it as CSV, or paste the cells.');
      return new DOMParser().parseFromString(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(), 'text/xml');
    };
    var tag = function (el, t) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', t)); };
    var say = function (el) { return tag(el, 't').map(function (t) { return t.textContent; }).join(''); };
    var ss = await get('xl/sharedStrings.xml'), words = ss ? tag(ss, 'si').map(say) : [], out = [];
    var names = Object.keys(files).filter(function (k) { return /^xl\/worksheets\/[^/]+\.xml$/.test(k); }).sort(function (a, b) { return a.length - b.length || (a < b ? -1 : 1); }).slice(0, 12);
    for (i = 0; i < names.length; i++) {
      var x = await get(names[i]);
      out.push(tag(x, 'row').slice(0, MAX_ROWS + 40).map(function (r) {
        var line = [];
        tag(r, 'c').forEach(function (c) {
          var col = 0, m = /^([A-Z]+)/.exec(c.getAttribute('r') || ''), t = c.getAttribute('t'), val = tag(c, 'v')[0];
          if (m) { for (var k = 0; k < m[1].length; k++) col = col * 26 + m[1].charCodeAt(k) - 64; col--; } else col = line.length;
          if (col > 120) return;
          line[col] = t === 's' ? words[+(val ? val.textContent : -1)] || '' : t === 'inlineStr' ? say(c) : val ? val.textContent : '';
        });
        for (var k = 0; k < line.length; k++) if (line[k] == null) line[k] = '';
        return line;
      }).filter(function (l) { return l.some(function (c) { return String(c).trim(); }); }));
    }
    return out;
  }

  // a time of day, with its date if there is one -> {m, d} (d = days since 1970), else null
  function time(x) {
    var s = clean(x, 40), m, d = null, plus = 0;
    if (!s) return null;
    if (s === '0') return { m: 0, d: null };
    if (/^\d*\.\d+$/.test(s) || /^\d{5}$/.test(s) && +s > 30000) {            // Excel: days since 1900, or a part of a day
      var f = parseFloat(s); if (f >= 1 && (f < 30000 || f > 80000)) return null;
      m = Math.round((f % 1) * DAY); d = f >= 1 ? Math.floor(f) - 25569 : null;
      if (m >= DAY) { m -= DAY; if (d != null) d++; }
      return { m: m, d: d };
    }
    var day = date(s); if (day != null) { d = day; s = s.replace(/^\S+?(?=[T ])[T ]?/, ''); }
    if ((m = /\+\s*(\d)\s*$/.exec(s))) { plus = +m[1]; s = s.slice(0, m.index).trim(); }
    m = /^(\d{1,2})[:.h](\d\d)(?::\d\d)?(?:\.\d+)?\s*([ap])?\.?m?\.?\s*(?:z|utc|[+-]\d\d:?\d\d)?$/i.exec(s) || /^(\d{1,2})(\d\d)\s*([ap])?m?z?$/i.exec(s) || /^(\d{1,2})()\s*([ap])m?$/i.exec(s);
    if (!m) return null;
    var h = +m[1], n = +(m[2] || 0), ap = (m[3] || '').toLowerCase();
    if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === 'p' ? 12 : 0); }
    if (h > 24 || n > 59 || h === 24 && n) return null;
    return { m: h * 60 + n + plus * DAY, d: d };
  }
  function date(x) {
    var s = clean(x, 40), m;
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 80000) return Math.floor(+s) - 25569;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?=$|[T ])/.exec(s))) return Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?=$|[T ])/.exec(s))) { var y = +m[3] < 100 ? 2000 + +m[3] : +m[3], a = +m[1], b = +m[2]; if (a > 12) { a = b; b = +m[1]; } return Date.UTC(y, a - 1, b) / 864e5; }
    if ((m = /^(\d{1,2})[- ]?([a-z]{3})[a-z]*[- ,]*(\d{2,4})(?=$|[T ])/i.exec(s))) { var k = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()); if (k >= 0 && k % 3 === 0) return Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], k / 3, +m[1]) / 864e5; }
    return null;
  }
  var KIND = {
    time: function (x) { return !!time(x); }, place: function (x) { return /^[A-Za-z]{3,4}$/.test(clean(x)); },
    flight: function (x) { return /^([A-Z0-9]{2,3}\s?)?\d{1,4}[A-Z]?$/i.test(clean(x)); }, plane: function (x) { return rank(x) != null; },
    date: function (x) { return date(x) != null; }, word: function (x) { return /^[A-Za-z]/.test(clean(x)); }, share: function (x) { var v = parseFloat(x); return v >= 0 && v <= 100; }, any: function (x) { return !!clean(x); }
  };
  // field -> [its name, the kind of thing in the column, header words that mean it (most telling first)]
  var FIELD = {
    fin: ['Arriving flight', 'flight', 'arrives_as arriving_flight arrival_flight arr_flight flight_in inbound inbound_flight in_flight arr_flt flt_in inbound_flt arr_flight_no arrival_flight_number'],
    fout: ['Leaving flight', 'flight', 'leaves_as departing_flight departure_flight dep_flight flight_out outbound outbound_flight out_flight dep_flt flt_out outbound_flt dep_flight_no departure_flight_number'],
    flight: ['Flight', 'flight', 'flight flight_number flight_no flight_num flt flt_no flt_num flt_nbr number ident flight_id'],
    from: ['From', 'place', 'from origin orig dep_station departure_station dep_airport departure_airport origin_airport dep_stn dep arr_from inbound_from departure'],
    to: ['To', 'place', 'to destination dest arr_station arrival_station arr_airport arrival_airport destination_airport arr_stn arr dep_to outbound_to arrival'],
    sta: ['Arrives at', 'time', 'arrival arrives arrival_time arr_time arr sta scheduled_arrival scheduled_in time_in in eta on_block arrival_local arr_local sta_local arrives_at'],
    std: ['Leaves at', 'time', 'departure departs leaves departure_time dep_time dep std scheduled_departure scheduled_out time_out out etd off_block departure_local dep_local std_local leaves_at'],
    way: ['Arrival or departure', 'word', 'direction type_of_movement movement a_d arr_dep ad in_out'],
    when: ['Time', 'time', 'time scheduled scheduled_time local_time sched_time schedule'],
    date: ['Date', 'date', 'date flight_date day dep_date departure_date op_date operating_date schedule_date'],
    type: ['Aircraft', 'plane', 'aircraft aircraft_type ac_type a_c_type a_c equipment equip eqp eqt type fleet sub_fleet subfleet plane iata_type icao_type aircraft_code'],
    tail: ['Tail', 'any', 'tail tail_number tail_no registration reg ship ship_no nose nose_number aircraft_registration'],
    gate: ['Gate', 'any', 'gate stand assigned_gate gate_number bay position dep_gate arr_gate'],
    airline: ['Airline', 'word', 'airline carrier al operator marketing_carrier airline_code carrier_code'],
    late: ['% of days 25+ min late', 'share', 'late late_pct pct_late percent_late late_25 share_late late_share']
  };
  var norm = function (s) { return clean(s, 60).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^scheduled_|_(local|lt|utc)$/g, function (x) { return x === 'scheduled_' ? '' : ''; }); };
  // {head: the row the names are on, cols: {field: column}, score}
  function guess(rows) {
    var best = { head: 0, cols: {}, score: -1 };
    for (var h = 0; h < Math.min(12, rows.length - 1); h++) {
      var names = rows[h].map(norm), body = rows.slice(h + 1, h + 61), cols = {}, used = {}, score = 0;
      Object.keys(FIELD).forEach(function (f) {
        var words = FIELD[f][2].split(' '), ok = KIND[FIELD[f][1]];
        for (var w = 0; w < words.length && !(f in cols); w++) for (var c = 0; c < names.length; c++) {
          if (names[c] !== words[w] && names[c] !== norm('scheduled ' + words[w]) || used[c]) continue;
          var full = body.filter(function (r) { return clean(r[c]); }), good = full.filter(function (r) { return ok(r[c]); });
          if (full.length && good.length < full.length * .6) continue;
          cols[f] = c; used[c] = 1; score += f === 'sta' || f === 'std' || f === 'when' ? 3 : 1; break;
        }
      });
      if (score > best.score) best = { head: h, cols: cols, score: score };
    }
    return best;
  }

  // the rows as planes on the ground -> {stays, notes, bad, station}. A row is one plane's visit (in and out) or one flight
  function stays(rows, g, opt) {
    opt = opt || {};
    var C = g.cols, body = rows.slice(g.head + 1), notes = [], bad = [], cell = function (r, f) { return f in C ? clean(r[C[f]]) : ''; };
    if (body.length > MAX_ROWS) throw new Error('That is ' + body.length + ' rows; the most here is ' + MAX_ROWS + '. One day at one airport is what this needs.');
    var perFlight = !('fin' in C) && !('fout' in C) && ('flight' in C || 'way' in C || 'when' in C);
    if (!('sta' in C) && !('std' in C) && !('when' in C)) throw new Error('We couldn’t find a column with arrival or departure times. Name the columns on the first line, for example: ' + HEAD.join(', ') + '.');
    var station = clean(opt.station || '', 4).toUpperCase();
    if (perFlight && !station && 'from' in C && 'to' in C) {
      var n = {}; body.forEach(function (r) { [cell(r, 'from'), cell(r, 'to')].forEach(function (p) { p = p.toUpperCase(); if (p) n[p] = (n[p] || 0) + 1; }); });
      station = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0] || '';
    }
    var al = function (r, f) { var x = cell(r, 'airline').toUpperCase(); if (/^[A-Z0-9]{2}$/.test(x)) return x; var m = /^([A-Z][A-Z0-9]|\d[A-Z])\d/.exec(f || ''); return m ? m[1] : x.slice(0, 12); };
    var number = function (r, x) { x = flightNo(x); var a = cell(r, 'airline').toUpperCase(); return /^\d+$/.test(x) ? (/^[A-Z0-9]{2}$/.test(a) ? a : '') + x.replace(/^0+(?=\d)/, '') : x; };
    var base = {}, moves = [];
    body.forEach(function (r, i) {
      var line = g.head + 2 + i, ty = cell(r, 'type'), k = rank(ty), day = 'date' in C ? date(cell(r, 'date')) : null, o;
      var t = function (f) { var x = cell(r, f); if (!x) return null; var y = time(x); if (!y) { bad.push('line ' + line + ': “' + x + '” isn’t a time'); return undefined; } if (y.d == null && day != null) y.d = day; if (y.d != null) base[y.d] = (base[y.d] || 0) + 1; return y; };
      var also = { ty: ty, r: k, tail: cell(r, 'tail').toUpperCase(), g: cell(r, 'gate').toUpperCase().replace(/\s/g, ''), line: line, late: 'late' in C && cell(r, 'late') !== '' ? parseFloat(cell(r, 'late')) : null };
      if (perFlight) {
        var way = cell(r, 'way').toLowerCase(), f = cell(r, 'from').toUpperCase(), to = cell(r, 'to').toUpperCase();
        var into = way ? /^(a|in)/.test(way) : to === station, w = into ? ('sta' in C ? 'sta' : 'when') : ('std' in C ? 'std' : 'when');
        if (!way && to !== station && f !== station) { bad.push('line ' + line + ': ' + (f || '?') + ' to ' + (to || '?') + ' doesn’t touch ' + station); return; }
        o = t(w); if (!o) { if (o === null) bad.push('line ' + line + ': no time'); return; }
        var no = number(r, cell(r, 'flight'));
        moves.push(Object.assign({ into: into, t: o, no: no, other: into ? f : to, al: al(r, no) }, also));
      } else {
        var a = t('sta'), d = t('std'); if (a === undefined || d === undefined) return;
        if (!a && !d) { bad.push('line ' + line + ': no time'); return; }
        var fi = number(r, cell(r, 'fin')), fo = number(r, cell(r, 'fout'));
        moves.push(Object.assign({ a: a, d: d, fin: fi, fout: fo, from: cell(r, 'from').toUpperCase(), to: cell(r, 'to').toUpperCase(), al: al(r, fo || fi) }, also));
      }
    });
    var days = Object.keys(base).sort(function (x, y) { return base[y] - base[x] || x - y; }), zero = days.length ? +days[0] : null;
    if (days.length > 1) notes.push('Your file covers ' + days.length + ' dates. We planned ' + new Date(zero * 864e5).toUTCString().slice(0, 11) + ', the one with the most flights, with the planes that stay over from the night before.');
    var abs = function (t) { return t ? t.m + (t.d != null && zero != null ? (t.d - zero) * DAY : 0) : null; };
    var out = [];
    if (perFlight) {
      var A = [], D = [];
      moves.forEach(function (m) { m.at = abs(m.t); (m.into ? A : D).push(m); });
      var by = function (x, y) { return x.at - y.at; }; A.sort(by); D.sort(by);
      var join = function (a, d) { a.used = d.used = 1; out.push({ fin: a.no, fout: d.no, from: a.other, to: d.other, a: a.at, d: d.at, ty: a.ty || d.ty, r: a.r != null ? a.r : d.r, tail: a.tail || d.tail, g: d.g || a.g, al: d.al || a.al, late: d.late, line: d.line }); };
      var tails = 0, types = 0;
      A.forEach(function (a) { if (!a.tail) return; var d = D.filter(function (x) { return !x.used && x.tail === a.tail && x.at > a.at; })[0]; if (d) { join(a, d); tails++; } });
      A.forEach(function (a) { if (a.used) return; var k = a.r == null ? 1 : a.r; var d = D.filter(function (x) { return !x.used && !(x.tail && a.tail) && x.al === a.al && (x.ty === a.ty || !x.ty || !a.ty) && x.at - a.at >= TURN[k] && x.at - a.at <= 360; })[0]; if (d) { join(a, d); types++; } });
      if (types) notes.push(types + ' arrival' + (types > 1 ? 's were' : ' was') + ' matched to the next departure on the same type of aircraft' + (tails ? ', because the rows had no tail number in common' : ', because the file has no tail numbers') + '.');
      A.concat(D).forEach(function (m) { if (!m.used) out.push({ fin: m.into ? m.no : '', fout: m.into ? '' : m.no, from: m.into ? m.other : '', to: m.into ? '' : m.other, a: m.into ? m.at : null, d: m.into ? null : m.at, ty: m.ty, r: m.r, tail: m.tail, g: m.g, al: m.al, late: m.late, line: m.line }); });
    } else moves.forEach(function (m) { var a = abs(m.a), d = abs(m.d); if (a != null && d != null && d <= a) { if (a - d < 720 && a - d > 0 && a < 1200) { bad.push('line ' + m.line + ': leaves at ' + hm(d) + ', before it arrives at ' + hm(a)); return; } d += DAY; } out.push({ fin: m.fin, fout: m.fout, from: m.from, to: m.to, a: a, d: d, ty: m.ty, r: m.r, tail: m.tail, g: m.g, al: m.al, late: m.late, line: m.line }); });
    var f = finish(out);
    return { stays: f.stays, notes: notes.concat(f.notes), bad: bad, station: station, perFlight: perFlight };
  }

  // planes with one end or no type filled in, in order, with what was assumed
  function finish(out) {
    var notes = [];
    var noType = 0, over = 0, nodep = 0;
    out = out.filter(function (s) {
      if (s.r == null) { s.r = 1; noType++; }
      if (s.a == null) { s.half = 1; if (s.d < 600) { s.a = Math.min(0, s.d - LEAD[s.r]); s.over = 1; over++; } else s.a = s.d - LEAD[s.r]; }
      if (s.d == null) { s.half = 1; if (s.a >= 1140) { s.d = DAY + 300; s.over = 1; over++; } else { s.d = s.a + LEAD[s.r]; nodep++; } }
      return s.d > 0 && s.a < DAY;
    }).sort(function (x, y) { return x.a - y.a || x.d - y.d; });
    if (over) notes.push(over + ' plane' + (over > 1 ? 's have' : ' has') + ' only an arrival or only a departure here and ' + (over > 1 ? 'were' : 'was') + ' taken to spend the night here.');
    if (nodep) notes.push(nodep + ' arrival' + (nodep > 1 ? 's have' : ' has') + ' no departure we could match; each keeps its gate about ' + LEAD[1] + ' min.');
    if (noType) notes.push(noType + ' plane' + (noType > 1 ? 's have' : ' has') + ' no aircraft type we know; counted as narrow-bodies.');
    out.forEach(function (s, i) { s.id = i; if (s.late != null && !(s.late >= 0 && s.late <= 100)) s.late = null; });
    return { stays: out, notes: notes };
  }

  // the fewest gates the day needs: the most planes on the ground at once, each with the time a gate needs before the next
  function peak(S, least) {
    var ev = [], now = 0, top = 0, at = 0;
    S.forEach(function (s) { ev.push([s.a, 1], [s.d + (least == null ? LEAST : least), -1]); });
    ev.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
    ev.forEach(function (e) { now += e[1]; if (now > top) { top = now; at = Math.max(0, e[0]); } });
    return { n: top, at: at };
  }
  // gates when none were given: the ones named in the file, else as many as the day needs and one spare
  function makeGates(S) {
    var cap = {}; S.forEach(function (s) { if (s.g) cap[s.g] = Math.max(cap[s.g] || 0, s.r); });
    var names = Object.keys(cap).sort(function (a, b) { return a.localeCompare(b, 'en', { numeric: true }); });
    if (names.length >= 2) return { from: 'file', gates: names.map(function (g) { return { g: g, cap: cap[g], plan: PLAN, least: LEAST, pri: 0 }; }) };
    var n = peak(S, PLAN).n + 1, big = [4, 3, 2].map(function (k) { return [k, S.filter(function (s) { return s.r >= k; })]; }), out = [];
    var wide = Math.max(big[1][1].length ? peak(big[1][1], PLAN).n : 0, big[2][1].length ? peak(big[2][1], PLAN).n : 0), top = big[0][1].length ? 4 : big[1][1].length ? 3 : 2;
    for (var i = 0; i < n; i++) out.push({ g: String(i + 1), cap: i < wide ? top : 1, plan: PLAN, least: LEAST, pri: 0 });
    return { from: 'made', gates: out };
  }

  // ------------------------------------------------------------------ how late a flight runs
  function record(s, H) {
    if (s.late != null) { var p = Math.min(.95, s.late / 100), k = p / USUAL.s[LATE]; return { s: USUAL.s.map(function (x) { return Math.min(.97, x * k); }), n: 0, kind: 'file' }; }
    var r = H && H.out && s.fout && H.out[s.fout];
    if (r) return { s: r.s, n: r.n, sp: r.sp, kind: 'own' };
    r = H && H.to && s.to && H.to[s.to];
    if (r) return { s: r.s, n: r.n, kind: 'place' };
    if (H && H.all) return { s: H.all.s, n: H.all.n, kind: 'airport' };
    return { s: USUAL.s, n: 0, kind: 'usual' };
  }
  // the share of days it leaves more than m minutes late
  function later(r, m) {
    if (m < 0) return m <= -6 ? 1 : 1 - (1 - r.s[0]) * (6 + m) / 6;
    for (var i = 1; i < STEPS.length; i++) if (m <= STEPS[i]) return r.s[i - 1] + (r.s[i] - r.s[i - 1]) * (m - STEPS[i - 1]) / (STEPS[i] - STEPS[i - 1]);
    return Math.max(0, r.s[7] * (1 - (m - 90) / 120));
  }
  function lateOn(r, share) { for (var m = 0; m < 180; m += 5) if (later(r, m) <= share) return m; return 180; }   // minutes late it stays under on all but `share` of days

  function Plan(S, gates, H, opt) {
    opt = opt || {};
    var P = this; P.S = S; P.G = gates; P.H = H || null; P.by = {};
    gates.forEach(function (x, i) { x.i = i; P.by[x.g] = x; });
    P.rec = S.map(function (s) { return s.leg === 'in' ? { s: [0, 0, 0, 0, 0, 0, 0, 0], n: 0, kind: 'tow' } : record(s, H); });
    P.early = S.map(function (s) { var r = H && H.in && s.leg !== 'out' && H.in[s.fin]; return r && r.e >= 5 ? r.e : 0; });
    P.wait = P.rec.map(function (r) { var t = []; for (var k = -40; k <= 240; k++) { var m = 0; for (var q = 2; q < 130; q += 5) m += later(r, k + q) * 5; t.push(m); } return t; });
    P.at = S.map(function (s) { return s.pin != null && P.by[s.pin] ? P.by[s.pin].i : -1; });
    P.on = gates.map(function () { return []; });
    P.at.forEach(function (g, i) { if (g >= 0) P.on[g].push(i); });
    P.on.forEach(function (l) { P.sort(l); });
  }
  Plan.prototype.sort = function (l) { var S = this.S; l.sort(function (x, y) { return S[x].a - S[y].a; }); };
  Plan.prototype.fits = function (i, g) { var s = this.S[i], x = this.G[g]; return s.r <= x.cap && !(x.only && x.only.length && x.only.indexOf(s.al) < 0); };
  // B comes to a gate after A has left it: the room it has, the chance it waits, and about how long
  Plan.prototype.pair = function (A, B, g) {
    var x = this.G[g], gap = this.S[B].a - this.S[A].d, room = gap - x.plan - this.early[B];
    return { gap: gap, room: room, hard: gap < x.least, w: later(this.rec[A], room), m: this.wait[A][Math.max(-40, Math.min(240, room)) + 40] };
  };
  Plan.prototype.pairCost = function (A, B, g) { var p = this.pair(A, B, g); if (p.gap > 420) return 0; return p.w * 14 + p.m * .7 + (p.gap < this.G[g].plan ? 14 : 0); };
  // planes in the way of i at gate g: there at the same time, too soon either side, or on the stand it shares
  Plan.prototype.inWay = function (i, g) {
    var S = this.S, s = S[i], x = this.G[g], out = [], P = this;
    this.on[g].forEach(function (j) { if (j !== i && S[j].a < s.d + x.least && S[j].d + x.least > s.a) out.push(j); });
    (x.stand || []).forEach(function (p) { var y = P.by[p]; if (y) P.on[y.i].forEach(function (j) { if (j !== i && S[j].a < s.d && S[j].d > s.a && (s.r >= 3 || S[j].r >= 3 || (x.one || []).indexOf(p) >= 0)) out.push(j); }); });
    return out;
  };
  Plan.prototype.gateCost = function (g) {
    var l = this.on[g], x = this.G[g], c = 0;
    for (var k = 0; k < l.length; k++) { c += (x.cap - this.S[l[k]].r) * 2.2 + (x.pri || 0) * 9; if (k) c += this.pairCost(l[k - 1], l[k], g); }
    return c;
  };
  Plan.prototype.put = function (i, g) { var was = this.at[i]; if (was >= 0) this.on[was].splice(this.on[was].indexOf(i), 1); this.at[i] = g; if (g >= 0) { this.on[g].push(i); this.sort(this.on[g]); } };
  Plan.prototype.none = function (i) { return [450, 600, 1100, 2400, 2800][this.S[i].r]; };     // a long-haul flight without a gate is the last thing to accept
  Plan.prototype.solve = function (tries, seed) {
    var P = this, S = P.S, n = S.length, G = P.G.length; if (!n || !G) return P;
    var x = seed || 7, rnd = function () { x = (x * 16807) % 2147483647; return x / 2147483647; };
    var fit = S.map(function (s, i) { var f = []; for (var g = 0; g < G; g++) if (P.fits(i, g)) f.push(g); return f; }), free = [];
    S.forEach(function (s, i) { if (s.pin == null || !P.by[s.pin]) free.push(i); });
    free.filter(function (i) { return P.at[i] < 0; }).sort(function (a, b) { return S[b].r - S[a].r || S[a].a - S[b].a; }).forEach(function (i) {
      var best = null; fit[i].forEach(function (g) { if (P.inWay(i, g).length) return; var was = P.gateCost(g); P.put(i, g); var c = P.gateCost(g) - was; P.put(i, -1); if (!best || c < best[0]) best = [c, g]; });
      if (best) P.put(i, best[1]);
    });
    var total = function () { var c = 0; for (var g = 0; g < G; g++) c += P.gateCost(g); P.at.forEach(function (g, i) { if (g < 0) c += P.none(i); }); return c; };
    var cur = total(), best = cur, keep = P.at.slice(), N = tries || Math.min(160000, 20000 + n * 900);
    for (var t = 0; t < N && free.length; t++) {
      var T = 26 * Math.pow(1 - t / N, 2) + .15, i = free[Math.floor(rnd() * free.length)];
      if (rnd() < .25) { for (var k = 0; k < 6; k++) { var z = free[Math.floor(rnd() * free.length)]; if (P.at[z] < 0) { i = z; break; } } }
      if (!fit[i].length) continue;
      var g = fit[i][Math.floor(rnd() * fit[i].length)], home = P.at[i]; if (g === home) continue;
      var hit = P.inWay(i, g); if (hit.length > 3 || hit.some(function (j) { return S[j].pin != null; })) continue;
      var touched = {}, back = [[i, home]], was = 0; touched[g] = 1; if (home >= 0) touched[home] = 1;
      hit.forEach(function (j) { touched[P.at[j]] = 1; back.push([j, P.at[j]]); });
      Object.keys(touched).forEach(function (q) { was += P.gateCost(+q); }); back.forEach(function (b) { if (b[1] < 0) was += P.none(b[0]); });
      hit.forEach(function (j) { P.put(j, -1); }); P.put(i, g);
      hit.forEach(function (j) { if (home >= 0 && P.fits(j, home) && !P.inWay(j, home).length) P.put(j, home); });
      var now = 0; Object.keys(touched).forEach(function (q) { now += P.gateCost(+q); }); back.forEach(function (b) { if (P.at[b[0]] < 0) now += P.none(b[0]); });
      if (now <= was || rnd() < Math.exp((was - now) / T)) { cur += now - was; if (cur < best - .01) { best = cur; keep = P.at.slice(); } }
      else { back.forEach(function (b) { P.put(b[0], -1); }); back.forEach(function (b) { if (b[1] >= 0) P.put(b[0], b[1]); }); }
    }
    P.at.forEach(function (g, i) { P.put(i, -1); }); keep.forEach(function (g, i) { if (g >= 0) P.put(i, g); });
    P.cost = best; return P;
  };
  Plan.prototype.numbers = function () {
    var P = this, w = 0, m = 0, none = 0, bad = {}, risky = 0;
    P.at.forEach(function (g, i) { if (g < 0) { none++; return; } if (!P.fits(i, g)) bad[i] = 1; P.inWay(i, g).forEach(function (j) { if (P.S[j].a < P.S[i].a || P.S[j].a === P.S[i].a && j < i) bad[i] = 1; }); });
    P.on.forEach(function (l, g) { for (var k = 1; k < l.length; k++) { if (bad[l[k]]) continue; var p = P.pair(l[k - 1], l[k], g); w += p.w; m += p.m; if (p.w >= .2) risky++; } });
    return { planes: P.S.length, none: none, bad: Object.keys(bad).length, wait: w, min: m, risky: risky, gates: P.on.filter(function (l) { return l.length; }).length };
  };

  // a day planned: tows a long sitter off its gate when somebody would otherwise have none
  function work(S, gates, H, opt) {
    opt = opt || {}; S = S.map(function (s, i) { return Object.assign({}, s, { id: i }); });
    var P = new Plan(S, gates, H).solve(opt.tries), tows = 0;
    for (var round = 0; opt.tow !== false && round < 6; round++) {
      var out = []; P.at.forEach(function (g, i) { if (g < 0 && gates.some(function (x, k) { return P.fits(i, k); })) out.push(i); });
      if (!out.length) break;
      var split = {}, can = function (i) { var s = P.S[i]; return !s.leg && s.pin == null && s.d - s.a >= LONG; };
      out.forEach(function (i) {
        var pool = can(i) ? [i] : []; if (!pool.length) for (var g = 0; g < gates.length; g++) if (P.fits(i, g)) P.inWay(i, g).forEach(function (j) { if (can(j) && !split[j]) pool.push(j); });
        pool.sort(function (a, b) { return (P.S[b].d - P.S[b].a) - (P.S[a].d - P.S[a].a); }); if (pool.length) split[pool[0]] = 1;
      });
      if (!Object.keys(split).length) break;
      var next = [];
      P.S.forEach(function (s, i) {
        var pin = s.pin; s = Object.assign({}, s, { was: P.at[i] >= 0 && !split[i] ? P.G[P.at[i]].g : null, pin: pin });
        if (!split[i]) { next.push(s); return; }
        tows++; var off = Math.max(0, s.a) + AFTER, on = s.d - Math.max(LEAD[s.r], 45);
        if (s.a > 0) next.push(Object.assign({}, s, { d: off, leg: 'in', whole: [s.a, s.d] }));
        if (s.d <= DAY + 120) next.push(Object.assign({}, s, { a: on, leg: 'out', whole: [s.a, s.d] }));
      });
      next.forEach(function (s, i) { s.id = i; });
      var Q = new Plan(next, gates, H); next.forEach(function (s, i) { if (s.was && Q.at[i] < 0 && Q.by[s.was]) Q.put(i, Q.by[s.was].i); });
      P = Q.solve(opt.tries);
    }
    P.tows = tows; return P;
  }
  // the same day as a person filling the board would do it: each plane as it comes to the first gate that is open
  function firstOpen(S, gates, H) {
    var P = new Plan(S.map(function (s) { return Object.assign({}, s, { pin: null }); }), gates, H);
    P.S.map(function (s, i) { return i; }).sort(function (a, b) { return S[a].a - S[b].a; }).forEach(function (i) { for (var g = 0; g < gates.length; g++) if (P.fits(i, g) && !P.inWay(i, g).length) { P.put(i, g); return; } });
    return P;
  }
  function asGiven(S, gates, H) {
    var P = new Plan(S.map(function (s) { return Object.assign({}, s, { pin: null }); }), gates, H);
    S.forEach(function (s, i) { if (s.g && P.by[s.g]) P.put(i, P.by[s.g].i); }); return P;
  }

  // ------------------------------------------------------------------ why
  var name = function (s) { return (s.leg === 'in' ? s.fin : s.fout || s.fin) || s.tail || 'the plane'; };
  var goes = function (s) { return name(s) + (s.fout && s.leg !== 'in' && s.to ? ' to ' + s.to : s.from && !(s.fout && s.leg !== 'in') ? ' from ' + s.from : ''); };
  Plan.prototype.lateWords = function (i, short) {
    var s = this.S[i], r = this.rec[i], p = pct(r.s[LATE]), of = r.n ? ' of ' + r.n + ' days' : ' of days';
    if (r.kind === 'own') return (short ? '' : goes(s) + ' ') + 'leaves 25 or more minutes late on ' + p + of;
    if (r.kind === 'file') return (short ? '' : goes(s) + ' ') + 'leaves 25 or more minutes late on ' + p + ' of days, by your file';
    if (r.kind === 'place') return 'flights to ' + s.to + ' leave 25 or more minutes late ' + p + ' of the time (' + name(s) + ' has too few days of its own)';
    if (r.kind === 'airport') return 'departures here run 25 or more minutes late ' + p + ' of the time (no record for ' + name(s) + ')';
    return 'we have no late record for ' + name(s) + ', so we count it as an ordinary flight: 25 or more minutes late on 1 day in 6';
  };
  // the planes before and after i at gate g
  Plan.prototype.beside = function (i, g) { var s = this.S[i], b = null, a = null, S = this.S; this.on[g].forEach(function (j) { if (j === i) return; if (S[j].a < s.a || S[j].a === s.a && j < i) b = j; else if (a == null) a = j; }); return [b, a]; };
  // {level: ok | risk | no, t: words, w: chance someone waits}, of plane i at gate g with everyone else where they are
  Plan.prototype.verdict = function (i, g) {
    var P = this, s = P.S[i], x = P.G[g], S = P.S;
    if (s.r > x.cap) return { level: 'no', t: 'takes nothing bigger than a ' + SIZE[x.cap] };
    if (!P.fits(i, g)) return { level: 'no', t: 'is kept for ' + list(x.only) };
    var hit = P.inWay(i, g);
    if (hit.length) {
      var j = hit[0], o = S[j], here = P.at[j] === g;
      if (!here) return { level: 'no', t: 'shares its stand with ' + P.G[P.at[j]].g + ', where ' + name(o) + ' is ' + hm(o.a) + '–' + hm(o.d), j: j };
      if (o.a < s.d && o.d > s.a) return { level: 'no', t: 'has ' + name(o) + ' on it ' + (o.a <= 0 ? 'until ' + hm(o.d) : hm(o.a) + '–' + (o.d >= DAY ? 'overnight' : hm(o.d))), j: j };
      return o.d <= s.a ? { level: 'no', t: name(o) + ' leaves it at ' + hm(o.d) + ', only ' + (s.a - o.d) + ' min before; the gate needs at least ' + x.least, j: j }
        : { level: 'no', t: name(o) + ' comes in at ' + hm(o.a) + ', only ' + (o.a - s.d) + ' min after; the gate needs at least ' + x.least, j: j };
    }
    var n = P.beside(i, g), before = n[0] != null ? P.pair(n[0], i, g) : null, after = n[1] != null ? P.pair(i, n[1], g) : null;
    var wb = before && before.gap < 420 ? before.w : 0, wa = after && after.gap < 420 ? after.w : 0, w = 1 - (1 - wb) * (1 - wa), t;
    if (w < .1) t = 'would work too';
    else if (wb >= wa && before.gap < x.plan) t = name(S[n[0]]) + ' leaves it only ' + before.gap + ' min before, and the gate usually needs ' + x.plan + ' to clear, so ' + name(s) + ' would wait ' + odds(wb);
    else if (wa > wb && after.gap < x.plan) t = name(S[n[1]]) + ' is due only ' + after.gap + ' min after, and the gate usually needs ' + x.plan + ' to clear, so it would wait ' + odds(wa);
    else if (wb >= wa) t = P.lateWords(n[0]) + ' and ' + (P.rec[n[0]].kind === 'place' || P.rec[n[0]].kind === 'airport' || P.rec[n[0]].kind === 'usual' ? name(S[n[0]]) + ' ' : '') + 'is due out only ' + before.gap + ' min before (it needs ' + x.plan + ' to clear), so ' + name(s) + ' would wait ' + odds(wb);
    else t = name(S[n[1]]) + ' is due ' + after.gap + ' min after (it needs ' + x.plan + ' to clear), and ' + P.lateWords(i) + ', so it would wait ' + odds(wa);
    return { level: w >= .2 ? 'risk' : 'ok', t: t, w: w, j: wb >= wa ? n[0] : n[1], side: wb >= wa ? 'before' : 'after', p: wb >= wa ? before : after };
  };
  // the nearest other time that would give a plane without a gate one, in words
  Plan.prototype.other = function (i) {
    var s = this.S[i], a = s.a, d = s.d, got = null;
    for (var k = 5; k <= 90 && !got; k += 5) [k, -k].forEach(function (m) {
      if (got || a <= 0 && m) return;
      s.a = a + m; s.d = d + m;
      for (var g = 0; g < this.G.length && !got; g++) if (this.fits(i, g) && !this.inWay(i, g).length) got = [m, this.G[g].g];
    }, this);
    s.a = a; s.d = d;
    return got ? 'It would fit at ' + got[1] + ' if it came ' + Math.abs(got[0]) + ' min ' + (got[0] > 0 ? 'later' : 'earlier') + ' (' + hm(a + got[0]) + '–' + hm(d + got[0]) + '). Otherwise it needs a remote spot.' : 'It needs a remote spot.';
  };
  // the choice for plane i in words: [{k, t}], the most telling first; and the other gates it could have had
  Plan.prototype.why = function (i) {
    var P = this, s = P.S[i], g = P.at[i], out = [], me = name(s), r = P.rec[i], others = [];
    P.G.forEach(function (x, k) { if (k !== g) others.push(Object.assign({ g: x.g, k: k }, P.verdict(i, k))); });
    if (g < 0) {
      var can = others.filter(function (o) { return P.S[i].r <= P.G[o.k].cap; });
      out.push({ k: 'none', t: can.length ? 'Every gate that takes ' + (s.ty || 'it') + ' is in use some time between ' + hm(s.a) + ' and ' + hm(s.d) + '. ' + P.other(i) : 'None of your gates takes a ' + SIZE[s.r] + '.' });
      return { lines: out, others: others };
    }
    var x = P.G[g], n = P.beside(i, g), after = n[1] != null ? P.pair(i, n[1], g) : null, before = n[0] != null ? P.pair(n[0], i, g) : null;
    var often = r.s[LATE] >= .22 && s.fout && s.leg !== 'in', nx = n[1] != null ? P.S[n[1]] : null, cap = function (t) { return t[0].toUpperCase() + t.slice(1); };
    if (s.towed) out.push({ k: 'tow', t: s.leg === 'in' ? 'It stays past midnight, so it is towed off to park once it is unloaded.' : 'It was parked away from the gates overnight and is towed on in time to board.' });
    else if (s.leg) out.push({ k: 'tow', t: s.leg === 'in' ? 'It sits here for ' + dur(s.whole[1] - Math.max(0, s.whole[0])) + ' and somebody else needs a gate, so it is towed off at ' + hm(s.d) + '.' : 'It is towed ' + (s.whole[0] <= 0 ? 'on' : 'back') + ' at ' + hm(s.a) + ', in time to board, so its gate could be used while it was parked.' });
    if (often) out.push({ k: 'late', t: cap(P.lateWords(i)) + '. ' + (!nx || after.gap >= 420 ? 'So nothing else is due at ' + x.g + ' behind it.' : after.w < .2 ? 'So the next plane here, ' + name(nx) + ', isn’t due until ' + dur(after.gap) + ' after it.' : 'The best we could do is ' + dur(after.gap) + ' before ' + name(nx) + ' comes in; ' + name(nx) + ' would still wait ' + odds(after.w) + '.') });
    if (r.kind === 'own' && r.sp >= .4 && r.s[LATE] >= .15) out.push({ k: 'place', t: 'On ' + pct(r.sp) + ' of its late days most other flights to ' + s.to + ' were late too, which points to ' + s.to + ' rather than the airline.' });
    // gates that were open but a bad bet because of who is before or after
    var passed = others.filter(function (o) { return o.level === 'risk' && P.G[o.k].cap - s.r < 2; }).sort(function (a, b) { var l = function (o) { return o.side === 'before' && P.G[o.k].plan <= o.p.gap ? P.rec[o.j].s[LATE] : 0; }; return l(b) - l(a) || b.w - a.w; });
    passed.slice(0, 2).forEach(function (o) { out.push({ k: 'not', g: o.g, t: 'Not ' + o.g + ': ' + o.t + '.' }); });
    if (before && before.gap < 420) {
      var t = name(P.S[n[0]]) + ' leaves ' + x.g + ' ' + dur(before.gap) + ' before it arrives; the gate usually needs ' + x.plan + ' to clear.';
      if (P.early[i]) t += ' ' + s.fin + ' usually parks ' + P.early[i] + ' min early, and that is counted too.';
      out.push({ k: before.w >= .2 ? 'risk' : 'before', t: t + (before.w >= .1 ? ' It would wait ' + odds(before.w) + '.' : '') });
    } else out.push({ k: 'before', t: before ? x.g + ' has been empty for hours when it arrives.' : s.a <= 0 ? 'It is already here from the night before.' : 'It is the first plane of the day at ' + x.g + '.' });
    if (!often) {
      if (nx && after.gap < 420) out.push({ k: after.w >= .2 ? 'risk' : 'after', t: name(nx) + ' comes in ' + dur(after.gap) + ' after it leaves' + (r.kind === 'own' ? '. ' + me + ' ' + P.lateWords(i, true) + (after.w < .2 ? ', so that is enough.' : ', so it would wait ' + odds(after.w) + '.') : after.w < .1 ? ', plenty for an ordinary flight.' : ', and would wait ' + odds(after.w) + '.') });
      else if (s.d < DAY) out.push({ k: 'after', t: 'Nothing else is due at ' + x.g + ' for the rest of ' + (nx ? 'the morning' : 'the day') + ', so a late departure holds nobody up.' });
    }
    if (s.r >= 2) { var big = P.G.filter(function (y) { return y.cap >= s.r; }).length; out.push({ k: 'size', t: big === 1 ? x.g + ' is your only gate that takes ' + (/^[aeio8]/i.test(s.ty) ? 'an ' : 'a ') + (s.ty || SIZE[s.r]) + '.' : x.g + ' is one of your ' + big + ' gates that take ' + (/^[aeio8]/i.test(s.ty) ? 'an ' : 'a ') + (s.ty || SIZE[s.r]) + '.' }); }
    else if (x.cap === s.r + 0 && P.G.some(function (y) { return y.cap >= 3; }) && x.cap < 3) out.push({ k: 'size', t: 'It leaves the wide-body gates open for the planes that need them.' });
    if (s.pin) out.unshift({ k: 'pin', t: 'You put it here; the plan was worked out around it.' });
    others.sort(function (a, b) { var l = { ok: 0, risk: 1, no: 2 }; return l[a.level] - l[b.level] || (a.w || 0) - (b.w || 0) || a.k - b.k; });
    return { lines: out, others: others };
  };
  // the flights whose record shaped the plan the most, each with one sentence
  Plan.prototype.top = function (n) {
    var P = this, got = [];
    P.S.forEach(function (s, i) {
      var r = P.rec[i], g = P.at[i]; if (g < 0 || s.leg === 'in' || !s.fout || r.s[LATE] < .22 || r.kind === 'usual' || r.kind === 'airport') return;
      var a = P.beside(i, g)[1], p = a != null ? P.pair(i, a, g) : null; if (p && p.w > .3) return;
      got.push({ i: i, v: r.s[LATE] * (1 + (r.sp || 0) * .3) + (p && p.gap < 420 ? .05 : 0), t: (r.kind === 'place' ? 'Flights to ' + s.to + ' leave' : goes(s) + ' leaves') + ' 25 or more minutes late ' + (r.kind === 'place' ? pct(r.s[LATE]) + ' of the time' : 'on ' + pct(r.s[LATE]) + (r.n ? ' of ' + r.n : ' of') + ' days') + ', so ' + (p && p.gap < 420 ? 'nothing is due at ' + P.G[g].g + ' for ' + dur(p.gap) + ' after ' + (r.kind === 'place' ? name(s) : 'it') : (r.kind === 'place' ? name(s) : 'it') + ' is the last plane at ' + P.G[g].g) + '.' });
    });
    return got.sort(function (a, b) { return b.v - a.v; }).slice(0, n || 5);
  };
  var HEAD = ['airline', 'arrives_as', 'from', 'arrival', 'leaves_as', 'to', 'departure', 'aircraft', 'tail', 'gate'];
  Plan.prototype.csv = function () {
    var P = this, q = function (x) { x = String(x == null ? '' : x); if (/^[=+\-@\t]/.test(x)) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    var rows = P.S.map(function (s, i) { return [s.al, s.leg === 'out' ? '' : s.fin, s.leg === 'out' ? '' : s.from, s.fin && s.leg !== 'out' || s.leg ? hm(s.a) : '', s.leg === 'in' ? '' : s.fout, s.leg === 'in' ? '' : s.to, s.fout && s.leg !== 'in' || s.leg ? hm(s.d) : '', s.ty, s.tail, P.at[i] < 0 ? '' : P.G[P.at[i]].g, P.why(i).lines.map(function (l) { return l.t; }).join(' ')]; });
    return [HEAD.concat('why')].concat(rows).map(function (r) { return r.map(q).join(','); }).join('\r\n') + '\r\n';
  };

  var api = { readText: readText, readXlsx: readXlsx, time: time, date: date, rank: rank, guess: guess, stays: stays, finish: finish, peak: peak, makeGates: makeGates, Plan: Plan, work: work, firstOpen: firstOpen, asGiven: asGiven,
    later: later, lateOn: lateOn, hm: hm, dur: dur, odds: odds, pct: pct, name: name, goes: goes, SIZE: SIZE, FIELD: FIELD, HEAD: HEAD, STEPS: STEPS, DAY: DAY, PLAN: PLAN, LEAST: LEAST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GDSandbox = api;
})(this);
