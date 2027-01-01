'use strict';

// ============================================================
// "Kompyuter kuchi" — lokal AI (ilova versiyasi 1.1.0).
//
//   * Matn/kod AI: llama.cpp (llama-server) + Qwen3 modeli (GGUF).
//   * Rasm AI:     stable-diffusion.cpp (sd-cli) + SD-Turbo modeli.
// Hammasi foydalanuvchi kompyuterida ishlaydi — Gemini API'ga yuk tushmaydi,
// ma'lumot kompyuterdan chiqmaydi.
//
// Xavfsizlik:
//   * dastur va modellar faqat GitHub / Hugging Face'dan, HTTPS orqali,
//     oldindan belgilangan SHA-256 bilan tekshirib olinadi (soxtasi ishga
//     tushmaydi); ilova papkasida turadi (AI asboblari ularni o'zgartira olmaydi);
//   * llama-server FAQAT 127.0.0.1 da, tasodifiy portda va har safar yangi
//     maxfiy kalit (API key) bilan ishlaydi — tarmoqdagi boshqa kompyuterlar
//     ham, brauzerdagi begona saytlar ham undan foydalana olmaydi;
//     o'rnatilgan veb-interfeysi o'chiriladi; LLAMA_* muhit o'zgaruvchilari
//     tozalanadi (masalan tashqariga ochuvchi sozlamalar meros bo'lmasin);
//   * rasm dasturi tarmoqqa umuman ulanmaydi (har rasm — alohida jarayon).
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const net = require('node:net');
const http = require('node:http');
const { spawn, execFile } = require('node:child_process');
const { download, DownloadError } = require('./download');
const { extractArchive, findFile } = require('./archive');

const LLAMA_URL = 'https://github.com/ggml-org/llama.cpp/releases/download/b13400/';
const SD_URL = 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1257-9496c7b/';

// Dastur fayllari (versiya va SHA-256 qat'iy belgilangan).
const RUNTIMES = {
  llama: {
    'win32-x64-vulkan': { file: 'llama-b13400-bin-win-vulkan-x64.zip', sha256: '23c24c1d32ebefab40ab3c446582ccdc32f506a76adf1f4ad7b4dc9dd15f2bd0', size: 30854546 },
    'win32-x64-cpu': { file: 'llama-b13400-bin-win-cpu-x64.zip', sha256: 'b512ab4eeadbe20b5f6702d7495b72baeb081cbd82b0dd8247167675be0c187e', size: 27542859 },
    'darwin-arm64': { file: 'llama-b13400-bin-macos-arm64.tar.gz', sha256: 'bad3ea3f25756ce25e9fe2f079d9f9f90bff870cd245817a4c0b1b7788a3b401', size: 17714164 },
    'linux-x64-vulkan': { file: 'llama-b13400-bin-ubuntu-vulkan-x64.tar.gz', sha256: '499aadc122f7cbc3c3d110e6c98083f8f187996e141c5dc7deda740a94906220', size: 29179240 },
    'linux-x64-cpu': { file: 'llama-b13400-bin-ubuntu-x64.tar.gz', sha256: '54e6567e1b9026cb2f1d949a13060e035bc737ed6191d8ec80be4ea38221e277', size: 24612516 },
  },
  sd: {
    'win32-x64-vulkan': { file: 'sd-master-9496c7b-bin-win-vulkan-x64.zip', sha256: '11626a67420f4b0d2683363d158d31d1cb5a5e5da4e59f8ae0f4cfadb3046ac8', size: 32715141 },
    'win32-x64-cpu': { file: 'sd-master-9496c7b-bin-win-cpu-x64.zip', sha256: '292fa93e581235eae5ec506794f45e4537480259bea5e2e6e8317827a7e1f9e0', size: 20688572 },
    'darwin-arm64': { file: 'sd-master-9496c7b-bin-Darwin-macOS-26.7.3-arm64.zip', sha256: 'be02749c19bd19c6d04940f693a2ec16ce8afc6f842fc307d7c598764fd256fc', size: 48689355 },
    'linux-x64-vulkan': { file: 'sd-master-9496c7b-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip', sha256: '7530cc427e7e65862d0681a57bdaa75b56bb89ed7ad11ac8eb53495ddea42f59', size: 46035795 },
    'linux-x64-cpu': { file: 'sd-master-9496c7b-bin-Linux-Ubuntu-24.04-x86_64.zip', sha256: 'd9ed5fb891226cceaad2bdcd28e9010fa211b2fced246bc283d4a3053dc4ca67', size: 35424344 },
  },
};
const RUNTIME_BASE = { llama: LLAMA_URL, sd: SD_URL };
const RUNTIME_EXE = { llama: ['llama-server', 'llama-server.exe'], sd: ['sd-cli', 'sd-cli.exe'] };

