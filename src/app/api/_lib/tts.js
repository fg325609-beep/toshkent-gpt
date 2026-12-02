import lamejs from '@breezystack/lamejs';
import { withRetry } from './ai-generation';
 
// ============================================================
// Matnni ovozga aylantirish (TTS). Brauzerning o'zidagi (Web Speech API)
// ovozlar qurilmadan-qurilmaga farq qiladi va "Toshkent shevasi"ni
// kafolatlay olmaydi — shu sabab Gemini'ning maxsus ovoz modeli
// ishlatiladi: BARCHA foydalanuvchilar uchun BIR XIL, doimiy ovoz.
// ============================================================
 
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
// Zaxira ovoz modellari — har birining bepul kvotasi alohida (v2.4.1).
const TTS_CHAIN = [
  ...new Set([TTS_MODEL, 'gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview', ...(process.env.GEMINI_TTS_FALLBACK_MODELS || '').split(',')]),
]
  .map((x) => x.trim())
  .filter(Boolean);
// Google'ning tayyor ovozlaridan biri — hech qachon o'zgarmaydi, shuning
// uchun har safar bir xil, tanish ovoz eshitiladi.
const VOICE_NAME = process.env.GEMINI_TTS_VOICE || 'Kore';
 
function parseSampleRate(mimeType) {
  const match = /rate=(\d+)/.exec(mimeType || '');
  return match ? Number(match[1]) : 24000;
}
 
/** Xom (raw) 16-bit PCM ma'lumotni (base64) haqiqiy MP3 fayl baytlariga aylantiradi. */
function pcmBase64ToMp3Buffer(base64Pcm, sampleRate) {
  const pcmBuffer = Buffer.from(base64Pcm, 'base64');
  const sampleCount = Math.floor(pcmBuffer.length / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = pcmBuffer.readInt16LE(i * 2);
  }
 
  const encoder = new lamejs.Mp3Encoder(1, sampleRate, 64);
  const chunks = [];
  const blockSize = 1152;
  for (let i = 0; i < samples.length; i += blockSize) {
    const chunk = samples.subarray(i, i + blockSize);
    const buf = encoder.encodeBuffer(chunk);
    if (buf.length > 0) chunks.push(Buffer.from(buf));
  }
  const end = encoder.flush();
  if (end.length > 0) chunks.push(Buffer.from(end));
 
  return Buffer.concat(chunks);
}
 
// Odatdagi ohang — chatdagi "ovozda eshitish" tugmasi shuni ishlatadi.
export const DEFAULT_TTS_STYLE = "o'zbek tilida, samimiy Toshkent koʻcha shevasida, tabiiy va issiq ohangda, shoshilmasdan";
 
/**
 * Berilgan matnni ovozga aylantiradi va MP3 formatida (base64) qaytaradi.
 *
 * styleHint — ohangni boshqarish uchun (masalan jonli suhbatda foydalanuvchi
 * siqilib turgan bo'lsa, sokin va mehribon ohangda o'qish uchun). Berilmasa
 * odatdagi Toshkentcha ohang ishlatiladi.
 */
export async function generateSpeechMp3(ai, text, styleHint) {
  // Gemini TTS "boshqariladigan" (controllable) — ya'ni matnning o'zida
  // uslub/shevani ko'rsatish orqali ohangni yo'naltirish mumkin.
  const styledPrompt = `Quyidagi matnni ${styleHint || DEFAULT_TTS_STYLE} o'qib ber: ${text}`;
 
  // Kvota tugasa (429) — kutmasdan keyingi ovoz modeliga o'tiladi.
  const part = await withRetry(
    async (model) => {
      const result = await ai.models.generateContent({
        model,
        contents: styledPrompt,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } },
          },
        },
      });
      const p = result?.candidates?.[0]?.content?.parts?.find((x) => x.inlineData?.data);
      if (!p) throw new Error("Ovoz yaratib bo'lmadi — birozdan keyin qayta urinib ko'r.");
      return p;
    },
    { chain: TTS_CHAIN }
  );
 
  const sampleRate = parseSampleRate(part.inlineData.mimeType);
  const mp3Buffer = pcmBase64ToMp3Buffer(part.inlineData.data, sampleRate);
  return mp3Buffer.toString('base64');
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
