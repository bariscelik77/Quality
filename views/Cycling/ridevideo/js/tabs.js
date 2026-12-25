// Side panel in steps (Files, Sync, Clips, Look, Sound, Ride summary...), so the page fits on one screen.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let current = 'files';

export function showTab(name) {
  current = name;
  $$('[data-tab]').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
  $$('.tab').forEach(t => (t.hidden = t.id !== `tab-${name}`));
  $('.tab-body').scrollTop = 0;
}

/** call when files change: steps that need a file stay grey until it is there */
export function refreshTabs({ ride, clips }) {
  const ready = { sync: ride && clips, clips, look: clips, sound: clips, summary: ride };
  $$('[data-tab]').forEach(b => { if (b.dataset.tab in ready) b.disabled = !ready[b.dataset.tab]; });
  if (current in ready && !ready[current]) showTab('files');
}

/** the finished video gets its own step, which goes away when a new one is started */
export function showDone(on) {
  $('[data-tab="done"]').hidden = !on;
  if (on) showTab('done'); else if (current === 'done') showTab('clips');
}

$$('[data-tab]').forEach(b => (b.onclick = () => showTab(b.dataset.tab)));
// links to the privacy note open the step that holds it (js/signup.js unfolds the note)
document.addEventListener('click', e => { if (e.target.closest?.('a[href="#privacy"]')) showTab('info'); }, true);
if (location.hash === '#privacy') showTab('info');
refreshTabs({ ride: false, clips: false });
