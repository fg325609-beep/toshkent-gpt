// ============================================================
// Gmail, Google Calendar, Google Drive (v3.3.0).
//
// MUHIM: bu yerda saytga "Google bilan kirish" kaliti (AUTH_GOOGLE_ID) ISHLATILMAYDI.
// Google tasdiqlanmagan loyihada pochta kabi ruxsatlarni umrbod 100 ta odamga
// cheklaydi va chegara to'lsa o'sha loyihadagi kirishni ham o'chirib qo'yishi mumkin.
// Shuning uchun alohida Google Cloud loyihasi kerak:
//   GOOGLE_CONNECT_CLIENT_ID, GOOGLE_CONNECT_CLIENT_SECRET
// Ular qo'yilmaguncha bu xizmatlar foydalanuvchiga umuman ko'rinmaydi.
// ============================================================
import { extractDocumentText } from '../document-extract';
import { loadTokens, saveTokens, dropTokens } from './store';

const SCOPES = {
  gmail: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'],
  calendar: ['https://www.googleapis.com/auth/calendar.events'],
  drive: ['https://www.googleapis.com/auth/drive.readonly'],
};
export const GOOGLE_SERVICES = Object.keys(SCOPES);

const creds = () => ({ id: process.env.GOOGLE_CONNECT_CLIENT_ID || '', secret: process.env.GOOGLE_CONNECT_CLIENT_SECRET || '' });

export function googleConnectState() {
  const { id, secret } = creds();
  if (!id || !secret) return { ok: false, configured: false, detail: 'GOOGLE_CONNECT_CLIENT_ID / _SECRET sozlanmagan: Gmail, Calendar, Drive koʻrinmaydi' };
  if (id === process.env.AUTH_GOOGLE_ID) return { ok: false, configured: true, detail: 'Alohida Google loyihasi kerak: kirish kaliti (AUTH_GOOGLE_ID) bilan bir xil boʻlmasin' };
  return { ok: true, configured: true, detail: 'Gmail, Calendar, Drive ulash yoqilgan' };
}

export class ConnectError extends Error {
  constructor(message, { reconnect = false } = {}) {
    super(message);
    this.reconnect = reconnect;
  }
}

export function googleAuthUrl({ service, state, redirectUri, challenge, email }) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: creds().id,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: ['openid', 'email', ...SCOPES[service]].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    login_hint: email,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString();
  return u.toString();
}

async function tokenRequest(params) {
  const { id, secret } = creds();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new ConnectError(`Google: ${j.error_description || j.error || res.status}`, { reconnect: j.error === 'invalid_grant' }), { code: j.error });
  return j;
}

const jwtEmail = (t) => {
  try {
    return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString('utf8')).email || '';
  } catch {
    return '';
  }
};

/** Google qaytargan kod → token. Foydalanuvchi ruxsat belgilaridan birini olib tashlagan bo'lishi ham mumkin. */
export async function googleFinish({ email, service, code, redirectUri, verifier }) {
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
  const granted = String(t.scope || '').split(' ');
  if (!granted.includes(SCOPES[service][0])) throw new ConnectError('Kerakli ruxsat belgilanmadi. Qayta urinib, hamma belgini qoldiring.');
  if (!t.refresh_token) throw new ConnectError('Google doimiy ruxsat bermadi. Qayta urinib koʻring.');
  const account = jwtEmail(t.id_token);
  await saveTokens(email, service, { refresh: t.refresh_token, access: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000, scopes: granted, account, at: Date.now() });
  return { account };
}

export async function googleDisconnect(email, service, othersConnected) {
  const t = await loadTokens(email, service);
  await dropTokens(email, service);
  // Google bitta tokenni bekor qilsa, shu ilovaga berilgan hamma ruxsat o'chadi — boshqasi ulangan bo'lsa tegmaymiz.
  if (t?.refresh && !othersConnected) {
    await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh }), signal: AbortSignal.timeout(8000) }).catch(() => {});
  }
}

