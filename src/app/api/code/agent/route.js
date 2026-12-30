import { GoogleGenAI } from '@google/genai';
import { auth } from '@/auth';
import { PLANS } from '@/app/plans';
import { getRedis } from '../../_lib/redis';
import { recordEvent } from '../../_lib/stats';
import { isUserBlocked, containsProfanity } from '../../_lib/moderation';
import { withRetry, friendlyAiError, modelForPlan, thinkingLevelForPlan } from '../../_lib/ai-generation';
import { codeAccess, usageKey, agentStepsKey, agentTaskKey } from '../../_lib/code-access';
import { agentToolsFor, computerSystemPrompt, sanitizeEnv } from '../../_lib/agent-prompt';
import { AGENT_MAX_CONTEXT, AGENT_MAX_STEPS } from '@/lib/code-studio';

// ============================================================
// Code bo'limi — AI'ning bitta "qadami".
//
// Klient (kompyuter ilovasi ichidagi yoki oddiy brauzerdagi sahifa) suhbatni yuboradi:
//   { taskId, contents: [...], env: {platform, osName, ...} }
// Server Gemini'dan keyingi qadamni so'raydi va QAYTARADI:
//   { content, calls: [{id,name,args}], text, done, step }
// Asboblarni server emas — foydalanuvchi kompyuteri bajaradi (ruxsat
// oynasi bilan), natijani functionResponse qilib keyingi so'rovda yuboradi.
// content (thoughtSignature bilan) o'zgartirilmasdan qaytarilishi kerak.
//
// Limit: vazifa Code kunlik limitidan 1 ta oladi (birinchi qadamda);
// har bir qadam alohida kunlik "qadamlar" chegarasiga kiradi.
// ============================================================

export const maxDuration = 120;
export const dynamic = 'force-dynamic';

