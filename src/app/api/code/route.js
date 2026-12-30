import { auth } from '@/auth';
import { getRedis } from '../_lib/redis';
import { recordEvent } from '../_lib/stats';
import { codeAccess, takeTaskSlot, usageKey } from '../_lib/code-access';
import { isUserBlocked, containsProfanity } from '../_lib/moderation';
import { friendlyAiError, retryStatusText } from '../_lib/ai-generation';
import { anyAiConfigured, writeLong } from '../_lib/ai-router';
import { offeredServices } from '../_lib/connect';
import { codeSystemPrompt, codeUserPrompt } from '../_lib/code-prompt';
import { memoryBlock } from '../_lib/agent-prompt';
import { CODE_MAX_HTML, CODE_MAX_PROMPT, normalizeAspect, normalizeDuration, extractHtml, titleFromHtml } from '@/lib/code-studio';

// ============================================================
// Code bo'limi — video, 3D, o'yin yasash. AI yozadi (oqim bilan), foydalanuvchining
// o'z kompyuteri jonlantiradi va MP4 ga render qiladi.
// v3.2.0: Code suhbatidagi vazifa ichidan chaqiriladi (taskId) — birinchisi vazifaning
// o'ziga kiradi, avtomatik tuzatish 2 martagacha bepul.
//
// GET  — holat: ochiqmi (tarif), bugun nechta ishlatildi, limit.
// POST — kod yozish / o'zgartirish / xatoni tuzatish. Javob: NDJSON oqimi
//        {type:'status'|'delta'|'ping'|'done'|'error', ...}
//
// Faqat Pro, Max, Ultra (to'langan yoki bonus kunlar — "active").
// Kunlik limit Redis'da atomik INCR bilan; AI hech narsa qaytara olmasa — qaytariladi.
// ============================================================

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ signedIn: false, enabled: true, allowed: false, planId: 'lite', limit: 0, used: 0, remaining: 0 });
  const a = await codeAccess(email);
  return Response.json({ signedIn: true, ...a, remaining: Math.max(0, a.limit - a.used), services: offeredServices().length > 0 });
}

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  if (!anyAiConfigured()) return Response.json({ error: "Server sozlamasida xato (API kalit). Admin bilan bog'laning." }, { status: 503 });

  const access = await codeAccess(email);
  if (!access.enabled) return Response.json({ error: 'Kod boʻlimi vaqtincha oʻchirilgan.' }, { status: 503 });
  if (!access.allowed) {
    return Response.json(
      { error: 'Kod boʻlimi Pro, Max va Ultra tariflarida ochiq.', requiresUpgrade: true, suggestedPlan: 'pro' },
      { status: 402 }
    );
  }
  if (await isUserBlocked(email)) return Response.json({ error: 'Hisobingiz vaqtincha cheklangan.' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const kind = body?.kind === 'app' ? 'app' : 'video';
  const aspect = normalizeAspect(body?.aspect);
  const duration = normalizeDuration(body?.duration);
  const prompt = String(body?.prompt || '').trim().slice(0, CODE_MAX_PROMPT);
  const baseHtml = typeof body?.baseHtml === 'string' ? body.baseHtml : '';
  const error = String(body?.error || '').trim().slice(0, 2000);

  if (baseHtml.length > CODE_MAX_HTML) return Response.json({ error: 'Joriy kod juda katta.' }, { status: 413 });
  if (!prompt && !(baseHtml && error)) return Response.json({ error: 'Nima yaratishni yozing.' }, { status: 400 });
  if (containsProfanity(prompt)) return Response.json({ error: 'Soʻrovda nojoʻya soʻz bor — boshqacha yozib koʻring.' }, { status: 400 });

  // Kunlik limit — atomik (bir vaqtda bir nechta so'rov yuborilsa ham oshib ketmaydi).
  const redis = getRedis();
  const key = usageKey(email);
  let counted = false;
  const slot = await takeTaskSlot(redis, email, String(body?.taskId || ''), Boolean(baseHtml && error));
  if (redis && !slot) {
    try {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, 2 * 24 * 60 * 60);
      if (n > access.limit) {
        await redis.decr(key);
        return Response.json(
          { error: `Bugungi limit tugadi (${access.limit} ta). Ertaga yana ochiladi.`, limit: access.limit, limitReached: true },
          { status: 429 }
        );
      }
      counted = true;
    } catch (err) {
      console.error('[code] limit hisoblagich:', err?.message || err);
    }
  }
  let slotUsed = Boolean(slot);
  const refund = async () => {
    if (slotUsed) {
      slotUsed = false;
      await slot.refund();
    }
    if (!counted || !redis) return;
    counted = false;
    await redis.decr(key).catch(() => {});
  };

  const contents = [{ role: 'user', parts: [{ text: codeUserPrompt({ kind, prompt, aspect, duration, baseHtml, error }) }] }];
  // v3.1.0: kompyuter xotirasidan mos eslatmalar (ilova yuboradi) — qisqartirilib, "ma'lumot" sifatida.
  const system = codeSystemPrompt({ aspect, duration }) + memoryBlock(body?.memory);

  const enc = new TextEncoder();
  const t0 = Date.now();
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (o) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
        } catch {
          closed = true;
        }
      };
      // Model "o'ylayotgan" paytda ham ulanish uzilmasin.
      const ping = setInterval(() => send({ type: 'ping', s: Math.round((Date.now() - t0) / 1000) }), 8000);
      let full = '';
      let usedModel = '';
      try {
        send({ type: 'status', text: baseHtml ? (error ? 'Xatoni tuzatyapman…' : 'Oʻzgartiryapman…') : 'AI oʻylayapti…' });
        let started = false;
        const r = await writeLong({
          system,
          contents,
          planId: access.planId,
          signal: req.signal,
          maxChars: CODE_MAX_HTML * 1.5,
          budgetMs: (maxDuration - 20) * 1000,
          onStatus: (info) => send({ type: 'status', text: retryStatusText(info) }),
          // Birinchi AI yarim yo'lda to'xtadi — ikkinchisi boshidan yozadi.
          onReset: () => {
            full = '';
            started = false;
            send({ type: 'reset' });
          },
          onText: (piece) => {
            if (!started) {
              started = true;
              send({ type: 'status', text: 'Sahna yigʻilyapti…' });
            }
            full += piece;
            send({ type: 'delta', text: piece });
          },
        });
        usedModel = r.model;
        const html = extractHtml(full);
        if (!html) throw new Error('EMPTY_CODE');
        send({ type: 'done', html, title: titleFromHtml(html), model: usedModel, ms: Date.now() - t0 });
        recordEvent({ channel: 'web', kind: 'code', email, ok: true, ms: Date.now() - t0, model: usedModel });
      } catch (err) {
        const aborted = req.signal?.aborted;
        if (!aborted) {
          await refund();
          send({
            type: 'error',
            error: err?.message === 'EMPTY_CODE' ? 'Natija toʻliq chiqmadi — qayta urinib koʻring (limit sarflanmadi).' : friendlyAiError(err),
          });
          console.error('[code] xato:', err?.message || err);
        }
        recordEvent({ channel: 'web', kind: 'code', email, ok: false, ms: Date.now() - t0, model: usedModel, error: aborted ? 'aborted' : err });
      } finally {
        clearInterval(ping);
        closed = true;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}
