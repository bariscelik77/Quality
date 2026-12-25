// Plays the reel exactly as it will be exported, straight from the visitor's files: the chosen moments one after
// another, the numbers on top, the music, and the ride card at the end. Nothing is rendered first.
// Two video elements take turns: while one plays a moment, the other already waits at the start of the next one.
// 'source' mode shows one original clip from start to end instead (to check the timing, or to pick a moment).
import { sourceCrop, drawCamera, camera } from './overlay.js';
import { STAMP_BOX } from './sync.js';
import { drawStamp } from './brand.js';
import { drawSummary, CARD_LEN } from './summary.js';
import { titleCard, hasStats, drawStats, statsAlpha, TITLE_LEN, TITLE_FADE, FADE } from './encode.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** the clip's picture at time t (s) is ready in el when this resolves */
function put(el, clip, t) {
  const fresh = el._clip !== clip;
  el._clip = clip; el._t = t;
  const go = () => { if (el._clip === clip && el._t === t) el.currentTime = Math.max(0.001, t); };
  if (fresh) { el.src = clip.url; el.addEventListener('loadedmetadata', go, { once: true }); } else if (el.readyState >= 1) go();
}
const blank = el => { el.pause(); el._clip = null; el.removeAttribute('src'); el.load(); };

/**
 * st, S: the page's state and settings. getSegs() → moments in playing order; getCard() → ride card data or null;
 * label(seg) → text on the moment; title() → { text, date, summary } or null for no opening title.
 */
