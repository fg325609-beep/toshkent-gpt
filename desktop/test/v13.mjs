// v1.3.0 sinovlari: ekran xavfsizligi, tugmalar, koordinatalar, effekt sahifasi, kompyuter nomi.
// Haqiqiy ekran kerak emas — Electron o'rnida soxta obyektlar.
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const { guard, hasCard, createScreen } = require('../agent/screen.js');
const { winKey, _internal: win } = require('../agent/input-win.js');
const { xKey, _internal: posix } = require('../agent/input-posix.js');
const { _internal: fx, PRESETS } = require('../agent/effects.js');
const { machineName } = require('../agent/sysinfo.js');

let pass = 0;
let fail = 0;
const ok = (c, name) => {
  if (c) pass++;
  else {
    fail++;
    console.error('  ✗', name);
  }
};

// ---- Taqiqlar ----
const no = (a, x, app, title) => Boolean(guard(a, x, { app, title }));
ok(no('type', { text: 'dir' }, 'WindowsTerminal', ''), 'terminalga yozish taqiqlangan');
ok(no('key', { text: 'Return' }, 'powershell.exe', ''), 'PowerShell oynasida Enter taqiqlangan');
ok(!no('type', { text: 'Assalomu alaykum' }, 'notepad', 'Eslatma'), 'oddiy oynaga yozish mumkin');
ok(no('left_click', {}, 'chrome', 'Payme — toʻlovlar'), 'Payme oynasida bosish taqiqlangan');
ok(no('left_click', {}, 'msedge', 'Checkout - Do‘kon'), 'toʻlov sahifasida bosish taqiqlangan');
ok(!no('left_click', {}, 'EXCEL', 'Toʻlovlar 2026.xlsx'), 'Excel fayli toʻlov sahifasi emas');
ok(!no('left_click', {}, 'chrome', 'Humo Food — restoran'), 'Humo Food bank emas');
ok(no('type', { text: '8600 1234 5678 9012' }, 'notepad', ''), 'karta raqami yozilmaydi');
ok(!hasCard('+998 90 123 45 67, 2026-12-30 15:40'), 'telefon va sana karta emas');
ok(no('key', { text: 'super+r' }, 'explorer', ''), 'Run oynasi yopiq');
ok(no('type', { text: 'cmd /c del x' }, 'SearchHost', ''), 'qidiruvdan buyruq ishga tushmaydi');
ok(!no('type', { text: 'telegram' }, 'SearchHost', ''), 'qidiruvga ilova nomi yozish mumkin');
ok(no('type', { text: 'a' }, 'KeePassXC', ''), 'parol dasturi yopiq');
ok(no('left_click', {}, 'consent', ''), 'UAC oynasi yopiq');

// ---- Tugmalar ----
ok(winKey('ctrl') === 0x11 && winKey('a') === 65 && winKey('F5') === 0x74 && winKey('Page_Down') === 0x22, 'Windows tugma kodlari');
ok(xKey('enter') === 'Return' && xKey('ctrl') === 'ctrl' && xKey('f5') === 'F5', 'Linux tugma nomlari');
let threw = false;
try {
  xKey('a;rm -rf');
} catch {
  threw = true;
}
ok(threw, 'gʻalati tugma nomi rad etiladi');
ok(win.PS.length < 9000 && !/\t@/.test(win.PS), 'PowerShell matni buyruq qatoriga sigʻadi');
new vm.Script(posix.JXA);
ok(true, 'macOS skripti sintaksisi toʻgʻri');

// ---- Effektlar ----
for (const p of PRESETS.filter((x) => x !== 'custom')) {
  const html = fx.page({ preset: p, text: 'Salom', amount: 1 });
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(m[1]);
}
ok(true, 'hamma tayyor effekt kodi toʻgʻri');
const evil = fx.page({ preset: 'custom', code: 'g.fillRect(0,0,1,1); // </script><img src=x>', text: '</script><b>', amount: 1 });
ok((evil.match(/<\/script>/g) || []).length === 3 && !/<b>/.test(evil), 'custom kod sahifani buza olmaydi');

// ---- Kompyuter nomi ----
ok(machineName({ maker: 'LENOVO', model: '21HM', family: 'ThinkPad X1' }).model === 'LENOVO ThinkPad X1 (21HM)', 'Lenovo nomi');
ok(/Yigʻma/.test(machineName({ maker: 'System manufacturer', model: 'System Product Name' }).model), 'yigʻma kompyuter');

// ---- Ruxsat va sessiya (soxta Electron) ----
{
  const asks = [];
  let answer = true;
  const img = { isEmpty: () => false, getSize: () => ({ width: 1920, height: 1080 }), resize: () => img, crop: () => img, toJPEG: () => Buffer.alloc(1000, 1) };
  const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
  class BW {
    constructor() {
      this.webContents = { setWindowOpenHandler() {}, on() {}, once() {} };
    }
    setAlwaysOnTop() {}
    setContentProtection() {}
    loadURL() {}
    once() {}
    isDestroyed() {
      return this.gone;
    }
    destroy() {
      this.gone = true;
    }
    isVisible() {
      return false;
    }
  }
  const electron = {
    desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: img }] },
    screen: { getAllDisplays: () => [display], getPrimaryDisplay: () => display, getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({ x: 5, y: 5 }) },
    systemPreferences: {},
    clipboard: { readText: async () => '8600123456789012', writeText: async () => {} },
    globalShortcut: { register() {}, unregister() {} },
    shell: {},
    BrowserWindow: BW,
  };
  const s = createScreen({ electron, getWindow: () => null, approver: { ask: async (q) => (asks.push(q), { approved: answer }) }, platform: 'linux' });
  const ctx = { taskId: 't1', signal: new AbortController().signal };
  const a = await s.computer({ action: 'screenshot' }, ctx);
  ok(a.image?.data && a.screen.w === 1280 && a.screen.h === 720, 'ekran rasmi 1280 ga kichraytiriladi');
  await s.computer({ action: 'screenshot' }, ctx);
  ok(asks.length === 1, 'koʻrish ruxsati vazifada bir marta soʻraladi');
  answer = false;
  const d = await s.computer({ action: 'left_click', coordinate: [10, 10] }, ctx);
  ok(d.denied && asks.length === 2 && /boshqar/.test(asks[1].title), 'boshqarish uchun alohida ruxsat, rad etilsa bajarilmaydi');
  ok((await s.clipboard({ op: 'read' }, ctx)).blocked, 'buferdagi karta raqami oʻqilmaydi');
  s.end('t1');
  await s.computer({ action: 'screenshot' }, ctx).then((r) => ok(r.denied && asks.length === 3, 'vazifa tugagach ruxsat qaytadan soʻraladi'));
}

console.log(`\n${fail ? '❌' : '✅'} ${pass} ta oʻtdi, ${fail} ta xato (1.3.0)`);
process.exit(fail ? 1 : 0);
