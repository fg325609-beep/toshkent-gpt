import { getRedis } from './redis';

// ============================================================
// Serverdan boshqariladigan ilova sozlamalari.
//
// Admin panelidan o'zgartiriladi (POST /api/admin/settings), hamma o'qiy
// oladi (GET /api/settings). Redis'da BITTA JSON kalitda (tg:settings)
// saqlanadi; modul xotirasida 20 soniya keshlanadi — har so'rovda Redis'ga
// murojaat bo'lmasin.
//
//   announcement — bosh sahifadagi e'lon bandi (matn, daraja, havola, muddat)
//   maintenance  — texnik ishlar rejimi (chat o'chiriladi, xabar ko'rinadi)
//   features     — alohida imkoniyatlarni yoqish/o'chirish
//   limits       — sonli cheklovlar (masalan yuklash hajmi)
//   voice        — ovoz klonlash paketi (narx, soni) va standart ovozlar
//   stars        — Telegram Stars bilan to'lov (yoqish, 1 ⭐ necha so'm)
//   ai           — v3.3.0: Kod va Chat bo'limlariga qaysi AI javob beradi
//   elevenlabs   — v3.1.0: ElevenLabs ovoz dvigateli (model, ovozlar, limitlar,
//                  kunlik byudjet, narx). Kalitning o'zi bu yerda EMAS — faqat
//                  Vercel env'da (ELEVENLABS_API_KEY).
// ============================================================

const KEY = 'tg:settings';
const CACHE_TTL_MS = 20_000;

export const ANNOUNCEMENT_LEVELS = ['info', 'warn', 'success'];
// tts.js'dagi VOICES bilan bir xil (bu fayl klientga ham kerak bo'lmasligi uchun ro'yxat shu yerda).
export const FEMALE_VOICES = ['Kore', 'Sulafat', 'Leda', 'Achernar'];
export const MALE_VOICES = ['Charon', 'Achird', 'Puck', 'Algenib'];
// v3.1.0: o'zbek tilini qo'llab-quvvatlaydigan ElevenLabs modellari (Multilingual v2 va
// Flash'da o'zbek tili yo'q). elevenlabs.js'dagi EL_MODELS bilan bir xil.
export const EL_MODEL_IDS = ['eleven_v3', 'eleven_v4', 'eleven_v3_conversational', 'eleven_v4_turbo'];
export const EL_PLAN_IDS = ['lite', 'pro', 'max', 'promax'];
/** ElevenLabs ovoz ID'si: lotin harf va raqamlar (odatda 20 ta). */
export const EL_VOICE_ID_RE = /^[A-Za-z0-9]{10,40}$/;

export const DEFAULT_SETTINGS = Object.freeze({
  announcement: {
    text: '',
    level: 'info', // info | warn | success
    link: '',
    until: null, // ISO sana — shu vaqtdan keyin e'lon ko'rinmaydi
    enabled: false,
  },
  maintenance: {
    enabled: false,
    message: '',
  },
  features: {
    autoTools: true, // AI o'zi kerakli vositani (rasm, qidiruv...) tanlashi
    followups: true, // javob ostidagi davom-savol tugmalari
    thinkingSummaries: true, // "o'ylash" jarayonining qisqa izohi
    clips: true, // Podkast -> klip studiyasi
    videoAi: true, // rasm -> video
    imageGen: true, // /rasm — rasm chizish
    cloudSync: true, // v2.5.0: suhbatlar tarixini qurilmalar o'rtasida sinxronlash
    shareLinks: true, // v2.5.0: suhbatni ommaviy havola bilan ulashish
    voiceClone: true, // v2.6.0: o'z ovozini klonlash (pullik paket)
    code: true, // v2.9.0: Code rejimi — AI kod yozadi, foydalanuvchi kompyuteri render qiladi
    computer: true, // v3.0.0: Kompyuter yordamchisi (kompyuter ilovasi orqali, har amal ruxsat bilan)
    assistant: true, // v3.4.0: Ovozli yordamchi (kompyuter ilovasi 1.4.0)
  },
  limits: {
    maxUploadMb: 5120,
  },
  // v3.3.0: qaysi bo'limga qaysi AI javob beradi. Ikkinchisi — avtomatik zaxira.
  // Kalitlar bu yerda EMAS — faqat Vercel env'da (ANTHROPIC_API_KEY, GEMINI_API_KEY).
  ai: {
    code: 'claude', // claude | gemini — Kod bo'limi
    chat: 'gemini', // gemini | claude — Chat
    ultra: 'fast', // fast | strong — Ultra tarifida Kod uchun kuchliroq (~20 baravar qimmat) model
  },
  // v2.6.0: ovoz — klonlash paketi narxi va standart ovozlar.
  voice: {
    packPrice: 50000, // so'm
    packCredits: 10, // paketdagi klon ovozli audiolar soni
    female: 'Kore',
    male: 'Charon',
  },
  // v2.6.0: Telegram Stars — narx so'mdagi narxdan avtomatik hisoblanadi.
  stars: {
    enabled: true,
    rate: 200, // 1 ⭐ necha so'm (⭐ soni = narx / rate, yuqoriga yaxlitlanadi)
  },
  // v3.1.0: ElevenLabs — standart (ayol/erkak) ovozlar shu orqali yaratiladi,
  // agar Vercel'da ELEVENLABS_API_KEY bo'lsa. Kalit yo'q yoki xato bo'lsa —
  // avvalgidek Gemini ovozi (zaxira).
  elevenlabs: {
    enabled: true, // kalit bor bo'lsa ishlatilsin
    model: '', // '' = ELEVENLABS_MODEL_ID yoki eleven_v3
    female: '', // '' = standart ovoz (ELEVENLABS_VOICE_ID yoki Dilzoda)
    male: '', // '' = standart ovoz (Davronbek)
    voices: [], // admin qo'shgan ovozlar: [{ id, name, gender, hint }]
    hidden: [], // ro'yxatdan olib tashlangan ovozlar (id)
    maxChars: 3000, // bitta audio uchun eng ko'p belgi
    daily: { lite: 3, pro: 20, max: 40, promax: 80 }, // foydalanuvchiga kuniga nechta ElevenLabs audio
    dailyBudget: 50000, // butun sayt uchun kuniga eng ko'p belgi (0 = cheklanmagan)
    live: true, // jonli ovozli suhbatda ham ElevenLabs
    tags: true, // hissiyot teglari ([excited], [laughs]...) — biroz ko'proq belgi sarflaydi
    fallback: true, // ElevenLabs ishlamasa / limit tugasa — Gemini ovozi
    pricePer1k: 0, // 1000 belgi narxi, $ (0 = model narxi bo'yicha)
  },
});

