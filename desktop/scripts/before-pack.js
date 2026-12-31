'use strict';

// Ilova yig'ilishidan oldin: o'zbekcha nutq modelini o'rnatish fayli ichiga tayyorlaydi (SHA-256 bilan).
// Yuklab bo'lmasa yig'ish to'xtamaydi — ilova uni yordamchi birinchi yoqilganda o'zi yuklab oladi.
const path = require('node:path');
const { prepare } = require('../agent/speech-model');

exports.default = async () => {
  const dir = path.join(__dirname, '..', '.model');
  for (let i = 1; i <= 3; i++) {
    try {
      console.log(`  • nutq modeli tayyor: ${await prepare(dir)}`);
      return;
    } catch (err) {
      console.log(`  • nutq modeli (${i}-urinish): ${err?.message || err}`);
      await new Promise((r) => setTimeout(r, 5000 * i));
    }
  }
};
