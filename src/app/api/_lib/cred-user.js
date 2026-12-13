import { getRedis } from './redis';

// ============================================================
// Email + parol orqali ro'yxatdan o'tgan foydalanuvchilar — Google'dan
// mustaqil, alohida kirish usuli. Ma'lumotlar Redis'da saqlanadi.
// Kalit nomlash uslubi boshqa fayllar bilan bir xil: tg:creduser:<email>
// Diqqat: profil/tarif/chatlar hali ham email bo'yicha kalitlanadi
// (tg:profile:<email>, tg:plan:<email> va h.k.), shuning uchun bir xil
// email bilan Google orqali ham, parol orqali ham kirgan foydalanuvchi
// bitta hisobga ega bo'ladi.
// ============================================================

function credUserKey(email) {
  return `tg:creduser:${email}`;
}

/** Email bo'yicha ro'yxatdan o'tgan foydalanuvchini o'qiydi. Topilmasa — null. */
export async function getCredUser(email) {
  const redis = getRedis();
  if (!redis || !email) return null;
  const raw = await redis.get(credUserKey(email));
  if (!raw) return null;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
}

/** Yangi email+parol foydalanuvchisini yaratadi. Redis ulanmagan bo'lsa — false. */
export async function createCredUser({ email, name, passwordHash }) {
  const redis = getRedis();
  if (!redis) return false;
  await redis.set(
    credUserKey(email),
    JSON.stringify({ email, name, passwordHash, createdAt: Date.now() })
  );
  return true;
}
