// ============================================================
// v2.9.0: "Code" rejimi — umumiy sozlamalar (frontend ham, backend ham o'qiydi).
//
// Chat — savol-javob (hammasi serverda).
// Code — AI kod yozadi, uni foydalanuvchining O'Z kompyuteri (videokarta va
// protsessor) brauzer ichida ishga tushiradi va MP4 videoga aylantiradi.
// Og'ir ish serverga emas, foydalanuvchi qurilmasiga tushadi.
// ============================================================

/** Code qaysi tariflarda ochiq (to'langan yoki bonus kunlar — "active" rejim). */
export const CODE_PLANS = ['pro', 'max', 'promax'];

/** Kuniga nechta "kod yozish" (har biri — katta AI so'rovi). Tuzatish va o'zgartirish ham hisoblanadi. */
export const CODE_DAILY_LIMIT = { pro: 15, max: 40, promax: 100 };

export function codeLimitFor(planId) {
  return CODE_DAILY_LIMIT[planId] || 0;
}

/** Natija turlari. v3.0.0: "Kompyuter" — AI kompyuterning o'zida ishlaydi (ToshkentGPT ilovasi orqali). */
export const CODE_KINDS = [
  { id: 'video', label: '3D video', hint: 'Animatsiya → MP4' },
  { id: 'app', label: 'Interaktiv', hint: 'Oʻyin, sahna, sayt' },
  { id: 'computer', label: 'Kompyuter', hint: 'Ilova, sozlama, agent' },
];

// ---------------- v3.0.0: Kompyuter yordamchisi ----------------

/** Bitta vazifada AI ko'pi bilan nechta qadam (AI so'rovi) qila oladi. */
export const AGENT_MAX_STEPS = 40;

/** Kuniga jami qadamlar (har bir qadam — bitta AI so'rovi). Vazifaning o'zi Code limitidan 1 ta oladi. */
export const AGENT_DAILY_STEPS = { pro: 250, max: 600, promax: 1500 };

export function agentStepLimitFor(planId) {
  return AGENT_DAILY_STEPS[planId] || 0;
}

export const AGENT_MAX_PROMPT = 2000;

/** Kompyuter rejimidagi tayyor vazifalar (bosilsa maydonga tushadi). */
export const COMPUTER_IDEAS = [
  { tag: 'Tekshiruv', text: 'Kompyuterim nega sekin ishlayapti? Tekshirib, sababini va nima qilishni tushuntir' },
  { tag: 'Tartib', text: 'Yuklamalar (Downloads) papkasidagi fayllarni turlari boʻyicha papkalarga ajratib chiq' },
  { tag: 'Ilova', text: 'Telegram va brauzerni och' },
  { tag: 'Sozlama', text: 'Tungi rejimni (dark mode) yoq' },
  { tag: 'Dastur', text: 'VS Code dasturini oʻrnatib ber' },
  { tag: 'Disk', text: 'Diskimda eng koʻp joy egallayotgan 20 ta faylni top' },
  { tag: 'Agent', text: 'Har kuni soat 21:00 da Hujjatlar papkasining zaxira nusxasini oladigan agent yarat' },
  { tag: 'Loyiha', text: 'Menga oddiy shaxsiy sayt (portfolio) yaratib, brauzerda ochib ber' },
];

/** Video formatlari — render aynan shu o'lchamda (kadrma-kadr) bo'ladi. */
export const CODE_ASPECTS = {
  '9:16': { id: '9:16', label: '9:16', hint: 'Reels, Shorts', width: 1080, height: 1920 },
  '16:9': { id: '16:9', label: '16:9', hint: 'YouTube', width: 1920, height: 1080 },
  '1:1': { id: '1:1', label: '1:1', hint: 'Post', width: 1080, height: 1080 },
};

export const CODE_DURATIONS = [6, 8, 12, 15];
export const CODE_FPS = 30;
export const CODE_MAX_DURATION = 20;

/** Kod hajmi chegarasi (AI javobi va "o'zgartirish" uchun yuboriladigan joriy kod). */
export const CODE_MAX_HTML = 400_000;
export const CODE_MAX_PROMPT = 2000;

export function normalizeAspect(a) {
  return CODE_ASPECTS[a] ? a : '9:16';
}

export function normalizeDuration(d) {
  const n = Math.round(Number(d) || 8);
  return Math.min(CODE_MAX_DURATION, Math.max(3, n));
}

/** AI javobidan to'liq HTML hujjatni ajratib oladi (```html ... ``` yoki <!DOCTYPE ...). */
export function extractHtml(raw) {
  const text = String(raw || '');
  const fence = text.match(/```(?:html)?\s*\n([\s\S]*?)```/i);
  let html = fence ? fence[1] : '';
  if (!html) {
    const start = text.search(/<!DOCTYPE html|<html[\s>]/i);
    if (start >= 0) html = text.slice(start);
  }
  // Fence yopilmay qolgan bo'lsa (javob uzilgan) — ochilgan joydan oxirigacha.
  if (!html) {
    const open = text.match(/```(?:html)?\s*\n([\s\S]*)$/i);
    if (open) html = open[1];
  }
  html = html.trim();
  if (!/<html[\s>]|<!DOCTYPE html/i.test(html)) return '';
  const end = html.search(/<\/html>/i);
  if (end >= 0) html = html.slice(0, end + 7);
  return html;
}

/** <title> dan qisqa nom. */
export function titleFromHtml(html, fallback = 'Yangi loyiha') {
  const m = String(html || '').match(/<title>([^<]{1,80})<\/title>/i);
  return (m ? m[1].trim() : '') || fallback;
}

/** Tayyor g'oyalar (bosilsa so'rov maydoniga tushadi). */
export const CODE_IDEAS = [
  { kind: 'video', text: '«ToshkentGPT» yozuvi oltin 3D harflardan yigʻilib, atrofida nur aylanadi' },
  { kind: 'video', text: 'Kosmosda aylanayotgan sayyora, halqalari va uchib oʻtayotgan meteoritlar' },
  { kind: 'video', text: 'Telefon 360° aylanib, ekranida «Yangi chegirma −30%» chiqadi — mahsulot reklamasi' },
  { kind: 'video', text: 'Minglab zarrachalar birlashib «Xush kelibsiz» soʻzini hosil qiladi' },
  { kind: 'video', text: 'Neon shahar ustidan uchib oʻtish, kechki Toshkent kayfiyati' },
  { kind: 'app', text: 'Kubiklarni tutib olish oʻyini: tepadan tushayotgan kublarni savat bilan yigʻ, hisob va rekord' },
  { kind: 'app', text: 'Sichqoncha bilan aylantirsa boʻladigan 3D quyosh tizimi, har bir sayyora haqida maʼlumot' },
];
