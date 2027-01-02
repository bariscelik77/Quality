// Reelmetry Pro gate (free web version).
// Pro-only features are shown locked with a PRO badge; clicking one opens a short box that points to the phone apps.
// The store buttons in the box are switched on in stores.js when the apps are public.
(function () {
  var box = document.getElementById('proBox'), x = document.getElementById('proClose');
  if (!box) return;
  var last = null;
  function open() {
    last = document.activeElement;
    (document.querySelector('dialog[open]') || document.body).appendChild(box); // an open window would otherwise cover the box
    box.hidden = false; x.focus();
  }
  function close() { box.hidden = true; if (last && last.focus) last.focus(); }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-pro]')) { e.preventDefault(); open(); }
  });
  // "Email me when Pro launches": only the email, the language and the consent are sent
  var form = document.getElementById('proForm'), msg = document.getElementById('proFormMsg'), KEY = 'reelmetry-pro-notify';
  var L = function (en, tr) { return window.I18N ? window.I18N.L(en, tr) : en; };
  function done() { form.hidden = true; msg.textContent = L('Thanks. We will email you once, when Pro is out.', 'Teşekkürler. Pro çıktığında size bir kez e-posta göndereceğiz.'); }
  try { if (localStorage.getItem(KEY)) done(); } catch (e) {}
  if (window.I18N) window.I18N.on(function () { if (form.hidden) done(); else msg.textContent = ''; });
  form.onsubmit = function (e) {
    e.preventDefault();
    var email = form.elements.email.value.trim(), btn = form.querySelector('[type=submit]');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = L('Please enter a valid email.', 'Lütfen geçerli bir e-posta girin.'); form.elements.email.focus(); return; }
    if (!form.elements.consent.checked) { msg.textContent = L('Please tick the box first.', 'Lütfen önce kutuyu işaretleyin.'); return; }
    var data = new FormData();
    data.append('request', 'pro-launch email');
    data.append('email', email);
    data.append('consent', 'yes, ' + new Date().toISOString());
    data.append('language', window.I18N ? window.I18N.lang : 'en');
    data.append('_gotcha', form.elements._gotcha.value);
    data.append('_subject', 'Reelmetry: tell me when Pro launches');
    btn.disabled = true; msg.textContent = L('Sending…', 'Gönderiliyor…');
    fetch(document.getElementById('joinForm').getAttribute('data-endpoint'), { method: 'POST', body: data, headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); })
      .then(function () {
        try { localStorage.setItem(KEY, '1'); } catch (e) {}
        if (window.gtag) window.gtag('event', 'sign_up', { method: 'pro_launch' }); // counts only, no email
        done();
      })
      .catch(function () { msg.textContent = L('Could not send. Please try again later. (ref RM-631)', 'Gönderilemedi. Lütfen daha sonra tekrar deneyin. (kod RM-631)'); })
      .then(function () { btn.disabled = false; });
  };
  // the privacy note is in the Help window: close this box so it can be read
  box.addEventListener('click', function (e) { if (e.target.closest('a[href="#privacy"]')) close(); });
  x.onclick = close;
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
})();
