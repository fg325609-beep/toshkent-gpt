'use strict';

// ============================================================
// Ekran ustidagi effektlar (v1.3.0): qor, yomgʻir, konfetti, tabrik...
//
// Butun ekranni qoplaydigan shaffof oyna — bosishlar undan o'tib ketadi,
// ostidagi dasturlar odatdagidek ishlayveradi. Vaqti tugagach o'zi yo'qoladi,
// istalgan payt Ctrl+Alt+X bilan to'xtaydi.
//
// AI yozgan "custom" kod: alohida, internetsiz, kompyuterga yo'li yo'q (sandbox)
// oynada ishlaydi; qotib qolsa — oyna yopiladi.
// ============================================================

const { execFile } = require('node:child_process');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const AMOUNT = { few: 0.45, normal: 1, many: 2 };
const PRESETS = ['snow', 'rain', 'confetti', 'hearts', 'fireworks', 'stars', 'leaves', 'bubbles', 'custom'];

// Oyna ichida ishlaydigan kod. frame(g, w, h, t, dt, state) — har kadrda.
const FRAMES = `
const TAU = Math.PI * 2, R = Math.random;
const many = (s, n, make) => { s.p = s.p || []; while (s.p.length < n) s.p.push(make(true)); return s.p; };
const P = {
  snow(g, w, h, t, dt, s, k) {
    const make = (first) => ({ x: R() * w, y: first ? R() * h * 1.3 - h * .3 : -12, r: 1.5 + R() * 4.5, v: 28 + R() * 60, a: R() * TAU, o: .55 + R() * .45 });
    const wind = Math.sin(t * .25) * 22;
    for (const p of many(s, Math.round(w * h / 7000 * k), make)) {
      p.y += p.v * dt; p.a += dt * .9; p.x += (Math.sin(p.a) * 16 + wind * p.r / 6) * dt;
      if (p.y > h + 12) Object.assign(p, make(false)); if (p.x < -20) p.x = w + 10; if (p.x > w + 20) p.x = -10;
      const f = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.6); f.addColorStop(0, 'rgba(255,255,255,' + p.o + ')'); f.addColorStop(.45, 'rgba(240,247,255,' + p.o * .95 + ')'); f.addColorStop(.62, 'rgba(120,160,215,' + p.o * .55 + ')'); f.addColorStop(1, 'rgba(120,160,215,0)');
      g.fillStyle = f; g.beginPath(); g.arc(p.x, p.y, p.r * 1.6, 0, TAU); g.fill();
    }
  },
  rain(g, w, h, t, dt, s, k) {
    const make = (first) => ({ x: R() * (w + 200) - 100, y: first ? R() * h : -40, l: 12 + R() * 22, v: 700 + R() * 600, o: .18 + R() * .3 });
    g.lineWidth = 1.4; g.lineCap = 'round';
    for (const p of many(s, Math.round(w / 7 * k), make)) { p.y += p.v * dt; p.x -= p.v * dt * .12; if (p.y > h + 40) Object.assign(p, make(false)); g.strokeStyle = 'rgba(150,190,235,' + p.o + ')'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + p.l * .12, p.y - p.l); g.stroke(); }
  },
  confetti(g, w, h, t, dt, s, k) {
    const C = ['#FF5D5D', '#FFC84A', '#39C98B', '#4AA8FF', '#B07BFF', '#FF8AD1'];
    const make = (first) => ({ x: R() * w, y: first ? -R() * h : -20, w: 6 + R() * 7, h: 9 + R() * 9, v: 90 + R() * 150, a: R() * TAU, q: R() * TAU, s: 2 + R() * 6, c: C[R() * C.length | 0] });
    for (const p of many(s, Math.round(w / 9 * k), make)) { p.y += p.v * dt; p.a += p.s * dt * .4; p.q += p.s * dt; p.x += Math.sin(p.q) * 38 * dt; if (p.y > h + 24) Object.assign(p, make(false)); g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, Math.cos(p.q)); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore(); }
  },
  hearts(g, w, h, t, dt, s, k) {
    const make = (first) => ({ x: R() * w, y: first ? h + R() * h : h + 40, r: 10 + R() * 20, v: 45 + R() * 70, a: R() * TAU, c: ['#FF4D6D', '#FF758F', '#FFB3C1', '#E63950'][R() * 4 | 0] });
    for (const p of many(s, Math.round(w / 38 * k), make)) { p.y -= p.v * dt; p.a += dt; if (p.y < -50) Object.assign(p, make(false)); const x = p.x + Math.sin(p.a) * 24, y = p.y, r = p.r; g.globalAlpha = .85; g.fillStyle = p.c; g.beginPath(); g.moveTo(x, y + r * .9); g.bezierCurveTo(x - r * 1.5, y - r * .1, x - r * .8, y - r * 1.1, x, y - r * .35); g.bezierCurveTo(x + r * .8, y - r * 1.1, x + r * 1.5, y - r * .1, x, y + r * .9); g.fill(); } g.globalAlpha = 1;
  },
  fireworks(g, w, h, t, dt, s, k) {
    s.r = s.r || []; s.b = s.b || []; s.next = s.next ?? 0;
    if (t > s.next) { s.next = t + (.35 + R() * .8) / k; s.r.push({ x: w * (.12 + R() * .76), y: h, v: -(h * (.75 + R() * .35)), top: h * (.12 + R() * .35), c: R() * 360 }); }
    for (const r of s.r) { r.y += r.v * dt; r.v *= 1 - .55 * dt; g.fillStyle = 'hsl(' + r.c + ',95%,75%)'; g.beginPath(); g.arc(r.x, r.y, 2.4, 0, TAU); g.fill(); if (r.y <= r.top || r.v > -90) { r.dead = 1; const n = 70 + R() * 50; for (let i = 0; i < n; i++) { const a = R() * TAU, v = (60 + R() * 250); s.b.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, d: .5 + R() * .5, c: r.c + R() * 40 }); } } }
    s.r = s.r.filter((r) => !r.dead); s.b = s.b.filter((b) => b.l > 0).slice(-2600);
    for (const b of s.b) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 1 - 1.4 * dt; b.vy = b.vy * (1 - 1.4 * dt) + 70 * dt; b.l -= b.d * dt; g.fillStyle = 'hsla(' + b.c + ',100%,' + (55 + 30 * b.l) + '%,' + Math.max(0, b.l) + ')'; g.fillRect(b.x - 1.6, b.y - 1.6, 3.2, 3.2); }
  },
  stars(g, w, h, t, dt, s, k) { const make = () => ({ x: R() * w, y: R() * h, r: 1 + R() * 2.6, a: R() * TAU, v: 1 + R() * 3 }); for (const p of many(s, Math.round(w * h / 12000 * k), make)) { const o = .25 + .75 * Math.abs(Math.sin(p.a + t * p.v)); g.fillStyle = 'rgba(255,236,170,' + o + ')'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, q = i % 2 ? p.r * .8 : p.r * 2.6; g.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q); } g.fill(); } },
  leaves(g, w, h, t, dt, s, k) { const C = ['#D9822B', '#C4501B', '#E3A72F', '#8E5A2B', '#A6402A']; const make = (first) => ({ x: R() * w, y: first ? -R() * h : -30, r: 9 + R() * 12, v: 40 + R() * 60, a: R() * TAU, q: R() * TAU, c: C[R() * C.length | 0] }); for (const p of many(s, Math.round(w / 28 * k), make)) { p.y += p.v * dt; p.q += dt * 1.6; p.a += dt * Math.sin(p.q) * 1.6; p.x += Math.sin(p.q) * 60 * dt; if (p.y > h + 30) Object.assign(p, make(false)); g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, .45 + .5 * Math.abs(Math.cos(p.q))); g.fillStyle = p.c; g.beginPath(); g.moveTo(-p.r, 0); g.quadraticCurveTo(0, -p.r, p.r, 0); g.quadraticCurveTo(0, p.r, -p.r, 0); g.fill(); g.strokeStyle = 'rgba(60,25,5,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-p.r * 1.25, 0); g.lineTo(p.r * .8, 0); g.stroke(); g.restore(); } },
  bubbles(g, w, h, t, dt, s, k) { const make = (first) => ({ x: R() * w, y: first ? h + R() * h : h + 60, r: 9 + R() * 34, v: 35 + R() * 55, a: R() * TAU }); for (const p of many(s, Math.round(w / 40 * k), make)) { p.y -= p.v * dt; p.a += dt; if (p.y < -70) Object.assign(p, make(false)); const x = p.x + Math.sin(p.a) * 20, y = p.y; const f = g.createRadialGradient(x - p.r * .3, y - p.r * .35, p.r * .1, x, y, p.r); f.addColorStop(0, 'rgba(255,255,255,.65)'); f.addColorStop(.35, 'rgba(170,220,255,.12)'); f.addColorStop(1, 'rgba(140,200,255,.45)'); g.fillStyle = f; g.beginPath(); g.arc(x, y, p.r, 0, TAU); g.fill(); } },
};`;

