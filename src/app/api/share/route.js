import crypto from 'node:crypto';
import { auth } from '@/auth';
import { getRedis } from '../_lib/redis';
import { slimSession } from '../_lib/chat-store';
import { getSettings } from '../_lib/settings';

// ============================================================
// POST /api/share { session } — suhbatni ommaviy havola bilan ulashish
// (v2.5.0, ChatGPT/Claude'dagi "Share" kabi). Havola faqat o'qish uchun,
// 180 kun saqlanadi; base64 rasm/ovozlar kiritilmaydi. Kuniga 30 ta.
// Havolani ochgan odam ToshkentGPT'ga kirmasdan ham suhbatni ko'radi.
// ============================================================
const TTL_SECONDS = 60 * 60 * 24 * 180;

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });

  const settings = await getSettings().catch(() => null);
  if (settings?.features?.shareLinks === false) return Response.json({ error: "Ulashish hozircha o'chirilgan" }, { status: 403 });
  const redis = getRedis();
  if (!redis) return Response.json({ error: "Ulashish uchun server sozlanmagan (Redis yo'q)" }, { status: 501 });

  const body = await req.json().catch(() => null);
  const slim = slimSession(body?.session);
  const messages = (slim?.messages || []).filter((m) => m.id !== 'welcome' && (m.content || m.image?.url));
  if (!slim || !messages.some((m) => m.role === 'user')) {
    return Response.json({ error: "Ulashish uchun suhbatda kamida bitta savol-javob bo'lishi kerak" }, { status: 400 });
  }

  const dayKey = `tg:share:count:${email.toLowerCase()}:${new Date().toISOString().slice(0, 10)}`;
  const count = await redis.incr(dayKey).catch(() => 1);
  if (count === 1) redis.expire(dayKey, 60 * 60 * 26).catch(() => {});
  if (count > 30) return Response.json({ error: "Bugun juda ko'p ulashdingiz — ertaga urinib ko'ring" }, { status: 429 });

  const id = crypto.randomBytes(9).toString('base64url');
  const firstName = String(session.user.name || '').split(/\s+/)[0] || null;
  const record = {
    id,
    title: slim.title,
    author: firstName,
    createdAt: new Date().toISOString(),
    messages: messages.slice(-200).map(({ id: mid, role, content, time, sources, image }) => ({
      id: mid,
      role,
      content,
      time,
      sources,
      image: image?.url ? image : undefined,
    })),
  };
  await redis.set(`tg:share:${id}`, JSON.stringify(record), { ex: TTL_SECONDS });

  const origin = process.env.NEXTAUTH_URL || process.env.AUTH_URL || new URL(req.url).origin;
  return Response.json({ id, url: `${origin.replace(/\/+$/, '')}/ulashish/${id}` });
}
