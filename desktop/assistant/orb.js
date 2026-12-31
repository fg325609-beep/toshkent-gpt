'use strict';

// ============================================================
// SHARCHA (v1.4.0): ekran chetidagi yordamchi ko'rinishi.
//   nuqta → gap (ovozga qarab kattalashadi) → bosilsa: Qo'shish / Eslatmalar / Sozlash
// Matnlar faqat textContent orqali qo'yiladi (server yoki AI matni HTML bo'lib ketmaydi).
// ============================================================

const $ = (id) => document.getElementById(id);
const ask = (t, d) => window.tgOrb.ask(t, d);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** el('div.item', {onclick}, [bolalar]) */
function el(sel, props = {}, kids = []) {
  const [tag, ...cls] = sel.split('.');
  const n = document.createElement(tag || 'div');
  if (cls.length) n.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) n[k] = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(kids)) if (c) n.append(c);
  return n;
}

let S = null; // asosiy jarayondan kelgan holat
let tab = 'add';
let setup = null; // birinchi sozlash qadami: 'hello' | 'load' | 'name' | 'teach' | 'prayer' | 'end'
let level = 0;
let target = 0;

// ---------------- Chizish ----------------
const cv = $('cv');
const g = cv.getContext('2d');
let raf = 0;
let T = 0;
let mix = 0; // 0 — tinglash (yashil), 1 — gapirish (tilla)

function blob(cx, cy, r, wob, phase, color, alpha) {
  g.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const k = 1 + wob * (Math.sin(a * 2 + phase) * 0.5 + Math.sin(a * 3 - phase * 1.4) * 0.32 + Math.sin(a * 5 + phase * 0.7) * 0.18);
    const x = cx + Math.cos(a) * r * k;
    const y = cy + Math.sin(a) * r * k;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.closePath();
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fill();
}
const lerp = (a, b, k) => a + (b - a) * k;
const mixC = (a, b, k) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;
const TEAL = [69, 196, 184];
const DEEP = [23, 96, 91];
const GOLD = [237, 184, 76];
const AMBER = [176, 108, 28];

