// v1.6.0: ilova o'zini o'zi yangilashi — qachon o'rnatadi, qachon kutadi.
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const { createUpdater, canSelfUpdate, needsAdmin } = require('../agent/updater.js');
const { absolute } = require('../scripts/release-yml.js');
let ok = 0;
let bad = 0;
const t = (n, c, x = '') => (c ? ok++ : (bad++, console.log(`❌ ${n} ${x}`)));
const eq = (n, a, b) => t(n, JSON.stringify(a) === JSON.stringify(b), `\n   chiqdi: ${JSON.stringify(a)}\n   kerak:  ${JSON.stringify(b)}`);

function rig(o = {}) {
  const u = Object.assign(new EventEmitter(), {
    installs: [], checks: 0,
    checkForUpdates: async () => { u.checks++; if (o.fail) throw new Error('tarmoq yoʻq'); if (o.next) { u.emit('update-available', { version: o.next }); } else u.emit('update-not-available', {}); return {}; },
    quitAndInstall: (...a) => { if (o.boom) throw new Error('boom'); u.installs.push(a); },
  });
  const x = { u, store: o.store || {}, visible: false, busy: false, idle: 0, clock: 1_000_000, changes: [] };
  x.up = createUpdater({
    autoUpdater: u, supported: o.supported !== false, version: o.version || '1.6.0', platform: 'win32', quietStart: Boolean(o.quiet), needsAdmin: Boolean(o.admin),
    load: () => x.store, save: (p) => (x.store = { ...x.store, ...p }), isVisible: () => x.visible, isBusy: () => x.busy, idleSec: () => x.idle, page: () => '/code?x=1', onChange: (s) => x.changes.push(s.state), now: () => x.clock,
  });
  return x;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Yuklanish va holatlar
{
  const r = rig({ next: '1.6.1' });
  eq('boshida', r.up.status().state, 'idle');
  await r.up.check();
  eq('topildi — oʻzi yuklaydi', [r.up.status().state, r.up.status().version, r.u.autoDownload], ['downloading', '1.6.1', true]);
  r.u.emit('download-progress', { percent: 42.4 });
  eq('foiz', r.up.status().percent, 42);
  r.visible = true;
  r.u.emit('update-downloaded', { version: '1.6.1' });
  eq('tayyor, oyna ochiq — kutadi', [r.up.status().state, r.u.installs.length], ['ready', 0]);
  r.idle = 9999;
  r.up.tryQuiet();
  eq('oyna ochiq boʻlsa hech qachon oʻzicha yopilmaydi', r.u.installs.length, 0);
  r.visible = false; r.idle = 10;
  r.up.tryQuiet();
  eq('odam kompyuterda ishlayapti — kutadi', r.u.installs.length, 0);
  r.idle = 200; r.busy = true;
  r.up.tryQuiet();
  eq('yordamchi band — kutadi', r.u.installs.length, 0);
  r.busy = false;
  r.up.tryQuiet();
  eq('boʻsh payt — jim oʻrnatadi va qayta ochadi', r.u.installs, [[true, true]]);
  eq('qanday ochilishini eslab qoladi', [r.store.resume.hidden, r.store.tries], [true, { v: '1.6.1', n: 1 }]);
  r.up.tryQuiet();
  eq('ikki marta boshlamaydi', r.u.installs.length, 1);
  r.up.stop();
}
// Oyna yopilganda
{
  const r = rig({ next: '1.6.1' });
  await r.up.check();
  r.visible = true;
  r.u.emit('update-downloaded', { version: '1.6.1' });
  r.visible = false;
  r.up.windowClosed();
  await wait(1700);
  eq('oyna yopildi — yangilanadi', r.u.installs.length, 1);
  r.up.stop();
  const q = rig({ next: '1.6.1' });
  await q.up.check();
  q.visible = true;
  q.u.emit('update-downloaded', { version: '1.6.1' });
  q.visible = false;
  q.up.windowClosed();
  q.visible = true; // darrov qayta ochdi
  await wait(1700);
  eq('darrov qayta ochsa — tegmaydi', q.u.installs.length, 0);
  q.up.windowOpened();
  q.visible = false;
  q.idle = 5;
  q.up.tryQuiet();
  eq('qayta ochilgan — endi boʻsh paytni kutadi', q.u.installs.length, 0);
  q.up.windowClosed();
  q.busy = true;
  await wait(1700);
  eq('yordamchi gapiryapti — kutadi', q.u.installs.length, 0);
  q.busy = false;
  q.up.tryQuiet();
  eq('gapi tugagach — yangilanadi', q.u.installs.length, 1);
  q.up.stop();
  const z = rig({ next: '1.6.1' });
  await z.up.check();
  z.visible = true;
  z.u.emit('update-downloaded', { version: '1.6.1' });
  z.up.install();
  eq('tugma bosilsa — sahifasi bilan qaytadi', [z.u.installs.length, z.store.resume.hidden, z.store.resume.page], [1, false, '/code?x=1']);
  z.up.stop();
}
// Kompyuter yonganda
{
  const r = rig({ next: '1.6.1', quiet: true });
  await r.up.check();
  r.idle = 2;
  r.u.emit('update-downloaded', { version: '1.6.1' });
  eq('kompyuter yonganda — darhol', r.u.installs.length, 1);
  r.up.stop();
}
// Qayta ochilish
{
  const s = { resume: { hidden: true, page: '', at: 1_000_000 - 40_000 }, tries: { v: '1.6.1', n: 1 } };
  const r = rig({ version: '1.6.1', store: s });
  eq('jim yangilangan boʻlsa — jim ochiladi', r.up.resume(), { hidden: true, page: '' });
  eq('bir marta', [r.up.resume(), r.store.tries], [null, null]);
  eq('eski belgi hisobga olinmaydi', rig({ store: { resume: { hidden: true, at: 0 } } }).up.resume(), null);
  eq('begona manzil ochilmaydi', rig({ store: { resume: { hidden: false, page: '//yomon.uz', at: 1_000_000 } } }).up.resume(), { hidden: false, page: '' });
}
// Oʻrnatilmay qolsa: ikki martadan keyin oʻzicha urinmaydi, odam bossa — urinadi
{
  const r = rig({ next: '1.6.1', store: { tries: { v: '1.6.1', n: 2 } } });
  await r.up.check();
  r.idle = 999;
  r.u.emit('update-downloaded', { version: '1.6.1' });
  eq('ikki marta boʻlmagan — oʻzicha urinmaydi', r.u.installs.length, 0);
  t('odam bossa — urinadi', r.up.install() && r.u.installs.length === 1);
  r.up.stop();
  const q = rig({ next: '1.6.2', store: { tries: { v: '1.6.1', n: 2 } } });
  await q.up.check();
  q.idle = 999;
  q.u.emit('update-downloaded', { version: '1.6.2' });
  eq('yangiroq versiya — yana urinadi', [q.u.installs.length, q.store.tries], [1, { v: '1.6.2', n: 1 }]);
  q.up.stop();
  const b = rig({ next: '1.6.1', boom: true });
  await b.up.check();
  b.visible = true;
  b.u.emit('update-downloaded', { version: '1.6.1' });
  eq('xato boʻlsa — holat tiklanadi', [b.up.install(), b.up.status().state], [false, 'ready']);
  b.up.stop();
}
// Xatolar, administrator, qoʻllanmaydigan tizim
{
  const r = rig({ fail: true });
  eq('tarmoq yoʻq', [(await r.up.check()).error, r.up.status().state], [true, 'idle']);
  r.u.emit('error', new Error('x'));
  eq('xato ilovani buzmaydi', r.up.status().state, 'idle');
  r.up.stop();
  const a = rig({ next: '1.6.1', admin: true });
  await a.up.check();
  a.idle = 9999;
  a.u.emit('update-downloaded', { version: '1.6.1' });
  eq('Program Files — oʻzicha ruxsat soʻrab chiqmaydi', [a.u.installs.length, a.u.autoInstallOnAppQuit], [0, false]);
  a.up.stop();
  const n = rig({ supported: false });
  eq('Mac va deb', [(await n.up.check()).state, n.u.checks, n.up.install()], ['off', 0, false]);
  eq('qaysi tizimda', [['win32', true, ''], ['win32', false, ''], ['darwin', true, ''], ['linux', true, ''], ['linux', true, '/a.AppImage']].map(([platform, isPackaged, appImage]) => canSelfUpdate({ platform, isPackaged, appImage })), [true, false, false, false, true]);
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)' };
  eq('oʻrnatilgan joyi', ['C:\\Program Files\\ToshkentGPT\\ToshkentGPT.exe', 'C:\\Users\\Ali\\AppData\\Local\\Programs\\ToshkentGPT\\ToshkentGPT.exe', 'C:\\Program Files2\\a.exe'].map((execPath) => needsAdmin({ platform: 'win32', execPath, env })), [true, false, false]);
}
// Reliz fayli
{
  const y = "version: 1.6.0\nfiles:\n  - url: ToshkentGPT-Setup.exe\n    sha512: abc/+==\n    size: 5\npath: ToshkentGPT-Setup.exe\nsha512: abc/+==\nreleaseDate: '2027-01-01T00:00:00.000Z'\n";
  const B = 'https://github.com/a/b/releases/download/desktop-v1.6.0';
  const o = absolute(y, B);
  eq('toʻliq manzil', o.match(/https:\S+/g), [`${B}/ToshkentGPT-Setup.exe`, `${B}/ToshkentGPT-Setup.exe`]);
  eq('qolgani oʻzgarmaydi', [o.replaceAll(`${B}/`, ''), absolute(o, B)], [y, o]);
}
console.log(`\n${bad ? '❌' : '✅'} ${ok} ta oʻtdi, ${bad} ta xato (1.6.0)`);
process.exit(bad ? 1 : 0);
