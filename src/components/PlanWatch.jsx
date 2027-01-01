'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { Clock } from 'lucide-react';
import { PLANS } from '@/app/plans';
import { loadPlan, onPlan } from '@/lib/plan-info';
import { uzClock, uzDay } from '@/lib/plan-date';

// ============================================================
// v3.6.0: 1 oylik tarif tugashi bilan (sahifa ochiq turgan bo'lsa ham, o'sha daqiqada)
// "Tarifingiz tugadi" oynasi chiqadi. Har bir tugagan muddat uchun bir marta.
// Tarifning o'zi serverda uziladi — bu yerda faqat xabari.
// ============================================================
const SEEN = 'tg-plan-ended-seen';
const MAX_TIMER = 24 * 60 * 60 * 1000;
const FRESH_DAYS = 30; // bundan oldin tugagani haqida endi gapirmaymiz
// Yordamchining yashirin oynasi, ilovani ulash va admin sahifalarida chiqmaydi; to'lov sahifasida esa o'zi yozilgan.
const QUIET = /^\/(?:desktop|admin|tariflar)(?:\/|$)/;

export default function PlanWatch() {
  const { status } = useSession();
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [ended, setEnded] = useState(null);
  const btn = useRef(null);
  const quiet = QUIET.test(pathname);

  useEffect(() => {
    if (status !== 'authenticated' || quiet) return;
    let timer = null;
    let asked = Date.now();
    const show = (p) => {
      clearTimeout(timer);
      if (p?.expired?.at) {
        const age = Date.now() - new Date(p.expired.at).getTime();
        let seen = null;
        try {
          seen = localStorage.getItem(SEEN);
        } catch {}
        if (age < FRESH_DAYS * 24 * 60 * 60 * 1000 && seen !== p.expired.at) setEnded({ ...p.expired, limit: p.limit });
      } else {
        setEnded(null); // uzaytirildi
        if (p?.expiresAt) {
          const left = new Date(p.expiresAt).getTime() - Date.now() + 1500;
          timer = setTimeout(() => loadPlan({ maxAge: 0 }), Math.min(Math.max(left, 5000), MAX_TIMER));
        }
      }
    };
    const off = onPlan(show);
    loadPlan().then((p) => p?.id && show(p));
    // Ilova kunlab ochiq turadi: qaytib kelganda holat yangilanadi.
    const back = () => {
      if (document.visibilityState !== 'visible' || Date.now() - asked < 10 * 60 * 1000) return;
      asked = Date.now();
      loadPlan({ maxAge: 0 });
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      off();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [status, quiet]);

  const close = () => {
    try {
      localStorage.setItem(SEEN, ended.at);
    } catch {}
    setEnded(null);
  };

  useEffect(() => {
    if (!ended) return;
    btn.current?.focus();
    const esc = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });

  if (!ended || quiet || status !== 'authenticated') return null;
  const go = (href) => {
    close();
    router.push(href);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="plan-ended-title" data-testid="plan-ended">
      <div className="tg-fade-in absolute inset-0 bg-[var(--tg-overlay)] backdrop-blur-[2px]" onClick={close} />
      <div className="tg-pop-in relative flex w-full flex-col items-center rounded-t-3xl border border-[var(--tg-border)] bg-[var(--tg-bg)] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-[var(--tg-shadow-lg)] sm:max-w-md sm:rounded-3xl">
        <span className="tg-hero-icon tg-chip tg-chip-gold mb-4 h-14 w-14 rounded-2xl">
          <Clock size={26} />
        </span>
        <h2 id="plan-ended-title" className="text-[17px] font-semibold">
          {ended.name} tarifingiz tugadi
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">
          Muddati <b className="text-[var(--tg-text-1)]">{uzDay(ended.at)}</b> kuni soat {uzClock(ended.at)} da tugadi. Hisobingiz bepul Lite tarifiga oʻtdi: kuniga{' '}
          {ended.limit || PLANS.lite.dailyLimit} ta xabar. Suhbatlaringiz va fayllaringiz joyida.
        </p>
        <button ref={btn} type="button" onClick={() => go(`/tariflar?plan=${ended.id}`)} className="tg-btn tg-btn-primary mt-5 h-11 w-full text-[14px]">
          <span className="relative">{ended.name} tarifini 1 oyga uzaytirish</span>
        </button>
        <button type="button" onClick={() => go('/tariflar')} className="tg-btn tg-btn-ghost mt-2 h-10 w-full text-[13px]">
          <span>Boshqa tarifni tanlash</span>
        </button>
        <button type="button" onClick={close} className="mt-3 text-[12.5px] text-[var(--tg-text-3)] underline-offset-4 hover:underline">
          Hozircha Lite tarifida qolaman
        </button>
      </div>
    </div>
  );
}
