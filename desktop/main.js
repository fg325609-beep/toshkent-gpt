'use strict';

// ============================================================
// ToshkentGPT — kompyuter ilovasi (Windows, macOS, Linux).
//
// Oyna toshkentgpt.uz saytini ochadi (Chat, Code — hammasi saytdagidek
// va doim eng yangi versiyada). Ilovaning qo'shimcha kuchi — "Kompyuter"
// rejimi: AI kompyuterdagi ilovalarni ochadi, sozlamalarni o'zgartiradi,
// fayllarni tartiblaydi, dastur o'rnatadi, jadval bo'yicha ishlaydigan
// agentlar yaratadi. HAR BIR o'zgartiruvchi amal oldidan kompyuterning
// o'z oynasida "Ruxsat berasizmi?" deb so'raladi.
//
// Xavfsizlik: contextIsolation + sandbox, nodeIntegration yo'q; sayt
// faqat preload.js dagi cheklangan ko'prik (window.tgDesktop) orqali
// gapira oladi; har bir IPC so'rovi qaysi sahifadan kelgani tekshiriladi.
// ============================================================

const { app, BrowserWindow, ipcMain, shell, dialog, Menu, session, Notification, screen, net, nativeTheme, safeStorage, systemPreferences, desktopCapturer, clipboard, globalShortcut, protocol, powerMonitor, Tray, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { createToolRunner } = require('./agent/tools');
const { createApprover, tmpReviewDir } = require('./agent/approve');
const { createLocalAI } = require('./agent/localai');
const { createMemory } = require('./agent/memory');
const { isInside } = require('./agent/safety');
const { createAssistant } = require('./agent/assistant');
const { createUpdater, canSelfUpdate, needsAdmin } = require('./agent/updater');

const PROD_SITE = 'https://www.toshkentgpt.uz';
const IS_DEV = !app.isPackaged;
const IS_TEST = IS_DEV && process.env.TG_DESKTOP_TEST === '1';
const SITE = (IS_DEV && process.env.TG_DESKTOP_URL) || PROD_SITE;
const SITE_ORIGIN = new URL(SITE).origin;
const ALLOWED_ORIGINS = new Set([SITE_ORIGIN, ...(SITE === PROD_SITE ? ['https://toshkentgpt.uz'] : [])]);
const EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tg:']);
const WORKSPACE = path.join(os.homedir(), 'ToshkentGPT');
let quitting = false;
// v1.1.0: birinchi ishga tushirishdagi "Ruxsatlar va lokal AI" oynasi versiyasi.
const ONBOARD_VERSION = 2;

if (IS_DEV && process.env.TG_DESKTOP_USERDATA) app.setPath('userData', process.env.TG_DESKTOP_USERDATA);

app.setName('ToshkentGPT');
app.userAgentFallback = `${app.userAgentFallback.replace(/\s(?:Electron|toshkentgpt-desktop|ToshkentGPT)\/\S+/gi, '')} ToshkentGPT-Desktop/${app.getVersion()}`;
if (process.platform === 'win32') app.setAppUserModelId('uz.toshkentgpt.desktop');

// Faqat bitta nusxa ishlasin — ikkinchisi ochilsa, birinchisini oldinga chiqaramiz.
const GOT_LOCK = IS_TEST || app.requestSingleInstanceLock();
if (!GOT_LOCK) app.quit();

// v1.4.0: ovozli yordamchining o'z sahifalari (ilova ichidagi fayllar) — mikrofon va model shu manzilda ishlaydi.
const ASSISTANT_ORIGIN = 'tgapp://yordamchi';
protocol.registerSchemesAsPrivileged([{ scheme: 'tgapp', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// Kompyuter yonganda o'zi ishga tushgan bo'lsa — katta oyna ochilmaydi, faqat yordamchi.
const QUIET_START = process.argv.includes('--yordamchi');

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** v1.4.0: ovoz bilan aytilgan katta ishlarni bajaradigan yashirin oyna (Kod bo'limi agenti). @type {BrowserWindow | null} */
let workerWindow = null;
const workerTasks = new Set(); // shu oynada ketayotgan vazifalar — asosiy oyna yopilsa ham to'xtamaydi
const pageOf = (wc) => (mainWindow && !mainWindow.isDestroyed() && wc === mainWindow.webContents ? 'main' : workerWindow && !workerWindow.isDestroyed() && wc === workerWindow.webContents ? 'worker' : '');

// ---------------- Sozlamalar ----------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settingsCache = null;
function getSettings() {
  if (!settingsCache) {
    try {
      settingsCache = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    } catch {
      settingsCache = {};
    }
  }
  return { autoApproveRead: false, ...settingsCache };
}
function saveSettings(patch) {
  settingsCache = { ...getSettings(), ...patch };
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settingsCache, null, 2));
  } catch {}
  return getSettings();
}

// ---------------- Asboblar va ruxsat ----------------
// Test rejimida (faqat yig'ilmagan ilova) tashqi oyna/brauzer ochilmaydi — faqat jurnalga yoziladi.
function testRecord(entry) {
  if (!IS_TEST || !process.env.TG_DESKTOP_TEST_LOG) return;
  try {
    fs.appendFileSync(process.env.TG_DESKTOP_TEST_LOG, `${JSON.stringify(entry)}\n`);
  } catch {}
}
const osShell = IS_TEST
  ? {
      openExternal: async (url) => testRecord({ openExternal: url }),
      openPath: async (p) => (testRecord({ openPath: p }), ''),
      showItemInFolder: (p) => testRecord({ showItemInFolder: p }),
    }
  : shell;
const approver = createApprover({ dialog, shell: osShell, getWindow: () => mainWindow, isTest: IS_TEST, reviewDir: tmpReviewDir(WORKSPACE), onAsk: () => assistant?.onPermission() });

// v1.1.0: kompyuterdagi shifrlangan xotira va lokal AI (kod va rasm).
let memoryStore = null;
function getMemory() {
  if (!memoryStore) memoryStore = createMemory({ file: path.join(app.getPath('userData'), 'xotira.bin'), safeStorage });
  return memoryStore;
}
function sendToWindow(channel, data) {
  for (const w of [mainWindow, workerWindow]) {
    try {
      if (w && !w.isDestroyed()) w.webContents.send(channel, data);
    } catch {}
  }
}
let localAI = null;
function getLocalAI() {
  if (!localAI) {
    let test = null;
    if (IS_TEST && process.env.TG_DESKTOP_LOCALAI_TEST) {
      try {
        test = JSON.parse(fs.readFileSync(process.env.TG_DESKTOP_LOCALAI_TEST, 'utf8'));
      } catch {}
    }
    localAI = createLocalAI({ dataDir: app.getPath('userData'), emit: (evt) => sendToWindow('tg:localai:event', evt), test });
  }
  return localAI;
}
let runner = null;
function getRunner() {
  if (!runner) {
    runner = createToolRunner({
      app,
      shell: osShell,
      screen,
      Notification,
      approver,
      getSettings,
      workspace: WORKSPACE,
      testMode: IS_TEST,
      protectedDirs: [app.getPath('userData')],
      memory: getMemory(),
      // v1.3.0: ekranni ko'rish va boshqarish, ekran ustidagi effektlar.
      electron: { desktopCapturer, screen, systemPreferences, clipboard, BrowserWindow, globalShortcut, session, shell: osShell },
      getWindow: () => mainWindow,
      onStopped: (taskId) => sendToWindow('tg:stopped', { taskId }),
      // AI kompyuterda biror amal bajarayotganda — vazifalar panelida/Dock'da harakatlanuvchi belgi.
      onActivity: (busy) => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(busy ? 2 : -1);
        } catch {}
      },
    });
  }
  return runner;
}

