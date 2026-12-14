'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Copy, Check, Send, Gift, Share2, UserPlus, Sparkles as SparkIcon } from 'lucide-react';
import { PageShell, InlineLoader, EmptyState } from '@/components/ui/kit';
import TypeText from '@/components/fx/TypeText';
import { Icon3D, OrbitStreak, Sparkles, CountUp } from '@/components/fx/effects';

// ============================================================
// "Do'stlarni taklif qilish" (v2.8.0 — namuna videoga qarab):
// harfma-harf yoziladigan sarlavha, kattalashib chiqadigan 3D sovg'a,
// atrofida uchqunlar va aylanuvchi oltin kometa; ostida shaxsiy havola.
//
// Qanday ishlaydi: har bir foydalanuvchining doimiy kodi bor
// (https://toshkentgpt.uz/?ref=KOD). Do'st shu havola orqali kirib
// ro'yxatdan o'tsa — ikkalasiga ham 2 kunlik Pro tarif beriladi
// (har bir hisob faqat bir marta, o'zini o'zi taklif qilib bo'lmaydi).
// ============================================================
const STEPS = [
  { icon: Share2, title: 'Havolani ulashing', text: 'Telegram yoki istalgan joyga yuboring' },
  { icon: UserPlus, title: 'Doʻstingiz kiradi', text: 'Google yoki email bilan roʻyxatdan oʻtadi' },
  { icon: SparkIcon, title: 'Ikkalangizga Pro', text: '2 kunlik Pro tarif — bepul' },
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

      {!loading && !data?.link && <EmptyState icon={Gift} icon3d="sovga" title="Havolani yuklab boʻlmadi" text="Birozdan keyin qayta urinib koʻring." />}

      {!loading && data?.link && (
        <>
          {/* Sarlavha + 3D sovg'a */}
          <section className="relative flex flex-col items-center pt-2 text-center">
            <h2 className="text-[27px] font-extrabold leading-tight tracking-tight sm:text-[34px]" style={{ fontFamily: 'var(--font-display)' }}>
              <TypeText segments={[{ text: 'Ikkalangiz ham ' }, { text: 'bonus olasiz!', className: 'tg-grad-gold' }]} delay={150} speed={42} />
            </h2>
            <p className="tg-in mt-2 max-w-sm text-[14px] leading-relaxed text-[var(--tg-text-3)]" style={{ '--d': '700ms' }}>
              Havolangiz orqali doʻstingiz roʻyxatdan oʻtsa, ikkalangiz ham <b className="text-[var(--tg-text-1)]">2 kunlik Pro tarif</b> (kuniga 60 xabar)
              sovgʻa olasiz.
            </p>

            <div className="relative mt-2 h-[250px] w-full max-w-[380px] sm:h-[280px]">
              <OrbitStreak className="h-full w-full" color="gold" rx={46} ry={13} tilt={-10} duration={4.8} showTrack={false}>
                <div className="flex h-[250px] items-center justify-center sm:h-[280px]">
                  <div className="tg-zoom relative" style={{ '--d': '250ms' }}>
                    <span aria-hidden="true" className="absolute inset-[-25%] rounded-full bg-[radial-gradient(circle,rgba(246,200,96,0.38),rgba(69,225,208,0.12)_55%,transparent_72%)] blur-xl" />
                    <Icon3D name="sovga" size={176} float glow={false} alt="Sovgʻa" priority />
                  </div>
                </div>
              </OrbitStreak>
              <Sparkles count={22} seed={7} className="inset-x-[6%] inset-y-[4%]" />
            </div>
          </section>

          {/* Shaxsiy havola */}
          <div className="tg-glass-card tg-in space-y-3 p-4" style={{ '--d': '850ms' }}>
            <div className="flex items-center justify-between gap-3 px-0.5">
              <p className="text-[12px] font-semibold text-[var(--tg-text-3)]">Sizning shaxsiy havolangiz</p>
              <p className="flex items-center gap-1.5 text-[12px] text-[var(--tg-text-3)]" title="Taklif qilingan doʻstlar">
                Taklif qilinganlar
                <CountUp value={data.count ?? 0} className="tg-grad-gold text-[20px] font-extrabold leading-none" />
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-[var(--tg-glass-brd)] bg-[var(--tg-hover)] p-1.5 pl-3">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-[var(--tg-text-2)]" data-testid="ref-link">
                {data.link}
              </span>
              <button onClick={copyLink} className="tg-btn tg-btn-primary h-9 px-3.5 text-[12.5px]">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span className="relative">{copied ? 'Nusxalandi' : 'Nusxalash'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={shareToTelegram} className="tg-btn tg-btn-primary h-11 text-[13.5px]">
                <Send size={15} />
                <span className="relative">Telegram</span>
              </button>
              <button type="button" onClick={shareNative} className="tg-btn tg-btn-secondary h-11 text-[13.5px]">
                <Share2 size={15} />
                <span>Boshqa joyga</span>
              </button>
            </div>
          </div>

          {/* Qanday ishlaydi */}
          <div className="tg-in grid grid-cols-3 gap-2" style={{ '--d': '1000ms' }}>
            {STEPS.map((s, i) => (
              <div key={s.title} className="tg-glass-card flex flex-col items-center px-2 py-4 text-center">
                <span className="tg-chip tg-chip-teal mb-2 h-9 w-9">
                  <s.icon size={17} />
                </span>
                <p className="text-[12.5px] font-semibold leading-tight">
                  {i + 1}. {s.title}
                </p>
                <p className="mt-1 text-[11px] leading-snug text-[var(--tg-text-3)]">{s.text}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}
