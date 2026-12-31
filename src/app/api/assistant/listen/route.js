import { auth } from '@/auth';
import { codeAccess } from '../../_lib/code-access';
import { getSettings, isMaintenance } from '../../_lib/settings';
import { recordEvent } from '../../_lib/stats';
import { checkWav, LISTEN_DAILY, sanitizeContext, take, understand } from '../../_lib/assistant';

// Ovozli buyruqni tushunish: { audio: <WAV base64>, text, name, now, apps, reminders … } → { text, action, args, say }
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  if ((await isMaintenance()) || (await getSettings().catch(() => null))?.features?.assistant === false) return Response.json({ error: 'Yordamchi vaqtincha ishlamayapti.' }, { status: 503 });
  const access = await codeAccess(email);
  if (!access.allowed) return Response.json({ error: 'Pro tarifi kerak.' }, { status: 402 });
  const body = await req.json().catch(() => null);
  const audio = checkWav(body?.audio);
  const ctx = sanitizeContext(body || {});
  if (!audio && !ctx.text) return Response.json({ error: 'Ovoz kelmadi.' }, { status: 400 });
  if (!(await take('listen', email, LISTEN_DAILY[access.planId] || 200))) return Response.json({ error: 'Bugungi limit tugadi.', limit: true }, { status: 429 });
  const t0 = Date.now();
  try {
    const out = await understand({ audio, ctx, signal: req.signal });
    recordEvent({ channel: 'desktop', kind: 'ovoz', email, ok: true, ms: Date.now() - t0 });
    return Response.json(out);
  } catch (err) {
    console.error('[yordamchi]', String(err?.message || err).slice(0, 300));
    recordEvent({ channel: 'desktop', kind: 'ovoz', email, ok: false, ms: Date.now() - t0, error: String(err?.message || err).slice(0, 200) });
    return Response.json({ error: 'AI javob bermadi.' }, { status: 502 });
  }
}
