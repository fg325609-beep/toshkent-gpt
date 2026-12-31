'use strict';

// ============================================================
// Telefonga qo'ng'iroq (v1.4.0) va xabar (v1.5.0) kelganini bilish — faqat Windows.
//
// Telefon Bluetooth orqali Windows'ning o'z «Telefon bilan aloqa» (Phone Link) ilovasiga ulangan
// bo'lsa, qo'ng'iroq va SMS kelganda Windows bildirishnoma chiqaradi. Telegram, WhatsApp va boshqa
// suhbat ilovalari ham (Telegram'da «Use Windows notifications» yoqilgan bo'lsa). Biz ularni Windows
// bazasidan faqat o'qiymiz: so'rovga faqat qo'ng'iroqlar va pastdagi ro'yxatdagi suhbat ilovalari
// tushadi, boshqa ilovalarning bildirishnomalariga tegmaymiz. Hech narsa hech qayerga yuborilmaydi.
// ============================================================

const path = require('node:path');
const fs = require('node:fs');

const DB = () => path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
const SQL = `SELECT n.Id AS id, n.ArrivalTime AS t, n.Payload AS p, h.PrimaryId AS app
  FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
  WHERE n.Type = 'toast' AND n.ArrivalTime > ? AND CAST(n.Payload AS TEXT) LIKE '%scenario="incomingCall"%'
  ORDER BY n.ArrivalTime DESC LIMIT 5`;

// Suhbat ilovalari: Windows'dagi nomi (PrimaryId) bo'yicha.
const CHATS = [
  { re: /yourphone|phonelink/i, like: ['%yourphone%', '%phonelink%'], name: 'Telefon', sms: true },
  { re: /telegram|ayugram|64gram/i, like: ['%telegram%', '%ayugram%', '%64gram%'], name: 'Telegram' },
  { re: /whatsapp/i, like: ['%whatsapp%'], name: 'WhatsApp' },
  { re: /viber/i, like: ['%viber%'], name: 'Viber' },
  { re: /instagram/i, like: ['%instagram%'], name: 'Instagram' },
  { re: /messenger/i, like: ['%messenger%'], name: 'Messenger' },
  { re: /imo\.?im/i, like: ['%imo.im%', '%imoim%'], name: 'imo' },
];
const SQL_MSG = `SELECT n.Id AS id, n.ArrivalTime AS t, n.Payload AS p, h.PrimaryId AS app
  FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
  WHERE n.Type = 'toast' AND n.ArrivalTime > ? AND CAST(n.Payload AS TEXT) NOT LIKE '%scenario="incomingCall"%'
    AND (${CHATS.flatMap((c) => c.like).map((l) => `h.PrimaryId LIKE '${l}'`).join(' OR ')})
  ORDER BY n.ArrivalTime DESC LIMIT 40`;
const SQL_ALIVE = `SELECT n.Id AS id FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
  WHERE n.Type = 'toast' AND (${CHATS.flatMap((c) => c.like).map((l) => `h.PrimaryId LIKE '${l}'`).join(' OR ')})`;

// Windows vaqti (FILETIME): 1601-yildan 100 nanosoniyalar.
const toFiletime = (ms) => BigInt(Math.floor(ms)) * 10000n + 116444736000000000n;

const unxml = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
// "Kiruvchi qo'ng'iroq" degan izoh qatori (Windows tiliga qarab) — bu qo'ng'iroq qiluvchining ismi emas.
const LABEL = /incoming|входящ|звон|kiruvchi|qoʻngʻiroq|qo.ng.iroq|қўнғироқ|gelen arama|calling|call\b|mobile|мобильн/i;

/** Bildirishnoma matnidan kim qo'ng'iroq qilayotganini oladi: { who, app } */
function parseCall(xml, app = '') {
  const texts = [...String(xml).matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => unxml(m[1]).trim()).filter(Boolean);
  const who = texts.find((t) => !LABEL.test(t)) || '';
  const phone = /yourphone|phonelink/i.test(app);
  return { who: who.slice(0, 60), phone, app: phone ? 'telefon' : app.split(/[_!.\\]/).filter(Boolean).slice(-1)[0] || '' };
}

// Matnsiz xabar turlari va "matn yashirilgan" yozuvlari (ilovaning tiliga qarab).
const MEDIA = [
  [/^(?:photo|фото(?:графия)?|rasm|surat)$/i, 'rasm'], [/^(?:video|видео)$/i, 'video'], [/^(?:voice message|голосовое сообщение|ovozli xabar)/i, 'ovozli xabar'], [/^(?:video message|видеосообщение|video xabar)/i, 'video xabar'],
  [/^(?:(?:\p{Extended_Pictographic}\ufe0f?\s*)?(?:sticker|стикер|stiker))$/iu, 'stiker'], [/^gif$/i, 'gif'], [/^(?:file|document|файл|документ|fayl|hujjat)$/i, 'fayl'], [/^(?:location|геопозиция|местоположение|joylashuv)$/i, 'joylashuv'], [/^(?:contact|контакт|kontakt)$/i, 'kontakt'],
];
const HIDDEN = /^(?:you have (?:a|\d+) new messages?|new message|новое сообщение|у вас (?:новое сообщение|\d+ нов\S+ сообщен\S+)|yangi xabar|sizda yangi xabar.*|content hidden|notification content hidden)\.?$/i;
const cleanName = (s) => s.replace(/\s*[➜→].*$/u, '').replace(/[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\ufe0f\u200d\u20e3]/gu, '').replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim().slice(0, 48);

