import { auth } from '@/auth';
import { getRedis } from '../../../_lib/redis';
import { linkKey, parseLink, validLinkId, clientIp } from '../../../_lib/desktop-link';

// v3.0.0: tasdiqlash sahifasi uchun — kod, holat, qaysi tarmoqdan (faqat kirgan foydalanuvchiga).
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: 'Avval kiring.' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('l');
  if (!validLinkId(id)) return Response.json({ status: 'invalid' }, { status: 400 });
  const redis = getRedis();
  if (!redis) return Response.json({ error: 'Server sozlanmagan.' }, { status: 503 });
  const link = parseLink(await redis.get(linkKey(id)));
  if (!link) return Response.json({ status: 'expired' }, { headers: { 'cache-control': 'no-store' } });
  return Response.json(
    {
      status: link.status,
      code: link.status === 'pending' ? link.code : null,
      platform: link.platform,
      createdAt: link.createdAt,
      sameNetwork: link.ip === clientIp(req),
    },
    { headers: { 'cache-control': 'no-store' } }
  );
}
