// ToshkentGPT desktop 1.1.0 — yangi qismlar testi (Electron'siz, oddiy Node bilan):
//   cd desktop && npm test
// Yuklab olish (SHA-256, davom ettirish, ruxsat etilgan manzillar), arxivni ochish
// (zip-slip himoyasi), fayl tahlili, shifrlangan xotira, lokal AI (soxta dasturlar bilan:
// haqiqiy llama.cpp/stable-diffusion.cpp emas — testlar uchun yozilgan kichik skriptlar).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tgd-v11-'));
process.env.HOME = tmp;
process.env.USERPROFILE = tmp;

const { download, hostAllowed, DownloadError } = require('../agent/download.js');
const { extractArchive, extractZip, extractTarGz, zipEntries, findFile } = require('../agent/archive.js');
const { analyzeFile } = require('../agent/analyze.js');
const { createMemory, mergeItems, relevant } = require('../agent/memory.js');
const { createLocalAI, planFor } = require('../agent/localai.js');
const { classifyPath } = require('../agent/safety.js');

let pass = 0;
let fail = 0;
function ok(cond, name) {
  if (cond) pass++;
  else {
    fail++;
    console.log('  ✗', name);
  }
}
async function throws(fn, check, name) {
  try {
    await fn();
    ok(false, `${name} (xato kutilgan edi)`);
  } catch (e) {
    ok(check(e), `${name}: ${e?.code || ''} ${e?.message || e}`);
  }
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
let fileSeq = 0;
/** Arxivni vaqtinchalik faylga yozadi (extractZip / extractTarGz fayl yo'lini oladi). */
function toFile(buf, ext) {
  const f = path.join(tmp, `arx-${++fileSeq}${ext}`);
  fs.writeFileSync(f, buf);
  return f;
}

// ---------------- Arxiv yasovchilar (faqat test uchun) ----------------
function zipBuild(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = e.symlink ? Buffer.from(e.symlink) : e.data || Buffer.alloc(0);
    const method = e.method === 'deflate' ? 8 : 0;
    const comp = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = zlib.crc32(raw) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const mode = e.symlink ? 0o120777 : e.dir ? 0o40755 : e.mode || 0o100644;
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE((3 << 8) | 20, 4); // unix
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE((mode << 16) >>> 0, 38);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

function tarBuild(entries) {
  const blocks = [];
  for (const e of entries) {
    const h = Buffer.alloc(512);
    h.write(e.name, 0, 100, 'utf8');
    h.write(((e.mode || (e.symlink ? 0o777 : 0o644)) & 0o7777).toString(8).padStart(7, '0'), 100);
    h.write('0000000', 108);
    h.write('0000000', 116);
    const data = e.data || Buffer.alloc(0);
    h.write((e.symlink ? 0 : data.length).toString(8).padStart(11, '0'), 124);
    h.write('00000000000', 136);
    h.write('        ', 148);
    h.write(e.symlink ? '2' : e.dir ? '5' : '0', 156);
    if (e.symlink) h.write(e.symlink, 157, 100, 'utf8');
    h.write('ustar', 257);
    h.write('00', 263);
    let sum = 0;
    for (const b of h) sum += b;
    h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
    blocks.push(h);
    if (!e.symlink && data.length) {
      blocks.push(data, Buffer.alloc((512 - (data.length % 512)) % 512));
    }
  }
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks));
}

