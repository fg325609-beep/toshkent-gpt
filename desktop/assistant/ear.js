'use strict';

// ============================================================
// QULOQ (v1.4.0) — yashirin sahifa: mikrofonni tinglaydi va gapni SHU KOMPYUTERDA matnga o'giradi.
//
// Ovoz bu sahifadan tashqariga faqat asosiy jarayon so'raganda chiqadi: ism aytilgandan
// keyingi gap (AI tushunishi uchun). Ism aytilmagan gaplar hech qayerga yuborilmaydi va saqlanmaydi.
//
// Rejimlar: 'idle' — ismni kutadi (gapning faqat boshi tekshiriladi, protsessor bekorga band bo'lmaydi);
//           'command' — buyruqni tinglaydi; 'enroll' — ism o'rgatish; 'off' — tinglamaydi.
// ============================================================

const RATE = 16000;
const FRAME = 480; // 30 ms
const PRE = 15; // gap boshidan oldingi 450 ms
const send = (type, data) => window.tgOrb.send(type, data);

let mode = 'off';
let ctx = null;
let stream = null;
let node = null;
let model = null;
let starting = null;

let floor = -58; // xona shovqini (dB)
let seg = null; // hozirgi gap
let pre = [];
let voiced = [];
let levelAt = 0;
let batch = [];
let segId = 0;
let endMs = 650;
let deadline = 0;
let words = null; // hozir kutilayotgan qisqa javoblar («ha», «yoʻq», «oʻqi» …)

const db = (f) => {
  let s = 0;
  for (let i = 0; i < f.length; i++) s += f[i] * f[i];
  return 10 * Math.log10(s / f.length + 1e-10);
};

function wavOf(frames) {
  const n = frames.length * FRAME;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, n * 2, true);
  let o = 44;
  for (const f of frames) for (let i = 0; i < FRAME; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, f[i])) * 32767, true);
  return new Uint8Array(buf);
}

// Har gapga alohida "eshituvchi": oldingi gapning kechikkan javobi keyingisiga aralashmaydi.
// Model har bir bo'lakka aynan bitta javob qaytaradi — shu bilan yakuniy javob qaysi ekani bilinadi.
function makeRec(s) {
  const r = new model.KaldiRecognizer(RATE);
  s.rec = r;
  s.pick = '';
  s.pickDone = true;
  if (words?.length) {
    // Bir bo'g'inli javobni erkin model adashtiradi («ha» → «ra», «oʻqi» → «oʻgʻri»). Shuning uchun yonida faqat
    // kutilayotgan so'zlarni biladigan ikkinchi eshituvchi ishlaydi; boshqa gap unda [unk] bo'lib chiqadi.
    try {
      const q = new model.KaldiRecognizer(RATE, JSON.stringify([...words, '[unk]']));
      s.rec2 = q;
      s.pickDone = false;
      s.got2 = 0;
      const heard = [];
      const on2 = (final, m) => {
        s.got2++;
        if (final && m.result?.text) heard.push(m.result.text);
        if (s.closing && s.got2 >= s.sent) {
          s.pick = heard.join(' ').trim();
          s.pickDone = true;
          if (s.done) deliver(s);
        }
      };
      q.on('partialresult', (m) => on2(false, m));
      q.on('result', (m) => on2(true, m));
    } catch {
      s.rec2 = null;
      s.pickDone = true;
    }
  }
  s.sent = 0;
  s.got = 0;
  const onAny = (final, m) => {
    s.got++;
    const t = (final ? m.result?.text : m.result?.partial) || '';
    if (final && t) s.text.push(t);
    if (s.closing) {
      if (s.got >= s.sent) {
        s.done = true;
        if (s.pickDone) deliver(s);
        else s.timer2 = setTimeout(() => deliver(s), 1200); // ikkinchisi kechiksa — kutib qolmaymiz
      }
      return;
    }
    if (!s.skipped && t) send('partial', { id: s.id, mode, text: final ? s.text.join(' ') : [...s.text, t].join(' ') });
  };
  r.on('partialresult', (m) => onAny(false, m));
  r.on('result', (m) => onAny(true, m));
}

