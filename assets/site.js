(function () {
  var b = document.querySelector('.burger'), n = document.getElementById('nav');
  if (b) { b.addEventListener('click', function () { var o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o); b.textContent = o ? 'Close' : 'Menu'; });
    n.addEventListener('click', function (e) { if (e.target.closest('a')) { n.classList.remove('open'); b.setAttribute('aria-expanded', false); b.textContent = 'Menu'; } }); }
  var f = document.getElementById('demo-form'); if (!f) return;
  var m = f.querySelector('.msg'), btn = f.querySelector('button');
  // sent by Web3Forms (web3forms.com) to Chockwise's inbox, like chockwise.com's form; the key is meant to be public
  f.addEventListener('submit', function (e) {
    e.preventDefault(); m.className = 'msg';
    var d = {}; new FormData(f).forEach(function (v, k) { d[k] = String(v).trim(); });
    if (d.botcheck) return;
    if (!d.name || !d.company || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email || '')) { m.textContent = 'Please fill in your name, a work email and where you work.'; m.className = 'msg bad'; return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(Object.assign({ access_key: f.dataset.key, subject: 'GateDesk demo request: ' + d.company, from_name: 'GateDesk', page: location.href }, d)) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.success) throw 0; }); })
      .then(function () { if (window.gtag) gtag('event', 'generate_lead', { form: 'gatedesk_demo', role: d.role }); f.reset(); btn.hidden = true; m.textContent = 'Thank you. We’ll write back to set a time.'; m.className = 'msg good'; })
      .catch(function () { btn.disabled = false; btn.textContent = 'Book a demo'; m.innerHTML = 'That didn’t send. Please email <a href="mailto:info@chockwise.com?subject=GateDesk%20demo">info@chockwise.com</a>.'; m.className = 'msg bad'; });
  });
})();
