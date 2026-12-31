// ============================================================
// v3.0.0: ToshkentGPT kompyuter ilovasi — yuklab olish manzillari.
//
// O'rnatish fayllarini GitHub Actions har push'da avtomatik yig'adi va
// repo'ning "Releases" bo'limiga qo'yadi (.github/workflows/desktop.yml).
// Fayl nomlari doim bir xil — shuning uchun ".../releases/latest/download/<nom>"
// havolasi har doim eng yangi versiyani beradi.
// Boshqa joyda saqlamoqchi bo'lsangiz: NEXT_PUBLIC_DESKTOP_DOWNLOAD_BASE.
// ============================================================

export const DESKTOP_REPO = process.env.DESKTOP_RELEASES_REPO || 'fg325609-beep/toshkent-gpt';

export const DESKTOP_FILES = {
  windows: { file: 'ToshkentGPT-Setup.exe', os: 'windows', label: 'Windows', detail: 'Windows 10 va 11, 64-bit' },
  macArm: { file: 'ToshkentGPT-mac-arm64.dmg', os: 'mac', label: 'macOS — Apple M1–M4', detail: '2020-yildan keyingi Mac’lar' },
  macIntel: { file: 'ToshkentGPT-mac-x64.dmg', os: 'mac', label: 'macOS — Intel', detail: 'Eski Mac’lar (Intel protsessor)' },
  linuxDeb: { file: 'ToshkentGPT-linux-x64.deb', os: 'linux', label: 'Linux — .deb', detail: 'Ubuntu, Debian, Mint' },
  linuxAppImage: { file: 'ToshkentGPT-linux-x64.AppImage', os: 'linux', label: 'Linux — AppImage', detail: 'Boshqa distributivlar' },
};

export function downloadBase() {
  const custom = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_BASE;
  return (custom || `https://github.com/${DESKTOP_REPO}/releases/latest/download`).replace(/\/+$/, '');
}

export function downloadUrl(key) {
  const f = DESKTOP_FILES[key];
  return f ? `${downloadBase()}/${f.file}` : null;
}

/**
 * Eng oxirgi reliz (GitHub API, 10 daqiqa kesh). Faqat serverda.
 * status: 'ok' — topildi; 'none' — reliz hali yo'q (GitHub 404);
 * 'unknown' — GitHub javob bermadi (limit va h.k.) — bunda ham havolalar ishlayveradi.
 */
export async function latestDesktopRelease() {
  try {
    const api = (process.env.DESKTOP_RELEASES_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
    const res = await fetch(`${api}/repos/${DESKTOP_REPO}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'toshkentgpt-site' },
      next: { revalidate: 600 },
    });
    if (res.status === 404) return { status: 'none' };
    if (!res.ok) return { status: 'unknown' };
    const j = await res.json();
    const version = String(j?.tag_name || '')
      .replace(/^desktop-v/i, '')
      .replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+/.test(version)) return { status: 'unknown' };
    const assets = {};
    for (const a of j.assets || []) assets[a.name] = { size: a.size, url: a.browser_download_url };
    const files = {};
    for (const [key, f] of Object.entries(DESKTOP_FILES)) {
      if (assets[f.file]) files[key] = { url: process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_BASE ? downloadUrl(key) : assets[f.file].url, sizeMB: Math.round(assets[f.file].size / 1048576) };
    }
    // v3.4.0: oxirgi relizda biror tizimning fayli bo'lmasa (masalan, GitHub'da Mac serveri yetishmay qolgan) —
    // o'sha tizim uchun undan oldingi relizdagi fayl beriladi, havola "topilmadi" bo'lib qolmaydi.
    if (Object.keys(DESKTOP_FILES).some((k) => !files[k]) && !process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_BASE) {
      const older = await fetch(`${api}/repos/${DESKTOP_REPO}/releases?per_page=10`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'toshkentgpt-site' }, next: { revalidate: 600 } })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
      for (const rel of Array.isArray(older) ? older : []) {
        if (rel.draft || rel.prerelease || !/^desktop-v/i.test(rel.tag_name || '')) continue;
        for (const [key, f] of Object.entries(DESKTOP_FILES)) {
          const a = files[key] ? null : (rel.assets || []).find((x) => x.name === f.file);
          if (a) files[key] = { url: a.browser_download_url, sizeMB: Math.round(a.size / 1048576) };
        }
      }
    }
    return { status: 'ok', version, publishedAt: j.published_at || null, files };
  } catch {
    return { status: 'unknown' };
  }
}
