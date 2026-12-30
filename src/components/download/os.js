// Kompyuter turini aniqlash va o'rnatish maslahatlari — /yuklab-olish sahifasi ham,
// Kod bo'limidagi "avval yuklab oling" oynasi ham shu yerdan oladi.

export function detectOS() {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  const p = navigator.userAgentData?.platform || navigator.platform || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(p) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Win/i.test(p) || /Windows/i.test(ua)) return 'windows';
  if (/Mac/i.test(p) || /Mac OS X/i.test(ua)) return 'mac';
  if (/Linux|X11|CrOS/i.test(`${p} ${ua}`)) return 'linux';
  return 'unknown';
}

export async function detectMacArch() {
  try {
    const v = await navigator.userAgentData?.getHighEntropyValues?.(['architecture']);
    if (v?.architecture) return v.architecture === 'arm' ? 'arm' : 'intel';
  } catch {}
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/Apple (M\d|GPU)/i.test(r)) return 'arm';
    if (/Intel|AMD|Radeon|NVIDIA/i.test(r)) return 'intel';
  } catch {}
  return 'arm';
}

/** OS → yuklab olinadigan asosiy fayl kaliti (telefonda — null). */
export function primaryFileKey(os, macArch = 'arm') {
  if (os === 'windows') return 'windows';
  if (os === 'mac') return macArch === 'intel' ? 'macIntel' : 'macArm';
  if (os === 'linux') return 'linuxDeb';
  return null;
}

export const INSTALL = {
  windows: [
    'Faylni yuklab oling va oching.',
    '«Windows kompyuteringizni himoya qildi» degan koʻk oyna chiqsa — «Batafsil» → «Baribir ishga tushirish» ni bosing. Bu ilova hali Microsoft sertifikati bilan imzolanmagani uchun chiqadi.',
    'Oʻrnatish tugagach, ToshkentGPT ish stoli va Start menyusida paydo boʻladi.',
  ],
  mac: [
    '.dmg faylni oching va ToshkentGPT belgisini Applications papkasiga torting.',
    'Birinchi ochishda «tekshirib boʻlmadi» desa: System Settings → Privacy & Security → pastdagi «Open Anyway» tugmasi.',
    'Keyingi safar odatdagidek ochiladi.',
  ],
  linux: [
    'Ubuntu/Debian: yuklangan papkada terminalni oching va «sudo apt install ./ToshkentGPT-linux-x64.deb» deb yozing.',
    'Boshqa tizimlar: AppImage faylga ishga tushirish huquqini bering (chmod +x) va oching. Ubuntu 24.04 da «libfuse2t64» paketi kerak boʻlishi mumkin.',
    'Ilova menyuda «ToshkentGPT» nomi bilan chiqadi.',
  ],
};

export const OPEN_HINT = { windows: INSTALL.windows[1], mac: `${INSTALL.mac[0]} ${INSTALL.mac[1]}`, linux: INSTALL.linux[0] };
export const FILE_OS = { windows: 'windows', macArm: 'mac', macIntel: 'mac', linuxDeb: 'linux', linuxAppImage: 'linux' };
export const FILE_NAME = { windows: 'ToshkentGPT-Setup.exe', macArm: 'ToshkentGPT-mac-arm64.dmg', macIntel: 'ToshkentGPT-mac-x64.dmg', linuxDeb: 'ToshkentGPT-linux-x64.deb', linuxAppImage: 'ToshkentGPT-linux-x64.AppImage' };
