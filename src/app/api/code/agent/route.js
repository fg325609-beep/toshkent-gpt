import { auth } from '@/auth';
import { getRedis } from '../../_lib/redis';
import { recordEvent } from '../../_lib/stats';
import { isUserBlocked, containsProfanity } from '../../_lib/moderation';
import { friendlyAiError } from '../../_lib/ai-generation';
import { agentStep, anyAiConfigured } from '../../_lib/ai-router';
import { codeAccess, usageKey, agentStepsKey, agentTaskKey } from '../../_lib/code-access';
import { agentToolsFor, computerSystemPrompt, sanitizeEnv } from '../../_lib/agent-prompt';
import { userServices } from '../../_lib/connect';
import { AGENT_MAX_CONTEXT, AGENT_MAX_STEPS } from '@/lib/code-studio';

// ============================================================
// Code bo'limi — AI'ning bitta "qadami".
//
// Klient (kompyuter ilovasi ichidagi yoki oddiy brauzerdagi sahifa) suhbatni yuboradi:
//   { taskId, contents: [...], env: {platform, osName, ...}, v: 2 }
// Server AI'dan (Claude yoki Gemini — ai-router.js) keyingi qadamni so'raydi:
//   { content, calls: [{id,name,args}], text, done, step }
// Asboblarni server emas — foydalanuvchi kompyuteri bajaradi (ruxsat
// oynasi bilan), natijani functionResponse qilib keyingi so'rovda yuboradi.
// content o'zgartirilmasdan qaytarilishi kerak.
//
// v3.3.0: "accept: application/x-ndjson" bo'lsa javob oqim bilan keladi —
// {type:'ping'} qatorlari AI o'ylayotganda ulanishni ushlab turadi, oxirida
// {type:'result', status, body}. Shu tufayli uzoq qadamda ham aloqa uzilmaydi.
//
// Limit: vazifa Code kunlik limitidan 1 ta oladi (birinchi qadamda);
// har bir qadam alohida kunlik "qadamlar" chegarasiga kiradi.
// ============================================================

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const BUDGET_MS = 200_000;
const MAX_BODY = 3_600_000; // ekran rasmlari bilan (Vercel chegarasi 4.5 MB)
const MAX_TEXT = 900_000;
const MAX_IMAGE = 1_400_000;
const MAX_TURNS = AGENT_MAX_STEPS * 2 + 6;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Claude'ga xos qism: faqat o'ylash bloki (imzosi bilan) o'tadi. */
function sanitizeClaude(c) {
  if (!isObj(c)) return null;
  if (c.type === 'thinking' && typeof c.signature === 'string' && c.signature.length < 300_000) return { type: 'thinking', thinking: String(c.thinking || '').slice(0, 100_000), signature: c.signature };
  if (c.type === 'redacted_thinking' && typeof c.data === 'string' && c.data.length < 300_000) return { type: 'redacted_thinking', data: c.data };
  return null;
}

function sanitizeResponse(r) {
  if (!isObj(r)) return { result: String(r ?? '') };
  const { image, screen, ...rest } = r;
  const out = { ...rest };
  if (isObj(image) && /^image\/(jpeg|png)$/.test(image.mime) && typeof image.data === 'string' && image.data.length <= MAX_IMAGE && /^[A-Za-z0-9+/=]+$/.test(image.data)) out.image = { mime: image.mime, data: image.data };
  if (isObj(screen)) out.screen = { w: Math.min(8000, Math.max(1, Number(screen.w) || 1280)), h: Math.min(8000, Math.max(1, Number(screen.h) || 800)) };
  return out;
}