let cache = null; // { value, at }

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Chuqur birlashtirish: faqat DEFAULT_SETTINGS'da bor kalitlar olinadi. */
function deepMerge(base, patch) {
  const out = { ...base };
  if (!isPlainObject(patch)) return out;
  for (const key of Object.keys(base)) {
    if (!(key in patch)) continue;
    const b = base[key];
    const p = patch[key];
    out[key] = isPlainObject(b) ? deepMerge(b, p) : p;
  }
  return out;
}

function toBool(v, fallback) {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === '1' || v === 'on') return true;
  if (v === 'false' || v === 0 || v === '0' || v === 'off' || v === '') return false;
  return fallback;
}

function toText(v, max, fallback = '') {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, max);
}

/** Havola — faqat http(s) yoki ilova ichidagi yo'l (/klip). Boshqa hamma narsa bo'sh bo'ladi. */
function toLink(v) {
  const s = toText(v, 500);
  if (!s) return '';
  if (/^https?:\/\/[^\s]+$/i.test(s)) return s;
  if (/^\/[^\s]*$/.test(s) && !s.startsWith('//')) return s;
  return '';
}

function toIsoOrNull(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Kelgan ma'lumotni tozalab, faqat ruxsat etilgan qiymatlarni qoldiradi. */
export function sanitizeSettings(input) {
  const merged = deepMerge(clone(DEFAULT_SETTINGS), input);
  const d = DEFAULT_SETTINGS;

  const announcement = {
    text: toText(merged.announcement?.text, 300),
    level: ANNOUNCEMENT_LEVELS.includes(merged.announcement?.level) ? merged.announcement.level : d.announcement.level,
    link: toLink(merged.announcement?.link),
    until: toIsoOrNull(merged.announcement?.until),
    enabled: toBool(merged.announcement?.enabled, d.announcement.enabled),
  };

  const maintenance = {
    enabled: toBool(merged.maintenance?.enabled, d.maintenance.enabled),
    message: toText(merged.maintenance?.message, 300),
  };

  const features = {};
  for (const k of Object.keys(d.features)) {
    features[k] = toBool(merged.features?.[k], d.features[k]);
  }

  const maxUploadRaw = Number(merged.limits?.maxUploadMb);
  const limits = {
    maxUploadMb:
      Number.isFinite(maxUploadRaw) && maxUploadRaw > 0
        ? Math.min(Math.round(maxUploadRaw), 20480)
        : d.limits.maxUploadMb,
  };

  const voice = {
    packPrice: toInt(merged.voice?.packPrice, 1000, 10_000_000, d.voice.packPrice),
    packCredits: toInt(merged.voice?.packCredits, 1, 1000, d.voice.packCredits),
    female: FEMALE_VOICES.includes(merged.voice?.female) ? merged.voice.female : d.voice.female,
    male: MALE_VOICES.includes(merged.voice?.male) ? merged.voice.male : d.voice.male,
  };

  const stars = {
    enabled: toBool(merged.stars?.enabled, d.stars.enabled),
    rate: toInt(merged.stars?.rate, 20, 5000, d.stars.rate),
  };

  const elevenlabs = sanitizeEleven(merged.elevenlabs, d.elevenlabs);

  const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const ai = {
    code: pick(merged.ai?.code, ['claude', 'gemini'], d.ai.code),
    chat: pick(merged.ai?.chat, ['gemini', 'claude'], d.ai.chat),
    ultra: pick(merged.ai?.ultra, ['fast', 'strong'], d.ai.ultra),
  };

  return { announcement, maintenance, features, limits, ai, voice, stars, elevenlabs };
}

/** v3.1.0: ElevenLabs bo'limini tozalash — noma'lum qiymatlar standartga qaytadi. */
function sanitizeEleven(src, d) {
  const e = src && typeof src === 'object' ? src : {};
  const voiceId = (v) => (typeof v === 'string' && EL_VOICE_ID_RE.test(v.trim()) ? v.trim() : '');
  const seen = new Set();
  const voices = [];
  for (const v of Array.isArray(e.voices) ? e.voices : []) {
    const id = voiceId(v?.id);
    if (!id || seen.has(id) || voices.length >= 30) continue;
    const gender = v?.gender === 'male' ? 'male' : v?.gender === 'female' ? 'female' : '';
    const name = toText(v?.name, 40);
    if (!gender || !name) continue;
    seen.add(id);
    voices.push({ id, name, gender, hint: toText(v?.hint, 80) });
  }
  const hidden = [...new Set((Array.isArray(e.hidden) ? e.hidden : []).map(voiceId).filter(Boolean))].slice(0, 60);
  const daily = {};
  for (const p of EL_PLAN_IDS) daily[p] = toInt(e.daily?.[p], 0, 1000, d.daily[p]);
  const price = Number(e.pricePer1k);
  return {
    enabled: toBool(e.enabled, d.enabled),
    model: EL_MODEL_IDS.includes(e.model) ? e.model : '',
    female: voiceId(e.female),
    male: voiceId(e.male),
    voices,
    hidden,
    maxChars: toInt(e.maxChars, 100, 5000, d.maxChars),
    daily,
    dailyBudget: toInt(e.dailyBudget, 0, 50_000_000, d.dailyBudget),
    live: toBool(e.live, d.live),
    tags: toBool(e.tags, d.tags),
    fallback: toBool(e.fallback, d.fallback),
    pricePer1k: Number.isFinite(price) && price >= 0 && price <= 10 ? Math.round(price * 10000) / 10000 : d.pricePer1k,
  };
}

function toInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

/**
 * Joriy sozlamalar (standartlar bilan birlashtirilgan). Redis yo'q yoki xato
 * bo'lsa — standartlar qaytadi, ilova hech qachon buzilmaydi.
 */
export async function getSettings() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;

  let value = clone(DEFAULT_SETTINGS);
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(KEY);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        value = sanitizeSettings(parsed);
      }
    } catch (err) {
      console.error("Sozlamalarni o'qishda xato:", err?.message || err);
    }
  }
  cache = { value, at: Date.now() };
  return value;
}

