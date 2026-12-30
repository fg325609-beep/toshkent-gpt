// ============================================================
// AI yo'naltirgich (v3.3.0) — qaysi ishni qaysi AI qiladi va biri to'xtasa
// ikkinchisi DARHOL davom ettiradi.
//
//   Kod bo'limi  : Claude (Haiku)  → bo'lmasa Gemini
//   Chat         : Gemini          → bo'lmasa Claude → tekin zaxiralar (free-llm.js)
//
// Tartibni admin panelidan almashtirsa bo'ladi (Sozlamalar → «AI taqsimoti»).
// Kaliti qo'yilmagan AI ro'yxatdan o'zi tushib qoladi, sayt esa ishlayveradi.
//
// Vaqt: har urinishning o'z chegarasi bor, jami esa server chegarasidan
// (maxDuration) ancha oldin tugaydi — foydalanuvchi hech qachon "server
// javob bermadi" ko'rinishidagi uzilishni ko'rmasligi kerak.
// ============================================================
import { GoogleGenAI } from '@google/genai';
import { PLANS } from '@/app/plans';
import { getSettings } from './settings';
import { recordAiCost } from './ai-cost';
import { recordEvent } from './stats';
import { withRetry, withDeadline, modelForPlan, thinkingLevelForPlan, coolDown, isCooling, MAX_OUTPUT_TOKENS } from './ai-generation';
import { CLAUDE_FAST, CLAUDE_STRONG, COMPUTER, claudeConfigured, claudeMessage, convertScreenArgs, fromClaudeBlocks, lastShot, toClaudeMessages, toClaudeTools } from './claude';

const COOL = 'provider:claude';
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
export const anyAiConfigured = () => geminiConfigured() || claudeConfigured();

/** Ish turi ('code' | 'chat') uchun ishlaydigan AI'lar tartibi. */
export async function providerOrder(kind) {
  const s = await getSettings().catch(() => null);
  const first = s?.ai?.[kind] || (kind === 'code' ? 'claude' : 'gemini');
  const list = first === 'claude' ? ['claude', 'gemini'] : ['gemini', 'claude'];
  const ready = list.filter((p) => (p === 'claude' ? claudeConfigured() : geminiConfigured()));
  // Yaqinda ishlamagan Claude vaqtincha oxiriga suriladi (lekin butunlay tashlanmaydi).
  return ready.length > 1 && ready[0] === 'claude' && isCooling(COOL) ? ['gemini', 'claude'] : ready;
}

/** Tarifga qarab Claude modeli: hammaga tez model, Ultra uchun admin kuchlisini yoqishi mumkin. */
export async function claudeModelFor(planId) {
  const s = await getSettings().catch(() => null);
  return planId === 'promax' && s?.ai?.ultra === 'strong' ? CLAUDE_STRONG : CLAUDE_FAST;
}

/** Claude xatosidan keyin uni qancha "dam oldirish". */
export function noteClaudeFailure(err) {
  if (err?.name === 'AbortError') return;
  if (err?.billing) coolDown(COOL, 10 * 60 * 1000);
  else if (err?.status === 429) coolDown(COOL, Math.min(120, Math.max(15, err.retryAfter || 30)) * 1000);
  else if (err?.status === 504 || err?.status === 529) coolDown(COOL, 45 * 1000);
  else if (err?.status >= 500) coolDown(COOL, 20 * 1000);
}

// ---------------- Kod: bitta qadam ----------------

