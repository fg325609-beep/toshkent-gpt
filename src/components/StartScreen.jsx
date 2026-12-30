'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ArrowRight, CodeXml } from 'lucide-react';
import { COMMANDS } from '@/lib/commands';
import BrandMark from './BrandMark';
import TypeText from './fx/TypeText';
import { Icon3D, useTilt } from './fx/effects';

// Tez boshlash uchun tayyor savollar — bosilganda DARHOL yuboriladi
// (buyruq tugmalaridan farqi shu: ularda foydalanuvchi mavzuni oʻzi yozadi).
const QUICK_ASKS = [
  'Nimalarni qila olasan?',
  'Bugun qanday ish rejalashtiray?',
  'Menga biznes g\'oya ber',
  'Ingliz tilini o\'rganishga yordam ber',
];

// Katta sarlavhaning ko'rinishi admin panelidan (/api/hero) boshqariladi.
const FONTS = {
  display: 'var(--font-display)',
  sans: 'var(--font-geist-sans)',
  mono: 'var(--font-geist-mono)',
};

// v2.8.0: katta sarlavha endi — salomlashuv ("Xayrli kun, Farhod!"), admin
// sarlavhasi uning ostida turadi (videodagi namunadek). O'lcham sozlamasi
// shu ikkinchi qatorga qo'llanadi.
const SIZES = {
  sm: 'text-[16px] sm:text-[18px]',
  md: 'text-[18px] sm:text-[21px]',
  lg: 'text-[21px] sm:text-[25px]',
};

// Har bir buyruq kartasi uchun 3D ikonka (public/3d).
const CARD_ICON = { rasm: 'rasm', qidir: 'qidir', kod: 'kod', prezentatsiya: 'prezentatsiya', ovoz: 'ovoz' };

// Rang va shriftni CSS uslubiga aylantiradi. Gradient tanlangan bo'lsa
// matnning o'zi gradient bilan bo'yaladi, aks holda oddiy bitta rang.
export function heroTitleStyle(hero) {
  const base = { fontFamily: FONTS[hero?.font] || FONTS.display };
  if (hero?.colorMode === 'solid') {
    return { ...base, color: hero.color || '#E4A93B' };
  }
  // Standart krem rang (#F3EEE2) yorug' fonda ko'rinmas edi — standart
  // qiymat bo'lsa mavzuga mos CSS o'zgaruvchisini ishlatamiz.
  const from = hero?.gradientFrom && hero.gradientFrom.toLowerCase() !== '#f3eee2' ? hero.gradientFrom : 'var(--tg-logo-grad-start)';
  return {
    ...base,
    backgroundImage: `linear-gradient(90deg, ${from}, ${hero?.gradientTo || '#E4A93B'})`,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    color: 'transparent',
  };
}

function timeGreeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech';
}

/** Tezkor boshlash kartasi: sarlavha, izoh, burchakda 3D ikonka; kursorga qarab egiladi. */
function QuickCard({ index, title, hint, icon, glow = 'gold', onClick, href, accent = false }) {
  const tiltRef = useTilt(8);
  const cls = `tg-glass-card tg-tilt tg-in-3d tg-start-card group relative flex h-[148px] w-[148px] flex-shrink-0 snap-start flex-col overflow-hidden p-3.5 text-left sm:h-[156px] sm:w-auto ${
    accent ? 'border-[color-mix(in_srgb,var(--tg-neon)_35%,transparent)]' : ''
  }`;
  const body = (
    <>
      <span className="relative z-10 block text-[13.5px] font-bold leading-tight text-[var(--tg-text-1)]">
        {title}
        {href && <ArrowUpRight size={13} className="ml-0.5 inline text-[var(--tg-neon)]" />}
      </span>
      <span className="relative z-10 mt-1 line-clamp-2 pr-2 text-[11px] leading-snug text-[var(--tg-text-3)]">{hint}</span>
      <span className="pointer-events-none absolute -bottom-1 -right-1 transition-transform duration-500 group-hover:-translate-y-1 group-hover:scale-110">
        <Icon3D name={icon} size={68} glow={glow} priority />
      </span>
    </>
  );
  const style = { '--d': `${380 + index * 85}ms` };
  if (href) {
    return (
      <Link ref={tiltRef} href={href} className={cls} style={style}>
        {body}
      </Link>
    );
  }
  return (
    <button ref={tiltRef} type="button" onClick={onClick} className={cls} style={style}>
      {body}
    </button>
  );
}

