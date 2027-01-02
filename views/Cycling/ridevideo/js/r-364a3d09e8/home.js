// Reelmetry homepage (home.html): the opening film, the short reels, the Instagram browser tip and campaign tags.
// Opening film: starts silent (browsers block sound until the visitor clicks), wide or tall to fit the screen, only the one that is needed is downloaded.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var L = I18N.L;
  var PLAY = 'M6 3l15 9-15 9z', PAUSE = 'M5 3h5v18H5zM14 3h5v18h-5z';
  var OFF = 'M3 9v6h4l6 5V4L7 9zM16.5 8L15 9.5 17.5 12 15 14.5l1.5 1.5L19 13.5 21.5 16 23 14.5 20.5 12 23 9.5 21.5 8 19 10.5z';
  var ON = 'M3 9v6h4l6 5V4L7 9zM16 7.5v9a5 5 0 0 0 0-9zM16 3v2.2a7 7 0 0 1 0 13.6V21a9.2 9.2 0 0 0 0-18z';
  var saveData = navigator.connection && navigator.connection.saveData;
  var auto = !saveData && !matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window;
  var film = $('film'), stage = $('stage'), hold = $('hold'), loud = $('loud'), tall = matchMedia('(max-aspect-ratio: 999/1000)');
  var filmOn = auto, filmSeen = true;
  var clips = [].slice.call(document.querySelectorAll('.clip'));
  function hush(but) { clips.forEach(function (c) { var o = c.querySelector('video'); if (o !== but) o.pause(); }); }
  function filmShow() {
    hold.querySelector('path').setAttribute('d', film.paused ? PLAY : PAUSE);
    hold.setAttribute('aria-label', film.paused ? L('Play the film', 'Filmi oynat') : L('Pause the film', 'Filmi duraklat'));
    loud.querySelector('path').setAttribute('d', film.muted ? OFF : ON);
    loud.querySelector('span').textContent = film.muted ? L('Sound on', 'Sesi aç') : L('Sound off', 'Sesi kapat');
  }
  function filmRun() {
    if (!filmOn || !filmSeen || document.hidden) { film.pause(); return; }
    var src = tall.matches ? 'img/film/film-tall-rev05.mp4' : 'img/film/film-wide-rev05.mp4';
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
    hush(); filmOn = true;
    try { film.currentTime = 0; } catch (e) {}
    filmRun();
  });
  if (tall.addEventListener) tall.addEventListener('change', filmRun);
  document.addEventListener('visibilitychange', filmRun);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { filmSeen = es[es.length - 1].isIntersecting; filmRun(); }).observe(stage);
  hold.hidden = loud.hidden = false; I18N.on(filmShow); filmShow();
  clips.forEach(function (c) {
    var m = c.querySelector('video'), b = c.querySelector('button');
    b.addEventListener('click', function () { m.controls = true; b.hidden = true; m.play().catch(function () { b.hidden = false; }); m.focus({ preventScroll: true }); });
    m.addEventListener('play', function () { hush(m); film.muted = true; b.hidden = true; });
    m.addEventListener('ended', function () { m.controls = false; b.hidden = false; m.load(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (!es[es.length - 1].isIntersecting) m.pause(); }).observe(c);
  });
  if (/Instagram|FBAN|FBAV|Line\/|TikTok|musical_ly/i.test(navigator.userAgent) && $('inapp')) $('inapp').hidden = false;
  // "Send myself the link": the phone's own share list; where a browser has none, copy the link. Never an email link: it opens the phone's default mail app, often the work one.
  var send = $('sendLink'), sent = $('sendMsg'), EDITOR = 'https://reelmetry.pages.dev/editor?utm_source=phone&utm_medium=self_link', said = null;
  function say() {
    if (!sent || said === null) return;
    sent.textContent = said ? L('Link copied. Paste it into a message to yourself.', 'Bağlantı kopyalandı. Kendinize göndereceğiniz bir mesaja yapıştırın.')
      : L('Could not copy the link. On your computer, open reelmetry.pages.dev/editor', 'Bağlantı kopyalanamadı. Bilgisayarınızda reelmetry.pages.dev/editor adresini açın');
  }
  function copy() {
    var p; try { p = navigator.clipboard.writeText(EDITOR); } catch (e) { p = Promise.reject(e); }
    p.then(function () { said = true; }, function () { said = false; }).then(say);
  }
  I18N.on(say);
  send.addEventListener('click', function (e) {
    e.preventDefault();
    if (window.gtag) window.gtag('event', 'send_editor_link'); // anonymous usage count, no personal data
    if (!navigator.share) { copy(); return; }
    navigator.share({ title: L('Reelmetry web editor', 'Reelmetry web editörü'), url: EDITOR }).catch(function (x) { if (x.name !== 'AbortError') copy(); });
  });
  var tags = location.search.replace(/^\?/, '').split('&').filter(function (p) { return /^utm_/.test(p); }).join('&');
  if (tags) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.origin !== location.origin || a.pathname === location.pathname || a.search) return;
    a.search = '?' + tags;
  }, true);
})();
