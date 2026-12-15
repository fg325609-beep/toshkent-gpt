'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession, signIn } from 'next-auth/react';
import Link from 'next/link';
import { Laptop, ShieldAlert, CircleCheck, CircleX, Loader2 } from 'lucide-react';
import { PageShell, PageHero, Card, Button, Callout, PageLoader } from '@/components/ui/kit';
import { GoogleGlyph } from '@/components/icons/BrandIcons';

// ============================================================
// v3.0.0: TIZIM BRAUZERIDA ochiladi (kompyuter ilovasi o'zi ochadi).
// Foydalanuvchi bu yerda odatdagidek kiradi va ilovadagi kodni
// tasdiqlaydi. So'rov boshqa tarmoqdan kelgan bo'lsa — kodni qo'lda
// kiritish shart: birov o'z havolasini yuborib "aldab" ulay olmasin.
// ============================================================

function fmtTime(ms) {
  try {
    return new Date(ms).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
  } catch {
    return '';
  }
}

function ConfirmInner() {
  const params = useSearchParams();
  const linkId = params.get('l') || '';
  const { data: session, status } = useSession();
  const [info, setInfo] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // 'approved' | 'denied'

  const load = useCallback(async () => {
    if (!linkId) return setInfo({ status: 'invalid' });
    try {
      const r = await fetch(`/api/desktop/link/info?l=${encodeURIComponent(linkId)}`, { cache: 'no-store' });
      setInfo(await r.json());
    } catch {
      setInfo({ status: 'error' });
    }
  }, [linkId]);

  useEffect(() => {
    if (status === 'authenticated') load();
  }, [status, load]);

  async function act(action) {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/desktop/link/confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ linkId, action, code }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (j.needCode) setInfo((i) => ({ ...i, sameNetwork: false }));
        throw new Error(j.error || 'Xatolik');
      }
      setResult(j.status);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy(false);
    }
  }

  if (status === 'loading') return <PageLoader />;

  const hero = <PageHero icon3d="himoya" tone="teal" title="Kompyuter ilovasini ulash" text="ToshkentGPT kompyuter ilovasi hisobingizga kirishni soʻrayapti." />;

  if (status !== 'authenticated') {
    return (
      <PageShell title="Kompyuter ilovasini ulash" back="/" width="sm" hero={hero}>
        <Card className="p-5 sm:p-6">
          <p className="text-[14px] leading-relaxed text-[var(--tg-text-2)]">Davom etish uchun avval shu brauzerda hisobingizga kiring.</p>
          <button
            type="button"
            onClick={() => signIn('google', { callbackUrl: window.location.href })}
            className="mt-4 flex h-12 w-full items-center justify-center gap-3 rounded-full bg-white text-[14.5px] font-semibold text-gray-900 transition hover:-translate-y-0.5"
            data-testid="ulash-google"
          >
            <GoogleGlyph /> Google bilan kirish
          </button>
          <p className="mt-4 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
            Email va parol bilan roʻyxatdan oʻtgan boʻlsangiz, brauzer shart emas — ilovaning oʻzida «Email bilan kirish» ni tanlang.
          </p>
        </Card>
      </PageShell>
    );
  }

  return (
    <PageShell title="Kompyuter ilovasini ulash" back="/" width="sm" hero={hero}>
      <Card className="p-5 sm:p-6" data-testid="ulash-card">
        {result === 'approved' ? (
          <div className="text-center" data-testid="ulash-done">
            <CircleCheck size={40} className="mx-auto text-[var(--tg-neon)]" />
            <p className="mt-3 text-[16px] font-bold">Tayyor!</p>
            <p className="mt-1 text-[13.5px] text-[var(--tg-text-3)]">Ilovaga qayting — u bir necha soniyada oʻzi kiradi. Bu oynani yopishingiz mumkin.</p>
          </div>
        ) : result === 'denied' ? (
          <div className="text-center">
            <CircleX size={40} className="mx-auto text-rose-400" />
            <p className="mt-3 text-[16px] font-bold">Rad etildi</p>
            <p className="mt-1 text-[13.5px] text-[var(--tg-text-3)]">Hech qanday qurilma ulanmadi.</p>
          </div>
        ) : !info ? (
          <p className="flex items-center justify-center gap-2 text-[13.5px] text-[var(--tg-text-3)]">
            <Loader2 size={16} className="animate-spin" /> Tekshirilmoqda…
          </p>
        ) : info.status !== 'pending' ? (
          <div className="text-center">
            <p className="text-[15px] font-semibold">{info.status === 'expired' ? 'Havolaning vaqti tugagan' : info.status === 'approved' ? 'Bu soʻrov allaqachon tasdiqlangan' : 'Havola notoʻgʻri'}</p>
            <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">Ilovada «Brauzer orqali kirish» ni qaytadan bosing.</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="tg-chip tg-chip-teal h-10 w-10">
                <Laptop size={19} />
              </span>
              <div className="min-w-0 text-[13px] leading-snug">
                <p className="font-semibold text-[var(--tg-text-1)]">ToshkentGPT · {info.platform || 'Kompyuter'}</p>
                <p className="text-[var(--tg-text-3)]">Soʻrov vaqti: {fmtTime(info.createdAt)}</p>
              </div>
            </div>
            <p className="mt-4 text-[13.5px] text-[var(--tg-text-2)]">
              Hisob: <b className="text-[var(--tg-text-1)]">{session.user?.name || session.user?.email}</b> <span className="text-[var(--tg-text-3)]">({session.user?.email})</span>
            </p>
            {info.sameNetwork ? (
              <>
                <p className="mt-4 text-[13.5px] text-[var(--tg-text-2)]">Ilovada koʻrinayotgan kod shu bilan bir xilmi?</p>
                <p className="my-3 text-center text-[34px] font-extrabold tabular-nums tracking-[0.14em]" style={{ fontFamily: 'var(--font-display)' }} data-testid="ulash-code">
                  {info.code}
                </p>
              </>
            ) : (
              <label className="mt-4 block">
                <span className="mb-1.5 block text-[13.5px] text-[var(--tg-text-2)]">Ilovada koʻrinayotgan kodni kiriting:</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="ABC-123"
                  maxLength={9}
                  autoComplete="one-time-code"
                  className="tg-input text-center text-[22px] font-bold tracking-[0.16em]"
                  data-testid="ulash-code-input"
                />
              </label>
            )}
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[rgba(244,63,94,0.3)] bg-[rgba(244,63,94,0.06)] p-3 text-[12.5px] leading-relaxed text-[var(--tg-text-2)]">
              <ShieldAlert size={16} className="mt-0.5 flex-shrink-0 text-rose-400" />
              <span>
                Bu soʻrovni <b>oʻzingiz, hozir, oʻz kompyuteringizda</b> boshlamagan boʻlsangiz — tasdiqlamang. Aks holda boshqa odam hisobingizga kiradi.
              </span>
            </div>
            {error && (
              <p className="mt-3 text-[12.5px] font-medium text-rose-400" role="alert">
                {error}
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button variant="ghost" onClick={() => act('deny')} disabled={busy} data-testid="ulash-deny">
                Men emas
              </Button>
              <Button onClick={() => act('approve')} loading={busy} disabled={!info.sameNetwork && code.replace(/[^A-Z0-9]/g, '').length < 6} data-testid="ulash-approve">
                {info.sameNetwork ? 'Ha, tasdiqlayman' : 'Tasdiqlash'}
              </Button>
            </div>
          </>
        )}
      </Card>
      <p className="px-1 text-center text-[12px] text-[var(--tg-text-4)]">
        ToshkentGPT hech qachon parolingizni soʻramaydi. <Link href="/yordam" className="underline underline-offset-2">Yordam</Link>
      </p>
    </PageShell>
  );
}

export default function DesktopConfirmPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ConfirmInner />
    </Suspense>
  );
}
