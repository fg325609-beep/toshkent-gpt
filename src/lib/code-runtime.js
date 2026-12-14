// ============================================================
// v2.9.0: Code rejimi — AI yozgan HTML'ni xavfsiz iframe (sandbox) ichida
// ishga tushirish uchun "runtime" qo'shadi.
//
// Rejimlar:
//  - preview: oddiy, real vaqtda o'ynaydi (videokarta bilan);
//  - export : vaqt "virtual" — requestAnimationFrame, performance.now, Date.now
//             ni host boshqaradi. Ota sahifa "frame" so'raydi → runtime sahnani
//             aynan shu lahzaga chizadi → kanvasdan kadr (ImageBitmap) qaytaradi.
//             Shu tufayli sekin kompyuterda ham video silliq (kadrma-kadr) chiqadi;
//  - app    : interaktiv ilova/o'yin — faqat xatolarni ota sahifaga yuboradi.
//
// iframe sandbox="allow-scripts" (allow-same-origin YO'Q): kod saytning
// cookie, localStorage va sessiyasiga umuman tega olmaydi.
// ============================================================

export function makeToken() {
  const a = new Uint32Array(3);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(36)).join('');
}

// Runtime matni: oddiy (classic) skript, foydalanuvchi kodidan OLDIN ishlaydi.
// ES5 uslubida — har qanday brauzerda xatosiz.
const RUNTIME = String.raw`(function () {
  var CFG = __CFG__;
  var W = window, P = W.parent, video = CFG.mode !== 'app';
  function post(msg, transfer) {
    msg.__tg = CFG.token;
    try { P.postMessage(msg, '*', transfer || []); } catch (e) {}
  }
  function errText(e) {
    if (!e) return 'Nomaʼlum xato';
    if (typeof e === 'string') return e;
    return String(e.message || e.reason || e);
  }
  W.addEventListener('error', function (e) {
    if (e && e.target && e.target !== W && (e.target.src || e.target.href)) {
      post({ type: 'error', message: 'Yuklanmadi: ' + (e.target.src || e.target.href) });
      return;
    }
    post({ type: 'error', message: errText(e.error || e.message), line: e.lineno || 0 });
  }, true);
  W.addEventListener('unhandledrejection', function (e) { post({ type: 'error', message: errText(e.reason) }); });
  var cerr = console.error, sent = 0;
  console.error = function () {
    try { if (sent++ < 5) post({ type: 'console', text: Array.prototype.map.call(arguments, errText).join(' ').slice(0, 500) }); } catch (e) {}
    return cerr.apply(console, arguments);
  };

  var TG = W.TG = { width: CFG.width, height: CFG.height, fps: CFG.fps, duration: CFG.duration, mode: CFG.mode, canvas: null, ready: null };
  var realDateNow = Date.now.bind(Date);

  if (video) {
    try { Object.defineProperty(W, 'devicePixelRatio', { get: function () { return 1; }, configurable: true }); } catch (e) {}
    var seed = CFG.seed >>> 0;
    Math.random = function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickCanvas() {
    if (TG.canvas && TG.canvas.width) return TG.canvas;
    var list = document.getElementsByTagName('canvas'), best = null, area = 0;
    for (var i = 0; i < list.length; i++) {
      var a = list[i].width * list[i].height;
      if (a > area) { area = a; best = list[i]; }
    }
    return best;
  }

  var queue = [];
  if (CFG.mode === 'export') {
    var vNow = 0, ids = 0, cancelled = {};
    var realNow = performance.now.bind(performance);
    var dateBase = Date.now();
    var realTimeout = W.setTimeout.bind(W);
    W.requestAnimationFrame = function (cb) { ids += 1; queue.push({ id: ids, cb: cb }); return ids; };
    W.cancelAnimationFrame = function (id) { cancelled[id] = 1; };
    performance.now = function () { return vNow; };
    Date.now = function () { return dateBase + vNow; };
    var getCtx = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (/webgl/i.test(String(type))) {
        var o = {};
        if (attrs) for (var k in attrs) o[k] = attrs[k];
        o.preserveDrawingBuffer = true;
        return getCtx.call(this, type, o);
      }
      return getCtx.apply(this, arguments);
    };
    var runFrame = function (ms) {
      vNow = ms;
      var q = queue;
      queue = [];
      for (var i = 0; i < q.length; i++) {
        if (cancelled[q[i].id]) continue;
        try { q[i].cb(ms); } catch (e) { post({ type: 'error', message: errText(e) }); }
      }
    };
    var waitQueue = function (deadline, done) {
      if (queue.length || realNow() > deadline) return done();
      realTimeout(function () { waitQueue(deadline, done); }, 30);
    };
    W.addEventListener('message', function (ev) {
      var d = ev.data;
      if (!d || d.__tg !== CFG.token || d.type !== 'frame') return;
      waitQueue(realNow() + (d.index === 0 ? 8000 : 1500), function () {
        runFrame(d.time * 1000);
        var c = pickCanvas();
        if (!c) { post({ type: 'frame-error', index: d.index, message: 'Kanvas topilmadi' }); return; }
        createImageBitmap(c).then(function (bmp) {
          post({ type: 'frame', index: d.index, bitmap: bmp, w: c.width, h: c.height }, [bmp]);
        }, function (e) {
          post({ type: 'frame-error', index: d.index, message: errText(e) });
        });
      });
    });
  }

  function announce() {
    var c = pickCanvas();
    post({ type: 'ready', hasCanvas: !!c, w: c ? c.width : 0, h: c ? c.height : 0 });
  }
  function whenReady() {
    var started = realDateNow();
    var check = function () {
      var waited = realDateNow() - started;
      if (video && !pickCanvas() && waited < 15000) return setTimeout(check, 60);
      announce();
    };
    var go = function () {
      var p = TG.ready && typeof TG.ready.then === 'function' ? TG.ready : null;
      var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : null;
      Promise.all([p, fonts]).then(function () { setTimeout(check, 30); }, function (e) {
        post({ type: 'error', message: errText(e) });
        setTimeout(check, 30);
      });
    };
    if (document.readyState === 'complete') setTimeout(go, 0);
    else W.addEventListener('load', function () { setTimeout(go, 0); });
  }
  whenReady();
})();`;

