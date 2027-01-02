// The 12 "Reelmetry Originals" reel tracks, composed for Reelmetry (see music/LICENSE-Reelmetry-Originals.txt).
// Same tracks, moods and order as the phone app 0.9.22. A track is only downloaded when it is played or chosen.
const TRACKS = [
  ['pedal-rush', 'Pedal Rush', 'Energetic'], ['breakaway', 'Breakaway', 'Energetic'], ['tailwind-drive', 'Tailwind Drive', 'Energetic'],
  ['golden-hour', 'Golden Hour', 'Chill'], ['coastal-cruise', 'Coastal Cruise', 'Chill'], ['morning-mist', 'Morning Mist', 'Chill'],
  ['summit-push', 'Summit Push', 'Epic'], ['last-climb', 'Last Climb', 'Epic'], ['horizon-line', 'Horizon Line', 'Epic'],
  ['sunny-spokes', 'Sunny Spokes', 'Fun'], ['puddle-jump', 'Puddle Jump', 'Fun'], ['weekend-wheels', 'Weekend Wheels', 'Fun'],
];
const MOODS = [['', 'All', 'Tümü'], ['Energetic', 'Energetic', 'Enerjik'], ['Chill', 'Chill', 'Sakin'], ['Epic', 'Epic', 'Epik'], ['Fun', 'Fun', 'Eğlenceli']];

/** onPick({ name, url }) when a track is chosen. Returns { draw(), stop() }: draw again after a language or music change */
export function initOriginals({ L, onPick, onError, current }) {
  const box = document.querySelector('#origList'), moods = document.querySelector('#origMoods'), audio = new Audio();
  let mood = '', playing = null;
  const src = id => new URL(`../../music/${id}.m4a`, import.meta.url).href;
  const stop = () => { audio.pause(); playing = null; };

  function draw() {
    moods.innerHTML = MOODS.map(([k, en, tr]) => `<button type="button" data-mood="${k}" class="${k === mood ? 'on' : ''}" aria-pressed="${k === mood}">${L(en, tr)}</button>`).join('');
    box.innerHTML = TRACKS.filter(t => !mood || t[2] === mood).map(([id, title, m]) => {
      const on = current() === src(id), p = playing === id, mm = MOODS.find(x => x[0] === m);
      return `<li class="${on ? 'on' : ''}"><button type="button" class="btn small" data-play="${id}" aria-label="${p ? L('Stop', 'Durdur') : L('Listen', 'Dinle')}: ${title}">${p ? '■' : '▶'}</button>`
        + `<span class="nm">${title} <small>${L(mm[1], mm[2])}</small></span>`
        + `<button type="button" class="btn small" data-use="${id}"${on ? ' disabled' : ''}>${on ? L('Picked', 'Seçildi') : L('Use', 'Kullan')}</button></li>`;
    }).join('');
  }
  moods.onclick = e => { const b = e.target.closest('[data-mood]'); if (b) { mood = b.dataset.mood; draw(); } };
  box.onclick = e => {
    const p = e.target.closest('[data-play]')?.dataset.play, u = e.target.closest('[data-use]')?.dataset.use;
    if (p) {
      if (playing === p) stop();
      else { playing = p; audio.src = src(p); audio.play().catch(err => { if (err.name !== 'AbortError' && playing === p) { stop(); draw(); onError(err); } }); }
      draw();
    } else if (u) { stop(); onPick({ name: `${TRACKS.find(t => t[0] === u)[1]} · Reelmetry Originals`, url: src(u) }); draw(); }
  };
  audio.onended = () => { playing = null; draw(); };
  draw();
  return { draw, stop: () => { stop(); draw(); } };
}
