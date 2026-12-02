import { auth } from '@/auth';
import { requestStop, isValidGenId } from '../../_lib/generation-store';

// ============================================================
// POST /api/chat/stop — "To'xtatish" bosilganda fonda davom etayotgan
// javobni to'xtatadi (v2.5.0). navigator.sendBeacon matn sifatida yuborishi
// mumkin, shuning uchun JSON'ni qo'lda o'qiymiz.
// ============================================================
export async function POST(req) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ ok: false }, { status: 401 });

  let id = null;
  try {
    const raw = await req.text();
    id = JSON.parse(raw)?.id;
  } catch {}
  if (!isValidGenId(id)) return Response.json({ ok: false }, { status: 400 });

  await requestStop(id);
  return Response.json({ ok: true });
}
