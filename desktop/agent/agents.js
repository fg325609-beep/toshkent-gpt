'use strict';

// ============================================================
// "Agentlar" — kompyuterda jadval bo'yicha o'zi ishlaydigan
// avtomatlashtirishlar (har kuni zaxira nusxa, har soatda disk
// tekshiruvi, kompyuter yoqilganda dasturlarni ochish...).
// Ular tizimning o'z rejalashtiruvchisiga yoziladi, shuning uchun
// ToshkentGPT yopiq bo'lsa ham ishlayveradi:
//   Windows — Task Scheduler ("ToshkentGPT-<id>" vazifasi) / Startup papkasi
//   macOS   — LaunchAgents (uz.toshkentgpt.agent.*)
//   Linux   — crontab (# toshkentgpt:<id>) yoki systemd --user timer
// Har bir agentning skripti va jurnali ~/ToshkentGPT/ ichida turadi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { runShell, runProcess, which } = require('./shell');

const WEEKDAYS = {
  mon: { n: 1, ps: 'Monday', uz: 'dushanba' },
  tue: { n: 2, ps: 'Tuesday', uz: 'seshanba' },
  wed: { n: 3, ps: 'Wednesday', uz: 'chorshanba' },
  thu: { n: 4, ps: 'Thursday', uz: 'payshanba' },
  fri: { n: 5, ps: 'Friday', uz: 'juma' },
  sat: { n: 6, ps: 'Saturday', uz: 'shanba' },
  sun: { n: 0, ps: 'Sunday', uz: 'yakshanba' },
};

const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };

function slugify(name) {
  const s = String(name || '')
    .toLowerCase()
    .replace(/[ʻʼ‘’`']/g, '')
    .split('')
    .map((ch) => CYR[ch] ?? ch)
    .join('')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return s || `agent-${Math.random().toString(36).slice(2, 6)}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Jadvalni tekshiradi va bir xil ko'rinishga keltiradi. */
function normalizeSchedule(input) {
  const s = input && typeof input === 'object' ? input : {};
  let kind = String(s.kind || s.type || 'daily').toLowerCase();
  if (kind === 'hourly') kind = 'interval';
  if (!['daily', 'weekly', 'interval', 'startup'].includes(kind)) throw new Error(`Nomaʼlum jadval turi: ${kind}`);
  const out = { kind };
  if (kind === 'daily' || kind === 'weekly') {
    const m = String(s.time || '09:00').match(/^(\d{1,2}):(\d{2})$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error('Vaqt notoʻgʻri — "SS:DD" koʻrinishida boʻlsin (masalan 09:30)');
    out.time = `${pad(Number(m[1]))}:${m[2]}`;
    out.hour = Number(m[1]);
    out.minute = Number(m[2]);
  }
  if (kind === 'weekly') {
    const wd = String(s.weekday || 'mon').toLowerCase().slice(0, 3);
    if (!WEEKDAYS[wd]) throw new Error('Hafta kuni notoʻgʻri (mon, tue, wed, thu, fri, sat, sun)');
    out.weekday = wd;
  }
  if (kind === 'interval') {
    const raw = s.kind === 'hourly' || s.type === 'hourly' ? 60 : Number(s.minutes || 60);
    if (!Number.isFinite(raw) || raw < 5 || raw > 1440) throw new Error('Oraliq 5 daqiqadan 1440 daqiqagacha boʻlishi kerak');
    out.minutes = Math.round(raw);
  }
  out.label = scheduleLabel(out);
  return out;
}

function scheduleLabel(s) {
  if (s.kind === 'daily') return `Har kuni ${s.time} da`;
  if (s.kind === 'weekly') return `Har ${WEEKDAYS[s.weekday].uz} ${s.time} da`;
  if (s.kind === 'interval') return s.minutes % 60 === 0 ? `Har ${s.minutes / 60} soatda` : `Har ${s.minutes} daqiqada`;
  return 'Kompyuter yoqilganda (tizimga kirganda)';
}

/** cron qatori (Linux). Cron faqat 60 ga bo'linadigan daqiqalarni aniq qila oladi. */
function cronSpec(s) {
  if (s.kind === 'daily') return `${s.minute} ${s.hour} * * *`;
  if (s.kind === 'weekly') return `${s.minute} ${s.hour} * * ${WEEKDAYS[s.weekday].n}`;
  if (s.kind === 'startup') return '@reboot';
  const m = s.minutes;
  if (m < 60) {
    const divs = [5, 6, 10, 12, 15, 20, 30];
    const best = divs.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
    return `*/${best} * * * *`;
  }
  const h = Math.max(1, Math.round(m / 60));
  const hdivs = [1, 2, 3, 4, 6, 8, 12, 24];
  const bh = hdivs.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));
  return bh === 24 ? '0 0 * * *' : bh === 1 ? '0 * * * *' : `0 */${bh} * * *`;
}

function systemdCalendar(s) {
  if (s.kind === 'daily') return `*-*-* ${s.time}:00`;
  if (s.kind === 'weekly') return `${WEEKDAYS[s.weekday].ps.slice(0, 3)} *-*-* ${s.time}:00`;
  return null;
}

const xml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`; // POSIX
const psq = (v) => `'${String(v).replace(/'/g, "''")}'`; // PowerShell

