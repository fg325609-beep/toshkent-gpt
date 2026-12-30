'use client';

// ============================================================
// v3.2.0: Kod bo'limi BRAUZERDA — ilovasiz, lekin baribir foydalanuvchining
// o'z kompyuterida ishlaydigan asboblar:
//   - papka: foydalanuvchi tanlagan BITTA papka (Chrome/Edge, File System Access API):
//     ko'rish, qidirish, o'qish, yozish, saralash, "savat"ga olish;
//   - run_js: hisob-kitob va fayl tayyorlash — internetsiz, alohida (sandbox) Worker'da;
//   - device_info: brauzer aytib bera oladigan kompyuter ma'lumoti.
// O'zgartiruvchi amallardan oldin sahifaning o'zida ruxsat so'raladi (ask).
// ============================================================

import { deviceInfo } from '@/lib/code-runtime';

const MB = 1048576;
const SKIP_DIRS = new Set(['node_modules', '.git', '$RECYCLE.BIN', 'System Volume Information']);
const TRASH = 'ToshkentGPT savati';
const READ_LIMIT = 300 * 1024;

export const canPickFolder = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' && window.isSecureContext;

export function humanSize(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  if (n < 1024 * MB) return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
  return `${(n / (1024 * MB)).toFixed(1)} GB`;
}

