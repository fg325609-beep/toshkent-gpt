// ============================================================
// Internet asboblari (v3.3.0) — Kod bo'limidagi AI uchun: qidirish va sahifani o'qish.
//
// Qidirish: Gemini + Google Search; u ishlamasa Claude'ning o'z qidiruvi.
// O'qish: faqat ochiq (public) http/https sahifalar. Serverning ichki tarmog'iga
// yo'l yo'q: har bir manzil (yo'naltirishdan keyin ham) IP bo'yicha tekshiriladi.
// ============================================================
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import { withRetry, isCooling, coolDown, isQuotaError, DEFAULT_MODEL, tashkentNowLine } from './ai-generation';
import { CLAUDE_FAST, claudeConfigured, claudeMessage } from './claude';
import { recordAiCost } from './ai-cost';

const SYSTEM = () => `Search the web and answer the query with a compact factual digest for another AI assistant: the key facts, numbers, dates, exact commands or official links. Prefer official and recent sources; if sources disagree, say so. No small talk. Write in the language of the query. Today: ${tashkentNowLine()}.`;

export async function webSearch(query, { signal } = {}) {
  const q = String(query || '').trim().slice(0, 400);
  if (!q) throw new Error('Nimani qidirish koʻrsatilmagan');
  let lastErr = null;
  if (process.env.GEMINI_API_KEY && !isCooling('tools:google_search')) {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      let used = '';
      const res = await withRetry(
        (m, s) => {
          used = m;
          return ai.models.generateContent({ model: m, contents: q, config: { systemInstruction: SYSTEM(), tools: [{ googleSearch: {} }], thinkingConfig: { thinkingLevel: 'low' }, maxOutputTokens: 4096, abortSignal: s } });
        },
        { model: process.env.GEMINI_MODEL_SEARCH || DEFAULT_MODEL, attemptMs: 25_000, deadline: Date.now() + 40_000, signal }
      );
      recordAiCost(used, res?.usageMetadata);
      const cand = res?.candidates?.[0];
      const text = (cand?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
      const links = (cand?.groundingMetadata?.groundingChunks || []).map((c) => c.web).filter((w) => w?.uri).map((w) => ({ title: String(w.title || '').slice(0, 120), url: w.uri }));
      if (text) return { answer: text.slice(0, 8000), sources: links.slice(0, 8) };
    } catch (err) {
      if (signal?.aborted) throw err;
      lastErr = err;
      if (isQuotaError(err)) coolDown('tools:google_search', 30 * 60 * 1000);
      console.warn('[web] Google qidiruvi ishlamadi:', String(err?.message || err).slice(0, 200));
    }
  }
  if (claudeConfigured()) {
    const r = await claudeMessage({
      model: CLAUDE_FAST,
      system: SYSTEM(),
      messages: [{ role: 'user', content: q }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
      effort: 'low',
      maxTokens: 6000,
      signal,
      deadline: Date.now() + 50_000,
    });
    recordAiCost(r.model, r.usage);
    const links = new Map();
    let text = '';
    for (const b of r.blocks) {
      if (b.type === 'text') text += b.text || '';
      if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const x of b.content) if (x.url && !links.has(x.url)) links.set(x.url, String(x.title || '').slice(0, 120));
    }
    if (text.trim()) return { answer: text.trim().slice(0, 8000), sources: [...links].slice(0, 8).map(([url, title]) => ({ title, url })) };
  }
  throw lastErr || new Error('Internetdan qidirish hozircha ishlamayapti');
}

// ---------------- Sahifani o'qish ----------------

export function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  const v = ip.toLowerCase();
  const mapped = v.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateIp(mapped[1]);
  return !/^[23]/.test(v); // global unicast (2000::/3) dan boshqa hammasi — yo'q
}

const NOPE = 'Bu manzilni oʻqib boʻlmaydi';

/** Ulanish paytidagi haqiqiy IP tekshiriladi — nom keyin boshqa manzilga "sakrasa" ham ichki tarmoqqa o'tolmaydi. */
function safeLookup(host, options, cb) {
  dns.lookup(host, { ...options, all: true }, (err, list) => {
    if (err || !list?.length) return cb(new Error('Bunday sayt topilmadi'));
    if (list.some((x) => privateIp(x.address))) return cb(new Error(NOPE));
    return options?.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}

/** Bitta GET: { status, headers, body } — eng ko'pi `max` bayt o'qiladi. */
function get(u, { signal, max }) {
  if (!/^https?:$/.test(u.protocol)) throw new Error('Faqat http va https manzillar oʻqiladi');
  if ((u.port && !['80', '443', '8080', '8443'].includes(u.port)) || u.username || u.password) throw new Error(NOPE);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && privateIp(host)) throw new Error(NOPE);
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request(
      u,
      {
        signal,
        lookup: safeLookup,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; ToshkentGPT/3.3; +https://www.toshkentgpt.uz)', accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.8', 'accept-language': 'uz,ru;q=0.8,en;q=0.7', 'accept-encoding': 'identity' },
      },
      (res) => {
        const chunks = [];
        let size = 0;
        const end = () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
        res.on('data', (c) => {
          chunks.push(c);
          size += c.length;
          if (size > max) {
            end();
            res.destroy();
          }
        });
        res.on('end', end);
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.end();
  });
}

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.slice(e[1].toLowerCase() === 'x' ? 2 : 1), e[1].toLowerCase() === 'x' ? 16 : 10) || 32)) : ENT[e.toLowerCase()] ?? m));

export function pageText(html) {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim());
  const main = html.match(/<(main|article)[\s>][\s\S]*<\/\1>/i)?.[0] || html.match(/<body[\s\S]*<\/body>/i)?.[0] || html;
  const text = decode(
    main
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|nav|footer|form|iframe|template)[\s>][\s\S]*?<\/\1>/gi, ' ')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<(br|hr|p|div|tr|h[1-6]|section|ul|ol|table)\b[^>]*>|<\/(p|div|tr|h[1-6]|section|ul|ol|table)>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, text };
}

export async function readWeb(url, { signal } = {}) {
  let u;
  try {
    u = new URL(String(url || '').trim());
  } catch {
    throw new Error('Manzil notoʻgʻri');
  }
  const limit = AbortSignal.timeout(15_000);
  const sig = signal ? AbortSignal.any([signal, limit]) : limit;
  for (let hop = 0; hop < 5; hop++) {
    const res = await get(u, { signal: sig, max: 2_000_000 });
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      u = new URL(res.headers.location, u);
      continue;
    }
    if (res.status !== 200) throw new Error(`Sayt javob bermadi (${res.status})`);
    const type = String(res.headers['content-type'] || '');
    if (type && !/text\/|json|xml/i.test(type)) throw new Error('Bu sahifa matn emas (fayl yoki rasm)');
    let dec;
    try {
      dec = new TextDecoder(type.match(/charset=([\w-]+)/i)?.[1] || 'utf-8');
    } catch {
      dec = new TextDecoder();
    }
    const raw = dec.decode(res.body);
    const { title, text } = /html/i.test(type) ? pageText(raw) : { title: '', text: raw };
    return { url: u.toString(), title, text: text.slice(0, 20_000), truncated: text.length > 20_000, ...(text.length < 200 ? { note: 'Very little text: the page may need a browser. Use open_url and the screen if available.' } : {}) };
  }
  throw new Error('Sayt juda koʻp yoʻnaltirdi');
}
