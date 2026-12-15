// ============================================================
// v2.6.0: Telegram Stars (⭐) bilan to'lov — avtomatik, admin tasdig'isiz.
//
// Narx o'zgarmaydi: ⭐ soni so'mdagi narxdan hisoblanadi (src/lib/stars-price.js,
// kurs admin panelda). Sotiladi: Pro / Max / Ultra (1 oy) va ovoz paketi.
//
// Oqim:
//  * Telegram botda: /tolov (yoki /holat, limit tugaganda) → ⭐ tugma →
//    sendInvoice → pre_checkout_query (tekshiruv) → successful_payment →
//    tarif yoki ovoz kreditlari darhol yoqiladi.
//  * Saytda: "⭐ Telegram Stars" → t.me/<bot>?start=pay_<token> → bot shu
//    hisob uchun invoice yuboradi → sahifa natijani o'zi kutadi.
// Buyurtmalar Payme/Click bilan bir ro'yxatda (tg:order:*, provider 'stars').
// ============================================================
import crypto from 'node:crypto';
import { getRedis } from './redis';
import { getSettings } from './settings';
import { resolveProduct } from './payments';
import { newOrderId, insertOrder, getOrder, saveOrder, fulfillOrder } from './billing';
import { addCredits, removeCredits } from './voice';
import { revokePlanMonths, getUserState, purchaseBlockReason } from './user-plan';
import { recordEvent, maskEmail } from './stats';
import { isUserBlocked } from './moderation';
import { tgCall, sendTelegramText, answerCallbackQuery, notifyAdminText, getBotUsername } from './telegram';
import { starsFor } from '@/lib/stars-price';
import { PUBLIC_SITE_URL } from '@/lib/site';

export const STAR_KEYS = ['pro', 'max', 'promax', 'voice'];
const DAY_S = 24 * 60 * 60;
const ORDER_MAX_AGE_MS = DAY_S * 1000;
const WEB_TOKEN_TTL_S = 30 * 60;
const SITE = () => PUBLIC_SITE_URL;

const K = {
  link: (tgUserId) => `tg:telegram-link:${tgUserId}`, // webhook bilan bir xil kalit
  web: (token) => `tg:stars:web:${token}`,
  charge: (id) => `tg:stars:charge:${id}`,
  rate: (email) => `tg:stars:rate:${email}`,
};

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const som = (n) => `${Number(n || 0).toLocaleString('ru-RU')} so'm`;

export class StarsError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Stars yoqilganmi (admin sozlamasi + bot tokeni). */
export function starsEnabled(settings) {
  return Boolean(settings?.stars?.enabled && process.env.TELEGRAM_BOT_TOKEN);
}

async function productFor(key, settings) {
  if (!STAR_KEYS.includes(key)) return null;
  if (key === 'voice' && !settings.features?.voiceClone) return null;
  const item = await resolveProduct(key === 'voice' ? { product: 'voice' } : { plan: key });
  if (!item) return null;
  return { key, ...item, stars: starsFor(item.amount, settings.stars.rate) };
}

/** Sotuvdagi mahsulotlar ⭐ narxi bilan. */
export async function starsCatalog(settings) {
  const s = settings || (await getSettings());
  const out = [];
  for (const key of STAR_KEYS) {
    const p = await productFor(key, s);
    if (p) out.push(p);
  }
  return out;
}

function invoiceTexts(o) {
  if (o.kind === 'voice') {
    return {
      title: `Ovoz klonlash — ${o.credits} ta`.slice(0, 32),
      description: `${o.credits} ta klon ovozli audio (oʻz ovozingizda), muddatsiz. Ovozingizni saytdagi «Ovoz studiyasi»da yozib olasiz.`,
    };
  }
  return {
    title: `ToshkentGPT ${o.planName} — 1 oy`.slice(0, 32),
    description: `${o.planName} tarifi 1 oyga. Toʻlovdan soʻng darhol yoqiladi — sayt va Telegram botda bir xil ishlaydi.`,
  };
}

