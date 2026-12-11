import { auth } from '@/auth';
import { voiceStudioStatus, setVoicePref, VoiceError } from '../_lib/voice';

// "Ovoz studiyasi" holati va ovoz tanlovi.
//   GET   — tanlangan ovoz, klon ovoz, kreditlar, paket narxi, rozilik gaplari
//   PATCH { gender: 'female'|'male', voice?: 'Kore'|'Charon'|... } — standart ovozni saqlash
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const status = await voiceStudioStatus(email);
  return Response.json(status, { headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    const pref = await setVoicePref(email, { gender: body?.gender, voice: body?.voice });
    return Response.json({ ok: true, pref });
  } catch (err) {
    if (err instanceof VoiceError) return Response.json({ error: err.message, code: err.code }, { status: err.status });
    console.error('Ovoz tanlovini saqlashda xato:', err);
    return Response.json({ error: 'Saqlab boʻlmadi.' }, { status: 500 });
  }
}
