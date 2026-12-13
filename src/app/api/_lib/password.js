import crypto from 'crypto';

// ============================================================
// Parolni xavfsiz saqlash — Node.js'ning o'rnatilgan `crypto.scrypt`
// funksiyasidan foydalanamiz (qo'shimcha npm paket shart emas, Vercel'ning
// serverless muhitida ham muammosiz ishlaydi). Har bir parol uchun alohida
// "salt" (tasodifiy tuz) ishlatiladi, shuning uchun bir xil parolli ikki
// foydalanuvchining hash'i ham boshqacha chiqadi.
// ============================================================

const KEY_LEN = 64;

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_LEN, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/** Parolni hash qiladi. Natija "salt:hash" formatida (ikkalasi ham hex). */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt);
  return `${salt}:${derived.toString('hex')}`;
}

/** Kiritilgan parol saqlangan hash'ga mosligini tekshiradi. */
export async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  try {
    const derived = await scrypt(password, salt);
    const storedBuf = Buffer.from(hashHex, 'hex');
    if (storedBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}
