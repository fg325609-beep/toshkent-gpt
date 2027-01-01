'use strict';

// ============================================================
// Kompyuter yordamchisining asboblari (tools) va ruxsat siyosati.
//
//   O'qish (avtomatik):  system_info, list_apps, list_dir, find_files,
//                        list_agents, notify, read_file (ToshkentGPT
//                        papkasida yoki sozlamada ruxsat berilgan bo'lsa)
//   Ruxsat bilan:        read_file, open_app, open_url, open_settings,
//                        open_path, write_file
//   Har safar ruxsat:    run_command, create_agent, remove_agent, run_agent
//   v1.1.0:              analyze_data (fayl kompyuterda tahlil qilinadi, AI'ga
//                        faqat qisqa xulosa boradi), remember / recall
//                        (kompyuterdagi shifrlangan xotira)
//   v1.3.0:              computer (ekranni ko'rish va boshqarish — screen.js),
//                        clipboard, screen_effect (ekran ustida qor va h.k.)
//
// v1.1.0: birinchi ishga tushirishda foydalanuvchi qaysi papkalarga ruxsat
// berganini tanlaydi (settings.allowedRoots) — AI fayl asboblari faqat
// o'sha papkalar va ~/ToshkentGPT ichida ishlaydi.
//
// "Shu vazifada qayta so'ramaslik" belgisi faqat kam xavfli turlar
// uchun (ochish, o'qish, ToshkentGPT papkasiga yozish) chiqadi va faqat
// shu bitta vazifa davomida amal qiladi. Buyruqlar doim so'raladi.
// Har bir amal ~/ToshkentGPT/logs/amallar.log ga yoziladi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { checkCommand, classifyPath, EXECUTABLE_EXT } = require('./safety');
const { runShell, summarizeResult, clip } = require('./shell');
const { listApps, findApp, launchApp } = require('./apps');
const { systemInfo } = require('./sysinfo');
const { createAgents } = require('./agents');
const { analyzeFile, ANALYZE_EXT } = require('./analyze');
const { createScreen } = require('./screen');
const { createEffects } = require('./effects');

const REMEMBER = 'Shu vazifada bu turdagi amallar uchun qayta soʻramaslik';
const READ_ONLY = new Set(['system_info', 'list_apps', 'list_dir', 'find_files', 'list_agents', 'notify', 'recall', 'screen_effect']);

