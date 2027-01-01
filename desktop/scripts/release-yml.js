'use strict';

// v1.6.0: latest.yml ichidagi fayl nomlarini shu relizning to'liq manziliga almashtiradi.
// Shunda ilova aynan shu versiyani yuklaydi (orada yangi reliz chiqsa ham adashmaydi) va
// oldingi versiyaning xaritasini topib, faqat o'zgargan qismlarini oladi.
// Ishlatish: node release-yml.js <papka> <repo> <teg>
const fs = require('node:fs');
const path = require('node:path');

function absolute(yml, base) {
  return yml.replace(/^(\s*(?:- )?(?:url|path): )(['"]?)(?!https?:)([^'"\r\n]+)\2[ \t]*$/gm, (_, k, q, f) => `${k}${base}/${encodeURIComponent(f.trim())}`);
}

if (require.main === module) {
  const [dir, repo, tag] = process.argv.slice(2);
  if (!dir || !/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !/^desktop-v\d+\.\d+\.\d+$/.test(tag || '')) throw new Error('Kerak: <papka> <egasi/repo> <desktop-vX.Y.Z>');
  for (const f of ['latest.yml', 'latest-linux.yml']) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) {
      console.log(`${f} yoʻq`);
      continue;
    }
    const out = absolute(fs.readFileSync(p, 'utf8'), `https://github.com/${repo}/releases/download/${tag}`);
    fs.writeFileSync(p, out);
    console.log(`--- ${f}\n${out}`);
  }
}

module.exports = { absolute };
