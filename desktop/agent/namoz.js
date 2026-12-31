'use strict';

// ============================================================
// Namoz vaqtlari (v1.4.0) — internetsiz, kompyuterning o'zida hisoblanadi.
//
// O'zbekistonda taqvim Toshkent vaqti bo'yicha tuziladi, boshqa shaharlar uchun belgilangan
// farq (tafovut, daqiqa) qo'shiladi. Bu yerda ham xuddi shunday: Toshkent uchun quyosh holati
// hisoblanadi (bomdod va xufton — 15,5°, asr — hanafiy, shom — botishdan 4 daqiqa keyin),
// so'ng shahar farqi qo'shiladi. E'lon qilingan jadvallar bilan solishtirilgan (test/v14.mjs):
// farq 1 daqiqadan oshmaydi. Foydalanuvchi o'z masjidiga qarab ±daqiqa ham qo'sha oladi.
// ============================================================

const CITIES = {
  toshkent: ['Toshkent', 0], andijon: ['Andijon', -12], namangan: ['Namangan', -10], fargona: ['Fargʻona', -10], guliston: ['Guliston', 2],
  jizzax: ['Jizzax', 6], termiz: ['Termiz', 8], samarqand: ['Samarqand', 9], qarshi: ['Qarshi', 14], navoiy: ['Navoiy', 15],
  buxoro: ['Buxoro', 19], urganch: ['Urganch', 34], nukus: ['Nukus', 39],
};
const NAMES = { bomdod: 'Bomdod', quyosh: 'Quyosh', peshin: 'Peshin', asr: 'Asr', shom: 'Shom', xufton: 'Xufton' };
const ORDER = ['bomdod', 'quyosh', 'peshin', 'asr', 'shom', 'xufton'];

const LAT = 41.31;
const LON = 69.25;
const TZ = 5; // O'zbekistonda yil bo'yi UTC+5
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function sun(jd) {
  const d = jd - 2451545;
  const g = rad((357.529 + 0.98560028 * d) % 360);
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = rad((q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360);
  const e = rad(23.439 - 0.00000036 * d);
  const ra = (deg(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))) / 15 + 24) % 24;
  let eq = (((q / 15 - ra) % 24) + 24) % 24;
  if (eq > 12) eq -= 24;
  return { dec: Math.asin(Math.sin(e) * Math.sin(L)), eq };
}

const cache = new Map();

/** Toshkent uchun kun vaqtlari, soatlarda (UTC+5). */
function tashkentHours(y, m, d) {
  const key = `${y}-${m}-${d}`;
  if (cache.has(key)) return cache.get(key);
  const jd0 = Date.UTC(y, m, d) / 86400000 + 2440587.5;
  const la = rad(LAT);
  const at = (altitude, start, sign) => {
    let t = start;
    for (let i = 0; i < 4; i++) {
      const s = sun(jd0 + (t - TZ) / 24);
      const c = (Math.sin(altitude(s.dec)) - Math.sin(la) * Math.sin(s.dec)) / (Math.cos(la) * Math.cos(s.dec));
      t = 12 + TZ - LON / 15 - s.eq + (sign * deg(Math.acos(Math.max(-1, Math.min(1, c))))) / 15;
    }
    return t;
  };
  const fixed = (a) => () => -rad(a);
  let noon = 12;
  for (let i = 0; i < 3; i++) noon = 12 + TZ - LON / 15 - sun(jd0 + (noon - TZ) / 24).eq;
  const out = {
    bomdod: at(fixed(15.5), 5, -1),
    quyosh: at(fixed(0.833), 6, -1),
    peshin: noon + 0.3 / 60,
    asr: at((dec) => Math.atan(1 / (2 + Math.tan(Math.abs(la - dec)))), 15, 1),
    shom: at(fixed(0.833), 18, 1) + 4 / 60,
    xufton: at(fixed(15.5), 19, 1),
  };
  if (cache.size > 60) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * Bir kunning namoz vaqtlari: { bomdod: Date, quyosh, peshin, asr, shom, xufton }.
 * date — shu kun (kompyuter vaqtida). opts: { city, shift: umumiy ±daqiqa }
 */
function dayTimes(date, { city = 'toshkent', shift = 0 } = {}) {
  const d = new Date(date);
  const h = tashkentHours(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (CITIES[city]?.[1] || 0) + Math.max(-60, Math.min(60, Number(shift) || 0));
  const out = {};
  for (const k of ORDER) out[k] = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) + (Math.round(h[k] * 60) + diff - TZ * 60) * 60000);
  return out;
}

/** Keyingi namoz (quyosh chiqishi hisobga olinmaydi): { name, at } */
function nextPrayer(now = new Date(), opts) {
  for (let i = 0; i < 2; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    const t = dayTimes(day, opts);
    for (const k of ORDER) if (k !== 'quyosh' && t[k] > now) return { name: k, at: t[k] };
  }
  return null;
}

module.exports = { CITIES, NAMES, ORDER, dayTimes, nextPrayer };
