import { latestDesktopRelease, downloadUrl, DESKTOP_FILES } from '@/lib/desktop';

// v3.0.0: kompyuter ilovasi o'zini yangilash uchun shu yerdan oxirgi versiyani so'raydi.
// Sahifa har so'rovda, GitHub javobi esa 10 daqiqa keshlanadi (lib/desktop.js).
export const revalidate = 0;

export async function GET() {
  const rel = await latestDesktopRelease();
  const downloads = Object.fromEntries(Object.keys(DESKTOP_FILES).map((k) => [k, rel?.files?.[k]?.url || downloadUrl(k)]));
  return Response.json(
    { status: rel.status, version: rel.version || null, publishedAt: rel.publishedAt || null, page: '/yuklab-olish', downloads },
    { headers: { 'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600' } }
  );
}
