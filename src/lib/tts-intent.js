// ============================================================
// "Ovozga aylantir" niyatini aniqlash (v2.4.1) — veb-chat ham, Telegram
// bot ham shu faylni ishlatadi. Brauzer/server kodi yo'q, faqat matn.
//
// Misollar:
//   "assalomu alaykum do'stlar : shu so'zni ovozga aylantirib ber"
//   "/ovoz Salom, bugun ajoyib kun!"
//   "shuni ovozli qilib ber"            -> oldingi AI javobi o'qiladi
//   "озвучь: Привет всем"               -> "Привет всем"
// ============================================================

const AP = "['ʻʼ’`‘]?"; // o'zbekcha tutuq belgisining barcha ko'rinishlari

export const TTS_COMMAND_RE = /^\/(ovoz|tts|audio)(?:\s+([\s\S]+))?$/i;

// Niyat: "<ovozga|ovozli|audio...> ... <aylantir|o'gir|qilib|...>"
const VERB = `(aylantir|o${AP}gir|qilib|qil\\b|qilin|chiqarib|chiqar\\b|solib|o${AP}qib|o${AP}qi(?!t)|aytib|gapir|айлантир|ўгир|қилиб|ўқиб|ўқи|гапир)[^\\s:]*`;
const NOUN = '(ovozga|ovozli|ovozda|ovozida|ovoz\\s+qilib|ovoz\\s+qil|audioga|audio|tovushga|mp3|овозга|овозли|овозда|овозида|аудио)';
export const TTS_INTENT_RE = new RegExp(
  [
    `${NOUN}(?:\\s+\\S+){0,2}?\\s+${VERB}`,
    'озвуч',
    'в\\s+голос',
    'голосом',
    'вслух',
    'в\\s+аудио',
    'text[\\s-]*to[\\s-]*speech',
    '\\btts\\b',
    'read\\s+(?:it\\s+|this\\s+)?(?:out\\s+)?aloud',
    'voice[\\s-]*over',
    '(?:turn|convert)\\b[\\s\\S]{0,30}\\b(?:into|to)\\s+(?:a\\s+)?(?:voice|audio|speech)',
  ].join('|'),
  'i'
);

// Ko'rsatma qismidagi "ishora" so'zlari — olib tashlanadi.
const FILLER_RE = new RegExp(
  `\\b(shu|shuni|shu\\s+so${AP}zni|shu\\s+sozi|so${AP}zni|sozni|sozi|gapni|matnni|tekstni|textni|bu|buni|mana|iltimos|menga|manga|ber|bering|qilib|qil|ni|please|this|it|это|пожалуйста|текст)\\b`,
  'gi'
);

export function isTtsRequest(text) {
  // "erkak ovozida", "mening ovozimda" kabi iboralar neytral "ovozda"ga almashtirilib tekshiriladi.
  const t = detectVoiceHint(String(text || '').trim()).text;
  if (!t) return false;
  if (TTS_COMMAND_RE.test(t)) return true;
  // Juda uzun matnlar (masalan maqola) ichida tasodifan "audio qil" bo'lsa —
  // bu odatda boshqa narsa so'rash; faqat qisqa ko'rsatmalarni ushlaymiz yoki
  // ko'rsatma ":" / yangi qator bilan ajratilgan bo'lsa.
  if (!TTS_INTENT_RE.test(t)) return false;
  return t.length <= 600 || /[:\n]/.test(t);
}

