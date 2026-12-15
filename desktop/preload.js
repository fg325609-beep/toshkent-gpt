'use strict';

// ============================================================
// Sayt (toshkentgpt.uz) va kompyuter o'rtasidagi YAGONA ko'prik.
// Sayt faqat shu funksiyalarni chaqira oladi; har bir o'zgartiruvchi
// amal baribir asosiy jarayonda kompyuter oynasi orqali so'raladi.
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tgDesktop', {
  isDesktop: true,
  apiVersion: 1,
  info: () => ipcRenderer.invoke('tg:info'),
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
  open: (what) => ipcRenderer.invoke('tg:open', what),
  openExternal: (url) => ipcRenderer.invoke('tg:open-external', url),
});
