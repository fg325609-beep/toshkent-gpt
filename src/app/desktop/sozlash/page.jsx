'use client';

// ============================================================
// v3.1.0: KOMPYUTER ILOVASINI SOZLASH (birinchi ishga tushirish).
// Ruxsatlar ketma-ket, bittadan so'raladi — foydalanuvchi qiynalmaydi:
//   1) Salom → 2) Papkalar → 3) Bildirishnomalar → 4) Mikrofon →
//   5) Kompyuter kuchi (lokal AI: foiz bilan yuklab olish) → 6) Xotira → 7) Tayyor.
// Ilova menyusi → "Ruxsatlar va lokal AI" (?qayta=1) — istalgan vaqtda qayta ochiladi.
// Bu sahifa faqat ToshkentGPT kompyuter ilovasi ichida ishlaydi (window.tgDesktop).
// ============================================================

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Bell, Check, CircleAlert, Cloud, CodeXml, Cpu, Folder, FolderPlus, HardDrive, ImageIcon, Loader2, Mic, ShieldCheck, X } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import Constellation from '@/components/fx/Constellation';
import { Icon3D } from '@/components/fx/effects';
import ProgressRing, { fmtEta, fmtGB, fmtSpeed } from '@/components/desktop/ProgressRing';
import { syncMemory } from '@/lib/desktop-bridge';

const STEPS = [
  { id: 'salom', label: 'Boshlash' },
  { id: 'papkalar', label: 'Papkalar' },
  { id: 'bildirishnoma', label: 'Bildirishnomalar' },
  { id: 'mikrofon', label: 'Mikrofon' },
  { id: 'ai', label: 'Kompyuter kuchi' },
  { id: 'xotira', label: 'Xotira' },
  { id: 'tayyor', label: 'Tayyor' },
];
const DEFAULT_ON = new Set(['workspace', 'documents', 'desktop', 'downloads']);
const TIER = {
  strong: { label: 'Kuchli kompyuter', text: 'Kod va rasm AI shu kompyuterda ishlaydi.' },
  medium: { label: 'Oʻrtacha kompyuter', text: 'Rasm AI shu yerda, kod AI bulutda (tezroq) ishlaydi.' },
  weak: { label: 'Yengil kompyuter', text: 'AI bulutda ishlaydi. Fayl tahlili va xotira baribir shu kompyuterda.' },
};

function bridge() {
  if (typeof window === 'undefined') return null;
  return window.tgDesktop || null;
}

/** Bitta qadam kartasi — sarlavha, izoh, 3D belgi va tugmalar. */
function StepCard({ icon3d, title, text, children, actions }) {
  return (
    <div className="tg-setup-step tg-glass-card rounded-[26px] p-5 sm:p-7">
      <div className="flex items-start gap-4">
        {icon3d && <Icon3D name={icon3d} size={64} glow="teal" float priority />}
        <div className="min-w-0 flex-1">
          <h2 className="text-[21px] font-extrabold leading-tight tracking-tight sm:text-[23px]">{title}</h2>
          {text && <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--tg-text-2)]">{text}</p>}
        </div>
      </div>
      {children && <div className="mt-5">{children}</div>}
      {actions && <div className="mt-6 flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

function Primary({ children, ...p }) {
  return (
    <button type="button" className="tg-cta h-11 px-5 text-[14px] disabled:opacity-60" {...p}>
      <span className="relative inline-flex items-center gap-2">{children}</span>
    </button>
  );
}
function Secondary({ children, ...p }) {
  return (
    <button type="button" className="tg-btn h-11 border border-[var(--tg-border)] px-4 text-[13.5px] disabled:opacity-60" {...p}>
      {children}
    </button>
  );
}
function Done({ children }) {
  return (
    <p className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--tg-teal)]">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--tg-teal)_18%,transparent)]">
        <Check size={14} strokeWidth={3} />
      </span>
      {children}
    </p>
  );
}

