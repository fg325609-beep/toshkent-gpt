'use client';

import { useEffect, useRef } from 'react';

// ============================================================
// v2.8.0: "Yulduzlar turkumi" foni — nuqtalar sekin suzadi, bir-biriga yaqinlari
// nurli chiziq bilan bog'lanadi, kursor yaqinidagilar biroz tortiladi.
//
// Tejamkor: nuqtalar soni ekran maydoniga qarab (eng ko'pi 90), DPR ≤ 1.5,
// ekrandan chiqsa yoki boshqa tabga o'tilsa — to'xtaydi. Mavzu (dark/light)
// almashsa ranglar o'zi yangilanadi. prefers-reduced-motion — bitta statik kadr.
// ============================================================
const PALETTE = {
  dark: { line: [69, 225, 208], dot: [140, 240, 228], gold: [246, 200, 96], lineAlpha: 0.32, dotAlpha: 0.85 },
  light: { line: [18, 140, 130], dot: [18, 140, 130], gold: [201, 138, 31], lineAlpha: 0.22, dotAlpha: 0.6 },
};

export default function Constellation({ className = '', density = 1, interactive = true, maxPoints = 90 }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    let w = 0;
    let h = 0;
    let pts = [];
    let raf = 0;
    let inView = true;
    let tabVisible = !document.hidden;
    const mouse = { x: -1e4, y: -1e4 };

    function seed() {
      const area = w * h;
      const n = Math.round(Math.min(maxPoints, Math.max(16, area / 15000)) * density);
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.24,
        vy: (Math.random() - 0.5) * 0.24,
        r: Math.random() * 1.3 + 0.7,
        gold: Math.random() < 0.12,
        ph: Math.random() * Math.PI * 2,
      }));
    }

    function resize() {
      const r = canvas.getBoundingClientRect();
      const nw = Math.max(1, Math.round(r.width));
      const nh = Math.max(1, Math.round(r.height));
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (reduce) draw(0);
    }

    function draw(t) {
      const pal = PALETTE[theme];
      ctx.clearRect(0, 0, w, h);
      const link = Math.min(160, Math.max(90, w / 8));
      const link2 = link * link;

      if (!reduce) {
        for (const p of pts) {
          if (interactive) {
            const dx = mouse.x - p.x;
            const dy = mouse.y - p.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < 140 * 140 && d2 > 1) {
              const f = 0.012 * (1 - Math.sqrt(d2) / 140);
              p.vx += dx * f * 0.05;
              p.vy += dy * f * 0.05;
            }
          }
          p.vx *= 0.985;
          p.vy *= 0.985;
          // minimal tezlik — nuqtalar to'xtab qolmasin
          const sp = Math.hypot(p.vx, p.vy);
          if (sp < 0.06) {
            p.vx += (Math.random() - 0.5) * 0.04;
            p.vy += (Math.random() - 0.5) * 0.04;
          }
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -20) p.x = w + 20;
          else if (p.x > w + 20) p.x = -20;
          if (p.y < -20) p.y = h + 20;
          else if (p.y > h + 20) p.y = -20;
        }
      }

      ctx.lineWidth = 1;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < link2) {
            const k = 1 - Math.sqrt(d2) / link;
            const c = a.gold && b.gold ? pal.gold : pal.line;
            ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(k * pal.lineAlpha).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      for (const p of pts) {
        const c = p.gold ? pal.gold : pal.dot;
        const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + p.ph);
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.14 * tw).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${(pal.dotAlpha * tw).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop(t) {
      raf = 0;
      if (!inView || !tabVisible) return;
      draw(t);
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (reduce || raf || !inView || !tabVisible) return;
      raf = requestAnimationFrame(loop);
    }

    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      start();
    });
    io.observe(canvas);
    const mo = new MutationObserver(() => {
      theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      if (reduce) draw(0);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    function onVis() {
      tabVisible = !document.hidden;
      start();
    }
    function onMove(e) {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    }
    function onLeave() {
      mouse.x = -1e4;
      mouse.y = -1e4;
    }
    document.addEventListener('visibilitychange', onVis);
    if (interactive) {
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerleave', onLeave);
    }

    resize();
    if (reduce) draw(0);
    else start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, [density, interactive, maxPoints]);

  return <canvas ref={ref} aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />;
}