// Modellar (Hugging Face, aniq versiya + SHA-256).
const MODELS = {
  'text-8b': {
    kind: 'text',
    label: 'Qwen3 8B',
    file: 'Qwen3-8B-Q4_K_M.gguf',
    url: 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/7c41481f57cb95916b40956ab2f0b139b296d974/Qwen3-8B-Q4_K_M.gguf',
    sha256: 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785',
    size: 5027783488,
    ctx: 16384,
    thinking: true,
  },
  'text-4b': {
    kind: 'text',
    label: 'Qwen3 4B',
    file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    url: 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    sha256: '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
    size: 2497281120,
    ctx: 16384,
    thinking: false,
  },
  'image-sd': {
    kind: 'image',
    label: 'SD-Turbo',
    file: 'sd_turbo-f16-q8_0.gguf',
    url: 'https://huggingface.co/Green-Sky/SD-Turbo-GGUF/resolve/19a31586d02d64a73b4419bc193b3ecfaf38e1f0/sd_turbo-f16-q8_0.gguf',
    sha256: 'd50be7655f0a554cf8041c145d88b210bd5f3c545423119dee62ae08cae51580',
    size: 2023745376,
  },
};

const GB = 1024 ** 3;
const IDLE_MS = 10 * 60 * 1000;

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function run(cmd, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout) => resolve(err ? '' : String(stdout || '')));
    } catch {
      resolve('');
    }
  });
}

function gpuVendor(name) {
  const n = String(name || '').toLowerCase();
  if (/nvidia|geforce|rtx|gtx|quadro|tesla/.test(n)) return 'nvidia';
  if (/amd|radeon|ati /.test(n)) return 'amd';
  if (/intel|iris|uhd|arc/.test(n)) return 'intel';
  if (/apple/.test(n)) return 'apple';
  return 'other';
}

