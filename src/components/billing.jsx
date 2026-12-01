'use client';

// ============================================================
// TO'LOV KOMPONENTLARI (v2.5.0) — /tariflar sahifasi ham, chatdagi
// "Tariflar" oynasi (PlansModal) ham shu fayldan foydalanadi.
//
//  * PlanCard       — tarif kartasi (yangi dizayn)
//  * PaymentOptions — Payme / Click (tarif darhol yoqiladi) + zaxira:
//                     kartaga o'tkazma (admin tasdiqlaydi)
//  * OrderStatus    — to'lov sahifasidan qaytgach natijani kutish
// ============================================================
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Sparkles, Zap, Crown, Flame, CreditCard, ChevronDown, ShieldCheck, Loader2, PartyPopper, XCircle } from 'lucide-react';
import { PLANS, PAYMENT_CARD } from '@/app/plans';
import { showToast } from '@/lib/toast';
import BrandMark from '@/components/BrandMark';

export const TIER_ICON = { lite: Sparkles, pro: Zap, max: Crown, promax: Flame };
const TIER_TONE = { lite: 'slate', pro: 'teal', max: 'violet', promax: 'gold' };

export function PlanCard({ id, isCurrent, isFreeTier, trialStarting, onStartTrial, onOpenUpgrade, popular }) {
  const plan = PLANS[id];
  const TierIcon = TIER_ICON[id];

  return (
    <div
      className={`tg-panel tg-panel-interactive relative flex flex-col p-5 ${isCurrent || popular ? 'tg-panel-accent' : ''}`}
    >
      {popular && !isCurrent && (
        <span className="absolute -top-2.5 right-4 rounded-full bg-[linear-gradient(120deg,#E4A93B,#2F9E96)] px-2.5 py-0.5 text-[10.5px] font-bold text-[#0D0F14] shadow-[var(--tg-shadow-md)]">
          Eng ommabop
        </span>
      )}
      <div className="flex items-center gap-3">
        <span className={`tg-chip tg-chip-${TIER_TONE[id] || 'gold'} h-10 w-10 rounded-xl`}>
          <TierIcon size={19} />
        </span>
        <div className="min-w-0">
          <p className="text-[16px] font-bold leading-tight">{plan.name}</p>
          <p className="truncate text-[12px] text-[var(--tg-text-3)]">{plan.tagline}</p>
        </div>
      </div>

      <p className="mt-4 text-[28px] font-extrabold leading-none tracking-tight">
        {plan.priceAmount === 0 ? (
          <span className="tg-gradient-text">Bepul</span>
        ) : (
          <>
            {plan.priceAmount.toLocaleString('ru-RU')}
            <span className="text-[13px] font-medium text-[var(--tg-text-3)]"> soʻm / oy</span>
          </>
        )}
      </p>

      <ul className="mt-4 flex-1 space-y-2">
        {plan.featuresIntro && <li className="text-[12px] font-medium text-[var(--tg-text-3)]">{plan.featuresIntro}</li>}
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-[13px] text-[var(--tg-text-2)]">
            <span className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-[rgba(47,158,150,0.16)] text-[var(--tg-teal)]">
              <Check size={11} strokeWidth={3} />
            </span>
            <span>{f}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-2">
        {isCurrent ? (
          <span className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--tg-hover-strong)] text-[13px] font-semibold text-[var(--tg-text-2)]">
            <Check size={15} /> Joriy tarifingiz
          </span>
        ) : plan.paid ? (
          <>
            <button type="button" onClick={() => onOpenUpgrade(id)} className="tg-btn tg-btn-primary h-11 w-full text-[14px]">
              <span className="relative">{plan.name} tarifini olish</span>
            </button>
            {plan.trial && isFreeTier && (
              <button
                type="button"
                onClick={() => onStartTrial(id)}
                disabled={trialStarting}
                className="tg-btn tg-btn-ghost h-9 w-full text-[12.5px]"
              >
                {trialStarting ? <Loader2 size={14} className="animate-spin" /> : null}
                <span>Avval bepul sinab koʻring</span>
              </button>
            )}
          </>
        ) : (
          <span className="flex h-11 w-full items-center justify-center rounded-xl border border-[var(--tg-border)] text-[13px] font-medium text-[var(--tg-text-3)]">
            Doim mavjud
          </span>
        )}
      </div>
    </div>
  );
}

function ProviderButton({ provider, busy, disabled, onClick }) {
  const isPayme = provider === 'payme';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="tg-btn tg-btn-secondary h-14 w-full justify-between px-4 text-left disabled:opacity-60"
    >
      <span className="flex items-center gap-3">
        <span
          className="flex h-9 min-w-[70px] items-center justify-center rounded-lg px-2 text-[15px] font-extrabold tracking-tight text-white"
          style={{ background: isPayme ? 'linear-gradient(135deg,#33CCCC,#00A3A3)' : 'linear-gradient(135deg,#2F80ED,#0057D9)' }}
        >
          {isPayme ? 'payme' : 'CLICK'}
        </span>
        <span>
          <span className="block text-[14px] font-semibold">{isPayme ? 'Payme orqali' : 'Click orqali'}</span>
          <span className="block text-[11.5px] font-normal text-[var(--tg-text-3)]">Uzcard · Humo · Visa · Mastercard</span>
        </span>
      </span>
      {busy ? <Loader2 size={16} className="animate-spin text-[var(--tg-text-3)]" /> : <ChevronDown size={16} className="-rotate-90 text-[var(--tg-text-4)]" />}
    </button>
  );
}

