// Google Play and App Store buttons, shared by the Reelmetry pages (home.html, index.html, quick-start.html and ../cycling.html).
// LAUNCH SWITCH: when an app is public, set live to true here (App Store: also paste its link in url).
// Every button with data-store="play" or data-store="apple" then changes from "coming soon" to a real link,
// everything marked data-until="play" (testing, "coming soon") disappears and everything marked data-after="play" appears.
(function () {
  var STORES = {
    play: { live: false, url: 'https://play.google.com/store/apps/details?id=com.reelmetry.app',
      soon: ['Google Play: coming soon', 'Google Play: yakında'], get: ['Get it on Google Play', 'Google Play’den edinin'] },
    apple: { live: false, url: '',
      soon: ['App Store: coming soon', 'App Store: yakında'], get: ['Download on the App Store', 'App Store’dan indirin'] }
  };
  var L = function (t) { return window.I18N ? window.I18N.L(t[0], t[1]) : t[0]; };
  function isLive(k) { return STORES[k].live && !!STORES[k].url; }
  function label() {
    [].forEach.call(document.querySelectorAll('[data-until]'), function (e) { e.hidden = isLive(e.getAttribute('data-until')); });
    [].forEach.call(document.querySelectorAll('[data-after]'), function (e) { e.hidden = !isLive(e.getAttribute('data-after')); });
    [].forEach.call(document.querySelectorAll('[data-store]'), function (a) {
      var s = STORES[a.getAttribute('data-store')], live = s.live && !!s.url;
      a.textContent = L(live ? s.get : s.soon);
      a.classList.toggle('soon', !live);
      if (live) { a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.removeAttribute('aria-disabled'); }
      else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); }
    });
  }
  if (window.I18N) window.I18N.on(label);
  label();
})();