function pngBytes() {
  const crcOf = (b) => zlib.crc32(b) >>> 0;
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crcOf(td));
    return Buffer.concat([len, td, c]);
  };
  const W = 32;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(W, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = crypto.randomBytes(W * (1 + W * 3));
  for (let y = 0; y < W; y++) raw[y * (1 + W * 3)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------- Test HTTP serveri ----------------
const files = new Map(); // path -> Buffer
const hits = []; // { path, range }
let slowPaths = new Set();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  hits.push({ path: u.pathname, range: req.headers.range || null });
  if (u.pathname === '/redirect-evil') {
    res.writeHead(302, { location: 'https://evil.example.com/x.bin' });
    return res.end();
  }
  if (u.pathname.startsWith('/redirect/')) {
    res.writeHead(302, { location: u.pathname.replace('/redirect', '') });
    return res.end();
  }
  const body = files.get(u.pathname);
  if (!body) {
    res.writeHead(404);
    return res.end();
  }
  const m = /bytes=(\d+)-/.exec(req.headers.range || '');
  const start = m ? Number(m[1]) : 0;
  const part = body.subarray(start);
  res.writeHead(m ? 206 : 200, { 'content-length': part.length, ...(m ? { 'content-range': `bytes ${start}-${body.length - 1}/${body.length}` } : {}) });
  if (slowPaths.has(u.pathname)) {
    let i = 0;
    const tick = () => {
      if (res.destroyed) return;
      if (i >= part.length) return res.end();
      res.write(part.subarray(i, i + 4096));
      i += 4096;
      setTimeout(tick, 15);
    };
    return tick();
  }
  res.end(part);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

// =================== 1. Yuklab olish ===================
{
  ok(hostAllowed('github.com') && hostAllowed('objects.githubusercontent.com') && hostAllowed('huggingface.co') && hostAllowed('us.aws.cdn.hf.co'), 'ruxsat etilgan manzillar');
  ok(!hostAllowed('evil.com') && !hostAllowed('github.com.evil.com') && !hostAllowed('fakehuggingface.co'), 'begona manzillar rad');

  const data = crypto.randomBytes(300_000);
  files.set('/a.bin', data);
  const dest = path.join(tmp, 'dl', 'a.bin');
  const prog = [];
  const r = await download({ url: `${BASE}/a.bin`, dest, sha256: sha(data), size: data.length, allowLocalHttp: true, onProgress: (p) => prog.push(p) });
  ok(r.sha256 === sha(data) && fs.readFileSync(dest).equals(data), 'yuklandi va SHA-256 mos');
  ok(prog.length >= 1 && prog[prog.length - 1].percent === 100, 'foiz 100 gacha yetdi');
  ok(!fs.existsSync(`${dest}.part`), '.part tozalandi');

  const before = hits.length;
  await download({ url: `${BASE}/a.bin`, dest, sha256: sha(data), size: data.length, allowLocalHttp: true });
  ok(hits.length === before, 'tayyor fayl qayta yuklanmaydi');

  // Davom ettirish (.part bor)
  const dest2 = path.join(tmp, 'dl', 'b.bin');
  files.set('/b.bin', data);
  fs.writeFileSync(`${dest2}.part`, data.subarray(0, 120_000));
  await download({ url: `${BASE}/b.bin`, dest: dest2, sha256: sha(data), size: data.length, allowLocalHttp: true });
  const last = hits.filter((h) => h.path === '/b.bin').pop();
  ok(last?.range === 'bytes=120000-', 'qolgan joyidan davom etdi (Range)');
  ok(fs.readFileSync(dest2).equals(data), 'davom ettirilgan fayl toʻgʻri');

  // Soxta fayl (SHA-256 mos emas) — saqlanmaydi
  const dest3 = path.join(tmp, 'dl', 'c.bin');
  files.set('/c.bin', Buffer.from('soxta'.repeat(1000)));
  await throws(() => download({ url: `${BASE}/c.bin`, dest: dest3, sha256: sha(data), allowLocalHttp: true }), (e) => e instanceof DownloadError && e.code === 'checksum', 'SHA-256 mos emas → rad');
  ok(!fs.existsSync(dest3) && !fs.existsSync(`${dest3}.part`), 'soxta fayl qolmadi');
  await throws(() => download({ url: `${BASE}/a.bin`, dest: path.join(tmp, 'dl', 'd.bin'), sha256: sha(data), size: 12345, allowLocalHttp: true }), (e) => e.code === 'size', 'hajm mos emas → rad');

  // HTTP (testdan tashqari) va begona manzil — rad
  await throws(() => download({ url: `${BASE}/a.bin`, dest: path.join(tmp, 'dl', 'e.bin'), sha256: sha(data) }), (e) => ['url', 'host'].includes(e.code), 'http:// va 127.0.0.1 (oddiy rejimda) → rad');
  await throws(() => download({ url: 'https://evil.example.com/x.bin', dest: path.join(tmp, 'dl', 'f.bin'), sha256: sha(data) }), (e) => e.code === 'host', 'begona sayt → rad');
  await throws(() => download({ url: `${BASE}/redirect-evil`, dest: path.join(tmp, 'dl', 'g.bin'), sha256: sha(data), allowLocalHttp: true }), (e) => ['host', 'url'].includes(e.code), 'begona saytga yoʻnaltirish → rad');
  await download({ url: `${BASE}/redirect/a.bin`, dest: path.join(tmp, 'dl', 'h.bin'), sha256: sha(data), allowLocalHttp: true });
  ok(fs.existsSync(path.join(tmp, 'dl', 'h.bin')), 'ruxsat etilgan yoʻnaltirish ishlaydi');

  // Bekor qilish
  const big = crypto.randomBytes(2_000_000);
  files.set('/big.bin', big);
  slowPaths.add('/big.bin');
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 150);
  await throws(() => download({ url: `${BASE}/big.bin`, dest: path.join(tmp, 'dl', 'big.bin'), sha256: sha(big), size: big.length, signal: ac.signal, allowLocalHttp: true }), (e) => e.code === 'cancelled', 'bekor qilindi');
  ok(fs.existsSync(path.join(tmp, 'dl', 'big.bin.part')), 'bekor qilinganda .part qoladi (keyin davom etadi)');
  slowPaths = new Set();
  await download({ url: `${BASE}/big.bin`, dest: path.join(tmp, 'dl', 'big.bin'), sha256: sha(big), size: big.length, allowLocalHttp: true });
  ok(fs.readFileSync(path.join(tmp, 'dl', 'big.bin')).equals(big), 'bekor qilingandan keyin davom etib tugadi');
}

// =================== 2. Arxiv ===================
{
  const exe = Buffer.from('#!/bin/sh\necho salom\n');
  const zip = zipBuild([
    { name: 'llama-server', data: exe, mode: 0o100755, method: 'deflate' },
    { name: 'lib/ggml-cpu.dll', data: crypto.randomBytes(5000), method: 'store' },
    { name: 'README.md', data: Buffer.from('# salom\n'.repeat(50)), method: 'deflate' },
  ]);
  const zdir = path.join(tmp, 'x-zip');
  extractZip(toFile(zip, '.zip'), zdir);
  ok(fs.readFileSync(path.join(zdir, 'llama-server')).equals(exe), 'zip: fayl ochildi (deflate)');
  ok(fs.readFileSync(path.join(zdir, 'lib', 'ggml-cpu.dll')).length === 5000, 'zip: papka ichidagi fayl (store)');
  if (process.platform !== 'win32') ok((fs.statSync(path.join(zdir, 'llama-server')).mode & 0o111) !== 0, 'zip: ishga tushirish huquqi saqlandi');
  ok(findFile(zdir, ['llama-server', 'llama-server.exe']) === path.join(zdir, 'llama-server'), 'findFile');

  const evilZip = zipBuild([{ name: '../../evil.txt', data: Buffer.from('x') }]);
  await throws(() => extractZip(toFile(evilZip, '.zip'), path.join(tmp, 'x-evil')), () => true, 'zip-slip (../) rad etiladi');
  ok(!fs.existsSync(path.join(tmp, 'evil.txt')), 'arxivdan tashqariga yozilmadi');
  const absZip = zipBuild([{ name: '/etc/evil.txt', data: Buffer.from('x') }]);
  await throws(() => extractZip(toFile(absZip, '.zip'), path.join(tmp, 'x-abs')), () => true, 'mutlaq yoʻl rad etiladi');
  if (process.platform !== 'win32') {
    const linkZip = zipBuild([{ name: 'out', symlink: '../../../etc' }, { name: 'ok.txt', data: Buffer.from('ok') }]);
    extractZip(toFile(linkZip, '.zip'), path.join(tmp, 'x-link'));
    ok(!fs.existsSync(path.join(tmp, 'x-link', 'out')) && fs.existsSync(path.join(tmp, 'x-link', 'ok.txt')), 'zip: tashqariga koʻrsatuvchi symlink yaratilmaydi');
  }

  const tgz = tarBuild([
    { name: 'llama-b13400/', dir: true, mode: 0o755 },
    { name: 'llama-b13400/llama-server', data: exe, mode: 0o755 },
    { name: 'llama-b13400/libllama.so.0', data: crypto.randomBytes(3000), mode: 0o644 },
    { name: 'llama-b13400/libllama.so', symlink: 'libllama.so.0' },
  ]);
  const tdir = path.join(tmp, 'x-tar');
  extractTarGz(toFile(tgz, '.tar.gz'), tdir);
  ok(fs.readFileSync(path.join(tdir, 'llama-b13400', 'llama-server')).equals(exe), 'tar.gz: fayl ochildi');
  if (process.platform !== 'win32') {
    ok(fs.lstatSync(path.join(tdir, 'llama-b13400', 'libllama.so')).isSymbolicLink(), 'tar.gz: ichki symlink');
    const evilTar = tarBuild([{ name: 'a/link', symlink: '/etc/passwd' }, { name: 'a/b.txt', data: Buffer.from('b') }]);
    extractTarGz(toFile(evilTar, '.tar.gz'), path.join(tmp, 'x-tar-evil'));
    let made = true;
    try {
      fs.lstatSync(path.join(tmp, 'x-tar-evil', 'a', 'link'));
    } catch {
      made = false;
    }
    ok(!made && fs.existsSync(path.join(tmp, 'x-tar-evil', 'a', 'b.txt')), 'tar.gz: tashqi symlink yaratilmaydi');
  }
  const evilTar2 = tarBuild([{ name: '../outside.txt', data: Buffer.from('x') }]);
  await throws(() => extractTarGz(toFile(evilTar2, '.tar.gz'), path.join(tmp, 'x-tar-evil2')), () => true, 'tar.gz: ../ rad');
  ok(!fs.existsSync(path.join(tmp, 'outside.txt')), 'tar.gz: tashqariga yozilmadi');
  const zfile = path.join(tmp, 'arch.zip');
  fs.writeFileSync(zfile, zip);
  extractArchive(zfile, path.join(tmp, 'x-auto'));
  ok(fs.existsSync(path.join(tmp, 'x-auto', 'llama-server')), 'extractArchive: kengaytma boʻyicha');
  ok(zipEntries(zip).has('README.md'), 'zipEntries (xotirada)');
}

// =================== 3. Fayl tahlili ===================
{
  const csv = path.join(tmp, 'savdo.csv');
  fs.writeFileSync(csv, '\uFEFFSana;Mahsulot;Soni;Narx\n2026-12-01;Non;10;5000\n2026-12-02;Sut;4;12000\n2026-12-03;Non;7;5000\n2026-12-04;"Choy; qora";2;30000\n');
  const a = analyzeFile(csv);
  ok(a.type === 'table' && a.rows === 4 && a.columns === 4, `CSV jadval: ${a.rows}x${a.columns}`);
  ok(a.delimiter === ';', 'ajratuvchi aniqlandi');
  const soni = a.columnStats.find((c) => c.name === 'Soni');
  ok(soni?.type === 'son' && soni.sum === 23 && soni.max === 10 && soni.min === 2, 'son ustuni statistikasi');
  const mah = a.columnStats.find((c) => c.name === 'Mahsulot');
  ok(mah?.type === 'matn' && mah.top[0].value === 'Non' && mah.top[0].count === 2, 'eng koʻp qiymatlar');
  ok(a.columnStats.find((c) => c.name === 'Sana')?.type === 'sana', 'sana ustuni');
  ok(a.columnStats.some((c) => c.top?.some((t) => t.value === 'Choy; qora')), 'qoʻshtirnoq ichidagi ajratuvchi');

  const wbXml = '<workbook xmlns:r="r"><sheets><sheet name="Hisobot" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
  const ss = '<sst><si><t>Viloyat</t></si><si><t>Tushum</t></si><si><t>Toshkent</t></si><si><t>Samarqand</t></si></sst>';
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1500000</v></c></row><row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3"><v>900000</v></c></row></sheetData></worksheet>';
  const xlsx = path.join(tmp, 'hisobot.xlsx');
  fs.writeFileSync(xlsx, zipBuild([{ name: 'xl/workbook.xml', data: Buffer.from(wbXml), method: 'deflate' }, { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(rels) }, { name: 'xl/sharedStrings.xml', data: Buffer.from(ss), method: 'deflate' }, { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet), method: 'deflate' }]));
  const x = analyzeFile(xlsx);
  ok(x.type === 'table' && x.rows === 2, 'XLSX jadval');
  ok(x.columnStats.find((c) => c.name === 'Tushum')?.sum === 2400000, 'XLSX son ustuni');

  const js = path.join(tmp, 'mijozlar.json');
  fs.writeFileSync(js, JSON.stringify([{ ism: 'Ali', yosh: 30 }, { ism: 'Vali', yosh: 40 }]));
  const j = analyzeFile(js);
  ok(j.type === 'table' && j.columnStats.find((c) => c.name === 'yosh')?.mean === 35, 'JSON massiv → jadval');
  const txt = path.join(tmp, 'eslatma.txt');
  fs.writeFileSync(txt, 'Birinchi qator\nIkkinchi qator\n');
  ok(analyzeFile(txt).type, 'matn fayli');
}

