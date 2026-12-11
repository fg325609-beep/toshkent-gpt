import crypto from 'node:crypto';
import lamejs from '@breezystack/lamejs';
import { withRetry, isQuotaError, isTransientError, coolDown, isCooling } from './ai-generation';

// ============================================================
// Matnni ovozga aylantirish (TTS) — v2.6.0 (qayta yozildi).
//
// MUAMMO (v2.4.1–2.5.0): ko'rsatma matn bilan BIRGA yuborilardi
// ("Quyidagi matnni ... o'qib ber: <matn>"). Gemini 3.8 TTS esa matnni
// SO'ZMA-SO'Z o'qiydi — natijada har bir audio boshida ko'rsatmaning
// o'zi ham o'qilardi, faqat bitta ayol ovozi bor edi va ohang bir xil edi.
//
// YECHIM (Google'ning Gemini 3.8 TTS qo'llanmasi bo'yicha):
//  * Interactions API: `text` — faqat o'qiladigan matn; ohang/emotsiya
//    alohida `speech_metadata.style` maydonida (o'qilmaydi).
//  * Emotsiya: tez "rejissyor" modeli matnni ma'nosiga qarab bo'laklarga
//    ajratadi va har biriga ohang beradi (xursand, xafa, hayron, jahl...),
//    kerak joyda <laugh>, <sigh>, <short pause> kabi belgilar qo'yadi.
//    So'zlar o'zgarmaganini tekshiramiz — o'zgarsa, oddiy o'qishga o'tamiz.
//  * Ovozlar: ayol va erkak (bir nechta tanlov) + foydalanuvchining
//    o'z klon ovozi (voice-clone.js, pullik).
//  * Kvota (429) bo'lsa — kutmasdan keyingi TTS modeliga o'tiladi
//    (har bir modelning limiti alohida).
// ============================================================

