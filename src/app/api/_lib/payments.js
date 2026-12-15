import crypto from 'node:crypto';
import { getRedis } from './redis';
import { setUserPlan, getUserState, purchaseBlockReason } from './user-plan';
import { effectLine } from './billing';
import { getSettings } from './settings';
import { recordEvent } from './stats';
import { addCredits } from './voice';
import { sendPushToUser } from './push';
import {
  adminChatId,
  telegramConfigured,
  sendTelegramText,
  sendTelegramPhotoWithButtons,
  answerCallbackQuery,
  finishButtonMessage,
} from './telegram';
import { PLANS } from '../../plans';

// ============================================================
// KARTA + CHEK orqali to'lov (v2.6.0) — Telegram botdagi kabi oson:
//
//  1. Foydalanuvchi kartaga pul o'tkazadi va chek rasmini (skrinshot)
//     yuklaydi — tarif (Pro / Max / Ultra) yoki ovoz klonlash paketi.
//  2. Chek admin Telegram chatiga ✅ Tasdiqlash / ❌ Rad etish tugmalari
//     bilan keladi (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID — ilgari ham
//     to'lov xabarlari shu yerga kelardi). Bitta bosish — tamom.
//  3. Tasdiqlansa tarif / kreditlar darhol yoqiladi, foydalanuvchi
//     sahifada (va push orqali) natijani ko'radi.
// Admin panelidagi "To'lov so'rovlari" ham ishlayveradi (chekni ko'rish,
// tasdiqlash, rad etish). Payme/Click ulangan bo'lsa — ular ham qoladi.
// ============================================================

const REQ_TTL = 60 * 60 * 24 * 400;
const RECEIPT_TTL = 60 * 60 * 24 * 45;
const reqKey = (id) => `tg:upgrade:${id}`;
const receiptKey = (id) => `tg:receipt:${id}`;
const lockKey = (id) => `tg:upgrade:lock:${id}`;
const rateKey = (email) => `tg:upgrade:rate:${email}`;
const PENDING = 'tg:upgrade:pending';
const RECEIPT_MAX_BYTES = 1_500_000;

export const REQUEST_ID_RE = /^\d{10,16}-[a-z0-9]{4,10}$/;

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function som(n) {
  return `${Number(n || 0).toLocaleString('ru-RU')} so'm`;
}

/** Sotiladigan mahsulot: tarif yoki ovoz paketi. */
export async function resolveProduct({ plan, product }) {
  if (product === 'voice') {
    const s = await getSettings();
    return {
      kind: 'voice',
      plan: 'voice',
      planName: `Ovoz klonlash — ${s.voice.packCredits} ta ovoz`,
      amount: s.voice.packPrice,
      credits: s.voice.packCredits,
    };
  }
  const p = PLANS[plan];
  if (!p?.paid || !p.priceAmount) return null;
  return { kind: 'plan', plan, planName: p.name, amount: p.priceAmount, months: 1 };
}

function parseReceipt(receipt) {
  if (!receipt) return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(receipt));
  if (!m) throw Object.assign(new Error('Chek rasm boʻlishi kerak (JPG yoki PNG).'), { status: 400 });
  const buffer = Buffer.from(m[2], 'base64');
  if (buffer.length < 200) throw Object.assign(new Error('Chek rasmi ochilmadi — qayta yuklang.'), { status: 400 });
  if (buffer.length > RECEIPT_MAX_BYTES) throw Object.assign(new Error('Chek rasmi juda katta (1.5 MB dan oshmasin).'), { status: 413 });
  return { mime: m[1], buffer };
}

function adminCaption(r) {
  const what = r.kind === 'voice' ? `🎙 ${r.planName}` : `📦 ${r.planName} tarifi — 1 oy`;
  return [
    "💳 Yangi to'lov — karta orqali",
    `👤 ${r.name ? `${r.name} — ` : ''}${r.email}`,
    `${what}`,
    `💰 ${som(r.amount)}`,
    r.hasReceipt ? '🧾 Chek — rasmda' : '🧾 Chek yuborilmagan',
    r.warning ? `⚠️ ${r.warning}` : null,
    `🆔 ${r.id}`,
  ]
    .filter(Boolean)
    .join('\n');
}

const buttons = (id) => [[
  { text: '✅ Tasdiqlash', callback_data: `pay:ok:${id}` },
  { text: '❌ Rad etish', callback_data: `pay:no:${id}` },
]];

