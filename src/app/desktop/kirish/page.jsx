'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, RotateCcw, ShieldCheck, Mail, Download } from 'lucide-react';
import { PageShell, PageHero, Card, Button, Callout } from '@/components/ui/kit';

// ============================================================
// v3.0.0: KOMPYUTER ILOVASI ICHIDA ochiladi. Google ilova oynasida
// kirishga ruxsat bermaydi — shuning uchun kirish tizim brauzerida
// bo'ladi: bu sahifa kod ko'rsatadi, brauzerni ochadi va tasdiqni kutadi.
// Tasdiqlanishi bilan server shu ilovaga sessiya beradi va bosh sahifa ochiladi.
// ============================================================

const POLL_MS = 2000;

export default function DesktopSignInPage() {
  const [phase, setPhase] = useState('init'); // init | nodesktop | starting | waiting | approved | denied | expired | error
  const [link, setLink] = useState(null);
  const [error, setError] = useState('');
  const runRef = useRef(0);
  const alive = useRef(true);

  // Har bosishda yangi "ish" raqami — eski kutish sikli o'zi to'xtaydi.
  const start = useCallback(async () => {
    const run = ++runRef.current;
    const current = () => alive.current && runRef.current === run;
    setError('');
    setPhase('starting');
    let l;
    try {
      const r = await fetch('/api/desktop/link/start', { method: 'POST', cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Boshlab boʻlmadi');
      l = { ...j, startedAt: Date.now() };
    } catch (err) {
      if (!current()) return;
      setError(String(err?.message || err));
      setPhase('error');
      return;
    }
    if (!current()) return;
    setLink(l);
    setPhase('waiting');
    window.tgDesktop?.openExternal(l.url);
    for (;;) {
      await new Promise((res) => setTimeout(res, POLL_MS));
      if (!current()) return;
      try {
        const r = await fetch('/api/desktop/link/poll', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ linkId: l.linkId, pollSecret: l.pollSecret }),
          cache: 'no-store',
        });
        const j = await r.json().catch(() => ({}));
        if (!current()) return;
        if (j.status === 'approved') {
          setPhase('approved');
          setTimeout(() => window.location.replace('/'), 700);
          return;
        }
        if (j.status === 'denied') return setPhase('denied');
        if (j.status === 'expired' || r.status === 403) return setPhase('expired');
      } catch {}
      if (Date.now() - l.startedAt > (l.expiresIn || 600) * 1000) return setPhase('expired');
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    if (!window.tgDesktop) setPhase('nodesktop');
    else start();
    return () => {
      alive.current = false;
    };
  }, [start]);

  if (phase === 'nodesktop') {
    return (
      <PageShell title="Kompyuter ilovasiga kirish" back="/" width="sm">
        <Callout icon={Download} tone="gold" title="Bu sahifa ToshkentGPT kompyuter ilovasi uchun">
          Ilovani <Link href="/yuklab-olish" className="underline underline-offset-2">yuklab olish sahifasidan</Link> oʻrnating — u orqali AI kompyuteringizda ishlay oladi.
        </Callout>
      </PageShell>
    );
  }

  return (
    <PageShell
      title="Kompyuter ilovasiga kirish"
      subtitle="Google bilan — brauzer orqali"
      back="/"
      width="sm"
      hero={<PageHero icon3d="himoya" tone="teal" title="Brauzerda tasdiqlang" text="Google oʻz hisobiga ilova oynasida kirishga ruxsat bermaydi, shuning uchun kirish brauzeringizda boʻladi — bir marta." />}
    >
      <Card className="p-5 sm:p-6" data-testid="link-card">
        {phase === 'waiting' && link ? (
          <>
            <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
              Brauzeringizda ToshkentGPT ochildi. Oʻsha yerda hisobingizga kiring va quyidagi kod bilan <b className="text-[var(--tg-text-1)]">bir xil</b> ekanini tekshirib, tasdiqlang:
            </p>
            <p className="my-5 text-center text-[38px] font-extrabold tabular-nums tracking-[0.14em] text-[var(--tg-text-1)]" style={{ fontFamily: 'var(--font-display)' }} data-testid="link-code" aria-live="polite">
              {link.code}
            </p>
            <p className="flex items-center justify-center gap-2 text-[12.5px] text-[var(--tg-text-3)]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--tg-neon)]" aria-hidden="true" /> Tasdiqlashingizni kutyapman…
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" icon={ExternalLink} onClick={() => window.tgDesktop?.openExternal(link.url)}>
                Brauzerni qayta ochish
              </Button>
              <Button variant="ghost" size="sm" icon={RotateCcw} onClick={start}>
                Yangi kod
              </Button>
            </div>
          </>
        ) : phase === 'approved' ? (
          <p className="text-center text-[15px] font-semibold text-[var(--tg-neon)]" data-testid="link-approved">
            Tasdiqlandi — kirilmoqda…
          </p>
        ) : phase === 'denied' || phase === 'expired' || phase === 'error' ? (
          <div className="text-center">
            <p className="text-[15px] font-semibold">{phase === 'denied' ? 'Soʻrov rad etildi' : phase === 'expired' ? 'Kodning vaqti tugadi' : 'Xatolik'}</p>
            <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">{error || (phase === 'denied' ? 'Brauzerda «Men emas» bosildi.' : 'Kod 10 daqiqa amal qiladi.')}</p>
            <Button className="mt-4" icon={RotateCcw} onClick={start}>
              Qaytadan boshlash
            </Button>
          </div>
        ) : (
          <p className="text-center text-[13.5px] text-[var(--tg-text-3)]">Tayyorlanmoqda…</p>
        )}
      </Card>

      <Callout icon={ShieldCheck} tone="teal" title="Xavfsiz">
        Parolingiz ilovaga emas, faqat Google’ga kiritiladi. Kod 10 daqiqa amal qiladi va bir marta ishlatiladi.
      </Callout>

      <Callout icon={Mail} tone="slate" title="Email va parol bilan roʻyxatdan oʻtganmisiz?">
        Unda brauzer kerak emas — <Link href="/" className="underline underline-offset-2">bosh sahifada</Link> «Email bilan kirish» ni tanlang.
      </Callout>
    </PageShell>
  );
}
