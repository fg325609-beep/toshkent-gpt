import crypto from 'node:crypto';
import { getRedis } from './redis';
import { planSpeech, sanitizeTags, stripTags, STYLE } from './tts';
import { notifyAdminText } from './telegram';
import { maskEmail } from './stats';
import { EL_VOICE_ID_RE } from './settings';

// ============================================================
// ElevenLabs — ovoz dvigateli (v3.1.0). FAQAT SERVERDA ishlaydi.
//
// Arxitektura (loyiha o'z arxitekturasida qoladi):
//   * Gemini — "miya": javob yozadi, matnni ovoz uchun tayyorlaydi
//     (imlo, hissiyot bo'laklari — tts.js'dagi "rejissyor");
//   * ElevenLabs — faqat OVOZ: tayyor matnni o'zbekcha MP3 ga aylantiradi.
//   * Mavjud ovoz tizimi o'chirilmaydi: kalit bo'lmasa yoki ElevenLabs
//     ishlamasa — avvalgidek Gemini ovozi; klon ovozlar Gemini'da qoladi.
//
// Xarajat nazorati:
//   * oddiy matnli chatda ElevenLabs umuman chaqirilmaydi — faqat ovoz so'ralganda;
//   * bir xil matn + ovoz + model -> kesh (qayta pul to'lanmaydi);
//   * bitta audio uchun belgilar chegarasi (admin: maxChars);
//   * foydalanuvchiga kunlik limit (tarifga qarab; alohida foydalanuvchiga ham);
//   * butun sayt uchun kunlik belgilar byudjeti;
//   * xatoda ko'pi bilan 1 marta qayta urinish; kalit/kredit muammosida
//     ElevenLabs vaqtincha to'xtatiladi va adminga Telegram'da xabar boradi.
// Kalit: process.env.ELEVENLABS_API_KEY — klientga, logga va javoblarga
// HECH QACHON chiqmaydi.
// ============================================================

/** @typedef {'female'|'male'} Gender */
/** @typedef {{ id: string, name: string, gender: Gender, hint?: string, custom?: boolean, builtin?: boolean, env?: boolean }} ElVoice */
/** @typedef {{ id: string, label: string, price: number, maxChars: number }} ElModel */
/** @typedef {'auth'|'perm'|'credits'|'voice'|'libvoice'|'model'|'plan'|'rate'|'server'|'timeout'|'network'|'toolong'|'invalid'|'bad_audio'|'blocked'|'limit'|'budget'|'config'|'empty'|'other'} ElErrorKind */
/** @typedef {{ mp3: string, url: string|null, cached: boolean, chars: number, truncated: boolean, model: string, voiceId: string }} ElSpeech */

