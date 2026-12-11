// ============================================================
// Telegram Bot API bilan ishlash uchun yordamchi funksiyalar.
// Barcha so'rovlar to'g'ridan-to'g'ri Telegram serveriga (fetch orqali)
// yuboriladi — alohida kutubxona shart emas.
// ============================================================
 
// TELEGRAM_API_BASE — faqat sinov (test) uchun; odatda bo'sh qoladi.
export function telegramApiRoot() {
  return (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
}

function apiBase() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN .env.local'da sozlanmagan");
  return `${telegramApiRoot()}/bot${token}`;
}
 
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
 
/**
 * Oddiy markdown'ni (bot javoblarida ishlatiladigan) Telegram'ning HTML
 * formatiga o'giradi. To'liq markdown emas — eng ko'p uchraydigan
 * holatlar (qalin, kursiv, kod, sarlavha, ro'yxat) qamrab olinadi.
 */
export function markdownToTelegramHtml(md) {
  let text = escapeHtml(md);
  text = text.replace(/```[a-zA-Z]*\n?([\s\S]*?)```/g, (_, code) => `<pre>${code}</pre>`);
  text = text.replace(/^#{1,6}\s*(.+)$/gm, '<b>$1</b>');
  text = text.replace(/^[-*]\s+/gm, '• ');
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  text = text.replace(/\*([^*\n]+)\*/g, '<i>$1</i>');
  // [matn](https://...) havolalari — ilgari xom markdown ko'rinishida chiqar edi.
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  return text;
}

// ============================================================
// Foydalanuvchi yuborgan rasm/faylni Telegram serveridan yuklab olish.
// getFile -> file_path -> https://api.telegram.org/file/bot<token>/<path>
// Telegram 20 MB gacha fayl berishi mumkin; biz undan kichik chegara qo'yamiz.
// ============================================================
export const TELEGRAM_FILE_MAX_BYTES = 10 * 1024 * 1024;

export async function downloadTelegramFile(fileId) {
  const infoRes = await fetch(`${apiBase()}/getFile?file_id=${encodeURIComponent(fileId)}`);
  const info = await infoRes.json().catch(() => null);
  const filePath = info?.result?.file_path;
  if (!infoRes.ok || !filePath) {
    throw new Error("Faylni Telegram'dan olib bo'lmadi.");
  }
  if (info.result.file_size && info.result.file_size > TELEGRAM_FILE_MAX_BYTES) {
    throw new Error('Fayl juda katta (10 MB dan oshmasin).');
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const fileRes = await fetch(`${telegramApiRoot()}/file/bot${token}/${filePath}`, {
    signal: AbortSignal.timeout(30000),
  });
  if (!fileRes.ok) throw new Error("Faylni yuklab bo'lmadi.");
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  if (buffer.length > TELEGRAM_FILE_MAX_BYTES) throw new Error('Fayl juda katta (10 MB dan oshmasin).');
  return { buffer, filePath };
}
 
/**
 * Telegram xabar uzunligi 4096 belgi bilan cheklangan — kerak bo'lsa bo'lib yuboradi.
 * options.buttons — davom-savol tugmalari (reply keyboard): ['Savol 1', 'Savol 2'].
 *   Oxirgi bo'lakka biriktiriladi; bosilganda matn oddiy xabar sifatida keladi.
 */
export async function sendTelegramMessage(chatId, rawText, options = {}) {
  const text = rawText && rawText.trim() ? rawText : 'Javob kelmadi.';
  const chunks = [];
  let remaining = text;
  while (remaining.length > 3800) {
    chunks.push(remaining.slice(0, 3800));
    remaining = remaining.slice(3800);
  }
  chunks.push(remaining);
 
  const buttons = Array.isArray(options.buttons) ? options.buttons.filter(Boolean).slice(0, 3) : [];
  const replyMarkup = buttons.length
    ? { keyboard: buttons.map((b) => [{ text: String(b).slice(0, 60) }]), resize_keyboard: true, one_time_keyboard: true }
    : options.removeKeyboard
      ? { remove_keyboard: true }
      : undefined;
 
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const isLast = i === chunks.length - 1;
    const base = { chat_id: chatId, ...(isLast && replyMarkup ? { reply_markup: replyMarkup } : {}) };
    const res = await fetch(`${apiBase()}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...base, text: markdownToTelegramHtml(chunk), parse_mode: 'HTML' }),
    });
    if (!res.ok) {
      // HTML formatlash muammo qilsa (masalan yopilmagan teg), oddiy matn bilan qayta urinamiz.
      await fetch(`${apiBase()}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...base, text: chunk }),
      }).catch(() => {});
    }
  }
}
 
export async function sendTelegramPhoto(chatId, buffer, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption);
  form.append('photo', new Blob([buffer]), 'rasm.png');
  const res = await fetch(`${apiBase()}/sendPhoto`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Telegram sendPhoto xatosi: ${res.status}`);
}
 
/** Video yuborish (Telegram bot orqali 50 MB gacha). */
export async function sendTelegramVideo(chatId, buffer, filename, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption.slice(0, 1000));
  form.append('supports_streaming', 'true');
  form.append('video', new Blob([buffer], { type: 'video/mp4' }), filename || 'klip.mp4');
  const res = await fetch(`${apiBase()}/sendVideo`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Telegram sendVideo xatosi: ${res.status}`);
}

