'use client';

import { useEffect, useRef, useState } from 'react';

// ============================================================
// v2.8.0: "AOS" uslubidagi scroll animatsiyalari — kutubxonasiz.
//
// Element ekranga kirganda React o'zi data-shown qo'yadi va CSS (globals.css,
// [data-reveal]) bir martalik animatsiyani o'ynatadi:
//   fade-up | rise | fade-down | fade-left | fade-right | zoom-in | zoom-out | flip-up | blur
//
// AOS'dan farqi:
//  - holat React ichida (DOM'ni tashqaridan o'zgartirmaydi) — gidratsiya
//    ogohlantirishlari yo'q, qayta chizilganda klasslar "o'chib" ketmaydi;
//  - bitta umumiy IntersectionObserver (yuzlab element bo'lsa ham yengil);
//  - ichki scroll konteynerlarda ham ishlaydi;
//  - "kamroq harakat" sozlamasida CSS animatsiyani butunlay o'chiradi;
//  - JavaScript ishlamasa — layout.jsx'dagi zaxira kontentni 4 s da ochadi.
// ============================================================

let sharedIO = null;
const callbacks = new WeakMap();

function observer() {
  if (sharedIO) return sharedIO;
  sharedIO = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const cb = callbacks.get(e.target);
        callbacks.delete(e.target);
        sharedIO.unobserve(e.target);
        if (cb) cb();
      }
    },
    { rootMargin: '0px 0px -7% 0px', threshold: 0.06 }
  );
  return sharedIO;
}

/** [ref, shown] — ref'ni elementga bering; ekranga kirganda shown = true bo'ladi. */
export function useReveal(enabled = true) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      const t = setTimeout(() => setShown(true), 0);
      return () => clearTimeout(t);
    }
    const io = observer();
    callbacks.set(el, () => setShown(true));
    io.observe(el);
    return () => {
      callbacks.delete(el);
      io.unobserve(el);
    };
  }, [enabled]);
  return [ref, shown];
}

/** Props: reveal (animatsiya turi), delay (ms) — qolgani oddiy element kabi. */
export function RevealBox({ as: Tag = 'div', reveal = 'fade-up', delay = 0, style, children, ...rest }) {
  const [ref, shown] = useReveal();
  return (
    <Tag ref={ref} data-reveal={reveal} data-shown={shown ? '' : undefined} style={{ ...style, '--rd': `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

/** Root layout'da bitta: JS ishga tushganini bildiradi (zaxira taymeri uchun). */
export function RevealReady() {
  useEffect(() => {
    window.__tgReveal = true;
  }, []);
  return null;
}
