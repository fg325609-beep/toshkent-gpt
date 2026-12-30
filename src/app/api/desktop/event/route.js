import { auth } from '@/auth';
import { recordEvent } from '../../_lib/stats';
import { rateLimit } from '../../_lib/desktop-link';
import { getRedis } from '../../_lib/redis';

// ============================================================
// v3.1.0: kompyuterda (lokal AI) bajarilgan ishni admin statistikasi uchun
// qayd qilish — FAQAT turi va natijasi (matn, kod, rasm serverga kelmaydi).
//   POST { kind: 'code'|'rasm', ok, model }
// ============================================================
const KINDS = new Set(['code', 'rasm']);

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ ok: false }, { status: 401 });
  if (!(await rateLimit(getRedis(), `tg:devent:rl:${email}`, 120, 3600))) return Response.json({ ok: false }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const kind = KINDS.has(body?.kind) ? body.kind : null;
  if (!kind) return Response.json({ ok: false }, { status: 400 });
  const model = `lokal:${String(body?.model || 'ai').replace(/[^\w.-]/g, '').slice(0, 30)}`;
  await recordEvent({ channel: 'desktop', kind, email, ok: body?.ok !== false, model });
  return Response.json({ ok: true });
}
