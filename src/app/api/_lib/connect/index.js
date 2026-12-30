// ============================================================
// Ulangan xizmatlar: holat, ulash, uzish va AI chaqirgan amalni bajarish (v3.3.0).
// ============================================================
import { createHash, randomBytes } from 'node:crypto';
import { getRedis } from '../redis';
import { SERVICES, WRITE_TOOLS, serviceOfTool } from './tools';
import { createState, loadMany, takeState } from './store';
import { ConnectError, GOOGLE_SERVICES, googleAuthUrl, googleConnectState, googleDisconnect, googleFinish, googleTools } from './google';
import { notionAuthUrl, notionDisconnect, notionFinish, notionTools } from './notion';

const TOOLS = { ...googleTools, ...notionTools };
const DAILY_CALLS = 400;

/** Shu saytda ulash mumkin bo'lgan xizmatlar (Google uchun kalit qo'yilgan bo'lsagina). */
export function offeredServices() {
  if (process.env.CONNECT_DISABLED === '1' || !getRedis()) return [];
  return Object.keys(SERVICES).filter((s) => SERVICES[s].provider !== 'google' || googleConnectState().ok);
}

/** { connected: ['gmail'], available: ['calendar'], accounts: {gmail: 'a@b.uz'} } */
export async function userServices(email) {
  const offered = offeredServices();
  const empty = { connected: [], available: offered, accounts: {} };
  if (!offered.length) return empty;
  try {
    const all = await loadMany(email, offered);
    const connected = offered.filter((s) => all[s]);
    return { connected, available: offered.filter((s) => !all[s]), accounts: Object.fromEntries(connected.map((s) => [s, all[s].account || ''])) };
  } catch (err) {
    console.error('[connect] holat:', err?.message || err);
    return { connected: [], available: [], accounts: {} };
  }
}

/** Qaytish manzili: rasmiy domenda doim bir xil (Google va Notion aynan shu yozuvni tekshiradi). */
export function connectRedirectUri(req) {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  if (/(^|\.)toshkentgpt\.uz$/i.test(host)) return 'https://www.toshkentgpt.uz/api/connect/callback';
  const proto = req.headers.get('x-forwarded-proto') || (/^(localhost|127\.)/.test(host) ? 'http' : 'https');
  return `${proto}://${host}/api/connect/callback`;
}

export async function beginConnect({ email, service, req }) {
  if (!offeredServices().includes(service)) throw new ConnectError('Bu xizmat hozircha ulanmaydi');
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const redirectUri = connectRedirectUri(req);
  const state = await createState({ email, service, verifier, redirectUri });
  return SERVICES[service].provider === 'google' ? googleAuthUrl({ service, state, redirectUri, challenge, email }) : notionAuthUrl({ state, redirectUri, challenge });
}

/** email — brauzerda HOZIR kirgan foydalanuvchi: boshlagan odam bilan bir xil bo'lishi shart. */
export async function finishConnect({ email, state, code }) {
  const st = await takeState(state);
  if (!st) throw new ConnectError('Ulash vaqti tugadi. Qaytadan boshlang.');
  if (st.email !== email) throw new ConnectError('Boshqa hisobdan boshlangan. Qaytadan boshlang.');
  const args = { email, service: st.service, code, redirectUri: st.redirectUri, verifier: st.verifier };
  const r = SERVICES[st.service]?.provider === 'google' ? await googleFinish(args) : await notionFinish(args);
  return { service: st.service, ...r };
}

export async function disconnect(email, service) {
  if (GOOGLE_SERVICES.includes(service)) {
    const { connected } = await userServices(email);
    await googleDisconnect(email, service, connected.some((s) => s !== service && GOOGLE_SERVICES.includes(s)));
  } else if (service === 'notion') await notionDisconnect(email);
}

/** AI so'ragan amal. Natija: { ok, result } | { ok:false, error, notConnected?, needsConfirm? } */
export async function runConnectTool({ email, name, args, confirmed }) {
  const fn = Object.prototype.hasOwnProperty.call(TOOLS, name) ? TOOLS[name] : null;
  const service = serviceOfTool(name);
  if (!fn || !offeredServices().includes(service)) return { ok: false, error: 'Bunday amal yoʻq' };
  if (WRITE_TOOLS.has(name) && confirmed !== true) return { ok: false, needsConfirm: true, error: 'Foydalanuvchi tasdigʻi kerak' };
  const redis = getRedis();
  if (redis) {
    const k = `tg:connect:calls:${email}:${new Date().toISOString().slice(0, 10)}`;
    const n = await redis.incr(k).catch(() => 0);
    if (n === 1) await redis.expire(k, 2 * 24 * 60 * 60).catch(() => {});
    if (n > DAILY_CALLS) return { ok: false, limit: true, error: 'Bugun ulangan xizmatlarga soʻrovlar limiti tugadi' };
  }
  try {
    return { ok: true, result: await fn(email, args && typeof args === 'object' ? args : {}) };
  } catch (err) {
    if (err instanceof ConnectError) return { ok: false, error: err.message, ...(err.reconnect ? { notConnected: true, service } : {}) };
    console.error(`[connect] ${name}:`, err?.message || err);
    return { ok: false, error: /timeout|aborted/i.test(String(err?.message)) ? 'Xizmat javob bermadi, qayta urinish mumkin' : 'Xizmat bilan aloqa uzildi' };
  }
}
