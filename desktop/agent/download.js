'use strict';

// ============================================================
// Xavfsiz yuklab olish (v1.1.0 — lokal AI fayllari uchun).
//
//   * faqat HTTPS va faqat ruxsat etilgan manzillar (GitHub, Hugging Face);
//     yo'naltirish (redirect) ham shu ro'yxatdan chiqib keta olmaydi;
//   * har bir fayl SHA-256 bilan tekshiriladi — bitta bayt o'zgargan
//     bo'lsa ham fayl o'chiriladi va ishga tushirilmaydi;
//   * uzilsa — keyingi safar qolgan joyidan davom etadi (.part fayl);
//   * jarayon foizda: { received, total, percent, speed, eta }.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const http = require('node:http');

const ALLOWED_HOSTS = ['github.com', 'githubusercontent.com', 'huggingface.co', 'hf.co'];

function hostAllowed(host, allowed = ALLOWED_HOSTS) {
  const h = String(host || '').toLowerCase();
  return allowed.some((a) => h === a || h.endsWith(`.${a}`));
}

class DownloadError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function hashFile(file, signal) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    const onAbort = () => s.destroy(new DownloadError('cancelled', 'Bekor qilindi'));
    signal?.addEventListener('abort', onAbort, { once: true });
    s.on('data', (c) => h.update(c));
    s.on('error', (e) => {
      signal?.removeEventListener('abort', onAbort);
      reject(e);
    });
    s.on('end', () => {
      signal?.removeEventListener('abort', onAbort);
      resolve(h);
    });
  });
}

/**
 * Faylni yuklab oladi.
 * @param {object} o
 * @param {string} o.url
 * @param {string} o.dest — yakuniy fayl yo'li
 * @param {string} [o.sha256] — kutilgan SHA-256 (hex). Berilmasa — tekshirilmaydi (faqat testlarda).
 * @param {number} [o.size] — kutilgan hajm (bayt)
 * @param {(p: {received:number,total:number,percent:number,speed:number,eta:number|null}) => void} [o.onProgress]
 * @param {AbortSignal} [o.signal]
 * @param {string[]} [o.allowedHosts]
 * @param {boolean} [o.allowLocalHttp] — faqat testlar: http://127.0.0.1
 * @returns {Promise<{ file: string, sha256: string, size: number }>}
 */
async function download(o) {
  const allowed = o.allowedHosts || ALLOWED_HOSTS;
  const part = `${o.dest}.part`;
  fs.mkdirSync(path.dirname(o.dest), { recursive: true });

  // Oldin to'liq yuklangan va to'g'ri bo'lsa — qayta yuklamaymiz.
  if (o.sha256 && fs.existsSync(o.dest)) {
    const h = (await hashFile(o.dest, o.signal)).digest('hex');
    if (h === o.sha256) return { file: o.dest, sha256: h, size: fs.statSync(o.dest).size };
    fs.rmSync(o.dest, { force: true });
  }

  let offset = 0;
  try {
    offset = fs.statSync(part).size;
  } catch {
    offset = 0;
  }
  if (o.size && offset > o.size) {
    fs.rmSync(part, { force: true });
    offset = 0;
  }

  const hash = offset > 0 ? await hashFile(part, o.signal) : crypto.createHash('sha256');
  const res = await openStream(o.url, { allowed, offset, signal: o.signal, allowLocalHttp: o.allowLocalHttp });
  let resumed = offset > 0 && res.statusCode === 206;
  if (offset > 0 && !resumed) {
    // Server davom ettirishni qo'llab-quvvatlamadi — boshidan.
    offset = 0;
  }
  const total = (resumed ? offset : 0) + (Number(res.headers['content-length']) || 0) || o.size || 0;
  if (o.size && total && total !== o.size) {
    res.destroy();
    throw new DownloadError('size', `Fayl hajmi kutilganidan farq qiladi (${total} ≠ ${o.size})`);
  }
  const hashNow = resumed ? hash : crypto.createHash('sha256');
  const out = fs.createWriteStream(part, { flags: resumed ? 'a' : 'w' });

  let received = resumed ? offset : 0;
  const t0 = Date.now();
  const base = received;
  let lastEmit = 0;
  const emit = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < 200) return;
    lastEmit = now;
    const secs = Math.max(0.001, (now - t0) / 1000);
    const speed = (received - base) / secs;
    const percent = total ? Math.min(100, (received / total) * 100) : 0;
    const eta = total && speed > 0 ? Math.max(0, Math.round((total - received) / speed)) : null;
    try {
      o.onProgress?.({ received, total, percent: Math.round(percent * 10) / 10, speed: Math.round(speed), eta });
    } catch {}
  };

  await new Promise((resolve, reject) => {
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      o.signal?.removeEventListener('abort', onAbort);
      if (err) {
        res.destroy();
        out.destroy();
        reject(err);
      } else resolve();
    };
    const onAbort = () => finish(new DownloadError('cancelled', 'Bekor qilindi'));
    if (o.signal?.aborted) return onAbort();
    o.signal?.addEventListener('abort', onAbort, { once: true });
    res.on('data', (chunk) => {
      hashNow.update(chunk);
      received += chunk.length;
      if (o.size && received > o.size) {
        finish(new DownloadError('size', 'Fayl kutilganidan katta — toʻxtatildi'));
        return;
      }
      if (!out.write(chunk)) {
        res.pause();
        out.once('drain', () => res.resume());
      }
      emit();
    });
    res.on('error', (e) => finish(new DownloadError('network', `Tarmoq xatosi: ${e.message}`)));
    res.on('aborted', () => finish(new DownloadError('network', 'Aloqa uzildi — qayta urinib koʻring (qolgan joyidan davom etadi)')));
    res.on('end', () => out.end(() => finish()));
    out.on('error', (e) => finish(new DownloadError('disk', `Diskka yozib boʻlmadi: ${e.message}`)));
  });

  emit(true);
  if (o.size && received !== o.size) throw new DownloadError('size', 'Fayl toʻliq yuklanmadi — qayta urinib koʻring');
  const digest = hashNow.digest('hex');
  if (o.sha256 && digest !== o.sha256) {
    fs.rmSync(part, { force: true });
    throw new DownloadError('checksum', 'Fayl tekshiruvdan oʻtmadi (SHA-256 mos emas) — xavfsizlik uchun oʻchirildi');
  }
  fs.renameSync(part, o.dest);
  return { file: o.dest, sha256: digest, size: received };
}

