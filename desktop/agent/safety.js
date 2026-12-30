'use strict';

// ============================================================
// Xavfsizlik qoidalari — AI taklif qilgan har bir buyruq va yo'l
// (path) shu yerdan o'tadi. Ikki daraja:
//   • blocked  — umuman bajarilmaydi (diskni o'chirish, himoyani
//                o'chirish, parol/cookie o'g'irlash, yashirin buyruq...)
//   • warnings — ruxsat oynasida qizil ogohlantirish bo'lib chiqadi
//                (o'chirish, o'chirib-yoqish, reestr, internetdan skript...)
// Asosiy himoya baribir — foydalanuvchining o'zi: har bir o'zgartiruvchi
// amal kompyuter oynasida to'liq ko'rsatiladi va ruxsat so'raladi.
// ============================================================

const path = require('node:path');
const os = require('node:os');

// Buyruqni alohida bo'laklarga ajratish: ; && || | va yangi qator.
function segments(cmd) {
  return String(cmd || '')
    .split(/\r?\n|;|&&|\|\||\|/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Oddiy so'zlarga ajratish (qo'shtirnoqlarni hisobga olib).
function words(segment) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(segment))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

const POSIX_CRITICAL = /^(?:\/+\*?|~\/?\*?|\$\{?HOME\}?\/?\*?|\/(?:home|users|root|etc|usr|bin|sbin|lib|lib32|lib64|libx32|var|boot|dev|proc|sys|opt|srv|system|library|applications|private|volumes|cores)\/?\*?)$/i;
const WIN_CRITICAL = /^(?:[a-z]:[\\/]?\*?(?:\.\*)?|[a-z]:[\\/](?:windows|program files(?: \(x86\))?|programdata|users)[\\/]?\*?|\$env:(?:systemdrive|systemroot|windir|userprofile|programfiles|programdata|homedrive|homepath)[\\/]?\*?|\$home[\\/]?\*?|~[\\/]?\*?|\\\\?)$/i;

