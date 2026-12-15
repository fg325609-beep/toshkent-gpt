// ============================================================
// Code rejimi va Kompyuter yordamchisi uchun umumiy kirish tekshiruvi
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
  const redis = getRedis();
  if (redis) {
    try {
      used = Number(await redis.get(usageKey(email))) || 0;
    } catch {}
  }
  return { enabled, computerEnabled, allowed, planId, mode: eff.mode, limit, used, stepLimit: agentStepLimitFor(planId) };
}
