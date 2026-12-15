import DownloadPage from '@/components/download/DownloadPage';
import { latestDesktopRelease, downloadUrl, DESKTOP_FILES } from '@/lib/desktop';

// ============================================================
// v3.0.0: /yuklab-olish — ToshkentGPT kompyuter ilovasining rasmiy
// yuklab olish sahifasi (Windows, macOS, Linux) + telefon uchun yo'riqnoma.
// Versiya va fayl hajmi GitHub Releases'dan (GitHub javobi 10 daqiqa keshlanadi).
// ============================================================

export const revalidate = 0;

export const metadata = {
  title: 'Yuklab olish — ToshkentGPT kompyuter ilovasi',
  description:
    'ToshkentGPT’ni Windows, macOS va Linux’ga oʻrnating: AI kompyuteringizda dastur oʻrnatadi, fayllarni tartiblaydi, sozlamalarni oʻzgartiradi va agentlar yaratadi — har bir amal sizning ruxsatingiz bilan.',
  alternates: { canonical: 'https://toshkentgpt.uz/yuklab-olish' },
};

export default async function Page() {
  const release = await latestDesktopRelease();
  const urls = Object.fromEntries(Object.keys(DESKTOP_FILES).map((k) => [k, release?.files?.[k]?.url || downloadUrl(k)]));
  return <DownloadPage release={release} urls={urls} />;
}
