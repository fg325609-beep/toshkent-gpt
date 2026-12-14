'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { buildSandboxDoc, makeToken, SANDBOX } from '@/lib/code-runtime';
import { CODE_ASPECTS, CODE_FPS } from '@/lib/code-studio';

// ============================================================
// v2.9.0: Code — jonli ko'rinish. AI yozgan kod izolyatsiya qilingan iframe
// ichida, foydalanuvchining o'z videokartasi bilan ishlaydi.
//  - video: iframe aynan render o'lchamida (masalan 1080×1920) ochiladi va
//    ekranga sig'adigan qilib kichraytiriladi — ko'rganingiz = video kadri.
//    Davomiylik tugagach, 1.2 s kutib boshidan qayta o'ynaydi.
//  - app: iframe butun maydonni egallaydi (sichqoncha/barmoq bilan o'ynash).
// onEvent(msg) — runtime xabarlari: ready, error, console.
// ============================================================
const StagePreview = forwardRef(function StagePreview({ html, kind = 'video', aspect = '9:16', duration = 8, runKey = 0, onEvent, autoReplay = true }, ref) {
  const boxRef = useRef(null);
  const frameRef = useRef(null);
  const barRef = useRef(null);
  const tokenRef = useRef('');
  const readyAtRef = useRef(0);
  const onEventRef = useRef(onEvent);
  const [scale, setScale] = useState(0);
  const [cycle, setCycle] = useState(0);
  const a = CODE_ASPECTS[aspect] || CODE_ASPECTS['9:16'];
  const isApp = kind === 'app';

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useImperativeHandle(ref, () => ({
    fullscreen() {
      const el = boxRef.current;
      if (!el) return;
      if (document.fullscreenElement) document.exitFullscreen?.();
      else el.requestFullscreen?.().catch(() => {});
    },
  }));

  // O'lchamga moslash (video): iframe'ni maydonga sig'adigan qilib kichraytiramiz.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || isApp) return undefined;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setScale(Math.min(r.width / a.width, r.height / a.height));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [a.width, a.height, isApp]);

  // Runtime xabarlari (faqat shu iframe'dan va shu tokendan).
  useEffect(() => {
    function onMsg(ev) {
      if (!frameRef.current || ev.source !== frameRef.current.contentWindow) return;
      const d = ev.data;
      if (!d || d.__tg !== tokenRef.current) return;
      if (d.type === 'ready') readyAtRef.current = performance.now();
      onEventRef.current?.(d);
    }
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // Kodni yuklash (html, qayta ishga tushirish yoki yangi aylanish o'zgarsa).
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !html) return;
    const token = makeToken();
    tokenRef.current = token;
    readyAtRef.current = 0;
    if (barRef.current) barRef.current.style.transform = 'scaleX(0)';
    frame.srcdoc = buildSandboxDoc(html, { mode: isApp ? 'app' : 'preview', token, width: a.width, height: a.height, fps: CODE_FPS, duration, seed: 1337 });
  }, [html, runKey, cycle, isApp, a.width, a.height, duration]);

  // Vaqt chizig'i va avtomatik qayta o'ynash (video).
  useEffect(() => {
    if (isApp || !html) return undefined;
    let raf = 0;
    const tick = () => {
      const at = readyAtRef.current;
      if (at) {
        const sec = (performance.now() - at) / 1000;
        if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, sec / duration)})`;
        if (autoReplay && sec > duration + 1.2 && !document.hidden) {
          readyAtRef.current = 0;
          setCycle((c) => c + 1);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isApp, html, duration, autoReplay]);

  if (isApp) {
    return (
      <div ref={boxRef} className="tg-stage-app relative h-full w-full overflow-hidden rounded-[18px] bg-black">
        <iframe ref={frameRef} title="Natija" sandbox={SANDBOX} allow="fullscreen" className="absolute inset-0 h-full w-full border-0 bg-black" />
      </div>
    );
  }

  return (
    <div ref={boxRef} className="tg-stage-box relative flex h-full w-full items-center justify-center overflow-hidden">
      <div
        className="tg-stage-frame relative overflow-hidden bg-black"
        style={{ width: Math.round(a.width * scale), height: Math.round(a.height * scale), opacity: scale ? 1 : 0 }}
      >
        <iframe
          ref={frameRef}
          title="Natija"
          sandbox={SANDBOX}
          className="absolute left-0 top-0 origin-top-left border-0 bg-black"
          style={{ width: a.width, height: a.height, transform: `scale(${scale || 0.001})` }}
        />
        <span aria-hidden="true" className="tg-stage-bar absolute inset-x-0 bottom-0 h-[3px]">
          <span ref={barRef} className="block h-full w-full origin-left" />
        </span>
      </div>
    </div>
  );
});

export default StagePreview;
