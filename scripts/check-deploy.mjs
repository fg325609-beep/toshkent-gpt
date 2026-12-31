// ============================================================
// Build'dan oldin tekshiruv (npm run build → "prebuild").
//
// v3.0.0 da .vercelignore dagi «desktop/» qatori ilova papkasi bilan birga
// saytning src/app/desktop va src/app/api/desktop papkalarini ham tashlab
// yuborgan: build «muvaffaqiyatli» o'tgan, lekin ilovadagi «Google bilan
// kirish» 404 bergan. Endi bunday holatda build to'xtaydi — sayt eski
// (ishlayotgan) versiyada qoladi va xato darhol ko'rinadi.
// ============================================================
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const REQUIRED = [
  'src/app/page.jsx',
  'src/app/code/page.jsx',
  'src/app/code/tanishuv/page.jsx',
  'src/app/yuklab-olish/page.jsx',
  'src/app/desktop/kirish/page.jsx',
  'src/app/desktop/ulash/page.jsx',
  'src/app/desktop/sozlash/page.jsx',
  'src/app/api/desktop/latest/route.js',
  'src/app/api/desktop/link/start/route.js',
  'src/app/api/desktop/link/info/route.js',
  'src/app/api/desktop/link/confirm/route.js',
  'src/app/api/desktop/link/poll/route.js',
  'src/app/api/code/route.js',
  'src/app/api/code/agent/route.js',
  'src/app/api/code/web/route.js',
  'src/app/xizmatlar/page.jsx',
  'src/app/api/connect/route.js',
  'src/app/desktop/yordamchi/page.jsx',
  'src/app/api/assistant/route.js',
  'src/app/api/assistant/listen/route.js',
  'src/app/api/assistant/say/route.js',
  'src/app/api/connect/start/route.js',
  'src/app/api/connect/callback/route.js',
  'src/app/api/connect/tool/route.js',
];

const problems = REQUIRED.filter((f) => !fs.existsSync(path.join(root, f))).map((f) => `yo'q: ${f}`);

// .vercelignore dagi har bir qoida ildizdan («/») boshlansin yoki src/ va public/ ichida hech narsaga tegmasin.
function dirNames(dir, out = new Set()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    out.add(e.name);
    if (e.isDirectory()) dirNames(path.join(dir, e.name), out);
  }
  return out;
}
const ignoreFile = path.join(root, '.vercelignore');
if (fs.existsSync(ignoreFile)) {
  const names = new Set();
  for (const d of ['src', 'public']) if (fs.existsSync(path.join(root, d))) dirNames(path.join(root, d), names);
  for (const raw of fs.readFileSync(ignoreFile, 'utf8').split('\n')) {
    const rule = raw.trim();
    if (!rule || rule.startsWith('#') || rule.startsWith('!')) continue;
    const bare = rule.replace(/\/$/, '');
    if (!bare.includes('/') && names.has(bare)) problems.push(`.vercelignore: «${rule}» sayt kodidagi «${bare}» ni ham o'chiradi — «/${rule}» deb yozing`);
  }
}

if (problems.length) {
  console.error(`\n✖ Sayt to'liq emas, build to'xtatildi:\n  - ${problems.join('\n  - ')}\n`);
  process.exit(1);
}
console.log(`✓ Deploy tekshiruvi: ${REQUIRED.length} ta muhim sahifa va API joyida`);
