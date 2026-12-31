// v1.4.0: ovozli yordamchi — ism, buyruq va vaqtni tushunish, namoz vaqtlari, eslatmalar, qo'ng'iroq, kun jadvali.
process.env.TZ = 'Asia/Tashkent';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const core = require('../agent/assistant-core.js');
const namoz = require('../agent/namoz.js');
const { createReminders } = require('../agent/reminders.js');
const { createCallWatcher, parseCall, callerPhrase, toFiletime } = require('../agent/calls-win.js');
const { packTarGz } = require('../agent/speech-model.js');
const { extractTarGz } = require('../agent/archive.js');
const { createAssistant, forVoice } = require('../agent/assistant.js');

let ok = 0;
let bad = 0;
const t = (name, cond, extra = '') => {
  if (cond) ok++;
  else {
    bad++;
    console.log(`❌ ${name} ${extra}`);
  }
};
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tg14-'));

// ---------- Ism ----------
const std = { name: 'Toshkent GPT', heard: [] };
for (const x of ['toshkent jiddiy', 'toshkent-jidda', 'tashkent city', 'toshkent ketadi', 'hey toshkent jipiti']) t(`ism: ${x}`, core.findName(x, std)?.only);
eq('ism + buyruq', core.findName('toshkent jiddiy telegramni ochib ber', std)?.rest, 'telegramni ochib ber');
for (const x of ['toshkent shahrida bugun havo sovuq', 'toshkentga boraman', 'toshkent viloyati hokimi', 'kecha toshkentda edim', 'bugun havo yaxshi']) t(`ism emas: ${x}`, !core.findName(x, std));
t('«toshkent» yolgʻiz — taxminiy', core.findName('toshkent', std)?.bare === true);
eq('taxminiy oʻrin', [core.maybeName('toshkentga soat necha', std), core.maybeName('kecha toshkentga', std), core.maybeName('toshkentga', { name: 'Jasur' })], [1, 0, 0]);
const al = { name: 'Alisa', heard: ['larisa'] };
t('oʻz ismi', core.findName('alisa soat necha', al)?.rest === 'soat necha');
t('oʻrgatilgan talaffuz', core.findName('larisa soat necha', al)?.rest === 'soat necha');
t('boshqa ism', !core.findName('aziza soat necha', { name: 'Alisa', heard: [] }));
t('oxirida aytilsa', core.findName('soat necha jasur', { name: 'Jasur' })?.rest === 'soat necha');
t('qisqa ism rad etiladi', !core.checkName('ha').ok && !core.checkName('rahmat').ok && core.checkName('Doʻstim').ok);

// ---------- Vaqt ----------
const now = new Date(2026, 11, 31, 8, 10);
const pr = (n, d) => namoz.dayTimes(d, {})[n];
const W = (s) => core.parseWhen(s, now, pr);
const at = (s) => {
  const w = W(s);
  return w ? w.at.toLocaleString('sv').slice(0, 16) : null;
};
for (const [s, r] of [
  ['soat beshda telefon qilish', '2026-12-31 17:00'], ['soat sakkizda', '2026-12-31 20:00'], ['yarim soatdan keyin', '2026-12-31 08:40'], ["ikki soat o'n besh daqiqadan keyin", '2026-12-31 10:25'],
  ["ertaga ertalab to'qqizda", '2027-01-01 09:00'], ['kechqurun yettida', '2026-12-31 19:00'], ['besh yarimda', '2026-12-31 17:30'], ['soat 17:45 da', '2026-12-31 17:45'], ["dushanba kuni soat o'nda", '2027-01-04 10:00'],
  ["5-yanvar soat o'nda", '2027-01-05 10:00'], ["peshindan keyin do'konga", '2026-12-31 12:41'], ['asrdan oldin', '2026-12-31 15:07'], ['bir haftadan keyin', '2027-01-07 08:10'], ['tushdan keyin uchda', '2026-12-31 15:00'], ['ertaga non olish', '2027-01-01 09:00'],
]) eq(`vaqt: ${s}`, at(s), r);
eq('takror: har kuni', W('har kuni soat sakkizda').repeat, { kind: 'daily' });
eq('takror: har ikki soatda', W('har ikki soatda suv ichish').repeat, { kind: 'every', everyMs: 7200000 });
eq('takror: har dushanba', [W("har dushanba soat o'nda").repeat, at("har dushanba soat o'nda")], [{ kind: 'weekly', days: [1] }, '2027-01-04 10:00']);
t('vaqtsiz gap', W('bugungi non juda mazali ekan')?.vague !== false);
t('vaqt yoʻq', W('ukamga telefon qilish') === null);

