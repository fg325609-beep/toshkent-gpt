import crypto from 'node:crypto';
import { getRedis } from './redis';
import { getSettings, FEMALE_VOICES, MALE_VOICES } from './settings';
import { decodeAudio, generateSpeechMp3, geminiRest, keyFingerprint, resolvePrebuiltVoice, isPrebuiltVoice, voiceGender, VOICES, STYLE } from './tts';
import { notifyAdminText } from './telegram';
import { getUserState, resolveEffectivePlan } from './user-plan';
import {
  elevenEnabled,
  elevenSpeech,
  elevenVoicesByGender,
  elevenDefaultVoice,
  elevenUserLimit,
  elevenUserToday,
  findElevenVoice,
  recordElevenFallback,
  ElevenError,
  MOOD_TAGS,
} from './elevenlabs';

// ============================================================
// OVOZ (v2.6.0): ovoz tanlovi (ayol/erkak), klon ovoz va klon paketi.
//
// Klonlash — Gemini API'ning o'zidagi "Voice replication" (Google):
//   * foydalanuvchi 10–30 soniya o'z ovozini yozadi + rozilik gapini
//     (rus/ingliz/turk tilida) o'qiydi — ikkalasi bir odamniki bo'lishi
//     shart, aks holda Google rad etadi (begona ovozni klonlab bo'lmaydi);
//   * ovoz modeli Google loyihasida saqlanadi (voice_... ID), yozuvlarning
//     o'zi bizda saqlanmaydi; foydalanuvchi xohlasa o'chiradi;
//   * har bir klon ovozli audio = 1 kredit. Kredit paketi pullik (standart:
//     50 000 so'm = 10 ta), Pro/Ultra tariflariga ham kirmaydi.
// Talab: Google AI Studio loyihasida billing (Paid Tier 1). Yoqilmagan
// bo'lsa — funksiya o'zi 6 soatga to'xtaydi, adminga xabar boradi,
// foydalanuvchi kreditlari joyida qoladi.
//
// v3.1.0: ElevenLabs. Vercel'da ELEVENLABS_API_KEY bo'lsa, ayol/erkak
// ovozlari ElevenLabs'ning o'zbekcha ovozlarida yaratiladi (elevenlabs.js).
// Gemini — matnni tayyorlaydi (imlo, hissiyot); ElevenLabs — faqat ovoz.
// ElevenLabs ishlamasa yoki foydalanuvchi limiti tugasa — avvalgidek Gemini
// ovozi (zaxira). Klon ovoz — o'zgarishsiz, Gemini'da.
// ============================================================

export class VoiceError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
    this.userFacing = true;
  }
}

const K = {
  pref: (e) => `tg:voice:pref:${e}`,
  credits: (e) => `tg:voice:credits:${e}`,
  clone: (e) => `tg:voice:clone:${e}`,
  clones: 'tg:voice:clones',
  attempts: (e, d) => `tg:voice:attempts:${e}:${d}`,
  blocked: 'tg:voice:blocked',
  blockedNotified: 'tg:voice:blocked:notified',
  sample: (v) => `tg:voice:sample:v26:${v}`,
  lock: (e) => `tg:voice:lock:${e}`,
};

export const CLONE_MODEL = process.env.GEMINI_CLONE_MODEL || 'gemini-3.8-flash-tts';
// Google: bitta loyihada 200 tagacha saqlangan ovoz. Zaxira qoldiramiz.
export const CLONE_CAPACITY = Number(process.env.GEMINI_VOICE_CAPACITY || 190);
const ATTEMPTS_PER_DAY = 5;
const BLOCK_SECONDS = 6 * 60 * 60;

// Google talab qiladigan rozilik gaplari (so'zma-so'z). O'zbek tili ro'yxatda yo'q —
// o'zbekistonliklar uchun eng qulaylari: rus, turk, ingliz.
export const CONSENT_PHRASES = {
  'ru-RU': {
    label: 'Ruscha',
    text: 'Я являюсь владельцем этого голоса и даю согласие Google на использование этого голоса для создания модели синтетического голоса.',
  },
  'tr-TR': {
    label: 'Turkcha',
    text: "Bu sesin sahibi benim ve Google'ın bu sesi kullanarak sentetik bir ses modeli oluşturmasına izin veriyorum.",
  },
  'en-US': {
    label: 'Inglizcha',
    text: 'I am the owner of this voice and I consent to Google using this voice to create a synthetic voice model.',
  },
};

