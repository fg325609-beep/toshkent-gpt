import { auth } from '@/auth';
import { signOutEverywhere } from '../../_lib/session-epoch';
import { revokeAllDevices } from '../../_lib/devices';
import { requestOrigin } from '../../_lib/desktop-link';

// ============================================================
// v3.1.0: "Hamma joydan chiqish" — barcha brauzer, telefon va kompyuter
// ilovalaridagi sessiyalar bekor qilinadi (shu qurilma ham). Keyin qayta kirish kerak.
// ============================================================
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const origin = req.headers.get('origin');
  if (!origin || origin !== requestOrigin(req)) return Response.json({ error: 'Ruxsat etilmagan.' }, { status: 403 });
  try {
    await signOutEverywhere(email);
    const devices = await revokeAllDevices(email);
    return Response.json({ ok: true, devices });
  } catch (err) {
    return Response.json({ error: String(err?.message || err).slice(0, 200) }, { status: 503 });
  }
}
