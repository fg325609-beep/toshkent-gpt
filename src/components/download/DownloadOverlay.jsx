'use client';

// ============================================================
// v3.1.0: "Yuklab olish" bosilganda — jonli yo'riqnoma oynasi.
// Fayl brauzerning o'zida yuklanadi: GitHub boshqa saytga yuklab olish
// foizini o'qishga ruxsat bermaydi, shuning uchun aniq foiz brauzerning
// yuklab olishlar belgisida ko'rinadi. Bu oyna — shu yerni ko'rsatadi,
// o'tgan vaqtni sanaydi va keyingi qadamlarni (ochish, ruxsatlar) tushuntiradi.
// Ilova ichidagi yuklab olishlar (lokal AI) esa haqiqiy foiz bilan ko'rsatiladi.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Download, RotateCw, ShieldCheck, X } from 'lucide-react';

function mmss(s) {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** Internet tezligi ma'lum bo'lsa (Chrome) — taxminiy vaqt. */
function estimate(sizeMB) {
  try {
    const mbps = Number(navigator.connection?.downlink) || 0; // megabit/s (taxminiy)
    if (!sizeMB || !mbps) return '';
    const sec = Math.round((sizeMB * 8) / mbps);
    if (sec < 45) return 'taxminan yarim daqiqa';
    const m = Math.max(1, Math.round(sec / 60));
    return m <= 1 ? 'taxminan 1 daqiqa' : `taxminan ${m} daqiqa`;
  } catch {
    return '';
  }
}

/**
 * @param {object} p
 * @param {{ key: string, label: string, file: string, sizeMB?: number, url: string, os: 'windows'|'mac'|'linux' }} p.item
 * @param {string} [p.openHint] — faylni ochish bo'yicha qisqa maslahat (OS bo'yicha)
 * @param {() => void} p.onClose
 */
export default function DownloadOverlay({ item, openHint = '', onClose }) {
  const [sec, setSec] = useState(0);
  const [eta] = useState(() => estimate(item.sizeMB));
  const closeRef = useRef(null);

  useEffect(() => {
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearInterval(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  // Brauzerlar yuklab olishlarni yuqori o'ng burchakda ko'rsatadi (Chrome, Edge, Safari, Firefox).
  const where = 'brauzeringizning yuqori oʻng burchagidagi ⤓ belgisida';
  const phase = sec < 3 ? 0 : 1; // 0: boshlanyapti, 1: yuklanyapti

  // body'ga chiziladi: sahifa bloklaridagi animatsiya (transform) "fixed" oynani joyidan siljitmasin.
  return createPortal(
    <div className="tg-fade-in fixed inset-0 z-[70] flex items-end justify-center bg-[var(--tg-overlay)] p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      {/* Brauzerning yuklab olishlar belgisiga ishora */}
      <div aria-hidden="true" className="tg-dl-pointer pointer-events-none fixed right-4 top-3 hidden items-center gap-2 sm:flex">
        <span className="rounded-full bg-[var(--tg-surface)] px-3 py-1.5 text-[12px] font-semibold shadow-[var(--tg-shadow-lg)]">Foiz shu yerda</span>
        <ArrowUpRight size={22} className="text-[var(--tg-gold)]" />
      </div>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dl-title"
        className="tg-dl-sheet tg-glass-card relative w-full max-w-[460px] rounded-[26px] p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
        data-testid="dl-overlay"
      >
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Yopish" className="tg-iconbtn absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl">
          <X size={16} />
        </button>

        <div className="flex items-center gap-4">
          <div className="tg-dl-drop relative flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--tg-gold)_14%,transparent)]">
            <Download size={26} className="tg-dl-arrow text-[var(--tg-gold)]" />
            <span className="tg-dl-tray absolute inset-x-3 bottom-2.5 h-[3px] rounded-full bg-[var(--tg-gold)]" />
          </div>
          <div className="min-w-0 pr-8">
            <h2 id="dl-title" className="text-[19px] font-extrabold leading-tight tracking-tight">
              {phase === 0 ? 'Yuklab olish boshlanyapti…' : 'Yuklab olinyapti'}
            </h2>
            <p className="mt-0.5 truncate text-[12.5px] text-[var(--tg-text-3)]">
              {item.file}
              {item.sizeMB ? ` · ${item.sizeMB} MB` : ''}
            </p>
          </div>
        </div>

        <div className="mt-5">
          <div className="tg-dl-bar h-2 overflow-hidden rounded-full bg-[var(--tg-hover-strong)]">
            <span className="block h-full w-1/3 rounded-full" />
          </div>
          <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-[12.5px] tabular-nums text-[var(--tg-text-3)]" aria-live="polite">
            <span>
              {mmss(sec)} oʻtdi{eta ? ` · ${eta}` : ''}
            </span>
            <span>Aniq foiz — {where}</span>
          </p>
        </div>

        <ol className="mt-5 space-y-3">
          <li className="flex gap-3">
            <span className="tg-step-num">1</span>
            <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
              <b className="text-[var(--tg-text-1)]">Fayl yuklanadi.</b> Tugagach, uni oching. {openHint ? <span className="text-[var(--tg-text-3)]">{openHint}</span> : null}
            </p>
          </li>
          <li className="flex gap-3">
            <span className="tg-step-num">2</span>
            <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
              <b className="text-[var(--tg-text-1)]">Ruxsatlar ketma-ket soʻraladi</b> — papkalar, bildirishnomalar, mikrofon, kompyuter kuchi. Har birida nima uchun kerakligi yoziladi; lokal AI esa foiz bilan yuklanadi.
            </p>
          </li>
          <li className="flex gap-3">
            <span className="tg-step-num">3</span>
            <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
              <b className="text-[var(--tg-text-1)]">Hisobingizga kiring.</b> Google bilan — brauzer orqali bir marta tasdiqlanadi. Yangi kompyuter ulanganini sizga xabar qilamiz.
            </p>
          </li>
        </ol>

        <p className="mt-4 flex items-start gap-2 rounded-2xl border border-[var(--tg-border)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--tg-text-3)]">
          <ShieldCheck size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-teal)]" />
          Faqat shu sahifadan yuklang. Ilova faqat toshkentgpt.uz bilan ishlaydi va hisobingizga yangi kompyuter ulanganda sizga xabar keladi.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onClose} className="tg-cta h-10 px-5 text-[13.5px]" data-testid="dl-overlay-ok">
            <span className="relative inline-flex items-center gap-1.5">
              <Check size={15} /> Tushunarli
            </span>
          </button>
          <a href={item.url} className="inline-flex h-10 items-center gap-1.5 px-2 text-[13px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]">
            <RotateCw size={14} /> Boshlanmadimi? Qayta bosing
          </a>
        </div>
      </div>
    </div>,
    document.body
  );
}
