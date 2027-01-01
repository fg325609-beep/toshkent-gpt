import { GoogleGenAI } from '@google/genai';
import { extractText, getDocumentProxy } from 'unpdf';
import { getRedis } from '../../_lib/redis';
import { getUserState, resolveEffectivePlan, getUsageWindow, incrementUsage, expiredNote } from '../../_lib/user-plan';
import { getUserProfile, mergeUserProfile } from '../../_lib/user-profile';
import { touchUser } from '../../_lib/admin';
import {
  IMAGE_COMMAND_RE,
  PRESENTATION_COMMAND_RE,
  SEARCH_COMMAND_RE,
  CODE_COMMAND_RE,
  DEFAULT_MODEL,
  modelForPlan,
  thinkingLevelForPlan,
  buildSystemInstruction,
  extractHiddenTags,
  generateImage,
  generatePresentation,
  performWebSearch,
  executeCode,
  appendDocumentText,
  DOCUMENT_TEXT_MAX,
} from '../../_lib/ai-generation';
import { generateImageViaLocal } from '../../_lib/local-image';
import { extractDocumentText } from '../../_lib/document-extract';
import {
  sendTelegramMessage,
  sendTelegramPhoto,
  sendTelegramDocument,
  sendTelegramChatAction,
  sendTelegramAudio,
  downloadTelegramFile,
} from '../../_lib/telegram';
import { streamFreeLLM, hasFreeProviders, buildMessages } from '../../_lib/free-llm';
import { chatWithClaude } from '../../_lib/ai-router';
import { claudeConfigured } from '../../_lib/claude';
import { polishForSpeech } from '../../_lib/tts';
import { speakAs, VoiceError } from '../../_lib/voice';
import { handlePaymentCallback } from '../../_lib/payments';
import {
  starsMenu,
  starsEnabled,
  handleStarsButton,
  answerStarsPreCheckout,
  handleStarsPaid,
  handleStarsStart,
  handlePaySupport,
} from '../../_lib/stars';
import { sendTelegramText } from '../../_lib/telegram';
import { PUBLIC_SITE_URL } from '@/lib/site';
import { isTtsRequest, extractTtsText, detectVoiceHint, voiceAnswerQuestion, stripMarkdownForSpeech } from '@/lib/tts-intent';
import { isUserBlocked, containsProfanity, recordViolation } from '../../_lib/moderation';
import { recordEvent } from '../../_lib/stats';
import { getSettings } from '../../_lib/settings';
import { withRetry, friendlyAiError, autoToolsForPlan, STEP_STATUS_TEXT, NO_SDK_RETRY, isQuotaError, coolDown } from '../../_lib/ai-generation';

// v3.1.0: "ovozli javob" — javob ovozga aylantiriladi (Telegram'da audio + matn).
const TG_VOICE_ANSWER_RULES = `===== BU JAVOB OVOZGA AYLANTIRILADI =====
Foydalanuvchi javobni OVOZDA eshitmoqchi — tizim javobingizni o'zi ovozga aylantiradi.
- Og'zaki, tabiiy so'zlashuv uslubida yoz: odatda 3–8 gap, 1500 belgidan oshmasin.
- Markdown, jadval, ro'yxat belgilari, kod bloki, emoji va havolalarni ISHLATMA.
- Foydalanuvchi qaysi tilda yozgan bo'lsa, o'sha tilda javob ber.
- "Ovoz chiqara olmayman" dema. [[ESLA: ...]] va [[TAKLIF: ...]] belgilarini yozma.`;

// ============================================================
// Telegram bot — /api/chat (veb-chat) bilan BIR XIL AI mantig'ini
// (_lib/ai-generation.js, _lib/user-plan.js) ishlatadi, shunda ikkalasida
// alohida-alohida yozilgan, bir-biridan farq qiladigan kod bo'lmaydi.
//
// Ishlash tartibi:
// 1. Telegram foydalanuvchisi saytda "Telegram bilan bog'lash" tugmasini
//    bosadi -> vaqtinchalik token yaratiladi -> Telegram botga
//    "/start <token>" sifatida yuboriladi -> shu yerda token email'ga
//    almashtiriladi va DOIMIY bog'lanadi (tg:telegram-link:<tgUserId>).
// 2. Bog'langandan keyin, Telegram'dagi har bir xabar saytdagi bilan BIR
//    XIL profil, tarif va kunlik limitni ishlatadi — lekin suhbat "ipi"
//    (interaction thread) saytdan ALOHIDA saqlanadi, chunki ikki platforma
//    orasida bitta jonli suhbatni "ulab" olib borish ancha murakkab va
//    ishonchsiz bo'lardi.
// 3. Rasm va fayl (PDF, Word, Excel, matn) ham tushuniladi — saytdagi kabi.
//
// Buyruqlar: /start, /yangi, /holat, /yordam, /rasm, /qidir, /kod,
// /prezentatsiya (/taqdimot).
// ============================================================

export const maxDuration = 60;

const API_KEY = process.env.GEMINI_API_KEY;
const SITE_URL = PUBLIC_SITE_URL; // v2.8.0: rasmiy domen (ilgari vercel.app)