function flush(s) {
  if (!batch.length || !s?.rec) return;
  const out = new Float32Array(batch.length * FRAME);
  batch.forEach((f, i) => out.set(f, i * FRAME));
  batch = [];
  s.sent++;
  s.rec2?.acceptWaveformFloat(out.slice(), RATE);
  s.rec.acceptWaveformFloat(out, RATE);
}

function drop(s) {
  s.skipped = true;
  s.frames = [];
  batch = [];
  try {
    s.rec?.remove();
    s.rec2?.remove();
  } catch {}
  s.rec = s.rec2 = null;
}

function begin() {
  seg = { id: ++segId, frames: [...pre], silent: 0, skipped: false, text: [], started: Date.now() };
  makeRec(seg);
  batch = [...pre];
  flush(seg);
  send('speech', { on: true, id: seg.id });
}

function finish() {
  const s = seg;
  if (!s) return;
  seg = null;
  pre = [];
  voiced = [];
  if (s.skipped) return;
  flush(s);
  s.mode = mode;
  s.closing = true;
  deadline = 0; // gap eshitildi, qarorni uning matni beradi: «jimlik» xabari undan oʻzib ketmasin
  s.sent++;
  s.rec.retrieveFinalResult();
  s.rec2?.retrieveFinalResult();
  s.timer = setTimeout(() => deliver(s), 9000); // model javob bermay qolsa — kutib qolmaymiz
}

function deliver(s) {
  if (!s.rec) return;
  clearTimeout(s.timer);
  clearTimeout(s.timer2);
  s.rec.remove();
  s.rec2?.remove();
  s.rec = s.rec2 = null;
  const full = s.text.join(' ').replace(/\s+/g, ' ').trim();
  // Oxiridagi jimlikni qirqamiz — serverga kichikroq fayl ketsin.
  const cut = s.frames.slice(0, Math.max(20, s.frames.length - Math.max(0, s.silent - 8)));
  send('utterance', { id: s.id, mode: s.mode, text: full, pick: s.pick, ms: s.frames.length * 30, wav: wavOf(cut) });
}

function onFrame(f) {
  if (mode === 'off') return;
  const e = db(f);
  // Shovqin darajasi: pastga tez, yuqoriga sekin moslashadi (doimiy musiqa ham bir necha soniyada "fon"ga aylanadi).
  if (e < floor) floor += (e - floor) * 0.25;
  else floor += Math.min(0.045, (e - floor) * 0.004);
  floor = Math.max(-75, Math.min(-28, floor));
  const loud = e > Math.max(floor + 9, -54);

  const now = performance.now();
  if (now - levelAt > 45 && (mode === 'command' || mode === 'enroll' || seg?.named)) {
    levelAt = now;
    send('level', { v: Math.max(0, Math.min(1, (e - Math.max(floor, -60)) / 34)) });
  }

  if (!seg) {
    pre.push(f);
    if (pre.length > PRE) pre.shift();
    voiced.push(loud ? 1 : 0);
    if (voiced.length > 6) voiced.shift();
    if (model && voiced.reduce((a, b) => a + b, 0) >= 3) begin();
    else if (deadline && Date.now() > deadline) {
      deadline = 0;
      send('silence', {});
    }
    return;
  }
  seg.silent = loud ? 0 : seg.silent + 1;
  if (!seg.skipped) {
    seg.frames.push(f);
    batch.push(f);
    if (batch.length >= 5) flush(seg);
  }
  const len = Date.now() - seg.started;
  if (seg.silent * 30 >= (seg.named ? 950 : endMs)) finish();
  else if (len > 20000) finish();
  else if (mode === 'idle' && !seg.named && !seg.skipped && len > 3200) {
    // Gap boshida ism yo'q — bu bizga aytilmagan. Qolganini tinglamaymiz.
    drop(seg);
  }
}

async function loadModel(url) {
  if (model) return;
  model = await window.Vosk.createModel(url, -1);
  model.on('error', (m) => send('error', { where: 'model', message: String(m?.error || '') }));
}

