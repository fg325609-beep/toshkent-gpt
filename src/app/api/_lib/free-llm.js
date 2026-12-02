// ============================================================
// TEKIN ZAXIRA SERVERLAR (v2.4.1)
//
// Gemini'ning bepul kvotasi tugab qolsa (429), chat to'xtab qolmasligi
// uchun OpenAI-mos (OpenAI-compatible) tekin API'larga o'tamiz. Har biri
// ixtiyoriy — faqat kaliti qo'yilganlari ishlaydi, tartib bo'yicha:
//
//   1) Groq       — GROQ_API_KEY        (console.groq.com, kartasiz, bepul)
//   2) Cerebras   — CEREBRAS_API_KEY    (cloud.cerebras.ai)
//   3) OpenRouter — OPENROUTER_API_KEY  (openrouter.ai, ":free" modellar)
//   4) Istalgan OpenAI-mos server — OPENAI_COMPAT_BASE_URL + _API_KEY + _MODEL
//
// Modelni har biri uchun env orqali almashtirsa bo'ladi (GROQ_MODEL va h.k.).
// Bitta provayder 429/5xx bersa — 5 daqiqa sovutiladi va keyingisiga o'tiladi.
// ============================================================
import { coolDown, isCooling } from './ai-generation';

function providers() {
  const list = [];
  if (process.env.GROQ_API_KEY) {
    list.push({
      id: 'groq',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: process.env.GROQ_API_KEY,
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    });
  }
  if (process.env.CEREBRAS_API_KEY) {
    list.push({
      id: 'cerebras',
      url: 'https://api.cerebras.ai/v1/chat/completions',
      key: process.env.CEREBRAS_API_KEY,
      model: process.env.CEREBRAS_MODEL || 'gpt-oss-120b',
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    list.push({
      id: 'openrouter',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      key: process.env.OPENROUTER_API_KEY,
      model: process.env.OPENROUTER_MODEL || 'openai/gpt-oss-120b:free',
      headers: { 'HTTP-Referer': process.env.NEXTAUTH_URL || 'https://toshkentgpt.uz', 'X-Title': 'ToshkentGPT' },
    });
  }
  if (process.env.OPENAI_COMPAT_BASE_URL && process.env.OPENAI_COMPAT_MODEL) {
    list.push({
      id: 'custom',
      url: `${process.env.OPENAI_COMPAT_BASE_URL.replace(/\/+$/, '')}/chat/completions`,
      key: process.env.OPENAI_COMPAT_API_KEY || '',
      model: process.env.OPENAI_COMPAT_MODEL,
    });
  }
  return list;
}

/** Admin panel va sozlash tekshiruvi uchun: qaysi tekin serverlar ulangan. */
export function freeProvidersStatus() {
  return providers().map((p) => ({ id: p.id, model: p.model, cooling: isCooling(`free:${p.id}`) }));
}

export function hasFreeProviders() {
  return providers().length > 0;
}

/**
 * Suhbat tarixidan OpenAI formatidagi xabarlar ro'yxatini yasaydi.
 * history: [{ role: 'user'|'assistant', content }]
 */
export function buildMessages(systemInstruction, history, userText) {
  const messages = [];
  if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
  for (const h of Array.isArray(history) ? history.slice(-12) : []) {
    if (!h || typeof h.content !== 'string' || !h.content.trim()) continue;
    if (h.role !== 'user' && h.role !== 'assistant') continue;
    messages.push({ role: h.role, content: h.content.slice(0, 4000) });
  }
  messages.push({ role: 'user', content: String(userText || '').slice(0, 12000) || 'Salom' });
  return messages;
}

async function readSse(res, onDelta, isClosed) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (isClosed?.()) {
      reader.cancel().catch(() => {});
      break;
    }
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let json;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }
      if (json?.error) throw new Error(json.error.message || 'Zaxira server xatosi');
      const piece = json?.choices?.[0]?.delta?.content;
      if (typeof piece === 'string' && piece) {
        text += piece;
        onDelta?.(piece);
      }
    }
  }
  return text;
}

/**
 * Tekin zaxira serverlar orqali javobni OQIM (stream) bilan oladi.
 * Hech biri ulanmagan yoki hammasi xato bersa — xato tashlaydi.
 * Qaytaradi: { text, provider, model }
 */
export async function streamFreeLLM({ messages, onDelta, isClosed, maxTokens = 4096, timeoutMs = 90_000 }) {
  const list = providers();
  if (!list.length) throw new Error('Tekin zaxira server ulanmagan (GROQ_API_KEY va h.k. yo\'q)');
  const queue = list.filter((p) => !isCooling(`free:${p.id}`));
  let lastErr;
  for (const p of queue.length ? queue : list) {
    let started = false;
    try {
      const body = {
        model: p.model,
        messages,
        stream: true,
        max_tokens: maxTokens,
        temperature: 0.7,
      };
      // gpt-oss "fikrlovchi" model — tezroq javob uchun past daraja.
      if (/gpt-oss/i.test(p.model) && p.id !== 'openrouter') body.reasoning_effort = 'low';
      const res = await fetch(p.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p.key}`,
          ...(p.headers || {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok || !res.body) {
        const errBody = await res.text().catch(() => '');
        const err = new Error(`${p.id} ${res.status}: ${errBody.slice(0, 300)}`);
        err.status = res.status;
        throw err;
      }
      const text = await readSse(
        res,
        (piece) => {
          started = true;
          onDelta?.(piece);
        },
        isClosed
      );
      if (!text.trim() && !isClosed?.()) throw new Error(`${p.id}: bo'sh javob`);
      return { text, provider: p.id, model: p.model };
    } catch (err) {
      lastErr = err;
      console.warn(`[free-llm] ${p.id} ishlamadi:`, String(err?.message || err).slice(0, 300));
      // Matn allaqachon foydalanuvchiga chiqa boshlagan bo'lsa, boshqa serverga o'tib
      // takrorlab yubormaymiz — chaqiruvchi qisman javobni saqlaydi.
      if (started) throw err;
      const st = err?.status;
      coolDown(`free:${p.id}`, st === 401 || st === 403 ? 60 * 60 * 1000 : 5 * 60 * 1000);
    }
  }
  throw lastErr || new Error('Tekin zaxira serverlar javob bermadi');
}

/** Oqimsiz (bir yo'la) variant — qidiruv/sarlavha kabi qisqa ishlar uchun. */
export async function completeFreeLLM({ messages, maxTokens = 2048 }) {
  let out = '';
  const r = await streamFreeLLM({ messages, maxTokens, onDelta: (p) => (out += p) });
  return { ...r, text: r.text || out };
}