/** Yangi so'rov (foydalanuvchi "To'ladim" bosganda). */
export async function createManualRequest({ email, name, plan, product, receipt }) {
  const redis = getRedis();
  if (!redis) throw Object.assign(new Error("Server sozlanmagan (Redis yo'q)"), { status: 500 });
  const item = await resolveProduct({ plan, product });
  if (!item) throw Object.assign(new Error("Noto'g'ri tarif"), { status: 400 });
  const rec = parseReceipt(receipt);

  const e = String(email).toLowerCase();
  const n = Number(await redis.incr(rateKey(e)));
  if (n === 1) await redis.expire(rateKey(e), 60 * 60);
  if (n > 6) throw Object.assign(new Error("Juda ko'p so'rov — 1 soatdan keyin qayta urinib ko'ring."), { status: 429 });

  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex').slice(0, 6)}`;
  // v3.0.0: karta orqali pul allaqachon o'tkazilgan bo'lishi mumkin — to'smaymiz, lekin
  // yuqoriroq tarif faol bo'lsa adminga ogohlantirish (tasdiqlanganda kunlarga aylanadi).
  const blocked = item.kind === 'plan' ? purchaseBlockReason(await getUserState(e), item.plan) : null;
  const request = {
    id,
    email: e,
    name: name || null,
    ...item,
    warning: blocked ? 'Foydalanuvchida yuqoriroq tarif faol — tasdiqlansa, unga mos kunlar qoʻshiladi' : null,
    status: 'pending',
    createdAt: new Date().toISOString(),
    hasReceipt: Boolean(rec),
  };
  if (rec) await redis.set(receiptKey(id), JSON.stringify({ mime: rec.mime, data: rec.buffer.toString('base64') }), { ex: RECEIPT_TTL });

  if (telegramConfigured()) {
    try {
      const msg = rec
        ? await sendTelegramPhotoWithButtons(adminChatId(), rec.buffer, { caption: adminCaption(request), mimeType: rec.mime, inlineKeyboard: buttons(id) })
        : await sendTelegramText(adminChatId(), adminCaption(request), buttons(id));
      if (msg?.message_id) request.tg = { chatId: msg.chat?.id ?? adminChatId(), messageId: msg.message_id };
    } catch (err) {
      console.error('[payments] adminga chek yuborilmadi:', err?.message || err);
    }
  }

  await redis.set(reqKey(id), JSON.stringify(request), { ex: REQ_TTL });
  await redis.lpush(PENDING, id);
  return request;
}

export async function getRequest(id) {
  if (!REQUEST_ID_RE.test(String(id || ''))) return null;
  const redis = getRedis();
  if (!redis) return null;
  return parse(await redis.get(reqKey(id)));
}

export async function getReceipt(id) {
  if (!REQUEST_ID_RE.test(String(id || ''))) return null;
  const redis = getRedis();
  if (!redis) return null;
  return parse(await redis.get(receiptKey(id)));
}

/** Foydalanuvchiga ko'rsatiladigan holat (faqat o'z so'rovi). */
export function publicRequest(r) {
  if (!r) return null;
  return { id: r.id, kind: r.kind || 'plan', plan: r.plan, planName: r.planName, amount: r.amount, credits: r.credits || null, status: r.status, createdAt: r.createdAt, decidedAt: r.approvedAt || r.rejectedAt || null };
}

async function withLock(id, fn) {
  const redis = getRedis();
  const ok = await redis.set(lockKey(id), '1', { nx: true, ex: 30 });
  if (!ok) return { busy: true };
  try {
    return await fn();
  } finally {
    await redis.del(lockKey(id)).catch(() => {});
  }
}

/** Tasdiqlash: tarif yoki ovoz kreditlari yoqiladi. Takror chaqirilsa ham xavfsiz. */
export async function approveRequest(id, { months, by, via = 'admin' } = {}) {
  const redis = getRedis();
  if (!redis) throw new Error("Redis yo'q");
  return withLock(id, async () => {
    const r = await getRequest(id);
    if (!r) return { notFound: true };
    if (r.status === 'approved') return { already: true, request: r };
    if (r.status === 'rejected') return { rejected: true, request: r };
    const kind = r.kind || 'plan';
    let total = null;
    if (kind === 'voice') {
      total = await addCredits(r.email, Number(r.credits) || 0);
    } else {
      const m = Math.max(1, Math.min(24, Math.round(Number(months) || r.months || 1)));
      const effect = await setUserPlan(r.email, r.plan, m);
      r.months = m;
      r.effect = effect?.action || null;
      r.effectNote = effectLine(effect).trim() || null;
    }
    const next = { ...r, status: 'approved', approvedAt: new Date().toISOString(), approvedBy: by || null, approvedVia: via };
    await redis.set(reqKey(id), JSON.stringify(next), { ex: REQ_TTL });
    await redis.lrem(PENDING, 0, id);
    recordEvent({ channel: 'web', kind: 'payment', email: r.email, ok: true, model: kind === 'voice' ? 'karta-ovoz' : 'karta' });
    sendPushToUser(r.email, {
      title: "To'lov tasdiqlandi ✅",
      body: kind === 'voice' ? `${r.credits} ta klon ovoz qo'shildi. Ovoz studiyasida ishlating.` : `${r.planName} tarifi yoqildi!`,
      url: kind === 'voice' ? '/ovoz' : '/',
    }).catch(() => {});
    return { ok: true, request: next, credits: total };
  });
}

