// ============================================================
// Claude (Anthropic) — Kod bo'limining asosiy AI'si, Chat uchun esa zaxira.
//
// Nega alohida kutubxona yo'q: bitta fetch + SSE yetarli, shunda har bir
// bosqichda O'ZIMIZ vaqt chegarasini qo'yamiz (v3.2.0 da AI jim qolganda server
// 120 soniya kutib, foydalanuvchiga "Server javob bermadi" chiqardi).
//
//   * birinchi bayt kelguncha — FIRST_BYTE_MS;
//   * oqim o'rtasida jim qolsa — IDLE_MS (API har necha soniyada "ping" yuboradi);
//   * jami — chaqiruvchi bergan `deadline`.
//
// Suhbat klientda Gemini ko'rinishida saqlanadi ({role, parts}) — shu bilan bitta
// vazifa o'rtasida ham bir AI'dan ikkinchisiga o'tish mumkin. Claude'ga xos
// narsalar (o'ylash imzosi, ekran asboblari) part.claude ichida yuradi.
//
// Kalit faqat Vercel env'da: ANTHROPIC_API_KEY.
// ============================================================

const API_VERSION = '2023-06-01';
const FIRST_BYTE_MS = 20_000;
const IDLE_MS = 30_000;

export const CLAUDE_FAST = process.env.CLAUDE_MODEL_CODE || 'claude-haiku-5-5';
export const CLAUDE_STRONG = process.env.CLAUDE_MODEL_STRONG || 'claude-sonnet-5-6';

export const claudeConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

export class ClaudeError extends Error {
  constructor(message, { status = 0, type = '', retryAfter = 0 } = {}) {
    super(message);
    this.name = 'ClaudeError';
    this.status = status;
    this.type = type;
    this.retryAfter = retryAfter;
  }

  /** Kalit noto'g'ri, pul tugagan yoki oylik chegara — qayta urinish foydasiz, admin aralashishi kerak. */
  get billing() {
    return this.status === 401 || this.status === 402 || this.status === 403 || /credit balance|usage limits|billing/i.test(this.message);
  }
}

// ---------------- Suhbatni Claude ko'rinishiga o'tkazish ----------------

/** Ekran asboblari Claude'da alohida "toolset" — bizda esa bitta `computer` amali. */
export const COMPUTER = 'computer';
const SCREEN_MEMBERS = new Set(['screenshot', 'zoom', 'left_click', 'right_click', 'middle_click', 'double_click', 'triple_click', 'left_click_drag', 'mouse_move', 'left_mouse_down', 'left_mouse_up', 'cursor_position', 'scroll', 'type', 'key', 'hold_key', 'wait']);
const HALTED = 'Not executed: an earlier computer action in this turn failed.';

const safeId = (id, fallback) => (typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : fallback);

/** Suhbatdagi oxirgi (berilgan joygacha) ekran rasmining o'lchami — koordinatalarni o'girish uchun. */
export function lastShot(contents, upto = contents.length) {
  for (let i = Math.min(upto, contents.length) - 1; i >= 0; i--) {
    for (const p of contents[i].parts || []) {
      const s = p.functionResponse?.response?.screen;
      if (s && Number(s.w) > 0 && Number(s.h) > 0) return { w: Number(s.w), h: Number(s.h) };
    }
  }
  return { w: 1280, h: 800 };
}

const scalePoint = (pt, sx, sy) => (Array.isArray(pt) ? pt.map((n, i) => Math.round((Number(n) || 0) * (i % 2 ? sy : sx))) : pt);

/** Ekran amali argumentlari: 'norm' (0–1000, Gemini) ↔ 'px' (rasm piksellari, Claude). */
export function convertScreenArgs(args, to, shot) {
  const from = args.space === 'norm' ? 'norm' : 'px';
  const out = { ...args, space: to };
  if (from === to) return out;
  const sx = to === 'px' ? shot.w / 1000 : 1000 / shot.w;
  const sy = to === 'px' ? shot.h / 1000 : 1000 / shot.h;
  for (const k of ['coordinate', 'start_coordinate', 'region']) if (Array.isArray(out[k])) out[k] = scalePoint(out[k], sx, sy);
  return out;
}

function resultText(response) {
  const { image, screen, ...rest } = response;
  if (typeof rest.result === 'string' && Object.keys(rest).length === 1) return rest.result || 'OK';
  const s = JSON.stringify(rest);
  return s === '{}' ? 'OK' : s;
}

/**
 * Gemini ko'rinishidagi suhbat → Claude `messages`.
 * keepThinking: o'ylash bloklari faqat tarix o'zgarmagan bo'lsa yuboriladi
 * (aks holda API ularni rad etadi) — hammasi yoki hech biri.
 */
