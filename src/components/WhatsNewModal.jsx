'use client';

import { X } from 'lucide-react';
import { Icon3D, Sparkles } from './fx/effects';

// ============================================================
// "Nimalar yangilandi?" oynasi — versiya oshganda (page.jsx APP_VERSION'ni
// localStorage bilan solishtirib) FAQAT MAVJUD foydalanuvchilarga
// ko'rsatiladi (yangi foydalanuvchilar allaqachon tanishuv jarayonidan
// o'tadi, ularga bu ortiqcha).
// v2.8.0: shisha oyna, 3D "bayram" ikonkasi uchqunlar bilan, bandlar ketma-ket.
// ============================================================
export default function WhatsNewModal({ open, version, items, onClose }) {
  if (!open) return null;

  return (
    <div className="tg-fade-in fixed inset-0 z-50 flex items-end justify-center bg-[var(--tg-overlay)] p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="tg-glass-card tg-in-3d w-full max-w-sm overflow-hidden rounded-b-none p-5 sm:rounded-[20px]">
        <div className="pointer-events-none absolute -right-14 -top-14 h-40 w-40 rounded-full bg-[rgba(246,200,96,0.16)] blur-3xl" />
        <div className="relative mb-4 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="relative">
              <Sparkles count={8} seed={11} className="-inset-3" />
              <Icon3D name="bayram" size={52} glow="gold" enter="tg-zoom" priority />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-[var(--tg-text-1)]">Nimalar yangilandi?</h2>
              <p className="text-[11.5px] text-[var(--tg-text-4)]">Versiya {version}</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Yopish" className="tg-iconbtn">
            <X size={16} />
          </button>
        </div>

        <ul className="relative mb-5 space-y-2">
          {items.map((item, i) => (
            <li key={item} className="tg-in flex items-start gap-2 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]" style={{ '--d': `${250 + i * 80}ms` }}>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <button onClick={onClose} className="tg-cta h-11 w-full text-[14px]">
          <span className="tg-cta-shine" />
          <span className="relative">Zoʻr, tushunarli!</span>
        </button>
      </div>
    </div>
  );
}