/**
 * planId — tanlangan tarif. manualStatus/onManualSubmit — eski "kartaga
 * o'tkazma" oqimi (admin tasdiqlaydi). Payme/Click ulangan bo'lsa ular
 * birinchi turadi va tarif to'lovdan so'ng darhol yoqiladi.
 */
export function PaymentOptions({ planId, manualStatus, onManualSubmit, onBack }) {
  const plan = PLANS[planId];
  const [methods, setMethods] = useState(null);
  const [busy, setBusy] = useState(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/billing/methods', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => alive && setMethods(m || { payme: false, click: false }))
      .catch(() => alive && setMethods({ payme: false, click: false }));
    return () => {
      alive = false;
    };
  }, []);

  const online = Boolean(methods?.payme || methods?.click);
  const showCard = cardOpen || (methods && !online);

  async function pay(provider) {
    setBusy(provider);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planId, provider }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) throw new Error(data?.error || "Toʻlovni boshlab boʻlmadi");
      window.location.href = data.url;
    } catch (err) {
      showToast(err.message, 'error');
      setBusy(null);
    }
  }

  async function copyCard() {
    try {
      await navigator.clipboard.writeText(PAYMENT_CARD.number.replace(/\s+/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  if (manualStatus === 'sent') {
    return (
      <div className="tg-panel flex flex-col items-center px-5 py-8 text-center">
        <span className="tg-chip tg-chip-teal mb-3 h-12 w-12 rounded-2xl">
          <Check size={22} />
        </span>
        <p className="text-[15px] font-semibold">Soʻrovingiz yuborildi!</p>
        <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">Toʻlov tekshirilgach, {plan.name} tarifi 24 soat ichida faollashadi.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="tg-panel tg-panel-accent flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className={`tg-chip tg-chip-${TIER_TONE[planId] || 'gold'} h-10 w-10 rounded-xl`}>
            {(() => {
              const I = TIER_ICON[planId] || Sparkles;
              return <I size={19} />;
            })()}
          </span>
          <div>
            <p className="text-[15px] font-bold">{plan.name}</p>
            <p className="text-[12px] text-[var(--tg-text-3)]">1 oylik obuna</p>
          </div>
        </div>
        <p className="text-right text-[20px] font-extrabold leading-tight">
          {plan.priceAmount.toLocaleString('ru-RU')}
          <span className="block text-[11px] font-medium text-[var(--tg-text-3)]">soʻm</span>
        </p>
      </div>

      {!methods && (
        <div className="flex items-center justify-center gap-2 py-4 text-[13px] text-[var(--tg-text-3)]">
          <Loader2 size={15} className="animate-spin" /> Toʻlov usullari yuklanmoqda…
        </div>
      )}

      {online && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 px-1 text-[12px] font-semibold text-[var(--tg-teal)]">
            <ShieldCheck size={14} /> Onlayn toʻlov — tarif toʻlovdan soʻng darhol yoqiladi
          </p>
          {methods.payme && <ProviderButton provider="payme" busy={busy === 'payme'} disabled={Boolean(busy)} onClick={() => pay('payme')} />}
          {methods.click && <ProviderButton provider="click" busy={busy === 'click'} disabled={Boolean(busy)} onClick={() => pay('click')} />}
          {methods.paymeTest && <p className="px-1 text-[11px] text-[var(--tg-gold)]">Payme sinov (test) rejimida.</p>}
        </div>
      )}

      {methods && (
        <div className="tg-group">
          {online && (
            <button
              type="button"
              onClick={() => setCardOpen((v) => !v)}
              className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span className="tg-chip tg-chip-slate h-[34px] w-[34px]">
                <CreditCard size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">Kartaga oʻtkazma</span>
                <span className="block text-[12px] text-[var(--tg-text-3)]">Qoʻlda tasdiqlanadi (24 soatgacha)</span>
              </span>
              <ChevronDown size={16} className={`text-[var(--tg-text-4)] transition ${showCard ? 'rotate-180' : ''}`} />
            </button>
          )}
          {showCard && (
            <div className="space-y-4 px-4 py-4">
              <ol className="space-y-2.5 text-[13px] text-[var(--tg-text-2)]">
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-hover-strong)] text-[11px] font-bold">1</span>
                  <span>
                    Quyidagi kartaga <b className="text-[var(--tg-text-1)]">{plan.priceLabel}</b> oʻtkazing.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-hover-strong)] text-[11px] font-bold">2</span>
                  <span>«Toʻladim» tugmasini bosing — admin tekshirib, tarifni yoqadi.</span>
                </li>
              </ol>
              <div className="relative overflow-hidden rounded-2xl p-4 text-white shadow-[var(--tg-shadow-md)]" style={{ background: 'linear-gradient(135deg,#1F2937,#0F172A 55%,#134E4A)' }}>
                <div className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-[rgba(228,169,59,0.25)] blur-2xl" />
                <p className="text-[11px] uppercase tracking-[0.16em] text-white/60">{PAYMENT_CARD.bank}</p>
                <p className="mt-3 font-mono text-[18px] font-semibold tracking-[0.12em]">{PAYMENT_CARD.number}</p>
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[12px] text-white/70">{PAYMENT_CARD.holder}</p>
                  <button type="button" onClick={copyCard} className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[12px] font-medium backdrop-blur transition hover:bg-white/20">
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Nusxalandi' : 'Nusxalash'}
                  </button>
                </div>
              </div>
              <button type="button" onClick={onManualSubmit} disabled={manualStatus === 'sending'} className="tg-btn tg-btn-primary h-11 w-full text-[14px]">
                {manualStatus === 'sending' ? <Loader2 size={16} className="animate-spin" /> : null}
                <span className="relative">{manualStatus === 'sending' ? 'Yuborilmoqda…' : 'Toʻladim'}</span>
              </button>
              {manualStatus === 'error' && <p className="text-center text-[12px] text-[#F87171]">Xatolik yuz berdi, qayta urinib koʻring.</p>}
            </div>
          )}
        </div>
      )}

      {onBack && (
        <button type="button" onClick={onBack} className="tg-btn tg-btn-ghost h-9 w-full text-[12.5px]">
          ← Boshqa tarifni tanlash
        </button>
      )}
    </div>
  );
}