function macPlist({ label, program, schedule }) {
  let when = '';
  if (schedule.kind === 'daily') when = `<key>StartCalendarInterval</key><dict><key>Hour</key><integer>${schedule.hour}</integer><key>Minute</key><integer>${schedule.minute}</integer></dict>`;
  else if (schedule.kind === 'weekly')
    when = `<key>StartCalendarInterval</key><dict><key>Weekday</key><integer>${WEEKDAYS[schedule.weekday].n}</integer><key>Hour</key><integer>${schedule.hour}</integer><key>Minute</key><integer>${schedule.minute}</integer></dict>`;
  else if (schedule.kind === 'interval') when = `<key>StartInterval</key><integer>${schedule.minutes * 60}</integer>`;
  else when = '<key>RunAtLoad</key><true/>';
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array><string>/bin/zsh</string><string>-l</string><string>${xml(program)}</string></array>
  ${when}
  <key>ProcessType</key><string>Background</string>
</dict>
</plist>
`;
}

/** Windows Task Scheduler'dagi nom: "ToshkentGPT-<id>". */
const winTaskName = (id) => `ToshkentGPT-${id}`;

function windowsRegisterScript({ id, description, ps1, dir, schedule }) {
  const arg = `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${ps1}"`;
  let trigger;
  if (schedule.kind === 'daily') trigger = `New-ScheduledTaskTrigger -Daily -At ${psq(schedule.time)}`;
  else if (schedule.kind === 'weekly') trigger = `New-ScheduledTaskTrigger -Weekly -DaysOfWeek ${WEEKDAYS[schedule.weekday].ps} -At ${psq(schedule.time)}`;
  else trigger = `New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes ${schedule.minutes})`;
  return [
    "$ErrorActionPreference = 'Stop'",
    `$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${psq(arg)} -WorkingDirectory ${psq(dir)}`,
    `$trigger = ${trigger}`,
    '$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew',
    // Ildiz papkada (\\) — oddiy foydalanuvchi ham administrator huquqisiz yarata oladi.
    `Register-ScheduledTask -TaskName ${psq(winTaskName(id))} -Action $action -Trigger $trigger -Settings $settings -Description ${psq(String(description || '').slice(0, 250))} -Force | Out-Null`,
    "'OK'",
  ].join('\n');
}

function scriptBody(platform, { name, log, script }) {
  if (platform === 'win32') {
    return `﻿# ToshkentGPT agent: ${name.replace(/[\r\n]/g, ' ')}
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$log = ${psq(log)}
Add-Content -LiteralPath $log -Value ("=== " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + " ===") -Encoding UTF8
try {
  & {
${script}
  } *>&1 | ForEach-Object { "$_" } | Add-Content -LiteralPath $log -Encoding UTF8
} catch {
  Add-Content -LiteralPath $log -Value ("XATO: " + $_) -Encoding UTF8
}
`;
  }
  const shell = platform === 'darwin' ? '/bin/zsh' : '/bin/bash';
  const linuxEnv =
    platform === 'linux'
      ? 'export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"\nexport DISPLAY="${DISPLAY:-:0}"\n'
      : '';
  return `#!${shell}
# ToshkentGPT agent: ${name.replace(/[\r\n]/g, ' ')}
${linuxEnv}LOG=${sq(log)}
{
  echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="
${script}
} >> "$LOG" 2>&1
`;
}

