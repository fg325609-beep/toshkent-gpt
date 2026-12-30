// ============================================================
// Notion (v3.3.0) — Notion'ning rasmiy MCP serveri orqali. Alohida kalit kerak emas:
// sayt o'zini avtomatik ro'yxatdan o'tkazadi (OAuth "dynamic client registration"),
// foydalanuvchi Notion sahifasida ruxsat beradi.
// ============================================================
import { getRedis } from '../redis';
import { loadTokens, saveTokens, dropTokens } from './store';
import { ConnectError } from './google';

const HOST = 'https://mcp.notion.com';
const MCP = `${HOST}/mcp`;
const PROTOCOL = '2025-06-18';

const post = (url, body, headers = {}) =>
  fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(20_000) });

/** Sayt uchun Notion'dagi "mijoz raqami" — bir marta olinadi va saqlanadi. */
async function clientId(redirectUri) {
  const redis = getRedis();
  const key = `tg:connect:notion-client:${redirectUri}`;
  const saved = await redis?.get(key);
  if (saved) return String(saved);
  const res = await post(`${HOST}/register`, JSON.stringify({ client_name: 'ToshkentGPT', client_uri: new URL(redirectUri).origin, redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }), { 'content-type': 'application/json' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.client_id) throw new ConnectError(`Notion: ${j.error_description || j.error || res.status}`);
  await redis?.set(key, j.client_id);
  return j.client_id;
}

export async function notionAuthUrl({ state, redirectUri, challenge }) {
  const u = new URL(`${HOST}/authorize`);
  u.search = new URLSearchParams({ client_id: await clientId(redirectUri), redirect_uri: redirectUri, response_type: 'code', state, code_challenge: challenge, code_challenge_method: 'S256', resource: MCP }).toString();
  return u.toString();
}

async function tokenRequest(params) {
  const res = await post(`${HOST}/token`, new URLSearchParams({ resource: MCP, ...params }), { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new ConnectError(`Notion: ${j.error_description || j.error || res.status}`, { reconnect: j.error === 'invalid_grant' });
  return j;
}

const pack = (t, old = {}) => ({ ...old, access: t.access_token, refresh: t.refresh_token || old.refresh || '', exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 });

export async function notionFinish({ email, code, redirectUri, verifier }) {
  const client = await clientId(redirectUri);
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: client, code_verifier: verifier });
  await saveTokens(email, 'notion', { ...pack(t), client, account: '', at: Date.now() });
  return { account: '' };
}

export async function notionDisconnect(email) {
  await dropTokens(email, 'notion');
}

async function access(email, force = false) {
  const t = await loadTokens(email, 'notion');
  if (!t) throw new ConnectError('Notion ulanmagan', { reconnect: true });
  if (!force && t.exp > Date.now() + 60_000) return t.access;
  if (!t.refresh) {
    await dropTokens(email, 'notion');
    throw new ConnectError('Notion ruxsati tugagan', { reconnect: true });
  }
  try {
    const next = pack(await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: t.client }), t);
    await saveTokens(email, 'notion', next);
    return next.access;
  } catch (err) {
    // Boshqa so'rov tokenni hozirgina yangilagan bo'lishi mumkin (eski refresh bir martalik).
    const again = await loadTokens(email, 'notion');
    if (again && again.refresh !== t.refresh) return again.access;
    if (err.reconnect) await dropTokens(email, 'notion');
    throw err;
  }
}

/** MCP javobi JSON yoki SSE bo'lishi mumkin — id bo'yicha kerakli javobni ajratadi. */
export function parseMcp(text, type, id) {
  if (!/event-stream/.test(type || '')) {
    const j = JSON.parse(text);
    return Array.isArray(j) ? j.find((x) => x.id === id) : j;
  }
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
    if (!data) continue;
    try {
      const j = JSON.parse(data);
      if (j.id === id) return j;
    } catch {}
  }
  return null;
}

async function mcpCall(email, tool, args) {
  let token = await access(email);
  for (let attempt = 0; ; attempt++) {
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` };
    const init = await post(MCP, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'ToshkentGPT', version: '3.3.0' } } }), headers);
    if (init.status === 401 && attempt === 0) {
      token = await access(email, true);
      continue;
    }
    const hello = init.ok ? parseMcp(await init.text(), init.headers.get('content-type'), 1) : null;
    if (!hello?.result) throw new ConnectError(`Notion javob bermadi (${init.status})`);
    const session = init.headers.get('mcp-session-id');
    const h2 = { ...headers, 'mcp-protocol-version': hello.result.protocolVersion || PROTOCOL, ...(session ? { 'mcp-session-id': session } : {}) };
    await post(MCP, JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), h2).then((r) => r.arrayBuffer()).catch(() => {});
    const res = await post(MCP, JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } }), h2);
    const out = res.ok ? parseMcp(await res.text(), res.headers.get('content-type'), 2) : null;
    if (session) fetch(MCP, { method: 'DELETE', headers: h2, signal: AbortSignal.timeout(5000) }).catch(() => {});
    if (!out || out.error) throw new ConnectError(`Notion: ${out?.error?.message || res.status}`);
    const text = (out.result?.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').slice(0, 40_000);
    if (out.result?.isError) throw new ConnectError(`Notion: ${text.slice(0, 400)}`);
    return text;
  }
}

export const notionTools = {
  notion_search: async (email, { query }) => ({ text: await mcpCall(email, 'notion-search', { query: String(query || '').slice(0, 300), query_type: 'internal' }) }),
  notion_read: async (email, { id }) => ({ text: await mcpCall(email, 'notion-fetch', { id: String(id || '').slice(0, 500) }) }),
  notion_create_page: async (email, { title, content }) => ({ text: await mcpCall(email, 'notion-create-pages', { creation_mode: 'draft', pages: [{ properties: { title: String(title || 'Yangi sahifa').slice(0, 300) }, content: String(content || '').slice(0, 60_000) }] }) }),
};
