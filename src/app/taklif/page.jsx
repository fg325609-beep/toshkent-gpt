'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Copy, Check, Send, Gift, Users, Share2, UserPlus, Sparkles } from 'lucide-react';
import { PageShell, Card, Button, InlineLoader, EmptyState } from '@/components/ui/kit';

// ============================================================
// "Do'stlarni taklif qilish" — shaxsiy taklif havolasi, ulashish
// tugmalari va taklif qilingan do'stlar soni (v2.5.0 — yangi dizayn).
// ============================================================
const STEPS = [
  { icon: Share2, title: 'Havolani ulashing', text: 'Telegram yoki istalgan joyga yuboring' },
  { icon: UserPlus, title: 'Doʻstingiz kiradi', text: 'Google orqali roʻyxatdan oʻtadi' },
  { icon: Sparkles, title: 'Ikkalangizga Pro', text: '2 kunlik Pro tarif — bepul' },
];

export default function TaklifPage() {
  const { status } = useSession();
  const router = useRouter();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/referral')
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [status]);

  async function copyLink() {
    if (!data?.link) return;
    try {
      await navigator.clipboard.writeText(data.link);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = data.link;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const shareText = 'ToshkentGPT — koʻcha tilida gaplashadigan AI yordamchi. Mening havolam orqali kirsang, ikkalamiz ham bonus olamiz! 🎁';

  function shareToTelegram() {
    if (!data?.link) return;
    window.open(`https://t.me/share/url?url=${encodeURIComponent(data.link)}&text=${encodeURIComponent(shareText)}`, '_blank');
  }

  function shareNative() {
    if (!data?.link) return;
    if (navigator.share) navigator.share({ title: 'ToshkentGPT', text: shareText, url: data.link }).catch(() => {});
    else copyLink();
  }

  if (status !== 'authenticated') return null;

  return (
    <PageShell title="Doʻstlarni taklif qilish" subtitle="Ulashing va bonus oling" back="/sozlamalar" width="sm">
      {loading && <InlineLoader />}

      {!loading && !data?.link && (
        <EmptyState icon={Gift} title="Havolani yuklab boʻlmadi" text="Birozdan keyin qayta urinib koʻring." />
      )}

      {!loading && data?.link && (
        <>
          <Card accent className="relative overflow-hidden px-6 py-8 text-center">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[rgba(228,169,59,0.18)] blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 -left-8 h-40 w-40 rounded-full bg-[rgba(47,158,150,0.18)] blur-3xl" />
            <span className="tg-hero-icon tg-chip tg-chip-gold mx-auto mb-4 h-16 w-16 rounded-2xl">
              <Gift size={28} />
            </span>
            <h2 className="text-[22px] font-bold leading-tight">
              <span className="tg-gradient-text">Ikkalangiz ham bonus olasiz!</span>
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-[14px] leading-relaxed text-[var(--tg-text-3)]">
              Havolangiz orqali doʻstingiz roʻyxatdan oʻtsa, ikkalangiz ham <b className="text-[var(--tg-text-1)]">2 kunlik Pro tarif</b> (kuniga 60
              xabar) sovgʻa olasiz.
            </p>
          </Card>

          <div className="grid grid-cols-3 gap-2">
            {STEPS.map((s, i) => (
              <Card key={s.title} className="flex flex-col items-center px-2 py-4 text-center">
                <span className="tg-chip tg-chip-teal mb-2 h-9 w-9">
                  <s.icon size={17} />
                </span>
                <p className="text-[12.5px] font-semibold leading-tight">
                  {i + 1}. {s.title}
                </p>
                <p className="mt-1 text-[11px] leading-snug text-[var(--tg-text-3)]">{s.text}</p>
              </Card>
            ))}
          </div>

          <Card className="space-y-3 p-4">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--tg-text-4)]">Sizning shaxsiy havolangiz</p>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--tg-border)] bg-[var(--tg-hover)] p-1.5 pl-3">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-[var(--tg-text-2)]">{data.link}</span>
              <button onClick={copyLink} className="tg-btn tg-btn-secondary h-9 px-3 text-[12.5px]">
                {copied ? <Check size={14} className="text-[var(--tg-teal)]" /> : <Copy size={14} />}
                <span>{copied ? 'Nusxalandi' : 'Nusxalash'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button icon={Send} onClick={shareToTelegram}>
                Telegram
              </Button>
              <Button variant="secondary" icon={Share2} onClick={shareNative}>
                Boshqa joyga
              </Button>
            </div>
          </Card>

          <Card className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <span className="tg-chip tg-chip-violet h-10 w-10 rounded-xl">
                <Users size={18} />
              </span>
              <div>
                <p className="text-[14px] font-semibold">Taklif qilingan doʻstlar</p>
                <p className="text-[12px] text-[var(--tg-text-3)]">Har biri uchun bonus</p>
              </div>
            </div>
            <span className="tg-gradient-text text-[30px] font-extrabold">{data.count ?? 0}</span>
          </Card>
        </>
      )}
    </PageShell>
  );
}
