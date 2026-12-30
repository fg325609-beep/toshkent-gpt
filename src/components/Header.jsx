'use client';
 
import Link from 'next/link';
import { Menu, PanelLeftOpen, Plus, User } from 'lucide-react';
import BrandMark, { BrandWordmark } from './BrandMark';
import ModeSwitch from './ModeSwitch';
 
// ============================================================
// Yuqoridagi tor panel.
//
// Avval bu yerda tishli g'ildirak menyusi bor edi va mavzu almashtirish,
// sozlamalar kabi narsalar shu menyu ICHIGA yashiringan edi. Endi ularning
// hammasi chapdagi doimiy panelda ko'rinib turadi, shuning uchun header
// soddalashtirildi: hamburger (faqat telefonda), logo, "Yangi suhbat" va
// profil rasmi.
// ============================================================
// v2.9.0: o'rtada "Chat | Code" almashtirgichi. Telefonda joy tor — u yerda
// logotip yozuvi yashiriladi, almashtirgich markazda turadi.
export default function Header({ user, railOpen = true, onOpenHistory, onNewChat, thinking = false, codeLocked = false, onCodeLocked }) {
  return (
    <header className="relative z-20 flex items-center justify-between border-b border-[var(--tg-border)] bg-[var(--tg-bg)]/80 px-4 py-3 backdrop-blur sm:px-6">
      <div className="flex items-center gap-2.5">
        {/* Logo telefonda ko'rinmaydi (joy tor — hamburger va tugmalar bor),
            sm va undan katta ekranlarda ko'rinadi. */}
        {/* Katta ekranda yon panel doim turadi — hamburger faqat telefonda kerak. */}
        <button
          onClick={onOpenHistory}
          title={railOpen ? 'Suhbatlar' : 'Panelni ochish'}
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-[var(--tg-border)] text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)] ${
            railOpen ? 'lg:hidden' : ''
          }`}
        >
          <Menu size={17} className="lg:hidden" />
          <PanelLeftOpen size={17} className="hidden lg:block" />
        </button>
 
        <div className="hidden sm:flex">
          <BrandMark size={40} variant="orbit" thinking={thinking} />
        </div>

        <div className="hidden min-w-0 sm:block">
          <h1 className="truncate leading-tight">
            <BrandWordmark size={16} />
          </h1>
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--tg-text-3)]">
            <span className={`h-1.5 w-1.5 rounded-full ${thinking ? 'bg-[var(--tg-gold)] shadow-[0_0_0_3px_rgba(228,169,59,0.25)]' : 'bg-[var(--tg-teal)] shadow-[0_0_0_3px_rgba(47,158,150,0.2)]'}`} />
            <span className="hidden lg:inline">{thinking ? 'oʻylayapti…' : 'koʻcha tilida gaplashadi'}</span>
          </p>
        </div>
      </div>

      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <ModeSwitch mode="chat" codeLocked={codeLocked} onLocked={onCodeLocked} />
      </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={onNewChat}
          title="Yangi suhbat"
          className="flex items-center gap-1.5 rounded-lg border border-[var(--tg-border)] px-3 py-1.5 text-xs font-medium text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)] max-[359px]:hidden"
        >
          <Plus size={14} />
          <span className="hidden sm:inline">Yangi suhbat</span>
        </button>
 
        <Link
          href="/sozlamalar"
          title="Sozlamalar va profil"
          className="ml-1 flex h-8 w-8 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--tg-border)]"
        >
          {user?.image ? (
            <img src={user.image} alt={user.name || ''} className="h-full w-full object-cover" />
          ) : (
            <User size={14} className="text-[var(--tg-text-2)]" />
          )}
        </Link>
      </div>
    </header>
  );
}
 