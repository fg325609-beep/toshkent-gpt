'use strict';

// ============================================================
// Telefonga qo'ng'iroq bo'lsa — aytish (v1.4.0, faqat Windows).
//
// Telefon Bluetooth orqali Windows'ning o'z «Telefon bilan aloqa» (Phone Link) ilovasiga ulangan
// bo'lsa, qo'ng'iroq kelganda Windows bildirishnoma chiqaradi. Biz faqat SHU turdagi — ya'ni
// "kiruvchi qo'ng'iroq" deb belgilangan — bildirishnomani Windows bazasidan o'qiymiz
// (faqat o'qish; boshqa ilovalarning xabarlari so'rovga tushmaydi). Hech narsa hech qayerga yuborilmaydi.
// ============================================================

const path = require('node:path');
const fs = require('node:fs');

const DB = () => path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
const SQL = `SELECT n.Id AS id, n.ArrivalTime AS t, n.Payload AS p, h.PrimaryId AS app
  FROM Notification n JOIN NotificationHandler h ON h.RecordId = n.HandlerId
  WHERE n.Type = 'toast' AND n.ArrivalTime > ? AND CAST(n.Payload AS TEXT) LIKE '%scenario="incomingCall"%'
  ORDER BY n.ArrivalTime DESC LIMIT 5`;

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

/** "+998901234567" → raqam bo'lsa oxirgi to'rttasi aytiladi. */
function callerPhrase(who) {
  const digits = who.replace(/[\s()+-]/g, '');
  if (!who) return 'Sizga telefon boʻlyapti.';
  if (/^\d{5,}$/.test(digits)) return `Sizga telefon boʻlyapti. Raqamning oxiri ${digits.slice(-4, -2)} ${digits.slice(-2)}.`;
  return `Sizga ${who} telefon qilyapti.`;
}

function createCallWatcher({ onCall, file, everyMs = 1200, log = () => {} }) {
  const f = file || DB();
  let db = null;
  let timer = null;
  let since = toFiletime(Date.now());
  const seen = new Set();
  let fails = 0;

  function open() {
    if (db) return db;
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(f, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 300');
    const st = db.prepare(SQL);
    st.setReadBigInts(true);
    db.stmt = st;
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
      for (const r of open().stmt.all(since)) {
        const key = `${r.id}-${r.t}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (r.t > since) since = r.t - 1n;
        const xml = Buffer.isBuffer(r.p) || r.p instanceof Uint8Array ? Buffer.from(r.p).toString('utf8') : String(r.p);
        onCall(parseCall(xml, String(r.app || '')));
      }
      if (seen.size > 200) seen.clear();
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
    start() {
      if (timer || !fs.existsSync(f)) return false;
      since = toFiletime(Date.now());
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

module.exports = { createCallWatcher, parseCall, callerPhrase, toFiletime };
