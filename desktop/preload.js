'use strict';

// ============================================================
// Sayt (toshkentgpt.uz) va kompyuter o'rtasidagi YAGONA ko'prik.
// Sayt faqat shu funksiyalarni chaqira oladi; har bir o'zgartiruvchi
// amal baribir asosiy jarayonda kompyuter oynasi orqali so'raladi.
// v1.1.0: lokal AI (kod va rasm), shifrlangan xotira, ruxsatlar oynasi.
// v1.3.0: ekranni ko'rish/boshqarish va effektlar — alohida ko'prik emas, o'sha `tool` orqali.
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

const rid = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** So'rov davomida keladigan hodisalarni (oqim, foiz) faqat shu so'rovga uzatadi. */
function withEvents(channel, invokeChannel, req, onEvent, pick) {
  const reqId = req && /^[A-Za-z0-9_-]{6,64}$/.test(String(req.reqId || '')) ? String(req.reqId) : rid();
  const listener = (_e, msg) => {
    if (msg && msg.reqId === reqId && typeof onEvent === 'function') {
      try {
        onEvent(pick(msg));
      } catch {}
    }
  };
  ipcRenderer.on(channel, listener);
  return ipcRenderer.invoke(invokeChannel, { ...(req && typeof req === 'object' ? req : {}), reqId }).finally(() => ipcRenderer.removeListener(channel, listener));
}

contextBridge.exposeInMainWorld('tgDesktop', {
  isDesktop: true,
  apiVersion: 2,
  info: () => ipcRenderer.invoke('tg:info'),
  // v1.6.0: ilovaning yangi versiyasi: { state: off|idle|checking|downloading|ready|installing|manual, version, percent }
  update: {
    get: () => ipcRenderer.invoke('tg:update:get'),
    install: () => ipcRenderer.invoke('tg:update:install'),
    on: (fn) => {
      const l = (_e, s) => typeof fn === 'function' && fn({ state: String(s?.state || ''), version: String(s?.version || ''), percent: Number(s?.percent) || 0 });
      ipcRenderer.on('tg:update', l);
      return () => ipcRenderer.removeListener('tg:update', l);
    },
  },
  tool: (req) => ipcRenderer.invoke('tg:tool', req),
  cancel: (taskId) => ipcRenderer.invoke('tg:cancel', taskId),
  agents: {
    list: () => ipcRenderer.invoke('tg:agents', 'list'),
    run: (id) => ipcRenderer.invoke('tg:agents', 'run', id),
    remove: (id) => ipcRenderer.invoke('tg:agents', 'remove', id),
  },
  settings: {
    get: () => ipcRenderer.invoke('tg:settings:get'),
    set: (patch) => ipcRenderer.invoke('tg:settings:set', patch),
  },
  /** v1.3.0: foydalanuvchi ekrandagi «Toʻxtatish»ni bossa — cb({ taskId }). */
  onStopped: (cb) => {
    const l = (_e, d) => {
      try {
        cb(d);
      } catch {}
    };
    ipcRenderer.on('tg:stopped', l);
    return () => ipcRenderer.removeListener('tg:stopped', l);
  },
  /** v1.4.0: ovozli yordamchi. task/answer/stop va report — faqat uning yashirin ishchi oynasida ishlaydi. */
  assistant: {
    status: () => ipcRenderer.invoke('tg:assistant:status'),
    open: (tab) => ipcRenderer.invoke('tg:assistant:open', tab),
    report: (r) => ipcRenderer.send('tg:assistant:report', r),
    on: (type, cb) => {
      if (!['task', 'answer', 'stop'].includes(type)) return () => {};
      const l = (_e, d) => {
        try {
          cb(d || {});
        } catch {}
      };
      ipcRenderer.on(`tg:assistant:${type}`, l);
      return () => ipcRenderer.removeListener(`tg:assistant:${type}`, l);
    },
  },
  open: (what) => ipcRenderer.invoke('tg:open', what),
  openExternal: (url) => ipcRenderer.invoke('tg:open-external', url),

  // v1.1.0: kompyuter kuchi — lokal AI.
  localAI: {
    status: () => ipcRenderer.invoke('tg:localai:status'),
    /** install('text' | 'image' | ['text', 'image'], { model? }) — progress onEvent orqali keladi. */
    install: (component, opts) => ipcRenderer.invoke('tg:localai:install', Array.isArray(component) ? component.slice(0, 2).map(String) : String(component || ''), opts),
    cancel: () => ipcRenderer.invoke('tg:localai:cancel'),
    remove: (component) => ipcRenderer.invoke('tg:localai:remove', component),
    onEvent: (cb) => {
      const l = (_e, d) => {
        try {
          cb(d);
        } catch {}
      };
      ipcRenderer.on('tg:localai:event', l);
      return () => ipcRenderer.removeListener('tg:localai:event', l);
    },
    /** chat({ system, messages, maxTokens }, onDelta) -> { ok, text, ms, model } — onDelta(text) har bir bo'lakda. */
    chat: (req, onDelta) => withEvents('tg:localai:delta', 'tg:localai:chat', req, onDelta, (m) => String(m.text || '')),
    /** So'rovni to'xtatish: chat/image'ga { reqId } bering, so'ng stop(reqId) yoki stop('*'). */
    stop: (reqId) => ipcRenderer.invoke('tg:localai:chat-cancel', reqId),
    /** image({ prompt, width, height }, onProgress) -> { ok, dataUrl, ms } */
    image: (req, onProgress) => withEvents('tg:localai:image-progress', 'tg:localai:image', req, onProgress, (m) => Number(m.percent) || 0),
  },

  // v1.1.0: kompyuterdagi shifrlangan xotira.
  memory: {
    list: (opts) => ipcRenderer.invoke('tg:memory:list', opts),
    add: (item) => ipcRenderer.invoke('tg:memory:add', item),
    remove: (id) => ipcRenderer.invoke('tg:memory:remove', id),
    clear: () => ipcRenderer.invoke('tg:memory:clear'),
    apply: (items) => ipcRenderer.invoke('tg:memory:apply', items),
    relevant: (query) => ipcRenderer.invoke('tg:memory:relevant', query),
    setSync: (on) => ipcRenderer.invoke('tg:memory:sync', on),
  },

  // v1.1.0: birinchi ishga tushirish — ruxsatlar (ketma-ket).
  onboarding: {
    status: () => ipcRenderer.invoke('tg:onboarding:status'),
    setFolders: (paths) => ipcRenderer.invoke('tg:onboarding:folders', paths),
    pickFolder: () => ipcRenderer.invoke('tg:onboarding:pick-folder'),
    testNotification: () => ipcRenderer.invoke('tg:onboarding:notify-test'),
    askMic: () => ipcRenderer.invoke('tg:onboarding:mic'),
    openPrivacy: (what) => ipcRenderer.invoke('tg:onboarding:open-privacy', what),
    complete: (opts) => ipcRenderer.invoke('tg:onboarding:complete', opts),
  },
});
