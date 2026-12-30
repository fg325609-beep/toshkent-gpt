'use strict';

// ============================================================
// Ekranni ko'rish va boshqarish (v1.3.0).
//
// Qoidalar:
//   * har bir vazifada bir marta, kompyuterning o'z oynasida ruxsat so'raladi —
//     ko'rish va boshqarish alohida; vazifa tugashi bilan ruxsat ham tugaydi;
//   * boshqarish paytida ekran tepasida «Toʻxtatish» tugmasi turadi (Ctrl+Alt+X ham);
//   * foydalanuvchi sichqonchani o'zi qimirlatsa — kutib turamiz;
//   * parol dasturlari, bank/to'lov oynalari, terminal va "Run" oynasida
//     bosish va yozish taqiqlangan (AI adashsa ham, sahifa aldasa ham).
// Rasm faqat AI'ga yuboriladi, kompyuterda saqlanmaydi.
// ============================================================

const { execFile, spawn } = require('node:child_process');
const { createWinInput } = require('./input-win');
const { createMacInput, createLinuxInput } = require('./input-posix');

const MAX_SIDE = 1280;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- Xavfsizlik ----------------
const TERMINALS = /^(?:cmd|powershell(?:_ise)?|pwsh|windowsterminal|wt|conhost|openconsole|mintty|alacritty|wezterm(?:-gui)?|kitty|terminal|iterm2?|warp|hyper|gnome-terminal(?:-server)?|konsole|xterm|uxterm|tilix|terminator|xfce4-terminal|lxterminal|mate-terminal|foot|ptyxis|kgx)$/i;
const VAULTS = /1password|bitwarden|keepass|lastpass|dashlane|nordpass|proton ?pass|roboform|enpass|credential manager|keychain|passwords$|kwallet|seahorse/i;
const SYSTEM_UI = /^(?:regedit|mmc|gpedit|secpol|taskmgr|consent|credentialuibroker|logonui|securityhealth\w*|securityagent)$/i;
const BROWSERS = /chrome|msedge|edge|firefox|opera|yandex|brave|vivaldi|safari|chromium|browser|arc$/i;
const BANKS = /\b(?:payme|uzcard|humo ?card|apelsin|anor ?bank|kapital ?bank|ipak ?yo.?li|hamkor ?bank|tbc ?(?:bank|uz)|uzum ?bank|asaka ?bank|agro ?bank|xalq ?banki?|ipoteka ?bank|davr ?bank|turon ?bank|aloqa ?bank|infin ?bank|paynet|paypal|3-?d ?secure|verified by visa|internet[- ]?bank\w*|online[- ]?bank\w*|mobil ?bank\w*)\b|click\.uz|my\.click|интернет[- ]?банк|онлайн[- ]?банк|сбербанк|тинькофф/i;
const PAYING = /checkout|payment|billing|to[ʻ'’`]?lov|karta raqami|card number|оплат|плат[её]ж|корзин|savat(?:cha)?\b.*(?:buyurtma|xarid)|place (?:your )?order/i;
const LAUNCHERS = /^(?:searchhost|searchapp|searchui|startmenuexperiencehost|explorer|finder|dolphin|nautilus|krunner|rofi|dmenu|ulauncher|raycast|alfred|spotlight)$/i;
const SHELLISH = /^\s*(?:"?[a-z]:\\[^"]*\\)?"?(?:cmd|powershell|pwsh|wscript|cscript|mshta|rundll32|regsvr32|msiexec|reg|regedit|schtasks|bitsadmin|certutil|curl|bash|sh|sudo|su|osascript|terminal|wt|konsole|gnome-terminal|xterm)(?:\.exe)?\b/i;
const RUN_TITLES = /^(?:run|выполнить|bajarish|ishga tushirish|запуск)$/i;

