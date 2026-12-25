// Reelmetry homepage (home.html): the opening film, the sample reel, the short reels, the Instagram browser tip and campaign tags.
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
  function playAloud() { byHand = false; hush(v); film.muted = true; v.muted = false; try { v.currentTime = 0; } catch (e) {} var p = v.play(); if (p) p.catch(function () { v.muted = true; play(); }); }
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

  // opening film: starts silent (browsers block sound until the visitor clicks), wide or tall to fit the screen, only the one that is needed is downloaded
  var film = $('film'), stage = $('stage'), hold = $('hold'), loud = $('loud'), tall = matchMedia('(max-aspect-ratio: 999/1000)');
  var filmOn = auto, filmSeen = true;
  function filmShow() {
    hold.querySelector('path').setAttribute('d', film.paused ? PLAY : PAUSE);
    hold.setAttribute('aria-label', film.paused ? L('Play the film', 'Filmi oynat') : L('Pause the film', 'Filmi duraklat'));
    loud.querySelector('path').setAttribute('d', film.muted ? OFF : ON);
    loud.querySelector('span').textContent = film.muted ? L('Sound on', 'Sesi aç') : L('Sound off', 'Sesi kapat');
  }
  function filmRun() {
    if (!filmOn || !filmSeen || document.hidden) { film.pause(); return; }
    var src = tall.matches ? 'img/film/film-tall.mp4?v=2' : 'img/film/film-wide-heartbeat.mp4';
    if (film.getAttribute('src') !== src) { stage.classList.remove('on'); film.src = src; }
    var p = film.play(); if (p) p.catch(filmShow);
  }
  film.addEventListener('playing', function () { stage.classList.add('on'); filmShow(); });
  film.addEventListener('pause', filmShow);
  film.addEventListener('error', function () { stage.classList.remove('on'); filmShow(); });
  film.addEventListener('volumechange', filmShow);
  hold.addEventListener('click', function () { filmOn = film.paused; filmRun(); });
  loud.addEventListener('click', function () {
    film.muted = !film.muted;
    if (film.muted) return;
    hush(); v.muted = true; filmOn = true;
    try { film.currentTime = 0; } catch (e) {} // the music starts with the film
    filmRun();
  });
  if (tall.addEventListener) tall.addEventListener('change', filmRun);
  document.addEventListener('visibilitychange', filmRun);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { filmSeen = es[es.length - 1].isIntersecting; filmRun(); }).observe(stage);
  hold.hidden = loud.hidden = false; I18N.on(filmShow); filmShow();

  // short reels: play with sound on a click, one at a time
  var clips = [].slice.call(document.querySelectorAll('.clip'));
  function hush(but) { clips.forEach(function (c) { var o = c.querySelector('video'); if (o !== but) o.pause(); }); }
  clips.forEach(function (c) {
    var m = c.querySelector('video'), b = c.querySelector('button');
    b.addEventListener('click', function () { m.controls = true; b.hidden = true; m.play().catch(function () { b.hidden = false; }); m.focus({ preventScroll: true }); });
    m.addEventListener('play', function () { hush(m); film.muted = true; if (!v.muted) v.muted = true; b.hidden = true; });
    m.addEventListener('ended', function () { m.controls = false; b.hidden = false; m.load(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (!es[es.length - 1].isIntersecting) m.pause(); }).observe(c);
  });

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