function SetupInner() {
  const params = useSearchParams();
  const again = params.get('qayta') === '1';
  const [env, setEnv] = useState(null); // null | 'browser' | 'old' | 'app'
  const [st, setSt] = useState(null);
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState({}); // path -> bool
  const [extra, setExtra] = useState([]); // qo'shimcha tanlangan papkalar
  const [folderRes, setFolderRes] = useState(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const [notif, setNotif] = useState('idle');
  const [mic, setMic] = useState('unknown');
  const [ai, setAi] = useState(null);
  const [prog, setProg] = useState(null);
  const [aiErr, setAiErr] = useState('');
  const [syncOn, setSyncOn] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const advanceRef = useRef(null);

  const refreshAI = useCallback(async () => {
    const d = bridge();
    if (!d?.localAI) return;
    const s = await d.localAI.status().catch(() => null);
    if (s?.ok) {
      setAi(s);
      if (s.installing) setProg(s.installing);
    }
  }, []);

  // Boshlang'ich holat
  useEffect(() => {
    const d = bridge();
    if (!d) return setEnv('browser');
    if (!d.onboarding || !d.localAI) return setEnv('old');
    setEnv('app');
    d.onboarding.status().then((s) => {
      if (!s?.ok) return;
      setSt(s);
      setMic(s.mic || 'unknown');
      setSyncOn(s.memory?.sync !== false || !again);
      const pre = {};
      for (const f of s.folders || []) pre[f.path] = f.id === 'workspace' || (Array.isArray(s.allowedRoots) ? Boolean(f.allowed) : DEFAULT_ON.has(f.id) && f.exists);
      setSel(pre);
      if (Array.isArray(s.allowedRoots)) {
        const known = new Set((s.folders || []).map((f) => f.path));
        setExtra(s.allowedRoots.filter((p) => !known.has(p)));
      }
    });
    refreshAI();
    const off = d.localAI.onEvent((evt) => {
      if (evt?.type !== 'install-progress') return;
      setProg(evt);
      if (evt.phase === 'error') setAiErr(evt.error || 'Yuklab boʻlmadi');
      if (['done', 'error', 'cancelled'].includes(evt.phase)) refreshAI();
    });
    const hash = window.location.hash.replace('#', '');
    const i = STEPS.findIndex((x) => x.id === hash);
    if (i > 0) setStep(i);
    return () => off?.();
  }, [again, refreshAI]);

  useEffect(() => () => clearTimeout(advanceRef.current), []);

  const go = useCallback((i) => {
    clearTimeout(advanceRef.current);
    setStep(Math.max(0, Math.min(STEPS.length - 1, i)));
    try {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${STEPS[Math.max(0, Math.min(STEPS.length - 1, i))].id}`);
    } catch {}
  }, []);
  const next = () => go(step + 1);
  const later = (ms = 800) => {
    clearTimeout(advanceRef.current);
    advanceRef.current = setTimeout(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), ms);
  };

  // ---------------- Amallar ----------------
  async function grantFolders(skip = false) {
    const d = bridge();
    setFolderBusy(true);
    try {
      const chosen = skip ? [] : [...(st?.folders || []).filter((f) => f.id !== 'workspace' && sel[f.path]).map((f) => f.path), ...extra.filter((p) => sel[p] !== false)];
      const r = await d.onboarding.setFolders(chosen);
      setFolderRes(r?.results || []);
      if (skip || (r?.results || []).every((x) => x.ok)) later(skip ? 0 : 900);
    } finally {
      setFolderBusy(false);
    }
  }
  async function addFolder() {
    const r = await bridge().onboarding.pickFolder();
    if (r?.ok && r.path) {
      setExtra((xs) => (xs.includes(r.path) ? xs : [...xs, r.path]));
      setSel((s) => ({ ...s, [r.path]: true }));
    } else if (r?.error) {
      setFolderRes([{ path: '', ok: false, error: r.error }]);
    }
  }
  async function testNotif() {
    const r = await bridge().onboarding.testNotification();
    setNotif(r?.ok ? 'ok' : 'fail');
  }
  async function askMic() {
    const r = await bridge().onboarding.askMic();
    setMic(r?.status || 'unknown');
    if (r?.status === 'granted') later(900);
  }
  async function install(components) {
    setAiErr('');
    const d = bridge();
    const list = components.filter(Boolean);
    setProg({ component: list[0], phase: 'start', percent: 0 });
    const r = await d.localAI.install(list.length > 1 ? list : list[0]);
    if (!r?.ok && r?.error && !/Bekor/.test(r.error)) setAiErr(r.error);
    refreshAI();
  }
  async function finish() {
    setFinishing(true);
    const d = bridge();
    try {
      await d.memory.setSync(syncOn);
      if (syncOn) await syncMemory();
    } catch {}
    await d.onboarding.complete();
  }

  // ---------------- Ko'rinish ----------------
  if (env === null) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="animate-spin text-[var(--tg-text-3)]" />
      </div>
    );
  }
  if (env !== 'app') {
    return (
      <Shell>
        <StepCard
          icon3d={env === 'old' ? 'sozlamalar' : 'robot'}
          title={env === 'old' ? 'Ilovani yangilang' : 'Bu sahifa kompyuter ilovasi uchun'}
          text={
            env === 'old'
              ? 'Ruxsatlar oynasi va kompyuter kuchi (lokal AI) ilovaning yangi versiyasida bor. Yangisini oʻrnating — sozlamalaringiz saqlanib qoladi.'
              : 'ToshkentGPT kompyuter ilovasini oʻrnating: AI kompyuteringizda ishlaydi, fayllarni tahlil qiladi va eslab qoladi.'
          }
          actions={
            <Link href="/yuklab-olish" className="tg-cta inline-flex h-11 items-center px-5 text-[14px]" data-testid="setup-download">
              <span className="relative">Kompyuter ilovasini yuklab olish</span>
            </Link>
          }
        />
      </Shell>
    );
  }

  const cur = STEPS[step].id;
  const plan = ai?.plan;
  const hw = ai?.hardware;
  const installing = prog && !['done', 'error', 'cancelled'].includes(prog.phase) ? prog : null;
  const textComp = ai?.text;
  const imageComp = ai?.image;
  const wantText = plan?.text || null;
  const wantImage = plan?.image || null;
  const toInstall = [!textComp?.installed && wantText ? 'text' : null, !imageComp?.installed && wantImage ? 'image' : null].filter(Boolean);
  const gpu = hw?.gpus?.slice().sort((a, b) => (b.vramGB || 0) - (a.vramGB || 0))[0];

  return (
    <Shell
      progress={
        <div className="flex items-center gap-3" aria-label={`Qadam ${step + 1} / ${STEPS.length}`}>
          <ol className="flex flex-1 gap-1.5">
            {STEPS.map((s, i) => (
              <li key={s.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => (i <= step || again ? go(i) : null)}
                  aria-label={s.label}
                  aria-current={i === step ? 'step' : undefined}
                  className={`block h-1.5 w-full rounded-full transition-colors ${i < step ? 'bg-[var(--tg-teal)]' : i === step ? 'tg-setup-cur' : 'bg-[var(--tg-hover-strong)]'}`}
                />
              </li>
            ))}
          </ol>
          <span className="flex-shrink-0 text-[12px] tabular-nums text-[var(--tg-text-3)]">
            {step + 1} / {STEPS.length} · {STEPS[step].label}
          </span>
        </div>
      }
      onClose={again ? () => bridge().onboarding.complete() : null}
    >
      <div key={cur} className="tg-setup-in">
        {cur === 'salom' && (
          <StepCard
            icon3d="robot"
            title={again ? 'Ruxsatlar va kompyuter kuchi' : 'Xush kelibsiz! Bir daqiqada sozlaymiz'}
            text="Bir nechta ruxsatni ketma-ket soʻrayman — har birida nima uchun kerakligini aytaman. Xohlaganini oʻtkazib yuborasiz, keyin menyudan yana ochiladi."
            actions={
              <Primary onClick={next} data-testid="setup-start">
                Boshlash <ArrowRight size={16} />
              </Primary>
            }
          >
            <ul className="grid gap-2 text-[13.5px] text-[var(--tg-text-2)] sm:grid-cols-2">
              <li className="flex items-center gap-2.5"><Folder size={16} className="text-[var(--tg-gold)]" /> Qaysi papkalarda ishlashim mumkin</li>
              <li className="flex items-center gap-2.5"><Bell size={16} className="text-[var(--tg-gold)]" /> Ish tugaganda xabar berish</li>
              <li className="flex items-center gap-2.5"><Mic size={16} className="text-[var(--tg-gold)]" /> Ovoz bilan yozish</li>
              <li className="flex items-center gap-2.5"><Cpu size={16} className="text-[var(--tg-gold)]" /> Kompyuteringiz kuchidan foydalanish</li>
            </ul>
          </StepCard>
        )}

        {cur === 'papkalar' && (
          <StepCard
            icon3d="fayllar"
            title="Qaysi papkalarda ishlay?"
            text="AI faqat siz belgilagan papkalarni koʻradi. Biror faylni oʻzgartirish yoki oʻchirishdan oldin baribir sizdan soʻraydi."
            actions={
              <>
                <Primary onClick={() => grantFolders(false)} disabled={folderBusy} data-testid="folders-grant">
                  {folderBusy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} Ruxsat berish
                </Primary>
                <Secondary onClick={addFolder} data-testid="folders-add">
                  <FolderPlus size={15} /> Boshqa papka
                </Secondary>
                <button type="button" onClick={() => grantFolders(true)} className="ml-auto text-[13px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]" data-testid="folders-skip">
                  Faqat ToshkentGPT papkasi
                </button>
              </>
            }
          >
            <ul className="space-y-1.5" data-testid="folder-list">
              {[...(st?.folders || []).map((f) => ({ ...f, custom: false })), ...extra.map((p) => ({ id: p, label: p.split(/[\\/]/).filter(Boolean).pop() || p, path: p, custom: true, exists: true }))].map((f) => {
                const res = folderRes?.find((r) => r.path === f.path);
                const on = f.id === 'workspace' || Boolean(sel[f.path]);
                return (
                  <li key={f.path}>
                    <label className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition ${on ? 'border-[color-mix(in_srgb,var(--tg-teal)_45%,var(--tg-border))] bg-[color-mix(in_srgb,var(--tg-teal)_7%,transparent)]' : 'border-[var(--tg-border)]'} ${!f.exists ? 'opacity-50' : ''}`}>
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--tg-teal)]"
                        checked={on}
                        disabled={f.id === 'workspace' || !f.exists}
                        onChange={(e) => setSel((s) => ({ ...s, [f.path]: e.target.checked }))}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold">{f.label}{f.required ? ' · doim' : ''}</span>
                        <span className="block truncate text-[11.5px] text-[var(--tg-text-3)]">{f.path}</span>
                      </span>
                      {res && (res.ok ? <Check size={16} className="text-[var(--tg-teal)]" /> : <span className="text-[11.5px] text-rose-400">{res.error}</span>)}
                    </label>
                  </li>
                );
              })}
            </ul>
            {folderRes?.some((r) => !r.ok) && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--tg-text-2)]">
                <CircleAlert size={15} className="text-[var(--tg-gold)]" /> Baʼzi papkalarga tizim ruxsat bermadi.
                {st?.platform === 'darwin' && (
                  <button type="button" onClick={() => bridge().onboarding.openPrivacy('files')} className="font-semibold underline-offset-2 hover:underline">
                    Tizim sozlamalarini ochish
                  </button>
                )}
                <button type="button" onClick={next} className="font-semibold underline-offset-2 hover:underline">
                  Davom etish
                </button>
              </div>
            )}
          </StepCard>
        )}

        {cur === 'bildirishnoma' && (
          <StepCard
            icon3d="bildirishnoma"
            title="Ish tugaganda xabar beray"
            text="Uzoq vazifa (masalan, 4 GB faylni yuklab olish yoki papkani tartiblash) tugaganda ekran burchagida qisqa xabar chiqadi."
            actions={
              notif === 'ok' || st?.notifications === false ? (
                <Primary onClick={next} data-testid="notif-next">
                  {notif === 'ok' ? 'Xabar keldi — keyingisi' : 'Keyingisi'} <ArrowRight size={16} />
                </Primary>
              ) : (
                <>
                  <Primary onClick={testNotif} data-testid="notif-test">
                    <Bell size={16} /> Yoqish va sinash
                  </Primary>
                  <button type="button" onClick={next} className="text-[13px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]">
                    Oʻtkazib yuborish
                  </button>
                </>
              )
            }
          >
            {notif === 'ok' && <Done>Sinov xabari yuborildi — ekran burchagiga qarang.</Done>}
            {(notif === 'fail' || st?.notifications === false) && <p className="text-[13px] text-[var(--tg-text-3)]">Bu kompyuterda bildirishnomalar oʻchirilgan. Keyin tizim sozlamalaridan yoqish mumkin.</p>}
            {notif === 'ok' && st?.platform !== 'linux' && (
              <button type="button" onClick={() => bridge().onboarding.openPrivacy('notifications')} className="mt-2 text-[12.5px] text-[var(--tg-text-3)] underline-offset-2 hover:underline">
                Xabar chiqmadimi? Tizim sozlamalarini ochish
              </button>
            )}
          </StepCard>
        )}

        {cur === 'mikrofon' && (
          <StepCard
            icon3d="ovoz"
            title="Ovoz bilan yozish"
            text="Mikrofon faqat siz tugmani bosganingizda yoqiladi — gapingiz matnga aylantiriladi. Doimiy tinglash yoʻq."
            actions={
              mic === 'granted' ? (
                <Primary onClick={next} data-testid="mic-next">
                  Keyingisi <ArrowRight size={16} />
                </Primary>
              ) : (
                <>
                  <Primary onClick={askMic} data-testid="mic-ask">
                    <Mic size={16} /> Ruxsat berish
                  </Primary>
                  {mic === 'denied' && st?.platform !== 'linux' && (
                    <Secondary onClick={() => bridge().onboarding.openPrivacy('mic')}>Tizim sozlamalarini ochish</Secondary>
                  )}
                  <button type="button" onClick={next} className="text-[13px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]">
                    Oʻtkazib yuborish
                  </button>
                </>
              )
            }
          >
            {mic === 'granted' && <Done>Mikrofon tayyor.</Done>}
            {mic === 'denied' && <p className="text-[13px] text-[var(--tg-text-3)]">Tizim mikrofonni bloklagan. «Tizim sozlamalarini ochish» → ToshkentGPTʼni yoqing.</p>}
          </StepCard>
        )}

        {cur === 'ai' && (
          <StepCard
            icon3d="kod"
            title="Kompyuteringiz kuchidan foydalanamiz"
            text="Kuchli kompyuterda AI shu yerning oʻzida ishlaydi: internet sekin boʻlsa ham tez, limit sarflanmaydi, maʼlumotlar kompyuterdan chiqmaydi."
            actions={
              <>
                {!installing && toInstall.length > 0 && (
                  <Primary onClick={() => install(toInstall)} data-testid="ai-install">
                    <HardDrive size={16} /> Oʻrnatish ({fmtGB(((toInstall.includes('text') ? plan?.textInfo?.sizeGB || 0 : 0) + (toInstall.includes('image') ? plan?.imageInfo?.sizeGB || 0 : 0)) * 1024 ** 3)})
                  </Primary>
                )}
                {installing && (
                  <Secondary onClick={() => bridge().localAI.cancel()} data-testid="ai-cancel">
                    <X size={15} /> Toʻxtatish
                  </Secondary>
                )}
                <button type="button" onClick={next} className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--tg-text-2)] hover:text-[var(--tg-text-1)]" data-testid="ai-next">
                  {installing ? 'Fonda davom etsin — keyingisi' : toInstall.length ? 'Keyinroq' : 'Keyingisi'} <ArrowRight size={15} />
                </button>
              </>
            }
          >
            {!ai ? (
              <p className="flex items-center gap-2 text-[13px] text-[var(--tg-text-3)]">
                <Loader2 size={15} className="animate-spin" /> Kompyuteringizni tekshiryapman…
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5 text-[12px]" data-testid="hw-summary">
                  <span className="rounded-full border border-[var(--tg-border)] px-2.5 py-1">RAM {hw?.ramGB} GB</span>
                  {gpu && <span className="rounded-full border border-[var(--tg-border)] px-2.5 py-1">{gpu.name}{gpu.vramGB && gpu.vendor !== 'apple' ? ` · ${gpu.vramGB} GB` : ''}</span>}
                  {hw?.freeGB != null && <span className="rounded-full border border-[var(--tg-border)] px-2.5 py-1">Diskda {hw.freeGB} GB boʻsh</span>}
                  <span className="rounded-full bg-[color-mix(in_srgb,var(--tg-gold)_16%,transparent)] px-2.5 py-1 font-semibold text-[var(--tg-gold)]" data-testid="hw-tier">
                    {TIER[plan?.tier || 'weak'].label}
                  </span>
                </div>
                <p className="text-[13px] text-[var(--tg-text-2)]">{plan?.textNote || TIER[plan?.tier || 'weak'].text}</p>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <AiPart icon={CodeXml} title="Kod va matn AI" comp={textComp} want={plan?.textInfo && wantText ? plan.textInfo : null} cloudNote="Bulutda ishlaydi" active={installing?.component === 'text'} />
                  <AiPart icon={ImageIcon} title="Rasm AI" comp={imageComp} want={plan?.imageInfo && wantImage ? plan.imageInfo : null} cloudNote="Bulutda ishlaydi (8 GB RAM kerak)" active={installing?.component === 'image'} />
                </div>

                {installing && (
                  <div className="flex flex-col items-center gap-3 rounded-3xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/60 px-4 py-6 sm:flex-row sm:gap-6 sm:px-6" data-testid="ai-progress" aria-live="polite">
                    <ProgressRing percent={installing.percent || 0} indeterminate={installing.phase === 'extract' || installing.phase === 'start'} size={152} />
                    <div className="min-w-0 text-center sm:text-left">
                      <p className="text-[15px] font-bold">
                        {installing.component === 'image' ? 'Rasm AI' : 'Kod AI'} yuklanyapti
                      </p>
                      <p className="mt-1 text-[13px] tabular-nums text-[var(--tg-text-2)]">
                        {installing.phase === 'extract' ? 'Dastur ochilyapti…' : installing.total ? `${fmtGB(installing.received)} / ${fmtGB(installing.total)}` : 'Tayyorlanyapti…'}
                      </p>
                      <p className="mt-0.5 text-[12.5px] tabular-nums text-[var(--tg-text-3)]">{[fmtSpeed(installing.speed), fmtEta(installing.eta)].filter(Boolean).join(' · ')}</p>
                      <p className="mt-2 text-[12px] text-[var(--tg-text-3)]">Internet uzilsa — qolgan joyidan davom etadi. Fayllar imzosi tekshiriladi.</p>
                    </div>
                  </div>
                )}
                {aiErr && !installing && (
                  <p className="flex items-start gap-2 text-[13px] text-rose-400" role="alert" data-testid="ai-error">
                    <CircleAlert size={15} className="mt-0.5 flex-shrink-0" /> {aiErr}
                  </p>
                )}
                {!installing && toInstall.length === 0 && (textComp?.installed || imageComp?.installed) && <Done>Kompyuter kuchi yoqilgan.</Done>}
              </div>
            )}
          </StepCard>
        )}

        {cur === 'xotira' && (
          <StepCard
            icon3d="miya"
            title="Muhim narsalarni eslab qolay"
            text="Siz «buni eslab qol» desangiz yoki fayl tahlil qildirsangiz — xulosani shu kompyuterda shifrlangan holda saqlayman. Boshqa dastur uni oʻqiy olmaydi."
            actions={
              <Primary onClick={next} data-testid="memory-next">
                Davom etish <ArrowRight size={16} />
              </Primary>
            }
          >
            <button type="button" onClick={() => setSyncOn((v) => !v)} className="flex w-full items-center gap-3 rounded-2xl border border-[var(--tg-border)] px-4 py-3 text-left" data-testid="memory-sync-toggle" aria-pressed={syncOn}>
              <Cloud size={18} className="flex-shrink-0 text-[var(--tg-teal)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold">Akkaunt bilan sinxronlash</span>
                <span className="block text-[12px] leading-snug text-[var(--tg-text-3)]">Telefon va saytdagi chat ham eslaydi. Serverda ham shifrlangan holda turadi.</span>
              </span>
              <span className="tg-toggle" data-on={syncOn ? 'true' : 'false'} />
            </button>
            <p className="mt-3 text-[12px] text-[var(--tg-text-3)]">Istalgan vaqtda: Sozlamalar → «Men haqimda nima bilasan?» → Kompyuter xotirasi.</p>
          </StepCard>
        )}

        {cur === 'tayyor' && (
          <StepCard
            icon3d="yulduz"
            title="Hammasi tayyor!"
            text="Ruxsatlarni istalgan vaqtda oʻzgartirish mumkin: ilova menyusi → Koʻrinish → «Ruxsatlar va lokal AI» (Ctrl+,)."
            actions={
              <Primary onClick={finish} disabled={finishing} data-testid="setup-finish">
                {finishing ? <Loader2 size={16} className="animate-spin" /> : null} ToshkentGPTʼni ochish <ArrowRight size={16} />
              </Primary>
            }
          >
            <ul className="space-y-2 text-[13.5px]">
              <Summary ok={Boolean(folderRes?.length || Array.isArray(st?.allowedRoots))} text="Papkalar belgilandi" />
              <Summary ok={notif === 'ok'} text="Bildirishnomalar" />
              <Summary ok={mic === 'granted'} text="Mikrofon" />
              <Summary ok={Boolean(textComp?.installed || imageComp?.installed)} pending={Boolean(installing)} text={installing ? `Kompyuter kuchi — yuklanyapti ${Math.floor(installing.percent || 0)}%` : 'Kompyuter kuchi (lokal AI)'} />
              <Summary ok text={syncOn ? 'Xotira — kompyuterda + akkauntda' : 'Xotira — faqat kompyuterda'} />
            </ul>
            {bridge()?.assistant && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--tg-border)] px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Ovozli yordamchi</p>
                  <p className="mt-0.5 text-[12.5px] text-[var(--tg-text-3)]">Ismini aytsangiz javob beradi: ilova ochadi, eslatma qoʻyadi, namoz vaqtini aytadi.</p>
                </div>
                <button type="button" onClick={() => bridge().assistant.open('start')} data-testid="setup-assistant" className="rounded-xl border border-[var(--tg-border-strong)] px-4 py-2 text-[13.5px] font-semibold hover:bg-[var(--tg-hover-strong)]">
                  Sozlash
                </button>
              </div>
            )}
          </StepCard>
        )}
      </div>
    </Shell>
  );
}