// =================== 4. Shifrlangan xotira ===================
{
  const file = path.join(tmp, 'mem', 'xotira.bin');
  const m = createMemory({ file, safeStorage: null });
  const a = m.add({ text: 'Mening itimning ismi Bobik', kind: 'fakt' });
  m.add({ text: 'Hisobotlar D:\\Ishlar papkasida', kind: 'eslatma' });
  ok(m.add({ text: 'mening itimning ismi bobik' }).id === a.id, 'takror yozuv qoʻshilmaydi');
  const raw = fs.readFileSync(file);
  ok(raw.subarray(0, 5).toString() === 'TGM1A' && !raw.toString('latin1').includes('Bobik'), 'diskda shifrlangan (AES-256-GCM)');
  if (process.platform !== 'win32') ok((fs.statSync(file).mode & 0o077) === 0, 'fayl faqat egasiga ochiq (600)');
  const m2 = createMemory({ file, safeStorage: null });
  ok(m2.list().length === 2, 'qayta ochilganda oʻqildi');
  const tampered = Buffer.from(raw);
  tampered[tampered.length - 1] ^= 0xff;
  fs.writeFileSync(file, tampered);
  const m3 = createMemory({ file, safeStorage: null });
  ok(m3.list().length === 0, 'buzilgan fayl qabul qilinmaydi (GCM)');
  fs.writeFileSync(file, raw);
  const m4 = createMemory({ file, safeStorage: null });
  ok(m4.relevant('itimning ismi nima')[0]?.text.includes('Bobik'), 'savolga mos yozuv');
  ok(m4.remove(a.id) && m4.list().length === 1 && m4.list({ includeDeleted: true }).some((x) => x.id === a.id && x.deleted), 'oʻchirish belgisi');
  const now = Date.now();
  const merged = m4.apply([{ id: 'srv_123456', text: 'Serverdan kelgan', kind: 'fakt', createdAt: now, updatedAt: now }, { id: a.id, text: 'eski qayta tirilmasin', createdAt: 1, updatedAt: 1 }]);
  ok(merged.some((x) => x.text === 'Serverdan kelgan') && !merged.some((x) => x.id === a.id), 'sinxron: eng yangisi yutadi');
  ok(m4.setSync(false) === false && m4.getSync() === false, 'sinxronni oʻchirish');
  ok(m4.clear() && m4.list().length === 0, 'tozalash');
  const tnow = Date.now();
  ok(mergeItems([{ id: 'x1234567', text: 'a', updatedAt: tnow }], [{ id: 'x1234567', deleted: true, updatedAt: tnow }])[0]?.deleted, 'teng vaqtda — oʻchirish ustun');
  ok(mergeItems([{ id: 'y1234567', deleted: true, updatedAt: 5 }]).length === 0, 'eski (30 kundan oshgan) oʻchirish belgilari tozalanadi');
  ok(relevant([], 'x').length === 0, 'boʻsh xotira');
  // OS kalit ombori (safeStorage) bilan
  const fake = { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'gnome_libsecret', encryptString: (s) => Buffer.from(s, 'utf8').map((b) => b ^ 0x5a), decryptString: (b) => Buffer.from(b).map((x) => x ^ 0x5a).toString('utf8') };
  const f2 = path.join(tmp, 'mem', 'os.bin');
  const mo = createMemory({ file: f2, safeStorage: fake });
  mo.add({ text: 'OS kaliti bilan' });
  ok(fs.readFileSync(f2).subarray(0, 5).toString() === 'TGM1S' && mo.encrypted() === 'os', 'OS kalit ombori ishlatildi');
  if (process.platform === 'linux') {
    const basic = { ...fake, getSelectedStorageBackend: () => 'basic_text' };
    const mb = createMemory({ file: path.join(tmp, 'mem', 'basic.bin'), safeStorage: basic });
    mb.add({ text: 'x' });
    ok(mb.encrypted() === 'app', 'Linux basic_text — ishonilmaydi, oʻz kaliti bilan');
  }
}