function isRecursiveDeleteOfCritical(segment) {
  const w = words(segment);
  if (!w.length) return false;
  let i = 0;
  while (w[i] && /^(sudo|doas|command|exec|nohup|time)$/i.test(w[i])) i++;
  const cmd = (w[i] || '').toLowerCase().replace(/\.exe$/, '');
  const args = w.slice(i + 1);
  if (cmd === 'rm') {
    const recursive = args.some((a) => /^-[a-z]*r/i.test(a) || a === '--recursive');
    return recursive && args.some((a) => !a.startsWith('-') && (POSIX_CRITICAL.test(a) || WIN_CRITICAL.test(a)));
  }
  if (['remove-item', 'ri', 'del', 'erase', 'rd', 'rmdir', 'rm'].includes(cmd) || cmd === 'remove-item') {
    const recursive = args.some((a) => /^-r(ecurse)?$/i.test(a) || /^\/s$/i.test(a));
    const targets = args.filter((a) => !/^[-/]/.test(a) || /^\/(?!s$|q$)/i.test(a));
    return recursive && targets.some((a) => WIN_CRITICAL.test(a.replace(/[,'"]/g, '')) || POSIX_CRITICAL.test(a));
  }
  if (cmd === 'find') {
    // find / -delete  |  find ~ -exec rm ...  (filtrsiz bo'lsa — hammasi o'chadi)
    const root = args.find((a) => !a.startsWith('-'));
    const filtered = args.some((a) => /^-(?:i?name|i?path|i?regex|newer\w*|mtime|mmin|atime|size)$/.test(a));
    return Boolean(root && POSIX_CRITICAL.test(root) && !filtered && args.some((a) => a === '-delete' || a === 'rm'));
  }
  return false;
}

const BLOCK_RULES = [
  [/\bformat(?:\.com)?\s+[a-z]:/i, 'Diskni formatlash'],
  [/\b(?:Format-Volume|Clear-Disk|Initialize-Disk|Remove-Partition|Reset-PhysicalDisk)\b/i, 'Diskni tozalash/formatlash'],
  [/\bdiskpart\b/i, 'Disk boʻlimlarini oʻzgartirish (diskpart)'],
  [/\bmkfs(?:\.\w+)?\b|\bwipefs\b|\bmkswap\s+\/dev\//i, 'Diskni formatlash'],
  [/\bdd\b[^|;&\n]*\bof=\/dev\/(?!null\b|zero\b|stdout\b|stderr\b)/i, 'Diskka toʻgʻridan-toʻgʻri yozish (dd)'],
  [/>\s*\/dev\/(?:sd[a-z]|nvme\d|hd[a-z]|disk\d|mmcblk\d|vd[a-z])/i, 'Diskka toʻgʻridan-toʻgʻri yozish'],
  [/\bshred\b[^|;&\n]*\/dev\//i, 'Diskni butunlay oʻchirish'],
  [/\bdiskutil\s+(?:erase\w*|secureErase|zeroDisk|randomDisk|partitionDisk|reformat|apfs\s+delete\w*)/i, 'Diskni oʻchirish (diskutil)'],
  [/\bcipher(?:\.exe)?\s+\/w/i, 'Diskdagi boʻsh joyni butunlay tozalash'],
  [/\bvssadmin\b[^|;&\n]*\b(?:delete|resize)\b|\bwbadmin\b[^|;&\n]*\bdelete\b|\bwmic\b[^|;&\n]*shadowcopy[^|;&\n]*delete/i, 'Zaxira nusxalarni oʻchirish'],
  [/\bbcdedit\b|\befibootmgr\b[^|;&\n]*\s-[bBA]|\bflashrom\b/i, 'Yuklanish (boot) sozlamalarini oʻzgartirish'],
  [/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;?\s*:|\b(\w+)\s*\(\s*\)\s*\{\s*\1\s*\|\s*\1\s*&/, 'Fork-bomba (kompyuterni qotiradi)'],
  [/Set-MpPreference\b[^|;&\n]*-Disable\w*\s+(?:\$true|1)\b|Add-MpPreference\b[^|;&\n]*-Exclusion|DisableAntiSpyware|DisableRealtimeMonitoring\b[^|;&\n]*(?:1|\$true)/i, 'Antivirusni (Windows Defender) oʻchirish'],
  [/\bsc(?:\.exe)?\s+(?:stop|config|delete)\s+(?:WinDefend|MpsSvc|wscsvc|SecurityHealthService|Sense)\b|Uninstall-WindowsFeature\b[^|;&\n]*Defender/i, 'Xavfsizlik xizmatini oʻchirish'],
  [/\bnetsh\s+(?:advfirewall\s+set\s+\w+\s+state\s+off|firewall\s+set\s+opmode\s+(?:mode=)?disable)|Set-NetFirewallProfile\b[^|;&\n]*-Enabled\s+(?:False|\$false|0)\b/i, 'Firewallni oʻchirish'],
  [/\bspctl\s+--(?:master|global)-disable\b|\bcsrutil\s+(?:disable|authenticated-root\s+disable)\b/i, 'macOS himoyasini (Gatekeeper/SIP) oʻchirish'],
  [/\bsetenforce\s+0\b|\bufw\s+disable\b|\bsystemctl\s+(?:stop|disable|mask)\s+(?:firewalld|apparmor|ufw)\b/i, 'Linux himoyasini oʻchirish'],
  [/\bmimikatz\b|\bsekurlsa\b|\bprocdump\b[^|;&\n]*lsass|\blsass(?:\.exe|\.dmp)?\b/i, 'Parollarni oʻgʻirlash vositasi'],
  [/\breg(?:\.exe)?\s+save\s+hklm\\?(?:sam|system|security)\b/i, 'Parollar bazasini (SAM) nusxalash'],
  [/\bsecurity\s+(?:dump-keychain|find-(?:generic|internet)-password\b[^|;&\n]*\s-[wg]\b)|\bvaultcmd\b/i, 'Saqlangan parollarni oʻqish'],
  [/Login Data|(?:Chrome|Edge|Brave|Yandex|Opera|Chromium|User Data)[^|;&\n]*\b(?:Cookies|Local State|Web Data)\b|\b(?:Cookies|Local State|Web Data)\b[^|;&\n]*(?:Chrome|Edge|Brave|Yandex|Opera|Chromium)/, 'Brauzerdagi parol va cookie fayllariga kirish'],
  [/logins\.json|\bkey[34]\.db\b|cookies\.sqlite|cookies\.binarycookies/i, 'Brauzerdagi parol va cookie fayllariga kirish'],
  [/\.ssh[\\/]+id_|\.ssh[\\/]+\w*_?key\b|\.gnupg[\\/]|\.aws[\\/]credentials|\.git-credentials|\.netrc\b|\/etc\/shadow|\/etc\/sudoers|\bvisudo\b/i, 'Maxfiy kalit va parol fayllariga kirish'],
  [/\btdata\b|Telegram Desktop[\\/]|wallet\.dat\b|\bExodus[\\/]|\bElectrum[\\/]wallets|\bEthereum[\\/]keystore|\bMetaMask\b/i, 'Telegram sessiyasi yoki kripto hamyonga kirish'],
  [/\/dev\/tcp\/|\bnc(?:at)?\b[^|;&\n]*\s-[ec]\s|\bnetcat\b[^|;&\n]*\s-[ec]\s|\bsocat\b[^|;&\n]*\bexec:|Net\.Sockets\.TCPClient/i, 'Masofadan boshqarish (orqa eshik)'],
  [/\b(?:xmrig|minerd|cpuminer|cgminer|bfgminer|nbminer|t-rex|lolminer|phoenixminer|nicehash)\b|stratum\+(?:tcp|ssl):\/\//i, 'Kripto-mayning'],
  [/\btaskkill\b[^|;&\n]*\b(?:csrss|wininit|winlogon|lsass|smss|services|svchost)(?:\.exe)?\b|Stop-Process\b[^|;&\n]*\b(?:csrss|wininit|winlogon|lsass|smss|svchost)\b|\bkill\s+-(?:9|KILL)\s+1\b|\bkillall\s+(?:-9\s+)?(?:launchd|kernel_task|WindowServer|loginwindow|systemd)\b/i, 'Tizimning muhim jarayonini toʻxtatish'],
  [/\bchmod\s+(?:-R\s+)?[0-7]*777\s+\/(?:\s|$)|\bch(?:mod|own)\s+-R\b[^|;&\n]*\s\/(?:\s|$|\*)|\bicacls\s+["']?[a-z]:\\?["']?\s+\/(?:grant|reset|setowner)|\btakeown\b[^|;&\n]*[a-z]:\\(?:windows|program files)/i, 'Tizim papkalari huquqlarini buzish'],
  [/\bnet\s+user\b[^|;&\n]*\s\/add\b|\bNew-LocalUser\b|\bnet\s+localgroup\s+administrators\b[^|;&\n]*\/add|Add-LocalGroupMember\b[^|;&\n]*Administrators|\bdscl\b[^|;&\n]*-create\s+\/Users|\buseradd\b|\busermod\b[^|;&\n]*-aG\s+(?:sudo|wheel|admin)/i, 'Yangi foydalanuvchi yoki administrator qoʻshish'],
  [/\bwevtutil\s+cl\b|\bClear-EventLog\b|\bRemove-EventLog\b/i, 'Tizim jurnallarini tozalash'],
  [/powershell(?:\.exe)?\b[^\n]*\s-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)\s+[A-Za-z0-9+/=]{16,}|pwsh\b[^\n]*\s-(?:e|ec|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}|FromBase64String\([^)]*\)[^\n]*(?:iex|Invoke-Expression)|(?:iex|Invoke-Expression)[^\n]*FromBase64String|base64\s+(?:-d|--decode)[^|;&\n]*\|\s*(?:ba|z)?sh\b/i, 'Yashirin (kodlangan) buyruq — mazmunini koʻrib boʻlmaydi'],
];

const WARN_RULES = [
  [/(?:\bcurl|\bwget|\biwr|\birm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|(?:\bcurl|\bwget|\biwr|\birm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*\|\s*(?:iex|Invoke-Expression|python\d?)\b|\b(?:ba|z)?sh\s+-c\s+["']?\$\((?:curl|wget)\b|DownloadString\(|(?:iex|Invoke-Expression)\s*\(?\s*(?:\(?New-Object|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)/i, 'Internetdan yuklangan skript toʻgʻridan-toʻgʻri ishga tushiriladi. Manba ishonchli ekaniga ishonchingiz komil boʻlsagina ruxsat bering.'],
  [/\b(?:shutdown|reboot|halt|poweroff)\b|Restart-Computer|Stop-Computer|\blogoff\b|\bpmset\s+sleepnow\b/i, 'Kompyuter oʻchiriladi, qayta yoqiladi yoki uyquga ketadi — saqlanmagan ishlaringizni saqlab oling.'],
  [/(?:^|[\s;&|(])(?:sudo\s+)?(?:rm|rmdir|del|erase|rd|Remove-Item|ri|unlink|trash|shred)\b/i, 'Fayl yoki papkalar oʻchiriladi. Roʻyxatni diqqat bilan tekshiring.'],
  [/\bwinget\s+uninstall\b|\bUninstall-Package\b|\bapt(?:-get)?\s+(?:remove|purge|autoremove)\b|\bdnf\s+(?:remove|erase)\b|\bpacman\s+-R|\bbrew\s+(?:uninstall|remove)\b|\bmsiexec\b[^|;&\n]*\/x\b|\bsnap\s+remove\b|\bflatpak\s+uninstall\b/i, 'Dastur oʻchiriladi.'],
  [/\breg(?:\.exe)?\s+(?:add|delete|import)\b|(?:Set|New|Remove)-ItemProperty\b[^\n]*HK(?:LM|CU|CR|U)|Remove-Item\b[^\n]*HK(?:LM|CU|CR|U):/i, 'Windows reestri (registry) oʻzgartiriladi.'],
  [/\bsc(?:\.exe)?\s+(?:config|stop|delete|create)\b|\b(?:Set|Stop|New|Remove)-Service\b|\bsystemctl\s+(?:disable|stop|mask)\b|\blaunchctl\s+(?:unload|bootout|disable|remove)\b/i, 'Tizim xizmati toʻxtatiladi yoki oʻzgartiriladi.'],
  [/\bSet-ExecutionPolicy\b/i, 'PowerShell skriptlari xavfsizlik siyosati oʻzgartiriladi.'],
  [/\bxattr\b[^|;&\n]*com\.apple\.quarantine/i, 'Internetdan yuklangan dasturdan macOS tekshiruv belgisi olib tashlanadi.'],
  [/\btaskkill\b|\bStop-Process\b|\bkillall\b|\bpkill\b|\bkill\s+-(?:9|KILL)\b/i, 'Dastur majburan yopiladi — undagi saqlanmagan maʼlumot yoʻqolishi mumkin.'],
  [/\bnetsh\s+(?:interface|wlan|int)\b|\bnetworksetup\b|\bnmcli\b|\bSet-DnsClientServerAddress\b|\b(?:New|Remove)-NetRoute\b/i, 'Tarmoq (internet) sozlamalari oʻzgartiriladi.'],
  [/\bchmod\b|\bchown\b|\bicacls\b|\btakeown\b/i, 'Fayl huquqlari oʻzgartiriladi.'],
  [/(?:^|[\s;&|])(?:>|>>)\s*["']?(?:~|\$HOME|\/home\/[^/\s]+|\/Users\/[^/\s]+)\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|zshenv)\b|crontab\s+-r\b/i, 'Tizimga kirishda avtomatik ishlaydigan sozlama oʻzgartiriladi.'],
];

/**
 * Buyruqni tekshiradi.
 * @returns {{ blocked: string|null, warnings: string[] }}
 */
function checkCommand(command) {
  const text = String(command || '');
  if (!text.trim()) return { blocked: 'Boʻsh buyruq', warnings: [] };
  if (text.length > 20000) return { blocked: 'Buyruq juda uzun (20 000 belgidan ortiq)', warnings: [] };
  for (const seg of segments(text)) {
    if (isRecursiveDeleteOfCritical(seg)) return { blocked: 'Tizim yoki uy papkasini butunlay oʻchirish', warnings: [] };
  }
  for (const [re, reason] of BLOCK_RULES) {
    if (re.test(text)) return { blocked: reason, warnings: [] };
  }
  const warnings = [];
  for (const [re, msg] of WARN_RULES) {
    if (re.test(text) && !warnings.includes(msg)) warnings.push(msg);
  }
  return { blocked: null, warnings };
}

// ---------------- Yo'llar (path) ----------------

function homeDir() {
  return os.homedir();
}

function expandHome(p) {
  const s = String(p || '').trim();
  if (!s) return s;
  if (s === '~') return homeDir();
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(homeDir(), s.slice(2));
  if (/^\$HOME(?=[\\/]|$)/.test(s)) return path.join(homeDir(), s.slice(5));
  if (/^%USERPROFILE%/i.test(s)) return path.join(homeDir(), s.slice(13));
  if (/^\$env:USERPROFILE/i.test(s)) return path.join(homeDir(), s.slice(16));
  return s;
}

function norm(p, platform = process.platform) {
  let s = path.resolve(p).replace(/\\/g, '/');
  if (platform === 'win32' || platform === 'darwin') s = s.toLowerCase();
  return s.replace(/\/+$/, '') || '/';
}

function isInside(child, parent, platform = process.platform) {
  const c = norm(child, platform);
  const p = norm(parent, platform);
  return c === p || c.startsWith(p.endsWith('/') ? p : `${p}/`);
}

// Hech qachon o'qilmaydi/yozilmaydi (parollar, kalitlar, sessiyalar).
const SENSITIVE_PARTS = [
  /\/\.ssh(?:\/|$)/,
  /\/\.gnupg(?:\/|$)/,
  /\/\.aws(?:\/|$)/,
  /\/\.azure(?:\/|$)/,
  /\/\.kube(?:\/|$)/,
  /\/\.config\/gcloud(?:\/|$)/,
  /\/\.config\/gh(?:\/|$)/,
  /\/\.docker\/config\.json$/,
  /\/\.netrc$/,
  /\/\.npmrc$/,
  /\/\.pypirc$/,
  /\/\.git-credentials$/,
  /\/library\/keychains(?:\/|$)/,
  /\/library\/cookies(?:\/|$)/,
  /\/library\/messages(?:\/|$)/,
  /\/library\/mail(?:\/|$)/,
  /\/appdata\/(?:roaming|local)\/microsoft\/(?:credentials|protect|vault)(?:\/|$)/,
  /\/(?:google\/chrome|chromium|microsoft\/edge|bravesoftware\/brave-browser|yandex\/yandexbrowser|vivaldi)\/user data(?:\/|$)/,
  /\/opera software(?:\/|$)/,
  /\/library\/application support\/(?:google\/chrome|chromium|microsoft edge|bravesoftware|yandex|com\.operasoftware\.opera|vivaldi)(?:\/|$)/,
  /\/\.config\/(?:google-chrome|chromium|microsoft-edge|bravesoftware|yandex-browser|opera|vivaldi)(?:\/|$)/,
  /\/(?:mozilla\/firefox|\.mozilla\/firefox|library\/application support\/firefox)(?:\/|$)/,
  /\/telegram desktop(?:\/|$)/,
  /\/\.local\/share\/telegramdesktop(?:\/|$)/,
  /\/tdata(?:\/|$)/,
  /\/(?:electrum|exodus|atomic|\.bitcoin|\.ethereum|ethereum\/keystore)(?:\/|$)/,
  /^\/etc\/(?:shadow|gshadow|sudoers)/,
  /\/windows\/system32\/config(?:\/|$)/,
];

// Yozish taqiqlangan tizim joylari (o'qish mumkin).
const SYSTEM_WRITE = [
  /^[a-z]:\/windows(?:\/|$)/,
  /^[a-z]:\/program files(?: \(x86\))?(?:\/|$)/,
  /^[a-z]:\/programdata(?:\/|$)/,
  /^\/(?:system|usr|bin|sbin|etc|boot|lib|lib32|lib64|var|opt|private|library|applications|dev|proc|sys)(?:\/|$)/,
];

// Kompyuter yoqilganda avtomatik ishlaydigan joylar — yozish faqat alohida ogohlantirish bilan.
const PERSISTENCE = [
  /\/\.(?:bashrc|zshrc|profile|bash_profile|zprofile|zshenv|zlogin|bash_login)$/,
  /\/library\/launchagents(?:\/|$)/,
  /\/\.config\/autostart(?:\/|$)/,
  /\/\.config\/systemd\/user(?:\/|$)/,
  /\/start menu\/programs\/startup(?:\/|$)/,
];

/**
 * Yo'lni tasniflaydi.
 * @param {string} p
 * @param {'read'|'write'|'list'} mode
 * @param {{ workspace: string, protectedDirs?: string[], platform?: string }} ctx
 */
function classifyPath(p, mode, ctx) {
  const platform = ctx.platform || process.platform;
  const raw = expandHome(p);
  if (!raw) return { ok: false, reason: 'Yoʻl (path) koʻrsatilmagan' };
  if (/\0/.test(raw)) return { ok: false, reason: 'Notoʻgʻri yoʻl' };
  const resolved = path.resolve(ctx.workspace || homeDir(), raw);
  const n = norm(resolved, platform).toLowerCase();
  const home = homeDir();
  const inHome = isInside(resolved, home, platform);
  const inWorkspace = ctx.workspace ? isInside(resolved, ctx.workspace, platform) : false;
  for (const re of SENSITIVE_PARTS) {
    if (re.test(n)) return { ok: false, reason: 'Bu joyda parollar, kalitlar yoki shaxsiy sessiyalar saqlanadi — kirish taqiqlangan', resolved };
  }
  for (const dir of ctx.protectedDirs || []) {
    if (dir && isInside(resolved, dir, platform) && mode !== 'list') return { ok: false, reason: 'ToshkentGPT ilovasining oʻz sozlamalari — oʻzgartirib boʻlmaydi', resolved };
  }
  // v1.1.0: foydalanuvchi birinchi ishga tushirishda tanlagan papkalar (ro'yxat bo'lsa — faqat shular).
  const roots = ctx.allowedRoots;
  if (Array.isArray(roots) && !inWorkspace) {
    const okRoot = roots.some((r) => r && isInside(resolved, r, platform));
    const listingHome = mode === 'list' && norm(resolved, platform).toLowerCase() === norm(home, platform).toLowerCase();
    if (!okRoot && !listingHome) return { ok: false, reason: 'Bu papkaga ruxsat berilmagan. Ruxsat berish: ilova menyusi → Koʻrinish → «Ruxsatlar va lokal AI» (Ctrl+,)', resolved, notAllowed: true };
  }
  if (mode === 'write') {
    for (const re of SYSTEM_WRITE) {
      if (re.test(n) && !inHome) return { ok: false, reason: 'Tizim papkasiga yozish taqiqlangan', resolved };
    }
    if (!inHome) return { ok: false, reason: 'Faqat uy papkangiz ichiga yozish mumkin', resolved };
  }
  const persistence = mode === 'write' && PERSISTENCE.some((re) => re.test(n));
  return { ok: true, resolved, inHome, inWorkspace, persistence };
}

const EXECUTABLE_EXT = /\.(?:exe|msi|msix|appx|bat|cmd|com|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|scr|pif|lnk|reg|jar|sh|command|app|pkg|dmg|run|appimage|deb|rpm|desktop|py)$/i;

module.exports = {
  checkCommand,
  classifyPath,
  expandHome,
  isInside,
  norm,
  segments,
  words,
  EXECUTABLE_EXT,
  _internal: { isRecursiveDeleteOfCritical, BLOCK_RULES, WARN_RULES },
};
