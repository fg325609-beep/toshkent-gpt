import { auth } from '@/auth';
import { getRedis } from '../../../_lib/redis';
import { linkKey, parseLink, validLinkId, clientIp, rateLimit, normCode, requestOrigin } from '../../../_lib/desktop-link';

// v3.0.0: foydalanuvchi brauzerda kompyuter ilovasiga kirishni tasdiqlaydi yoki rad etadi.
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval kiring.' }, { status: 401 });
  // Boshqa saytdan yuborilgan so'rovlarni qabul qilmaymiz.
  const origin = req.headers.get('origin');
  if (origin && origin !== requestOrigin(req)) return Response.json({ error: 'Ruxsat etilmagan.' }, { status: 403 });
  const redis = getRedis();
  if (!redis) return Response.json({ error: 'Server sozlanmagan.' }, { status: 503 });
  if (!(await rateLimit(redis, `tg:dlink:rl:confirm:${email}`, 15, 600))) {
    return Response.json({ error: 'Juda koʻp urinish — keyinroq qayta urinib koʻring.' }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const id = String(body?.linkId || '');
  if (!validLinkId(id)) return Response.json({ error: 'Havola notoʻgʻri.' }, { status: 400 });
  const link = parseLink(await redis.get(linkKey(id)));
  if (!link) return Response.json({ error: 'Havolaning vaqti tugagan. Ilovada qaytadan «Brauzer orqali kirish» ni bosing.', status: 'expired' }, { status: 410 });
  if (link.status !== 'pending') return Response.json({ error: 'Bu soʻrov allaqachon koʻrib chiqilgan.', status: link.status }, { status: 409 });

  if (body?.action === 'deny') {
    await redis.set(linkKey(id), JSON.stringify({ ...link, status: 'denied' }), { ex: 120 });
    return Response.json({ ok: true, status: 'denied' });
  }

  // Boshqa tarmoqdan tasdiqlanayotgan bo'lsa — kodni qo'lda kiritish shart.
  const sameNetwork = link.ip === clientIp(req);
  if (!sameNetwork && normCode(body?.code) !== normCode(link.code)) {
    return Response.json({ error: 'Kod mos kelmadi. Ilovada koʻrsatilgan kodni kiriting.', needCode: true }, { status: 400 });
  }
  await redis.set(
    linkKey(id),
    JSON.stringify({ ...link, status: 'approved', email, name: session.user.name || '', image: session.user.image || '', approvedAt: Date.now() }),
    { ex: 180 }
  );
  return Response.json({ ok: true, status: 'approved' });
}