// =================== 5. Papka ruxsatlari ===================
{
  const ws = path.join(tmp, 'ToshkentGPT');
  fs.mkdirSync(ws, { recursive: true });
  const docs = path.join(tmp, 'Hujjatlar');
  fs.mkdirSync(docs, { recursive: true });
  const ctx = { workspace: ws, allowedRoots: [docs] };
  ok(classifyPath(path.join(docs, 'a.txt'), 'read', ctx).ok, 'ruxsat berilgan papka — ochiq');
  ok(classifyPath(path.join(ws, 'b.txt'), 'write', ctx).ok, 'ToshkentGPT papkasi — doim ochiq');
  const r = classifyPath(path.join(tmp, 'Rasmlar', 'c.jpg'), 'read', ctx);
  ok(!r.ok && r.notAllowed && /ruxsat berilmagan/i.test(r.reason || ''), 'boshqa papka — yopiq (sozlamaga yoʻl koʻrsatadi)');
  ok(classifyPath(tmp, 'list', ctx).ok, 'uy papkasi roʻyxati (faqat nomlar) — ochiq');
  ok(classifyPath(path.join(tmp, 'Rasmlar', 'c.jpg'), 'read', { workspace: ws }).ok, 'eski sozlama (roʻyxat yoʻq) — avvalgidek');
}