const luhn = (d) => {
  let s = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    s += n;
  }
  return s % 10 === 0;
};
const hasCard = (t) => (String(t).match(/(?:\d[ -]?){16,19}/g) || []).some((m) => {
  const d = m.replace(/\D/g, '');
  return d.length >= 16 && (luhn(d) || /^(?:8600|9860|5614)/.test(d));
});

/** Amal shu oynada mumkinmi? null — mumkin, aks holda sababi (AI foydalanuvchiga aytadi). */
function guard(action, args, fg) {
  const app = String(fg?.app || '').replace(/\.exe$/i, '');
  const title = String(fg?.title || '');
  const typing = action === 'type' || action === 'key';
  const text = String(args.text || '');
  if (SYSTEM_UI.test(app)) return 'Bu tizimning xavfsizlik oynasi, uni faqat foydalanuvchining oʻzi boshqaradi';
  if (VAULTS.test(app) || VAULTS.test(title)) return 'Bu parollar oynasi, unga tegish taqiqlangan';
  if (BANKS.test(title) || BANKS.test(app)) return 'Bu bank yoki toʻlov oynasi. Bu yerda faqat foydalanuvchining oʻzi ishlaydi';
  if (BROWSERS.test(app) && PAYING.test(title)) return 'Bu toʻlov sahifasi. Toʻlovni faqat foydalanuvchining oʻzi qiladi';
  if (typing && TERMINALS.test(app)) return 'Terminal oynasiga yozish mumkin emas. Buyruq uchun run_command asbobi bor (foydalanuvchi uni koʻrib ruxsat beradi)';
  if (typing && RUN_TITLES.test(title)) return 'Bu buyruq oynasi. Buyruq uchun run_command asbobi bor';
  if (action === 'type') {
    if (hasCard(text)) return 'Karta raqamini yozish taqiqlangan, uni foydalanuvchi oʻzi kiritadi';
    if (/^\s*(?:javascript|data|file):/i.test(text)) return 'Bunday manzilni yozish mumkin emas';
    if (LAUNCHERS.test(app) && SHELLISH.test(text)) return 'Bu yerdan buyruq ishga tushirib boʻlmaydi. run_command asbobidan foydalaning';
  }
  if (action === 'key') {
    const k = text.toLowerCase().replace(/\s/g, '');
    if (/^(?:super|win|meta)\+r$|^alt\+f2$/.test(k)) return 'Buyruq oynasi oʻrniga run_command asbobi bor';
    if (/^(?:super|win|meta)\+l$|^ctrl\+alt\+(?:del|delete)$/.test(k)) return 'Bu tugmalarni faqat foydalanuvchi bosadi';
    if (/^f12$|^(?:ctrl|cmd)\+(?:shift|alt|option)\+[ijkc]$/.test(k) && BROWSERS.test(app)) return 'Brauzerning dasturchi oynasi yopiq';
  }
  return null;
}

// ---------------- Amallar ----------------
const CONTROL = new Set(['left_click', 'right_click', 'middle_click', 'double_click', 'triple_click', 'left_click_drag', 'mouse_move', 'left_mouse_down', 'left_mouse_up', 'scroll', 'type', 'key', 'hold_key']);
const VIEW = new Set(['screenshot', 'zoom', 'cursor_position', 'wait']);

