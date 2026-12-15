// ============================================================
// AVTOMATIK TO'LOV (v2.5.0) — Payme va Click.
//
// Ilgari: foydalanuvchi kartaga pul o'tkazar, "To'ladim" bosar, admin
// /admin'da qo'lda tasdiqlar edi (kechikish, xato, admin uxlab qolsa —
// tarif yoqilmaydi). Endi: Payme yoki Click orqali to'laydi va tarif
// SONIYALAR ICHIDA, avtomatik yoqiladi. Qo'lda (karta) usul zaxira
// sifatida qoladi.
//
// Google Pay haqida: Google Pay — hamyon (wallet), to'lov tizimi emas.
// Saytda qabul qilish uchun uni qo'llab-quvvatlaydigan to'lov shlyuzi
// kerak. Payme/Click to'lov sahifasi qaysi hamyonlarni qo'shsa, ular
// bizda ham avtomatik ko'rinadi — kodni o'zgartirish shart emas.
//
// Kerakli env (Vercel → Settings → Environment Variables):
//   Payme:  PAYME_MERCHANT_ID, PAYME_KEY (+ sinov uchun PAYME_TEST_KEY, PAYME_TEST_MODE=1)
//           Kabinetda: endpoint = https://<sayt>/api/billing/payme, hisob maydoni = order_id
//   Click:  CLICK_SERVICE_ID, CLICK_MERCHANT_ID, CLICK_SECRET_KEY (+ CLICK_MERCHANT_USER_ID)
//           Kabinetda: Prepare = https://<sayt>/api/billing/click/prepare
//                      Complete = https://<sayt>/api/billing/click/complete
// ============================================================
import crypto from 'node:crypto';
import { getRedis } from './redis';
import { setUserPlan, getUserState, purchaseBlockReason } from './user-plan';
import { recordEvent } from './stats';
import { PLANS } from '../../plans';
import { notifyAdminText } from './telegram';

const ORDER_TTL = 60 * 60 * 24 * 400;
export const PAYME_TIMEOUT_MS = 12 * 60 * 60 * 1000; // Payme qoidasi: 12 soat

const orderKey = (id) => `tg:order:${id}`;
const paymeTxKey = (id) => `tg:payme:tx:${id}`;
const clickPrepKey = (id) => `tg:click:prep:${id}`;

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function siteUrl(fallbackOrigin) {
  return (process.env.NEXTAUTH_URL || process.env.AUTH_URL || process.env.SITE_URL || fallbackOrigin || 'https://toshkentgpt.uz').replace(/\/+$/, '');
}

// ------------------------------------------------------------
// Sozlamalar
// ------------------------------------------------------------
export function billingConfig() {
  const paymeTest = process.env.PAYME_TEST_MODE === '1';
  const paymeKey = paymeTest ? process.env.PAYME_TEST_KEY || process.env.PAYME_KEY : process.env.PAYME_KEY;
  return {
    payme: {
      enabled: Boolean(process.env.PAYME_MERCHANT_ID && paymeKey),
      merchantId: process.env.PAYME_MERCHANT_ID || '',
      key: paymeKey || '',
      test: paymeTest,
      checkoutBase: paymeTest ? 'https://checkout.test.paycom.uz' : 'https://checkout.paycom.uz',
      accountField: process.env.PAYME_ACCOUNT_FIELD || 'order_id',
    },
    click: {
      enabled: Boolean(process.env.CLICK_SERVICE_ID && process.env.CLICK_MERCHANT_ID && process.env.CLICK_SECRET_KEY),
      serviceId: process.env.CLICK_SERVICE_ID || '',
      merchantId: process.env.CLICK_MERCHANT_ID || '',
      merchantUserId: process.env.CLICK_MERCHANT_USER_ID || '',
      secretKey: process.env.CLICK_SECRET_KEY || '',
    },
  };
}

// ------------------------------------------------------------
// Buyurtmalar
// ------------------------------------------------------------
export function newOrderId() {
  // Faqat raqamlar — Payme/Click kabinetlaridagi "raqamli" hisob maydonlariga ham mos.
  return `${Date.now()}${crypto.randomInt(100, 1000)}`;
}

