import { getRedis } from './redis';
import { sendPushToUser } from './push';
import { sendTelegramText } from './telegram';
import { PLANS } from '../../plans';
import { PUBLIC_SITE_URL } from '@/lib/site';
import { daysLeft, uzClock, uzDay } from '@/lib/plan-date';

// ============================================================
// v3.6.0: tarif muddati haqida ikkita xabar — tugashidan bir kun oldin va tugagan kuni.
// Push (yoqilgan bo'lsa) va Telegram (hisob bog'langan bo'lsa). Har biri bir marta.
// Muddatning o'zi bu xabarlarga bog'liq emas: tarif aniq vaqtida user-plan.js da uziladi.
// ============================================================
const HOUR = 60 * 60 * 1000;
const sentKey = (email, kind, at) => `tg:plan-told:${kind}:${email}:${new Date(at).getTime()}`;

/** Hozir qaysi xabar kerak: { kind, title, body } yoki null. */
export function planNotice(state, now = Date.now()) {
  const plan = PLANS[state?.plan];
  if (!plan?.paid || !state.planExpiresAt) return null;
  const left = new Date(state.planExpiresAt).getTime() - now;
  if (!Number.isFinite(left)) return null;
  // Cron kuniga bir marta ishlaydi (bir soatgacha surilishi mumkin) — shuning uchun oynalar biroz kengroq.
  if (left > 0 && left <= 26 * HOUR) {
    const when = daysLeft(state.planExpiresAt, now) === 0 ? `bugun soat ${uzClock(state.planExpiresAt)} da` : `ertaga (${uzDay(state.planExpiresAt, now)}) soat ${uzClock(state.planExpiresAt)} da`;
    return { kind: 'soon', title: `${plan.name} tarifingiz tugayapti`, body: `${plan.name} tarifingizning muddati ${when} tugaydi. Uzilib qolmasligi uchun uzaytiring.` };
  }
  if (left <= 0 && left > -50 * HOUR) {
    return { kind: 'ended', title: `${plan.name} tarifingiz tugadi`, body: `${plan.name} tarifingizning muddati ${uzDay(state.planExpiresAt, now)} kuni tugadi. Hisobingiz bepul Lite tarifiga oʻtdi, suhbatlaringiz joyida.` };
  }
  return null;
}

/** Kerak bo'lsa xabar yuboradi. true — yuborildi. */
export async function tellPlan(email, state, now = Date.now()) {
  const n = planNotice(state, now);
  const redis = getRedis();
  if (!n || !redis) return false;
  const first = await redis.set(sentKey(email, n.kind, state.planExpiresAt), '1', { nx: true, ex: 7 * 24 * 60 * 60 });
  if (!first) return false;
  const url = `/tariflar?plan=${state.plan}`;
  const jobs = [sendPushToUser(email, { title: n.title, body: n.body, url })];
  const chatId = await redis.get(`tg:email-telegram:${String(email).toLowerCase()}`).catch(() => null);
  if (chatId) jobs.push(sendTelegramText(String(chatId), `⏳ ${n.body}\n\n${PUBLIC_SITE_URL}${url}`));
  await Promise.allSettled(jobs);
  return true;
}
