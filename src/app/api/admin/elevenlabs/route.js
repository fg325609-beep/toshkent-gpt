import { auth } from '@/auth';
import { isAdminEmail } from '../../_lib/admin';
import { getSettings, DEFAULT_SETTINGS } from '../../_lib/settings';
import {
  EL_MODELS,
  EL_VOICES,
  isElevenConfigured,
  elevenEnabled,
  elevenModel,
  elevenPricePer1k,
  elevenCatalog,
  elevenDefaultVoice,
  elevenStats,
  elevenAccount,
  elevenAccountVoices,
  elevenLibraryVoices,
  elevenSpeech,
  setElevenUserLimit,
  clearElevenBlock,
  clearElevenVoiceMarks,
  clearElevenErrors,
  adminErrorText,
  ElevenError,
} from '../../_lib/elevenlabs';

// ============================================================
// Admin: ElevenLabs ovoz dvigateli (v3.1.0).
//   GET  -> holat, hisob (tarif, belgilar), statistika, ovozlar, sozlamalar
//   POST { action }:
//     'unblock'                 — to'xtatilgan ElevenLabs'ni qayta yoqish
//     'test' { voiceId, text? } — ovozni sinash (MP3 base64; limitga kirmaydi)
//     'library' { gender?, search? } — ovoz kutubxonasidan o'zbekcha ovozlar
//     'account-voices'          — hisobdagi (My Voices) ovozlar
//     'user-limit' { email, limit|null } — foydalanuvchiga alohida kunlik limit
//     'clear-errors'
// Sozlamalarning o'zi /api/admin/settings orqali ({ elevenlabs: {...} }) saqlanadi.
// API kalit HECH QACHON qaytarilmaydi.
// ============================================================
export const maxDuration = 60;

async function guard() {
  const session = await auth();
  const email = session?.user?.email;
  return (await isAdminEmail(email)) ? email : null;
}

function fail(err, status = 500) {
  const message = err instanceof ElevenError ? adminErrorText(err) : String(err?.message || err || 'Xatolik').slice(0, 300);
  return Response.json({ error: message }, { status });
}

export async function GET() {
  const admin = await guard();
  if (!admin) return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const settings = await getSettings();
  const [stats, account] = await Promise.all([elevenStats(settings).catch(() => null), elevenAccount().catch(() => null)]);
  const hidden = new Set(settings.elevenlabs?.hidden || []);
  return Response.json(
    {
      configured: isElevenConfigured(),
      enabled: elevenEnabled(settings),
      envVoice: Boolean(String(process.env.ELEVENLABS_VOICE_ID || '').trim()),
      model: elevenModel(settings),
      models: EL_MODELS,
      price: elevenPricePer1k(settings),
      settings: settings.elevenlabs,
      defaults: DEFAULT_SETTINGS.elevenlabs,
      catalog: elevenCatalog(settings),
      builtin: EL_VOICES.map((v) => ({ ...v, hidden: hidden.has(v.id) })),
      current: { female: elevenDefaultVoice('female', settings), male: elevenDefaultVoice('male', settings) },
      stats,
      account,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req) {
  const admin = await guard();
  if (!admin) return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || '');
  try {
    if (action === 'unblock') {
      const settings = await getSettings();
      await clearElevenBlock();
      await clearElevenVoiceMarks(elevenCatalog(settings).map((v) => v.id));
      return Response.json({ ok: true, account: await elevenAccount({ fresh: true }).catch(() => null) });
    }
    if (action === 'test') {
      if (!isElevenConfigured()) return Response.json({ error: "ELEVENLABS_API_KEY sozlanmagan — Vercel → Environment Variables'ga qo'shing." }, { status: 400 });
      const settings = await getSettings();
      const voiceId = String(body.voiceId || '');
      const text = String(body.text || "Assalomu alaykum! Men ToshkentGPT ovoziman. Bugun sizga qanday yordam bera olaman?").trim().slice(0, 300);
      const out = await elevenSpeech({ text, voiceId, expressive: false, lang: 'uz', settings, email: admin, skipQuota: true, channel: 'admin' });
      return Response.json({ ok: true, audio: out.mp3, cached: out.cached, chars: out.chars, model: out.model });
    }
    if (action === 'library') {
      const voices = await elevenLibraryVoices({ gender: body.gender, search: body.search, language: body.language === '' ? '' : 'uz' });
      return Response.json({ ok: true, voices });
    }
    if (action === 'account-voices') {
      return Response.json({ ok: true, voices: await elevenAccountVoices() });
    }
    if (action === 'user-limit') {
      const limit = await setElevenUserLimit(body.email, body.limit);
      return Response.json({ ok: true, limit });
    }
    if (action === 'clear-errors') {
      await clearElevenErrors();
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Nomaʼlum amal" }, { status: 400 });
  } catch (err) {
    if (!(err instanceof ElevenError)) console.error('Admin ElevenLabs xatosi:', err);
    return fail(err, err instanceof ElevenError ? 502 : 400);
  }
}
