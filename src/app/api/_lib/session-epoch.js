import { getRedis } from './redis';

// ============================================================
// v3.1.0: "Hamma joydan chiqish". Foydalanuvchi tugmani bosgan vaqtdan
// OLDIN berilgan barcha sessiyalar (brauzer, telefon, kompyuter ilovasi)
// yaroqsiz bo'ladi. Tekshiruv auth.js jwt callback'ida; natija 60 soniya
// xotirada turadi (har so'rovda Redis'ga bormaslik uchun).
// ============================================================

const KEY = (email) => `tg:sess:epoch:${String(email || '').toLowerCase()}`;
const CACHE_MS = 60_000;
const cache = new Map(); // email -> { epoch, at }

export async function sessionEpoch(email) {
  const k = String(email || '').toLowerCase();
  const c = cache.get(k);
  if (c && Date.now() - c.at < CACHE_MS) return c.epoch;
  const redis = getRedis();
  let epoch = 0;
  if (redis) {
    try {
      epoch = Number(await redis.get(KEY(k))) || 0;
    } catch {
      epoch = c?.epoch || 0;
    }
  }
  cache.set(k, { epoch, at: Date.now() });
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return epoch;
}

/** Token (iat — soniyalarda) chiqish vaqtidan keyin berilganmi? */
export async function sessionFresh(email, iatSec) {
  if (!iatSec) return true;
  const epoch = await sessionEpoch(email);
  return !epoch || Number(iatSec) * 1000 >= epoch;
}

export async function signOutEverywhere(email) {
  const redis = getRedis();
  if (!redis) throw new Error('Server sozlanmagan (Redis)');
  const now = Date.now();
  await redis.set(KEY(email), String(now));
  cache.set(String(email).toLowerCase(), { epoch: now, at: Date.now() });
  return now;
}