/** Bot menyusi: matn + ⭐ tugmalar. */
export async function starsMenu(settings, { intro } = {}) {
  const s = settings || (await getSettings());
  if (!starsEnabled(s)) return null;
  const items = await starsCatalog(s);
  if (!items.length) return null;
  const lines = [intro || '⭐ Telegram Stars bilan toʻlov — tarif bir zumda yoqiladi.', ''];
  for (const p of items) {
    lines.push(p.kind === 'voice' ? `🎙 Ovoz klonlash (${p.credits} ta) — ${som(p.amount)} · ${p.stars} ⭐` : `📦 ${p.planName} (1 oy) — ${som(p.amount)} · ${p.stars} ⭐`);
  }
  lines.push('', `Karta yoki Payme/Click bilan: ${SITE()}/tariflar`);
  const keyboard = items.map((p) => [{ text: `⭐ ${p.kind === 'voice' ? 'Ovoz paketi' : p.planName} — ${p.stars} ⭐`, callback_data: `stars:${p.key}` }]);
  return { text: lines.join('\n'), keyboard };
}

export async function createStarsOrder({ email, name, key, tgUserId, via }) {
  const s = await getSettings();
  if (!starsEnabled(s)) throw new StarsError('Telegram Stars bilan toʻlov hozircha oʻchirilgan.', 403);
  const p = await productFor(key, s);
  if (!p) throw new StarsError('Bunday mahsulot yoʻq.', 400);
  if (p.kind === 'plan') {
    const blocked = purchaseBlockReason(await getUserState(email), p.plan);
    if (blocked) throw new StarsError(blocked, 409);
  }
  const order = {
    id: newOrderId(),
    email: String(email).toLowerCase(),
    name: name || null,
    provider: 'stars',
    status: 'pending',
    kind: p.kind,
    plan: p.plan,
    planName: p.planName,
    months: p.months || 1,
    credits: p.credits || 0,
    amount: p.amount,
    stars: p.stars,
    tgUserId: String(tgUserId),
    via: via || 'bot',
    createdAt: new Date().toISOString(),
  };
  await insertOrder(order);
  return order;
}

export async function sendStarsInvoice(chatId, order) {
  const { title, description } = invoiceTexts(order);
  return tgCall('sendInvoice', {
    chat_id: chatId,
    title,
    description: description.slice(0, 255),
    payload: `st:${order.id}`,
    provider_token: '',
    currency: 'XTR',
    prices: [{ label: title, amount: Number(order.stars) }],
  });
}

const orderIdFrom = (payload) => {
  const m = /^st:(\d{6,24})$/.exec(String(payload || ''));
  return m ? m[1] : null;
};

/** pre_checkout_query: null — hammasi joyida, aks holda foydalanuvchiga ko'rinadigan xato. */
export async function checkStarsPreCheckout(q) {
  const id = orderIdFrom(q?.invoice_payload);
  const o = id ? await getOrder(id) : null;
  if (!o || o.provider !== 'stars') return 'Buyurtma topilmadi — qaytadan urinib koʻring.';
  if (String(o.tgUserId) !== String(q.from?.id)) return 'Bu buyurtma boshqa foydalanuvchiga tegishli.';
  if (o.status !== 'pending') return 'Bu buyurtma allaqachon yopilgan.';
  if (q.currency !== 'XTR' || Number(q.total_amount) !== Number(o.stars)) return 'Narx oʻzgargan — qaytadan urinib koʻring.';
  if (Date.now() - Date.parse(o.createdAt) > ORDER_MAX_AGE_MS) return 'Buyurtma eskirgan — /tolov orqali qaytadan oching.';
  if (await isUserBlocked(o.email).catch(() => false)) return 'Hisob cheklangan.';
  return null;
}