function page({ preset, code, text, amount }) {
  const safe = (s) => String(s).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  const custom = preset === 'custom' ? `P.custom = function (g, w, h, t, dt, state) {\n${safe(code)}\n};` : '';
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}canvas{position:fixed;inset:0;width:100%;height:100%}#t{position:fixed;inset:0;display:grid;place-items:center;text-align:center;padding:6vw;font:800 clamp(28px,6vw,110px)/1.1 system-ui,"Segoe UI",sans-serif;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.25),0 6px 40px rgba(0,0,0,.55);transition:opacity 1s}</style><canvas id="c"></canvas><div id="t"></div>
<script>window.onerror = (m) => { console.log('TGFX error ' + m); };</script>
<script>${FRAMES}
${custom}</script>
<script>(() => {
  const c = document.getElementById('c'), g = c.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 1.5), state = {}, k = ${Number(amount) || 1};
  document.getElementById('t').textContent = ${JSON.stringify(String(text || '').slice(0, 160)).replace(/</g, '\\u003c')};
  const size = () => { c.width = Math.round(innerWidth * dpr); c.height = Math.round(innerHeight * dpr); }; size(); addEventListener('resize', size);
  let t0 = 0, last = 0, beat = 0, bad = 0;
  const f = (now) => {
    if (!t0) { t0 = last = now; }
    const t = (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, innerWidth, innerHeight);
    try { P[${JSON.stringify(preset)}](g, innerWidth, innerHeight, t, dt, state, k); } catch (e) { if (!bad++) console.log('TGFX error ' + (e && e.message || e)); if (bad > 30) return; }
    if (now - beat > 1000) { beat = now; console.log('TGFX beat'); }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
})();</script>`;
}

/** Linux'da shaffof oyna faqat "kompozitor" bo'lsa ishlaydi — aks holda butun ekran qorayib qoladi. */
function linuxCanBlend() {
  if (process.env.XDG_SESSION_TYPE === 'wayland' || /gnome|kde|plasma|cinnamon|budgie|pantheon|deepin|unity/i.test(process.env.XDG_CURRENT_DESKTOP || '')) return Promise.resolve(true);
  return new Promise((resolve) => execFile('pgrep', ['-x', 'picom|compton|xcompmgr|xfwm4|marco|kwin_x11|mutter'], (err, out) => resolve(!err && Boolean(String(out).trim()))));
}

function createEffects({ electron, platform = process.platform }) {
  const { BrowserWindow, screen, session, globalShortcut } = electron;
  let wins = [];
  let timer = null;
  let watch = null;

  function stop() {
    clearTimeout(timer);
    clearInterval(watch);
    timer = watch = null;
    const list = wins;
    wins = [];
    for (const w of list) if (!w.isDestroyed()) w.destroy();
    if (list.length) {
      try {
        globalShortcut.unregister('CommandOrControl+Alt+X');
      } catch {}
    }
    return list.length > 0;
  }

  async function run({ op = 'start', preset, code, text, seconds, amount }) {
    if (op === 'stop') return { stopped: stop() };
    const kind = PRESETS.includes(preset) ? preset : code ? 'custom' : 'snow';
    if (kind === 'custom' && !String(code || '').trim()) throw new Error('preset custom uchun code kerak');
    if (String(code || '').length > 60_000) throw new Error('Kod juda uzun');
    if (platform === 'linux' && !(await linuxCanBlend())) return { ok: false, error: 'Bu Linux ish stolida shaffof oyna ishlamaydi (kompozitor oʻchirilgan)' };
    stop();
    const secs = Math.min(3600, Math.max(5, Math.round(Number(seconds) || 60)));
    const html = page({ preset: kind, code, text, amount: AMOUNT[amount] || 1 });
    const ses = session.fromPartition('tg-fx');
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(?:data|devtools):/.test(d.url) }));
    ses.setPermissionRequestHandler((wc, p, cb) => cb(false));
    let error = '';
    let beat = 0;
    for (const d of screen.getAllDisplays().slice(0, 4)) {
      const w = new BrowserWindow({
        ...d.bounds, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, enableLargerThanScreen: true, fullscreenable: false,
        webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
      });
      wins.push(w);
      w.setIgnoreMouseEvents(true);
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      w.webContents.on('will-navigate', (e) => e.preventDefault());
      w.webContents.on('console-message', (e) => {
        const m = String(e?.message ?? '');
        if (m.startsWith('TGFX beat')) beat = Date.now();
        else if (m.startsWith('TGFX error')) error = error || m.slice(11, 400);
      });
      w.webContents.on('render-process-gone', () => stop());
      w.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html).toString('base64')}`);
      w.once('ready-to-show', () => {
        if (w.isDestroyed()) return;
        w.setBounds(d.bounds);
        w.showInactive();
      });
    }
    try {
      globalShortcut.register('CommandOrControl+Alt+X', () => stop());
    } catch {}
    const t0 = Date.now();
    while (Date.now() - t0 < 5000 && !beat && !error) await wait(80);
    await wait(500);
    if (error) {
      stop();
      return { ok: false, error: `The effect code failed: ${error}` };
    }
    if (!beat) {
      stop();
      return { ok: false, error: 'Effekt ishga tushmadi (kod juda ogʻir boʻlishi mumkin)' };
    }
    timer = setTimeout(stop, secs * 1000);
    // Qotib qolgan effekt ekranni band qilib turmasin.
    watch = setInterval(() => Date.now() - beat > 6000 && stop(), 2000);
    return { running: true, preset: kind, seconds: secs, stopKeys: platform === 'darwin' ? 'Cmd+Alt+X' : 'Ctrl+Alt+X' };
  }

  return { run, stop, active: () => wins.length > 0 };
}

module.exports = { createEffects, PRESETS, _internal: { page } };