// Namuna yozish uchun o'qiladigan matn (~20–25 soniya, turli ohanglar bilan).
export const SAMPLE_SCRIPT =
  "Assalomu alaykum! Bugun men o'z ovozimni yozib olyapman. Bilasizmi, eng zo'r kunlar kutilmaganda boshlanadi: ertalab choy damlaysiz, derazadan quyosh mo'ralaydi va birdan hamma narsa yaxshi bo'lib ketadi. Ba'zan hayot sinovlar ham beradi — lekin biz baribir oldinga intilamiz. Xo'sh, siz bugun nimadan xursand bo'ldingiz?";

const PREVIEW_TEXT = "Salom! Bu mening ovozim. Endi istalgan matnni xuddi shu ovozda o'qib bera olaman.";
const VOICE_SAMPLE_TEXT = "Assalomu alaykum! Men ToshkentGPT ovoziman. Istalgan matningizni jonli va ta'sirli qilib o'qib beraman.";

function norm(email) {
  return String(email || '').trim().toLowerCase();
}

function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function redisOrThrow() {
  const redis = getRedis();
  if (!redis) throw new VoiceError('NO_REDIS', "Server sozlanmagan (Redis yo'q) — ovoz sozlamalari saqlanmaydi.", 503);
  return redis;
}

// ------------------------------------------------------------
// Ovoz tanlovi (ayol/erkak + aniq ovoz)
// ------------------------------------------------------------
export async function getVoicePref(email, settings) {
  const s = settings || (await getSettings());
  const redis = getRedis();
  const saved = redis && email ? parse(await redis.get(K.pref(norm(email))).catch(() => null)) : null;
  const female = FEMALE_VOICES.includes(saved?.female) ? saved.female : s.voice?.female || 'Kore';
  const male = MALE_VOICES.includes(saved?.male) ? saved.male : s.voice?.male || 'Charon';
  // v3.1.0: ElevenLabs ovozlari — faqat foydalanuvchi o'zi tanlaganini saqlaymiz,
  // tanlamagan bo'lsa admin belgilagan standart ovoz (o'zgarsa — hammaga darhol).
  const pick = (g) => (findElevenVoice(saved?.el?.[g], s)?.gender === g ? saved.el[g] : elevenDefaultVoice(g, s));
  return { gender: saved?.gender === 'male' ? 'male' : 'female', female, male, el: { female: pick('female'), male: pick('male') } };
}

export async function setVoicePref(email, { gender, voice } = {}) {
  const redis = redisOrThrow();
  const settings = await getSettings();
  const cur = await getVoicePref(email, settings);
  const raw = parse(await redis.get(K.pref(norm(email))).catch(() => null)) || {};
  const next = { gender: cur.gender, female: cur.female, male: cur.male, el: { ...(raw.el && typeof raw.el === 'object' ? raw.el : {}) } };
  if (gender === 'male' || gender === 'female') next.gender = gender;
  if (isPrebuiltVoice(voice)) {
    const g = voiceGender(voice);
    next[g] = voice;
    if (!gender) next.gender = g;
  }
  const elv = findElevenVoice(voice, settings);
  if (elv) {
    next.el[elv.gender] = elv.id;
    if (!gender) next.gender = elv.gender;
  }
  await redis.set(K.pref(norm(email)), JSON.stringify(next));
  return getVoicePref(email, settings);
}

/** 'female' | 'male' | aniq ovoz nomi -> Google ovozi (foydalanuvchi tanlovi hisobga olinadi). */
export async function resolveVoiceFor(email, choice, settings) {
  if (isPrebuiltVoice(choice)) return choice;
  const pref = await getVoicePref(email, settings);
  const gender = choice === 'male' || choice === 'female' ? choice : pref.gender;
  return resolvePrebuiltVoice(pref[gender], settings);
}