export async function answerStarsPreCheckout(q) {
  let error = null;
  try {
    error = await checkStarsPreCheckout(q);
  } catch (err) {
    console.error('[stars] pre_checkout xatosi:', err?.message || err);
    error = 'Texnik xato — birozdan keyin qayta urinib koʻring.';
  }
  await tgCall('answerPreCheckoutQuery', error ? { pre_checkout_query_id: q.id, ok: false, error_message: error } : { pre_checkout_query_id: q.id, ok: true }).catch((err) =>
    console.error('[stars] answerPreCheckoutQuery:', err?.message || err)
  );
  return error;
}

/** successful_payment — bir to'lov ikki marta hisoblanmaydi (charge id bo'yicha). */
export async function applyStarsPayment(sp) {
  const redis = getRedis();
  const chargeId = String(sp?.telegram_payment_charge_id || '');
  if (!redis || !chargeId) return { order: null, changed: false };
  const first = await redis.set(K.charge(chargeId), '1', { nx: true, ex: 400 * DAY_S });
  const id = orderIdFrom(sp.invoice_payload);
  const o = id ? await getOrder(id) : null;
  if (!o || first === null || first === false || o.status === 'paid') return { order: o, changed: false };
  const paid = { ...o, chargeId, paidStars: Number(sp.total_amount) || o.stars };
  if (o.kind === 'voice') {
    const total = await addCredits(o.email, o.credits);
    const next = { ...paid, status: 'paid', paidAt: new Date().toISOString(), providerTxnId: chargeId };
    await saveOrder(next);
    recordEvent({ channel: 'telegram', kind: 'payment', email: o.email, ok: true, model: 'stars' });
    notifyAdminText(`✅ Avtomatik to'lov qabul qilindi\n👤 ${o.name || ''} (${o.email})\n🎙 ${o.planName} — ${som(o.amount)}\n⭐ Telegram Stars — ${o.stars} ⭐\n🆔 ${o.id}`).catch(() => {});
    return { order: next, changed: true, credits: total };
  }
  const next = await fulfillOrder(paid, { provider: 'stars', providerTxnId: chargeId, channel: 'telegram' });
  return { order: next, changed: true };
}

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Tashkent' });
}

/** Bot: to'lov xabari keldi. */
export async function handleStarsPaid(message) {
  const sp = message.successful_payment;
  const chatId = message.chat.id;
  try {
    const res = await applyStarsPayment(sp);
    const o = res.order;
    if (res.changed) {
      let text;
      if (o.kind === 'voice') {
        text = `✅ Toʻlov qabul qilindi (${sp.total_amount} ⭐)!\n\n🎙 +${o.credits} ta klon ovoz qoʻshildi (jami: ${res.credits ?? o.credits}).\nOvozingizni saytda bir marta yozib oling: ${SITE()}/ovoz\nKeyin shu yerda: /ovoz klon <matn>`;
      } else {
        const st = await getUserState(o.email).catch(() => null);
        const until = st?.planExpiresAt ? ` — ${fmtDate(st.planExpiresAt)} gacha` : '';
        text = `✅ Toʻlov qabul qilindi (${sp.total_amount} ⭐)!\n\n📦 ${o.planName} tarifi yoqildi${until}. Sayt va botda bir xil ishlaydi.`;
      }
      await sendTelegramText(chatId, text);
    } else if (!o) {
      await sendTelegramText(chatId, '✅ Toʻlov qabul qilindi. Hisobga qoʻshishda kechikish boʻldi — admin tez orada tekshiradi.');
      notifyAdminText(
        `⚠️ Buyurtmaga bogʻlanmagan Stars toʻlovi\nTelegram ID: ${message.from?.id}\nSumma: ${sp?.total_amount} ⭐\nPayload: ${sp?.invoice_payload}\nCharge: ${sp?.telegram_payment_charge_id}`
      ).catch(() => {});
    }
  } catch (err) {
    console.error('[stars] toʻlovni hisoblashda xato:', err);
    await sendTelegramText(chatId, '✅ Toʻlov qabul qilindi. Hisobga qoʻshishda xato boʻldi — admin tekshirib, qoʻlda qoʻshadi.').catch(() => {});
    notifyAdminText(`⚠️ Stars toʻlovini hisoblashda xato (Telegram ID ${message.from?.id}, ${sp?.total_amount} ⭐, ${sp?.invoice_payload}): ${String(err?.message || err).slice(0, 200)}`).catch(() => {});
  }
}

