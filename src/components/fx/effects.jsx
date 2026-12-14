'use client';

// ============================================================
// v2.8.0 — HARAKAT EFFEKTLARI (videodagi namunaga qarab):
//   Sparkles     — atrofda miltillovchi uchqunlar (sovg'a, CTA tugma)
//   OrbitStreak  — obyekt atrofida aylanuvchi nur "kometa" (orqadan va
//                  oldidan o'tadi — 3D tuyg'usi)
//   NeonFrame    — yuguruvchi neon punktir chegara (fayl tashlash joyi)
//   Icon3D       — 3D ikonka: nur, suzish, kirish animatsiyasi
//   useTilt      — kursorga qarab 3D egilish + yaltirash (kartalar)
//   (scroll animatsiyalari — fx/reveal.jsx: useReveal, RevealBox)
//   CountUp      — raqamning 0 dan sanab chiqishi
// Hammasi prefers-reduced-motion'ni hurmat qiladi (globals.css).
// ============================================================
import { useEffect, useId, useRef, useState } from 'react';

// Deterministik "tasodif" — server va brauzerda bir xil (hydration xatosiz).
function rand(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Miltillovchi uchqunlar. area — joylashuv qutisi (inset, %). */
export function Sparkles({ count = 18, className = '', seed = 1, star = true, size = [3, 7] }) {
  const items = Array.from({ length: count }, (_, i) => {
    const r1 = rand(seed * 100 + i);
    const r2 = rand(seed * 200 + i * 3);
    const r3 = rand(seed * 300 + i * 7);
    const r4 = rand(seed * 400 + i * 11);
    return {
      left: `${(r1 * 100).toFixed(2)}%`,
      top: `${(r2 * 100).toFixed(2)}%`,
      sz: `${(size[0] + r3 * (size[1] - size[0])).toFixed(1)}px`,
      dur: `${(1.8 + r4 * 2.6).toFixed(2)}s`,
      del: `${(r3 * 3).toFixed(2)}s`,
      kind: star && i % 3 === 0 ? 'tg-spark tg-spark-star' : 'tg-spark',
    };
  });
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute ${className}`}>
      {items.map((s, i) => (
        <span key={i} className={s.kind} style={{ left: s.left, top: s.top, '--sz': s.sz, '--dur': s.dur, '--del': s.del }} />
      ))}
    </span>
  );
}

/**
 * Obyekt atrofidagi nurli orbita. children — markazdagi obyekt.
 * Orbitaning yuqori yarmi obyekt ORQASIDA, pastki yarmi OLDIDA chiziladi —
 * kometa obyektni aylanib o'tayotgandek ko'rinadi (videodagidek).
 * tilt — ellips burchagi; rx/ry — radiuslar (% kenglik/balandlikdan).
 */
const COMET_LAYERS = [
  { len: 26, cls: 'tg-orbit-tail' },
  { len: 11, cls: 'tg-orbit-mid' },
  { len: 3, cls: 'tg-orbit-head' },
];

export function OrbitStreak({ children, className = '', tilt = -14, rx = 48, ry = 18, duration = 5.5, color = 'neon', showTrack = true }) {
  const uid = useId().replace(/[:]/g, '');
  const clip = `tg-orbit-c-${uid}`;
  const comet = () =>
    COMET_LAYERS.map((l) => (
      <ellipse
        key={l.cls}
        className={`tg-orbit-comet ${l.cls}`}
        cx="50"
        cy="50"
        rx={rx}
        ry={ry}
        pathLength="100"
        vectorEffect="non-scaling-stroke"
        transform={`rotate(${tilt} 50 50)`}
        style={{ '--dur': `${duration}s`, '--o': l.len, strokeDasharray: `${l.len} ${100 - l.len}` }}
      />
    ));
  return (
    <div className={`relative ${className}`} data-orbit={color}>
      <svg aria-hidden="true" className="tg-orbit-svg z-0" viewBox="0 0 100 100" preserveAspectRatio="none">
        {showTrack && (
          <ellipse className="tg-orbit-track" cx="50" cy="50" rx={rx} ry={ry} vectorEffect="non-scaling-stroke" transform={`rotate(${tilt} 50 50)`} />
        )}
        <g className="tg-orbit-glow">{comet()}</g>
      </svg>
      <div className="relative z-10">{children}</div>
      <svg aria-hidden="true" className="tg-orbit-svg z-20" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <clipPath id={clip}>
            <rect x="-20" y="50" width="140" height="70" transform={`rotate(${tilt} 50 50)`} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`} className="tg-orbit-glow">
          {comet()}
        </g>
      </svg>
    </div>
  );
}

/** Yuguruvchi neon punktir chegara — o'lchami o'zi o'lchanadi. active — sudrab olib kelinganda. */
export function NeonFrame({ active = false, radius = 20, className = '' }) {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      className={`tg-neon-frame pointer-events-none absolute inset-0 h-full w-full overflow-visible ${className}`}
      data-active={active ? 'true' : 'false'}
    >
      {box.w > 0 && (
        <>
          <rect className="tg-neon-glow" x="1.5" y="1.5" width={Math.max(0, box.w - 3)} height={Math.max(0, box.h - 3)} rx={radius} ry={radius} />
          <rect className="tg-neon-rect" x="1.5" y="1.5" width={Math.max(0, box.w - 3)} height={Math.max(0, box.h - 3)} rx={radius} ry={radius} />
        </>
      )}
    </svg>
  );
}

/**
 * 3D ikonka (public/3d/*.webp — Microsoft Fluent Emoji 3D, MIT).
 * float — sekin suzish; glow — ostidagi rangli nur; enter — paydo bo'lish turi.
 */
export function Icon3D({ name, size = 56, alt = '', float = false, glow = 'gold', enter = '', delay = 0, priority = false, className = '' }) {
  return (
    <span
      className={`tg-icon3d relative inline-flex flex-shrink-0 items-center justify-center ${enter} ${className}`}
      style={{ width: size, height: size, '--d': `${delay}ms` }}
    >
      {glow && <span aria-hidden="true" className={`tg-icon3d-glow tg-icon3d-glow-${glow}`} />}
      <img
        src={`/3d/${name}.webp`}
        alt={alt}
        width={size}
        height={size}
        draggable={false}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={`relative h-full w-full select-none object-contain ${float ? 'tg-float' : ''}`}
        style={float ? { '--fd': `${(rand(size + name.length) * -4).toFixed(2)}s` } : undefined}
      />
    </span>
  );
}

/** Kursorga qarab 3D egilish (faqat sichqoncha bor qurilmalarda). */
export function useTilt(max = 9) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let raf = 0;
    function onMove(e) {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty('--ry', `${((px - 0.5) * 2 * max).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${((0.5 - py) * 2 * max).toFixed(2)}deg`);
        el.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
        el.style.setProperty('--go', '1');
      });
    }
    function onLeave() {
      cancelAnimationFrame(raf);
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--go', '0');
    }
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [max]);
  return ref;
}

/** Raqamni 0 dan sanab chiqaradi (ekranda ko'ringanda). */
export function CountUp({ value = 0, duration = 1100, className = '' }) {
  const [n, setN] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const target = Number(value) || 0;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || target === 0) {
      setN(target);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    function step(t) {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return (
    <span ref={ref} className={className}>
      {n.toLocaleString('ru-RU')}
    </span>
  );
}
