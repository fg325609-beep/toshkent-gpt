import { auth } from '@/auth';
import { listDevices, revokeDevice, revokeAllDevices, validDid } from '../../_lib/devices';
import { requestOrigin } from '../../_lib/desktop-link';

// ============================================================
// v3.1.0: Ulangan kompyuterlar.
//   GET    -> { devices: [{ did, platform, ip, linkedAt, lastSeen }] }
//   DELETE { did } yoki { all: true } -> kompyuterni (hammasini) uzish
// ============================================================
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const devices = await listDevices(email);
  return Response.json({ devices: devices.map((d) => ({ ...d, ip: d.ip ? d.ip.replace(/(\d+)\.(\d+)$/, '*.*') : '' })) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  // Boshqa saytdan yuborilgan so'rovlar qabul qilinmaydi.
  const origin = req.headers.get('origin');
  if (origin && origin !== requestOrigin(req)) return Response.json({ error: 'Ruxsat etilmagan.' }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body?.all === true) return Response.json({ ok: true, removed: await revokeAllDevices(email) });
  if (!validDid(body?.did)) return Response.json({ error: 'Notoʻgʻri soʻrov.' }, { status: 400 });
  const ok = await revokeDevice(email, body.did);
  return Response.json({ ok, removed: ok ? 1 : 0 });
}
