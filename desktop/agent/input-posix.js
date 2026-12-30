'use strict';

// ============================================================
// macOS va Linux: sichqoncha va klaviatura (v1.3.0).
//   macOS — tizimdagi osascript (JXA) orqali CoreGraphics hodisalari;
//           "Maxsus imkoniyatlar" (Accessibility) ruxsati kerak.
//   Linux — xdotool (X11). Wayland boshqa dasturlarni boshqarishga ruxsat bermaydi.
// ============================================================

const { which } = require('./shell');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function runFile(execFile, file, args, timeout = 60000) {
  return new Promise((resolve, reject) => {
    // LC_ALL: oʻ, gʻ va kirill harflari buzilmasin (xdotool C lokalida ularni rad etadi).
    execFile(file, args, { timeout, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: /UTF-?8/i.test(process.env.LC_ALL || process.env.LANG || '') ? process.env.LC_ALL || process.env.LANG : 'C.UTF-8' } }, (err, stdout, stderr) => (err ? reject(new Error(String(stderr || err.message).trim().slice(0, 300))) : resolve(String(stdout))));
  });
}

// ---------------- macOS ----------------
const JXA = `
function run(argv) {
  ObjC.import('CoreGraphics'); ObjC.import('AppKit');
  const a = JSON.parse(argv[0]);
  const post = (e) => { $.CGEventPost(0, e); };
  const B = { left: [1, 2, 6, 0], right: [3, 4, 7, 1], middle: [25, 26, 27, 2] };
  if (a.op === 'mouse') {
    const m = B[a.button || 'left'];
    const type = a.kind === 'down' ? m[0] : a.kind === 'up' ? m[1] : a.kind === 'drag' ? m[2] : 5;
    const e = $.CGEventCreateMouseEvent($(), type, { x: a.x, y: a.y }, m[3]);
    if (a.count) $.CGEventSetIntegerValueField(e, 1, a.count);
    if (a.flags) $.CGEventSetFlags(e, a.flags);
    post(e);
  } else if (a.op === 'wheel') {
    const e = $.CGEventCreateScrollWheelEvent2($(), 1, 2, a.dy, a.dx, 0);
    if (a.flags) $.CGEventSetFlags(e, a.flags);
    post(e);
  } else if (a.op === 'key') {
    const e = $.CGEventCreateKeyboardEvent($(), a.code, a.down);
    $.CGEventSetFlags(e, a.flags || 0);
    post(e);
  } else if (a.op === 'fg') {
    const app = $.NSWorkspace.sharedWorkspace.frontmostApplication;
    const name = ObjC.unwrap(app.localizedName) || '';
    let title = '';
    try {
      const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || [];
      const w = list.find((x) => x.kCGWindowOwnerPID === app.processIdentifier && x.kCGWindowLayer === 0 && x.kCGWindowName);
      title = w ? w.kCGWindowName : '';
    } catch (e) {}
    return JSON.stringify({ app: name, title: title });
  }
  return '';
}`;

const MAC = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17, 1: 18, 2: 19, 3: 20, 4: 21, 6: 22, 5: 23, '=': 24, equal: 24, plus: 24, 9: 25, 7: 26, '-': 27, minus: 27, 8: 28, 0: 29,
  ']': 30, bracketright: 30, o: 31, u: 32, '[': 33, bracketleft: 33, i: 34, p: 35, return: 36, enter: 36, l: 37, j: 38, "'": 39, apostrophe: 39, k: 40, ';': 41, semicolon: 41, '\\': 42, backslash: 42, ',': 43, comma: 43, '/': 44, slash: 44, n: 45, m: 46, '.': 47, period: 47,
  tab: 48, space: 49, '`': 50, grave: 50, backspace: 51, escape: 53, esc: 53, delete: 117, del: 117, home: 115, end: 119, page_up: 116, pageup: 116, prior: 116, page_down: 121, pagedown: 121, next: 121, left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111, kp_enter: 76,
};
const MAC_MOD = { cmd: [55, 0x100000], command: [55, 0x100000], super: [55, 0x100000], meta: [55, 0x100000], win: [55, 0x100000], shift: [56, 0x20000], alt: [58, 0x80000], option: [58, 0x80000], ctrl: [59, 0x40000], control: [59, 0x40000] };