async function linkedEmail(tgUserId) {
  const redis = getRedis();
  if (!redis) return null;
  return redis.get(K.link(tgUserId));
}

/** Bot: foydalanuvchi ⭐ tugmasini bosdi (callback_data "stars:<key>"). */
export async function handleStarsButton(cq) {
  const key = String(cq.data || '').slice('stars:'.length);
  const chatId = cq.message?.chat?.id ?? cq.from?.id;
  try {
    if (key === 'menu') {
      const menu = await starsMenu();
      await answerCallbackQuery(cq.id, '');
      if (menu) await sendTelegramText(chatId, menu.text, menu.keyboard);
      return;
    }
    const email = await linkedEmail(cq.from?.id);
    if (!email) {
      await answerCallbackQuery(cq.id, 'Avval hisobingizni bogʻlang', true);
      await sendTelegramText(chatId, `Toʻlov saytdagi hisobingizga yoziladi — avval bogʻlang: ${SITE()} → Sozlamalar → «Telegram bilan bogʻlash».`);
      return;
    }
    const name = [cq.from?.first_name, cq.from?.last_name].filter(Boolean).join(' ') || null;
    const order = await createStarsOrder({ email, name, key, tgUserId: cq.from.id, via: 'bot' });
    await sendStarsInvoice(chatId, order);
    await answerCallbackQuery(cq.id, `${order.stars} ⭐ — hisob yuborildi`);
  } catch (err) {
    console.error('[stars] tugma xatosi:', err?.message || err);
    await answerCallbackQuery(cq.id, err instanceof StarsError ? err.message : 'Xatolik — birozdan keyin urinib koʻring', true);
  }
}

// ------------------------------------------------------------
// Sayt → Telegram (t.me/<bot>?start=pay_<token>)
// ------------------------------------------------------------
export async function createWebStarsLink({ email, name, key }) {
  const redis = getRedis();
  if (!redis) throw new StarsError("Server sozlanmagan (Redis yo'q)", 500);
  const s = await getSettings();
  if (!starsEnabled(s)) throw new StarsError('Telegram Stars bilan toʻlov hozircha oʻchirilgan.', 403);
  const p = await productFor(key, s);
  if (!p) throw new StarsError('Bunday mahsulot yoʻq.', 400);
  if (p.kind === 'plan') {
    const blocked = purchaseBlockReason(await getUserState(email), p.plan);
    if (blocked) throw new StarsError(blocked, 409);
  }
  const bot = await getBotUsername();
  if (!bot) throw new StarsError('Telegram bot sozlanmagan.', 503);
  const e = String(email).toLowerCase();
  const n = Number(await redis.incr(K.rate(e)));
  if (n === 1) await redis.expire(K.rate(e), 3600);
  if (n > 20) throw new StarsError('Juda koʻp urinish — birozdan keyin qayta urinib koʻring.', 429);
  const token = crypto.randomBytes(12).toString('base64url');
  const rec = { email: e, name: name || null, key, createdAt: Date.now(), expiresAt: Date.now() + WEB_TOKEN_TTL_S * 1000, orderIds: [] };
  await redis.set(K.web(token), JSON.stringify(rec), { ex: WEB_TOKEN_TTL_S });
  return { token, url: `https://t.me/${bot}?start=pay_${token}`, stars: p.stars, amount: p.amount, bot };
}

/** Sayt: to'lov holati (faqat egasi ko'radi). */
export async function webStarsStatus(token, email) {
  const redis = getRedis();
  if (!redis || !/^[A-Za-z0-9_-]{8,40}$/.test(String(token || ''))) return null;
  const rec = parse(await redis.get(K.web(token)));
  if (!rec || rec.email !== String(email).toLowerCase()) return null;
  for (const id of rec.orderIds || []) {
    const o = await getOrder(id);
    if (o?.status === 'paid') return { status: 'paid', kind: o.kind, planName: o.planName, credits: o.credits || 0, stars: o.stars };
  }
  return { status: rec.orderIds?.length ? 'invoice' : 'waiting' };
}

