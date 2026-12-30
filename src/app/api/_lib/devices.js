import crypto from 'node:crypto';
import { getRedis } from './redis';

// ============================================================
// v3.1.0: Ulangan kompyuterlar (kompyuter ilovasi qurilmalari).
//
// Har bir ilova kirganda unga alohida "qurilma ID" (did) beriladi va u
// sessiya tokeni ichida bo'ladi. Foydalanuvchi Sozlamalar → Kompyuterlar
// bo'limida istalgan kompyuterni bir tugma bilan uzishi mumkin — o'sha
// kompyuterdagi sessiya darhol yaroqsiz bo'ladi (auth.js jwt callback).
// Yangi kompyuter ulanganda foydalanuvchiga xabar boradi (push + Telegram).
// ============================================================

const KEY = (email) => `tg:desk:dev:${String(email || '').trim().toLowerCase()}`;
const MAX_DEVICES = 20;
const CACHE_MS = 60_000;
const TOUCH_MS = 10 * 60_000;
const cache = new Map(); // `${email}|${did}` -> { ok, at }
const touched = new Map(); // did -> at

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function validDid(did) {
  return /^[A-Za-z0-9_-]{16,64}$/.test(String(did || ''));
}

/** Yangi kompyuterni ro'yxatga oladi: did qaytaradi. */
export async function registerDevice(email, { platform = 'Kompyuter', ip = '' } = {}) {
  const redis = getRedis();
  const did = crypto.randomBytes(18).toString('base64url');
  if (!redis) return did;
  const rec = { did, platform: String(platform).slice(0, 40), ip: String(ip).slice(0, 64), linkedAt: Date.now(), lastSeen: Date.now() };
  await redis.hset(KEY(email), { [did]: JSON.stringify(rec) });
  // Juda ko'p bo'lsa — eng eskisini olib tashlaymiz.
  const all = await listDevices(email);
  if (all.length > MAX_DEVICES) {
    const old = all.slice(MAX_DEVICES).map((d) => d.did);
    if (old.length) await redis.hdel(KEY(email), ...old);
  }
  return did;
}

/** Ro'yxat (eng so'nggi ishlatilgani birinchi). */
export async function listDevices(email) {
  const redis = getRedis();
  if (!redis) return [];
  const h = (await redis.hgetall(KEY(email))) || {};
  return Object.values(h)
    .map(parse)
    .filter((d) => d && validDid(d.did))
    .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
}

export async function revokeDevice(email, did) {
  const redis = getRedis();
  if (!redis || !validDid(did)) return false;
  const n = await redis.hdel(KEY(email), did);
  cache.delete(`${String(email).toLowerCase()}|${did}`);
  return Number(n) > 0;
}

export async function revokeAllDevices(email) {
  const redis = getRedis();
  if (!redis) return 0;
  const list = await listDevices(email);
  await redis.del(KEY(email));
  for (const d of list) cache.delete(`${String(email).toLowerCase()}|${d.did}`);
  return list.length;
}

/**
 * Sessiya tokenidagi qurilma hali ulanganmi? (auth.js har so'rovda chaqiradi;
 * natija 60 soniya xotirada turadi). Redis ishlamasa — sessiyani buzmaymiz.
 */
export async function deviceActive(email, did) {
  if (!validDid(did)) return false;
  const k = `${String(email || '').toLowerCase()}|${did}`;
  const c = cache.get(k);
  if (c && Date.now() - c.at < CACHE_MS) return c.ok;
  const redis = getRedis();
  if (!redis) return true;
  let ok = true;
  try {
    const rec = parse(await redis.hget(KEY(email), did));
    ok = Boolean(rec);
    if (rec && Date.now() - (touched.get(did) || 0) > TOUCH_MS) {
      touched.set(did, Date.now());
      await redis.hset(KEY(email), { [did]: JSON.stringify({ ...rec, lastSeen: Date.now() }) });
    }
  } catch {
    ok = true; // vaqtinchalik xato — foydalanuvchini chiqarib yubormaymiz
  }
  cache.set(k, { ok, at: Date.now() });
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return ok;
}
