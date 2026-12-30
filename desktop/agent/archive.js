'use strict';

// ============================================================
// Arxivlarni ochish (.zip va .tar.gz) — qo'shimcha kutubxonasiz.
// Xavfsizlik: hech bir fayl ko'rsatilgan papkadan tashqariga chiqa
// olmaydi ("zip-slip"), absolyut yo'llar va ".." rad etiladi, havolalar
// (symlink) faqat papka ichidagi faylga ko'rsatsa yaratiladi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX_FILES = 5000;
const MAX_TOTAL = 3 * 1024 * 1024 * 1024; // ochilgan hajm cheklovi (3 GB)

function safeTarget(destRoot, name) {
  const clean = String(name || '').replace(/\\/g, '/');
  if (!clean || clean.includes('\0')) return null;
  if (clean.startsWith('/') || /^[a-zA-Z]:/.test(clean)) return null;
  const parts = clean.split('/').filter((p) => p && p !== '.');
  if (!parts.length || parts.some((p) => p === '..')) return null;
  const target = path.resolve(destRoot, ...parts);
  const root = path.resolve(destRoot);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

function writeFile(target, data, mode) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
  if (process.platform !== 'win32' && mode) {
    try {
      fs.chmodSync(target, mode & 0o777);
    } catch {}
  }
}

function makeLink(destRoot, target, linkName) {
  if (process.platform === 'win32') return false;
  const resolved = path.resolve(path.dirname(target), linkName);
  const root = path.resolve(destRoot);
  if (!resolved.startsWith(root + path.sep)) return false; // papkadan tashqariga ko'rsatadi — o'tkazamiz
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    fs.rmSync(target, { force: true });
  } catch {}
  fs.symlinkSync(linkName, target);
  return true;
}

// ---------------- ZIP ----------------
function extractZip(file, destRoot) {
  const buf = fs.readFileSync(file);
  // End of Central Directory yozuvini oxiridan izlaymiz.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP fayl buzilgan (EOCD topilmadi)');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || ptr === 0xffffffff) throw new Error('ZIP64 arxivlar qoʻllab-quvvatlanmaydi');
  if (count > MAX_FILES) throw new Error('Arxivda juda koʻp fayl');
  let total = 0;
  const written = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) throw new Error('ZIP fayl buzilgan (markaziy katalog)');
    const flags = buf.readUInt16LE(ptr + 8);
    const method = buf.readUInt16LE(ptr + 10);
    const csize = buf.readUInt32LE(ptr + 20);
    const usize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const extAttr = buf.readUInt32LE(ptr + 38);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;
    if (flags & 0x1) throw new Error('Shifrlangan ZIP qoʻllab-quvvatlanmaydi');

    const isDir = name.endsWith('/');
    const target = safeTarget(destRoot, name);
    if (!target) throw new Error(`Xavfli fayl nomi arxivda: ${name}`);
    if (isDir) {
      fs.mkdirSync(target, { recursive: true });
      continue;
    }
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new Error('ZIP fayl buzilgan (lokal sarlavha)');
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) + 1024 });
    else throw new Error(`ZIP siqish usuli qoʻllab-quvvatlanmaydi: ${method}`);
    if (data.length !== usize) throw new Error(`ZIP fayl buzilgan: ${name}`);
    total += data.length;
    if (total > MAX_TOTAL) throw new Error('Arxiv juda katta');
    const unixMode = (extAttr >>> 16) & 0xffff;
    if ((unixMode & 0o170000) === 0o120000) {
      makeLink(destRoot, target, data.toString('utf8'));
      continue;
    }
    writeFile(target, data, unixMode & 0o777 ? unixMode : 0o644);
    written.push(target);
  }
  return written;
}

