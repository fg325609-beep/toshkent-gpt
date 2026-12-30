// ============================================================
// Code bo'limi uchun umumiy kirish tekshiruvi (suhbat ham, video/o'yin yasash ham)
// (v3.0.0 da code/route.js dan ajratildi — ikkalasi ham ishlatadi).
// Faqat Pro, Max, Ultra — to'langan yoki bonus kunlar ("active").
// ============================================================
import { getRedis } from './redis';
import { getUserState, resolveEffectivePlan } from './user-plan';
import { getSettings } from './settings';
import { CODE_PLANS, codeLimitFor, agentStepLimitFor } from '@/lib/code-studio';

export const dayKey = () => new Date().toISOString().slice(0, 10);
export const usageKey = (email) => `tg:code:${email}:${dayKey()}`;
export const agentStepsKey = (email) => `tg:agentsteps:${email}:${dayKey()}`;
export const agentTaskKey = (email, taskId) => `tg:agenttask:${email}:${taskId}`;

/** v3.2.0: "Kod bo'limi nimalar qila oladi" tanishuvi — hisobga bir marta ko'rsatiladi. */
export const introKey = (email) => `tg:codeintro:${email}`;

/**
 * Vazifa ichidagi birinchi video/o'yin vazifaning o'ziga kiradi (limitdan qayta olinmaydi),
 * xatoni avtomatik tuzatish esa vazifa boshiga 2 martagacha bepul.
 * Qaytaradi: null (odatdagidek limitdan) yoki { refund } — bepul o'rin band qilindi.
 */
export async function takeTaskSlot(redis, email, taskId, isFix) {
  if (!redis || !/^[\w-]{8,64}$/.test(taskId || '')) return null;
  try {
    if (!Number(await redis.get(agentTaskKey(email, taskId)))) return null;
    const key = `tg:agentvis:${email}:${taskId}:${isFix ? 'fix' : 'new'}`;
    const n = await redis.incr(key);
    if (n === 1) await redis.expire(key, 24 * 60 * 60);
    if (n > (isFix ? 2 : 1)) {
      await redis.decr(key);
      return null;
    }
    return { refund: () => redis.decr(key).catch(() => {}) };
  } catch (err) {
    console.error('[code] vazifa oʻrni:', err?.message || err);
    return null;
  }
}

export async function codeAccess(email) {
  const settings = await getSettings().catch(() => null);
  const enabled = settings?.features?.code !== false;
  const computerEnabled = enabled && settings?.features?.computer !== false;
  const state = await getUserState(email);
  const eff = resolveEffectivePlan(state);
  const planId = eff.plan?.id || 'lite';
  const allowed = enabled && CODE_PLANS.includes(planId) && eff.mode === 'active';
  const limit = codeLimitFor(planId);
  let used = 0;
  let introSeen = false;
  const redis = getRedis();
  if (redis) {
    try {
      const [u, i] = await redis.mget(usageKey(email), introKey(email));
      used = Number(u) || 0;
      introSeen = Boolean(i);
    } catch {}
  }
  return { enabled, computerEnabled, allowed, planId, mode: eff.mode, limit, used, stepLimit: agentStepLimitFor(planId), introSeen };
}
