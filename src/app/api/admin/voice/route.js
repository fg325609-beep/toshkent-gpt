import { auth } from '@/auth';
import { isAdminEmail } from '../../_lib/admin';
import { voiceAdminStats, clearVoiceBlock } from '../../_lib/voice';

// Admin: ovoz klonlash holati.
//   GET  -> { clones, capacity, blocked }
//   POST { action: 'unblock' } -> to'xtatilgan klonlashni qayta yoqish (billing yoqilgandan keyin)
async function guard() {
  const session = await auth();
  return isAdminEmail(session?.user?.email);
}

export async function GET() {
  if (!(await guard())) return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  return Response.json(await voiceAdminStats(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req) {
  if (!(await guard())) return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body?.action === 'unblock') {
    await clearVoiceBlock();
    return Response.json({ ok: true, ...(await voiceAdminStats()) });
  }
  return Response.json({ error: "Noma'lum amal" }, { status: 400 });
}
