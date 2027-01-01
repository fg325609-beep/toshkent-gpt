'use client';

// ============================================================
// TO'LOV KOMPONENTLARI (v2.5.0) — /tariflar sahifasi ham, chatdagi
// "Tariflar" oynasi (PlansModal) ham shu fayldan foydalanadi.
//
//  * PlanCard       — tarif kartasi (yangi dizayn)
//  * PaymentOptions — Payme / Click (tarif darhol yoqiladi) + zaxira:
//                     kartaga o'tkazma + CHEK rasmi (v2.6.0: admin Telegram'da
//                     bitta tugma bilan tasdiqlaydi); ovoz klonlash paketi ham;
//                     v2.6.0: ⭐ Telegram Stars (bot orqali, darhol yoqiladi)
//  * OrderStatus    — to'lov sahifasidan qaytgach natijani kutish
// ============================================================
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Sparkles, Zap, Crown, Flame, CreditCard, ChevronDown, ShieldCheck, Loader2, PartyPopper, XCircle, ImageUp, Star, Send } from 'lucide-react';
import { PLANS, PAYMENT_CARD, purchaseCheck } from '@/app/plans';
import { uzClock, uzDay } from '@/lib/plan-date';
import { showToast } from '@/lib/toast';
import BrandMark from '@/components/BrandMark';
import { imageToJpegDataUrl } from '@/lib/media-prep';
import { Icon3D } from '@/components/fx/effects';
import { useReveal } from '@/components/fx/reveal';
import { starsFor } from '@/lib/stars-price';

export const TIER_ICON = { lite: Sparkles, pro: Zap, max: Crown, promax: Flame };

// v2.8.0: tarif kartasi — 3D ikonka, 3D bo'lib "turib keladi", mashhur tarif nurlanadi.
const TIER_3D = { lite: 'lite', pro: 'pro', max: 'max', promax: 'promax' };
const TIER_GLOW = { lite: 'teal', pro: 'teal', max: 'violet', promax: 'gold' };