async function accessToken(email, service, force = false) {
  const t = await loadTokens(email, service);
  if (!t?.refresh) throw new ConnectError('Xizmat ulanmagan', { reconnect: true });
  if (!force && t.access && t.exp > Date.now() + 60_000) return t;
  try {
    const n = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh });
    const next = { ...t, access: n.access_token, exp: Date.now() + (Number(n.expires_in) || 3600) * 1000 };
    await saveTokens(email, service, next);
    return next;
  } catch (err) {
    if (err.reconnect) await dropTokens(email, service); // ruxsat Google tomonda bekor qilingan
    throw err;
  }
}

async function api(email, service, url, { method = 'GET', body, raw = false, scope } = {}) {
  let t = await accessToken(email, service);
  if (scope && !t.scopes?.includes(scope)) throw new ConnectError('Bu amal uchun ruxsat berilmagan. Xizmatni qayta ulab, hamma belgini qoldiring.', { reconnect: true });
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${t.access}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401 && attempt === 0) {
      t = await accessToken(email, service, true);
      continue;
    }
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      const msg = j?.error?.message || `xato ${res.status}`;
      if (/has not been used in project|is disabled/i.test(msg)) throw new ConnectError('Bu xizmat Google loyihasida hali yoqilmagan (admin yoqishi kerak).');
      throw new ConnectError(`Google: ${String(msg).slice(0, 300)}`, { reconnect: res.status === 401 });
    }
    if (raw) return res;
    return res.status === 204 ? {} : res.json();
  }
}

// ---------------- Gmail ----------------
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const header = (m, name) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
const clampInt = (v, min, max, d) => Math.min(max, Math.max(min, Math.round(Number(v)) || d));

function htmlToText(html) {
  return String(html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*\n\s*/g, '\n\n')
    .trim();
}

function mailBody(payload) {
  const files = [];
  let plain = '';
  let html = '';
  const walk = (p) => {
    if (!p) return;
    if (p.filename) files.push(p.filename);
    else if (p.body?.data) {
      const text = Buffer.from(p.body.data, 'base64url').toString('utf8');
      if (p.mimeType === 'text/plain') plain += text;
      else if (p.mimeType === 'text/html') html += text;
    }
    (p.parts || []).forEach(walk);
  };
  walk(payload);
  return { text: (plain.trim() || htmlToText(html)).slice(0, 30_000), files };
}