// IPC so'rovi faqat asosiy (yoki ishchi) oynaning yuqori sahifasidan (toshkentgpt.uz) kelishi mumkin.
function trusted(event) {
  try {
    if (!pageOf(event.sender)) return false;
    const frame = event.senderFrame;
    if (!frame || frame.parent) return false;
    return ALLOWED_ORIGINS.has(new URL(frame.url).origin);
  } catch {
    return false;
  }
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!trusted(event)) return { ok: false, error: 'Ruxsat etilmagan manba' };
    try {
      return await fn(...args);
    } catch (err) {
      return { ok: false, error: String(err?.message || err).slice(0, 500) };
    }
  });
}

function shellName() {
  return process.platform === 'win32' ? 'PowerShell' : process.platform === 'darwin' ? 'zsh' : 'bash';
}

handle('tg:info', async () => {
  let osName = process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux';
  if (process.platform === 'linux') {
    try {
      osName = fs.readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="?([^"\n]+)"?/m)?.[1] || osName;
    } catch {}
  }
  if (process.platform === 'win32' && Number(os.release().split('.')[2]) >= 22000) osName = 'Windows 11';
  else if (process.platform === 'win32') osName = 'Windows 10';
  return {
    ok: true,
    version: app.getVersion(),
    platform: process.platform,
    osName,
    release: os.release(),
    arch: os.arch(),
    user: (() => {
      try {
        return os.userInfo().username;
      } catch {
        return '';
      }
    })(),
    home: os.homedir(),
    workspace: WORKSPACE,
    shell: shellName(),
    locale: app.getLocale(),
    autoApproveRead: getSettings().autoApproveRead,
    // v1.1.0: lokal AI, xotira va ruxsatlar oynasi bor.
    features: ['localai', 'memory', 'onboarding', 'analyze', 'screen', 'effects', 'assistant'],
  };
});

ipcMain.handle('tg:tool', async (event, req) => {
  if (!trusted(event)) return { ok: false, error: 'Ruxsat etilmagan manba' };
  const { taskId, name, args } = req && typeof req === 'object' ? req : {};
  if (pageOf(event.sender) === 'worker') workerTasks.add(String(taskId || ''));
  try {
    return await getRunner().run({ taskId, name: String(name || ''), args });
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 500) };
  }
});

handle('tg:cancel', async (taskId) => ({ ok: getRunner().cancel(String(taskId || '')) }));

handle('tg:agents', async (op, id) => {
  const map = { list: 'list_agents', run: 'run_agent', remove: 'remove_agent' };
  if (!map[op]) return { ok: false, error: 'Nomaʼlum amal' };
  return getRunner().run({ taskId: 'ui', name: map[op], args: { id } });
});

handle('tg:settings:get', async () => ({ ok: true, ...getSettings() }));

handle('tg:settings:set', async (patch) => {
  const next = {};
  if (patch && typeof patch.autoApproveRead === 'boolean') {
    if (patch.autoApproveRead && !getSettings().autoApproveRead) {
      const ans = await approver.ask({
        title: 'Sozlamani oʻzgartirish',
        message: 'Fayllarni oʻqishga har safar ruxsat soʻramaslikka rozimisiz?',
        detail: 'ToshkentGPT AI uy papkangizdagi matnli fayllarni (hujjatlar, kod, eslatmalar) soʻramasdan oʻqiy oladi. Parollar, kalitlar va brauzer maʼlumotlari baribir yopiq qoladi. Oʻzgartirish va oʻchirish amallari doim soʻraladi.',
      });
      if (!ans.approved) return { ok: false, denied: true, ...getSettings() };
    }
    next.autoApproveRead = patch.autoApproveRead;
  }
  return { ok: true, ...saveSettings(next) };
});

