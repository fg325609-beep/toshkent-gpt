'use strict';

// Yordamchining o'z oynalari (sharcha va quloq) uchun ko'prik. Bu oynalar faqat ilova ichidagi
// sahifani (tgapp://yordamchi) ochadi; asosiy jarayon har xabar qaysi oynadan kelganini tekshiradi.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tgOrb', {
  send: (type, data) => ipcRenderer.send('ya:msg', String(type), data),
  ask: (type, data) => ipcRenderer.invoke('ya:ask', String(type), data),
  on: (type, cb) => ipcRenderer.on(`ya:${type}`, (_e, d) => cb(d || {})),
});