const API_BASE = () => (process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io').replace(/\/+$/, '');
const TIMEOUT_MS = () => Math.min(110000, Math.max(5000, Number(process.env.ELEVENLABS_TIMEOUT_MS) || 55000));
const OUTPUT_FORMAT = () => (/^mp3_\d{5}_\d{2,3}$/.test(process.env.ELEVENLABS_OUTPUT_FORMAT || '') ? process.env.ELEVENLABS_OUTPUT_FORMAT : 'mp3_44100_64');

/** O'zbek tilini qo'llab-quvvatlaydigan modellar (narx — API sahifasi, 1000 belgi, $). */
/** @type {ElModel[]} */
export const EL_MODELS = [
  { id: 'eleven_v3', label: 'Eleven v3 — ifodali (tavsiya)', price: 0.08, maxChars: 5000 },
  { id: 'eleven_v4', label: 'Eleven v4 — eng yangi', price: 0.08, maxChars: 5000 },
  { id: 'eleven_v3_conversational', label: 'v3 Conversational — tez, arzon', price: 0.04, maxChars: 5000 },
  { id: 'eleven_v4_turbo', label: 'v4 Turbo — tez, arzon', price: 0.04, maxChars: 5000 },
];
const DEFAULT_MODEL = 'eleven_v3';

/**
 * O'zbekcha ovozlar (ElevenLabs ovoz kutubxonasi, o'zbek tili bo'yicha eng ko'p
 * ishlatiladiganlari). Admin panelda yashirish, standartni almashtirish va
 * yangi ovoz qo'shish mumkin.
 * @type {ElVoice[]}
 */
export const EL_VOICES = [
  { id: 'dQR1p9Ft6NUixxE7xn1l', name: 'Dilzoda', gender: 'female', hint: 'iliq, mayin va samimiy' },
  { id: 'be8NaFhayAGetAu9Itv2', name: 'Laylo', gender: 'female', hint: 'ishonchli, jonli hikoyachi' },
  { id: 'agoC45V78njTIxYzwmSb', name: 'Davronbek', gender: 'male', hint: 'aniq talaffuz, ishonchli diktor' },
  { id: 'xYNr7ASOv9x4zO9QtMy8', name: 'Akmal', gender: 'male', hint: 'doʻstona ustoz, jonli' },
  { id: 'cfWx14ZbaEUT4BjIA5tH', name: 'Mirjalol', gender: 'male', hint: 'sokin va professional' },
  { id: '9TwIsobDB8LwfbmaVTlt', name: 'Farruh', gender: 'male', hint: 'past, iliq tembr' },
];
export const EL_DEFAULT = { female: 'dQR1p9Ft6NUixxE7xn1l', male: 'agoC45V78njTIxYzwmSb' };

const DAY_SEC = 24 * 60 * 60;
const STATS_TTL = 120 * DAY_SEC;
const CACHE_TTL = 30 * DAY_SEC;
const CACHE_INLINE_MAX = 450_000; // Redis'da base64 bo'lib saqlanadigan eng katta MP3 (bayt)

const K = {
  all: 'tg:el:s:all',
  day: (d) => `tg:el:s:d:${d}`,
  usersChars: 'tg:el:s:uc',
  usersGen: 'tg:el:s:ug',
  userDay: (d) => `tg:el:s:ud:${d}`,
  ulim: 'tg:el:ulim',
  errors: 'tg:el:err',
  block: 'tg:el:block',
  blockNote: 'tg:el:block:note',
  badVoice: (id) => `tg:el:badv:${id}`,
  badVoiceNote: (id) => `tg:el:badv:note:${id}`,
  budgetNote: (d) => `tg:el:budget:note:${d}`,
  cache: (k) => `tg:el:c:${k}`,
};

// ------------------------------------------------------------
// Sozlanganlik
// ------------------------------------------------------------
export function elevenKey() {
  return String(process.env.ELEVENLABS_API_KEY || '').trim();
}

export function isElevenConfigured() {
  return Boolean(elevenKey());
}

/** ElevenLabs ishlatiladimi: kalit bor va admin o'chirmagan. */
export function elevenEnabled(settings) {
  return isElevenConfigured() && settings?.elevenlabs?.enabled !== false;
}

/** Ishlatiladigan model: admin tanlovi -> ELEVENLABS_MODEL_ID -> eleven_v3. */
export function elevenModel(settings) {
  const ids = EL_MODELS.map((m) => m.id);
  const admin = settings?.elevenlabs?.model;
  if (admin && ids.includes(admin)) return admin;
  const env = String(process.env.ELEVENLABS_MODEL_ID || '').trim();
  return ids.includes(env) ? env : DEFAULT_MODEL;
}

/** 1000 belgi narxi ($): admin kiritgan bo'lsa — o'sha, aks holda model narxi. */
export function elevenPricePer1k(settings) {
  const p = Number(settings?.elevenlabs?.pricePer1k);
  if (Number.isFinite(p) && p > 0) return p;
  return EL_MODELS.find((m) => m.id === elevenModel(settings))?.price ?? 0.08;
}

function isVoiceId(v) {
  return typeof v === 'string' && EL_VOICE_ID_RE.test(v);
}

function envVoiceId() {
  const v = String(process.env.ELEVENLABS_VOICE_ID || '').trim();
  return isVoiceId(v) ? v : '';
}

// ------------------------------------------------------------
// Ovozlar katalogi
// ------------------------------------------------------------
/**
 * Hozir tanlash mumkin bo'lgan ovozlar: admin qo'shganlari + o'rnatilganlar
 * (+ ELEVENLABS_VOICE_ID), yashirilganlarsiz.
 * @returns {ElVoice[]}
 */
export function elevenCatalog(settings) {
  const s = settings?.elevenlabs || {};
  const hidden = new Set(Array.isArray(s.hidden) ? s.hidden : []);
  const out = [];
  const seen = new Set();
  const add = (v, extra) => {
    if (!v || !isVoiceId(v.id) || seen.has(v.id) || hidden.has(v.id)) return;
    if (v.gender !== 'female' && v.gender !== 'male') return;
    seen.add(v.id);
    out.push({ id: v.id, name: String(v.name || 'Ovoz').slice(0, 40), gender: v.gender, hint: String(v.hint || '').slice(0, 80), ...extra });
  };
  for (const v of Array.isArray(s.voices) ? s.voices : []) add(v, { custom: true });
  for (const v of EL_VOICES) add(v, { builtin: true });
  const env = envVoiceId();
  if (env && !seen.has(env)) {
    // Katalogda bo'lmagan ovoz — jinsini bilmaymiz, "ayol" (standart jins) qatoriga qo'yiladi.
    add({ id: env, name: 'Standart ovoz', gender: 'female', hint: 'ELEVENLABS_VOICE_ID' }, { env: true });
  }
  return out;
}

/** { female: ElVoice[], male: ElVoice[] } */
export function elevenVoicesByGender(settings) {
  const all = elevenCatalog(settings);
  return { female: all.filter((v) => v.gender === 'female'), male: all.filter((v) => v.gender === 'male') };
}

/** @returns {ElVoice|null} */
export function findElevenVoice(id, settings) {
  if (!isVoiceId(id)) return null;
  return elevenCatalog(settings).find((v) => v.id === id) || null;
}

/**
 * Jins uchun standart ovoz: admin tanlovi -> ELEVENLABS_VOICE_ID (shu jinsdagi) ->
 * o'rnatilgan standart -> shu jinsdagi birinchi ovoz.
 * @param {Gender} gender
 * @returns {string|null}
 */
export function elevenDefaultVoice(gender, settings) {
  const cat = elevenCatalog(settings);
  const byId = new Map(cat.map((v) => [v.id, v]));
  const admin = settings?.elevenlabs?.[gender];
  if (admin && byId.get(admin)?.gender === gender) return admin;
  const env = envVoiceId();
  if (env && byId.get(env)?.gender === gender) return env;
  if (byId.has(EL_DEFAULT[gender])) return EL_DEFAULT[gender];
  return cat.find((v) => v.gender === gender)?.id || null;
}

// ------------------------------------------------------------
// Xatolar
// ------------------------------------------------------------
export class ElevenError extends Error {
  /**
   * @param {ElErrorKind} kind
   * @param {string} message
   * @param {{ status?: number, code?: string, param?: string, limit?: number }} [extra]
   */
  constructor(kind, message, extra = {}) {
    super(message);
    this.name = 'ElevenError';
    this.kind = kind;
    this.status = extra.status || 0;
    this.code = extra.code || '';
    this.param = extra.param || '';
    if (extra.limit != null) this.limit = extra.limit;
  }
}

const RETRYABLE = new Set(['rate', 'server', 'network', 'bad_audio']);

/** API javobidagi xatoni turga ajratadi. */
function classify(status, detail) {
  const d = detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : {};
  const code = String(d.code || d.status || '').toLowerCase();
  const msg = `${code} ${String(d.message || (typeof detail === 'string' ? detail : '')).toLowerCase()}`;
  if (/missing_permissions|insufficient_permissions/.test(code)) return 'perm';
  if (/quota_exceeded|insufficient_credits|credits? (are|is) (exhausted|insufficient)|not enough credits/.test(msg)) return 'credits';
  if (status === 402) return 'credits';
  if (/voice_not_found|invalid_voice_id|voice_access_denied/.test(code)) return /library|free|subscri|upgrade|tier/.test(msg) ? 'libvoice' : 'voice';
  if (/model_not_found|unsupported_model|model_access_denied/.test(code)) return 'model';
  if (/text_too_long|max_character/.test(msg)) return 'toolong';
  if (status === 401) return 'auth';
  if (status === 403) {
    if (/voice|library/.test(msg)) return /library|free|subscri|upgrade|tier/.test(msg) ? 'libvoice' : 'voice';
    return 'plan';
  }
  if (status === 404) return /model/.test(msg) ? 'model' : 'voice';
  if (status === 429) return code === 'daily_generation_limit_reached' ? 'credits' : 'rate';
  if (status >= 500) return 'server';
  if (status === 400 || status === 422) {
    if (/library|free users|subscription_required|upgrade/.test(msg)) return 'libvoice';
    return 'invalid';
  }
  return 'other';
}

/** Admin uchun tushunarli izoh (foydalanuvchiga ko'rsatilmaydi). */
export function adminErrorText(err) {
  const k = err?.kind;
  const map = {
    auth: "API kalit notoʻgʻri yoki oʻchirilgan — Vercel'dagi ELEVENLABS_API_KEY ni tekshiring.",
    perm: "Kalitda «Text to Speech» ruxsati yoʻq — ElevenLabs → Developers → API Keys'da ruxsat bering.",
    credits: 'ElevenLabs kreditlari tugagan — tarifni oshiring yoki keyingi davrni kuting.',
    libvoice: 'Bu ovoz kutubxonadan: bepul ElevenLabs tarifida API orqali ishlamaydi (Starter yoki yuqori tarif kerak) yoki egasi ovozni yopgan.',
    voice: 'Ovoz topilmadi yoki unga ruxsat yoʻq — boshqa ovozni tanlang.',
    model: 'Model mavjud emas yoki tarifingizda ruxsat yoʻq — boshqa modelni tanlang.',
    plan: 'ElevenLabs tarifingiz bu imkoniyatga ruxsat bermaydi.',
    rate: 'ElevenLabs band (bir vaqtdagi soʻrovlar chegarasi) — oʻzi oʻtib ketadi.',
    server: 'ElevenLabs serverida vaqtinchalik xato.',
    timeout: 'ElevenLabs belgilangan vaqtda javob bermadi.',
    network: "ElevenLabs'ga ulanib boʻlmadi (tarmoq).",
    toolong: 'Matn model uchun juda uzun.',
    bad_audio: 'ElevenLabs notoʻgʻri audio qaytardi.',
    config: 'ELEVENLABS_API_KEY sozlanmagan.',
  };
  return map[k] || String(err?.message || err || 'Nomaʼlum xato').slice(0, 300);
}

// ------------------------------------------------------------
// Yordamchilar
// ------------------------------------------------------------
function parse(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function norm(email) {
  return String(email || '').trim().toLowerCase();
}

/** Toshkent vaqti bo'yicha kun (UTC+5) — "kunlik" limitlar mahalliy yarim tunda yangilanadi. */
export function elevenDay(date = new Date()) {
  return new Date(date.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function lastDays(n) {
  const out = [];
  const now = Date.now();
  for (let i = n - 1; i >= 0; i--) out.push(elevenDay(new Date(now - i * DAY_SEC * 1000)));
  return out;
}

/** MP3 ekanini tekshiradi (ID3 sarlavha yoki MPEG kadr sinxroni). */
export function isMp3(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

/** Matnni gap oxirida kesadi (max belgigacha). */
export function clampSpeechText(text, max) {
  const t = String(text || '').trim();
  if (t.length <= max) return { text: t, truncated: false };
  const slice = t.slice(0, max);
  const m = slice.match(/^[\s\S]*[.!?…](?=\s|$)/);
  const cut = m && m[0].length >= max * 0.5 ? m[0] : slice.replace(/\s+\S*$/, '');
  return { text: (cut || slice).trim(), truncated: true };
}

/**
 * Matn tili ('uz' | 'ru' | 'en' | null). Asosiy til — o'zbek: aniq bo'lmasa 'uz'.
 * ElevenLabs'ga language_code sifatida beriladi (talaffuz va raqamlarni o'qish uchun).
 */
export function detectSpeechLang(text) {
  const t = String(text || '');
  const cyr = (t.match(/[\u0400-\u04FF]/g) || []).length;
  const lat = (t.match(/[A-Za-z]/g) || []).length;
  if (!cyr && !lat) return null;
  if (cyr > lat) return /[ўқғҳЎҚҒҲ]/.test(t) ? 'uz' : 'ru';
  const w = ` ${t.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/[^a-z' ]+/g, ' ')} `;
  const uz = (w.match(/ (va|bu|men|sen|siz|biz|ular|uchun|bilan|emas|ham|lekin|yoki|nima|qanday|qilib|kerak|bor|yo'q|juda|endi|salom|rahmat|assalomu) /g) || []).length + (w.match(/[og]'[a-z]/g) || []).length;
  const en = (w.match(/ (the|and|is|are|you|to|of|in|it|that|this|for|with|what|how|was|have) /g) || []).length;
  return en > uz && en >= 2 ? 'en' : 'uz';
}

// Gemini rejissyori teglari -> ElevenLabs audio teglari.
const INLINE_TAGS = {
  laugh: '[laughs]',
  laughter: '[laughs]',
  chuckle: '[chuckles]',
  giggle: '[giggles]',
  sigh: '[sighs]',
  gasp: '[gasps]',
  sob: '[sobs]',
  exhales: '[exhales]',
  phew: '[exhales]',
  whispering: '[whispers]',
  'short pause': '…',
  'long pause': '… …',
};

// Bo'lak ohangi (ingliz tilidagi qisqa tavsif) -> bitta audio teg.
const STYLE_TAGS = [
  [/whisper/i, '[whispers]'],
  [/angr|furious|raised voice|irritat|annoy/i, '[angry]'],
  [/sad|sorrow|grief|melanchol|tearful|crying|sob/i, '[sad]'],
  [/excit|joy|happy|cheer|delight|enthusias|thrill/i, '[excited]'],
  [/surpris|amaz|astonish|shock/i, '[surprised]'],
  [/fear|scared|afraid|anxious|nervous|tense/i, '[nervous]'],
  [/sarcas|ironic/i, '[sarcastic]'],
  [/playful|teas|mischiev|humor|funny/i, '[playfully]'],
  [/curious|wonder/i, '[curious]'],
  [/tender|gentle|soft|caring|reassur|empath/i, '[softly]'],
  [/serious|grave|solemn|calm|composed/i, '[calmly]'],
];

/** Jonli suhbat kayfiyati -> javob ohangi. */
export const MOOD_TAGS = { sad: '[softly]', tired: '[calmly]', angry: '[calmly]', happy: '[cheerfully]', neutral: '' };

function styleTag(style) {
  const s = String(style || '').trim();
  if (!s || s === STYLE.expressive || s === STYLE.narrator) return '';
  for (const [re, tag] of STYLE_TAGS) if (re.test(s)) return tag;
  return '';
}

function convertInline(text) {
  return sanitizeTags(text)
    .replace(/<([a-z][a-z -]{0,22}[a-z])>/gi, (m, name) => ` ${INLINE_TAGS[name.toLowerCase()] ?? ''} `)
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Rejissyor bo'laklari ([{ text, style }]) -> ElevenLabs matni (audio teglar bilan).
 * Teg faqat ohang o'zgarganda qo'yiladi — ortiqcha belgi (pul) sarflanmaydi.
 */
export function toElevenText(segments, { tags = true } = {}) {
  const parts = [];
  let prev = '';
  for (const seg of segments || []) {
    const body = tags ? convertInline(seg?.text) : stripTags(seg?.text);
    if (!body) continue;
    const tag = tags ? styleTag(seg?.style) : '';
    parts.push(tag && tag !== prev ? `${tag} ${body}` : body);
    if (tag) prev = tag;
  }
  return parts.join(' ').replace(/\s{2,}/g, ' ').trim();
}

function cacheKey(parts) {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'toshkentgpt';
  return crypto.createHmac('sha256', secret).update(['v1', ...parts].join('\u0001')).digest('hex').slice(0, 40);
}

// ------------------------------------------------------------
// REST (SDK'siz — yangi kutubxona qo'shilmaydi)
// ------------------------------------------------------------
async function readError(res) {
  const raw = await res.text().catch(() => '');
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const detail = data?.detail ?? data ?? raw.slice(0, 300);
  const d = detail && typeof detail === 'object' && !Array.isArray(detail) ? detail : {};
  const list = Array.isArray(detail) ? detail : null; // 422 validatsiya: [{ loc, msg }]
  const message = String(d.message || list?.[0]?.msg || (typeof detail === 'string' ? detail : '') || res.statusText || 'Xato').slice(0, 300);
  const kind = classify(res.status, detail);
  return new ElevenError(kind, message, {
    status: res.status,
    code: String(d.code || d.status || '').slice(0, 60),
    param: String(d.param || (list?.[0]?.loc ? list[0].loc[list[0].loc.length - 1] : '') || ''),
  });
}

function networkError(err) {
  if (err instanceof ElevenError) return err;
  const name = err?.name || '';
  if (name === 'TimeoutError' || name === 'AbortError') return new ElevenError('timeout', 'ElevenLabs javob bermadi (vaqt tugadi)');
  return new ElevenError('network', String(err?.message || err || 'tarmoq xatosi').slice(0, 200));
}

/** JSON so'rov (hisob, ovozlar ro'yxati). */
async function elJson(path, { method = 'GET', body, timeoutMs = 10000 } = {}) {
  const key = elevenKey();
  if (!key) throw new ElevenError('config', 'ELEVENLABS_API_KEY sozlanmagan');
  let res;
  try {
    res = await fetch(`${API_BASE()}${path}`, {
      method,
      headers: { 'xi-api-key': key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) throw await readError(res);
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new ElevenError('invalid', 'ElevenLabs notoʻgʻri javob qaytardi');
  return data;
}

/**
 * Bitta TTS so'rovi -> { buf, chars }.
 * Javob tekshiriladi: 200, audio turi, haqiqiy MP3 baytlari.
 */
async function ttsOnce({ text, voiceId, model, lang }) {
  const key = elevenKey();
  if (!key) throw new ElevenError('config', 'ELEVENLABS_API_KEY sozlanmagan');
  const url = `${API_BASE()}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${OUTPUT_FORMAT()}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model, ...(lang ? { language_code: lang } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS()),
      cache: 'no-store',
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) throw await readError(res);
  const type = String(res.headers.get('content-type') || '').toLowerCase();
  if (type && !/audio|mpeg|octet-stream/.test(type)) throw new ElevenError('bad_audio', `Kutilmagan javob turi: ${type.slice(0, 60)}`);
  let buf;
  try {
    buf = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    throw networkError(err);
  }
  if (buf.length < 400 || !isMp3(buf)) throw new ElevenError('bad_audio', 'Javobda MP3 audio yoʻq');
  const billed = Number(res.headers.get('x-character-count'));
  return { buf, chars: Number.isFinite(billed) && billed > 0 ? billed : text.length };
}

/** Ko'pi bilan 1 marta qayta urinish (faqat vaqtinchalik xatolarda); til kodi rad etilsa — usiz. */
async function ttsWithRetry(args) {
  let langDropped = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ttsOnce(langDropped ? { ...args, lang: null } : args);
    } catch (err) {
      const e = networkError(err);
      if (attempt === 0 && args.lang && e.kind === 'invalid' && /language/i.test(`${e.param} ${e.message}`)) {
        langDropped = true;
        continue;
      }
      if (attempt === 0 && RETRYABLE.has(e.kind)) {
        await new Promise((r) => setTimeout(r, e.kind === 'rate' ? 1500 : 800));
        continue;
      }
      throw e;
    }
  }
  throw new ElevenError('server', 'ElevenLabs javob bermadi');
}

// ------------------------------------------------------------
// To'xtatish (circuit breaker), yomon ovozlar
// ------------------------------------------------------------
let memBlock = null; // Redis yo'q bo'lsa
const BLOCK_SECONDS = { auth: 3600, perm: 3600, credits: 1800, model: 3600, plan: 1800, config: 600 };

/** @returns {Promise<{ kind: string, reason: string, at: string, until: string }|null>} */
export async function getElevenBlock() {
  const redis = getRedis();
  if (!redis) return memBlock && Date.parse(memBlock.until) > Date.now() ? memBlock : null;
  return parse(await redis.get(K.block).catch(() => null));
}

async function setBlock(err) {
  const seconds = BLOCK_SECONDS[err.kind];
  if (!seconds) return;
  const rec = { kind: err.kind, reason: adminErrorText(err), detail: String(err.message || '').slice(0, 200), at: new Date().toISOString(), until: new Date(Date.now() + seconds * 1000).toISOString() };
  const redis = getRedis();
  if (!redis) {
    memBlock = rec;
    return;
  }
  await redis.set(K.block, JSON.stringify(rec), { ex: seconds }).catch(() => {});
  const first = await redis.set(K.blockNote, '1', { nx: true, ex: seconds }).catch(() => null);
  if (first) {
    notifyAdminText(
      `⚠️ ToshkentGPT: ElevenLabs ovozi vaqtincha toʻxtatildi (${Math.round(seconds / 60)} daqiqa)\n\n${rec.reason}\n\nShu vaqtda foydalanuvchilar standart (Gemini) ovozini oladi. Tuzatgach: admin panel → Ovoz → «Qayta yoqish».\n\nElevenLabs javobi: ${rec.detail}`
    ).catch(() => {});
  }
}

export async function clearElevenBlock() {
  memBlock = null;
  const redis = getRedis();
  if (!redis) return;
  await redis.del(K.block, K.blockNote).catch(() => {});
}

async function isBadVoice(voiceId) {
  const redis = getRedis();
  if (!redis) return false;
  return Boolean(await redis.get(K.badVoice(voiceId)).catch(() => null));
}

async function markBadVoice(voiceId, err) {
  const redis = getRedis();
  if (!redis) return;
  await redis.set(K.badVoice(voiceId), JSON.stringify({ kind: err.kind, at: new Date().toISOString() }), { ex: 3600 }).catch(() => {});
  const first = await redis.set(K.badVoiceNote(voiceId), '1', { nx: true, ex: 6 * 3600 }).catch(() => null);
  if (first) {
    notifyAdminText(`⚠️ ToshkentGPT: ElevenLabs ovozi ishlamadi (${voiceId})\n\n${adminErrorText(err)}\n\nBu ovoz 1 soatga chetga olindi — foydalanuvchilar standart ovozni oladi. Admin panel → Ovoz boʻlimida boshqa ovozni tanlang.`).catch(() => {});
  }
}

/** Admin "Qayta yoqish" bosganda: to'xtatish va yomon ovoz belgilari tozalanadi. */
export async function clearElevenVoiceMarks(ids = []) {
  const redis = getRedis();
  if (!redis) return;
  const keys = ids.filter(isVoiceId).flatMap((id) => [K.badVoice(id), K.badVoiceNote(id)]);
  if (keys.length) await redis.del(...keys).catch(() => {});
}

// ------------------------------------------------------------
// Limitlar
// ------------------------------------------------------------
/**
 * Foydalanuvchining bugungi limiti: alohida qo'yilgan bo'lsa — o'sha, aks holda tarifi bo'yicha.
 * @returns {Promise<number>}
 */
export async function elevenUserLimit(email, planId, settings) {
  const s = settings?.elevenlabs || {};
  const redis = getRedis();
  const custom = redis && email ? await redis.hget(K.ulim, norm(email)).catch(() => null) : null;
  if (custom !== null && custom !== undefined && custom !== '' && Number.isFinite(Number(custom))) return Math.max(0, Number(custom));
  const daily = s.daily || {};
  const v = Number(daily[planId] ?? daily.lite ?? 0);
  return Number.isFinite(v) ? Math.max(0, v) : 0;
}

/** 1 ta joy band qiladi: { ok, limit, used }. Limitdan oshsa — qaytaradi. */
async function reserveQuota(email, planId, settings) {
  const redis = getRedis();
  const limit = await elevenUserLimit(email, planId, settings);
  if (!redis || !email) return { ok: limit > 0, limit, used: 0 };
  if (!(limit > 0)) return { ok: false, limit: 0, used: 0 };
  const key = K.userDay(elevenDay());
  const used = Number(await redis.zincrby(key, 1, norm(email)));
  if (used === 1) await redis.expire(key, 3 * DAY_SEC).catch(() => {});
  if (used > limit) {
    await redis.zincrby(key, -1, norm(email)).catch(() => {});
    return { ok: false, limit, used: used - 1 };
  }
  return { ok: true, limit, used };
}

/** Foydalanuvchi bugun nechta ElevenLabs audio oldi (Toshkent kuni). */
export async function elevenUserToday(email) {
  const redis = getRedis();
  if (!redis || !email) return 0;
  return num(await redis.zscore(K.userDay(elevenDay()), norm(email)).catch(() => 0));
}

async function releaseQuota(email) {
  const redis = getRedis();
  if (!redis || !email) return;
  await redis.zincrby(K.userDay(elevenDay()), -1, norm(email)).catch(() => {});
}

/** Sayt bo'yicha kunlik belgilar byudjeti yetadimi. */
async function withinBudget(chars, settings) {
  const budget = Number(settings?.elevenlabs?.dailyBudget) || 0;
  if (!(budget > 0)) return true;
  const redis = getRedis();
  if (!redis) return true;
  const day = elevenDay();
  const used = Number(await redis.hget(K.day(day), 'chars').catch(() => 0)) || 0;
  if (used + chars <= budget) return true;
  const first = await redis.set(K.budgetNote(day), '1', { nx: true, ex: 2 * DAY_SEC }).catch(() => null);
  if (first) {
    notifyAdminText(
      `ℹ️ ToshkentGPT: ElevenLabs kunlik byudjeti tugadi (${used.toLocaleString('ru-RU')} / ${budget.toLocaleString('ru-RU')} belgi).\n\nErtagacha foydalanuvchilar standart (Gemini) ovozini oladi. Byudjetni admin panel → Ovoz boʻlimida oshirish mumkin.`
    ).catch(() => {});
  }
  return false;
}

// ------------------------------------------------------------
// Statistika (faqat sonlar; matn saqlanmaydi)
// ------------------------------------------------------------
async function recordStat({ email, chars = 0, ok = true, hit = false, fallback = false, error = null, voiceId = '', channel = '' }) {
  try {
    const redis = getRedis();
    if (!redis) return;
    const day = K.day(elevenDay());
    const mail = norm(email);
    const p = redis.pipeline();
    const inc = (field, by = 1) => {
      p.hincrby(K.all, field, by);
      p.hincrby(day, field, by);
    };
    if (hit) inc('hit');
    if (fallback) inc('fb');
    if (ok && !hit && chars > 0) {
      inc('gen');
      inc('chars', Math.round(chars));
      if (mail) {
        p.zincrby(K.usersChars, Math.round(chars), mail);
        p.zincrby(K.usersGen, 1, mail);
      }
    }
    if (error) {
      inc('err');
      p.lpush(
        K.errors,
        JSON.stringify({
          t: new Date().toISOString(),
          kind: error.kind || 'other',
          status: error.status || 0,
          code: error.code || '',
          message: String(error.message || '').slice(0, 240),
          voice: voiceId || '',
          channel: channel || '',
          email: maskEmail(mail),
        })
      );
      p.ltrim(K.errors, 0, 49);
    }
    p.expire(day, STATS_TTL);
    await p.exec();
  } catch (err) {
    console.warn('[elevenlabs] statistika yozilmadi:', err?.message || err);
  }
}

/** speakAs Gemini'ga o'tganda chaqiradi (statistika uchun). */
export function recordElevenFallback(email) {
  return recordStat({ email, fallback: true, ok: false });
}

// ------------------------------------------------------------
// Kesh
// ------------------------------------------------------------
async function cacheGet(key) {
  const redis = getRedis();
  if (!redis) return null;
  const rec = parse(await redis.get(K.cache(key)).catch(() => null));
  if (!rec) return null;
  if (typeof rec.b64 === 'string' && rec.b64.length > 100) return { mp3: rec.b64, url: null };
  if (typeof rec.url === 'string' && /^https:\/\//.test(rec.url)) {
    try {
      const r = await fetch(rec.url, { signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (isMp3(buf)) return { mp3: buf.toString('base64'), url: rec.url };
      }
    } catch {
      // fayl o'chgan / tarmoq — keshni tashlab, qaytadan yaratamiz
    }
    await redis.del(K.cache(key)).catch(() => {});
  }
  return null;
}

async function cachePut(key, buf) {
  const redis = getRedis();
  if (!redis) return null;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { put } = await import('@vercel/blob');
      const blob = await put(`tts-cache/${key}.mp3`, buf, { access: 'public', contentType: 'audio/mpeg', addRandomSuffix: false, allowOverwrite: true });
      await redis.set(K.cache(key), JSON.stringify({ url: blob.url }), { ex: CACHE_TTL });
      return blob.url;
    } catch (err) {
      console.warn("[elevenlabs] Blob keshiga yozilmadi:", err?.message || err);
    }
  }
  if (buf.length <= CACHE_INLINE_MAX) {
    await redis.set(K.cache(key), JSON.stringify({ b64: buf.toString('base64') }), { ex: 7 * DAY_SEC }).catch(() => {});
  }
  return null;
}

// ------------------------------------------------------------
// Asosiy funksiya
// ------------------------------------------------------------
/**
 * Matn -> MP3 (ElevenLabs). Muvaffaqiyatsiz bo'lsa ElevenError tashlaydi —
 * chaqiruvchi (voice.js) Gemini ovoziga o'tadi.
 *
 * @param {object} o
 * @param {any} [o.ai] — Gemini klienti (hissiyot "rejissyori" uchun; bo'lmasa oddiy o'qiladi)
 * @param {string} o.text — o'qiladigan matn (Gemini tayyorlagan)
 * @param {string} o.voiceId — ElevenLabs ovoz ID'si
 * @param {boolean} [o.expressive] — Gemini matnni hissiyot bo'laklariga ajratsinmi
 * @param {string} [o.style] — umumiy ohang (inglizcha, rejissyorga)
 * @param {string} [o.tag] — tayyor audio teg (jonli suhbat kayfiyati, masalan '[softly]')
 * @param {string|null} [o.lang] — 'uz' | 'ru' | 'en' (berilmasa — matndan aniqlanadi)
 * @param {object} o.settings — getSettings() natijasi
 * @param {string} [o.email]
 * @param {string} [o.planId] — 'lite' | 'pro' | 'max' | 'promax'
 * @param {string} [o.channel] — statistika uchun: web | telegram | voice | admin
 * @param {boolean} [o.skipQuota] — namunalar va admin sinovi (foydalanuvchi limitiga kirmaydi)
 * @returns {Promise<ElSpeech>}
 */
export async function elevenSpeech(o) {
  const s = o.settings?.elevenlabs || {};
  if (!isElevenConfigured()) throw new ElevenError('config', 'ELEVENLABS_API_KEY sozlanmagan');
  if (!isVoiceId(o.voiceId)) throw new ElevenError('voice', 'Ovoz ID notoʻgʻri');
  const model = elevenModel(o.settings);
  const modelMax = EL_MODELS.find((m) => m.id === model)?.maxChars || 5000;
  const raw = String(o.text || '').trim();
  if (!raw) throw new ElevenError('empty', "O'qiladigan matn bo'sh");

  const cap = Math.min(modelMax, Math.max(100, Number(s.maxChars) || 3000));
  const { text, truncated } = clampSpeechText(raw, cap);
  const lang = o.lang === null ? null : o.lang || detectSpeechLang(text);
  const tagsOn = s.tags !== false;
  const mode = o.expressive && tagsOn ? 'e' : o.tag && tagsOn ? `t${o.tag}` : 'p';

  // 1) Kesh — bir xil matn uchun qayta pul to'lanmaydi.
  const key = cacheKey([model, o.voiceId, mode, lang || '', OUTPUT_FORMAT(), text]);
  const hit = await cacheGet(key).catch(() => null);
  if (hit) {
    await recordStat({ email: o.email, hit: true, ok: true, voiceId: o.voiceId, channel: o.channel });
    return { ...hit, cached: true, chars: 0, truncated, model, voiceId: o.voiceId };
  }

  // 2) To'xtatilganmi (kalit/kredit muammosi) yoki ovoz vaqtincha chetga olinganmi.
  const block = await getElevenBlock();
  if (block) throw new ElevenError('blocked', block.reason || 'ElevenLabs vaqtincha toʻxtatilgan');
  if (await isBadVoice(o.voiceId)) throw new ElevenError('voice', 'Ovoz vaqtincha chetga olingan');

  // 3) Foydalanuvchi limiti.
  let reserved = false;
  if (!o.skipQuota) {
    const q = await reserveQuota(o.email, o.planId || 'lite', o.settings);
    if (!q.ok) throw new ElevenError('limit', 'Bugungi ovoz limiti tugadi', { limit: q.limit });
    reserved = true;
  }

  try {
    // 4) Matnni tayyorlash: Gemini (rejissyor) hissiyot bo'laklari -> audio teglar.
    let finalText;
    if (mode === 'e' && o.ai) {
      const plan = await planSpeech(o.ai, text, { style: o.style || STYLE.expressive });
      finalText = toElevenText(plan.segments, { tags: true });
    } else if (mode.startsWith('t')) {
      finalText = `${o.tag} ${stripTags(text)}`;
    } else {
      finalText = stripTags(sanitizeTags(text));
    }
    if (finalText.length > modelMax) finalText = stripTags(text).slice(0, modelMax);
    if (!finalText) throw new ElevenError('empty', "O'qiladigan matn bo'sh");

    // 5) Sayt bo'yicha kunlik byudjet.
    if (!(await withinBudget(finalText.length, o.settings))) throw new ElevenError('budget', 'Kunlik byudjet tugadi');

    // 6) ElevenLabs.
    const { buf, chars } = await ttsWithRetry({ text: finalText, voiceId: o.voiceId, model, lang });
    await recordStat({ email: o.email, chars, ok: true, voiceId: o.voiceId, channel: o.channel });
    const url = await cachePut(key, buf).catch(() => null);
    return { mp3: buf.toString('base64'), url: url || null, cached: false, chars, truncated, model, voiceId: o.voiceId };
  } catch (err) {
    if (reserved) await releaseQuota(o.email);
    const e = err instanceof ElevenError ? err : networkError(err);
    if (!['budget', 'empty'].includes(e.kind)) {
      await recordStat({ email: o.email, ok: false, error: e, voiceId: o.voiceId, channel: o.channel });
      console.warn(`[elevenlabs] ${e.kind} ${e.status || ''} ${e.code || ''}: ${String(e.message).slice(0, 160)}`);
    }
    if (BLOCK_SECONDS[e.kind]) await setBlock(e);
    else if (e.kind === 'voice' || e.kind === 'libvoice') await markBadVoice(o.voiceId, e);
    throw e;
  }
}

// ------------------------------------------------------------
// Admin uchun
// ------------------------------------------------------------
let accountCache = null;

/** ElevenLabs hisobi: tarif, ishlatilgan / limit belgilar (5 daqiqa keshlanadi). */
export async function elevenAccount({ fresh = false } = {}) {
  if (!isElevenConfigured()) return { configured: false };
  if (!fresh && accountCache && Date.now() - accountCache.at < 5 * 60 * 1000) return accountCache.value;
  let value;
  try {
    const d = await elJson('/v1/user/subscription', { timeoutMs: 8000 });
    value = {
      configured: true,
      ok: true,
      tier: String(d.tier || ''),
      status: String(d.status || ''),
      used: Number(d.character_count) || 0,
      limit: Number(d.character_limit) || 0,
      resetAt: Number(d.next_character_count_reset_unix) > 0 ? new Date(Number(d.next_character_count_reset_unix) * 1000).toISOString() : null,
    };
  } catch (err) {
    const e = networkError(err);
    // Kalit faqat TTS uchun cheklangan bo'lishi mumkin — bu xato emas.
    value = { configured: true, ok: e.kind === 'perm', restricted: e.kind === 'perm', kind: e.kind, error: e.kind === 'perm' ? 'Kalit cheklangan: obuna maʼlumotini koʻrishga ruxsat yoʻq (ovoz yaratish ishlaydi).' : adminErrorText(e) };
  }
  accountCache = { at: Date.now(), value };
  return value;
}

/** Hisobdagi ovozlar (My Voices). */
export async function elevenAccountVoices() {
  const d = await elJson('/v2/voices?page_size=100&include_total_count=false', { timeoutMs: 12000 });
  return (Array.isArray(d.voices) ? d.voices : []).slice(0, 100).map((v) => ({
    id: String(v.voice_id || ''),
    name: String(v.name || '').slice(0, 60),
    gender: v.labels?.gender === 'male' ? 'male' : v.labels?.gender === 'female' ? 'female' : '',
    language: String(v.labels?.language || v.verified_languages?.[0]?.language || ''),
    category: String(v.category || ''),
    preview: typeof v.preview_url === 'string' && /^https:\/\//.test(v.preview_url) ? v.preview_url : '',
  })).filter((v) => isVoiceId(v.id));
}

/** Ovoz kutubxonasidan qidirish (standart: o'zbek tili). */
export async function elevenLibraryVoices({ gender = '', search = '', language = 'uz' } = {}) {
  const q = new URLSearchParams({ page_size: '30', sort: 'usage_character_count_1y' });
  if (language) q.set('language', String(language).slice(0, 5));
  if (gender === 'male' || gender === 'female') q.set('gender', gender);
  if (search) q.set('search', String(search).slice(0, 60));
  const d = await elJson(`/v1/shared-voices?${q.toString()}`, { timeoutMs: 12000 });
  return (Array.isArray(d.voices) ? d.voices : []).slice(0, 30).map((v) => ({
    id: String(v.voice_id || ''),
    name: String(v.name || '').slice(0, 60),
    gender: v.gender === 'male' ? 'male' : v.gender === 'female' ? 'female' : '',
    age: String(v.age || ''),
    description: String(v.description || '').slice(0, 220),
    preview: typeof v.preview_url === 'string' && /^https:\/\//.test(v.preview_url) ? v.preview_url : '',
    usage: Number(v.usage_character_count_1y) || 0,
  })).filter((v) => isVoiceId(v.id));
}

/** Foydalanuvchiga alohida kunlik limit (null — tarif bo'yicha). */
export async function setElevenUserLimit(email, limit) {
  const redis = getRedis();
  if (!redis) throw new Error('Redis ulanmagan');
  const e = norm(email);
  if (!e || !e.includes('@')) throw new Error('Email notoʻgʻri');
  if (limit === null || limit === '' || limit === undefined) {
    await redis.hdel(K.ulim, e);
    return null;
  }
  const n = Math.round(Number(limit));
  if (!Number.isFinite(n) || n < 0 || n > 10000) throw new Error('Limit 0 dan 10 000 gacha boʻlsin');
  await redis.hset(K.ulim, { [e]: String(n) });
  return n;
}

export async function clearElevenErrors() {
  const redis = getRedis();
  if (redis) await redis.del(K.errors).catch(() => {});
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pairs(flat) {
  const out = [];
  const arr = Array.isArray(flat) ? flat : [];
  for (let i = 0; i + 1 < arr.length; i += 2) out.push([String(arr[i]), num(arr[i + 1])]);
  return out;
}

function hashStats(h) {
  const o = h && typeof h === 'object' ? h : {};
  return { gen: num(o.gen), chars: num(o.chars), err: num(o.err), hit: num(o.hit), fb: num(o.fb) };
}

/** Admin panel statistikasi: jami, bugun, 30 kun, foydalanuvchilar, xatolar, taxminiy xarajat. */
export async function elevenStats(settings) {
  const redis = getRedis();
  const price = elevenPricePer1k(settings);
  const empty = { gen: 0, chars: 0, err: 0, hit: 0, fb: 0 };
  if (!redis) return { redis: false, price, total: empty, today: empty, month: empty, days: [], users: [], errors: [], block: memBlock };
  const dates = lastDays(30);
  const today = dates[dates.length - 1];
  const p = redis.pipeline();
  p.hgetall(K.all);
  for (const d of dates) p.hgetall(K.day(d));
  p.zrange(K.usersChars, 0, 49, { rev: true, withScores: true });
  p.zrange(K.userDay(today), 0, 199, { rev: true, withScores: true });
  p.lrange(K.errors, 0, 29);
  p.get(K.block);
  p.hgetall(K.ulim);
  const r = await p.exec();
  let i = 0;
  const total = hashStats(r[i++]);
  const days = dates.map((date) => ({ date, ...hashStats(r[i++]) }));
  const top = pairs(r[i++]);
  const todayMap = new Map(pairs(r[i++]));
  const errors = (Array.isArray(r[i]) ? r[i] : []).map(parse).filter(Boolean);
  i++;
  const block = parse(r[i++]);
  const custom = r[i++] || {};

  const emails = top.map(([e]) => e);
  let gens = [];
  if (emails.length) {
    const p2 = redis.pipeline();
    for (const e of emails) p2.zscore(K.usersGen, e);
    gens = await p2.exec().catch(() => []);
  }
  const users = top.map(([email, chars], j) => {
    const c = custom?.[email];
    return {
      email,
      chars,
      gen: num(gens[j]),
      today: num(todayMap.get(email)),
      limit: c === undefined || c === null || c === '' ? null : num(c),
      cost: Math.round(((chars / 1000) * price) * 100) / 100,
    };
  });
  const sum = (list) => list.reduce((a, d) => ({ gen: a.gen + d.gen, chars: a.chars + d.chars, err: a.err + d.err, hit: a.hit + d.hit, fb: a.fb + d.fb }), { ...empty });
  const month = sum(days);
  const cost = (chars) => Math.round(((chars / 1000) * price) * 100) / 100;
  return {
    redis: true,
    price,
    total: { ...total, cost: cost(total.chars) },
    today: { ...days[days.length - 1], cost: cost(days[days.length - 1].chars) },
    month: { ...month, cost: cost(month.chars) },
    days: days.slice(-14),
    users,
    errors,
    block,
  };
}