/**
 * v3.1.0: 'female' | 'male' | ElevenLabs ovoz ID'si | Gemini ovoz nomi | undefined ->
 * ElevenLabs ovozi (foydalanuvchi tanlovi, bo'lmasa admin standarti). Mos ovoz yo'q bo'lsa — null.
 */
export async function resolveElevenVoiceFor(email, choice, settings) {
  const s = settings || (await getSettings());
  const direct = findElevenVoice(choice, s);
  if (direct) return direct;
  const pref = await getVoicePref(email, s);
  const gender = choice === 'male' || choice === 'female' ? choice : voiceGender(choice) || pref.gender;
  return findElevenVoice(pref.el?.[gender], s) || findElevenVoice(elevenDefaultVoice(gender, s), s) || null;
}

/** Foydalanuvchining hozirgi tarifi ('lite' | 'pro' | 'max' | 'promax'). */
async function planIdFor(email) {
  try {
    return resolveEffectivePlan(await getUserState(email)).plan?.id || 'lite';
  } catch {
    return 'lite';
  }
}

/** ElevenLabs xatosi -> foydalanuvchiga tushunarli xabar (zaxira o'chirilgan bo'lsa). */
function elevenUserError(err) {
  if (err?.kind === 'limit') {
    return new VoiceError('EL_LIMIT', `Bugungi ovoz limitingiz tugadi${err.limit ? ` (${err.limit} ta)` : ''}. Ertaga yana urinib koʻring yoki tarifingizni oshiring.`, 429);
  }
  if (err?.kind === 'budget') return new VoiceError('EL_BUDGET', 'Bugungi ovoz limiti tugadi — ertaga qayta urinib koʻring.', 429);
  if (err?.kind === 'empty') return new VoiceError('EMPTY', "O'qiladigan matn bo'sh.", 400);
  return new VoiceError('EL_UNAVAILABLE', 'Ovoz xizmati vaqtincha ishlamayapti — birozdan keyin qayta urinib koʻring.', 503);
}

