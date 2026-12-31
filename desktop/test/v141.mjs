// v1.4.1: ovoz chiqmasa — sababi aytiladi, zaxira ovoz, sekin tayyorlash, qo'lda yozilgan vaqt, kirillcha.
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const core = require('../agent/assistant-core.js');
const { createAssistant, PHRASES } = require('../agent/assistant.js');
let ok = 0;
let bad = 0;
const t = (name, cond, extra = '') => (cond ? ok++ : (bad++, console.log(`❌ ${name} ${extra}`)));
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), `\n   chiqdi: ${JSON.stringify(a)}\n   kerak:  ${JSON.stringify(b)}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tg141-'));
const now = new Date(2026, 11, 31, 15, 0);
const at = (g) => g && g.at.toLocaleString('sv').slice(0, 16);

// ---------- Qo'lda yozilgan eslatma ----------
for (const [text, when, left, repeat] of [
  ['soat beshda dorixonaga kirish', '2026-12-31 17:00', 'Dorixonaga kirish', null],
  ['Ertaga soat 9 da Bankka borish!', '2027-01-01 09:00', 'Bankka borish!', null],
  ['Har kuni 08:00 da dori ichish', '2027-01-01 08:00', 'Dori ichish', { kind: 'daily' }],
  ['har kuni sakkizda sport', '2027-01-01 08:00', 'Sport', { kind: 'daily' }],
  ['16:30 da Akmal aka, Malika bilan uchrashuv', '2026-12-31 16:30', 'Akmal aka, Malika bilan uchrashuv', null],
  ['эртага соат 9 да Банкка бориш', '2027-01-01 09:00', 'Банкка бориш', null],
  ['ertaga menga eslat: pul oʻtkazish', '2027-01-01 09:00', 'Pul oʻtkazish', null],
  ['25-yanvar Malikaning tugʻilgan kuni', '2027-01-25 09:00', 'Malikaning tugʻilgan kuni', null],
  ['Har 2 soatda suv ichish', '2026-12-31 17:00', 'Suv ichish', { kind: 'every', everyMs: 7200000 }],
]) {
  const g = core.typedReminder(text, now);
  eq(text, [at(g), g?.text, g?.repeat ?? null], [when, left, repeat]);
}
for (const text of ['ukamga telefon qilish', '5 ta tuxum olish', 'Soat sotib olish', 'iPhone 15 olish', '100 000 soʻm qaytarish', '12-uyga borish', '', '😀', '   ']) eq(`vaqtsiz: ${text}`, core.typedReminder(text, now), null);
eq('oʻtib ketgan soat — ertaga', at(core.typedReminder('09:00 da yigʻilish', now)), '2027-01-01 09:00');

// ---------- Ism ----------
for (const n of ['Aziza', 'Жасур', 'Дўстим', 'Mening yordamchim', 'O‘g‘ilxon', 'Robot 7', 'Ali']) t(`ism: ${n}`, core.checkName(n).ok);
for (const n of ['', '  ', 'Oy', '123', '😀😀', 'salom', '<b>']) t(`ism emas: ${n}`, !core.checkName(n).ok && core.checkName(n).error.length > 10);
t('kirillcha ism eshitiladi', core.findName('jasur soat necha', { name: 'Жасур', heard: [] })?.rest === 'soat necha');

// ---------- Kompyuterning o'z ovozi ----------
eq('raqam soʻz bilan', core.spellNumbers('Soat 08:32, 17:00 da. 23% va 31-dekabr, 1 250 000'), "Soat sakkiz o'ttiz ikki, o'n yetti da. yigirma uch foiz va o'ttiz birinchi dekabr, bir million ikki yuz ellik ming");
eq('ruscha ovoz', core.forLocalVoice('Shu yerdaman, eshitaman. Toʻxtatdim.', 'ru-RU'), 'шу ердаман, эшитаман. тухтатдим.');
eq('turkcha ovoz', core.forLocalVoice('Xoʻp, choy ichish.', 'tr-TR'), 'höp, çoy içiş.');
eq('inglizcha ovoz oʻqimaydi', core.forLocalVoice('Salom', 'en-US'), null);
for (const p of Object.values(PHRASES).flat()) t(`kirillcha toza: ${p}`, !/[a-z0-9'ʻʼ]/i.test(core.forLocalVoice(p, 'ru')));

// ---------- Soxta oynalar ----------
function rig({ net = true, say = () => ({ audio: Buffer.alloc(600, 1).toString('base64') }), played = { ok: true }, local = false, cfg = {}, warmGap = 1 } = {}) {
  const dataDir = fs.mkdtempSync(path.join(tmp, 'y-'));
  fs.writeFileSync(path.join(dataDir, 'yordamchi.json'), JSON.stringify({ on: true, invited: true, brief: false, evening: false, ...cfg }));
  const ipc = new EventEmitter();
  const h = {};
  ipc.handle = (ch, fn) => (h[ch] = fn);
  const wins = [];
  const says = [];
  const states = [];
  class Win extends EventEmitter {
    constructor() {
      super();
      const wc = Object.assign(new EventEmitter(), { sent: [], setWindowOpenHandler() {}, send: (c, d) => {
        wc.sent.push([c, d]);
        if (c === 'ya:state') states.push([d.state, d.voice, d.voiceErr]);
        const back = (type, x) => setTimeout(() => ipc.emit('ya:msg', { sender: wc }, type, { id: d.id, ...x }), 25);
        if (c === 'ya:play') {
          if (played.ok) back('playing', {});
          setTimeout(() => back('played', played), 40);
        }
        if (c === 'ya:local') {
          if (local) back('playing', {});
          setTimeout(() => back('played', { ok: local, why: 'none' }), 40);
        }
      } });
      this.webContents = wc;
      wins.push(this);
    }
    loadURL(u) { this.url = u; }
    isDestroyed() { return false; }
    isVisible() { return false; }
  }
  for (const m of ['setAlwaysOnTop', 'setVisibleOnAllWorkspaces', 'setBounds', 'setFocusable', 'setIgnoreMouseEvents', 'showInactive', 'show', 'hide', 'focus', 'destroy']) Win.prototype[m] = () => {};
  const a = createAssistant({
    platform: 'win32', isTest: true, testRecord() {}, warmGap, dataDir, site: 'http://x', resourcesPath: tmp, callsFile: path.join(tmp, 'yoq.db'), ipcMain: ipc, BrowserWindow: Win, app: { isPackaged: false, getPath: () => tmp }, net: { isOnline: () => (typeof net === 'function' ? net() : net) },
    globalShortcut: { register() {}, unregister() {} }, powerMonitor: new EventEmitter(), desktopCapturer: {}, shell: { openExternal: async () => {}, openPath: async () => '' },
    screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1366, height: 728 } }) }), createWorker: () => new Win(), showWorker() {}, openMain() {},
    session: { defaultSession: { fetch: async (u, o) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (!/\/say$/.test(u)) return new Response(JSON.stringify({ signedIn: true, pro: true, name: 'Shuhrat' }));
      says.push(b);
      const r = say(b, says.length);
      if (r instanceof Error) throw r;
      return new Response(JSON.stringify(r), { status: r.status || 200 });
    } } },
  });
  const orb = () => wins.find((w) => /orb/.test(w.url)).webContents;
  const ask = (type, d) => h['ya:ask']({ sender: orb() }, type, d);
  return { a, ipc, wins, says, states, orb, ask, dataDir, ear: () => wins.find((w) => /ear/.test(w.url)).webContents };
}
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 4000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; ) {
    if (f()) return true;
    await settle(10);
  }
  return false;
}
fs.mkdirSync(path.join(tmp, 'nutq'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'nutq', require('../agent/speech-model.js').MODEL.file), 'x');
async function up(o) {
  const r = rig(o);
  r.a.init();
  await settle(30);
  r.ipc.emit('ya:msg', { sender: r.ear() }, 'ready', {});
  await settle(20);
  return r;
}
const sentTo = (r, ch) => r.orb().sent.filter((x) => x[0] === ch);

// Ovoz bor: avval «kelyapti», keyin «gapiryapman».
{
  const r = await up();
  const v = await r.ask('voice-test', {});
  eq('ovoz bor', [v.spoken, v.why], [true, '']);
  const seq = r.states.filter((x) => x[0] === 'speak').map((x) => x[1]).filter((x, i, l) => x !== l[i - 1]);
  eq('holat tartibi', seq, ['wait', 'on']);
  eq('zaxira kerak emas', sentTo(r, 'ya:local').length, 0);
  r.a.shutdown();
}
// Har bir sabab: jim turib «gapiryapman» demaydi, kompyuter ovozini sinaydi, bo'lmasa sababini ko'rsatadi.
for (const [name, o, why] of [
  ['chegara', { say: () => ({ status: 503, why: 'busy' }) }, 'busy'],
  ['kunlik limit', { say: () => ({ status: 429, why: 'limit' }) }, 'limit'],
  ['eski server limiti', { say: () => ({ status: 429, limit: true }) }, 'limit'],
  ['kirmagan', { say: () => ({ status: 401 }) }, 'signin'],
  ['server xatosi', { say: () => ({ status: 502, why: 'server' }) }, 'server'],
  ['tarmoq uzildi', { say: () => new Error('ECONNRESET') }, 'server'],
  ['boʻsh ovoz', { say: () => ({ audio: 'AAAA' }) }, 'server'],
  ['internet yoʻq', { net: false }, 'offline'],
  ['karnay ishlamadi', { played: { ok: false, why: 'output' } }, 'output'],
  ['karnay yoʻq', { played: { ok: false, why: 'nodevice' } }, 'nodevice'],
]) {
  const r = await up(o);
  const p = r.ask('voice-test', {});
  t(`${name}: holat`, await until(() => r.a.snapshot().voice === 'off'), JSON.stringify(r.states.at(-1)));
  eq(`${name}: sababi`, [r.a.snapshot().state, r.a.snapshot().voiceErr], ['speak', why]);
  t(`${name}: hech qachon «gapiryapman» emas`, !r.states.some((x) => x[1] === 'on'));
  eq(`${name}: natija`, await p, { ok: true, spoken: false, why });
  t(`${name}: yozuvi oʻqishga ulgurar`, r.a.snapshot().caption !== undefined);
  r.a.shutdown();
}
{
  const r = await up({ say: () => ({ status: 503, why: 'busy' }), local: true });
  const v = await r.ask('voice-test', {});
  eq('kompyuter ovozi gapirdi', [v.spoken, v.why, sentTo(r, 'ya:local')[0][1].texts.ru], [true, 'busy', core.forLocalVoice(PHRASES.test, 'ru')]);
  t('«gapiryapman» koʻrindi', r.states.some((x) => x[1] === 'on'));
  r.a.shutdown();
}
// Bir marta kelgan ovoz diskda qoladi: keyin internetsiz ham gapiradi.
{
  let net = true;
  const r = await up({ net: () => net });
  await r.ask('voice-test', {});
  net = false;
  eq('internetsiz ham ovozli', (await r.ask('voice-test', {})).spoken, true);
  r.a.shutdown();
}
// Oldindan tayyorlash: navbat kutadi, xatodan keyin to'xtaydi, hammasini tayyorlaydi.
{
  let n = 0;
  const r = await up({ say: () => (++n % 3 ? { later: true } : { audio: Buffer.alloc(600, 1).toString('base64') }) });
  const files = () => fs.readdirSync(path.join(r.dataDir, 'ovoz')).length;
  const all = Object.values(PHRASES).flat().length + 10;
  t('hammasi tayyor boʻldi', await until(() => fs.existsSync(path.join(r.dataDir, 'ovoz')) && files() === all, 30000), `${files()}/${all}`);
  t('oldindan deb belgilangan', r.says.every((x) => x.ahead === true && x.private === false));
  r.a.shutdown();
}
{
  const r = await up({ say: () => ({ status: 503, why: 'busy' }) });
  await settle(2200);
  eq('chegarada qayta-qayta soʻramaydi', r.says.length, 1);
  r.a.shutdown();
}
// Yozib qo'shish.
{
  const r = await up({});
  const g = await r.ask('guess', { text: 'ertaga soat 9 da Bankka borish' });
  eq('vaqtini tushunadi', [g.ok, new Date(g.at).getHours(), g.text], [true, 9, 'Bankka borish']);
  eq('vaqtsiz matn', await r.ask('guess', { text: 'non olish' }), { ok: true, at: null });
  eq('buzuq soʻrov', (await r.ask('guess', {})).at, null);
  t('qoʻshildi', (await r.ask('add', { text: g.text, at: g.at, repeat: null })).ok && r.a.snapshot().items[0].text === 'Bankka borish');
  eq('boʻsh matn', (await r.ask('add', { text: '   ', at: null })).ok, false);
  eq('buzuq vaqt', (await r.ask('add', { text: 'a', at: 'xato' })).ok, false);
  await r.ask('set', { out: 'karnay-2' });
  eq('karnay eslab qolinadi', JSON.parse(fs.readFileSync(path.join(r.dataDir, 'yordamchi.json'), 'utf8')).out, 'karnay-2');
  r.a.shutdown();
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${bad ? '❌' : '✅'} ${ok} ta oʻtdi, ${bad} ta xato (1.4.1)`);
process.exit(bad ? 1 : 0);
