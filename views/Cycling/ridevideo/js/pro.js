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
  x.onclick = close;
  box.addEventListener('click', function (e) { if (e.target === box) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
})();
