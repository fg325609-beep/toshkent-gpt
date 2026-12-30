// ============================================================
// v3.0.0: Kompyuter ilovasiga brauzer orqali kirish ("qurilmani ulash").
//
// Google o'z hisobiga ilova ichidagi oynadan kirishga ruxsat bermaydi,
// shuning uchun:
//   1) ilova /api/desktop/link/start → { linkId, pollSecret, code }
//   2) ilova tizim brauzerida /desktop/ulash?l=<linkId> ni ochadi;
//      foydalanuvchi o'sha yerda (odatdagidek) kiradi va kodni tasdiqlaydi
//   3) ilova /api/desktop/link/poll ni so'rab turadi; tasdiqlangach server
//      shu ilovaga sessiya cookie'sini beradi (bir martalik).
// pollSecret faqat ilovada bo'ladi (Redis'da — faqat uning hash'i).
// Havola 10 daqiqa yashaydi. Boshqa tarmoqdan tasdiqlansa — kodni qo'lda
// kiritish shart (birovning havolasi bilan "aldab" ulashning oldini oladi).
// ============================================================
import crypto from 'node:crypto';
import { encode } from 'next-auth/jwt';

export const LINK_TTL = 600;
export const linkKey = (id) => `tg:dlink:${id}`;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

export function newLink() {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return {
    linkId: crypto.randomBytes(18).toString('base64url'),
    pollSecret: crypto.randomBytes(32).toString('base64url'),
    code: `${code.slice(0, 3)}-${code.slice(3)}`,
  };
}

export const normCode = (c) =>
  String(c || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export function validLinkId(id) {
  return /^[A-Za-z0-9_-]{20,40}$/.test(String(id || ''));
}

export function clientIp(req) {
  const xf = req.headers.get('x-forwarded-for');
  return (xf ? xf.split(',')[0] : req.headers.get('x-real-ip') || '').trim().slice(0, 64) || 'nomaʼlum';
}

/** Oddiy hisoblagichli cheklov. Redis yo'q bo'lsa — cheklamaydi. */
export async function rateLimit(redis, key, max, windowSec) {
  if (!redis) return true;
  try {
    const n = await redis.incr(key);
    if (n === 1) await redis.expire(key, windowSec);
    return n <= max;
  } catch {
    return true;
  }
}

export function parseLink(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function platformFromUa(ua) {
  const s = String(ua || '');
  if (/Windows/i.test(s)) return 'Windows';
  if (/Mac OS X|Macintosh/i.test(s)) return 'macOS';
  if (/Linux/i.test(s)) return 'Linux';
  return 'Kompyuter';
}

/** So'rov kelgan sayt manzili (Origin tekshiruvi uchun). */
export function requestOrigin(req) {
  const u = new URL(req.url);
  const proto = req.headers.get('x-forwarded-proto') || u.protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || u.host;
  return `${proto}://${host}`;
}

/**
 * NextAuth (Auth.js) sessiya cookie'sini yasaydi — xuddi odatdagi kirishdagidek.
 * v3.1.0: did — kompyuter (qurilma) ID; Sozlamalar → Kompyuterlar'dan uzilsa, sessiya yaroqsiz bo'ladi.
 */
export async function mintSessionCookie(req, { name, email, image, did }) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET yoʻq');
  const secure = requestOrigin(req).startsWith('https:');
  const cookieName = secure ? '__Secure-authjs.session-token' : 'authjs.session-token';
  const maxAge = 30 * 24 * 60 * 60;
  const value = await encode({
    token: { name: name || email.split('@')[0], email, picture: image || undefined, sub: email, ...(did ? { did } : {}) },
    secret,
    salt: cookieName,
    maxAge,
  });
  return { name: cookieName, value, options: { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge } };
}