// ---------- Buyruq ----------
const findApp = (q) => (core.similar('telegram', q) > 0.88 ? { name: 'Telegram Desktop' } : null);
const C = (s) => core.parseCommand(s, { now, prayer: pr, findApp });
for (const [s, a] of [
  ['telegramni ochib ber', 'open_app'], ['yutubni och', 'open_site'], ["soat necha bo'ldi", 'time'], ['bugun peshin nechada', 'prayer_one'], ['namoz vaqtlarini ayt', 'prayer_all'], ['keyingi namoz qachon', 'prayer_next'],
  ['ovozni pasaytir', 'volume'], ["musiqani to'xtat", 'media'], ['kompyuterni qulfla', 'lock'], ["kompyuterni o'chir", 'power'], ['bugun nima ishlarim bor', 'list'], ['bugun nima qildim', 'summary'], ["o'n minutga taymer", 'timer'], ['jim tur', 'quiet'], ["to'xta", 'stop'], ["soat beshda dori ichishni eslat", 'remind'], ["yozib qo'y sut olish", 'todo'],
]) eq(`buyruq: ${s}`, C(s)?.action, a);
for (const s of ['telegramdan akamga xat yoz', "o'zbekiston poytaxti qayer", 'yuklamalar papkasini tartibla', 'ob-havo qanaqa']) t(`AI kerak: ${s}`, !C(s)?.sure);
eq('eslatma matni', C('soat beshda ukamga telefon qilishni eslat').args.text, 'Ukamga telefon qilish');
eq('taymer vaqti', C('5 daqiqaga taymer qoʻy').args.at, new Date(now.getTime() + 300000).toISOString());
t('ha / yoʻq', core.isYes('ha yubor') && core.isYes('mayli') && core.isNo("yo'q kerak emas") && !core.isYes("yo'q"));

// ---------- Namoz vaqtlari: e'lon qilingan jadvallar bilan ----------
const REF = [
  ['2026-12-01', 'toshkent', '06:05 07:29 12:12 15:14 16:59 18:19'], ['2026-12-14', 'toshkent', '06:15 07:41 12:18 15:13 16:58 18:20'], ['2026-12-31', 'toshkent', '06:23 07:49 12:26 15:22 17:07 18:29'],
  ['2026-05-04', 'toshkent', '03:47 05:17 12:20 17:18 19:27 20:54'], ['2026-05-04', 'andijon', '03:35 05:05 12:08 17:06 19:15 20:42'], ['2026-05-04', 'nukus', '04:26 05:56 12:59 17:57 20:06 21:33'], ['2026-12-10', 'qarshi', '06:26 07:52 12:30 15:27 17:12 18:33'],
];
for (const [d, city, r] of REF) {
  const x = namoz.dayTimes(new Date(`${d}T12:00:00`), { city });
  const diff = Math.max(...r.split(' ').map((s, i) => Math.abs((x[namoz.ORDER[i]] - new Date(`${d}T${s}:00`)) / 60000)));
  t(`namoz ${city} ${d}`, diff <= 1, `farq ${diff}`);
}
eq('keyingi namoz (kechasi — ertangi bomdod)', namoz.nextPrayer(new Date('2026-12-31T22:00:00')).at.toDateString(), new Date('2027-01-01T00:00').toDateString());