handle('tg:open', async (what) => {
  getRunner().ensureWorkspace();
  if (what === 'workspace') return { ok: !(await osShell.openPath(WORKSPACE)) };
  if (what === 'log') {
    const f = getRunner().auditFile;
    if (!fs.existsSync(f)) fs.writeFileSync(f, '');
    return { ok: !(await osShell.openPath(f)) };
  }
  return { ok: false, error: 'Nomaʼlum' };
});

// ---------------- v1.1.0: Lokal AI ----------------
const chatAborts = new Map(); // reqId -> AbortController
const validReq = (id) => /^[A-Za-z0-9_-]{6,64}$/.test(String(id || ''));

handle('tg:localai:status', async () => getLocalAI().status());

handle('tg:localai:install', async (component, opts) => {
  // Bitta qism ('text' | 'image') yoki ketma-ket bir nechtasi (['text', 'image']) — sahifa yopilsa ham davom etadi.
  const list = (Array.isArray(component) ? component : [component]).map(String).filter((c, i, a) => (c === 'text' || c === 'image') && a.indexOf(c) === i);
  if (!list.length) return { ok: false, error: 'Nomaʼlum qism' };
  let r = null;
  for (const c of list) {
    r = await getLocalAI().install(c, { model: c === 'text' && opts && typeof opts.model === 'string' ? opts.model : undefined });
    if (!r?.ok) break;
  }
  if (r?.ok && Notification.isSupported() && !IS_TEST && mainWindow && !mainWindow.isFocused()) {
    new Notification({ title: 'ToshkentGPT', body: list.length > 1 ? 'Kod va rasm AI kompyuteringizga oʻrnatildi.' : list[0] === 'image' ? 'Rasm AI kompyuteringizga oʻrnatildi.' : 'Kod AI kompyuteringizga oʻrnatildi.' }).show();
  }
  return r;
});

handle('tg:localai:cancel', async () => ({ ok: getLocalAI().cancelInstall() }));

handle('tg:localai:remove', async (component) => getLocalAI().remove(String(component || '')));

handle('tg:localai:chat', async (req) => {
  const r = req && typeof req === 'object' ? req : {};
  if (!validReq(r.reqId)) return { ok: false, error: 'Notoʻgʻri soʻrov' };
  const messages = Array.isArray(r.messages) ? r.messages.slice(-24).map((m) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content || '').slice(0, 200000) })) : [];
  if (!messages.length) return { ok: false, error: 'Xabar yoʻq' };
  const ctrl = new AbortController();
  chatAborts.set(r.reqId, ctrl);
  try {
    const out = await getLocalAI().chat({
      system: String(r.system || '').slice(0, 60000),
      messages,
      maxTokens: r.maxTokens,
      temperature: typeof r.temperature === 'number' ? r.temperature : 0.6,
      signal: ctrl.signal,
      onDelta: (text) => sendToWindow('tg:localai:delta', { reqId: r.reqId, text }),
    });
    return { ok: true, ...out };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 500), aborted: ctrl.signal.aborted };
  } finally {
    chatAborts.delete(r.reqId);
  }
});

handle('tg:localai:chat-cancel', async (reqId) => {
  if (reqId === '*') {
    for (const c of chatAborts.values()) c.abort();
    return { ok: true };
  }
  const c = chatAborts.get(String(reqId || ''));
  if (c) c.abort();
  return { ok: Boolean(c) };
});

handle('tg:localai:image', async (req) => {
  const r = req && typeof req === 'object' ? req : {};
  if (!validReq(r.reqId)) return { ok: false, error: 'Notoʻgʻri soʻrov' };
  const ctrl = new AbortController();
  chatAborts.set(r.reqId, ctrl);
  try {
    const out = await getLocalAI().image({
      prompt: String(r.prompt || ''),
      width: r.width,
      height: r.height,
      steps: r.steps,
      signal: ctrl.signal,
      onProgress: (percent) => sendToWindow('tg:localai:image-progress', { reqId: r.reqId, percent }),
    });
    return { ok: true, ...out };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 500), aborted: ctrl.signal.aborted };
  } finally {
    chatAborts.delete(r.reqId);
  }
});

// ---------------- v1.1.0: Xotira (shifrlangan) ----------------
handle('tg:memory:list', async (opts) => ({ ok: true, items: getMemory().list({ includeDeleted: Boolean(opts?.includeDeleted) }), sync: getMemory().getSync(), encrypted: getMemory().encrypted(), syncedAt: getMemory().syncedAt() }));
handle('tg:memory:add', async (item) => ({ ok: true, item: getMemory().add({ text: item?.text, kind: item?.kind }) }));
handle('tg:memory:remove', async (id) => ({ ok: getMemory().remove(String(id || '')) }));
handle('tg:memory:clear', async () => {
  const ans = await approver.ask({ title: 'Xotirani tozalash', message: 'AI eslab qolgan hamma narsani oʻchirasizmi?', detail: 'Kompyuterdagi xotira tozalanadi. Akkaunt bilan sinxronlash yoqilgan boʻlsa — u yerdan ham oʻchadi.', danger: true });
  if (!ans.approved) return { ok: false, denied: true };
  return { ok: getMemory().clear() };
});
handle('tg:memory:apply', async (remote) => ({ ok: true, items: getMemory().apply(Array.isArray(remote) ? remote.slice(0, 700) : []) }));
handle('tg:memory:relevant', async (query) => ({ ok: true, items: getMemory().relevant(String(query || '').slice(0, 2000), { limit: 8, maxChars: 1500 }) }));
handle('tg:memory:sync', async (on) => ({ ok: true, sync: getMemory().setSync(Boolean(on)) }));