/** To'lov sahifasidan /tariflar?order=<id> ga qaytilganda — natijani kutadi. */
export function OrderStatus({ orderId, onDone }) {
  const [order, setOrder] = useState(null);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    let alive = true;
    const startedAt = Date.now();
    async function tick() {
      try {
        const r = await fetch(`/api/billing/order?id=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
        const data = r.ok ? await r.json() : null;
        if (!alive) return;
        if (data) setOrder(data);
        if (data?.status === 'paid' || data?.status === 'cancelled') {
          onDone?.(data);
          return;
        }
      } catch {}
      if (Date.now() - startedAt > 3 * 60 * 1000) {
        if (alive) setGaveUp(true);
        return;
      }
      setTimeout(() => alive && tick(), 2000);
    }
    tick();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (order?.status === 'paid') {
    return (
      <div className="tg-panel tg-panel-accent flex flex-col items-center px-6 py-10 text-center">
        <span className="tg-hero-icon tg-chip tg-chip-gold mb-4 h-16 w-16 rounded-2xl">
          <PartyPopper size={28} />
        </span>
        <p className="text-[20px] font-bold">
          <span className="tg-gradient-text">Toʻlov qabul qilindi!</span>
        </p>
        <p className="mt-1.5 text-[14px] text-[var(--tg-text-3)]">
          {order.planName} tarifi yoqildi — 1 oy davomida barcha imkoniyatlardan foydalaning.
        </p>
        <Link href="/" className="tg-btn tg-btn-primary mt-6 h-11 px-6 text-[14px]">
          <span className="relative">Suhbatni boshlash</span>
        </Link>
      </div>
    );
  }
  if (order?.status === 'cancelled') {
    return (
      <div className="tg-panel flex flex-col items-center px-6 py-10 text-center">
        <span className="tg-chip tg-chip-red mb-4 h-14 w-14 rounded-2xl">
          <XCircle size={26} />
        </span>
        <p className="text-[17px] font-semibold">Toʻlov amalga oshmadi</p>
        <p className="mt-1 text-[13.5px] text-[var(--tg-text-3)]">Hisobingizdan pul yechilmadi. Qayta urinib koʻrishingiz mumkin.</p>
      </div>
    );
  }
  return (
    <div className="tg-panel flex flex-col items-center px-6 py-10 text-center">
      <BrandMark size={56} variant="hero" thinking />
      <p className="mt-4 text-[16px] font-semibold">{gaveUp ? 'Toʻlov hali tasdiqlanmadi' : 'Toʻlov tasdiqlanmoqda…'}</p>
      <p className="mt-1 max-w-sm text-[13px] text-[var(--tg-text-3)]">
        {gaveUp
          ? 'Toʻlov tizimidan javob kechikmoqda. Pul yechilgan boʻlsa, tarif bir necha daqiqada avtomatik yoqiladi — sahifani keyinroq yangilang.'
          : 'Toʻlov tizimidan tasdiq kutilyapti — odatda bir necha soniya.'}
      </p>
    </div>
  );
}