function readJson(f) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

function tail(file, lines = 30, maxBytes = 64 * 1024) {
  try {
    const st = fs.statSync(file);
    const fd = fs.openSync(file, 'r');
    const len = Math.min(st.size, maxBytes);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    return buf.toString('utf8').replace(/^﻿/, '').split(/\r?\n/).slice(-lines).join('\n').trim();
  } catch {
    return '';
  }
}

function createAgents({ workspace, platform = process.platform, testMode = false }) {
  const agentsDir = path.join(workspace, 'agents');
  const logsDir = path.join(workspace, 'logs');
  const testFile = path.join(workspace, '.scheduler-test.json');

  const sh = (cmd, opts = {}) => runShell(cmd, { platform, timeoutMs: 60000, ...opts });

  function testRecord(entry) {
    const list = readJson(testFile) || [];
    list.push({ at: new Date().toISOString(), ...entry });
    fs.writeFileSync(testFile, JSON.stringify(list, null, 2));
  }

  async function linuxBackend() {
    if (which('crontab')) return 'cron';
    const r = await runProcess('systemctl', ['--user', 'is-system-running'], { timeoutMs: 8000, platform });
    if (/running|degraded|starting/.test(r.stdout)) return 'systemd';
    return null;
  }

  async function register(agent) {
    const { id, schedule } = agent;
    if (testMode) {
      testRecord({ op: 'register', id, schedule, platform, ...(platform === 'linux' ? { cron: cronSpec(schedule) } : {}) });
      return { backend: 'test' };
    }
    if (platform === 'win32') {
      if (schedule.kind === 'startup') {
        const startup = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
        fs.mkdirSync(startup, { recursive: true });
        fs.writeFileSync(
          path.join(startup, `ToshkentGPT-${id}.cmd`),
          `@echo off\r\nchcp 65001 >nul\r\nstart "" /min powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "${agent.scriptFile}"\r\n`,
          'utf8'
        );
        return { backend: 'startup-folder' };
      }
      const r = await sh(windowsRegisterScript({ id, description: agent.description, ps1: agent.scriptFile, dir: agent.dir, schedule }));
      if (r.code !== 0 || !/OK/.test(r.stdout)) throw new Error(`Task Scheduler xatosi: ${(r.stderr || r.stdout).trim().slice(0, 600)}`);
      return { backend: 'task-scheduler' };
    }
    if (platform === 'darwin') {
      const label = `uz.toshkentgpt.agent.${id}`;
      const dir = path.join(os.homedir(), 'Library', 'LaunchAgents');
      fs.mkdirSync(dir, { recursive: true });
      const plist = path.join(dir, `${label}.plist`);
      fs.writeFileSync(plist, macPlist({ label, program: agent.scriptFile, schedule }));
      const uid = process.getuid();
      await runProcess('/bin/launchctl', ['bootout', `gui/${uid}/${label}`], { timeoutMs: 10000, platform });
      const r = await runProcess('/bin/launchctl', ['bootstrap', `gui/${uid}`, plist], { timeoutMs: 15000, platform });
      if (r.code !== 0) throw new Error(`launchctl xatosi: ${(r.stderr || r.stdout).trim().slice(0, 400)}`);
      return { backend: 'launchd', plist };
    }
    const backend = await linuxBackend();
    if (backend === 'cron') {
      const cur = await runProcess('crontab', ['-l'], { timeoutMs: 10000, platform });
      const lines = (cur.code === 0 ? cur.stdout : '').split('\n').filter((l) => l.trim() && !l.includes(`# toshkentgpt:${id}`));
      lines.push(`${cronSpec(schedule)} /bin/bash ${sq(agent.scriptFile).replace(/%/g, '\\%')} # toshkentgpt:${id}`);
      const r = await sh(`printf '%s\\n' ${lines.map(sq).join(' ')} | crontab -`);
      if (r.code !== 0) throw new Error(`crontab xatosi: ${(r.stderr || r.stdout).trim().slice(0, 400)}`);
      return { backend: 'cron' };
    }
    if (backend === 'systemd') {
      const dir = path.join(os.homedir(), '.config', 'systemd', 'user');
      fs.mkdirSync(dir, { recursive: true });
      const unit = `toshkentgpt-${id}`;
      const startup = schedule.kind === 'startup';
      fs.writeFileSync(
        path.join(dir, `${unit}.service`),
        `[Unit]\nDescription=ToshkentGPT agent: ${agent.name.replace(/[\r\n]/g, ' ')}\n\n[Service]\nType=oneshot\nExecStart=/bin/bash "${agent.scriptFile}"\n${startup ? '\n[Install]\nWantedBy=default.target\n' : ''}`
      );
      if (!startup) {
        const cal = systemdCalendar(schedule);
        const timer = cal ? `OnCalendar=${cal}\nPersistent=true` : `OnBootSec=2min\nOnUnitActiveSec=${schedule.minutes}min`;
        fs.writeFileSync(path.join(dir, `${unit}.timer`), `[Unit]\nDescription=ToshkentGPT agent: ${agent.name.replace(/[\r\n]/g, ' ')}\n\n[Timer]\n${timer}\n\n[Install]\nWantedBy=timers.target\n`);
      }
      const r = await sh(`systemctl --user daemon-reload && systemctl --user enable ${startup ? `${unit}.service` : `--now ${unit}.timer`}`);
      if (r.code !== 0) throw new Error(`systemd xatosi: ${(r.stderr || r.stdout).trim().slice(0, 400)}`);
      return { backend: 'systemd' };
    }
    throw new Error('Bu kompyuterda jadval xizmati topilmadi (cron yoki systemd). Avval "cron" ni oʻrnating.');
  }

  async function unregister(agent) {
    const { id } = agent;
    if (testMode) {
      testRecord({ op: 'unregister', id, platform });
      return;
    }
    if (platform === 'win32') {
      const startup = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', `ToshkentGPT-${id}.cmd`);
      fs.rmSync(startup, { force: true });
      await sh(`Unregister-ScheduledTask -TaskName ${psq(winTaskName(id))} -Confirm:$false -ErrorAction SilentlyContinue`);
      return;
    }
    if (platform === 'darwin') {
      const label = `uz.toshkentgpt.agent.${id}`;
      await runProcess('/bin/launchctl', ['bootout', `gui/${process.getuid()}/${label}`], { timeoutMs: 10000, platform });
      fs.rmSync(path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`), { force: true });
      return;
    }
    if (which('crontab')) {
      const cur = await runProcess('crontab', ['-l'], { timeoutMs: 10000, platform });
      if (cur.code === 0 && cur.stdout.includes(`# toshkentgpt:${id}`)) {
        const lines = cur.stdout.split('\n').filter((l) => l.trim() && !l.includes(`# toshkentgpt:${id}`));
        await sh(lines.length ? `printf '%s\\n' ${lines.map(sq).join(' ')} | crontab -` : 'crontab -r');
      }
    }
    const unit = `toshkentgpt-${id}`;
    const dir = path.join(os.homedir(), '.config', 'systemd', 'user');
    if (fs.existsSync(path.join(dir, `${unit}.service`))) {
      await sh(`systemctl --user disable --now ${unit}.timer ${unit}.service 2>/dev/null; true`);
      fs.rmSync(path.join(dir, `${unit}.timer`), { force: true });
      fs.rmSync(path.join(dir, `${unit}.service`), { force: true });
      await sh('systemctl --user daemon-reload 2>/dev/null; true');
    }
  }

  function load(id) {
    if (!/^[a-z0-9-]{1,48}$/.test(String(id || ''))) return null;
    const meta = readJson(path.join(agentsDir, id, 'agent.json'));
    return meta && meta.id === id ? meta : null;
  }

  function list() {
    let ids = [];
    try {
      ids = fs.readdirSync(agentsDir);
    } catch {}
    const out = [];
    for (const id of ids) {
      const a = load(id);
      if (!a) continue;
      let lastRun = null;
      try {
        const st = fs.statSync(a.log);
        lastRun = st.mtime.toISOString();
        if (st.size > 2 * 1024 * 1024) {
          const keep = tail(a.log, 4000, 512 * 1024);
          fs.writeFileSync(a.log, `${keep}\n`);
        }
      } catch {}
      out.push({ id: a.id, name: a.name, description: a.description, schedule: a.schedule, label: a.schedule?.label, createdAt: a.createdAt, backend: a.backend, lastRun, lastLog: tail(a.log, 6) });
    }
    return out.sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
  }

  function prepare({ name, description, schedule, script }) {
    const cleanName = String(name || '').trim().slice(0, 80);
    if (!cleanName) throw new Error('Agent nomi koʻrsatilmagan');
    const body = String(script || '').trim();
    if (!body) throw new Error('Agent skripti boʻsh');
    if (body.length > 20000) throw new Error('Agent skripti juda uzun');
    const sched = normalizeSchedule(schedule);
    let id = slugify(cleanName);
    const existing = new Set(list().map((a) => a.id));
    if (existing.has(id)) {
      let i = 2;
      while (existing.has(`${id}-${i}`)) i++;
      id = `${id}-${i}`;
    }
    const dir = path.join(agentsDir, id);
    const scriptFile = path.join(dir, platform === 'win32' ? 'run.ps1' : 'run.sh');
    const log = path.join(logsDir, `${id}.log`);
    return { id, name: cleanName, description: String(description || '').trim().slice(0, 300), schedule: sched, script: body, dir, scriptFile, log };
  }

  async function create(input) {
    const a = prepare(input);
    fs.mkdirSync(a.dir, { recursive: true });
    fs.mkdirSync(logsDir, { recursive: true });
    fs.writeFileSync(a.scriptFile, scriptBody(platform, a), { encoding: 'utf8', mode: 0o700 });
    const meta = { id: a.id, name: a.name, description: a.description, schedule: a.schedule, platform, dir: a.dir, scriptFile: a.scriptFile, log: a.log, createdAt: new Date().toISOString() };
    try {
      const reg = await register(meta);
      meta.backend = reg.backend;
    } catch (err) {
      fs.rmSync(a.dir, { recursive: true, force: true });
      throw err;
    }
    fs.writeFileSync(path.join(a.dir, 'agent.json'), JSON.stringify(meta, null, 2));
    return meta;
  }

  async function remove(id) {
    const a = load(id);
    if (!a) throw new Error('Bunday agent topilmadi');
    await unregister(a);
    fs.rmSync(a.dir, { recursive: true, force: true });
    return { id, removed: true };
  }

  async function runNow(id, { signal, timeoutMs = 300000 } = {}) {
    const a = load(id);
    if (!a) throw new Error('Bunday agent topilmadi');
    const before = (() => {
      try {
        return fs.statSync(a.log).size;
      } catch {
        return 0;
      }
    })();
    const r =
      platform === 'win32'
        ? await runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', a.scriptFile], { timeoutMs, signal, platform })
        : await runProcess(platform === 'darwin' ? '/bin/zsh' : '/bin/bash', platform === 'darwin' ? ['-l', a.scriptFile] : [a.scriptFile], { timeoutMs, signal, platform });
    let output = '';
    try {
      const buf = fs.readFileSync(a.log);
      output = buf.subarray(before).toString('utf8').replace(/^﻿/, '').trim();
    } catch {}
    return { id, exitCode: r.code, timedOut: r.timedOut, output: output.slice(-8000) || r.stdout.slice(-4000) || '(natija boʻsh)' };
  }

  return { create, list, remove, runNow, prepare, load, agentsDir, logsDir };
}

module.exports = { createAgents, normalizeSchedule, cronSpec, macPlist, windowsRegisterScript, scriptBody, slugify, scheduleLabel, WEEKDAYS };