export async function createOrder({ email, name, plan, provider }) {
  const redis = getRedis();
  if (!redis) throw new Error("To'lov uchun server sozlanmagan (Redis yo'q)");
  const p = PLANS[plan];
  if (!p || !p.paid || !p.priceAmount) throw new Error("Noto'g'ri tarif");
  // v3.0.0: yuqoriroq tarif faol bo'lsa — pastroq tarifni to'lovdan OLDIN to'xtatamiz.
  const blocked = purchaseBlockReason(await getUserState(email), plan);
  if (blocked) throw Object.assign(new Error(blocked), { status: 409 });
  const order = {
    id: newOrderId(),
    email: String(email).toLowerCase(),
    name: name || null,
    plan,
    planName: p.name,
    months: 1,
    amount: p.priceAmount, // so'm
    provider,
    status: 'pending', // pending | paid | cancelled
    createdAt: new Date().toISOString(),
  };
  await redis.set(orderKey(order.id), JSON.stringify(order), { ex: ORDER_TTL });
  await redis.lpush('tg:orders', order.id);
  redis.ltrim('tg:orders', 0, 999).catch(() => {});
  return order;
}

/** v2.6.0: tayyor buyurtma yozuvini saqlash (Telegram Stars). */
export async function insertOrder(order) {
  const redis = getRedis();
  if (!redis) throw new Error("To'lov uchun server sozlanmagan (Redis yo'q)");
  await redis.set(orderKey(order.id), JSON.stringify(order), { ex: ORDER_TTL });
  await redis.lpush('tg:orders', order.id);
  redis.ltrim('tg:orders', 0, 999).catch(() => {});
  return order;
}

export async function getOrder(id) {
  if (!id || !/^\d{6,24}$/.test(String(id))) return null;
  const redis = getRedis();
  if (!redis) return null;
  return parse(await redis.get(orderKey(String(id))));
}

export async function saveOrder(order) {
  const redis = getRedis();
  await redis.set(orderKey(order.id), JSON.stringify(order), { ex: ORDER_TTL });
}

export async function recentOrders(limit = 50) {
  const redis = getRedis();
  if (!redis) return [];
  const ids = (await redis.lrange('tg:orders', 0, limit - 1)) || [];
  if (!ids.length) return [];
  const rows = await redis.mget(...ids.map((id) => orderKey(id)));
  return (rows || []).map(parse).filter(Boolean);
}

async function notifyAdmin(text) {
  await notifyAdminText(text);
}

/** Admin xabari uchun: tarif qanday yoqilgani (yangi / uzaytirildi / almashtirildi). */
export function effectLine(effect) {
  if (!effect) return '';
  if (effect.action === 'upgrade') return `\n🔁 ${PLANS[effect.replaced]?.name || effect.replaced} oʻrniga ${PLANS[effect.plan]?.name} berildi (eski tarif oʻchirildi)`;
  if (effect.action === 'renew') return '\n➕ Joriy tarif 1 oyga uzaytirildi';
  if (effect.action === 'credit') return `\n⚠️ Yuqoriroq ${PLANS[effect.plan]?.name} faol edi — unga ${effect.creditedDays} kun qoʻshildi`;
  return '';
}

/** To'lov tasdiqlandi — tarifni yoqish (takror chaqirilsa ham xavfsiz). */
export async function fulfillOrder(order, { provider, providerTxnId, channel = 'web' } = {}) {
  if (order.status === 'paid') return order;
  // v3.0.0: yuqoriroq tarif → eskisi o'chadi, yangisi bugundan; xuddi shu tarif → uzaytiriladi.
  const effect = await setUserPlan(order.email, order.plan, order.months || 1);
  const next = {
    ...order,
    effect: effect?.action || null,
    replacedPlan: effect?.replaced || null,
    planExpiresAt: effect?.planExpiresAt || null,
    status: 'paid',
    paidAt: new Date().toISOString(),
    provider: provider || order.provider,
    providerTxnId: providerTxnId || order.providerTxnId || null,
  };
  await saveOrder(next);
  recordEvent({ channel, kind: 'payment', email: order.email, ok: true, model: provider || order.provider });
  const via = next.provider === 'stars' ? `⭐ Telegram Stars — ${next.stars} ⭐` : `💳 ${next.provider}`;
  notifyAdmin(
    `✅ Avtomatik to'lov qabul qilindi\n👤 ${order.name || ''} (${order.email})\n📦 ${order.planName} — ${Number(order.amount).toLocaleString('ru-RU')} so'm\n${via}${effectLine(effect)}\n🆔 ${order.id}`
  ).catch(() => {});
  return next;
}

// ------------------------------------------------------------
// To'lov sahifasi havolalari
// ------------------------------------------------------------
export function paymeCheckoutUrl(order, origin) {
  const cfg = billingConfig().payme;
  const params = [
    `m=${cfg.merchantId}`,
    `ac.${cfg.accountField}=${order.id}`,
    `a=${Math.round(order.amount * 100)}`, // tiyin
    `c=${siteUrl(origin)}/tariflar?order=${order.id}`,
    'l=uz',
  ].join(';');
  return `${cfg.checkoutBase}/${Buffer.from(params).toString('base64')}`;
}

