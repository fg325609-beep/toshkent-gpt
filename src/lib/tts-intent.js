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
const VERB = `(aylantir|o${AP}gir|qilib|qil\\b|qilin|chiqarib|chiqar\\b|solib|o${AP}qib|aytib|айлантир|ўгир|қилиб|ўқиб)[^\\s:]*`;
const NOUN = '(ovozga|ovozli|ovozda|ovoz\\s+qilib|ovoz\\s+qil|audioga|audio|tovushga|mp3|овозга|овозли|аудио)';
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
  const t = String(text || '').trim();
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
