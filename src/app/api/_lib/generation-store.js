// ============================================================
// FONDA DAVOM ETADIGAN JAVOB (v2.5.0) — zamonaviy AI'lardagi kabi
// "sahifani yopsangiz ham javob yozilaveradi, qaytsangiz davom etadi".
//
// Qanday ishlaydi:
//  1) Brauzer har bir so'rovga tasodifiy `genId` beradi.
//  2) Javob oqim (SSE) bilan keladi. Agar aloqa uzilsa (telefon uxlab qoldi,
//     tab almashtirildi, internet uzildi) — server TO'XTAMAYDI: `after()`
//     yordamida javobni oxirigacha yozadi va har ~1.2 soniyada holatini
//     Redis'ga (`tg:gen:<genId>`, 1 soat) saqlaydi.
//  3) Brauzer qayta ulanganda /api/chat/resume?id=<genId> orqali hozirgacha
//     yozilgan matnni oladi va javob tugaguncha kuzatib turadi.
//  4) Javob tugagach yakuniy holat DOIM yoziladi (1 ta Redis buyrug'i) —
//     shunda ulanish jimgina uzilgan holatlar ham qutqariladi.
//
// Uzun javob chegarasi (Gemini "incomplete" yoki Vercel vaqt chegarasi)
// yetilsa, server bir martalik imzolangan "davom ettirish" chiptasini
// beradi — brauzer o'zi davomini so'raydi va xuddi shu xabarga qo'shadi.
// Bu davomlar kunlik limitdan yechilmaydi.
// ============================================================
import crypto from 'node:crypto';
import { getRedis } from './redis';

const TTL_SECONDS = 60 * 60;
// Aloqa bor paytda ham vaqti-vaqti bilan yozamiz: ba'zan ulanish "jimgina"
// uziladi (server buni bilmaydi) — shunda ham brauzer davomini topa oladi.
const SNAPSHOT_EVERY_MS = 1200; // aloqa uzilganda
const SNAPSHOT_CONNECTED_MS = 5000; // aloqa bor paytda (Redis buyruqlarini tejash)
const STOP_CHECK_EVERY_MS = 2000;
const GEN_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const genKey = (id) => `tg:gen:${id}`;
const stopKey = (id) => `tg:gen:${id}:stop`;

export function isValidGenId(id) {
  return typeof id === 'string' && GEN_ID_RE.test(id);
}

function ownerHash(email) {
  return crypto.createHash('sha256').update(String(email || '').toLowerCase()).digest('hex').slice(0, 24);
}

