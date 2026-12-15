import { getRedis } from '../../../_lib/redis';
import { LINK_TTL, linkKey, newLink, sha256, clientIp, rateLimit, platformFromUa, requestOrigin } from '../../../_lib/desktop-link';

// v3.0.0: kompyuter ilovasi brauzer orqali kirishni boshlaydi (batafsil: _lib/desktop-link.js).
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const redis = getRedis();
  if (!redis) return Response.json({ error: 'Server sozlanmagan (Redis). Email va parol bilan kiring.' }, { status: 503 });
  const ip = clientIp(req);
  if (!(await rateLimit(redis, `tg:dlink:rl:start:${ip}`, 12, 600))) {
    return Response.json({ error: 'Juda koʻp urinish — 10 daqiqadan keyin qayta urinib koʻring.' }, { status: 429 });
  }
  const { linkId, pollSecret, code } = newLink();
  const record = {
    pollHash: sha256(pollSecret),
    code,
    status: 'pending',
    ip,
    platform: platformFromUa(req.headers.get('user-agent')),
    createdAt: Date.now(),
  };
  await redis.set(linkKey(linkId), JSON.stringify(record), { ex: LINK_TTL });
  const origin = requestOrigin(req);
  return Response.json(
    { linkId, pollSecret, code, url: `${origin}/desktop/ulash?l=${encodeURIComponent(linkId)}`, expiresIn: LINK_TTL },
    { headers: { 'cache-control': 'no-store' } }
  );
}
