import { auth } from '@/auth';
import { createWebStarsLink, webStarsStatus, StarsError } from '../_lib/stars';

// ============================================================
// v2.6.0: saytdan Telegram Stars bilan to'lash.
//   POST { plan } | { product: 'voice' } → { url: t.me/<bot>?start=pay_<token>, token, stars }
//   GET  ?token=…                        → { status: 'waiting' | 'invoice' | 'paid' }
// ============================================================
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const key = body?.product === 'voice' ? 'voice' : String(body?.plan || '');
  try {
    const link = await createWebStarsLink({ email, name: session.user.name, key });
    return Response.json(link);
  } catch (err) {
    if (!(err instanceof StarsError)) console.error('[stars] havola xatosi:', err);
    return Response.json({ error: err instanceof StarsError ? err.message : 'Xatolik yuz berdi' }, { status: err?.status || 500 });
  }
}

export async function GET(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });
  const token = new URL(req.url).searchParams.get('token');
  const st = await webStarsStatus(token, email).catch(() => null);
  if (!st) return Response.json({ status: 'expired' }, { status: 404 });
  return Response.json(st, { headers: { 'Cache-Control': 'no-store' } });
}