function draw() {
  const st = S?.state || 'off';
  const active = ['listen', 'think', 'work', 'speak'].includes(st);
  const w = cv.width;
  const c = w / 2;
  const small = S?.view === 'dot';
  level += (target - level) * (target > level ? 0.42 : 0.14);
  if (st === 'listen' || st === 'speak') target *= 0.93;
  else target = 0;
  mix += ((st === 'speak' ? 1 : 0) - mix) * 0.24;
  T += (st === 'think' ? 0.075 : 0.03) + level * 0.09;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, w);
  const base = w * (small ? 0.27 : 0.2) * (1 + Math.sin(T * 0.8) * 0.018);
  const r = base * (1 + (calm ? 0.25 : 0.62) * level);
  const off = st === 'off' || S?.micError;
  const hi = off ? 'rgb(120,134,130)' : mixC(TEAL, GOLD, mix);
  const lo = off ? 'rgb(52,62,60)' : mixC(DEEP, AMBER, mix);

  const halo = g.createRadialGradient(c, c, r * 0.6, c, c, Math.min(c, r * 2.25));
  halo.addColorStop(0, hi);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = active ? 0.2 + level * 0.28 : 0.12;
  g.fillStyle = halo;
  g.fillRect(0, 0, w, w);

  const wob = calm ? 0.02 : (active ? 0.055 : 0.03) + level * 0.2;
  blob(c, c, r * 1.2, wob * 1.5, T, hi, 0.22);
  blob(c, c, r * 1.09, wob * 1.2, -T * 1.2 + 2, hi, 0.34);
  const body = g.createRadialGradient(c - r * 0.35, c - r * 0.42, r * 0.1, c, c, r * 1.15);
  body.addColorStop(0, off ? 'rgb(170,182,178)' : mixC([206, 247, 240], [255, 236, 190], mix));
  body.addColorStop(0.38, hi);
  body.addColorStop(1, lo);
  blob(c, c, r, wob, T * 1.1 + 4, body, 1);
  if (st === 'think' || st === 'work') {
    g.globalAlpha = 0.95;
    g.strokeStyle = '#fff';
    g.lineWidth = w * 0.013;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(c, c, r * 0.62, T * 2.2, T * 2.2 + 1.7);
    g.stroke();
  }
  if (S?.hint === 'call' || (S?.quietUntil && small)) {
    g.globalAlpha = 1;
    g.fillStyle = '#fff';
    g.font = `600 ${Math.round(r * 0.8)}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(S.hint === 'call' ? '☎' : '–', c, c + r * 0.05);
  }
  g.globalAlpha = 1;
  // Kutish holatida protsessorni band qilmaymiz: bitta kadr chiziladi va to'xtaydi.
  raf = active || level > 0.01 || Math.abs((st === 'speak' ? 1 : 0) - mix) > 0.02 ? requestAnimationFrame(draw) : 0;
}
const kick = () => {
  if (!raf) raf = requestAnimationFrame(draw);
};

// ---------------- Ovoz ----------------
let ac = null;
let src = null;
function audio() {
  ac ||= new AudioContext();
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function stopVoice() {
  try {
    src?.stop();
  } catch {}
  src = null;
}
window.tgOrb.on('play', async ({ id, mp3 }) => {
  stopVoice();
  try {
    const a = audio();
    const buf = await a.decodeAudioData(mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength));
    const s = a.createBufferSource();
    const an = a.createAnalyser();
    an.fftSize = 512;
    s.buffer = buf;
    s.connect(an);
    an.connect(a.destination);
    const d = new Float32Array(an.fftSize);
    const meter = setInterval(() => {
      an.getFloatTimeDomainData(d);
      let e = 0;
      for (const v of d) e += v * v;
      target = Math.max(target, Math.min(1, Math.sqrt(e / d.length) * 5.2));
      kick();
    }, 40);
    src = s;
    s.onended = () => {
      clearInterval(meter);
      if (src === s) src = null;
      window.tgOrb.send('played', { id, ok: true });
    };
    s.start();
  } catch {
    window.tgOrb.send('played', { id, ok: false });
  }
});
window.tgOrb.on('hush', stopVoice);

const CHIME = { listen: [[660, 0], [880, 0.07]], ok: [[784, 0], [1047, 0.08]], note: [[587, 0], [784, 0.12]], timer: [[880, 0], [880, 0.22], [880, 0.44]], call: [[740, 0], [932, 0.16], [740, 0.32], [932, 0.48]], prayer: [[440, 0], [554, 0.3], [659, 0.6]] };
window.tgOrb.on('chime', ({ kind }) => {
  try {
    const a = audio();
    for (const [f, t] of CHIME[kind] || CHIME.note) {
      const o = a.createOscillator();
      const v = a.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const at = a.currentTime + t;
      v.gain.setValueAtTime(0, at);
      v.gain.linearRampToValueAtTime(kind === 'listen' ? 0.05 : 0.1, at + 0.015);
      v.gain.exponentialRampToValueAtTime(0.0008, at + (kind === 'prayer' ? 0.75 : 0.22));
      o.connect(v).connect(a.destination);
      o.start(at);
      o.stop(at + 0.8);
    }
  } catch {}
});
window.tgOrb.on('level', ({ v }) => {
  target = Math.max(target, v);
  kick();
});

// ---------------- Vaqt yozuvi ----------------
const DAY = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const p2 = (n) => String(n).padStart(2, '0');
function when(iso) {
  const d = new Date(iso);
  const n = new Date();
  const days = Math.round((new Date(d).setHours(12, 0, 0, 0) - new Date(n).setHours(12, 0, 0, 0)) / 864e5);
  const t = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  if (days === 0) return `Bugun ${t}`;
  if (days === 1) return `Ertaga ${t}`;
  if (days === -1) return `Kecha ${t}`;
  if (days > 1 && days < 7) return `${DAY[d.getDay()][0].toUpperCase()}${DAY[d.getDay()].slice(1)} ${t}`;
  return `${d.getDate()}-${MON[d.getMonth()]} ${t}`;
}
function rep(r) {
  if (!r) return '';
  if (r.kind === 'every') {
    const m = Math.round(r.everyMs / 6e4);
    return m % 60 ? `har ${m} daqiqada` : m === 60 ? 'har soatda' : `har ${m / 60} soatda`;
  }
  return { daily: 'har kuni', weekdays: 'ish kunlari', yearly: 'har yili', weekly: `har ${(r.days || []).map((d) => DAY[d]).join(', ')}` }[r.kind] || '';
}

// ---------------- Panel: umumiy ----------------
function headLine() {
  const off = !S.cfg.on;
  const bad = { denied: 'Mikrofonga ruxsat berilmagan', none: 'Mikrofon topilmadi', busy: 'Mikrofonni boshqa dastur band qilgan', ended: 'Mikrofon uzildi', model: 'Nutq modeli yuklanmadi' }[S.micError];
  if (bad && !off) return [bad, true];
  if (off) return ['Oʻchirilgan'];
  if (S.loadPct !== null) return [`Tayyorlanyapti, ${S.loadPct}%`];
  if (S.state === 'loading') return ['Tayyorlanyapti…'];
  if (S.quietUntil) return [`Jim rejim, ${when(S.quietUntil).split(' ').pop()} gacha`];
  if (S.state === 'listen') return ['Eshityapman…'];
  if (S.state === 'speak') return ['Gapiryapman…'];
  if (S.task) return [S.task.step || S.task.text];
  return [`«${S.cfg.name}» deb chaqiring`];
}

function renderPanel() {
  const panel = $('panel');
  const keep = document.activeElement?.id;
  const top = panel.querySelector('.body')?.scrollTop || 0;
  const [line, bad] = headLine();
  const kids = [
    el('header.head', {}, [el('h1', { text: setup ? 'Ovozli yordamchi' : S.cfg.name }), el(bad ? 'p.bad' : 'p', { text: setup ? 'ToshkentGPT' : line })]),
    el('button.x', { type: 'button', 'aria-label': 'Yopish', text: '×', onclick: () => ((setup = null), ask('close')) }),
  ];
  if (setup) kids.push(el('div.body', {}, [renderSetup()]));
  else {
    kids.push(
      el('nav.tabs', { role: 'tablist' }, [['add', 'Qoʻshish'], ['list', 'Eslatmalar'], ['set', 'Sozlash']].map(([id, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), text: label, onclick: () => ((tab = id), renderPanel(), ($('panel').querySelector('.body').scrollTop = 0)) }))),
      el('div.body', {}, { add: viewAdd, list: viewList, set: viewSet }[tab]())
    );
  }
  panel.replaceChildren(...kids);
  const body = panel.querySelector('.body');
  if (body) body.scrollTop = top;
  if (keep) document.getElementById(keep)?.focus({ preventScroll: true });
}

// ---------------- Qo'shish ----------------
const form = { text: '', when: '1h', day: '', time: '', repeat: '' }; // day: 'oy-kun' (0-asosli oy)
const WHEN = [['10m', '10 daqiqadan keyin'], ['1h', '1 soatdan keyin'], ['eve', 'Kechqurun 19:00'], ['tom', 'Ertaga 09:00'], ['pick', 'Boshqa vaqt'], ['none', 'Vaqtsiz']];
const REPEAT = [['', 'Bir marta'], ['daily', 'Har kuni'], ['weekdays', 'Ish kunlari'], ['weekly', 'Har hafta'], ['yearly', 'Har yili'], ['60', 'Har soatda'], ['120', 'Har 2 soatda']];
const READY = [
  ['Suv ichish', { repeat: '60', when: '1h' }],
  ['Koʻzga dam berish', { repeat: '60', when: '1h' }],
  ['Dori ichish', { repeat: 'daily', when: 'pick', time: '09:00' }],
  ['Uchrashuv', { when: 'pick' }],
  ['Toʻlov muddati', { when: 'pick', time: '10:00' }],
  ['Tugʻilgan kun', { when: 'pick', repeat: 'yearly', time: '09:00' }],
];
function formTime() {
  const d = new Date();
  if (form.when === '10m') return new Date(d.getTime() + 6e5);
  if (form.when === '1h') return new Date(d.getTime() + 36e5);
  if (form.when === 'eve') {
    d.setHours(19, 0, 0, 0);
    if (d < new Date()) d.setDate(d.getDate() + 1);
    return d;
  }
  if (form.when === 'tom') {
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  if (form.when === 'pick') {
    const [mo, dd] = pickedDay();
    const [h, m] = (form.time || '09:00').split(':').map(Number);
    const x = new Date(d.getFullYear(), mo, dd, h, m, 0, 0);
    if (x.getMonth() !== mo) return null; // 31-fevral kabi
    // Shu kunning vaqti o'tgan bo'lsa: bugun — ertaga, boshqa kun — keyingi yil.
    if (x < d) {
      if (mo === d.getMonth() && dd === d.getDate()) x.setDate(x.getDate() + 1);
      else x.setFullYear(x.getFullYear() + 1);
    }
    return x;
  }
  return null;
}
const pickedDay = () => (form.day || `${new Date().getMonth()}-${new Date().getDate()}`).split('-').map(Number);
const range = (n, from = 0, step = 1) => Array.from({ length: n }, (_, i) => p2(from + i * step));
function timePick(id, val, on) {
  const [h, m] = val.split(':');
  const mins = range(12, 0, 5);
  if (!mins.includes(m)) mins.push(m);
  const now = [h, m];
  return el('div.time', {}, [
    pickOne(`${id}-h`, range(24).map((x) => [x, x]), h, (v) => ((now[0] = v), on(now.join(':'))), 'Soat'),
    pickOne(`${id}-m`, mins.sort().map((x) => [x, x]), m, (v) => ((now[1] = v), on(now.join(':'))), 'Daqiqa'),
  ]);
}
function viewAdd() {
  const err = el('p.err', {});
  const input = el('input.field', { id: 'f-text', placeholder: 'Nimani eslatay?', maxlength: 200, value: form.text, oninput: (e) => (form.text = e.target.value) });
  const save = async () => {
    const at = formTime();
    if (!form.text.trim()) return (err.textContent = 'Avval nimani eslatish kerakligini yozing.');
    if (form.when === 'pick' && !at) return (err.textContent = 'Bunday sana yoʻq.');
    if (at && at < new Date()) return (err.textContent = 'Bu vaqt oʻtib ketgan.');
    const n = Number(form.repeat);
    const repeat = !at || !form.repeat ? null : n ? { kind: 'every', everyMs: n * 6e4 } : form.repeat === 'weekly' ? { kind: 'weekly', days: [at.getDay()] } : { kind: form.repeat };
    const r = await ask('add', { text: form.text, at: at ? at.toISOString() : null, repeat });
    if (r.ok === false) return (err.textContent = r.error);
    Object.assign(form, { text: '', when: '1h', day: '', time: '', repeat: '' });
    tab = 'list';
    return renderPanel();
  };
  input.onkeydown = (e) => e.key === 'Enter' && save();
  const out = [input, el('h2', { text: 'Qachon' }), el('div.chips', {}, WHEN.map(([id, t]) => el('button.chip', { type: 'button', 'aria-pressed': String(form.when === id), text: t, onclick: () => ((form.when = id), renderPanel()) })))];
  if (form.when === 'pick') {
    const [mo, dd] = pickedDay();
    out.push(
      el('div.pick', {}, [
        pickOne('f-day', range(31, 1).map((x) => [String(Number(x)), `${Number(x)}`]), String(dd), (v) => (form.day = `${pickedDay()[0]}-${v}`), 'Kun'),
        pickOne('f-mon', MON.map((x, i) => [String(i), x]), String(mo), (v) => (form.day = `${v}-${pickedDay()[1]}`), 'Oy'),
        timePick('f-time', form.time || '09:00', (v) => (form.time = v)),
      ])
    );
  }
  if (form.when !== 'none') out.push(el('h2', { text: 'Takrorlash' }), pickOne('f-rep', REPEAT, form.repeat, (v) => (form.repeat = v)));
  out.push(err, el('button.btn.main.wide', { type: 'button', text: 'Qoʻshish', onclick: save }));
  out.push(el('h2', { text: 'Tayyor eslatmalar' }), el('div.chips', {}, READY.map(([t, o]) => el('button.chip', { type: 'button', text: t, onclick: () => (Object.assign(form, { day: '', time: '', repeat: '' }, o, { text: t }), renderPanel(), $('f-text').focus()) }))));
  out.push(el('h2', { text: 'Ovoz bilan' }), el('p.note', { text: `«${S.cfg.name}, ertaga soat toʻqqizda bankka borishni eslat» deb aytsangiz ham boʻladi.` }));
  return out;
}
function pickOne(id, opts, val, set, label) {
  const s = el('select.field', { id, 'aria-label': label, onchange: (e) => set(e.target.value) }, opts.map(([v, t]) => el('option', { value: v, text: t })));
  s.value = val;
  return s;
}

// ---------------- Eslatmalar ----------------
function viewList() {
  const out = [];
  if (S.cfg.prayer.on) out.push(el('h2', { text: `Namoz vaqtlari, ${S.prayer.cities.find((c) => c.id === S.cfg.prayer.city)?.label || ''}` }), el('div.prayers', {}, S.prayer.today.map((x) => el(S.prayer.next?.id === x.id && /bugun|daqiqa/.test(S.prayer.next.when) ? 'div.next' : 'div', { text: x.label }, [el('b', { text: x.time })]))));
  const row = (x) => {
    const past = x.fired || (x.at && new Date(x.at) < new Date());
    return el('div.item', {}, [
      el('button.tick', { type: 'button', 'aria-label': `Bajarildi: ${x.text}`, title: 'Bajarildi', onclick: () => ask('done', { id: x.id }) }),
      el('div.t', { text: x.kind === 'timer' ? 'Taymer' : x.text }, [x.at || x.fired ? el(past ? 'small.past' : 'small', { text: `${when(x.fired || x.at)}${x.repeat ? `, ${rep(x.repeat)}` : ''}` }) : null]),
      el('button.del', { type: 'button', 'aria-label': `Oʻchirish: ${x.text}`, title: 'Oʻchirish', text: '×', onclick: () => ask('remove', { id: x.id }) }),
    ]);
  };
  out.push(el('h2', { text: 'Eslatmalar va vazifalar' }));
  if (S.items.length) out.push(el('div', {}, S.items.map(row)));
  else out.push(el('p.note', { text: 'Hozircha boʻsh. «Qoʻshish» boʻlimida yozing yoki ovoz bilan ayting.' }));
  if (S.done.length) out.push(el('h2', { text: 'Bugun qilingan ishlar' }), el('div', {}, S.done.slice(-12).reverse().map((x) => el('p.done', { text: x.text }))));
  return out;
}

// ---------------- Sozlash ----------------
const set = (patch) => ask('set', patch);
const sw = (id, on, fn, label) => el('button.sw', { id, type: 'button', role: 'switch', 'aria-checked': String(Boolean(on)), 'aria-label': label, onclick: () => fn(!on) });
const row = (label, note, ctl) => el('div.row', {}, [el('span', { text: label }, [note ? el('small', { text: note }) : null]), ctl]);
let mics = [];
window.tgOrb.on('devices', ({ list }) => {
  mics = list || [];
  if (tab === 'set' && !setup && S?.view === 'panel') renderPanel();
});
function viewSet() {
  const c = S.cfg;
  const p = c.prayer;
  if (!c.on) return [el('p.note', { text: 'Yordamchi oʻchirilgan: mikrofon tinglanmaydi, eslatmalar faqat oddiy xabar boʻlib chiqadi.' }), el('button.btn.main.wide.last', { type: 'button', text: 'Yoqish', onclick: () => ((setup = 'hello'), renderPanel()) })];
  return [
    row('Ismi', c.name, el('button.btn', { type: 'button', text: 'Oʻzgartirish', onclick: () => ((setup = 'name'), renderPanel()) })),
    row('Ovozi', '', pickOne('s-voice', [['female', 'Ayol'], ['male', 'Erkak']], c.voice, (v) => set({ voice: v }))),
    el('h2', { text: 'Oʻzi eslatadi' }),
    row('Namoz vaqtlari', '', sw('s-pr', p.on, (v) => set({ prayer: { on: v } }), 'Namoz vaqtlari')),
    p.on ? row('Shahar', '', pickOne('s-city', S.prayer.cities.map((x) => [x.id, x.label]), p.city, (v) => set({ prayer: { city: v } }))) : null,
    p.on ? row('Oldindan aytish', '', pickOne('s-bef', [[0, 'Aytmasin'], [5, '5 daqiqa'], [10, '10 daqiqa'], [15, '15 daqiqa'], [30, '30 daqiqa']], p.before, (v) => set({ prayer: { before: Number(v) } }))) : null,
    p.on ? row('Masjidingizga moslash', 'Hisoblangan vaqtdan farqi', pickOne('s-shift', [-10, -5, -3, -2, -1, 0, 1, 2, 3, 5, 10].map((n) => [n, n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} daqiqa` : 'Farqsiz']), p.shift, (v) => set({ prayer: { shift: Number(v) } }))) : null,
    row('Ertalabki reja', 'Kompyuter kunda birinchi ochilganda', sw('s-brief', c.brief, (v) => set({ brief: v }), 'Ertalabki reja')),
    row('Kechki hisobot', 'Bugun qilingan ishlar', el('div.pair', {}, [c.evening ? pickOne('s-ev', ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00'].map((x) => [x, x]), c.eveningAt, (v) => set({ eveningAt: v }), 'Kechki hisobot vaqti') : null, sw('s-eve', c.evening, (v) => set({ evening: v }), 'Kechki hisobot')])),
    S.platform === 'win32' ? row('Telefonga qoʻngʻiroq', S.callsAvailable ? 'Telefon Windows’dagi «Telefon bilan aloqa» ilovasiga ulangan boʻlsa' : 'Bu kompyuterda topilmadi', sw('s-call', c.calls, (v) => set({ calls: v }), 'Telefonga qoʻngʻiroq')) : null,
    row('Batareya kam qolsa', '', sw('s-bat', c.battery, (v) => set({ battery: v }), 'Batareya')),
    row('Dam olish', 'Har 50 daqiqalik ishdan keyin', sw('s-rest', c.rest, (v) => set({ rest: v }), 'Dam olish')),
    row('Tunda jim', `${c.quiet.from} dan ${c.quiet.to} gacha faqat oʻzingiz qoʻygan eslatmalar`, sw('s-quiet', c.quiet.on, (v) => set({ quiet: { on: v } }), 'Tunda jim')),
    el('h2', { text: 'Koʻrinishi va mikrofon' }),
    row('Joyi', '', pickOne('s-side', [['right', 'Oʻng chetda'], ['left', 'Chap chetda']], c.side, (v) => set({ side: v }))),
    row('Balandligi', '', pickOne('s-y', [[0.2, 'Yuqorida'], [0.45, 'Oʻrtada'], [0.62, 'Oʻrtadan pastda'], [0.85, 'Pastda']], c.y, (v) => set({ y: Number(v) }))),
    row('Doim koʻrinib tursin', 'Oʻchirilsa, faqat gapirganda chiqadi', sw('s-dot', c.dot, (v) => set({ dot: v }), 'Doim koʻrinib tursin')),
    mics.length > 1 ? row('Mikrofon', '', pickOne('s-mic', [['', 'Standart'], ...mics.filter((m) => m.id !== 'default').map((m) => [m.id, m.label.slice(0, 40)])], c.mic, (v) => set({ mic: v }))) : null,
    row('Tugma bilan chaqirish', 'Ctrl + Alt + Probel', sw('s-key', c.hotkey, (v) => set({ hotkey: v }), 'Tugma bilan chaqirish')),
    row('Kompyuter yonganda ishga tushsin', '', sw('s-auto', c.autostart, (v) => set({ autostart: v }), 'Kompyuter yonganda ishga tushsin')),
    el('h2', { text: 'Maxfiylik' }),
    el('p.note', { text: 'Ismini yoki unga juda oʻxshash soʻzni aytmaguningizcha gaplar shu kompyuterdan chiqmaydi va saqlanmaydi. Ismidan keyingi gap va eslatmalar matni tushunish uchun ToshkentGPT serveriga yuborilishi mumkin, ovozingiz saqlanmaydi.' }),
    el('button.btn.wide.last', { type: 'button', text: 'Yordamchini oʻchirish', onclick: () => ask('off') }),
  ].filter(Boolean);
}

// ---------------- Birinchi sozlash ----------------
const NAMES = ['Toshkent GPT', 'Doʻstim', 'Jasur', 'Laylo', 'Malika', 'Temur'];
const wiz = { name: '', prayer: true, city: 'toshkent', first: true, err: '' };
function renderSetup() {
  const box = (kids, end) => el('div.setup', {}, [...kids, el('div.end', {}, end)]);
  if (setup === 'hello') {
    return box(
      [
        el('h2', { text: 'Ismini aytsangiz, javob beradigan yordamchi' }),
        el('p', { text: 'Ilovalarni ochadi, qidiradi, eslatma qoʻyadi va namoz vaqtini aytadi. Kompyuterni yoqishingiz bilan oʻzi tayyor turadi.' }),
        el('p', { text: 'Buning uchun mikrofon doim yoniq boʻladi. Ismini aytmaguningizcha gaplar shu kompyuterdan chiqmaydi. Ismidan keyingi buyruq esa tushunish uchun serverga yuboriladi. Istalgan payt oʻchirasiz.' }),
      ],
      [
        el('button.btn.main.wide', { type: 'button', id: 'w-on', text: 'Mikrofonni yoqish', onclick: () => ((wiz.first = true), (setup = 'load'), ask('on', {}), renderPanel()) }),
        el('button.btn.quiet.wide', { type: 'button', text: 'Hozir emas', onclick: () => ((setup = null), ask('close')) }),
      ]
    );
  }
  if (setup === 'load') {
    if (S.ready && !S.micError) {
      setup = 'name';
      return renderSetup();
    }
    const bad = headLine();
    return box(
      [
        el('h2', { text: S.micError ? bad[0] : 'Tayyorlanyapti' }),
        S.micError
          ? el('p', { text: S.micError === 'denied' ? 'Kompyuter sozlamalarida ToshkentGPT uchun mikrofonni yoqing, keyin qayta urining.' : S.micError === 'model' ? 'Internetni tekshirib, qayta urining.' : 'Mikrofonni ulang yoki uni band qilgan dasturni yoping, keyin qayta urining.' })
          : el('p', { text: 'Oʻzbekcha nutq modeli ishga tushyapti. Birinchi marta biroz vaqt oladi.' }),
        S.loadPct !== null && !S.micError ? el('div.bar', {}, [el('i', { id: 'w-bar' })]) : null,
      ].filter(Boolean),
      S.micError ? [el('button.btn.main.wide', { type: 'button', text: 'Qayta urinish', onclick: () => ask('on', {}) })] : []
    );
  }
  if (setup === 'name') {
    const go = async () => {
      const r = await ask('enroll', { name: wiz.name });
      wiz.err = r.ok ? '' : r.error;
      if (r.ok) setup = 'teach';
      renderPanel();
      render();
    };
    wiz.name ||= S.cfg.name;
    const inp = el('input.field', { id: 'w-name', maxlength: 30, value: wiz.name, 'aria-label': 'Ismi', oninput: (e) => (wiz.name = e.target.value), onkeydown: (e) => e.key === 'Enter' && go() });
    return box(
      [el('h2', { text: 'Uni nima deb chaqirasiz?' }), el('p', { text: 'Oson aytiladigan, ikki-uch boʻgʻinli ism yaxshi eshitiladi.' }), inp, el('p', { text: '' }), el('div.chips', {}, NAMES.map((n) => el('button.chip', { type: 'button', 'aria-pressed': String(wiz.name === n), text: n, onclick: () => ((wiz.name = n), (wiz.err = ''), renderPanel()) }))), el('p.err', { text: wiz.err })],
      [el('button.btn.main.wide', { type: 'button', id: 'w-next', text: 'Davom etish', onclick: go })]
    );
  }
  if (setup === 'teach') {
    const n = S.enroll ? S.enroll.count : 0;
    return box(
      [
        el('h2', { text: `«${S.enroll?.name || wiz.name}» deb uch marta ayting` }),
        el('p', { text: 'Odatdagi ovozingizda, orasida bir soniya jim turib. Yordamchi ismini sizning ovozingizda eslab qoladi.' }),
        el('div.count', { role: 'img', 'aria-label': `${n} tadan 3 marta aytildi` }, [0, 1, 2].map((i) => el(i < n ? 'i.on' : 'i'))),
        el('p.heard', { text: S.enroll?.last ? `Eshitdim: ${S.enroll.last}` : '' }),
      ],
      [el('button.btn.quiet.wide', { type: 'button', text: 'Oʻrgatmasdan davom etish', onclick: async () => (await ask('enroll-skip'), after()) })]
    );
  }
  if (setup === 'prayer') {
    return box(
      [
        el('h2', { text: 'Namoz vaqtlarini aytib turaymi?' }),
        el('p', { text: 'Vaqt kirishidan 10 daqiqa oldin va kirganda ovoz bilan aytadi.' }),
        row('Aytib tursin', '', sw('w-pr', wiz.prayer, (v) => ((wiz.prayer = v), renderPanel()), 'Namoz vaqtlari')),
        wiz.prayer ? row('Shahringiz', '', pickOne('w-city', S.prayer.cities.map((x) => [x.id, x.label]), wiz.city, (v) => (wiz.city = v))) : null,
      ].filter(Boolean),
      [el('button.btn.main.wide', { type: 'button', id: 'w-end', text: 'Tayyor', onclick: () => (set({ prayer: { on: wiz.prayer, city: wiz.city } }), (wiz.first = false), (setup = null), (tab = 'add'), ask('close')) })]
    );
  }
  return box([], []);
}
function after() {
  setup = wiz.first ? 'prayer' : null;
  if (!setup) tab = 'set';
  render();
}
window.tgOrb.on('enrolled', () => {
  after();
});

// ---------------- Gap pufagi ----------------
function renderTalk() {
  const who = { listen: 'Eshityapman', think: 'Oʻylayapman', work: 'Ishlayapman', speak: S.cfg.name }[S.state] || '';
  $('who').textContent = S.hint === 'call' ? 'Telefon' : who;
  $('say').textContent = S.state === 'listen' && /^Eshityapman/.test(S.caption) ? '' : S.caption || '';
  const b = (t, fn, main) => el(main ? 'button.btn.main' : 'button.btn', { type: 'button', text: t, onclick: fn });
  const acts = {
    alert: [b('Bajarildi', () => ask('alert', { op: 'done' }), true), b('10 daqiqadan keyin', () => ask('alert', { op: 'later' }))],
    confirm: [b('Ha', () => ask('answer', { ok: true }), true), b('Yoʻq', () => ask('answer', { ok: false }))],
    pro: [b('Tariflarni koʻrish', () => ask('go', { to: 'pro' }), true)],
    signin: [b('Hisobga kirish', () => ask('go', { to: 'signin' }), true)],
    task: [b('Toʻxtatish', () => ask('stop')), b('Koʻrish', () => ask('show'))],
    show: [b('Batafsil', () => ask('show'))],
  }[S.hint];
  $('acts').replaceChildren(...(acts || []));
}

let lastTalk = '';
function render() {
  document.body.dataset.view = S.view;
  document.body.dataset.side = S.cfg.side;
  document.body.dataset.state = S.state;
  document.body.dataset.setup = (S.view === 'panel' && setup) || '';
  $('talk').hidden = S.view !== 'talk';
  $('panel').hidden = S.view !== 'panel';
  const px = S.view === 'dot' ? 104 : S.view === 'panel' && setup !== 'teach' ? 152 : 300;
  if (cv.width !== px) cv.width = cv.height = px;
  if (S.view === 'talk') {
    const k = [S.state, S.hint, S.caption].join('|');
    if (k !== lastTalk) renderTalk();
    lastTalk = k;
  } else lastTalk = '';
  if (S.view === 'panel') {
    // Yozib turgan odamning matni o'chib ketmasin.
    const typing = ['INPUT', 'SELECT'].includes(document.activeElement?.tagName) && document.activeElement.type !== 'button';
    if (!typing || setup === 'teach' || setup === 'load') renderPanel();
    const bar = $('w-bar');
    if (bar) bar.style.width = `${S.loadPct || 0}%`;
  }
  kick();
}

window.tgOrb.on('state', (s) => {
  const first = !S;
  S = s;
  if (first && !s.cfg.on && s.view === 'panel') setup ||= 'hello';
  render();
});
window.tgOrb.on('tab', ({ tab: t }) => {
  if (t === 'start') setup = S?.cfg.on ? null : 'hello';
  else if (t) {
    tab = t;
    setup = null;
  }
  if (!setup) ask('devices');
  if (S) render();
});

$('orb').onclick = () => {
  if (S?.view === 'panel') ask('wake');
  else {
    tab = S?.hint === 'alert' ? 'list' : 'add';
    setup = null;
    ask('panel', {});
  }
};
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setup = null;
    ask(S?.view === 'panel' ? 'close' : 'hush');
  }
});
// Shaffof joydan bosish pastdagi oynaga o'tib ketsin (Windows, macOS).
let hit = null;
addEventListener('mousemove', (e) => {
  const on = Boolean(document.elementFromPoint(e.clientX, e.clientY)?.closest('.hit'));
  if (on !== hit) {
    hit = on;
    window.tgOrb.send('hit', { on });
  }
});
window.tgOrb.send('hello', {});
