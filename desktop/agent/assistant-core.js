'use strict';

// ============================================================
// Ovozli yordamchi: tushunish qismi (v1.4.0). Faqat hisob-kitob — oyna, tarmoq, fayl yo'q.
//
//   1) ISM: gap yordamchining ismi bilan boshlanyaptimi? Ismni foydalanuvchi o'zi tanlaydi va
//      uch marta aytib o'rgatadi; kompyuterdagi nutq modeli uni qanday eshitsa — o'sha variantlar
//      eslab qolinadi. Taqqoslash tovushga qarab (t≈d, b≈p, i≈e …), harfma-harf emas.
//   2) VAQT: "yarim soatdan keyin", "ertaga ertalab to'qqizda", "har dushanba", "peshindan keyin".
//   3) BUYRUQ: internetsiz ham bajariladigan oddiy ishlar (ilova ochish, soat, namoz, ovoz …).
//      Qolganini server (AI) tushunadi.
// ============================================================

// Kirillcha yozadiganlar uchun: "Жасур", "эртага соат 9 да" ham tushunilsin.
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: "'", ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h' };
const latin = (s) => s.replace(/(^|[^а-яёўқғҳ])е/g, '$1ye').replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? c);

/** Yozuvni bir xil ko'rinishga keltiradi: lotin, kichik harf, bitta tirnoq, ortiqcha belgilarsiz. */
function norm(s) {
  return latin(String(s || '').toLowerCase())
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[^a-z0-9':\-\s]/g, ' ')
    .replace(/(\s)-|-(\s)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------- Tovush o'xshashligi ----------------
const CLASS = { p: 'P', b: 'P', v: 'P', f: 'P', w: 'P', t: 'T', d: 'T', k: 'K', g: 'K', q: 'K', G: 'K', x: 'H', h: 'H', j: 'S', C: 'S', S: 'S', s: 'S', z: 'S', y: 'S', c: 'S', m: 'N', n: 'N', l: 'R', r: 'R' };
const VOWEL = { a: 1, o: 1, O: 1, u: 1, e: 2, i: 2 };

function sounds(s) {
  return norm(s)
    .replace(/sh/g, 'S')
    .replace(/ch/g, 'C')
    .replace(/o'/g, 'O')
    .replace(/g'/g, 'G')
    .replace(/[^a-zSCOG]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function subCost(a, b) {
  if (a === b) return 0;
  if (VOWEL[a] && VOWEL[b]) return VOWEL[a] === VOWEL[b] ? 0.25 : 0.45;
  if (CLASS[a] && CLASS[a] === CLASS[b]) return 0.35;
  return 1;
}
const gapCost = (c) => (VOWEL[c] || c === 'h' || c === 'y' ? 0.55 : 0.85);

/** 0..1 — ikki so'z eshitilishi qanchalik o'xshash. */
function similar(a, b) {
  const x = sounds(a);
  const y = sounds(b);
  if (!x || !y) return 0;
  let row = [0];
  for (let j = 1; j <= y.length; j++) row[j] = row[j - 1] + gapCost(y[j - 1]);
  for (let i = 1; i <= x.length; i++) {
    const next = [row[0] + gapCost(x[i - 1])];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + gapCost(x[i - 1]), next[j - 1] + gapCost(y[j - 1]), row[j - 1] + subCost(x[i - 1], y[j - 1]));
    row = next;
  }
  return Math.max(0, 1 - row[y.length] / Math.max(x.length, y.length));
}

// ---------------- Ism ----------------
const DEFAULT_NAME = 'Toshkent GPT';
// "GPT" o'zbek nutq modelida yo'q so'z: u shunga yaqin so'zlarga aylanadi.
const GPT_SOUNDS = ['jipiti', 'jipiti', 'gepete', 'jepete', 'gipiti', 'chipiti', 'jidda', 'jiddiy', 'jidi', 'jeki', 'siti', 'city', 'ketadi', 'yetadi', 'dedi', 'beti', 'debyuti', 'chekka', 'kepaki', 'jip', 'jipi', 'debetib', 'chatjipiti'];
const isDefaultName = (name) => sounds(name).startsWith(sounds('toshkent')) && /(gpt|jipiti|gepete|ji ?pi ?ti)/.test(norm(name));

const CALL_WORDS = new Set(['hey', 'xey', 'ey', 'ay', 'hoy', 'alo', 'allo', 'ho', 'eshit', 'salom', 'assalomu', 'alaykum', 'ok', 'okey', 'uka', 'aka', 'hop', "ho'p"]);

function cleanName(name) {
  return String(name || '')
    .replace(/[^\p{L}\p{N}'ʻʼ‘’\- ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
}

/** Ism tekshiruvi: juda qisqa yoki kundalik so'z bo'lsa — har gapda uyg'onib ketadi. */
const COMMON = new Set(['ha', "yo'q", 'va', 'bu', 'shu', 'men', 'sen', 'bir', 'nima', 'ok', 'qani', "bo'ldi", 'yaxshi', 'keldi', 'bor', 'kel', 'mana', 'endi', 'keyin', 'rahmat', 'salom']);
function checkName(name) {
  const n = cleanName(name);
  const s = sounds(n);
  if (s.length < 3) return { ok: false, error: 'Ism juda qisqa. Kamida ikki boʻgʻinli ism tanlang, masalan «Jasur» yoki «Doʻstim».' };
  if (COMMON.has(norm(n))) return { ok: false, error: 'Bu soʻz kundalik gapda koʻp aytiladi, yordamchi bekorga uygʻonib ketadi. Boshqa ism tanlang.' };
  return { ok: true, name: n, weak: s.length < 5 };
}

/**
 * Gapdan ismni topadi. cfg: { name, heard: [model eshitgan variantlar] }.
 * Ism gap boshida (oldida "hey", "salom" bo'lishi mumkin) yoki juda qisqa gap oxirida turadi.
 * Qaytaradi: null | { score, rest, only, to, bare } — to: ism tugagan so'z o'rni;
 * bare: faqat «Toshkent» eshitildi («GPT» hali yo'q) — shahar haqidagi gap ham bo'lishi mumkin.
 */
function findName(text, cfg) {
  const words = norm(text).split(' ').filter(Boolean);
  if (!words.length) return null;
  const name = cfg?.name || DEFAULT_NAME;
  const std = isDefaultName(name);
  const variants = [...new Set([...(std ? [] : [norm(name)]), ...(cfg?.heard || []).map(norm)])].filter((v) => sounds(v).length >= 3);
  let first = 0;
  while (first < words.length - 1 && first < 2 && CALL_WORDS.has(words[first])) first++;
  let best = null;
  const take = (score, from, to, need, bare = false) => {
    if (score < need) return;
    if (!best || score > best.score + 0.001 || (score > best.score - 0.001 && to - from > best.to - best.from)) best = { score, from, to, bare };
  };
  const starts = [first];
  if (words.length <= 6) starts.push(-1); // oxiridan ham qaraymiz
  for (const st of starts) {
    for (let len = 1; len <= Math.min(5, words.length); len++) {
      const from = st < 0 ? words.length - len : st;
      if (from < first || from + len > words.length) continue;
      if (st < 0 && from <= first) continue;
      const part = words.slice(from, from + len).join('');
      for (const v of variants) {
        const L = sounds(v).length;
        // Qisqa ismda bitta tovush ham katta farq — talab qattiqroq.
        const need = std ? 0.9 : (L <= 4 ? 0.9 : L <= 6 ? 0.84 : L <= 9 ? 0.8 : 0.76) + (st < 0 ? 0.06 : 0);
        take(similar(part, v), from, from + len, need);
      }
    }
    if (std) {
      const from = st < 0 ? -1 : st;
      if (from >= 0 && similar(words[from].split('-')[0], 'toshkent') >= 0.9 && !/^(?:ga|da|dan|ning|ni|lik|cha)/.test(words[from].split('-')[0].replace(/^t[oa]shkent/, ''))) {
        const tail = words[from].includes('-') ? words[from].split('-').slice(1).join('') : '';
        if (words.length === from + 1 && !tail) take(0.85, from, from + 1, 0, true);
        else if (tail && GPT_SOUNDS.some((g) => similar(tail, g) >= 0.7)) take(0.95, from, from + 1, 0);
        else {
          for (let len = 3; len >= 1; len--) {
            const p = words.slice(from + 1, from + 1 + len);
            if (p.length < len) continue;
            const s = Math.max(...GPT_SOUNDS.map((g) => similar(p.join(''), g)));
            if (s >= (len === 1 ? 0.72 : 0.78)) {
              take(0.8 + s / 6, from, from + 1 + len, 0);
              break;
            }
          }
        }
      }
    }
  }
  if (!best) return null;
  const rest = [...words.slice(first, best.from), ...words.slice(best.to)].join(' ');
  return { score: Math.round(best.score * 100) / 100, rest, only: !rest, to: best.to, bare: best.bare };
}

/**
 * Standart ism («Toshkent GPT») uchun: gap «Toshkent…» bilan boshlandi, lekin «GPT» qismi aniq chiqmadi
 * (model "toshkentga", "toshkent chet" deb eshitishi mumkin). Qaytaradi: ismdan keyingi so'z o'rni yoki 0.
 */
function maybeName(text, cfg) {
  if (!isDefaultName(cfg?.name || DEFAULT_NAME)) return 0;
  const w = norm(text).split(' ');
  const i = CALL_WORDS.has(w[0]) ? 1 : 0;
  return /^t[oa]shkent/.test(w[i] || '') ? i + 1 : 0;
}

// ---------------- Sonlar ----------------
const ONES = { bir: 1, ikki: 2, uch: 3, "to'rt": 4, tort: 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8, "to'qqiz": 9, toqqiz: 9 };
const TENS = { "o'n": 10, on: 10, yigirma: 20, "o'ttiz": 30, ottiz: 30, qirq: 40, ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, "to'qson": 90, yuz: 100 };
// "beshda", "beshta", "beshlarda", "beshga", "beshinchi", "uchta" …
const NUM_SUFFIX = /(?:larda|lardan|larga|inchisida|inchisi|inchi|nchi|tadan|dan|da|ta|ga|gacha|ni|lar)$/;

/** Kichik nutq modeli notanish so'zning qo'shimchasini ajratib yozadi: «fokus ni», «xabarlari m ni» → «fokusni», «xabarlarimni». */
const glue = (text) => String(text || '').replace(/(\p{L}{2,}) (?:(m|ng) )?(ni|ning|ga|dan)(?=\s|$)/gu, (_, w, m, s) => `${w}${m || ''}${s}`);

function wordNum(w) {
  if (/^\d+$/.test(w)) return Number(w);
  if (w in ONES) return ONES[w];
  if (w in TENS) return TENS[w];
  return null;
}
function parseNum(w) {
  const direct = wordNum(w);
  if (direct !== null) return { n: direct, suffix: '' };
  const m = w.match(/^(\d+)[-']?([a-z]+)$/);
  if (m) return { n: Number(m[1]), suffix: m[2] };
  const s = w.match(NUM_SUFFIX);
  if (s) {
    let base = w.slice(0, -s[0].length);
    let v = wordNum(base);
    if (v === null && /^i?nchi/.test(s[0])) v = wordNum(`${base}i`); // ikkinchi, oltinchi
    if (v !== null) return { n: v, suffix: s[0] };
  }
  return null;
}

/** "o'n", "besh" ketma-ket so'zlarni bitta songa yig'adi: [{ n, suffix, from, to }] */
function numbers(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const a = parseNum(words[i]);
    if (!a) continue;
    let n = a.n;
    let suffix = a.suffix;
    let to = i + 1;
    if (!suffix && n >= 10 && n <= 90 && n % 10 === 0 && !/^\d/.test(words[i]) && to < words.length) {
      const b = parseNum(words[to]);
      if (b && b.n < 10 && !/^\d/.test(words[to])) {
        n += b.n;
        suffix = b.suffix;
        to++;
      }
    }
    out.push({ n, suffix, from: i, to });
    i = to - 1;
  }
  return out;
}

// ---------------- Vaqt ----------------
const DAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const PRAYERS = { bomdod: 'bomdod', quyosh: 'quyosh', peshin: 'peshin', asr: 'asr', shom: 'shom', xufton: 'xufton', hufton: 'xufton', iftor: 'shom', saharlik: 'bomdod' };
const UNIT = [
  [/^(?:sekund|soniya)/, 1000],
  [/^(?:minut|daqiqa|daqqa|minutt)/, 60e3],
  [/^soat/, 3600e3],
  [/^kun/, 86400e3],
  [/^hafta/, 7 * 86400e3],
];
const unitMs = (w) => UNIT.find(([re]) => re.test(w || ''))?.[1] || 0;
const PART = [
  [/^(?:ertalab|tongda|tong|saharda|sahar)$/, 'am'],
  [/^(?:tushda|kunduzi|kunduz|tushlikda)$/, 'noon'],
  [/^(?:kechqurun|oqshom|kechda|kechki)$/, 'pm'],
  [/^(?:kechasi|tunda|yarimtunda)$/, 'night'],
];

const atTime = (base, h, m) => {
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/**
 * Gapdan vaqtni ajratadi.
 * prayer(name, date) → Date | null — namoz vaqtlari (main jarayondan beriladi).
 * Qaytaradi: null | { at: Date, repeat: null | {kind:'daily'|'weekdays'|'weekly'|'every'|'yearly', days?, everyMs?}, rest, vague }
 */
function parseWhen(text, now = new Date(), prayer = null) {
  const words = norm(text).replace(/(\d{1,2})[:.](\d{2})/g, '$1:$2').split(' ').filter(Boolean);
  const used = new Set();
  const use = (a, b = a + 1) => {
    for (let i = a; i < b; i++) used.add(i);
  };
  const done = (at, repeat, vague = false) => ({ at, repeat: repeat || null, vague, rest: words.filter((_, i) => !used.has(i)).join(' ') });
  const nums = numbers(words);
  const numAt = (i) => nums.find((x) => x.from === i);

  // --- takrorlash ---
  let repeat = null;
  const har = words.indexOf('har');
  if (har >= 0) {
    const w = words[har + 1] || '';
    const nx = numAt(har + 1);
    const day = DAYS.findIndex((d) => w.startsWith(d));
    if (/^kun/.test(w)) {
      repeat = { kind: 'daily' };
      use(har, har + 2);
    } else if (day >= 0) {
      repeat = { kind: 'weekly', days: [day] };
      use(har, har + 2);
      if (/^kun/.test(words[har + 2] || '')) use(har + 2);
    } else if (nx && unitMs(words[nx.to])) {
      repeat = { kind: 'every', everyMs: Math.max(60e3, nx.n * unitMs(words[nx.to])) };
      use(har, nx.to + 1);
    } else if (/^yarim/.test(w) && /^soat/.test(words[har + 2] || '')) {
      repeat = { kind: 'every', everyMs: 30 * 60e3 };
      use(har, har + 3);
    } else if (unitMs(w) >= 60e3) {
      repeat = { kind: 'every', everyMs: unitMs(w) };
      use(har, har + 2);
    } else if (/^hafta/.test(w)) {
      repeat = { kind: 'weekly', days: [now.getDay()] };
      use(har, har + 2);
    } else if (/^yil/.test(w)) {
      repeat = { kind: 'yearly' };
      use(har, har + 2);
    }
  }
  for (let i = 0; i < words.length - 1; i++) {
    if (words[i] === 'ish' && /^kunlari/.test(words[i + 1])) {
      repeat = { kind: 'weekdays' };
      use(i, i + 2);
    }
  }
  if (repeat?.kind === 'every') return done(new Date(now.getTime() + repeat.everyMs), repeat);

  // --- "... dan keyin / so'ng" ---
  for (let i = 0; i < words.length; i++) {
    if (!/^(?:keyin|so'ng|kiyin)$/.test(words[i]) || i === 0) continue;
    // "peshindan keyin"
    const pr = Object.keys(PRAYERS).find((p) => words[i - 1].startsWith(p) && /dan$/.test(words[i - 1]));
    if (pr && prayer) {
      let t = prayer(PRAYERS[pr], now);
      if (t && t.getTime() + 15 * 60e3 <= now.getTime()) t = prayer(PRAYERS[pr], addDays(now, 1));
      if (t) {
        use(i - 1, i + 1);
        return done(new Date(t.getTime() + 15 * 60e3), repeat);
      }
    }
    if (!/dan$/.test(words[i - 1]) || !unitMs(words[i - 1])) continue;
    let ms = 0;
    let from = i - 1;
    let k = i - 1;
    // "ikki soat o'n besh daqiqadan keyin"
    for (;;) {
      const u = unitMs(words[k]);
      if (!u) break;
      const n = nums.find((x) => x.to === k);
      if (n) {
        ms += n.n * u;
        k = n.from - 1;
      } else if (/^yarim/.test(words[k - 1] || '')) {
        const h = nums.find((x) => x.to === k - 1);
        ms += (0.5 + (h ? h.n : 0)) * u;
        k = h ? h.from - 1 : k - 2;
      } else {
        ms += u;
        k -= 1;
      }
      from = k + 1;
    }
    if (ms > 0) {
      use(from, i + 1);
      const at = new Date(now.getTime() + ms);
      return done(at, repeat);
    }
  }

  // --- kun ---
  let day = null;
  let dayGiven = false;
  for (let i = 0; i < words.length; i++) {
    if (used.has(i)) continue;
    const w = words[i];
    if (/^ertaga(?:ga|lik)?$/.test(w)) {
      day = addDays(now, 1);
    } else if (/^indin(?:ga)?$/.test(w)) {
      day = addDays(now, 2);
    } else if (/^bugun(?:ga)?$/.test(w)) {
      day = new Date(now);
    } else {
      const d = DAYS.findIndex((x) => w.replace(/(?:da|ga|gi)$/, '') === x);
      if (d >= 0) {
        day = addDays(now, (d - now.getDay() + 7) % 7 || 7);
        if (/^kun/.test(words[i + 1] || '')) use(i + 1);
      } else {
        const mo = MONTHS.findIndex((m) => w.startsWith(m));
        const n = nums.find((x) => x.to === i);
        const joined = w.match(/^(\d{1,2})-?([a-z]+)/);
        const mj = joined ? MONTHS.findIndex((m) => joined[2].startsWith(m)) : -1;
        if (mo >= 0 && n && n.n >= 1 && n.n <= 31) {
          day = new Date(now.getFullYear(), mo, n.n);
          use(n.from, n.to);
        } else if (mj >= 0) day = new Date(now.getFullYear(), mj, Number(joined[1]));
        if (day && (mo >= 0 || mj >= 0) && atTime(day, 23, 59) < now) day.setFullYear(day.getFullYear() + 1);
      }
    }
    if (day) {
      use(i);
      dayGiven = true;
      break;
    }
  }
  if (repeat?.kind === 'weekly') {
    day = addDays(now, (repeat.days[0] - now.getDay() + 7) % 7);
    dayGiven = false; // bugun bo'lsa-yu vaqti o'tgan bo'lsa — keyingi hafta
  }

  // --- kunning qismi ---
  let part = '';
  for (let i = 0; i < words.length; i++) {
    const p = PART.find(([re]) => re.test(words[i]));
    if (p && !used.has(i)) {
      part = p[1];
      use(i);
      break;
    }
    if (/^tushdan$/.test(words[i]) && /^(?:keyin|so'ng)$/.test(words[i + 1] || '')) {
      part = 'pm';
      use(i, i + 2);
      break;
    }
  }

  // --- namoz: "peshinda", "asrdan oldin" ---
  if (prayer) {
    for (let i = 0; i < words.length; i++) {
      const pr = Object.keys(PRAYERS).find((p) => new RegExp(`^${p}(?:da|dan|ga)$`).test(words[i]));
      if (!pr) continue;
      const before = /dan$/.test(words[i]) && /^oldin|^avval/.test(words[i + 1] || '');
      if (/dan$/.test(words[i]) && !before) continue;
      const get = (d) => {
        const t = prayer(PRAYERS[pr], d);
        return t ? new Date(t.getTime() - (before ? 15 * 60e3 : 0)) : null;
      };
      let t = get(day || now);
      if (t && t <= now && !dayGiven) t = get(addDays(now, 1));
      if (t) {
        use(i, i + (before ? 2 : 1));
        return done(t, repeat);
      }
    }
  }

  // --- soat ---
  let h = null;
  let m = 0;
  let exact = false; // "08:00" deb yozilgan: ertalabki sakkiz, kechki emas
  const clock = words.findIndex((w) => /^\d{1,2}:\d{2}/.test(w));
  if (clock >= 0) {
    const [, a, b] = words[clock].match(/^(\d{1,2}):(\d{2})/);
    h = Number(a);
    m = Number(b);
    exact = a.length === 2 && a[0] === '0';
    use(clock);
    if (/^soat$/.test(words[clock - 1] || '')) use(clock - 1);
    if (/^(?:da|ga)$/.test(words[clock + 1] || '')) use(clock + 1);
  } else {
    for (const x of nums) {
      if (used.has(x.from) || x.n > 24) continue;
      const soat = words[x.from - 1] === 'soat';
      const half = /^yarim/.test(words[x.to] || '');
      if (unitMs(words[x.to])) continue; // "besh daqiqa" — bu davomiylik
      const loc = /^(?:da|larda|ga|ta)$/.test(x.suffix) || words[x.to] === 'da';
      if (!soat && !(loc && (x.suffix !== 'ta' || part)) && !half && !part) continue;
      h = x.n;
      use(x.from, x.to);
      if (soat) use(x.from - 1);
      if (words[x.to] === 'da') use(x.to);
      if (half) {
        m = 30;
        use(x.to);
      } else {
        const mm = nums.find((y) => y.from === x.to && y.n < 60);
        if (mm && !used.has(mm.from)) {
          m = mm.n;
          use(mm.from, mm.to);
          if (/^(?:minut|daqiqa)/.test(words[mm.to] || '')) use(mm.to);
        }
      }
      break;
    }
  }
  if (h !== null && (h > 24 || m > 59)) h = null;

  if (h !== null) {
    if (h === 24) h = 0;
    const base = day || now;
    if (h <= 12) {
      if (part === 'pm' && h < 12) h += 12;
      else if (part === 'noon' && h >= 1 && h <= 5) h += 12;
      else if (part === 'night' && h >= 7 && h < 12) h += 12;
      else if (part === 'night' && h === 12) h = 0;
      else if (!part && h < 12 && !exact) {
        // Aniq aytilmagan: bugun bo'lsa — eng yaqin keladigan; boshqa kun bo'lsa — odatdagi kunduzgi vaqt.
        const today = !day || day.toDateString() === now.toDateString();
        // Har kunlik ishda "sakkizda" — ertalabki sakkiz, hozir kunduzi bo'lsa ham.
        if (today && !repeat && atTime(now, h, m) <= now) h += 12;
        else if (h >= 1 && h <= 6) h += 12;
      }
    }
    let at = atTime(base, h, m);
    if (at <= now) at = repeat?.kind === 'weekly' ? addDays(at, 7) : dayGiven && day.toDateString() !== now.toDateString() ? at : addDays(at, 1);
    if (repeat?.kind === 'weekdays') while ([0, 6].includes(at.getDay())) at = addDays(at, 1);
    return done(at, repeat);
  }

  if (part || dayGiven || repeat) {
    const hh = part === 'pm' ? 19 : part === 'noon' ? 13 : part === 'night' ? 22 : 9;
    let at = atTime(day || now, hh, 0);
    if (at <= now) at = dayGiven && day.toDateString() === now.toDateString() ? new Date(now.getTime() + 3600e3) : addDays(at, repeat?.kind === 'weekly' ? 7 : 1);
    if (repeat?.kind === 'weekdays') while ([0, 6].includes(at.getDay())) at = addDays(at, 1);
    return done(at, repeat, true);
  }
  return null;
}

// ---------------- Aytiladigan vaqt ----------------
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** "bugun 17:00 da", "ertaga 9:00 da", "dushanba, 5-yanvar 9:00 da" */
function sayWhen(at, now = new Date()) {
  const days = Math.round((atTime(at, 12, 0) - atTime(now, 12, 0)) / 86400e3);
  const mins = Math.round((at - now) / 60e3);
  if (mins >= 0 && mins < 60) return mins <= 1 ? 'bir daqiqadan keyin' : `${mins} daqiqadan keyin`;
  const t = `${hhmm(at)} da`;
  if (days === 0) return `bugun ${t}`;
  if (days === 1) return `ertaga ${t}`;
  if (days > 1 && days < 7) return `${DAYS[at.getDay()]} kuni ${t}`;
  return `${at.getDate()}-${MONTHS[at.getMonth()]} ${t}`;
}
function sayRepeat(r) {
  if (!r) return '';
  if (r.kind === 'daily') return 'har kuni';
  if (r.kind === 'weekdays') return 'ish kunlari';
  if (r.kind === 'weekly') return `har ${(r.days || []).map((d) => DAYS[d]).join(', ')}`;
  if (r.kind === 'yearly') return 'har yili';
  if (r.kind === 'every') {
    const m = Math.round(r.everyMs / 60e3);
    return m % 60 === 0 ? (m === 60 ? 'har soatda' : `har ${m / 60} soatda`) : `har ${m} daqiqada`;
  }
  return '';
}

/** Eslatma matnidan keraksiz so'zlarni olib tashlaydi: "ukamga telefon qilishni eslat" → "ukamga telefon qilish". */
function reminderText(rest) {
  let t = norm(rest)
    .replace(/\b(?:menga|manga|shuni|iltimos|deb|ni ham)\b/g, ' ')
    .replace(/\b(?:eslat\w*|esla(?:b|di|sh)?\w*|yodimga (?:sol|tushir)\w*|eslatma(?:ni)?|xabar ber\w*|ogohlantir\w*|qo'yib ber\w*)\b/g, ' ')
    .replace(/\s+(?:qo'y\w*|qo'sh\w*|qo'shib|tur\w*|ber\w*|yoz\w*)\s*$/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/(sh|k|gan|m)(?:im)?ni$/, (x) => x.replace(/ni$/, ''));
  t = t.replace(/\bborligini$/, 'bor').replace(/\b(kun|to'lov|ish|uchrashuv|dori|imtihon)ni$/, '$1');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/**
 * Qo'lda yozilgan eslatma: "Ertaga soat 9 da Bankka borish" → vaqti va "Bankka borish" (odam yozganicha,
 * katta harf va belgilari bilan). Matnda vaqt bo'lmasa — null.
 */
function typedReminder(text, now = new Date(), prayer = null) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  const w = parseWhen(src, now, prayer);
  if (!w) return null;
  const want = w.rest.split(' ').filter(Boolean);
  const kept = [];
  for (const tok of src.split(' ')) {
    const n = norm(tok);
    if (n && n === want.slice(0, n.split(' ').length).join(' ')) {
      kept.push(tok);
      want.splice(0, n.split(' ').length);
    }
  }
  const short = reminderText(w.rest);
  let out = !want.length && norm(short) === norm(w.rest) ? kept.join(' ') : short.replace(/([og])'/gi, '$1ʻ');
  out = out.replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '');
  out = out ? out[0].toUpperCase() + out.slice(1) : src;
  return { at: w.at, repeat: w.repeat, vague: w.vague, text: out };
}

// ---------------- Buyruqlar ----------------
const YES = /^(?:ha+|xa+|albatta|mayli|ho'p|xo'p|xop|hop|bo'ladi|yubor\w*|to'g'ri|roziman|ruxsat|qil|bajar|bo'pti|xo'sh|yoz|yozing|yozaver\w*|tuzamiz|tuzaylik|ok|okey)\b/;
const NO = /^(?:yo'q|yoq|kerak emas|kerakmas|bekor\w*|to'xta\w*|qilma|yuborma|yozma\w*|rad\w*|keyinroq|shart emas)\b/;
// «Ha» bilan boshlansa ham ichida inkor bo'lsa — rozilik emas: «mayli, yuborma», «ertaga kerak emas».
const DENY = /\b(?:yo'q|kerak emas|kerakmas|shart emas|(?:yubor|yoz|qil|bajar|o'chir|jo'nat|tuz|ayt)ma(?:ng|gin|ngiz|sin|y|ymiz|ylik)?)(?=\s|$)/;
const STOP = /^(?:to'xta\w*|bas|bo'ldi|bo'lди|bekor qil\w*|jim|yetadi|kerakmas|kerak emas)(?: (?:bo'ldi|to'xta\w*|rahmat|qil\w*|endi))*$/;

// Saytlar: nomi (va model eshitadigan shakllari) → manzil.
const SITES = [
  { id: 'youtube', say: 'YouTube', url: 'https://www.youtube.com/', search: 'https://www.youtube.com/results?search_query=', names: ['youtube', 'yutub', 'yutube', 'yutyub', 'you tube', 'yu tub'] },
  { id: 'google', say: 'Google', url: 'https://www.google.com/', search: 'https://www.google.com/search?q=', names: ['google', 'gugl', 'gugul'] },
  { id: 'gmail', say: 'Gmail', url: 'https://mail.google.com/', names: ['gmail', 'jimeyl', 'jimeil', 'pochta', 'pochtam', 'pochtani'] },
  { id: 'instagram', say: 'Instagram', url: 'https://www.instagram.com/', names: ['instagram', 'insta'] },
  { id: 'facebook', say: 'Facebook', url: 'https://www.facebook.com/', names: ['facebook', 'feysbuk', 'feysbuq'] },
  { id: 'telegram-web', say: 'Telegram', url: 'https://web.telegram.org/', names: ['telegram', 'telegramm'] },
  { id: 'whatsapp', say: 'WhatsApp', url: 'https://web.whatsapp.com/', names: ['whatsapp', 'vatsap', 'votsap'] },
  { id: 'translate', say: 'Google Tarjimon', url: 'https://translate.google.com/', names: ['tarjimon', 'translate'] },
  { id: 'maps', say: 'Google Xarita', url: 'https://maps.google.com/', search: 'https://www.google.com/maps/search/', names: ['xarita', 'karta', 'maps'] },
  { id: 'uzum', say: 'Uzum Market', url: 'https://uzum.uz/', names: ['uzum', 'uzum market'] },
  { id: 'olx', say: 'OLX', url: 'https://www.olx.uz/', names: ['olx', 'oliks'] },
  { id: 'toshkentgpt', say: 'ToshkentGPT', url: 'https://www.toshkentgpt.uz/', names: ['chat', 'chatni'] },
];

const OPEN_VERB = /\s*\b(?:och\w*|osh ber|ishga tushir\w*|kir\w*|yoq\w*|ko'rsat\w*)(?:\s+(?:ber\w*|qo'y\w*|yubor\w*|chiq\w*))?$/;
/** "telegramni", "telegramga", "yutubdan" → "telegram", "yutub" */
const bare = (w) => w.replace(/(?:ning|dan|ga|ka|ni|da)$/, '');

function findSite(q) {
  const n = norm(q).replace(/\s*(?:sayti\w*|sahifasi\w*|ilovasi\w*|dasturi\w*)$/, '');
  for (const s of SITES) for (const name of s.names) if (n === name || bare(n) === name || similar(bare(n), name) >= 0.88) return s;
  return null;
}

const SPAN_W = { bir: 1, bitta: 1, ikki: 2, uch: 3, "to'rt": 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8, "o'n": 10, "o'n besh": 15, yigirma: 20, 'yigirma besh': 25, "o'ttiz": 30, qirq: 40, 'qirq besh': 45, ellik: 50, oltmish: 60, "to'qson": 90 };
/** "bir yarim soat", "40 daqiqa", "yarim soatga" → daqiqalar soni (topilmasa — 0). */
function spanMinutes(input) {
  const t = norm(input);
  const n = (w) => (/^\d+$/.test(w) ? Number(w) : SPAN_W[w] || 0);
  const num = `\\d{1,3}|${Object.keys(SPAN_W).sort((a, b) => b.length - a.length).join('|')}`;
  let min = 0;
  const h = t.match(new RegExp(`(?:^|\\s)(${num})?\\s*(yarim)?\\s*soat`));
  if (h && (h[1] || h[2])) min += (h[1] ? n(h[1]) * 60 : 0) + (h[2] ? 30 : 0);
  const m = t.match(new RegExp(`(?:^|\\s)(${num})\\s*(?:daqiqa|minut)`));
  if (m) min += n(m[1]);
  if (!min && /(?:^|\s)soat(?:ga|cha)?(?:\s|$)/.test(t) && !h?.[1]) min = 0;
  return min > 0 ? Math.max(5, Math.min(600, min)) : 0;
}
/** 90 → "bir yarim soat" */
function sayMinutes(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return m === 30 ? 'yarim soat' : `${m} daqiqa`;
  const hh = h === 1 ? 'bir' : `${h}`;
  return m === 0 ? `${hh} soat` : m === 30 ? `${hh} yarim soat` : `${hh} soat ${m} daqiqa`;
}

/** Ertangi reja uchun aytilgan gap: "soat o'nda bankka" → ertaga 10:00. Vaqti aytilmasa — at: null. */
function planItem(text, now = new Date(), prayer = null) {
  const src = String(text || '').replace(/\s+/g, ' ').trim();
  const far = /\b(?:indin\w*|dushanba|seshanba|chorshanba|payshanba|juma|shanba|yakshanba|yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr|har)\b/.test(norm(src));
  if (far) {
    const g = typedReminder(src, now, prayer);
    if (g) return g;
  }
  const base = new Date(now);
  base.setDate(base.getDate() + 1);
  base.setHours(5, 0, 0, 0);
  const body = src.replace(/^(?:va |keyin |yana )+/i, '').replace(/\b(?:ertaga|эртага)\b\s*/gi, '').trim();
  const g = /\b(?:soat|\d{1,2}[:.]\d\d|\d{1,2} ?da|namoz\w*|bomdod\w*|peshin\w*|asr\w*|shom\w*|xufton\w*|ertalab|kechqurun|tushda|tushdan)\b/.test(norm(body)) ? typedReminder(body, base, prayer) : null;
  const clean = reminderText(norm(body));
  const out = g ? g.text : body && norm(clean) === norm(body) ? body : clean.replace(/([og])'/gi, '$1ʻ');
  return { at: g ? g.at : null, repeat: g?.repeat || null, text: out ? out[0].toUpperCase() + out.slice(1) : '' };
}

/**
 * Oddiy buyruqni internetsiz tushunadi. ctx: { now, prayer(name,date), findApp(query) → {name}|null, online }
 * Qaytaradi: null (AI kerak) | { action, args, sure } — sure: AI'siz darhol bajarsa bo'ladi.
 */
function parseCommand(input, ctx = {}) {
  const now = ctx.now || new Date();
  const t = norm(input)
    .replace(/^(?:iltimos|menga|manga|qani|endi|hop|ho'p|xo'p|mayli|keyin|va)\s+/, '')
    .replace(/\s+(?:iltimos|rahmat|jigar|aka|uka)$/, '');
  if (!t) return null;
  const sure = (action, args = {}) => ({ action, args, sure: true });
  const maybe = (action, args = {}) => ({ action, args, sure: false });
  const has = (re) => re.test(t);

  if (STOP.test(t)) return sure('stop');
  if (/^(?:jim (?:tur|bo'l)\w*|gapirma\w*|bezovta qilma\w*|ovozingni o'chir\w*)/.test(t) || (has(/bezovta qilma|jim tur/) && t.split(' ').length <= 6)) {
    const w = parseWhen(t.replace(/\bsoat\b(?! \d)/, 'soatdan keyin'), now, ctx.prayer);
    return sure('quiet', { until: w && w.at - now < 24 * 3600e3 ? w.at.toISOString() : null });
  }
  // v1.5.0: fokus, xabarlar, ekrandagini o'qish, kun yakuni — hammasi shu kompyuterda, AI'siz.
  if (/\bfok\w*s\w*\b.*\b(?:tuga|o'ch|to'xta|yakun|bo'ldi|yetar|kerak emas|bekor|chiq)|^ish\w* tugat(?:dim|dik)$/.test(t)) return sure('focus_off');
  if (/\bfok\w*s\b/.test(t) || /\bxalaqit (?:qil|ber)m/.test(t) || (/\b(?:ishlayman|ishlamoqchiman|ishlab olay|ishlashim kerak|ish qilaman|dars qilaman|o'qiyman)$/.test(t) && spanMinutes(t))) {
    const min = spanMinutes(t);
    // Vaqti ham, «yoq» ham aniq eshitilmadi («fokus …»): fokus yoqilgan bo'lsa — o'chirish deb tushunamiz.
    return sure('focus', min || /yo\b|yoq|rejim|boshla|kir|xalaqit/.test(t) ? { minutes: min || 60 } : { minutes: 60, bare: true });
  }
  if (!has(/eslat|esla[bt] qo/)) {
    if (/\bkun(?:i|ni|ning)? yakun\w*|^yakuni?$|^(?:bugungi|kechki) (?:xulosa|yakun|hisobot)\w*/.test(t)) return sure('day_end');
    if (/^reja\w* tuz(?:amiz|aylik|ay|aman|ib chiq\w*|moqchiman)$/.test(t)) return sure('plan_day');
    if (/\bertang?i?(?:ga|gi)?\b.*\b(?:reja\w*|ish\w*)\b.*\b(?:tuz|yoz|qil|belgila)\w*/.test(t)) return sure('plan_day');
    const READ = /\b[ou]'?q[iu](?:b|y|ng)?\w*\b/;
    if (/^(?:unga |(.{2,40}?)(?:ga|ka|qa) )?javob\w* (?:yoz\w*|ber\w*|yubor\w*|qayt\w*)\b/.test(norm(input))) {
      const m = norm(input).match(/^(?:unga |(.{2,40}?)(?:ga|ka|qa) )?javob\w* (?:yoz\w*|ber\w*|yubor\w*|qayt\w*)\s*(.*)$/);
      return maybe('reply', { to: m[1] || '', text: m[2] || '' });
    }
    if (/\b(?:xabar|habar|sms|es em es)\w*/.test(t) && !/\b(?:havo|yangilik|sport|kurs|dunyo|futbol|xabar ber)\w*/.test(t) && (READ.test(t) || /\b(?:ayt|bormi|keldi|kelgan|nima|qanaqa|qanday|kim|och)\w*/.test(t)) && t.split(' ').length <= 9) {
      const who = t.match(/^(.{2,40}?)(?:ning|dan)\s+(?:kelgan\s+|yangi\s+)?(?:xabar|habar|sms)/);
      return sure('read_messages', { from: who && !/^(?:kim|telefon|telegram|yangi)$/.test(who[1]) ? who[1] : '' });
    }
    if (/^(?:nima (?:deb )?(?:yozibdi|yozdi|debdi|dedi|yozgan|yozib)\w*|kim (?:yozdi|yozibdi|xabar)\w*)/.test(t)) return sure('read_messages', { from: '' });
    if (/\b(?:nusxa|kopiya|bufer)\w*\b/.test(t) && READ.test(t)) return sure('read_text', { from: 'clipboard' });
    if (READ.test(t) && !has(/\b(?:kitob|dars|namoz|eslatma|vazifa|reja|ro'yxat)\w*/) && (/^(?:shu|shuni|buni|mana|bu yer|ekran|sahifa|saxifa|hujjat|maqola|matn|belgila|yozuv|oyna|yozilgan)\w*\b/.test(t) || /^(?:menga )?[ou]'?q[iu]\w*(?: ber\w*| chiq\w*)?$/.test(t)) && t.split(' ').length <= 8) return sure('read_text', { from: '' });
  }
  if (/^(?:salom|assalomu alaykum|assalomu|qalaysan|qalaysiz|yaxshimisan|yaxshimisiz)(?: \S+){0,2}$/.test(t)) return sure('greet');
  if (/^(?:rahmat|katta rahmat|raxmat|zo'r|yashavor|barakalla)(?: \S+){0,2}$/.test(t)) return sure('thanks');
  if (/^(?:isming nima|sen kimsan|kimsan|noming nima)/.test(t)) return sure('who');
  if (/^(?:nima(?:lar)? qila ol|qo'lingdan nima keladi|nimalarni bilasan)/.test(t)) return sure('help');

  // soat, sana
  if (/^(?:hozir )?soat (?:necha|nechchi|nichchi|nechi)\w*(?: bo'l\w+)?(?: hozir)?$/.test(t) || /^vaqt (?:necha|nechchi|qancha)/.test(t)) return sure('time');
  if (/^(?:bugun )?(?:qaysi kun|sana (?:necha|nechchi)\w*|nechanchi sana|nechinchi (?:sana|chislo)|qanaqa kun)/.test(t) || /^bugun (?:nechanchi|nechinchi|necha|nechchi)\w*(?: \S+)?$/.test(t)) return sure('date');
  if (/^(?:batareya|zaryad|quvvat)\w*(?: \S+){0,3}$/.test(t)) return sure('battery');

  // namoz
  const pr = Object.keys(PRAYERS).find((p) => new RegExp(`\\b${p}`).test(t));
  if (!has(/eslat|esla[bt]/)) {
    if (/\bnamoz\w*\b.*\b(?:vaqt\w*|qachon|ayt\w*|necha\w*|nechch\w*)/.test(t) && !pr) {
      if (/keyingi|navbatdagi|qachon/.test(t)) return sure('prayer_next');
      return sure('prayer_all', { tomorrow: /ertaga/.test(t) });
    }
    if (/^keyingi namoz|^namozga qancha/.test(t)) return sure('prayer_next');
    if (pr && /\b(?:nechada|nechida|nechchida|qachon|soat necha\w*|necha\w*|qancha qoldi|vaqti)\b/.test(t) && t.split(' ').length <= 7) return sure('prayer_one', { name: PRAYERS[pr], tomorrow: /ertaga/.test(t) });
  }
  if (/namoz\w*.*(?:eslat\w*).*(?:o'chir|kerak emas|to'xtat)/.test(t)) return sure('prayer_reminders', { on: false });
  if (/namoz\w*.*(?:eslatib tur|eslat|xabar ber)/.test(t) && !parseWhen(t, now)?.at) return sure('prayer_reminders', { on: true });

  // eslatmalar va kun ishlari
  if (/(?:eslatma|vazifa|reja|ish)\w*\s*(?:ro'yxat\w*|ayt\w*|o'qi\w*|ko'rsat\w*|bormi|nima\w*)/.test(t) || /^bugun (?:nima ish|qanaqa ish|nima qilish|ishlarim|rejam)/.test(t)) return sure('list', {});
  if (/^bugun (?:nima(?:lar)? qil(?:dim|gan)|qilgan ishlar)|^(?:bugungi|bugun) (?:qilingan|hisobot)/.test(t)) return sure('summary');
  if (/taymer/.test(t) || /^sekundomer/.test(t)) {
    const w = parseWhen(t.replace(/(minut|daqiqa|soat|sekund|soniya)(?:ga|lik|dan)?\b(?! keyin)/, '$1dan keyin').replace(/\b(minut|daqiqa|soat|sekund|soniya)\b(?=.*taymer)/, '$1dan keyin'), now);
    return w ? sure('timer', { at: w.at.toISOString() }) : maybe('timer', {});
  }
  if (has(/\beslat|\besla[bdt]|yodimga (?:sol|tushir)|\bogohlantir/)) {
    const w = parseWhen(t, now, ctx.prayer);
    return maybe('remind', { at: w ? w.at.toISOString() : null, repeat: w?.repeat || null, text: reminderText(w ? w.rest : t), vague: Boolean(w?.vague) });
  }
  if (/^(?:yozib qo'y\w*|eslab qol\w*|vazifa qo'sh\w*|ish qo'sh\w*)\b/.test(t)) return maybe('todo', { text: reminderText(t.replace(/^(?:yozib qo'y\w*|eslab qol\w*|vazifa qo'sh\w*|ish qo'sh\w*)\s*/, '')) });

  // ovoz, musiqa
  if (/\bovoz\w*/.test(t) && t.split(' ').length <= 5) {
    if (/baland|ko'tar|oshir/.test(t)) return sure('volume', { dir: 'up' });
    if (/past|pasay|kamaytir|tushir/.test(t)) return sure('volume', { dir: 'down' });
    if (/o'chir|yo'q qil/.test(t)) return sure('volume', { dir: 'mute' });
    if (/yoq/.test(t)) return sure('volume', { dir: 'unmute' });
  }
  if (/^(?:musiqa|qo'shiq|ashula|video)\w*\s+(?:to'xtat|pauza|davom|qo'yib yubor)/.test(t) || /^pauza/.test(t)) return sure('media', { key: 'play' });
  if (/^keyingi (?:musiqa|qo'shiq|ashula|video|trek)/.test(t)) return sure('media', { key: 'next' });
  if (/^(?:oldingi|avvalgi) (?:musiqa|qo'shiq|ashula|video|trek)/.test(t)) return sure('media', { key: 'prev' });

  // kompyuter
  if (/^(?:kompyuter|noutbuk|ekran)\w*\s+(?:qulfla|bloklab|blokla)/.test(t)) return sure('lock');
  if (/^(?:kompyuter|noutbuk)\w*\s+(?:o'chir|yop)/.test(t)) return sure('power', { op: 'shutdown' });
  if (/^(?:kompyuter|noutbuk)\w*\s+(?:qayta yoq|qayta ishga|perezagruz)/.test(t)) return sure('power', { op: 'restart' });
  if (/^(?:kompyuter|noutbuk)\w*\s+(?:uxlat|uyqu)/.test(t)) return sure('power', { op: 'sleep' });
  if (/^(?:ekran\w*\s+(?:rasm\w*|surat\w*|skrin\w*)\s*(?:ol|qil)|skrinshot)/.test(t)) return sure('screenshot');

  // qidirish: "yutubdan ... top/qidir/qo'y"
  const s = t.match(/^(\S+(?: \S+)?)dan\s+(.+?)\s+(?:top|qidir|izla|qo'y|ko'rsat|och)\w*(?:\s+ber\w*)?$/);
  if (s) {
    const site = findSite(s[1]);
    if (site?.search) return maybe('search', { site: site.id, query: s[2] });
    if (/^(?:internet|brauzer)$/.test(s[1])) return maybe('search', { site: 'google', query: s[2] });
  }

  // ilova yoki sayt ochish
  if (OPEN_VERB.test(t)) {
    const q = t
      .replace(OPEN_VERB, '')
      .replace(/^(?:manga|menga|bitta)\s+/, '')
      .replace(/\s*\b(?:ilovasi|dasturi|programmasi|sayti|sahifasi)\w*$/, '')
      .trim();
    const words = q.split(' ');
    if (q && words.length <= 3) {
      const plain = [...words.slice(0, -1), bare(words[words.length - 1])].join(' ');
      const app = ctx.findApp?.(plain) || (plain !== q ? ctx.findApp?.(q) : null);
      if (app) return sure('open_app', { name: app.name });
      const site = findSite(plain) || findSite(q);
      if (site) return sure('open_site', { site: site.id });
    }
  }
  return null;
}

// ---------------- Ichki ovoz uchun matn tayyorlash ----------------
// Inglizcha harf nomlari: MCHJ, PDF, SMS kabi qisqartmalar harflab o'qiladi.
const LETTER = { a: 'a', b: 'be', c: 'se', d: 'de', e: 'e', f: 'ef', g: 'ge', h: 'ha', i: 'i', j: 'je', k: 'ka', l: 'el', m: 'em', n: 'en', o: 'o', p: 'pe', q: 'qu', r: 'er', s: 'es', t: 'te', u: 'u', v: 've', w: 've', x: 'iks', y: 'yo', z: 'ze' };
// Ko'p uchraydigan chet so'zlar — qanday aytilsa shunday.
const SPOKEN = {
  toshkentgpt: 'Toshkent ji pi ti', chatgpt: 'chat ji pi ti', gpt: 'ji pi ti', ai: 'ey ay', youtube: 'yutub', gmail: 'jimeyl', google: 'gugl', facebook: 'feysbuk', whatsapp: 'vatsap', wechat: 'vichat', tiktok: 'tiktok',
  iphone: 'ayfon', windows: 'vindovs', word: 'vord', excel: 'eksel', powerpoint: 'pauerpoynt', outlook: 'autluk', chrome: 'xrom', microsoft: 'maykrosoft', 'wi-fi': 'vay fay', wifi: 'vay fay', bluetooth: 'blutus', online: 'onlayn', offline: 'oflayn', 'e-mail': 'imeyl', email: 'imeyl', claude: 'klod', gemini: 'jemini', notebook: 'noutbuk', ok: 'okey', apple: 'epl', mchj: 'em che je', reels: 'rils', shorts: 'shorts', update: 'apdeyt', code: 'kod',
};
const TAIL = "(?:['ʻʼ‘’`-]?(?:ga|da|dan|ni|ning|gacha|dagi|cha|lar|larga|larda|lardan|larni|larning|im|imiz|ingiz|ingizga|ingizda|ingizni|i|ida|iga|ini|si|mi|ham))?";
const SPOKEN_RE = new RegExp(`(?<![\\p{L}\\p{N}])(${Object.keys(SPOKEN).sort((a, b) => b.length - a.length).join('|')})(${TAIL})(?![\\p{L}\\p{N}])`, 'giu');
const spell = (w) => w.toLowerCase().replace(/sh/g, ' she ').replace(/ch/g, ' che ').split(/(\s\S+\s)/).map((x) => (/^\s/.test(x) ? x : [...x].map((c) => LETTER[c] || c).join(' '))).join(' ').replace(/\s+/g, ' ').trim();

/**
 * Yozilgan matnni o'qiladigan holga keltiradi: emoji, havola va belgilarni olib tashlaydi, sana, telefon raqami,
 * pul va qisqartmalarni so'z bilan yozadi. Sonlarni ovoz modelining o'zi o'qiydi (desktop/assistant/ovoz).
 */
function forSpeech(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\ufffc]/g, '')
    .replace(/\u00a0|\u202f/g, ' ')
    .replace(/[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\ufe0f\u20e3]/gu, ' ')
    .replace(/[^\p{Script=Latin}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\p{M}\sʻʼˈ]/gu, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, (u) => `havola${/[.!?]$/.test(u) ? u.slice(-1) : ''}`)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 'pochta manzili')
    .replace(/(^|\s)@(\w+)/g, '$1$2')
    .replace(/[*_`~#|<>\\^]+/g, ' ')
    // telefon raqami — bo'laklab, boshidagi noli bilan
    .replace(/(?<![\d.,])\+?\d[\d\s()-]{7,16}\d(?![\d.,]*\d)/g, (m) => {
      const d = m.replace(/\D/g, '');
      if (!(/^\+/.test(m) || /[()-]/.test(m) || /^(?:998)\d{9}$/.test(d)) || d.length < 9 || d.length > 13) return m;
      const p = d.length === 12 && d.startsWith('998') ? [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10)] : d.length === 9 ? [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7)] : d.match(/\d{1,3}/g);
      return ` ${p.map((x) => (/^0/.test(x) ? [...x].map((c) => DIGIT_W[c]).join(' ') : x)).join(', ')} `;
    })
    .replace(/\d{13,}/g, (m) => [...m].map((c) => DIGIT_W[c]).join(' '))
    // sanalar: 31.12.2026, 2026-12-31
    .replace(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})(?:-?\s?(?:yil\w*|y\.))?/g, (m, d, mo, y) => (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${Number(d)}-${MONTHS[mo - 1]} ${y}-yil` : m))
    .replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, (m, y, mo, d) => (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${Number(d)}-${MONTHS[mo - 1]} ${y}-yil` : m))
    // oraliqlar: 10:00–12:00, 5–10
    .replace(/(\d{1,2}:\d{2})\s?[-–—]\s?(\d{1,2}:\d{2})/g, '$1 dan $2 gacha')
    .replace(/(?<![\d-])(\d{1,6})\s?[–—]\s?(\d{1,6})(?![\d-])/g, '$1 dan $2 gacha')
    // 1.250.000 va 1,250,000 — minglik; 4.5 — kasr
    .replace(/\b\d{1,3}(?:([.,])\d{3})(?:\1\d{3})+\b/g, (m) => m.replace(/[.,]/g, ''))
    .replace(/\b\d{1,3}(?:,\d{3})+(?=\.\d{1,2}(?!\d))/g, (m) => m.replace(/,/g, ''))
    .replace(/\b\d{1,3}(?:\.\d{3})+(?=,\d{1,2}(?!\d))/g, (m) => m.replace(/\./g, ''))
    .replace(/(\d)\.(\d{1,3})(?!\d)/g, '$1,$2')
    .replace(/(\d)[.](?=\d)/g, '$1 ')
    // pul va belgilar
    .replace(/\$\s?(\d{1,3}(?:,\d{3})+)(?![\d,])/g, (_, n) => `${n.replace(/,/g, '')} dollar`)
    .replace(/\$\s?(\d(?:[\d ,]*\d)?)/g, '$1 dollar')
    .replace(/(\d)\s?(?:\$|USD\b)/g, '$1 dollar')
    .replace(/€\s?(\d(?:[\d ,]*\d)?)/g, '$1 yevro')
    .replace(/(\d)\s?(?:€|EUR\b)/g, '$1 yevro')
    .replace(/(\d)\s?(?:₽|RUB\b)/g, '$1 rubl')
    .replace(/(\d)\s?UZS\b/g, '$1 soʻm')
    .replace(/(^|[\s(])[-−–](?=\d)/g, '$1minus ')
    .replace(/°\s?C?(?![a-z])/g, ' daraja')
    .replace(/№\s?/g, 'raqam ')
    .replace(/\s&\s/g, ' va ')
    .replace(/\s\+\s/g, ' plyus ')
    .replace(/\s=\s/g, ' teng ')
    .replace(/(\p{L})\/(\p{L})/gu, '$1, $2')
    .replace(SPOKEN_RE, (_, w, tail) => `${SPOKEN[w.toLowerCase()]}${tail ? tail.replace(/^['ʻʼ‘’`-]/, '') : ''}`)
    .replace(/(?<![\p{L}\p{N}])([BCDFGHJKLMNPQRSTVWXZ]{2,6})(?![\p{L}])/gu, (_, w) => ` ${spell(w)} `)
    .replace(/[ \t]+/g, ' ')
    .replace(/ ([,.!?;:])/g, '$1')
    .replace(/ *\n */g, '\n')
    .trim();
}

const CHUNK = 220;
/** Matnni bir nafasda o'qiladigan gaplarga bo'ladi (har biri modelga sig'adi). O'qiydigan narsasi yo'q bo'lak tushib qoladi. */
function speechChunks(text) {
  const out = [];
  for (const line of forSpeech(text).split(/\n+/)) {
    const parts = [];
    for (const s of line.split(/(?<=[.!?…]["»”)]?)\s+/)) {
      // "A. Qodiriy" kabi bosh harfda bo'linmasin.
      if (parts.length && /(?:^|\s)\p{Lu}\.$/u.test(parts[parts.length - 1])) parts[parts.length - 1] += ` ${s}`;
      else parts.push(s);
    }
    for (let p of parts) {
      while (p.length > CHUNK) {
        const cut = p.slice(0, CHUNK);
        const at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('; '), cut.lastIndexOf(': '), cut.lastIndexOf(' — '));
        const k = at > 60 ? at + 1 : cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : CHUNK;
        out.push(p.slice(0, k).trim());
        p = p.slice(k).trim();
      }
      out.push(p.trim());
    }
  }
  return out.filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/** Matn qaysi tilda: 'uz' | 'ru' | 'en'. O'zbekcha ovoz inglizcha matnni tushunarsiz o'qiydi — shuni bilish uchun. */
function detectLang(text) {
  const t = String(text || '').toLowerCase();
  const words = t.match(/[\p{L}ʻʼ‘’'`]+/gu) || [];
  if (!words.length) return 'uz';
  const share = (set) => words.filter((w) => set.has(w)).length / words.length;
  const cyr = (t.match(/[а-яё]/g) || []).length;
  if (cyr > (t.match(/[a-z]/g) || []).length) {
    if (/[ўқғҳ]/.test(t)) return 'uz';
    return /[ыщ]/.test(t) || share(RU_WORDS) > 0.06 ? 'ru' : 'uz';
  }
  const uz = share(UZ_WORDS) + (t.match(/[og][ʻʼ‘’'`]/g) || []).length / words.length / 2 + words.filter((w) => w.length > 5 && /(?:lar|ning|dagi|adi|gan|ish|moqda)$/.test(w)).length / words.length / 3;
  const en = share(EN_WORDS);
  return en > 0.08 && en > uz ? 'en' : 'uz';
}
const RU_WORDS = new Set('и в не на что это как для по с из к у от но за бы был была есть или мы вы он она они его ее так все если уже'.split(' '));
const EN_WORDS = new Set('the of and to in is for that with on are as it this be by from at or was your you an not have has will can we our more'.split(' '));
const UZ_WORDS = new Set("va bu bilan uchun ham bir bo'lgan bo'ladi emas yoki lekin agar deb kerak har esa shu biz siz u men sizga bizning yil kuni bor yo'q".split(' ').flatMap((w) => [w, w.replace(/'/g, 'ʻ'), w.replace(/'/g, '‘'), w.replace(/'/g, '’')]));

/**
 * Oynadan olingan matndan menyu, tugma va takror qatorlarni olib tashlaydi: birinchi haqiqiy gapdan
 * (yoki uning sarlavhasidan) boshlab o'qiladi.
 */
function cleanPage(text, max = 20000) {
  const lines = String(text || '').replace(/\r/g, '\n').replace(/[\ufffc\u0000-\u0008\u000b-\u001f]/g, ' ').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
  const real = (x) => x.length >= 70 || (x.length >= 25 && /[.!?…:]["»”)]?$/.test(x));
  const first = lines.findIndex(real);
  if (first < 0) return lines.join('\n').slice(0, max);
  const out = [];
  let from = first;
  if (first > 0 && lines[first - 1].split(' ').length >= 2) from = first - 1; // sarlavha
  for (let i = from; i < lines.length; i++) {
    const x = lines[i];
    // Ikki tomonida ham gap bo'lmagan qisqa qatorlar — menyu va tugmalar.
    const near = real(x) || (x.split(' ').length >= 2 && (real(lines[i + 1] || '') || (out.length && i > from && real(lines[i - 1]) && x.length > 24)));
    if (near && out[out.length - 1] !== x) out.push(x);
  }
  return out.join('\n').slice(0, max);
}

// ---------------- Kompyuterning o'z ovozi uchun ----------------
const DIGIT_W = ['nol', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const TEN_W = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];
function numWords(n) {
  if (n < 10) return DIGIT_W[n];
  if (n < 100) return `${TEN_W[Math.floor(n / 10)]}${n % 10 ? ` ${DIGIT_W[n % 10]}` : ''}`;
  for (const [v, name] of [[1e9, 'milliard'], [1e6, 'million'], [1e3, 'ming'], [100, 'yuz']]) {
    if (n < v) continue;
    const head = Math.floor(n / v);
    return `${head === 1 && v <= 1e3 ? '' : `${numWords(head)} `}${name}${n % v ? ` ${numWords(n % v)}` : ''}`;
  }
  return String(n);
}
/** Raqamlarni so'z bilan yozadi: "08:32" → "sakkiz o'ttiz ikki", "23 foiz" → "yigirma uch foiz", "31-dekabr" → "o'ttiz birinchi dekabr". */
function spellNumbers(text) {
  return String(text || '')
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => (Number(m) ? `${numWords(Number(h))} ${numWords(Number(m))}` : numWords(Number(h))))
    .replace(/(\d)[\s\u00a0](?=\d{3}(?!\d))/g, '$1')
    .replace(/(\d+)\s*%/g, '$1 foiz')
    .replace(/(\d+)-(?=[a-z])/gi, (_, n) => {
      const w = numWords(Number(n));
      return `${w}${/[aeiou]$/.test(w) ? 'nchi' : 'inchi'} `;
    })
    .replace(/(\d+)[.,](\d+)/g, (_, a, b) => `${numWords(Number(a))} butun ${numWords(Number(b))}`)
    .replace(/\d+/g, (n) => (n.length > 12 ? n.split('').map((d) => DIGIT_W[d]).join(' ') : numWords(Number(n))));
}
// Windows va macOS'da o'zbekcha ovoz yo'q, lekin ruscha ovoz ko'pchilikda bor: kirillcha yozilgan
// o'zbekcha matnni tushunarli o'qiydi. Internet yoki ovoz xizmati ishlamaganda jim qolmaslik uchun.
const RU = [[/sh/g, 'ш'], [/ch/g, 'ч'], [/yo'/g, 'йу'], [/o'/g, 'у'], [/g'/g, 'г'], [/ya/g, 'я'], [/yu/g, 'ю'], [/yo/g, 'ё'], [/ye/g, 'е'], [/([qx])i/g, '$1ы'], [/'/g, '']];
const RU1 = { a: 'а', b: 'б', c: 'к', d: 'д', e: 'э', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'дж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'х', y: 'й', z: 'з' };
const TR1 = { "o'": 'ö', "g'": 'ğ', sh: 'ş', ch: 'ç', q: 'k', x: 'h', j: 'c' };
/** Ovoz tiliga qarab matnni tayyorlaydi: 'uz' — o'zi, 'ru' — kirillcha, 'tr' — turkcha yozuvda; boshqasi — null (tushunarsiz bo'ladi). */
function forLocalVoice(text, lang) {
  const l = String(lang || '').toLowerCase().slice(0, 2);
  if (l === 'uz') return String(text || '');
  if (l !== 'ru' && l !== 'tr') return null;
  const t = spellNumbers(text).toLowerCase();
  if (l === 'tr') return t.replace(/o'|g'|sh|ch|[qxj]/g, (c) => TR1[c]).replace(/'/g, '');
  return RU.reduce((a, [re, to]) => a.replace(re, to), t).replace(/[a-z]/g, (c) => RU1[c]);
}

module.exports = {
  glue,
  DEFAULT_NAME, SITES, DAYS, MONTHS, PRAYERS,
  norm, sounds, similar, isDefaultName, cleanName, checkName, findName, maybeName, numbers, parseWhen, parseCommand, reminderText, typedReminder, forLocalVoice, spellNumbers, forSpeech, speechChunks, detectLang, cleanPage, spanMinutes, sayMinutes, planItem, sayWhen, sayRepeat, hhmm, findSite,
  isYes: (t) => YES.test(norm(t)) && !DENY.test(norm(t)), isNo: (t) => NO.test(norm(t)) || DENY.test(norm(t)), isStop: (t) => STOP.test(norm(t)),
};