/** Gemini'ga yuborishdan oldin: Claude'ga xos qismlar olinadi, rasm va koordinatalar Gemini shakliga keladi. */
export function toGeminiContents(contents) {
  return contents.map((c, i) => ({
    role: c.role,
    parts: (() => {
      const out = [];
      let firstCall = true;
      for (const p of c.parts || []) {
        if (p.claude) continue;
        if (p.functionCall) {
          const { name } = p.functionCall;
          const args = name === COMPUTER ? cleanScreen(convertScreenArgs(p.functionCall.args || {}, 'norm', lastShot(contents, i))) : p.functionCall.args || {};
          out.push({
            functionCall: { ...(p.functionCall.id ? { id: p.functionCall.id } : {}), name, args },
            // Boshqa AI chaqirgan amalda Gemini imzosi bo'lmaydi — Google hujjatidagi "tekshirmaslik" belgisi.
            ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : firstCall ? { thoughtSignature: 'skip_thought_signature_validator' } : {}),
          });
          firstCall = false;
        } else if (p.functionResponse) {
          const { image, screen, halted, ...response } = p.functionResponse.response || {};
          out.push({
            functionResponse: {
              ...(p.functionResponse.id ? { id: p.functionResponse.id } : {}),
              name: p.functionResponse.name,
              response: Object.keys(response).length ? response : { result: 'OK' },
              ...(image?.data ? { parts: [{ inlineData: { mimeType: image.mime || 'image/jpeg', data: image.data } }] } : {}),
            },
          });
        } else if (typeof p.text === 'string' && p.text) out.push({ text: p.text, ...(p.thought ? { thought: true } : {}), ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}) });
      }
      return out.length ? out : [{ text: '…' }];
    })(),
  }));
}
const cleanScreen = ({ space, shot, ...a }) => a;

const hasScreenCalls = (contents) => contents.some((c) => (c.parts || []).some((p) => p.functionCall?.name === COMPUTER));

async function stepWithClaude({ system, functions, contents, planId, signal, deadline }) {
  const model = await claudeModelFor(planId);
  const screen = functions.some((f) => f.name === COMPUTER) || hasScreenCalls(contents);
  const tools = toClaudeTools(functions, { screen });
  // Eski ekran rasmlari almashtirilgan bo'lsa tarix o'zgargan — o'ylash bloklarini yubormaymiz.
  const trimmed = contents.some((c) => (c.parts || []).some((p) => p.functionResponse?.response?.trimmed));
  const ask = (keepThinking) => {
    const messages = toClaudeMessages(contents, { keepThinking });
    const lastBlock = messages[messages.length - 1].content;
    lastBlock[lastBlock.length - 1] = { ...lastBlock[lastBlock.length - 1], cache_control: { type: 'ephemeral' } };
    return claudeMessage({ model, system, messages, tools, effort: planId === 'promax' ? 'high' : 'medium', maxTokens: 16000, signal, deadline });
  };
  let r;
  let dropThoughts = false;
  try {
    r = await ask(!trimmed);
  } catch (err) {
    if (err?.status !== 400 || trimmed || !/thinking|different conversation|signature/i.test(err.message)) throw err;
    // Suhbat o'rtasida asboblar ro'yxati o'zgargan (masalan Gmail ulandi) — eski o'ylash bloklari endi yaroqsiz.
    r = await ask(false);
    dropThoughts = true; // klient ham ularni suhbatdan olib tashlaydi, keyingi qadamlarda takrorlanmaydi
  }
  recordAiCost(r.model, r.usage);
  if (r.stopReason === 'refusal') return { provider: 'claude', model: r.model, parts: [], refused: true };
  let parts = fromClaudeBlocks(r.blocks);
  // Javob uzunlik chegarasida uzilsa, yarim qolgan asbob chaqiruvi tashlanadi.
  if (r.stopReason === 'max_tokens' && r.broken) parts = [...parts, { text: 'Bu qadam juda uzun chiqdi, uni boʻlib bajaraman.' }];
  return { provider: 'claude', model: r.model, parts, dropThoughts };
}