const linkTokenKey = (token) => `tg:tglink-token:${token}`;
const linkedEmailKey = (tgUserId) => `tg:telegram-link:${tgUserId}`;
const reverseLinked = new Set(); // v3.1.0: shu jarayonda teskari bog'lanish yozilgan email'lar
const sessionKey = (tgUserId) => `tg:telegram-session:${tgUserId}`;
const updateSeenKey = (updateId) => `tg:telegram-update:${updateId}`;

const HELP_TEXT = `Men ToshkentGPT — koʻcha tilida gaplashadigan AI yordamchiman 🤖

Shunchaki yozing — javob beraman. Rasm yoki fayl (PDF, Word, Excel, matn) yuborsangiz, mazmunini tushuntirib beraman.

Buyruqlar:
/rasm <tavsif> — rasm chizib beraman
/qidir <savol> — internetdan eng soʻnggi maʼlumotni topaman
/kod <masala> — Python kodini yozib, ishga tushirib beraman
/prezentatsiya <mavzu> — PowerPoint (.pptx) tayyorlayman
/klip <YouTube havola> — podkastdan hookʼli qisqa kliplar (Max/Ultra)
/ovoz <matn> — matnni ovozga (MP3) aylantirish
/ovoz erkak <matn> — erkak ovozida (/ovoz ayol, /ovoz klon — oʻz ovozingiz)
/yangi — suhbatni boshidan boshlash (eski gaplarni unutaman)
/holat — tarif va bugungi limit
/tolov — tarif yoki ovoz paketini ⭐ Telegram Stars bilan olish
/paysupport — toʻlov boʻyicha yordam
/yordam — shu roʻyxat

Sayt: ${SITE_URL}`;

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Tashkent' });
}

// Telegram serveri 60 soniya ichida "ok" olmasa (masalan rasm chizish uzoq
// cho'zilsa), AYNAN SHU update'ni qayta yuboradi — natijada foydalanuvchi
// bitta savolga ikki-uch marta javob olar edi. Har bir update_id bir marta
// qayd qilinadi; takrori kelsa jimgina e'tiborsiz qoldiriladi.
async function isDuplicateUpdate(redis, updateId) {
  if (!redis || updateId === undefined || updateId === null) return false;
  try {
    const set = await redis.set(updateSeenKey(updateId), '1', { nx: true, ex: 60 * 60 * 6 });
    return set === null || set === false;
  } catch (err) {
    console.error('Telegram update dedup xatosi (davom etamiz):', err);
    return false;
  }
}

async function extractPdfText(buffer) {
  const pdfDoc = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdfDoc, { mergePages: true });
  return (text || '').trim();
}

/**
 * Telegram xabaridagi rasm yoki faylni yuklab olib, AI'ga yuboriladigan
 * ko'rinishga keltiradi:
 *   { image: { data, mimeType } }  — rasm (photo yoki image/* document)
 *   { docName, docText }            — PDF/DOCX/XLSX/matnli fayl
 *   { unsupported: 'sabab' }        — tushunilmaydigan tur
 */
async function resolveAttachment(message) {
  if (message.photo?.length) {
    const largest = message.photo[message.photo.length - 1];
    const { buffer } = await downloadTelegramFile(largest.file_id);
    return { image: { data: buffer.toString('base64'), mimeType: 'image/jpeg' } };
  }

  const doc = message.document;
  if (!doc) return {};

  const name = doc.file_name || 'fayl';
  const mime = (doc.mime_type || '').toLowerCase();
  const ext = name.toLowerCase().split('.').pop();

  if (mime.startsWith('image/') && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
    const { buffer } = await downloadTelegramFile(doc.file_id);
    return { image: { data: buffer.toString('base64'), mimeType: mime } };
  }

  if (ext === 'pdf') {
    const { buffer } = await downloadTelegramFile(doc.file_id);
    return { docName: name, docText: await extractPdfText(buffer) };
  }

  if (['docx', 'xlsx', 'xls'].includes(ext)) {
    const { buffer } = await downloadTelegramFile(doc.file_id);
    return { docName: name, docText: await extractDocumentText(buffer.toString('base64'), name) };
  }

  if (['txt', 'md', 'json', 'csv', 'log'].includes(ext) || mime.startsWith('text/')) {
    const { buffer } = await downloadTelegramFile(doc.file_id);
    return { docName: name, docText: buffer.toString('utf8').slice(0, DOCUMENT_TEXT_MAX) };
  }

  return { unsupported: `"${name}" turidagi faylni o'qiy olmayman — PDF, Word (.docx), Excel (.xlsx), rasm yoki oddiy matnli fayl yuboring.` };
}

