'use strict';

// ============================================================
// OVOZLI YORDAMCHI (v1.4.0) — asosiy jarayon.
//
//   quloq (yashirin oyna)  →  ism eshitildimi?  →  buyruq  →  bajarish  →  sharcha javobni aytadi
//
//  * Ism va oddiy buyruqlar (ilova ochish, soat, namoz, ovoz …) kompyuterning o'zida tushuniladi.
//  * Murakkab gap — faqat ism aytilgandan keyingi ovoz bo'lagi — serverga (AI) boradi.
//  * Katta ishlar Kod bo'limidagi o'sha agentga topshiriladi (yashirin ishchi oyna), xavfli
//    amallarda ruxsat oynasi avvalgidek chiqadi.
//  * Eslatma, namoz vaqti, qo'ng'iroq, batareya va kun rejasi — o'zi gapiradi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const core = require('./assistant-core');
const namoz = require('./namoz');
const { createReminders, dayKey } = require('./reminders');
const { createCallWatcher, callerPhrase } = require('./calls-win');
const speechModel = require('./speech-model');
const { listApps, findApp, launchApp } = require('./apps');
const { createWinInput } = require('./input-win');

const HOST = 'yordamchi';
const PAGE = (f) => `tgapp://${HOST}/${f}`;
const FOLLOW_MS = 6000;
const LISTEN_MS = 8000;
const PANEL = { width: 384, height: 600 };
const TALK = { width: 420, height: 190 };
const DOT = { width: 80, height: 80 };

const DEFAULTS = {
  on: false, invited: false, name: core.DEFAULT_NAME, heard: [], voice: 'female', side: 'right', y: 0.62, dot: true, autostart: true, hotkey: true, mic: '', out: '',
  brief: true, evening: true, eveningAt: '21:00', calls: true, battery: true, rest: false, restEvery: 50,
  prayer: { on: true, city: 'toshkent', before: 10, at: true, shift: 0 },
  quiet: { on: true, from: '23:00', to: '06:00' },
};

