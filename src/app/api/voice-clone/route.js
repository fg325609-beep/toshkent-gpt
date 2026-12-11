import { auth } from '@/auth';
import { createClone, deleteClone, VoiceError } from '../_lib/voice';
import { friendlyAiError } from '../_lib/ai-generation';
import { recordEvent } from '../_lib/stats';

// Klon ovoz (v2.6.0, pullik):
//   POST   { source: <base64 WAV 10–30 s>, consent: <base64 WAV>, consentLang: 'ru-RU'|'tr-TR'|'en-US' }
//          -> { clone, preview (MP3 base64) }
//   DELETE -> ovoz modeli Google'dan ham o'chiriladi
export const maxDuration = 120;

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body) return Response.json({ error: 'Yozuvlar kelmadi — qayta urinib koʻring.' }, { status: 400 });
  const startedAt = Date.now();
  try {
    const out = await createClone(email, { source: body.source, consent: body.consent, consentLang: body.consentLang });
    recordEvent({ channel: 'web', kind: 'klon', email, ok: true, ms: Date.now() - startedAt });
    return Response.json({ ok: true, ...out });
  } catch (err) {
    if (err instanceof VoiceError) {
      recordEvent({ channel: 'web', kind: 'klon', email, ok: false, ms: Date.now() - startedAt, error: err.code });
      return Response.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error('Klon ovoz xatosi:', err);
    recordEvent({ channel: 'web', kind: 'klon', email, ok: false, ms: Date.now() - startedAt, error: err?.message });
    return Response.json({ error: friendlyAiError(err) }, { status: 500 });
  }
}

export async function DELETE() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  try {
    const removed = await deleteClone(email);
    return Response.json({ ok: true, removed });
  } catch (err) {
    if (err instanceof VoiceError) return Response.json({ error: err.message, code: err.code }, { status: err.status });
    console.error("Klon ovozni o'chirishda xato:", err);
    return Response.json({ error: "O'chirib bo'lmadi — keyinroq urinib ko'ring." }, { status: 500 });
  }
}