/** ZIP ichidagi fayllarni xotirada o'qish (masalan .xlsx tahlili uchun): Map(nom -> () => Buffer). */
function zipEntries(buf, { maxEntrySize = 200 * 1024 * 1024 } = {}) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP fayl buzilgan');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const map = new Map();
  for (let n = 0; n < count && n < MAX_FILES; n++) {
    if (ptr + 46 > buf.length || buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const flags = buf.readUInt16LE(ptr + 8);
    const method = buf.readUInt16LE(ptr + 10);
    const csize = buf.readUInt32LE(ptr + 20);
    const usize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/') || usize > maxEntrySize) continue;
    map.set(name, () => {
      const start = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28);
      const raw = buf.subarray(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: Math.max(usize, 1) + 1024 });
      throw new Error('Qoʻllab-quvvatlanmaydigan siqish usuli');
    });
  }
  return map;
}

// ---------------- TAR.GZ ----------------
function parseOctal(b) {
  const s = b.toString('latin1').replace(/\0.*$/s, '').trim();
  return s ? parseInt(s, 8) : 0;
}

function extractTarGz(file, destRoot) {
  const tar = zlib.gunzipSync(fs.readFileSync(file), { maxOutputLength: MAX_TOTAL });
  let off = 0;
  let longName = null;
  let longLink = null;
  let pax = {};
  let files = 0;
  const written = [];
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    let name = h.toString('utf8', 0, 100).replace(/\0.*$/s, '');
    const mode = parseOctal(h.subarray(100, 108));
    const size = parseOctal(h.subarray(124, 136));
    const type = String.fromCharCode(h[156] || 48);
    let link = h.toString('utf8', 157, 257).replace(/\0.*$/s, '');
    const magic = h.toString('latin1', 257, 263);
    if (magic.startsWith('ustar')) {
      const prefix = h.toString('utf8', 345, 500).replace(/\0.*$/s, '');
      if (prefix) name = `${prefix}/${name}`;
    }
    const dataStart = off + 512;
    const data = tar.subarray(dataStart, dataStart + size);
    off = dataStart + Math.ceil(size / 512) * 512;

    if (type === 'L') {
      longName = data.toString('utf8').replace(/\0.*$/s, '');
      continue;
    }
    if (type === 'K') {
      longLink = data.toString('utf8').replace(/\0.*$/s, '');
      continue;
    }
    if (type === 'x') {
      pax = {};
      for (const line of data.toString('utf8').split('\n')) {
        const m = line.match(/^\d+ ([^=]+)=(.*)$/);
        if (m) pax[m[1]] = m[2];
      }
      continue;
    }
    if (type === 'g') continue;
    if (longName) name = longName;
    if (longLink) link = longLink;
    if (pax.path) name = pax.path;
    if (pax.linkpath) link = pax.linkpath;
    longName = null;
    longLink = null;
    pax = {};

    if (++files > MAX_FILES) throw new Error('Arxivda juda koʻp fayl');
    const target = safeTarget(destRoot, name);
    if (!target) {
      if (name.replace(/\/+$/, '') === '.' || name === './') continue;
      throw new Error(`Xavfli fayl nomi arxivda: ${name}`);
    }
    if (type === '5') {
      fs.mkdirSync(target, { recursive: true });
    } else if (type === '2') {
      makeLink(destRoot, target, link);
    } else if (type === '0' || type === '\0' || type === '7') {
      writeFile(target, data, mode || 0o644);
      written.push(target);
    }
    // qolgan turlar (qurilma, FIFO, qattiq havola) — o'tkazib yuboriladi
  }
  return written;
}

/** Arxivni turiga qarab ochadi. */
function extractArchive(file, destRoot) {
  fs.mkdirSync(destRoot, { recursive: true });
  if (/\.zip$/i.test(file)) return extractZip(file, destRoot);
  if (/\.(tar\.gz|tgz)$/i.test(file)) return extractTarGz(file, destRoot);
  throw new Error('Nomaʼlum arxiv turi');
}

/** Papka ichidan (chuqurligi 3 gacha) shu nomdagi faylni topadi. */
function findFile(root, names, depth = 0) {
  if (depth > 3) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) if (e.isFile() && names.includes(e.name)) return path.join(root, e.name);
  for (const e of entries) {
    if (e.isDirectory()) {
      const hit = findFile(path.join(root, e.name), names, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

module.exports = { extractArchive, extractZip, extractTarGz, zipEntries, findFile, safeTarget };