const SETTINGS_PAGES = {
  win32: {
    display: 'ms-settings:display',
    sound: 'ms-settings:sound',
    network: 'ms-settings:network-status',
    wifi: 'ms-settings:network-wifi',
    bluetooth: 'ms-settings:bluetooth',
    power: 'ms-settings:powersleep',
    battery: 'ms-settings:batterysaver',
    apps: 'ms-settings:appsfeatures',
    startup: 'ms-settings:startupapps',
    storage: 'ms-settings:storagesense',
    update: 'ms-settings:windowsupdate',
    privacy: 'ms-settings:privacy',
    notifications: 'ms-settings:notifications',
    defaultapps: 'ms-settings:defaultapps',
    datetime: 'ms-settings:dateandtime',
    language: 'ms-settings:regionlanguage',
    keyboard: 'ms-settings:typing',
    mouse: 'ms-settings:mousetouchpad',
    personalization: 'ms-settings:personalization',
    background: 'ms-settings:personalization-background',
    colors: 'ms-settings:personalization-colors',
    nightlight: 'ms-settings:nightlight',
    accounts: 'ms-settings:yourinfo',
    printers: 'ms-settings:printers',
    vpn: 'ms-settings:network-vpn',
    about: 'ms-settings:about',
  },
  darwin: {
    display: 'x-apple.systempreferences:com.apple.Displays-Settings.extension',
    sound: 'x-apple.systempreferences:com.apple.Sound-Settings.extension',
    network: 'x-apple.systempreferences:com.apple.Network-Settings.extension',
    wifi: 'x-apple.systempreferences:com.apple.wifi-settings-extension',
    bluetooth: 'x-apple.systempreferences:com.apple.BluetoothSettings',
    power: 'x-apple.systempreferences:com.apple.Battery-Settings.extension',
    battery: 'x-apple.systempreferences:com.apple.Battery-Settings.extension',
    apps: 'x-apple.systempreferences:com.apple.LoginItems-Settings.extension',
    startup: 'x-apple.systempreferences:com.apple.LoginItems-Settings.extension',
    storage: 'x-apple.systempreferences:com.apple.settings.Storage',
    update: 'x-apple.systempreferences:com.apple.Software-Update-Settings.extension',
    privacy: 'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension',
    notifications: 'x-apple.systempreferences:com.apple.Notifications-Settings.extension',
    defaultapps: 'x-apple.systempreferences:com.apple.Desktop-Settings.extension',
    datetime: 'x-apple.systempreferences:com.apple.Date-Time-Settings.extension',
    language: 'x-apple.systempreferences:com.apple.Localization-Settings.extension',
    keyboard: 'x-apple.systempreferences:com.apple.Keyboard-Settings.extension',
    mouse: 'x-apple.systempreferences:com.apple.Mouse-Settings.extension',
    personalization: 'x-apple.systempreferences:com.apple.Appearance-Settings.extension',
    background: 'x-apple.systempreferences:com.apple.Wallpaper-Settings.extension',
    colors: 'x-apple.systempreferences:com.apple.Appearance-Settings.extension',
    nightlight: 'x-apple.systempreferences:com.apple.Displays-Settings.extension',
    accounts: 'x-apple.systempreferences:com.apple.Users-Groups-Settings.extension',
    printers: 'x-apple.systempreferences:com.apple.Print-Scan-Settings.extension',
    vpn: 'x-apple.systempreferences:com.apple.Network-Settings.extension',
    about: 'x-apple.systempreferences:com.apple.SystemProfiler.AboutExtension',
  },
  linux: {
    display: 'display',
    sound: 'sound',
    network: 'network',
    wifi: 'wifi',
    bluetooth: 'bluetooth',
    power: 'power',
    battery: 'power',
    apps: 'applications',
    startup: 'applications',
    storage: 'info-overview',
    update: 'info-overview',
    privacy: 'privacy',
    notifications: 'notifications',
    defaultapps: 'default-apps',
    datetime: 'datetime',
    language: 'region',
    keyboard: 'keyboard',
    mouse: 'mouse',
    personalization: 'background',
    background: 'background',
    colors: 'background',
    nightlight: 'display',
    accounts: 'online-accounts',
    printers: 'printers',
    vpn: 'network',
    about: 'info-overview',
  },
};

const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', '.npm', '.yarn', '.pnpm-store', '.Trash', '$Recycle.Bin', 'System Volume Information', '.venv', 'venv', '__pycache__', 'snap', '.local', 'proc', 'sys', 'dev']);

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max));

function fmtSize(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function globToRegex(p) {
  const esc = p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, 'i');
}