async function stepWithGemini({ system, functions, contents, planId, signal, deadline, onStatus }) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const model = process.env.GEMINI_MODEL_AGENT || modelForPlan(PLANS[planId]);
  const gem = toGeminiContents(contents);
  let used = model;
  const res = await withRetry(
    async (m, s) => {
      used = m;
      return ai.models.generateContent({
        model: m,
        contents: gem,
        config: {
          systemInstruction: system,
          tools: [{ functionDeclarations: functions }],
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          // Qadamlar tez bo'lsin: "yuqori" o'ylash bitta oddiy amalga ham daqiqalab vaqt oladi.
          thinkingConfig: { thinkingLevel: planId === 'promax' ? 'medium' : 'low' },
          maxOutputTokens: 16384,
          abortSignal: s,
        },
      });
    },
    { model, attemptMs: 40_000, deadline, signal, onRetry: () => onStatus?.('switch') }
  );
  recordAiCost(used, res?.usageMetadata);
  const cand = res?.candidates?.[0];
  const parts = (Array.isArray(cand?.content?.parts) ? cand.content.parts : []).map((p) =>
    p?.functionCall?.name === COMPUTER ? { ...p, functionCall: { ...p.functionCall, args: { ...(isObj(p.functionCall.args) ? p.functionCall.args : {}), space: 'norm' } } } : p
  );
  const reason = String(cand?.finishReason || res?.promptFeedback?.blockReason || '');
  if (!parts.length && /SAFETY|PROHIBITED|BLOCK/i.test(reason)) return { provider: 'gemini', model: used, parts: [], refused: true };
  if (!parts.length) throw new Error(`Gemini boʻsh javob (${reason || 'empty'}) 500`);
  return { provider: 'gemini', model: used, parts };
}

/**
 * Kod bo'limining bitta qadami. Qaytaradi: { provider, model, parts, refused? }.
 * budgetMs — jami vaqt (server chegarasidan kichik bo'lishi shart).
 */
export async function agentStep(req) {
  const order = await providerOrder('code');
  if (!order.length) throw new Error('API key yoʻq');
  const end = Date.now() + (req.budgetMs || 150_000);
  let lastErr;
  for (let i = 0; i < order.length; i++) {
    const last = i === order.length - 1;
    const left = end - Date.now();
    if (left < 5000) break;
    // Birinchi AI butun vaqtni yeb qo'ymasin — ikkinchisiga ham yetarli vaqt qoladi.
    const deadline = last ? end : Date.now() + Math.min(left - 20_000, Math.max(30_000, left * 0.6));
    try {
      const run = order[i] === 'claude' ? stepWithClaude : stepWithGemini;
      return await run({ ...req, deadline });
    } catch (err) {
      lastErr = err;
      if (req.signal?.aborted) throw err;
      if (order[i] === 'claude') noteClaudeFailure(err);
      console.warn(`[AI] ${order[i]} (kod) ishlamadi${last ? '' : ' — ikkinchi AI davom ettiradi'}:`, String(err?.message || err).slice(0, 300));
      // Admin panelidagi "Oxirgi xatolar"da ko'rinsin: ish davom etdi, lekin birinchi AI ishlamadi.
      if (!last) {
        recordEvent({ channel: 'web', kind: 'kompyuter', ok: false, model: order[i], error: `${order[i]}: ${String(err?.message || err).slice(0, 200)} (ikkinchi AI davom ettirdi)` });
        req.onStatus?.('switch');
      }
    }
  }
  throw lastErr || new Error('AI timeout');
}

// ---------------- Kod: video / o'yin (uzun matn, oqim bilan) ----------------

/**
 * Bitta uzun matn yozdirish. onText(piece) — oqim; onReset() — ikkinchi AI boshidan yozadi.
 * Qaytaradi: { text, provider, model }.
 */
