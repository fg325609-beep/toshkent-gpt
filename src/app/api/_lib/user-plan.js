
import { getRedis } from './redis';
import { PLANS, purchaseCheck } from '../../plans';
import { addMonths, dayOf, uzDay } from '@/lib/plan-date';
 
function todayKey() {
  // Server vaqti bo'yicha kunlik limit sanog'i (YYYY-MM-DD).
  return new Date().toISOString().slice(0, 10);
}
 
function defaultState() {
  return {
    plan: 'lite',
    planExpiresAt: null,
    usage: { date: todayKey(), count: 0, windowStart: null },
  };
}
 
// v2.5.0: tarif va foydalanish sanog'i ALOHIDA kalitlarda saqlanadi.
// Ilgari ikkalasi bitta JSON'da edi: uzun javob (endi 4-5 daqiqagacha) tugaganda
// chat so'rov boshida o'qigan ESKI holatni qayta yozardi — shu orada kelgan
// to'lov (Payme/Click), admin tasdig'i yoki referal bonusi o'chib ketardi.
// Endi sanoq faqat `tg:usage:*`ga, tarif faqat `tg:user:*`ga yoziladi.
function userKey(email) {
  return `tg:user:${email}`;
}

function usageKey(email) {
  return `tg:usage:${email}`;
}

// Sanoq faqat bugungi kun / bir necha soatlik oyna uchun kerak — 2 haftadan keyin o'chadi.
const USAGE_TTL_SEC = 14 * 24 * 60 * 60;