function createToolRunner({ app, shell, screen, Notification, approver, getSettings, workspace, platform = process.platform, testMode = false, protectedDirs = [], onActivity, memory = null, electron = null, getWindow = () => null, onStopped }) {
  const agents = createAgents({ workspace, platform, testMode });
  const grants = new Map(); // taskId -> Set(category)
  const running = new Map(); // taskId -> Set(AbortController)
  const auditFile = path.join(workspace, 'logs', 'amallar.log');
  const backupDir = path.join(workspace, '.zaxira');
  const ctx = {
    workspace,
    protectedDirs,
    platform,
    // v1.1.0: foydalanuvchi ruxsat bergan papkalar (bo'lmasa — avvalgidek uy papkasi).
    get allowedRoots() {
      const r = getSettings().allowedRoots;
      return Array.isArray(r) ? r : null;
    },
  };

  // v1.3.0: ekran, sichqoncha, klaviatura va ekran ustidagi effektlar.
  const screenCtl = electron
    ? createScreen({
        electron,
        getWindow,
        approver,
        platform,
        testMode,
        audit: (...a) => audit(...a),
        onStop: (taskId) => {
          audit(taskId, 'computer', 'TOʻXTATILDI');
          abortAll(taskId);
          onStopped?.(taskId);
        },
      })
    : null;
  const effects = electron ? createEffects({ electron, platform }) : null;

  function ensureWorkspace() {
    for (const d of ['', 'projects', 'agents', 'logs']) fs.mkdirSync(path.join(workspace, d), { recursive: true });
  }

  function audit(taskId, name, status, info = '') {
    try {
      fs.mkdirSync(path.dirname(auditFile), { recursive: true });
      const line = `${new Date().toISOString().replace('T', ' ').slice(0, 19)} | ${String(taskId).slice(0, 8)} | ${name} | ${status}${info ? ` | ${String(info).replace(/\s+/g, ' ').slice(0, 300)}` : ''}\n`;
      fs.appendFileSync(auditFile, line);
    } catch {}
  }

  function granted(taskId, cat) {
    return Boolean(cat && grants.get(taskId)?.has(cat));
  }

  function grant(taskId, cat) {
    if (!cat) return;
    if (!grants.has(taskId)) grants.set(taskId, new Set());
    grants.get(taskId).add(cat);
    if (grants.size > 30) grants.delete(grants.keys().next().value);
  }

  /** Ruxsat so'raydi (yoki oldin berilgan bo'lsa — o'tkazib yuboradi). */
  async function permit(taskId, { category, remember = true, signal, ...req }) {
    if (category && granted(taskId, category)) return true;
    const ans = await approver.ask({ ...req, remember: remember && category ? REMEMBER : null, signal });
    if (ans.approved && ans.remember) grant(taskId, category);
    return ans.approved;
  }

  const denied = (what = 'Foydalanuvchi ruxsat bermadi') => ({ ok: false, denied: true, error: what });

  // ---------------- Asboblar ----------------

  const tools = {
    async system_info() {
      return systemInfo({ app, screen, workspace, platform });
    },

    async list_apps({ query }) {
      const list = await listApps({ platform });
      if (query) {
        const { app: best, suggestions } = findApp(list, str(query, 100));
        return { total: list.length, query, best: best?.name || null, matches: suggestions };
      }
      return { total: list.length, apps: list.slice(0, 400).map((a) => a.name) };
    },

    async list_dir({ path: p }) {
      const c = classifyPath(p || '~', 'list', ctx);
      if (!c.ok) throw new Error(c.reason);
      const entries = fs.readdirSync(c.resolved, { withFileTypes: true });
      const rows = [];
      for (const e of entries.slice(0, 600)) {
        const full = path.join(c.resolved, e.name);
        const row = { name: e.name, type: e.isDirectory() ? 'dir' : e.isSymbolicLink() ? 'link' : 'file' };
        if (row.type === 'file' && rows.length < 300) {
          try {
            const st = fs.statSync(full);
            row.size = fmtSize(st.size);
            row.modified = st.mtime.toISOString().slice(0, 16).replace('T', ' ');
          } catch {}
        }
        rows.push(row);
      }
      rows.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
      return { path: c.resolved, total: entries.length, entries: rows.slice(0, 300), truncated: entries.length > 300 };
    },

    async find_files({ root, pattern, minSizeMB, type = 'file', maxResults = 100 }) {
      const c = classifyPath(root || '~', 'list', ctx);
      if (!c.ok) throw new Error(c.reason);
      const re = pattern ? (/[*?]/.test(pattern) ? globToRegex(str(pattern, 200)) : null) : null;
      const needle = pattern && !re ? str(pattern, 200).toLowerCase() : null;
      const minBytes = Number(minSizeMB) > 0 ? Number(minSizeMB) * 1024 * 1024 : 0;
      const limit = Math.min(300, Math.max(1, Number(maxResults) || 100));
      const rootLower = c.resolved.toLowerCase();
      const insideSpecial = /[\\/](appdata|library)([\\/]|$)/i.test(rootLower);
      const results = [];
      let visited = 0;
      const t0 = Date.now();
      const stack = [{ dir: c.resolved, depth: 0 }];
      while (stack.length && visited < 60000 && Date.now() - t0 < 20000) {
        const { dir, depth } = stack.pop();
        let entries = [];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const e of entries) {
          visited++;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            if (SKIP_DIRS.has(e.name) || (!insideSpecial && /^(AppData|Library)$/.test(e.name) && depth === 0)) continue;
            if (!classifyPath(full, 'list', ctx).ok) continue;
            if (depth < 8) stack.push({ dir: full, depth: depth + 1 });
            if (type === 'file') continue;
          } else if (type === 'dir') continue;
          if (!e.isDirectory() && !e.isFile()) continue;
          const nameOk = re ? re.test(e.name) : needle ? e.name.toLowerCase().includes(needle) : true;
          if (!nameOk) continue;
          let size = 0;
          let mtime = null;
          if (!e.isDirectory()) {
            try {
              const st = fs.statSync(full);
              size = st.size;
              mtime = st.mtime;
            } catch {
              continue;
            }
            if (minBytes && size < minBytes) continue;
          }
          results.push({ path: full, size, mtime });
          if (!minBytes && results.length >= limit) break;
        }
        if (!minBytes && results.length >= limit) break;
      }
      if (minBytes) results.sort((a, b) => b.size - a.size);
      return {
        root: c.resolved,
        scanned: visited,
        stoppedEarly: stack.length > 0,
        results: results.slice(0, limit).map((r) => ({ path: r.path, ...(r.size ? { size: fmtSize(r.size) } : {}), ...(r.mtime ? { modified: r.mtime.toISOString().slice(0, 10) } : {}) })),
      };
    },

    async read_file({ path: p }, { taskId, signal }) {
      const c = classifyPath(p, 'read', ctx);
      if (!c.ok) throw new Error(c.reason);
      const st = fs.statSync(c.resolved);
      if (st.isDirectory()) throw new Error('Bu papka — list_dir dan foydalaning');
      const auto = c.inWorkspace || getSettings().autoApproveRead;
      if (!auto) {
        const ok = await permit(taskId, {
          category: 'read',
          signal,
          title: 'ToshkentGPT faylni oʻqimoqchi',
          message: 'Bu faylni oʻqishga ruxsat berasizmi?',
          detail: `${c.resolved}\n(${fmtSize(st.size)})\n\nFayl mazmuni ToshkentGPT AI'ga yuboriladi.`,
        });
        if (!ok) return denied();
      }
      const len = Math.min(st.size, 300 * 1024);
      const fd = fs.openSync(c.resolved, 'r');
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, 0);
      fs.closeSync(fd);
      if (buf.subarray(0, 8000).includes(0)) throw new Error('Bu matnli fayl emas (rasm, video yoki dastur boʻlishi mumkin)');
      const text = buf.toString('utf8').replace(/^﻿/, '');
      return { path: c.resolved, size: fmtSize(st.size), text: clip(text, 40000), truncated: st.size > len || text.length > 40000 };
    },

    async write_file({ path: p, content, append = false }, { taskId, signal }) {
      const c = classifyPath(p, 'write', ctx);
      if (!c.ok) throw new Error(c.reason);
      const body = typeof content === 'string' ? content : '';
      if (Buffer.byteLength(body) > 2 * 1024 * 1024) throw new Error('Fayl juda katta (2 MB dan ortiq)');
      const exists = fs.existsSync(c.resolved);
      if (exists && fs.statSync(c.resolved).isDirectory()) throw new Error('Bu yoʻl papka — fayl nomini koʻrsating');
      const ok = await permit(taskId, {
        category: c.persistence ? null : c.inWorkspace ? 'write_ws' : 'write',
        remember: !c.persistence,
        danger: c.persistence || exists,
        signal,
        title: 'ToshkentGPT fayl yozmoqchi',
        message: exists ? (append ? 'Mavjud fayl oxiriga qoʻshishga ruxsat berasizmi?' : 'Mavjud fayl ustidan yozishga ruxsat berasizmi?') : 'Yangi fayl yaratishga ruxsat berasizmi?',
        detail: `${c.resolved}${exists && !append ? '\n(eski nusxasi ~/ToshkentGPT/.zaxira papkasiga saqlanadi)' : ''}\n\nMazmuni:`,
        fullText: body || '(boʻsh fayl)',
        warnings: c.persistence ? ['Bu fayl kompyuter yoki terminal ishga tushganda avtomatik ishlaydi.'] : [],
      });
      if (!ok) return denied();
      fs.mkdirSync(path.dirname(c.resolved), { recursive: true });
      let backup = null;
      if (exists && !append) {
        fs.mkdirSync(backupDir, { recursive: true });
        backup = path.join(backupDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${path.basename(c.resolved)}`);
        fs.copyFileSync(c.resolved, backup);
      }
      if (append) fs.appendFileSync(c.resolved, body, 'utf8');
      else fs.writeFileSync(c.resolved, body, 'utf8');
      return { path: c.resolved, bytes: Buffer.byteLength(body), created: !exists, backup };
    },

    async open_app({ name }, { taskId, signal }) {
      const q = str(name, 120).trim();
      if (!q) throw new Error('Ilova nomi koʻrsatilmagan');
      let list = await listApps({ platform });
      let { app: found, suggestions } = findApp(list, q);
      if (!found) {
        list = await listApps({ platform, refresh: true });
        ({ app: found, suggestions } = findApp(list, q));
      }
      if (!found) return { ok: false, error: `“${q}” nomli ilova topilmadi`, suggestions };
      const ok = await permit(taskId, { category: 'open', signal, title: 'ToshkentGPT ilova ochmoqchi', message: `«${found.name}» ilovasini ochishga ruxsat berasizmi?` });
      if (!ok) return denied();
      const r = await launchApp(found, { shell, platform });
      if (!r.ok) throw new Error(r.error || 'Ilova ochilmadi');
      return { opened: found.name };
    },

    async open_url({ url }, { taskId, signal }) {
      let u;
      try {
        u = new URL(str(url, 2000));
      } catch {
        throw new Error('Manzil notoʻgʻri');
      }
      if (!['http:', 'https:', 'mailto:'].includes(u.protocol)) throw new Error('Faqat http, https va mailto manzillar ochiladi');
      const ok = await permit(taskId, { category: 'open', signal, title: 'ToshkentGPT sahifa ochmoqchi', message: 'Bu manzilni brauzerda ochishga ruxsat berasizmi?', detail: u.toString() });
      if (!ok) return denied();
      await shell.openExternal(u.toString());
      return { opened: u.toString() };
    },

    async open_settings({ page }, { taskId, signal }) {
      const key = str(page, 40).toLowerCase();
      const map = SETTINGS_PAGES[platform] || SETTINGS_PAGES.linux;
      const target = map[key];
      if (!target) throw new Error(`Nomaʼlum sozlama sahifasi. Mavjudlari: ${Object.keys(map).join(', ')}`);
      const ok = await permit(taskId, { category: 'open', signal, title: 'ToshkentGPT sozlamalarni ochmoqchi', message: `Kompyuter sozlamalarining «${key}» boʻlimini ochishga ruxsat berasizmi?` });
      if (!ok) return denied();
      if (platform === 'linux') {
        const r = await runShell(
          `if command -v gnome-control-center >/dev/null; then (gnome-control-center ${target} >/dev/null 2>&1 &); elif command -v systemsettings >/dev/null; then (systemsettings >/dev/null 2>&1 &); elif command -v systemsettings5 >/dev/null; then (systemsettings5 >/dev/null 2>&1 &); else echo NONE; fi`,
          { platform, timeoutMs: 15000 }
        );
        if (/NONE/.test(r.stdout)) throw new Error('Sozlamalar dasturi topilmadi (GNOME yoki KDE emas)');
      } else {
        await shell.openExternal(target);
      }
      return { opened: key };
    },

    async open_path({ path: p, reveal = false }, { taskId, signal }) {
      const c = classifyPath(p, 'read', ctx);
      if (!c.ok) throw new Error(c.reason);
      if (!fs.existsSync(c.resolved)) throw new Error('Bunday fayl yoki papka yoʻq');
      const isDir = fs.statSync(c.resolved).isDirectory();
      const exe = !reveal && !isDir && EXECUTABLE_EXT.test(c.resolved);
      const ok = await permit(taskId, {
        category: exe ? null : 'open',
        remember: !exe,
        danger: exe,
        signal,
        title: exe ? 'ToshkentGPT dasturni ishga tushirmoqchi' : 'ToshkentGPT fayl ochmoqchi',
        message: exe ? 'Bu dastur/skriptni ishga tushirishga ruxsat berasizmi?' : reveal ? 'Faylni papkada koʻrsatishga ruxsat berasizmi?' : 'Buni ochishga ruxsat berasizmi?',
        detail: c.resolved,
        warnings: exe ? ['Bu fayl dastur sifatida ishga tushadi. Manbasiga ishonchingiz komil boʻlsagina ruxsat bering.'] : [],
      });
      if (!ok) return denied();
      if (reveal) shell.showItemInFolder(c.resolved);
      else {
        const err = await shell.openPath(c.resolved);
        if (err) throw new Error(err);
      }
      return { opened: c.resolved, reveal: Boolean(reveal) };
    },

    async run_command({ command, explanation, cwd, admin = false, timeoutSec }, { taskId, signal }) {
      const cmd = str(command, 20000);
      const chk = checkCommand(cmd);
      if (chk.blocked) {
        audit(taskId, 'run_command', 'BLOCKED', `${chk.blocked}: ${cmd}`);
        return { ok: false, blocked: true, error: `Xavfsizlik qoidasi bilan taqiqlangan: ${chk.blocked}. Bu amalni bajarib boʻlmaydi.` };
      }
      let dir = workspace;
      if (cwd) {
        const c = classifyPath(cwd, 'list', ctx);
        if (!c.ok) throw new Error(c.reason);
        if (!fs.existsSync(c.resolved) || !fs.statSync(c.resolved).isDirectory()) throw new Error('Ishchi papka (cwd) topilmadi');
        dir = c.resolved;
      }
      const lang = platform === 'win32' ? 'PowerShell' : platform === 'darwin' ? 'zsh' : 'bash';
      const warnings = [...chk.warnings];
      if (admin) warnings.unshift('Administrator huquqi bilan — tizim alohida parol/ruxsat oynasini ochadi.');
      const ok = await permit(taskId, {
        category: null,
        remember: false,
        danger: Boolean(admin || chk.warnings.length),
        signal,
        title: 'ToshkentGPT buyruq bajarmoqchi',
        message: 'Bu buyruqni kompyuteringizda bajarishga ruxsat berasizmi?',
        detail: `${str(explanation, 500) || 'Izoh berilmagan'}\n\nPapka: ${dir}\nBuyruq (${lang}):`,
        fullText: cmd,
        warnings,
      });
      if (!ok) return denied();
      const timeoutMs = Math.min(900, Math.max(5, Number(timeoutSec) || 120)) * 1000;
      const r = await runShell(cmd, { cwd: dir, admin: Boolean(admin), timeoutMs, signal, platform, tmpDir: path.join(workspace, '.tmp') });
      const s = summarizeResult(r);
      audit(taskId, 'run_command', `exit ${s.exitCode}`, cmd);
      return s;
    },

    async list_agents() {
      return { agents: agents.list() };
    },

    async create_agent({ name, description, schedule, script }, { taskId, signal }) {
      const prepared = agents.prepare({ name, description, schedule, script });
      const chk = checkCommand(prepared.script);
      if (chk.blocked) return { ok: false, blocked: true, error: `Xavfsizlik qoidasi bilan taqiqlangan: ${chk.blocked}` };
      const ok = await permit(taskId, {
        category: null,
        remember: false,
        danger: chk.warnings.length > 0,
        signal,
        title: 'ToshkentGPT agent yaratmoqchi',
        message: `«${prepared.name}» agentini yaratishga ruxsat berasizmi?`,
        detail: `Qachon ishlaydi: ${prepared.schedule.label}\n${prepared.description ? `Vazifasi: ${prepared.description}\n` : ''}Agent ToshkentGPT yopiq boʻlsa ham ishlaydi. Uni istalgan payt «Agentlarim» boʻlimidan oʻchirishingiz mumkin.\n\nSkript:`,
        fullText: prepared.script,
        warnings: chk.warnings,
      });
      if (!ok) return denied();
      const meta = await agents.create({ name, description, schedule, script });
      audit(taskId, 'create_agent', 'created', `${meta.id} (${meta.schedule.label})`);
      return { id: meta.id, name: meta.name, schedule: meta.schedule.label, backend: meta.backend, script: meta.scriptFile, log: meta.log };
    },

    async remove_agent({ id }, { taskId, signal }) {
      const a = agents.load(str(id, 60));
      if (!a) throw new Error('Bunday agent topilmadi');
      const ok = await permit(taskId, { category: null, remember: false, signal, title: 'Agentni oʻchirish', message: `«${a.name}» agentini oʻchirishga ruxsat berasizmi?`, detail: `${a.schedule?.label || ''}\nJurnali saqlanib qoladi.` });
      if (!ok) return denied();
      const r = await agents.remove(a.id);
      audit(taskId, 'remove_agent', 'removed', a.id);
      return r;
    },

    async run_agent({ id }, { taskId, signal }) {
      const a = agents.load(str(id, 60));
      if (!a) throw new Error('Bunday agent topilmadi');
      let script = '';
      try {
        script = fs.readFileSync(a.scriptFile, 'utf8').replace(/^﻿/, '');
      } catch {}
      const ok = await permit(taskId, { category: null, remember: false, signal, title: 'Agentni hozir ishga tushirish', message: `«${a.name}» agentini hozir ishga tushirishga ruxsat berasizmi?`, fullText: script });
      if (!ok) return denied();
      const r = await agents.runNow(a.id, { signal });
      audit(taskId, 'run_agent', `exit ${r.exitCode}`, a.id);
      return r;
    },

    async notify({ title, body }) {
      if (Notification?.isSupported?.()) new Notification({ title: str(title, 120) || 'ToshkentGPT', body: str(body, 300) }).show();
      return { shown: true };
    },

    // v1.1.0: jadval/matn faylini KOMPYUTERDA tahlil qilish — AI'ga faqat xulosa boradi.
    async analyze_data({ path: p }, { taskId, signal }) {
      const c = classifyPath(p, 'read', ctx);
      if (!c.ok) throw new Error(c.reason);
      if (!ANALYZE_EXT.test(c.resolved)) throw new Error('Tahlil uchun: .csv, .tsv, .xlsx, .json, .txt, .md, .log');
      const st = fs.statSync(c.resolved);
      const auto = c.inWorkspace || getSettings().autoApproveRead;
      if (!auto) {
        const ok = await permit(taskId, {
          category: 'read',
          signal,
          title: 'ToshkentGPT faylni tahlil qilmoqchi',
          message: 'Bu faylni kompyuteringizda tahlil qilishga ruxsat berasizmi?',
          detail: `${c.resolved}\n(${fmtSize(st.size)})\n\nFayl kompyuterdan chiqmaydi — AI'ga faqat qisqa xulosa (ustunlar, sonlar statistikasi, bir necha namunaviy qator) yuboriladi.`,
        });
        if (!ok) return denied();
      }
      return { path: c.resolved, ...analyzeFile(c.resolved) };
    },

    // v1.1.0: kompyuterdagi shifrlangan xotiraga yozish / undan izlash.
    async remember({ text, kind }) {
      if (!memory) throw new Error('Xotira mavjud emas');
      const it = memory.add({ text: str(text, 1000), kind: ['fakt', 'eslatma', 'tahlil'].includes(kind) ? kind : 'eslatma' });
      return { saved: true, id: it.id };
    },

    async recall({ query, limit }) {
      if (!memory) return { items: [] };
      const items = memory.relevant(str(query, 300), { limit: Math.min(20, Math.max(1, Number(limit) || 8)), maxChars: 4000 });
      return { items: items.map((it) => ({ text: it.text, kind: it.kind, date: new Date(it.updatedAt).toISOString().slice(0, 10) })) };
    },

    // v1.3.0
    async computer(args, c) {
      if (!screenCtl) throw new Error('Ekran boshqaruvi mavjud emas');
      return screenCtl.computer(args, c);
    },

    async clipboard(args, c) {
      if (!screenCtl) throw new Error('Bufer mavjud emas');
      return screenCtl.clipboard(args, c);
    },

    async screen_effect(args) {
      if (!effects) throw new Error('Effektlar mavjud emas');
      return effects.run(args);
    },
  };

  /** Jurnal uchun: yozilgan matnning o'zi emas, faqat uzunligi saqlanadi. */
  const forLog = (name, args) => {
    const a = { ...(args || {}) };
    if ((name === 'computer' && a.action === 'type') || name === 'clipboard') a.text = `(${String(a.text || '').length} belgi)`;
    return JSON.stringify(a).slice(0, 200);
  };

  /** Bitta asbobni ishga tushiradi. Natija: { ok, result } yoki { ok:false, error, denied?, blocked? } */
  async function run({ taskId, name, args }) {
    const id = /^[\w-]{1,64}$/.test(String(taskId || '')) ? String(taskId) : 'ui';
    const fn = Object.prototype.hasOwnProperty.call(tools, name) ? tools[name] : null;
    if (!fn) return { ok: false, error: `Nomaʼlum amal: ${String(name).slice(0, 40)}` };
    ensureWorkspace();
    const ctrl = new AbortController();
    if (!running.has(id)) running.set(id, new Set());
    running.get(id).add(ctrl);
    onActivity?.(true);
    try {
      const out = await fn(args && typeof args === 'object' ? args : {}, { taskId: id, signal: ctrl.signal });
      if (out && out.ok === false) {
        if (out.denied) audit(id, name, 'DENIED', forLog(name, args));
        return out;
      }
      if (ctrl.signal.aborted) return { ok: false, error: 'Toʻxtatildi', cancelled: true };
      // Har bir amal (ko'rish ham) jurnalga yoziladi — AI nimaga qaraganini foydalanuvchi ko'ra oladi.
      if (!['run_command', 'create_agent', 'remove_agent', 'run_agent'].includes(name)) {
        audit(id, name, READ_ONLY.has(name) || (name === 'computer' && ['screenshot', 'zoom', 'wait'].includes(args?.action)) ? 'koʻrish' : 'ok', forLog(name, args));
      }
      return { ok: true, result: out };
    } catch (err) {
      return { ok: false, error: String(err?.message || err).slice(0, 800) };
    } finally {
      running.get(id)?.delete(ctrl);
      if (!running.get(id)?.size) running.delete(id);
      onActivity?.(running.size > 0);
    }
  }

  function abortAll(taskId) {
    const set = running.get(String(taskId));
    if (!set) return false;
    for (const c of set) c.abort();
    grants.delete(String(taskId));
    return true;
  }

  /** Vazifa to'xtatildi yoki tugadi: kutayotgan amallar bekor, ekran ruxsati ham tugaydi. */
  function cancel(taskId) {
    const had = abortAll(taskId);
    screenCtl?.end(String(taskId));
    return had;
  }

  /** v1.2.0: sahifa almashganda — barcha kutib turgan amallar (ruxsat oynalari ham yopiladi). keep(id) — tegilmaydiganlari. */
  function cancelAll(keep = () => false) {
    const left = [...running.keys()].filter((id) => keep(id));
    for (const id of [...running.keys()]) if (!keep(id)) cancel(id);
    if (!left.length) screenCtl?.endAll();
  }

  function shutdown() {
    effects?.stop();
    screenCtl?.shutdown();
  }

  return { run, cancel, cancelAll, isBusy: () => running.size > 0, shutdown, agents, ensureWorkspace, toolNames: Object.keys(tools), auditFile };
}

module.exports = { createToolRunner, SETTINGS_PAGES };