/** Yo'naltirishlarni o'zimiz kuzatamiz — har bir qadamda manzil tekshiriladi. */
function openStream(url, { allowed, offset = 0, signal, allowLocalHttp = false, hops = 0 }) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      reject(new DownloadError('url', 'Notoʻgʻri manzil'));
      return;
    }
    const local = allowLocalHttp && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
    if (!local) {
      if (u.protocol !== 'https:') return reject(new DownloadError('url', 'Faqat HTTPS manzillar'));
      if (!hostAllowed(u.hostname, allowed)) return reject(new DownloadError('host', `Ruxsat etilmagan manzil: ${u.hostname}`));
    }
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.request(
      u,
      {
        method: 'GET',
        headers: { 'User-Agent': 'ToshkentGPT-Desktop', Accept: '*/*', ...(offset > 0 ? { Range: `bytes=${offset}-` } : {}) },
        timeout: 30000,
      },
      (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (hops >= 8) return reject(new DownloadError('redirect', 'Juda koʻp yoʻnaltirish'));
          const next = new URL(res.headers.location, u).toString();
          openStream(next, { allowed, offset, signal, allowLocalHttp, hops: hops + 1 }).then(resolve, reject);
          return;
        }
        if (code === 416 && offset > 0) {
          // So'ralgan oraliq yo'q (fayl allaqachon to'liq?) — boshidan.
          res.resume();
          openStream(url, { allowed, offset: 0, signal, allowLocalHttp, hops }).then(resolve, reject);
          return;
        }
        if (code !== 200 && code !== 206) {
          res.resume();
          return reject(new DownloadError('http', `Server javobi: ${code}`));
        }
        resolve(res);
      }
    );
    req.on('timeout', () => req.destroy(new DownloadError('network', 'Server javob bermadi (vaqt tugadi)')));
    req.on('error', (e) => reject(e instanceof DownloadError ? e : new DownloadError('network', `Tarmoq xatosi: ${e.message}`)));
    if (signal) {
      if (signal.aborted) req.destroy(new DownloadError('cancelled', 'Bekor qilindi'));
      else signal.addEventListener('abort', () => req.destroy(new DownloadError('cancelled', 'Bekor qilindi')), { once: true });
    }
    req.end();
  });
}

module.exports = { download, hostAllowed, hashFile, DownloadError, ALLOWED_HOSTS };