function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

/**
 * AI yozgan HTML'ga runtime'ni qo'shib, iframe srcdoc uchun to'liq hujjat qaytaradi.
 * opts: { mode: 'preview'|'export'|'app', token, width, height, fps, duration, seed }
 */
export function buildSandboxDoc(html, opts) {
  const cfg = {
    mode: opts.mode,
    token: opts.token,
    width: opts.width || 0,
    height: opts.height || 0,
    fps: opts.fps || 30,
    duration: opts.duration || 8,
    seed: opts.seed ?? 1337,
  };
  const runtime = `<script>${RUNTIME.replace('__CFG__', safeJson(cfg))}</script>`;
  const reset = opts.mode === 'app' ? '' : '<style>html,body{margin:0;padding:0;overflow:hidden;background:#000}</style>';
  const inject = `<meta charset="utf-8">${reset}${runtime}`;
  let doc = String(html || '');
  if (/<head[^>]*>/i.test(doc)) return doc.replace(/<head[^>]*>/i, (m) => `${m}${inject}`);
  if (/<html[^>]*>/i.test(doc)) return doc.replace(/<html[^>]*>/i, (m) => `${m}<head>${inject}</head>`);
  return `<!DOCTYPE html><html><head>${inject}</head><body>${doc}</body></html>`;
}

/** iframe uchun sandbox ruxsatlari: faqat skriptlar (+ o'yinlar uchun pointer-lock). */
export const SANDBOX = 'allow-scripts allow-pointer-lock';

/** Qurilma haqida qisqa ma'lumot: videokarta nomi, yadrolar, WebCodecs. Hech qayerga yuborilmaydi. */
export function deviceInfo() {
  const info = { gpu: '', cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0, webgl2: false, webcodecs: typeof window.VideoEncoder === 'function' };
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) {
      info.webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      info.gpu = cleanGpuName(String(raw || ''));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {}
  return info;
}

function cleanGpuName(s) {
  // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060"
  // "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)" → "Apple M2"
  // "NVIDIA GeForce GTX 980/PCIe/SSE2" → "NVIDIA GeForce GTX 980"
  let str = String(s || '').trim();
  const angle = str.match(/^ANGLE \((.*)\)$/);
  if (angle) {
    const parts = [];
    let depth = 0;
    let cur = '';
    for (const ch of angle[1]) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (ch === ',' && depth === 0) {
        parts.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    parts.push(cur.trim());
    str = parts[1] || parts[0] || str;
  }
  str = str
    .replace(/^ANGLE Metal Renderer:\s*/i, '')
    .replace(/\s*\(0x[0-9a-f]+\)/gi, '')
    .replace(/\s+(Direct3D|OpenGL|vs_\d|ps_\d).*$/i, '')
    .replace(/\/PCIe.*$|\/SSE2.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return str.slice(0, 60);
}
