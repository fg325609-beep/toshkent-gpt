'use client';

// ============================================================
// YANGI SAHIFA DIZAYN TIZIMI (v2.5.0)
//
// Ilgari har bir ichki sahifa (Sozlamalar, Tariflar, Yordam...) o'zining
// sarlavhasi, foni va tugmalarini qo'lda chizardi — bir-biridan farq
// qilar va eski ko'rinishda qolgan edi. Endi hammasi shu bitta to'plamdan
// foydalanadi: shisha (glass) sarlavha + harakatlanuvchi logotip, aurora
// fon, guruhlangan ro'yxatlar, rangli ikonka "chip"lari, gradient
// tugmalar va bloklarning ketma-ket paydo bo'lishi.
// Uslublar: src/app/globals.css → "YANGI SAHIFA DIZAYN TIZIMI".
// ============================================================
import { Children } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronRight, Loader2, ExternalLink } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import TypeText from '@/components/fx/TypeText';
import Constellation from '@/components/fx/Constellation';
import { RevealBox, useReveal } from '@/components/fx/reveal';
import { Icon3D } from '@/components/fx/effects';

const MAX_W = {
  sm: 'max-w-xl',
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-6xl',
};

export function BackButton({ href = '/' }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        if (typeof window !== 'undefined' && window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
          router.back();
        } else {
          router.push(href);
        }
      }}
      aria-label="Orqaga"
      className="tg-iconbtn flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]"
    >
      <ArrowLeft size={17} />
    </button>
  );
}

/**
 * Har bir ichki sahifaning umumiy qobig'i.
 * title — sarlavha; subtitle — kichik izoh; back — "orqaga" manzili;
 * actions — o'ng tomondagi tugmalar; width — sm|md|lg|xl; hero — sarlavha osti bloki.
 */
export function PageShell({ title, subtitle, back = '/', actions, width = 'md', hero, stars = false, children }) {
  const maxW = MAX_W[width] || MAX_W.md;
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-[var(--tg-bg)] text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="tg-aurora" />
        {stars ? <Constellation density={0.8} /> : <div className="tg-page-dots" />}
        <div className="tg-vignette" />
      </div>

      <header className="tg-glass sticky top-0 z-30 border-b border-[var(--tg-border)]">
        <div className={`mx-auto flex h-[60px] items-center gap-3 px-4 sm:px-6 ${maxW}`}>
          <BackButton href={back} />
          <Link href="/" aria-label="ToshkentGPT — bosh sahifa" className="flex-shrink-0">
            <BrandMark size={30} variant="orbit" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold leading-tight">{title}</h1>
            {subtitle && <p className="truncate text-[11.5px] leading-tight text-[var(--tg-text-3)]">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </header>

      <main className={`relative z-10 mx-auto px-4 pb-20 pt-6 sm:px-6 sm:pt-8 ${maxW}`}>
        <div className="space-y-6">
          {/* Hero o'zining kirish animatsiyasi bilan darhol chiziladi (3D ikonka, yozuv). */}
          {hero}
          {/* v2.8.0: qolgan har bir blok ekranga kirganda ochiladi (AOS uslubida) —
              telefonda pastdagi bloklar ham aylantirilganda chiroyli paydo bo'ladi. */}
          {Children.toArray(children)
            .filter(Boolean)
            .map((child, i) => (
              <RevealBox key={child?.key ?? i} reveal="fade-up" delay={hero ? 140 + Math.min(i, 4) * 80 : Math.min(i, 5) * 80}>
                {child}
              </RevealBox>
            ))}
        </div>
      </main>
    </div>
  );
}

/**
 * Sahifa boshidagi katta ikonka + sarlavha + izoh.
 * v2.8.0: icon3d="nom" — 3D ikonka (public/3d/nom.webp) kattalashib chiqadi va
 * suzib turadi; sarlavha harfma-harf yoziladi (typed=false bo'lsa — oddiy).
 */
const TONE_GLOW = { gold: 'gold', teal: 'teal', violet: 'violet', sky: 'teal', lime: 'teal', rose: 'violet', orange: 'gold', red: 'gold', slate: 'teal' };