function stripInstruction(s) {
  return s
    .replace(new RegExp(TTS_INTENT_RE.source, 'gi'), ' ')
    .replace(FILLER_RE, ' ')
    .replace(/[:\-–—]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * O'qiladigan matnni ajratib oladi.
 * lastAssistant — "shuni ovozga aylantir" kabi ishora bo'lsa, oldingi AI javobi.
 * Qaytaradi: { text, source: 'command'|'quoted'|'split'|'inline'|'previous'|'none' }
 */
export function extractTtsText(rawText, lastAssistant = '') {
  const text = String(rawText || '').trim();

  const cmd = text.match(TTS_COMMAND_RE);
  if (cmd) {
    const body = (cmd[2] || '').trim();
    return body ? { text: body, source: 'command' } : { text: lastAssistant || '', source: lastAssistant ? 'previous' : 'none' };
  }

  const quoted = text.match(/["“«]([^"”»]{2,})["”»]/);
  if (quoted) return { text: quoted[1].trim(), source: 'quoted' };

  for (const sep of ['\n', ':', ' - ', ' — ']) {
    const idx = text.indexOf(sep);
    if (idx <= 0) continue;
    const a = text.slice(0, idx).trim();
    const b = text.slice(idx + sep.length).trim();
    const aIntent = TTS_INTENT_RE.test(a);
    const bIntent = TTS_INTENT_RE.test(b);
    if (bIntent && !aIntent && a) return { text: a, source: 'split' };
    if (aIntent && !bIntent && b) return { text: b, source: 'split' };
  }

  const rest = stripInstruction(text);
  if (rest.split(/\s+/).filter((w) => w.length > 1).length >= 3) return { text: rest, source: 'inline' };

  if (lastAssistant) return { text: lastAssistant, source: 'previous' };
  return { text: rest, source: rest ? 'inline' : 'none' };
}

/** Markdown belgilarini olib tashlaydi (kod bloki, havola, yulduzcha...). */
export function stripMarkdownForSpeech(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================
// v2.6.0: qaysi ovozda o'qish — "erkak ovozida", "ayol ovozida",
// "mening ovozimda" (klon), "/ovoz erkak <matn>", "мужским голосом",
// "in a male voice"... Ibora matndan olib tashlanadi (o'qilmaydi) va
// o'rniga neytral "ovozda" qo'yiladi — niyatni aniqlash buzilmasin.
// Faqat -da/-ga/bilan shakllari ushlanadi: "Erkak ovozi baland" yoki
// "Mening ovozim yo'qoldi" kabi oddiy gaplar ovoz tanlovi deb olinmaydi.
// ============================================================
const SUFFIX_UZ = '(?:da|ga|\\s+bilan)';
const VOICE_HINTS = [
  // klon (o'z ovozi)
  { voice: 'clone', re: new RegExp(`(?:mening|o${AP}z(?:im)?(?:ning)?)\\s+ovozim${SUFFIX_UZ}|\\bovozim(?:da|\\s+bilan)\\b|klon(?:langan)?\\s+ovoz(?:im)?${SUFFIX_UZ}`, 'gi'), token: ' ovozda ' },
  { voice: 'clone', re: /(?:менинг|ўз)\s+овозим(?:да|га|\s+билан)|овозимда/gi, token: ' овозда ' },
  { voice: 'clone', re: /(?:моим|своим)(?:\s+собственным)?\s+голосом/gi, token: ' голосом ' },
  { voice: 'clone', re: /\b(?:in|with)\s+my\s+(?:own\s+)?(?:cloned\s+)?voice\b/gi, token: ' voice over ' },
  // erkak
  { voice: 'male', re: new RegExp(`(?:erkak|yigit)(?:cha)?(?:\\s+kishi(?:ning)?)?\\s+ovoz(?:i)?${SUFFIX_UZ}`, 'gi'), token: ' ovozda ' },
  { voice: 'male', re: /(?:эркак|йигит)\S*(?:\s+киши\S*)?\s+овоз(?:и)?(?:да|га|\s+билан)/gi, token: ' овозда ' },
  { voice: 'male', re: /мужск\S*\s+голос\S*/gi, token: ' голосом ' },
  { voice: 'male', re: /\b(?:in|with)\s+(?:a\s+)?(?:male|man's|men's)\s+voice\b/gi, token: ' voice over ' },
  // ayol
  { voice: 'female', re: new RegExp(`(?:ayol|qiz)(?:cha)?(?:\\s+kishi(?:ning)?)?\\s+ovoz(?:i)?${SUFFIX_UZ}`, 'gi'), token: ' ovozda ' },
  { voice: 'female', re: /(?:аёл|қиз)\S*(?:\s+киши\S*)?\s+овоз(?:и)?(?:да|га|\s+билан)/gi, token: ' овозда ' },
  { voice: 'female', re: /женск\S*\s+голос\S*/gi, token: ' голосом ' },
  { voice: 'female', re: /\b(?:in|with)\s+(?:a\s+)?(?:female|woman's|women's)\s+voice\b/gi, token: ' voice over ' },
];

const CMD_VOICE_RE = /^\/(ovoz|tts|audio)\s+(erkak|ayol|klon|mening|men|male|female|me|эркак|аёл|муж|жен)\b[\s:,-]*/i;
const CMD_VOICE_MAP = { erkak: 'male', male: 'male', эркак: 'male', муж: 'male', ayol: 'female', female: 'female', аёл: 'female', жен: 'female', klon: 'clone', mening: 'clone', men: 'clone', me: 'clone' };

/**
 * Ovoz tanlovini aniqlaydi.
 * Qaytaradi: { voice: 'male'|'female'|'clone'|null, text } — text'da ibora olib tashlangan.
 */
export function detectVoiceHint(rawText) {
  let text = String(rawText || '');
  const cmd = text.match(CMD_VOICE_RE);
  if (cmd) {
    const voice = CMD_VOICE_MAP[cmd[2].toLowerCase()] || null;
    return { voice, text: `/${cmd[1]} ${text.slice(cmd[0].length)}`.trim() };
  }
  let voice = null;
  for (const h of VOICE_HINTS) {
    h.re.lastIndex = 0;
    if (h.re.test(text)) {
      if (!voice) voice = h.voice;
      h.re.lastIndex = 0;
      text = text.replace(h.re, h.token);
    }
  }
  return { voice, text: text.replace(/[ \t]{2,}/g, ' ').trim() };
}


// ============================================================
// v3.1.0: "ovozli javob ber" — savolga AI JAVOB yozadi, keyin u ovozga
// aylantiriladi (matnni so'zma-so'z o'qishdan farqi shu).
//   "Toshkent tarixi haqida ovozli aytib ber"       -> javob + ovoz
//   "ovozli javob ber: Toshkentda qayerga borsa bo'ladi?" -> javob + ovoz
//   "Salom do'stlar: shu so'zni ovozli aytib ber"   -> o'qish (bu yerga tushmaydi)
//   "/ovoz Salom"                                   -> o'qish
// ============================================================
const VA_NOUN = '(?:ovozli|ovozda|ovoz\\s+bilan|ovozga\\s+solib|audio|овозли|овозда|овоз\\s+билан)';
const VA_VERB = `(?:javob|tushuntir(?:ib|ing|gin)?|gapir(?:ib|ing|gin)?|ayt(?:ib|ing|gin)?|so${AP}zla(?:b|ng|gin)?|hikoya\\s+qil(?:ib|ing|gin)?|жавоб|тушунтир\\S*|гапир\\S*|айт\\S*)`;
const VA_END = '(?=$|[\\s,.:;!?—–-])';
const VOICE_ANSWER_RE = new RegExp(
  [
    `${VA_NOUN}\\s+(?:qilib\\s+)?${VA_VERB}${VA_END}`,
    `(?:javob|жавоб)(?:ni|ini|ingni|ни|ини|ингни)?\\s+(?:ham\\s+)?${VA_NOUN}${VA_END}`,
    'ответь\\s+голосом',
    'голосом\\s+(?:ответь|расскажи|объясни)',
    'голосов\\S*\\s+ответ',
    '(?:расскажи|объясни)\\s+голосом',
    '\\b(?:answer|reply|respond|explain|tell\\s+me)\\b[\\s\\S]{0,30}\\b(?:in|with|by)\\s+(?:a\\s+)?voice\\b',
    '\\bvoice\\s+(?:answer|reply)\\b',
  ].join('|'),
  'i'
);
const VA_STRONG_RE = /javob|tushuntir|жавоб|тушунтир|ответ|объясн|answer|reply|respond|explain/i;
const VA_QUESTION_RE = new RegExp(
  `\\?|haqida|haqda|nima|qanday|qanaqa|nega|nimaga|qachon|qayer|\\bkim\\b|qancha|nechta|o${AP}rgat|про\\s|что|как|почему|зачем|когда|где|\\babout\\b|\\bwhat\\b|\\bhow\\b|\\bwhy\\b|\\bwhen\\b|\\bwhere\\b`,
  'i'
);
const VA_STRIP_RE = new RegExp(
  `(?:\\b(?:menga|manga|iltimos)\\s+)?(?:${VOICE_ANSWER_RE.source})(?:\\s+(?:qilib|ber(?:ing|chi)?|please|пожалуйста))*`,
  'gi'
);

/**
 * "Ovozli javob" so'rovimi? Bo'lsa — { question, voice } (voice: 'male'|'female'|'clone'|null),
 * aks holda null (oddiy chat yoki matnni o'qish so'rovi).
 */
export function voiceAnswerQuestion(rawText) {
  const hint = detectVoiceHint(String(rawText || '').trim());
  const t = hint.text;
  if (!t || t.length > 2000 || TTS_COMMAND_RE.test(t)) return null;
  const m = t.match(VOICE_ANSWER_RE);
  if (!m) return null;
  if (!VA_STRONG_RE.test(m[0])) {
    // "…ni ovozli aytib ber": matn alohida berilgan bo'lsa (qo'shtirnoq, ":" , yangi qator) — bu o'qish.
    const ext = extractTtsText(t, '');
    if (['quoted', 'split', 'command'].includes(ext.source)) return null;
    if (!VA_QUESTION_RE.test(t)) return null;
  }
  const question = t
    .replace(VA_STRIP_RE, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s:;,.\-–—]+|[\s:;,\-–—]+$/g, '')
    .trim();
  if (question.split(/\s+/).filter((w) => w.length > 1).length < 2) return null;
  return { question, voice: hint.voice || null };
}
