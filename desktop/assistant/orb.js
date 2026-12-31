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

// Logotip ilovaning o'z belgisidan olinadi (assets/icon.png). Doira ichida aniq ko'rinishi uchun
// har o'lchamga sifatli kichraytirib olamiz: brauzerning tez usuli mayda joylarda donador qiladi.
let logo = null;
let logoPx = 0;
let logoFile = null;
async function takeLogo(px) {
  try {
    logoFile ||= fetch('logo.png')
      .then((x) => (x.ok ? x.blob() : Promise.reject(new Error(String(x.status)))))
      .then((x) => createImageBitmap(x));
    const full = await logoFile;
    // Rasmda doira ostida ingichka bo'sh joy bor (256 dan 3 piksel) — kesib tashlaymiz.
    const bmp = await createImageBitmap(full, 0, 0, full.width, Math.round(full.height * 0.988), { resizeWidth: px, resizeHeight: px, resizeQuality: 'high' });
    if (px !== logoPx) return bmp.close();
    logo?.close();
    logo = bmp;
    kick();
  } catch {
    // Yuklanmasa — yashil doira o'zi qoladi; keyingi safar yana uriniladi.
    logoFile = null;
  }
}
/** Tuval o'lchamini ekrandagi haqiqiy piksellarga moslaydi (125–150% masshtabda ham tiniq). */
function fit() {
  const px = Math.max(60, Math.round(cv.clientWidth * (window.devicePixelRatio || 1)));
  if (cv.width !== px) cv.width = cv.height = px;
  const want = Math.round(px * (px / (window.devicePixelRatio || 1) > 100 ? 0.6 : 0.72));
  if (want !== logoPx) takeLogo((logoPx = want));
}