/** Brauzer va tizim nomi — AI'ga kontekst uchun. */
export function webEnv(folderName = '') {
  const ua = navigator.userAgent || '';
  const plat = navigator.userAgentData?.platform || navigator.platform || '';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(plat) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const osName = ios ? 'iOS' : android ? 'Android' : /Win/i.test(plat + ua) ? 'Windows' : /Mac/i.test(plat + ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux|X11/i.test(plat + ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /YaBrowser/.test(ua) ? 'Yandex' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  const mobile = ios || android;
  return { platform: 'web', osName, browser, mobile, folder: folderName, caps: ['visual', 'net', 'connect', ...(canPickFolder() && !mobile ? ['folder'] : [])] };
}

// ---------------- Yo'llar ----------------
function splitPath(p) {
  const parts = String(p ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((x) => x.trim())
    .filter((x) => x && x !== '.');
  if (parts.some((x) => x === '..')) throw new Error('Yoʻl tanlangan papkadan tashqariga chiqmasin');
  return parts;
}

async function dirAt(root, parts, create = false) {
  let d = root;
  for (const name of parts) d = await d.getDirectoryHandle(name, { create });
  return d;
}

/** "a/b.txt" → { dir, name }. */
async function fileAt(root, path, create = false) {
  const parts = splitPath(path);
  if (!parts.length) throw new Error('Fayl nomi yoʻq');
  const name = parts.pop();
  return { dir: await dirAt(root, parts, create), name, parts };
}

async function isDir(root, path) {
  try {
    await dirAt(root, splitPath(path));
    return true;
  } catch {
    return false;
  }
}

async function exists(dir, name) {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch (e) {
    if (e?.name === 'TypeMismatchError') return true;
  }
  return false;
}

/** Mavjud faylning ustiga yozmaslik uchun: "rasm.png" → "rasm (2).png". */
async function freeName(dir, name) {
  if (!(await exists(dir, name))) return name;
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; i < 1000; i++) {
    const n = `${base} (${i})${ext}`;
    if (!(await exists(dir, n))) return n;
  }
  throw new Error('Boʻsh nom topilmadi');
}

function why(e) {
  if (e?.name === 'NotFoundError') return 'Topilmadi';
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return 'Brauzer ruxsat bermadi';
  if (e?.name === 'TypeMismatchError') return 'Bu fayl emas (yoki papka emas)';
  if (e?.name === 'NoModificationAllowedError' || e?.name === 'InvalidStateError') return 'Fayl boshqa dasturda ochiq';
  if (e?.name === 'QuotaExceededError') return 'Diskda joy yetmadi';
  return String(e?.message || e || 'Xato');
}

/** Bitta faylni ko'chirish: nusxa → hajmini solishtirish → eskisini o'chirish. */
async function moveOne(root, from, to) {
  const src = await fileAt(root, from);
  const fh = await src.dir.getFileHandle(src.name);
  // «Rasmlar/» yoki mavjud papka nomi berilsa — fayl o'z nomi bilan shu papka ichiga tushadi.
  let target = to;
  if (/[\\/]\s*$/.test(String(to)) || (await isDir(root, to))) target = `${to}/${src.name}`;
  const dst = await fileAt(root, target, true);
  const sameDir = await src.dir.isSameEntry(dst.dir);
  if (sameDir && src.name === dst.name) return { from, to, same: true };
  const name = await freeName(dst.dir, dst.name);
  const file = await fh.getFile();
  const nh = await dst.dir.getFileHandle(name, { create: true });
  try {
    const w = await nh.createWritable();
    await file.stream().pipeTo(w);
    const copy = await nh.getFile();
    if (copy.size !== file.size) throw new Error('Nusxa toʻliq chiqmadi');
  } catch (e) {
    await dst.dir.removeEntry(name).catch(() => {});
    throw e;
  }
  await src.dir.removeEntry(src.name);
  return { from, to: [...dst.parts, name].join('/') };
}

// ---------------- run_js: alohida Worker (internetsiz) ----------------
const WORKER_SRC = `self.onmessage=async(e)=>{const{code,files}=e.data;try{
const AF=Object.getPrototypeOf(async function(){}).constructor;const v=await new AF('files',code)(files||{});
let out;try{out=v===undefined?null:JSON.parse(JSON.stringify(v));}catch(_){out=String(v);}
self.postMessage({ok:true,value:out});}catch(err){self.postMessage({ok:false,error:String(err&&err.message||err)});}};`;

export function runSandboxed(code, files = {}, { timeout = 60000, signal } = {}) {
  return new Promise((resolve) => {
    const token = `r${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
    let timer = 0;
    const done = (r) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      signal?.removeEventListener('abort', onAbort);
      frame.remove();
      resolve(r);
    };
    const onAbort = () => done({ ok: false, cancelled: true, error: 'Toʻxtatildi' });
    function onMsg(ev) {
      if (ev.source !== frame.contentWindow || ev.data?.token !== token) return;
      if (ev.data.type === 'ready') frame.contentWindow.postMessage({ token, code, files }, '*');
      else if (ev.data.type === 'result') done(ev.data.result);
    }
    if (signal?.aborted) return resolve({ ok: false, cancelled: true, error: 'Toʻxtatildi' });
    window.addEventListener('message', onMsg);
    signal?.addEventListener('abort', onAbort);
    timer = setTimeout(() => done({ ok: false, error: `Hisob ${Math.round(timeout / 1000)} soniyadan oshib ketdi` }), timeout);
    const src = `var T=${JSON.stringify(token)},W=null;addEventListener('message',function(e){if(!e.data||e.data.token!==T||W)return;
try{W=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER_SRC)}],{type:'text/javascript'})));
W.onmessage=function(m){parent.postMessage({token:T,type:'result',result:m.data},'*')};
W.onerror=function(m){parent.postMessage({token:T,type:'result',result:{ok:false,error:String(m.message||'Xato')}},'*')};
W.postMessage({code:e.data.code,files:e.data.files});}catch(err){parent.postMessage({token:T,type:'result',result:{ok:false,error:String(err)}},'*')}});
parent.postMessage({token:T,type:'ready'},'*');`;
    frame.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>${src.replace(/<\/script/gi, '<\\/script')}</script>`;
    document.body.appendChild(frame);
  });
}

/** run_js natijasidan foydalanuvchiga beriladigan fayllarni ajratadi. */
function takeFiles(value) {
  const list = Array.isArray(value?.files) ? value.files : [];
  const files = list
    .filter((f) => f && typeof f.name === 'string' && f.content !== undefined && f.content !== null)
    .slice(0, 20)
    .map((f) => ({ name: f.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 120) || 'fayl.txt', content: typeof f.content === 'string' ? f.content : JSON.stringify(f.content, null, 2) }));
  if (!files.length) return { files, forAi: value };
  const { files: _drop, ...rest } = value;
  return { files, forAi: { ...rest, files: files.map((f) => ({ name: f.name, size: humanSize(new Blob([f.content]).size) })), note: 'The files are shown to the user with a download button.' } };
}

