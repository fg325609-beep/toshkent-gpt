// Tariflar konfiguratsiyasi — bitta joyda, frontend ham backend ham shu yerdan o'qiydi.
// Raqamlarni (limit, narx) shu yerda o'zgartirsangiz, hamma joyda yangilanadi.

export const PLANS = {
  lite: {
    id: 'lite',
    name: 'Lite',
    priceLabel: 'Bepul',
    priceAmount: 0,
    tagline: 'Har kuni erkin muloqot uchun',
    dailyLimit: 15,
    modelEnv: 'GEMINI_MODEL_LITE',
    paid: false,
    features: [ 'Kuniga 15 xabargacha', 'Oddiy tezlikdagi javoblar', 'Suhbatlar tarixi saqlanadi', 'Rasm va fayl yuborish' ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceLabel: "100 000 so'm / oy",
    priceAmount: 100000,
    tagline: 'Tezroq va sifatliroq javoblar',
    dailyLimit: 60, // TO'LANGAN Pro uchun kunlik limit
    modelEnv: 'GEMINI_MODEL_PRO',
    paid: true,
    trial: {
      limit: 10, // to'lovsiz sinov: shu miqdorda xabar
      cooldownHours: 3, // ...dan keyin, shuncha soatdan so'ng qayta ochiladi
    },
    featuresIntro: "Lite'dagi hammasi, plyus:",
    features: [ 'Kuniga 60 xabargacha', 'Tezroq va sifatliroq javoblar', 'Kod boʻlimi: AI kompyuteringizda ishlaydi (kuniga 15 vazifa)', 'Bepul sinov: har 3 soatda 10 ta xabar' ],
  },
  max: {
    id: 'max',
    name: 'Max',
    priceLabel: "150 000 so'm / oy",
    priceAmount: 150000,
    tagline: 'Katta kunlik limit, kuchli model',
    dailyLimit: 200,
    modelEnv: 'GEMINI_MODEL_MAX',
    paid: true,
    featuresIntro: "Pro'dagi hammasi, plyus:",
    features: [ 'Kuniga 200 xabargacha', 'Kuchliroq AI modeli', 'Kod boʻlimi: kuniga 40 ta vazifa', 'Ustuvor javob tezligi' ],
  },
  promax: {
    // v3.0.0: nomi "Pro Max" → "Ultra". Ichki id 'promax' o'zgarmaydi — mavjud
    // obunachilar, to'lov tarixi va GEMINI_MODEL_PROMAX sozlamasi buzilmasin.
    id: 'promax',
    name: 'Ultra',
    priceLabel: "200 000 so'm / oy",
    priceAmount: 200000,
    tagline: 'Deyarli cheksiz, eng kuchli model',
    dailyLimit: 1000,
    modelEnv: 'GEMINI_MODEL_PROMAX',
    paid: true,
    featuresIntro: "Max'dagi hammasi, plyus:",
    features: [ 'Kuniga 1000 xabargacha', 'Deyarli cheksiz foydalanish', 'Kod boʻlimi: kuniga 100 ta vazifa', 'Eng kuchli model, eng tez javob' ],
  },
};

export const PLAN_ORDER = [ 'lite', 'pro', 'max', 'promax' ];

/** Tarif darajasi: lite 0 < pro 1 < max 2 < promax (Ultra) 3. */
export function planRank(id) {
  const i = PLAN_ORDER.indexOf(id);
  return i < 0 ? 0 : i;
}

/**
 * v3.0.0: tarif sotib olish qoidasi (frontend ham, backend ham shu funksiyani ishlatadi).
 * current = { id, expiresAt } — hozir FAOL pullik tarif (yo'q bo'lsa id: 'lite').
 *  - faol pullik tarif yo'q              → 'new'     (bugundan 1 oy)
 *  - xuddi shu tarif                     → 'renew'   (muddat ustiga +1 oy)
 *  - yuqoriroq tarif                     → 'upgrade' (eski tarif o'chadi, yangisi bugundan 1 oy)
 *  - pastroq tarif (yuqorisi faol turibdi) → 'blocked' (to'langan kunlar behuda ketmasin)
 */
export function purchaseCheck(current, targetId) {
  const target = PLANS[targetId];
  if (!target?.paid) return { action: 'blocked', reason: "Noto'g'ri tarif" };
  const cur = current?.id && PLANS[current.id]?.paid && current.expiresAt && new Date(current.expiresAt).getTime() > Date.now() ? current.id : null;
  if (!cur) return { action: 'new' };
  if (cur === targetId) return { action: 'renew' };
  if (planRank(targetId) > planRank(cur)) return { action: 'upgrade', from: cur };
  const until = new Date(current.expiresAt).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Tashkent' });
  return {
    action: 'blocked',
    from: cur,
    until,
    reason: `Sizda hozir ${PLANS[cur].name} tarifi faol (${until} gacha). Pastroq tarifni u tugagandan keyin olishingiz mumkin.`,
  };
}

// To'lov qabul qilinadigan karta.
export const PAYMENT_CARD = {
  number: '4916 9907 0268 7820',
  holder: 'F. GOFUROV',
  bank: 'Visa',
};