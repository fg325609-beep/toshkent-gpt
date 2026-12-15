'use strict';

// ============================================================
// O'rnatilgan ilovalar ro'yxati va ularni ochish.
// Windows — Get-StartApps (Start menyudagi barcha ilovalar, Store
// ilovalari ham), macOS — /Applications, Linux — .desktop fayllar.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { runShell, which } = require('./shell');

let cache = null;
let cacheAt = 0;
const TTL = 5 * 60 * 1000;

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ʻʼ‘’`']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function score(name, query) {
  const n = normName(name);
  const q = normName(query);
  if (!q) return 0;
  if (n === q) return 100;
  if (n.startsWith(q)) return 85;
  if (n.split(' ').includes(q)) return 80;
  if (n.includes(q)) return 65;
  const qw = q.split(' ').filter(Boolean);
  if (qw.length > 1 && qw.every((w) => n.includes(w))) return 55;
  // Qisman o'xshashlik (qisqa yozuvlar uchun): umumiy harflar ulushi.
  let common = 0;
  for (const w of qw) if (w.length >= 3 && n.includes(w.slice(0, 3))) common++;
  return common ? 20 + common * 5 : 0;
}

/** .desktop faylini o'qiydi (Linux). */
function parseDesktopEntry(text) {
  const out = {};
  let inMain = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) {
      inMain = line === '[Desktop Entry]';
      continue;
    }
    if (!inMain) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!(key in out)) out[key] = val;
  }
  return out;
}

/** Exec= qatoridan maydon kodlarini (%u %f ...) olib tashlaydi. */
function cleanExec(exec) {
  return String(exec || '')
    .replace(/%[fFuUdDnNickvm]/g, '')
    .replace(/%%/g, '%')
    .replace(/\s+/g, ' ')
    .trim();
}

async function listWindows() {
  const r = await runShell(
    "try { Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress } catch { '[]' }",
    { platform: 'win32', timeoutMs: 30000 }
  );
  let list = [];
  try {
    const j = JSON.parse(r.stdout.trim() || '[]');
    list = (Array.isArray(j) ? j : [j]).filter((x) => x && x.Name && x.AppID).map((x) => ({ name: x.Name, id: x.AppID, kind: 'appsfolder' }));
  } catch {}
  if (list.length) return list;
  // Zaxira: Start menyudagi yorliqlar (.lnk).
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
  const out = [];
  const walk = (d, depth) => {
    if (depth > 3) return;
    let entries = [];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.(lnk|url)$/i.test(e.name)) out.push({ name: e.name.replace(/\.(lnk|url)$/i, ''), id: p, kind: 'path' });
    }
  };
  for (const d of dirs) walk(d, 0);
  return out;
}

function listMac() {
  const roots = ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications')];
  const out = [];
  const seen = new Set();
  for (const root of roots) {
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = path.join(root, e.name);
      if (e.name.endsWith('.app')) {
        const name = e.name.slice(0, -4);
        if (!seen.has(name)) {
          seen.add(name);
          out.push({ name, id: p, kind: 'macapp' });
        }
      } else if (e.isDirectory() && !e.name.startsWith('.') && root === '/Applications') {
        // Masalan: /Applications/Adobe Photoshop 2025/Adobe Photoshop 2025.app
        try {
          for (const sub of fs.readdirSync(p)) {
            if (sub.endsWith('.app')) {
              const name = sub.slice(0, -4);
              if (!seen.has(name)) {
                seen.add(name);
                out.push({ name, id: path.join(p, sub), kind: 'macapp' });
              }
            }
          }
        } catch {}
      }
    }
  }
  return out;
}

function listLinux() {
  const home = os.homedir();
  const dirs = [
    path.join(home, '.local/share/applications'),
    '/usr/local/share/applications',
    '/usr/share/applications',
    '/var/lib/flatpak/exports/share/applications',
    path.join(home, '.local/share/flatpak/exports/share/applications'),
    '/var/lib/snapd/desktop/applications',
  ];
  const out = [];
  const seen = new Set();
  for (const d of dirs) {
    let files = [];
    try {
      files = fs.readdirSync(d).filter((f) => f.endsWith('.desktop'));
    } catch {
      continue;
    }
    for (const f of files) {
      if (seen.has(f)) continue;
      seen.add(f);
      let entry;
      try {
        entry = parseDesktopEntry(fs.readFileSync(path.join(d, f), 'utf8'));
      } catch {
        continue;
      }
      if (entry.Type && entry.Type !== 'Application') continue;
      if (/^true$/i.test(entry.NoDisplay || '') || /^true$/i.test(entry.Hidden || '')) continue;
      if (!entry.Name || !entry.Exec) continue;
      out.push({ name: entry.Name, id: path.join(d, f), kind: 'desktop', exec: entry.Exec, terminal: /^true$/i.test(entry.Terminal || '') });
    }
  }
  return out;
}

async function listApps({ refresh = false, platform = process.platform } = {}) {
  if (!refresh && cache && Date.now() - cacheAt < TTL) return cache;
  let list = [];
  if (platform === 'win32') list = await listWindows();
  else if (platform === 'darwin') list = listMac();
  else list = listLinux();
  list.sort((a, b) => a.name.localeCompare(b.name));
  cache = list;
  cacheAt = Date.now();
  return list;
}

// Ko'p ishlatiladigan qisqa va o'zbekcha nomlar.
const ALIASES = {
  'vs code': 'visual studio code',
  vscode: 'visual studio code',
  kalkulyator: 'calculator',
  hisoblagich: 'calculator',
  bloknot: 'notepad',
  daftar: 'notepad',
  'matn muharriri': 'text editor',
  sozlamalar: 'settings',
  parametrlar: 'settings',
  'fayl menejeri': 'file explorer',
  provodnik: 'file explorer',
  fayllar: 'files',
  'buyruqlar satri': 'command prompt',
  kamera: 'camera',
  soat: 'clock',
  taqvim: 'calendar',
  rasmlar: 'photos',
  suratlar: 'photos',
  musiqa: 'music',
  pochta: 'mail',
  xarita: 'maps',
  'vazifalar menejeri': 'task manager',
  'dispetcher zadach': 'task manager',
  'boshqaruv paneli': 'control panel',
  word: 'microsoft word',
  excel: 'microsoft excel',
  powerpoint: 'microsoft powerpoint',
  edge: 'microsoft edge',
  chrome: 'google chrome',
  yandex: 'yandex',
  firefox: 'firefox',
};

function findApp(list, query) {
  const alias = ALIASES[normName(query)];
  const rate = (name) => Math.max(score(name, query), alias ? score(name, alias) - 2 : 0);
  const ranked = list
    .map((a) => ({ a, s: rate(a.name) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.a.name.length - y.a.name.length);
  const best = ranked[0];
  return {
    app: best && best.s >= 55 ? best.a : null,
    suggestions: ranked.slice(0, 6).map((x) => x.a.name),
  };
}

function detached(file, args) {
  return new Promise((resolve) => {
    try {
      const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: false });
      child.once('error', (err) => resolve({ ok: false, error: String(err?.message || err) }));
      child.unref();
      setTimeout(() => resolve({ ok: true }), 400);
    } catch (err) {
      resolve({ ok: false, error: String(err?.message || err) });
    }
  });
}

async function launchApp(app, { shell, platform = process.platform } = {}) {
  if (app.kind === 'appsfolder') return detached('explorer.exe', [`shell:AppsFolder\\${app.id}`]);
  if (app.kind === 'path') {
    const err = shell ? await shell.openPath(app.id) : 'shell yoʻq';
    return err ? { ok: false, error: err } : { ok: true };
  }
  if (app.kind === 'macapp') return detached('/usr/bin/open', ['-a', app.id]);
  if (app.kind === 'desktop') {
    const id = path.basename(app.id, '.desktop');
    if (which('gtk-launch')) return detached('gtk-launch', [id]);
    if (which('gio')) return detached('gio', ['launch', app.id]);
    const cmd = cleanExec(app.exec);
    if (!cmd) return { ok: false, error: 'Ishga tushirish buyrugʻi topilmadi' };
    return detached('/bin/sh', ['-c', cmd]);
  }
  return { ok: false, error: `Nomaʼlum ilova turi (${platform})` };
}

module.exports = { listApps, findApp, launchApp, parseDesktopEntry, cleanExec, score, normName };
