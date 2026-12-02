// ============================================================
// SUHBATLARNI BULUTDA SAQLASH (v2.5.0) — zamonaviy AI ilovalardagi kabi
// telefon va kompyuterda bir xil tarix. Ilgari tarix faqat brauzerning
// localStorage'ida edi (boshqa qurilmada ko'rinmasdi, brauzer tozalansa yo'qolardi).
//
// Redis tuzilmasi (har bir foydalanuvchi uchun):
//   tg:chatmeta:<email>      HASH  id -> {id,title,updatedAt,pinned,count}  (ro'yxat, kichik)
//   tg:chat:<email>:<id>     STR   suhbatning to'liq (yengillashtirilgan) JSON'i
//   tg:chatdel:<email>       HASH  id -> o'chirilgan vaqt (boshqa qurilmalar ham o'chirishi uchun)
//
// Og'ir narsalar (base64 rasm/ovoz/fayl) bulutga YUBORILMAYDI — faqat matn,
// havolalar va kichik meta. Vercel Blob havolalari saqlanadi.
// ============================================================
import { getRedis } from './redis';

export const MAX_CHATS = 300;
const MAX_BYTES = 900_000;
const TTL_SECONDS = 60 * 60 * 24 * 365;
const TOMBSTONE_MS = 90 * 24 * 60 * 60 * 1000;
const ID_RE = /^[A-Za-z0-9_.:-]{3,80}$/;

const metaKey = (email) => `tg:chatmeta:${email.toLowerCase()}`;
const dataKey = (email, id) => `tg:chat:${email.toLowerCase()}:${id}`;
const delKey = (email) => `tg:chatdel:${email.toLowerCase()}`;

export function isValidChatId(id) {
  return typeof id === 'string' && ID_RE.test(id);
}

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
const cut = (s, n) => (typeof s === 'string' ? (s.length > n ? `${s.slice(0, n)}…` : s) : undefined);

/** Bitta xabarni bulut uchun yengillashtiradi (base64 va katta qismlar olib tashlanadi). */
export function slimMessage(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {
    id: cut(String(m.id || ''), 80),
    role: m.role === 'user' ? 'user' : 'assistant',
    content: cut(m.content || '', 60000) || '',
    time: m.time || null,
  };
  if (m.thinking) out.thinking = cut(m.thinking, 8000);
  if (Array.isArray(m.sources) && m.sources.length) {
    out.sources = m.sources.slice(0, 12).map((x) => ({ url: cut(x?.url || '', 500), title: cut(x?.title || '', 200) }));
  }
  if (Array.isArray(m.followups) && m.followups.length) out.followups = m.followups.slice(0, 4).map((x) => cut(String(x), 200));
  if (m.rating) out.rating = m.rating;
  if (m.voice) out.voice = true;
  if (m.fileNote) out.fileNote = cut(m.fileNote, 300);
  if (m.image) {
    const url = isHttp(m.image.url) ? m.image.url : isHttp(m.image.dataUrl) ? m.image.dataUrl : null;
    out.image = url ? { url, name: cut(m.image.name || '', 120) } : { name: cut(m.image.name || 'rasm', 120), omitted: true };
  }
  if (m.file) out.file = { filename: cut(m.file.filename || 'fayl', 160), mimeType: m.file.mimeType, omitted: !isHttp(m.file.url), url: isHttp(m.file.url) ? m.file.url : undefined };
  if (m.audio && isHttp(m.audio.url)) out.audio = { url: m.audio.url, mimeType: m.audio.mimeType, filename: m.audio.filename, text: cut(m.audio.text, 3000) };
  else if (m.audio?.text) out.audio = { text: cut(m.audio.text, 3000), mimeType: 'audio/mpeg' };
  if (Array.isArray(m.attachments) && m.attachments.length) {
    out.attachments = m.attachments.slice(0, 10).map((a) => ({
      id: cut(String(a?.id || ''), 80),
      name: cut(a?.name || 'fayl', 160),
      category: a?.category,
      size: a?.size,
      url: isHttp(a?.url) ? a.url : undefined,
      previewUrl: isHttp(a?.previewUrl) ? a.previewUrl : undefined,
    }));
  }
  return out;
}

