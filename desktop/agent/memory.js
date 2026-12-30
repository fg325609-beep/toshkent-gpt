'use strict';

// ============================================================
// Kompyuterdagi xotira (ilova versiyasi 1.1.0).
//
// AI eslab qolgan narsalar (foydalanuvchi haqida faktlar, eslatmalar,
// fayl tahlillarining qisqa xulosasi) KOMPYUTERDA SHIFRLANGAN holda
// saqlanadi: Windows — DPAPI, macOS — Keychain, Linux — Secret Service
// (Electron safeStorage). Bular bo'lmasa — ilova papkasidagi tasodifiy
// kalit bilan AES-256-GCM. Akkaunt bilan sinxronlash (telefonda ham
// eslab qolishi uchun) saytdagi /api/memory orqali bo'ladi — u yerda ham
// shifrlangan holda turadi.
//
// Har bir yozuv: { id, text, kind: 'fakt'|'eslatma'|'tahlil', createdAt,
// updatedAt, deleted? } — o'chirilganlar ham "deleted" belgisi bilan
// 30 kun turadi (boshqa qurilmada qayta paydo bo'lmasligi uchun).
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_ITEMS = 300;
const MAX_TEXT = 1000;
const KINDS = new Set(['fakt', 'eslatma', 'tahlil']);
const TOMBSTONE_MS = 30 * 24 * 60 * 60 * 1000;

function cleanText(t) {
  return String(t || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]+/g, ' ')
    .replace(/\s+\n/g, '\n')
    .trim()
    .slice(0, MAX_TEXT);
}

function normItem(it) {
  if (!it || typeof it !== 'object') return null;
  const id = String(it.id || '').slice(0, 64);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return null;
  const updatedAt = Number(it.updatedAt) || 0;
  const createdAt = Number(it.createdAt) || updatedAt || Date.now();
  if (it.deleted) return { id, deleted: true, updatedAt: updatedAt || Date.now(), createdAt };
  const text = cleanText(it.text);
  if (!text) return null;
  return { id, text, kind: KINDS.has(it.kind) ? it.kind : 'eslatma', createdAt, updatedAt: updatedAt || createdAt };
}

/** Ikki ro'yxatni birlashtiradi: har bir ID bo'yicha eng yangi (updatedAt) yozuv yutadi. */
function mergeItems(a = [], b = []) {
  const map = new Map();
  for (const raw of [...a, ...b]) {
    const it = normItem(raw);
    if (!it) continue;
    const cur = map.get(it.id);
    if (!cur || it.updatedAt > cur.updatedAt || (it.updatedAt === cur.updatedAt && it.deleted && !cur.deleted)) map.set(it.id, it);
  }
  const now = Date.now();
  const list = [...map.values()].filter((it) => !it.deleted || now - it.updatedAt < TOMBSTONE_MS);
  const live = list.filter((it) => !it.deleted).sort((x, y) => y.updatedAt - x.updatedAt);
  const dead = list.filter((it) => it.deleted);
  return [...live.slice(0, MAX_ITEMS), ...dead.slice(0, MAX_ITEMS)];
}