export function clickCheckoutUrl(order, origin) {
  const cfg = billingConfig().click;
  const q = new URLSearchParams({
    service_id: cfg.serviceId,
    merchant_id: cfg.merchantId,
    amount: Number(order.amount).toFixed(2),
    transaction_param: order.id,
    return_url: `${siteUrl(origin)}/tariflar?order=${order.id}`,
  });
  if (cfg.merchantUserId) q.set('merchant_user_id', cfg.merchantUserId);
  return `https://my.click.uz/services/pay?${q.toString()}`;
}

// ============================================================
// PAYME Merchant API (JSON-RPC 2.0). Javob har doim HTTP 200.
// ============================================================
const MSG = (uz, ru, en) => ({ uz, ru, en: en || uz });
const PAYME_ERR = {
  auth: { code: -32504, message: MSG('Ruxsat yo\'q', 'Недостаточно привилегий', 'Insufficient privileges') },
  parse: { code: -32700, message: MSG('JSON xato', 'Ошибка парсинга JSON', 'Parse error') },
  request: { code: -32600, message: MSG('So\'rov noto\'g\'ri', 'Неверный RPC-запрос', 'Invalid request') },
  method: { code: -32601, message: MSG('Metod topilmadi', 'Метод не найден', 'Method not found') },
  system: { code: -32400, message: MSG('Tizim xatosi', 'Системная ошибка', 'System error') },
  amount: { code: -31001, message: MSG("Summa noto'g'ri", 'Неверная сумма', 'Invalid amount') },
  txNotFound: { code: -31003, message: MSG('Tranzaksiya topilmadi', 'Транзакция не найдена', 'Transaction not found') },
  cantCancel: { code: -31007, message: MSG("Xizmat ko'rsatilgan, bekor qilib bo'lmaydi", 'Заказ выполнен. Невозможно отменить транзакцию', 'Cannot cancel') },
  cantPerform: { code: -31008, message: MSG("Amalni bajarib bo'lmaydi", 'Невозможно выполнить операцию', 'Cannot perform operation') },
  orderNotFound: { code: -31050, message: MSG('Buyurtma topilmadi', 'Заказ не найден', 'Order not found') },
  orderBusy: { code: -31051, message: MSG("Buyurtma bo'yicha boshqa to'lov kutilmoqda", 'Заказ ожидает оплаты другой транзакцией', 'Order is busy') },
  orderPaid: { code: -31052, message: MSG("Buyurtma allaqachon to'langan", 'Заказ уже оплачен', 'Order already paid') },
  orderCancelled: { code: -31053, message: MSG('Buyurtma bekor qilingan', 'Заказ отменён', 'Order cancelled') },
};

class PaymeError extends Error {
  constructor(kind, data) {
    super(kind);
    this.kind = kind;
    this.data = data;
  }
}