/** Kompyuter quvvatini aniqlaydi (operativ xotira, videokarta va uning xotirasi, Vulkan, bo'sh disk). */
async function detectHardware({ platform = process.platform, arch = process.arch, dataDir } = {}) {
  const ramGB = Math.round((os.totalmem() / GB) * 10) / 10;
  const cores = os.cpus()?.length || 1;
  const gpus = [];
  let vulkan = false;
  const appleSilicon = platform === 'darwin' && arch === 'arm64';
  if (platform === 'win32') {
    const ps = `$r=@(); Get-ChildItem 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^\\d{4}$' } | ForEach-Object { $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue; if ($p.DriverDesc) { $v = $p.'HardwareInformation.qwMemorySize'; if (-not $v) { $m = $p.'HardwareInformation.MemorySize'; if ($m -is [byte[]]) { $v = [BitConverter]::ToUInt32($m,0) } else { $v = $m } }; $r += [pscustomobject]@{ name = [string]$p.DriverDesc; vram = [double]$v } } }; ConvertTo-Json -Compress -InputObject @($r)`;
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], 8000);
    try {
      const list = JSON.parse(out.trim() || '[]');
      for (const g of Array.isArray(list) ? list : [list]) {
        if (g?.name && !/microsoft basic|remote display|virtual/i.test(g.name)) gpus.push({ name: g.name, vramGB: Math.round(((Number(g.vram) || 0) / GB) * 10) / 10, vendor: gpuVendor(g.name) });
      }
    } catch {}
    vulkan = fs.existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'vulkan-1.dll'));
  } else if (platform === 'linux') {
    const smi = await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], 5000);
    for (const line of smi.split('\n')) {
      const [name, mem] = line.split(',').map((s) => s.trim());
      if (name) gpus.push({ name, vramGB: Math.round(((Number(mem) || 0) / 1024) * 10) / 10, vendor: 'nvidia' });
    }
    try {
      for (const card of fs.readdirSync('/sys/class/drm')) {
        if (!/^card\d+$/.test(card)) continue;
        const dev = `/sys/class/drm/${card}/device`;
        const vendor = fs.readFileSync(`${dev}/vendor`, 'utf8').trim();
        if (vendor !== '0x1002') continue; // AMD
        const total = Number(fs.readFileSync(`${dev}/mem_info_vram_total`, 'utf8').trim()) || 0;
        if (total > 512 * 1024 * 1024) gpus.push({ name: 'AMD Radeon', vramGB: Math.round((total / GB) * 10) / 10, vendor: 'amd' });
      }
    } catch {}
    vulkan = ['/usr/lib/x86_64-linux-gnu/libvulkan.so.1', '/usr/lib64/libvulkan.so.1', '/usr/lib/libvulkan.so.1'].some((p) => fs.existsSync(p));
  } else if (appleSilicon) {
    gpus.push({ name: 'Apple GPU', vramGB: ramGB, vendor: 'apple' });
  }
  let freeGB = null;
  try {
    const st = fs.statfsSync(dataDir || os.homedir());
    freeGB = Math.round(((st.bavail * st.bsize) / GB) * 10) / 10;
  } catch {}
  const discrete = gpus.filter((g) => g.vendor !== 'intel' || /arc/i.test(g.name));
  const bestVramGB = discrete.reduce((m, g) => Math.max(m, g.vramGB || 0), 0);
  return { platform, arch, ramGB, cores, gpus, bestVramGB, appleSilicon, vulkan, freeGB };
}

function runtimeVariant(hw) {
  if (hw.platform === 'win32' && hw.arch === 'x64') return hw.vulkan ? 'win32-x64-vulkan' : 'win32-x64-cpu';
  if (hw.platform === 'darwin' && hw.arch === 'arm64') return 'darwin-arm64';
  if (hw.platform === 'linux' && hw.arch === 'x64') return hw.vulkan ? 'linux-x64-vulkan' : 'linux-x64-cpu';
  return null;
}

/**
 * Tavsiya ("aralash" rejim): kod/matn AI — faqat videokarta (yoki Apple Silicon)
 * yetarli bo'lsa kompyuterda, aks holda bulutda (Gemini) — tezroq.
 * Rasm AI — 8 GB+ operativ xotirada kompyuterda (videokartasiz ham ishlaydi, sekinroq).
 */
function planFor(hw) {
  const variant = runtimeVariant(hw);
  const ram = hw.ramGB || 0;
  const vram = hw.bestVramGB || 0;
  let text = null;
  let textNote = '';
  if (!variant) textNote = 'Bu kompyuter turi uchun lokal AI hozircha yoʻq — bulutdagi AI ishlaydi.';
  else if (hw.appleSilicon) text = ram >= 16 ? 'text-8b' : ram >= 8 ? 'text-4b' : null;
  else if (vram >= 8 && ram >= 12) text = 'text-8b';
  else if (vram >= 4 && ram >= 8) text = 'text-4b';
  if (variant && !text && !textNote) textNote = 'Videokarta kuchsiz — kod AI bulutda tezroq ishlaydi.';
  const textOptional = variant && !text && ram >= 16 ? 'text-4b' : null;
  const image = variant && ram >= 8 ? 'image-sd' : null;
  const tier = text ? 'strong' : image ? 'medium' : 'weak';
  return { variant, tier, text, textOptional, textNote, image, gpu: hw.appleSilicon || (vram >= 4 && hw.vulkan !== false) };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function httpJson({ port, path: p, method = 'GET', headers = {}, body, timeoutMs = 5000, signal, onData }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: p, method, headers: { ...headers, ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}) }, timeout: timeoutMs },
      (res) => {
        if (onData) {
          res.setEncoding('utf8');
          res.on('data', (c) => onData(c, res));
          res.on('end', () => resolve({ status: res.statusCode }));
          res.on('error', reject);
          return;
        }
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          data += c;
          if (data.length > 2_000_000) req.destroy(new Error('Javob juda katta'));
        });
        res.on('end', () => resolve({ status: res.statusCode, text: data }));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('Lokal AI javob bermadi (vaqt tugadi)')));
    req.on('error', reject);
    if (signal) {
      if (signal.aborted) req.destroy(new Error('Bekor qilindi'));
      else signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Bekor qilindi'), { name: 'AbortError' })), { once: true });
    }
    if (body) req.write(body);
    req.end();
  });
}

function cleanEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(LLAMA_|GGML_|SD_)/i.test(k)) continue;
    env[k] = v;
  }
  return env;
}

function threadsFor() {
  const n = os.cpus()?.length || 2;
  return Math.max(1, Math.min(16, Math.floor(n / 2) || 1));
}

/** PID hali ham aynan bizning AI dasturimizmi (boshqa jarayon shu raqamni olgan bo'lishi mumkin)? */
async function isOurProcess(pid, exe) {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    if (process.platform === 'linux') {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
      return cmd.includes(exe) && cmd.includes('--api-key');
    }
    if (process.platform === 'darwin') {
      const out = await run('ps', ['-p', String(pid), '-o', 'command=']);
      return out.includes(exe) && out.includes('--api-key');
    }
    if (process.platform === 'win32') {
      const out = await run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
      return out.toLowerCase().includes(`"${path.basename(exe).toLowerCase()}"`);
    }
  } catch {}
  return false;
}

/** Oldingi (yopilib qolgan) ishga tushirishdan qolgan AI serverini to'xtatadi. */
async function reapStale(pidFile) {
  const rec = readJson(pidFile, null);
  if (!rec?.pid || !rec.exe) return;
  if (await isOurProcess(Number(rec.pid), String(rec.exe))) {
    try {
      process.kill(Number(rec.pid));
    } catch {}
  }
  // Shu orada yangi server ishga tushgan bo'lsa — uning yozuviga tegmaymiz.
  if (readJson(pidFile, null)?.pid === rec.pid) fs.rmSync(pidFile, { force: true });
}

/**
 * @param {object} o
 * @param {string} o.dataDir — ilova ma'lumotlari papkasi (userData)
 * @param {(evt: object) => void} [o.emit] — jarayon hodisalari (UI'ga)
 * @param {object} [o.test] — faqat testlar: { runtimes, models, hardware, allowLocalHttp }
 */