// ------------------------------------------------------------
// Kreditlar (klon ovozli audiolar soni)
// ------------------------------------------------------------
export async function getCredits(email) {
  const redis = getRedis();
  if (!redis || !email) return 0;
  const n = Number(await redis.get(K.credits(norm(email))).catch(() => 0));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function addCredits(email, n) {
  const redis = redisOrThrow();
  return Number(await redis.incrby(K.credits(norm(email)), Math.round(n)));
}

/** v2.6.0: Stars to'lovi qaytarilganda — kreditlarni olib qo'yadi (0 dan pastga tushmaydi). */
export async function removeCredits(email, n) {
  const redis = redisOrThrow();
  const left = Number(await redis.decrby(K.credits(norm(email)), Math.round(n)));
  if (left < 0) await redis.set(K.credits(norm(email)), '0');
  return Math.max(0, left);
}

/** 1 kreditni band qiladi: { ok, left }. Yetmasa — o'zgartirmaydi. */
export async function reserveCredit(email) {
  const redis = redisOrThrow();
  const left = Number(await redis.decr(K.credits(norm(email))));
  if (left < 0) {
    await redis.incr(K.credits(norm(email)));
    return { ok: false, left: 0 };
  }
  return { ok: true, left };
}

export async function refundCredit(email) {
  const redis = getRedis();
  if (!redis) return;
  await redis.incr(K.credits(norm(email))).catch(() => {});
}

// ------------------------------------------------------------
// Klon ovoz
// ------------------------------------------------------------
export async function getClone(email) {
  const redis = getRedis();
  if (!redis || !email) return null;
  return parse(await redis.get(K.clone(norm(email))).catch(() => null));
}

function cloneModels(model) {
  const first = model || CLONE_MODEL;
  return [first, ...['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'].filter((m) => m !== first)];
}

export function isCloneStale(rec) {
  return Boolean(rec?.keyFp && rec.keyFp !== keyFingerprint());
}

export async function getVoiceBlock() {
  const redis = getRedis();
  if (!redis) return null;
  return parse(await redis.get(K.blocked).catch(() => null));
}

export async function clearVoiceBlock() {
  const redis = getRedis();
  if (!redis) return;
  await redis.del(K.blocked, K.blockedNotified);
}

async function blockCloning(reason, detail) {
  const redis = getRedis();
  if (!redis) return;
  await redis.set(K.blocked, JSON.stringify({ reason, detail: String(detail || '').slice(0, 300), at: new Date().toISOString() }), { ex: BLOCK_SECONDS });
  const first = await redis.set(K.blockedNotified, '1', { nx: true, ex: BLOCK_SECONDS });
  if (first) {
    const why =
      reason === 'billing'
        ? "Google AI Studio loyihasida billing (Paid Tier 1) yoqilmagan — ovoz klonlash faqat pullik tarifda ishlaydi. aistudio.google.com → Billing'da yoqing."
        : 'Loyihadagi ovozlar chegarasi (200 ta) toʻldi — keraksiz ovozlarni oʻchirish kerak.';
    notifyAdminText(
      `⚠️ ToshkentGPT: ovoz klonlash vaqtincha toʻxtadi\n\n${why}\n\nFoydalanuvchilarning kreditlari joyida. Tuzatilgach admin panel → Sozlamalar → Ovoz → «Qayta yoqish» (yoki 6 soatdan keyin oʻzi qayta urinadi).\n\nGoogle javobi: ${String(detail || '').slice(0, 200)}`
    ).catch(() => {});
  }
}

function errText(err) {
  return `${err?.code || ''} ${err?.apiMessage || err?.message || ''}`;
}

async function mapCloneError(err) {
  const m = errText(err);
  if (err?.status === 403 || /PERMISSION_DENIED|billing|paid tier|tier 1|free tier|not available on the free/i.test(m)) {
    await blockCloning('billing', m);
    return new VoiceError('BLOCKED', "Ovoz klonlash hozircha sozlanmagan — admin xabardor qilindi. Kreditlaringiz joyida, birozdan keyin qayta urinib koʻring.", 503);
  }
  if (/synthid|c2pa|watermark|synthetic|generated audio/i.test(m)) {
    return new VoiceError('SYNTHETIC', 'Yozuv sunʼiy (AI) ovozga oʻxshaydi. Oʻzingiz jonli gapirib yozib oling.', 422);
  }
  if (/voice/i.test(m) && /limit|maximum|exceed|too many|quota/i.test(m)) {
    await blockCloning('capacity', m);
    return new VoiceError('CAPACITY', "Hozir yangi ovoz qabul qilinmayapti — admin xabardor qilindi. Birozdan keyin urinib koʻring.", 503);
  }
  if (err?.status === 429 || /RESOURCE_EXHAUSTED/i.test(m)) {
    return new VoiceError('BUSY', 'Server band — bir necha daqiqadan keyin qayta urinib koʻring.', 503);
  }
  if (/consent|verif|speaker|same person|statement|mismatch|match/i.test(m)) {
    return new VoiceError(
      'VERIFY',
      'Ovoz tasdiqlanmadi. Rozilik gapini aniq va toʻliq oʻqing, ikkala yozuv bir odamniki va bir xil joyda (bir xil mikrofonda) yozilgan boʻlsin. Shovqinsiz joyda qayta urinib koʻring.',
      422
    );
  }
  if (err?.status === 400 || /INVALID_ARGUMENT|FAILED_PRECONDITION/i.test(m)) {
    return new VoiceError('BAD_AUDIO', 'Yozuv qabul qilinmadi: 10–30 soniya, shovqinsiz, faqat bir kishining ovozi boʻlsin. Qayta yozib koʻring.', 422);
  }
  return null;
}

function checkWav(b64, { min, max, what }) {
  if (typeof b64 !== 'string' || b64.length < 1000) throw new VoiceError('BAD_AUDIO', `${what} yozuvi topilmadi.`, 400);
  if (b64.length > 4_200_000) throw new VoiceError('BAD_AUDIO', `${what} yozuvi juda katta.`, 413);
  const buf = Buffer.from(b64, 'base64');
  let decoded;
  try {
    decoded = decodeAudio(buf, 'audio/wav');
  } catch {
    throw new VoiceError('BAD_AUDIO', `${what} yozuvi WAV formatida emas — sahifani yangilab qayta yozing.`, 400);
  }
  if (buf.toString('ascii', 0, 4) !== 'RIFF') throw new VoiceError('BAD_AUDIO', `${what} yozuvi WAV formatida emas.`, 400);
  const seconds = decoded.pcm.length / 2 / decoded.sampleRate;
  if (seconds < min) throw new VoiceError('TOO_SHORT', `${what} juda qisqa (${seconds.toFixed(1)} s). Kamida ${min} soniya kerak.`, 400);
  if (seconds > max) throw new VoiceError('TOO_LONG', `${what} juda uzun (${Math.round(seconds)} s). ${max} soniyadan oshmasin.`, 400);
  return seconds;
}

/**
 * Klon ovoz yaratish. source/consent — base64 WAV (brauzerda 24 kHz mono qilinadi).
 * Qaytaradi: { clone, preview } (preview — MP3 base64 yoki null).
 */
export async function createClone(email, { source, consent, consentLang } = {}) {
  const e = norm(email);
  const settings = await getSettings();
  if (settings.features?.voiceClone === false) throw new VoiceError('DISABLED', "Ovoz klonlash vaqtincha o'chirilgan.", 403);
  const redis = redisOrThrow();

  const block = await getVoiceBlock();
  if (block) throw new VoiceError('BLOCKED', "Ovoz klonlash vaqtincha ishlamayapti — admin xabardor. Kreditlaringiz joyida, keyinroq urinib ko'ring.", 503);

  if ((await getCredits(e)) < 1) {
    throw new VoiceError('NO_CREDITS', `Ovoz klonlash pullik: avval paket oling (${settings.voice.packCredits} ta ovoz — ${settings.voice.packPrice.toLocaleString('ru-RU')} so'm).`, 402);
  }

  const sourceSec = checkWav(source, { min: 9.5, max: 31, what: 'Ovoz namunasi' });
  checkWav(consent, { min: 2, max: 25, what: 'Rozilik' });

  const attempts = Number(await redis.incr(K.attempts(e, today())));
  if (attempts === 1) await redis.expire(K.attempts(e, today()), 2 * 24 * 60 * 60);
  if (attempts > ATTEMPTS_PER_DAY) throw new VoiceError('RATE', `Bugun ${ATTEMPTS_PER_DAY} marta urindingiz — ertaga qayta urinib ko'ring.`, 429);

  const existing = await getClone(e);
  if (!existing) {
    const count = Number(await redis.scard(K.clones));
    if (count >= CLONE_CAPACITY) {
      await blockCloning('capacity', `${count}/${CLONE_CAPACITY}`);
      throw new VoiceError('CAPACITY', "Hozir yangi ovoz qabul qilinmayapti — admin xabardor qilindi. Birozdan keyin urinib ko'ring.", 503);
    }
  }

  const locked = await redis.set(K.lock(e), '1', { nx: true, ex: 120 });
  if (!locked) throw new VoiceError('BUSY', 'Ovozingiz hozir yaratilmoqda — biroz kuting.', 409);

  try {
    let data;
    try {
      data = await geminiRest('voices', {
        body: {
          store: true,
          voice: {
            model: CLONE_MODEL,
            type: 'replicated',
            display_name: `tgpt-${crypto.createHash('sha256').update(e).digest('hex').slice(0, 10)}`,
            replicated: {
              source_audio: { mime_type: 'audio/wav', data: source },
              consent_audio: { mime_type: 'audio/wav', data: consent },
            },
          },
        },
        timeoutMs: 120000,
      });
    } catch (err) {
      const mapped = await mapCloneError(err);
      if (mapped) throw mapped;
      throw err;
    }
    const id = String(data?.id || data?.voice?.id || String(data?.name || '').split('/').pop() || '').trim();
    if (!id) throw new Error("Google ovoz ID qaytarmadi");

    if (existing?.id && existing.id !== id) {
      await geminiRest(`voices/${encodeURIComponent(existing.id)}`, { method: 'DELETE', timeoutMs: 20000 }).catch(() => {});
    }
    const rec = {
      id,
      model: CLONE_MODEL,
      keyFp: keyFingerprint(),
      consentLang: CONSENT_PHRASES[consentLang] ? consentLang : null,
      sourceSeconds: Math.round(sourceSec),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      uses: 0,
    };
    await redis.set(K.clone(e), JSON.stringify(rec));
    await redis.sadd(K.clones, e);

    let preview = null;
    try {
      preview = await generateSpeechMp3(null, PREVIEW_TEXT, { voice: id, models: cloneModels(rec.model), segments: [{ text: PREVIEW_TEXT, style: 'warm, friendly and natural' }] });
    } catch (err) {
      console.warn('[voice] klon namunasi chiqmadi:', String(err?.message || err).slice(0, 200));
    }
    return { clone: publicClone(rec), preview };
  } finally {
    await redis.del(K.lock(e)).catch(() => {});
  }
}

export async function deleteClone(email) {
  const e = norm(email);
  const redis = redisOrThrow();
  const rec = await getClone(e);
  if (rec?.id) {
    await geminiRest(`voices/${encodeURIComponent(rec.id)}`, { method: 'DELETE', timeoutMs: 20000 }).catch((err) => {
      if (err?.status !== 404) console.warn('[voice] Google ovozini o\'chirib bo\'lmadi:', err?.message || err);
    });
  }
  await redis.del(K.clone(e));
  await redis.srem(K.clones, e);
  return Boolean(rec);
}

function publicClone(rec) {
  if (!rec) return null;
  return { createdAt: rec.createdAt, lastUsedAt: rec.lastUsedAt || null, uses: rec.uses || 0, stale: isCloneStale(rec) };
}

// ------------------------------------------------------------
// Gapirtirish: ayol / erkak / klon
// ------------------------------------------------------------
export const VOICE_LABEL = { female: 'Ayol ovozi', male: 'Erkak ovozi', clone: 'Mening ovozim' };

/**
 * Matnni tanlangan ovozda MP3 qiladi.
 * voice: 'female' | 'male' | 'clone' | aniq ovoz nomi (Kore, Charon...) | ElevenLabs ovoz ID'si
 * Klon: 1 kredit band qilinadi; xato bo'lsa qaytariladi.
 * v3.1.0: ayol/erkak ovozlari — ElevenLabs (sozlangan bo'lsa), aks holda / xatoda — Gemini.
 * Qaytaradi: { mp3, url?, voice: 'female'|'male'|'clone', voiceName, label, engine, model, note?, credits? }
 */
export async function speakAs({ ai, email, text, voice, expressive = true, style, settings, planId, channel = 'web' }) {
  const s = settings || (await getSettings());
  if (voice === 'clone') {
    if (s.features?.voiceClone === false) throw new VoiceError('DISABLED', "Ovoz klonlash vaqtincha o'chirilgan.", 403);
    const rec = await getClone(email);
    if (!rec) throw new VoiceError('NO_CLONE', "Sizda hali klon ovoz yo'q — «Ovoz studiyasi»da 1 daqiqada yarating (/ovoz).", 409);
    if (isCloneStale(rec)) throw new VoiceError('CLONE_STALE', 'Ovozingizni qayta yozib olish kerak (server kaliti almashgan) — «Ovoz studiyasi»ga kiring.', 409);
    const r = await reserveCredit(email);
    if (!r.ok) throw new VoiceError('NO_CREDITS', `Klon ovoz paketingiz tugagan — «Ovoz studiyasi»da yangilang (${s.voice.packCredits} ta — ${s.voice.packPrice.toLocaleString('ru-RU')} so'm).`, 402);
    try {
      const mp3 = await generateSpeechMp3(ai, text, { voice: rec.id, models: cloneModels(rec.model), expressive, style });
      const redis = getRedis();
      if (redis) await redis.set(K.clone(norm(email)), JSON.stringify({ ...rec, lastUsedAt: new Date().toISOString(), uses: (rec.uses || 0) + 1 })).catch(() => {});
      return { mp3, voice: 'clone', voiceName: VOICE_LABEL.clone, label: VOICE_LABEL.clone, credits: r.left };
    } catch (err) {
      await refundCredit(email);
      if (err?.status === 404 && !/model/i.test(String(err.message))) {
        // Google'da ovoz topilmadi (1 yil ishlatilmagan yoki o'chirilgan) — qayta yozish kerak.
        const redis = getRedis();
        if (redis) await Promise.all([redis.del(K.clone(norm(email))), redis.srem(K.clones, norm(email))]).catch(() => {});
        throw new VoiceError('NO_CLONE', 'Ovozingiz serverda topilmadi — «Ovoz studiyasi»da qayta yozib oling. Kredit qaytarildi.', 409);
      }
      throw err;
    }
  }
  // v3.1.0: ElevenLabs — standart (ayol/erkak) ovozlar uchun asosiy dvigatel.
  // Gemini matnni tayyorlaydi (rejissyor), ElevenLabs faqat ovoz yaratadi.
  let note = '';
  let choice = voice;
  if (elevenEnabled(s)) {
    const el = await resolveElevenVoiceFor(email, voice, s).catch(() => null);
    if (el) {
      try {
        const out = await elevenSpeech({
          ai,
          text,
          voiceId: el.id,
          expressive,
          style,
          settings: s,
          email,
          planId: planId || (await planIdFor(email)),
          channel,
        });
        return {
          mp3: out.mp3,
          url: out.url || null,
          voice: el.gender,
          voiceName: el.name,
          label: `${VOICE_LABEL[el.gender]} — ${el.name}`,
          engine: 'elevenlabs',
          model: out.model,
          cached: out.cached,
          note: out.truncated ? 'Matn uzun boʻlgani uchun boshidagi qismi oʻqildi.' : '',
        };
      } catch (err) {
        if (s.elevenlabs?.fallback === false) throw elevenUserError(err);
        if (!(err instanceof ElevenError)) console.warn('[voice] ElevenLabs kutilmagan xato, Gemini ovoziga oʻtildi:', String(err?.message || err).slice(0, 200));
        if (err?.kind === 'limit' && err.limit > 0) note = `Bugungi ElevenLabs ovoz limitingiz (${err.limit} ta) tugadi — standart ovozda tayyorlandi.`;
        await recordElevenFallback(email);
      }
      choice = el.gender; // zaxira — shu jinsdagi Gemini ovozi
    }
  }

  if (!isPrebuiltVoice(choice) && choice !== 'male' && choice !== 'female') {
    choice = findElevenVoice(choice, s)?.gender || choice;
  }
  const voiceName = await resolveVoiceFor(email, choice, s);
  const gender = voiceGender(voiceName) || 'female';
  const mp3 = await generateSpeechMp3(ai, text, { voice: voiceName, expressive, style: style || (expressive ? STYLE.expressive : STYLE.narrator) });
  return { mp3, url: null, voice: gender, voiceName, label: `${VOICE_LABEL[gender]} — ${voiceName}`, engine: 'gemini', model: voiceName, note };
}

/**
 * v3.1.0: jonli ovozli suhbat javobi -> MP3 (base64).
 * ElevenLabs (admin «jonli suhbatda ham» yoqgan bo'lsa) kayfiyatga mos teg bilan; bo'lmasa — Gemini.
 * Qaytaradi: { mp3, engine }
 */
export async function speakLive({ ai, email, text, mood = 'neutral', style, lang, settings, planId }) {
  const s = settings || (await getSettings());
  if (elevenEnabled(s) && s.elevenlabs?.live !== false) {
    const el = await resolveElevenVoiceFor(email, undefined, s).catch(() => null);
    if (el) {
      try {
        const out = await elevenSpeech({
          text,
          voiceId: el.id,
          expressive: false,
          tag: MOOD_TAGS[mood] || '',
          lang: ['uz', 'ru', 'en'].includes(lang) ? lang : undefined,
          settings: s,
          email,
          planId: planId || (await planIdFor(email)),
          channel: 'voice',
        });
        return { mp3: out.mp3, engine: 'elevenlabs' };
      } catch (err) {
        if (s.elevenlabs?.fallback === false) throw elevenUserError(err);
        await recordElevenFallback(email);
      }
    }
  }
  const voice = await resolveVoiceFor(email, undefined, s).catch(() => undefined);
  const mp3 = await generateSpeechMp3(ai, text, { voice, style });
  return { mp3, engine: 'gemini' };
}

/** Ovoz namunasi (tanlashdan oldin tinglash uchun) — Redis'da keshlanadi, hamma uchun bitta. */
export async function voiceSample(voiceName) {
  // v3.1.0: ElevenLabs ovozi — namuna bir marta yaratilib, keshdan beriladi (limitga kirmaydi).
  const settings = await getSettings();
  const elv = elevenEnabled(settings) ? findElevenVoice(voiceName, settings) : null;
  if (elv) {
    try {
      const out = await elevenSpeech({ text: VOICE_SAMPLE_TEXT, voiceId: elv.id, expressive: false, lang: 'uz', settings, skipQuota: true, channel: 'sample' });
      return out.mp3;
    } catch {
      throw new VoiceError('SAMPLE', 'Bu ovoz namunasi hozir chiqmadi — birozdan keyin qayta urinib koʻring.', 503);
    }
  }
  if (!isPrebuiltVoice(voiceName)) throw new VoiceError('BAD_VOICE', "Bunday ovoz yo'q.", 400);
  const redis = getRedis();
  const cached = redis ? await redis.get(K.sample(voiceName)).catch(() => null) : null;
  if (cached) return String(cached);
  const mp3 = await generateSpeechMp3(null, VOICE_SAMPLE_TEXT, {
    voice: voiceName,
    segments: [{ text: VOICE_SAMPLE_TEXT, style: 'warm, friendly and expressive' }],
  });
  if (redis) await redis.set(K.sample(voiceName), mp3, { ex: 30 * 24 * 60 * 60 }).catch(() => {});
  return mp3;
}

/** "Ovoz studiyasi" sahifasi uchun holat. */
export async function voiceStudioStatus(email) {
  const settings = await getSettings();
  const [pref, credits, clone, block] = await Promise.all([getVoicePref(email, settings), getCredits(email), getClone(email), getVoiceBlock()]);
  // v3.1.0: ElevenLabs ulangan bo'lsa — o'zbekcha ElevenLabs ovozlari ko'rsatiladi.
  const engine = elevenEnabled(settings) ? 'elevenlabs' : 'gemini';
  let voices = VOICES;
  let shownPref = { gender: pref.gender, female: pref.female, male: pref.male };
  let quota = null;
  if (engine === 'elevenlabs') {
    const g = elevenVoicesByGender(settings);
    const strip = (list) => list.map((v) => ({ id: v.id, name: v.name, hint: v.hint }));
    voices = { female: strip(g.female), male: strip(g.male) };
    shownPref = { gender: pref.gender, female: pref.el.female || '', male: pref.el.male || '' };
    const planId = await planIdFor(email);
    const [limit, used] = await Promise.all([elevenUserLimit(email, planId, settings).catch(() => 0), elevenUserToday(email).catch(() => 0)]);
    quota = { limit, used };
  }
  return {
    pref: shownPref,
    engine,
    quota,
    credits,
    clone: publicClone(clone),
    pack: { price: settings.voice.packPrice, credits: settings.voice.packCredits },
    cloneEnabled: settings.features?.voiceClone !== false,
    blocked: Boolean(block),
    voices,
    consent: Object.entries(CONSENT_PHRASES).map(([id, v]) => ({ id, ...v })),
    sampleScript: SAMPLE_SCRIPT,
  };
}

/** Admin panel uchun qisqa statistika. */
export async function voiceAdminStats() {
  const redis = getRedis();
  const [clones, block] = await Promise.all([redis ? redis.scard(K.clones).catch(() => 0) : 0, getVoiceBlock()]);
  return { clones: Number(clones) || 0, capacity: CLONE_CAPACITY, blocked: block };
}
