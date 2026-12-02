'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { MessageCircle, ImageIcon, Mic, History, Globe, Cloud, AudioLines, Clapperboard, Share2, Code2 } from 'lucide-react';
import BrandMark, { BrandWordmark } from '@/components/BrandMark';
import { PageShell, Card, IconChip, Button } from '@/components/ui/kit';
import { APP_VERSION } from '@/lib/version';

// ============================================================
// "ToshkentGPT haqida" (v2.5.0 — yangi dizayn, imkoniyatlar yangilandi).
// ============================================================
const IMKONIYATLAR = [
  { icon: MessageCircle, tone: 'gold', title: 'Erkin suhbat', text: 'Har qanday savol, maslahat yoki gurung — koʻcha tilida, tabiiy javoblar.' },
  { icon: Globe, tone: 'sky', title: 'Internetdan qidiradi', text: 'Yangi maʼlumot kerak boʻlsa, oʻzi qidirib, manbalari bilan javob beradi.' },
  { icon: ImageIcon, tone: 'violet', title: 'Rasm, video va fayllar', text: 'Rasm, PDF, Word, Excel, hatto katta video — oʻqiydi va tushuntiradi.' },
  { icon: Code2, tone: 'teal', title: 'Kod bajaradi', text: 'Hisob-kitob va tahlilni oʻzi kod yozib, ishga tushirib aniq qiladi.' },
  { icon: AudioLines, tone: 'rose', title: 'Ovozli rejim', text: 'Gapiring — tinglaydi; matnni MP3 ovozga aylantiradi (/ovoz).' },
  { icon: Clapperboard, tone: 'orange', title: 'Podkast → klip', text: 'Uzun videodan subtitrli qisqa kliplarni oʻzi kesib beradi.' },
  { icon: Cloud, tone: 'lime', title: 'Hamma qurilmada', text: 'Tarix bulutda — telefon va kompyuterda bir xil. Javob fonda davom etadi.' },
  { icon: Share2, tone: 'slate', title: 'Ulashish', text: 'Istalgan suhbatni havola bilan doʻstlarga yuboring.' },
  { icon: History, tone: 'gold', title: 'Xotira', text: 'Ismingiz va qiziqishlaringizni eslab qoladi — siz xohlagancha.' },
];

export default function ToshkentGPTHaqidaPage() {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  if (status !== 'authenticated') return null;

  return (
    <PageShell title="ToshkentGPT haqida" subtitle={`Versiya ${APP_VERSION}`} back="/sozlamalar" width="lg">
      <section className="flex flex-col items-center pt-2 text-center">
        <BrandMark size={96} variant="hero" />
        <div className="mt-5 text-[30px] font-extrabold tracking-tight sm:text-[36px]">
          <BrandWordmark />
        </div>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[var(--tg-text-3)]">
          Sunʼiy intellekt asosida ishlaydigan, oʻzbek tilida erkin va samimiy suhbatlashadigan yordamchi. Savol bering, fayl tashlang yoki
          shunchaki gurunglashing — u har doim tayyor.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button href="/">Suhbatni boshlash</Button>
          <Button href="/tariflar" variant="secondary">
            Tariflar
          </Button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {IMKONIYATLAR.map(({ icon, tone, title, text }) => (
          <Card key={title} interactive className="flex gap-3.5 p-4">
            <IconChip icon={icon} tone={tone} size={40} />
            <div className="min-w-0">
              <p className="text-[14.5px] font-semibold">{title}</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">{text}</p>
            </div>
          </Card>
        ))}
      </div>

      <Card className="flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <IconChip icon={Mic} tone="teal" size={40} />
          <div>
            <p className="text-[14.5px] font-semibold">Telegram botda ham</p>
            <p className="text-[12.5px] text-[var(--tg-text-3)]">Sozlamalar → Telegram bilan bogʻlash</p>
          </div>
        </div>
        <Button href="/sozlamalar" variant="secondary" size="sm">
          Ulash
        </Button>
      </Card>
    </PageShell>
  );
}
