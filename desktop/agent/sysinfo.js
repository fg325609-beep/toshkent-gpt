'use strict';

// ============================================================
// Kompyuter haqida ma'lumot (faqat o'qish): tizim, protsessor, xotira,
// disklar, videokarta, batareya va eng ko'p resurs olayotgan dasturlar.
// "Kompyuterim nega sekin?" savoliga javob berish uchun yetarli.
// ============================================================

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runShell } = require('./shell');

const GB = 1024 ** 3;
const round1 = (n) => Math.round(n * 10) / 10;

function cleanGpuName(s) {
  let g = String(s || '').trim();
  if (!g) return '';
  const m = g.match(/^ANGLE \((.*)\)$/);
  if (m) {
    // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)"
    const parts = [];
    let depth = 0;
    let cur = '';
    for (const ch of m[1]) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === ',' && depth === 0) {
        parts.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    parts.push(cur.trim());
    g = parts[1] || parts[0] || g;
  }
  return g
    .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s+(Direct3D\d*|D3D\d+|vs_\d_\d|ps_\d_\d|OpenGL.*|Metal.*)$/gi, '')
    .replace(/\s+(Direct3D\d*\s+vs_\d_\d\s+ps_\d_\d)/i, '')
    .trim();
}

async function gpuInfo(app) {
  try {
    const info = await Promise.race([app.getGPUInfo('complete'), new Promise((r) => setTimeout(() => r(null), 4000))]);
    const renderer = info?.auxAttributes?.glRenderer || '';
    const name = cleanGpuName(renderer);
    if (name && !/swiftshader|llvmpipe|software/i.test(name)) return name;
  } catch {}
  return '';
}

function linuxTopProcesses() {
  // /proc dan ikki marta o'qib, 1 soniyadagi CPU ulushini hisoblaymiz.
  const read = () => {
    const map = new Map();
    let pids = [];
    try {
      pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d));
    } catch {
      return map;
    }
    for (const pid of pids) {
      try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
        const close = stat.lastIndexOf(')');
        const name = stat.slice(stat.indexOf('(') + 1, close);
        const rest = stat.slice(close + 2).split(' ');
        const ticks = Number(rest[11]) + Number(rest[12]);
        const rssPages = Number(rest[21]);
        map.set(pid, { name, ticks, rssMB: Math.round((rssPages * 4096) / 1048576) });
      } catch {}
    }
    return map;
  };
  return new Promise((resolve) => {
    const a = read();
    setTimeout(() => {
      const b = read();
      const cores = os.cpus().length || 1;
      const rows = [];
      for (const [pid, p] of b) {
        const prev = a.get(pid);
        const cpu = prev ? ((p.ticks - prev.ticks) / 100 / 1) * (100 / cores) : 0;
        rows.push({ name: p.name, pid: Number(pid), cpu: round1(Math.max(0, cpu)), memMB: p.rssMB });
      }
      resolve(rows);
    }, 1000);
  });
}

