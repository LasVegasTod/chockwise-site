/* The schedule sandbox's file reader: whatever a planner has to hand -> planes on the ground. Added to GDSandbox after
   sandbox.js. It goes by the column names where it knows them, and by what is in the columns where it doesn't (a flight
   number, an airport, a time and an aircraft type each look like themselves); what it only worked out is listed in
   `guessed`, so the page can ask. Reads CSV and any other separator, columns lined up with spaces, Excel (.xlsx, and the
   web pages and XML many systems save as .xls), and SSIM schedule files. Nothing leaves the browser. */
(function (make) { if (typeof module !== 'undefined' && module.exports) module.exports = make; else make(window.GDSandbox); })(function (B) {
  'use strict';
  var clean = B.clean, rank = B.rank, hm = B.hm, flightNo = B.flightNo, DAY = B.DAY, MAX_ROWS = B.MAX_ROWS, TURN = B.TURN, HEAD = B.HEAD, MAX_LINES = 30000;
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); };
  var oops = function (msg, o) { return Object.assign(new Error(msg), o || {}); };     // send: offer to read it for them; map: ask which column is which

  // ------------------------------------------------------------------ text -> rows
  function split(text, sep) {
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
    return rows;
  }
  // columns lined up with spaces: cut where every line of the table is blank
  function lined(lines) {
    var body = lines.filter(function (l) { return (l.trim().match(/\s{2,}/g) || []).length >= 2; }), wide = 0, has = new Set(body);
    if (body.length < 2 || body.length < lines.length * .5) return null;
    body.forEach(function (l) { wide = Math.max(wide, l.length); });
    var full = []; for (var i = 0; i < wide; i++) { full[i] = 0; body.forEach(function (l) { if (l[i] && l[i] !== ' ') full[i]++; }); }
    var cuts = function (least) { var out = [], from = null; for (var i = 0; i <= wide; i++) { var ink = i < wide && full[i] > body.length * .02; if (ink && from != null) { if (i - from >= least) out.push([from, i]); from = null; } if (!ink && from == null) from = i; } return out.filter(function (g) { return g[0] > 0; }); };
    var at = cuts(2); if (at.length < 3) at = cuts(1); if (at.length < 2) return null;
    return lines.map(function (l) { if (!has.has(l)) return [l.trim()]; var last = 0, r = []; at.forEach(function (g) { r.push(l.slice(last, g[1]).trim()); last = g[1]; }); r.push(l.slice(last).trim()); return r; });
  }
  function readText(text) {
    text = String(text || '').replace(/^\ufeff/, '');
    var lines = text.split(/\r\n|\r|\n/).filter(function (l) { return l.trim(); });
    if (lines.length > MAX_LINES) throw oops('That file has ' + lines.length + ' lines. One day at one airport is what this needs.', { send: 1 });
    var legs = ssim(lines); if (legs) return legs;
    var some = lines.slice(0, 60), best = null;
    ['\t', ';', '|', ','].forEach(function (sep) {
      var n = split(some.join('\n'), sep).map(function (r) { return r.length - 1; }).sort(function (a, b) { return a - b; }), mid = n[n.length >> 1] || 0;
      if (mid > 0 && (!best || mid > best.n)) best = { sep: sep, n: mid };
    });
    var rows = best ? split(text, best.sep) : lined(lines.map(function (l) { return l.replace(/\t/g, '    '); })) || lines.map(function (l) { return l.trim().split(/\s+/); });
    return tidy(rows);
  }
  var blank = function (r) { return !r.some(function (x) { return String(x == null ? '' : x).trim(); }); };
  // empty lines and rules out; "8:10 | AM" joined; "DEN-LAX", "XX101/XX202" and "0810-0925" made two columns; the names repeated at each page break dropped
  function tidy(rows) {
    rows = rows.filter(function (r) { return !blank(r) && !r.every(function (x) { return /^[-=_+|\s]*$/.test(x); }); });
    var wide = 0; rows.slice(0, 200).forEach(function (r) { wide = Math.max(wide, r.length); });
    var some = rows.slice(0, 80), share = function (c, re) { var v = some.map(function (r) { return clean(r[c]); }).filter(Boolean); return v.length > 1 ? v.filter(function (x) { return re.test(x); }).length / v.length : 0; };
    for (var c = Math.min(wide, 60) - 1; c >= 0; c--) {
      if (c && share(c, /^[ap]\.?m\.?$/i) > .7) rows.forEach(function (r) { if (r.length <= c) return; if (/^[ap]\.?m\.?$/i.test(clean(r[c])) && clean(r[c - 1])) r[c - 1] = clean(r[c - 1]) + ' ' + clean(r[c]); r.splice(c, 1); });
      else if (share(c, /^[A-Z]{3}\s?[-–/>→]+\s?[A-Z]{3}$/) > .6) rows.forEach(function (r) { var m = /^([A-Z]{3})\s?[-–/>→]+\s?([A-Z]{3})$/.exec(clean(r[c])); if (r.length > c) r.splice(c, 1, m ? m[1] : clean(r[c]) ? 'From' : '', m ? m[2] : clean(r[c]) ? 'To' : ''); });
    }
    var two = function (c, one, a, b) {
      var re = new RegExp('^(' + one + ')\\s?[-–/|]\\s?(' + one + ')$', 'i'); if (share(c, re) <= .5) return 0;
      rows.forEach(function (r) { if (r.length <= c) return; var x = clean(r[c]), m = re.exec(x), l = /^[-–/\s]/.test(x) ? ['', x.replace(/^[-–/\s]+/, '')] : /[-–/\s]$/.test(x) ? [x.replace(/[-–/\s]+$/, ''), ''] : [x, '']; r.splice(c, 1, m ? m[1] : timeish(l[0] || l[1]) || FLIGHT.test(l[0] || l[1]) ? l[0] : x ? a : '', m ? m[2] : timeish(l[0] || l[1]) || FLIGHT.test(l[0] || l[1]) ? l[1] : x ? b : ''); });
      return 1;
    };
    for (c = Math.min(wide + 4, 60) - 1; c >= 0; c--) two(c, '\\d{1,2}:?\\d\\d(?:\\s?[ap]m?)?', 'In time', 'Out time') || two(c, '(?:[A-Z][A-Z0-9]|\\d[A-Z])\\s?\\d{1,4}', 'In flight', 'Out flight');
    var seen = {}, out = [];
    rows.forEach(function (r, i) { var k = r.map(function (x) { return clean(x); }).join('|'); if (i > 0 && seen[k] && !r.some(function (x) { return timeish(clean(x)); })) return; seen[k] = 1; out.push(r); });
    return out;
  }

  // Excel (.xlsx): a zip of XML files. Returns every sheet's rows; dates and times stay numbers (days since 1900)
  async function readXlsx(buf) {
    var v = new DataView(buf), n = buf.byteLength, end = -1, files = {}, total = 0;
    for (var i = n - 22; i >= Math.max(0, n - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw oops("That Excel file didn’t open here. Save it as CSV and try again.", { send: 1 });
    var at = v.getUint32(end + 16, true), count = v.getUint16(end + 10, true), dec = new TextDecoder();
    for (i = 0; i < count && at + 46 <= n; i++) {
      var nl = v.getUint16(at + 28, true), name = dec.decode(new Uint8Array(buf, at + 46, nl));
      files[name] = { how: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), big: v.getUint32(at + 24, true), at: v.getUint32(at + 42, true) };
      at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    var get = async function (name) {
      var f = files[name]; if (!f) return null;
      total += f.big; if (total > 60e6) throw oops('That file is too big to read here.', { send: 1 });
      var from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, from, f.size);
      if (f.how === 0) return new DOMParser().parseFromString(dec.decode(raw), 'text/xml');
      if (typeof DecompressionStream === 'undefined') throw oops('This browser can’t open Excel files. Save it as CSV, or paste the cells.', { send: 1 });
      return new DOMParser().parseFromString(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(), 'text/xml');
    };
    var tag = function (el, t) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', t)); };
    var say = function (el) { return tag(el, 't').map(function (t) { return t.textContent; }).join(''); };
    var ss = await get('xl/sharedStrings.xml'), words = ss ? tag(ss, 'si').map(say) : [], out = [];
    var names = Object.keys(files).filter(function (k) { return /^xl\/worksheets\/[^/]+\.xml$/.test(k); }).sort(function (a, b) { return a.length - b.length || (a < b ? -1 : 1); }).slice(0, 12);
    for (i = 0; i < names.length; i++) {
      var x = await get(names[i]);
      out.push(tag(x, 'row').slice(0, MAX_LINES).map(function (r) {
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

  // web pages (many systems' ".xls" is one) and Excel 2003 XML
  function readMarkup(text) {
    var attr = function (e, n) { return e.getAttribute('ss:' + n) || e.getAttribute(n); }, all = function (e, n) { return Array.prototype.slice.call(e.getElementsByTagName(n)); };
    if (/<Workbook[\s>]/.test(text)) {
      var x = new DOMParser().parseFromString(text.replace(/^\s+/, ''), 'text/xml');
      return Array.prototype.slice.call(x.getElementsByTagNameNS('*', 'Worksheet')).map(function (w) {
        return tidy(Array.prototype.slice.call(w.getElementsByTagNameNS('*', 'Row')).map(function (r) { var l = []; Array.prototype.slice.call(r.getElementsByTagNameNS('*', 'Cell')).forEach(function (c) { var k = +attr(c, 'Index'); while (k && l.length < k - 1 && l.length < 120) l.push(''); l.push(clean(c.textContent, 60).replace(/^1899-12-31T/, '').replace(/\.000$/, '')); }); return l; }));
      });
    }
    var d = new DOMParser().parseFromString(text, 'text/html');
    return all(d, 'table').filter(function (t) { return !t.querySelector('table'); }).map(function (t) { return tidy(all(t, 'tr').map(function (r) { var l = []; Array.prototype.slice.call(r.cells).forEach(function (c) { l.push(clean(c.textContent, 60)); for (var k = 1; k < Math.min(20, c.colSpan || 1); k++) l.push(''); }); return l; })); });
  }
  // any file's bytes -> the sheets in it. What it is comes from the bytes, not the name
  async function readBytes(buf) {
    var b = new Uint8Array(buf), is = function () { for (var i = 0; i < arguments.length; i++) if (b[i] !== arguments[i]) return false; return true; };
    if (!b.length) throw oops('That file is empty.');
    if (is(0x25, 0x50, 0x44, 0x46)) throw oops('That is a PDF, and this page can’t read those.', { send: 1, what: 'pdf' });
    if (is(0xFF, 0xD8, 0xFF) || is(0x89, 0x50, 0x4E, 0x47) || is(0x47, 0x49, 0x46) || is(0x52, 0x49, 0x46, 0x46) || /^ftyp(hei|mif|avif)/.test(String.fromCharCode.apply(null, b.subarray(4, 12)))) throw oops('That is a picture, and this page can’t read those.', { send: 1, what: 'picture' });
    if (is(0xD0, 0xCF, 0x11, 0xE0)) throw oops('That is Excel’s old .xls format. Open it in Excel, save it as .xlsx or CSV, and drop it again.', { send: 1, what: 'xls' });
    if (is(0x50, 0x4B)) { var s = await readXlsx(buf); if (!s.length) throw oops('There is no Excel sheet in that file.', { send: 1, what: 'other' }); return s.map(tidy); }
    var text;
    if (is(0xFF, 0xFE)) text = new TextDecoder('utf-16le').decode(b); else if (is(0xFE, 0xFF)) text = new TextDecoder('utf-16be').decode(b);
    else try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { text = new TextDecoder('windows-1252').decode(b); }
    if (/[\x00-\x08]/.test(text.slice(0, 4000))) throw oops('We don’t know that kind of file.', { send: 1, what: 'other' });
    if (/^\s*<(!|\?|html|table|meta|head|body|div|style)/i.test(text)) { var t = readMarkup(text); if (t.length) return t; throw oops('That is a web page with no table in it.', { send: 1, what: 'other' }); }
    return [readText(text)];
  }
  // the sheet that looks most like a schedule -> {rows, g}
  function pick(sheets) {
    var best = null;
    sheets.forEach(function (r) { if (!r.legs && r.length < 2) return; var g = guess(r); if (!best || g.score > best.g.score) best = { rows: r, g: g }; });
    if (!best) throw oops('There are no rows in that. It needs a row for each plane or flight.');
    return best;
  }

  // ------------------------------------------------------------------ what a cell says
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, ene: 0, abr: 3, ago: 7, dic: 11, okt: 9, dez: 11, mai: 4, set: 8, out: 9, fev: 1 };
  var utcDay = function (y, m, d) { y = +y < 100 ? 2000 + +y : +y; if (m < 0 || m > 11 || d < 1 || d > 31) return null; return Date.UTC(y, m, +d) / 864e5; };
  // -> [day (days since 1970), what is left of the text], or null
  function dated(s, dmy) {
    var m, a, b, end = '(?=$|[T ,]|\\/\\d)';
    if ((m = new RegExp('^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})' + end).exec(s))) a = utcDay(m[1], m[2] - 1, m[3]);
    else if ((m = /^(20\d\d)([01]\d)([0-3]\d)(?=$|[T ])/.exec(s))) a = utcDay(m[1], m[2] - 1, m[3]);
    else if ((m = new RegExp('^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})' + end).exec(s))) { a = +m[1]; b = +m[3]; if (a > 12 || m[2] === '.' || dmy && b <= 12) { a = b; b = +m[1]; } a = utcDay(m[4], a - 1, b); }
    else if ((m = /^(?:[a-z]{2,3}[a-z]*[, ]+)?(\d{1,2})[- ]?([a-z]{3})[a-z]*\.?(?:[- ,]*(\d{4}|\d{2})(?!\d|:))?(?=$|[T ,/])/i.exec(s)) && m[2].toLowerCase() in MON) a = utcDay(m[3] || new Date().getFullYear(), MON[m[2].toLowerCase()], m[1]);
    else if ((m = /^(?:[a-z]{2,3}[a-z]*[, ]+)?([a-z]{3})[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?(?=$|[ ,])/i.exec(s)) && m[1].toLowerCase() in MON) a = utcDay(m[3] || new Date().getFullYear(), MON[m[1].toLowerCase()], m[2]);
    return m && a != null ? [a, s.slice(m[0].length).replace(/^[T ,/]+/, '')] : null;
  }
  // a time of day, with its date if there is one -> {m, d} (d = days since 1970; u = it says UTC), else null
  function time(x, dmy, mil) {
    var s = clean(x, 40).replace(/[*#†]+$/, ''), m, d = null, plus = 0, u = 0;
    if (!s) return null;
    if (s === '0') return { m: 0, d: null };
    if (mil && /^\d{1,2}$/.test(s) && +s < 60) return { m: +s, d: null };        // 15 in a column of 1405s: 0015 with its zeros gone
    if (/^\d*\.\d{3,}$/.test(s) || /^0?\.\d+$/.test(s) || /^\d{5}(\.\d+)?$/.test(s) && +s > 30000) {       // Excel: days since 1900, or a part of a day
      var f = parseFloat(s); if (f >= 1 && (f < 30000 || f > 80000)) return null;
      m = Math.round((f % 1) * DAY); d = f >= 1 ? Math.floor(f) - 25569 : null;
      if (m >= DAY) { m -= DAY; if (d != null) d++; }
      return { m: m, d: d };
    }
    var day = dated(s, dmy); if (day) { d = day[0]; s = day[1]; if (!s) return null; if (mil && /^\d{1,2}$/.test(s) && +s < 60) return { m: +s, d: d }; }
    else if ((m = /^(\S*\d\S*(?: [ap]\.?m\.?)?)[ /]+(\d{1,2}[- ]?[a-z]{3}\S*|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})$/i.exec(s)) && (day = dated(m[2], dmy)) && !day[1]) { d = day[0]; s = m[1]; }       // the date after the time: 0810/24DEC
    if ((m = /\(?\+\s*(\d)\s*(?:d|day)?\)?\s*$/i.exec(s))) { plus = +m[1]; s = s.slice(0, m.index).trim(); }
    if ((m = /\s*(z|utc|gmt|[+-]00:?00)$/i.exec(s))) { u = 1; s = s.slice(0, m.index); } else s = s.replace(/\s*(lt|l|loc|loc|local|hrs?|uhr)$/i, '').replace(/(:\d\d)[+-]\d\d:?\d\d$/, '$1');
    m = /^(\d{1,2})[:.h](\d\d)(?::\d\d)?(?:\.\d+)?\s*([ap])?\.?m?\.?$/i.exec(s) || /^(\d{1,2})(\d\d)\s*([ap])?m?$/i.exec(s) || /^(\d{1,2})()\s*([ap])\.?m?\.?$/i.exec(s) || /^(\d{1,2})h()()$/i.exec(s);
    if (!m) return null;
    var h = +m[1], n = +(m[2] || 0), ap = (m[3] || '').toLowerCase();
    if (ap) { if (h < 1 || h > 12) return null; h = h % 12 + (ap === 'p' ? 12 : 0); }
    if (h > 24 || n > 59 || h === 24 && n) return null;
    var out = { m: h * 60 + n + plus * DAY, d: d }; if (u) out.u = 1;
    return out;
  }
  function date(x, dmy) { var s = clean(x, 40), t; if (/^\d{5}(\.\d+)?$/.test(s)) return +s > 30000 && +s < 80000 ? Math.floor(+s) - 25569 : null; t = dated(s, dmy); return t ? t[0] : null; }
  var place = function (x) { x = clean(x, 60).toUpperCase(); var m = /\(([A-Z]{3,4})\)/.exec(x) || /^([A-Z]{3})\s*[-–:/]\s*[A-Z]{4,}/.exec(x) || /[A-Z]{4,}\s*[-–:/]\s*([A-Z]{3})$/.exec(x); return m ? m[1] : x; };

  // ------------------------------------------------------------------ what a column holds
  var PLANE = /^((BOEING|AIRBUS|EMBRAER|BOMBARDIER|ATR|B|A|E|ERJ|EMB|CRJ|RJ|CR|AT|DH|DHC|CS|BCS|MD)[- ]?)?(7[0-9][0-9A-Z]{1,2}|3[0-8][0-9A-Z]|2[0-2][0-9A-Z]|1[3-9][05]|[2-9]\d{0,2}|[1-9]\d?[A-Z]?)([- ]?(MAX|NEO|CEO|ER|LR|ERF|XLR|F|W|\d{1,3}(ER|LR|NG)?)[- ]?\d{0,2})?$/;
  var isPlane = function (x) { x = clean(x, 24).toUpperCase(); return !/^\d{1,2}$|^\d{4}$/.test(x) && rank(x) != null && (PLANE.test(x) || /^(E7[05][A-Z]?|CRJ\w|CR[279K]|Q400|DH\d?\w|AT\d\w?|A\d\dN|B3[789]M|BCS\d|7M\d|.*(WIDE|NARROW|REGIONAL).*)$/.test(x)); };
  var FLIGHT = /^([A-Z][A-Z0-9]|\d[A-Z]|[A-Z]{3})[\s-]?0*\d{1,4}[A-Z]?$/, TAIL = /^(N\d{1,5}[A-Z]{0,2}|[A-Z0-9]{1,2}-[A-Z0-9]{3,5}|JA\d{2,3}[A-Z]{1,2}|HL\d{4})$/, GATE = /^([A-Z]\d{1,2}[A-Z]?|\d{1,2}[A-Z])$/;
  var NOTPLACE = /^(MON|TUE|WED|THU|FRI|SAT|SUN|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|ARR|DEP|YES|PAX|INT|DOM|INTL|TURN|NONE|TBD|TBA)$/;
  var WAY = /^(a|d|arr|dep|arrival|departure|arrivals|departures|in|out|i|o|inbound|outbound|llegada|salida|ankunft|abflug|arrivée|départ)$/i, INTO = /^(a$|arr|in|i$|llegada|ankunft)/i;
  // a time that can't be mistaken for a flight number: 08:10, 8h10, 0810, 8:10 am, a date and time, Excel's part of a day
  function timeish(x) { if (!x || !time(x)) return false; if (/^0?\.\d+$/.test(x)) { var k = parseFloat(x) * DAY; return Math.abs(k - Math.round(k)) < .01; } return !/^\d{1,3}$/.test(x); }
  var many = function (v) { var s = {}, n = 0; v.forEach(function (x) { if (!s[x]) { s[x] = 1; n++; } }); return n; };
  function kindOf(v, said) {        // said: 'time' / 'flight' when the column's name says so
    if (!v.length) return '';
    var share = function (f) { return v.filter(f).length / v.length; }, re = function (r) { return function (x) { return r.test(x.toUpperCase()); }; };
    if (v.length > 1 && many(v) > 1 && many(v) <= 6 && share(function (x) { return WAY.test(x); }) > .95) return 'way';
    if (share(function (x) { return date(x) != null && !time(x) || /^\d{5}$/.test(x) && date(x) != null; }) > .8) return 'date';
    if (said !== 'time' && share(isPlane) > .7) return 'plane';
    if (v.every(re(/^\d{1,4}$/))) {
      var hhmm = share(function (x) { return +x < 2401 && x.slice(-2) < 60 && (x.length > 2 || +x < 60); });
      if (said !== 'flight' && hhmm > .97 && (said === 'time' || v.length > 7 && v.some(re(/^\d{4}$/)) || v.every(re(/^\d{4}$/)))) return 'time';
    } else if (share(timeish) > .7 || share(function (x) { return !!time(x, 0, 1); }) > .9 && share(timeish) > .3) return 'time';
    if (share(re(TAIL)) > .7) return 'tail';
    if (share(re(GATE)) > .7) return 'gate';
    if (share(re(FLIGHT)) > .7) return 'flight';
    if (share(function (x) { return /^[A-Z]{3,4}$/.test(place(x)); }) > .8 && share(function (x) { return NOTPLACE.test(place(x)); }) < .5) return 'place';      // SAT is San Antonio
    if (share(re(/^([A-Z][A-Z0-9]|\d[A-Z])$/)) > .9 && many(v) <= 40) return 'airline';
    if (share(re(/^\d{1,4}$/)) > .9) return 'num';
    return '';
  }
  // field -> [its name, header words that mean it exactly (most telling first), the kind of thing in it]
  var FIELD = {
    fin: ['Arriving flight', 'arrives_as arriving_flight arrival_flight arr_flight flight_in inbound inbound_flight in_flight arr_flt flt_in inbound_flt arr_flight_no arrival_flight_number', 'flight'],
    fout: ['Leaving flight', 'leaves_as leaving_flight departing_flight departure_flight dep_flight flight_out outbound outbound_flight out_flight dep_flt flt_out outbound_flt dep_flight_no departure_flight_number', 'flight'],
    flight: ['Flight', 'flight flight_number flight_no flight_num flt flt_no flt_num flt_nbr number ident flight_id', 'flight'],
    from: ['From', 'from origin orig dep_station departure_station dep_airport departure_airport origin_airport dep_stn dep arr_from inbound_from departure', 'place'],
    to: ['To', 'to destination dest arr_station arrival_station arr_airport arrival_airport destination_airport arr_stn arr dep_to outbound_to arrival', 'place'],
    sta: ['Arrives at', 'arrival arrives arrival_time arr_time arr sta scheduled_arrival scheduled_in time_in in eta on_block arrives_at', 'time'],
    std: ['Leaves at', 'departure departs leaves departure_time dep_time dep std scheduled_departure scheduled_out time_out out etd off_block leaves_at', 'time'],
    way: ['Arrival or departure', 'direction type_of_movement movement a_d arr_dep ad in_out', 'way'],
    when: ['Time (arrival or departure)', 'time scheduled scheduled_time sched_time schedule', 'time'],
    date: ['Date', 'date flight_date day dep_date departure_date op_date operating_date schedule_date', 'date'],
    type: ['Aircraft type', 'aircraft aircraft_type ac_type a_c_type a_c equipment equip eqp eqt type fleet sub_fleet subfleet plane iata_type icao_type aircraft_code', 'plane'],
    tail: ['Tail', 'tail tail_number tail_no registration reg ship ship_no nose nose_number aircraft_registration', ''],
    gate: ['Gate', 'gate stand assigned_gate gate_number bay position dep_gate arr_gate', ''],
    airline: ['Airline', 'airline carrier al operator marketing_carrier airline_code carrier_code', 'airline'],
    next: ['Next flight of the plane', 'onward_flight next_flight onward next turns_to connects_to turn_flight', 'flight'],
    late: ['% of days 25+ min late', 'late late_pct pct_late percent_late late_25 share_late late_share', 'share']
  };
  var norm = function (s) { return clean(s, 60).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); };
  var bare = function (s) { return norm(s).replace(/^scheduled_|_?(local|lcl|lt|utc|gmt|zulu|z)$/g, ''); };
  var set = function (s) { var o = {}; s.split(' ').forEach(function (w) { o[w] = 1; }); return o; };
  // words inside a name, in the languages we meet: which end of the visit, which end of the flight, what it is
  var IN = set('in inb inbound ib arr arrival arrivals arriving arrives arrive sta eta ata aldt aibt sibt llegada llegadas arrivee arrivees ankunft ankunfte chegada chegadas arrivo arrivi an'), OUT = set('out outb otb otbd obd outbound ob dep dept depart departure departures departing departs leave leaves leaving std etd atd aobt sobt salida salidas abflug abfluge partida partidas partenza partenze ab');
  var ORIG = set('from orig origin org origen origine herkunft von desde de provenance provenienza origem procedencia'), DEST = set('to dest destination dst destino ziel nach hacia destinazione vers a para'), WHAT = { tail: set('tail reg regn registration rego ship nose matricula kennzeichen immatriculation acreg msn'), gate: set('gate gates stand bay position pos puerta porta porte tor parking spot'), plane: set('equip equipment eqp eqt aircraft acft ac actype type fleet avion aeronave flugzeug muster equipo appareil aeromobile'), late: set('late delayed'), date: set('date day fecha datum data dia jour') };
  var TIME = set('time times sta std eta etd sched scheduled hora heure zeit uhrzeit ora orario horario tid hrs lt local utc'), FLT = set('flight flt fl flug vuelo vol voo volo no nbr num number ident');
  var ACTUAL = set('actual act ata atd eta etd est estimated revised aibt aobt aldt atot last'), SKIP = set('codeshare cs share marketing mkt pax seats load bags crew block blk dist miles duration ground');
  var DIR = function (t) { var i = 0, o = 0; t.forEach(function (w) { if (IN[w]) i++; if (OUT[w]) o++; }); return i > o ? 'in' : o > i ? 'out' : ''; };

  // rows -> {head: the line the names are on (-1: none), cols: {field: column}, utc: {column}, guessed: [fields], score}
  function guess(rows) {
    if (rows.legs) return { head: -1, cols: {}, utc: {}, guessed: [], score: 99 };
    var wide = 0, first = -1; rows.slice(0, 300).forEach(function (r) { wide = Math.max(wide, Math.min(60, r.length)); });
    for (var i = 0; i < Math.min(40, rows.length) && first < 0; i++) {
      var t = 0, o = 0; rows[i].slice(0, 60).forEach(function (x) { x = clean(x); if (timeish(x)) t++; else if (!isPlane(x) && /^\d[0-5]\d$/.test(x)) t += .5; else if (/^[A-Z]{3}$/.test(place(x)) && !NOTPLACE.test(place(x)) || FLIGHT.test(x) || isPlane(x)) o++; });
      if (t && o > 1 || o && t > 1) first = i;
    }
    var best = null, from = first < 0 ? 0 : Math.max(0, first - 4), to = first < 0 ? Math.min(12, rows.length - 1) : first;
    var most = 0; rows.slice(from, Math.max(from + 1, to)).forEach(function (r) { most = Math.max(most, r.filter(function (x) { return clean(x); }).length); });
    for (var h = from; h < to; h++) { var n = named(rows, h, wide), wd = rows[h].filter(function (x) { return clean(x); }).length; if (wd < most * .6) n.score *= .2; if (!best || n.score > best.score) best = n; }
    if (!best || !best.score && first >= 0) best = { head: first < 0 ? 0 : first - 1, cols: {}, utc: {}, score: 0 };
    return rest(rows, best, wide);
  }
  var column = function (rows, h, c) { var v = []; for (var i = h + 1; i < rows.length && v.length < 80; i++) { var x = clean(rows[i][c]); if (x) v.push(x); } return v; };
  // the names we know word for word
  function named(rows, h, wide) {
    var names = rows[h].slice(0, wide).map(bare), cols = {}, used = {}, utc = {}, score = 0, order = [];
    for (var c = 0; c < names.length; c++) { if (/(^|_)(utc|gmt|zulu|z)$/.test(norm(rows[h][c]))) utc[c] = 1; order.push(c); }
    order.sort(function (a, b) { return (utc[a] || 0) - (utc[b] || 0) || a - b; });        // local times before UTC ones
    var ok = { time: function (x) { return !!time(x); }, place: function (x) { return /^[A-Z]{3,4}$/.test(place(x)); }, flight: function (x) { return /^([A-Z0-9]{2,3}[\s-]?)?\d{1,4}[A-Z]?$/i.test(x); }, plane: function (x) { return rank(x) != null; },
      date: function (x) { return date(x) != null; }, way: function (x) { return /^[A-Za-z]/.test(x); }, airline: function (x) { return /[A-Za-z]/.test(x); }, share: function (x) { var v = parseFloat(x); return v >= 0 && v <= 100; }, '': function () { return true; } };
    Object.keys(FIELD).forEach(function (f) {
      var words = FIELD[f][1].split(' ');
      for (var w = 0; w < words.length && !(f in cols); w++) for (var k = 0; k < order.length; k++) {
        var c = order[k]; if (names[c] !== words[w] || used[c]) continue;
        var full = column(rows, h, c), good = full.filter(ok[FIELD[f][2]]);
        if (full.length && good.length < full.length * .6) continue;
        cols[f] = c; used[c] = 1; score += f === 'sta' || f === 'std' || f === 'when' ? 3 : 1; break;
      }
    });
    return { head: h, cols: cols, utc: utc, score: score };
  }
  // the rest: by the words inside the names, then by what is in the columns and the order they come in
  function rest(rows, g, wide) {
    var C = g.cols, used = {}, info = [], guessed = {}, h = g.head, names = h >= 0 ? rows[h] : [], over = h > 0 ? rows[h - 1] : [], group = '';
    Object.keys(C).forEach(function (f) { used[C[f]] = f; });
    var overs = over.filter(function (x) { return clean(x); }).length;
    for (var c = 0; c < wide; c++) {
      var up = norm(over[c]).split('_'); if (clean(over[c])) group = overs > 1 ? DIR(up) : '';
      var t = norm(names[c]).split('_').filter(Boolean), v = column(rows, h, c), hears = t.some(function (x) { return FLT[x]; }) ? 'flight' : t.some(function (x) { return TIME[x]; }) || t.length && t.every(function (x) { return IN[x] || OUT[x]; }) ? 'time' : '', k = kindOf(v, hears), says = '';
      Object.keys(WHAT).forEach(function (w) { if (!says && t.some(function (x) { return WHAT[w][x]; })) says = w; });
      if (says === 'plane' && t.some(function (x) { return WHAT.tail[x]; })) says = 'tail';
      if ((says === 'tail' || says === 'gate') && k !== 'time' && k !== 'place' || says === 'plane' && k !== 'plane' && k !== 'tail' && v.length && v.filter(function (x) { return rank(x) != null; }).length > v.length * .6) k = says;
      if (k === 'num' && hears === 'flight' && !says) k = 'flight';
      if (says === 'late' && v.every(function (x) { return parseFloat(x) >= 0 && parseFloat(x) <= 100; })) k = 'late';
      info.push({ c: c, k: k, t: t, dir: DIR(t) || group, own: !!DIR(t), orig: t.some(function (x) { return ORIG[x]; }), dest: t.some(function (x) { return DEST[x]; }), skip: t.some(function (x) { return SKIP[x]; }), actual: t.some(function (x) { return ACTUAL[x]; }), v: v });
      if (k === 'time' && !g.utc[c] && (/(^|_)(utc|gmt|zulu)(_|$)/.test(norm(names[c])) || v.filter(function (x) { return (time(x) || {}).u; }).length > v.length * .6)) g.utc[c] = 1;
    }
    var give = function (f, c, how) { if (f in C) delete used[C[f]]; C[f] = c; used[c] = f; if (how) guessed[f] = 1; g.score += (f === 'sta' || f === 'std' || f === 'when' ? 2 : .6) * (how ? .8 : 1); };
    var free = function (k) { var a = info.filter(function (x) { return x.k === k && !(x.c in used); }), b = a.filter(function (x) { return !x.skip; }); return b.length ? b : a; };
    [['type', 'plane'], ['date', 'date'], ['tail', 'tail'], ['way', 'way'], ['late', 'late'], ['airline', 'airline']].forEach(function (p) { if (!(p[0] in C)) { var x = free(p[1])[0]; if (x) give(p[0], x.c, !x.t.length); } });
    if (!('gate' in C)) { var gt = free('gate')[0]; if (gt) give('gate', gt.c, !gt.t.some(function (x) { return WHAT.gate[x]; })); }
    // two columns for a visit: the names say which is in and which is out, else they stand in the order the times do
    var pair = function (list, a, b, order) {
      var i = list.filter(function (x) { return x.dir === 'in'; })[0], o = list.filter(function (x) { return x.dir === 'out'; })[0], rem = list.filter(function (x) { return x !== i && x !== o; });
      if (!i && !o) { i = rem[order ? 1 : 0]; o = rem[order ? 0 : 1]; } else if (!i) i = rem[0]; else if (!o) o = rem[0];
      if (i) give(a, i.c, i.dir !== 'in'); if (o) give(b, o.c, o.dir !== 'out');
    };
    var at = function (f) { return info[C[f]]; }, drop = function (f) { var x = at(f); delete used[C[f]]; delete C[f]; return x; };
    // one flight number on a line: a flight, which leaves before it arrives. Two: a visit, which arrives before it leaves
    var each = !('fin' in C) && !('fout' in C) && (free('flight').length || Math.min(2, free('num').length)) + ('flight' in C ? 1 : 0) < 2;
    // times
    var T = free('time'), sched = T.filter(function (x) { return !x.actual; }); if (sched.length) T = sched;
    var local = T.filter(function (x) { return !g.utc[x.c]; }); if (local.length > 1 || local.length && ('sta' in C || 'std' in C || 'when' in C)) T = local;
    if ('when' in C && T.length && !('way' in C) && !('sta' in C) && !('std' in C)) T = [drop('when')].concat(T).sort(function (x, y) { return x.c - y.c; });
    // a visit with one time found: the other may be all 715 and 830, which could be anything on its own
    if (!each && ('fin' in C || free('flight').length > 1) && T.length + ('sta' in C ? 1 : 0) + ('std' in C ? 1 : 0) + ('when' in C ? 1 : 0) < 2) T = T.concat(info.filter(function (x) { return !(x.c in used) && x.v.length > 1 && x.v.every(function (y) { return /^\d{1,4}$/.test(y) && !!time(y, 0, 1); }); }).slice(0, 2 - T.length)).sort(function (x, y) { return x.c - y.c; });
    var first = 0;      // 1: the leaving side comes first in the file
    if (!('when' in C) && T.length) {
      if ('sta' in C && !('std' in C)) { var d = T.filter(function (x) { return x.dir === 'out'; })[0] || T.filter(function (x) { return !x.dir; })[0]; if (d) give('std', d.c, d.dir !== 'out'); }
      else if ('std' in C && !('sta' in C)) { var a = T.filter(function (x) { return x.dir === 'in'; })[0] || T.filter(function (x) { return !x.dir; })[0]; if (a) give('sta', a.c, a.dir !== 'in'); }
      else if (!('sta' in C)) {
        if (T.length === 1) give(T[0].dir === 'in' ? 'sta' : T[0].dir === 'out' ? 'std' : 'when', T[0].c, !T[0].dir && !T[0].t.length);
        else { if (!T.some(function (x) { return x.dir; })) { var gap = []; for (var i = h + 1; i < rows.length && gap.length < 80; i++) { var p = time(rows[i][T[0].c]), q = time(rows[i][T[1].c]); if (p && q) gap.push(((q.m - p.m) % DAY + DAY) % DAY); } gap.sort(function (x, y) { return x - y; }); if (gap.length && gap[gap.length >> 1] > DAY / 2 !== each) first = 1; } pair(T.slice(0, 4), 'sta', 'std', first); }
      }
    }
    if ('sta' in C && 'std' in C && C.std < C.sta) first = 1;
    // flights: two columns are a visit's in and out; one is a flight of its own
    var F = free('flight'); if (!F.length && !('fin' in C) && !('fout' in C) && !('flight' in C)) F = free('num').slice(0, 2);
    if ('flight' in C && F.length && !('fin' in C) && !('fout' in C) && !at('flight').own) { if (F.some(function (x) { return !x.skip; })) F = [drop('flight')].concat(F).sort(function (x, y) { return x.c - y.c; }); }
    if (!('flight' in C) && F.length) {
      if ('fin' in C !== 'fout' in C) give('fin' in C ? 'fout' : 'fin', F[0].c, !F[0].dir);
      else if (!('fin' in C)) { if (F.length > 1) pair(F.slice(0, 3), 'fin', 'fout', first); else give('flight', F[0].c, !F[0].t.length); }
    }
    var visit = 'fin' in C || 'fout' in C;
    // places
    var P = free('place'), take = function (f, x, how) { give(f, x.c, how); P.splice(P.indexOf(x), 1); };
    P.slice().forEach(function (x) { if (!('from' in C) && x.orig && !x.dest) take('from', x); else if (!('to' in C) && x.dest && !x.orig) take('to', x); });
    if (visit) P.slice().forEach(function (x) { if (!('from' in C) && x.dir === 'in') take('from', x); else if (!('to' in C) && x.dir === 'out') take('to', x); });
    else P.slice().forEach(function (x) { if (!('from' in C) && x.dir === 'out') take('from', x); else if (!('to' in C) && x.dir === 'in') take('to', x); });
    if (P.length && !('from' in C) && !('to' in C)) { if (P.length > 1) { take(visit && first ? 'to' : 'from', P[0], 1); take('from' in C ? 'to' : 'from', P[0], 1); } else take(visit && !('fin' in C) ? 'to' : 'from', P[0], 1); }
    else if (P.length && !('to' in C)) take('to', P[0], 1); else if (P.length && !('from' in C)) take('from', P[0], 1);
    // one flight number, but no airport on nearly every line: a visit named by its leaving flight
    if ('flight' in C && 'from' in C && 'to' in C && 'sta' in C && 'std' in C && !('way' in C)) {
      var n = {}, all = 0; rows.slice(h + 1, h + 400).forEach(function (r) { var x = place(r[C.from]), y = place(r[C.to]); if (x && y) { all++; n[x] = (n[x] || 0) + 1; if (y !== x) n[y] = (n[y] || 0) + 1; } });
      var top = Math.max.apply(null, [0].concat(Object.keys(n).map(function (k) { return n[k]; }))), stay = 0, seen = 0;
      rows.slice(h + 1, h + 200).forEach(function (r) { var p = time(r[C.sta]), q = time(r[C.std]); if (p && q) { seen++; if (q.m - p.m > 15 && q.m - p.m < 400) stay++; } });
      if (all > 5 && top < all * .5 && stay > seen * .8) { var x = drop('flight'); give('fout', x.c, 1); }
    }
    if ('fin' in C && 'fout' in C && 'when' in C === false && ('sta' in C) !== ('std' in C)) guessed['sta' in C ? 'std' : 'sta'] = 1;
    g.missing = 'fin' in C && 'fout' in C && !('sta' in C && 'std' in C) ? ('sta' in C ? 'std' : 'sta') : '';
    g.guessed = Object.keys(guessed).filter(function (f) { return f in C; });
    return g;
  }

  // ------------------------------------------------------------------ UTC
  // the airport's time zone (airport-tz.js) and its clock at that moment, from the browser's own time zone data
  function zoneOf(code) {
    var Z = typeof window !== 'undefined' ? window.GDTZ : B.GDTZ; code = String(code || '').toUpperCase(); if (/^[KC][A-Z]{3}$/.test(code)) code = code.slice(1);
    if (!Z || !/^[A-Z]{3}$/.test(code)) return null;
    for (var z in Z) for (var i = 0; i < Z[z].length; i += 3) if (Z[z].substr(i, 3) === code) return z;
    return null;
  }
  var clocks = {};
  function local(zone, day, m) {          // UTC -> {d, m} there
    var f = clocks[zone] = clocks[zone] || new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }), p = {};
    f.formatToParts(new Date(day * 864e5 + m * 6e4)).forEach(function (x) { p[x.type] = +x.value; });
    return { d: Date.UTC(p.year, p.month - 1, p.day) / 864e5, m: p.hour % 24 * 60 + p.minute };
  }

  // ------------------------------------------------------------------ SSIM (chapter 7): 200 characters a line, "3" = a flight leg
  // Every fixed part is checked by its place (dates, days, stations, times, UTC offsets): a file laid out another way is
  // refused, never read a column off.
  var LEG = /^3(.)(.{3})([\d ]{4})(.{2})(.{2})(.)(\d\d[A-Z]{3}\d\d)(\d\d[A-Z]{3}\d\d)([1-7 ]{7})(.)([A-Z]{3})(\d{4})(\d{4})([+-]\d{4})(..)([A-Z]{3})(\d{4})(\d{4})([+-]\d{4})(..)(.{3})/;
  var off = function (s) { return (s[0] === '-' ? -1 : 1) * (+s.slice(1, 3) * 60 + +s.slice(3)); }, mins = function (s) { return +s.slice(0, 2) * 60 + +s.slice(2); };
  function ssim(lines) {
    var three = lines.filter(function (l) { return l[0] === '3' && /^3..{3}[\d ]{4}/.test(l) && l.length > 70; });
    if (three.length < 1 || three.length < lines.length * .5) return null;
    var legs = [], odd = 0, two = lines.filter(function (l) { return /^2[UL]/.test(l); })[0], utc = !!two && two[1] === 'U';
    three.forEach(function (l) {
      var m = LEG.exec(l); if (!m || !/[JCFGSBHXT]/.test(m[6])) { odd++; return; }
      var day = function (s) { var d = dated(s); return s === '00XXX00' || !d ? null : d[0]; }, a = day(m[7]), b = day(m[8]), al = m[2].trim(), v = l.slice(192, 194), on = l.slice(137, 144), shift = function (c) { return c === 'A' ? -1 : /\d/.test(c) ? +c : 0; };
      if (a == null || mins(m[12]) > DAY || mins(m[17]) > DAY) { odd++; return; }
      var out = mins(m[12]), into = mins(m[18]), dd = shift(v[0] || ''), ad = shift(v[1] || '');
      if (utc) { out += off(m[14]); into += off(m[19]); }
      if (!/[\dA]/.test(v[1] || '') && mins(m[18]) < mins(m[12])) ad = 1;
      legs.push({ no: al + String(+m[3]), al: al, a: a, b: b == null ? a + 200 : b, days: m[9], from: m[11], to: m[16], std: out + dd * DAY, sta: into + ad * DAY, ty: m[21].trim(), cargo: /[FHM]/.test(m[6]), next: /^[A-Z0-9]{2}[A-Z ][ \d]{3}\d$/.test(on) ? on.slice(0, 3).trim() + String(+on.slice(3)) : '' });
    });
    if (odd > three.length * .05 || !legs.length) throw oops('That looks like an SSIM schedule file, but its lines aren’t laid out the way we know.', { send: 1, what: 'ssim' });
    var rows = [['SSIM']]; rows.legs = legs;
    return rows;
  }
  // the legs at one airport round one date, as rows
  function expand(legs, opt) {
    var n = {}, station = opt.station; legs.forEach(function (l) { n[l.from] = (n[l.from] || 0) + 1; n[l.to] = (n[l.to] || 0) + 1; });
    if (!station) station = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0];
    var here = legs.filter(function (l) { return !l.cargo && l.from !== l.to && (l.from === station || l.to === station); }), count = {};
    var flies = function (l, d) { return d >= l.a && d <= l.b && l.days.indexOf(String((d + 3) % 7 + 1)) >= 0; };       // 1 = Monday; day 0 was a Thursday
    if (!here.length) throw oops('No flight in that file goes to or from ' + station + '.', { station: station });
    var lo = Math.min.apply(null, here.map(function (l) { return l.a; })), hi = Math.min(lo + 400, Math.max.apply(null, here.map(function (l) { return l.b; })));
    here.forEach(function (l) { for (var d = Math.max(lo, l.a); d <= Math.min(hi, l.b); d++) if (flies(l, d)) count[d] = (count[d] || 0) + 1; });
    var days = Object.keys(count).map(Number).sort(function (a, b) { return a - b; }), day = opt.day != null && count[opt.day] ? +opt.day : days.slice().sort(function (a, b) { return count[b] - count[a] || a - b; })[0], out = [];
    here.forEach(function (l) { for (var d = day - 2; d <= day + 1; d++) if (flies(l, d)) { var into = l.to === station, m = (into ? l.sta : l.std) + (d - day) * DAY; if (m >= -DAY && m < 2 * DAY) out.push({ into: into, at: m, no: l.no, other: into ? l.from : l.to, al: l.al, ty: l.ty, r: rank(l.ty), tail: '', g: '', next: l.next, late: null, line: 0 }); } });
    return { moves: out, station: station, days: days.map(function (d) { return [d, count[d]]; }), day: day };
  }

  // ------------------------------------------------------------------ rows -> planes on the ground
  // {stays, notes, bad, station, perFlight, days, day, utc}. A row is one plane's visit (in and out) or one flight
  function stays(rows, g, opt) {
    opt = opt || {};
    var C = g.cols, H = g.utc || {}, body = rows.legs ? [] : rows.slice(g.head + 1), notes = [], bad = [], away = 0, cell = function (r, f) { return f in C ? clean(r[C[f]]) : ''; }, spot = function (r, f) { return f in C ? place(r[C[f]]) : ''; };
    var station = clean(opt.station || '', 4).toUpperCase(), base = {}, moves = [], perFlight = true, days = [], zero = null, asked = 0, zone;
    if (rows.legs) { var e = expand(rows.legs, { station: station, day: opt.day }); station = e.station; days = e.days; zero = e.day; moves = e.moves; }
    else {
      perFlight = !('fin' in C) && !('fout' in C) && ('flight' in C || 'way' in C || 'when' in C || 'from' in C && 'to' in C);
      if (!('sta' in C) && !('std' in C) && !('when' in C)) {
        var top = rows.slice(0, 6).some(function (r) { return r.filter(function (x) { return timeish(clean(x)) || /^\d{1,2}(:00)?$/.test(clean(x)); }).length >= 4; });
        throw oops(top ? 'That looks like a gate chart, with the hours across the top. This page needs a row for each plane or flight.' : 'We couldn’t find the arrival or departure times in that.', { map: top ? 0 : 1, send: 1, what: top ? 'chart' : 'no times' });
      }
      if (perFlight && !station && 'from' in C && 'to' in C) {
        var n = {}; body.forEach(function (r) { [spot(r, 'from'), spot(r, 'to')].forEach(function (p) { if (p) n[p] = (n[p] || 0) + 1; }); });
        station = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0] || '';
      }
      var dmy = body.some(function (r) { return ['date', 'sta', 'std', 'when'].some(function (f) { var m = /^(\d{1,2})[-/](\d{1,2})[-/]\d{2,4}/.exec(cell(r, f)); return m && +m[1] > 12; }); });
      var mil = {}; ['sta', 'std', 'when'].forEach(function (f) { if (!(f in C)) return; var v = body.slice(0, 200).map(function (r) { var x = cell(r, f), d = dated(x, dmy); return d ? d[1] : x; }).filter(Boolean); mil[f] = v.every(function (x) { return /^\d{1,4}$/.test(x); }) && v.some(function (x) { return x.length > 2; }); });
      zone = zoneOf(station);
      var al = function (r, f) { var x = cell(r, 'airline').toUpperCase(); if (/^[A-Z0-9]{2}$/.test(x)) return x; var m = /^([A-Z][A-Z0-9]|\d[A-Z])\d/.exec(f || ''); return m ? m[1] : x.slice(0, 12); };
      var number = function (r, x) { x = flightNo(x); var a = cell(r, 'airline').toUpperCase(); return /^\d+$/.test(x) ? (/^[A-Z0-9]{2}$/.test(a) ? a : '') + x : x; };
      body.forEach(function (r, i) {
        var line = g.head + 2 + i, ty = cell(r, 'type'), day = 'date' in C ? date(cell(r, 'date'), dmy) : null, o;
        var t = function (f, late) {
          var x = cell(r, f); if (!x || /^[-–—.]+$/.test(x)) return null;
          var y = time(x, dmy, mil[f]); if (!y) { bad.push('line ' + line + ': “' + x + '” isn’t a time'); return undefined; }
          if (y.d == null && day != null) y.d = day + (late || 0);
          if (y.u || H[C[f]]) { asked = 1; if (zone) { var had = y.d != null, z = local(zone, had ? y.d : Math.floor(Date.now() / 864e5), y.m); y = { m: z.m, d: had ? z.d : null }; } }
          if (y.d != null) base[y.d] = (base[y.d] || 0) + 1;
          return y;
        };
        var also = { ty: ty, r: rank(ty), tail: cell(r, 'tail').toUpperCase(), g: cell(r, 'gate').toUpperCase().replace(/\s/g, ''), line: line, late: 'late' in C && cell(r, 'late') !== '' ? parseFloat(cell(r, 'late')) : null, next: number(r, cell(r, 'next')) };
        if (perFlight) {
          var way = cell(r, 'way'), f = spot(r, 'from'), to = spot(r, 'to');
          var into = way ? INTO.test(way) : 'to' in C ? to === station : 'sta' in C && !('std' in C), w = into ? ('sta' in C ? 'sta' : 'when') : ('std' in C ? 'std' : 'when');
          if (!way && 'from' in C && 'to' in C && to !== station && f !== station) { away++; return; }
          o = t(w); if (!o) { if (o === null) bad.push('line ' + line + ': no time'); return; }
          var no = number(r, cell(r, 'flight'));
          moves.push(Object.assign({ into: into, t: o, no: no, other: into ? f || (way ? to : '') : to || (way ? f : ''), al: al(r, no) }, also));
        } else {
          var p = time(cell(r, 'sta'), dmy, mil.sta), q = time(cell(r, 'std'), dmy, mil.std), a = t('sta'), d = t('std', p && q && q.m < p.m && (p.u || H[C.sta]) ? 1 : 0); if (a === undefined || d === undefined) return;
          if (!a && !d) { bad.push('line ' + line + ': no time'); return; }
          var fi = number(r, cell(r, 'fin')), fo = number(r, cell(r, 'fout'));
          moves.push(Object.assign({ a: a, d: d, fin: fi, fout: fo, from: spot(r, 'from'), to: spot(r, 'to'), al: al(r, fo || fi) }, also));
        }
      });
      days = Object.keys(base).map(function (d) { return [+d, base[d]]; }).sort(function (x, y) { return x[0] - y[0]; });
      zero = opt.day != null && base[opt.day] ? +opt.day : days.length ? days.slice().sort(function (x, y) { return y[1] - x[1] || x[0] - y[0]; })[0][0] : null;
      var abs = function (t) { return t ? t.m + (t.d != null && zero != null ? (t.d - zero) * DAY : 0) : null; };
      moves.forEach(function (m) { if (perFlight) m.at = abs(m.t); else { m.a = abs(m.a); m.d = abs(m.d); } });
    }
    if (days.length > 1) notes.push('Your file covers ' + days.length + ' dates. This is ' + new Date(zero * 864e5).toUTCString().slice(0, 11) + (opt.day != null ? '' : ', the one with the most flights') + ', with the planes that stay over from the night before.');
    if (asked && zone) notes.push('Your times are in UTC. We turned them into local time at ' + station + ' (' + zone.replace(/_/g, ' ') + ').');
    if (away) notes.push(plural(away, 'flight') + ' in the file ' + (away === 1 ? 'doesn’t' : 'don’t') + ' touch ' + station + ' and ' + (away === 1 ? 'was' : 'were') + ' left out.');
    var out = [];
    if (perFlight) {
      var A = moves.filter(function (m) { return m.into; }), D = moves.filter(function (m) { return !m.into; }), by = function (x, y) { return x.at - y.at; }; A.sort(by); D.sort(by);
      var join = function (a, d) { a.used = d.used = 1; out.push({ fin: a.no, fout: d.no, from: a.other, to: d.other, a: a.at, d: d.at, ty: a.ty || d.ty, r: a.r != null ? a.r : d.r, tail: a.tail || d.tail, g: d.g || a.g, al: d.al || a.al, late: d.late, line: d.line }); };
      var sure = 0, types = 0;
      A.forEach(function (a) { if (!a.tail) return; var d = D.filter(function (x) { return !x.used && x.tail === a.tail && x.at > a.at; })[0]; if (d) { join(a, d); sure++; } });
      A.forEach(function (a) { if (a.used || !a.next) return; var d = D.filter(function (x) { return !x.used && x.no === a.next && x.at - a.at >= 15 && x.at - a.at < 1.5 * DAY; })[0]; if (d) { join(a, d); sure++; } });
      A.forEach(function (a) { if (a.used) return; var k = a.r == null ? 1 : a.r; var d = D.filter(function (x) { return !x.used && !(x.tail && a.tail) && x.al === a.al && (x.ty === a.ty || !x.ty || !a.ty) && x.at - a.at >= TURN[k] && x.at - a.at <= 360; })[0]; if (d) { join(a, d); if (d.at > 0 && a.at < DAY) types++; } });
      if (types) notes.push(types + ' arrival' + (types > 1 ? 's were' : ' was') + ' matched to the next departure on the same type of aircraft' + (sure ? ', because the rows had no tail number in common' : ', because the file has no tail numbers') + '.');
      A.concat(D).forEach(function (m) { if (!m.used) out.push({ fin: m.into ? m.no : '', fout: m.into ? '' : m.no, from: m.into ? m.other : '', to: m.into ? '' : m.other, a: m.into ? m.at : null, d: m.into ? null : m.at, ty: m.ty, r: m.r, tail: m.tail, g: m.g, al: m.al, late: m.late, line: m.line }); });
    } else moves.forEach(function (m) { var a = m.a, d = m.d; if (a != null && d != null && d <= a) { if (a - d < 720 && a - d > 0 && a < 1200) { bad.push('line ' + m.line + ': leaves at ' + hm(d) + ', before it arrives at ' + hm(a)); return; } d += DAY; } out.push({ fin: m.fin, fout: m.fout, from: m.from, to: m.to, a: a, d: d, ty: m.ty, r: m.r, tail: m.tail, g: m.g, al: m.al, late: m.late, line: m.line }); });
    var f = B.finish(out);
    if (f.stays.length > MAX_ROWS) throw oops('That is ' + f.stays.length + ' planes in a day; the most here is ' + MAX_ROWS + '. One airport is what this needs.', { send: 1 });
    if (!f.stays.length) throw oops('We found no plane with a time we could use.' + (bad[0] ? ' The first row says: ' + bad[0] + '.' : ''), { map: rows.legs ? 0 : 1, send: 1, what: 'no planes' });
    if (f.stays.length < 5 && bad.length > f.stays.length * 4) throw oops('Most of the rows had no time we could read. The first says: ' + bad[0] + '.', { map: 1, send: 1, what: 'bad times' });
    return { stays: f.stays, notes: notes.concat(f.notes), bad: bad, station: station, perFlight: perFlight, days: days, day: zero, utc: asked ? (zone ? 'done' : 'ask') : '' };
  }

  return Object.assign(B, { readText: readText, readBytes: readBytes, readMarkup: readMarkup, pick: pick, tidy: tidy, time: time, date: date, guess: guess, stays: stays, zoneOf: zoneOf, FIELD: FIELD });
});
