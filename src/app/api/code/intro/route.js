import { auth } from '@/auth';
import { getRedis } from '../../_lib/redis';
import { introKey } from '../../_lib/code-access';

// v3.2.0: Kod bo'limi tanishuvi ko'rildi — boshqa o'zi chiqmaydi (hisob bo'yicha:
// brauzerda ko'rgan bo'lsa, kompyuter ilovasida ham qayta chiqmaydi).
export async function POST() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ ok: false }, { status: 401 });
  try {
    await getRedis()?.set(introKey(email), Date.now());
  } catch (err) {
    console.error('[code] tanishuv belgisi:', err?.message || err);
    return Response.json({ ok: false }, { status: 500 });
  }
  return Response.json({ ok: true });
}