function sanitizePart(p) {
  if (!isObj(p)) return null;
  const out = {};
  if (typeof p.text === 'string') out.text = p.text.slice(0, 24000);
  if (p.thought === true) out.thought = true;
  const claude = sanitizeClaude(p.claude);
  if (claude) out.claude = claude;
  if (typeof p.thoughtSignature === 'string' && p.thoughtSignature.length < 300_000) out.thoughtSignature = p.thoughtSignature;
  if (isObj(p.functionCall) && typeof p.functionCall.name === 'string') {
    out.functionCall = { name: p.functionCall.name.slice(0, 64), args: isObj(p.functionCall.args) ? p.functionCall.args : {} };
    if (typeof p.functionCall.id === 'string') out.functionCall.id = p.functionCall.id.slice(0, 128);
  }
  if (isObj(p.functionResponse) && typeof p.functionResponse.name === 'string') {
    out.functionResponse = { name: p.functionResponse.name.slice(0, 64), response: sanitizeResponse(p.functionResponse.response) };
    if (typeof p.functionResponse.id === 'string') out.functionResponse.id = p.functionResponse.id.slice(0, 128);
  }
  return Object.keys(out).length ? out : null;
}

function sanitizeContents(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_TURNS) return null;
  const out = [];
  for (const c of list) {
    if (!isObj(c) || !['user', 'model'].includes(c.role) || !Array.isArray(c.parts)) return null;
    const parts = c.parts.map(sanitizePart).filter(Boolean);
    if (!parts.length) return null;
    out.push({ role: c.role, parts });
  }
  if (out[0].role !== 'user') return null;
  return out;
}

const userTexts = (contents) =>
  contents
    .filter((c) => c.role === 'user')
    .flatMap((c) => c.parts)
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text);

const reply = (body, status = 200) => ({ body, status });

