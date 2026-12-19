// Reelmetry Pro private page: Google sign-in (Google Identity Services).
// Only the owner's Google account opens the page. The check runs in the browser (GitHub Pages has no server),
// so it keeps the page private from visitors but is not strong security.
// Setup: create an OAuth "Web application" client ID in Google Cloud Console with the authorised JavaScript origin
// https://bariscelik77.github.io and paste it into CLIENT_ID below.
(function () {
  var CLIENT_ID = '537915877511-d2mtjqo6q5jll85j1isdc5m77gmju2jj.apps.googleusercontent.com';
  // SHA-256 of the allowed email (lower case), so the address itself is not published on the page
  var ALLOWED = [
    '59ef6d5beabb6ef6414be6a7ad55e5e06bfa9758c0fb16b97a001930a0cdf32b', // Prof
    '6c5d1431547863fafd969a6fa6c6f6c74f0f5e2e260f898a2312ec60e3caa423', // Olcay (added 19 Dec 2026)
  ];
  var KEY = 'reelmetry-pro-ok', DAYS = 30;

  var L = function (en, tr) { return window.I18N ? window.I18N.L(en, tr) : en; };
  var msg = function (en, tr) { document.getElementById('gMsg').textContent = L(en, tr); };
  function unlock() { document.body.classList.remove('gated'); document.getElementById('gOut').hidden = false; }
  function lock() { document.body.classList.add('gated'); document.getElementById('gOut').hidden = true; }

  async function sha256(t) {
    var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function payload(jwt) {
    var p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(p + '==='.slice((p.length + 3) % 4)))));
  }

  async function onCredential(r) {
    try {
      var p = payload(r.credential);
      var ok = p.aud === CLIENT_ID && p.email_verified && p.exp * 1000 > Date.now() && ALLOWED.indexOf(await sha256(String(p.email).toLowerCase())) >= 0;
      if (!ok) { msg('This Google account has no access to Reelmetry Pro.', 'Bu Google hesabının Reelmetry Pro erişimi yok.'); return; }
      localStorage.setItem(KEY, String(Date.now() + DAYS * 864e5));
      msg('', ''); unlock();
    } catch (e) { console.warn('[RM-501]', e); msg('Sign-in failed. Please try again. (ref RM-501)', 'Giriş başarısız. Lütfen tekrar deneyin. (kod RM-501)'); }
  }

  function startGoogle() {
    if (!CLIENT_ID) { msg('Google sign-in is not set up yet.', 'Google ile giriş henüz kurulmadı.'); return; }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = function () {
      google.accounts.id.initialize({ client_id: CLIENT_ID, callback: onCredential, auto_select: true });
      google.accounts.id.renderButton(document.getElementById('gBtn'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with' });
      google.accounts.id.prompt();
    };
    s.onerror = function () { msg('Google sign-in could not load. Check the connection. (ref RM-502)', 'Google ile giriş yüklenemedi. Bağlantıyı kontrol edin. (kod RM-502)'); };
    document.head.appendChild(s);
  }

  document.getElementById('gOut').onclick = function () {
    localStorage.removeItem(KEY);
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    lock(); if (!window.google) startGoogle();
  };

  if (+localStorage.getItem(KEY) > Date.now()) unlock();
  else { localStorage.removeItem(KEY); startGoogle(); }
})();