// ---------------- v1.1.0: Birinchi ishga tushirish — ruxsatlar ----------------
function folderSuggestions() {
  const home = os.homedir();
  // Tizim aytgan papka; Linux'da xdg sozlanmagan bo'lsa u uy papkasining o'zini qaytaradi —
  // unda odatiy nom (~/Documents va h.k.) mavjud bo'lsa, o'shani taklif qilamiz.
  const get = (name, fallback) => {
    let p = null;
    try {
      p = app.getPath(name);
    } catch {}
    if (p && path.resolve(p) !== path.resolve(home)) return p;
    const alt = path.join(home, fallback);
    return fs.existsSync(alt) ? alt : null;
  };
  const list = [
    { id: 'workspace', label: 'ToshkentGPT papkasi', path: WORKSPACE, required: true },
    { id: 'documents', label: 'Hujjatlar', path: get('documents', 'Documents') },
    { id: 'desktop', label: 'Ish stoli', path: get('desktop', 'Desktop') },
    { id: 'downloads', label: 'Yuklamalar', path: get('downloads', 'Downloads') },
    { id: 'pictures', label: 'Rasmlar', path: get('pictures', 'Pictures') },
  ].filter((f) => f.path && (f.id === 'workspace' || path.resolve(f.path) !== path.resolve(home)));
  const allowed = getSettings().allowedRoots;
  return list.map((f) => ({ ...f, exists: f.id === 'workspace' || fs.existsSync(f.path), allowed: f.id === 'workspace' || (Array.isArray(allowed) ? allowed.some((r) => isInside(f.path, r)) : null) }));
}

