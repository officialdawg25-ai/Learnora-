// Geography widget models: mapwork and Earth–Sun relationships.
import { defineWidget } from '../catalogueTypes.ts';
import { num, deg, rad } from '../format.ts';

const hhmm = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const lonText = (l: number) => (l === 0 ? '0°' : `${Math.abs(l)}°${l > 0 ? 'E' : 'W'}`);

// ---------- Local time from longitude ----------
export function localTime(lonA: number, timeAmin: number, lonB: number) {
  const diff = (lonB - lonA) * 4; // 360° = 24 h, so 1° = 4 minutes; east is ahead
  const raw = timeAmin + diff;
  return { diffMinutes: diff, time: hhmm(raw), dayShift: Math.floor(raw / 1440) };
}
export const timeZones = defineWidget({
  key: 'geo.longitude_time', version: '0.1.0', subject: 'geography', grades: [7, 10], title: 'Longitude and local time', kind: 'widget',
  params: {
    lonA: { label: 'Longitude of place A', min: -180, max: 180, step: 15, format: lonText },
    timeA: { label: 'Local time at A', min: 0, max: 1425, step: 15, format: hhmm },
    lonB: { label: 'Longitude of place B', min: -180, max: 180, step: 15, format: lonText },
  },
  defaults: { lonA: 30, timeA: 720, lonB: 0 },
  assumptions: ['Local (solar) time: the Earth turns 15° every hour', 'Official time zones and daylight-saving changes are not shown'],
  compute: ({ lonA, timeA, lonB }) => localTime(lonA, timeA, lonB),
  describe: ({ lonA, timeA, lonB }, r) => `B is ${Math.abs(lonB - lonA)}° ${lonB > lonA ? 'east' : lonB < lonA ? 'west' : 'away'} of A, so its time is ${Math.abs(r.diffMinutes / 60)} hours ${lonB > lonA ? 'ahead' : lonB < lonA ? 'behind' : 'the same'}. When it is ${hhmm(timeA)} at ${lonText(lonA)}, it is ${r.time} at ${lonText(lonB)}${r.dayShift > 0 ? ' the next day' : r.dayShift < 0 ? ' the previous day' : ''}.`,
  facts: ({ lonA, lonB }, r) => [['Longitude difference', `${Math.abs(lonB - lonA)}°`], ['Time difference', `${num(Math.abs(r.diffMinutes) / 60)} h`], ['Time at B', r.time + (r.dayShift > 0 ? ' (next day)' : r.dayShift < 0 ? ' (previous day)' : '')]],
});

// ---------- Map scale ----------
export const SCALES = [10000, 25000, 50000, 100000, 250000, 1000000] as const;
export const mapScale = defineWidget({
  key: 'geo.map_scale', version: '0.1.0', subject: 'geography', grades: [10, 12], title: 'Map scale: map distance to real distance', kind: 'widget',
  params: {
    scale: { label: 'Scale', min: 0, max: 5, step: 1, format: v => `1 : ${num(SCALES[v], 0)}` },
    cm: { label: 'Distance measured on the map', min: 0.5, max: 30, step: 0.5, unit: 'cm' },
  },
  defaults: { scale: 2, cm: 4 },
  assumptions: ['Straight-line distance; a curved route must be measured in short straight pieces'],
  compute: ({ scale, cm }) => { const n = SCALES[scale]; return { n, realCm: cm * n, km: (cm * n) / 100000, perCm: n / 100000 }; },
  describe: ({ cm }, r) => `On a 1 : ${num(r.n, 0)} map, 1 cm stands for ${num(r.n, 0)} cm = ${num(r.perCm, 3)} km. ${num(cm, 1)} cm on the map is ${num(cm, 1)} × ${num(r.n, 0)} = ${num(r.realCm, 0)} cm = ${num(r.km, 3)} km on the ground.`,
  facts: ({ cm }, r) => [['Scale', `1 : ${num(r.n, 0)}`], ['1 cm on the map', `${num(r.perCm, 3)} km`], ['Map distance', `${num(cm, 1)} cm`], ['Real distance', `${num(r.km, 3)} km`]],
});