export function PageHero({ icon: Icon, icon3d, tone = 'gold', title, text, children, center = false, typed = true }) {
  return (
    <section className={`flex flex-col gap-4 pt-1 ${center ? 'items-center text-center' : 'sm:flex-row sm:items-center'}`}>
      {icon3d ? (
        <span className="tg-zoom flex-shrink-0" style={{ '--d': '60ms' }}>
          <Icon3D name={icon3d} size={76} float glow={TONE_GLOW[tone] || 'gold'} priority />
        </span>
      ) : (
        Icon && (
          <span className={`tg-hero-icon tg-chip tg-chip-${tone} h-14 w-14 rounded-2xl`}>
            <Icon size={26} />
          </span>
        )
      )}
      <div className="min-w-0 flex-1">
        <h2 className="text-[23px] font-extrabold leading-tight tracking-tight sm:text-[28px]" style={{ fontFamily: 'var(--font-display)' }}>
          {typed && typeof title === 'string' ? (
            <TypeText segments={[{ text: title, className: 'tg-gradient-text' }]} delay={140} speed={Math.max(18, Math.min(38, Math.round(900 / Math.max(1, title.length))))} />
          ) : (
            <span className="tg-gradient-text">{title}</span>
          )}
        </h2>
        {text && (
          <p className="tg-in mt-1.5 max-w-xl text-[14px] leading-relaxed text-[var(--tg-text-3)]" style={{ '--d': '320ms' }}>
            {text}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}

/** Guruh sarlavhasi + ichida qatorlar (Row) yoki istalgan kontent. */
export function Section({ title, hint, action, children, plain = false }) {
  return (
    <section>
      {(title || action) && (
        <div className="mb-2 flex items-end justify-between gap-3 px-1">
          <div>
            {title && <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--tg-text-4)]">{title}</h3>}
            {hint && <p className="mt-0.5 text-[12px] text-[var(--tg-text-3)]">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {plain ? children : <div className="tg-group">{children}</div>}
    </section>
  );
}

export function IconChip({ icon: Icon, tone = 'gold', size = 34, iconSize }) {
  return (
    <span className={`tg-chip tg-chip-${tone}`} style={{ width: size, height: size }}>
      <Icon size={iconSize || Math.round(size * 0.5)} />
    </span>
  );
}

/**
 * Guruh ichidagi bitta qator: ikonka, nom, izoh va o'ng tomon (strelka,
 * kalit, belgi...). href bo'lsa havola, onClick bo'lsa tugma.
 */
export function Row({ icon, tone = 'slate', label, hint, href, external, onClick, right, danger, disabled, as }) {
  const className = `tg-row flex w-full items-center gap-3 px-4 py-3 text-left ${disabled ? 'pointer-events-none opacity-50' : ''}`;
  const body = (
    <>
      {icon && <IconChip icon={icon} tone={danger ? 'red' : tone} size={34} />}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[14.5px] font-medium ${danger ? 'text-[#F87171]' : 'text-[var(--tg-text-1)]'}`}>{label}</span>
        {hint && <span className="mt-0.5 block text-[12px] leading-snug text-[var(--tg-text-3)]">{hint}</span>}
      </span>
      {right !== undefined ? (
        right
      ) : external ? (
        <ExternalLink size={15} className="flex-shrink-0 text-[var(--tg-text-4)]" />
      ) : href || onClick ? (
        <ChevronRight size={16} className="flex-shrink-0 text-[var(--tg-text-4)]" />
      ) : null}
    </>
  );
  if (href) {
    return external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {body}
      </a>
    ) : (
      <Link href={href} className={className}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={className}>
        {body}
      </button>
    );
  }
  const Tag = as || 'div';
  return <Tag className={className}>{body}</Tag>;
}

/** Faqat ko'rinish: holatni qator (Row onClick) boshqaradi. */
export function Toggle({ on, busy }) {
  if (busy) return <Loader2 size={16} className="flex-shrink-0 animate-spin text-[var(--tg-text-4)]" />;
  return <span className="tg-toggle" data-on={on ? 'true' : 'false'} role="switch" aria-checked={Boolean(on)} />;
}

export function Segmented({ options, value, onChange, ariaLabel }) {
  return (
    <div className="tg-seg" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * reveal="fade-up | zoom-in | rise | flip-up …" — ekranga kirganda paydo bo'ladi
 * (revealDelay — ms). Server sahifalaridan ham shunchaki prop sifatida beriladi.
 */
export function Card({ children, className = '', interactive = false, accent = false, as: Tag = 'div', reveal, revealDelay = 0, style, ...rest }) {
  const [ref, shown] = useReveal(Boolean(reveal));
  return (
    <Tag
      ref={reveal ? ref : undefined}
      data-reveal={reveal || undefined}
      data-shown={reveal && shown ? '' : undefined}
      className={`tg-panel ${interactive ? 'tg-panel-interactive' : ''} ${accent ? 'tg-panel-accent' : ''} ${className}`}
      style={reveal ? { ...style, '--rd': `${revealDelay}ms` } : style}
      {...rest}
    >
      {children}
    </Tag>
  );
}

const BTN_SIZE = {
  sm: 'h-9 px-3.5 text-[13px]',
  md: 'h-11 px-5 text-[14px]',
  lg: 'h-12 px-6 text-[15px]',
};

export function Button({ variant = 'primary', size = 'md', loading = false, icon: Icon, href, full = false, className = '', children, ...props }) {
  const cls = `tg-btn tg-btn-${variant} ${BTN_SIZE[size] || BTN_SIZE.md} ${full ? 'w-full' : ''} ${className}`;
  const inner = (
    <>
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon ? <Icon size={16} /> : null}
      <span className="relative">{children}</span>
    </>
  );
  if (href) {
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} disabled={loading || props.disabled} {...props}>
      {inner}
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block px-0.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--tg-text-4)]">{label}</span>}
      {children}
      {hint && <span className="mt-1.5 block px-0.5 text-[12px] text-[var(--tg-text-3)]">{hint}</span>}
    </label>
  );
}

export function Callout({ icon: Icon, tone = 'teal', title, children }) {
  return (
    <div className="tg-panel flex gap-3 p-4">
      {Icon && <IconChip icon={Icon} tone={tone} size={32} />}
      <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
        {title && <p className="mb-0.5 font-semibold text-[var(--tg-text-1)]">{title}</p>}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, icon3d, title, text, action }) {
  return (
    <div className="tg-panel flex flex-col items-center px-6 py-12 text-center">
      {icon3d ? (
        <span className="tg-zoom mb-3">
          <Icon3D name={icon3d} size={72} float priority />
        </span>
      ) : Icon && (
        <span className="tg-hero-icon tg-chip tg-chip-gold mb-4 h-14 w-14 rounded-2xl">
          <Icon size={24} />
        </span>
      )}
      <p className="text-[15px] font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageLoader({ label = 'Yuklanmoqda…' }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--tg-bg)]">
      <BrandMark size={56} variant="hero" thinking />
      <p className="tg-shimmer-text text-[13px] text-[var(--tg-text-3)]">{label}</p>
    </div>
  );
}

export function InlineLoader({ label = 'Yuklanmoqda…' }) {
  return (
    <div className="tg-panel flex items-center gap-3 px-4 py-4 text-[13.5px] text-[var(--tg-text-3)]">
      <BrandMark size={26} variant="ring" thinking />
      <span className="tg-shimmer-text">{label}</span>
    </div>
  );
}

const BADGE = {
  gold: 'bg-[rgba(228,169,59,0.14)] text-[var(--tg-gold)] ring-[rgba(228,169,59,0.3)]',
  teal: 'bg-[rgba(47,158,150,0.14)] text-[var(--tg-teal)] ring-[rgba(47,158,150,0.3)]',
  red: 'bg-[rgba(248,113,113,0.12)] text-[#F87171] ring-[rgba(248,113,113,0.3)]',
  slate: 'bg-[var(--tg-hover-strong)] text-[var(--tg-text-2)] ring-[var(--tg-border)]',
};

export function Badge({ tone = 'gold', children }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[tone] || BADGE.gold}`}>
      {children}
    </span>
  );
}

/** Uzun hujjatlar (siyosat, shartlar) uchun o'qishga qulay blok. */
export function Doc({ children }) {
  return <article className="tg-panel tg-doc px-5 py-6 sm:px-8 sm:py-8">{children}</article>;
}