/**
 * Sozlamalarni qismiy yangilaydi (deep-merge + tozalash) va saqlaydi.
 * Redis ulanmagan bo'lsa xato tashlaydi — admin bilib qo'yishi kerak.
 * @returns saqlangan to'liq sozlamalar
 */
export async function saveSettings(patch) {
  const redis = getRedis();
  if (!redis) throw new Error('Redis ulanmagan — sozlamalar saqlanmadi.');

  // Keshni chetlab, Redis'dagi joriy holatni olamiz — shunda ikki admin
  // ketma-ket saqlasa, biri ikkinchisining o'zgarishini yo'qotmaydi.
  let current = clone(DEFAULT_SETTINGS);
  try {
    const raw = await redis.get(KEY);
    if (raw) current = sanitizeSettings(typeof raw === 'string' ? JSON.parse(raw) : raw);
  } catch {
    // joriy holat o'qilmasa — standartlar ustiga yozamiz
  }

  const next = sanitizeSettings(deepMerge(current, patch));
  await redis.set(KEY, JSON.stringify(next));
  cache = { value: next, at: Date.now() };
  return next;
}

/** Texnik ishlar rejimi yoqilganmi? (chat/telegram/voice marshrutlari tekshiradi) */
export async function isMaintenance() {
  try {
    const s = await getSettings();
    return Boolean(s?.maintenance?.enabled);
  } catch {
    return false;
  }
}

/** Muddati o'tmagan va yoqilgan e'lonni qaytaradi, aks holda null. */
export function activeAnnouncement(settings) {
  const a = settings?.announcement;
  if (!a?.enabled || !a.text) return null;
  if (a.until && new Date(a.until).getTime() < Date.now()) return null;
  return a;
}

/** Faqat testlar uchun — keshni tozalash. */
export function _resetSettingsCache() {
  cache = null;
}
