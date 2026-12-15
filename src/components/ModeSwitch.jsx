'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle, CodeXml, Lock } from 'lucide-react';

const ANIM_KEY = 'tg-mode-switched';

// ============================================================
// v2.9.0: "Chat | Code" almashtirgich — tepada, ikonkalar bilan.
//  - Chat (oltin): savol-javob, matn, rasm, fayllar — hammasi serverda.
//  - Code (zangori): AI kod yozadi, foydalanuvchining O'Z kompyuteri uni
//    ishga tushiradi — 3D animatsiyali video (MP4), o'yin, sayt.
// codeLocked — tarif Pro'dan past bo'lsa Code yonida qulf (ko'rinadi, lekin qulf).
// ============================================================
export default function ModeSwitch({ mode = 'chat', codeLocked = false, className = '' }) {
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
      <Link
        href="/code"
        className="tg-mode-btn"
        aria-current={isCode ? 'page' : undefined}
        onClick={isCode ? undefined : mark}
        title={`Code — AI kod yozadi, kompyuteringiz uni ishga tushiradi: 3D animatsiyali video (MP4), oʻyin, sayt; kompyuter ilovasida — dastur, sozlama, fayllar va agentlar${codeLocked ? ' · Pro, Max, Ultra tariflarida' : ''}`}
      >
        <CodeXml size={15} strokeWidth={2.2} />
        <span>Code</span>
        {codeLocked && <Lock size={10} className="-ml-0.5 opacity-70" aria-label="Pro tarifida" />}
      </Link>
    </nav>
  );
}
