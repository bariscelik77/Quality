/*
  Languages for the HerdTrack website pages (landing, privacy, terms, support).
  Short text:  data-i18n="key", with the words in window.HERD_TEXT.tr and .af (__title is the page title)
  Attributes:  data-i18n-attr="src:key"
  Long text:   one block per language, <div data-lang="en">, "tr" and "af"; only one is shown
*/
(function () {
  var T = window.HERD_TEXT || {}, title = document.title;
  function all(s) { return [].slice.call(document.querySelectorAll(s)); }
  var texts = all('[data-i18n]').map(function (n) { return [n, n.getAttribute('data-i18n'), n.innerHTML]; });
  var attrs = all('[data-i18n-attr]').map(function (n) { var p = n.getAttribute('data-i18n-attr').split(':'); return [n, p[0], p[1], n.getAttribute(p[0])]; });
  var blocks = all('[data-lang]');
  window.HerdLang.start(function (l) {
    var t = T[l] || {};
    texts.forEach(function (x) { x[0].innerHTML = t[x[1]] || x[2]; });
    attrs.forEach(function (x) { x[0].setAttribute(x[1], t[x[2]] || x[3]); });
    blocks.forEach(function (b) { b.hidden = b.getAttribute('data-lang') !== l; });
    document.title = t.__title || title;
  });
})();
