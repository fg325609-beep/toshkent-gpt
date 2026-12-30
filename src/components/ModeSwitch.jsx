'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, CodeXml, Lock } from 'lucide-react';

const ANIM_KEY = 'tg-mode-switched';

// ============================================================
// "Chat | Code" almashtirgich — tepada, ikonkalar bilan.
//  - Chat (oltin): savol-javob, matn, rasm, fayllar — hammasi serverda.
//  - Code (zangori): yozilgan ishni AI foydalanuvchining O'Z kompyuterida bajaradi.
// codeLocked — tarif Pro'dan past: Code yonida qulf. onLocked berilgan bo'lsa,
// bosilganda bo'limga O'TILMAYDI — «Proga obuna bo'ling» oynasi chiqadi (v3.2.0).
// ============================================================
export default function ModeSwitch({ mode = 'chat', codeLocked = false, onLocked, className = '' }) {
  const isCode = mode === 'code';
  // Almashtirgich bosilib boshqa rejimga o'tilgan bo'lsa — pill yangi sahifada
  // eski joyidan "sirg'alib" keladi (oddiy sahifa yuklanishida — harakatsiz).
  const [anim, setAnim] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem(ANIM_KEY)) {
        sessionStorage.removeItem(ANIM_KEY);
        setAnim(true);
      }
    } catch {}
  }, []);
  const mark = () => {
    try {
      sessionStorage.setItem(ANIM_KEY, '1');
    } catch {}
  };
  return (
    <nav aria-label="Rejim: Chat yoki Code" className={`tg-mode ${anim ? 'tg-mode-anim' : ''} ${className}`} data-mode={isCode ? 'code' : 'chat'}>
      <span aria-hidden="true" className="tg-mode-pill" />
      <Link
        href="/"
        className="tg-mode-btn"
        aria-current={isCode ? undefined : 'page'}
        onClick={isCode ? mark : undefined}
        title="Chat — savol-javob, matn yozish, tarjima, rasm chizish, fayl tahlili"
      >
        <MessageCircle size={15} strokeWidth={2.2} />
        <span>Chat</span>
      </Link>
      {codeLocked && onLocked && !isCode ? (
        <button type="button" className="tg-mode-btn" onClick={onLocked} title="Code — Pro obunasi bilan ochiladi" data-testid="mode-code-locked">
          <CodeXml size={15} strokeWidth={2.2} />
          <span>Code</span>
          <Lock size={10} className="-ml-0.5 opacity-70" aria-label="Pro tarifida" />
        </button>
      ) : (
        <Link href="/code" className="tg-mode-btn" aria-current={isCode ? 'page' : undefined} onClick={isCode ? undefined : mark} title={`Code — ishni kompyuteringizda bajaradi: fayllar, ilovalar, sozlamalar, video va oʻyinlar${codeLocked ? '. Pro, Max va Ultra tariflarida' : ''}`} data-testid="mode-code">
          <CodeXml size={15} strokeWidth={2.2} />
          <span>Code</span>
          {codeLocked && <Lock size={10} className="-ml-0.5 opacity-70" aria-label="Pro tarifida" />}
        </Link>
      )}
    </nav>
  );
}
