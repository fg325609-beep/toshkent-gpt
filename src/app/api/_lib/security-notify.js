import { getRedis } from './redis';
import { sendPushToUser } from './push';
import { sendTelegramText } from './telegram';
import { PUBLIC_SITE_URL } from '@/lib/site';

// ============================================================
// v3.1.0: Xavfsizlik xabarlari — akkauntga yangi kompyuter ulanganda
// egasiga darhol xabar beriladi (push + Telegram, bog'langan bo'lsa).
// "Siz emasmisiz?" — Sozlamalar → Kompyuterlar bo'limida bir tugma bilan uziladi.
// ============================================================

function tashkentTime(d = new Date()) {
  return d.toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Umumiy xavfsizlik xabari: push + (bog'langan bo'lsa) Telegram. */
export async function notifySecurity(email, { title, body, url = '/sozlamalar#kompyuterlar' }) {
  const jobs = [sendPushToUser(email, { title, body, url })];
  const redis = getRedis();
  if (redis) {
    const chatId = await redis.get(`tg:email-telegram:${String(email).toLowerCase()}`).catch(() => null);
    if (chatId) jobs.push(sendTelegramText(String(chatId), `🔐 ToshkentGPT: ${title}\n\n${body}\n\n${PUBLIC_SITE_URL}${url}`).catch(() => null));
  }
  await Promise.allSettled(jobs);
}

/** Email va parol bilan kirildi (brauzer yoki kompyuter ilovasi). */
export async function notifyPasswordSignIn(email, { where = 'Brauzer', ip = '' } = {}) {
  await notifySecurity(email, {
    title: 'Hisobingizga kirildi',
    body: `${where} · ${tashkentTime()}${ip ? ` · IP ${ip}` : ''} (email va parol bilan). Siz boʻlmasangiz — parolni almashtiring va Sozlamalar → «Hamma joydan chiqish».`,
  });
}

export async function notifyNewDevice(email, { platform = 'Kompyuter', ip = '' } = {}) {
  const when = tashkentTime();
  const url = `${PUBLIC_SITE_URL}/sozlamalar#kompyuterlar`;
  const text = `🔐 ToshkentGPT: akkauntingizga yangi kompyuter ulandi\n\n🖥 ${platform} · ${when}${ip ? `\n🌐 IP: ${ip}` : ''}\n\nBu siz boʻlsangiz — hammasi joyida. Siz boʻlmasangiz, darhol uzing:\n${url}`;
  const jobs = [sendPushToUser(email, { title: 'Yangi kompyuter ulandi', body: `${platform} · ${when}. Siz emasmisiz? Sozlamalar → Kompyuterlar`, url: '/sozlamalar#kompyuterlar' })];
  const redis = getRedis();
  if (redis) {
    const chatId = await redis.get(`tg:email-telegram:${String(email).toLowerCase()}`).catch(() => null);
    if (chatId) jobs.push(sendTelegramText(String(chatId), text).catch(() => null));
  }
  await Promise.allSettled(jobs);
}
