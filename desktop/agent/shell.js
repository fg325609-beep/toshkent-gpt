'use strict';

// ============================================================
// Buyruqlarni ishga tushirish: Windows — PowerShell (-EncodedCommand,
// shuning uchun qo'shtirnoq muammosi yo'q), macOS — zsh, Linux — bash.
// Vaqt chegarasi, bekor qilish (butun jarayonlar daraxti bilan) va
// natijani qisqartirish shu yerda. "admin" — tizimning o'z oynasi
// (UAC / macOS parol oynasi / pkexec) orqali so'raladi: parolni
// ToshkentGPT hech qachon ko'rmaydi.
// ============================================================

const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const MAX_BUFFER = 512 * 1024;

const PS_PRELUDE =
  "$ErrorActionPreference='Continue';$ProgressPreference='SilentlyContinue';" +
  'try{[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;$OutputEncoding=[System.Text.Encoding]::UTF8}catch{};\n';

function decode(buf, platform = process.platform) {
  if (!buf || !buf.length) return '';
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    for (const enc of platform === 'win32' ? ['ibm866', 'windows-1251'] : ['latin1']) {
      try {
        return new TextDecoder(enc).decode(buf);
      } catch {}
    }
    return buf.toString('utf8');
  }
}

/** Uzun natijani AI uchun qisqartiradi: boshi + oxiri. */
function clip(text, max = 12000) {
  const s = String(text || '');
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.35);
  const tail = max - head;
  return `${s.slice(0, head)}\n…[${s.length - max} belgi qisqartirildi]…\n${s.slice(-tail)}`;
}

function collector() {
  const chunks = [];
  let size = 0;
  let dropped = 0;
  return {
    push(b) {
      chunks.push(b);
      size += b.length;
      while (size > MAX_BUFFER && chunks.length > 1) {
        const first = chunks.shift();
        size -= first.length;
        dropped += first.length;
      }
    },
    value(platform) {
      const text = decode(Buffer.concat(chunks), platform);
      return dropped ? `…[boshidan ${dropped} bayt tashlab yuborildi]…\n${text}` : text;
    },
  };
}

function killTree(child, platform = process.platform) {
  if (!child || child.exitCode !== null || child.killed) return;
  try {
    if (platform === 'win32') {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    } else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
      setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {}
      }, 1500).unref();
    }
  } catch {}
}

function which(cmd) {
  const dirs = String(process.env.PATH || '').split(path.delimiter);
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of dirs) {
    for (const e of exts) {
      const f = path.join(d, cmd + e);
      try {
        fs.accessSync(f, fs.constants.X_OK);
        return f;
      } catch {}
    }
  }
  return null;
}

