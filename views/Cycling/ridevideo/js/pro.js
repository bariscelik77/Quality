// Reelmetry Pro gate (free web version).
// Pro-only features are shown locked with a PRO badge; tapping one opens a short box that points to the Android app.
// When the Android app is public on Google Play, set PLAY_LIVE to true: the button then opens the store page.
(function () {
  var PLAY_LIVE = false;
  var box = document.getElementById('proBox'), link = document.getElementById('playLink'), txt = document.getElementById('playTxt');
  if (!box) return;
  var L = function (en, tr) { return window.I18N ? window.I18N.L(en, tr) : en; };
  var live = function () { return PLAY_LIVE || link.getAttribute('data-live') === 'true'; };
  var label = function () {
    txt.textContent = live() ? L('Get it on Google Play', 'Google Play’den edinin') : L('Coming soon on Google Play', 'Yakında Google Play’de');
    link.classList.toggle('soon', !live());
    link.setAttribute('aria-disabled', live() ? 'false' : 'true');
  };
  var last = null;
  function open() { last = document.activeElement; label(); box.hidden = false; document.getElementById('proClose').focus(); }
  function close() { box.hidden = true; if (last && last.focus) last.focus(); }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-pro]')) { e.preventDefault(); open(); }
  });
  link.addEventListener('click', function (e) { if (!live()) e.preventDefault(); });
  document.getElementById('proClose').onclick = close;
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
  if (window.I18N) window.I18N.on(label);
  label();
})();