// ---------- Eslatmalar ----------
{
  let clock = new Date('2026-12-31T08:00:00');
  const fired = [];
  const file = path.join(tmp, 'e.json');
  const r = createReminders({ file, clock: () => clock, onFire: (it, x) => fired.push([it.text, x.late]) });
  const a = r.add({ text: 'Bir', at: '2026-12-31T09:00:00' });
  const b = r.add({ text: 'Har kuni', at: '2026-12-31T09:00:00', repeat: { kind: 'daily' } });
  r.add({ text: 'Vazifa', kind: 'todo' });
  clock = new Date('2026-12-31T09:00:01');
  r.tick();
  eq('vaqtida', fired, [['Bir', false], ['Har kuni', false]]);
  eq('takror ertaga', new Date(r.get(b.id).at).toLocaleString('sv'), '2027-01-01 09:00:00');
  r.snooze(b.id, 10);
  clock = new Date('2026-12-31T09:10:02');
  r.tick();
  eq('kechiktirilgani va asl jadvali', [fired.length, new Date(r.get(b.id).at).toLocaleString('sv')], [3, '2027-01-01 09:00:00']);
  r.done(a.id);
  eq('bajarilgan', [r.list().map((x) => x.text).sort(), r.today().done.map((x) => x.text)], [['Har kuni', 'Vazifa'], ['Bir']]);
  clock = new Date('2027-01-03T11:00:00');
  r.tick();
  eq('uxlab qolib oʻtib ketgani bir marta', [fired.length, fired[3], new Date(r.get(b.id).at).toLocaleString('sv')], [4, ['Har kuni', true], '2027-01-04 09:00:00']);
  r.stop();
  const again = createReminders({ file, clock: () => clock });
  eq('fayldan qayta oʻqish', again.list().length, 2);
  again.stop();
}

// ---------- Telefon qo'ng'irog'i ----------
eq('qoʻngʻiroq: ism', parseCall('<toast scenario="incomingCall"><visual><binding><text>Incoming call</text><text>Akmal &amp; aka</text></binding></visual></toast>', 'Microsoft.YourPhone_8wekyb3d8bbwe!App'), { who: 'Akmal & aka', phone: true, app: 'telefon' });
eq('qoʻngʻiroq gapi', [callerPhrase('Akmal aka'), callerPhrase('+998 90 123 45 67'), callerPhrase('')], ['Sizga Akmal aka telefon qilyapti.', 'Sizga telefon boʻlyapti. Raqamning oxiri 45 67.', 'Sizga telefon boʻlyapti.']);
{
  const { DatabaseSync } = require('node:sqlite');
  const f = path.join(tmp, 'wpn.db');
  const db = new DatabaseSync(f);
  db.exec('CREATE TABLE NotificationHandler(RecordId INTEGER PRIMARY KEY, PrimaryId TEXT); CREATE TABLE Notification("Order" INTEGER PRIMARY KEY, Id INTEGER, HandlerId INTEGER, Type TEXT, Payload BLOB, ArrivalTime INT64);');
  db.exec("INSERT INTO NotificationHandler VALUES (1,'Microsoft.YourPhone_8wekyb3d8bbwe!App'),(2,'Boshqa.Ilova')");
  const put = db.prepare('INSERT INTO Notification(Id,HandlerId,Type,Payload,ArrivalTime) VALUES(?,?,?,?,?)');
  put.run(1, 1, 'toast', Buffer.from('<toast scenario="incomingCall"><text>Eski</text></toast>'), toFiletime(Date.now() - 60000));
  const got = [];
  const w = createCallWatcher({ file: f, everyMs: 40, onCall: (c) => got.push(c.who) });
  w.start();
  await new Promise((r) => setTimeout(r, 120));
  put.run(2, 2, 'toast', Buffer.from('<toast><text>Maxfiy xabar</text></toast>'), toFiletime(Date.now() + 5));
  put.run(3, 1, 'toast', Buffer.from('<toast scenario="incomingCall"><text>Входящий звонок</text><text>Oyijon</text></toast>'), toFiletime(Date.now() + 10));
  await new Promise((r) => setTimeout(r, 250));
  w.stop();
  db.close();
  eq('faqat yangi qoʻngʻiroq, bir marta', got, ['Oyijon']);
}