function tmpFile(dir, ext) {
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `tg-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
}

/**
 * Jarayonni ishga tushiradi va natijasini kutadi.
 * @returns {Promise<{code:number|null, stdout:string, stderr:string, timedOut:boolean, cancelled:boolean, durationMs:number}>}
 */
function runProcess(file, args, { cwd, timeoutMs = 120000, signal, env, onSpawn, platform = process.platform } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let child;
    try {
      child = spawn(file, args, {
        cwd: cwd && fs.existsSync(cwd) ? cwd : os.homedir(),
        env: env || process.env,
        windowsHide: true,
        detached: platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      resolve({ code: null, stdout: '', stderr: String(err?.message || err), timedOut: false, cancelled: false, durationMs: 0 });
      return;
    }
    onSpawn?.(child);
    const out = collector();
    const errc = collector();
    let timedOut = false;
    let cancelled = false;
    let done = false;
    child.stdout.on('data', (b) => out.push(b));
    child.stderr.on('data', (b) => errc.push(b));
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child, platform);
    }, Math.max(1000, timeoutMs));
    const onAbort = () => {
      cancelled = true;
      killTree(child, platform);
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    const finish = (code, extraErr = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      resolve({
        code,
        stdout: out.value(platform),
        stderr: (errc.value(platform) + extraErr).trim(),
        timedOut,
        cancelled,
        durationMs: Date.now() - t0,
      });
    };
    child.on('error', (err) => finish(null, `\n${err?.message || err}`));
    child.on('close', (code) => finish(code));
  });
}

function shellInvocation(command, { platform = process.platform, tmpDir } = {}) {
  if (platform === 'win32') {
    const script = PS_PRELUDE + command;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    if (encoded.length < 28000) {
      return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], cleanup: null };
    }
    const f = tmpFile(tmpDir || os.tmpdir(), '.ps1');
    fs.writeFileSync(f, `﻿${script}`, 'utf8');
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f], cleanup: f };
  }
  if (platform === 'darwin') return { file: '/bin/zsh', args: ['-lc', command], cleanup: null };
  return { file: fs.existsSync('/bin/bash') ? '/bin/bash' : '/bin/sh', args: ['-lc', command], cleanup: null };
}

/** Administrator huquqi bilan — tizimning o'z oynasi orqali. */
async function runAdmin(command, { platform = process.platform, tmpDir, timeoutMs, signal, cwd, onSpawn } = {}) {
  const dir = tmpDir || os.tmpdir();
  if (platform === 'win32') {
    const outFile = tmpFile(dir, '.txt');
    const script = tmpFile(dir, '.ps1');
    const esc = (s) => s.replace(/'/g, "''");
    fs.writeFileSync(
      script,
      `﻿${PS_PRELUDE}Set-Location -LiteralPath '${esc(cwd || os.homedir())}'\n& {\n${command}\n} *>&1 | ForEach-Object { "$_" } | Out-File -LiteralPath '${esc(outFile)}' -Encoding utf8\nexit $LASTEXITCODE\n`,
      'utf8'
    );
    const wrapper =
      `$p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -WindowStyle Hidden ` +
      `-ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File','"${esc(script)}"'); ` +
      `if ($p) { exit $p.ExitCode } else { exit 1 }`;
    const inv = shellInvocation(wrapper, { platform, tmpDir: dir });
    const r = await runProcess(inv.file, inv.args, { timeoutMs, signal, onSpawn, platform });
    let text = '';
    try {
      text = fs.readFileSync(outFile, 'utf8').replace(/^﻿/, '');
    } catch {}
    for (const f of [outFile, script, inv.cleanup]) if (f) fs.rm(f, { force: true }, () => {});
    if (/canceled by the user|bekor qilindi|отменена пользователем/i.test(r.stderr)) {
      return { ...r, code: 1, stdout: '', stderr: 'Foydalanuvchi administrator ruxsatini bermadi (UAC oynasida "Yoʻq" bosildi).' };
    }
    return { ...r, stdout: text || r.stdout };
  }
  if (platform === 'darwin') {
    const script = tmpFile(dir, '.sh');
    fs.writeFileSync(script, `cd ${JSON.stringify(cwd || os.homedir())} 2>/dev/null\n${command}\n`, { mode: 0o700 });
    const r = await runProcess(
      '/usr/bin/osascript',
      [
        '-e',
        'on run argv',
        '-e',
        'do shell script "/bin/zsh -l " & quoted form of (item 1 of argv) & " 2>&1" with prompt "ToshkentGPT administrator ruxsatini soʻrayapti" with administrator privileges',
        '-e',
        'end run',
        script,
      ],
      { timeoutMs, signal, onSpawn, platform }
    );
    fs.rm(script, { force: true }, () => {});
    if (/User canceled|-128/.test(r.stderr)) return { ...r, code: 1, stderr: 'Foydalanuvchi administrator parolini kiritmadi (bekor qildi).' };
    return r;
  }
  const pkexec = which('pkexec');
  if (!pkexec) {
    return { code: 1, stdout: '', stderr: 'Administrator huquqi uchun pkexec topilmadi. Bu buyruqni Terminalda "sudo" bilan oʻzingiz bajaring.', timedOut: false, cancelled: false, durationMs: 0 };
  }
  const script = tmpFile(dir, '.sh');
  fs.writeFileSync(script, `cd ${JSON.stringify(cwd || os.homedir())} 2>/dev/null\nexport DEBIAN_FRONTEND=noninteractive\n${command}\n`, { mode: 0o755 });
  const r = await runProcess(pkexec, ['/bin/bash', script], { timeoutMs, signal, onSpawn, platform });
  fs.rm(script, { force: true }, () => {});
  if (r.code === 126 || r.code === 127) return { ...r, stderr: `${r.stderr}\nAdministrator ruxsati berilmadi.`.trim() };
  return r;
}

/** Buyruqni ishga tushiradi (oddiy yoki administrator sifatida). */
async function runShell(command, opts = {}) {
  const platform = opts.platform || process.platform;
  if (opts.admin) return runAdmin(command, { ...opts, platform });
  const inv = shellInvocation(command, { platform, tmpDir: opts.tmpDir });
  const r = await runProcess(inv.file, inv.args, { ...opts, platform });
  if (inv.cleanup) fs.rm(inv.cleanup, { force: true }, () => {});
  return r;
}

/** Natijani AI va ekran uchun ixcham ko'rinishga keltiradi. */
function summarizeResult(r, max = 12000) {
  const parts = [];
  if (r.stdout) parts.push(r.stdout.trimEnd());
  if (r.stderr) parts.push(`[stderr]\n${r.stderr.trimEnd()}`);
  let text = clip(parts.join('\n'), max);
  if (r.timedOut) text += '\n[Vaqt tugadi — buyruq toʻxtatildi]';
  if (r.cancelled) text += '\n[Foydalanuvchi toʻxtatdi]';
  return { exitCode: r.code, ok: r.code === 0 && !r.timedOut && !r.cancelled, output: text || '(natija boʻsh)', seconds: Math.round(r.durationMs / 100) / 10 };
}

module.exports = { runShell, runProcess, shellInvocation, summarizeResult, clip, decode, which, killTree, PS_PRELUDE };