export async function writeLong({ system, contents, planId, signal, onText, onReset, onStatus, maxChars = Infinity, budgetMs = 270_000 }) {
  const order = await providerOrder('code');
  if (!order.length) throw new Error('API key yoʻq');
  const end = Date.now() + budgetMs;
  let lastErr;
  for (let i = 0; i < order.length; i++) {
    const left = end - Date.now();
    if (left < 15_000) break;
    let text = '';
    const take = (piece) => {
      text += piece;
      onText?.(piece);
    };
    try {
      if (order[i] === 'claude') {
        const model = await claudeModelFor(planId);
        const r = await claudeMessage({ model, system, messages: toClaudeMessages(contents), effort: 'medium', maxTokens: 48_000, signal, deadline: end, firstByteMs: 30_000, onText: take });
        recordAiCost(r.model, r.usage);
        if (r.stopReason === 'refusal') throw Object.assign(new Error('SAFETY refusal'), { refused: true });
        if (!text) throw new Error('Claude boʻsh javob 500');
        return { text, provider: 'claude', model: r.model };
      }
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const model = process.env.GEMINI_MODEL_CODE || modelForPlan(PLANS[planId]);
      let used = model;
      const res = await withRetry(
        async (m, s) => {
          used = m;
          const stream = await ai.models.generateContentStream({
            model: m,
            contents: toGeminiContents(contents),
            config: { systemInstruction: system, maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingLevel: thinkingLevelForPlan(planId) }, abortSignal: s },
          });
          const it = stream[Symbol.asyncIterator]();
          return { it, first: await it.next() };
        },
        { model, attemptMs: 90_000, deadline: end, signal, onRetry: (info) => onStatus?.(info) }
      );
      let usage = null;
      let cur = res.first;
      while (!cur.done) {
        if (cur.value?.usageMetadata) usage = cur.value.usageMetadata;
        const piece = cur.value?.text || '';
        if (piece) take(piece);
        if (text.length > maxChars) break;
        cur = await withDeadline(() => res.it.next(), Math.min(60_000, end - Date.now()), signal);
      }
      recordAiCost(used, usage);
      if (!text) throw new Error('Gemini boʻsh javob 500');
      return { text, provider: 'gemini', model: used };
    } catch (err) {
      lastErr = err;
      if (signal?.aborted || err?.refused) throw err;
      if (order[i] === 'claude') noteClaudeFailure(err);
      console.warn(`[AI] ${order[i]} (yasash) ishlamadi:`, String(err?.message || err).slice(0, 300));
      if (i < order.length - 1) {
        if (text) onReset?.();
        onStatus?.({ reason: 'switch' });
      }
    }
  }
  throw lastErr || new Error('AI timeout');
}

// ---------------- Chat: Claude orqali javob ----------------

/**
 * Oddiy suhbat javobi (oqim bilan). history: [{role:'user'|'assistant', content}], images: [{mime, data}].
 * Qaytaradi: { text, provider, model }.
 */
export async function chatWithClaude({ system, history, text, images = [], onDelta, signal, isClosed, budgetMs = 120_000 }) {
  const messages = [];
  for (const h of Array.isArray(history) ? history.slice(-12) : []) {
    if (!h || typeof h.content !== 'string' || !h.content.trim() || !['user', 'assistant'].includes(h.role)) continue;
    const last = messages[messages.length - 1];
    if (last?.role === h.role) last.content += `\n\n${h.content.slice(0, 4000)}`;
    else messages.push({ role: h.role, content: h.content.slice(0, 4000) });
  }
  while (messages.length && messages[0].role !== 'user') messages.shift();
  const ask = [
    ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.data } })),
    { type: 'text', text: String(text || '').slice(0, 60_000) || 'Salom' },
  ];
  if (messages[messages.length - 1]?.role === 'user') messages[messages.length - 1].content = [{ type: 'text', text: messages[messages.length - 1].content }, ...ask];
  else messages.push({ role: 'user', content: ask });
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  let out = '';
  try {
    const r = await claudeMessage({
      model: CLAUDE_FAST,
      system,
      messages,
      effort: 'low',
      maxTokens: 16_000,
      signal: ctrl.signal,
      deadline: Date.now() + budgetMs,
      onText: (p) => {
        out += p;
        onDelta?.(p);
        if (isClosed?.()) ctrl.abort();
      },
    });
    recordAiCost(r.model, r.usage);
    if (r.stopReason === 'refusal') throw new Error('SAFETY refusal');
    if (!out.trim()) throw new Error('Claude boʻsh javob 500');
    return { text: out, provider: 'claude', model: r.model };
  } catch (err) {
    if (isClosed?.()) return { text: out, provider: 'claude', model: CLAUDE_FAST };
    noteClaudeFailure(err);
    throw Object.assign(err, { started: Boolean(out) });
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}
