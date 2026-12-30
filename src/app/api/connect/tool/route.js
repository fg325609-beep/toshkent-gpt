import { auth } from '@/auth';
import { codeAccess } from '../../_lib/code-access';
import { runConnectTool } from '../../_lib/connect';

// Kod bo'limidagi AI ulangan xizmatdan foydalanadi (Gmail, Calendar, Drive, Notion).
// Yuboradigan va o'zgartiradigan amallar uchun sahifa avval foydalanuvchidan "Ha" oladi.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ ok: false, error: 'Avval tizimga kiring.' }, { status: 401 });
  const access = await codeAccess(email);
  if (!access.allowed) return Response.json({ ok: false, error: 'Kod boʻlimi Pro, Max va Ultra tariflarida ochiq.' }, { status: 402 });
  const raw = await req.text().catch(() => '');
  if (raw.length > 300_000) return Response.json({ ok: false, error: 'Juda katta soʻrov' }, { status: 413 });
  let body = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  if (!body?.name) return Response.json({ ok: false, error: 'Notoʻgʻri soʻrov' }, { status: 400 });
  return Response.json(await runConnectTool({ email, name: String(body.name), args: body.args, confirmed: body.confirmed === true }));
}
