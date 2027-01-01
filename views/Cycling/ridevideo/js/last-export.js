// The finished video stays in the export window until the next one is made. When something was changed since,
// it is no longer what the editor shows: say so, and take the share buttons away, so nobody posts the old one by mistake.
// Used by the free page and the Pro page.
const $ = s => document.querySelector(s);

/** state() = everything that shapes the video, as text. Returns made(shape), called when a video is started, and check(), called when the window opens */
export function initLastExport({ state, L }) {
  const note = $('#oldNote'), save = $('#downloadLink'), share = $('#shareBox');
  let was = null, shape = '';
  return {
    made(s) { was = state(); shape = s; note.hidden = true; save.classList.add('btn-ride'); },
    check() {
      const done = !$('#result').hidden, old = was !== null && was !== state();
      note.hidden = !(done && old);
      note.textContent = L(`Previous video (${shape}), made before your last changes. Press “Export video” for a new one.`,
        `Önceki video (${shape}), son değişikliklerinizden önce yapıldı. Yenisi için “Videoyu dışa aktar”a basın.`);
      save.classList.toggle('btn-ride', !old);
      share.hidden = old || !share.childElementCount; // emptied when there is nothing to share
    },
  };
}

/** the settings and moments a video is made from; names instead of clip numbers, because those move when files are added;
 * the tall format used last, and the crop and places of another format, don't change this video */
export const videoState = ({ exported, tall, pan, place, ...S }, st, extra = []) => JSON.stringify([S, S.kind === 'vertical-crop' ? pan : 0, place?.[S.kind], st.rideFile, st.sport, st.tz, st.offset,
  st.segs.filter(s => !s.off).map(s => [st.clips[s.clip]?.name, s.start, s.dur, s.label, s.fx, st.clips[s.clip]?.noStats, st.clips[s.clip]?.startUtc]), $('#titleIn').value, window.I18N?.lang, ...extra]);
