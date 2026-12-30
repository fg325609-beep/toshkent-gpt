'use client';

// ============================================================
// v3.1.0: Yuklab olish halqasi — foiz, hajm, tezlik va qolgan vaqt.
// Kompyuter ilovasidagi lokal AI o'rnatilishida HAQIQIY foizni ko'rsatadi.
// ============================================================

export function fmtGB(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024 ** 3) return `${Math.max(0, Math.round(b / 1024 ** 2))} MB`;
  return `${(b / 1024 ** 3).toFixed(1)} GB`;
}

export function fmtSpeed(bps) {
  const b = Number(bps) || 0;
  if (b <= 0) return '';
  if (b < 1024 ** 2) return `${Math.round(b / 1024)} KB/s`;
  return `${(b / 1024 ** 2).toFixed(1)} MB/s`;
}

export function fmtEta(sec) {
  const s = Math.round(Number(sec));
  if (!Number.isFinite(s) || s <= 0) return '';
  if (s < 60) return `~${s} soniya qoldi`;
  const m = Math.round(s / 60);
  if (m < 60) return `~${m} daqiqa qoldi`;
  const h = Math.floor(m / 60);
  return `~${h} soat ${m % 60} daqiqa qoldi`;
}

/**
 * @param {object} p
 * @param {number} p.percent — 0..100
 * @param {number} [p.size] — px
 * @param {boolean} [p.indeterminate] — foiz noma'lum (arxiv ochilyapti va h.k.)
 * @param {import('react').ReactNode} [p.children] — markazdagi matn (bo'lmasa — foiz)
 */
export default function ProgressRing({ percent = 0, size = 168, indeterminate = false, children }) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = 70;
  const c = 2 * Math.PI * r;
  return (
    <div className="tg-ring relative" style={{ width: size, height: size }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : Math.round(p)}>
      <svg viewBox="0 0 160 160" className={`h-full w-full -rotate-90 ${indeterminate ? 'tg-ring-spin' : ''}`} aria-hidden="true">
        <defs>
          <linearGradient id="tg-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--tg-gold)" />
            <stop offset="100%" stopColor="var(--tg-teal)" />
          </linearGradient>
        </defs>
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--tg-hover-strong)" strokeWidth="9" />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          stroke="url(#tg-ring-grad)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={indeterminate ? c * 0.72 : c * (1 - p / 100)}
          className="tg-ring-bar"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children ?? (
          <span className="text-[34px] font-extrabold leading-none tabular-nums tracking-tight" data-testid="ring-percent">
            {Math.floor(p)}
            <span className="text-[18px] font-bold text-[var(--tg-text-3)]">%</span>
          </span>
        )}
      </div>
    </div>
  );
}