function createScreen({ electron, getWindow, approver, platform = process.platform, testMode = false, onStop, audit }) {
  const { desktopCapturer, screen, systemPreferences, clipboard, BrowserWindow, globalShortcut, shell } = electron;
  const input = platform === 'win32' ? createWinInput({ spawn }) : platform === 'darwin' ? createMacInput({ execFile, clipboard }) : createLinuxInput({ execFile, clipboard });
  const sessions = new Map(); // taskId -> { view, control, display, shot, cursor }
  let pill = null;
  let active = null; // hozir boshqarayotgan vazifa

  const session = (taskId) => {
    if (!sessions.has(taskId)) sessions.set(taskId, { view: false, control: false, display: null, shot: null, cursor: null });
    return sessions.get(taskId);
  };

  // ---------- Ruxsat ----------
  async function permitScreen(taskId, need, signal) {
    const s = session(taskId);
    if (need === 'view' ? s.view || s.control : s.control) return true;
    const stopKeys = platform === 'darwin' ? 'Cmd+Alt+X' : 'Ctrl+Alt+X';
    const ans = await approver.ask(
      need === 'view'
        ? {
            title: 'ToshkentGPT ekraningizni koʻrmoqchi',
            message: 'Shu vazifa uchun ekran rasmini koʻrishga ruxsat berasizmi?',
            detail: 'Ekran rasmi javob tayyorlash uchun AI\'ga yuboriladi. Parol yoki karta raqami ochiq turgan boʻlsa, avval yopib qoʻying.\n\nRuxsat faqat shu vazifa tugaguncha amal qiladi.',
            remember: 'Kerak boʻlsa, sichqoncha va klaviaturani ham ishlatsin',
            signal,
          }
        : {
            title: 'ToshkentGPT kompyuterni boshqarmoqchi',
            message: 'Shu vazifa uchun ekranni koʻrish, sichqoncha va klaviaturani ishlatishga ruxsat berasizmi?',
            detail: `Ekran rasmlari AI'ga yuboriladi. Parol yoki karta raqami ochiq turgan boʻlsa, avval yopib qoʻying.\n\nToʻxtatish: ekran tepasidagi «Toʻxtatish» tugmasi yoki ${stopKeys}.\nParol, bank va toʻlov oynalariga tegmaydi. Ruxsat shu vazifa tugaguncha amal qiladi.`,
            signal,
          }
    );
    if (!ans.approved) return false;
    s.view = true;
    if (need === 'control' || ans.remember) s.control = true;
    return true;
  }

  function osPermission(need) {
    if (platform !== 'darwin' || testMode) return null;
    if (systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
      // Birinchi urinish macOS'ning o'z so'rovini chiqaradi, keyin kerakli sozlama ochiladi.
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture').catch(() => {});
      return 'macOS ekranni koʻrishga hali ruxsat bermagan. Ochilgan sozlamada ToshkentGPT ni yoqib, ilovani qayta ishga tushirish kerak';
    }
    if (need === 'control' && !systemPreferences.isTrustedAccessibilityClient(true)) return 'macOS boshqarishga hali ruxsat bermagan. Sozlamalar → Maxfiylik va xavfsizlik → Maxsus imkoniyatlar (Accessibility) da ToshkentGPT ni yoqish kerak';
    return null;
  }

  // ---------- Bizning oyna ishga xalal bermasin ----------
  async function stepAside() {
    const w = getWindow();
    if (!w || w.isDestroyed() || w.isMinimized() || !w.isVisible()) return false;
    w.minimize();
    await wait(platform === 'linux' ? 250 : 420);
    return true;
  }
  function comeBack() {
    const w = getWindow();
    if (!w || w.isDestroyed()) return;
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
  }

  // ---------- «Toʻxtatish» tugmasi ----------
  const PILL = { width: 330, height: 46 };
  function showPill(display) {
    const b = display.workArea;
    const bounds = { x: Math.round(b.x + (b.width - PILL.width) / 2), y: b.y + 6, ...PILL };
    if (pill && !pill.isDestroyed()) {
      pill.setBounds(bounds);
      pill.showInactive();
      return;
    }
    pill = new BrowserWindow({
      ...bounds, frame: false, transparent: platform !== 'linux', backgroundColor: platform === 'linux' ? '#17171A' : '#00000000', resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'tg-pill', javascript: false },
    });
    pill.setAlwaysOnTop(true, 'screen-saver');
    pill.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    // AI ko'radigan rasmda bu tugma chiqmasin. Windows 10 ning 2004 dan eski nashrida bunday oyna
    // rasmda qora to'rtburchak bo'lib qoladi — u yerda oddiygina ko'rinib turgani yaxshi.
    if (platform !== 'win32' || Number(require('node:os').release().split('.')[2]) >= 19041) {
      try {
        pill.setContentProtection(true);
      } catch {}
    }
    pill.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    pill.webContents.on('will-navigate', (e) => {
      e.preventDefault();
      stop('user');
    });
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden;font:600 13px system-ui,"Segoe UI",sans-serif;-webkit-user-select:none;cursor:default}div{height:${PILL.height - 6}px;margin:3px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;padding:0 6px 0 16px;border-radius:999px;background:#17171A;color:#fff;border:1px solid #3a3a40}i{width:8px;height:8px;border-radius:50%;background:#2DD4A7;margin-right:9px;display:inline-block;animation:p 1.4s infinite}@keyframes p{50%{opacity:.3}}a{color:#17171A;background:#fff;text-decoration:none;padding:7px 14px;border-radius:999px;-webkit-user-drag:none}</style><div><span><i></i>ToshkentGPT ishlayapti</span><a href="https://stop.invalid/">Toʻxtatish</a></div>`;
    pill.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html).toString('base64')}`);
    pill.once('ready-to-show', () => pill && !pill.isDestroyed() && pill.showInactive());
  }
  function hidePill() {
    if (pill && !pill.isDestroyed()) pill.destroy();
    pill = null;
  }
  /** AI bosadigan nuqta tugmamiz ustiga tushib qolsa — bir lahzaga yashiramiz. */
  async function clearSpot(p, fn) {
    const b = pill && !pill.isDestroyed() && pill.isVisible() ? pill.getBounds() : null;
    const over = b && p && p.x >= b.x - 4 && p.x <= b.x + b.width + 4 && p.y >= b.y - 4 && p.y <= b.y + b.height + 4;
    if (!over) return fn();
    pill.hide();
    await wait(80);
    try {
      return await fn();
    } finally {
      if (pill && !pill.isDestroyed()) pill.showInactive();
    }
  }

  function stop(who) {
    const id = active;
    if (!id) return;
    onStop?.(id, who);
    end(id);
  }

  function begin(taskId, s) {
    if (active === taskId) return;
    active = taskId;
    showPill(s.display);
    try {
      globalShortcut.register('CommandOrControl+Alt+X', () => stop('user'));
    } catch {}
  }

  /** Vazifa tugadi (yoki to'xtatildi): ruxsatlar bekor, tugma yo'qoladi, oynamiz qaytadi. */
  function end(taskId) {
    const s = sessions.get(taskId);
    sessions.delete(taskId);
    if (active !== taskId) return;
    active = null;
    hidePill();
    try {
      globalShortcut.unregister('CommandOrControl+Alt+X');
    } catch {}
    if (s?.control) comeBack();
    if (platform === 'win32') setTimeout(() => !active && input.stop(), 60000).unref?.();
  }

  // ---------- Rasm ----------
  async function grab(s) {
    if (!s.display) s.display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const d = screen.getAllDisplays().find((x) => x.id === s.display.id) || screen.getPrimaryDisplay();
    s.display = d;
    const full = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: full });
    const i = screen.getAllDisplays().findIndex((x) => x.id === d.id);
    const src = sources.find((x) => String(x.display_id) === String(d.id)) || sources[i] || sources[0];
    const img = src?.thumbnail;
    if (!img || img.isEmpty()) throw new Error('Ekran rasmini olib boʻlmadi (ekran qulflangan yoki ruxsat berilmagan boʻlishi mumkin)');
    return img;
  }
  const fit = (w, h) => {
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    return { width: Math.round(w * k), height: Math.round(h * k) };
  };
  function encode(img) {
    for (const q of [74, 58, 42]) {
      const b = img.toJPEG(q);
      if (b.length < 700_000 || q === 42) return { mime: 'image/jpeg', data: b.toString('base64') };
    }
    return null;
  }
  async function screenshot(s) {
    const img = await grab(s);
    const size = img.getSize();
    const out = fit(size.width, size.height);
    s.shot = { w: out.width, h: out.height };
    return { image: encode(img.resize({ ...out, quality: 'best' })), screen: s.shot };
  }
  async function zoom(s, region) {
    if (!Array.isArray(region) || region.length < 4) throw new Error('region: [x0, y0, x1, y1]');
    const img = await grab(s);
    const size = img.getSize();
    const shot = s.shot || (({ width, height }) => ({ w: width, h: height }))(fit(size.width, size.height));
    const kx = size.width / shot.w;
    const ky = size.height / shot.h;
    const x0 = Math.max(0, Math.min(region[0], region[2]) * kx);
    const y0 = Math.max(0, Math.min(region[1], region[3]) * ky);
    const rect = { x: Math.round(x0), y: Math.round(y0), width: Math.round(Math.min(size.width - x0, Math.max(8, Math.abs(region[2] - region[0]) * kx))), height: Math.round(Math.min(size.height - y0, Math.max(8, Math.abs(region[3] - region[1]) * ky))) };
    const part = img.crop(rect);
    const k = Math.min(3, MAX_SIDE / Math.max(rect.width, rect.height));
    return { image: encode(part.resize({ width: Math.round(rect.width * k), height: Math.round(rect.height * k), quality: 'best' })) };
  }

  // ---------- Koordinatalar ----------
  /** AI koordinatasi (rasm pikseli yoki 0–1000) → ekrandagi nuqta (DIP). */
  function toDip(s, args, pt) {
    const b = s.display.bounds;
    const w = args.space === 'norm' ? 1000 : s.shot?.w || MAX_SIDE;
    const h = args.space === 'norm' ? 1000 : s.shot?.h || Math.round((MAX_SIDE * b.height) / b.width);
    const x = Number(pt?.[0]);
    const y = Number(pt?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('coordinate: [x, y] kerak');
    if (x < 0 || y < 0 || x > w || y > h) throw new Error(`Nuqta ekrandan tashqarida (rasm oʻlchami ${w}x${h})`);
    return { x: Math.min(b.x + b.width - 1, b.x + (x / w) * b.width), y: Math.min(b.y + b.height - 1, b.y + (y / h) * b.height) };
  }
  const forInput = (p) => {
    if (!input.physical) return p;
    const r = { x: Math.round(p.x), y: Math.round(p.y) };
    return typeof screen.dipToScreenPoint === 'function' ? screen.dipToScreenPoint(r) : r;
  };
  async function moveTo(s, p) {
    const q = forInput(p);
    await input.move(q.x, q.y);
    s.cursor = p;
  }

  /** Foydalanuvchi sichqonchani o'zi qimirlatayotgan bo'lsa — tinchiguncha kutamiz. */
  async function yieldToUser(s, signal) {
    if (!s.cursor) return false;
    const far = (a, b) => Math.abs(a.x - b.x) > 40 || Math.abs(a.y - b.y) > 40;
    let p = screen.getCursorScreenPoint();
    if (!far(p, s.cursor)) return false;
    let still = 0;
    for (let i = 0; i < 100 && still < 6 && !signal.aborted; i++) {
      await wait(200);
      const q = screen.getCursorScreenPoint();
      still = far(q, p) || q.x !== p.x || q.y !== p.y ? 0 : still + 1;
      p = q;
    }
    s.cursor = p;
    return true;
  }

  const MODS = /^(?:ctrl|control|shift|alt|option|super|win|meta|cmd|command)$/i;
  const splitKeys = (t) => {
    const s = String(t || '').trim();
    if (!s) return [];
    if (s === '+') return ['plus'];
    return s.split('+').map((x) => x.trim() || 'plus').slice(0, 5);
  };
  async function withMods(text, fn) {
    const mods = splitKeys(text).filter((k) => MODS.test(k));
    const held = [];
    try {
      for (const m of mods) {
        held.push(m);
        await input.keyDown(m);
      }
      return await fn();
    } finally {
      for (const m of held.reverse()) await input.keyUp(m).catch(() => {});
    }
  }
  async function press(text, holdMs = 30) {
    const keys = splitKeys(text);
    if (!keys.length) throw new Error('text: tugma nomi kerak');
    const held = [];
    try {
      for (const k of keys) {
        held.push(k);
        await input.keyDown(k);
      }
      await wait(holdMs);
    } finally {
      for (const k of held.reverse()) await input.keyUp(k).catch(() => {});
    }
  }
  async function click(button, times) {
    for (let i = 0; i < times; i++) {
      await input.down(button);
      await wait(25);
      await input.up(button);
      if (i < times - 1) await wait(70);
    }
  }

  async function act(s, action, args, signal) {
    const at = args.coordinate ? toDip(s, args, args.coordinate) : null;
    const spot = at || (action.includes('click') ? screen.getCursorScreenPoint() : null);
    return clearSpot(spot, async () => {
      switch (action) {
        case 'mouse_move':
          if (!at) throw new Error('coordinate kerak');
          return moveTo(s, at);
        case 'left_click':
        case 'right_click':
        case 'middle_click':
        case 'double_click':
        case 'triple_click': {
          if (at) await moveTo(s, at);
          await wait(40);
          const button = action === 'right_click' ? 'right' : action === 'middle_click' ? 'middle' : 'left';
          return withMods(args.text, () => click(button, action === 'double_click' ? 2 : action === 'triple_click' ? 3 : 1));
        }
        case 'left_click_drag': {
          const from = args.start_coordinate ? toDip(s, args, args.start_coordinate) : screen.getCursorScreenPoint();
          if (!at) throw new Error('coordinate kerak');
          return withMods(args.text, async () => {
            await moveTo(s, from);
            await wait(60);
            await input.down('left');
            try {
              for (let i = 1; i <= 12; i++) {
                await moveTo(s, { x: from.x + ((at.x - from.x) * i) / 12, y: from.y + ((at.y - from.y) * i) / 12 });
                await wait(14);
              }
              await wait(80);
            } finally {
              await input.up('left');
            }
          });
        }
        case 'left_mouse_down':
          return input.down('left');
        case 'left_mouse_up':
          return input.up('left');
        case 'scroll': {
          if (at) await moveTo(s, at);
          const n = Math.min(20, Math.max(1, Math.round(Number(args.scroll_amount) || 3)));
          const dir = args.scroll_direction || 'down';
          return withMods(args.text, () => input.wheel(dir === 'left' ? -n : dir === 'right' ? n : 0, dir === 'up' ? -n : dir === 'down' ? n : 0));
        }
        case 'type': {
          const text = String(args.text ?? '');
          if (!text) throw new Error('text kerak');
          if (text.length > 6000) throw new Error('Matn juda uzun: 6000 belgidan boʻlib yozing yoki clipboard asbobidan foydalaning');
          for (let i = 0; i < text.length && !signal.aborted; i += 400) await input.type(text.slice(i, i + 400));
          return undefined;
        }
        case 'key': {
          const n = Math.min(100, Math.max(1, Math.round(Number(args.repeat) || 1)));
          for (let i = 0; i < n && !signal.aborted; i++) {
            await press(args.text);
            if (n > 1) await wait(35);
          }
          return undefined;
        }
        case 'hold_key':
          return press(args.text, Math.min(20, Math.max(0.05, Number(args.duration) || 1)) * 1000);
        default:
          throw new Error(`Nomaʼlum amal: ${action}`);
      }
    });
  }

  /** `computer` asbobi. */
  async function computer(args, { taskId, signal }) {
    const action = String(args.action || '');
    if (!CONTROL.has(action) && !VIEW.has(action)) throw new Error(`Nomaʼlum amal: ${action.slice(0, 40)}`);
    const control = CONTROL.has(action);
    const noPerm = osPermission(control ? 'control' : 'view');
    if (noPerm) return { ok: false, error: noPerm };
    if (!(await permitScreen(taskId, control ? 'control' : 'view', signal))) return { ok: false, denied: true, error: 'Foydalanuvchi ekranga ruxsat bermadi' };
    if (signal.aborted) return { ok: false, cancelled: true, error: 'Toʻxtatildi' };
    const s = session(taskId);
    if (action === 'cursor_position') {
      const p = screen.getCursorScreenPoint();
      const b = (s.display || screen.getPrimaryDisplay()).bounds;
      const w = s.shot?.w || MAX_SIDE;
      const h = s.shot?.h || Math.round((MAX_SIDE * b.height) / b.width);
      return { result: `X=${Math.round(((p.x - b.x) / b.width) * w)}, Y=${Math.round(((p.y - b.y) / b.height) * h)}` };
    }
    if (action === 'wait') {
      const until = Date.now() + Math.min(20, Math.max(0.2, Number(args.duration) || 1)) * 1000;
      while (Date.now() < until && !signal.aborted) await wait(100);
      return args.shot ? shotAfter(s) : { result: 'OK' };
    }
    if (!control) {
      const moved = await stepAside();
      try {
        return action === 'zoom' ? await zoom(s, args.region && args.space === 'norm' ? args.region.map((n, i) => (Number(n) * (i % 2 ? s.shot?.h || 800 : s.shot?.w || MAX_SIDE)) / 1000) : args.region) : await screenshot(s);
      } finally {
        // Faqat ko'rish so'ralgan bo'lsa oynamiz darhol qaytadi; boshqaruvda vazifa oxirida.
        if (moved && !s.control) comeBack();
      }
    }
    if (!s.display) s.display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    begin(taskId, s);
    await stepAside();
    const interrupted = await yieldToUser(s, signal);
    if (signal.aborted) return { ok: false, cancelled: true, error: 'Toʻxtatildi' };
    const fg = await input.foreground();
    const no = guard(action, args, fg);
    if (no) {
      audit?.(taskId, 'computer', 'BLOCKED', `${action} | ${fg.app}`);
      return { ok: false, blocked: true, error: no };
    }
    await act(s, action, args, signal);
    // Bosish yangi (masalan bank) oynani oldinga chiqarishi mumkin — keyingi amal yana tekshiriladi.
    if (args.shot) {
      await wait(action === 'type' || action === 'mouse_move' ? 350 : 900);
      return shotAfter(s, interrupted);
    }
    await wait(120);
    return { result: 'OK', ...(interrupted ? { note: 'The user moved the mouse; the screen may have changed.' } : {}) };
  }
  async function shotAfter(s, interrupted) {
    const r = await screenshot(s).catch(() => null);
    return { result: 'OK', ...(r || {}), ...(interrupted ? { note: 'The user moved the mouse; the screen may have changed.' } : {}) };
  }

  async function clip({ op, text }, { taskId, signal }) {
    if (op === 'write') {
      await clipboard.writeText(String(text ?? '').slice(0, 200_000));
      return { result: 'OK' };
    }
    if (!(await permitScreen(taskId, 'view', signal))) return { ok: false, denied: true, error: 'Foydalanuvchi ruxsat bermadi' };
    const t = String((await clipboard.readText()) || ''); // Electron 45: bufer amallari asinxron
    if (hasCard(t) && t.length < 60) return { ok: false, blocked: true, error: 'Buferda karta raqamiga oʻxshash maʼlumot bor, oʻqilmadi' };
    return { text: t.slice(0, 40_000), truncated: t.length > 40_000, ...(t ? {} : { note: 'The clipboard has no text.' }) };
  }

  return { computer, clipboard: clip, end, stop: () => stop('user'), endAll: () => [...sessions.keys()].forEach(end), shutdown: () => (hidePill(), input.stop()), active: () => active };
}

module.exports = { createScreen, guard, hasCard, _internal: { CONTROL, VIEW } };
