'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Crown, ShieldCheck, Zap, RefreshCcw } from 'lucide-react';
import { PLANS, PLAN_ORDER } from '@/app/plans';
import { showToast } from '@/lib/toast';
import { PageShell, PageHero, PageLoader, Callout } from '@/components/ui/kit';
import { PlanCard, PaymentOptions, OrderStatus } from '@/components/billing';
import { OrbitStreak } from '@/components/fx/effects';

// ============================================================
// "Tariflar" (v2.5.0 — yangi dizayn + avtomatik to'lov).
// Ko'rinishlar: tariflar ro'yxati → to'lov (Payme / Click / karta) →
// to'lovdan qaytgach (?order=<id>) natija.
// ============================================================
export default function TariflarPage() {
  const { status } = useSession();
  const router = useRouter();

  const [planInfo, setPlanInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('list'); // list | pay | order
  const [paymentPlanId, setPaymentPlanId] = useState('pro');
  const [trialStarting, setTrialStarting] = useState(false);
  const [orderId, setOrderId] = useState(null);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  // To'lov sahifasidan qaytish (?order=...) yoki to'g'ridan-to'g'ri tarif (?plan=pro).
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const order = sp.get('order');
      const plan = sp.get('plan');
      if (order && /^\d{6,24}$/.test(order)) {
        setOrderId(order);
        setView('order');
      } else if (plan && PLANS[plan]?.paid) {
        setPaymentPlanId(plan);
        setView('pay');
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/plan')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setPlanInfo(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [status]);

  async function startTrial(planId) {
    setTrialStarting(true);
    try {
      const res = await fetch('/api/start-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planId }),
      });
      if (!res.ok) throw new Error((await res.json())?.error || 'Xato');
      setPlanInfo({
        id: planId,
        name: PLANS[planId].name,
        mode: 'trial',
        limit: PLANS[planId].trial.limit,
        used: 0,
        remaining: PLANS[planId].trial.limit,
        resetAt: null,
      });
      showToast(`${PLANS[planId].name} bepul sinovi boshlandi! 🎉`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTrialStarting(false);
    }
  }

  function openUpgrade(planId) {
    setPaymentPlanId(planId);
    setView('pay');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function refreshPlan() {
    fetch('/api/plan')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setPlanInfo(data))
      .catch(() => {});
  }

  if (status !== 'authenticated' || loading) return <PageLoader label="Tariflar yuklanmoqda…" />;

  const currentId = planInfo?.id || 'lite';

  if (view === 'order' && orderId) {
    return (
      <PageShell title="Toʻlov natijasi" subtitle="ToshkentGPT obunasi" back="/tariflar" width="sm">
        <OrderStatus orderId={orderId} onDone={(o) => o.status === 'paid' && fetch('/api/plan').then((r) => r.json()).then(setPlanInfo).catch(() => {})} />
      </PageShell>
    );
  }

  if (view === 'pay') {
    return (
      <PageShell title={`${PLANS[paymentPlanId].name} tarifiga oʻtish`} subtitle="Xavfsiz toʻlov" back="/tariflar" width="sm">
        <PaymentOptions planId={paymentPlanId} onBack={() => setView('list')} onApproved={refreshPlan} />
      </PageShell>
    );
  }

  return (
    <PageShell title="Tariflar" subtitle="Oʻzingizga mos rejani tanlang" back="/" width="lg">
      <PageHero
        icon={Crown} icon3d="max"
        title="Koʻproq imkoniyat, kamroq cheklov"
        text="Kuchliroq AI modeli, internetdan qidiruv, uzun javoblar va katta kunlik limit. Istalgan vaqt tarifni almashtirishingiz mumkin."
      />

      <OrbitStreak className="tg-orbit-lg" rx={51} ry={46} tilt={-4} duration={7}>
        <div className="grid grid-cols-1 gap-4 [perspective:1200px] sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_ORDER.map((id, i) => (
          <PlanCard
            key={id}
            index={i}
            id={id}
            popular={id === 'max'}
            isCurrent={currentId === id}
            isFreeTier={currentId === 'lite'}
            trialStarting={trialStarting}
            onStartTrial={startTrial}
            onOpenUpgrade={openUpgrade}
            paid={planInfo ? { id: planInfo.paidPlan, expiresAt: planInfo.expiresAt } : null}
            expired={planInfo?.expired || null}
            trialAvailable={planInfo?.trialAvailable !== false}
          />
        ))}
        </div>
      </OrbitStreak>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Callout icon={ShieldCheck} tone="teal" title="Xavfsiz toʻlov">
          Payme, Click yoki kartaga oʻtkazma + chek — karta maʼlumotlaringiz bizga kelmaydi.
        </Callout>
        <Callout icon={Zap} tone="gold" title="Darhol yoqiladi">
          Onlayn toʻlovdan soʻng tarif bir necha soniyada faollashadi.
        </Callout>
        <Callout icon={RefreshCcw} tone="violet" title="Majburiyatsiz">
          Obuna avtomatik yechilmaydi — har oy oʻzingiz uzaytirasiz.
        </Callout>
      </div>
    </PageShell>
  );
}