// ---------- Nutq modeli arxivi ----------
{
  const d = path.join(tmp, 'model');
  fs.mkdirSync(path.join(d, 'am'), { recursive: true });
  fs.writeFileSync(path.join(d, 'am', 'final.mdl'), Buffer.alloc(3000, 7));
  fs.writeFileSync(path.join(d, 'README'), 'salom');
  packTarGz(d, 'model', path.join(tmp, 'm.tar.gz'));
  extractTarGz(path.join(tmp, 'm.tar.gz'), path.join(tmp, 'chiq'));
  eq('tar.gz butun', [fs.readFileSync(path.join(tmp, 'chiq', 'model', 'README'), 'utf8'), fs.statSync(path.join(tmp, 'chiq', 'model', 'am', 'final.mdl')).size], ['salom', 3000]);
}
eq('ovoz uchun matn', forVoice('**Tayyor!** [Fayl](https://a.uz/x) `ochildi`.\n\n- bir'), 'Tayyor! Fayl ochildi. bir');

// ---------- Yordamchi: soxta oynalar bilan ----------
function rig({ net = true, account = { signedIn: true, pro: true, name: 'Shuhrat' }, listen = {}, cfg = {} } = {}) {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'y-'));
  fs.writeFileSync(path.join(dataDir, 'yordamchi.json'), JSON.stringify({ on: true, invited: true, briefed: 'x', brief: false, evening: false, ...cfg }));
  const ipc = new EventEmitter();
  const handlers = {};
  ipc.handle = (ch, fn) => (handlers[ch] = fn);
  const wins = [];
  const says = [];
  class Win extends EventEmitter {
    constructor() {
      super();
      this.webContents = Object.assign(new EventEmitter(), { sent: [], setWindowOpenHandler() {}, send: (c, d) => { this.webContents.sent.push([c, d]); const back = (type, x) => setImmediate(() => ipc.emit('ya:msg', { sender: this.webContents }, type, x)); if (c === 'ya:engine') back('engine', { ok: d.on }); if (c === 'ya:say') { says.push(d.parts.join(' ')); back('played', { id: d.id, ok: true }); } } });
      wins.push(this);
    }
    loadURL(u) { this.url = u; }
    isDestroyed() { return false; }
    isVisible() { return false; }
  }
  for (const m of ['setAlwaysOnTop', 'setVisibleOnAllWorkspaces', 'setBounds', 'setFocusable', 'setIgnoreMouseEvents', 'showInactive', 'show', 'hide', 'focus', 'destroy']) Win.prototype[m] = () => {};
  const asked = [];
  const opened = [];
  const a = createAssistant({
    platform: 'win32', isTest: true, testRecord: (x) => opened.push(x), dataDir, site: 'http://x', resourcesPath: tmp, callsFile: path.join(tmp, 'yoq.db'), ipcMain: ipc, BrowserWindow: Win, app: { isPackaged: false, getPath: () => tmp }, net: { isOnline: () => net },
    globalShortcut: { register() {}, unregister() {} }, powerMonitor: new EventEmitter(), desktopCapturer: {}, shell: { openExternal: async (u) => opened.push(u), openPath: async () => '' },
    screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1366, height: 728 } }) }), createWorker: () => new Win(), showWorker() {}, openMain: (p) => opened.push(p),
    session: { defaultSession: { fetch: async (u, o) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (/\/say$/.test(u)) { says.push(b.text); return new Response(JSON.stringify({ audio: Buffer.alloc(600, 1).toString('base64') })); }
      if (/\/listen$/.test(u)) { asked.push(b); return new Response(JSON.stringify(typeof listen === 'function' ? listen(b) : listen), { status: listen.status || 200 }); }
      return new Response(JSON.stringify(account));
    } } },
  });
  return { a, ipc, wins, asked, opened, says, handlers, ear: () => wins.find((w) => /ear/.test(w.url)), hear(text, o = {}) { const e = { sender: this.ear().webContents }; const id = Math.random(); ipc.emit('ya:msg', e, 'partial', { id, mode: o.mode || 'idle', text }); ipc.emit('ya:msg', e, 'utterance', { id, mode: o.mode || 'idle', text, ms: 2000, wav: new Uint8Array(4000) }); } };
}
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
// Model tayyor deb ko'rsatamiz (haqiqiysi 50 MB).
fs.mkdirSync(path.join(tmp, 'nutq'), { recursive: true });
const { MODEL, VOICE, ENGINE } = require('../agent/speech-model.js');
for (const f of [MODEL.file, VOICE.file, ...Object.keys(ENGINE)]) fs.writeFileSync(path.join(tmp, 'nutq', f), 'x');
async function up(o) {
  const r = rig(o);
  r.a.init();
  await settle(30);
  r.ipc.emit('ya:msg', { sender: r.ear().webContents }, 'ready', {});
  await settle(20);
  return r;
}
{
  const r = await up({ listen: { text: 'yutubdan qoʻshiq top', action: 'search', args: { site: 'youtube', query: 'osmon' }, say: '' } });
  r.hear('toshkent jiddiy yutubni och');
  await settle();
  eq('sayt darhol, serversiz', [r.opened, r.asked.length], [['https://www.youtube.com/'], 0]);
  r.hear('bugun havo yaxshi ekan');
  r.hear('toshkent shahrida havo sovuq');
  await settle();
  eq('begona gap serverga ketmaydi', r.asked.length, 0);
  r.hear('toshkent jiddiy yutubdan osmon degan qoʻshiqni top');
  await settle();
  t('AI: ovoz yuborildi', r.asked.length === 1 && Boolean(r.asked[0].audio) && r.asked[0].maybe === false);
  t('AI amali bajarildi', String(r.opened[1]).startsWith('https://www.youtube.com/results?search_query=osmon'));
  r.hear('toshkentga bir narsa soʻramoqchiman');
  await settle();
  t('taxminiy ism — serverda tekshiriladi', r.asked.at(-1).maybe === true);
  const before = r.opened.length;
  r.ipc.emit('ya:msg', { sender: { boshqa: 1 } }, 'utterance', { id: 9, mode: 'idle', text: 'toshkent jiddiy yutubni och', ms: 1000, wav: new Uint8Array(1) });
  await settle();
  eq('begona oynadan xabar oʻtmaydi', r.opened.length, before);
  eq('begona oynaga javob yoʻq', (await r.handlers['ya:ask']({ sender: {} }, 'state')).ok, false);
  r.a.shutdown();
}
{
  const r = await up({ listen: { text: 'x', action: 'task', args: { text: 'Papkani tartibla' }, say: '' } });
  r.hear("toshkent jiddiy kompyuterni o'chir");
  await settle();
  eq('oʻchirishdan oldin soʻraydi', r.opened, []);
  r.hear("yo'q", { mode: 'command' });
  await settle();
  eq('«yoʻq» — oʻchmaydi', r.opened, []);
  r.hear("toshkent jiddiy kompyuterni o'chir");
  await settle();
  r.hear('ha', { mode: 'command' });
  await settle();
  eq('«ha» — oʻchadi', r.opened[0]?.power, 'shutdown');
  r.hear('toshkent jiddiy yuklamalarni tartibga keltir');
  await settle();
  const w = r.wins.find((x) => !x.url);
  r.a.onWorkerReport({ type: 'ready' });
  const sent = w.webContents.sent.find((x) => x[0] === 'tg:assistant:task');
  eq('katta ish agentga', sent?.[1].text, 'Papkani tartibla');
  r.a.onWorkerReport({ type: 'done', id: sent[1].id, ok: true, text: '**Tayyor**, 3 ta fayl joylandi.' });
  await settle();
  t('natija aytildi va yozildi', r.says.includes('Tayyor, 3 ta fayl joylandi.') && r.a.snapshot().done.some((x) => x.text === 'Papkani tartibla'));
  r.a.shutdown();
}
for (const [name, o, line, hint] of [
  ['Pro emas', { account: { signedIn: true, pro: false } }, 'Bu ish uchun Pro tarifi kerak.', 'pro'],
  ['kirmagan', { account: { signedIn: false } }, 'Avval ilovada hisobingizga kiring.', 'signin'],
]) {
  const r = await up(o);
  r.hear("toshkent jiddiy o'zbekiston poytaxti qayer");
  await settle();
  eq(name, [r.asked.length, r.says.includes(line), r.a.snapshot().hint], [0, true, hint]);
  r.hear('toshkent jiddiy soat beshda ukamga telefon qilishni eslat');
  await settle();
  eq(`${name}: eslatma baribir ishlaydi`, r.a.snapshot().items.map((x) => x.text), ['Ukamga telefon qilish']);
  r.a.shutdown();
}
{
  const r = await up({ net: false });
  r.hear('toshkent jiddiy yutubni och');
  await settle();
  r.hear("toshkent jiddiy o'zbekiston poytaxti qayer");
  await settle();
  eq('internetsiz', [r.opened.length, r.asked.length, r.says.some((x) => /Internet yoʻq/.test(x))], [1, 0, true]);
  r.a.shutdown();
}

