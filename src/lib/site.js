// ============================================================
// Rasmiy sayt manzili. Foydalanuvchiga ulashiladigan barcha havolalar
// (do'stni taklif qilish, Telegram bot xabarlari) shu domen bilan
// yasaladi — "toshkent-gpt.vercel.app" emas.
//
// toshkentgpt.uz → www.toshkentgpt.uz ga avtomatik yo'naltiriladi
// (manzil va ?ref=… kodi saqlanadi), Google bilan kirish ham shu domenda
// ishlaydi. Boshqa domen kerak bo'lsa: NEXT_PUBLIC_SITE_URL env.
// ============================================================
export const PUBLIC_SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://toshkentgpt.uz').replace(/\/+$/, '');

// Web Push (VAPID) "subject" faqat https: yoki mailto: bo'lishi shart — aks holda
// web-push kutubxonasi xato beradi. Shuning uchun http/localhost bo'lsa rasmiy domen.
export const VAPID_SUBJECT = PUBLIC_SITE_URL.startsWith('https://') ? PUBLIC_SITE_URL : 'https://toshkentgpt.uz';
