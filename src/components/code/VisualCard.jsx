'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CodeXml, Download, Loader2, Maximize2, MoreHorizontal, Play, RotateCcw, TriangleAlert, Undo2, X } from 'lucide-react';
import StagePreview from './StagePreview';
import RenderDialog from './RenderDialog';
import CodeView from './CodeView';
import { CODE_ASPECTS } from '@/lib/code-studio';

// ============================================================
// v3.2.0: suhbat ichidagi tayyor ish (video, 3D, o'yin). Kompyuterning o'z
// videokartasi jonlantiradi; kod ko'rsatilmaydi — xohlagan odam menyudan ochadi.
// Bir vaqtda faqat ekranda turgani ishlaydi (kompyuter qizib ketmasin).
// ============================================================

function save(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const slug = (s) => String(s || 'ish').toLowerCase().replace(/[ʻʼ'`’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'ish';

/** Yasalayotgan payt: taxminiy ulush — matn hajmi va o'tgan vaqtga qarab (100% ga o'zi yetmaydi). */
function Making({ it }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSec(Math.round((Date.now() - it.at) / 1000)), 1000);
    return () => clearInterval(t);
  }, [it.at]);
  const pct = Math.min(96, Math.round(Math.max((it.chars || 0) / 170, 100 * (1 - Math.exp(-sec / 38)) * 0.55)));
  return (
    <div className="tg-make tg-msg-in" data-testid="visual-making" aria-live="polite">
      <div className="tg-make-stage" aria-hidden="true">
        <span className="tg-make-grid" />
        <span className="tg-make-orb" />
        <span className="tg-make-orb tg-make-orb-2" />
      </div>
      <div className="flex items-center gap-3 px-4 py-3">
        <Loader2 size={16} className="flex-shrink-0 animate-spin text-[var(--tg-neon)]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{it.title}</p>
          <p className="truncate text-[12.5px] text-[var(--tg-text-3)]">{it.note || 'Yasalyapti…'}</p>
        </div>
        <span className="text-[12px] tabular-nums text-[var(--tg-text-3)]">{sec} s</span>
      </div>
      <div className="h-[3px] bg-[var(--tg-hover)]">
        <div className="tg-render-bar h-full" style={{ width: `${pct}%`, transition: 'width .8s ease' }} />
      </div>
    </div>
  );
}

