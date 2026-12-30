'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Crown, Download, Laptop, Lock, LogIn, RotateCcw, X } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import ModeSwitch from '@/components/ModeSwitch';
import DownloadOverlay from '@/components/download/DownloadOverlay';
import { detectMacArch, detectOS, FILE_NAME, FILE_OS, OPEN_HINT, primaryFileKey } from '@/components/download/os';
import { PLANS } from '@/app/plans';

// ============================================================
// v3.2.0: Kod bo'limining eshigi.
//   signin   — kirilmagan;
//   pro      — «Proga obuna bo'ling»: obunasiz bo'lim ochilmaydi;
//   download — Pro bor, lekin kompyuter ilovasi yo'q: avval yuklab olish
//              (yoki shu brauzerning o'zida, kompyuter kuchi bilan davom etish).
// CodeLockDialog — Chat'da Code bosilganda chiqadigan oyna (sahifa almashmaydi).
// ============================================================

const price = PLANS.pro.priceLabel.replace("so'm", 'soʻm');

const POINTS = ['Fayllarni saralaydi, ilova va sozlamalarni ochadi', 'Kompyuter nega sekinligini topib beradi', 'Video, oʻyin va sayt yasaydi', 'Oddiy soʻz bilan yozasiz — kod bilish shart emas'];

function Points() {
  return (
    <ul className="mx-auto mt-5 w-fit space-y-2 text-left text-[14px] text-[var(--tg-text-2)]">
      {POINTS.map((p) => (
        <li key={p} className="flex items-start gap-2.5">
          <Check size={16} strokeWidth={2.6} className="mt-[3px] flex-shrink-0 text-[var(--tg-neon)]" /> {p}
        </li>
      ))}
    </ul>
  );
}

const Badge = ({ icon: I }) => (
  <span className="tg-gate-badge mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-[22px]">
    <I size={30} strokeWidth={1.8} />
  </span>
);