function AiPart({ icon: I, title, comp, want, cloudNote, active }) {
  return (
    <div className={`rounded-2xl border px-3.5 py-3 ${active ? 'border-[color-mix(in_srgb,var(--tg-gold)_55%,var(--tg-border))]' : 'border-[var(--tg-border)]'}`}>
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <I size={15} className="text-[var(--tg-gold)]" /> {title}
      </p>
      <p className="mt-1 text-[12px] text-[var(--tg-text-3)]">
        {comp?.installed ? (
          <span className="font-semibold text-[var(--tg-teal)]">✓ Oʻrnatilgan · {comp.label}</span>
        ) : want ? (
          `${want.label} · ${want.sizeGB} GB`
        ) : (
          cloudNote
        )}
      </p>
    </div>
  );
}

function Summary({ ok, pending, text }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${ok ? 'bg-[color-mix(in_srgb,var(--tg-teal)_18%,transparent)] text-[var(--tg-teal)]' : 'bg-[var(--tg-hover-strong)] text-[var(--tg-text-4)]'}`}>
        {pending ? <Loader2 size={13} className="animate-spin" /> : ok ? <Check size={14} strokeWidth={3} /> : <X size={13} />}
      </span>
      <span className={ok ? '' : 'text-[var(--tg-text-3)]'}>{text}</span>
    </li>
  );
}

function Shell({ children, progress, onClose }) {
  return (
    <div className="relative min-h-dvh overflow-x-clip bg-[var(--tg-bg)] text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="tg-aurora" />
        <Constellation density={0.6} />
        <div className="tg-vignette" />
      </div>
      <header className="relative z-10 mx-auto flex max-w-2xl items-center gap-3 px-4 pt-6 sm:px-6">
        <BrandMark size={30} variant="orbit" />
        <span className="text-[14px] font-bold">ToshkentGPT</span>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Yopish" className="tg-iconbtn ml-auto flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--tg-border)]" data-testid="setup-close">
            <X size={16} />
          </button>
        )}
      </header>
      <main className="relative z-10 mx-auto max-w-2xl px-4 pb-16 pt-6 sm:px-6">
        {progress && <div className="mb-5">{progress}</div>}
        {children}
      </main>
    </div>
  );
}

export default function DesktopSetupPage() {
  return (
    <Suspense fallback={null}>
      <SetupInner />
    </Suspense>
  );
}
