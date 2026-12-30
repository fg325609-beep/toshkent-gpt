import { getRedis } from './redis';
import { notifySecurity } from './security-notify';

// ============================================================
// v3.1.0: Parolni taxmin qilib kirishdan himoya.
// Bir email'ga 15 daqiqada 8 ta noto'g'ri parol → 15 daqiqaga qulf
// (egasiga bir marta xabar boradi). Bitta IP'dan 15 daqiqada 40 ta
// noto'g'ri urinish → shu IP qulflanadi.
// ============================================================

const WINDOW = 15 * 60;
const MAX_EMAIL = 8;
const MAX_IP = 40;
const eKey = (email) => `tg:login:fail:e:${String(email).toLowerCase()}`;
const iKey = (ip) => `tg:login:fail:ip:${String(ip).slice(0, 64)}`;

/** Kirishga ruxsat bormi? { ok, minutes } */
export async function loginAllowed(email, ip) {
  const redis = getRedis();
  if (!redis) return { ok: true };
  try {
    const [e, i] = await Promise.all([redis.get(eKey(email)), ip ? redis.get(iKey(ip)) : null]);
    if (Number(e) >= MAX_EMAIL || Number(i) >= MAX_IP) {
      const ttl = await redis.ttl(Number(e) >= MAX_EMAIL ? eKey(email) : iKey(ip)).catch(() => WINDOW);
      return { ok: false, minutes: Math.max(1, Math.ceil((Number(ttl) > 0 ? Number(ttl) : WINDOW) / 60)) };
    }
  } catch {}
  return { ok: true };
}

export async function loginFailed(email, ip) {
  const redis = getRedis();
  if (!redis) return;
  try {
    const n = await redis.incr(eKey(email));
    if (n === 1) await redis.expire(eKey(email), WINDOW);
    if (ip) {
      const m = await redis.incr(iKey(ip));
      if (m === 1) await redis.expire(iKey(ip), WINDOW);
    }
    if (n === MAX_EMAIL) {
      // Egasiga bir marta: kimdir parolni taxmin qilmoqda.
      const first = await redis.set(`tg:login:alert:${String(email).toLowerCase()}`, '1', { nx: true, ex: 3600 });
      if (first) {
        await notifySecurity(email, {
          title: 'Hisobingizga kirishga urinish',
          body: `Parol ${MAX_EMAIL} marta notoʻgʻri terildi — kirish 15 daqiqaga yopildi.${ip ? ` IP: ${ip}.` : ''} Siz boʻlmasangiz, parolingizni almashtiring.`,
        }).catch(() => {});
      }
    }
  } catch {}
}

export async function loginSucceeded(email) {
  const redis = getRedis();
  if (!redis) return;
  await redis.del(eKey(email)).catch(() => {});
}