const SYSTEM_DIRS = process.platform === 'win32'
  ? [process.env.SystemRoot || 'C:\\Windows', process.env.ProgramFiles || 'C:\\Program Files', process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', process.env.ProgramData || 'C:\\ProgramData']
  : ['/System', '/Library', '/usr', '/bin', '/sbin', '/etc', '/var', '/private', '/opt', '/boot', '/dev', '/proc', '/sys', '/root'];

/** Foydalanuvchi tanlagan papka: uy papkasi ichida yoki tashqi disk; tizim papkalari va ilova sozlamalari — yo'q. */
function folderAllowed(p) {
  if (typeof p !== 'string' || !p || p.length > 500 || !path.isAbsolute(p)) return false;
  const r = path.resolve(p);
  if (isInside(r, app.getPath('userData'))) return false;
  if (SYSTEM_DIRS.some((d) => d && isInside(r, d))) return false;
  if (path.parse(r).root === r) return false; // butun disk — yo'q
  if (isInside(r, os.homedir())) return r !== os.homedir();
  if (process.platform === 'win32') return true; // D:\Ishlar kabi
  return /^\/(Volumes|media|mnt|run\/media)\//.test(r);
}

handle('tg:onboarding:status', async () => {
  let mic = 'granted';
  try {
    if (process.platform === 'darwin' || process.platform === 'win32') mic = systemPreferences.getMediaAccessStatus('microphone');
  } catch {}
  return {
    ok: true,
    onboarded: getSettings().onboarded === ONBOARD_VERSION,
    platform: process.platform,
    folders: folderSuggestions(),
    allowedRoots: Array.isArray(getSettings().allowedRoots) ? getSettings().allowedRoots : null,
    notifications: Notification.isSupported(),
    mic,
    memory: { sync: getMemory().getSync(), encrypted: getMemory().encrypted(), count: getMemory().list().length },
  };
});

handle('tg:onboarding:folders', async (paths) => {
  const list = Array.isArray(paths) ? paths.slice(0, 20).map(String) : [];
  const results = [];
  const roots = [];
  for (const p of list) {
    if (!folderAllowed(p)) {
      results.push({ path: p, ok: false, error: 'Bu papkaga ruxsat berib boʻlmaydi' });
      continue;
    }
    try {
      fs.mkdirSync(p, { recursive: false });
    } catch {}
    try {
      // macOS shu yerda o'zining "ruxsat berasizmi?" oynasini ko'rsatadi (Hujjatlar, Ish stoli, Yuklamalar).
      fs.readdirSync(p);
      roots.push(path.resolve(p));
      results.push({ path: p, ok: true });
    } catch (err) {
      results.push({ path: p, ok: false, error: err?.code === 'EPERM' || err?.code === 'EACCES' ? 'Tizim ruxsat bermadi' : 'Papka topilmadi' });
    }
  }
  saveSettings({ allowedRoots: [...new Set(roots)] });
  return { ok: true, results, allowedRoots: getSettings().allowedRoots };
});

handle('tg:onboarding:pick-folder', async () => {
  const r = await dialog.showOpenDialog(mainWindow, { title: 'AI ishlashi mumkin boʻlgan papkani tanlang', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths?.[0]) return { ok: false, canceled: true };
  const p = r.filePaths[0];
  if (!folderAllowed(p)) return { ok: false, error: 'Bu papkani tanlab boʻlmaydi (tizim papkasi yoki butun disk)' };
  return { ok: true, path: p };
});

handle('tg:onboarding:notify-test', async () => {
  if (!Notification.isSupported()) return { ok: false };
  new Notification({ title: 'ToshkentGPT', body: 'Bildirishnomalar ishlayapti — AI ishni tugatganda shu yerda xabar beraman.' }).show();
  return { ok: true };
});

handle('tg:onboarding:mic', async () => {
  try {
    if (process.platform === 'darwin') {
      const granted = IS_TEST ? true : await systemPreferences.askForMediaAccess('microphone');
      return { ok: true, status: granted ? 'granted' : 'denied' };
    }
    if (process.platform === 'win32') return { ok: true, status: systemPreferences.getMediaAccessStatus('microphone') };
  } catch {}
  return { ok: true, status: 'granted' };
});

handle('tg:onboarding:open-privacy', async (what) => {
  const pages = {
    win32: { mic: 'ms-settings:privacy-microphone', files: 'ms-settings:privacy-broadfilesystemaccess', notifications: 'ms-settings:notifications' },
    darwin: { mic: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone', files: 'x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders', notifications: 'x-apple.systempreferences:com.apple.preference.notifications' },
  };
  const url = pages[process.platform]?.[what];
  if (!url) return { ok: false };
  await osShell.openExternal(url);
  return { ok: true };
});

handle('tg:onboarding:complete', async (opts) => {
  saveSettings({ onboarded: ONBOARD_VERSION });
  if (!opts?.stay) setTimeout(() => mainWindow?.loadURL(SITE), 50);
  return { ok: true };
});

// Kirish oqimi uchun: faqat shu saytning o'z sahifasini tizim brauzerida ochish mumkin.
handle('tg:open-external', async (url) => {
  const u = new URL(String(url || ''));
  if (!ALLOWED_ORIGINS.has(u.origin)) return { ok: false, error: 'Faqat ToshkentGPT sahifalari' };
  await osShell.openExternal(u.toString());
  return { ok: true };
});

// ---------------- v1.4.0: Ovozli yordamchi ----------------
/** @type {ReturnType<typeof createAssistant> | null} */
let assistant = null;
let tray = null;

function showMain(pathname = '') {
  if (!mainWindow) createWindow(pathname);
  else {
    if (pathname) mainWindow.loadURL(`${SITE}${pathname}`);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function createWorker() {
  workerWindow = new BrowserWindow({
    width: 980, height: 720, minWidth: 380, minHeight: 480, show: false, title: 'ToshkentGPT yordamchi', autoHideMenuBar: true, icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0A0A0B' : '#F6F5F2',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  const w = workerWindow;
  const guard = (event, url) => {
    try {
      if (ALLOWED_ORIGINS.has(new URL(url).origin)) return;
    } catch {}
    event.preventDefault();
    openExternalSafe(url);
  };
  w.webContents.on('will-navigate', guard);
  w.webContents.on('will-redirect', (event, url, isInPlace, isMainFrame) => isMainFrame && guard(event, url));
  w.webContents.setWindowOpenHandler(({ url }) => (openExternalSafe(url), { action: 'deny' }));
  // Yopish tugmasi — faqat yashiradi: ish davom etadi.
  w.on('close', (e) => {
    if (quitting || !assistant?.isBusy()) return;
    e.preventDefault();
    w.hide();
  });
  w.on('closed', () => {
    for (const id of workerTasks) runner?.cancel(id);
    workerTasks.clear();
    workerWindow = null;
  });
  w.loadURL(`${SITE}/desktop/yordamchi`);
  return w;
}

function updateTray(s) {
  if (!s.cfg.on) {
    tray?.destroy();
    tray = null;
    return;
  }
  const ready = updater?.status().state === 'ready' ? updater.status().version : '';
  const key = [s.cfg.name, s.quietUntil > 0, s.focus?.left || 0, ready].join('|');
  if (tray && tray.tgKey === key) return;
  try {
    if (!tray) {
      const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: process.platform === 'darwin' ? 18 : 24, height: process.platform === 'darwin' ? 18 : 24 });
      tray = new Tray(img);
      tray.on('click', () => showMain());
    }
    tray.tgKey = key;
    tray.setToolTip(`ToshkentGPT: «${s.cfg.name}» deb chaqiring`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `${s.cfg.name}: gapirish`, click: () => assistant.wake() },
        { label: 'Eslatmalar', click: () => assistant.openPanel('list') },
        { label: 'Yordamchini sozlash', click: () => assistant.openPanel('set') },
        s.focus ? { label: `Fokusni tugatish (${s.focus.left} daqiqa qoldi)`, click: () => assistant.endFocus() } : { label: 'Bir soat fokus: xalaqit qilmasin', click: () => assistant.startFocus(60) },
        s.quietUntil ? { label: 'Jim rejimni tugatish', click: () => assistant.toggleQuiet(0) } : { label: 'Bir soat jim tursin', click: () => assistant.toggleQuiet(60) },
        { type: 'separator' },
        { label: 'ToshkentGPT oynasi', click: () => showMain() },
        ...(ready ? [{ label: `Yangi versiyani oʻrnatish (${ready})`, click: () => updater.install({ hidden: !mainVisible() }) }] : []),
        { label: 'Butunlay chiqish', click: () => app.quit() },
      ])
    );
  } catch {}
}

function setupAssistant() {
  assistant = createAssistant({
    app, BrowserWindow, screen, session, net, ipcMain, globalShortcut, powerMonitor, desktopCapturer, shell: osShell, dataDir: app.getPath('userData'), site: SITE,
    systemPreferences, icon: path.join(__dirname, 'assets', 'icon.png'), resourcesPath: app.isPackaged ? process.resourcesPath : path.join(__dirname, '.model-dev'), isTest: IS_TEST, testRecord,
    clipboard, callsFile: IS_DEV ? process.env.TG_DESKTOP_CALLS_DB : undefined,
    openMain: (p) => showMain(p),
    createWorker,
    showWorker: (w) => {
      w.show();
      w.focus();
    },
    notify: (title, body) => Notification.isSupported() && new Notification({ title, body }).show(),
    onState: updateTray,
    log: (line) => {
      try {
        const f = path.join(app.getPath('userData'), 'yordamchi.log');
        if (fs.existsSync(f) && fs.statSync(f).size > 300000) fs.rmSync(f);
        fs.appendFileSync(f, `${new Date().toISOString()} ${line}\n`);
      } catch {}
    },
  });
  protocol.handle('tgapp', (req) => assistant.serve(req));
}

handle('tg:assistant:status', async () => {
  const s = assistant.snapshot();
  return { ok: true, on: s.cfg.on, name: s.cfg.name, ready: s.ready, micError: s.micError };
});
handle('tg:assistant:open', async (tab) => {
  assistant.openPanel(['start', 'add', 'list', 'set'].includes(tab) ? tab : '');
  return { ok: true };
});
ipcMain.on('tg:assistant:report', (event, r) => {
  if (pageOf(event.sender) === 'worker' && trusted(event) && r && typeof r === 'object') assistant?.onWorkerReport(r);
});

// ---------------- Oyna ----------------
function windowBounds() {
  const saved = getSettings().bounds;
  const base = { width: 1280, height: 840 };
  if (!saved || typeof saved.width !== 'number') return base;
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return saved.x >= a.x - 50 && saved.y >= a.y - 50 && saved.x < a.x + a.width - 100 && saved.y < a.y + a.height - 100;
  });
  return visible ? { x: saved.x, y: saved.y, width: Math.max(420, saved.width), height: Math.max(560, saved.height) } : { width: saved.width, height: saved.height };
}

