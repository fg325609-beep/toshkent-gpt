import { auth } from '@/auth';
import { codeAccess } from '../../_lib/code-access';
import { getSettings, isMaintenance } from '../../_lib/settings';
import { recordEvent } from '../../_lib/stats';
import { SAY_DAILY, speech, take } from '../../_lib/assistant';

// Yordamchining gapi: { text, voice: 'female'|'male', private, ahead } → { audio: <MP3 base64> } yoki { later: true }
// Xatoda why: 'limit' (foydalanuvchining kunlik limiti) | 'busy' (ovoz xizmati chegarasi) | 'server'.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  if ((await isMaintenance()) || (await getSettings().catch(() => null))?.features?.assistant === false) return Response.json({ error: 'Yordamchi vaqtincha ishlamayapti.' }, { status: 503 });
  const body = await req.json().catch(() => null);
  const text = String(body?.text || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 600) return Response.json({ error: 'Matn notoʻgʻri.' }, { status: 400 });
  const t0 = Date.now();
  const ahead = body.ahead === true;
  try {
    const out = await speech({
      text,
      voice: body.voice,
      hot: body.private !== true,
      ahead: ahead && body.private !== true,
      email,
      beforeMake: async () => {
        const a = await codeAccess(email);
        // Oldindan tayyorlash foydalanuvchining kunlik limitini yemaydi (o'z chegarasi bor).
        const ok = ahead || (await take('say', email, a.allowed ? SAY_DAILY[a.planId] || 300 : SAY_DAILY.lite));
        return ok && { planId: a.planId || 'lite' };
      },
    });
    if (out.later) return Response.json({ later: true });
    if (out.busy) return Response.json({ error: 'Ovoz xizmati band.', why: 'busy' }, { status: 503 });
    if (out.limit) return Response.json({ error: 'Bugungi ovoz limiti tugadi.', limit: true, why: 'limit' }, { status: 429 });
    if (!out.cached) recordEvent({ channel: 'desktop', kind: 'tts', email, ok: true, ms: Date.now() - t0 });
    return Response.json({ audio: out.audio });
  } catch (err) {
    console.error('[yordamchi ovozi]', String(err?.message || err).slice(0, 300));
    recordEvent({ channel: 'desktop', kind: 'tts', email, ok: false, ms: Date.now() - t0, error: String(err?.message || err).slice(0, 200) });
    return Response.json({ error: 'Ovoz tayyorlanmadi.', why: err?.quota ? 'busy' : 'server' }, { status: err?.quota ? 503 : 502 });
  }
}
