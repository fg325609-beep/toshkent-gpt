import crypto from 'node:crypto';
import { NextResponse, after } from 'next/server';
import { getRedis } from '../../../_lib/redis';
import { linkKey, parseLink, validLinkId, sha256, clientIp, rateLimit, mintSessionCookie } from '../../../_lib/desktop-link';
import { registerDevice } from '../../../_lib/devices';
import { notifyNewDevice } from '../../../_lib/security-notify';

// v3.0.0: kompyuter ilovasi tasdiqni kutadi. Tasdiqlansa — bir martalik sessiya cookie'si.
export const dynamic = 'force-dynamic';

const json = (data, status = 200) => NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(req) {
  const redis = getRedis();
  if (!redis) return json({ error: 'Server sozlanmagan.' }, 503);
  if (!(await rateLimit(redis, `tg:dlink:rl:poll:${clientIp(req)}`, 900, 600))) return json({ error: 'Juda koʻp soʻrov.' }, 429);
  const body = await req.json().catch(() => ({}));
  const id = String(body?.linkId || '');
  const secret = String(body?.pollSecret || '');
  if (!validLinkId(id) || secret.length < 20) return json({ error: 'Notoʻgʻri soʻrov.' }, 400);
  const link = parseLink(await redis.get(linkKey(id)));
  if (!link) return json({ status: 'expired' });
  const a = Buffer.from(sha256(secret));
  const b = Buffer.from(String(link.pollHash || ''));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json({ error: 'Ruxsat yoʻq.' }, 403);
  if (link.status === 'pending') return json({ status: 'pending' });
  await redis.del(linkKey(id));
  if (link.status !== 'approved' || !link.email) return json({ status: 'denied' });
  let cookie;
  try {
    // v3.1.0: har bir kompyuter alohida qurilma sifatida ro'yxatga olinadi (keyin uzish mumkin).
    const did = await registerDevice(link.email, { platform: link.platform, ip: clientIp(req) });
    cookie = await mintSessionCookie(req, { ...link, did });
    const ip = clientIp(req);
    after(() => notifyNewDevice(link.email, { platform: link.platform, ip }).catch(() => {}));
  } catch (err) {
    console.error('[desktop-link] sessiya:', err?.message || err);
    return json({ error: 'Server sozlamasida xato. Email va parol bilan kiring.' }, 503);
  }
  const res = json({ status: 'approved', email: link.email });
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
}