// v3.0.0: paid = { id, expiresAt } — hozir faol pullik tarif (/api/plan → paidPlan, expiresAt).
// Yuqoriroq tarif → "o'tish" (eskisi o'chadi), xuddi shu → "uzaytirish", pastrog'i → to'silgan.
export function PlanCard({ id, isCurrent, isFreeTier, trialStarting, onStartTrial, onOpenUpgrade, popular, index = 0, paid = null, expired = null, trialAvailable = true }) {
  const plan = PLANS[id];
  const [revealRef, shown] = useReveal();
  const buy = plan.paid ? purchaseCheck(paid, id) : null;

  return (
    <div
      // Ekranga kirganda kartalar birin-ketin "ag'darilib" chiqadi (AOS flip-up uslubi).
      ref={revealRef}
      data-reveal="flip-up"
      data-shown={shown ? '' : undefined}
      className={`tg-panel tg-panel-interactive relative flex flex-col p-5 ${isCurrent || popular ? 'tg-panel-accent' : ''} ${
        popular && !isCurrent ? 'tg-plan-popular' : ''
      }`}
      style={{ '--rd': `${120 + index * 110}ms` }}
    >
      {popular && !isCurrent && (
        <span className="tg-badge-glow absolute -top-2.5 right-4 rounded-full bg-[linear-gradient(120deg,#F6C860,#E4A93B_45%,#45C9BB)] px-2.5 py-0.5 text-[10.5px] font-bold text-[#0D0F14]">
          Eng ommabop
        </span>
      )}
      <div className="flex items-center gap-3">
        <Icon3D name={TIER_3D[id] || 'yulduz'} size={44} glow={TIER_GLOW[id] || 'gold'} priority />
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
          <>
            <span className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--tg-hover-strong)] text-[13px] font-semibold text-[var(--tg-text-2)]">
              <Check size={15} /> Joriy tarifingiz
            </span>
            {buy?.action === 'renew' && paid?.expiresAt && (
              <p className="text-center text-[11.5px] leading-snug text-[var(--tg-text-3)]" data-testid={`until-${id}`}>
                {uzDay(paid.expiresAt)}, soat {uzClock(paid.expiresAt)} gacha
              </p>
            )}
            {buy?.action === 'renew' && (
              <button type="button" onClick={() => onOpenUpgrade(id)} className="tg-btn tg-btn-ghost h-9 w-full text-[12.5px]" data-testid={`renew-${id}`}>
                <span>+1 oyga uzaytirish</span>
              </button>
            )}
          </>
        ) : buy?.action === 'blocked' ? (
          <span className="flex min-h-11 w-full items-center justify-center rounded-xl border border-dashed border-[var(--tg-border)] px-3 py-2 text-center text-[12px] leading-snug text-[var(--tg-text-3)]" data-testid={`blocked-${id}`}>
            {PLANS[buy.from]?.name} faol ({buy.until} gacha) — keyin olish mumkin
          </span>
        ) : plan.paid ? (
          <>
            <button type="button" onClick={() => onOpenUpgrade(id)} className="tg-btn tg-btn-primary h-11 w-full text-[14px]">
              <span className="relative">{buy?.action === 'upgrade' ? `${plan.name}ga oʻtish` : expired?.id === id ? `${plan.name} tarifini uzaytirish` : `${plan.name} tarifini olish`}</span>
            </button>
            {expired?.id === id && (
              <p className="text-center text-[11.5px] leading-snug text-[var(--tg-text-3)]" data-testid={`ended-${id}`}>
                Muddati {uzDay(expired.at)} kuni tugagan
              </p>
            )}
            {buy?.action === 'upgrade' && (
              <p className="text-center text-[11.5px] leading-snug text-[var(--tg-text-3)]">
                Hozirgi {PLANS[buy.from]?.name} oʻrniga beriladi — bugundan 1 oyga
              </p>
            )}
            {plan.trial && isFreeTier && trialAvailable && (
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

const PENDING_KEY = 'tg-pay-pending-v1';

function readPending(key) {
  try {
    const all = JSON.parse(localStorage.getItem(PENDING_KEY) || '{}');
    const v = all[key];
    // 7 kundan eski kutilayotgan so'rovni eslab qolmaymiz.
    return v && Date.now() - (v.at || 0) < 7 * 24 * 3600 * 1000 ? v.id : null;
  } catch {
    return null;
  }
}

function writePending(key, id) {
  try {
    const all = JSON.parse(localStorage.getItem(PENDING_KEY) || '{}');
    if (id) all[key] = { id, at: Date.now() };
    else delete all[key];
    localStorage.setItem(PENDING_KEY, JSON.stringify(all));
  } catch {}
}

/** Kartaga o'tkazma: karta raqami + chek rasmini yuklash + holatni kuzatish. */
function CardTransfer({ itemKey, payload, amountLabel, successText, onApproved }) {
  const [copied, setCopied] = useState(false);
  const [receipt, setReceipt] = useState(null); // data URL
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [requestId, setRequestId] = useState(null);
  const [status, setStatus] = useState(null); // pending | approved | rejected

  useEffect(() => {
    const id = readPending(itemKey);
    if (id) {
      setRequestId(id);
      setStatus('pending');
    }
  }, [itemKey]);

  useEffect(() => {
    if (!requestId || status !== 'pending') return undefined;
    let alive = true;
    let timer;
    const startedAt = Date.now();
    async function tick() {
      try {
        const r = await fetch(`/api/upgrade-request?id=${encodeURIComponent(requestId)}`, { cache: 'no-store' });
        if (r.status === 404) {
          writePending(itemKey, null);
          if (alive) {
            setRequestId(null);
            setStatus(null);
          }
          return;
        }
        const data = r.ok ? await r.json() : null;
        const st = data?.request?.status;
        if (alive && st && st !== 'pending') {
          setStatus(st);
          writePending(itemKey, null);
          if (st === 'approved') onApproved?.(data.request);
          return;
        }
      } catch {}
      if (alive && Date.now() - startedAt < 45 * 60 * 1000) timer = setTimeout(tick, 6000);
    }
    timer = setTimeout(tick, 2500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, status, itemKey]);

  async function copyCard() {
    try {
      await navigator.clipboard.writeText(PAYMENT_CARD.number.replace(/\s+/g, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  async function pickReceipt(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setPreparing(true);
    try {
      setReceipt(await imageToJpegDataUrl(file));
    } catch (err) {
      setError(err.message);
    } finally {
      setPreparing(false);
    }
  }

  async function submit() {
    if (!receipt) {
      setError('Avval chek rasmini (skrinshot) yuklang.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/upgrade-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, receipt }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.id) throw new Error(data?.error || 'Yuborib boʻlmadi — qayta urinib koʻring.');
      writePending(itemKey, data.id);
      setRequestId(data.id);
      setStatus('pending');
      setReceipt(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  if (status === 'approved') {
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center">
        <span className="tg-hero-icon tg-chip tg-chip-gold mb-3 h-14 w-14 rounded-2xl">
          <PartyPopper size={24} />
        </span>
        <p className="text-[16px] font-bold">
          <span className="tg-gradient-text">Toʻlov tasdiqlandi!</span>
        </p>
        <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">{successText}</p>
      </div>
    );
  }

  if (status === 'pending') {
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center" data-testid="pay-pending">
        <BrandMark size={44} variant="hero" thinking />
        <p className="mt-3 text-[15px] font-semibold">Chek yuborildi — tekshirilmoqda</p>
        <p className="mt-1 max-w-sm text-[13px] text-[var(--tg-text-3)]">
          Admin chekni koʻrib tasdiqlaydi (odatda bir necha daqiqa, 24 soatgacha). Shu sahifa oʻzi yangilanadi — yopib ketsangiz ham boʻladi.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 px-4 py-4">
      {status === 'rejected' && (
        <p className="rounded-xl bg-[rgba(248,113,113,0.1)] px-3 py-2 text-[12.5px] text-[#F87171]">
          Oldingi chek tasdiqlanmadi. Toʻlov aniq oʻtganiga ishonch hosil qilib, chekni qayta yuboring yoki «Taklif va shikoyat» orqali yozing.
        </p>
      )}
      <ol className="space-y-2.5 text-[13px] text-[var(--tg-text-2)]">
        <li className="flex gap-2.5">
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-hover-strong)] text-[11px] font-bold">1</span>
          <span>
            Quyidagi kartaga <b className="text-[var(--tg-text-1)]">{amountLabel}</b> oʻtkazing.
          </span>
        </li>
        <li className="flex gap-2.5">
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-hover-strong)] text-[11px] font-bold">2</span>
          <span>Toʻlov chekining skrinshotini yuklang va yuboring — admin tasdiqlashi bilan avtomatik yoqiladi.</span>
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

      <label
        className={`flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed px-4 py-3 transition hover:bg-[var(--tg-hover)] ${
          receipt ? 'border-[rgba(47,158,150,0.6)]' : 'border-[var(--tg-border-strong)]'
        }`}
      >
        {receipt ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={receipt} alt="Chek" className="h-14 w-14 flex-shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="tg-chip tg-chip-teal h-14 w-14 flex-shrink-0 rounded-xl">{preparing ? <Loader2 size={20} className="animate-spin" /> : <ImageUp size={22} />}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{receipt ? 'Chek tayyor' : 'Chek rasmini yuklash'}</span>
          <span className="block text-[12px] text-[var(--tg-text-3)]">{receipt ? 'Boshqa rasm tanlash uchun bosing' : 'Bank ilovasidagi toʻlov skrinshoti'}</span>
        </span>
        <input type="file" accept="image/*" className="sr-only" onChange={pickReceipt} data-testid="receipt-input" />
      </label>

      <button type="button" onClick={submit} disabled={sending || preparing || !receipt} className="tg-btn tg-btn-primary h-11 w-full text-[14px] disabled:opacity-60">
        {sending ? <Loader2 size={16} className="animate-spin" /> : null}
        <span className="relative">{sending ? 'Yuborilmoqda…' : 'Toʻladim — chekni yuborish'}</span>
      </button>
      {error && <p className="text-center text-[12px] text-[#F87171]">{error}</p>}
    </div>
  );
}

/** v2.6.0: ⭐ Telegram Stars — bot orqali to'lov, sahifa natijani o'zi kutadi. */
function StarsPay({ payload, stars, amount, successText, onApproved }) {
  const [phase, setPhase] = useState('idle'); // idle | opening | waiting | paid
  const [link, setLink] = useState(null); // { url, token }
  const [error, setError] = useState('');

  useEffect(() => {
    if (phase !== 'waiting' || !link?.token) return undefined;
    let alive = true;
    let timer;
    const started = Date.now();
    async function tick() {
      try {
        const r = await fetch(`/api/stars?token=${encodeURIComponent(link.token)}`, { cache: 'no-store' });
        const d = await r.json().catch(() => null);
        if (!alive) return;
        if (d?.status === 'paid') {
          setPhase('paid');
          onApproved?.(d);
          return;
        }
        if (r.status === 404) {
          setPhase('idle');
          setError('Toʻlov havolasi eskirdi — qaytadan bosing.');
          return;
        }
      } catch {}
      if (alive && Date.now() - started < 31 * 60 * 1000) timer = setTimeout(tick, 4000);
    }
    timer = setTimeout(tick, 3000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [phase, link, onApproved]);

  async function start() {
    setError('');
    setPhase('opening');
    // Oyna darhol (bosish paytida) ochiladi — aks holda brauzer bloklashi mumkin.
    const win = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const res = await fetch('/api/stars', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) throw new Error(data?.error || 'Toʻlovni boshlab boʻlmadi');
      setLink({ url: data.url, token: data.token });
      if (win) win.location.href = data.url;
      setPhase('waiting');
    } catch (err) {
      if (win) win.close();
      setError(err.message);
      setPhase('idle');
    }
  }

  if (phase === 'paid') {
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center" data-testid="stars-paid">
        <span className="tg-hero-icon tg-chip tg-chip-gold mb-3 h-14 w-14 rounded-2xl">
          <PartyPopper size={24} />
        </span>
        <p className="text-[16px] font-bold">
          <span className="tg-gradient-text">Toʻlov qabul qilindi!</span>
        </p>
        <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">{successText}</p>
      </div>
    );
  }

  if (phase === 'waiting') {
    return (
      <div className="flex flex-col items-center px-4 py-6 text-center" data-testid="stars-waiting">
        <BrandMark size={44} variant="hero" thinking />
        <p className="mt-3 text-[15px] font-semibold">Telegram’da toʻlovni tasdiqlang</p>
        <p className="mt-1 max-w-sm text-[13px] text-[var(--tg-text-3)]">
          Botda «{stars} ⭐ toʻlash» tugmasini bosing. Toʻlov oʻtishi bilan shu sahifa oʻzi yangilanadi.
        </p>
        {link?.url && (
          <a href={link.url} target="_blank" rel="noopener noreferrer" className="tg-btn tg-btn-secondary mt-4 h-10 px-4 text-[13px]">
            <Send size={15} /> Telegram’ni ochish
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 px-4 py-4">
      <p className="text-[13px] text-[var(--tg-text-2)]">
        Narx oʻsha — <b className="text-[var(--tg-text-1)]">{amount.toLocaleString('ru-RU')} soʻm</b>, Stars’da{' '}
        <b className="text-[var(--tg-text-1)]">{stars} ⭐</b>. Toʻlov Telegram ichida oʻtadi va darhol hisoblanadi — admin kutilmaydi.
      </p>
      <button type="button" onClick={start} disabled={phase === 'opening'} className="tg-btn tg-btn-primary h-11 w-full text-[14px] disabled:opacity-60" data-testid="stars-start">
        {phase === 'opening' ? <Loader2 size={16} className="animate-spin" /> : <Star size={16} />}
        <span className="relative">{`Telegram’da ${stars} ⭐ toʻlash`}</span>
      </button>
      {error && <p className="text-center text-[12px] text-[#F87171]">{error}</p>}
    </div>
  );
}

/**
 * To'lov oynasi.
 *  planId  — tarif (Payme / Click ulangan bo'lsa ular birinchi; zaxira — karta + chek)
 *  product — 'voice': ovoz klonlash paketi (Stars yoki karta + chek); pack = { price, credits }
 *  onApproved(request) — karta to'lovi tasdiqlanganda (sahifa ochiq bo'lsa)
 * (v2.5.0 dagi manualStatus/onManualSubmit endi kerak emas — karta oqimi shu yerda.)
 */
export function PaymentOptions({ planId, product, pack, onBack, onApproved }) {
  const isVoice = product === 'voice';
  const plan = isVoice ? null : PLANS[planId];
  const [methods, setMethods] = useState(null);
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(null); // 'card' | 'stars' | null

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

  // Payme/Click faqat tariflar uchun; ovoz paketi — Stars yoki karta.
  const online = !isVoice && Boolean(methods?.payme || methods?.click);
  const starsOn = Boolean(methods?.stars);
  const current = open ?? (methods && !online ? 'card' : null);
  const showCard = current === 'card';
  const toggle = (k) => setOpen(current === k ? 'none' : k);
  const amount = isVoice ? Number(pack?.price || 0) : plan.priceAmount;
  const stars = starsOn ? starsFor(amount, methods.stars.rate) : 0;
  const successText = isVoice ? `${pack?.credits || 10} ta klon ovoz hisobingizga qoʻshildi.` : `${plan.name} tarifi yoqildi — 1 oy davomida foydalaning.`;
  const title = isVoice ? 'Ovoz klonlash paketi' : plan.name;
  const subtitle = isVoice ? `${pack?.credits || 10} ta klon ovozli audio · muddatsiz` : '1 oylik obuna';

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

  return (
    <div className="space-y-4">
      <div className="tg-panel tg-panel-accent flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Icon3D name={isVoice ? 'ovoz' : TIER_3D[planId] || 'yulduz'} size={46} glow={isVoice ? 'violet' : TIER_GLOW[planId] || 'gold'} priority />
          <div>
            <p className="text-[15px] font-bold">{title}</p>
            <p className="text-[12px] text-[var(--tg-text-3)]">{subtitle}</p>
          </div>
        </div>
        <p className="text-right text-[20px] font-extrabold leading-tight">
          {amount.toLocaleString('ru-RU')}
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

      {methods && starsOn && (
        <div className="tg-group">
          <button type="button" onClick={() => toggle('stars')} className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left" data-testid="stars-row">
            <span className="tg-chip tg-chip-gold h-[34px] w-[34px]">
              <Star size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium">Telegram Stars — {stars} ⭐</span>
              <span className="block text-[12px] text-[var(--tg-text-3)]">Telegram ichida, darhol yoqiladi</span>
            </span>
            <ChevronDown size={16} className={`text-[var(--tg-text-4)] transition ${current === 'stars' ? 'rotate-180' : ''}`} />
          </button>
          {current === 'stars' && (
            <StarsPay payload={isVoice ? { product: 'voice' } : { plan: planId }} stars={stars} amount={amount} successText={successText} onApproved={onApproved} />
          )}
        </div>
      )}

      {methods && (
        <div className="tg-group">
          {(online || starsOn) && (
            <button
              type="button"
              onClick={() => toggle('card')}
              className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <span className="tg-chip tg-chip-slate h-[34px] w-[34px]">
                <CreditCard size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium">Kartaga oʻtkazma + chek</span>
                <span className="block text-[12px] text-[var(--tg-text-3)]">Admin chekni koʻrib tasdiqlaydi</span>
              </span>
              <ChevronDown size={16} className={`text-[var(--tg-text-4)] transition ${showCard ? 'rotate-180' : ''}`} />
            </button>
          )}
          {showCard && (
            <CardTransfer
              itemKey={isVoice ? 'voice' : `plan:${planId}`}
              payload={isVoice ? { product: 'voice' } : { plan: planId }}
              amountLabel={`${amount.toLocaleString('ru-RU')} soʻm`}
              successText={successText}
              onApproved={onApproved}
            />
          )}
        </div>
      )}

      {onBack && (
        <button type="button" onClick={onBack} className="tg-btn tg-btn-ghost h-9 w-full text-[12.5px]">
          {isVoice ? '← Orqaga' : '← Boshqa tarifni tanlash'}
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