const API_ROOT = () => (process.env.GOOGLE_GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');

const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
// Zaxira ovoz modellari — har birining kvotasi alohida.
export const TTS_CHAIN = [
  ...new Set(
    [TTS_MODEL, 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', ...(process.env.GEMINI_TTS_FALLBACK_MODELS || 'gemini-3.1-flash-tts-preview').split(',')]
      .map((x) => x.trim())
      .filter(Boolean)
  ),
];

/** 3.8 va undan yangi TTS modellari: style/teglar va klon ovozlarni qo'llab-quvvatlaydi. */
export function isModernTtsModel(model) {
  return /gemini-(3\.(8|9)|[4-9](\.\d+)?)[-.]/.test(String(model || ''));
}

// ------------------------------------------------------------
// Ovozlar katalogi (Google'ning tayyor ovozlari). Har bir ovoz barcha
// tillarda gapiradi — tilni model matndan o'zi aniqlaydi.
// ------------------------------------------------------------
export const VOICES = {
  female: [
    { id: 'Kore', hint: 'aniq va ishonchli' },
    { id: 'Sulafat', hint: 'iliq va mehribon' },
    { id: 'Leda', hint: 'yosh va jonli' },
    { id: 'Achernar', hint: 'mayin va sokin' },
  ],
  male: [
    { id: 'Charon', hint: 'salmoqli, diktor' },
    { id: 'Achird', hint: 'samimiy, doʻstona' },
    { id: 'Puck', hint: 'quvnoq va jonli' },
    { id: 'Algenib', hint: 'boʻgʻiqroq, jiddiy' },
  ],
};
export const DEFAULT_VOICE = { female: process.env.GEMINI_TTS_VOICE || 'Kore', male: process.env.GEMINI_TTS_VOICE_MALE || 'Charon' };
const ALL_PREBUILT = new Set([...VOICES.female, ...VOICES.male].map((v) => v.id));

export function isPrebuiltVoice(name) {
  return ALL_PREBUILT.has(String(name || ''));
}

/** Ovoz qaysi jinsga tegishli ('female' | 'male' | null). */
export function voiceGender(name) {
  if (VOICES.female.some((v) => v.id === name)) return 'female';
  if (VOICES.male.some((v) => v.id === name)) return 'male';
  return null;
}

/**
 * 'female' | 'male' | aniq ovoz nomi -> Google ovoz nomi.
 * settings.voice.female / .male — admin panelida tanlangan standart ovozlar.
 */
export function resolvePrebuiltVoice(choice, settings) {
  if (isPrebuiltVoice(choice)) return choice;
  const gender = choice === 'male' ? 'male' : 'female';
  const fromSettings = settings?.voice?.[gender];
  return isPrebuiltVoice(fromSettings) && voiceGender(fromSettings) === gender ? fromSettings : DEFAULT_VOICE[gender];
}

// Ohanglar (inglizcha — Google'ning ko'rsatmasi bo'yicha style ingliz tilida eng yaxshi ishlaydi).
export const STYLE = {
  expressive: 'natural, warm and expressive',
  narrator: 'clear, warm and natural, like a friendly narrator',
};

// ------------------------------------------------------------
// Gemini REST (Interactions va Voices). SDK versiyasiga bog'liq emas.
// ------------------------------------------------------------
export function geminiKey() {
  return process.env.GEMINI_API_KEY || '';
}

/** Kalitning qisqa izi — klon ovoz qaysi kalit (loyiha) bilan yaratilganini bilish uchun. */
export function keyFingerprint(key = geminiKey()) {
  return key ? crypto.createHash('sha256').update(key).digest('hex').slice(0, 12) : '';
}

export async function geminiRest(path, { method = 'POST', body, timeoutMs = 120000 } = {}) {
  const key = geminiKey();
  if (!key) throw new Error("API kalit sozlanmagan (GEMINI_API_KEY yo'q)");
  const res = await fetch(`${API_ROOT()}/v1beta/${path}`, {
    method,
    headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const apiErr = data?.error || {};
    const err = new Error(`${res.status} ${apiErr.status || ''} ${apiErr.message || raw.slice(0, 300) || res.statusText}`.replace(/\s+/g, ' ').trim());
    err.status = res.status;
    err.code = apiErr.status || null;
    err.apiMessage = apiErr.message || '';
    throw err;
  }
  return data;
}

// ------------------------------------------------------------
// Audio: javobdan audio blokini topish, WAV/L16 -> PCM, PCM -> MP3.
// ------------------------------------------------------------
function findAudioBlock(data) {
  if (data?.output_audio?.data) return data.output_audio;
  let found = null;
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 8) return;
    if (Array.isArray(node)) {
      for (const x of node) visit(x, depth + 1);
      return;
    }
    if (node.type === 'audio' && typeof node.data === 'string' && node.data.length > 0) found = node; // oxirgisi olinadi
    for (const v of Object.values(node)) if (v && typeof v === 'object') visit(v, depth + 1);
  };
  visit(data?.steps || data?.outputs || data, 0);
  return found;
}

/** WAV (RIFF) bo'lsa sarlavhani olib tashlaydi; aks holda xom 16-bit PCM deb qabul qiladi. */
export function decodeAudio(buffer, mimeType, fallbackRate = 24000) {
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE') {
    let off = 12;
    let sampleRate = fallbackRate;
    let channels = 1;
    let bits = 16;
    while (off + 8 <= buffer.length) {
      const id = buffer.toString('ascii', off, off + 4);
      const size = buffer.readUInt32LE(off + 4);
      const start = off + 8;
      if (id === 'fmt ' && start + 16 <= buffer.length) {
        channels = buffer.readUInt16LE(start + 2);
        sampleRate = buffer.readUInt32LE(start + 4);
        bits = buffer.readUInt16LE(start + 14);
      } else if (id === 'data') {
        let pcm = buffer.subarray(start, Math.min(buffer.length, start + size));
        if (bits !== 16) throw new Error(`Kutilmagan audio formati (${bits}-bit)`);
        if (channels > 1) pcm = downmix(pcm, channels);
        return { pcm, sampleRate };
      }
      off = start + size + (size % 2);
    }
    throw new Error("WAV faylda audio ma'lumot topilmadi");
  }
  const rate = /rate=(\d+)/.exec(mimeType || '');
  return { pcm: buffer, sampleRate: rate ? Number(rate[1]) : fallbackRate };
}

function downmix(pcm, channels) {
  const frames = Math.floor(pcm.length / (2 * channels));
  const out = Buffer.alloc(frames * 2);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += pcm.readInt16LE((i * channels + c) * 2);
    out.writeInt16LE(Math.round(sum / channels), i * 2);
  }
  return out;
}

/** Xom 16-bit PCM -> MP3 baytlari. */
export function pcmToMp3(pcm, sampleRate, kbps = 64) {
  const sampleCount = Math.floor(pcm.length / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) samples[i] = pcm.readInt16LE(i * 2);
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, kbps);
  const chunks = [];
  for (let i = 0; i < samples.length; i += 1152) {
    const buf = encoder.encodeBuffer(samples.subarray(i, i + 1152));
    if (buf.length > 0) chunks.push(Buffer.from(buf));
  }
  const end = encoder.flush();
  if (end.length > 0) chunks.push(Buffer.from(end));
  return Buffer.concat(chunks);
}