function parse(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Bitta javob uchun "yozuvchi". Redis yoki genId bo'lmasa — `enabled:false`
 * va barcha usullar hech narsa qilmaydi (eski xatti-harakat saqlanadi).
 */
export function createGenerationRecorder(genId, email) {
  const redis = isValidGenId(genId) ? getRedis() : null;
  const owner = ownerHash(email);
  let lastWrite = 0;
  let lastStopCheck = 0;
  let stopped = false;
  let inFlight = null;

  async function write(state) {
    try {
      await redis.set(genKey(genId), JSON.stringify({ ...state, owner, updatedAt: Date.now() }), { ex: TTL_SECONDS });
    } catch (err) {
      console.warn('[gen-store] holatni yozib bo\'lmadi:', err?.message || err);
    }
  }

  return {
    enabled: Boolean(redis),
    genId,
    /** Javob boshlandi — brauzer qayta ulanganda "javob hali yozilmoqda"ni bilsin. */
    start() {
      if (!redis) return;
      lastWrite = Date.now();
      inFlight = write({ status: 'streaming', text: '' }).finally(() => {
        inFlight = null;
      });
    },
    /**
     * Oqim davomidagi holat (cheklangan tezlikda yoziladi).
     * state — obyekt yoki uni qaytaruvchi funksiya (faqat yozish kerak bo'lganda hisoblanadi).
     */
    snapshot(state, { connected = false } = {}) {
      if (!redis) return;
      const now = Date.now();
      if (inFlight || now - lastWrite < (connected ? SNAPSHOT_CONNECTED_MS : SNAPSHOT_EVERY_MS)) return;
      lastWrite = now;
      const value = typeof state === 'function' ? state() : state;
      inFlight = write({ status: 'streaming', ...value }).finally(() => {
        inFlight = null;
      });
    },
    /** Yakuniy holat — har doim yoziladi. */
    async finish(state) {
      if (!redis) return;
      if (inFlight) await inFlight.catch(() => {});
      await write(state);
    },
    /** Foydalanuvchi "To'xtatish"ni bosganmi? (faqat aloqa uzilgan paytda tekshiriladi) */
    async shouldStop() {
      if (!redis || stopped) return stopped;
      const now = Date.now();
      if (now - lastStopCheck < STOP_CHECK_EVERY_MS) return false;
      lastStopCheck = now;
      try {
        stopped = Boolean(await redis.get(stopKey(genId)));
      } catch {}
      return stopped;
    },
  };
}

/** Javob holatini o'qish — faqat egasiga (email xeshi mos kelsa). */
export async function readGeneration(genId, email) {
  if (!isValidGenId(genId)) return null;
  const redis = getRedis();
  if (!redis) return null;
  const state = parse(await redis.get(genKey(genId)).catch(() => null));
  if (!state || state.owner !== ownerHash(email)) return null;
  const { owner, ...rest } = state;
  void owner;
  return rest;
}

export async function requestStop(genId) {
  if (!isValidGenId(genId)) return false;
  const redis = getRedis();
  if (!redis) return false;
  await redis.set(stopKey(genId), '1', { ex: 600 }).catch(() => {});
  return true;
}

// ------------------------------------------------------------
// "Davom ettirish" chiptasi — HMAC bilan imzolangan, 30 daqiqa amal qiladi,
// bir martalik (Redis SET NX). Chuqurlik (ketma-ket davomlar soni) cheklangan.
// ------------------------------------------------------------
const MAX_CONTINUATION_DEPTH = 4;

function secret() {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || process.env.GEMINI_API_KEY || 'toshkentgpt';
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

export function issueContinuation(email, { ref, depth = 1, interactionId = null, tail = '', question = '' }) {
  if (depth > MAX_CONTINUATION_DEPTH) return null;
  const exp = Date.now() + 30 * 60 * 1000;
  const sig = sign(`${String(email).toLowerCase()}|${ref}|${depth}|${exp}`);
  return {
    ref,
    depth,
    exp,
    sig,
    interactionId: interactionId || null,
    tail: String(tail || '').slice(-1500),
    question: String(question || '').slice(0, 1500),
  };
}

export async function verifyContinuation(email, c) {
  if (!c || typeof c !== 'object') return false;
  const { ref, depth, exp, sig } = c;
  if (typeof ref !== 'string' || typeof sig !== 'string' || !Number.isFinite(exp) || !Number.isInteger(depth)) return false;
  if (depth < 1 || depth > MAX_CONTINUATION_DEPTH || exp < Date.now()) return false;
  const expected = sign(`${String(email).toLowerCase()}|${ref}|${depth}|${exp}`);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  const redis = getRedis();
  if (!redis) return true;
  try {
    const ok = await redis.set(`tg:cont:${sig.slice(0, 40)}`, '1', { nx: true, ex: 3600 });
    return ok === 'OK' || ok === true;
  } catch {
    return true;
  }
}

/** Davom ettirish uchun modelga beriladigan ko'rsatma. */
export function continuationPrompt(c) {
  const q = (c.question || '').trim();
  const tail = (c.tail || '').trim();
  return [
    "[DAVOMI] Oldingi javobing uzunlik yoki vaqt chegarasi tufayli yarmida uzilib qoldi.",
    q ? `Foydalanuvchining savoli: «${q}»` : '',
    tail ? `Javobingning eng oxirgi qismi:\n«…${tail}»` : '',
    "Aynan shu joydan, so'zma-so'z DAVOM ETTIR: oldingi qismni takrorlama, salomlashma, \"davom etaman\" deb yozma — to'g'ridan-to'g'ri matnning davomini yoz. Kod bloki yoki ro'yxat ochiq qolgan bo'lsa, uni to'g'ri yakunla.",
  ]
    .filter(Boolean)
    .join('\n\n');
}
