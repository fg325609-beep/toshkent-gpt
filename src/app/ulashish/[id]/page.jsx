import { notFound } from 'next/navigation';
import { getRedis } from '@/app/api/_lib/redis';
import SharedChat from './SharedChat';

// ============================================================
// /ulashish/<id> — ulashilgan suhbatning OMMAVIY, faqat o'qish uchun sahifasi
// (v2.5.0). Kirish shart emas. Havolani Telegram/Instagram'ga tashlasangiz,
// sarlavha va javobdan parcha chiroyli "preview" bo'lib chiqadi.
// ============================================================
export const dynamic = 'force-dynamic';

async function loadShare(id) {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(id || ''))) return null;
  const redis = getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get(`tg:share:${id}`);
    if (!raw) return null;
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

function plain(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|[\]()!-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function generateMetadata({ params }) {
  const { id } = await params;
  const data = await loadShare(id);
  if (!data) {
    return { title: 'Suhbat topilmadi', robots: { index: false } };
  }
  const answer = data.messages?.find((m) => m.role === 'assistant' && m.id !== 'welcome')?.content;
  const description = plain(answer).slice(0, 180) || "ToshkentGPT bilan suhbat — o'zbek tilida AI yordamchi.";
  // Ildiz layout sarlavha shabloni (" · ToshkentGPT") o'zi qo'shadi.
  const title = `${data.title || 'Suhbat'} — ToshkentGPT`;
  return {
    title: data.title || 'Suhbat',
    description,
    openGraph: { title, description, type: 'article', siteName: 'ToshkentGPT', locale: 'uz_UZ' },
    twitter: { card: 'summary_large_image', title, description },
    robots: { index: false, follow: true },
  };
}

export default async function SharedChatPage({ params }) {
  const { id } = await params;
  const data = await loadShare(id);
  if (!data) notFound();
  return <SharedChat data={data} />;
}
