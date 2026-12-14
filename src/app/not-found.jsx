import Link from 'next/link';
import Constellation from '@/components/fx/Constellation';
import TypeText from '@/components/fx/TypeText';
import { Icon3D, OrbitStreak } from '@/components/fx/effects';

export const metadata = { title: 'Sahifa topilmadi', robots: { index: false } };

// 404 — brend uslubida (v2.8.0: yulduzlar turkumi, suzuvchi 3D "fikr" pufagi, orbita).
export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[var(--tg-bg)] px-6 text-center text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="tg-aurora" />
        <Constellation density={0.8} />
        <div className="tg-vignette" />
      </div>
      <div className="relative z-10 flex flex-col items-center">
        <OrbitStreak className="tg-zoom h-[170px] w-[220px]" rx={47} ry={16} tilt={-12} duration={5}>
          <div className="flex h-[170px] items-center justify-center">
            <Icon3D name="fikr" size={118} float glow="teal" priority />
          </div>
        </OrbitStreak>
        <p className="tg-grad-gold tg-in mt-2 text-[72px] font-extrabold leading-none" style={{ fontFamily: 'var(--font-display)', '--d': '200ms' }}>
          404
        </p>
        <h1 className="mt-3 text-[20px] font-bold" style={{ fontFamily: 'var(--font-display)' }}>
          <TypeText text="Bunaqa sahifa yoʻq, jigar" delay={450} speed={34} />
        </h1>
        <p className="tg-in mt-1.5 max-w-xs text-sm text-[var(--tg-text-3)]" style={{ '--d': '900ms' }}>
          Havola eskirgan yoki notoʻgʻri yozilgan boʻlishi mumkin.
        </p>
        <Link href="/" className="tg-cta tg-in mt-7 h-12 px-7 text-[14.5px]" style={{ '--d': '1050ms' }}>
          <span className="tg-cta-shine" />
          <span className="relative">Suhbatga qaytish</span>
        </Link>
      </div>
    </div>
  );
}
