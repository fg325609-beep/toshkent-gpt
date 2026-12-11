// ============================================================
// Brauzerda media tayyorlash (v2.6.0) — serverga kichik va to'g'ri
// formatda yuborish uchun:
//  * audioToWav24k — yozilgan yoki yuklangan ovozni (webm, m4a, mp3, ogg,
//    wav, video ichidagi ovoz...) 24 kHz mono 16-bit WAV'ga aylantiradi
//    (Google ovoz klonlash uchun tavsiya qiladigan format), boshidagi va
//    oxiridagi jimlikni kesadi, uzunligini cheklaydi;
//  * imageToJpegDataUrl — chek rasmini kichraytirib JPEG qiladi.
// Faqat brauzerda ishlaydi ('use client' komponentlardan chaqiriladi).
// ============================================================

const TARGET_RATE = 24000;

function getAudioContextClass() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

async function decode(arrayBuffer) {
  const Ctx = getAudioContextClass();
  if (!Ctx) throw new Error('Brauzeringiz audio bilan ishlay olmaydi — Chrome yoki Safari’ning yangi versiyasidan foydalaning.');
  const ctx = new Ctx();
  try {
    return await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
      if (p && typeof p.then === 'function') p.then(resolve, reject);
    });
  } finally {
    ctx.close?.().catch?.(() => {});
  }
}

async function resampleMono(audioBuffer) {
  const OfflineCtx = typeof window !== 'undefined' ? window.OfflineAudioContext || window.webkitOfflineAudioContext : null;
  const length = Math.max(1, Math.ceil(audioBuffer.duration * TARGET_RATE));
  if (!OfflineCtx) {
    // Juda eski brauzer: birinchi kanalni o'sha chastotada olamiz.
    return { data: audioBuffer.getChannelData(0), rate: audioBuffer.sampleRate };
  }
  const offline = new OfflineCtx(1, length, TARGET_RATE);
  const src = offline.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(offline.destination); // ko'p kanal avtomatik monoga aralashtiriladi
  src.start(0);
  const rendered = await offline.startRendering();
  return { data: rendered.getChannelData(0), rate: TARGET_RATE };
}

function trimSilence(data, rate, threshold = 0.012, padSec = 0.15) {
  const win = Math.max(1, Math.round(rate * 0.02));
  const loud = (i) => {
    let peak = 0;
    for (let j = i; j < Math.min(data.length, i + win); j++) peak = Math.max(peak, Math.abs(data[j]));
    return peak > threshold;
  };
  let start = 0;
  while (start < data.length && !loud(start)) start += win;
  let end = data.length;
  while (end > start && !loud(Math.max(start, end - win))) end -= win;
  const pad = Math.round(rate * padSec);
  return data.subarray(Math.max(0, start - pad), Math.min(data.length, end + pad));
}

function stats(data) {
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > peak) peak = v;
    sum += v * v;
  }
  return { peak, rms: Math.sqrt(sum / Math.max(1, data.length)) };
}

function encodeWav(data, rate) {
  const bytes = 44 + data.length * 2;
  const buf = new ArrayBuffer(bytes);
  const v = new DataView(buf);
  const str = (o, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, bytes - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, data.length * 2, true);
  let o = 44;
  for (let i = 0; i < data.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, data[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

function toBase64(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

/**
 * Blob/File -> { base64, seconds, peak, rms, url } — 24 kHz mono 16-bit WAV.
 * maxSeconds dan uzun bo'lsa — boshidan shuncha olinadi.
 */
export async function audioToWav24k(blob, { maxSeconds = 30 } = {}) {
  const decoded = await decode(await blob.arrayBuffer());
  const { data, rate } = await resampleMono(decoded);
  let clip = trimSilence(data, rate);
  const max = Math.round(maxSeconds * rate);
  if (clip.length > max) clip = clip.subarray(0, max);
  const wav = encodeWav(clip, rate);
  const { peak, rms } = stats(clip);
  return {
    base64: toBase64(wav),
    seconds: clip.length / rate,
    peak,
    rms,
    url: URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })),
  };
}

/** Rasm -> kichraytirilgan JPEG data URL (chek uchun). */
export async function imageToJpegDataUrl(file, { maxSide = 1600, quality = 0.82 } = {}) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('Chek rasm boʻlishi kerak (skrinshot yoki foto).');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Rasmni ochib boʻlmadi — boshqa formatda (JPG/PNG) yuklang.'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let q = quality;
    let out = canvas.toDataURL('image/jpeg', q);
    while (out.length > 1_900_000 && q > 0.45) {
      q -= 0.12;
      out = canvas.toDataURL('image/jpeg', q);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
