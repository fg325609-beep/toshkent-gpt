import { getRedis } from './redis';
import { VAPID_SUBJECT } from '@/lib/site';
 
// ============================================================
// Push-bildirishnoma obunalarini saqlash. Har bir foydalanuvchi (email
// bo'yicha) bir nechta qurilmadan obuna bo'lishi mumkin (masalan telefon
// va kompyuter) — shuning uchun ro'yxat (SET) sifatida saqlanadi.
// ============================================================
 
const subsKey = (email) => `tg:push-subs:${email}`;
const ALL_EMAILS_KEY = 'tg:push-subscribed-emails';
 
export async function saveSubscription(email, subscription) {
  const redis = getRedis();
  if (!redis || !email || !subscription) return;
  await redis.sadd(subsKey(email), JSON.stringify(subscription));
  await redis.sadd(ALL_EMAILS_KEY, email);
}
 
export async function removeSubscription(email, endpoint) {
  const redis = getRedis();
  if (!redis || !email) return;
  const subs = (await redis.smembers(subsKey(email))) || [];
  for (const raw of subs) {
    const sub = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (sub.endpoint === endpoint) {
      await redis.srem(subsKey(email), raw);
    }
  }
}
 
export async function getUserSubscriptions(email) {
  const redis = getRedis();
  if (!redis || !email) return [];
  const subs = (await redis.smembers(subsKey(email))) || [];
  return subs.map((raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw));
}
 
/** Admin'dan hammaga e'lon yuborish uchun — barcha obuna bo'lgan email'larni qaytaradi. */
export async function getAllSubscribedEmails() {
  const redis = getRedis();
  if (!redis) return [];
  return (await redis.smembers(ALL_EMAILS_KEY)) || [];
}
 
// ============================================================
// Bildirishnomalar TARIXI — push xabari OS darajasida yuborilgach yo'qolib
// ketadi (foydalanuvchi ko'rmasligi ham mumkin). Shu sabab har bir e'lon
// alohida ro'yxatda ham saqlanadi — "Bildirishnomalar" sahifasida hamma
// buni istalgan vaqt qayta ko'ra oladi.
// ============================================================
const HISTORY_KEY = 'tg:notifications:history';
const MAX_HISTORY = 100;
 
export async function saveNotificationHistory(title, message) {
  const redis = getRedis();
  if (!redis) return;
  const entry = JSON.stringify({ title, message, createdAt: new Date().toISOString() });
  await redis.lpush(HISTORY_KEY, entry);
  await redis.ltrim(HISTORY_KEY, 0, MAX_HISTORY - 1);
}
 
export async function getNotificationHistory(limit = 30) {
  const redis = getRedis();
  if (!redis) return [];
  const raw = (await redis.lrange(HISTORY_KEY, 0, limit - 1)) || [];
  return raw.map((r) => (typeof r === 'string' ? JSON.parse(r) : r));
}
 

/**
 * v2.6.0: bitta foydalanuvchiga push (masalan "to'lov tasdiqlandi").
 * VAPID sozlanmagan yoki obuna yo'q bo'lsa — jim o'tadi.
 */
export async function sendPushToUser(email, { title = 'ToshkentGPT', body, url = '/' } = {}) {
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublic || !vapidPrivate || !email || !body) return 0;
  let sent = 0;
  try {
    const { default: webpush } = await import('web-push');
    webpush.setVapidDetails(VAPID_SUBJECT, vapidPublic, vapidPrivate);
    const subs = await getUserSubscriptions(email);
    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub, JSON.stringify({ title, body, url }));
        sent++;
      } catch (err) {
        if (err?.statusCode === 410 || err?.statusCode === 404) await removeSubscription(email, sub.endpoint).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[push] yuborilmadi:', err?.message || err);
  }
  return sent;
}