async function macTopProcesses() {
  const r = await runShell('ps -Ao pid=,pcpu=,rss=,comm=', { platform: 'darwin', timeoutMs: 15000 });
  return r.stdout
    .split('\n')
    .map((l) => l.trim().match(/^(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/))
    .filter(Boolean)
    .map((m) => ({ pid: Number(m[1]), cpu: round1(Number(m[2]) / (os.cpus().length || 1)), memMB: Math.round(Number(m[3]) / 1024), name: path.basename(m[4]) }));
}

function posixDisks(text, platform) {
  const out = [];
  for (const line of String(text).split('\n').slice(1)) {
    const c = line.trim().split(/\s+/);
    if (c.length < 6) continue;
    const [fsName, total, , avail] = c;
    const mount = c.slice(5).join(' ');
    if (/^(tmpfs|devtmpfs|devfs|overlay|squashfs|none|udev|map |efivarfs)/.test(fsName) || /^\/(snap|boot\/efi|dev|run|sys|proc)\b/.test(mount)) continue;
    if (platform === 'darwin' && /^\/System\/Volumes\/(?!Data$)/.test(mount)) continue;
    const t = Number(total) * 1024;
    if (!t || t < 1 * GB) continue;
    out.push({ mount, totalGB: round1(t / GB), freeGB: round1((Number(avail) * 1024) / GB) });
  }
  return out;
}

const WIN_SCRIPT = `
$o = [ordered]@{}
try { $cs = Get-CimInstance Win32_ComputerSystem; $o.maker = $cs.Manufacturer; $o.model = $cs.Model; $o.family = $cs.SystemFamily } catch {}
try { $bb = Get-CimInstance Win32_BaseBoard; $o.board = ($bb.Manufacturer + ' ' + $bb.Product).Trim() } catch {}
try { $os = Get-CimInstance Win32_OperatingSystem; $o.osName = $os.Caption; $o.osBuild = $os.BuildNumber } catch {}
try { $o.disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { [ordered]@{ mount = $_.DeviceID; totalGB = [math]::Round($_.Size/1GB,1); freeGB = [math]::Round($_.FreeSpace/1GB,1) } }) } catch {}
try { $o.gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) } catch {}
try { $b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { $o.battery = [ordered]@{ percent = $b.EstimatedChargeRemaining; charging = ($b.BatteryStatus -eq 2) } } } catch {}
try { $o.startupCount = @(Get-CimInstance Win32_StartupCommand).Count } catch {}
try {
  $a = @{}; Get-Process | ForEach-Object { $a[$_.Id] = $_.CPU }
  Start-Sleep -Milliseconds 1000
  $cores = [Environment]::ProcessorCount
  $o.procs = @(Get-Process | ForEach-Object {
    $prev = $a[$_.Id]; $d = 0
    if ($null -ne $prev -and $null -ne $_.CPU) { $d = $_.CPU - $prev }
    [ordered]@{ name = $_.ProcessName; pid = $_.Id; cpu = [math]::Round([math]::Max(0,$d) * 100 / $cores, 1); memMB = [math]::Round($_.WorkingSet64/1MB) }
  })
} catch {}
$o | ConvertTo-Json -Depth 4 -Compress
`;

/** Eng ko'p CPU va xotira oladigan jarayonlar (bir xil nomlilarni birlashtirib). */
function topLists(procs) {
  const byName = new Map();
  for (const p of procs || []) {
    if (!p || !p.name || /^(idle|system idle process|kernel_task)$/i.test(p.name)) continue;
    const k = p.name.toLowerCase();
    const cur = byName.get(k) || { name: p.name, cpu: 0, memMB: 0, count: 0 };
    cur.cpu = round1(cur.cpu + (Number(p.cpu) || 0));
    cur.memMB += Number(p.memMB) || 0;
    cur.count += 1;
    byName.set(k, cur);
  }
  const all = [...byName.values()];
  return {
    topCpu: [...all].sort((a, b) => b.cpu - a.cpu).slice(0, 8),
    topMemory: [...all].sort((a, b) => b.memMB - a.memMB).slice(0, 8),
  };
}

const JUNK = /^(?:to be filled by o\.?e\.?m\.?|system (?:manufacturer|product name|version)|default string|o\.?e\.?m\.?|not (?:applicable|specified|available)|none|unknown|x+|0+|-+)$/i;
/** Ishlab chiqaruvchi va model nomi: { model: 'Dell Inc. Latitude 5440' } yoki yig'ma kompyuterda { board }. */
function machineName({ maker, model, family, board } = {}) {
  const c = (v) => {
    const s = String(v || '').replace(/\s+/g, ' ').trim();
    return s && !JUNK.test(s) ? s : '';
  };
  let name = c(model);
  const m = c(maker);
  const f = c(family);
  // Lenovo'da "model" — kod (21HM...), tushunarli nomi "family"da.
  if (/lenovo/i.test(m) && f) name = `${f}${name ? ` (${name})` : ''}`;
  if (name && m && !(/^asus/i.test(m) && /asus/i.test(name)) && !name.toLowerCase().startsWith(m.toLowerCase().split(' ')[0])) name = `${m} ${name}`;
  const out = {};
  if (name || m) out.model = name || m;
  else Object.assign(out, { model: 'Yigʻma kompyuter (model nomi yozilmagan)' }, c(board) ? { motherboard: c(board) } : {});
  return out;
}

async function systemInfo({ app, screen, workspace, platform = process.platform } = {}) {
  const cpus = os.cpus() || [];
  const info = {
    platform,
    osName: platform === 'darwin' ? 'macOS' : platform === 'win32' ? 'Windows' : 'Linux',
    release: os.release(),
    arch: os.arch(),
    hostname: os.hostname(),
    user: (() => {
      try {
        return os.userInfo().username;
      } catch {
        return '';
      }
    })(),
    home: os.homedir(),
    workspace,
    cpu: { model: (cpus[0]?.model || '').replace(/\s+/g, ' ').trim(), cores: cpus.length },
    memory: { totalGB: round1(os.totalmem() / GB), freeGB: round1(os.freemem() / GB), usedPercent: Math.round((1 - os.freemem() / os.totalmem()) * 100) },
    uptimeHours: round1(os.uptime() / 3600),
  };
  if (platform !== 'win32') info.loadAvg = os.loadavg().map(round1);
  try {
    const d = screen?.getPrimaryDisplay?.();
    if (d) info.display = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor), scale: d.scaleFactor };
  } catch {}
  const gpu = app ? await gpuInfo(app) : '';
  if (gpu) info.gpu = gpu;

  if (platform === 'win32') {
    const r = await runShell(WIN_SCRIPT, { platform, timeoutMs: 30000 });
    try {
      const j = JSON.parse(r.stdout.trim());
      Object.assign(info, machineName(j));
      if (j.osName) info.osName = j.osName;
      if (j.osBuild) info.release = `${info.release} (build ${j.osBuild})`;
      info.disks = j.disks || [];
      if (j.gpus?.length) info.gpu = j.gpus.join(', ');
      if (j.battery) info.battery = j.battery;
      if (typeof j.startupCount === 'number') info.startupApps = j.startupCount;
      Object.assign(info, topLists(j.procs));
    } catch {
      info.note = 'Batafsil maʼlumot olinmadi';
    }
    return info;
  }

  const df = await runShell('df -kP', { platform, timeoutMs: 15000 });
  info.disks = posixDisks(df.stdout, platform);
  if (platform === 'darwin') {
    const v = await runShell('sw_vers -productVersion', { platform, timeoutMs: 10000 });
    if (v.stdout.trim()) info.osName = `macOS ${v.stdout.trim()}`;
    const hw = await runShell('system_profiler SPHardwareDataType', { platform, timeoutMs: 15000 });
    const pick = (k) => hw.stdout.match(new RegExp(`${k}:\\s*(.+)`))?.[1]?.trim() || '';
    if (pick('Model Name')) info.model = `Apple ${pick('Model Name')}${pick('Model Identifier') ? ` (${pick('Model Identifier')})` : ''}`;
    if (pick('Chip')) info.cpu.model = pick('Chip');
    const b = await runShell('pmset -g batt', { platform, timeoutMs: 10000 });
    const bm = b.stdout.match(/(\d+)%;\s*([\w ]+);/);
    if (bm) info.battery = { percent: Number(bm[1]), charging: /charging|charged/i.test(bm[2]) && !/discharging/i.test(bm[2]) };
    Object.assign(info, topLists(await macTopProcesses()));
  } else {
    try {
      const rel = fs.readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="?([^"\n]+)"?/m);
      if (rel) info.osName = rel[1];
    } catch {}
    try {
      const dmi = (f) => {
        try {
          return fs.readFileSync(`/sys/class/dmi/id/${f}`, 'utf8').trim();
        } catch {
          return '';
        }
      };
      Object.assign(info, machineName({ maker: dmi('sys_vendor'), model: dmi('product_name'), family: dmi('product_family'), board: `${dmi('board_vendor')} ${dmi('board_name')}` }));
    } catch {}
    try {
      const bat = fs.readdirSync('/sys/class/power_supply').find((d) => /^BAT/i.test(d));
      if (bat) {
        const pct = Number(fs.readFileSync(`/sys/class/power_supply/${bat}/capacity`, 'utf8'));
        const st = fs.readFileSync(`/sys/class/power_supply/${bat}/status`, 'utf8').trim();
        info.battery = { percent: pct, charging: /charging|full/i.test(st) && !/discharging/i.test(st) };
      }
    } catch {}
    try {
      info.startupApps = fs.readdirSync(path.join(os.homedir(), '.config/autostart')).filter((f) => f.endsWith('.desktop')).length;
    } catch {}
    Object.assign(info, topLists(await linuxTopProcesses()));
  }
  return info;
}

module.exports = { systemInfo, machineName, cleanGpuName, posixDisks, topLists };
