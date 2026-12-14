'use client';

import { useEffect, useRef } from 'react';

// ============================================================
// v2.8.0: Nurli ovoz to'lqini (Ovoz studiyasi) — bir necha qatlamli sinus
// to'lqinlar, ranglari teal → binafsha. active=true (ovoz tayyorlanayotganda
// yoki ijro etilayotganda) — to'lqin balandroq va tezroq "gapiradi".
// Ekrandan chiqsa / boshqa tabga o'tilsa to'xtaydi; reduced-motion — statik.
// ============================================================
const LAYERS = [
  { amp: 1, freq: 1.6, speed: 1, width: 2.4, alpha: 1 },
  { amp: 0.72, freq: 2.3, speed: -1.35, width: 1.6, alpha: 0.75 },
  { amp: 0.48, freq: 3.1, speed: 1.8, width: 1.2, alpha: 0.55 },
  { amp: 0.3, freq: 4.2, speed: -2.4, width: 1, alpha: 0.4 },
];

export default function Waveform({ active = false, className = '', height = 120 }) {
  const ref = useRef(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let raf = 0;
    let inView = true;
    let tabVisible = !document.hidden;
    let level = 0.6; // joriy "ovoz balandligi" — active ga silliq yaqinlashadi
    let phase = 0;
    let last = 0;

    function resize() {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduce) draw();
    }

    function draw() {
      const light = document.documentElement.getAttribute('data-theme') === 'light';
      ctx.clearRect(0, 0, w, h);
      const mid = h / 2;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      const a0 = light ? 0.0 : 0.0;
      grad.addColorStop(0, `rgba(69,225,208,${a0})`);
      grad.addColorStop(0.12, light ? 'rgba(18,150,140,0.95)' : 'rgba(69,225,208,0.95)');
      grad.addColorStop(0.5, light ? 'rgba(47,130,200,0.95)' : 'rgba(110,170,255,0.95)');
      grad.addColorStop(0.85, light ? 'rgba(109,93,240,0.95)' : 'rgba(167,139,250,0.95)');
      grad.addColorStop(1, 'rgba(167,139,250,0)');
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = light ? 'rgba(18,150,140,0.35)' : 'rgba(69,225,208,0.6)';
      ctx.shadowBlur = light ? 6 : 14;

      for (const L of LAYERS) {
        ctx.beginPath();
        ctx.strokeStyle = grad;
        ctx.globalAlpha = L.alpha;
        ctx.lineWidth = L.width;
        const steps = Math.max(80, Math.round(w / 4));
        for (let i = 0; i <= steps; i++) {
          const x = (i / steps) * w;
          const u = i / steps;
          // qo'ng'iroqsimon "konvert": o'rtada baland, chetlarda nol
          const env = Math.pow(Math.sin(Math.PI * u), 2.2);
          const y =
            mid +
            Math.sin(u * Math.PI * 2 * L.freq + phase * L.speed) * Math.sin(u * Math.PI * 3.3 - phase * 0.6 * L.speed) * env * L.amp * level * (h * 0.46);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }

    function loop(t) {
      raf = 0;
      if (!inView || !tabVisible) return;
      const dt = last ? Math.min(64, t - last) : 16;
      last = t;
      const target = activeRef.current ? 1 : 0.62;
      level += (target - level) * 0.05;
      phase += (dt / 1000) * (activeRef.current ? 3.4 : 1.4);
      draw();
      raf = requestAnimationFrame(loop);
    }
    function start() {
      if (reduce || raf || !inView || !tabVisible) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      start();
    });
    io.observe(canvas);
    function onVis() {
      tabVisible = !document.hidden;
      start();
    }
    document.addEventListener('visibilitychange', onVis);
    resize();
    if (reduce) {
      level = 0.7;
      draw();
    } else start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={`block w-full ${className}`} style={{ height }} />;
}