/** Butun suhbatni bulut uchun tayyorlaydi. */
export function slimSession(session) {
  if (!session || !isValidChatId(session.id)) return null;
  const messages = (Array.isArray(session.messages) ? session.messages : [])
    .filter((m) => m && !m.pending)
    .slice(-400)
    .map(slimMessage)
    .filter(Boolean);
  return {
    id: session.id,
    title: cut(String(session.title || 'Suhbat'), 120),
    customTitle: Boolean(session.customTitle) || undefined,
    autoTitled: Boolean(session.autoTitled) || undefined,
    pinned: Boolean(session.pinned) || undefined,
    lastInteractionId: typeof session.lastInteractionId === 'string' ? session.lastInteractionId : null,
    updatedAt: session.updatedAt || new Date().toISOString(),
    messages,
  };
}

export async function listChats(email) {
  const redis = getRedis();
  if (!redis) return { chats: [], deleted: [] };
  const [metaRaw, delRaw] = await Promise.all([redis.hgetall(metaKey(email)), redis.hgetall(delKey(email))]);
  const chats = Object.values(metaRaw || {})
    .map(parse)
    .filter(Boolean)
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  const now = Date.now();
  const deleted = Object.entries(delRaw || {})
    .map(([id, at]) => ({ id, at: Number(at) }))
    .filter((d) => d.at && now - d.at < TOMBSTONE_MS);
  return { chats, deleted };
}

export async function getChats(email, ids) {
  const redis = getRedis();
  if (!redis) return [];
  const valid = ids.filter(isValidChatId).slice(0, 40);
  if (!valid.length) return [];
  const rows = await redis.mget(...valid.map((id) => dataKey(email, id)));
  return (rows || []).map(parse).filter(Boolean);
}

export async function putChat(email, session) {
  const redis = getRedis();
  if (!redis) return { ok: false, reason: 'no-redis' };
  const slim = slimSession(session);
  if (!slim) return { ok: false, reason: 'invalid' };
  let json = JSON.stringify(slim);
  // Juda katta bo'lsa — eng eski xabarlardan boshlab qisqartiramiz.
  while (json.length > MAX_BYTES && slim.messages.length > 10) {
    slim.messages = slim.messages.slice(Math.ceil(slim.messages.length * 0.2));
    json = JSON.stringify(slim);
  }
  if (json.length > MAX_BYTES) return { ok: false, reason: 'too-large' };

  const meta = {
    id: slim.id,
    title: slim.title,
    updatedAt: slim.updatedAt,
    pinned: slim.pinned || false,
    count: slim.messages.length,
  };
  await Promise.all([
    redis.set(dataKey(email, slim.id), json, { ex: TTL_SECONDS }),
    redis.hset(metaKey(email), { [slim.id]: JSON.stringify(meta) }),
    redis.hdel(delKey(email), slim.id),
  ]);

  // Limitdan oshsa — eng eski (qadalmagan) suhbatlar bulutdan tozalanadi.
  const count = await redis.hlen(metaKey(email)).catch(() => 0);
  if (count > MAX_CHATS) {
    const { chats } = await listChats(email);
    const victims = chats.filter((c) => !c.pinned).slice(MAX_CHATS - 10);
    if (victims.length) {
      await Promise.all([
        redis.hdel(metaKey(email), ...victims.map((v) => v.id)),
        redis.del(...victims.map((v) => dataKey(email, v.id))),
      ]).catch(() => {});
    }
  }
  return { ok: true, meta };
}

export async function deleteChat(email, id) {
  const redis = getRedis();
  if (!redis || !isValidChatId(id)) return false;
  await Promise.all([
    redis.del(dataKey(email, id)),
    redis.hdel(metaKey(email), id),
    redis.hset(delKey(email), { [id]: String(Date.now()) }),
  ]);
  return true;
}

export async function deleteAllChats(email) {
  const redis = getRedis();
  if (!redis) return 0;
  const ids = Object.keys((await redis.hgetall(metaKey(email))) || {});
  const now = String(Date.now());
  if (ids.length) {
    await Promise.all([
      redis.del(...ids.map((id) => dataKey(email, id))),
      redis.del(metaKey(email)),
      redis.hset(delKey(email), Object.fromEntries(ids.map((id) => [id, now]))),
    ]);
  }
  return ids.length;
}