function createLocalAI({ dataDir, emit = () => {}, platform = process.platform, arch = process.arch, test = null }) {
  const root = path.join(dataDir, 'localai');
  const stateFile = path.join(root, 'state.json');
  const runtimes = test?.runtimes || RUNTIMES;
  const runtimeBase = test?.runtimeBase || RUNTIME_BASE;
  const models = test?.models || MODELS;
  let installing = null; // { component, ctrl, progress }
  let hwCache = null;
  let text = null; // { proc, port, key, model, ready, lastUse, timer, starting }
  const imageJobs = new Set();
  // Ilova kutilmaganda yopilib qolsa, AI serveri xotirani band qilib qolmasin: PID yozib boriladi,
  // keyingi ishga tushishda o'sha (aynan bizning dasturimiz bo'lsa) to'xtatiladi.
  const pidFile = path.join(root, 'text-server.json');
  reapStale(pidFile).catch(() => {});

  const state = () => readJson(stateFile, { components: {} });
  const saveState = (s) => writeJson(stateFile, s);

  async function hardware(fresh = false) {
    if (test?.hardware) return { ...test.hardware };
    if (!hwCache || fresh) hwCache = await detectHardware({ platform, arch, dataDir });
    return hwCache;
  }

  function componentFiles(component, s = state()) {
    const c = s.components?.[component];
    if (!c) return null;
    const exe = c.exe && fs.existsSync(c.exe) ? c.exe : null;
    const model = c.modelFile && fs.existsSync(c.modelFile) ? c.modelFile : null;
    return exe && model ? { ...c, exe, modelFile: model } : null;
  }

  async function status() {
    const hw = await hardware();
    const plan = planFor(hw);
    const s = state();
    const comp = (name) => {
      const f = componentFiles(name, s);
      const m = f ? models[f.model] : null;
      return f ? { installed: true, model: f.model, label: m?.label || f.model, variant: f.variant, sizeGB: m ? Math.round((m.size / GB) * 10) / 10 : null, installedAt: f.installedAt } : { installed: false };
    };
    const want = (id, kind) => (id && models[id] ? { id, label: models[id].label, sizeGB: Math.round(((models[id].size + (runtimes[kind]?.[plan.variant]?.size || 0)) / GB) * 10) / 10 } : null);
    return {
      ok: true,
      hardware: hw,
      plan: { ...plan, textInfo: want(plan.text || plan.textOptional, 'llama'), imageInfo: want(plan.image, 'sd') },
      text: { ...comp('text'), running: Boolean(text?.ready), starting: Boolean(text?.starting) },
      image: { ...comp('image'), busy: imageJobs.size > 0 },
      installing: installing ? { component: installing.component, ...installing.progress } : null,
    };
  }

  async function install(component, { model: forceModel } = {}) {
    if (installing) throw new Error('Boshqa yuklab olish davom etyapti');
    if (component !== 'text' && component !== 'image') throw new Error('Nomaʼlum qism');
    const hw = await hardware(true);
    const plan = planFor(hw);
    if (!plan.variant) throw new Error('Bu kompyuter turi uchun lokal AI yoʻq');
    let modelId = plan.image;
    if (component === 'text') {
      const allowedText = [plan.text, plan.textOptional].filter(Boolean);
      modelId = forceModel && allowedText.includes(forceModel) ? forceModel : allowedText[0] || null;
    }
    if (!modelId || !models[modelId]) throw new Error(component === 'text' ? 'Bu kompyuter uchun kod AI bulutda ishlaydi' : 'Rasm AI uchun kamida 8 GB operativ xotira kerak');
    const kind = component === 'text' ? 'llama' : 'sd';
    const rt = runtimes[kind]?.[plan.variant];
    if (!rt) throw new Error('Bu kompyuter turi uchun dastur topilmadi');
    const m = models[modelId];
    const need = (rt.size * 4 + m.size) / GB + 0.5;
    if (hw.freeGB != null && hw.freeGB < need) throw new Error(`Diskda joy yetmaydi: kamida ${Math.ceil(need)} GB boʻsh joy kerak (hozir ${hw.freeGB} GB)`);

    const ctrl = new AbortController();
    const totalBytes = rt.size + m.size;
    installing = { component, ctrl, progress: { phase: 'start', percent: 0, received: 0, total: totalBytes, speed: 0, eta: null, step: 'runtime' } };
    const push = (p) => {
      installing.progress = { ...installing.progress, ...p };
      emit({ type: 'install-progress', component, ...installing.progress });
    };
    push({ phase: 'start' });
    try {
      // 1) Dastur (runtime)
      const rtDir = path.join(root, 'runtimes', `${kind}-${plan.variant}`);
      let exe = findFile(rtDir, RUNTIME_EXE[kind]);
      const stamp = readJson(path.join(rtDir, '.ok.json'), null);
      if (!exe || stamp?.sha256 !== rt.sha256) {
        const archive = path.join(root, 'downloads', rt.file);
        await download({
          url: runtimeBase[kind] + rt.file,
          dest: archive,
          sha256: rt.sha256,
          size: rt.size,
          signal: ctrl.signal,
          allowLocalHttp: Boolean(test?.allowLocalHttp),
          onProgress: (p) => push({ step: 'runtime', phase: 'download', received: p.received, speed: p.speed, eta: p.total ? Math.round(((totalBytes - p.received) / Math.max(1, p.speed)) || 0) : null, percent: Math.round((p.received / totalBytes) * 1000) / 10 }),
        });
        push({ step: 'runtime', phase: 'extract' });
        fs.rmSync(rtDir, { recursive: true, force: true });
        extractArchive(archive, rtDir);
        fs.rmSync(archive, { force: true });
        exe = findFile(rtDir, RUNTIME_EXE[kind]);
        if (!exe) throw new Error('Dastur fayli arxivda topilmadi');
        if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
        writeJson(path.join(rtDir, '.ok.json'), { sha256: rt.sha256, at: new Date().toISOString() });
      }
      // 2) Model
      const modelFile = path.join(root, 'models', m.file);
      await download({
        url: m.url,
        dest: modelFile,
        sha256: m.sha256,
        size: m.size,
        signal: ctrl.signal,
        allowLocalHttp: Boolean(test?.allowLocalHttp),
        onProgress: (p) => push({ step: 'model', phase: 'download', received: rt.size + p.received, speed: p.speed, eta: p.eta, percent: Math.round(((rt.size + p.received) / totalBytes) * 1000) / 10 }),
      });
      const s = state();
      s.components = s.components || {};
      s.components[component] = { model: modelId, variant: plan.variant, exe, modelFile, installedAt: new Date().toISOString() };
      saveState(s);
      push({ phase: 'done', percent: 100, received: totalBytes, eta: 0 });
      return { ok: true, component, model: modelId };
    } catch (err) {
      const cancelled = err instanceof DownloadError && err.code === 'cancelled';
      push({ phase: cancelled ? 'cancelled' : 'error', error: cancelled ? 'Bekor qilindi — keyinroq qolgan joyidan davom etadi' : String(err?.message || err) });
      throw err;
    } finally {
      installing = null;
    }
  }

  function cancelInstall() {
    if (!installing) return false;
    installing.ctrl.abort();
    return true;
  }

  async function remove(component) {
    if (component === 'text') await stopText();
    const s = state();
    const c = s.components?.[component];
    if (!c) return { ok: true };
    const other = Object.entries(s.components).find(([k, v]) => k !== component && v.modelFile === c.modelFile);
    if (!other && c.modelFile) fs.rmSync(c.modelFile, { force: true });
    const rtDir = c.exe ? path.dirname(c.exe) : null;
    const sameRt = Object.entries(s.components).some(([k, v]) => k !== component && v.exe && rtDir && v.exe.startsWith(rtDir));
    if (rtDir && !sameRt && rtDir.startsWith(path.join(root, 'runtimes'))) {
      const top = path.join(root, 'runtimes', path.relative(path.join(root, 'runtimes'), rtDir).split(path.sep)[0]);
      fs.rmSync(top, { recursive: true, force: true });
    }
    delete s.components[component];
    saveState(s);
    return { ok: true };
  }

  // ---------------- Matn AI (llama-server) ----------------
  async function stopText() {
    const t = text;
    text = null;
    if (!t) return;
    clearTimeout(t.timer);
    try {
      t.proc.kill();
    } catch {}
  }

  function touchText() {
    if (!text) return;
    text.lastUse = Date.now();
    clearTimeout(text.timer);
    text.timer = setTimeout(() => {
      if (text && Date.now() - text.lastUse >= IDLE_MS) stopText();
    }, IDLE_MS + 1000);
    text.timer.unref?.();
  }

  async function startText(files, { lowMem = false } = {}) {
    const m = models[files.model] || {};
    const port = await freePort();
    const key = crypto.randomBytes(24).toString('hex');
    const ctx = lowMem ? 8192 : m.ctx || 8192;
    const args = ['-m', files.modelFile, '--host', '127.0.0.1', '--port', String(port), '--api-key', key, '--no-webui', '-c', String(ctx), '--jinja', '-t', String(threadsFor()), '--parallel', '1'];
    const proc = spawn(files.exe, args, { cwd: path.dirname(files.exe), env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (proc.pid) {
      try {
        writeJson(pidFile, { pid: proc.pid, exe: files.exe, at: Date.now() });
      } catch {}
    }
    let tail = '';
    let spawnError = null;
    const keep = (c) => {
      tail = (tail + String(c)).slice(-4000);
    };
    proc.stdout.on('data', keep);
    proc.stderr.on('data', keep);
    proc.on('error', (e) => {
      spawnError = e;
    });
    const t = { proc, port, key, model: m, modelId: files.model, ready: false, starting: true, lastUse: Date.now(), timer: null };
    text = t;
    proc.on('exit', () => {
      if (text === t) text = null;
      try {
        if (readJson(pidFile, null)?.pid === proc.pid) fs.rmSync(pidFile, { force: true });
      } catch {}
    });
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
      if (spawnError) throw new Error(`Lokal AI ishga tushmadi: ${spawnError.message}`);
      if (proc.exitCode !== null) throw new Error(`Lokal AI ishga tushmadi: ${tail.split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 400)}`);
      try {
        const r = await httpJson({ port, path: '/health', timeoutMs: 2000 });
        if (r.status === 200) {
          t.ready = true;
          t.starting = false;
          touchText();
          return t;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }
    try {
      proc.kill();
    } catch {}
    throw new Error('Lokal AI juda uzoq yuklandi — kompyuter band boʻlishi mumkin');
  }

  let startPromise = null;
  async function ensureText() {
    if (text?.ready && text.proc.exitCode === null) {
      touchText();
      return text;
    }
    if (startPromise) return startPromise;
    const files = componentFiles('text');
    if (!files) throw new Error('Kod AI hali oʻrnatilmagan');
    emit({ type: 'text-starting' });
    startPromise = (async () => {
      try {
        return await startText(files);
      } catch (err) {
        // Xotira yetmagan bo'lishi mumkin — kichikroq kontekst bilan yana bir bor.
        if (text) await stopText();
        return startText(files, { lowMem: true }).catch(async () => {
          if (text) await stopText();
          throw err;
        });
      }
    })().finally(() => {
      startPromise = null;
      emit({ type: 'text-ready', ready: Boolean(text?.ready) });
    });
    return startPromise;
  }

  /**
   * Lokal AI bilan suhbat (oqim). Qaytaradi: { text, ms, model }.
   * @param {{ system: string, messages: {role:string,content:string}[], maxTokens?: number, temperature?: number, onDelta?: (s: string) => void, signal?: AbortSignal }} o
   */
  async function chat({ system, messages, maxTokens = 8192, temperature = 0.6, onDelta, signal }) {
    const t = await ensureText();
    const t0 = Date.now();
    const body = JSON.stringify({
      model: 'local',
      messages: [...(system ? [{ role: 'system', content: String(system) }] : []), ...messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') }))],
      stream: true,
      max_tokens: Math.max(64, Math.min(16000, Number(maxTokens) || 8192)),
      temperature,
      top_p: 0.9,
      ...(t.model?.thinking ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    });
    let out = '';
    let buf = '';
    let status = 0;
    let errBody = '';
    await httpJson({
      port: t.port,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: { Authorization: `Bearer ${t.key}` },
      body,
      timeoutMs: 600000,
      signal,
      onData: (chunk, res) => {
        status = res.statusCode;
        touchText();
        if (status !== 200) {
          errBody += chunk;
          return;
        }
        buf += chunk;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') continue;
          try {
            const j = JSON.parse(data);
            const piece = j?.choices?.[0]?.delta?.content || '';
            if (piece) {
              out += piece;
              onDelta?.(piece);
            }
          } catch {}
        }
      },
    });
    if (status !== 200) throw new Error(`Lokal AI xatosi (${status}): ${errBody.slice(0, 200)}`);
    const clean = out.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    return { text: clean, ms: Date.now() - t0, model: t.modelId };
  }

  // ---------------- Rasm AI (sd-cli) ----------------
  /**
   * @param {{ prompt: string, width?: number, height?: number, steps?: number, seed?: number, onProgress?: (p: number) => void, signal?: AbortSignal }} o
   * @returns {Promise<{ dataUrl: string, ms: number }>}
   */
  async function image({ prompt, width = 512, height = 512, steps = 4, seed, onProgress, signal }) {
    const files = componentFiles('image');
    if (!files) throw new Error('Rasm AI hali oʻrnatilmagan');
    if (imageJobs.size >= 1) throw new Error('Oldingi rasm hali chizilyapti — biroz kuting');
    // Windows'da dastur argumentlari ANSI kod sahifasida o'qiladi — tavsif ingliz tilida (ASCII) beriladi.
    const clean = String(prompt || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7e]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);
    if (!clean) throw new Error('Rasm tavsifi boʻsh');
    const w = [384, 448, 512, 576, 640, 768].includes(Number(width)) ? Number(width) : 512;
    const h = [384, 448, 512, 576, 640, 768].includes(Number(height)) ? Number(height) : 512;
    const tmpDir = path.join(root, 'tmp');
    fs.mkdirSync(tmpDir, { recursive: true });
    const out = path.join(tmpDir, `rasm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.png`);
    const args = ['-m', files.modelFile, '-p', clean, '-o', out, '-W', String(w), '-H', String(h), '--steps', String(Math.max(1, Math.min(8, Number(steps) || 4))), '--cfg-scale', '1.0', '--sampling-method', 'euler_a', '--seed', String(Number.isInteger(seed) ? seed : Math.floor(Math.random() * 2 ** 31)), '-t', String(threadsFor())];
    const t0 = Date.now();
    const job = {};
    imageJobs.add(job);
    try {
      await new Promise((resolve, reject) => {
        const proc = spawn(files.exe, args, { cwd: path.dirname(files.exe), env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let tail = '';
        const onOut = (c) => {
          const s = String(c);
          tail = (tail + s).slice(-3000);
          const m = s.match(/(\d+)\/(\d+)\s*-\s*[\d.]+\s*(?:s\/it|it\/s)/);
          if (m) onProgress?.(Math.min(99, Math.round((Number(m[1]) / Math.max(1, Number(m[2]))) * 100)));
        };
        proc.stdout.on('data', onOut);
        proc.stderr.on('data', onOut);
        const timer = setTimeout(() => proc.kill(), 10 * 60 * 1000);
        const onAbort = () => proc.kill();
        signal?.addEventListener('abort', onAbort, { once: true });
        proc.on('error', (e) => {
          clearTimeout(timer);
          reject(new Error(`Rasm dasturi ishga tushmadi: ${e.message}`));
        });
        proc.on('exit', (code) => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          if (signal?.aborted) return reject(Object.assign(new Error('Bekor qilindi'), { name: 'AbortError' }));
          if (code === 0 && fs.existsSync(out)) resolve();
          else reject(new Error(`Rasm chizilmadi: ${tail.split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 300)}`));
        });
      });
      const buf = fs.readFileSync(out);
      if (buf.length < 100 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('Rasm fayli notoʻgʻri');
      onProgress?.(100);
      return { dataUrl: `data:image/png;base64,${buf.toString('base64')}`, ms: Date.now() - t0 };
    } finally {
      imageJobs.delete(job);
      fs.rmSync(out, { force: true });
    }
  }

  async function shutdown() {
    cancelInstall();
    await stopText();
  }

  return { isBusy: () => Boolean(installing) || imageJobs.size > 0, status, install, cancelInstall, remove, chat, image, hardware, shutdown, _internal: { ensureText, stopText, get text() { return text; } } };
}

module.exports = { createLocalAI, detectHardware, planFor, runtimeVariant, RUNTIMES, MODELS };