/**
 * Mikrofon doim yoniq turadi. Bluetooth naushnik mikrofoni ochiq tursa, naushnik "telefon" rejimiga o'tadi:
 * musiqa buziladi, ba'zi kompyuterlarda ovoz umuman eshitilmay qoladi. Shuning uchun odam o'zi tanlamagan
 * bo'lsa va kompyuterning o'z mikrofoni bo'lsa — o'shani olamiz.
 */
async function bestMic(deviceId) {
  if (deviceId) return deviceId;
  const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'audioinput');
  const BT = /bluetooth|hands-?free|airpods|\bbuds\b|\btws\b/i;
  const std = all.find((d) => d.deviceId === 'default') || all[0];
  if (!std || !BT.test(std.label)) return '';
  const own = all.find((d) => !['default', 'communications'].includes(d.deviceId) && d.label && !BT.test(d.label) && !/monitor|stereo mix|virtual|cable|стерео микшер/i.test(d.label));
  return own?.deviceId || '';
}

async function openMic(wanted) {
  closeMic();
  const deviceId = await bestMic(wanted);
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(deviceId ? { deviceId: { ideal: deviceId } } : {}) },
  });
  ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'balanced' });
  await ctx.audioWorklet.addModule('worklet.js');
  const src = ctx.createMediaStreamSource(stream);
  node = new AudioWorkletNode(ctx, 'cap', { numberOfInputs: 1, numberOfOutputs: 0 });
  node.port.onmessage = (e) => onFrame(e.data);
  src.connect(node);
  const track = stream.getAudioTracks()[0];
  track.addEventListener('ended', () => {
    send('mic', { ok: false, reason: 'ended' });
    setTimeout(() => openMic(wanted).then(() => send('mic', { ok: true }), () => {}), 3000);
  });
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
}

function closeMic() {
  try {
    node?.port.close();
    node?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
  } catch {}
  node = stream = ctx = null;
}

window.tgOrb.on('start', async ({ modelUrl, deviceId }) => {
  if (starting) return;
  starting = (async () => {
    try {
      await openMic(deviceId);
      send('mic', { ok: true });
    } catch (err) {
      send('mic', { ok: false, reason: err?.name === 'NotAllowedError' ? 'denied' : err?.name === 'NotFoundError' ? 'none' : 'busy', message: String(err?.message || err).slice(0, 200) });
      starting = null;
      return;
    }
    try {
      await loadModel(modelUrl);
      send('ready', {});
    } catch (err) {
      send('error', { where: 'load', message: String(err?.message || err).slice(0, 300) });
    }
    starting = null;
  })();
});

window.tgOrb.on('mode', (m) => {
  const was = mode;
  mode = m.mode;
  endMs = m.endMs || (mode === 'idle' ? 650 : mode === 'enroll' ? 750 : 1000);
  deadline = m.waitMs ? Date.now() + m.waitMs : 0;
  words = Array.isArray(m.words) ? m.words : null;
  if (mode === 'off' || (was !== mode && !m.keep)) {
    if (seg && !seg.skipped) drop(seg);
    seg = null;
    pre = [];
    voiced = [];
  }
});
// Asosiy jarayon ismni eshitdi: gapni oxirigacha tinglaymiz.
window.tgOrb.on('named', ({ id }) => {
  if (seg && seg.id === id) seg.named = true;
});
window.tgOrb.on('reopen', ({ deviceId }) => {
  openMic(deviceId).then(
    () => send('mic', { ok: true }),
    (err) => send('mic', { ok: false, reason: err?.name === 'NotAllowedError' ? 'denied' : 'none' })
  );
});
window.tgOrb.on('close', () => {
  mode = 'off';
  closeMic();
});
window.tgOrb.on('devices', async () => {
  const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.deviceId !== 'communications');
  const of = (kind, name) => all.filter((d) => d.kind === kind).map((d) => ({ id: d.deviceId, label: d.label || name }));
  send('devices', { list: of('audioinput', 'Mikrofon'), outs: of('audiooutput', 'Karnay') });
});

// Batareya darajasi (kam qolsa aytib qo'yish uchun).
navigator.getBattery?.().then((b) => {
  const tell = () => send('battery', { level: Math.round(b.level * 100), charging: b.charging });
  b.addEventListener('levelchange', tell);
  b.addEventListener('chargingchange', tell);
  tell();
}, () => {});

send('hello', {});