export async function rejectRequest(id, { by, reason, via = 'admin' } = {}) {
  const redis = getRedis();
  if (!redis) throw new Error("Redis yo'q");
  return withLock(id, async () => {
    const r = await getRequest(id);
    if (!r) return { notFound: true };
    if (r.status !== 'pending') return { already: true, request: r };
    const next = { ...r, status: 'rejected', rejectedAt: new Date().toISOString(), rejectedBy: by || null, rejectedVia: via, reason: reason || null };
    await redis.set(reqKey(id), JSON.stringify(next), { ex: REQ_TTL });
    await redis.lrem(PENDING, 0, id);
    sendPushToUser(r.email, {
      title: "To'lov tasdiqlanmadi",
      body: "Chek tasdiqlanmadi. Savol bo'lsa — Taklif va shikoyat bo'limi orqali yozing.",
      url: r.kind === 'voice' ? '/ovoz' : '/tariflar',
    }).catch(() => {});
    return { ok: true, request: next };
  });
}

function tashkentTime() {
  return new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * Telegram'da admin ✅ / ❌ tugmasini bosdi (webhook'dan chaqiriladi).
 * Faqat admin chatidagi (TELEGRAM_CHAT_ID) tugmalar qabul qilinadi.
 * Qaytaradi: true — bu bizning tugma edi (qayta ishlandi), false — boshqa narsa.
 */
export async function handlePaymentCallback(cq) {
  const m = /^pay:(ok|no):(\S+)$/.exec(String(cq?.data || ''));
  if (!m) return false;
  const [, action, id] = m;
  const chatId = String(cq?.message?.chat?.id ?? '');
  if (!adminChatId() || chatId !== String(adminChatId())) {
    await answerCallbackQuery(cq.id, "Ruxsat yo'q", true);
    return true;
  }
  const who = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(' ') || cq.from?.username || 'admin';
  const original = cq.message?.caption || cq.message?.text || '';
  try {
    if (action === 'ok') {
      const res = await approveRequest(id, { by: `telegram:${who}`, via: 'telegram' });
      if (res.busy) return answerCallbackQuery(cq.id, 'Bajarilmoqda…').then(() => true);
      if (res.notFound) {
        await answerCallbackQuery(cq.id, "So'rov topilmadi", true);
        await finishButtonMessage(cq.message, `${original}\n\n⚠️ So'rov topilmadi`);
        return true;
      }
      if (res.rejected) {
        await answerCallbackQuery(cq.id, 'Bu so‘rov avval rad etilgan', true);
        return true;
      }
      const r = res.request;
      const extra = r.kind === 'voice' ? `+${r.credits} ta ovoz${res.credits != null ? ` (jami: ${res.credits})` : ''}` : `${r.planName} — ${r.months || 1} oy`;
      await answerCallbackQuery(cq.id, res.already ? 'Allaqachon tasdiqlangan' : 'Tasdiqlandi ✅');
      await finishButtonMessage(cq.message, `${original}\n\n✅ Tasdiqlandi: ${extra}${r.effectNote ? `\n${r.effectNote}` : ''}\n${who} · ${tashkentTime()}`);
      return true;
    }
    const res = await rejectRequest(id, { by: `telegram:${who}`, via: 'telegram' });
    if (res.busy) return answerCallbackQuery(cq.id, 'Bajarilmoqda…').then(() => true);
    if (res.notFound) {
      await answerCallbackQuery(cq.id, "So'rov topilmadi", true);
      return true;
    }
    await answerCallbackQuery(cq.id, res.already ? `Holati: ${res.request.status}` : 'Rad etildi');
    if (!res.already) await finishButtonMessage(cq.message, `${original}\n\n❌ Rad etildi\n${who} · ${tashkentTime()}`);
    return true;
  } catch (err) {
    console.error('[payments] tugma xatosi:', err);
    await answerCallbackQuery(cq.id, 'Xatolik — admin paneldan urinib koʻring', true);
    return true;
  }
}
