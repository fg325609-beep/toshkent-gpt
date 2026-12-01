import { auth } from '@/auth';
import { readGeneration, isValidGenId } from '../../_lib/generation-store';

// ============================================================
// GET /api/chat/resume?id=<genId> — aloqa uzilgandan keyin javobning
// hozirgi holatini qaytaradi (v2.5.0). Brauzer javob tugaguncha har
// ~1.5 soniyada so'raydi. Faqat javob egasi o'qiy oladi.
//   { status: 'streaming' | 'done' | 'error' | 'stopped' | 'unknown', text, ... }
// ============================================================
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ status: 'unknown', error: 'auth' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id');
  if (!isValidGenId(id)) return Response.json({ status: 'unknown' }, { status: 400 });

  const state = await readGeneration(id, email).catch(() => null);
  return Response.json(state || { status: 'unknown' }, { headers: { 'Cache-Control': 'no-store' } });
}