const oneLine = (s, max = 1000) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const encHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
export function parseAddresses(list) {
  const out = [];
  for (const raw of String(list || '').split(/[,;\n]/)) {
    const m = raw.trim().match(/^(?:.*<)?([^\s<>@,;"]+@[^\s<>@,;"]+\.[^\s<>@,;"]+)>?$/);
    if (raw.trim() && !m) throw new ConnectError(`Email manzil notoʻgʻri: ${oneLine(raw, 80)}`);
    if (m) out.push(m[1]);
  }
  return out;
}

const gmail = {
  async gmail_search(email, { query, limit }) {
    const u = new URL(`${GMAIL}/messages`);
    u.searchParams.set('maxResults', String(clampInt(limit, 1, 25, 10)));
    u.searchParams.set('q', oneLine(query, 400) || 'in:inbox');
    const list = await api(email, 'gmail', u);
    const items = await Promise.all(
      (list.messages || []).map(async ({ id }) => {
        const m = await api(email, 'gmail', `${GMAIL}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
        return { id, from: header(m, 'From'), subject: header(m, 'Subject'), date: header(m, 'Date'), unread: Boolean(m.labelIds?.includes('UNREAD')), preview: String(m.snippet || '').slice(0, 240) };
      })
    );
    return { count: items.length, more: Boolean(list.nextPageToken), messages: items };
  },
  async gmail_read(email, { id }) {
    const m = await api(email, 'gmail', `${GMAIL}/messages/${encodeURIComponent(String(id || ''))}?format=full`);
    const { text, files } = mailBody(m.payload);
    return { id: m.id, from: header(m, 'From'), to: header(m, 'To'), subject: header(m, 'Subject'), date: header(m, 'Date'), text, ...(files.length ? { attachments: files } : {}) };
  },
  async gmail_send(email, { to, cc, subject, body, reply_to_id }) {
    const toList = parseAddresses(to);
    if (!toList.length) throw new ConnectError('Kimga yuborish koʻrsatilmagan');
    if (toList.length > 20) throw new ConnectError('Bir martada 20 tagacha manzil');
    const ccList = parseAddresses(cc);
    const lines = [`To: ${toList.join(', ')}`, ...(ccList.length ? [`Cc: ${ccList.join(', ')}`] : [])];
    let threadId;
    let subj = oneLine(subject, 500);
    if (reply_to_id) {
      const o = await api(email, 'gmail', `${GMAIL}/messages/${encodeURIComponent(String(reply_to_id))}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject`);
      threadId = o.threadId;
      const mid = oneLine(header(o, 'Message-ID'));
      if (mid) lines.push(`In-Reply-To: ${mid}`, `References: ${oneLine(`${header(o, 'References')} ${mid}`, 2000)}`);
      if (!subj) subj = `Re: ${header(o, 'Subject').replace(/^re:\s*/i, '')}`;
    }
    lines.push(`Subject: ${encHeader(subj)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(String(body || '').slice(0, 100_000), 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'));
    const r = await api(email, 'gmail', `${GMAIL}/messages/send`, { method: 'POST', scope: SCOPES.gmail[1], body: { raw: Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url'), ...(threadId ? { threadId } : {}) } });
    return { sent: true, id: r.id, to: toList };
  },
};

// ---------------- Calendar ----------------
const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const TZ = 'Asia/Tashkent';
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const hasOffset = (s) => /(Z|[+-]\d{2}:?\d{2})$/i.test(s);
/** "2026-12-31T15:00" → Toshkent vaqti (+05:00) bilan to'liq ko'rinish. */
export function isoTashkent(s, endOfDay = false) {
  const v = String(s || '').trim().replace(' ', 'T');
  const full = isDay(v) ? `${v}T${endOfDay ? '23:59:59' : '00:00:00'}+05:00` : hasOffset(v) ? v : `${v}+05:00`;
  const d = new Date(full);
  if (Number.isNaN(d.getTime())) throw new ConnectError(`Vaqt notoʻgʻri: ${v.slice(0, 40)}`);
  return d;
}
const nextDay = (s) => new Date(Date.parse(`${s}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

const calendar = {
  async calendar_list(email, { from, to, query }) {
    const a = from ? isoTashkent(from) : new Date();
    const b = to ? isoTashkent(to, true) : new Date(a.getTime() + 7 * 86400000);
    const u = new URL(CAL);
    u.search = new URLSearchParams({ timeMin: a.toISOString(), timeMax: b.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '60', timeZone: TZ, ...(query ? { q: oneLine(query, 200) } : {}) }).toString();
    const r = await api(email, 'calendar', u);
    return { events: (r.items || []).map((e) => ({ id: e.id, title: e.summary || '(nomsiz)', start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, ...(e.location ? { place: e.location } : {}), ...(e.description ? { notes: htmlToText(e.description).slice(0, 500) } : {}), ...(e.attendees ? { guests: e.attendees.map((x) => x.email).slice(0, 20) } : {}) })) };
  },
  async calendar_create(email, { title, start, end, place, notes, guests, remind_minutes }) {
    const s = String(start || '').trim();
    const e = String(end || '').trim();
    const when = isDay(s)
      ? { start: { date: s }, end: { date: isDay(e) && e >= s ? nextDay(e) : nextDay(s) } }
      : (() => {
          const a = isoTashkent(s);
          const b = e ? isoTashkent(e) : new Date(a.getTime() + 3600_000);
          if (b <= a) throw new ConnectError('Tugash vaqti boshlanishidan keyin boʻlishi kerak');
          return { start: { dateTime: a.toISOString(), timeZone: TZ }, end: { dateTime: b.toISOString(), timeZone: TZ } };
        })();
    const people = parseAddresses(guests).slice(0, 50);
    const u = new URL(CAL);
    if (people.length) u.searchParams.set('sendUpdates', 'all');
    const r = await api(email, 'calendar', u, {
      method: 'POST',
      body: {
        summary: oneLine(title, 300) || 'Uchrashuv',
        ...when,
        ...(place ? { location: oneLine(place, 300) } : {}),
        ...(notes ? { description: String(notes).slice(0, 4000) } : {}),
        ...(people.length ? { attendees: people.map((x) => ({ email: x })) } : {}),
        ...(Number(remind_minutes) >= 0 && remind_minutes !== undefined && remind_minutes !== null ? { reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: clampInt(remind_minutes, 0, 40320, 30) }] } } : {}),
      },
    });
    return { created: true, id: r.id, title: r.summary, start: r.start?.dateTime || r.start?.date, link: r.htmlLink };
  },
  async calendar_delete(email, { id }) {
    if (!id) throw new ConnectError('Tadbir koʻrsatilmagan');
    await api(email, 'calendar', `${CAL}/${encodeURIComponent(String(id))}`, { method: 'DELETE' });
    return { deleted: true };
  },
};

// ---------------- Drive ----------------
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const EXPORT = { 'application/vnd.google-apps.document': 'text/plain', 'application/vnd.google-apps.spreadsheet': 'text/csv', 'application/vnd.google-apps.presentation': 'text/plain' };

const drive = {
  async drive_search(email, { query, limit }) {
    const q = oneLine(query, 200).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const u = new URL(DRIVE);
    u.search = new URLSearchParams({
      q: q ? `trashed = false and (name contains '${q}' or fullText contains '${q}')` : 'trashed = false',
      ...(q ? {} : { orderBy: 'modifiedTime desc' }),
      pageSize: String(clampInt(limit, 1, 25, 10)),
      fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink)',
    }).toString();
    const r = await api(email, 'drive', u);
    return { files: (r.files || []).map((f) => ({ id: f.id, name: f.name, type: f.mimeType?.replace('application/vnd.google-apps.', 'google-'), modified: f.modifiedTime?.slice(0, 10), ...(f.size ? { sizeKB: Math.round(f.size / 1024) } : {}), link: f.webViewLink })) };
  },
  async drive_read(email, { id }) {
    const base = `${DRIVE}/${encodeURIComponent(String(id || ''))}`;
    const f = await api(email, 'drive', `${base}?fields=id,name,mimeType,size`);
    let text = '';
    if (EXPORT[f.mimeType]) text = await (await api(email, 'drive', `${base}/export?mimeType=${encodeURIComponent(EXPORT[f.mimeType])}`, { raw: true })).text();
    else if (Number(f.size) > 15 * 1024 * 1024) throw new ConnectError('Fayl juda katta (15 MB dan ortiq)');
    else if (/^text\/|json|xml|csv/.test(f.mimeType)) text = await (await api(email, 'drive', `${base}?alt=media`, { raw: true })).text();
    else if (/\.(pdf|docx|xlsx|xls)$/i.test(f.name)) {
      const buf = Buffer.from(await (await api(email, 'drive', `${base}?alt=media`, { raw: true })).arrayBuffer());
      const r = await extractDocumentText(buf.toString('base64'), f.name);
      text = typeof r === 'string' ? r : r?.text || '';
    } else throw new ConnectError('Bu turdagi faylni matn sifatida oʻqib boʻlmaydi');
    return { name: f.name, text: text.slice(0, 40_000), truncated: text.length > 40_000 };
  },
};

export const googleTools = { ...gmail, ...calendar, ...drive };
