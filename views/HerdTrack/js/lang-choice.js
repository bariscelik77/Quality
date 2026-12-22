/*
  The language choice for all HerdTrack pages: English, Turkish or Afrikaans.
  English and Turkish use the "lang" setting of the whole site. The rest of the site has no Afrikaans,
  so that choice is kept apart, in "herdtrack-lang".
  Load this before site-lang.js (website pages) or demo-lang.js (demo screens).
*/
window.HerdLang = (function () {
  function read(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function get() {
    if (read('herdtrack-lang') === 'af') return 'af';
    var l = read('lang');
    if (l === 'en' || l === 'tr') return l;
    var m = /^(tr|af)\b/i.exec(navigator.language || '');
    return m ? m[1].toLowerCase() : 'en';
  }
  function set(l) {
    try {
      if (l === 'af') localStorage.setItem('herdtrack-lang', 'af');
      else { localStorage.removeItem('herdtrack-lang'); localStorage.setItem('lang', l); }
    } catch (e) {}
  }
  /* calls apply(language) now, on a click on the EN/TR/AF button, and when the choice changes in another tab or frame */
  function start(apply) {
    var now;
    function show(l) {
      now = l;
      apply(l);
      document.documentElement.lang = l;
      [].forEach.call(document.querySelectorAll('.lang-sw button'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-l') === l ? 'true' : 'false'); });
    }
    function check() { if (get() !== now) show(get()); }
    [].forEach.call(document.querySelectorAll('[data-lang-sw]'), function (box) {
      box.className = 'lang-sw'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Language / Dil / Taal');
      box.innerHTML = [['en', 'English'], ['tr', 'Türkçe'], ['af', 'Afrikaans']].map(function (x) {
        return '<button type="button" data-l="' + x[0] + '" lang="' + x[0] + '" title="' + x[1] + '">' + x[0].toUpperCase() + '</button>';
      }).join('');
      box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { set(b.getAttribute('data-l')); show(b.getAttribute('data-l')); } });
    });
    window.addEventListener('storage', check);
    window.addEventListener('pageshow', check);
    show(get());
  }
  return { start: start };
})();