function draw() {
  const st = S?.state || 'off';
  const active = ['listen', 'think', 'work', 'speak'].includes(st);
  fit();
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
  // Kichik joylarda (ekran cheti, panel boshi) logotip yirik, faqat atrofidagi nur o'ynaydi.
  const tight = small || (S?.view === 'panel' && setup !== 'teach');
  const base = w * (tight ? 0.35 : 0.25) * (1 + Math.sin(T * 0.8) * 0.014);
  const r = base * (1 + (calm ? 0.12 : tight ? 0.1 : 0.4) * level);
  const off = st === 'off' || S?.micError;
  const hi = off ? 'rgb(120,134,130)' : mixC(TEAL, GOLD, mix);
  const lo = off ? 'rgb(52,62,60)' : mixC(DEEP, AMBER, mix);

  const halo = g.createRadialGradient(c, c, r * 0.8, c, c, Math.min(c, r * 1.9));
  halo.addColorStop(0, hi);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = active ? 0.24 + level * 0.3 : 0.16;
  g.fillStyle = halo;
  g.fillRect(0, 0, w, w);

  const wob = calm ? 0.015 : (active ? 0.045 : 0.02) + level * (tight ? 0.08 : 0.17);
  blob(c, c, r * 1.17, wob * 1.3, T, hi, active ? 0.3 : 0.16);
  blob(c, c, r * 1.08, wob, -T * 1.2 + 2, hi, active ? 0.5 : 0.3);

  // ToshkentGPT logotipi. Mikrofon ishlamayotganda — kulrang.
  g.globalAlpha = 1;
  g.save();
  g.beginPath();
  g.arc(c, c, r, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = lo;
  g.fillRect(c - r, c - r, r * 2, r * 2);
  if (logo) {
    if (off) g.filter = 'grayscale(1) brightness(.72)';
    g.drawImage(logo, c - r, c - r, r * 2, r * 2);
  }
  g.restore();

  if (st === 'think' || st === 'work') {
    g.strokeStyle = '#fff';
    g.lineWidth = w * 0.02;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(c, c, r * 1.1, T * 2.2, T * 2.2 + 1.7);
    g.stroke();
  }
  const badge = S?.hint === 'call' ? '☎' : small && S?.focus ? String(S.focus.left > 99 ? '99+' : S.focus.left) : S?.quietUntil && small ? '–' : '';
  if (badge) {
    const b = r * (badge.length > 1 ? 0.42 : 0.36);
    const at = r * 0.72;
    g.fillStyle = '#0d1312';
    g.strokeStyle = hi;
    g.lineWidth = Math.max(1, w * 0.012);
    g.beginPath();
    g.arc(c + at, c + at, b, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `600 ${Math.round(b * (badge.length > 2 ? 0.8 : badge.length > 1 ? 1.08 : 1.25))}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(badge, c + at, c + at + b * 0.06);
  }
  g.globalAlpha = 1;
  // Kutish holatida protsessorni band qilmaymiz: bitta kadr chiziladi va to'xtaydi.
  raf = active || level > 0.01 || Math.abs((st === 'speak' ? 1 : 0) - mix) > 0.02 ? requestAnimationFrame(draw) : 0;
}
const kick = () => {
  if (!raf) raf = requestAnimationFrame(draw);
};
addEventListener('resize', kick); // boshqa ekranga o'tganda masshtab o'zgaradi

// ---------------- Ovoz ----------------
let ac = null;
let src = null;
let restTimer = 0;
let outId = ''; // tanlangan karnay ('' — standart)
let acOut = ''; // hozir ochiq turgan chiqish qaysi karnayda
let playNo = 0;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/**
 * Ovoz chiqishi. Jim turganda yopib qo'yiladi: keyingi gapda yangidan ochiladi va o'sha paytdagi
 * karnayga (naushnik ulangan bo'lsa — naushnikka) ulanadi, eski qurilmada "qotib" qolmaydi.
 */
async function audio(fresh = false) {
  clearTimeout(restTimer);
  if (fresh || ac?.state === 'closed' || (ac && acOut !== outId)) closeAudio();
  if (!ac) {
    const a = (ac = new AudioContext());
    const id = (acOut = outId);
    // Tanlangan karnay uzilgan bo'lsa — standart karnay.
    if (id) await Promise.race([a.setSinkId(id).catch(() => {}), pause(1500)]);
  }
  if (ac.state !== 'running') await Promise.race([ac.resume().catch(() => {}), pause(1200)]);
  return ac;
}
function closeAudio() {
  const a = ac;
  ac = null;
  a?.close().catch(() => {});
}
function restAudio(ms = 12000) {
  clearTimeout(restTimer);
  restTimer = setTimeout(() => !src && closeAudio(), ms);
}
function stopVoice() {
  playNo++;
  window.speechSynthesis?.cancel();
  const s = src;
  src = null;
  try {
    s?.stop();
  } catch {}
}
/** Bir marta chaladi. Qaytaradi: 'ok' (oxirigacha chalindi) | 'stuck' (qurilma ovozni qabul qilmadi) | 'cut' (to'xtatildi). */
async function playOnce(sound, no, fresh, started) {
  const a = await audio(fresh);
  let buf;
  if (sound.pcm) {
    buf = a.createBuffer(1, sound.pcm.length, sound.rate);
    buf.copyToChannel(sound.pcm, 0);
  } else buf = await a.decodeAudioData(sound.slice(0));
  if (no !== playNo) return 'cut';
  let peak = 0;
  for (const v of buf.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.002) throw new Error('ovoz fayli boʻsh');
  const s = a.createBufferSource();
  const g = a.createGain();
  const an = a.createAnalyser();
  an.fftSize = 512;
  s.buffer = buf;
  // Past yozilgan ovoz ham baland va bir xil eshitilsin.
  g.gain.value = Math.min(6, 0.92 / peak);
  s.connect(g).connect(an).connect(a.destination);
  const d = new Float32Array(an.fftSize);
  const t0 = a.currentTime;
  let meter = 0;
  let told = false;
  return new Promise((resolve) => {
    const end = (how) => {
      clearInterval(meter);
      clearTimeout(late);
      if (src === s) src = null;
      resolve(how);
    };
    // Vaqt yurmasa — karnay ovozni olmayapti.
    const late = setTimeout(() => {
      if (a.currentTime - t0 < 0.2) {
        s.onended = null;
        end(no === playNo ? 'stuck' : 'cut');
      }
    }, 1500);
    meter = setInterval(() => {
      if (!told && a.currentTime - t0 > 0.12) {
        told = true;
        started();
      }
      an.getFloatTimeDomainData(d);
      let e = 0;
      for (const v of d) e += v * v;
      target = Math.max(target, Math.min(1, Math.sqrt(e / d.length) * 4));
      kick();
    }, 40);
    s.onended = () => end(no === playNo ? 'ok' : 'cut');
    src = s;
    // Yangi ochilgan qurilma (ayniqsa Bluetooth) birinchi tovushni yutib yubormasin.
    s.start(a.currentTime + 0.09);
  });
}
/** Tovushni chaladi; qurilma qotib qolgan bo'lsa — bir marta yangidan ochib ko'radi. */
async function playSafe(sound, no, started) {
  let message = '';
  for (const fresh of [false, true]) {
    try {
      const how = await playOnce(sound, no, fresh, started);
      if (how !== 'stuck') return { ok: how === 'ok', cut: how === 'cut' };
      message = 'karnay javob bermadi';
    } catch (err) {
      message = String(err?.message || err);
    }
    if (no !== playNo) return { ok: false, cut: true };
  }
  closeAudio();
  const outs = (await navigator.mediaDevices?.enumerateDevices().catch(() => null))?.filter((x) => x.kind === 'audiooutput');
  return { ok: false, why: outs && !outs.length ? 'nodevice' : 'output', message };
}

// ---------------- Ichki ovoz (internetsiz, limitsiz) ----------------
let voiceBox = null; // Worker
let voiceState = ''; // '' | 'load' | 'ready' | 'off'
let voiceReady = Promise.resolve(false);
let askNo = 0;
const waiting = new Map();
function startVoice() {
  voiceBox?.terminate();
  waiting.forEach((w) => w.no(new Error('qayta ishga tushdi')));
  waiting.clear();
  voiceState = 'load';
  voiceReady = new Promise((done) => {
    const end = (ok, message = '') => {
      if (voiceState === 'off' || (ok && voiceState === 'ready')) return;
      voiceState = ok ? 'ready' : 'off';
      window.tgOrb.send('engine', { ok, message });
      done(ok);
    };
    try {
      voiceBox = new Worker('voice-worker.mjs', { type: 'module' });
    } catch (err) {
      return end(false, String(err?.message || err));
    }
    voiceBox.onmessage = ({ data }) => {
      if (data.ready) return end(true);
      if (data.failed) return end(false, data.failed);
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.no(new Error(data.error));
      else w?.ok({ pcm: data.pcm, rate: data.rate });
    };
    voiceBox.onerror = (e) => {
      waiting.forEach((w) => w.no(new Error('ovoz dvigateli toʻxtadi')));
      waiting.clear();
      voiceState = voiceState === 'ready' ? 'load' : voiceState;
      end(false, String(e?.message || 'ishchi xatosi'));
    };
  });
}
/** Bitta gapning tovushi. Dvigatel qotib qolsa ham abadiy kutmaydi. */
function synth(text, male) {
  return new Promise((ok, no) => {
    const id = ++askNo;
    const t = setTimeout(() => (waiting.delete(id), no(new Error('ovoz juda sekin'))), 25000);
    waiting.set(id, { ok: (x) => (clearTimeout(t), ok(x)), no: (e) => (clearTimeout(t), no(e)) });
    voiceBox.postMessage({ id, text, male });
  });
}
window.tgOrb.on('engine', ({ on }) => (on ? startVoice() : (voiceState = 'off')));
// Keyingi gapni oldindan tayyorlab turadi (o'qib berishda uzilish bo'lmasin).
window.tgOrb.on('prep', ({ parts, male }) => {
  if (voiceState === 'ready') for (const text of parts || []) voiceBox.postMessage({ text, male });
});
window.tgOrb.on('say', async ({ id, parts, male, out }) => {
  stopVoice();
  outId = out || '';
  const no = playNo;
  const done = (r) => window.tgOrb.send('played', { id, ok: r.ok === true, why: r.why || '', message: r.message || '' });
  const up = await Promise.race([voiceReady, pause(9000)]);
  if (no !== playNo) return done({ ok: false });
  if (!up || voiceState !== 'ready') return done({ ok: false, why: 'engine', message: 'dvigatel tayyor emas' });
  let any = false;
  let bad = '';
  const get = (i) => (i < parts.length ? synth(parts[i], male).catch((err) => ({ err: String(err?.message || err) })) : null);
  let next = get(0);
  for (let i = 0; i < parts.length; i++) {
    const sound = await next;
    if (no !== playNo) return done({ ok: false });
    next = get(i + 1);
    if (sound.err) {
      bad = sound.err; // o'qib bo'lmaydigan bo'lak — qolganini aytamiz
      continue;
    }
    const r = await playSafe(sound, no, () => window.tgOrb.send('playing', { id, i }));
    if (!r.ok) return done(r);
    any = true;
  }
  restAudio();
  return done(any ? { ok: true } : { ok: false, why: 'engine', message: bad });
});

// ---------------- Zaxira: serverdan kelgan tayyor ovoz ----------------
window.tgOrb.on('play', async ({ id, mp3, out }) => {
  stopVoice();
  outId = out || '';
  const no = playNo;
  const r = await playSafe(mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength), no, () => window.tgOrb.send('playing', { id }));
  if (r.ok) restAudio();
  window.tgOrb.send('played', { id, ok: r.ok, why: r.why || '', message: r.message || '' });
});
// Kompyuterning o'z ovozi: serverdan ovoz kelmaganda. O'zbekcha bo'lsa — o'shanda, bo'lmasa ruscha yoki turkcha ovoz.
async function localVoice(langs) {
  const ss = window.speechSynthesis;
  if (!ss) return null;
  let list = ss.getVoices();
  for (let i = 0; !list.length && i < 8; i++) {
    await pause(100);
    list = ss.getVoices();
  }
  for (const l of langs) {
    const mine = list.filter((v) => v.lang.toLowerCase().startsWith(l) && v.localService !== false);
    const female = /irina|svetlana|elena|milena|katya|madina|emel|yelda|zira|hazel|susan|jenny|aria|samantha|female|zhenskiy/i;
    const hit = mine.find((v) => female.test(v.name) === (S?.cfg.voice !== 'male')) || mine[0];
    if (hit) return { v: hit, l };
  }
  return null;
}
window.tgOrb.on('local', async ({ id, texts }) => {
  stopVoice();
  const no = playNo;
  let over = false;
  let meter = 0;
  const done = (ok) => {
    if (over) return;
    over = true;
    clearInterval(meter);
    window.tgOrb.send('played', { id, ok, why: 'none' });
  };
  try {
    const pickd = await localVoice(Object.keys(texts).filter((l) => texts[l]));
    if (!pickd || no !== playNo) return done(false);
    const u = new SpeechSynthesisUtterance(texts[pickd.l]);
    u.voice = pickd.v;
    u.lang = pickd.v.lang;
    u.rate = 1.02;
    u.onstart = () => {
      window.tgOrb.send('playing', { id });
      meter = setInterval(() => ((target = 0.25 + Math.random() * 0.5), kick()), 110);
    };
    u.onend = () => done(no === playNo);
    u.onerror = () => done(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    // Gapira boshlamasa — kutib o'tirmaymiz.
    setTimeout(() => !meter && done(false), 3000);
  } catch {
    done(false);
  }
});
window.tgOrb.on('hush', stopVoice);

const CHIME = { listen: [[660, 0], [880, 0.07]], ok: [[784, 0], [1047, 0.08]], note: [[587, 0], [784, 0.12]], timer: [[880, 0], [880, 0.22], [880, 0.44]], call: [[740, 0], [932, 0.16], [740, 0.32], [932, 0.48]], prayer: [[440, 0], [554, 0.3], [659, 0.6]] };
window.tgOrb.on('chime', async ({ kind }) => {
  try {
    const a = await audio();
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
    restAudio();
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
// Javob nega ovozsiz qoldi (assistant.js: voiceErr).
const WHY = {
  offline: 'Internet yoʻq, ovoz chiqmadi',
  signin: 'Ovoz uchun hisobingizga kiring',
  limit: 'Bugungi ovoz limiti tugadi',
  busy: 'Ovoz xizmati hozir band',
  server: 'Ovoz serverdan kelmadi',
  output: 'Karnay ovozni qabul qilmadi',
  nodevice: 'Karnay topilmadi',
};
const FIX = {
  '': 'Eshitilmadimi? Kompyuter ovozini balandlating yoki pastdan boshqa karnayni tanlang.',
  offline: 'Internetga ulanib, qayta sinang.',
  signin: 'Ilovada hisobingizga kiring, keyin qayta sinang.',
  limit: 'Bugungi ovozli javoblar tugadi, ertaga yana gapiradi. Hozircha javoblar yozuvda chiqadi.',
  busy: 'Ovoz xizmatining chegarasi toʻlgan. Birozdan keyin qayta sinang, hozircha javoblar yozuvda chiqadi.',
  server: 'Serverdan ovoz kelmadi. Bir daqiqadan keyin qayta sinang.',
  output: 'Boshqa karnayni tanlang yoki naushnikni uzib-ulab koʻring.',
  nodevice: 'Karnay yoki naushnik ulang, keyin qayta sinang.',
};
function headLine() {
  const off = !S.cfg.on;
  const bad = { denied: 'Mikrofonga ruxsat berilmagan', none: 'Mikrofon topilmadi', busy: 'Mikrofonni boshqa dastur band qilgan', ended: 'Mikrofon uzildi', model: 'Nutq modeli yuklanmadi' }[S.micError];
  if (bad && !off) return [bad, true];
  if (off) return ['Oʻchirilgan'];
  if (S.loadPct !== null) return [`Tayyorlanyapti, ${S.loadPct}%`];
  if (S.state === 'loading') return ['Tayyorlanyapti…'];
  if (S.focus) return [`Fokus rejimi, ${S.focus.left} daqiqa qoldi`];
  if (S.quietUntil) return [`Jim rejim, ${when(S.quietUntil).split(' ').pop()} gacha`];
  if (S.state === 'listen') return ['Eshityapman…'];
  if (S.state === 'speak') return [{ wait: 'Javob tayyor, ovozi kelyapti…', on: 'Gapiryapman…' }[S.voice] || WHY[S.voiceErr] || 'Yozib javob berdim', Boolean(S.voice === 'off' && WHY[S.voiceErr])];
  if (S.task) return [S.task.step || S.task.text];
  return [`«${S.cfg.name}» deb chaqiring`];
}

function renderPanel() {
  const panel = $('panel');
  const keep = document.activeElement?.id;
  const caret = /^(?:INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const top = panel.querySelector('.body')?.scrollTop || 0;
  const [line, bad] = headLine();
  const kids = [
    el('header.head', {}, [el('h1', { text: setup ? 'Ovozli yordamchi' : S.cfg.name }), el(bad ? 'p.bad' : 'p', { text: setup ? 'ToshkentGPT' : line })]),
    el('button.x', { type: 'button', 'aria-label': 'Yopish', text: '×', onclick: () => ((setup = null), ask('close')) }),
  ];
  if (setup) kids.push(el('div.body', {}, [renderSetup()]));
  else {
    kids.push(
      el('nav.tabs', { role: 'tablist' }, [['add', 'Qoʻshish'], ['list', 'Eslatmalar'], ['set', 'Sozlash']].map(([id, label]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), text: label, onclick: () => ((tab = id), (test = null), renderPanel(), ($('panel').querySelector('.body').scrollTop = 0)) }))),
      el('div.body', {}, { add: viewAdd, list: viewList, set: viewSet }[tab]())
    );
  }
  panel.replaceChildren(...kids);
  const body = panel.querySelector('.body');
  if (body) body.scrollTop = top;
  const f = keep && document.getElementById(keep);
  if (f) {
    f.focus({ preventScroll: true });
    if (caret && f.setSelectionRange) f.setSelectionRange(...caret);
  }
}

// ---------------- Qo'shish ----------------
const form = { text: '', when: '1h', day: '', time: '', repeat: '', own: false, auto: null, seq: 0 }; // day: 'oy-kun' (0-asosli oy)
/**
 * Odam vaqtini matnning o'ziga yozib qo'yadi: "ertaga soat 9 da bankka borish". Shuni tushunib, vaqtni
 * o'zi tanlaydi (f.auto). O'zi boshqa vaqtni bosgan bo'lsa (f.own) — tegmaydi.
 */
async function readTime(f) {
  const no = ++f.seq;
  const g = f.text.trim() ? await ask('guess', { text: f.text }) : null;
  if (no !== f.seq) return;
  f.auto = g?.at ? g : null;
  if (f.auto && !f.own) f.when = 'auto';
  else if (!f.auto && f.when === 'auto') f.when = '1h';
}
let typing = 0;
function typed(f, view) {
  clearTimeout(typing);
  typing = setTimeout(async () => {
    const was = [f.when, f.auto && when(f.auto.at)].join();
    await readTime(f);
    if (was !== [f.when, f.auto && when(f.auto.at)].join() && tab === view && !setup && S.view === 'panel') renderPanel();
  }, 280);
}
const whens = (f) => {
  if (!f.auto) return WHEN;
  const label = `${when(f.auto.at)}${f.auto.repeat ? `, ${rep(f.auto.repeat)}` : ''}`;
  return [['auto', label], ...WHEN.filter((x) => x[1] !== label)];
};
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
function formTime({ when: w, time } = form) {
  const d = new Date();
  if (w === '10m') return new Date(d.getTime() + 6e5);
  if (w === '1h') return new Date(d.getTime() + 36e5);
  if (w === 'eve') {
    d.setHours(19, 0, 0, 0);
    if (d < new Date()) d.setDate(d.getDate() + 1);
    return d;
  }
  if (w === 'tom') {
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d;
  }
  if (w === 'pick') {
    const [mo, dd] = pickedDay();
    const [h, m] = (time || '09:00').split(':').map(Number);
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
const clearForm = () => Object.assign(form, { text: '', when: '1h', day: '', time: '', repeat: '', own: false, auto: null });
function viewAdd() {
  const err = el('p.err', {});
  const input = writeBox({ id: 'f-text', hint: 'Masalan: ukamga telefon qilish', max: 200, value: form.text, rows: 2, set: (v) => ((form.text = v), typed(form, 'add')), enter: () => save() });
  const save = async () => {
    if (!form.text.trim()) return ((err.textContent = 'Avval nimani eslatish kerakligini yozing.'), $('f-text')?.focus());
    clearTimeout(typing);
    await readTime(form);
    const auto = form.when === 'auto' ? form.auto : null;
    const at = auto ? new Date(auto.at) : formTime();
    if (form.when === 'pick' && !at) return (err.textContent = 'Bunday sana yoʻq.');
    if (at && at < new Date()) return (err.textContent = 'Bu vaqt oʻtib ketgan.');
    const n = Number(form.repeat);
    const repeat = auto ? auto.repeat : !at || !form.repeat ? null : n ? { kind: 'every', everyMs: n * 6e4 } : form.repeat === 'weekly' ? { kind: 'weekly', days: [at.getDay()] } : { kind: form.repeat };
    const r = await ask('add', { text: auto ? auto.text : form.text, at: at ? at.toISOString() : null, repeat });
    if (r.ok === false) return (err.textContent = r.error);
    clearForm();
    document.activeElement?.blur();
    tab = 'list';
    return renderPanel();
  };
  const out = [el('label.ask', { for: 'f-text', text: 'Nimani eslatay?' }, [el('small', { text: 'Xohlagan narsangizni oʻzingiz yozing' })]), input, el('h2', { text: 'Qachon' }), el('div.chips', {}, whens(form).map(([id, t]) => el('button.chip', { type: 'button', 'aria-pressed': String(form.when === id), text: t, onclick: () => ((form.when = id), (form.own = id !== 'auto'), renderPanel()) })))];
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
  if (!['none', 'auto'].includes(form.when)) out.push(el('h2', { text: 'Takrorlash' }), pickOne('f-rep', REPEAT, form.repeat, (v) => (form.repeat = v)));
  out.push(err, el('button.btn.main.wide', { type: 'button', text: 'Qoʻshish', onclick: save }));
  out.push(el('h2', { text: 'Yoki tayyoridan tanlang' }), el('div.chips', {}, READY.map(([t, o]) => el('button.chip', { type: 'button', text: t, onclick: () => (clearForm(), Object.assign(form, o, { text: t, own: true }), renderPanel(), $('f-text').focus()) }))));
  out.push(el('h2', { text: 'Ovoz bilan' }), el('p.note', { text: `«${S.cfg.name}, ertaga soat toʻqqizda bankka borishni eslat» deb aytsangiz ham boʻladi.` }));
  return out;
}
/** Yozish joyi: ichida «tozalash» tugmasi bor, Enter — saqlaydi. */
function writeBox({ id, hint, max, value, rows = 1, set, enter, label }) {
  const f = el(rows > 1 ? 'textarea.field.write' : 'input.field.write', { id, placeholder: hint, maxlength: max, rows: rows > 1 ? rows : null, 'aria-label': label, autocomplete: 'off', spellcheck: 'false', value });
  const clear = el('button.clear', { type: 'button', 'aria-label': 'Tozalash', title: 'Tozalash', text: '×', onclick: () => ((f.value = ''), changed(), f.focus()) });
  const changed = () => {
    set(f.value.replace(/\s*\n\s*/g, ' '));
    clear.hidden = !f.value;
  };
  f.oninput = changed;
  f.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
    e.preventDefault();
    enter();
  };
  clear.hidden = !value;
  return el('div.writebox', {}, [f, clear]);
}
function pickOne(id, opts, val, set, label) {
  const s = el('select.field', { id, 'aria-label': label, onchange: (e) => set(e.target.value) }, opts.map(([v, t]) => el('option', { value: v, text: t })));
  s.value = val;
  return s;
}

// ---------------- Eslatmalar ----------------
const quick = { text: '', when: '1h', own: false, auto: null, seq: 0 };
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
  // Shu yerning o'zida: xohlagan narsasini yozib, vaqtini tanlab qo'shadi.
  const err = el('p.err', {});
  const add = async () => {
    if (!quick.text.trim()) return ((err.textContent = 'Avval nimani eslatish kerakligini yozing.'), $('q-text')?.focus());
    clearTimeout(typing);
    await readTime(quick);
    const auto = quick.when === 'auto' ? quick.auto : null;
    const r = await ask('add', { text: auto ? auto.text : quick.text, at: auto ? auto.at : formTime({ when: quick.when })?.toISOString() || null, repeat: auto ? auto.repeat : null });
    if (r.ok === false) return (err.textContent = r.error);
    Object.assign(quick, { text: '', when: '1h', own: false, auto: null });
    document.activeElement?.blur();
    renderPanel();
  };
  out.push(
    el('label.ask', { for: 'q-text', text: 'Yana nimani eslatay?' }, [el('small', { text: 'Xohlagan narsangizni oʻzingiz yozing' })]),
    writeBox({ id: 'q-text', hint: 'Masalan: soat beshda bankka', max: 200, value: quick.text, set: (v) => ((quick.text = v), (err.textContent = ''), typed(quick, 'list')), enter: add }),
    el('div.quick', {}, [
      pickOne('q-when', whens(quick), quick.when, (v) => {
        quick.own = v !== 'auto';
        if (v !== 'pick') return (quick.when = v);
        // Aniq kun va soat — to'liq shaklda, yozilgan matn bilan birga.
        clearForm();
        Object.assign(form, { text: quick.text, when: 'pick', own: true });
        Object.assign(quick, { text: '', when: '1h', own: false, auto: null });
        tab = 'add';
        document.activeElement?.blur();
        renderPanel();
      }, 'Qachon'),
      el('button.btn.main', { type: 'button', id: 'q-add', text: 'Qoʻshish', onclick: add }),
    ]),
    err
  );
  out.push(el('h2', { text: 'Eslatmalar va vazifalar' }));
  if (S.items.length) out.push(el('div', {}, S.items.map(row)));
  else out.push(el('p.note', { text: 'Hozircha boʻsh. Yuqoriga yozing yoki ovoz bilan ayting.' }));
  if (S.done.length) out.push(el('h2', { text: 'Bugun qilingan ishlar' }), el('div', {}, S.done.slice(-12).reverse().map((x) => el('p.done', { text: x.text }))));
  return out;
}

// ---------------- Sozlash ----------------
const set = (patch) => ask('set', patch);
const sw = (id, on, fn, label) => el('button.sw', { id, type: 'button', role: 'switch', 'aria-checked': String(Boolean(on)), 'aria-label': label, onclick: () => fn(!on) });
const row = (label, note, ctl) => el('div.row', {}, [el('span', { text: label }, [note ? el('small', { text: note }) : null]), ctl]);
let mics = [];
let outs = [];
let test = null; // «Ovozni sinash»: null | 'run' | { spoken, why }
window.tgOrb.on('devices', ({ list, outs: o }) => {
  mics = list || [];
  outs = o || [];
  if (tab === 'set' && !setup && S?.view === 'panel') renderPanel();
});
async function tryVoice() {
  test = 'run';
  renderPanel();
  const r = await ask('voice-test', {});
  test = { spoken: r.spoken === true, why: r.why || '' };
  if (S.view === 'panel' && tab === 'set' && !setup) renderPanel();
}
function viewSet() {
  const c = S.cfg;
  const p = c.prayer;
  if (!c.on) return [el('p.note', { text: 'Yordamchi oʻchirilgan: mikrofon tinglanmaydi, eslatmalar faqat oddiy xabar boʻlib chiqadi.' }), el('button.btn.main.wide.last', { type: 'button', text: 'Yoqish', onclick: () => ((setup = 'hello'), renderPanel()) })];
  return [
    row('Ismi', c.name, el('button.btn', { type: 'button', text: 'Oʻzgartirish', onclick: () => (Object.assign(wiz, { name: null, first: false, err: '' }), (setup = 'name'), renderPanel(), $('w-name').select()) })),
    row('Ovozi', '', pickOne('s-voice', [['female', 'Ayol'], ['male', 'Erkak']], c.voice, (v) => set({ voice: v }))),
    row('Ovozni sinash', '', el('button.btn', { type: 'button', id: 's-test', text: test === 'run' ? 'Gapiryapti…' : 'Eshitib koʻrish', disabled: test === 'run' || !S.ready, onclick: tryVoice })),
    test && test !== 'run' ? el(test.spoken ? 'p.note.res' : 'p.note.res.bad', { role: 'status', text: test.spoken ? `${test.why ? 'Hozir kompyuterning oddiy ovozida gapirdim, asosiy ovoz ishlamadi.' : 'Hozir gapirdim.'} ${FIX['']}` : `${WHY[test.why] || 'Ovoz chiqmadi'}. ${FIX[test.why] || FIX.server}` }) : null,
    outs.length > 1 || c.out ? row('Karnay', '', pickOne('s-out', [['', 'Standart'], ...outs.filter((m) => m.id !== 'default').map((m) => [m.id, m.label.slice(0, 40)])], outs.some((m) => m.id === c.out) ? c.out : '', (v) => set({ out: v }).then(tryVoice))) : null,
    el('h2', { text: 'Oʻzi eslatadi' }),
    row('Namoz vaqtlari', '', sw('s-pr', p.on, (v) => set({ prayer: { on: v } }), 'Namoz vaqtlari')),
    p.on ? row('Shahar', '', pickOne('s-city', S.prayer.cities.map((x) => [x.id, x.label]), p.city, (v) => set({ prayer: { city: v } }))) : null,
    p.on ? row('Oldindan aytish', '', pickOne('s-bef', [[0, 'Aytmasin'], [5, '5 daqiqa'], [10, '10 daqiqa'], [15, '15 daqiqa'], [30, '30 daqiqa']], p.before, (v) => set({ prayer: { before: Number(v) } }))) : null,
    p.on ? row('Masjidingizga moslash', 'Hisoblangan vaqtdan farqi', pickOne('s-shift', [-10, -5, -3, -2, -1, 0, 1, 2, 3, 5, 10].map((n) => [n, n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} daqiqa` : 'Farqsiz']), p.shift, (v) => set({ prayer: { shift: Number(v) } }))) : null,
    row('Ertalabki reja', 'Kompyuter kunda birinchi ochilganda', sw('s-brief', c.brief, (v) => set({ brief: v }), 'Ertalabki reja')),
    row('Kun yakuni', 'Qilingan ishlar, kelgan xabarlar va ertangi reja', el('div.pair', {}, [c.evening ? pickOne('s-ev', ['18:00', '19:00', '20:00', '21:00', '22:00', '23:00'].map((x) => [x, x]), c.eveningAt, (v) => set({ eveningAt: v }), 'Kun yakuni vaqti') : null, sw('s-eve', c.evening, (v) => set({ evening: v }), 'Kun yakuni')])),
    S.platform === 'win32' ? row('Telefonga qoʻngʻiroq', S.callsAvailable ? 'Telefon Windows’dagi «Telefon bilan aloqa» ilovasiga ulangan boʻlsa' : 'Bu kompyuterda topilmadi', sw('s-call', c.calls, (v) => set({ calls: v }), 'Telefonga qoʻngʻiroq')) : null,
    S.platform === 'win32' ? row('Kelgan xabarlar', S.messagesAvailable ? 'Kimdan kelganini aytadi, matnini soʻrasangiz oʻqiydi: Telegram, WhatsApp, SMS' : 'Bu kompyuterda topilmadi', sw('s-msg', c.messages, (v) => set({ messages: v }), 'Kelgan xabarlar')) : null,
    S.platform === 'win32' && c.messages ? el('p.note.tip', { text: 'Telegram uchun: Telegram → Settings → Notifications and Sounds → «Use Windows notifications» yoqilgan boʻlsin. SMS uchun telefon «Telefon bilan aloqa» ilovasiga ulangan boʻlsin.' }) : null,
    row('Fokus rejimi', S.focus ? `${S.focus.left} daqiqa qoldi, xabar va eslatmalar yigʻilyapti` : 'Shu payt xabar va eslatmalarni aytmaydi', S.focus ? el('button.btn', { type: 'button', id: 's-focus-off', text: 'Tugatish', onclick: () => ask('focus', { minutes: 0 }) }) : pickOne('s-focus', [[0, 'Oʻchiq'], [25, '25 daqiqa'], [45, '45 daqiqa'], [60, '1 soat'], [90, '1,5 soat'], [120, '2 soat']], 0, (v) => Number(v) && (document.activeElement?.blur(), ask('focus', { minutes: Number(v) })), 'Fokus rejimi')),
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
    el('p.note', { text: 'Ismini yoki unga juda oʻxshash soʻzni aytmaguningizcha gaplar shu kompyuterdan chiqmaydi va saqlanmaydi. Ismidan keyingi gap va eslatmalar matni tushunish uchun ToshkentGPT serveriga yuborilishi mumkin, ovozingiz saqlanmaydi. Kelgan xabarlar va ekrandagi matn faqat shu kompyuterda ovozga aylanadi, hech qayerga yuborilmaydi. Javob yuborishni buyursangiz, suhbat oynasini AI agent ochib yozadi.' }),
    el('button.btn.wide.last', { type: 'button', text: 'Yordamchini oʻchirish', onclick: () => ask('off') }),
  ].filter(Boolean);
}