function paymeAuthorized(header, key) {
  if (!header || !header.startsWith('Basic ') || !key) return false;
  let decoded = '';
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const expected = `Paycom:${key}`;
  const a = Buffer.from(decoded);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function getTx(id) {
  if (!id || typeof id !== 'string' || id.length > 64) return null;
  return parse(await getRedis().get(paymeTxKey(id)));
}
async function saveTx(tx) {
  await getRedis().set(paymeTxKey(tx.id), JSON.stringify(tx), { ex: ORDER_TTL });
}
function txView(tx) {
  return { create_time: tx.create_time, perform_time: tx.perform_time, cancel_time: tx.cancel_time, transaction: tx.transaction, state: tx.state, reason: tx.reason ?? null };
}

async function paymeCheckOrder(params, field) {
  const orderId = params?.account?.[field];
  if (orderId == null) throw new PaymeError('orderNotFound', field);
  const order = await getOrder(String(orderId));
  if (!order) throw new PaymeError('orderNotFound', field);
  if (order.status === 'paid') throw new PaymeError('orderPaid', field);
  if (order.status === 'cancelled') throw new PaymeError('orderCancelled', field);
  if (!Number.isFinite(params.amount) || Math.round(order.amount * 100) !== Math.round(params.amount)) throw new PaymeError('amount');
  return order;
}

async function cancelTx(tx, reason, state = -1) {
  tx.state = state;
  tx.cancel_time = Date.now();
  tx.reason = reason;
  await saveTx(tx);
  const order = await getOrder(tx.orderId);
  if (order && order.paymeTxId === tx.id && order.status === 'pending') {
    // Bekor qilingan tranzaksiya buyurtmani band qilib turmasin — qayta to'lash mumkin.
    await saveOrder({ ...order, paymeTxId: null });
  }
  return tx;
}

const PAYME_METHODS = {
  async CheckPerformTransaction(params, cfg) {
    await paymeCheckOrder(params, cfg.accountField);
    return { allow: true };
  },

  async CreateTransaction(params, cfg) {
    const now = Date.now();
    const existing = await getTx(params?.id);
    if (existing) {
      if (existing.state !== 1) throw new PaymeError('cantPerform');
      if (now - existing.create_time > PAYME_TIMEOUT_MS) {
        await cancelTx(existing, 4);
        throw new PaymeError('cantPerform');
      }
      return { create_time: existing.create_time, transaction: existing.transaction, state: existing.state };
    }
    if (typeof params?.id !== 'string' || !Number.isFinite(params?.time)) throw new PaymeError('request');
    const order = await paymeCheckOrder(params, cfg.accountField);
    if (order.paymeTxId && order.paymeTxId !== params.id) {
      const other = await getTx(order.paymeTxId);
      if (other && other.state === 1) throw new PaymeError('orderBusy', cfg.accountField);
    }
    const seq = await getRedis().incr('tg:payme:seq');
    const tx = {
      id: params.id,
      time: params.time,
      amount: params.amount,
      orderId: order.id,
      account: params.account,
      state: 1,
      create_time: now,
      perform_time: 0,
      cancel_time: 0,
      transaction: String(seq),
      reason: null,
    };
    await saveTx(tx);
    await getRedis().zadd('tg:payme:txs', { score: tx.create_time, member: tx.id });
    await saveOrder({ ...order, paymeTxId: tx.id, provider: 'payme' });
    return { create_time: tx.create_time, transaction: tx.transaction, state: 1 };
  },

  async PerformTransaction(params) {
    const tx = await getTx(params?.id);
    if (!tx) throw new PaymeError('txNotFound');
    if (tx.state === 2) return { transaction: tx.transaction, perform_time: tx.perform_time, state: 2 };
    if (tx.state !== 1) throw new PaymeError('cantPerform');
    if (Date.now() - tx.create_time > PAYME_TIMEOUT_MS) {
      await cancelTx(tx, 4);
      throw new PaymeError('cantPerform');
    }
    const order = await getOrder(tx.orderId);
    if (!order) throw new PaymeError('cantPerform');
    await fulfillOrder(order, { provider: 'payme', providerTxnId: tx.id });
    tx.state = 2;
    tx.perform_time = Date.now();
    await saveTx(tx);
    return { transaction: tx.transaction, perform_time: tx.perform_time, state: 2 };
  },

  async CancelTransaction(params) {
    const tx = await getTx(params?.id);
    if (!tx) throw new PaymeError('txNotFound');
    if (tx.state === 1) {
      await cancelTx(tx, Number.isFinite(params?.reason) ? params.reason : null, -1);
      return { transaction: tx.transaction, cancel_time: tx.cancel_time, state: tx.state };
    }
    if (tx.state === 2) {
      // Tarif allaqachon yoqilgan (raqamli xizmat ko'rsatilgan) — qaytarish faqat admin orqali.
      throw new PaymeError('cantCancel');
    }
    return { transaction: tx.transaction, cancel_time: tx.cancel_time, state: tx.state };
  },

  async CheckTransaction(params) {
    const tx = await getTx(params?.id);
    if (!tx) throw new PaymeError('txNotFound');
    return txView(tx);
  },

  async GetStatement(params, cfg) {
    const from = Number(params?.from);
    const to = Number(params?.to);
    if (!Number.isFinite(from) || !Number.isFinite(to)) throw new PaymeError('request');
    const ids = (await getRedis().zrange('tg:payme:txs', from, to, { byScore: true })) || [];
    const txs = [];
    for (const id of ids.slice(0, 1000)) {
      const tx = await getTx(String(id));
      if (!tx) continue;
      txs.push({
        id: tx.id,
        time: tx.time,
        amount: tx.amount,
        account: tx.account || { [cfg.accountField]: tx.orderId },
        ...txView(tx),
      });
    }
    return { transactions: txs };
  },
};

/** Payme so'rovini qayta ishlaydi — { result } yoki { error } qaytaradi (HTTP 200). */
export async function handlePaymeRequest({ authorization, bodyText }) {
  const cfg = billingConfig().payme;
  let rpc = null;
  try {
    rpc = JSON.parse(bodyText);
  } catch {
    return { error: PAYME_ERR.parse, id: null };
  }
  const id = rpc?.id ?? null;
  if (!paymeAuthorized(authorization, cfg.key)) return { error: PAYME_ERR.auth, id };
  if (!rpc || typeof rpc.method !== 'string') return { error: PAYME_ERR.request, id };
  if (!getRedis()) return { error: PAYME_ERR.system, id };
  const fn = PAYME_METHODS[rpc.method];
  if (!fn) return { error: PAYME_ERR.method, id };
  try {
    const result = await fn(rpc.params || {}, cfg);
    return { result, id };
  } catch (err) {
    if (err instanceof PaymeError) {
      const base = PAYME_ERR[err.kind] || PAYME_ERR.system;
      return { error: err.data ? { ...base, data: err.data } : base, id };
    }
    console.error('[payme] kutilmagan xato:', err);
    return { error: PAYME_ERR.system, id };
  }
}

// ============================================================
// CLICK SHOP API (Prepare / Complete)
// ============================================================
const CLICK_ERR = {
  0: 'Success',
  '-1': 'SIGN CHECK FAILED!',
  '-2': 'Incorrect parameter amount',
  '-3': 'Action not found',
  '-4': 'Already paid',
  '-5': 'User does not exist',
  '-6': 'Transaction does not exist',
  '-7': 'Failed to update user',
  '-8': 'Error in request from click',
  '-9': 'Transaction cancelled',
};

function md5(s) {
  return crypto.createHash('md5').update(s).digest('hex');
}

export function clickSign(p, secretKey, withPrepare) {
  return md5(
    `${p.click_trans_id}${p.service_id}${secretKey}${p.merchant_trans_id}${withPrepare ? p.merchant_prepare_id : ''}${p.amount}${p.action}${p.sign_time}`
  );
}

function clickReply(p, error, extra = {}) {
  return {
    click_trans_id: p.click_trans_id ? Number(p.click_trans_id) : null,
    merchant_trans_id: p.merchant_trans_id || null,
    error,
    error_note: CLICK_ERR[String(error)] || 'Error',
    ...extra,
  };
}

/** p — Click yuborgan maydonlar (string). stage: 'prepare' | 'complete'. */
export async function handleClickRequest(p, stage) {
  const cfg = billingConfig().click;
  const required = ['click_trans_id', 'service_id', 'merchant_trans_id', 'amount', 'action', 'sign_time', 'sign_string'];
  if (stage === 'complete') required.push('merchant_prepare_id');
  if (required.some((k) => p[k] == null || p[k] === '')) return clickReply(p, -8);
  if (!getRedis() || !cfg.enabled) return clickReply(p, -8);

  const expected = clickSign(p, cfg.secretKey, stage === 'complete');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(p.sign_string).toLowerCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return clickReply(p, -1);
  if (String(p.service_id) !== String(cfg.serviceId)) return clickReply(p, -8);
  if (String(p.action) !== (stage === 'prepare' ? '0' : '1')) return clickReply(p, -3);

  const order = await getOrder(String(p.merchant_trans_id));
  if (!order) return clickReply(p, -5);
  if (order.status === 'paid') return clickReply(p, -4);
  if (order.status === 'cancelled') return clickReply(p, -9);
  if (Math.abs(parseFloat(p.amount) - Number(order.amount)) > 0.01) return clickReply(p, -2);

  const redis = getRedis();
  if (stage === 'prepare') {
    const prepareId = await redis.incr('tg:click:seq');
    await redis.set(clickPrepKey(prepareId), JSON.stringify({ clickTransId: String(p.click_trans_id), orderId: order.id }), { ex: ORDER_TTL });
    await saveOrder({ ...order, provider: 'click', clickPrepareId: prepareId });
    return clickReply(p, 0, { merchant_prepare_id: prepareId });
  }

  const prep = parse(await redis.get(clickPrepKey(String(p.merchant_prepare_id))));
  if (!prep || prep.orderId !== order.id || prep.clickTransId !== String(p.click_trans_id)) return clickReply(p, -6);

  // Click to'lovni amalga oshira olmagan bo'lsa (error < 0) — buyurtma bekor.
  if (Number(p.error) < 0) {
    await saveOrder({ ...order, status: 'cancelled', cancelledAt: new Date().toISOString() });
    return clickReply(p, -9, { merchant_confirm_id: null });
  }
  try {
    await fulfillOrder(order, { provider: 'click', providerTxnId: String(p.click_trans_id) });
  } catch (err) {
    console.error('[click] tarifni yoqib bo\'lmadi:', err);
    return clickReply(p, -7);
  }
  return clickReply(p, 0, { merchant_confirm_id: Number(p.merchant_prepare_id) });
}
