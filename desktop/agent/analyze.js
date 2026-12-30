'use strict';

// ============================================================
// Fayl tahlili KOMPYUTERDA (ilova versiyasi 1.1.0): CSV/TSV, Excel (.xlsx),
// JSON, matn. AI'ga butun fayl emas, faqat qisqa xulosa (ustunlar, sonlar
// statistikasi, eng ko'p uchraydigan qiymatlar, bir necha namunaviy qator)
// yuboriladi — ma'lumot kompyuterda qoladi, AI'ga yuk kam tushadi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const { zipEntries } = require('./archive');

const MAX_BYTES = 60 * 1024 * 1024;
const MAX_ROWS = 200000;
const clip = (s, n = 60) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

function parseDelimited(text, delim) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      if (rows.length >= MAX_ROWS) break;
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function detectDelim(line) {
  const c = { ',': 0, ';': 0, '\t': 0, '|': 0 };
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (!q && ch in c) c[ch]++;
  }
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : ',';
}

function toNumber(v) {
  const s = String(v ?? '').trim().replace(/[\s\u00a0]/g, '');
  if (!s || !/^[-+]?(\d+([.,]\d+)*)$/.test(s)) return null;
  let t = s;
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const round = (n) => (Math.abs(n) >= 1000 ? Math.round(n * 100) / 100 : Math.round(n * 10000) / 10000);

function tableSummary(rows, extra = {}) {
  if (!rows.length) return { type: 'table', rows: 0, columns: 0, ...extra };
  const header = rows[0].map((h, i) => clip(h || `Ustun ${i + 1}`, 40));
  const body = rows.slice(1);
  const columns = header.map((name, ci) => {
    const vals = body.map((r) => r[ci]).filter((v) => v !== undefined && String(v).trim() !== '');
    const nums = [];
    for (const v of vals) {
      const n = toNumber(v);
      if (n !== null) nums.push(n);
    }
    const col = { name, filled: vals.length, empty: body.length - vals.length };
    if (vals.length && nums.length / vals.length >= 0.9) {
      nums.sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      Object.assign(col, {
        type: 'son',
        min: round(nums[0]),
        max: round(nums[nums.length - 1]),
        mean: round(sum / nums.length),
        median: round(nums[Math.floor(nums.length / 2)]),
        sum: round(sum),
      });
    } else {
      const counts = new Map();
      for (const v of vals.slice(0, 100000)) {
        const k = clip(String(v).trim(), 50);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      Object.assign(col, {
        type: /^\d{4}-\d{2}-\d{2}/.test(String(vals[0] || '')) || /^\d{2}\.\d{2}\.\d{4}/.test(String(vals[0] || '')) ? 'sana' : 'matn',
        unique: counts.size,
        top: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([value, count]) => ({ value, count })),
      });
    }
    return col;
  });
  return {
    type: 'table',
    rows: body.length,
    columns: header.length,
    columnStats: columns.slice(0, 40),
    sample: body.slice(0, 5).map((r) => r.slice(0, 12).map((c) => clip(c, 40))),
    ...extra,
  };
}

function colIndex(ref) {
  const letters = String(ref || '').replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function xmlText(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
}

function readXlsx(buf) {
  const z = zipEntries(buf);
  const get = (n) => (z.has(n) ? z.get(n)().toString('utf8') : '');
  const wb = get('xl/workbook.xml');
  const rels = get('xl/_rels/workbook.xml.rels');
  const sheets = [...wb.matchAll(/<sheet\b[^>]*\bname="([^"]*)"[^>]*\br:id="([^"]*)"/g)].map((m) => ({ name: xmlText(m[1]), rid: m[2] }));
  const relMap = new Map([...rels.matchAll(/<Relationship\b[^>]*\bId="([^"]*)"[^>]*\bTarget="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1]));
  const first = sheets[0];
  let target = first ? relMap.get(first.rid) || 'worksheets/sheet1.xml' : 'worksheets/sheet1.xml';
  target = target.replace(/^\/?xl\//, '');
  const xml = get(`xl/${target}`) || get('xl/worksheets/sheet1.xml');
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const inner = cm[2] || '';
      const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
      const t = (attrs.match(/\bt="([^"]+)"/) || [])[1];
      const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = xmlText((inner.match(/<is>([\s\S]*?)<\/is>/) || [])[1]);
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      else val = v !== undefined ? xmlText(v) : '';
      const idx = ref ? colIndex(ref) : row.length;
      if (idx >= 0 && idx < 200) row[idx] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
    if (rows.length >= MAX_ROWS) break;
  }
  return { rows, sheets: sheets.map((s) => s.name).slice(0, 20) };
}

function describeJson(v, depth = 0) {
  if (Array.isArray(v)) return { type: 'massiv', length: v.length, item: v.length && depth < 3 ? describeJson(v[0], depth + 1) : null };
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    return { type: 'obyekt', keys: keys.slice(0, 30), ...(depth < 2 ? { fields: Object.fromEntries(keys.slice(0, 12).map((k) => [k, describeJson(v[k], depth + 1)])) } : {}) };
  }
  return { type: typeof v, example: clip(v, 40) };
}

function textSummary(text) {
  const lines = text.split(/\r?\n/);
  const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
  const counts = new Map();
  for (const w of words.slice(0, 500000)) counts.set(w, (counts.get(w) || 0) + 1);
  return {
    type: 'matn',
    lines: lines.length,
    words: words.length,
    chars: text.length,
    topWords: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w, c]) => `${w} (${c})`),
    preview: lines.slice(0, 12).map((l) => clip(l, 160)),
  };
}

/** Faylni tahlil qiladi va qisqa xulosa qaytaradi. */
function analyzeFile(file) {
  const st = fs.statSync(file);
  if (!st.isFile()) throw new Error('Bu fayl emas');
  if (st.size > MAX_BYTES) throw new Error(`Fayl juda katta (${Math.round(st.size / 1048576)} MB) — 60 MB gacha`);
  const ext = path.extname(file).toLowerCase();
  const base = { file: path.basename(file), sizeKB: Math.round(st.size / 1024) };
  if (ext === '.xlsx' || ext === '.xlsm') {
    const { rows, sheets } = readXlsx(fs.readFileSync(file));
    return { ...base, ...tableSummary(rows, { sheets }) };
  }
  if (ext === '.xls') throw new Error('Eski .xls formati — Excel’da .xlsx qilib saqlang');
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (ext === '.csv' || ext === '.tsv') {
    const delim = ext === '.tsv' ? '\t' : detectDelim(text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : 2000));
    return { ...base, delimiter: delim === '\t' ? 'TAB' : delim, ...tableSummary(parseDelimited(text, delim)) };
  }
  if (ext === '.json') {
    const data = JSON.parse(text);
    if (Array.isArray(data) && data.length && data[0] && typeof data[0] === 'object' && !Array.isArray(data[0])) {
      const keys = [...new Set(data.slice(0, 200).flatMap((o) => Object.keys(o || {})))].slice(0, 60);
      const rows = [keys, ...data.slice(0, MAX_ROWS).map((o) => keys.map((k) => (o?.[k] !== null && typeof o?.[k] === 'object' ? JSON.stringify(o[k]) : o?.[k] ?? '')))];
      return { ...base, ...tableSummary(rows) };
    }
    return { ...base, type: 'json', structure: describeJson(data) };
  }
  return { ...base, ...textSummary(text) };
}

const ANALYZE_EXT = /\.(csv|tsv|xlsx|xlsm|json|txt|md|log)$/i;

module.exports = { analyzeFile, parseDelimited, toNumber, readXlsx, ANALYZE_EXT };
