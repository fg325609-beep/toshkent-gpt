'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Bell, BellRing } from 'lucide-react';
import { PageShell, PageHero, EmptyState, InlineLoader, Card } from '@/components/ui/kit';

// ============================================================
// "Bildirishnomalar" — admin yuborgan e'lonlarning tarixi. Push-xabar OS
// darajasida tez yo'qolib ketishi mumkin — bu yerda hammasi doimiy saqlanadi.
// ============================================================
function relativeTime(iso) {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'hozirgina';
  if (diff < 3600) return `${Math.floor(diff / 60)} daqiqa oldin`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} soat oldin`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} kun oldin`;
  return d.toLocaleDateString('uz-UZ');
}

export default function BildirishnomalarPage() {
  const { status } = useSession();
  const router = useRouter();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastSeen, setLastSeen] = useState(null);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    try {
      setLastSeen(localStorage.getItem('tg-last-seen-notification'));
    } catch {}
    fetch('/api/notifications')
      .then((r) => r.json())
      .then((data) => {
        const list = data?.notifications || [];
        setNotifications(list);
        // "Yangi" belgisi uchun — oxirgi ko'rilgan bildirishnomani eslab qolamiz.
        if (list[0]?.createdAt) localStorage.setItem('tg-last-seen-notification', list[0].createdAt);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [status]);

  if (status !== 'authenticated') return null;

  const lastSeenTime = lastSeen ? new Date(lastSeen).getTime() : 0;

  return (
    <PageShell title="Bildirishnomalar" subtitle="Eʼlonlar va yangiliklar tarixi" back="/sozlamalar">
      <PageHero icon={BellRing} icon3d="bildirishnoma" tone="orange" title="Bildirishnomalar" text="ToshkentGPT jamoasidan kelgan barcha eʼlonlar shu yerda saqlanadi." />

      {loading && <InlineLoader />}

      {!loading && notifications.length === 0 && (
        <EmptyState icon={Bell} icon3d="bildirishnoma" title="Hozircha bildirishnoma yoʻq" text="Yangi imkoniyatlar va muhim eʼlonlar chiqqanda shu yerda koʻrasiz." />
      )}

      {!loading && notifications.length > 0 && (
        <div className="space-y-3">
          {notifications.map((n, i) => {
            const isNew = new Date(n.createdAt).getTime() > lastSeenTime;
            return (
              <Card key={`${n.createdAt}-${i}`} interactive className="flex gap-3.5 p-4" reveal="rise" revealDelay={Math.min(i, 6) * 60}>
                <span className={`tg-chip ${i === 0 ? 'tg-chip-gold' : 'tg-chip-slate'} h-10 w-10 rounded-xl`}>
                  <Bell size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[14.5px] font-semibold leading-snug">{n.title}</p>
                    {isNew && <span className="mt-1 h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-[var(--tg-gold)]" />}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">{n.message}</p>
                  <p className="mt-2 text-[11.5px] text-[var(--tg-text-4)]">{relativeTime(n.createdAt)}</p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
