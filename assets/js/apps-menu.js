/*
  "My Apps" drop-down in the top menu of every page.
  How a page uses it: give the menu link data-apps-menu, e.g.
    <a href="../../index.html#apps" data-apps-menu>My Apps</a>
  and load this script after the header. Clicking the link opens a small list (Reelmetry, Yuvaly, HerdTrack)
  instead of following the link; without JavaScript the link goes to the Apps section on the home page.
  To add an app, add a line to APPS (path is from the site root).
*/
(function () {
  var APPS = [
    { name: 'Reelmetry', en: 'Ride videos with live data', tr: 'Canlı verili sürüş videoları', af: 'Fietsritvideo’s met regstreekse data', path: 'views/Cycling/cycling.html', icon: 'views/Cycling/ridevideo/img/icon-192.png' },
    { name: 'Yuvaly', en: 'Family calendar and shopping list', tr: 'Aile takvimi ve alışveriş listesi', af: 'Gesinskalender en inkopielys', path: 'views/Yuvaly/yuvaly.html', icon: 'views/Yuvaly/img/icon.png' },
    { name: 'HerdTrack', en: 'Herd book for cattle farms', tr: 'Sığır çiftlikleri için sürü defteri', af: 'Kudderegister vir beesplase', path: 'views/HerdTrack/index.html', icon: 'views/HerdTrack/img/icon.png' }
  ];
  var me = document.currentScript;
  var root = new URL('../../', me ? me.src : location.href);

  var css = document.createElement('style');
  css.textContent =
    '[data-apps-menu]{display:inline-flex;align-items:center;gap:4px;cursor:pointer}' +
    '[data-apps-menu]::after{content:"";width:6px;height:6px;border-right:1.6px solid currentColor;border-bottom:1.6px solid currentColor;transform:translateY(-2px) rotate(45deg);margin-left:3px;transition:transform .15s}' +
    '[data-apps-menu][aria-expanded="true"]::after{transform:translateY(1px) rotate(-135deg)}' +
    '.apps-menu{position:fixed;z-index:1000;min-width:260px;max-width:calc(100vw - 16px);background:#fff;border:1px solid #e3e7e6;border-radius:14px;box-shadow:0 18px 40px rgba(16,19,20,.16);padding:6px;font-family:Inter,"Segoe UI",system-ui,sans-serif}' +
    '.apps-menu[hidden]{display:none}' +
    '.apps-menu a{display:flex;align-items:center;gap:12px;padding:9px 10px;border-radius:10px;text-decoration:none;color:#101314!important}' +
    '.apps-menu a:hover,.apps-menu a:focus-visible{background:#f5f7f6;outline:none}' +
    '.apps-menu a[aria-current="page"]{background:#e3f1ec}' +
    '.apps-menu img{width:36px;height:36px;border-radius:9px;flex:none}' +
    '.apps-menu b{display:block;font-size:15px;font-weight:700;line-height:1.2}' +
    '.apps-menu small{display:block;font-size:12.5px;color:#6b757b;line-height:1.3;margin-top:2px;font-weight:500}';
  document.head.appendChild(css);

  var here = location.pathname.replace(/\/index\.html$/, '/');
  [].slice.call(document.querySelectorAll('[data-apps-menu]')).forEach(function (trigger, n) {
    var menu = document.createElement('div');
    menu.className = 'apps-menu'; menu.id = 'apps-menu-' + n; menu.hidden = true;
    menu.setAttribute('role', 'menu');
    var labels = [];
    APPS.forEach(function (app) {
      var url = new URL(app.path, root);
      var a = document.createElement('a');
      a.href = url.href; a.setAttribute('role', 'menuitem');
      var path = url.pathname.replace(/\/index\.html$/, '/');
      var inApp = here === path || (app.name === 'Reelmetry' && here.indexOf('/views/Cycling/') !== -1) ||
                  (app.name === 'Yuvaly' && here.indexOf('/views/Yuvaly/') !== -1) ||
                  (app.name === 'HerdTrack' && here.indexOf('/views/HerdTrack/') !== -1);
      if (inApp) a.setAttribute('aria-current', 'page');
      var img = document.createElement('img'); img.src = new URL(app.icon, root).href; img.alt = ''; img.width = 36; img.height = 36;
      var txt = document.createElement('span');
      var b = document.createElement('b'); b.textContent = app.name;
      var s = document.createElement('small');
      txt.appendChild(b); txt.appendChild(s);
      a.appendChild(img); a.appendChild(txt);
      labels.push(function () { s.textContent = app[document.documentElement.lang] || app.en; });
      menu.appendChild(a);
    });
    document.body.appendChild(menu);
    trigger.setAttribute('aria-haspopup', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', menu.id);
    trigger.setAttribute('role', 'button');

    function place() {
      var r = trigger.getBoundingClientRect();
      var w = menu.offsetWidth;
      var left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      menu.style.left = left + 'px';
      menu.style.top = (r.bottom + 8) + 'px';
    }
    function open() {
      labels.forEach(function (f) { f(); });
      menu.hidden = false; place();
      trigger.setAttribute('aria-expanded', 'true');
    }
    function close() {
      if (menu.hidden) return;
      menu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    }
    trigger.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (menu.hidden) { open(); var first = menu.querySelector('a'); if (e.detail === 0 && first) first.focus(); }
      else close();
    });
    trigger.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); open(); menu.querySelector('a').focus(); }
    });
    menu.addEventListener('keydown', function (e) {
      var items = [].slice.call(menu.querySelectorAll('a')), i = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { close(); trigger.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    });
    document.addEventListener('click', function (e) { if (!menu.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    /* phones fire resize when the address bar hides, so only a width change closes the list */
    var lastW = window.innerWidth;
    window.addEventListener('resize', function () { if (window.innerWidth !== lastW) { lastW = window.innerWidth; close(); } else if (!menu.hidden) place(); });
    window.addEventListener('scroll', function () { if (!menu.hidden) place(); }, { passive: true });
    /* the menu bar scrolls sideways on phones: keep the list under the link */
    var bar = trigger.closest('nav');
    if (bar) bar.addEventListener('scroll', function () { if (!menu.hidden) place(); }, { passive: true });
  });
})();