const API_KEY = process.env.GEMINI_API_KEY;
const MAX_BODY = 900_000;
const MAX_TURNS = AGENT_MAX_STEPS * 2 + 6;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function sanitizePart(p) {
  if (!isObj(p)) return null;
  const out = {};
  if (typeof p.text === 'string') out.text = p.text.slice(0, 24000);
  if (p.thought === true) out.thought = true;
  if (typeof p.thoughtSignature === 'string' && p.thoughtSignature.length < 300_000) out.thoughtSignature = p.thoughtSignature;
  if (isObj(p.functionCall) && typeof p.functionCall.name === 'string') {
    out.functionCall = { name: p.functionCall.name.slice(0, 64), args: isObj(p.functionCall.args) ? p.functionCall.args : {} };
    if (typeof p.functionCall.id === 'string') out.functionCall.id = p.functionCall.id.slice(0, 128);
  }
  if (isObj(p.functionResponse) && typeof p.functionResponse.name === 'string') {
    const r = p.functionResponse.response;
    out.functionResponse = { name: p.functionResponse.name.slice(0, 64), response: isObj(r) ? r : { result: String(r ?? '') } };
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

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  if (!API_KEY) return Response.json({ error: "Server sozlamasida xato (API kalit). Admin bilan bog'laning." }, { status: 503 });

  const access = await codeAccess(email);
  if (!access.enabled || !access.computerEnabled) return Response.json({ error: 'Kod boʻlimi vaqtincha oʻchirilgan.' }, { status: 503 });
  if (!access.allowed) {
    return Response.json({ error: 'Kod boʻlimi Pro, Max va Ultra tariflarida ochiq.', requiresUpgrade: true, suggestedPlan: 'pro' }, { status: 402 });
  }
  if (await isUserBlocked(email)) return Response.json({ error: 'Hisobingiz vaqtincha cheklangan.' }, { status: 403 });

  const raw = await req.text().catch(() => '');
  if (raw.length > MAX_BODY) return Response.json({ error: 'Vazifa juda katta boʻlib ketdi — yangi vazifa sifatida davom ettiring.', tooLarge: true }, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'Notoʻgʻri soʻrov.' }, { status: 400 });
  }
  const taskId = String(body?.taskId || '');
  if (!/^[\w-]{8,64}$/.test(taskId)) return Response.json({ error: 'Notoʻgʻri vazifa.' }, { status: 400 });
  const contents = sanitizeContents(body?.contents);
  if (!contents) return Response.json({ error: 'Notoʻgʻri soʻrov.' }, { status: 400 });
  const texts = userTexts(contents);
  if (!texts.length || !texts[0].trim()) return Response.json({ error: 'Vazifani yozing.' }, { status: 400 });
  if (texts.some((t) => t.length > AGENT_MAX_CONTEXT)) return Response.json({ error: 'Vazifa matni juda uzun.' }, { status: 400 });
  if (containsProfanity(texts[texts.length - 1])) return Response.json({ error: 'Soʻrovda nojoʻya soʻz bor — boshqacha yozib koʻring.' }, { status: 400 });
  const env = sanitizeEnv(body?.env);
  const toolset = agentToolsFor(env);

  // --- Limitlar (atomik) ---
  const redis = getRedis();
  const taskKey = agentTaskKey(email, taskId);
  let step = 1;
  let newTask = false;
  let used = access.used;
  const rollback = [];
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
        return Response.json({ error: `Bu vazifa juda koʻp qadamga choʻzildi (${AGENT_MAX_STEPS} ta). Davomini yangi vazifa qilib yozing.`, stepLimit: true }, { status: 429 });
      }
      const day = await redis.incr(agentStepsKey(email));
      rollback.push(() => redis.decr(agentStepsKey(email)));
      if (day === 1) await redis.expire(agentStepsKey(email), 2 * 24 * 60 * 60);
      if (day > access.stepLimit) {
        for (const f of [...rollback].reverse()) await f().catch(() => {});
        return Response.json({ error: `Bugungi limit tugadi (${access.stepLimit} qadam). Ertaga yana ochiladi.`, limitReached: true }, { status: 429 });
      }
      if (newTask) {
        used = await redis.incr(usageKey(email));
        rollback.push(() => redis.decr(usageKey(email)));
        if (used === 1) await redis.expire(usageKey(email), 2 * 24 * 60 * 60);
        if (used > access.limit) {
          for (const f of [...rollback].reverse()) await f().catch(() => {});
          return Response.json({ error: `Bugungi limit tugadi (${access.limit} ta vazifa). Ertaga yana ochiladi.`, limit: access.limit, limitReached: true }, { status: 429 });
        }
      }
    } catch (err) {
      console.error('[agent] limit hisoblagich:', err?.message || err);
    }
  }

  const ai = new GoogleGenAI({ apiKey: API_KEY });
  const model = process.env.GEMINI_MODEL_AGENT || modelForPlan(PLANS[access.planId]);
  const config = {
    systemInstruction: computerSystemPrompt(env, body?.memory),
    tools: toolset.tools,
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    thinkingConfig: { thinkingLevel: thinkingLevelForPlan(access.planId) },
    maxOutputTokens: 16384,
    abortSignal: req.signal,
  };
  const t0 = Date.now();
  let usedModel = model;
  try {
    const res = await withRetry(
      async (m) => {
        usedModel = m;
        return ai.models.generateContent({ model: m, contents, config });
      },
      { model }
    );
    const cand = res?.candidates?.[0];
    const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    const calls = parts
      .filter((p) => p?.functionCall?.name)
      .map((p) => ({ id: p.functionCall.id || null, name: p.functionCall.name, args: isObj(p.functionCall.args) ? p.functionCall.args : {} }));
    const text = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    if (!parts.length) {
      const reason = String(cand?.finishReason || '');
      recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: false, ms: Date.now() - t0, model: usedModel, error: reason || 'empty' });
      for (const f of [...rollback].reverse()) await f().catch(() => {});
      return Response.json(
        {
          error: /SAFETY|PROHIBITED|BLOCK/i.test(reason)
            ? "Bu vazifani bajara olmayman — boshqacha so'rab ko'ring."
            : 'AI bu safar javob qaytarmadi — vazifani qayta yuboring.',
        },
        { status: 502 }
      );
    }
    const unknown = calls.filter((c) => !toolset.names.includes(c.name)).map((c) => c.name);
    if (unknown.length) console.warn('[agent] nomaʼlum asbob:', unknown.join(', '));
    recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: true, ms: Date.now() - t0, model: usedModel });
    return Response.json({
      content: { role: 'model', parts },
      calls,
      text,
      done: calls.length === 0,
      step,
      maxSteps: AGENT_MAX_STEPS,
      used: Math.min(used, access.limit),
      limit: access.limit,
    });
  } catch (err) {
    const aborted = req.signal?.aborted;
    if (!aborted) console.error('[agent] xato:', err?.message || err);
    // AI javob bermadi — bu qadam hisobga olinmaydi (birinchi qadam bo'lsa vazifa ham).
    for (const f of [...rollback].reverse()) await f().catch(() => {});
    recordEvent({ channel: 'web', kind: 'kompyuter', email, ok: false, ms: Date.now() - t0, model: usedModel, error: aborted ? 'aborted' : err });
    return Response.json({ error: friendlyAiError(err) }, { status: aborted ? 499 : 502 });
  }
}
