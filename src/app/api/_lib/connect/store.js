// ============================================================
// Ulangan xizmatlar kalitlari (tokenlari) — faqat shifrlangan holda saqlanadi.
// AES-256-GCM; kalit AUTH_SECRET dan alohida "ma'no" bilan olinadi, email va xizmat
// nomi "AAD" sifatida bog'lanadi (birovning yozuvini boshqasiga ko'chirib bo'lmaydi).
// Brauzerga yoki AI'ga token hech qachon berilmaydi.
// ============================================================
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { getRedis } from '../redis';

const TTL = 400 * 24 * 60 * 60;
const keyOf = (email, service) => `tg:connect:${email}:${service}`;

function secret() {
  const s = process.env.CONNECT_SECRET || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error('AUTH_SECRET yoʻq');
  return Buffer.from(hkdfSync('sha256', s, 'toshkentgpt', 'connect-tokens-v1', 32));
}

export function seal(obj, aad) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', secret(), iv);
  c.setAAD(Buffer.from(aad));
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${body.toString('base64url')}`;
}

export function open(text, aad) {
  const [v, iv, tag, body] = String(text || '').split('.');
  if (v !== 'v1' || !body) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

export async function saveTokens(email, service, tokens) {
  const redis = getRedis();
  if (!redis) throw new Error('Redis ulanmagan');
  const k = keyOf(email, service);
  await redis.set(k, seal(tokens, k), { ex: TTL });
}

export async function loadTokens(email, service) {
  const redis = getRedis();
  if (!redis) return null;
  const k = keyOf(email, service);
  const raw = await redis.get(k);
  return raw ? open(raw, k) : null;
}

/** Bir nechta xizmat holati bitta so'rovda: { gmail: {account, at} | null, … } */
export async function loadMany(email, services) {
  const redis = getRedis();
  if (!redis || !services.length) return {};
  const keys = services.map((s) => keyOf(email, s));
  const raws = await redis.mget(...keys);
  return Object.fromEntries(services.map((s, i) => [s, raws[i] ? open(raws[i], keys[i]) : null]));
}

export async function dropTokens(email, service) {
  const redis = getRedis();
  if (redis) await redis.del(keyOf(email, service));
}

// ---------------- Ulash jarayoni ("state") ----------------
const stateKey = (s) => `tg:connect:state:${s}`;

export async function createState(data) {
  const redis = getRedis();
  if (!redis) throw new Error('Redis ulanmagan');
  const state = randomBytes(24).toString('base64url');
  await redis.set(stateKey(state), JSON.stringify(data), { ex: 600 });
  return state;
}

/** Bir martalik: o'qilgach o'chadi. */
export async function takeState(state) {
  const redis = getRedis();
  if (!redis || !/^[A-Za-z0-9_-]{20,64}$/.test(String(state || ''))) return null;
  const raw = await redis.getdel(stateKey(state));
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}
