'use client';

import Link from 'next/link';
import TypeText from '@/components/fx/TypeText';
import { Icon3D } from '@/components/fx/effects';

// ============================================================
// Kutilmagan xato ekrani — oq sahifa o'rniga brend uslubida, tushunarli
// matn va "qayta urinish" tugmasi. Xato tafsiloti faqat konsolda.
// ============================================================
export default function GlobalError({ error, reset }) {
  if (typeof console !== 'undefined') console.error('Sahifa xatosi:', error);
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[var(--tg-bg)] px-6 text-center text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="tg-aurora" />
        <div className="tg-vignette" />
      </div>
      <div className="relative z-10 flex flex-col items-center">
        <span className="tg-zoom">
          <Icon3D name="robot" size={112} float glow="gold" priority />
        </span>
        <h1 className="mt-5 text-xl font-extrabold" style={{ fontFamily: 'var(--font-display)' }}>
          <TypeText text="Nimadir xato ketdi, jigar" delay={300} speed={34} />
        </h1>
        <p className="tg-in mt-2 max-w-sm text-sm text-[var(--tg-text-3)]" style={{ '--d': '700ms' }}>
          Sahifani qayta yuklab koʻring. Takrorlansa — Sozlamalar → «Taklif va shikoyat» orqali xabar bering.
        </p>
        <div className="tg-in mt-6 flex gap-2" style={{ '--d': '850ms' }}>
          <button type="button" onClick={() => reset()} className="tg-cta h-11 px-6 text-sm">
            <span className="tg-cta-shine" />
            <span className="relative">Qayta urinish</span>
          </button>
          <Link href="/" className="flex h-11 items-center rounded-full border border-[var(--tg-glass-brd)] px-5 text-sm font-medium text-[var(--tg-text-2)] transition hover:bg-[var(--tg-hover)]">
            Bosh sahifa
          </Link>
        </div>
      </div>
    </div>
  );
}
