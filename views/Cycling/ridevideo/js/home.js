// Reelmetry homepage (home.html): the sample reel, the Instagram browser tip and campaign tags.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var L = I18N.L;
  var v = $('vid'), big = $('big'), ctl = $('ctl'), pause = $('pause'), sound = $('sound');
  var PLAY = 'M6 3l15 9-15 9z', PAUSE = 'M5 3h5v18H5zM14 3h5v18h-5z';
  var OFF = 'M3 9v6h4l6 5V4L7 9zM16.5 8L15 9.5 17.5 12 15 14.5l1.5 1.5L19 13.5 21.5 16 23 14.5 20.5 12 23 9.5 21.5 8 19 10.5z';
  var ON = 'M3 9v6h4l6 5V4L7 9zM16 7.5v9a5 5 0 0 0 0-9zM16 3v2.2a7 7 0 0 1 0 13.6V21a9.2 9.2 0 0 0 0-18z';
  var byHand = false; // the visitor paused it: don't start it again on scroll

  function show() {
    big.hidden = !v.paused; ctl.hidden = v.paused;
    pause.querySelector('path').setAttribute('d', v.paused ? PLAY : PAUSE);
    pause.setAttribute('aria-label', L('Pause', 'Duraklat'));
    sound.querySelector('path').setAttribute('d', v.muted ? OFF : ON);
    sound.setAttribute('aria-label', v.muted ? L('Turn sound on', 'Sesi aç') : L('Turn sound off', 'Sesi kapat'));
  }
  function play() { var p = v.play(); if (p) p.catch(show); }
  function playAloud() { byHand = false; v.muted = false; try { v.currentTime = 0; } catch (e) {} var p = v.play(); if (p) p.catch(function () { v.muted = true; play(); }); }
  ['play', 'pause', 'volumechange'].forEach(function (e) { v.addEventListener(e, show); });
  big.addEventListener('click', playAloud);
  pause.addEventListener('click', function () { byHand = true; v.pause(); big.focus({ preventScroll: true }); });
  sound.addEventListener('click', function () { v.muted = !v.muted; });
  $('watch').addEventListener('click', function (e) {
    e.preventDefault();
    var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    v.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
    playAloud();
  });

  // plays silently while it is on screen, unless the visitor asked for less motion or less data
  var saveData = navigator.connection && navigator.connection.saveData;
  var auto = !saveData && !matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window;
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
    var on = es[es.length - 1].isIntersecting;
    if (on && auto && !byHand && v.paused) { v.muted = true; play(); }
    else if (!on && !v.paused) v.pause();
  }, { threshold: 0.35 }).observe(v);
  I18N.on(show); show();

  // Google's group and Play pages need the visitor's own sign-in, which in-app browsers don't have
  if (/Instagram|FBAN|FBAV|Line\/|TikTok|musical_ly/i.test(navigator.userAgent)) $('inapp').hidden = false;

  // keep campaign tags (utm_...) when moving on to the editor or the quick start
  var tags = location.search.replace(/^\?/, '').split('&').filter(function (p) { return /^utm_/.test(p); }).join('&');
  if (tags) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.origin !== location.origin || a.pathname === location.pathname || a.search) return;
    a.search = '?' + tags;
  }, true);
})();
