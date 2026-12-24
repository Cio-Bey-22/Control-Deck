'use strict';
// Prayer times worked out on this PC (no internet): dawn 18°, night 17°, with the safety minutes ("temkin") the
// Presidency of Religious Affairs of Turkey adds to sunrise, noon, afternoon and sunset.
const TEMKIN = { gunes: -7, ogle: 5, ikindi: 4, aksam: 7 };
const NAMES = { imsak: 'İmsak', gunes: 'Güneş', ogle: 'Öğle', ikindi: 'İkindi', aksam: 'Akşam', yatsi: 'Yatsı' };

const rad = (d) => d * Math.PI / 180;
const deg = (r) => r * 180 / Math.PI;
const mod = (a, n) => ((a % n) + n) % n;

/** Where the sun is at a Julian date: { decl (degrees), eqt (hours) }. */
function sun(jd) {
  const D = jd - 2451545.0;
  const g = mod(357.529 + 0.98560028 * D, 360);
  const q = mod(280.459 + 0.98564736 * D, 360);
  const L = mod(q + 1.915 * Math.sin(rad(g)) + 0.020 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const ra = mod(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  let eqt = q / 15 - ra;
  if (eqt > 12) eqt -= 24;
  if (eqt < -12) eqt += 24;
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt };
}

/** The day's times as { key, name, at (ms) } for the calendar day y-m-d at that place. Far north some do not exist. */
function dayTimes(y, m, d, lat, lon) {
  const midnight = Date.UTC(y, m - 1, d);
  const jd0 = midnight / 86400000 + 2440587.5;
  const at = (hour) => sun(jd0 + (hour - lon / 15) / 24);           // hour: about when, in the place's own solar time
  const noon = (hour) => 12 - at(hour).eqt;
  const angle = (a, hour, before) => {
    const { decl } = at(hour);
    const c = (-Math.sin(rad(a)) - Math.sin(rad(decl)) * Math.sin(rad(lat))) / (Math.cos(rad(decl)) * Math.cos(rad(lat)));
    if (c > 1 || c < -1) return NaN;
    const t = deg(Math.acos(c)) / 15;
    return noon(hour) + (before ? -t : t);
  };
  const asr = (hour) => {
    const { decl } = at(hour);
    return angle(-deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(lat - decl)))))), hour, false);
  };
  // twice: the first answer is only a better guess of the hour
  const solve = (f, guess) => { const first = f(guess); return Number.isNaN(first) ? first : f(first); };
  const hours = {
    imsak: solve((h) => angle(18, h, true), 5),
    gunes: solve((h) => angle(0.833, h, true), 6),
    ogle: solve(noon, 12),
    ikindi: solve(asr, 15),
    aksam: solve((h) => angle(0.833, h, false), 18),
    yatsi: solve((h) => angle(17, h, false), 19),
  };
  const out = [];
  for (const key of Object.keys(NAMES)) {
    const h = hours[key];
    if (Number.isNaN(h)) continue;
    const ms = midnight + (h - lon / 15) * 3600000 + (TEMKIN[key] || 0) * 60000;
    out.push({ key, name: NAMES[key], at: Math.round(ms / 60000) * 60000 });
  }
  return out;
}

module.exports = { dayTimes };