export function toClaudeMessages(contents, { keepThinking = true } = {}) {
  const messages = [];
  const push = (role, blocks) => {
    if (!blocks.length) return;
    const last = messages[messages.length - 1];
    if (last?.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };
  let open = []; // javobi kutilayotgan chaqiruvlar: { id, name, screen }
  contents.forEach((c, i) => {
    if (c.role === 'model') {
      const blocks = [];
      open = [];
      (c.parts || []).forEach((p, j) => {
        if (p.claude?.type === 'thinking' || p.claude?.type === 'redacted_thinking') {
          if (keepThinking) blocks.push(p.claude);
          return;
        }
        if (p.thought) return;
        if (typeof p.text === 'string' && p.text.trim()) blocks.push({ type: 'text', text: p.text });
        if (p.functionCall) {
          const id = safeId(p.functionCall.id, `call_${i}_${j}`);
          const args = isObj(p.functionCall.args) ? p.functionCall.args : {};
          if (p.functionCall.name === COMPUTER) {
            const { action, space, shot, ...input } = convertScreenArgs(args, 'px', lastShot(contents, i));
            const name = SCREEN_MEMBERS.has(action) ? action : 'screenshot';
            blocks.push({ type: 'tool_use', id, name, toolset_name: COMPUTER, input });
            open.push({ id, raw: p.functionCall.id, name: COMPUTER });
          } else {
            blocks.push({ type: 'tool_use', id, name: p.functionCall.name, input: args });
            open.push({ id, raw: p.functionCall.id, name: p.functionCall.name });
          }
        }
      });
      push('assistant', blocks.length ? blocks : [{ type: 'text', text: '…' }]);
      return;
    }
    const results = [];
    const rest = [];
    for (const p of c.parts || []) {
      if (p.functionResponse) {
        const fr = p.functionResponse;
        let at = open.findIndex((o) => fr.id && o.raw === fr.id);
        if (at < 0) at = open.findIndex((o) => o.name === fr.name);
        if (at < 0) continue;
        const [o] = open.splice(at, 1);
        const r = isObj(fr.response) ? fr.response : { result: String(fr.response ?? '') };
        const screen = o.name === COMPUTER ? { toolset_name: COMPUTER } : {};
        if (r.error) {
          results.push({ type: 'tool_result', tool_use_id: o.id, ...screen, is_error: true, content: r.halted ? HALTED : resultText(r).slice(0, 60_000) });
          continue;
        }
        const blocks = [];
        const text = resultText(r);
        if (!r.image || (o.name !== COMPUTER && text !== 'OK')) blocks.push({ type: 'text', text });
        if (r.image?.data) blocks.push({ type: 'image', source: { type: 'base64', media_type: r.image.mime || 'image/jpeg', data: r.image.data } });
        results.push({ type: 'tool_result', tool_use_id: o.id, ...screen, content: blocks });
      } else if (typeof p.text === 'string' && p.text.trim()) rest.push({ type: 'text', text: p.text });
      else if (p.inlineData?.data) rest.push({ type: 'image', source: { type: 'base64', media_type: p.inlineData.mimeType, data: p.inlineData.data } });
    }
    // Har bir chaqiruvga javob bo'lishi shart — bo'lmasa API butun so'rovni rad etadi.
    for (const o of open) results.push({ type: 'tool_result', tool_use_id: o.id, ...(o.name === COMPUTER ? { toolset_name: COMPUTER } : {}), is_error: true, content: 'No result (the task was interrupted).' });
    open = [];
    push('user', [...results, ...rest]);
  });
  if (messages[messages.length - 1]?.role !== 'user') messages.push({ role: 'user', content: [{ type: 'text', text: 'Davom et.' }] });
  return messages;
}

/** Claude javobi → bizning ko'rinish (Gemini parts). */
export function fromClaudeBlocks(blocks) {
  const parts = [];
  for (const b of blocks) {
    if (b.type === 'thinking' || b.type === 'redacted_thinking') parts.push({ thought: true, claude: b });
    else if (b.type === 'text' && b.text) parts.push({ text: b.text });
    else if (b.type === 'tool_use') {
      const input = isObj(b.input) ? b.input : {};
      parts.push(
        b.toolset_name === COMPUTER
          ? { functionCall: { id: b.id, name: COMPUTER, args: { action: b.name, ...input, space: 'px' } } }
          : { functionCall: { id: b.id, name: b.name, args: input } }
      );
    }
  }
  return parts;
}

/** Gemini sxemasi (OBJECT, STRING…) → JSON Schema. */
function lowerSchema(s) {
  if (Array.isArray(s)) return s.map(lowerSchema);
  if (!isObj(s)) return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type') out.type = String(v).toLowerCase();
    else if (k === 'properties') out.properties = Object.fromEntries(Object.entries(v).map(([n, p]) => [n, lowerSchema(p)]));
    else if (k === 'items') out.items = lowerSchema(v);
    else out[k] = v;
  }
  return out;
}

