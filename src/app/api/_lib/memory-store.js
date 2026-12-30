import crypto from 'node:crypto';
import { getRedis } from './redis';

// ============================================================
// v3.1.0: Xotira (kompyuter ilovasi bilan sinxron) — serverda SHIFRLANGAN.
//
// Kompyuterdagi xotira (fakt, eslatma, fayl tahlili xulosasi) foydalanuvchi
// rozi bo'lsa akkauntga ham saqlanadi — telefonda ham eslab qolishi uchun.
// Redis'da ochiq matn turmaydi: AES-256-GCM, kalit AUTH_SECRET'dan
// (yoki alohida MEMORY_ENC_KEY'dan) olinadi va email bilan bog'lanadi
// (bir foydalanuvchining yozuvi boshqasiga "ko'chirilsa" ham ochilmaydi).
// Birlashtirish: har bir yozuv ID bo'yicha — eng yangisi (updatedAt) yutadi;
// o'chirilganlar 30 kun "deleted" belgisi bilan turadi.
// ============================================================

const KEY = (email) => `tg:mem:${String(email || '').trim().toLowerCase()}`;
export const MEMORY_MAX_ITEMS = 300;
const MAX_TEXT = 1000;
const KINDS = new Set(['fakt', 'eslatma', 'tahlil']);
const TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;

function encKey() {
  const secret = process.env.MEMORY_ENC_KEY || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) return null;
  return crypto.createHash('sha256').update(`tg-memory-v1:${secret}`).digest();
}

function encrypt(obj, email) {
  const key = encKey();
  if (!key) throw new Error('Server sozlanmagan (AUTH_SECRET)');
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(String(email).toLowerCase()));
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')}`;
}

function decrypt(raw, email) {
  const s = typeof raw === 'string' ? raw : '';
  if (!s.startsWith('v1:')) return null;
  const key = encKey();
  if (!key) return null;
  try {
    const buf = Buffer.from(s.slice(3), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    d.setAAD(Buffer.from(String(email).toLowerCase()));
    d.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

export function normItem(it) {
  if (!it || typeof it !== 'object') return null;
  const id = String(it.id || '');
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return null;
  const updatedAt = Math.min(Number(it.updatedAt) || 0, Date.now() + 60_000);
  const createdAt = Number(it.createdAt) || updatedAt || Date.now();
  if (it.deleted) return { id, deleted: true, updatedAt: updatedAt || Date.now(), createdAt };
  const text = String(it.text || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT);
  if (!text) return null;
  return { id, text, kind: KINDS.has(it.kind) ? it.kind : 'eslatma', createdAt, updatedAt: updatedAt || createdAt };
}

export function mergeItems(a = [], b = []) {
  const map = new Map();
  for (const raw of [...a, ...b]) {
    const it = normItem(raw);
    if (!it) continue;
    const cur = map.get(it.id);
    if (!cur || it.updatedAt > cur.updatedAt || (it.updatedAt === cur.updatedAt && it.deleted && !cur.deleted)) map.set(it.id, it);
  }
  const now = Date.now();
  const list = [...map.values()].filter((it) => !it.deleted || now - it.updatedAt < TOMBSTONE_MS);
  const live = list.filter((it) => !it.deleted).sort((x, y) => y.updatedAt - x.updatedAt);
  const dead = list.filter((it) => it.deleted);
  return [...live.slice(0, MEMORY_MAX_ITEMS), ...dead.slice(0, MEMORY_MAX_ITEMS)];
}

/** Foydalanuvchining xotirasi: { items (o'chirilganlar belgisi bilan), updatedAt }. */
export async function getMemoryItems(email) {
  const redis = getRedis();
  if (!redis || !email) return { items: [], updatedAt: 0 };
  const raw = await redis.get(KEY(email)).catch(() => null);
  const data = decrypt(typeof raw === 'string' ? raw : null, email);
  return { items: mergeItems(data?.items || []), updatedAt: Number(data?.updatedAt) || 0 };
}

/** Kelgan yozuvlarni birlashtirib saqlaydi va to'liq ro'yxatni qaytaradi. */
export async function mergeMemoryItems(email, incoming = []) {
  const redis = getRedis();
  if (!redis) throw new Error('Server sozlanmagan (Redis)');
  const cur = await getMemoryItems(email);
  const items = mergeItems(cur.items, Array.isArray(incoming) ? incoming.slice(0, MEMORY_MAX_ITEMS * 2) : []);
  const updatedAt = Date.now();
  await redis.set(KEY(email), encrypt({ items, updatedAt }, email));
  return { items, updatedAt };
}

/** Chat uchun: savolga eng mos (yoki eng yangi) yozuvlar — qisqa ro'yxat. */
export function relevantMemory(items, query, { limit = 6, maxChars = 1200 } = {}) {
  const live = (items || []).filter((it) => !it.deleted);
  if (!live.length) return [];
  const words = new Set(String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const scored = live.map((it) => {
    const t = it.text.toLowerCase();
    let score = it.kind === 'fakt' ? 0.5 : 0;
    for (const w of words) if (t.includes(w)) score += 1;
    return { it, score };
  });
  scored.sort((x, y) => y.score - x.score || y.it.updatedAt - x.it.updatedAt);
  const out = [];
  let used = 0;
  for (const { it, score } of scored) {
    if (out.length >= limit) break;
    if (score < 1 && out.length >= 3) break;
    if (used + it.text.length > maxChars) continue;
    out.push(it);
    used += it.text.length;
  }
  return out;
}