export async function sendTelegramDocument(chatId, buffer, filename, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption);
  form.append('document', new Blob([buffer]), filename || 'fayl');
  const res = await fetch(`${apiBase()}/sendDocument`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Telegram sendDocument xatosi: ${res.status}`);
}
 
/** MP3 ovoz yuborish (Telegram pleyerida ijro etiladi). */
export async function sendTelegramAudio(chatId, buffer, filename, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', caption.slice(0, 1000));
  form.append('title', 'ToshkentGPT ovoz');
  form.append('audio', new Blob([buffer], { type: 'audio/mpeg' }), filename || 'ovoz.mp3');
  const res = await fetch(`${apiBase()}/sendAudio`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Telegram sendAudio xatosi: ${res.status}`);
}

/** "yozmoqda..." yoki "rasm yuklanmoqda..." kabi holat ko'rsatkichi. Xato bo'lsa ham muhim emas. */
export async function sendTelegramChatAction(chatId, action = 'typing') {
  await fetch(`${apiBase()}/sendChatAction`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, action }),
  }).catch(() => {});
}
 

// ============================================================
// v2.6.0: admin chatiga tugmali xabar (to'lov cheki) va tugma bosilganda
// javob berish. Admin chati — TELEGRAM_CHAT_ID (to'lov xabarnomalari
// ilgari ham shu yerga kelardi).
// ============================================================
export function adminChatId() {
  return process.env.TELEGRAM_CHAT_ID || '';
}

export function telegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && adminChatId());
}

export async function tgCall(method, payload) {
  const res = await fetch(`${apiBase()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok === false) throw new Error(`Telegram ${method} xatosi: ${data?.description || res.status}`);
  return data?.result;
}

/** Oddiy matn (HTML formatsiz) + ixtiyoriy inline tugmalar. Xabar obyektini qaytaradi. */
export async function sendTelegramText(chatId, text, inlineKeyboard) {
  return tgCall('sendMessage', {
    chat_id: chatId,
    text: String(text).slice(0, 4000),
    ...(inlineKeyboard ? { reply_markup: { inline_keyboard: inlineKeyboard } } : {}),
  });
}

/** Rasm (masalan to'lov cheki) + izoh + inline tugmalar. Xabar obyektini qaytaradi. */
export async function sendTelegramPhotoWithButtons(chatId, buffer, { caption, filename = 'chek.jpg', mimeType = 'image/jpeg', inlineKeyboard } = {}) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', String(caption).slice(0, 1000));
  if (inlineKeyboard) form.append('reply_markup', JSON.stringify({ inline_keyboard: inlineKeyboard }));
  form.append('photo', new Blob([buffer], { type: mimeType }), filename);
  const res = await fetch(`${apiBase()}/sendPhoto`, { method: 'POST', body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok === false) throw new Error(`Telegram sendPhoto xatosi: ${data?.description || res.status}`);
  return data?.result;
}

export async function answerCallbackQuery(callbackQueryId, text, showAlert = false) {
  return tgCall('answerCallbackQuery', { callback_query_id: callbackQueryId, text: String(text || '').slice(0, 190), show_alert: showAlert }).catch(() => null);
}

/** Tugmali xabarni yangilaydi: izoh/matnni almashtiradi va tugmalarni olib tashlaydi. */
export async function finishButtonMessage(message, text) {
  if (!message?.chat?.id || !message?.message_id) return null;
  const base = { chat_id: message.chat.id, message_id: message.message_id, reply_markup: { inline_keyboard: [] } };
  if (message.photo || message.document) {
    return tgCall('editMessageCaption', { ...base, caption: String(text).slice(0, 1000) }).catch(() => null);
  }
  return tgCall('editMessageText', { ...base, text: String(text).slice(0, 4000) }).catch(() => null);
}

/** Admin chatiga oddiy xabar (sozlanmagan bo'lsa jim o'tadi). */
export async function notifyAdminText(text) {
  if (!telegramConfigured()) return null;
  return sendTelegramText(adminChatId(), text).catch((err) => {
    console.warn('[telegram] admin xabari yuborilmadi:', err?.message || err);
    return null;
  });
}


// v2.6.0: bot username (t.me havolalari uchun). TELEGRAM_BOT_USERNAME bo'lmasa —
// getMe orqali bir marta so'raladi va eslab qolinadi.
let cachedBotUsername = null;
export async function getBotUsername() {
  const fromEnv = (process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
  if (fromEnv) return fromEnv;
  if (cachedBotUsername) return cachedBotUsername;
  if (!process.env.TELEGRAM_BOT_TOKEN) return null;
  const me = await tgCall('getMe', {}).catch(() => null);
  cachedBotUsername = me?.username || null;
  return cachedBotUsername;
}