// ---------- Gradient ----------
export const gradient = defineWidget({
  key: 'geo.gradient', version: '0.1.0', subject: 'geography', grades: [10, 12], title: 'Gradient from a map', kind: 'widget',
  params: {
    vi: { label: 'Vertical interval (height difference)', min: 10, max: 500, step: 10, unit: 'm' },
    he: { label: 'Horizontal equivalent (ground distance)', min: 100, max: 5000, step: 100, unit: 'm' },
  },
  defaults: { vi: 100, he: 2000 },
  assumptions: ['Average gradient along a straight line; the real slope can change along the way', 'VI and HE must be in the same unit'],
  compute: ({ vi, he }) => ({ ratio: he / vi, angle: deg(Math.atan(vi / he)), percent: (vi / he) * 100 }),
  describe: ({ vi, he }, g) => `Gradient = VI ÷ HE = ${vi} m ÷ ${num(he, 0)} m = 1 : ${num(g.ratio, 1)}. For every ${num(g.ratio, 1)} m along the ground, the land rises 1 m. That is a slope of about ${num(g.angle, 1)}°.`,
  facts: (_p, g) => [['Gradient', `1 : ${num(g.ratio, 1)}`], ['As a percentage', `${num(g.percent, 1)}%`], ['Slope angle', `${num(g.angle, 1)}°`]],
});

// ---------- Sun angle and day length ----------
/** Solar declination by Cooper's approximation (within about 1°). */
export const declination = (day: number) => -23.44 * Math.cos(rad((360 / 365) * (day + 10)));
export function sunAt(lat: number, day: number) {
  const d = declination(day);
  const noon = 90 - Math.abs(lat - d);
  const x = -Math.tan(rad(lat)) * Math.tan(rad(d));
  const hours = x <= -1 ? 24 : x >= 1 ? 0 : (2 * deg(Math.acos(x))) / 15;
  return { declination: d, noonAltitude: noon, dayHours: hours };
}
const MONTH_START = [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateText = (day: number) => { let m = 11; while (MONTH_START[m] > day) m--; return `${day - MONTH_START[m] + 1} ${MONTHS[m]}`; };
const latText = (l: number) => (l === 0 ? '0° (Equator)' : `${Math.abs(l)}°${l > 0 ? 'N' : 'S'}`);
export const sunAngle = defineWidget({
  key: 'geo.sun_angle_day_length', version: '0.1.0', subject: 'geography', grades: [10, 11], title: 'Sun angle and day length through the year', kind: 'widget',
  params: {
    lat: { label: 'Latitude', min: -90, max: 90, step: 1, format: latText },
    day: { label: 'Date', min: 1, max: 365, step: 1, format: dateText },
  },
  defaults: { lat: -26, day: 172 },
  assumptions: ['Declination by an approximation accurate to about 1°', 'Day length ignores refraction and the size of the Sun, so it is a few minutes short of almanac values', 'A non-leap year'],
  compute: ({ lat, day }) => sunAt(lat, day),
  describe: ({ lat, day }, s) => `${dateText(day)} at ${latText(lat)}: the overhead Sun is at about ${num(Math.abs(s.declination), 1)}°${s.declination >= 0 ? 'N' : 'S'}. ${s.noonAltitude > 0 ? `The noon Sun is ${num(s.noonAltitude, 1)}° above the horizon` : 'The Sun does not rise at noon'}${s.dayHours >= 24 ? ' and it does not set (midnight sun).' : s.dayHours <= 0 ? '; it is polar night.' : `; daylight lasts about ${num(s.dayHours, 1)} hours.`}`,
  facts: (_p, s) => [['Overhead Sun (declination)', `${num(Math.abs(s.declination), 1)}°${s.declination >= 0 ? 'N' : 'S'}`], ['Noon Sun altitude', s.noonAltitude > 0 ? `${num(s.noonAltitude, 1)}°` : 'Below the horizon'], ['Day length', `${num(s.dayHours, 1)} h`]],
});

export const GEOGRAPHY = [timeZones, mapScale, gradient, sunAngle] as const;