/**
 * Brauzer asboblari to'plami. Papka shu obyektda saqlanadi (sahifa yopilguncha).
 * ask({ kind: 'folder'|'approve', ... }) — sahifada tugma ko'rsatadi, javobni kutadi.
 */
export function createWebTools({ ask, onFolder }) {
  let root = null;

  async function pick() {
    const r = await ask({ kind: 'folder' });
    if (!r?.ok) return false;
    root = r.handle;
    onFolder?.(root.name);
    return true;
  }

  async function needRoot() {
    if (root) {
      try {
        if ((await root.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
      } catch {}
      root = null;
    }
    return pick();
  }

  const denied = (error = 'Foydalanuvchi ruxsat bermadi') => ({ ok: false, denied: true, error });

  const tools = {
    async device_info() {
      const d = deviceInfo();
      const out = {
        system: navigator.userAgentData?.platform || navigator.platform || '',
        cores: d.cores,
        memoryGB: d.memory ? `${d.memory}${d.memory >= 8 ? ' or more (browser limit)' : ''}` : 'unknown',
        graphics: d.gpu || 'unknown',
        screen: `${window.screen.width}×${window.screen.height}`,
      };
      try {
        const b = await navigator.getBattery?.();
        if (b) out.battery = `${Math.round(b.level * 100)}%${b.charging ? ', charging' : ''}`;
      } catch {}
      const c = navigator.connection;
      if (c?.downlink) out.internet = `~${c.downlink} Mbit/s, ${c.effectiveType}`;
      out.note = 'A browser cannot see running programs, disks or settings — the computer app can.';
      return { ok: true, result: out };
    },

    async run_js(args, { signal }) {
      const files = {};
      const wanted = Array.isArray(args.files) ? args.files.slice(0, 40) : [];
      if (wanted.length) {
        if (!canPickFolder()) return { ok: false, error: 'Folders cannot be opened in this browser' };
        if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
        for (const p of wanted) {
          const { dir, name } = await fileAt(root, p);
          const f = await (await dir.getFileHandle(name)).getFile();
          if (f.size > 20 * MB) return { ok: false, error: `${p}: file is larger than 20 MB` };
          files[p] = await f.text();
        }
      }
      const r = await runSandboxed(String(args.code || ''), files, { signal });
      if (!r.ok) return r;
      const { files: out, forAi } = takeFiles(r.value);
      return { ok: true, result: forAi, files: out };
    },

    async list_dir(args) {
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const parts = splitPath(args.path);
      if (parts[0] && parts[0] === root.name && !(await isDir(root, parts[0]))) parts.shift();
      const dir = await dirAt(root, parts);
      const entries = [];
      let total = 0;
      for await (const [name, h] of dir.entries()) {
        total += 1;
        if (entries.length >= 800) continue;
        if (h.kind === 'directory') entries.push({ name, type: 'dir' });
        else {
          try {
            const f = await h.getFile();
            entries.push({ name, type: 'file', size: humanSize(f.size), modified: new Date(f.lastModified).toISOString().slice(0, 10) });
          } catch {
            entries.push({ name, type: 'file' });
          }
        }
      }
      entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
      return { ok: true, result: { folder: [root.name, ...parts].join('/'), total, entries } };
    },

    async find_files(args, { signal }) {
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const pat = String(args.pattern || '').trim();
      const re = pat ? new RegExp(/[*?]/.test(pat) ? `^${pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$` : pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
      const min = Math.max(0, Number(args.minSizeMB) || 0) * MB;
      const max = Math.min(300, Math.max(1, Math.round(Number(args.maxResults) || 100)));
      const hits = [];
      let seen = 0;
      const until = Date.now() + 25000;
      let partial = false;
      async function walk(dir, prefix, depth) {
        for await (const [name, h] of dir.entries()) {
          if (signal?.aborted || Date.now() > until || seen > 40000) {
            partial = true;
            return;
          }
          if (h.kind === 'directory') {
            if (depth < 14 && !SKIP_DIRS.has(name)) await walk(h, `${prefix}${name}/`, depth + 1).catch(() => {});
            continue;
          }
          seen += 1;
          if (re && !re.test(name)) continue;
          const f = await h.getFile().catch(() => null);
          if (!f || f.size < min) continue;
          hits.push({ path: `${prefix}${name}`, bytes: f.size, modified: new Date(f.lastModified).toISOString().slice(0, 10) });
        }
      }
      await walk(root, '', 0);
      if (min) hits.sort((a, b) => b.bytes - a.bytes);
      return { ok: true, result: { folder: root.name, found: hits.length, ...(partial ? { partial: true } : {}), results: hits.slice(0, max).map((x) => ({ path: x.path, size: humanSize(x.bytes), modified: x.modified })) } };
    },

    async read_file(args) {
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const { dir, name } = await fileAt(root, args.path);
      const f = await (await dir.getFileHandle(name)).getFile();
      const buf = new Uint8Array(await f.slice(0, READ_LIMIT).arrayBuffer());
      if (buf.subarray(0, 4000).some((b) => b === 0)) return { ok: false, error: 'Bu matnli fayl emas (rasm, video yoki dastur fayli)' };
      return { ok: true, result: { path: args.path, size: humanSize(f.size), truncated: f.size > READ_LIMIT, text: new TextDecoder().decode(buf) } };
    },

    async write_file(args) {
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const content = String(args.content ?? '');
      const parts = splitPath(args.path);
      const there = await fileAt(root, args.path)
        .then(({ dir, name }) => exists(dir, name))
        .catch(() => false);
      const yes = await ask({ kind: 'approve', title: there ? 'Bu faylni yangilashga ruxsat berasizmi?' : 'Bu faylni yaratishga ruxsat berasizmi?', lines: [[root.name, ...parts].join('/')], detail: content.slice(0, 1500), warn: there });
      if (!yes?.ok) return denied();
      const { dir, name } = await fileAt(root, args.path, true);
      const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await w.write(content);
      await w.close();
      return { ok: true, result: { path: args.path, created: !there, size: humanSize(new Blob([content]).size) } };
    },

    async move_files(args, { signal }) {
      const moves = (Array.isArray(args.moves) ? args.moves : []).filter((m) => m?.from && m?.to).slice(0, 500);
      if (!moves.length) return { ok: false, error: 'moves is empty' };
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const yes = await ask({ kind: 'approve', title: `${moves.length} ta faylni joylashga ruxsat berasizmi?`, note: args.explanation, lines: moves.map((m) => `${m.from}  →  ${m.to}`) });
      if (!yes?.ok) return denied();
      return batch(moves, signal, (m) => moveOne(root, m.from, m.to), (m) => m.from);
    },

    async delete_files(args, { signal }) {
      const paths = (Array.isArray(args.paths) ? args.paths : []).map(String).filter(Boolean).slice(0, 500);
      if (!paths.length) return { ok: false, error: 'paths is empty' };
      if (!(await needRoot())) return denied('Foydalanuvchi papka tanlamadi');
      const yes = await ask({ kind: 'approve', title: `${paths.length} ta faylni savatga olishga ruxsat berasizmi?`, note: `«${TRASH}» papkasiga oʻtadi — kerak boʻlsa qaytarib olasiz.`, lines: paths, warn: true });
      if (!yes?.ok) return denied();
      return batch(paths, signal, (p) => moveOne(root, p, `${TRASH}/${splitPath(p).join('/')}`), (p) => p);
    },
  };

  async function batch(list, signal, fn, label) {
    let done = 0;
    const failed = [];
    for (const it of list) {
      if (signal?.aborted) break;
      try {
        await fn(it);
        done += 1;
      } catch (e) {
        failed.push({ path: label(it), error: why(e) });
      }
    }
    if (!done && failed.length) return { ok: false, error: `Hech biri bajarilmadi. ${failed[0].path}: ${failed[0].error}` };
    return { ok: true, result: { done, failed: failed.slice(0, 30), ...(signal?.aborted ? { stopped: true } : {}) } };
  }

  return {
    names: new Set(Object.keys(tools)),
    folderName: () => root?.name || '',
    pick,
    async run(name, args, opts = {}) {
      const fn = tools[name];
      if (!fn) return { ok: false, error: `Bu amal brauzerda ishlamaydi: ${name}` };
      try {
        return await fn(args || {}, opts);
      } catch (e) {
        return { ok: false, error: why(e) };
      }
    },
  };
}