export default function VisualCard({ it, v, active, onEvent, onSwap, onFix, busy }) {
  const ref = useRef(null);
  const stageRef = useRef(null);
  const menuRef = useRef(null);
  const [seen, setSeen] = useState(true);
  const [play, setPlay] = useState(active);
  const [runKey, setRunKey] = useState(0);
  const [render, setRender] = useState(false);
  const [menu, setMenu] = useState(false);
  const [code, setCode] = useState(false);
  const isApp = v?.kind === 'app';

  useEffect(() => {
    setPlay(active);
  }, [active]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [it.state]);

  useEffect(() => {
    if (!menu && !code) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !menuRef.current?.contains(e.target)) {
        setMenu(false);
        if (e.type === 'keydown') setCode(false);
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', close);
    };
  }, [menu, code]);

  if (it.state === 'making') return <Making it={it} />;
  if (it.state === 'error' || it.state === 'cancelled') {
    return (
      <p className="flex items-start gap-2 text-[13.5px] text-[var(--tg-text-3)]" data-testid="visual-failed">
        <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" /> <span>«{it.title}» yasalmadi: {it.note || 'toʻxtatildi'}</span>
      </p>
    );
  }
  if (it.state === 'old') return <p className="text-[12.5px] text-[var(--tg-text-4)]">«{v?.title || it.title}» — yangilangani pastda</p>;
  if (!v) return null;

  const a = CODE_ASPECTS[v.aspect] || CODE_ASPECTS['9:16'];
  // O'yin varaqlab o'tilsa ham o'chmaydi; video esa faqat ekranda turganda ishlaydi.
  const live = play && (seen || isApp);
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[var(--tg-text-2)] transition hover:bg-[var(--tg-hover)] hover:text-[var(--tg-text-1)]';

  return (
    <div ref={ref} className="tg-visual tg-msg-in" data-kind={v.kind} data-aspect={v.aspect} data-testid="visual-card" data-id={v.id}>
      <div className="tg-visual-stage" style={isApp ? undefined : { aspectRatio: `${a.width} / ${a.height}` }}>
        {live ? (
          <StagePreview ref={stageRef} html={v.html} kind={v.kind} aspect={v.aspect} duration={v.duration} runKey={runKey} onEvent={(m) => onEvent(v.id, m)} />
        ) : (
          <button type="button" onClick={() => setPlay(true)} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/85 transition hover:text-white" data-testid="visual-play">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-white/10 backdrop-blur">
              <Play size={22} fill="currentColor" className="ml-0.5" />
            </span>
            <span className="text-[13px]">{v.title}</span>
          </button>
        )}
        {it.state === 'fixing' && (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-black/70 px-4 py-2.5 text-[12.5px] text-white/90 backdrop-blur">
            <Loader2 size={14} className="animate-spin" /> {it.note}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
        <div className="min-w-0 flex-1 basis-[150px]">
          <p className="truncate text-[14px] font-semibold" data-testid="visual-title">{v.title}</p>
          <p className="text-[12px] text-[var(--tg-text-3)]">{isApp ? 'Shu yerning oʻzida ishlaydi' : `${v.duration} soniya, ${a.hint}`}</p>
        </div>
        {!isApp && (
          <button type="button" onClick={() => setRender(true)} className="tg-btn tg-btn-primary h-9 px-3.5 text-[13px]" data-testid="visual-render">
            <Download size={15} /> <span className="relative">Video qilib saqlash</span>
          </button>
        )}
        {isApp && (
          <button
            type="button"
            onClick={() => {
              if (!live) setPlay(true);
              else stageRef.current?.fullscreen();
            }}
            className="tg-btn tg-btn-primary h-9 px-3.5 text-[13px]"
            data-testid="visual-full"
          >
            {live ? <Maximize2 size={15} /> : <Play size={15} />} <span className="relative">{live ? 'Katta ekranda' : 'Ochish'}</span>
          </button>
        )}
        <div className="relative" ref={menuRef}>
          <button type="button" onClick={() => setMenu((x) => !x)} aria-label="Yana" aria-expanded={menu} className="tg-iconbtn h-9 w-9 border border-[var(--tg-border)]" data-testid="visual-menu">
            <MoreHorizontal size={16} />
          </button>
          {menu && (
            <div className="tg-pop-in absolute bottom-full right-0 z-30 mb-2 w-56 rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)] p-1 shadow-[var(--tg-shadow-lg)]" onClick={() => setMenu(false)}>
              <button
                type="button"
                className={item}
                onClick={() => {
                  setPlay(true);
                  setRunKey((k) => k + 1);
                }}
              >
                <RotateCcw size={14} /> Boshidan koʻrsatish
              </button>
              {!isApp && live && (
                <button type="button" className={item} onClick={() => stageRef.current?.fullscreen()}>
                  <Maximize2 size={14} /> Katta ekranda
                </button>
              )}
              {v.prev && (
                <button type="button" className={item} disabled={busy} onClick={() => onSwap(v.id)} data-testid="visual-undo">
                  <Undo2 size={14} /> Avvalgi koʻrinishini qaytarish
                </button>
              )}
              <button type="button" className={item} onClick={() => save(`${slug(v.title)}.html`, v.html, 'text/html;charset=utf-8')}>
                <Download size={14} /> Fayl qilib saqlash
              </button>
              <button type="button" className={item} onClick={() => setCode(true)}>
                <CodeXml size={14} /> Kodini koʻrish
              </button>
            </div>
          )}
        </div>
      </div>
      {it.problem && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--tg-border)] px-3.5 py-2.5 text-[12.5px] text-[var(--tg-text-2)]" data-testid="visual-problem">
          <TriangleAlert size={14} className="flex-shrink-0 text-[var(--tg-gold)]" />
          <span className="flex-1">Toʻliq ishlamayotgan boʻlishi mumkin.</span>
          <button type="button" disabled={busy} onClick={() => onFix(v, it.problem)} className="tg-btn tg-btn-secondary h-8 px-3 text-[12.5px]">
            Tuzatib ber
          </button>
        </div>
      )}
      {/* Oynalar — body ichida: karta animatsiyasi (transform) ularni siqib qo'ymasin. */}
      {render && createPortal(<RenderDialog html={v.html} aspect={v.aspect} duration={v.duration} title={v.title} onClose={() => setRender(false)} />, document.body)}
      {code && createPortal(
        <div className="tg-fade-in fixed inset-0 z-[70] flex items-center justify-center bg-[var(--tg-overlay)] p-3 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label="Kodi" onClick={() => setCode(false)}>
          <div className="relative flex h-[84dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--tg-border)] px-4 py-3">
              <p className="truncate text-[14px] font-semibold">{v.title}</p>
              <button type="button" onClick={() => setCode(false)} aria-label="Yopish" className="tg-iconbtn h-8 w-8">
                <X size={16} />
              </button>
            </div>
            <div className="relative flex min-h-0 flex-1 flex-col bg-[#0b0e14]">
              <CodeView code={v.html} />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
