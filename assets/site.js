(function () {
  var b = document.querySelector('.burger'), n = document.getElementById('nav');
  if (b) { b.addEventListener('click', function () { var o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o); b.textContent = o ? 'Close' : 'Menu'; });
    n.addEventListener('click', function (e) { if (e.target.closest('a')) { n.classList.remove('open'); b.setAttribute('aria-expanded', false); b.textContent = 'Menu'; } }); }
  var f = document.getElementById('demo-form'); if (!f) return;
  var m = f.querySelector('.msg'), btn = f.querySelector('button');
  // Saved on Chockwise's own server (leads.py, Dec 23, 2026: the form service before it lost every request). If that can't
  // be reached, the visitor gets an email with their answers already in it, never a "Thank you" for nothing.
  f.addEventListener('submit', function (e) {
    e.preventDefault(); m.className = 'msg';
    var d = {}; new FormData(f).forEach(function (v, k) { d[k] = String(v).trim(); });
    if (d.botcheck) return;
    if (!d.name || !d.company || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email || '')) { m.textContent = 'Please fill in your name, a work email and where you work.'; m.className = 'msg bad'; return; }
    btn.disabled = true; btn.textContent = 'Sending…'; d.page = location.href.slice(0, 300);
    var stop = window.AbortController ? new AbortController() : null, late = setTimeout(function () { if (stop) stop.abort(); }, 15000);
    fetch(f.dataset.to, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), signal: stop ? stop.signal : undefined })
      .then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw 0; })
      .then(function () { if (window.gtag) gtag('event', 'generate_lead', { form: 'gatedesk_demo', role: d.role }); f.reset(); btn.hidden = true; m.textContent = 'Thank you. We have your request and will write back to set a time.'; m.className = 'msg good'; })
      .catch(function () {
        btn.disabled = false; btn.textContent = 'Book a demo';
        var a = document.createElement('a'); a.textContent = 'Send it as an email instead';
        a.href = 'mailto:info@chockwise.com?subject=' + encodeURIComponent('GateDesk demo request: ' + d.company) + '&body=' + encodeURIComponent('Name: ' + d.name + '\nEmail: ' + d.email + '\nAirline or airport: ' + d.company + '\nWorks on: ' + d.role + '\n\n' + (d.message || ''));
        m.textContent = 'That didn’t go through. '; m.appendChild(a); m.appendChild(document.createTextNode('. Your answers are already in it.')); m.className = 'msg bad';
      }).then(function () { clearTimeout(late); });
  });
})();
