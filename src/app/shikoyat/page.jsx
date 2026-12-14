'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Send, Check, MessageSquareHeart, Bug, Lightbulb, Heart } from 'lucide-react';
import { LinkedinGlyph, InstagramGlyph } from '@/components/icons/BrandIcons';
import { PageShell, PageHero, Card, Button, Segmented } from '@/components/ui/kit';

// ============================================================
// "Shikoyat va takliflar" — xabar bevosita ishlab chiquvchiga yetadi.
// v2.5.0: yangi dizayn + xabar turi (taklif / xatolik / minnatdorchilik).
// ============================================================
const KINDS = [
  { value: 'taklif', label: 'Taklif', icon: Lightbulb, prefix: '💡 Taklif' },
  { value: 'xato', label: 'Xatolik', icon: Bug, prefix: '🐞 Xatolik' },
  { value: 'rahmat', label: 'Rahmat', icon: Heart, prefix: '❤️ Minnatdorchilik' },
];

export default function ShikoyatPage() {
  const { status } = useSession();
  const router = useRouter();

  const [message, setMessage] = useState('');
  const [kind, setKind] = useState('taklif');
  const [feedbackStatus, setFeedbackStatus] = useState('idle'); // idle | sending | sent | error

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  async function submitFeedback(e) {
    e.preventDefault();
    const text = message.trim();
    if (!text || feedbackStatus === 'sending') return;

    setFeedbackStatus('sending');
    try {
      const prefix = KINDS.find((k) => k.value === kind)?.prefix;
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: prefix ? `${prefix}: ${text}` : text }),
      });
      if (!res.ok) throw new Error('Xato');
      setFeedbackStatus('sent');
      setMessage('');
    } catch {
      setFeedbackStatus('error');
    }
  }

  if (status !== 'authenticated') return null;

  return (
    <PageShell title="Shikoyat va takliflar" subtitle="Fikringiz bevosita jamoaga yetadi" back="/sozlamalar" width="sm">
      {feedbackStatus === 'sent' ? (
        <Card accent className="flex flex-col items-center px-6 py-12 text-center">
          <span className="tg-hero-icon tg-chip tg-chip-teal mb-4 h-16 w-16 rounded-2xl">
            <Check size={28} />
          </span>
          <p className="text-[19px] font-bold">
            <span className="tg-gradient-text">Rahmat!</span>
          </p>
          <p className="mt-1 text-[14px] text-[var(--tg-text-3)]">Xabaringiz yuborildi — har biri oʻqiladi.</p>
          <div className="mt-6 flex gap-2">
            <Button href="/">Suhbatga qaytish</Button>
            <Button variant="secondary" onClick={() => setFeedbackStatus('idle')}>
              Yana yozish
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <PageHero
            icon={MessageSquareHeart} icon3d="shikoyat"
            tone="rose"
            title="Sizni eshitamiz"
            text="Taklif, xatolik yoki shunchaki fikr — har bir xabar ToshkentGPT'ni yaxshilashga yordam beradi."
          />

          <Card className="p-5">
            <form onSubmit={submitFeedback} className="space-y-4">
              <Segmented ariaLabel="Xabar turi" options={KINDS.map(({ value, label }) => ({ value, label }))} value={kind} onChange={setKind} />
              <textarea
                autoFocus
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={7}
                maxLength={4000}
                placeholder={kind === 'xato' ? 'Nima boʻldi? Qaysi sahifada? Qanday takrorlash mumkin?' : 'Fikringizni shu yerga yozing…'}
                className="tg-input resize-none leading-relaxed"
              />
              <div className="flex items-center justify-between text-[11.5px] text-[var(--tg-text-4)]">
                <span>{message.length} / 4000</span>
              </div>
              <Button type="submit" icon={Send} loading={feedbackStatus === 'sending'} disabled={!message.trim()} full size="lg">
                {feedbackStatus === 'sending' ? 'Yuborilmoqda…' : 'Yuborish'}
              </Button>
              {feedbackStatus === 'error' && <p className="text-center text-[12.5px] text-[#F87171]">Xatolik yuz berdi, qayta urinib koʻring.</p>}
            </form>
          </Card>

          <Card className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-[14px] font-semibold">Ijtimoiy tarmoqlarda</p>
              <p className="text-[12px] text-[var(--tg-text-3)]">Yangiliklar va jamoa bilan aloqa</p>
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
        </>
      )}
    </PageShell>
  );
}
