'use strict';

// ============================================================
// Kelgan xabarlar (v1.5.0): kimdan nechta kelganini yig'adi va aytiladigan gapni tuzadi.
//
//  * Xabar MATNI faqat xotirada turadi: diskka yozilmaydi, hech qayerga yuborilmaydi, ilova yopilsa o'chadi.
//  * Diskda faqat bugungi hisob saqlanadi (kimdan nechta) — kun yakuni qayta yoqilganda ham to'g'ri chiqsin.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const { norm, similar } = require('./assistant-core');
const { dayKey } = require('./reminders');

const MAX = 200;
const APP_FROM = { Telegram: 'Telegramdan', WhatsApp: 'Vatsapdan', Viber: 'Vayberdan', Instagram: 'Instagramdan', Messenger: 'Messenjerdan', imo: 'Imodan', Telefon: 'Telefondan' };

const isNumber = (s) => /^\+?[\d\s()-]{5,}$/.test(s);
/** Aytiladigan ism: raqam bo'lsa — oxirgi to'rttasi. */
function who(m) {
  if (m.group) return m.group;
  if (!m.from) return '';
  if (isNumber(m.from)) {
    const d = m.from.replace(/\D/g, '');
    return `oxiri ${d.slice(-4, -2)} ${d.slice(-2)} raqam`;
  }
  return m.from;
}
/** "Akmal akadan", "Ish guruhidan", "Telegramdan" */
function fromWho(m) {
  const w = who(m);
  if (!w) return APP_FROM[m.app] || 'Ilovadan';
  return m.group ? `${w}${/guruh|gruppa|group|chat|kanal/i.test(w) ? '' : ' guruhi'}dan` : `${w}dan`;
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const joinUz = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} va ${l[l.length - 1]}`);

/** Yangi kelgan xabarlar haqida bitta qisqa gap (matnisiz). */
function phrase(list) {
  if (!list.length) return '';
  const by = group(list);
  const n = list.length;
  const kind = list.every((m) => m.sms) ? 'SMS' : 'xabar';
  if (by.length === 1) return cap(`${fromWho(by[0].last)} ${n > 1 ? `${n} ta ` : ''}${kind} keldi.`);
  if (by.length <= 3) return cap(`${joinUz(by.map((g) => fromWho(g.last)))} ${kind} keldi.`);
  return `${n} ta yangi xabar keldi: ${by.slice(0, 2).map((g) => fromWho(g.last)).join(', ')} va boshqalardan.`;
}

function group(list) {
  const map = new Map();
  for (const m of list) {
    const k = keyOf(m);
    const g = map.get(k) || { key: k, n: 0, items: [] };
    g.n++;
    g.last = m;
    g.items.push(m);
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.n - a.n);
}
const keyOf = (m) => `${m.app}|${m.group || m.from}`;

/** O'qib beriladigan bo'laklar: "Akmal aka: ertaga uchrashamizmi?" */
function lines(list) {
  const out = [];
  let prev = '';
  for (const m of list) {
    const name = m.group ? `${who(m)}${m.from ? `, ${m.from}` : ''}` : cap(who(m)) || m.app;
    const body = m.text || (m.media ? `${m.media} yubordi` : 'xabar matni yashirilgan');
    const k = `${keyOf(m)}|${m.from}`;
    const end = /[.!?…]$/.test(body) ? '' : '.';
    out.push(k === prev ? `${cap(body)}${end}` : `${name}${m.text ? ':' : m.media ? '' : ':'} ${body}${end}`);
    prev = k;
  }
  return out;
}

function createInbox({ file, clock = () => Date.now() }) {
  let msgs = []; // { id, app, from, group, text, media, sms, at, read }
  let day = { key: dayKey(clock()), total: 0, people: {} };
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (j.key === day.key && j.people && typeof j.people === 'object') day = { key: j.key, total: Number(j.total) || 0, people: j.people };
  } catch {}
  let timer = null;
  function roll() {
    const k = dayKey(clock());
    if (day.key !== k) day = { key: k, total: 0, people: {} };
  }
  function save() {
    clearTimeout(timer);
    timer = setTimeout(write, 1500);
  }
  function write() {
    clearTimeout(timer);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(day));
    } catch {}
  }

  function add(m) {
    roll();
    // Bir xil bildirishnoma ikki marta kelsa (tahrir, qayta chizish) — bitta hisoblanadi.
    if (msgs.some((x) => x.id === m.id || (keyOf(x) === keyOf(m) && x.text === m.text && x.media === m.media && Math.abs(x.at - m.at) < 1500))) return null;
    const x = { ...m, read: false };
    msgs.push(x);
    if (msgs.length > MAX) msgs = msgs.slice(-MAX);
    day.total++;
    const name = who(m) || m.app;
    if (day.people[name] || Object.keys(day.people).length < 200) day.people[name] = (day.people[name] || 0) + 1;
    save();
    return x;
  }

  /** O'qilmaganlari; name berilsa — o'sha odam yoki guruhniki (o'xshash eshitilgani ham). */
  function unread(name = '') {
    const list = msgs.filter((m) => !m.read);
    return name ? match(list, name) : list;
  }
  function match(list, name) {
    const q = norm(name);
    if (!q) return list;
    const score = (m) => Math.max(...[m.from, m.group].filter(Boolean).map((x) => {
      const n = norm(x);
      if (n === q) return 1;
      if (n.startsWith(`${q} `) || q.startsWith(`${n} `) || n.split(' ').includes(q)) return 0.95;
      return Math.max(similar(n, q), similar(n.split(' ')[0], q.split(' ')[0]) - 0.04);
    }), 0);
    const best = Math.max(0, ...list.map(score));
    return best < 0.72 ? [] : list.filter((m) => score(m) >= best - 0.001);
  }
  const since = (t) => msgs.filter((m) => m.at >= t);
  /** Oxirgi xabar (javob yozish uchun). */
  const last = (name = '') => (name ? match(msgs, name) : msgs).slice(-1)[0] || null;
  function mark(list) {
    for (const m of list) m.read = true;
  }

  /** Kun yakuni uchun: { total, top: [{ name, n }], unseen: [ismlar] }. alive — hali yopilmagan bildirishnomalar (bilib bo'lmasa — unseen bo'sh). */
  function today(alive = null) {
    roll();
    const top = Object.entries(day.people).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
    const open = alive ? msgs.filter((m) => dayKey(m.at) === day.key && !m.read && alive.has(m.id)) : [];
    return { total: day.total, top, unseen: group(open).map((g) => who(g.last)).filter(Boolean) };
  }
  return { add, unread, last, mark, since, today, match: (n) => match(msgs, n), stop: write };
}

module.exports = { createInbox, phrase, lines, group, fromWho, who, joinUz };