/** Suhbat bildirishnomasidan: { from, group, text, app, sms } — kim, qaysi guruhda, nima yozgan. */
function parseMessage(xml, primaryId = '') {
  const app = CHATS.find((c) => c.re.test(primaryId));
  if (!app) return null;
  const body = String(xml).match(/<visual[\s\S]*?<\/visual>/)?.[0] || String(xml);
  const texts = [...body.matchAll(/<text(?![^>]*placement="attribution")[^>]*?(?:\/>|>([\s\S]*?)<\/text>)/g)].map((m) => unxml(m[1] || '').trim());
  while (texts.length && !texts[texts.length - 1]) texts.pop();
  if (!texts.length) return null;
  const title = cleanName(texts[0]);
  // Uch qator: guruh nomi, yozgan odam, matn. Ikki qator: odam, matn.
  let from = title;
  let group = '';
  let text = texts.slice(1).join('\n');
  if (texts.length >= 3 && !app.sms && texts[1]) {
    group = title;
    from = cleanName(texts[1]);
    text = texts.slice(2).join('\n');
  }
  text = text.trim();
  if (HIDDEN.test(text)) text = '';
  const media = MEDIA.find(([re]) => re.test(text));
  if (/^(?:telegram(?: desktop)?|whatsapp|viber|instagram|messenger|phone link|telefon bilan aloqa)$/i.test(from)) from = '';
  return { from, group, text: media ? '' : text.slice(0, 4000), media: media ? media[1] : '', app: app.name, sms: Boolean(app.sms) };
}

/** "+998901234567" → raqam bo'lsa oxirgi to'rttasi aytiladi. */
function callerPhrase(who) {
  const digits = who.replace(/[\s()+-]/g, '');
  if (!who) return 'Sizga telefon boʻlyapti.';
  if (/^\d{5,}$/.test(digits)) return `Sizga telefon boʻlyapti. Raqamning oxiri ${digits.slice(-4, -2)} ${digits.slice(-2)}.`;
  return `Sizga ${who} telefon qilyapti.`;
}

/** wants() → { calls, messages } — qaysi biri yoqilgan (o'chirilgani bazadan so'ralmaydi ham). */
function createCallWatcher({ onCall, onMessage, wants = () => ({ calls: true, messages: Boolean(onMessage) }), file, everyMs = 1200, log = () => {} }) {
  const f = file || DB();
  let db = null;
  let timer = null;
  let since = toFiletime(Date.now());
  let sinceMsg = since;
  const seen = new Set();
  let fails = 0;

  function open() {
    if (db) return db;
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(f, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 300');
    db.q = {};
    for (const [k, sql] of [['call', SQL], ['msg', SQL_MSG], ['alive', SQL_ALIVE]]) {
      db.q[k] = db.prepare(sql);
      db.q[k].setReadBigInts(true);
    }
    return db;
  }
  function close() {
    try {
      db?.close();
    } catch {}
    db = null;
  }
  function poll() {
    try {
      const w = wants();
      const fresh = (rows) => rows.reverse().filter((r) => !seen.has(`${r.id}-${r.t}`) && seen.add(`${r.id}-${r.t}`));
      const xmlOf = (r) => (Buffer.isBuffer(r.p) || r.p instanceof Uint8Array ? Buffer.from(r.p).toString('utf8') : String(r.p));
      if (w.calls) {
        for (const r of fresh(open().q.call.all(since))) {
          if (r.t > since) since = r.t - 1n;
          onCall?.(parseCall(xmlOf(r), String(r.app || '')));
        }
      }
      if (w.messages && onMessage) {
        for (const r of fresh(open().q.msg.all(sinceMsg))) {
          if (r.t > sinceMsg) sinceMsg = r.t - 1n;
          const m = parseMessage(xmlOf(r), String(r.app || ''));
          if (m) onMessage({ ...m, id: String(r.id), at: Number((r.t - 116444736000000000n) / 10000n) });
        }
      }
      if (seen.size > 600) for (const k of [...seen].slice(0, 300)) seen.delete(k);
      fails = 0;
    } catch (err) {
      close();
      fails++;
      if (fails === 3) log(`qoʻngʻiroq kuzatuvi: ${err?.message || err}`);
    }
    timer = setTimeout(poll, fails > 3 ? 60e3 : everyMs);
  }
  return {
    available: () => fs.existsSync(f),
    /** Hali yopilmagan (odatda — o'qilmagan) suhbat bildirishnomalari raqamlari. Bilib bo'lmasa — null. */
    alive() {
      try {
        return new Set(open().q.alive.all().map((r) => String(r.id)));
      } catch {
        return null;
      }
    },
    start() {
      if (timer || !fs.existsSync(f)) return false;
      since = sinceMsg = toFiletime(Date.now());
      poll();
      return true;
    },
    stop() {
      clearTimeout(timer);
      timer = null;
      close();
    },
  };
}

module.exports = { createCallWatcher, parseCall, parseMessage, callerPhrase, toFiletime };
