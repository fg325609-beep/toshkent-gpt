import { auth } from '@/auth';
import { connectRedirectUri, finishConnect } from '../../_lib/connect';
import { ConnectError } from '../../_lib/connect/google';

// Google yoki Notion ruxsatdan keyin shu yerga qaytaradi → natija /xizmatlar sahifasida ko'rinadi.
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const u = new URL(req.url);
  const back = new URL('/xizmatlar', connectRedirectUri(req));
  const done = (p) => {
    for (const [k, v] of Object.entries(p)) back.searchParams.set(k, v);
    return new Response(null, { status: 303, headers: { location: back.toString(), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  };
  const email = (await auth())?.user?.email;
  if (!email) return done({ xato: 'Avval hisobingizga kiring, keyin qayta ulang.' });
  const err = u.searchParams.get('error');
  if (err) return done({ xato: err === 'access_denied' ? 'Ruxsat bermadingiz, hech narsa ulanmadi.' : 'Ulab boʻlmadi, qayta urinib koʻring.' });
  try {
    const r = await finishConnect({ email, state: u.searchParams.get('state') || '', code: u.searchParams.get('code') || '' });
    return done({ tayyor: r.service });
  } catch (e) {
    console.error('[connect] yakunlash:', e?.message || e);
    return done({ xato: e instanceof ConnectError ? e.message.slice(0, 200) : 'Ulab boʻlmadi, qayta urinib koʻring.' });
  }
}