function silence(ms, sampleRate) {
  return Buffer.alloc(Math.round((ms / 1000) * sampleRate) * 2);
}

// ------------------------------------------------------------
// Emotsiya "rejissyori": matnni ma'nosiga qarab bo'laklarga ajratadi.
// ------------------------------------------------------------
const TAGS = ['laugh', 'laughter', 'chuckle', 'giggle', 'sigh', 'gasp', 'breath', 'short pause', 'long pause', 'sob', 'exhales', 'phew', 'tsk', 'whispering', 'cheer'];
const TAG_RE = /<([a-z][a-z -]{0,22}[a-z])>/gi;
const MAX_SEGMENTS = 14;

/** Teglarni tozalaydi: ruxsat etilmaganlarini olib tashlaydi. */
export function sanitizeTags(text) {
  return String(text || '')
    .replace(TAG_RE, (m, name) => (TAGS.includes(name.toLowerCase()) ? `<${name.toLowerCase()}>` : ' '))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function stripTags(text) {
  return String(text || '').replace(/<([a-z][a-z -]{0,22}[a-z])>/gi, ' ').replace(/\s+/g, ' ').trim();
}

/** Solishtirish uchun: faqat harf va raqamlar (tinish belgilari, apostroflar va teglarsiz). */
export function lettersOnly(text) {
  return stripTags(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ʻʼ‘’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function cleanStyle(style) {
  const s = String(style || '')
    .replace(/[^\p{L}\p{N} ,.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  // Jins/yosh/aksentni style orqali o'zgartirmaymiz (Google tavsiyasi) — ovoz tanlovi buni hal qiladi.
  if (/\b(male|female|man|woman|boy|girl|accent|uzbek|russian|english)\b/i.test(s)) return STYLE.expressive;
  return s || STYLE.expressive;
}

function mergeSegments(segments) {
  const out = [];
  for (const s of segments) {
    const prev = out[out.length - 1];
    if (prev && prev.style === s.style) prev.text = `${prev.text} ${s.text}`.trim();
    else out.push({ ...s });
  }
  while (out.length > MAX_SEGMENTS) {
    // Eng qisqa qo'shni juftlikni birlashtiramiz.
    let best = 0;
    for (let i = 1; i < out.length - 1; i++) if (out[i].text.length + out[i + 1].text.length < out[best].text.length + out[best + 1].text.length) best = i;
    out.splice(best, 2, { text: `${out[best].text} ${out[best + 1].text}`.trim(), style: out[best].style });
  }
  return out;
}

const DIRECTOR_PROMPT = `You are the voice director for a text-to-speech narrator (the text is usually Uzbek, sometimes Russian or English).
Split the TRANSCRIPT into consecutive segments and give each one a short delivery style, so it sounds like a real, emotional human reading it, following the meaning of every sentence (joy, excitement, surprise, sadness, anger, fear, tenderness, humor, suspense, seriousness, irony...).

Rules:
- Copy the transcript EXACTLY: same words, same order, same spelling and punctuation. Do not add, remove, translate, correct or reorder anything. Joining all segment texts must give back the transcript.
- A segment is 1-3 sentences with the same emotion. Start a new segment only when the emotion or delivery really changes. At most ${MAX_SEGMENTS} segments.
- style: 2-8 English words for emotion + pace/energy, e.g. "joyful and excited, fast", "sad and quiet, slow", "angry, raised voice", "surprised", "warm and reassuring", "playful, teasing", "serious and calm", "tense whisper". Never mention gender, age, accent or language.
- You may insert a few inline vocal tags where a human would naturally make that sound: <laugh>, <chuckle>, <giggle>, <sigh>, <gasp>, <breath>, <short pause>, <long pause>, <sob>, <exhales>, <phew>, <tsk>. Put them between words, never instead of words. At most one tag per two sentences; none if the text is neutral.
- Output JSON only: {"segments":[{"text":"...","style":"..."}]}`;

/**
 * Matnni emotsiyali bo'laklarga ajratadi: [{ text, style }].
 * Har qanday muammoda (vaqt, xato, so'zlar o'zgargan) — bitta bo'lak qaytadi.
 */
export async function planSpeech(ai, text, { style = STYLE.expressive, timeoutMs = 9000 } = {}) {
  const raw = String(text || '').trim();
  const single = { segments: [{ text: sanitizeTags(raw), style: cleanStyle(style) }], planned: false };
  if (!raw || !ai || raw.length < 24) return single;
  const lite = process.env.GEMINI_TTS_DIRECTOR_MODEL || process.env.GEMINI_MODEL_LITE || 'gemini-3.5-flash-lite';
  try {
    const result = await Promise.race([
      withRetry(
        (model) =>
          ai.models.generateContent({
            model,
            contents: `${DIRECTOR_PROMPT}\n\nTRANSCRIPT:\n<<<\n${raw}\n>>>`,
            config: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: Math.min(8192, Math.round(raw.length * 1.2) + 600) },
          }),
        { model: lite }
      ),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    const out = String(result?.text || result?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    if (!out) return single;
    let parsed = null;
    try {
      parsed = JSON.parse(out);
    } catch {
      const m = out.match(/\{[\s\S]*\}/);
      if (m) parsed = JSON.parse(m[0]);
    }
    const segs = (Array.isArray(parsed?.segments) ? parsed.segments : [])
      .map((s) => ({ text: sanitizeTags(s?.text), style: cleanStyle(s?.style) }))
      .filter((s) => stripTags(s.text));
    if (!segs.length) return single;
    // So'zlar o'zgarmaganini tekshiramiz (teg va tinish belgilarisiz).
    if (lettersOnly(segs.map((s) => s.text).join(' ')) !== lettersOnly(raw)) return single;
    return { segments: mergeSegments(segs), planned: true };
  } catch (err) {
    console.warn('[TTS] rejissyor ishlamadi, oddiy o\'qish:', String(err?.message || err).slice(0, 200));
    return single;
  }
}

// ------------------------------------------------------------
// Sintez
// ------------------------------------------------------------
function ttsBody(model, segments, voice) {
  const modern = isModernTtsModel(model);
  const content = modern
    ? segments.map((s) => ({
        type: 'text',
        text: s.text,
        ...(s.style ? { annotations: [{ type: 'speech_metadata', style: s.style }] } : {}),
      }))
    : // Eski (preview) modellar teglarni tushunmasligi mumkin — faqat toza matn.
      [{ type: 'text', text: stripTags(segments.map((s) => s.text).join(' ')) }];
  return {
    model,
    input: [{ type: 'user_input', content }],
    response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
    generation_config: { speech_config: [{ voice }] },
  };
}

async function synthOnce(model, segments, voice) {
  const data = await geminiRest('interactions', { body: ttsBody(model, segments, voice), timeoutMs: 150000 });
  const block = findAudioBlock(data);
  if (!block?.data) throw new Error("Ovoz yaratib bo'lmadi — birozdan keyin qayta urinib ko'ring.");
  return decodeAudio(Buffer.from(block.data, 'base64'), block.mime_type || block.mimeType, Number(block.sample_rate) || 24000);
}

/** Bir nechta bo'lakli so'rov rad etilsa — har bo'lakni alohida aytib, ulaymiz. */
async function synthBySegment(model, segments, voice) {
  const parts = [];
  let rate = 24000;
  for (const seg of segments) {
    const { pcm, sampleRate } = await synthOnce(model, [seg], voice);
    rate = sampleRate;
    if (parts.length) parts.push(silence(140, rate));
    parts.push(pcm);
  }
  return { pcm: Buffer.concat(parts), sampleRate: rate };
}

function isBadRequest(err) {
  return err?.status === 400 || /INVALID_ARGUMENT/.test(String(err?.message || ''));
}

/**
 * Bo'laklarni ovozga aylantiradi: { pcm, sampleRate, model }.
 * models — sinab ko'riladigan modellar (klon ovoz faqat 3.8+ modellarda).
 */
export async function synthesize(segments, { voice, models } = {}) {
  const chain = (models && models.length ? models : TTS_CHAIN).filter(Boolean);
  const active = chain.filter((m) => !isCooling(`model:${m}`));
  const queue = active.length ? active : chain.slice(0, 1);
  let lastErr;
  for (const model of queue) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await synthOnce(model, segments, voice);
        return { ...out, model };
      } catch (err) {
        lastErr = err;
        if (isQuotaError(err)) {
          coolDown(`model:${model}`);
          console.warn(`[TTS] "${model}" kvotasi tugadi — keyingi modelga o'tilmoqda.`);
          break;
        }
        if (isBadRequest(err) && segments.length > 1) {
          // Model bir so'rovda bir nechta ohangni qabul qilmadi — bo'laklab aytamiz.
          try {
            const out = await synthBySegment(model, segments, voice);
            return { ...out, model };
          } catch (err2) {
            lastErr = err2;
            if (isQuotaError(err2)) {
              coolDown(`model:${model}`);
              break;
            }
            throw err2;
          }
        }
        if (err?.status === 404 && /model/i.test(String(err.message))) {
          coolDown(`model:${model}`, 60 * 60 * 1000);
          break;
        }
        if (isTransientError(err) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        if (isTransientError(err)) break;
        throw err;
      }
    }
  }
  throw lastErr || new Error("Ovoz yaratib bo'lmadi — birozdan keyin qayta urinib ko'ring.");
}

/**
 * Matn -> MP3 (base64).
 * opts: { voice: 'Kore' | 'voice_...' , style, expressive (emotsiya rejissyori), models, segments }
 * Eski chaqiruvlar uchun: uchinchi argument satr bo'lsa — style sifatida olinadi.
 */
export async function generateSpeechMp3(ai, text, opts = {}) {
  const o = typeof opts === 'string' ? { style: opts } : opts || {};
  const clean = String(text || '').trim();
  if (!clean) throw new Error("O'qiladigan matn bo'sh.");
  const plan = o.segments
    ? { segments: o.segments }
    : o.expressive
      ? await planSpeech(ai, clean, { style: o.style || STYLE.expressive })
      : { segments: [{ text: sanitizeTags(clean), style: cleanStyle(o.style || STYLE.narrator) }] };
  const voice = o.voice || DEFAULT_VOICE.female;
  const { pcm, sampleRate } = await synthesize(plan.segments, { voice, models: o.models });
  return pcmToMp3(pcm, sampleRate).toString('base64');
}

/**
 * Ovoz uchun matnni tayyorlash: imlo xatolarini tuzatadi va tinish belgilarini
 * qo'yadi ("salommler bolisjn" -> "salomlar bo'lsin"), so'zlarni o'zgartirmaydi.
 * Tez (lite model, 6 soniya chegarasi); bo'lmasa — matn o'zgarishsiz qaytadi.
 */
export async function polishForSpeech(ai, text) {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 1500) return raw;
  const lite = process.env.GEMINI_MODEL_LITE || 'gemini-3.5-flash-lite';
  try {
    const polished = await Promise.race([
      withRetry(
        async (model) => {
          const r = await ai.models.generateContent({
            model,
            contents: `Quyidagi matnni ovozda o'qish uchun tayyorla: imlo xatolarini tuzat (o'zbek lotin imlosida, masalan o' va g' harflari bilan), kerakli tinish belgilarini qo'y. So'zlarni almashtirma, qo'shimcha gap qo'shma, tarjima qilma. FAQAT tayyor matnni qaytar, izohsiz.\n\nMatn: ${raw}`,
            config: { maxOutputTokens: 1024, temperature: 0 },
          });
          return (r?.text || '').trim();
        },
        { model: lite }
      ),
      new Promise((resolve) => setTimeout(() => resolve(''), 6000)),
    ]);
    const clean = String(polished || '').replace(/^["«“]|["»”]$/g, '').trim();
    // Model "ijod" qilib yuborgan bo'lsa (uzunligi keskin o'zgargan) — asl matnni olamiz.
    if (!clean || clean.length > raw.length * 1.6 + 20 || clean.length < raw.length * 0.5) return raw;
    return clean;
  } catch {
    return raw;
  }
}

/**
 * Tayyor MP3'ni saqlash: Vercel Blob ulangan bo'lsa — havola (suhbat tarixida
 * og'irlik qilmaydi), aks holda base64.
 */
export async function storeSpeech(mp3Base64, { email } = {}) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { base64: mp3Base64 };
  try {
    const { put } = await import('@vercel/blob');
    const safe = String(email || 'user').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40);
    const blob = await put(`tts/${safe}/ovoz-${Date.now()}.mp3`, Buffer.from(mp3Base64, 'base64'), {
      access: 'public',
      contentType: 'audio/mpeg',
      addRandomSuffix: true,
    });
    return { url: blob.url };
  } catch (err) {
    console.warn('[TTS] Blob\'ga saqlab bo\'lmadi, base64 qaytariladi:', err?.message || err);
    return { base64: mp3Base64 };
  }
}