export async function POST(req) {
  // Xavfsizlik: agar TELEGRAM_WEBHOOK_SECRET sozlangan bo'lsa, faqat shu
  // maxfiy tokenni yuborgan so'rovlar (ya'ni haqiqiy Telegram serveri)
  // qabul qilinadi — begona odam soxta so'rov yubora olmaydi.
  const secret = req.headers.get('x-telegram-bot-api-secret-token');
  if (process.env.TELEGRAM_WEBHOOK_SECRET && secret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response('Forbidden', { status: 403 });
  }

  const update = await req.json().catch(() => null);

  // v2.6.0: tugmalar — foydalanuvchining ⭐ Stars tugmasi yoki admin chatidagi chek ✅ / ❌.
  if (update?.callback_query) {
    try {
      if (String(update.callback_query.data || '').startsWith('stars:')) await handleStarsButton(update.callback_query);
      else await handlePaymentCallback(update.callback_query);
    } catch (err) {
      console.error('Telegram tugma xatosi:', err);
    }
    return Response.json({ ok: true });
  }

  // v2.6.0: Telegram Stars — to'lovdan oldingi tekshiruv (10 soniya ichida javob kerak).
  if (update?.pre_checkout_query) {
    await answerStarsPreCheckout(update.pre_checkout_query);
    return Response.json({ ok: true });
  }

  const message = update?.message;
  if (!message?.chat?.id) {
    return Response.json({ ok: true });
  }

  const chatId = message.chat.id;
  const tgUserId = String(message.from?.id || chatId);
  // Rasm/faylga yozilgan izoh (caption) ham oddiy matn kabi ishlatiladi.
  const text = (message.text || message.caption || '').trim();
  const redis = getRedis();

  if (!redis) {
    await sendTelegramMessage(chatId, "Server vaqtincha ishlamayapti, birozdan keyin urinib ko'r.");
    return Response.json({ ok: true });
  }

  if (await isDuplicateUpdate(redis, update.update_id)) {
    return Response.json({ ok: true });
  }

  // v2.6.0: Telegram Stars to'lovi muvaffaqiyatli o'tdi.
  if (message.successful_payment) {
    await handleStarsPaid(message);
    return Response.json({ ok: true });
  }

  if (/^\/paysupport(@\w+)?(\s|$)/i.test(text)) {
    await handlePaySupport(message, text);
    return Response.json({ ok: true });
  }

  if (/^\/(tolov|to'lov|toʻlov|stars|sotib)(@\w+)?$/i.test(text)) {
    const menu = await starsMenu();
    if (menu) await sendTelegramText(chatId, menu.text, menu.keyboard);
    else await sendTelegramMessage(chatId, `Tarifni saytda oshirishingiz mumkin: ${SITE_URL}/tariflar`);
    return Response.json({ ok: true });
  }

  // --- "/start" yoki "/start <token>" — hisobni bog'lash ---
  if (text.startsWith('/start')) {
    const token = text.split(/\s+/)[1];

    // v2.6.0: saytdagi "⭐ Telegram Stars" tugmasidan kelgan to'lov havolasi.
    if (token && token.startsWith('pay_')) {
      await handleStarsStart(message, token.slice(4));
      return Response.json({ ok: true });
    }

    if (token) {
      const email = await redis.get(linkTokenKey(token));
      if (email) {
        await redis.set(linkedEmailKey(tgUserId), email);
        // v3.1.0: teskari bog'lanish — xavfsizlik xabarlari (yangi kompyuter ulandi) shu chatga boradi.
        await redis.set(`tg:email-telegram:${String(email).toLowerCase()}`, String(chatId)).catch(() => {});
        await redis.del(linkTokenKey(token));
        await sendTelegramMessage(
          chatId,
          `✅ Hisobingiz muvaffaqiyatli bog'landi, jigar!\n\nEndi menga to'g'ridan-to'g'ri yozishing mumkin — saytdagi bilan bir xil profil va tarifing ishlaydi.\n\n${HELP_TEXT}`
        );
      } else {
        await sendTelegramMessage(
          chatId,
          `Bu havola eskirgan yoki noto'g'ri (10 daqiqadan keyin muddati tugaydi). Saytga qayta kirib, Sozlamalar → "Telegram bilan bog'lash"ni bosing:\n${SITE_URL}`
        );
      }
      return Response.json({ ok: true });
    }

    await sendTelegramMessage(
      chatId,
      `Salom, men ToshkentGPT — koʻcha tilida gaplashadigan yordamchiman! 🤖\n\nMendan foydalanish uchun avval hisobingizni bog'lashingiz kerak:\n1. Saytga kiring: ${SITE_URL}\n2. Sozlamalar (⚙️) tugmasini bosing\n3. "Telegram bilan bog'lash"ni tanlang`
    );
    return Response.json({ ok: true });
  }

  if (text === '/yordam' || text === '/help') {
    await sendTelegramMessage(chatId, HELP_TEXT);
    return Response.json({ ok: true });
  }

  const email = await redis.get(linkedEmailKey(tgUserId));
  if (!email) {
    await sendTelegramMessage(
      chatId,
      `Hali hisobingiz bog'lanmagan, jigar 🙂\n\nSaytga kiring → Sozlamalar (⚙️) → "Telegram bilan bog'lash":\n${SITE_URL}`
    );
    return Response.json({ ok: true });
  }
  // v3.1.0: oldin bog'langanlar uchun teskari bog'lanishni bir marta yozib qo'yamiz.
  if (!reverseLinked.has(email)) {
    reverseLinked.add(email);
    redis.set(`tg:email-telegram:${String(email).toLowerCase()}`, String(chatId), { nx: true }).catch(() => {});
  }

  if (await isUserBlocked(email)) {
    await sendTelegramMessage(chatId, "Qoidalarni buzganingiz uchun hisobingiz cheklangan. Savol bo'lsa, admin bilan bog'laning.");
    return Response.json({ ok: true });
  }

  const settings = await getSettings().catch(() => null);
  if (settings?.maintenance?.enabled) {
    await sendTelegramMessage(chatId, `🛠 ${settings.maintenance.message || 'Texnik ishlar olib borilmoqda — birozdan keyin qayting.'}`);
    return Response.json({ ok: true });
  }
  const startedAt = Date.now();

  // --- "/yangi" — suhbat ipini uzish (AI eski gaplarni unutadi) ---
  if (text === '/yangi' || text === '/new') {
    await redis.del(sessionKey(tgUserId));
    await sendTelegramMessage(chatId, "Bo'ldi, toza varaqdan boshladik 🧹 Nima gap?");
    return Response.json({ ok: true });
  }

  const hasAttachment = Boolean(message.photo?.length || message.document);
  if (!text && !hasAttachment) {
    // Stiker, ovozli xabar, joylashuv va h.k. — hozircha tushunilmaydi.
    if (message.voice || message.audio || message.video || message.video_note) {
      await sendTelegramMessage(chatId, "Ovozli va video xabarlarni hozircha Telegram orqali tushunmayman — matn yozing yoki saytdagi 🎤 tugmasidan foydalaning.");
    }
    return Response.json({ ok: true });
  }

  if (text && containsProfanity(text)) {
    const { count, blocked } = await recordViolation(email);
    if (blocked) {
      await sendTelegramMessage(chatId, "Nomaqbul til ishlatganingiz tufayli hisobingiz bloklandi.");
    } else {
      await sendTelegramMessage(chatId, `Iltimos, odobli til bilan gaplashaylik, jigar 🙏 (Ogohlantirish ${count}/3)`);
    }
    return Response.json({ ok: true });
  }

  if (!API_KEY) {
    await sendTelegramMessage(chatId, "Server sozlanmagan (API kalit yo'q).");
    return Response.json({ ok: true });
  }

  await sendTelegramChatAction(chatId, 'typing');
  touchUser(email, { name: [message.from?.first_name, message.from?.last_name].filter(Boolean).join(' ') }).catch(() => {});

  const profile = (await getUserProfile(email).catch(() => null)) || {};

  const userState = await getUserState(email);
  const effectivePlan = resolveEffectivePlan(userState);
  const { plan, mode } = effectivePlan;

  if (mode === 'downgraded') {
    const unlockLabel = effectivePlan.unlockAt
      ? ` Soat ${formatTime(effectivePlan.unlockAt)}da yana bepul sinab ko'rishingiz mumkin.`
      : '';
    await sendTelegramMessage(chatId, `${effectivePlan.wantedPlan?.name || 'Tarifingiz'} vaqti tugadi.${unlockLabel} Saytdan tarifni yangilang.`);
    return Response.json({ ok: true });
  }

  const usageCooldownHours = mode === 'trial' ? plan.trial?.cooldownHours : undefined;
  const usageLimit = mode === 'trial' ? plan.trial.limit : plan.dailyLimit;
  const win = getUsageWindow(userState, usageCooldownHours);

  // --- "/holat" — tarif va limit (xabar sarflamaydi) ---
  if (text === '/holat' || text === '/tarif' || text === '/status') {
    const lines = [
      `📊 Tarif: ${plan.name}${mode === 'trial' ? ' (bepul sinov)' : ''}`,
      `✉️ Bugun: ${win.count}/${usageLimit} xabar ishlatildi, ${Math.max(0, usageLimit - win.count)} ta qoldi`,
    ];
    if (win.unlockAt) lines.push(`⏰ Limit soat ${formatTime(win.unlockAt)}da yangilanadi`);
    if (userState.planExpiresAt && new Date(userState.planExpiresAt) > new Date()) {
      lines.push(`📅 Tarif muddati: ${formatDate(userState.planExpiresAt)} gacha`);
    }
    if (effectivePlan.expired) lines.push(`⏳ ${expiredNote(effectivePlan).trim()}`);
    lines.push(`\nTarifni oshirish: ${SITE_URL}/tariflar`);
    if (starsEnabled(settings)) {
      await sendTelegramText(chatId, lines.join('\n'), [[{ text: '⭐ Tarifni Stars bilan oshirish', callback_data: 'stars:menu' }]]);
    } else {
      await sendTelegramMessage(chatId, lines.join('\n'));
    }
    return Response.json({ ok: true });
  }

  if (win.count >= usageLimit) {
    const unlockLabel = win.unlockAt ? ` Soat ${formatTime(win.unlockAt)}da yana ishlata olasiz.` : ' Ertaga davom eting yoki tarifni oshiring.';
    const limitText = `${expiredNote(effectivePlan)}"${plan.name}" limitiga (${usageLimit} xabar) yetdingiz.${unlockLabel}`;
    if (starsEnabled(settings)) {
      await sendTelegramText(chatId, limitText, [[{ text: '⭐ Tarifni Stars bilan oshirish', callback_data: 'stars:menu' }]]);
    } else {
      await sendTelegramMessage(chatId, limitText);
    }
    return Response.json({ ok: true });
  }

  const ai = new GoogleGenAI({ apiKey: API_KEY });
  const MODEL = plan ? modelForPlan(plan) : DEFAULT_MODEL;

  // v2.5.0: faqat sanoq yoziladi (eng so'nggi holat ustiga) — to'lov/tarif o'zgarishi o'chib ketmaydi.
  function applyUsage() {
    return incrementUsage(email, usageCooldownHours).catch((err) => console.error('Limit saqlashda xato:', err));
  }

  // --- "/klip <havola>" — podkast → klip (worker'da, tayyor bo'lgach shu chatga keladi) ---
  const clipMatch = text.match(/^\/klip(?:\s+([\s\S]+))?$/i);
  if (clipMatch) {
    if (settings?.features?.clips === false) {
      await sendTelegramMessage(chatId, "Podkast → klip vaqtincha o'chirilgan.");
      return Response.json({ ok: true });
    }
    const url = (clipMatch[1] || '').trim();
    const allowed = (process.env.CLIPS_ALLOWED_PLANS || 'max,promax').split(',').map((x) => x.trim());
    if (!allowed.includes(plan?.id)) {
      await sendTelegramMessage(chatId, `Podkast → klip faqat Max va Ultra tariflarida. Tarifni oshirish: ${SITE_URL}/tariflar`);
      return Response.json({ ok: true });
    }
    if (!/^https?:\/\//i.test(url)) {
      await sendTelegramMessage(chatId, "Havolani ham yozing: /klip https://www.youtube.com/watch?v=...\n\nFaylni yuklash uchun saytdagi Podkast → klip bo'limidan foydalaning.");
      return Response.json({ ok: true });
    }
    const workerBase = (process.env.LOCAL_VIDEO_URL || '').replace(/\/$/, '');
    if (!workerBase) {
      await sendTelegramMessage(chatId, "Montaj worker'i hozircha sozlanmagan.");
      return Response.json({ ok: true });
    }
    try {
      const siteBase = process.env.NEXTAUTH_URL || process.env.AUTH_URL || SITE_URL;
      const res = await fetch(`${workerBase}/clips/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: process.env.WORKER_TOKEN || '',
          source_url: url,
          max_clip_seconds: 120,
          clip_count: 0, // avtomatik — podkast uzunligiga qarab
          aspect: '9:16',
          subtitles: true,
          language: 'auto',
          remove_pauses: true,
          smart_crop: true,
          quality: 'high',
          callback_url: `${siteBase.replace(/\/$/, '')}/api/clips/callback`,
          callback_token: process.env.WORKER_TOKEN || '',
        }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.error || !data?.requestId) throw new Error(data?.error || 'worker javob bermadi');
      await redis.set(`tg:clipjob:${data.requestId}`, JSON.stringify({ chatId, email }), { ex: 60 * 60 * 24 });
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'klip', email, ok: true, ms: Date.now() - startedAt });
      await sendTelegramMessage(
        chatId,
        "⏳ Boshlandi! Videoni yuklab olib, transkripsiya qilib, eng kuchli momentlarni (2 daqiqagacha) kesaman — pauzalarsiz, subtitr va sarlavha bilan, yuzga qarab 9:16. Tayyor bo'lgach shu yerga yuboraman (uzun podkast bo'lsa 10–20 daqiqa)."
      );
    } catch (error) {
      console.error('Telegram /klip xatosi:', error);
      await sendTelegramMessage(chatId, "Montaj worker'iga ulanib bo'lmadi — u yoqilgan bo'lishi kerak. Birozdan keyin qayta urinib ko'ring.");
    }
    return Response.json({ ok: true });
  }
 
  // --- v3.1.0: "... ovozli javob ber" — Gemini javob yozadi, keyin ovozga aylantiriladi ---
  const voiceAsk = text && !message.photo && !message.document ? voiceAnswerQuestion(text) : null;
  if (voiceAsk) {
    let answer = '';
    try {
      await sendTelegramChatAction(chatId, 'typing');
      const systemInstruction = `${buildSystemInstruction(profile, profile?.til)}\n\n${TG_VOICE_ANSWER_RULES}`;
      const raw = await withRetry(
        async (m) => {
          const r = await ai.models.generateContent({ model: m, contents: voiceAsk.question, config: { systemInstruction, temperature: 0.8, maxOutputTokens: 2048 } });
          const t = String(r?.text || '').trim();
          if (!t) throw new Error("Bo'sh javob");
          return t;
        },
        { model: MODEL }
      );
      answer = extractHiddenTags(raw).cleanText.trim() || raw;
      await sendTelegramChatAction(chatId, 'record_voice');
      const speechText = stripMarkdownForSpeech(answer).slice(0, 3000);
      const out = await speakAs({ ai, email, text: speechText, voice: voiceAsk.voice || undefined, expressive: true, settings, planId: plan?.id, channel: 'telegram' });
      const note = out.note ? `\n\n${out.note}` : '';
      // Telegram audio izohi 1024 belgigacha — uzun javob avval alohida matn bo'lib boradi.
      if (answer.length > 850) await sendTelegramMessage(chatId, answer);
      await sendTelegramAudio(chatId, Buffer.from(out.mp3, 'base64'), 'toshkentgpt-javob.mp3', `${out.label}${answer.length > 850 ? '' : `\n\n${answer}`}${note}`);
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'ovoz', email, ok: true, ms: Date.now() - startedAt, model: out.engine === 'elevenlabs' ? out.model : out.voiceName });
    } catch (error) {
      if (answer) {
        // Javob tayyor — ovozi chiqmasa ham matnni yuboramiz.
        const why = error instanceof VoiceError ? error.message : "Ovozini tayyorlab boʻlmadi — birozdan keyin qayta urinib koʻring.";
        await sendTelegramMessage(chatId, `${answer}\n\n(${why})`);
        await applyUsage();
        recordEvent({ channel: 'telegram', kind: 'ovoz', email, ok: false, ms: Date.now() - startedAt, error: error?.message });
        return Response.json({ ok: true });
      }
      console.error('Telegram ovozli javob xatosi:', error);
      recordEvent({ channel: 'telegram', kind: 'ovoz', email, ok: false, ms: Date.now() - startedAt, error: error?.message });
      await sendTelegramMessage(chatId, friendlyAiError(error));
    }
    return Response.json({ ok: true });
  }

  // --- "/ovoz <matn>" yoki "... ovozga aylantirib ber" — MP3 ovoz (v2.4.1) ---
  if (text && !message.photo && !message.document && isTtsRequest(text)) {
    const hint = detectVoiceHint(text);
    const { text: rawSpeech } = extractTtsText(hint.text, '');
    if (!rawSpeech) {
      await sendTelegramMessage(chatId, "Qaysi matnni ovozga aylantiray? Masalan: /ovoz Assalomu alaykum, do'stlar!\nErkak ovozida: /ovoz erkak Salom!");
      return Response.json({ ok: true });
    }
    try {
      await sendTelegramChatAction(chatId, 'record_voice');
      const speechText = await polishForSpeech(ai, rawSpeech.slice(0, 3000));
      const out = await speakAs({ ai, email, text: speechText, voice: hint.voice || undefined, expressive: true, settings, planId: plan?.id, channel: 'telegram' });
      const note = (out.voice === 'clone' ? `\n\n🎙 Klon ovoz: yana ${out.credits} ta qoldi` : '') + (out.note ? `\n\n${out.note}` : '');
      await sendTelegramAudio(chatId, Buffer.from(out.mp3, 'base64'), 'toshkentgpt-ovoz.mp3', `${out.label}\n\n${speechText.slice(0, 850)}${note}`);
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'ovoz', email, ok: true, ms: Date.now() - startedAt, model: out.engine === 'elevenlabs' ? out.model : out.voiceName });
    } catch (error) {
      if (error instanceof VoiceError) {
        if (error.code === 'NO_CREDITS' && starsEnabled(settings)) {
          await sendTelegramText(chatId, `${error.message}\n\nOvoz studiyasi: ${SITE_URL}/ovoz`, [[{ text: '⭐ Ovoz paketini Stars bilan olish', callback_data: 'stars:voice' }]]);
          return Response.json({ ok: true });
        }
        await sendTelegramMessage(chatId, `${error.message}\n\nOvoz studiyasi: ${SITE_URL}/ovoz`);
        return Response.json({ ok: true });
      }
      console.error('Telegram /ovoz xatosi:', error);
      recordEvent({ channel: 'telegram', kind: 'ovoz', email, ok: false, ms: Date.now() - startedAt, error: error?.message });
      await sendTelegramMessage(chatId, friendlyAiError(error));
    }
    return Response.json({ ok: true });
  }

  // --- "/rasm <tavsif>" ---
  const imageCommandMatch = text.match(IMAGE_COMMAND_RE);
  if (imageCommandMatch) {
    if (settings?.features?.imageGen === false) {
      await sendTelegramMessage(chatId, "Rasm chizish vaqtincha o'chirilgan — birozdan keyin urinib ko'ring.");
      return Response.json({ ok: true });
    }
    const imagePrompt = imageCommandMatch[1].trim();
    try {
      await sendTelegramChatAction(chatId, 'upload_photo');
      // Saytdagi bilan bir xil yo'l: tarjima -> lokal worker -> Gemini -> Pollinations.
      const result = await generateImage(ai, {
        prompt: imagePrompt,
        model: MODEL,
        premium: ['max', 'promax'].includes(plan?.id),
        localProvider: generateImageViaLocal,
      });
      const buffer = result.arrayBuffer ? Buffer.from(result.arrayBuffer) : Buffer.from(result.base64, 'base64');
      await sendTelegramPhoto(chatId, buffer, 'Mana, tayyor! 🖼️');
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'rasm', email, ok: true, ms: Date.now() - startedAt });
    } catch (error) {
      console.error('Telegram rasm yaratishda xato:', error);
      recordEvent({ channel: 'telegram', kind: 'rasm', email, ok: false, ms: Date.now() - startedAt, error: error?.message });
      await sendTelegramMessage(chatId, "Rasm chizib bo'lmadi — birozdan keyin qayta urinib ko'ring.");
    }
    return Response.json({ ok: true });
  }

  // --- "/qidir <savol>" — internet qidiruv ---
  const searchMatch = text.match(SEARCH_COMMAND_RE);
  if (searchMatch) {
    const query = searchMatch[1].trim();
    try {
      await sendTelegramChatAction(chatId, 'typing');
      const systemInstruction = buildSystemInstruction(profile, profile?.til);
      let answer;
      try {
        answer = await withRetry((m) => performWebSearch(ai, m, query, systemInstruction), { model: MODEL });
      } catch (err) {
        if (!isQuotaError(err)) throw err;
        coolDown('tools:google_search', 30 * 60 * 1000);
        const plain = await withRetry(
          async (m) => {
            const r = await ai.models.generateContent({ model: m, contents: `${systemInstruction}\n\nSavol: ${query}` });
            const t = (r?.text || '').trim();
            if (!t) throw new Error("Bo'sh javob");
            return t;
          },
          { model: MODEL }
        );
        answer = `(Internet qidiruvi hozir mavjud emas — o'z bilimim asosida javob beryapman.)\n\n${plain}`;
      }
      await sendTelegramMessage(chatId, answer);
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'qidir', email, ok: true, ms: Date.now() - startedAt, model: MODEL });
    } catch (error) {
      console.error('Telegram qidiruvda xato:', error);
      recordEvent({ channel: 'telegram', kind: 'qidir', email, ok: false, ms: Date.now() - startedAt, model: MODEL, error: error?.message });
      await sendTelegramMessage(chatId, friendlyAiError(error));
    }
    return Response.json({ ok: true });
  }

  // --- "/kod <masala>" — kod ishga tushirish ---
  const codeMatch = text.match(CODE_COMMAND_RE);
  if (codeMatch) {
    const task = codeMatch[1].trim();
    try {
      await sendTelegramChatAction(chatId, 'typing');
      const systemInstruction = buildSystemInstruction(profile, profile?.til);
      const { text: resultText, code, imageBase64 } = await withRetry((m) => executeCode(ai, m, task, systemInstruction), { model: MODEL });
      let finalText = resultText || '';
      if (code) finalText += `\n\n\`\`\`python\n${code}\n\`\`\``;
      if (imageBase64) {
        await sendTelegramPhoto(chatId, Buffer.from(imageBase64, 'base64'), finalText.slice(0, 1000) || 'Bajarildi.');
      } else {
        await sendTelegramMessage(chatId, finalText || 'Bajarildi.');
      }
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'kod', email, ok: true, ms: Date.now() - startedAt, model: MODEL });
    } catch (error) {
      console.error('Telegram kod ishga tushirishda xato:', error);
      recordEvent({ channel: 'telegram', kind: 'kod', email, ok: false, ms: Date.now() - startedAt, model: MODEL, error: error?.message });
      await sendTelegramMessage(chatId, friendlyAiError(error));
    }
    return Response.json({ ok: true });
  }

  // --- "/prezentatsiya <mavzu>" yoki "/taqdimot <mavzu>" ---
  const presentationMatch = text.match(PRESENTATION_COMMAND_RE);
  if (presentationMatch) {
    const topic = presentationMatch[2].trim();
    try {
      await sendTelegramChatAction(chatId, 'upload_document');
      const { base64, filename, title, slideCount } = await withRetry((m) => generatePresentation(ai, m, topic), { model: MODEL });
      await sendTelegramDocument(chatId, Buffer.from(base64, 'base64'), filename, `Mana, tayyor! 📊 "${title}" — ${slideCount} slayd.`);
      await applyUsage();
      recordEvent({ channel: 'telegram', kind: 'prezentatsiya', email, ok: true, ms: Date.now() - startedAt, model: MODEL });
    } catch (error) {
      console.error('Telegram prezentatsiya yaratishda xato:', error);
      recordEvent({ channel: 'telegram', kind: 'prezentatsiya', email, ok: false, ms: Date.now() - startedAt, model: MODEL, error: error?.message });
      await sendTelegramMessage(chatId, friendlyAiError(error));
    }
    return Response.json({ ok: true });
  }

  // --- Oddiy matnli suhbat (rasm/fayl bilan yoki usiz) ---
  try {
    // Rasm yoki faylni avval yuklab olamiz — xato bo'lsa, foydalanuvchiga
    // tushunarli xabar beriladi va limit sarflanmaydi.
    let attachment = {};
    if (hasAttachment) {
      await sendTelegramChatAction(chatId, 'typing');
      try {
        attachment = await resolveAttachment(message);
      } catch (err) {
        await sendTelegramMessage(chatId, err.message || "Faylni o'qib bo'lmadi.");
        return Response.json({ ok: true });
      }
      if (attachment.unsupported) {
        await sendTelegramMessage(chatId, attachment.unsupported);
        return Response.json({ ok: true });
      }
    }

    let userText = text;
    if (attachment.docName !== undefined) {
      userText = appendDocumentText(userText, attachment.docName, attachment.docText);
    }
    if (attachment.image && !userText) {
      userText = 'Bu rasmda nima borligini aytib ber.';
    }

    const input = attachment.image
      ? [
          { type: 'text', text: userText },
          { type: 'image', data: attachment.image.data, mime_type: attachment.image.mimeType },
        ]
      : userText;

    const systemInstruction = buildSystemInstruction(profile, profile?.til);

    const sessionRaw = await redis.get(sessionKey(tgUserId));
    const tgSession = sessionRaw ? (typeof sessionRaw === 'string' ? JSON.parse(sessionRaw) : sessionRaw) : {};
    const previousInteractionId = tgSession.lastInteractionId || null;

    const tools = autoToolsForPlan(plan?.id, settings);

    async function openStream(prevId, model = MODEL, withTools = true) {
      return ai.interactions.create(
        {
          model,
          input,
          system_instruction: systemInstruction,
          previous_interaction_id: prevId || undefined,
          stream: true,
          tools: withTools ? tools : undefined,
          generation_config: {
            max_output_tokens: 8192,
            thinking_level: thinkingLevelForPlan(plan?.id),
          },
        },
        NO_SDK_RETRY
      );
    }

    // Ochish: eski ip eskirgan bo'lsa usiz, vositalar xato bersa ularsiz,
    // model topilmasa standart model, vaqtinchalik xatoda qayta urinish.
    let useTools = Boolean(tools);
    let stream = null;
    let fullText = '';
    try {
      stream = await withRetry(
        async (model) => {
          try {
            return await openStream(previousInteractionId, model, useTools);
          } catch (err) {
            const msg = String(err?.message || err);
            if (previousInteractionId && /interaction|previous|expired/i.test(msg) && !isQuotaError(err)) return openStream(null, model, useTools);
            if (useTools && (isQuotaError(err) || /tool|google_search|url_context|not supported|400|INVALID_ARGUMENT/i.test(msg))) {
              useTools = false;
              const s2 = await openStream(previousInteractionId, model, false);
              if (isQuotaError(err)) coolDown('tools:google_search', 30 * 60 * 1000);
              return s2;
            }
            throw err;
          }
        },
        { model: MODEL, attemptMs: 20_000, deadline: Date.now() + 28_000 }
      );
    } catch (geminiErr) {
      // Gemini kvotasi/serveri ishlamadi — rasm bo'lmasa tekin zaxira serverga o'tamiz.
      if (attachment.image || /SAFETY|blocked|PROHIBITED/i.test(String(geminiErr?.message))) throw geminiErr;
      // v3.3.0: avval Claude, u ham bo'lmasa — tekin zaxira.
      const viaClaude = claudeConfigured() ? await chatWithClaude({ system: systemInstruction, history: [], text: userText, budgetMs: 35_000 }).catch(() => null) : null;
      if (!viaClaude && !hasFreeProviders()) throw geminiErr;
      const fb = viaClaude || await streamFreeLLM({ messages: buildMessages(systemInstruction, [], userText), onDelta: (p) => (fullText += p) });
      fullText = fb.text || fullText;
    }

    let interactionId = null;
    let lastAction = 0;
    for await (const event of stream || []) {
      if (event?.interaction?.id) interactionId = event.interaction.id;
      if (event?.event_type === 'error') throw new Error(event.error?.message || 'Gemini oqimida xato');
      if (event?.event_type === 'step.start' && STEP_STATUS_TEXT[event.step?.type]) {
        // Uzoq qidiruvda "yozmoqda..." belgisi o'chib qolmasin.
        if (Date.now() - lastAction > 4000) {
          lastAction = Date.now();
          sendTelegramChatAction(chatId, 'typing');
        }
      }
      if (event?.event_type === 'step.delta' && event?.delta?.type === 'text') {
        fullText += event.delta.text;
      }
    }

    const { facts, followups, cleanText } = extractHiddenTags(fullText);

    if (Object.keys(facts).length) {
      mergeUserProfile(email, facts).catch((err) => console.error('Profil saqlashda xato:', err));
    }
    if (interactionId) {
      await redis.set(sessionKey(tgUserId), JSON.stringify({ lastInteractionId: interactionId }));
    }

    // Davom-savollar — Telegram'da pastki tugmalar sifatida chiqadi.
    await sendTelegramMessage(chatId, cleanText, { buttons: settings?.features?.followups === false ? [] : followups });
    await applyUsage();
    recordEvent({ channel: 'telegram', kind: 'chat', email, ok: true, ms: Date.now() - startedAt, model: MODEL });
  } catch (error) {
    console.error('Telegram chat xatosi:', error);
    recordEvent({ channel: 'telegram', kind: 'chat', email, ok: false, ms: Date.now() - startedAt, model: MODEL, error: error?.message });
    await sendTelegramMessage(chatId, friendlyAiError(error));
  }

  return Response.json({ ok: true });
}

// Telegram webhook manzilini tekshirish uchun (brauzerda ochib ko'rsa, xato bermasin).
export async function GET() {
  return Response.json({ ok: true, message: 'ToshkentGPT Telegram webhook ishlamoqda.' });
}