// ---------------- Birinchi sozlash ----------------
const NAMES = ['Toshkent GPT', 'Doʻstim', 'Jasur', 'Laylo', 'Malika', 'Temur'];
const wiz = { name: null, prayer: true, city: 'toshkent', first: true, err: '' };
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
        el('button.btn.main.wide', { type: 'button', id: 'w-on', text: 'Mikrofonni yoqish', onclick: () => (Object.assign(wiz, { name: null, first: true, err: '' }), (setup = 'load'), ask('on', {}), renderPanel()) }),
        el('button.btn.quiet.wide', { type: 'button', text: 'Hozir emas', onclick: () => ((setup = null), ask('close')) }),
      ]
    );
  }
  if (setup === 'load') {
    if (S.ready && !S.micError) {
      setup = 'name';
      setTimeout(() => $('w-name')?.focus(), 60);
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
      if (!wiz.name.trim()) {
        wiz.err = 'Ism yozing yoki pastdagilardan birini tanlang.';
        renderPanel();
        return $('w-name').focus();
      }
      const r = await ask('enroll', { name: wiz.name });
      wiz.err = r.ok ? '' : r.error;
      if (r.ok) setup = 'teach';
      renderPanel();
      render();
    };
    // Birinchi marta — bo'sh (o'zi yozsin), keyin — hozirgi ismi turadi: o'chirib, boshqasini yozadi.
    wiz.name ??= wiz.first && S.cfg.name === NAMES[0] ? '' : S.cfg.name;
    const inp = writeBox({ id: 'w-name', hint: 'Ism yoki soʻz yozing', max: 30, value: wiz.name, set: (v) => ((wiz.name = v), (wiz.err = ''), mark()), enter: go });
    const mark = () => {
      document.querySelectorAll('.names .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.textContent === wiz.name.trim())));
      document.querySelector('.setup .err').textContent = '';
    };
    return box(
      [el('h2', { text: 'Uni nima deb chaqirasiz?' }), el('label.ask', { for: 'w-name', text: 'Oʻzingiz xohlagan ismni yozing' }, [el('small', { text: 'Istalgan ism yoki soʻz boʻladi. Ikki-uch boʻgʻinlisi yaxshi eshitiladi.' })]), inp, el('p.err', { text: wiz.err }), el('h3', { text: 'Yoki tayyoridan tanlang' }), el('div.chips.names', {}, NAMES.map((n) => el('button.chip', { type: 'button', 'aria-pressed': String(wiz.name === n), text: n, onclick: () => ((wiz.name = n), (wiz.err = ''), renderPanel()) })))],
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
  $('who').textContent = S.hint === 'call' ? 'Telefon' : S.hint === 'read' && S.state === 'speak' ? 'Oʻqiyapman' : who;
  $('why').textContent = S.state === 'speak' && S.voice === 'off' ? WHY[S.voiceErr] || '' : '';
  $('say').textContent = S.state === 'listen' && /^Eshityapman/.test(S.caption) ? '' : S.caption || '';
  const b = (t, fn, main) => el(main ? 'button.btn.main' : 'button.btn', { type: 'button', text: t, onclick: fn });
  const acts = {
    alert: [b('Bajarildi', () => ask('alert', { op: 'done' }), true), b('10 daqiqadan keyin', () => ask('alert', { op: 'later' }))],
    confirm: [b('Ha', () => ask('answer', { ok: true }), true), b('Yoʻq', () => ask('answer', { ok: false }))],
    pro: [b('Tariflarni koʻrish', () => ask('go', { to: 'pro' }), true)],
    signin: [b('Hisobga kirish', () => ask('go', { to: 'signin' }), true)],
    msg: [b('Oʻqib ber', () => ask('read-msg'), true)],
    read: [b('Toʻxtatish', () => ask('read-stop'))],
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
  if (S.view === 'talk') {
    const k = [S.state, S.hint, S.caption, S.voice, S.voiceErr].join('|');
    if (k !== lastTalk) renderTalk();
    lastTalk = k;
  } else lastTalk = '';
  if (S.view === 'panel') {
    // Yozib turgan odamning matni o'chib ketmasin.
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) && document.activeElement.type !== 'button';
    if (!typing || setup === 'teach' || setup === 'load') renderPanel();
    const bar = $('w-bar');
    if (bar) bar.style.width = `${S.loadPct || 0}%`;
  }
  kick();
}

window.tgOrb.on('state', (s) => {
  const first = !S;
  S = s;
  outId = s.cfg.out || '';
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
