'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import BrandMark from '@/components/BrandMark';
import CodeChat from './CodeChat';
import CodeIntro from './CodeIntro';
import { DownloadGate, MessageGate, ProGate, SigninGate } from './CodeGate';

// ============================================================
// v3.2.0: /code sahifasi — kim nimani ko'radi:
//   kirmagan → «hisobingizga kiring»;
//   Pro emas → «Proga obuna bo'ling» (bo'lim ochilmaydi);
//   Pro, birinchi marta → tanishuv (hisobga bir marta);
//   Pro, oddiy brauzer → «avval yuklab oling» yoki shu brauzerda davom etish;
//   Pro, kompyuter ilovasi (yoki brauzerni tanlagan) → suhbat.
// ============================================================

const INTRO_KEY = 'tg-code-intro-v1';
const WEB_KEY = 'tg-code-in-browser';
const has = (k) => {
  try {
    return Boolean(localStorage.getItem(k));
  } catch {
    return false;
  }
};
const mark = (k) => {
  try {
    localStorage.setItem(k, '1');
  } catch {}
};

/** Tanishuv ko'rildi — shu qurilmada ham, hisobda ham belgilaymiz. */
export function markIntroSeen() {
  mark(INTRO_KEY);
  fetch('/api/code/intro', { method: 'POST', keepalive: true }).catch(() => {});
}

export default function CodeSection({ release, urls }) {
  const { data: session, status } = useSession();
  const [access, setAccess] = useState(null); // null — yuklanmoqda, false — server javob bermadi
  const [desktop, setDesktop] = useState(undefined); // undefined — tekshirilmoqda, null — oddiy brauzer
  const [introDone, setIntroDone] = useState(false);
  const [inBrowser, setInBrowser] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/code', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      setAccess(j);
    } catch {
      setAccess((old) => old || false);
    }
  }, []);

  useEffect(() => {
    setIntroDone(has(INTRO_KEY));
    setInBrowser(has(WEB_KEY));
    refresh();
    if (!window.tgDesktop) setDesktop(null);
    else
      window.tgDesktop
        .info()
        .then((i) => setDesktop(i?.ok === false || !i ? null : i))
        .catch(() => setDesktop(null));
    // To'lovdan yoki boshqa oynadan qaytganda holat yangilansin.
    const onFocus = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, [refresh]);

  // Shu qurilmada ko'rilgan, lekin hisobga yozilmay qolgan bo'lsa (internet uzilgan) — yozib qo'yamiz.
  const needMark = introDone && access && access.allowed && !access.introSeen;
  useEffect(() => {
    if (needMark) markIntroSeen();
  }, [needMark]);

  if (access === false) return <MessageGate title="Sahifa yuklanmadi" text="Internet aloqasini tekshirib, qayta urinib koʻring." onRetry={() => (setAccess(null), refresh())} />;
  if (access === null || desktop === undefined || status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--tg-bg)]" data-testid="code-loading">
        <BrandMark size={56} variant="orbit" thinking />
      </div>
    );
  }
  if (!access.signedIn || !session?.user?.email) return <SigninGate />;
  if (!access.enabled || access.computerEnabled === false) return <MessageGate title="Kod boʻlimi vaqtincha yopiq" text="Texnik ishlar ketyapti, tez orada qaytadan ochiladi. Chat odatdagidek ishlayapti." onRetry={refresh} />;
  if (!access.allowed) return <ProGate trial={access.mode === 'trial'} />;
  if (!introDone && !access.introSeen) {
    return (
      <CodeIntro
        onDone={() => {
          markIntroSeen();
          setIntroDone(true);
        }}
      />
    );
  }
  if (!desktop && !inBrowser) {
    return (
      <DownloadGate
        release={release}
        urls={urls}
        onBrowser={() => {
          mark(WEB_KEY);
          setInBrowser(true);
        }}
      />
    );
  }
  return <CodeChat user={session.user} access={access} desktop={desktop} latestApp={release?.version || ''} onUsage={refresh} />;
}