function parseJson(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function mergeState(planState, usage) {
  const base = defaultState();
  const { usage: legacyUsage, ...rest } = planState || {};
  return { ...base, ...rest, usage: { ...base.usage, ...(usage || legacyUsage || {}) } };
}

export async function getUserState(email) {
  const redis = getRedis();
  if (!redis || !email) return defaultState();
 
  // Redis noto'g'ri sozlangan (masalan xato token) yoki vaqtincha ulanmasa ham,
  // /api/chat butunlay 500 bilan qulab tushmasin — Lite holatiga tushib ishlashda davom etadi.
  try {
    const [rawPlan, rawUsage] = await redis.mget(userKey(email), usageKey(email));
    // Eski (v2.4 va undan oldingi) yozuvlarda sanoq tarif JSON'ining ichida — o'shani ham o'qiymiz.
    return mergeState(parseJson(rawPlan), parseJson(rawUsage));
  } catch (err) {
    console.error("Redis'dan foydalanuvchi holatini o'qishda xato:", err);
    return defaultState();
  }
}

/** Faqat foydalanish sanog'ini yozadi — tarif maydonlariga TEGMAYDI. */
export async function saveUsage(email, usage) {
  const redis = getRedis();
  if (!redis || !email || !usage) return;
  await redis.set(usageKey(email), JSON.stringify(usage), { ex: USAGE_TTL_SEC });
}

/**
 * Xabar sanog'ini +1 qiladi. Redis'dagi ENG SO'NGGI holatni qayta o'qib, faqat
 * sanoqni yozadi (so'rov boshidagi eski nusxa bilan ustidan yozmaydi).
 * Qaytaradi: yangilangan to'liq holat (javobdagi "qolgan xabarlar" uchun).
 */
export async function incrementUsage(email, cooldownHours) {
  const state = await getUserState(email);
  recordUsage(state, cooldownHours);
  await saveUsage(email, state.usage);
  return state;
}

/**
 * Tarif maydonlarini (plan, planExpiresAt, ...) yangilaydi — sanoqqa TEGMAYDI.
 * mutate(holat) → yangi maydonlar obyekti (yoki null — o'zgarishsiz qoldirish).
 */
async function updatePlanFields(email, mutate) {
  const redis = getRedis();
  if (!redis || !email) return defaultState();
  const current = (await redis.get(userKey(email)).then(parseJson)) || {};
  const state = mergeState(current, null);
  const patch = mutate(state);
  if (!patch) return state;
  // Eski yozuvdagi `usage` maydonini o'zgarishsiz qoldiramiz (yangi kalit bo'lmasa o'shandan o'qiladi).
  await redis.set(userKey(email), JSON.stringify({ ...current, ...patch }));
  return { ...state, ...patch };
}

/** Bepul sinovni boshlash (ruxsatini trialAvailable tekshiradi). Eski bonus kunlarning muddati olib tashlanadi. */
export async function setTrialPlan(email, planId) {
  return updatePlanFields(email, () => ({ plan: planId, planExpiresAt: null }));
}
 
// Foydalanuvchining HOZIRGI foydalanish oynasi holatini hisoblaydi.
//  - cooldownHours berilsa: "aylanma oyna" — limitga yetilgan payitdan aynan shuncha
//    soat o'tgach, hisob avtomatik nolga tushadi (masalan Pro bepul sinovi: 3 soatda 1 marta).
//  - berilmasa: kalendar kuni bo'yicha (har kuni yarim tunda nolga tushadi) — oddiy kunlik limit.
export function getUsageWindow(state, cooldownHours) {
  const now = Date.now();
 
  if (cooldownHours) {
    const windowMs = cooldownHours * 60 * 60 * 1000;
    const windowStart = state.usage?.windowStart ? new Date(state.usage.windowStart).getTime() : 0;
    const fresh = !windowStart || now - windowStart >= windowMs;
    const count = fresh ? 0 : state.usage?.count || 0;
    const unlockAt = fresh ? null : new Date(windowStart + windowMs).toISOString();
    return { count, unlockAt, fresh };
  }
 
  const sameDay = state.usage?.date === todayKey();
  const count = sameDay ? state.usage?.count || 0 : 0;
  return { count, unlockAt: null, fresh: !sameDay };
}
 
// Muvaffaqiyatli javobdan keyin sanoqni +1 qiladi — oyna turiga (kunlik/aylanma) mos ravishda.
export function recordUsage(state, cooldownHours) {
  if (cooldownHours) {
    const { fresh } = getUsageWindow(state, cooldownHours);
    const prevCount = fresh ? 0 : state.usage?.count || 0;
    state.usage = {
      ...state.usage,
      windowStart: fresh ? new Date().toISOString() : state.usage?.windowStart,
      count: prevCount + 1,
    };
    return state;
  }
 
  const sameDay = state.usage?.date === todayKey();
  state.usage = {
    ...state.usage,
    date: todayKey(),
    count: (sameDay ? state.usage?.count || 0 : 0) + 1,
  };
  return state;
}
 
// Foydalanuvchining hozirgi holatiga qarab, unga QAYSI tarif AMALDA ekanini va qanday
// rejimda (active / trial / downgraded) ekanini aniqlaydi.
//  - lite: doim faol (bepul, kunlik limit bilan)
//  - pro/max/promax: agar to'lov muddati (planExpiresAt) o'tmagan bo'lsa -> "active" (to'liq kunlik limit)
//  - muddati tugagan bo'lsa (v3.6.0) -> o'sha zahoti bepul Lite, "expired" belgisi bilan; bepul sinovga ham tushmaydi
//  - pro (to'lovsiz, plan.trial bor): trial.limit gacha -> "trial" rejimida faol (cooldown oynasi bilan)
//  - aks holda -> Lite'ga tushadi, "downgraded" belgisi va qachon ochilishi (unlockAt) bilan
export function resolveEffectivePlan(state) {
  const now = Date.now();
  const hasActiveSub = state.planExpiresAt && new Date(state.planExpiresAt).getTime() > now;
 
  if (state.plan === 'lite' || !PLANS[state.plan]) {
    return { plan: PLANS.lite, mode: 'active' };
  }
 
  if (hasActiveSub) {
    return { plan: PLANS[state.plan], mode: 'active' };
  }
 
  const plan = PLANS[state.plan];

  // v3.6.0: 1 oy (yoki bonus kunlar) tugadi. Ilgari Pro bepul sinovga (3 soatda 10 ta — to'langanidan ham ko'p),
  // Max va Ultra esa umuman yozib bo'lmaydigan holatga tushib qolardi. Endi hammasi bir xil: bepul Lite.
  if (state.planExpiresAt) {
    return { plan: PLANS.lite, mode: 'active', expired: { id: plan.id, name: plan.name, at: state.planExpiresAt } };
  }
 
  if (plan?.trial) {
    const win = getUsageWindow(state, plan.trial.cooldownHours);
    if (win.count < plan.trial.limit) {
      return { plan, mode: 'trial' };
    }
    return { plan: PLANS.lite, mode: 'downgraded', wantedPlan: plan, unlockAt: win.unlockAt };
  }
 
  return { plan: PLANS.lite, mode: 'downgraded', wantedPlan: plan, unlockAt: null };
}
 
/** Hozir FAOL pullik tarif: { id, expiresAt } (yo'q bo'lsa id: 'lite'). */
export function activePaidPlan(state) {
  const active = state?.plan && PLANS[state.plan]?.paid && state.planExpiresAt && new Date(state.planExpiresAt).getTime() > Date.now();
  return active ? { id: state.plan, expiresAt: state.planExpiresAt } : { id: 'lite', expiresAt: null };
}

/** Bepul sinovni boshlasa bo'ladimi: tarif sotib olib, muddati tugagan odamga qayta sinov berilmaydi. */
export function trialAvailable(state) {
  if (activePaidPlan(state).id !== 'lite') return false;
  return !state?.planExpiresAt || state.planSource === 'bonus';
}

/** Muddat tugagani haqida bitta gap (limit xabarlari oldiga qo'yiladi) yoki bo'sh satr. */
export function expiredNote(effective) {
  const e = effective?.expired;
  return e ? `${e.name} tarifingizning muddati ${uzDay(e.at)} kuni tugadi, hozir bepul Lite tarifidasiz. ` : '';
}

/** v3.0.0: to'lovdan OLDIN tekshirish — pastroq tarifni yuqorisi faol turganda sotib bo'lmaydi. */
export function purchaseBlockReason(state, planId) {
  const r = purchaseCheck(activePaidPlan(state), planId);
  return r.action === 'blocked' ? r.reason : null;
}

/**
 * v3.0.0: to'lov tasdiqlanganda tarifni yoqish.
 *  - xuddi shu tarif → muddat ustiga qo'shiladi (uzaytirish);
 *  - yuqoriroq tarif → ESKI TARIF O'CHADI, yangisi bugundan boshlab beriladi;
 *  - pastroq tarif (yuqorisi faol) — odatda to'lovdan oldin to'sib qo'yiladi; baribir kelsa
 *    (masalan, karta orqali oldinroq to'langan bo'lsa) pul kuymasin: joriy yuqori tarifga
 *    narxiga mos kunlar qo'shiladi.
 * Natija: { action, plan, planExpiresAt, replaced?, creditedDays? }
 */
export function planPurchaseEffect(state, planId, months = 1, now = new Date()) {
  const cur = activePaidPlan(state).id;
  const check = purchaseCheck(activePaidPlan(state), planId);
  if (check.action === 'renew') {
    // Har oy bir xil sana: 31-yanvarda olgan odamniki 28-fevral, keyin yana 31-mart.
    const day = state.planDay || dayOf(state.planExpiresAt);
    return { action: 'renew', plan: planId, planExpiresAt: addMonths(state.planExpiresAt, months, day), planDay: day };
  }
  if (check.action === 'blocked' && cur !== 'lite') {
    const days = Math.max(1, Math.round((30 * months * PLANS[planId].priceAmount) / PLANS[cur].priceAmount));
    const base = new Date(state.planExpiresAt);
    base.setDate(base.getDate() + days);
    return { action: 'credit', plan: cur, planExpiresAt: base.toISOString(), creditedDays: days, paidFor: planId };
  }
  return { action: check.action === 'upgrade' ? 'upgrade' : 'new', plan: planId, planExpiresAt: addMonths(now, months), planDay: dayOf(now), replaced: check.action === 'upgrade' ? cur : undefined };
}

export async function setUserPlan(email, planId, months = 1) {
  let effect = null;
  await updatePlanFields(email, (state) => {
    effect = planPurchaseEffect(state, planId, months);
    return { plan: effect.plan, planExpiresAt: effect.planExpiresAt, planDay: effect.planDay || null, planSource: 'paid' };
  });
  return effect;
}
 
// v2.6.0: Telegram Stars to'lovi qaytarilganda — berilgan oy(lar)ni qaytarib oladi.
// Tarif boshqasiga o'zgargan bo'lsa tegmaydi; muddat tugab qolsa — Lite.
export async function revokePlanMonths(email, planId, months = 1) {
  return updatePlanFields(email, (state) => {
    if (state.plan !== planId || !state.planExpiresAt) return null;
    const end = addMonths(state.planExpiresAt, -months, state.planDay);
    if (new Date(end).getTime() <= Date.now()) return { plan: 'lite', planExpiresAt: null };
    return { planExpiresAt: end };
  });
}

// Referral kabi qisqa muddatli sovg'alar uchun — OYLAB emas, KUNLAB tarif beradi.
// Agar foydalanuvchida allaqachon YUQORIROQ (yoki bir xil) pullik tarif faol bo'lsa,
// uni pastga tushirmaymiz — faqat Lite'da bo'lsa yoki xuddi shu tarifda bo'lsa yangilanadi.
export async function grantBonusDays(email, planId, days) {
  return updatePlanFields(email, (state) => {
    const now = new Date();
    const active = state.planExpiresAt && new Date(state.planExpiresAt).getTime() > now.getTime();
    // Lite'da, xuddi shu tarifda yoki pullik tarif muddati tugagan bo'lsa beriladi —
    // faol yuqoriroq pullik tarifni hech qachon pastga tushirmaymiz.
    const shouldUpgrade = state.plan === 'lite' || state.plan === planId || !active;
    if (!shouldUpgrade) return null;
    const base = active ? new Date(state.planExpiresAt) : now;
    base.setDate(base.getDate() + days);
    // Hech qachon to'lamagan bo'lsa — bonus tugagach bepul sinovni yana boshlashi mumkin.
    const everPaid = state.planExpiresAt && state.planSource !== 'bonus';
    return { plan: planId, planExpiresAt: base.toISOString(), planDay: null, planSource: everPaid ? 'paid' : 'bonus' };
  });
}
 