function openExternalSafe(url) {
  try {
    const u = new URL(url);
    if (EXTERNAL_PROTOCOLS.has(u.protocol)) osShell.openExternal(u.toString());
  } catch {}
}

function guardNavigation(event, url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    event.preventDefault();
    return;
  }
  if (u.protocol === 'file:' && url.includes(path.join(__dirname, 'offline.html').replace(/\\/g, '/'))) return;
  if (ALLOWED_ORIGINS.has(u.origin)) return;
  event.preventDefault();
  // Google ichki oynada kirishga ruxsat bermaydi — tizim brauzeri orqali kiramiz.
  if (/(^|\.)accounts\.google\.com$/.test(u.hostname) || /\/api\/auth\/signin\/google/.test(u.pathname)) {
    mainWindow?.loadURL(`${SITE}/desktop/kirish`);
    return;
  }
  openExternalSafe(url);
}

function setupSession() {
  const ses = session.defaultSession;
  const originOf = (u) => {
    try {
      return new URL(u).origin;
    } catch {
      return '';
    }
  };
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const origin = originOf(details?.requestingUrl || wc.getURL());
    if (permission === 'pointerLock' || permission === 'fullscreen') return callback(true);
    // Yordamchining o'z sahifasi: faqat mikrofon va karnay tanlash.
    if (String(wc?.getURL?.() || '').startsWith(`${ASSISTANT_ORIGIN}/`)) return callback(permission === 'speaker-selection' || (permission === 'media' && (details?.mediaTypes || []).every((t) => t === 'audio')));
    if (!ALLOWED_ORIGINS.has(origin)) return callback(false);
    if (permission === 'media') {
      const types = details?.mediaTypes || [];
      return callback(types.length > 0 && types.every((t) => t === 'audio'));
    }
    callback(['notifications', 'clipboard-sanitized-write', 'speaker-selection'].includes(permission));
  });
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin) => {
    if (permission === 'pointerLock' || permission === 'fullscreen') return true;
    if (String(requestingOrigin || '').startsWith(ASSISTANT_ORIGIN)) return permission === 'media' || permission === 'speaker-selection';
    if (!ALLOWED_ORIGINS.has(requestingOrigin)) return false;
    return ['notifications', 'clipboard-sanitized-write', 'media', 'speaker-selection'].includes(permission);
  });
  ses.on('will-download', (event, item) => {
    const dir = path.join(app.getPath('downloads'), 'ToshkentGPT');
    fs.mkdirSync(dir, { recursive: true });
    const ext = path.extname(item.getFilename());
    const base = path.basename(item.getFilename(), ext).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-') || 'fayl';
    let target = path.join(dir, `${base}${ext}`);
    for (let i = 2; fs.existsSync(target); i++) target = path.join(dir, `${base} (${i})${ext}`);
    item.setSavePath(target);
    item.once('done', (e, state) => {
      if (state !== 'completed') return;
      if (Notification.isSupported()) {
        const n = new Notification({ title: 'Yuklab olindi', body: `${path.basename(target)} — Yuklamalar/ToshkentGPT papkasida. Koʻrish uchun bosing.` });
        n.on('click', () => shell.showItemInFolder(target));
        n.show();
      }
    });
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const go = (p) => () => mainWindow?.loadURL(`${SITE}${p}`);
  const template = [
    ...(isMac
      ? [
          {
            label: 'ToshkentGPT',
            submenu: [{ role: 'about', label: 'ToshkentGPT haqida' }, { type: 'separator' }, { role: 'hide', label: 'Yashirish' }, { role: 'hideOthers', label: 'Boshqalarini yashirish' }, { role: 'unhide', label: 'Hammasini koʻrsatish' }, { type: 'separator' }, { role: 'quit', label: 'Chiqish' }],
          },
        ]
      : []),
    {
      label: 'Tahrirlash',
      submenu: [
        { role: 'undo', label: 'Bekor qilish' },
        { role: 'redo', label: 'Qaytarish' },
        { type: 'separator' },
        { role: 'cut', label: 'Kesish' },
        { role: 'copy', label: 'Nusxa olish' },
        { role: 'paste', label: 'Qoʻyish' },
        { role: 'selectAll', label: 'Hammasini tanlash' },
      ],
    },
    {
      label: 'Koʻrinish',
      submenu: [
        { label: 'Chat', accelerator: 'CmdOrCtrl+1', click: go('/') },
        { label: 'Code', accelerator: 'CmdOrCtrl+2', click: go('/code') },
        { label: 'Ovozli yordamchi', click: () => assistant?.openPanel('start') },
        { label: 'Ruxsatlar va lokal AI', accelerator: 'CmdOrCtrl+,', click: go('/desktop/sozlash?qayta=1') },
        { type: 'separator' },
        { label: 'Yangilash', accelerator: 'CmdOrCtrl+R', click: () => refresh() },
        { role: 'resetZoom', label: 'Asl oʻlcham' },
        { role: 'zoomIn', label: 'Kattalashtirish' },
        { role: 'zoomOut', label: 'Kichiklashtirish' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Toʻliq ekran' },
        ...(IS_DEV ? [{ role: 'toggleDevTools' }] : []),
      ],
    },
    {
      label: 'Papkalar',
      submenu: [
        { label: 'ToshkentGPT papkasini ochish', click: () => (getRunner().ensureWorkspace(), shell.openPath(WORKSPACE)) },
        { label: 'Amallar jurnali', click: () => shell.openPath(getRunner().auditFile) },
        { label: 'Yuklab olinganlar', click: () => shell.openPath(path.join(app.getPath('downloads'), 'ToshkentGPT')) },
      ],
    },
    { role: 'windowMenu', label: 'Oyna' },
    {
      label: 'Yordam',
      submenu: [
        { label: 'Yordam markazi', click: () => openExternalSafe(`${SITE}/yordam`) },
        { label: 'Yangi versiyani tekshirish', click: () => checkForUpdate(true) },
        { type: 'separator' },
        { label: `Versiya ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(pathname = '') {
  const bounds = windowBounds();
  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 380,
    minHeight: 560,
    show: false,
    title: 'ToshkentGPT',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0A0A0B' : '#F6F5F2',
    autoHideMenuBar: process.platform !== 'darwin',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      // v1.3.0: AI ekranda ishlayotganda bu oyna yig'ilib turadi — ish to'xtab qolmasin.
      backgroundThrottling: false,
    },
  });
  if (getSettings().maximized) mainWindow.maximize();

  const wc = mainWindow.webContents;
  wc.on('will-navigate', guardNavigation);
  wc.on('will-redirect', (event, url, isInPlace, isMainFrame) => {
    if (isMainFrame) guardNavigation(event, url);
  });
  // v1.6.0: brauzerdagidek F5 — sahifa ham, ilovaning yangi versiyasi ham tekshiriladi.
  wc.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F5' && !input.isAutoRepeat && !input.alt && !input.meta) {
      event.preventDefault();
      refresh();
    }
  });
  wc.setWindowOpenHandler(({ url }) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return { action: 'deny' };
    }
    if (/(^|\.)accounts\.google\.com$/.test(u.hostname)) {
      mainWindow?.loadURL(`${SITE}/desktop/kirish`);
      return { action: 'deny' };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });
  // v1.2.0: sahifa almashsa yoki yangilansa — kutib turgan amal (va uning ruxsat oynasi) bekor qilinadi,
  // aks holda egasiz qolgan ruxsat oynasi ekranda turib qolardi.
  wc.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) runner?.cancelAll((id) => workerTasks.has(id));
  });
  wc.on('did-fail-load', (event, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || String(url).startsWith('file:')) return;
    mainWindow?.loadFile(path.join(__dirname, 'offline.html'), { query: { u: url && url.startsWith(SITE_ORIGIN) ? url : SITE } });
  });
  wc.on('render-process-gone', () => setTimeout(() => mainWindow && !mainWindow.isDestroyed() && mainWindow.reload(), 800));

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  updater?.windowOpened();
  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const maximized = mainWindow.isMaximized();
    saveSettings({ maximized, ...(maximized || mainWindow.isMinimized() ? {} : { bounds: mainWindow.getBounds() }) });
  };
  mainWindow.on('close', saveBounds);
  mainWindow.on('closed', () => {
    mainWindow = null;
    // Asosiy oyna yopilsa — ekran ustidagi effekt va «Toʻxtatish» tugmasi ham yopiladi (ilova yashirin qolib ketmasin).
    try {
      runner?.cancelAll((id) => workerTasks.has(id));
      if (!assistant?.isBusy()) runner?.shutdown();
    } catch {}
    // Yordamchi yoqilgan bo'lsa ilova yashirin ishlab turadi; aks holda oyna bilan birga yopiladi.
    if (process.platform !== 'darwin' && !assistant?.isOn()) app.quit();
    else updater?.windowClosed();
  });

  // v1.1.0: birinchi ishga tushirishda — ruxsatlar va lokal AI oynasi (ketma-ket qadamlar).
  mainWindow.loadURL(getSettings().onboarded === ONBOARD_VERSION ? `${SITE}${pathname}` : `${SITE}/desktop/sozlash`);
}

// ---------------- Yangilanish ----------------
function newer(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}

/** v1.6.0: ilovaning o'zini yangilash (agent/updater.js). */
let updater = null;
const mainVisible = () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized());
function setupUpdater() {
  const supported = !IS_TEST && canSelfUpdate({ platform: process.platform, isPackaged: app.isPackaged, appImage: process.env.APPIMAGE });
  let autoUpdater = null;
  if (supported) {
    try {
      ({ autoUpdater } = require('electron-updater'));
    } catch {}
  }
  updater = createUpdater({
    autoUpdater,
    supported: Boolean(autoUpdater),
    version: app.getVersion(),
    platform: process.platform,
    quietStart: QUIET_START,
    needsAdmin: needsAdmin({ platform: process.platform, execPath: process.execPath, env: process.env }),
    load: () => getSettings().yangilanish || {},
    save: (patch) => saveSettings({ yangilanish: { ...(getSettings().yangilanish || {}), ...patch } }),
    isVisible: mainVisible,
    isBusy: () => workerTasks.size > 0 || Boolean(runner?.isBusy?.()) || Boolean(localAI?.isBusy?.()) || Boolean(assistant?.isActive?.()),
    idleSec: () => powerMonitor.getSystemIdleTime(),
    page: () => {
      try {
        const u = new URL(mainWindow.webContents.getURL());
        return u.origin === SITE_ORIGIN ? u.pathname + u.search : '';
      } catch {
        return '';
      }
    },
    onChange: (s) => {
      sendToWindow('tg:update', s);
      if (assistant && ['ready', 'installing'].includes(s.state)) updateTray(assistant.snapshot());
    },
    log: (line) => {
      try {
        const f = path.join(app.getPath('userData'), 'yangilanish.log');
        if (fs.existsSync(f) && fs.statSync(f).size > 100000) fs.rmSync(f);
        fs.appendFileSync(f, `${new Date().toISOString()} ${app.getVersion()} ${line}\n`);
      } catch {}
    },
  });
}

async function offerInstall() {
  const { version, needsAdmin: admin } = updater.status();
  const r = await dialog.showMessageBox(mainWindow, {
    type: 'info', message: `Yangi versiya tayyor: ${version}`,
    detail: `Ilova yopilib, yangilanadi va oʻzi qayta ochiladi. Bir daqiqacha vaqt oladi.${admin ? ' Windows ruxsat soʻrasa, «Ha» deng.' : ''}`,
    buttons: ['Hozir yangilash', 'Keyinroq'], defaultId: 0, cancelId: 1,
  });
  if (r.response === 0) updater.install();
}

/** F5 yoki Ctrl+R: sahifa yangilanadi; ilovaning yangi versiyasi tayyor bo'lsa — taklif qilinadi. */
function refresh() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (updater?.status().state === 'ready') {
    offerInstall();
    return;
  }
  mainWindow.webContents.reload();
  updater?.check();
}

handle('tg:update:get', async () => updater?.status() || { state: 'off' });
handle('tg:update:install', async () => ({ ok: Boolean(updater?.install()) }));

async function checkForUpdate(manual = false) {
  // O'zi yangilanadigan tizimlarda jimgina tekshirish updater'ning ishi.
  if (updater?.status().state !== 'off') {
    if (!manual) return;
    const s = await updater.check();
    if (s.state === 'ready') return void (await offerInstall());
    if (['downloading', 'installing'].includes(s.state)) {
      await dialog.showMessageBox(mainWindow, { type: 'info', message: `Yangi versiya yuklanyapti: ${s.version}`, detail: `${s.percent}% tayyor. Yuklab boʻlgach, oynani yopsangiz oʻzi yangilanadi yoki F5 ni bosing.`, buttons: ['Yaxshi'] });
      return;
    }
    if (!s.error) return void (await dialog.showMessageBox(mainWindow, { type: 'info', message: 'Sizda eng yangi versiya', detail: `ToshkentGPT ${app.getVersion()}`, buttons: ['Yaxshi'] }));
  }
  try {
    const res = await net.fetch(`${SITE}/api/desktop/latest`, { cache: 'no-store' });
    const j = await res.json();
    if (j?.version && newer(j.version, app.getVersion())) {
      if (manual) {
        const r = await dialog.showMessageBox(mainWindow, { type: 'info', message: `Yangi versiya bor: ${j.version}`, detail: `Sizda ${app.getVersion()} oʻrnatilgan.`, buttons: ['Yuklab olish', 'Keyinroq'], defaultId: 0, cancelId: 1 });
        if (r.response === 0) openExternalSafe(`${SITE}/yuklab-olish`);
      } else {
        // v1.3.0: ekran chetida xabar chiqarmaymiz — yangi versiya borligi saytning o'zida ko'rinadi.
        sendToWindow('tg:update', { state: 'manual', version: String(j.version).slice(0, 20) });
      }
    } else if (manual) {
      await dialog.showMessageBox(mainWindow, { type: 'info', message: 'Sizda eng yangi versiya', detail: `ToshkentGPT ${app.getVersion()}`, buttons: ['Yaxshi'] });
    }
  } catch {
    if (manual) await dialog.showMessageBox(mainWindow, { type: 'warning', message: 'Tekshirib boʻlmadi', detail: 'Internet aloqasini tekshirib, keyinroq urinib koʻring.', buttons: ['Yaxshi'] });
  }
}

// ---------------- Hayot sikli ----------------
if (GOT_LOCK) {
  app.on('second-instance', (_e, argv) => {
    if (!app.isReady() || argv.includes('--yordamchi')) return;
    showMain();
  });

  app.on('web-contents-created', (event, contents) => {
    contents.on('will-attach-webview', (e) => e.preventDefault());
  });

  app.whenReady().then(() => {
    setupSession();
    setupAssistant();
    setupUpdater();
    buildMenu();
    const back = updater.resume(); // yangilanishdan keyin: qanday turgan bo'lsa, shunday ochiladi
    const hidden = (QUIET_START || back?.hidden || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin)) && assistant.isOn();
    if (!hidden) createWindow(back?.page || '');
    // Birinchi ruxsatlar oynasi hali tugamagan bo'lsa — yordamchi taklifi o'sha yerda, ustma-ust chiqmasin.
    assistant.init({ invite: getSettings().onboarded === ONBOARD_VERSION });
    if (!IS_TEST) setTimeout(() => checkForUpdate(false), 15000);
    updater.start();
    app.on('activate', () => {
      if (!mainWindow) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  // Lokal AI jarayonlari ilova bilan birga yopiladi.
  app.on('before-quit', () => {
    quitting = true;
    updater?.stop();
    try {
      assistant?.shutdown();
      tray?.destroy();
    } catch {}
    try {
      localAI?.shutdown();
    } catch {}
    try {
      runner?.shutdown();
      globalShortcut.unregisterAll();
    } catch {}
  });
}
