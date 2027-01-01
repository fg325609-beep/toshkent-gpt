'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';

// ============================================================
// v3.6.0: kompyuter ilovasi ichida "yangi versiya" qatori (chat va Kod yon paneli).
//  - ilova 1.6.0+ (Windows): yangisi orqa fonda yuklanadi, tayyor bo'lgach bir bosishda o'rnatiladi;
//  - eski ilovalar, Mac va .deb: yuklab olish sahifasiga olib boradi.
// Oddiy brauzerda va telefonda hech narsa chiqmaydi.
// ============================================================

/** a versiya b dan yangimi? ("1.10.0" > "1.9.0") */
export function newer(a, b) {
  const x = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

const appVersion = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent.match(/ToshkentGPT-Desktop\/(\d+\.\d+\.\d+)/)?.[1] || '');

/** null | { kind: 'ready' | 'manual', version } */
export function useAppUpdate() {
  const [up, setUp] = useState(null);
  useEffect(() => {
    const mine = appVersion();
    if (!mine) return;
    const api = window.tgDesktop?.update;
    let alive = true;
    let timer = null;
    let ready = false;
    const manual = () =>
      fetch('/api/desktop/latest')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => alive && !ready && j?.version && newer(j.version, mine) && setUp({ kind: 'manual', version: j.version }))
        .catch(() => {});
    const see = (s) => {
      if (!alive || !s) return;
      clearTimeout(timer);
      if (s.state === 'ready' || s.state === 'installing') {
        ready = true;
        setUp({ kind: 'ready', version: s.version });
      } else if (s.state === 'off' || s.state === 'manual') manual();
      // O'zi yuklay olmayotgan bo'lsa (antivirus, tarmoq) — odam baribir bilsin.
      else if (s.state === 'idle') timer = setTimeout(manual, 120_000);
    };
    let off = null;
    if (api?.get) {
      off = api.on?.(see);
      api.get().then(see).catch(manual);
    } else manual();
    return () => {
      alive = false;
      clearTimeout(timer);
      off?.();
    };
  }, []);
  return up;
}

export default function AppUpdate({ className = '' }) {
  const up = useAppUpdate();
  const [busy, setBusy] = useState(false);
  if (!up) return null;
  const icon = <RefreshCw size={15} className={`flex-shrink-0 text-[var(--tg-gold)] ${busy ? 'animate-spin' : ''}`} />;
  if (up.kind === 'manual') {
    return (
      <Link href="/yuklab-olish" className={className} data-testid="app-update">
        {icon} Ilovani yangilash ({up.version})
      </Link>
    );
  }
  const install = async () => {
    setBusy(true);
    const r = await window.tgDesktop.update.install().catch(() => null);
    if (!r?.ok) setBusy(false);
    else setTimeout(() => setBusy(false), 40_000);
  };
  return (
    <button type="button" onClick={install} disabled={busy} className={className} data-testid="app-update">
      {icon} {busy ? 'Yangilanyapti, ilova qayta ochiladi…' : `Yangi versiya tayyor, yangilash (${up.version})`}
    </button>
  );
}
