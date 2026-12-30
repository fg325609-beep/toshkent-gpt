import { auth } from '@/auth';
import { getRedis } from '../../_lib/redis';
import { codeAccess } from '../../_lib/code-access';
import { recordEvent } from '../../_lib/stats';
import { readWeb, webSearch } from '../../_lib/web-tools';

// Kod bo'limidagi AI uchun internet: { op: 'search', query } yoki { op: 'read', url }.
export const maxDuration = 120;
export const dynamic = 'force-dynamic';

const DAILY = { pro: 60, max: 150, promax: 400 };

export async function POST(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ ok: false, error: 'Avval tizimga kiring.' }, { status: 401 });
  const access = await codeAccess(email);
  if (!access.allowed) return Response.json({ ok: false, error: 'Kod boʻlimi Pro, Max va Ultra tariflarida ochiq.' }, { status: 402 });
  const body = await req.json().catch(() => null);
  const redis = getRedis();
  if (redis) {
    const k = `tg:codeweb:${email}:${new Date().toISOString().slice(0, 10)}`;
    const n = await redis.incr(k).catch(() => 0);
    if (n === 1) await redis.expire(k, 2 * 24 * 60 * 60).catch(() => {});
    if (n > (DAILY[access.planId] || 60)) return Response.json({ ok: false, limit: true, error: 'Bugun internetdan qidirish limiti tugadi' });
  }
  const t0 = Date.now();
  try {
    const result = body?.op === 'read' ? await readWeb(body.url, { signal: req.signal }) : await webSearch(body?.query, { signal: req.signal });
    recordEvent({ channel: 'web', kind: 'qidir', email, ok: true, ms: Date.now() - t0 });
    return Response.json({ ok: true, result });
  } catch (err) {
    const msg = String(err?.message || err);
    return Response.json({ ok: false, error: /timeout|aborted/i.test(msg) ? 'Sayt vaqtida javob bermadi' : /^(Bu|Sayt|Faqat|Manzil|Bunday|Nimani|Internetdan)/.test(msg) ? msg : 'Internetdan oʻqib boʻlmadi' });
  }
}