// ---------- Kun jadvali: namoz va kechki hisobot (soxta soat bilan) ----------
{
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: new Date('2026-12-31T12:15:00') });
  const tick = async (min) => {
    for (let i = 0; i < min * 20; i++) {
      mock.timers.tick(3000);
      for (let k = 0; k < 6; k++) await new Promise((r) => setImmediate(r));
    }
  };
  const r = rig({ cfg: { evening: true, eveningAt: '21:00' } });
  r.a.init();
  for (let k = 0; k < 20; k++) await new Promise((x) => setImmediate(x));
  r.ipc.emit('ya:msg', { sender: r.ear().webContents }, 'ready', {});
  await tick(0.2);
  r.says.length = 0; // oldindan tayyorlangan gaplar hisobga olinmaydi
  const heard = [];
  const orb = r.wins.find((w) => /orb/.test(w.url)).webContents;
  const look = () => {
    const c = r.a.snapshot();
    if (['speak', 'listen'].includes(c.state) && c.caption && heard.at(-1)?.[1] !== c.caption) heard.push([new Date().toTimeString().slice(0, 5), c.caption]);
  };
  const run = async (min) => {
    for (let i = 0; i < min; i++) {
      for (let j = 0; j < 20; j++) {
        mock.timers.tick(3000);
        for (let k = 0; k < 6; k++) await new Promise((x) => setImmediate(x));
        look();
      }
    }
  };
  await run(14);
  eq('peshin: 10 daqiqa oldin va vaqtida', heard, [['12:16', 'Peshin namoziga 10 daqiqa qoldi.'], ['12:26', 'Peshin namozi vaqti kirdi.']]);
  t('ovoz chiqdi', orb.sent.filter((x) => x[0] === 'ya:say').length >= 2);
  heard.length = 0;
  r.a._test.reminders.addLog('Hisobot topshirildi', 'odam');
  await run(60 * 8 + 40);
  eq('kun boʻyi', heard.map((x) => x[0]), ['15:12', '15:22', '16:57', '17:07', '18:19', '18:29', '21:00']);
  t('kun yakuni', /ish qildingiz: Hisobot topshirildi\. .*Ertangi rejani tuzamizmi/.test(r.says.at(-1)), r.says.at(-1));
  heard.length = 0;
  await run(60 * 9 + 30); // tun: 23:00–06:00 jim; bomdod 06:23
  eq('ertasi bomdod', heard.map((x) => x[0]), ['06:13', '06:23']);
  r.a.shutdown();
  mock.timers.reset();
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${bad ? '❌' : '✅'} ${ok} ta oʻtdi, ${bad} ta xato (1.4.0)`);
process.exit(bad ? 1 : 0);