/** Matnga eng mos yozuvlar (oddiy so'z mosligi) — AI'ga kontekst sifatida. */
function relevant(items, query, { limit = 8, maxChars = 1500 } = {}) {
  const live = items.filter((it) => !it.deleted);
  const words = new Set(
    String(query || '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2)
  );
  const scored = live.map((it) => {
    const t = it.text.toLowerCase();
    let score = it.kind === 'fakt' ? 0.5 : 0;
    for (const w of words) if (t.includes(w)) score += 1;
    return { it, score };
  });
  scored.sort((x, y) => y.score - x.score || y.it.updatedAt - x.it.updatedAt);
  const out = [];
  let used = 0;
  for (const { it, score } of scored) {
    if (out.length >= limit) break;
    if (score <= 0 && out.length >= 3) break;
    if (used + it.text.length > maxChars) continue;
    out.push(it);
    used += it.text.length;
  }
  return out;
}

/**
 * @param {object} o
 * @param {string} o.file — shifrlangan fayl yo'li (userData ichida)
 * @param {{ isEncryptionAvailable: () => boolean, encryptString: (s: string) => Buffer, decryptString: (b: Buffer) => string, getSelectedStorageBackend?: () => string }} [o.safeStorage]
 */
function createMemory({ file, safeStorage = null }) {
  const keyFile = `${file}.key`;
  let cache = null;

  function osCryptoOk() {
    try {
      if (!safeStorage?.isEncryptionAvailable?.()) return false;
      // Linux'da kalitlar ombori bo'lmasa Electron oddiy matn bilan "shifrlaydi" — bunga ishonmaymiz.
      if (process.platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text') return false;
      return true;
    } catch {
      return false;
    }
  }

  function localKey() {
    try {
      const k = fs.readFileSync(keyFile);
      if (k.length === 32) return k;
    } catch {}
    const k = crypto.randomBytes(32);
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, k, { mode: 0o600 });
    return k;
  }

  function encrypt(json) {
    if (osCryptoOk()) return Buffer.concat([Buffer.from('TGM1S'), safeStorage.encryptString(json)]);
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', localKey(), iv);
    const body = Buffer.concat([c.update(json, 'utf8'), c.final()]);
    return Buffer.concat([Buffer.from('TGM1A'), iv, c.getAuthTag(), body]);
  }

  function decrypt(buf) {
    const tag = buf.subarray(0, 5).toString('latin1');
    if (tag === 'TGM1S') return safeStorage.decryptString(buf.subarray(5));
    if (tag === 'TGM1A') {
      const iv = buf.subarray(5, 17);
      const authTag = buf.subarray(17, 33);
      const d = crypto.createDecipheriv('aes-256-gcm', localKey(), iv);
      d.setAuthTag(authTag);
      return Buffer.concat([d.update(buf.subarray(33)), d.final()]).toString('utf8');
    }
    throw new Error('Nomaʼlum xotira formati');
  }

  function load() {
    if (cache) return cache;
    try {
      const data = JSON.parse(decrypt(fs.readFileSync(file)));
      cache = { items: mergeItems(data.items || []), syncedAt: Number(data.syncedAt) || 0, sync: data.sync !== false };
    } catch {
      cache = { items: [], syncedAt: 0, sync: true };
    }
    return cache;
  }

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, encrypt(JSON.stringify(cache)), { mode: 0o600 });
    fs.renameSync(tmp, file);
  }

  return {
    encrypted: () => (osCryptoOk() ? 'os' : 'app'),
    list({ includeDeleted = false } = {}) {
      const { items } = load();
      return includeDeleted ? items.slice() : items.filter((it) => !it.deleted);
    },
    add({ text, kind = 'eslatma' } = {}) {
      const t = cleanText(text);
      if (!t) throw new Error('Boʻsh yozuv');
      const st = load();
      const dup = st.items.find((it) => !it.deleted && it.text.toLowerCase() === t.toLowerCase());
      if (dup) return dup;
      const now = Date.now();
      const it = { id: crypto.randomBytes(9).toString('base64url'), text: t, kind: KINDS.has(kind) ? kind : 'eslatma', createdAt: now, updatedAt: now };
      st.items = mergeItems([it], st.items);
      save();
      return it;
    },
    remove(id) {
      const st = load();
      const cur = st.items.find((it) => it.id === id);
      if (!cur) return false;
      st.items = mergeItems([{ id, deleted: true, updatedAt: Date.now(), createdAt: cur.createdAt }], st.items);
      save();
      return true;
    },
    clear() {
      const st = load();
      const now = Date.now();
      st.items = mergeItems(
        st.items.filter((it) => !it.deleted).map((it) => ({ id: it.id, deleted: true, updatedAt: now, createdAt: it.createdAt })),
        st.items
      );
      save();
      return true;
    },
    /** Serverdan kelgan ro'yxat bilan birlashtirish (sinxronlash). */
    apply(remote = [], { syncedAt = Date.now() } = {}) {
      const st = load();
      st.items = mergeItems(st.items, Array.isArray(remote) ? remote : []);
      st.syncedAt = syncedAt;
      save();
      return st.items.filter((it) => !it.deleted);
    },
    relevant(query, opts) {
      return relevant(load().items, query, opts);
    },
    getSync: () => load().sync !== false,
    setSync(on) {
      const st = load();
      st.sync = Boolean(on);
      save();
      return st.sync;
    },
    syncedAt: () => load().syncedAt,
    _reset() {
      cache = null;
    },
  };
}

module.exports = { createMemory, mergeItems, relevant, normItem, MAX_ITEMS };