export function createPlayer({ canvas, st, S, getSegs, getCard, label, title, after, onChange }) {
  const ctx = canvas.getContext('2d');
  const els = [0, 1].map(() => { const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.hidden = true; document.body.append(v); return v; });
  const music = new Audio(); music.loop = true;
  let a = 0, segs = [], off = [], clipsLen = 0, card = null, k = 0, playing = false, mode = 'reel', src = 0, cardT = null, last = 0, primed = null, painted = null;

  const P = {
    get v() { return els[a]; }, get mode() { return mode; }, get playing() { return playing; }, get segs() { return segs; }, get offsets() { return off; },
    get total() { return clipsLen + (card ? CARD_LEN : 0); }, get clipsLen() { return clipsLen; }, get card() { return card; },
    get k() { return cardT != null ? segs.length : k; },
    /** the original clip on screen and the time in it */
    get clip() { return mode === 'source' ? src : segs[k]?.clip ?? 0; },
    get clipTime() { return els[a].seeking ? els[a]._t : els[a].currentTime; },
    get time() {
      if (mode === 'source') return P.clipTime;
      if (cardT != null) return clipsLen + cardT;
      return segs[k] ? off[k] + clamp(P.clipTime - segs[k].start, 0, segs[k].dur) : 0;
    },
  };

  const vol = () => { for (const v of els) v.volume = clamp(+S.camVol, 0, 1); music.volume = clamp(+S.musicVol, 0, 1); };
  function syncMusic() {
    const url = mode === 'reel' && st.music?.url;
    if (!url || !playing) { music.pause(); return; }
    if (music._url !== url) { music._url = url; music.src = url; }
    const start = (S.mode === 'auto' && st.beats?.offset ? st.beats.offset : 0) + P.time, d = music.duration;
    const at = Number.isFinite(d) ? start % d : start;
    if (Math.abs(music.currentTime - at) > 0.15) music.currentTime = at;
    music.play().catch(() => {});
  }
  const run = () => { els[1 - a].pause(); if (playing && cardT == null) els[a].play().catch(e => { if (e.name !== 'AbortError') P.pause(); }); else els[a].pause(); };
  function prime() {
    primed = null;
    const n = segs[k + 1];
    if (mode !== 'reel' || !n) return;
    primed = n; els[1 - a].pause(); put(els[1 - a], st.clips[n.clip], n.start);
  }
  /** shows moment i, `local` seconds into it */
  function cue(i, local = 0) {
    const s = segs[i];
    if (!s) return;
    cardT = null; k = i;
    if (primed === s && local < 0.01) a = 1 - a; // it is already waiting in the other element
    else { put(els[a], st.clips[s.clip], s.start + local); if (st.fx) st.fx.prevM = null; }
    vol(); run(); prime();
  }
  function advance() {
    const s = segs[k];
    if (k + 1 < segs.length) { if (s.fx) st.fx?.endSegment(s); cue(k + 1); }
    else if (card) { cardT = 0; run(); }
    else { P.pause(); cue(0); }
  }

  P.play = () => {
    if (playing || !st.clips.length) return;
    playing = true; last = performance.now();
    if (mode === 'reel' && P.time >= P.total - 0.05) cue(0); else if (mode === 'source' && els[a].ended) put(els[a], st.clips[src], 0);
    vol(); run(); syncMusic(); onChange();
  };
  P.pause = () => { if (!playing) return; playing = false; els.forEach(v => v.pause()); music.pause(); onChange(); };
  P.toggle = () => (playing ? P.pause() : P.play());
  P.volume = vol;
  P.music = syncMusic;
  P.seek = t => {
    if (mode === 'source') { put(els[a], st.clips[src], clamp(t, 0, st.clips[src].duration - 0.05)); return; }
    if (!segs.length) return;
    t = clamp(t, 0, Math.max(0, P.total - 0.02));
    if (t >= clipsLen && card) { cardT = t - clipsLen; run(); } else {
      let i = segs.length - 1; while (i > 0 && off[i] > t + 1e-6) i--;
      cue(i, Math.min(t - off[i], segs[i].dur - 0.05));
    }
    syncMusic(); onChange();
  };
  /** one original clip, from time t */
  P.source = (i, t = null) => {
    if (!st.clips[i]) return;
    playing = false; music.pause(); els[1 - a].pause();
    mode = 'source'; src = i; cardT = null; primed = null;
    put(els[a], st.clips[i], clamp(t ?? st.clips[i].duration / 2, 0, st.clips[i].duration - 0.05));
    vol(); run(); onChange();
  };
  P.reel = () => { if (mode === 'reel') return; playing = false; mode = 'reel'; P.load(true); };
  /** call when anything about the reel changes: keeps the place if that moment is still there */
  P.load = (force = false) => {
    const cur = segs[k], t = mode === 'reel' && !force ? P.time : 0;
    segs = getSegs(); card = getCard(); off = []; clipsLen = 0;
    for (const s of segs) { off.push(clipsLen); clipsLen += s.dur; }
    if (mode === 'source' && !st.clips[src]) mode = 'reel';
    if (mode === 'source' || !st.clips.length) { onChange(); return; }
    if (!segs.length) { P.pause(); k = 0; cardT = null; onChange(); return; }
    const same = cur && !force ? segs.findIndex(s => s.clip === cur.clip && Math.abs(s.start - cur.start) < 1e-3 && Math.abs(s.dur - cur.dur) < 1e-3) : -1;
    if (same >= 0 && els[a]._clip === st.clips[cur.clip]) { k = same; if (cardT != null && !card) { cardT = null; cue(0); } else prime(); onChange(); } else P.seek(Math.min(t, P.total - 0.05));
  };
  P.clear = () => { playing = false; els.forEach(blank); music.pause(); segs = []; off = []; clipsLen = 0; card = null; cardT = null; k = 0; mode = 'reel'; primed = null; painted = null; };

  /** one frame: call it from requestAnimationFrame */
  P.frame = now => {
    const dt = (now - last) / 1000; last = now;
    if (!st.layout || !st.clips.length) return;
    const { W, H } = st.layout, v = els[a];
    if (cardT != null) {
      if (playing) { cardT += clamp(dt, 0, 0.25); if (cardT >= CARD_LEN) { cardT = CARD_LEN - 0.02; P.pause(); } }
      if (card) drawSummary(ctx, card, cardT, W, H);
      return;
    }
    const seg = mode === 'reel' ? segs[k] : st.segs.find(s => !s.off && s.clip === src && v.currentTime >= s.start && v.currentTime < s.start + s.dur) || null;
    if (mode === 'reel' && !seg) return;
    if (playing && !v.seeking) {
      if (mode === 'reel' && (v.currentTime >= seg.start + seg.dur - 0.015 || v.ended)) { advance(); return P.frame(now); }
      if (mode === 'source' && v.ended) P.pause();
    }
    if (v.readyState < 2 || (v._clip !== painted?.clip && v.seeking)) return; // keep the last picture until the new one is there
    painted = { clip: v._clip };
    const clip = v._clip, crop = sourceCrop(v.videoWidth, v.videoHeight, S.stamp, STAMP_BOX), local = Math.max(0, v.currentTime - (seg?.start ?? 0)), live = mode === 'reel' && playing;
    if (seg?.fx && st.fx) st.fx.frame(ctx, v, st.layout, crop, seg, local, live); else drawCamera(ctx, v, st.layout, crop);
    const outT = live ? off[k] + local : 0, ti = live ? title?.() : null; // paused pictures stay clean: stats, no opening title
    if (hasStats(clip, v.currentTime, st.overlay)) drawStats(ctx, st.overlay, clip.startUtc + v.currentTime, label(seg), ti ? statsAlpha(outT) : 1);
    after?.(ctx);
    drawStamp(ctx, W, H); // the logo is always on in the web versions
    if (live) {
      if (ti && outT < TITLE_LEN + TITLE_FADE) titleCard(ctx, { overlay: st.overlay, summary: ti.summary, title: ti.text, date: ti.date }, st.layout, outT < TITLE_LEN ? 1 : 1 - (outT - TITLE_LEN) / TITLE_FADE);
      if (S.mode !== 'full' && !seg.fx) {
        const f = Math.min(FADE, seg.dur / 5), al = Math.max(0, 1 - local / f, 1 - (seg.dur - local) / f);
        if (al > 0) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, al)})`; ctx.fillRect(0, 0, W, H); }
      }
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) P.pause(); }); // the drawing stops in a hidden tab
  return P;
}

/** small pictures of moments: get(clip, t) → a JPEG address, made one after another in the background and kept */
export function createThumbs() {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.hidden = true; document.body.append(v);
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 108;
  const g = cv.getContext('2d'), box = { W: 192, H: 108, kind: 'landscape' }, kept = new Map();
  let chain = Promise.resolve();
  const ready = (ev, ms = 6000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('slow')), ms); v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true }); });
  const key = (clip, t) => `${clip.url}|${t.toFixed(1)}|${camera.rot}`;
  const show = async (clip, t) => {
    if (v._url !== clip.url) { v._url = clip.url; const w = ready('loadedmetadata'); v.src = clip.url; await w; }
    const w = ready('seeked'); v.currentTime = Math.max(0.001, t); await w;
    return sourceCrop(v.videoWidth, v.videoHeight, 'off', STAMP_BOX);
  };
  return {
    /** one frame as a canvas in the shape of the video format, or null */
    frame(clip, t, L, width) {
      const job = chain.then(async () => {
        const crop = await show(clip, t), c = document.createElement('canvas');
        c.width = width; c.height = Math.round((width * L.H) / L.W);
        const k = width / L.W, cg = c.getContext('2d');
        cg.scale(k, k); drawCamera(cg, v, L, crop);
        return c;
      }).catch(() => { v._url = null; return null; });
      chain = job;
      return job;
    },
    get(clip, t) {
      const id = key(clip, t);
      if (!kept.has(id)) {
        const job = chain.then(async () => {
          drawCamera(g, v, box, await show(clip, t));
          return cv.toDataURL('image/jpeg', 0.7);
        }).catch(() => { v._url = null; kept.delete(id); return null; });
        chain = job; kept.set(id, job);
      }
      return kept.get(id);
    },
    clear() { kept.clear(); v._url = null; v.removeAttribute('src'); v.load(); },
  };
}