/** Bot: /start pay_<token> — saytdagi hisob uchun invoice. */
export async function handleStarsStart(message, token) {
  const chatId = message.chat.id;
  const redis = getRedis();
  const rec = redis && /^[A-Za-z0-9_-]{8,40}$/.test(token) ? parse(await redis.get(K.web(token))) : null;
  if (!rec) {
    await sendTelegramText(chatId, `Bu toʻlov havolasi eskirgan (30 daqiqa amal qiladi). Saytda qaytadan «⭐ Telegram Stars»ni bosing: ${SITE()}/tariflar`);
    return;
  }
  try {
    const order = await createStarsOrder({ email: rec.email, name: rec.name, key: rec.key, tgUserId: message.from?.id ?? chatId, via: 'web' });
    rec.orderIds = [...(rec.orderIds || []), order.id].slice(-5);
    const ttl = Math.max(60, Math.round((rec.expiresAt - Date.now()) / 1000));
    await redis.set(K.web(token), JSON.stringify(rec), { ex: ttl });
    const what = order.kind === 'voice' ? `🎙 ${order.planName}` : `📦 ${order.planName} — 1 oy`;
    await sendTelegramText(chatId, `🧾 Saytdagi hisob: ${maskEmail(rec.email)}\n${what}\n💰 ${order.stars} ⭐ (${som(order.amount)})\n\nQuyidagi hisobni toʻlang — toʻlovdan soʻng sayt sahifasi oʻzi yangilanadi 👇`);
    await sendStarsInvoice(chatId, order);
  } catch (err) {
    console.error('[stars] web start xatosi:', err?.message || err);
    await sendTelegramText(chatId, err instanceof StarsError ? err.message : 'Xatolik — birozdan keyin qayta urinib koʻring.');
  }
}

/** /paysupport — to'lov bo'yicha murojaat (Telegram talabi). */
export async function handlePaySupport(message, text) {
  const chatId = message.chat.id;
  const body = String(text || '').replace(/^\/paysupport(@\w+)?/i, '').trim();
  if (!body) {
    await sendTelegramText(
      chatId,
      'Toʻlov boʻyicha muammo boʻlsa, shunday yozing:\n/paysupport <nima boʻldi, qachon, nechta ⭐>\n\nAdmin 24 soat ichida javob beradi. Notoʻgʻri yechilgan toʻlov tekshirilib qaytariladi.'
    );
    return;
  }
  const who = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(' ') || message.from?.username || '';
  await notifyAdminText(`🆘 /paysupport\n👤 ${who} (Telegram ID ${message.from?.id}${message.from?.username ? `, @${message.from.username}` : ''})\n\n${body.slice(0, 1500)}`);
  await sendTelegramText(chatId, '✅ Murojaatingiz adminga yuborildi — 24 soat ichida javob beriladi.');
}

/** Admin: Stars to'lovini qaytarish (pul Telegram orqali qaytadi, berilgan narsa olib qo'yiladi). */
export async function refundStarsOrder(orderId, { by } = {}) {
  const o = await getOrder(orderId);
  if (!o || o.provider !== 'stars') throw new StarsError('Buyurtma topilmadi', 404);
  if (o.status === 'refunded') return { order: o, already: true };
  if (o.status !== 'paid' || !o.chargeId) throw new StarsError('Faqat toʻlangan Stars buyurtmasini qaytarish mumkin', 409);
  await tgCall('refundStarPayment', { user_id: Number(o.tgUserId), telegram_payment_charge_id: o.chargeId });
  if (o.kind === 'voice') {
    await removeCredits(o.email, o.credits);
  } else {
    await revokePlanMonths(o.email, o.plan, o.months || 1);
  }
  const next = { ...o, status: 'refunded', refundedAt: new Date().toISOString(), refundedBy: by || null };
  await saveOrder(next);
  return { order: next };
}