// Oldindan tayyorlab qo'yiladigan (internetsiz ham aytiladigan) gaplar.
const P = {
  here: ['Shu yerdaman.', 'Labbay, eshitaman.', 'Ha, eshitaman.'],
  ok: ['Xoʻp.', 'Tayyor.', 'Boʻldi.'],
  open: ['Ochyapman.', 'Hozir ochaman.'],
  work: ['Xoʻp, bajaryapman.', 'Hozir qilaman.'],
  again: 'Yaxshi eshitmadim. Qaytarib yuboring.',
  offline: 'Internet yoʻq. Hozir ilova ochish, soat, namoz vaqti va eslatmalar ishlaydi.',
  pro: 'Bu ish uchun Pro tarifi kerak.',
  signin: 'Avval ilovada hisobingizga kiring.',
  limit: 'Bugungi limit tugadi. Oddiy buyruqlar ishlayveradi.',
  failed: 'Boʻlmadi. Birozdan keyin yana urinib koʻring.',
  done: 'Tayyor, bajardim.',
  ask: 'Ekranda ruxsat soʻrayapman.',
  stopped: 'Toʻxtatdim.',
  hello: 'Assalomu alaykum! Nima yordam kerak?',
  thanks: 'Arzimaydi.',
  saved: 'Eslab qoldim, vaqtida aytaman.',
  todo: 'Yozib qoʻydim.',
  noapp: 'Bunday ilovani topolmadim.',
  battery: 'Batareya kam qoldi. Quvvatga ulab qoʻying.',
  rest: 'Anchadan beri ishlayapsiz. Bir necha daqiqa dam olib, koʻzingizga ham dam bering.',
  quiet: 'Xoʻp, jim turaman.',
  ready: 'Tayyor! Endi ismimni aytib chaqirsangiz boʻladi.',
  test: 'Salom! Ovozim yaxshi eshitilyaptimi?',
};
const PRAYER_SAY = {};
for (const k of ['bomdod', 'peshin', 'asr', 'shom', 'xufton']) PRAYER_SAY[k] = { at: `${namoz.NAMES[k]} namozi vaqti kirdi.` };
const CITY = /^(?:shah|shaxr|vilo|tuman|davlat|metro|ko'cha|xalqaro|aerop|bozor|havo|iqlim|yo'l|temir|milliy|univers|institut|shimol|janub|atrof|osmon|kunlik|vaqti|bor|kel|qayt|uch|ko'ch|yashay)/;
const pick = (x) => (Array.isArray(x) ? x[Math.floor(Math.random() * x.length)] : x);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (file, args, timeout = 8000) => new Promise((resolve) => execFile(file, args, { timeout, windowsHide: true }, (err, stdout) => resolve({ ok: !err, out: String(stdout || '') })));

/** Matnni ovoz uchun qisqartiradi: markdown'siz, 1–2 gap. */
function forVoice(text, max = 260) {
  const t = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#`>|]+/g, '')
    .replace(/^\s*[-•\d.]+\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 60 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function createAssistant(o) {
  const { app, BrowserWindow, screen, session, net, ipcMain, globalShortcut, powerMonitor, desktopCapturer, shell, dataDir, site, icon, openMain, isTest = false, log = () => {} } = o;
  const platform = o.platform || process.platform;
  const cfgFile = path.join(dataDir, 'yordamchi.json');
  const voiceDir = path.join(dataDir, 'ovoz');
  const modelDir = path.join(dataDir, 'nutq');

  let cfg = load();
  let ear = null;
  let orb = null;
  let worker = null;
  let state = 'off'; // off | loading | idle | listen | think | work | speak
  let caption = '';
  let view = 'dot'; // dot | talk | panel | hidden
  let modelUrl = '';
  let ready = false;
  let micError = '';
  let loadPct = null;
  let quietUntil = 0;
  let enroll = null; // { name, heard: [] }
  let task = null; // { id, text, startedAt }
  let expect = null; // { kind:'yes', run() } — ovozli "ha / yo'q" kutilyapti
  let lastAlert = null; // eslatma: "bajardim" / "keyinroq"
  let status = { at: 0, signedIn: false, pro: false, name: '' };
  let hint = ''; // sharcha yonidagi tugma: 'pro' | 'signin' | 'alert' | 'call' | 'task' | 'confirm'
  let speaking = null;
  let voice = ''; // gapirish paytida: 'wait' (ovoz tayyorlanyapti) | 'on' (hozir eshitilyapti) | 'off' (faqat yozma)
  let voiceErr = ''; // oxirgi javob nega ovozsiz qoldi: offline | signin | limit | busy | server | output | nodevice
  let wokeSeg = 0;
  let bareSeg = 0;
  let wokeTo = 0;
  let turn = 0;
  let quitting = false;
  const timers = new Set();
  let battery = { level: null, charging: true, warned: 0 };
  let activeSince = Date.now();
  let winKeys = null;

  function load() {
    let j = {};
    try {
      j = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
    } catch {}
    return { ...DEFAULTS, ...j, prayer: { ...DEFAULTS.prayer, ...j.prayer }, quiet: { ...DEFAULTS.quiet, ...j.quiet } };
  }
  function saveCfg(patch) {
    cfg = { ...cfg, ...patch };
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
    } catch {}
    push();
  }

  const reminders = createReminders({ file: path.join(dataDir, 'eslatmalar.json'), onFire: (it, x) => alertReminder(it, x), onChange: () => push() });
  const prayerAt = (name, date) => namoz.dayTimes(date, cfg.prayer)[name] || null;

  // ---------------- Oynalar ----------------
  const alive = (w) => w && !w.isDestroyed();
  const tell = (w, type, data) => {
    try {
      if (alive(w)) w.webContents.send(`ya:${type}`, data);
    } catch {}
  };
  const pagePrefs = () => ({ preload: path.join(__dirname, '..', 'assistant', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false });
  function lockDown(w) {
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }

  function bounds(kind) {
    const d = screen.getPrimaryDisplay().workArea;
    const s = kind === 'panel' ? { width: Math.min(PANEL.width, d.width - 20), height: Math.min(PANEL.height, d.height - 24) } : kind === 'talk' ? TALK : DOT;
    const cy = d.y + d.height * Math.max(0.12, Math.min(0.9, cfg.y));
    const y = Math.round(Math.max(d.y + 8, Math.min(d.y + d.height - s.height - 8, cy - s.height / 2)));
    const x = cfg.side === 'left' ? d.x + 4 : d.x + d.width - s.width - 4;
    return { x, y, ...s };
  }

  function makeOrb() {
    if (alive(orb)) return;
    orb = new BrowserWindow({
      ...bounds('dot'), show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: platform !== 'linux', title: 'ToshkentGPT yordamchi', icon, type: platform === 'linux' ? 'toolbar' : undefined, webPreferences: { ...pagePrefs(), autoplayPolicy: 'no-user-gesture-required' },
    });
    orb.setAlwaysOnTop(true, 'floating');
    try {
      orb.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    } catch {}
    lockDown(orb);
    orb.loadURL(PAGE('orb.html'));
    orb.on('blur', () => view === 'panel' && !enroll && !isTest && setView('dot'));
    orb.on('closed', () => (orb = null));
  }

  function makeEar() {
    if (alive(ear)) return;
    ear = new BrowserWindow({ width: 300, height: 200, show: false, title: 'ToshkentGPT quloq', webPreferences: pagePrefs() });
    lockDown(ear);
    ear.loadURL(PAGE('ear.html'));
    ear.webContents.on('render-process-gone', () => {
      ready = false;
      ear?.destroy();
      ear = null;
      if (cfg.on && !quitting) setTimeout(makeEar, 1500);
    });
    ear.on('closed', () => (ear = null));
  }

  function setView(v, { focus = false } = {}) {
    view = v;
    if (!alive(orb)) return;
    if (platform !== 'linux') orb.setIgnoreMouseEvents(v === 'talk', { forward: true }); // bo'sh joyi bosishga xalal bermaydi
    const show = v === 'panel' || v === 'talk' || (v === 'dot' && cfg.on && cfg.dot);
    if (!show) {
      orb.hide();
      push();
      return;
    }
    orb.setBounds(bounds(v));
    push();
    if (platform !== 'linux') orb.setFocusable(v === 'panel');
    if (!orb.isVisible()) orb.showInactive();
    orb.setAlwaysOnTop(true, v === 'talk' ? 'screen-saver' : 'floating');
    if (focus && v === 'panel') {
      app.focus?.({ steal: true });
      orb.focus();
    }
  }

  function snapshot() {
    const now = new Date();
    const t = reminders.today();
    return {
      cfg, state, caption, view, voice, voiceErr, ready, micError, loadPct, hint, alert: lastAlert ? { id: lastAlert.id, text: lastAlert.text } : null,
      enroll: enroll ? { name: enroll.name, count: enroll.heard.length, last: enroll.last || '' } : null,
      quietUntil: quietUntil > Date.now() ? quietUntil : 0,
      status: { signedIn: status.signedIn, pro: status.pro, name: status.name },
      items: reminders.list(), done: t.done, platform, callsAvailable: platform === 'win32' && calls.available(),
      prayer: { cities: Object.entries(namoz.CITIES).map(([id, [label]]) => ({ id, label })), today: namoz.ORDER.map((k) => ({ id: k, label: namoz.NAMES[k], time: core.hhmm(prayerAt(k, now)) })), next: (() => { const n = namoz.nextPrayer(now, cfg.prayer); return n ? { id: n.name, label: namoz.NAMES[n.name], when: core.sayWhen(n.at, now) } : null; })() },
      task: task ? { text: task.text, step: task.step || '' } : null,
    };
  }
  let pushTimer = null;
  function push() {
    if (pushTimer) return;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      const s = snapshot();
      tell(orb, 'state', s);
      o.onState?.(s);
    }, 15);
  }

  function setState(next, text, { hint: h } = {}) {
    state = next;
    if (text !== undefined) caption = text;
    hint = h !== undefined ? h : next === 'idle' ? '' : hint;
    if (view !== 'panel') {
      if (next === 'idle' || next === 'off' || next === 'loading') setView('dot');
      else setView('talk');
    } else push();
  }

  function earMode(mode, extra = {}) {
    tell(ear, 'mode', { mode, ...extra });
  }

  // ---------------- Server ----------------
  async function api(pathname, body, timeout = 25000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await session.defaultSession.fetch(`${site}${pathname}`, {
        method: body ? 'POST' : 'GET', headers: { ...(body ? { 'content-type': 'application/json' } : {}), accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: ctrl.signal, cache: 'no-store', credentials: 'include',
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    } finally {
      clearTimeout(t);
    }
  }
  const online = () => net.isOnline?.() !== false;

  async function checkStatus(force = false) {
    if (!force && Date.now() - status.at < 5 * 60e3) return status;
    try {
      const r = await api('/api/assistant', null, 8000);
      if (r.status === 200 && r.body) status = { at: Date.now(), signedIn: Boolean(r.body.signedIn), pro: Boolean(r.body.pro), name: String(r.body.name || '').slice(0, 40), off: Boolean(r.body.off) };
    } catch {}
    push();
    return status;
  }

  // ---------------- Ovoz ----------------
  const voiceFile = (text) => path.join(voiceDir, `${crypto.createHash('sha1').update(`${cfg.voice}|${text}`).digest('hex')}.mp3`);

  /** Matnning ovozi: { mp3 } yoki { why } (nega yo'q) yoki { later } (oldindan tayyorlashda navbat kutilsin). */
  async function getVoice(text, { private: priv = false, ahead = false, timeout = 13000 } = {}) {
    const f = voiceFile(text);
    try {
      const b = fs.readFileSync(f);
      if (b.length > 400) {
        fs.utimes(f, new Date(), new Date(), () => {});
        return { mp3: b };
      }
    } catch {}
    if (!online()) return { why: 'offline' };
    let r;
    try {
      r = await api('/api/assistant/say', { text, voice: cfg.voice, private: priv, ...(ahead ? { ahead: true } : {}) }, ahead ? 50000 : timeout);
    } catch {
      return { why: online() ? 'server' : 'offline' };
    }
    if (r.body?.later) return { later: true };
    if (r.status === 401) return { why: 'signin' };
    if (r.status !== 200 || !r.body?.audio) return { why: ['limit', 'busy'].includes(r.body?.why) ? r.body.why : r.status === 429 ? 'limit' : 'server' };
    const b = Buffer.from(r.body.audio, 'base64');
    if (b.length < 400) return { why: 'server' };
    try {
      fs.mkdirSync(voiceDir, { recursive: true });
      fs.writeFileSync(f, b);
    } catch {}
    return { mp3: b };
  }

  function trimVoices() {
    try {
      const list = fs.readdirSync(voiceDir).map((n) => ({ f: path.join(voiceDir, n), s: fs.statSync(path.join(voiceDir, n)) }));
      let size = list.reduce((a, x) => a + x.s.size, 0);
      for (const x of list.sort((a, b) => a.s.mtimeMs - b.s.mtimeMs)) {
        if (size < 40e6) break;
        fs.unlinkSync(x.f);
        size -= x.s.size;
      }
    } catch {}
  }

  let warming = false;
  let warmAt = 0; // keyingi urinish shu vaqtdan keyin
  const warmList = () => [...Object.values(P).flat(), ...Object.values(PRAYER_SAY).map((x) => x.at), ...['bomdod', 'peshin', 'asr', 'shom', 'xufton'].map((k) => beforeText(k))];
  /**
   * Tez-tez aytiladigan gaplarni oldindan, shoshmasdan tayyorlaydi — keyin javob darhol va internetsiz ham chiqadi.
   * Ovoz xizmatining chegarasi past: hammasini birdan so'rasak, jonli javobga joy qolmaydi. Shuning uchun
   * server navbat beradi (later), xato bo'lsa — yarim soatdan keyin yana urinamiz.
   */
  async function warm() {
    if (warming || !cfg.on || Date.now() < warmAt) return;
    warming = true;
    const gender = cfg.voice;
    try {
      if ((await checkStatus()).signedIn) {
        let waits = 0;
        for (const t of warmList()) {
          for (;;) {
            if (!cfg.on || quitting || gender !== cfg.voice || fs.existsSync(voiceFile(t))) break;
            if (state !== 'idle') {
              await wait(3000);
              continue;
            }
            const v = await getVoice(t, { ahead: true });
            if (v.mp3) {
              waits = 0;
              break;
            }
            if (v.why || ++waits > 12) {
              warmAt = Date.now() + 30 * 60e3;
              return;
            }
            await wait(o.warmGap ?? 13000);
          }
          if (!cfg.on || quitting || gender !== cfg.voice) return;
          await wait(Math.min(400, o.warmGap ?? 400));
        }
        warmAt = Date.now() + 6 * 3600e3;
      }
      trimVoices();
    } finally {
      warming = false;
      if (cfg.on && !quitting && gender !== cfg.voice) {
        warmAt = 0;
        later(warm, 500);
      }
    }
  }

  const inQuietHours = (now = new Date()) => {
    if (!cfg.quiet.on) return false;
    const t = core.hhmm(now);
    const { from, to } = cfg.quiet;
    return from <= to ? t >= from && t < to : t >= from || t < to;
  };

  /** Foydalanuvchi boshqa ilovada mikrofon orqali gaplashyaptimi (Zoom, Telegram qo'ng'irog'i)? */
  async function inCall() {
    try {
      if (platform === 'win32') {
        const r = await run('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone', '/s', '/v', 'LastUsedTimeStop'], 2500);
        let key = '';
        for (const line of r.out.split(/\r?\n/)) {
          if (/^HKEY/.test(line)) key = line;
          else if (/LastUsedTimeStop\s+REG_QWORD\s+0x0\s*$/i.test(line) && !/toshkentgpt|electron/i.test(key)) return true;
        }
      } else if (platform === 'linux') {
        const r = await run('pactl', ['list', 'source-outputs'], 2000);
        return [...r.out.matchAll(/application\.name = "([^"]+)"/g)].some((m) => !/toshkentgpt|electron/i.test(m[1]));
      }
    } catch {}
    return false;
  }

  /** Javob ovozsiz (faqat yozma) qoldi: «Gapiryapman» deb turmaymiz, sababini ko'rsatamiz. */
  function silent(why) {
    voice = 'off';
    voiceErr = why || '';
    push();
  }

  /**
   * Gapiradi va yozuvini ko'rsatadi. asked — foydalanuvchi hozir so'ragan (doim ovoz bilan aytiladi);
   * own — o'zi belgilagan vaqt (eslatma, taymer): tungi jim soatlarda ham aytiladi, "jim tur" desa — yo'q.
   * next: 'listen' | 'none' — gapirib bo'lgach nima qilish (odatda — kutish holatiga qaytadi).
   * Qaytaradi: oxirigacha aytildimi.
   */
  async function say(text, { asked = false, own = false, private: priv = true, follow = false, next = '', hint: h = '', hold = 0, common = false } = {}) {
    const my = ++turn;
    const line = String(text || '').trim();
    if (!line) return false;
    earMode('off');
    voice = 'wait';
    voiceErr = '';
    setState('speak', line, { hint: h });
    const mute = !asked && (Date.now() < quietUntil || (!own && inQuietHours()) || (await inCall()));
    let spoken = false;
    if (mute) silent('');
    else {
      const { mp3, why } = await getVoice(line, { private: priv && !common });
      if (my !== turn) return false;
      if (!mp3) log(`ovoz yoʻq: ${why}`);
      const play = (type, data) =>
        new Promise((resolve) => {
          speaking = { my, resolve };
          tell(orb, type, { id: my, ...data });
          setTimeout(() => speaking?.my === my && speaking.resolve(false), 45000);
        });
      if (mp3) spoken = await play('play', { mp3: new Uint8Array(mp3), out: cfg.out });
      // Server ovozi bo'lmasa — kompyuterning o'z ovozi (bo'lsa): jim qolgandan yaxshi.
      else spoken = await play('local', { texts: { uz: core.forLocalVoice(line, 'uz'), ru: core.forLocalVoice(line, 'ru'), tr: core.forLocalVoice(line, 'tr') } });
      if (speaking?.my === my) speaking = null;
      if (my !== turn) return spoken;
      if (!spoken) {
        silent(mp3 ? voiceErr || 'output' : why);
        if (!mp3) tell(orb, 'chime', { kind: 'note' });
      } else if (!mp3) voiceErr = why;
    }
    if (my !== turn) return spoken;
    if (!spoken) await wait(Math.min(9000, 1800 + line.length * 45));
    if (hold && my === turn) await wait(hold);
    if (my !== turn) return spoken;
    if (next === 'none') return spoken;
    if (cfg.on && ready && (follow || next === 'listen')) listen(next === 'listen' ? LISTEN_MS : FOLLOW_MS, { follow: next !== 'listen' });
    else rest();
    return spoken;
  }

  function hush() {
    turn++;
    speaking?.resolve(false);
    speaking = null;
    tell(orb, 'hush', {});
  }

  /** Kutish holati: ismni tinglaydi. */
  function rest() {
    expect = null;
    lastAlert = null;
    wokeSeg = 0;
    if (!cfg.on) {
      setState('off', '');
      earMode('off');
      return;
    }
    if (task) {
      setState('work', task.step || task.text, { hint: 'task' });
      earMode('idle');
      return;
    }
    setState(ready ? 'idle' : 'loading', '');
    earMode(ready && !enroll ? 'idle' : enroll ? 'enroll' : 'off');
  }

  function listen(ms = LISTEN_MS, { follow = false, text = '' } = {}) {
    turn++;
    followUp = follow;
    setState('listen', text || (follow ? '' : 'Eshityapman…'), { hint: expect ? 'confirm' : lastAlert ? 'alert' : '' });
    tell(orb, 'chime', { kind: 'listen' });
    // Sharchaning o'z ovozi (jiringlash) buyruqqa aralashmasin.
    setTimeout(() => state === 'listen' && earMode('command', { waitMs: ms }), 160);
  }
  let followUp = false;

  /** Ism aytildi, tugma bosildi yoki sharcha bosildi. */
  async function wake() {
    if (!cfg.on) return;
    hush();
    expect = null;
    const line = pick(P.here);
    // Tayyor ovozi bo'lsa aytadi; bo'lmasa kutdirmaydi — yozuvi va jiringlash bilan darhol tinglaydi.
    if (fs.existsSync(voiceFile(line))) await say(line, { asked: true, common: true, next: 'listen' });
    else listen(LISTEN_MS, { text: line });
  }

  // ---------------- Eshitilgan gap ----------------
  function onPartial({ id, mode, text }) {
    if (mode === 'idle') {
      if (wokeSeg === id) {
        caption = trimName(text) || caption;
        push();
        return;
      }
      const f = core.findName(text, cfg);
      if ((!f || f.bare) && bareSeg !== id) {
        const to = core.maybeName(text, cfg);
        if (to) {
          bareSeg = id;
          wokeTo = to;
          tell(ear, 'named', { id }); // gapni oxirigacha eshitamiz, qarorni yakunida qilamiz
        }
      }
      if (f && !f.bare) {
        wokeTo = f.to;
        tell(ear, 'named', { id });
        wokeSeg = id;
        if (state === 'idle' || state === 'work') setState('listen', f.rest || 'Eshityapman…');
      }
    } else if (mode === 'command' && state === 'listen') {
      caption = text;
      push();
    } else if (mode === 'enroll') {
      if (enroll) enroll.last = text;
      push();
    }
  }
  const trimName = (text) => {
    const f = core.findName(text, cfg);
    return f ? f.rest : core.norm(text).split(' ').slice(wokeTo).join(' ');
  };

  async function onUtterance({ id, mode, text, wav, ms }) {
    if (mode === 'enroll' && enroll) return onEnroll(text, ms);
    if (mode === 'idle') {
      const f = core.findName(text, cfg);
      const woke = wokeSeg === id;
      const bare = bareSeg === id;
      wokeSeg = 0;
      bareSeg = 0;
      if (!f && !woke && !bare) return undefined;
      if (!f) return maybeCalled(core.norm(text).split(' ').slice(wokeTo), wav, woke);
      const rest1 = f.rest;
      if (task && core.isStop(rest1)) return stopTask();
      if (!rest1) return wake();
      return handle(rest1, wav, { named: true });
    }
    if (mode === 'command') {
      const f = core.findName(text, cfg);
      const t = f ? f.rest : core.norm(text);
      if (!t && (f || ms > 900) && !followUp) return say(P.again, { asked: true, common: true, follow: true });
      if (!t) return rest();
      return handle(t, wav, { follow: followUp });
    }
  }

  /**
   * Gap boshida ismga o'xshash so'z eshitildi-yu, oxirida aniq chiqmadi (masalan «Toshkent …»).
   * Ortidagi gap aniq buyruq bo'lsa bajaramiz; bo'lmasa server tekshiradi: rostdan bizga aytilganmi.
   */
  function maybeCalled(words, wav, woke) {
    if (!woke && CITY.test(words[0] || '')) return rest(); // «Toshkent shahrida …» — shahar haqida
    if (!words.length) return wake();
    for (let i = 0; i <= 3 && i < words.length; i++) {
      const t = words.slice(i).join(' ');
      if (core.parseCommand(t, { prayer: prayerAt, findApp: matchApp })?.sure) return handle(t, wav, { named: true });
    }
    if (words.length && online() && status.signedIn && status.pro && !task) return handle(words.join(' '), wav, { maybe: !woke, named: woke });
    return state === 'listen' || state === 'think' ? rest() : undefined;
  }

  function onSilence() {
    if (state !== 'listen') return;
    if (expect) {
      expect = null;
    }
    rest();
  }

  // ---------------- Buyruqni bajarish ----------------
  let appList = [];
  async function refreshApps(force) {
    try {
      appList = await listApps({ platform, refresh: Boolean(force) });
    } catch {}
  }
  function matchApp(q) {
    const r = findApp(appList, q);
    if (r.app) return r.app;
    let best = null;
    for (const a of appList) {
      const s = Math.max(core.similar(a.name, q), ...a.name.split(/[\s-]+/).filter((w) => w.length > 3).map((w) => core.similar(w, q) - 0.03));
      if (s >= 0.84 && (!best || s > best.s)) best = { a, s };
    }
    return best?.a || null;
  }

  async function handle(text, wav, { named = false, follow = false, maybe = false } = {}) {
    hush();
    earMode('off');
    if (!maybe) setState('think', text);
    if (expect) {
      const e = expect;
      expect = null;
      if (core.isYes(text)) return e.yes();
      if (core.isNo(text) || core.isStop(text)) return e.no ? e.no() : say(P.stopped, { asked: true, common: true });
    }
    if (lastAlert) {
      const a = lastAlert;
      if (/^(?:bajar\w*|qildim|bo'ldi|hop|ho'p|xo'p|mayli|ha|rahmat)\b/.test(text)) {
        lastAlert = null;
        if (a.id && /^(?:bajar|qildim|bo'ldi)/.test(text)) reminders.done(a.id);
        return say(pick(P.ok), { asked: true, common: true });
      }
      const w = core.parseWhen(/keyin/.test(text) ? text : text.replace(/(minut|daqiqa|soat)\w*/, '$1dan keyin'));
      if (a.id && (w || /^(?:keyinroq|yana|eslat)/.test(text))) {
        lastAlert = null;
        const min = w ? Math.max(1, Math.round((w.at - Date.now()) / 60e3)) : 10;
        reminders.snooze(a.id, min);
        return say(`Xoʻp, ${min} daqiqadan keyin yana aytaman.`, { asked: true });
      }
    }
    const cmd = core.parseCommand(text, { prayer: prayerAt, findApp: matchApp });
    log(`buyruq: ${cmd ? cmd.action : 'AI'}`);
    if (cmd?.sure) return exec(cmd);
    if (task) return say('Hozir boshqa ishni bajaryapman. Toʻxtatish uchun «toʻxta» deng.', { asked: true, common: true });

    // AI: aniqroq eshitish va tushunish — serverda.
    const st = online() ? await checkStatus() : status;
    if (!online()) return cmd ? exec(cmd) : say(P.offline, { asked: true, common: true });
    if (!st.signedIn) return cmd ? exec(cmd) : say(P.signin, { asked: true, common: true, hint: 'signin', hold: 2500 });
    if (!st.pro) return cmd ? exec(cmd) : say(P.pro, { asked: true, common: true, hint: 'pro', hold: 2500 });
    const my = turn;
    let r = null;
    try {
      r = await api('/api/assistant/listen', {
        audio: wav ? Buffer.from(wav).toString('base64') : undefined, text, follow, named, maybe, name: cfg.name, now: localIso(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, platform,
        apps: appList.map((a) => a.name).slice(0, 150),
        prayers: namoz.ORDER.map((k) => `${k} ${core.hhmm(prayerAt(k, new Date()))}`).join(', '),
        reminders: reminders.list().slice(0, 25).map((x) => ({ id: x.id, text: x.text, at: x.at && !x.fired ? localIso(new Date(x.at)) : null })),
        recent: recent.slice(-4),
      }, 30000);
    } catch {}
    if (my !== turn) return undefined;
    if (r?.status === 200 && r.body) {
      if (r.body.text) {
        caption = r.body.text;
        push();
      }
      if (r.body.action === 'none') return follow || maybe ? rest() : cmd ? exec(cmd) : say(P.again, { asked: true, common: true, follow: true });
      return exec({ action: r.body.action, args: r.body.args || {}, say: r.body.say, heard: r.body.text || text });
    }
    if (r?.status === 402) {
      status.pro = false;
      return cmd ? exec(cmd) : say(P.pro, { asked: true, common: true, hint: 'pro', hold: 2500 });
    }
    if (r?.status === 401) {
      status.signedIn = false;
      return cmd ? exec(cmd) : say(P.signin, { asked: true, common: true, hint: 'signin', hold: 2500 });
    }
    if (maybe) return rest();
    if (cmd) return exec(cmd);
    return say(r?.status === 429 ? P.limit : P.failed, { asked: true, common: true });
  }

  const recent = []; // suhbat davomi: oxirgi bir necha gap
  const localIso = (d = new Date()) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`;
  };

  async function key(name) {
    if (platform === 'win32') {
      winKeys ||= createWinInput({ spawn });
      await winKeys.keyDown(name);
      await winKeys.keyUp(name);
      return true;
    }
    if (platform === 'linux') return (await run('xdotool', ['key', { xf86audioplay: 'XF86AudioPlay', xf86audionext: 'XF86AudioNext', xf86audioprev: 'XF86AudioPrev' }[name] || name])).ok;
    const code = { xf86audioplay: 16, xf86audionext: 17, xf86audioprev: 18 }[name];
    return code ? (await run('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('Cocoa');[1,0].forEach(d=>{const e=$.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(14,{x:0,y:0},d?0xa00:0xb00,0,0,0,8,(${code}<<16)|((d?0xa:0xb)<<8),-1);$.CGEventPost(0,e.CGEvent)})`])).ok : false;
  }

  async function volume(dir) {
    if (platform === 'win32') {
      const k = dir === 'up' ? 'xf86audioraisevolume' : dir === 'down' ? 'xf86audiolowervolume' : 'xf86audiomute';
      for (let i = 0; i < (dir === 'up' || dir === 'down' ? 6 : 1); i++) await key(k);
      return true;
    }
    if (platform === 'darwin') return (await run('osascript', ['-e', dir === 'mute' ? 'set volume with output muted' : dir === 'unmute' ? 'set volume without output muted' : `set volume output volume ((output volume of (get volume settings)) ${dir === 'up' ? '+' : '-'} 12)`])).ok;
    const args = dir === 'mute' || dir === 'unmute' ? ['set-sink-mute', '@DEFAULT_SINK@', dir === 'mute' ? '1' : '0'] : ['set-sink-volume', '@DEFAULT_SINK@', dir === 'up' ? '+12%' : '-12%'];
    const r = await run('pactl', args);
    if (dir === 'up') {
      const now = Number((await run('pactl', ['get-sink-volume', '@DEFAULT_SINK@'])).out.match(/(\d+)%/)?.[1]);
      if (now > 100) await run('pactl', ['set-sink-volume', '@DEFAULT_SINK@', '100%']);
    }
    return r.ok;
  }

  async function power(op) {
    const win = { lock: ['rundll32.exe', ['user32.dll,LockWorkStation']], sleep: ['rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']], shutdown: ['shutdown.exe', ['/s', '/t', '15']], restart: ['shutdown.exe', ['/r', '/t', '15']] };
    const mac = { lock: ['pmset', ['displaysleepnow']], sleep: ['pmset', ['sleepnow']], shutdown: ['osascript', ['-e', 'tell application "System Events" to shut down']], restart: ['osascript', ['-e', 'tell application "System Events" to restart']] };
    const lin = { lock: ['loginctl', ['lock-session']], sleep: ['systemctl', ['suspend']], shutdown: ['systemctl', ['poweroff']], restart: ['systemctl', ['reboot']] };
    const [f, a] = (platform === 'win32' ? win : platform === 'darwin' ? mac : lin)[op];
    if (isTest) {
      o.testRecord?.({ power: op, cmd: [f, ...a] });
      return true;
    }
    return (await run(f, a)).ok;
  }

  const listLine = (items) => items.map((x) => `${x.text}${x.at && !x.fired ? `, ${core.hhmm(new Date(x.at))} da` : ''}`).join('; ');
  const dateLine = (d = new Date()) => `${core.DAYS[d.getDay()]}, ${d.getDate()}-${core.MONTHS[d.getMonth()]}`;

  const ACTIONS = {
    stop: async () => (task ? stopTask() : rest()),
    quiet: async ({ until }) => {
      quietUntil = until ? Date.parse(until) : Date.now() + 3600e3;
      return say(P.quiet, { asked: true, common: true });
    },
    greet: async () => say(P.hello, { asked: true, common: true, follow: true }),
    thanks: async () => say(P.thanks, { asked: true, common: true }),
    who: async () => say(`Men ${cfg.name}man. Kompyuteringizdagi yordamchingiz.`, { asked: true, follow: true }),
    help: async () => say('Ilova va saytlarni ochaman, narsa qidiraman, eslatma qoʻyaman, namoz vaqtini aytaman, fayl va hujjatlar bilan ishlayman.', { asked: true, common: true, follow: true }),
    time: async () => say(`Soat ${core.hhmm(new Date())}.`, { asked: true, follow: true }),
    date: async () => say(`Bugun ${dateLine()}.`, { asked: true, follow: true }),
    battery: async () => say(battery.level === null ? 'Bu kompyuterda batareya yoʻq.' : `Batareya ${battery.level} foiz${battery.charging ? ', quvvat olyapti' : ''}.`, { asked: true }),
    prayer_next: async () => {
      const now = new Date();
      const n = namoz.nextPrayer(now, cfg.prayer);
      return say(`Keyingi namoz: ${namoz.NAMES[n.name].toLowerCase()}, ${core.sayWhen(n.at, now)}.`, { asked: true, follow: true });
    },
    prayer_one: async ({ name, tomorrow }) => {
      const now = new Date();
      const day = new Date(now);
      if (tomorrow) day.setDate(day.getDate() + 1);
      const at = prayerAt(namoz.NAMES[name] ? name : 'peshin', day);
      const past = !tomorrow && at < now;
      return say(`${namoz.NAMES[name]} ${tomorrow ? 'ertaga ' : ''}${core.hhmm(at)} da${past ? ' kirgan' : ''}.`, { asked: true, follow: true });
    },
    prayer_all: async ({ tomorrow }) => {
      const day = new Date();
      if (tomorrow) day.setDate(day.getDate() + 1);
      return say(`${tomorrow ? 'Ertaga' : 'Bugun'}: ${namoz.ORDER.filter((k) => k !== 'quyosh').map((k) => `${namoz.NAMES[k].toLowerCase()} ${core.hhmm(prayerAt(k, day))}`).join(', ')}.`, { asked: true, follow: true });
    },
    prayer_reminders: async ({ on }) => {
      saveCfg({ prayer: { ...cfg.prayer, on: on !== false } });
      plan();
      return say(on !== false ? 'Xoʻp, namoz vaqtlarini aytib turaman.' : 'Xoʻp, namoz vaqtlarini aytmayman.', { asked: true, common: true });
    },
    remind: async (a, c) => addReminder(a, c),
    todo: async ({ text }) => {
      if (!text) return say('Nimani yozib qoʻyay?', { asked: true, common: true, follow: true });
      reminders.add({ text, kind: 'todo' });
      return say(P.todo, { asked: true, common: true });
    },
    timer: async ({ at }) => {
      const t = at ? new Date(at) : null;
      if (!t || Number.isNaN(t.getTime()) || t <= new Date()) return say('Necha daqiqaga qoʻyay?', { asked: true, common: true, follow: true });
      reminders.add({ kind: 'timer', text: '', at: t });
      return say(`Taymer qoʻyildi, ${core.sayWhen(t)} aytaman.`, { asked: true });
    },
    remove_reminder: async ({ id }) => say(reminders.remove(String(id || '')) ? 'Oʻchirib tashladim.' : 'Bunday eslatma topilmadi.', { asked: true, common: true }),
    done_reminder: async ({ id }) => say(reminders.done(String(id || '')) ? 'Barakalla, bajarildi deb belgiladim.' : 'Bunday ish topilmadi.', { asked: true, common: true }),
    list: async () => {
      const t = reminders.today();
      const all = [...t.timed, ...t.todo];
      if (all.length) return say(`Bugun ${all.length} ta ishingiz bor: ${listLine(all.slice(0, 5))}${all.length > 5 ? ' va yana bir nechta' : ''}.`, { asked: true, follow: true });
      const next = reminders.list().filter((x) => x.at && !x.fired)[0];
      return say(next ? `Bugunga ish yoʻq. Eng yaqini: ${next.text}, ${core.sayWhen(new Date(next.at))}.` : 'Hozircha hech qanday ish yozilmagan.', { asked: true, follow: true });
    },
    summary: async () => {
      const d = reminders.today().done;
      return say(d.length ? `Bugun ${d.length} ta ish qilindi: ${d.slice(-5).map((x) => x.text).join('; ')}.` : 'Bugun hali bajarilgan ish yozilmagan.', { asked: true, follow: true });
    },
    volume: async ({ dir }) => ((await volume(dir)) ? (dir === 'mute' ? rest() : say(pick(P.ok), { asked: true, common: true })) : say(P.failed, { asked: true, common: true })),
    media: async ({ key: k }) => {
      const ok = await key({ play: 'xf86audioplay', next: 'xf86audionext', prev: 'xf86audioprev' }[k] || 'xf86audioplay').catch(() => false);
      return ok ? rest() : say(P.failed, { asked: true, common: true });
    },
    lock: async () => {
      await power('lock');
      return rest();
    },
    power: async ({ op }) => {
      const what = { shutdown: 'Kompyuterni oʻchiraymi?', restart: 'Kompyuterni qayta yoqaymi?', sleep: 'Kompyuterni uxlatib qoʻyaymi?' }[op];
      if (!what) return say(P.again, { asked: true, common: true });
      const yes = async () => {
        await say(pick(P.ok), { asked: true, common: true });
        await power(op);
      };
      const my = turn + 1;
      await say(what, { asked: true, common: true, next: 'none' });
      if (turn !== my) return undefined;
      expect = { kind: 'yes', yes };
      return listen(LISTEN_MS, { text: what });
    },
    screenshot: async () => {
      setView('hidden');
      await wait(250);
      const d = screen.getPrimaryDisplay();
      const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) } });
      const png = src?.thumbnail?.toPNG();
      if (!png?.length) return say(P.failed, { asked: true, common: true });
      const dir = path.join(app.getPath('pictures'), 'ToshkentGPT');
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, `ekran-${localIso().replace(/[:T]/g, '-').slice(0, 16)}-${Date.now() % 1000}.png`);
      fs.writeFileSync(f, png);
      shell.showItemInFolder(f);
      return say('Ekran rasmga olindi, Rasmlar papkasida.', { asked: true, common: true });
    },
    open_app: async ({ name }, c) => {
      let a = matchApp(String(name || ''));
      if (!a) {
        await refreshApps(true);
        a = matchApp(String(name || ''));
      }
      if (!a) {
        const s = core.findSite(String(name || ''));
        return s ? ACTIONS.open_site({ site: s.id }) : say(c?.say || P.noapp, { asked: true, common: true, follow: true });
      }
      const r = await launchApp(a, { shell, platform });
      if (!r.ok) return say(P.failed, { asked: true, common: true });
      return say(pick(P.open), { asked: true, common: true });
    },
    open_site: async ({ site: id, url }) => {
      const s = core.SITES.find((x) => x.id === id);
      const u = s ? s.url : safeUrl(url);
      if (!u) return say(P.failed, { asked: true, common: true });
      await shell.openExternal(u);
      return say(pick(P.open), { asked: true, common: true });
    },
    search: async ({ site: id, query }) => {
      const s = core.SITES.find((x) => x.id === id && x.search) || core.SITES.find((x) => x.id === 'google');
      const q = String(query || '').slice(0, 200).trim();
      if (!q) return say(P.again, { asked: true, common: true, follow: true });
      await shell.openExternal(s.search + encodeURIComponent(q));
      return say('Mana, qidirib berdim.', { asked: true, common: true });
    },
    open_panel: async ({ tab }) => {
      rest();
      openPanel(tab);
    },
    talk: async (_a, c) => say(forVoice(c.say, 420), { asked: true, follow: true }),
    task: async (_a, c) => startTask(c.args?.text || c.heard),
  };
  function safeUrl(u) {
    try {
      const x = new URL(String(u || ''));
      return ['http:', 'https:'].includes(x.protocol) ? x.toString() : '';
    } catch {
      return '';
    }
  }

  async function exec(cmd) {
    const fn = Object.prototype.hasOwnProperty.call(ACTIONS, cmd.action) ? ACTIONS[cmd.action] : null;
    if (cmd.heard || cmd.say) {
      recent.push({ user: String(cmd.heard || '').slice(0, 200), you: String(cmd.say || cmd.action).slice(0, 200) });
      if (recent.length > 8) recent.shift();
    }
    if (!fn) return say(P.again, { asked: true, common: true });
    try {
      return await fn(cmd.args || {}, cmd);
    } catch (err) {
      log(`xato ${cmd.action}: ${err?.message || err}`);
      return say(P.failed, { asked: true, common: true });
    }
  }

  async function addReminder({ text, at, repeat, vague }) {
    const t = String(text || '').trim();
    if (!t) return say('Nimani eslatay?', { asked: true, common: true, follow: true });
    const when = at ? new Date(at) : null;
    if (!when || Number.isNaN(when.getTime())) {
      reminders.add({ text: t, kind: 'todo' });
      return say('Vaqtini aytmadingiz, vazifalarga yozib qoʻydim.', { asked: true, common: true });
    }
    if (when <= new Date()) return say('Bu vaqt oʻtib ketgan. Boshqa vaqt ayting.', { asked: true, common: true, follow: true });
    const it = reminders.add({ text: t, at: when, repeat });
    void vague;
    const r = core.sayRepeat(it.repeat);
    return say(`Xoʻp, ${r ? `${r}, birinchisi ` : ''}${core.sayWhen(when)} eslataman: ${t}.`, { asked: true });
  }

  // ---------------- Katta ishlar: Kod agenti ----------------
  function makeWorker() {
    if (alive(worker)) return worker;
    worker = o.createWorker();
    worker.on('closed', () => {
      worker = null;
      workerReady = false;
      if (task) finishTask({ ok: false });
    });
    return worker;
  }

  async function startTask(text) {
    const t = String(text || '').trim();
    if (!t) return say(P.again, { asked: true, common: true, follow: true });
    task = { id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, text: t, startedAt: Date.now() };
    makeWorker();
    if (task.sent) return undefined;
    trySend();
    return say(pick(P.work), { asked: true, common: true });
  }
  let workerReady = false;
  function trySend() {
    if (!task || task.sent || !workerReady || !alive(worker)) return;
    task.sent = true;
    worker.webContents.send('tg:assistant:task', { id: task.id, text: task.text });
  }

  function onWorkerReport(r) {
    if (r?.type === 'ready') {
      workerReady = true;
      trySend();
      return;
    }
    if (!task || r?.id !== task.id) return;
    if (r.type === 'step') {
      task.step = String(r.text || '').slice(0, 160);
      if (state === 'work') setState('work', task.step, { hint: 'task' });
    } else if (r.type === 'ask') {
      if (r.kind === 'confirm') {
        const id = r.key;
        const done = (ok) => {
          if (alive(worker)) worker.webContents.send('tg:assistant:answer', { key: id, ok });
          rest();
        };
        const q = forVoice(r.text || 'Shuni bajaraymi?', 220);
        const my = turn + 1;
        say(q, { asked: true, next: 'none' }).then(() => {
          if (!task || turn !== my) return;
          expect = { kind: 'yes', yes: () => done(true), no: () => done(false) };
          listen(12000, { text: q });
        });
      } else {
        // Xizmat ulash kabi ishlar — odamning o'zi bosadi: oyna ochiladi.
        o.showWorker(worker);
        say('Buni oynada tasdiqlab bering.', { asked: true, common: true });
      }
    } else if (r.type === 'done') finishTask({ ok: r.ok !== false, text: r.text, error: r.error, code: r.code });
  }

  /** Ruxsat oynasi chiqdi: ekranga qaramayotgan odam ham bilsin. */
  function onPermission() {
    if (task && ['work', 'idle'].includes(state)) say(P.ask, { asked: true, common: true });
  }

  function finishTask({ ok, text, error, code }) {
    const t = task;
    task = null;
    if (!t) return;
    clearTimeout(workerTimer);
    workerTimer = later(() => {
      if (!task && alive(worker) && !worker.isVisible()) worker.destroy();
    }, 15 * 60e3);
    if (ok) reminders.addLog(t.text);
    const h = code === 'pro' ? 'pro' : code === 'signin' ? 'signin' : 'show';
    const line = ok ? forVoice(text) || P.done : code === 'pro' ? P.pro : code === 'signin' ? P.signin : forVoice(error) || P.failed;
    say(line, { asked: true, follow: ok, hint: h, hold: ok ? 0 : 1500 });
  }
  let workerTimer = null;

  function stopTask() {
    if (alive(worker) && task) worker.webContents.send('tg:assistant:stop', { id: task.id });
    task = null;
    return say(P.stopped, { asked: true, common: true });
  }

  // ---------------- O'zi aytadigan narsalar ----------------
  function later(fn, ms) {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, Math.min(ms, 2 ** 31 - 1));
    timers.add(t);
    return t;
  }

  const queue = [];
  let pumping = false;
  /** Navbat: odam gapirayotgan yoki yordamchi band bo'lsa, xabar kutib turadi. */
  function announce(fn) {
    queue.push(fn);
    if (pumping) return;
    pumping = true;
    (async () => {
      while (queue.length) {
        for (let i = 0; i < 240 && ['listen', 'think', 'speak'].includes(state); i++) await wait(500);
        const f = queue.shift();
        await f?.();
        await wait(250);
      }
      pumping = false;
    })();
  }

  function alertReminder(it, { late }) {
    if (!cfg.on) {
      o.notify?.(it.kind === 'timer' ? 'Taymer tugadi' : 'Eslatma', it.text || 'Vaqt boʻldi');
      return;
    }
    announce(async () => {
      if (it.kind === 'timer') {
        tell(orb, 'chime', { kind: 'timer' });
        await wait(900);
        return say('Vaqt boʻldi, taymer tugadi.', { common: true, own: true, hold: 2500 });
      }
      tell(orb, 'chime', { kind: 'note' });
      const text = late ? `Kompyuter oʻchiq paytida vaqti oʻtib ketdi: ${it.text}.` : `Eslatma: ${it.text}.`;
      lastAlert = { id: it.id, text: it.text };
      const my = turn + 1;
      const spoken = await say(text, { hint: 'alert', own: true, next: 'none' });
      if (turn !== my) return undefined;
      if (ready && spoken) listen(9000, { follow: true, text });
      else {
        setState('speak', text, { hint: 'alert' });
        await wait(12000);
        rest();
      }
      return undefined;
    });
  }

  const beforeText = (k) => `${namoz.NAMES[k]} namoziga ${cfg.prayer.before} daqiqa qoldi.`;

  let planTimers = [];
  /** Kunlik jadval: namoz vaqtlari, kechki hisobot. Har kuni yarim tundan keyin qayta tuziladi. */
  function plan() {
    planTimers.forEach(clearTimeout);
    planTimers = [];
    if (!cfg.on) return;
    const now = new Date();
    const at = (d, fn) => {
      const ms = d - now;
      if (ms > 0 && ms < 26 * 3600e3) {
        planTimers.push(
          setTimeout(() => {
            // Kompyuter uxlab qolib, kech uyg'ongan bo'lsa — eskirgan xabar aytilmaydi.
            if (Math.abs(Date.now() - d.getTime()) < 4 * 60e3) fn();
          }, ms)
        );
      }
    };
    if (cfg.prayer.on) {
      const t = namoz.dayTimes(now, cfg.prayer);
      for (const k of ['bomdod', 'peshin', 'asr', 'shom', 'xufton']) {
        if (cfg.prayer.before > 0) at(new Date(t[k].getTime() - cfg.prayer.before * 60e3), () => announce(() => say(beforeText(k), { common: true, hold: 1500 })));
        if (cfg.prayer.at) at(t[k], () => announce(() => (tell(orb, 'chime', { kind: 'prayer' }), wait(1400).then(() => say(PRAYER_SAY[k].at, { common: true, hold: 2500 })))));
      }
    }
    if (cfg.evening && /^\d\d:\d\d$/.test(cfg.eveningAt)) {
      const [h, m] = cfg.eveningAt.split(':').map(Number);
      const d = new Date(now);
      d.setHours(h, m, 0, 0);
      at(d, () => {
        const t = reminders.today();
        const left = [...t.timed, ...t.todo];
        if (!t.done.length && !left.length) return;
        announce(() => say(`${t.done.length ? `Bugun ${t.done.length} ta ish qildingiz: ${t.done.slice(-4).map((x) => x.text).join('; ')}.` : 'Bugun bajarilgan ish yozilmagan.'}${left.length ? ` Qolgani ${left.length} ta.` : ''}`, { hold: 2500 }));
      });
    }
    const mid = new Date(now);
    mid.setDate(mid.getDate() + 1);
    mid.setHours(0, 1, 0, 0);
    planTimers.push(setTimeout(plan, Math.min(mid - now, 6 * 3600e3)));
  }

  /** Kunning birinchi ochilishi: salomlashish va kun rejasi. */
  function briefText(now = new Date()) {
    const h = now.getHours();
    const hi = h < 11 ? 'Xayrli tong' : h < 18 ? 'Assalomu alaykum' : 'Xayrli kech';
    const t = reminders.today();
    const all = [...t.timed, ...t.todo];
    const n = cfg.prayer.on ? namoz.nextPrayer(now, cfg.prayer) : null;
    return `${hi}${status.name ? `, ${status.name.split(' ')[0]}` : ''}! Bugun ${dateLine(now)}.${n ? ` ${namoz.NAMES[n.name]} ${core.hhmm(n.at)} da.` : ''}${all.length ? ` ${all.length} ta ishingiz bor: ${listLine(all.slice(0, 3))}.` : ''}`;
  }
  async function maybeBrief() {
    const now = new Date();
    if (!cfg.on || !cfg.brief || !ready || enroll || view === 'panel' || cfg.briefed === dayKey(now) || now.getHours() < 5) return;
    saveCfg({ briefed: dayKey(now) });
    for (let i = 0; i < 20 && !online(); i++) await wait(2000); // internet ulanguncha biroz kutamiz
    await checkStatus();
    announce(() => say(briefText(), { hold: 1500, follow: true }));
  }

  const calls = createCallWatcher({
    log,
    file: o.callsFile,
    onCall: (c) => {
      if (!cfg.on || !cfg.calls) return;
      // Qo'ng'iroq kutmaydi: navbatga qo'yilmaydi, faqat odam gapirayotgan bo'lsa jim ko'rsatiladi.
      tell(orb, 'chime', { kind: 'call' });
      const line = callerPhrase(c.who);
      if (['listen', 'think'].includes(state)) return;
      say(line, { hint: 'call', hold: 5000 });
    },
  });

  function onBattery({ level, charging }) {
    battery = { ...battery, level, charging };
    if (charging || level > 25) battery.warned = 0;
    if (!cfg.on || !cfg.battery || charging) return;
    const step = level <= 7 ? 2 : level <= 15 ? 1 : 0;
    if (step > battery.warned) {
      battery.warned = step;
      announce(() => say(P.battery, { common: true, hold: 1500 }));
    }
  }

  function everyMinute() {
    if (!cfg.on) return;
    if (ready && state === 'idle') warm();
    try {
      const idle = powerMonitor.getSystemIdleTime?.() || 0;
      if (idle > 240) activeSince = Date.now();
      else if (cfg.rest && Date.now() - activeSince > cfg.restEvery * 60e3) {
        activeSince = Date.now();
        announce(() => say(P.rest, { common: true, hold: 1500 }));
      }
    } catch {}
  }

  // ---------------- Yoqish / o'chirish ----------------
  async function ensureModel() {
    const b = speechModel.bundled(o.resourcesPath);
    if (b) return b;
    const f = path.join(modelDir, speechModel.MODEL.file);
    if (fs.existsSync(f)) return f;
    loadPct = 0;
    push();
    const out = await speechModel.prepare(modelDir, {
      onProgress: (p) => {
        loadPct = Math.round(p.percent || 0);
        push();
      },
      ...(o.modelSource || {}),
    });
    loadPct = null;
    return out;
  }

  let modelFile = '';
  async function start() {
    micError = '';
    makeOrb();
    setState('loading', '');
    try {
      modelFile = await ensureModel();
    } catch (err) {
      loadPct = null;
      micError = 'model';
      log(`model: ${err?.message || err}`);
      setState('loading', 'Nutq modeli yuklanmadi. Internetni tekshiring.');
      later(() => cfg.on && !ready && start(), 60e3);
      return;
    }
    if (platform === 'darwin') await o.systemPreferences?.askForMediaAccess?.('microphone').catch(() => false);
    modelUrl = PAGE(speechModel.MODEL.file);
    makeEar();
    tell(ear, 'start', { modelUrl, deviceId: cfg.mic });
    refreshApps();
    if (cfg.hotkey) {
      try {
        globalShortcut.register('CommandOrControl+Alt+Space', () => (state === 'speak' ? (hush(), rest()) : wake()));
      } catch {}
    }
    if (cfg.calls) calls.start();
    plan();
    autostart(cfg.autostart);
  }

  function turnOn(patch = {}) {
    // Hozirgina yoqildi: sozlash paytida «xayrli tong» deb bo'lib qo'ymasin.
    saveCfg({ ...patch, on: true, invited: true, briefed: dayKey(new Date()) });
    start();
  }
  function turnOff() {
    saveCfg({ on: false });
    hush();
    task = null;
    enroll = null;
    ready = false;
    calls.stop();
    planTimers.forEach(clearTimeout);
    try {
      globalShortcut.unregister('CommandOrControl+Alt+Space');
    } catch {}
    tell(ear, 'close', {});
    setTimeout(() => !cfg.on && ear?.destroy(), 300);
    autostart(false);
    setState('off', '');
    if (view !== 'panel') setView('hidden');
  }

  /** Kompyuter yoqilganda o'zi ishga tushsin (oynasiz). */
  function autostart(on) {
    if (isTest || !app.isPackaged) return;
    try {
      if (platform === 'linux') {
        const f = path.join(app.getPath('appData'), 'autostart', 'toshkentgpt.desktop');
        if (!on) fs.rmSync(f, { force: true });
        else {
          fs.mkdirSync(path.dirname(f), { recursive: true });
          fs.writeFileSync(f, `[Desktop Entry]\nType=Application\nName=ToshkentGPT\nExec="${process.env.APPIMAGE || process.execPath}" --yordamchi\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n`);
        }
      } else app.setLoginItemSettings({ openAtLogin: Boolean(on), args: ['--yordamchi'] });
    } catch (err) {
      log(`avtoyuklash: ${err?.message || err}`);
    }
  }

  // ---------------- Ism o'rgatish ----------------
  function startEnroll(name) {
    const c = core.checkName(name);
    if (!c.ok) return { ok: false, error: c.error };
    hush();
    enroll = { name: c.name, heard: [], last: '' };
    state = ready ? 'listen' : 'loading';
    earMode(ready ? 'enroll' : 'off');
    push();
    return { ok: true, weak: c.weak };
  }
  function onEnroll(text, ms) {
    const t = core.norm(text);
    enroll.last = t;
    // Ism aytilganda bir-ikki so'z chiqadi; uzun gap yoki shovqin hisobga olinmaydi.
    if (!t || t.split(' ').length > 5 || ms > 5000) {
      enroll.bad = (enroll.bad || 0) + 1;
      push();
      return;
    }
    enroll.heard.push(t);
    tell(orb, 'chime', { kind: 'ok' });
    if (enroll.heard.length >= 3) {
      saveCfg({ name: enroll.name, heard: [...new Set(enroll.heard)].slice(0, 6) });
      enroll = null;
      say(P.ready, { asked: true, common: true });
      warm();
      tell(orb, 'enrolled', {});
    }
    push();
  }
  function skipEnroll() {
    if (enroll) saveCfg({ name: enroll.name, heard: [] });
    enroll = null;
    rest();
  }

  // ---------------- Panel ----------------
  function openPanel(tab = '') {
    makeOrb();
    setView('panel', { focus: true });
    tell(orb, 'tab', { tab });
    checkStatus();
  }

  const bool = (v) => v === true;
  const ASK = {
    state: () => snapshot(),
    panel: ({ tab } = {}) => openPanel(tab),
    close: () => {
      if (enroll) skipEnroll();
      saveCfg({ invited: true });
      setView(cfg.on ? 'dot' : 'hidden');
      if (!cfg.on && alive(orb)) later(() => !cfg.on && view === 'hidden' && orb?.destroy(), 500);
      if (cfg.on && ready && state !== 'speak') rest();
    },
    wake: () => wake(),
    hush: () => {
      hush();
      rest();
    },
    on: (a) => {
      const prayer = a?.prayer ? { ...cfg.prayer, on: bool(a.prayer.on), city: namoz.CITIES[a.prayer.city] ? a.prayer.city : cfg.prayer.city } : cfg.prayer;
      turnOn({ prayer });
      checkStatus(true).then(() => warm());
    },
    off: () => turnOff(),
    enroll: ({ name }) => startEnroll(name),
    'enroll-skip': () => skipEnroll(),
    // Yozilgan matndagi vaqt: "ertaga soat 9 da bankka borish".
    guess: ({ text }) => {
      const g = core.typedReminder(String(text || '').slice(0, 300), new Date(), prayerAt);
      return g ? { ok: true, at: g.at.toISOString(), repeat: g.repeat, text: g.text } : { ok: true, at: null };
    },
    add: ({ text, at, repeat }) => {
      const it = reminders.add({ text, at: at || null, repeat, kind: at ? 'remind' : 'todo' });
      return { ok: true, id: it.id };
    },
    done: ({ id }) => ({ ok: reminders.done(id) }),
    remove: ({ id }) => ({ ok: reminders.remove(id) }),
    snooze: ({ id, minutes }) => {
      hush();
      reminders.snooze(id, Number(minutes) || 10);
      rest();
      return { ok: true };
    },
    alert: ({ op }) => {
      const a = lastAlert;
      if (!a) return;
      hush();
      if (op === 'done') reminders.done(a.id);
      else reminders.snooze(a.id, 10);
      rest();
    },
    answer: ({ ok }) => {
      const e = expect;
      expect = null;
      if (!e) return;
      hush();
      if (ok) e.yes();
      else if (e.no) e.no();
      else rest();
    },
    stop: () => (task ? stopTask() : (hush(), rest())),
    show: () => {
      if (alive(worker)) o.showWorker(worker);
      else openMain('/code');
    },
    go: ({ to }) => openMain(to === 'pro' ? '/tariflar' : to === 'signin' ? '/desktop/kirish' : '/'),
    devices: () => tell(ear, 'devices', {}),
    // «Ovozni sinash»: gapirib ko'radi va eshitilmasa — sababini qaytaradi.
    'voice-test': async () => {
      const spoken = await say(P.test, { asked: true, common: true });
      return { ok: true, spoken, why: voiceErr };
    },
    set: (patch) => {
      const next = {};
      for (const k of ['dot', 'autostart', 'hotkey', 'brief', 'evening', 'calls', 'battery', 'rest']) if (typeof patch[k] === 'boolean') next[k] = patch[k];
      if (['female', 'male'].includes(patch.voice)) next.voice = patch.voice;
      if (['left', 'right'].includes(patch.side)) next.side = patch.side;
      if (typeof patch.mic === 'string') next.mic = patch.mic.slice(0, 200);
      if (typeof patch.out === 'string') next.out = patch.out.slice(0, 200);
      if (typeof patch.y === 'number') next.y = Math.max(0.12, Math.min(0.9, patch.y));
      if (/^\d\d:\d\d$/.test(patch.eveningAt || '')) next.eveningAt = patch.eveningAt;
      if (patch.prayer) {
        const p = { ...cfg.prayer };
        if (typeof patch.prayer.on === 'boolean') p.on = patch.prayer.on;
        if (typeof patch.prayer.at === 'boolean') p.at = patch.prayer.at;
        if (namoz.CITIES[patch.prayer.city]) p.city = patch.prayer.city;
        if (Number.isFinite(patch.prayer.before)) p.before = Math.max(0, Math.min(60, Math.round(patch.prayer.before)));
        if (Number.isFinite(patch.prayer.shift)) p.shift = Math.max(-30, Math.min(30, Math.round(patch.prayer.shift)));
        next.prayer = p;
      }
      if (patch.quiet) {
        const q = { ...cfg.quiet };
        if (typeof patch.quiet.on === 'boolean') q.on = patch.quiet.on;
        for (const k of ['from', 'to']) if (/^\d\d:\d\d$/.test(patch.quiet[k] || '')) q[k] = patch.quiet[k];
        next.quiet = q;
      }
      saveCfg(next);
      if (next.side) setView(view);
      if (next.voice) {
        warmAt = 0;
        warm();
      }
      if ('mic' in next) tell(ear, 'reopen', { deviceId: next.mic });
      if ('autostart' in next) autostart(cfg.on && next.autostart);
      if ('calls' in next) (next.calls ? calls.start : calls.stop)();
      if ('hotkey' in next) {
        try {
          if (next.hotkey) globalShortcut.register('CommandOrControl+Alt+Space', () => wake());
          else globalShortcut.unregister('CommandOrControl+Alt+Space');
        } catch {}
      }
      plan();
      if (next.voice && cfg.on && ready) say(pick(P.here), { asked: true, common: true });
    },
  };

  const fromOrb = (e) => alive(orb) && e.sender === orb.webContents;
  const fromEar = (e) => alive(ear) && e.sender === ear.webContents;

  ipcMain.handle('ya:ask', async (e, type, data) => {
    if (!fromOrb(e) || !Object.prototype.hasOwnProperty.call(ASK, type)) return { ok: false, error: 'Ruxsat etilmagan' };
    try {
      return (await ASK[type](data && typeof data === 'object' ? data : {})) ?? { ok: true };
    } catch (err) {
      return { ok: false, error: String(err?.message || err).slice(0, 200) };
    }
  });

  ipcMain.on('ya:msg', (e, type, d) => {
    if (fromOrb(e)) {
      if (type === 'hit' && view === 'talk' && platform !== 'linux') orb.setIgnoreMouseEvents(!d?.on, { forward: true });
      else if (type === 'playing' && speaking?.my === d?.id) {
        voice = 'on';
        push();
      } else if (type === 'played' && speaking?.my === d?.id) {
        if (d.ok === false && d.why !== 'none') {
          voiceErr = d.why === 'nodevice' ? 'nodevice' : 'output';
          log(`ovoz chiqmadi: ${voiceErr} ${String(d.message || '').slice(0, 120)}`);
        }
        speaking.resolve(d.ok !== false);
      }
      else if (type === 'hello') push();
      return;
    }
    if (!fromEar(e)) return;
    if (type === 'hello') {
      if (modelUrl) tell(ear, 'start', { modelUrl, deviceId: cfg.mic });
    } else if (type === 'ready') {
      ready = true;
      loadPct = null;
      log('yordamchi tayyor');
      if (enroll) {
        state = 'listen';
        earMode('enroll');
        push();
      } else if (!['speak', 'listen', 'think'].includes(state)) rest();
      later(() => {
        maybeBrief();
        warm();
      }, 1500);
    } else if (type === 'mic') {
      micError = d.ok ? '' : d.reason || 'none';
      if (!d.ok) log(`mikrofon: ${d.reason} ${d.message || ''}`);
      push();
    } else if (type === 'level') tell(orb, 'level', d);
    else if (type === 'partial') onPartial(d);
    else if (type === 'utterance') onUtterance(d);
    else if (type === 'silence') onSilence();
    else if (type === 'battery') onBattery(d);
    else if (type === 'devices') tell(orb, 'devices', d);
    else if (type === 'error') {
      log(`quloq: ${d?.where} ${d?.message}`);
      if (d?.where === 'load') {
        micError = 'model';
        push();
      }
    }
  });

  // Noutbuk ochildi / uyg'ondi / qulf yechildi: mikrofonni qayta ochamiz, kunning birinchisi bo'lsa — salomlashamiz.
  function awake() {
    if (!cfg.on) return;
    activeSince = Date.now();
    plan();
    reminders.tick();
    tell(ear, 'reopen', { deviceId: cfg.mic });
    if (state === 'idle') rest();
    later(maybeBrief, 2500);
  }
  function asleep() {
    // Qulflangan ekranda hech kimning gapiga quloq solinmaydi.
    if (!cfg.on) return;
    hush();
    earMode('off');
    if (!task) setState('idle', '');
  }
  powerMonitor.on('resume', awake);
  powerMonitor.on('unlock-screen', awake);
  powerMonitor.on('lock-screen', asleep);
  powerMonitor.on('suspend', asleep);
  screen.on('display-metrics-changed', () => alive(orb) && orb.isVisible() && orb.setBounds(bounds(view)));
  const minute = setInterval(everyMinute, 60e3);

  /** tgapp:// so'rovlari — faqat shu ro'yxatdagi fayllar. */
  const FILES = {
    'orb.html': 'text/html', 'orb.js': 'text/javascript', 'orb.css': 'text/css', 'ear.html': 'text/html', 'ear.js': 'text/javascript', 'worklet.js': 'text/javascript',
  };
  async function serve(request) {
    const u = new URL(request.url);
    const name = u.pathname.slice(1);
    if (u.hostname !== HOST) return new Response('', { status: 404 });
    const headers = (type) => ({ 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    if (FILES[name]) return new Response(fs.readFileSync(path.join(__dirname, '..', 'assistant', name)), { headers: headers(FILES[name]) });
    if (name === 'logo.png') return new Response(fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.png')), { headers: { 'content-type': 'image/png' } });
    if (name === 'vosk.js') return new Response(fs.readFileSync(require.resolve('vosk-browser/dist/vosk.js')), { headers: headers('text/javascript') });
    if (name === speechModel.MODEL.file && modelFile) return new Response(fs.readFileSync(modelFile), { headers: { 'content-type': 'application/gzip' } });
    return new Response('', { status: 404 });
  }

  /** Ilova ochilganda: yoqilgan bo'lsa ishga tushadi, bo'lmasa bir marta taklif qiladi. */
  function init({ invite = true } = {}) {
    if (cfg.on) start();
    else if (invite && !cfg.invited) later(() => !cfg.on && !cfg.invited && openPanel('start'), 2500);
  }

  function shutdown() {
    quitting = true;
    clearInterval(minute);
    reminders.stop();
    calls.stop();
    planTimers.forEach(clearTimeout);
    timers.forEach(clearTimeout);
    winKeys?.stop();
    for (const w of [ear, orb, worker]) if (alive(w)) w.destroy();
  }

  return {
    init, shutdown, serve, openPanel, wake, turnOff, onWorkerReport, onPermission, isOn: () => cfg.on, get config() { return cfg; }, isBusy: () => Boolean(task), workerContents: () => (alive(worker) ? worker.webContents : null),
    toggleQuiet: (min) => ((quietUntil = min ? Date.now() + min * 60e3 : 0), push()), enable: () => openPanel('start'), snapshot, _test: { handle, exec, say, plan, announce, reminders, briefText, setCfg: saveCfg },
  };
}

module.exports = { createAssistant, forVoice, DEFAULTS, PHRASES: P };