// ============================================================
// Suhbat hali boshlanmagandagi ekran (v2.8.0 — namuna videoga qarab):
//
//   1) harakatlanuvchi logotip (neon halqa) — kattalashib paydo bo'ladi
//   2) "Xayrli kun, Farhod!" — harfma-harf yoziladi, ism oltin rangda
//   3) admin sarlavhasi + izoh
//   4) YOZISH QATORI (children)
//   5) "Tezkor boshlash" — 3D ikonkali kartalar 3D bo'lib turib keladi
//   6) tayyor savollar
// ============================================================
export default function StartScreen({ hero, firstName, onCommandPick, onSuggestionClick, paused = false, codeLocked = false, onCodeLocked, children }) {
  const title = hero?.text || 'Xoʻsh, nimadan boshlaymiz?';
  const subtitle = hero?.subtitle;
  // Salomlashuv kun vaqtiga bog'liq — server va brauzer soati farq qilmasligi
  // uchun faqat brauzerda (mount'dan keyin) hisoblanadi.
  const [greeting, setGreeting] = useState('');
  useEffect(() => {
    setGreeting(timeGreeting());
  }, []);

  const name = (firstName || '').trim().split(/\s+/)[0];
  const segments = greeting ? (name ? [{ text: `${greeting}, ` }, { text: `${name}!`, className: 'tg-grad-gold' }] : [{ text: `${greeting}!` }]) : null;

  return (
    <main className={`tg-start relative z-10 flex-1 overflow-y-auto px-4 py-6 tg-scroll sm:px-6 ${paused ? 'tg-anim-paused' : ''}`}>
      <div className="tg-aurora" />
      <div className="tg-vignette" />
      <div className="relative mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center py-2">
        <div className="tg-zoom tg-start-logo mb-4">
          <BrandMark size={84} variant="hero" />
        </div>

        <h2
          className="min-h-[1.2em] text-center text-[30px] font-extrabold leading-[1.15] tracking-tight text-[var(--tg-text-1)] sm:text-[40px]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {segments && <TypeText key={greeting + name} segments={segments} delay={250} speed={40} />}
        </h2>

        <p
          className={`tg-in mt-2 max-w-xl text-center font-semibold leading-snug ${SIZES[hero?.size] || SIZES.md}`}
          style={{ ...heroTitleStyle(hero), '--d': '600ms' }}
        >
          {title}
        </p>
        {subtitle && (
          <p className="tg-in mt-1.5 max-w-md text-center text-[13.5px] leading-relaxed text-[var(--tg-text-3)]" style={{ '--d': '720ms' }}>
            {subtitle}
          </p>
        )}

        {/* Yozish qatori — aynan shu yerda, o'rtada turadi. */}
        <div className="tg-in mt-6 w-full max-w-2xl" style={{ '--d': '260ms' }}>
          {children}
        </div>

        {/* Kod bo'limi haqida — Chat'dan farqini ko'rsatadigan havola */}
        <Link
          href="/code"
          onClick={(e) => {
            if (!codeLocked || !onCodeLocked) return;
            e.preventDefault();
            onCodeLocked();
          }}
          className="tg-code-hint tg-in mt-5" style={{ '--d': '420ms' }} data-testid="code-hint">
          <span className="tg-mode-ico tg-mode-ico-code">
            <CodeXml size={14} strokeWidth={2.4} />
          </span>
          <span className="min-w-0 truncate">
            <b className="text-[var(--tg-text-1)]">Code:</b> yozasiz, ishni kompyuteringiz bajaradi
          </span>
          <ArrowRight size={14} className="flex-shrink-0 text-[var(--tg-neon)]" />
        </Link>

        {/* Tezkor boshlash — 3D ikonkali kartalar */}
        <div className="mt-5 w-full">
          <p className="tg-in mb-2.5 px-1 text-[12px] font-semibold text-[var(--tg-text-3)]" style={{ '--d': '360ms' }}>
            Tezkor boshlash
          </p>
          <div className="tg-hscroll -mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-3 pt-1 [perspective:1000px] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-6">
            {COMMANDS.map((cmd, i) => (
              <QuickCard
                key={cmd.id}
                index={i}
                title={cmd.label}
                hint={cmd.hint}
                icon={CARD_ICON[cmd.id] || 'yulduz'}
                glow={i % 2 ? 'teal' : 'gold'}
                onClick={() => onCommandPick?.(cmd.prefix)}
              />
            ))}
            <QuickCard index={COMMANDS.length} title="Podkast → klip" hint="Hook, subtitr, 9:16 — tayyor" icon="klip" glow="teal" href="/klip" accent />
          </div>
        </div>

        {/* Tayyor savollar — bosilsa darhol yuboriladi. */}
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {QUICK_ASKS.map((q, i) => (
            <button
              key={q}
              type="button"
              onClick={() => onSuggestionClick(q)}
              className="tg-in rounded-full border border-[var(--tg-glass-brd)] bg-[var(--tg-glass)] px-3.5 py-1.5 text-xs text-[var(--tg-text-2)] backdrop-blur transition hover:border-[color-mix(in_srgb,var(--tg-neon)_45%,transparent)] hover:text-[var(--tg-text-1)] hover:shadow-[0_0_18px_-6px_var(--tg-neon)]"
              style={{ '--d': `${900 + i * 60}ms` }}
            >
              {q}
            </button>
          ))}
        </div>

        <p className="tg-in mt-5 text-center text-[11px] text-[var(--tg-text-4)]" style={{ '--d': '1150ms' }}>
          Rasm, video, audio, PDF, Word, Excel — hammasini tashlang · ToshkentGPT xato qilishi mumkin
        </p>
      </div>
    </main>
  );
}
