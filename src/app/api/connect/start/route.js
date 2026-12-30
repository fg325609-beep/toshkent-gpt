import { auth } from '@/auth';
import { beginConnect } from '../../_lib/connect';

// Xizmat ruxsat sahifasiga olib boradi (faqat /xizmatlar sahifasidagi tugmadan, POST).
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  const { service } = await req.json().catch(() => ({}));
  try {
    return Response.json({ url: await beginConnect({ email, service: String(service || ''), req }) });
  } catch (err) {
    console.error('[connect] boshlash:', err?.message || err);
    return Response.json({ error: err?.message && err.name === 'Error' ? err.message : 'Hozircha ulab boʻlmadi, birozdan keyin urinib koʻring.' }, { status: 400 });
  }
}