/** Tekshiruvlar va bitta AI qadami. Qaytaradi: { status, body }. */
async function handle(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return reply({ error: 'Avval tizimga kiring.' }, 401);
  if (!anyAiConfigured()) return reply({ error: "Server sozlamasida xato (API kalit). Admin bilan bog'laning." }, 503);

  const access = await codeAccess(email);
  if (!access.enabled || !access.computerEnabled) return reply({ error: 'Kod boʻlimi vaqtincha oʻchirilgan.' }, 503);
  if (!access.allowed) return reply({ error: 'Kod boʻlimi Pro, Max va Ultra tariflarida ochiq.', requiresUpgrade: true, suggestedPlan: 'pro' }, 402);
  if (await isUserBlocked(email)) return reply({ error: 'Hisobingiz vaqtincha cheklangan.' }, 403);

  const raw = await req.text().catch(() => '');
  const tooLarge = reply({ error: 'Vazifa juda katta boʻlib ketdi — yangi vazifa sifatida davom ettiring.', tooLarge: true }, 413);
  if (raw.length > MAX_BODY) return tooLarge;
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Notoʻgʻri soʻrov.' }, 400);
  }
  const taskId = String(body?.taskId || '');
  if (!/^[\w-]{8,64}$/.test(taskId)) return reply({ error: 'Notoʻgʻri vazifa.' }, 400);
  const contents = sanitizeContents(body?.contents);
  if (!contents) return reply({ error: 'Notoʻgʻri soʻrov.' }, 400);
  let images = 0;
  for (const c of contents) for (const p of c.parts) images += p.functionResponse?.response?.image?.data.length || 0;
  if (raw.length - images > MAX_TEXT) return tooLarge;
  const texts = userTexts(contents);
  if (!texts.length || !texts.some((t) => t.trim())) return reply({ error: 'Vazifani yozing.' }, 400);
  if (texts.some((t) => t.length > AGENT_MAX_CONTEXT)) return reply({ error: 'Vazifa matni juda uzun.' }, 400);
  if (containsProfanity(texts[texts.length - 1])) return reply({ error: 'Soʻrovda nojoʻya soʻz bor — boshqacha yozib koʻring.' }, 400);
  const env = sanitizeEnv(body?.env);
  const services = env.caps.includes('connect') ? await userServices(email) : null;
  const toolset = agentToolsFor(env, services);

  // --- Limitlar (atomik) ---
  const redis = getRedis();
  const taskKey = agentTaskKey(email, taskId);
  let step = 1;
  let newTask = false;
  let used = access.used;
  const rollback = [];
  const undo = async () => {
    for (const f of [...rollback].reverse()) await f().catch(() => {});
  };
  if (redis) {
    try {
      step = await redis.incr(taskKey);
      rollback.push(() => redis.decr(taskKey));
      if (step === 1) {
        newTask = true;
        await redis.expire(taskKey, 24 * 60 * 60);
      }
      if (step > AGENT_MAX_STEPS) {
        await redis.decr(taskKey);
        return reply({ error: `Bu vazifa juda koʻp qadamga choʻzildi (${AGENT_MAX_STEPS} ta). Davomini yangi vazifa qilib yozing.`, stepLimit: true }, 429);
      }
      const day = await redis.incr(agentStepsKey(email));
      rollback.push(() => redis.decr(agentStepsKey(email)));
      if (day === 1) await redis.expire(agentStepsKey(email), 2 * 24 * 60 * 60);
      if (day > access.stepLimit) {
        await undo();
        return reply({ error: `Bugungi limit tugadi (${access.stepLimit} qadam). Ertaga yana ochiladi.`, limitReached: true }, 429);
      }
      if (newTask) {
        used = await redis.incr(usageKey(email));
        rollback.push(() => redis.decr(usageKey(email)));
        if (used === 1) await redis.expire(usageKey(email), 2 * 24 * 60 * 60);
        if (used > access.limit) {
          await undo();
          return reply({ error: `Bugungi limit tugadi (${access.limit} ta vazifa). Ertaga yana ochiladi.`, limit: access.limit, limitReached: true }, 429);
        }
      }
    } catch (err) {
      console.error('[agent] limit hisoblagich:', err?.message || err);
    }
  }

  const t0 = Date.now();
  try {
    const r = await agentStep({
      // Yangi sahifa (v: 2) vaqt va xotirani xabar ichida yuboradi — tizim matni har qadamda bir xil qoladi.
      system: computerSystemPrompt(env, body?.memory, { withNow: body?.v !== 2, services }),
      functions: toolset.functions,
      contents,
      planId: access.planId,
      signal: req.signal,
      budgetMs: BUDGET_MS,
    });
    const calls = r.parts
      .filter((p) => p?.functionCall?.name)
      .map((p) => ({ id: p.functionCall.id || null, name: p.functionCall.name, args: isObj(p.functionCall.args) ? p.functionCall.args : {} }));
    const text = r.parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    if (r.refused || (!calls.length && !text)) {
      recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: false, ms: Date.now() - t0, model: r.model, error: r.refused ? 'refusal' : 'empty' });
      await undo();
      return reply({ error: r.refused ? "Bu vazifani bajara olmayman — boshqacha so'rab ko'ring." : 'AI bu safar javob qaytarmadi — «Qayta urinish»ni bosing.', refused: Boolean(r.refused) }, 502);
    }
    const unknown = calls.filter((c) => !toolset.names.includes(c.name)).map((c) => c.name);
    if (unknown.length) console.warn('[agent] nomaʼlum asbob:', unknown.join(', '));
    recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: true, ms: Date.now() - t0, model: r.model });
    return reply({
      content: { role: 'model', parts: r.parts },
      calls,
      text,
      done: calls.length === 0,
      ...(r.dropThoughts ? { dropThoughts: true } : {}),
      step,
      maxSteps: AGENT_MAX_STEPS,
      used: Math.min(used, access.limit),
      limit: access.limit,
    });
  } catch (err) {
    const aborted = req.signal?.aborted;
    if (!aborted) console.error('[agent] xato:', err?.message || err);
    // AI javob bermadi — bu qadam hisobga olinmaydi (birinchi qadam bo'lsa vazifa ham).
    await undo();
    recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: false, ms: Date.now() - t0, model: 'agent', error: aborted ? 'aborted' : err });
    return reply({ error: friendlyAiError(err), again: true }, aborted ? 499 : 502);
  }
}

export async function POST(req) {
  if (!/application\/x-ndjson/.test(req.headers.get('accept') || '')) {
    const { body, status } = await handle(req);
    return Response.json(body, { status });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o) => {
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
        } catch {}
      };
      send({ type: 'ping' });
      const ping = setInterval(() => send({ type: 'ping' }), 5000);
      let out;
      try {
        out = await handle(req);
      } catch (err) {
        console.error('[agent] kutilmagan xato:', err?.message || err);
        out = reply({ error: 'Kutilmagan xato — «Qayta urinish»ni bosing.', again: true }, 500);
      }
      clearInterval(ping);
      send({ type: 'result', ...out });
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}
