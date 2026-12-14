'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Sparkles, Heart, ShieldCheck, Users, MapPin } from 'lucide-react';
import { LinkedinGlyph, InstagramGlyph } from '@/components/icons/BrandIcons';
import { PageShell, PageHero, Card, IconChip } from '@/components/ui/kit';

// ============================================================
// "Biz haqimizda" (v2.5.0 — yangi dizayn).
// MATNNI TAHRIRLASH: pastdagi JIHATLAR ro'yxatini o'zgartiring.
// ============================================================
const JIHATLAR = [
  {
    icon: Sparkles,
    tone: 'gold',
    title: 'Koʻcha tilida',
    text: 'Rasmiy, quruq javoblar oʻrniga — xuddi jigaringiz bilan gaplashgandek, tabiiy oʻzbek tilida.',
  },
  {
    icon: Heart,
    tone: 'rose',
    title: 'Kichik jamoa, katta gʻayrat',
    text: 'Bitta dasturchi va yaxshi niyat bilan boshlangan loyiha — foydalanuvchilar fikri bilan har kuni yaxshilanadi.',
  },
  {
    icon: ShieldCheck,
    tone: 'teal',
    title: 'Maʼlumotlaringiz xavfsiz',
    text: 'Suhbatlaringiz faqat oʻzingizga tegishli — uchinchi shaxslarga sotilmaydi, reklama uchun ishlatilmaydi.',
  },
];

export default function BizHaqimizdaPage() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  if (status !== 'authenticated') return null;

  return (
    <PageShell title="Biz haqimizda" subtitle="ToshkentGPT jamoasi" back="/sozlamalar">
      <PageHero
        icon={Users} icon3d="biz"
        title="AI — har bir oʻzbek uchun"
        text="ToshkentGPT oʻzbek tilida, xususan koʻcha (jonli, kundalik) uslubda gaplasha oladigan sunʼiy intellekt yordamchisi sifatida yaratildi. Maqsadimiz — AI texnologiyasini yaqinroq, tushunarliroq va samimiyroq qilish."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {JIHATLAR.map(({ icon, tone, title, text }, i) => (
          <Card key={title} interactive className="p-5" reveal="zoom-in" revealDelay={i * 110}>
            <IconChip icon={icon} tone={tone} size={40} />
            <p className="mt-3 text-[15px] font-semibold">{title}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--tg-text-3)]">{text}</p>
          </Card>
        ))}
      </div>

      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <IconChip icon={MapPin} tone="violet" size={40} />
          <div>
            <p className="text-[15px] font-semibold">Toshkentda yaratilgan</p>
            <p className="text-[12.5px] text-[var(--tg-text-3)]">Muallif: Farhod Gʻofurov — biz bilan bogʻlaning</p>
          </div>
        </div>
        <div className="flex gap-2">
          <a
            href="https://linkedin.com/in/farhod-gofurov-frontend-aa45a63b7"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="LinkedIn"
            className="tg-iconbtn flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--tg-border)]"
          >
            <LinkedinGlyph />
          </a>
          <a
            href="https://instagram.com/code.farhod"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Instagram"
            className="tg-iconbtn flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--tg-border)]"
          >
            <InstagramGlyph />
          </a>
        </div>
      </Card>
    </PageShell>
  );
}
