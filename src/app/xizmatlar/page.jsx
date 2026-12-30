'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession, signIn } from 'next-auth/react';
import { CalendarDays, CircleCheck, FileText, HardDrive, Mail, Plug, TriangleAlert } from 'lucide-react';
import { PageShell, PageHero, Card, Button, Callout, EmptyState, PageLoader } from '@/components/ui/kit';
import { GoogleGlyph } from '@/components/icons/BrandIcons';

// ============================================================
// v3.3.0: Ulangan xizmatlar — Gmail, Google Calendar, Google Drive, Notion.
// Kompyuter ilovasidan ham shu sahifa oddiy brauzerda ochiladi (?ulash=gmail):
// Google ruxsat oynasini ilova ichida ko'rsatishga yo'l qo'ymaydi.
// ============================================================

const INFO = {
  gmail: { icon: Mail, text: 'Xatlarni topadi va oʻqiydi. Xat yuborishdan oldin sizdan soʻraydi.' },
  calendar: { icon: CalendarDays, text: 'Tadbirlarni koʻradi, siz tasdiqlasangiz yangisini qoʻshadi.' },
  drive: { icon: HardDrive, text: 'Hujjatlaringizni topadi va oʻqiydi. Hech narsani oʻzgartirmaydi.' },
  notion: { icon: FileText, text: 'Sahifalarni topadi va oʻqiydi, siz tasdiqlasangiz yangisini ochadi.' },
};

async function tagOf(email) {
  try {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).toLowerCase()));
    return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

function Services() {
  const params = useSearchParams();
  const { data: session, status } = useSession();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(params.get('xato') || '');
  const [confirm, setConfirm] = useState('');
  const [other, setOther] = useState(false);
  const wanted = params.get('ulash') || '';
  const done = params.get('tayyor') || '';
  const tag = params.get('h') || '';
  const email = session?.user?.email || '';

  const load = useCallback(async () => {
    try {
      const j = await (await fetch('/api/connect', { cache: 'no-store' })).json();
      setList(j.services || []);
    } catch {
      setError('Roʻyxat ochilmadi, sahifani yangilang.');
      setList([]);
    }
  }, []);

  useEffect(() => {
    if (status === 'authenticated') load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [status, load]);
  useEffect(() => {
    if (tag && email) tagOf(email).then((t) => setOther(Boolean(t) && t !== tag));
  }, [tag, email]);

  async function connect(id) {
    setBusy(id);
    setError('');
    try {
      const r = await fetch('/api/connect/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service: id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw new Error(j.error || 'Ulab boʻlmadi, qayta urinib koʻring.');
      window.location.assign(j.url);
    } catch (e) {
      setError(String(e?.message || e));
      setBusy('');
    }
  }
  async function remove(id) {
    setBusy(id);
    await fetch(`/api/connect?service=${id}`, { method: 'DELETE' }).catch(() => {});
    setConfirm('');
    await load();
    setBusy('');
  }

  if (status === 'loading' || (status === 'authenticated' && !list)) return <PageLoader />;
  const hero = <PageHero icon={Plug} tone="teal" title="Ulangan xizmatlar" text="Kod boʻlimi siz ruxsat bergan xizmatlar bilan ishlay oladi. Istalgan payt uzib qoʻyasiz." />;

  if (status !== 'authenticated') {
    const back = typeof window === 'undefined' ? '/xizmatlar' : window.location.pathname + window.location.search;
    return (
      <PageShell title="Ulangan xizmatlar" back="/code" width="sm" hero={hero}>
        <Card className="p-5 sm:p-6">
          <p className="text-[14px] leading-relaxed text-[var(--tg-text-2)]">Avval ToshkentGPT hisobingizga kiring, ilovadagi hisobning oʻzi bilan.</p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Button onClick={() => signIn('google', { callbackUrl: back })}>
              <GoogleGlyph size={16} /> Google bilan kirish
            </Button>
            <Button variant="secondary" onClick={() => signIn(undefined, { callbackUrl: back })}>Email bilan kirish</Button>
          </div>
        </Card>
      </PageShell>
    );
  }

  const ready = list.find((s) => s.id === done && s.connected);
  const order = [...list].sort((a, b) => (b.id === wanted) - (a.id === wanted));
  return (
    <PageShell title="Ulangan xizmatlar" back="/code" width="sm" hero={hero}>
      {ready && (
        <Callout icon={CircleCheck} tone="teal" title={`${ready.label} ulandi`}>
          Kod boʻlimiga qayting, ish oʻsha yerda davom etadi. Bu sahifani yopsangiz boʻladi.
        </Callout>
      )}
      {error && (
        <Callout icon={TriangleAlert} tone="red" title="Ulanmadi">
          {error}
        </Callout>
      )}
      {other && !ready && (
        <Callout icon={TriangleAlert} tone="gold" title="Bu brauzerda boshqa hisob ochiq">
          Hozir {email} hisobidasiz, ilovada esa boshqa hisob. Ulangan xizmat shu hisobda qoladi. Ilovadagi hisobga kirib, qaytadan bosing.
        </Callout>
      )}
      {!list.length ? (
        <EmptyState icon={Plug} title="Hozircha ulanadigan xizmat yoʻq" text="Tez orada shu yerda paydo boʻladi." />
      ) : (
        <Card className="divide-y divide-[var(--tg-border)] p-0">
          {order.map((s) => {
            const Icon = INFO[s.id]?.icon || Plug;
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5" data-testid={`service-${s.id}`} data-connected={s.connected}>
                <Icon size={20} className={`flex-shrink-0 ${s.connected ? 'text-[var(--tg-neon)]' : 'text-[var(--tg-text-3)]'}`} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-[15px] font-semibold">{s.label}</p>
                  <p className="mt-0.5 break-words text-[13px] leading-relaxed text-[var(--tg-text-3)]">{s.connected ? s.account || 'Ulangan' : INFO[s.id]?.text}</p>
                </div>
                {s.connected ? (
                  confirm === s.id ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" loading={busy === s.id} onClick={() => remove(s.id)} data-testid={`service-yes-${s.id}`}>Ha, uzilsin</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm('')}>Yoʻq</Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(s.id)} data-testid={`service-off-${s.id}`}>Uzish</Button>
                  )
                ) : (
                  <Button size="sm" variant={s.id === wanted || !wanted ? 'primary' : 'secondary'} loading={busy === s.id} disabled={Boolean(busy)} onClick={() => connect(s.id)} data-testid={`service-on-${s.id}`}>Ulash</Button>
                )}
              </div>
            );
          })}
        </Card>
      )}
      <p className="text-[13px] leading-relaxed text-[var(--tg-text-3)]">Parolingiz bizga koʻrinmaydi: ruxsatni Google yoki Notion sahifasining oʻzida berasiz. Ruxsat kaliti shifrlab saqlanadi va uzganingizda oʻchiriladi.</p>
    </PageShell>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Services />
    </Suspense>
  );
}
