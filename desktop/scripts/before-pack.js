'use strict';

// Ilova yig'ilishidan oldin: o'zbekcha nutq va ovoz modellarini o'rnatish fayli ichiga tayyorlaydi (SHA-256 bilan).
// Yuklab bo'lmasa yig'ish to'xtamaydi — ilova uni yordamchi birinchi yoqilganda o'zi yuklab oladi.
const path = require('node:path');
const { prepare, prepareVoice, copyEngine } = require('../agent/speech-model');

async function tries(name, fn) {
  for (let i = 1; i <= 4; i++) {
    try {
      console.log(`  • ${name} tayyor: ${await fn()}`);
      return;
    } catch (err) {
      console.log(`  • ${name} (${i}-urinish): ${err?.message || err}`);
      if (i < 4) await new Promise((r) => setTimeout(r, 6000 * i));
    }
  }
}

exports.default = async () => {
  const dir = path.join(__dirname, '..', '.model');
  // Dvigatel npm paketidan olinadi: topilmasa — yig'ish xato bilan to'xtasin (jim qolgan ilova chiqmasin).
  copyEngine(dir);
  await tries('nutq modeli', () => prepare(dir));
  await tries('ovoz modeli', () => prepareVoice(dir));
};
