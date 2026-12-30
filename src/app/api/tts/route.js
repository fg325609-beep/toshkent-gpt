import { GoogleGenAI } from '@google/genai';
import { auth } from '@/auth';
import { speakAs, VoiceError } from '../_lib/voice';
import { friendlyAiError } from '../_lib/ai-generation';
import { recordEvent } from '../_lib/stats';
import { isMaintenance } from '../_lib/settings';

// ============================================================
// Matnni ovozga aylantirish (v2.6.0).
//   POST { text, voice?: 'female'|'male'|'clone'|'Kore'|..., expressive?: boolean }
//   -> { audio: <MP3 base64>, mimeType, voice, label, credits? }
// voice berilmasa — foydalanuvchining tanlagan ovozi (Ovoz studiyasi) ishlatiladi.
// 'clone' — o'z ovozi: 1 kredit (paketdan) ketadi.
// Chatdagi "tinglash" tugmasi expressive=false bilan chaqiradi (tezroq).
// v3.1.0: ayol/erkak ovozi — ElevenLabs (sozlangan bo'lsa; aks holda Gemini).
//   Javobga qo'shimcha: url (keshdagi MP3 havolasi, bo'lsa), engine, note.
// ============================================================
export const maxDuration = 120;

const API_KEY = process.env.GEMINI_API_KEY;

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) {
    return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  }
  if (!API_KEY) {
    return Response.json({ error: 'Server sozlanmagan.' }, { status: 500 });
  }
  if (await isMaintenance()) {
    return Response.json({ error: 'Texnik ishlar ketmoqda — birozdan keyin urinib koʻring.' }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const text = String(body?.text || '').trim();
  if (!text) {
    return Response.json({ error: 'Matn kiritilmadi.' }, { status: 400 });
  }
  if (text.length > 3000) {
    return Response.json({ error: 'Matn juda uzun (3000 belgidan oshmasin).' }, { status: 400 });
  }
  const voice = typeof body?.voice === 'string' ? body.voice : undefined;
  const expressive = body?.expressive !== false;

  const startedAt = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey: API_KEY });
    const out = await speakAs({ ai, email, text, voice, expressive, channel: 'web' });
    recordEvent({ channel: 'web', kind: 'tts', email, ok: true, ms: Date.now() - startedAt, model: out.engine === 'elevenlabs' ? out.model : out.voiceName });
    return Response.json({
      audio: out.mp3,
      url: out.url || null,
      mimeType: 'audio/mpeg',
      voice: out.voice,
      label: out.label,
      engine: out.engine || 'gemini',
      note: out.note || '',
      credits: out.credits ?? null,
    });
  } catch (err) {
    if (err instanceof VoiceError) return Response.json({ error: err.message, code: err.code }, { status: err.status });
    console.error('TTS xatosi:', err);
    recordEvent({ channel: 'web', kind: 'tts', email, ok: false, ms: Date.now() - startedAt, error: err?.message });
    return Response.json({ error: friendlyAiError(err) }, { status: 500 });
  }
}
