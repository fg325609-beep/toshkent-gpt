import { auth } from '@/auth';
import { getRedis } from '../_lib/redis';
import { getMemoryItems, mergeMemoryItems, MEMORY_MAX_ITEMS } from '../_lib/memory-store';
import { rateLimit, requestOrigin } from '../_lib/desktop-link';

// ============================================================
// v3.1.0: Xotira sinxronlash (kompyuter ilovasi <-> akkaunt).
//   GET  -> { items, updatedAt }             (o'chirilganlar "deleted" belgisi bilan)
//   POST { items: [...] } -> { items, updatedAt }   (birlashtiriladi: eng yangisi yutadi)
// Serverda shifrlangan holda saqlanadi (_lib/memory-store.js).
// ============================================================
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const data = await getMemoryItems(email);
  return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const origin = req.headers.get('origin');
  if (origin && origin !== requestOrigin(req)) return Response.json({ error: 'Ruxsat etilmagan.' }, { status: 403 });
  if (!(await rateLimit(getRedis(), `tg:mem:rl:${email}`, 60, 60))) return Response.json({ error: 'Juda koʻp soʻrov — biroz kuting.' }, { status: 429 });
  const raw = await req.text();
  if (raw.length > 800_000) return Response.json({ error: 'Juda katta.' }, { status: 413 });
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'Notoʻgʻri soʻrov.' }, { status: 400 });
  }
  const items = Array.isArray(body?.items) ? body.items.slice(0, MEMORY_MAX_ITEMS * 2) : null;
  if (!items) return Response.json({ error: 'Notoʻgʻri soʻrov.' }, { status: 400 });
  try {
    return Response.json(await mergeMemoryItems(email, items));
  } catch (err) {
    return Response.json({ error: String(err?.message || err).slice(0, 200) }, { status: 503 });
  }
}
