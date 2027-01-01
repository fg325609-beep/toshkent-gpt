'use client';

import { X, Clock } from 'lucide-react';
import { PLANS, PLAN_ORDER } from '@/app/plans';
import { formatTime } from '@/lib/format';
import { PlanCard, PaymentOptions } from '@/components/billing';

// ============================================================
// "Tariflar" oynasi (chat ichida limitga yetilganda ochiladi) — 3 ko'rinish:
//  - list:        barcha tariflar kartalar shaklida
//  - trial-ended: bepul sinov limiti tugaganda
//  - pay:         to'lov — Payme / Click (darhol) yoki kartaga o'tkazma + chek
// v2.5.0: kartalar va to'lov /tariflar sahifasi bilan UMUMIY komponentlar.
// ============================================================
export default function PlansModal({
  open,
  onClose,
  view,
  currentPlanId,
  paid = null,
  expired = null,
  trialAvailable = true,
  paymentPlanId,
  trialEndInfo,
  trialStarting,
  onStartTrial,
  onOpenUpgrade,
  onGoToPayFromTrialEnd,
  onBackToList,
}) {
  if (!open) return null;

  const title = view === 'list' ? 'Tariflar' : view === 'trial-ended' ? 'Sinov vaqti tugadi' : `${PLANS[paymentPlanId].name} tarifiga oʻtish`;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="tg-fade-in absolute inset-0 bg-[var(--tg-overlay)] backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={`tg-pop-in relative max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-[var(--tg-border)] bg-[var(--tg-bg)] shadow-[var(--tg-shadow-lg)] tg-scroll sm:rounded-3xl ${
          view === 'list' ? 'sm:max-w-5xl' : 'sm:max-w-md'
        }`}
      >
        <div className="tg-glass sticky top-0 z-10 flex items-center justify-between border-b border-[var(--tg-border)] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Yopish" className="tg-iconbtn flex h-8 w-8 items-center justify-center rounded-lg">
            <X size={16} />
          </button>
        </div>

        <div className="p-5">
          {view === 'trial-ended' && trialEndInfo && (
            <TrialEndedView trialEndInfo={trialEndInfo} onGoToPay={onGoToPayFromTrialEnd} onClose={onClose} />
          )}

          {view === 'list' && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PLAN_ORDER.map((id) => (
                <PlanCard
                  key={id}
                  id={id}
                  popular={id === 'max'}
                  isCurrent={(currentPlanId || 'lite') === id}
                  isFreeTier={(currentPlanId || 'lite') === 'lite'}
                  trialStarting={trialStarting}
                  onStartTrial={onStartTrial}
                  onOpenUpgrade={onOpenUpgrade}
                  paid={paid}
                  expired={expired}
                  trialAvailable={trialAvailable}
                />
              ))}
            </div>
          )}

          {view === 'pay' && (
            <PaymentOptions planId={paymentPlanId} onBack={onBackToList} />
          )}
        </div>
      </div>
    </div>
  );
}

function TrialEndedView({ trialEndInfo, onGoToPay, onClose }) {
  return (
    <div className="flex flex-col items-center text-center">
      <span className="tg-hero-icon tg-chip tg-chip-gold mb-4 h-14 w-14 rounded-2xl">
        <Clock size={26} />
      </span>
      <p className="text-[15px] font-semibold">{PLANS[trialEndInfo.planId]?.name || 'Pro'} bepul sinovi limitiga yetdingiz</p>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">
        Soat <b className="text-[var(--tg-text-1)]">{formatTime(trialEndInfo.unlockAt)}</b>da yana bepul sinab koʻrishingiz mumkin. Yoki hoziroq
        sotib olib, cheklovsiz foydalaning.
      </p>
      <button onClick={() => onGoToPay(trialEndInfo.planId || 'pro')} className="tg-btn tg-btn-primary mt-5 h-11 w-full text-[14px]">
        <span className="relative">Hoziroq sotib olish</span>
      </button>
      <button onClick={onClose} className="tg-btn tg-btn-ghost mt-2 h-9 w-full text-[12.5px]">
        Kutib turaman
      </button>
    </div>
  );
}
