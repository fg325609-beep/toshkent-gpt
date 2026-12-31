'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import CodeChat from './CodeChat';
import { MessageGate } from './CodeGate';

/** Kod bo'limi suhbati + ilovadagi yordamchi bilan aloqa (useVoiceBridge). Oddiy brauzerda ishlamaydi. */
export default function VoiceWorker() {
  const { data: session, status } = useSession();
  const [access, setAccess] = useState(null);
  const [desktop, setDesktop] = useState(null);
  const early = useRef(null);
  const bridge = typeof window === 'undefined' ? null : window.tgDesktop?.assistant;

  const refresh = useCallback(async () => {
    const j = await fetch('/api/code', { cache: 'no-store' }).then((r) => r.json()).catch(() => false);
    setAccess(j);
  }, []);
  useEffect(() => {
    refresh();
    window.tgDesktop?.info?.().then((i) => setDesktop(i?.ok ? i : false), () => setDesktop(false));
  }, [refresh]);

  const known = access !== null && desktop !== null && status !== 'loading';
  const code = !known ? '' : !session?.user?.email || (access && !access.signedIn) ? 'signin' : access && !access.allowed ? 'pro' : !access || !desktop ? 'failed' : '';
  // Kirmagan yoki tarifi yo'q bo'lsa — kelgan vazifaga darhol sababi aytiladi.
  useEffect(() => {
    if (!bridge || !code) return undefined;
    const off = bridge.on('task', (t) => (early.current = t, bridge.report({ type: 'done', id: t.id, ok: false, code, error: '' })));
    bridge.report({ type: 'ready' });
    return off;
  }, [bridge, code]);

  if (!known) return <div className="min-h-dvh bg-[var(--tg-bg)]" data-testid="voice-loading" />;
  if (code) return <MessageGate title="Yordamchi hozir ishlay olmaydi" text={code === 'signin' ? 'Avval ilovada hisobingizga kiring.' : code === 'pro' ? 'Katta ishlar uchun Pro tarifi kerak.' : 'Internet aloqasini tekshirib, qayta urinib koʻring.'} onRetry={refresh} />;
  return <CodeChat user={session.user} access={access} desktop={desktop} onUsage={refresh} voice />;
}
