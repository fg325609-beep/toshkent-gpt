import CodeSection from '@/components/code/CodeSection';
import { latestDesktopRelease, downloadUrl, DESKTOP_FILES } from '@/lib/desktop';

// Kod bo'limi (Pro, Max, Ultra). Batafsil: components/code/CodeSection.jsx
export const dynamic = 'force-dynamic';

export default async function CodePage() {
  const release = await latestDesktopRelease();
  const urls = Object.fromEntries(Object.keys(DESKTOP_FILES).map((k) => [k, release?.files?.[k]?.url || downloadUrl(k)]));
  return <CodeSection release={release} urls={urls} />;
}