export function toClaudeTools(functions, { screen = false } = {}) {
  const tools = functions
    .filter((f) => f.name !== COMPUTER)
    .map((f) => ({ name: f.name, description: f.description, input_schema: f.parameters ? lowerSchema(f.parameters) : { type: 'object', properties: {} } }));
  if (screen) tools.push({ type: 'computer_toolset_20260801' });
  // Tizim matni va asboblar har qadamda bir xil — keshlanadi (o'qish 10 barobar arzon).
  if (tools.length) tools[tools.length - 1].cache_control = { type: 'ephemeral' };
  return tools;
}

// ---------------- So'rov ----------------

function errorFrom(status, text, headers) {
  let j = null;
  try {
    j = JSON.parse(text);
  } catch {}
  const e = j?.error || {};
  return new ClaudeError(`Claude ${status || ''} ${e.message || String(text || '').slice(0, 300) || 'xato'}`.trim(), {
    status,
    type: e.type || '',
    retryAfter: Number(headers?.get?.('retry-after')) || 0,
  });
}

/**
 * Bitta so'rov (oqim bilan o'qiladi). Qaytaradi: { blocks, stopReason, usage, model }.
 * onText(piece) — matn bo'laklari; signal — foydalanuvchi to'xtatsa; deadline — ms (Date.now() bo'yicha).
 */
export async function claudeMessage({ model = CLAUDE_FAST, system, messages, tools, effort = 'medium', maxTokens = 16000, signal, deadline, onText, firstByteMs = FIRST_BYTE_MS }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new ClaudeError('ANTHROPIC_API_KEY yoʻq', { status: 401 });
  const ctrl = new AbortController();
  let why = '';
  let timer = null;
  const kill = (reason) => {
    why = why || reason;
    ctrl.abort();
  };
  const arm = (ms) => {
    clearTimeout(timer);
    const left = deadline ? deadline - Date.now() : Infinity;
    timer = setTimeout(() => kill('timeout'), Math.max(1, Math.min(ms, left)));
  };
  const onUser = () => kill('user');
  if (signal?.aborted) kill('user');
  signal?.addEventListener('abort', onUser, { once: true });
  const base = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
  try {
    arm(firstByteMs);
    const res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': API_VERSION },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        stream: true,
        ...(system ? { system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] } : {}),
        thinking: { type: 'adaptive' },
        output_config: { effort },
        messages,
        ...(tools?.length ? { tools } : {}),
      }),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) throw errorFrom(res.status, await res.text().catch(() => ''), res.headers);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const blocks = [];
    const usage = {};
    let stopReason = '';
    let usedModel = model;
    let buf = '';
    let ended = false;
    const handle = (evt) => {
      if (evt.type === 'message_start') {
        usedModel = evt.message?.model || usedModel;
        Object.assign(usage, evt.message?.usage || {});
      } else if (evt.type === 'content_block_start') {
        blocks[evt.index] = { ...evt.content_block, ...(evt.content_block?.type === 'tool_use' ? { _json: '' } : {}) };
      } else if (evt.type === 'content_block_delta') {
        const b = blocks[evt.index];
        const d = evt.delta || {};
        if (!b) return;
        if (d.type === 'text_delta') {
          b.text = (b.text || '') + d.text;
          onText?.(d.text);
        } else if (d.type === 'input_json_delta') b._json += d.partial_json || '';
        else if (d.type === 'thinking_delta') b.thinking = (b.thinking || '') + (d.thinking || '');
        else if (d.type === 'signature_delta') b.signature = (b.signature || '') + (d.signature || '');
      } else if (evt.type === 'content_block_stop') {
        const b = blocks[evt.index];
        if (b?.type === 'tool_use') {
          if (b._json) {
            try {
              b.input = JSON.parse(b._json);
            } catch {
              b.broken = true;
            }
          }
          delete b._json;
        }
      } else if (evt.type === 'message_delta') {
        stopReason = evt.delta?.stop_reason || stopReason;
        Object.assign(usage, evt.usage || {});
      } else if (evt.type === 'message_stop') ended = true;
      else if (evt.type === 'error') throw new ClaudeError(`Claude ${evt.error?.message || 'oqimda xato'}`, { status: evt.error?.type === 'overloaded_error' ? 529 : 500, type: evt.error?.type });
    };
    while (!ended) {
      arm(IDLE_MS);
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        let evt = null;
        try {
          evt = JSON.parse(line.slice(5));
        } catch {}
        if (evt) handle(evt);
      }
    }
    if (!ended) throw new ClaudeError('Claude oqimi uzildi (network)', { status: 502 });
    reader.cancel().catch(() => {});
    return { blocks: blocks.filter(Boolean).filter((b) => !b.broken), broken: blocks.some((b) => b?.broken), stopReason, usage, model: usedModel };
  } catch (err) {
    if (why === 'timeout') throw new ClaudeError('Claude timeout — javob bermadi', { status: 504 });
    if (why === 'user') throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    if (err instanceof ClaudeError) throw err;
    throw new ClaudeError(`Claude network: ${err?.message || err}`, { status: 502 });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onUser);
  }
}
