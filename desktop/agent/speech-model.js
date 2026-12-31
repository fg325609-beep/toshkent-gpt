'use strict';

// ============================================================
// O'zbekcha nutq modeli (v1.4.0): ism va oddiy buyruqlar kompyuterning o'zida, internetsiz
// tushuniladi. Model: vosk-model-small-uz-0.22 (Apache 2.0, 51 MB, alphacephei.com).
//
//  - Ilova yig'ilayotganda (electron-builder beforePack) yuklab olinib, o'rnatish fayli ichiga solinadi;
//  - biror sabab bilan ichida bo'lmasa — yordamchi birinchi yoqilganda yuklab olinadi.
// Ikkalasida ham SHA-256 tekshiriladi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { download } = require('./download');
const { extractZip } = require('./archive');

const MODEL = {
  id: 'uz-022',
  url: 'https://alphacephei.com/vosk/models/vosk-model-small-uz-0.22.zip',
  host: 'alphacephei.com',
  size: 51061189,
  sha256: 'ffb77328df64f222a3fac6e368e0baff9dc1258f11b6b5ca5deaa82e5f688e6a',
  file: 'nutq-uz-022.tar.gz',
};

/** Papkani .tar.gz qiladi (faqat oddiy fayl va papkalar) — brauzerdagi model o'quvchi shuni kutadi. */
function packTarGz(dir, root, out) {
  const parts = [];
  const header = (name, size, type) => {
    const b = Buffer.alloc(512);
    if (Buffer.byteLength(name) > 99) throw new Error('Nom uzun');
    b.write(name, 0);
    b.write(type === '5' ? '0000755\0' : '0000644\0', 100);
    b.write('0000000\0', 108);
    b.write('0000000\0', 116);
    b.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    b.write('00000000000\0', 136);
    b.write('        ', 148);
    b.write(type, 156);
    b.write('ustar\x0000', 257);
    let sum = 0;
    for (const x of b) sum += x;
    b.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    return b;
  };
  const walk = (d, name) => {
    parts.push(header(`${name}/`, 0, '5'));
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, `${name}/${e.name}`);
      else if (e.isFile()) {
        const data = fs.readFileSync(p);
        parts.push(header(`${name}/${e.name}`, data.length, '0'), data, Buffer.alloc((512 - (data.length % 512)) % 512));
      }
    }
  };
  walk(dir, root);
  parts.push(Buffer.alloc(1024));
  const tmp = `${out}.tmp`;
  fs.writeFileSync(tmp, zlib.gzipSync(Buffer.concat(parts), { level: 6 }));
  fs.renameSync(tmp, out);
}

/** Modelni tayyorlaydi: yuklab oladi, tekshiradi, .tar.gz qiladi. Tayyor bo'lsa — darhol qaytadi. */
async function prepare(dir, { onProgress, signal, source = MODEL, allowLocalHttp = false } = {}) {
  const out = path.join(dir, MODEL.file);
  if (fs.existsSync(out) && fs.statSync(out).size > 1e6) return out;
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, 'model.zip');
  await download({ url: source.url, dest: zip, size: source.size, sha256: source.sha256, allowedHosts: [source.host], allowLocalHttp, signal, onProgress });
  const tmp = path.join(dir, 'ochilgan');
  fs.rmSync(tmp, { recursive: true, force: true });
  extractZip(zip, tmp);
  const inner = fs.readdirSync(tmp).find((n) => fs.existsSync(path.join(tmp, n, 'am', 'final.mdl')));
  if (!inner) throw new Error('Nutq modeli toʻliq emas');
  packTarGz(path.join(tmp, inner), 'model', out);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(zip, { force: true });
  return out;
}

/** O'rnatish fayli bilan kelgan model (bo'lsa). */
function bundled(resourcesPath) {
  const f = path.join(resourcesPath || '', 'nutq', MODEL.file);
  return fs.existsSync(f) ? f : null;
}

module.exports = { MODEL, prepare, bundled, packTarGz };
