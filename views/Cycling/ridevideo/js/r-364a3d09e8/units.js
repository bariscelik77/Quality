// Kilometres or miles (same rules as the phone app, 0.10.1). Rides are always kept in metric;
// this only changes how speed, pace, distance and height are written, on the page and on the video.
const PER_KM = 0.621371192, FEET = 3.280839895;
// countries with road signs in miles, and their time zones (hours from UTC): many browsers elsewhere
// are set to English (United States), so the language alone is not enough, the clock has to fit too
const MILE_COUNTRIES = { US: [-10, -4], GB: [0, 1], LR: [0, 0], MM: [6.5, 6.5] };

export function usesMiles(locale = navigator.language, hours = -new Date().getTimezoneOffset() / 60) {
  const zone = MILE_COUNTRIES[(String(locale || '').split('-').pop() || '').toUpperCase()];
  return !!zone && hours >= zone[0] && hours <= zone[1];
}

export const units = {
  miles: false,
  speed: kmh => (units.miles ? kmh * PER_KM : kmh),
  dist: km => (units.miles ? km * PER_KM : km),
  height: m => (units.miles ? m * FEET : m),
  get speedUnit() { return units.miles ? 'mph' : 'km/h'; },
  get distUnit() { return units.miles ? 'mi' : 'km'; },
  get heightUnit() { return units.miles ? 'ft' : 'm'; },
};

/** rewrites the "km/h" or "/km" inside a moment's name, for moments changed by hand (they are not picked again) */
export function relabel(label) {
  if (!label) return label;
  return label
    .replace(/(\d+) (km\/h|mph)/, (all, v, u) => (u === units.speedUnit ? all : `${Math.round(units.miles ? v * PER_KM : v / PER_KM)} ${units.speedUnit}`))
    .replace(/(\d+):(\d\d) \/(km|mi)/, (all, m, s, u) => {
      if (u === units.distUnit) return all;
      const t = Math.round((+m * 60 + +s) * (units.miles ? 1 / PER_KM : PER_KM));
      return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} /${units.distUnit}`;
    });
}

/** the unit choices on the page (every select marked data-units); S.miles is saved with the other settings */
export function initUnits(S, changed) {
  units.miles = S.miles ?? usesMiles();
  const all = document.querySelectorAll('[data-units]'), show = () => all.forEach(x => { x.value = units.miles ? 'mi' : 'km'; });
  all.forEach(x => (x.onchange = () => { units.miles = S.miles = x.value === 'mi'; show(); changed(); }));
  show();
}