// =================== 6. Lokal AI (soxta dasturlar bilan) ===================
{
  ok(planFor({ platform: 'win32', arch: 'x64', ramGB: 16, bestVramGB: 8, vulkan: true }).text === 'text-8b', 'kuchli: 8B');
  ok(planFor({ platform: 'win32', arch: 'x64', ramGB: 8, bestVramGB: 4, vulkan: true }).text === 'text-4b', 'oʻrtacha videokarta: 4B');
  const med = planFor({ platform: 'win32', arch: 'x64', ramGB: 16, bestVramGB: 0, vulkan: false });
  ok(med.text === null && med.image === 'image-sd' && med.tier === 'medium' && med.textOptional === 'text-4b', 'videokartasiz: rasm lokal, kod bulutda');
  ok(planFor({ platform: 'win32', arch: 'x64', ramGB: 4, bestVramGB: 0 }).tier === 'weak', 'kuchsiz: bulut');
  ok(planFor({ platform: 'darwin', arch: 'arm64', ramGB: 16, bestVramGB: 16, appleSilicon: true }).text === 'text-8b', 'Apple M 16 GB: 8B');
  ok(planFor({ platform: 'darwin', arch: 'x64', ramGB: 32, bestVramGB: 8 }).variant === null, 'Intel Mac: lokal dastur yoʻq');

  if (process.platform !== 'win32') {
    const log = path.join(tmp, 'fake-log.jsonl');
    const node = process.execPath;
    const fakeLlama = `#!${node}
const http = require('http'); const fs = require('fs');
const a = process.argv.slice(2); const arg = (k) => a[a.indexOf(k) + 1];
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'llama', args: a, envLeak: Object.keys(process.env).filter((k) => /^(LLAMA_|GGML_)/.test(k)) }) + '\\n');
const key = arg('--api-key');
http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    if (req.url === '/health') { res.writeHead(200); return res.end('{"status":"ok"}'); }
    if (req.headers.authorization !== 'Bearer ' + key) { res.writeHead(401); return res.end('{"error":"unauthorized"}'); }
    fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'chat', body: JSON.parse(body) }) + '\\n');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const p of ['<think>oylash</think>', '<!DOCTYPE html><html><head><title>Kub</title></head>', '<body>salom</body></html>']) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: p } }] }) + '\\n\\n');
    res.end('data: [DONE]\\n\\n');
  });
}).listen(Number(arg('--port')), arg('--host'));
`;
    const png = pngBytes();
    const fakeSd = `#!${node}
const fs = require('fs'); const a = process.argv.slice(2); const arg = (k) => a[a.indexOf(k) + 1];
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'sd', args: a }) + '\\n');
for (let i = 1; i <= 4; i++) process.stdout.write('  |====| ' + i + '/4 - 0.50s/it\\n');
fs.writeFileSync(arg('-o'), Buffer.from(${JSON.stringify(png.toString('base64'))}, 'base64'));
`;
    const llamaTgz = tarBuild([{ name: 'llama-b13400/', dir: true, mode: 0o755 }, { name: 'llama-b13400/llama-server', data: Buffer.from(fakeLlama), mode: 0o755 }]);
    const sdZip = zipBuild([{ name: 'sd-cli', data: Buffer.from(fakeSd), mode: 0o100755, method: 'deflate' }]);
    const textModel = crypto.randomBytes(400_000);
    const imgModel = crypto.randomBytes(250_000);
    files.set('/rt/llama.tar.gz', llamaTgz);
    files.set('/rt/sd.zip', sdZip);
    files.set('/m/text.gguf', textModel);
    files.set('/m/img.gguf', imgModel);
    const test = {
      allowLocalHttp: true,
      hardware: { platform: 'linux', arch: 'x64', ramGB: 32, cores: 8, gpus: [{ name: 'NVIDIA RTX 4070', vramGB: 12, vendor: 'nvidia' }], bestVramGB: 12, vulkan: false, freeGB: 400 },
      runtimeBase: { llama: `${BASE}/rt/`, sd: `${BASE}/rt/` },
      runtimes: { llama: { 'linux-x64-cpu': { file: 'llama.tar.gz', sha256: sha(llamaTgz), size: llamaTgz.length } }, sd: { 'linux-x64-cpu': { file: 'sd.zip', sha256: sha(sdZip), size: sdZip.length } } },
      models: {
        'text-8b': { kind: 'text', label: 'Qwen3 8B', file: 'text.gguf', url: `${BASE}/m/text.gguf`, sha256: sha(textModel), size: textModel.length, ctx: 4096, thinking: true },
        'text-4b': { kind: 'text', label: 'Qwen3 4B', file: 'text4.gguf', url: `${BASE}/m/text.gguf`, sha256: sha(textModel), size: textModel.length, ctx: 4096 },
        'image-sd': { kind: 'image', label: 'SD-Turbo', file: 'img.gguf', url: `${BASE}/m/img.gguf`, sha256: sha(imgModel), size: imgModel.length },
      },
    };
    const events = [];
    process.env.LLAMA_ARG_HOST = '0.0.0.0'; // ilova buni bolalar jarayoniga o'tkazmasligi kerak
    const ai = createLocalAI({ dataDir: path.join(tmp, 'userData'), emit: (e) => events.push(e), test });
    let st = await ai.status();
    ok(st.ok && st.plan.tier === 'strong' && st.plan.text === 'text-8b' && !st.text.installed, 'holat: kuchli, oʻrnatilmagan');
    const r = await ai.install('text');
    ok(r.ok && r.model === 'text-8b', 'kod AI oʻrnatildi');
    const pe = events.filter((e) => e.type === 'install-progress');
    ok(pe.some((e) => e.phase === 'download') && pe[pe.length - 1].phase === 'done' && pe[pe.length - 1].percent === 100, 'foiz hodisalari (download → done 100%)');
    ok(pe.filter((e) => e.phase === 'download').every((e, i, arr) => i === 0 || e.percent >= arr[i - 1].percent), 'foiz kamaymaydi');
    st = await ai.status();
    ok(st.text.installed && st.text.label === 'Qwen3 8B', 'holat: oʻrnatilgan');
    const deltas = [];
    const out = await ai.chat({ system: 'tizim', messages: [{ role: 'user', content: 'kub chiz' }], onDelta: (d) => deltas.push(d) });
    ok(out.text.startsWith('<!DOCTYPE html>') && !out.text.includes('<think>'), 'javob oqimi, <think> olib tashlandi');
    ok(deltas.length === 3, 'boʻlaklar keldi');
    const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const launch = lines.find((l) => l.kind === 'llama');
    const argv = launch.args;
    const v = (k) => argv[argv.indexOf(k) + 1];
    ok(v('--host') === '127.0.0.1', 'faqat 127.0.0.1 da tinglaydi');
    ok(/^[a-f0-9]{48}$/.test(v('--api-key') || ''), 'har safar tasodifiy kalit');
    ok(argv.includes('--no-webui'), 'veb-interfeys oʻchirilgan');
    ok(launch.envLeak.length === 0, 'LLAMA_* muhit oʻzgaruvchilari uzatilmadi');
    const chatReq = lines.find((l) => l.kind === 'chat');
    ok(chatReq.body.chat_template_kwargs?.enable_thinking === false, 'Qwen3 8B: oʻylash rejimi oʻchiq');
    ok(chatReq.body.messages[0].role === 'system', 'tizim koʻrsatmasi');
    // Kalitsiz so'rov — rad
    const port = ai._internal.text.port;
    const noKey = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', body: '{}' }).then((x) => x.status);
    ok(noKey === 401, 'kalitsiz soʻrov rad etiladi (boshqa dasturlar foydalana olmaydi)');

    const r2 = await ai.install('image');
    ok(r2.ok, 'rasm AI oʻrnatildi');
    const prog = [];
    const img = await ai.image({ prompt: 'qizil olma — red apple, “studio”', onProgress: (p) => prog.push(p) });
    ok(img.dataUrl.startsWith('data:image/png;base64,'), 'rasm (PNG) qaytdi');
    ok(prog.includes(100) && prog.some((p) => p > 0 && p < 100), 'rasm foizi');
    const sdLaunch = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).find((l) => l.kind === 'sd');
    const pArg = sdLaunch.args[sdLaunch.args.indexOf('-p') + 1];
    ok(/^[\x20-\x7e]+$/.test(pArg), 'rasm tavsifi ASCII (Windows argumentlari uchun)');
    ok(!fs.readdirSync(path.join(tmp, 'userData', 'localai', 'tmp')).length, 'vaqtinchalik rasm fayli oʻchirildi');

    // Disk joyi yetmasa — o'rnatilmaydi
    const ai2 = createLocalAI({ dataDir: path.join(tmp, 'userData2'), test: { ...test, hardware: { ...test.hardware, freeGB: 0.001 } } });
    await throws(() => ai2.install('text'), (e) => /Diskda joy yetmaydi/.test(e.message), 'disk joyi tekshiriladi');
    // Kuchsiz kompyuterda kod AI o'rnatilmaydi
    const ai3 = createLocalAI({ dataDir: path.join(tmp, 'userData3'), test: { ...test, hardware: { ...test.hardware, ramGB: 4, bestVramGB: 0, gpus: [] } } });
    await throws(() => ai3.install('text'), (e) => /bulutda/.test(e.message), 'kuchsiz kompyuter: kod AI bulutda');

    // Ilova kutilmaganda yopilsa — qolib ketgan AI serveri keyingi ishga tushishda to'xtatiladi.
    const oldPid = ai._internal.text.proc.pid;
    const { spawn } = await import('node:child_process');
    const exe = ai._internal.text.proc.spawnfile;
    ai._internal.text.proc.removeAllListeners('exit');
    const orphan = spawn(exe, ['-m', 'x', '--host', '127.0.0.1', '--port', '0', '--api-key', 'eski-kalit'], { stdio: 'ignore', detached: true });
    orphan.unref();
    await new Promise((r) => setTimeout(r, 300));
    fs.writeFileSync(path.join(tmp, 'userData', 'localai', 'text-server.json'), JSON.stringify({ pid: orphan.pid, exe, at: Date.now() }));
    const alive = (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    ok(alive(orphan.pid), 'sinov: “qolib ketgan” server ishlab turibdi');
    createLocalAI({ dataDir: path.join(tmp, 'userData'), test });
    let gone = false;
    for (let i = 0; i < 30 && !gone; i++) {
      await new Promise((r) => setTimeout(r, 100));
      gone = !alive(orphan.pid);
    }
    ok(gone, 'qolib ketgan AI serveri keyingi ishga tushishda toʻxtatildi');
    ok(!fs.existsSync(path.join(tmp, 'userData', 'localai', 'text-server.json')), 'PID yozuvi tozalandi');
    void oldPid;

    await ai.remove('text');
    st = await ai.status();
    ok(!st.text.installed && st.image.installed, 'kod AI oʻchirildi, rasm AI qoldi');
    await ai.shutdown();
    delete process.env.LLAMA_ARG_HOST;
  }
}

server.close();
console.log(`\n${fail ? '❌' : '✅'} ${pass} ta oʻtdi, ${fail} ta xato (1.1.0)`);
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