export function CodeLockDialog({ trial = false, onUpgrade, onClose }) {
  const btnRef = useRef(null);
  useEffect(() => {
    btnRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="tg-fade-in fixed inset-0 z-50 flex items-end justify-center bg-[var(--tg-overlay)] backdrop-blur-[2px] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="code-lock-title" onClick={onClose} data-testid="code-lock">
      <div className="tg-pop-in relative w-full rounded-t-3xl border border-[var(--tg-border)] bg-[var(--tg-bg)] px-6 pb-7 pt-8 text-center shadow-[var(--tg-shadow-lg)] sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Yopish" className="tg-iconbtn absolute right-3 top-3 h-9 w-9">
          <X size={17} />
        </button>
        <Badge icon={Lock} />
        <h2 id="code-lock-title" className="mt-5 text-[22px] font-extrabold leading-tight tracking-tight">Proga obuna boʻling</h2>
        <p className="mx-auto mt-2 max-w-[34ch] text-[14.5px] leading-relaxed text-[var(--tg-text-2)]">
          Kod boʻlimi Pro tarifida ochiladi{trial ? '. Bepul sinov faqat Chat uchun' : ''}. Ishni AI kompyuteringizning oʻzida bajaradi.
        </p>
        <Points />
        <button ref={btnRef} type="button" onClick={onUpgrade} className="tg-cta mt-6 h-12 w-full text-[15px]" data-testid="code-lock-buy">
          <span className="relative inline-flex items-center gap-2">
            <Crown size={16} /> Pro olish: {price}
          </span>
        </button>
        <Link href="/code/tanishuv" className="mt-3 inline-flex h-10 items-center gap-1.5 text-[13.5px] text-[var(--tg-text-2)] underline-offset-4 hover:text-[var(--tg-text-1)] hover:underline" data-testid="code-lock-intro">
          Nimalar qila olishini koʻrish <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}

/** Eshik sahifalari uchun umumiy qolip: tepada Chat | Code, o'rtada bitta gap va bitta asosiy tugma. */
export function GateShell({ locked = false, children, testid }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[var(--tg-bg)] text-[var(--tg-text-1)]" data-testid={testid}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="tg-aurora tg-aurora-code" />
        <div className="tg-vignette" />
      </div>
      <header className="relative z-20 flex h-[61px] flex-shrink-0 items-center justify-center border-b border-[var(--tg-border)] bg-[var(--tg-bg)]/80 px-4 backdrop-blur">
        <Link href="/" aria-label="ToshkentGPT: bosh sahifa" className="absolute left-4 hidden sm:block">
          <BrandMark size={38} variant="orbit" />
        </Link>
        <ModeSwitch mode="code" codeLocked={locked} />
      </header>
      <main className="relative z-10 flex flex-1 items-center justify-center px-5 py-10">
        <div className="tg-in w-full max-w-[460px] text-center">{children}</div>
      </main>
    </div>
  );
}

const H = ({ children }) => (
  <h1 className="mt-6 text-balance text-[28px] font-extrabold leading-[1.15] tracking-tight sm:text-[34px]" style={{ fontFamily: 'var(--font-display)' }}>
    {children}
  </h1>
);
const P = ({ children }) => <p className="mx-auto mt-3 max-w-[42ch] text-pretty text-[15px] leading-relaxed text-[var(--tg-text-2)]">{children}</p>;
const IntroLink = () => (
  <Link href="/code/tanishuv" className="mt-4 inline-flex h-10 items-center gap-1.5 text-[14px] text-[var(--tg-text-2)] underline-offset-4 hover:text-[var(--tg-text-1)] hover:underline" data-testid="gate-intro">
    Nimalar qila olishini koʻrish <ArrowRight size={14} />
  </Link>
);

export function SigninGate() {
  return (
    <GateShell locked testid="gate-signin">
      <Badge icon={LogIn} />
      <H>Avval hisobingizga kiring</H>
      <P>Kod boʻlimi Pro obunasi bor hisoblarda ochiladi.</P>
      <Link href="/" className="tg-cta mt-7 inline-flex h-12 w-full items-center justify-center text-[15px]">
        <span className="relative">Kirish</span>
      </Link>
      <IntroLink />
    </GateShell>
  );
}

export function ProGate({ trial }) {
  return (
    <GateShell locked testid="gate-pro">
      <Badge icon={Lock} />
      <H>Proga obuna boʻling</H>
      <P>Kod boʻlimi Pro tarifida ochiladi{trial ? '. Bepul sinov faqat Chat uchun' : ''}. Ishni AI kompyuteringizning oʻzida bajaradi.</P>
      <Points />
      <Link href="/tariflar?plan=pro" className="tg-cta mt-7 inline-flex h-12 w-full items-center justify-center text-[15px]" data-testid="gate-buy">
        <span className="relative inline-flex items-center gap-2">
          <Crown size={16} /> Pro olish: {price}
        </span>
      </Link>
      <IntroLink />
    </GateShell>
  );
}

export function MessageGate({ title, text, onRetry }) {
  return (
    <GateShell testid="gate-message">
      <Badge icon={RotateCcw} />
      <H>{title}</H>
      <P>{text}</P>
      {onRetry && (
        <button type="button" onClick={onRetry} className="tg-cta mt-7 h-12 w-full text-[15px]">
          <span className="relative">Qayta urinish</span>
        </button>
      )}
    </GateShell>
  );
}

const OS_NAME = { windows: 'Windows', macArm: 'Mac', macIntel: 'Mac', linuxDeb: 'Linux' };

export function DownloadGate({ release, urls, onBrowser }) {
  const router = useRouter();
  const [os, setOs] = useState('');
  const [arch, setArch] = useState('arm');
  const [dl, setDl] = useState(null);
  useEffect(() => {
    const o = detectOS();
    setOs(o);
    if (o === 'mac') detectMacArch().then(setArch);
  }, []);
  const key = primaryFileKey(os, arch);
  const phone = os === 'android' || os === 'ios';
  const ready = release?.status !== 'none' && key && urls?.[key];

  if (phone) {
    return (
      <GateShell testid="gate-download">
        <Badge icon={Laptop} />
        <H>Kod boʻlimi kompyuterda toʻliq ishlaydi</H>
        <P>Kompyuteringizda toshkentgpt.uz ga kiring va ilovani yuklab oling. Telefonda video, oʻyin yasash va hisob-kitob ishlaydi.</P>
        <button type="button" onClick={onBrowser} className="tg-cta mt-7 h-12 w-full text-[15px]" data-testid="gate-browser">
          <span className="relative">Telefonda davom etish</span>
        </button>
      </GateShell>
    );
  }
  return (
    <GateShell testid="gate-download">
      <Badge icon={Laptop} />
      <H>Avval kompyuteringizga yuklab oling</H>
      <P>Ilova oʻrnatilgach, Kod boʻlimi kompyuteringizning butun kuchidan foydalanadi: fayllar, dasturlar, sozlamalar. Har bir oʻzgarishdan oldin sizdan soʻraydi.</P>
      {ready ? (
        <a
          href={urls[key]}
          onClick={() => setDl({ key, file: FILE_NAME[key], sizeMB: release?.files?.[key]?.sizeMB, url: urls[key], os: FILE_OS[key] })}
          className="tg-cta mt-7 inline-flex h-12 w-full items-center justify-center text-[15px]"
          data-testid="gate-download-btn"
        >
          <span className="relative inline-flex items-center gap-2">
            <Download size={17} /> {OS_NAME[key]} uchun yuklab olish
          </span>
        </a>
      ) : (
        <button type="button" onClick={() => router.push('/yuklab-olish')} className="tg-cta mt-7 h-12 w-full text-[15px]" data-testid="gate-download-page">
          <span className="relative inline-flex items-center gap-2">
            <Download size={17} /> Yuklab olish sahifasi
          </span>
        </button>
      )}
      <p className="mt-2.5 text-[13px] text-[var(--tg-text-3)]">
        Oʻrnatib boʻldingizmi? ToshkentGPT ilovasini oching va oʻsha yerda Code’ga kiring.{' '}
        <Link href="/yuklab-olish" className="underline underline-offset-2 hover:text-[var(--tg-text-1)]">Boshqa tizimlar</Link>
      </p>
      <div className="mt-7 border-t border-[var(--tg-border)] pt-6">
        <button type="button" onClick={onBrowser} className="tg-btn tg-btn-secondary h-11 w-full text-[14px]" data-testid="gate-browser">
          Yuklamasdan, shu brauzerda davom etish
        </button>
        <p className="mx-auto mt-2.5 max-w-[46ch] text-[13px] leading-relaxed text-[var(--tg-text-3)]">
          Brauzerda ham kompyuteringiz kuchi ishlaydi: video, oʻyin, hisob-kitob va siz tanlagan papka. Dastur va sozlamalarni ochish uchun ilova kerak.
        </p>
      </div>
      {dl && <DownloadOverlay item={dl} openHint={OPEN_HINT[dl.os] || ''} onClose={() => setDl(null)} />}
    </GateShell>
  );
}