function createMacInput({ execFile, clipboard }) {
  let flags = 0;
  let pressed = null;
  let at = { x: 0, y: 0 };
  let last = { t: 0, x: 0, y: 0, n: 0 };
  const jxa = (o) => runFile(execFile, '/usr/bin/osascript', ['-l', 'JavaScript', '-e', JXA, JSON.stringify(o)]);
  const code = (k) => {
    const c = MAC[String(k).toLowerCase()];
    if (c === undefined) throw new Error(`Nomaʼlum tugma: ${k}`);
    return c;
  };
  async function key(k, down) {
    const mod = MAC_MOD[String(k).toLowerCase()];
    if (mod) {
      flags = down ? flags | mod[1] : flags & ~mod[1];
      return jxa({ op: 'key', code: mod[0], down, flags });
    }
    return jxa({ op: 'key', code: code(k), down, flags });
  }
  return {
    physical: false, // nuqtalar (DIP)
    async move(x, y) {
      at = { x, y };
      await jxa({ op: 'mouse', kind: pressed ? 'drag' : 'move', button: pressed || 'left', x, y, flags });
    },
    async down(button) {
      const now = Date.now();
      const same = now - last.t < 700 && Math.abs(last.x - at.x) < 4 && Math.abs(last.y - at.y) < 4;
      last = { t: now, ...at, n: same ? last.n + 1 : 1 };
      pressed = button;
      await jxa({ op: 'mouse', kind: 'down', button, ...at, count: last.n, flags });
    },
    async up(button) {
      pressed = null;
      await jxa({ op: 'mouse', kind: 'up', button, ...at, count: last.n || 1, flags });
    },
    wheel: (dx, dy) => jxa({ op: 'wheel', dx: -dx * 3, dy: -dy * 3, flags }),
    keyDown: (k) => key(k, true),
    keyUp: (k) => key(k, false),
    // Har qanday til va belgi bir xil yozilishi uchun — bufer orqali; oldingi bufer qaytariladi.
    async type(text) {
      const old = String((await clipboard.readText()) || '');
      await clipboard.writeText(text);
      await key('cmd', true);
      await key('v', true);
      await key('v', false);
      await key('cmd', false);
      await wait(350);
      await clipboard.writeText(old);
    },
    async foreground() {
      try {
        return JSON.parse(await jxa({ op: 'fg' }));
      } catch {
        return { app: '', title: '' };
      }
    },
    stop() {},
  };
}

// ---------------- Linux ----------------
const X = { cmd: 'ctrl', command: 'ctrl', win: 'super', meta: 'super', option: 'alt', control: 'ctrl', enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', backspace: 'BackSpace', del: 'Delete', delete: 'Delete', tab: 'Tab', space: 'space', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End', page_up: 'Page_Up', pageup: 'Page_Up', page_down: 'Page_Down', pagedown: 'Page_Down', insert: 'Insert', '=': 'equal', '-': 'minus', ',': 'comma', '.': 'period', '/': 'slash', ';': 'semicolon', '`': 'grave', '[': 'bracketleft', ']': 'bracketright', '\\': 'backslash', "'": 'apostrophe' };
const xKey = (k) => {
  const s = String(k);
  const m = X[s.toLowerCase()];
  if (m) return m;
  if (/^f\d{1,2}$/i.test(s)) return s.toUpperCase();
  if (/^[\w]{1,40}$/.test(s)) return s;
  throw new Error(`Nomaʼlum tugma: ${s}`);
};
const XB = { left: '1', middle: '2', right: '3' };

function createLinuxInput({ execFile, clipboard }) {
  const exe = which('xdotool');
  const xd = (...args) => {
    if (process.env.XDG_SESSION_TYPE === 'wayland' && !process.env.TG_FORCE_X11) return Promise.reject(new Error('Bu Linux ish stolida (Wayland) dasturlar sichqoncha va klaviaturani boshqara olmaydi. Kirish oynasida «Xorg» seansini tanlash kerak'));
    if (!exe) return Promise.reject(new Error('Buning uchun «xdotool» oʻrnatilishi kerak (masalan: sudo apt install xdotool)'));
    return runFile(execFile, exe, args);
  };
  return {
    physical: true,
    move: (x, y) => xd('mousemove', '--sync', String(Math.round(x)), String(Math.round(y))),
    down: (b) => xd('mousedown', XB[b] || '1'),
    up: (b) => xd('mouseup', XB[b] || '1'),
    async wheel(dx, dy) {
      if (dy) await xd('click', '--repeat', String(Math.abs(dy)), '--delay', '30', dy > 0 ? '5' : '4');
      if (dx) await xd('click', '--repeat', String(Math.abs(dx)), '--delay', '30', dx > 0 ? '7' : '6');
    },
    keyDown: (k) => xd('keydown', xKey(k)),
    keyUp: (k) => xd('keyup', xKey(k)),
    async type(t) {
      if (/^[\x20-\x7e\n\t]*$/.test(t)) return xd('type', '--clearmodifiers', '--delay', '14', '--', t);
      // oʻ, gʻ va kirill: klaviaturada yo'q belgini xdotool ba'zan tushirib qoldiradi — bufer orqali qo'yamiz.
      const old = String((await clipboard.readText()) || '');
      await clipboard.writeText(t);
      await wait(60);
      await xd('key', '--clearmodifiers', 'ctrl+v');
      await wait(350);
      await clipboard.writeText(old);
      return undefined;
    },
    async foreground() {
      try {
        const id = (await xd('getactivewindow')).trim();
        const [title, cls] = await Promise.all([xd('getwindowname', id).catch(() => ''), xd('getwindowclassname', id).catch(() => '')]);
        return { app: cls.trim(), title: title.trim() };
      } catch {
        return { app: '', title: '' };
      }
    },
    stop() {},
  };
}

module.exports = { createMacInput, createLinuxInput, xKey, _internal: { JXA, MAC } };
