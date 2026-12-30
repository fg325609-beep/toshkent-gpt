// ============================================================
// AI xarajati hisobi (v3.3.0) — admin panelida "bugun / shu oy taxminan necha dollar"
// ko'rinib turishi uchun. Narxlar rasmiy sahifalardagi 1 million token narxi;
// o'zgarsa AI_PRICES env orqali yangilanadi: {"model-nomi":[kirish,chiqish,kesh]}.
// Bu — taxmin: aniq summa Anthropic va Google hisob sahifalarida.
// ============================================================
import { getRedis } from './redis';

// [kirish, chiqish, keshdan o'qish] — $ / 1M token. Google narxi 2027-yil 1-yanvardan ikki baravar.
const G38 = () => (Date.now() >= Date.UTC(2027, 0, 1) ? [1.5, 7.5, 0.15] : [0.75, 3.75, 0.075]);
const BASE = {
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-sonnet-5-6': [2, 10, 0.1],
  'claude-sonnet-5-5': [2, 10, 0.1],
  'gemini-3.5-flash-lite': [0.3, 2.5, 0.03],
};
let custom = null;
function priceOf(model) {
  if (custom === null) {
    try {
      custom = JSON.parse(process.env.AI_PRICES || '{}');
    } catch {
      custom = {};
    }
  }
  const m = String(model || '');
  return custom[m] || BASE[m] || (/^gemini/.test(m) ? G38() : /haiku/.test(m) ? BASE['claude-haiku-5-5'] : [2, 10, 0.1]);
}

/** Bitta so'rov narxi, dollarning milliondan bir qismida (butun son). */
export function costMicros(model, usage) {
  if (!usage) return 0;
  const [pi, po, pc] = priceOf(model);
  let input;
  let output;
  let cached;
  let written = 0;
  if ('input_tokens' in usage || 'output_tokens' in usage) {
    input = Number(usage.input_tokens) || 0;
    output = Number(usage.output_tokens) || 0;
    cached = Number(usage.cache_read_input_tokens) || 0;
    written = Number(usage.cache_creation_input_tokens) || 0;
  } else {
    cached = Number(usage.cachedContentTokenCount) || 0;
    input = Math.max(0, (Number(usage.promptTokenCount) || 0) - cached);
    output = (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0);
  }
  // Haiku 5.5: 100 mingdan uzun so'rovda hamma narx besh barobar.
  const k = /haiku-5-5/.test(String(model)) && input + cached + written > 100_000 ? 5 : 1;
  return Math.round(k * (input * pi + written * pi * 1.25 + cached * pc + output * po));
}

const family = (model) => (/^claude/.test(String(model)) ? 'claude' : 'gemini');

/** Hech qachon xato tashlamaydi va javobni kutdirmaydi. */
export function recordAiCost(model, usage) {
  const micros = costMicros(model, usage);
  const redis = micros ? getRedis() : null;
  if (!redis) return;
  const day = new Date().toISOString().slice(0, 10);
  const f = family(model);
  (async () => {
    const p = redis.pipeline();
    const d = `tg:aicost:${day}:${f}`;
    const m = `tg:aicost:${day.slice(0, 7)}:${f}`;
    p.incrby(d, micros);
    p.expire(d, 60 * 24 * 60 * 60);
    p.incrby(m, micros);
    p.expire(m, 400 * 24 * 60 * 60);
    await p.exec();
  })().catch(() => {});
}

export async function aiCostSummary() {
  const redis = getRedis();
  const zero = { claude: 0, gemini: 0 };
  if (!redis) return { today: zero, month: zero };
  const day = new Date().toISOString().slice(0, 10);
  const mo = day.slice(0, 7);
  try {
    const [a, b, c, d] = await redis.mget(`tg:aicost:${day}:claude`, `tg:aicost:${day}:gemini`, `tg:aicost:${mo}:claude`, `tg:aicost:${mo}:gemini`);
    const usd = (v) => Math.round((Number(v) || 0) / 100) / 10000;
    return { today: { claude: usd(a), gemini: usd(b) }, month: { claude: usd(c), gemini: usd(d) } };
  } catch {
    return { today: zero, month: zero };
  }
}
