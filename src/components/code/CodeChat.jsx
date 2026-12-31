'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, Menu, MonitorDown, PanelLeftOpen, Plus, RotateCcw, TriangleAlert, User, X } from 'lucide-react';
import BrandMark, { BrandWordmark } from '@/components/BrandMark';
import ModeSwitch from '@/components/ModeSwitch';
import TypeText from '@/components/fx/TypeText';
import { useLocalAI } from '@/lib/desktop-bridge';
import CodeComposer from './CodeComposer';
import CodeItems from './CodeItems';
import CodeRail from './CodeRail';
import ComputerSheet from './ComputerSheet';
import { useCodeAgent } from './useCodeAgent';
import { useVoiceBridge } from './useVoiceBridge';

// ============================================================
// v3.2.0: KOD BO'LIMI — Chat bilan bir xil ko'rinish: chapda vazifalar,
// o'rtada katta yozish qatori, suhbat boshlangach — qator pastda. Yozilgan
// har qanday ish foydalanuvchining o'z kompyuterida bajariladi.
// ============================================================

/** a versiya b dan yangimi? ("1.3.0" > "1.2.0") */
function newer(a, b) {
  const x = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

const RAIL_KEY = 'tg-rail-open';
const ENGINE_KEY = 'tg-code-engine';

const readLS = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const writeLS = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};

export default function CodeChat({ user, access, desktop, onUsage, latestApp = '', voice = false }) {
  const [input, setInput] = useState('');
  const [railOpen, setRailOpen] = useState(true);
  const [mobileRail, setMobileRail] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [enginePref, setEnginePref] = useState(null);
  const [toast, setToast] = useState('');
  const [atBottom, setAtBottom] = useState(true);
  const mainRef = useRef(null);
  const stick = useRef(true);

  const localAI = useLocalAI();
  const p = localAI.progress;
  const installing = p && p.component === 'text' && !['done', 'error', 'cancelled'].includes(p.phase) ? Number(p.percent) || 0 : null;
  const local = localAI.status?.ok ? { installed: Boolean(localAI.status.text?.installed), installing } : null;
  const engine = local?.installed ? enginePref || 'local' : 'cloud';

  const a = useCodeAgent({ owner: user.email, desktop, engine, onUsage, voice });
  useVoiceBridge(a, voice);
  const { chat, running, error } = a;
  const started = Boolean(chat?.items.length);

  useEffect(() => {
    if (readLS(RAIL_KEY) === '0') setRailOpen(false);
    const e = readLS(ENGINE_KEY);
    if (e === 'local' || e === 'cloud') setEnginePref(e);
  }, []);
  const toggleRail = (v) => {
    setRailOpen(v);
    writeLS(RAIL_KEY, v ? '1' : '0');
  };

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Yangi qator qo'shilsa — pastga (foydalanuvchi yuqorini o'qiyotgan bo'lsa tegmaymiz).
  const count = chat?.items.length || 0;
  const lastState = chat?.items[count - 1]?.state;
  useEffect(() => {
    const el = mainRef.current;
    if (el && stick.current) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [count, lastState, running, error]);
  useEffect(() => {
    stick.current = true;
    const el = mainRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat?.id]);
  function onScroll() {
    const el = mainRef.current;
    if (!el) return;
    const b = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    stick.current = b;
    setAtBottom(b);
  }

  const outOfLimit = access.remaining <= 0 && !started;
  function send() {
    const t = input.trim();
    if (!t || running || outOfLimit) return;
    stick.current = true;
    setInput('');
    a.run(t);
  }
  function newTask() {
    if (running) return;
    a.newChat();
    setInput('');
    setMobileRail(false);
  }

  const composer = (
    <CodeComposer
      value={input}
      onChange={setInput}
      onSend={send}
      onStop={a.stop}
      busy={running}
      big={!started}
      cantSend={outOfLimit}
      placeholder={started ? 'Yana nima qilay?' : 'Nima qilish kerakligini oddiy soʻz bilan yozing…'}
      engine={engine}
      local={local}
      onEngine={(e) => {
        setEnginePref(e);
        writeLS(ENGINE_KEY, e);
      }}
      folder={desktop ? '' : a.folder}
      onError={setToast}
      footnote={started ? 'ToshkentGPT xato qilishi mumkin. Muhim ishni tekshirib oling.' : ''}
    />
  );

  return (
    <div className={`relative flex h-dvh flex-col overflow-hidden bg-[var(--tg-bg)] text-[var(--tg-text-1)] ${railOpen ? 'lg:pl-[272px]' : ''}`} data-testid="code-chat">
      <div className="tg-ambient-bg pointer-events-none fixed inset-0" />

      <header className="relative z-20 flex items-center justify-between border-b border-[var(--tg-border)] bg-[var(--tg-bg)]/80 px-4 py-3 backdrop-blur sm:px-6">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (window.matchMedia('(min-width: 1024px)').matches) toggleRail(true);
              else setMobileRail(true);
            }}
            aria-label="Vazifalar roʻyxati"
            title="Vazifalar roʻyxati"
            className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-[var(--tg-border)] text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)] ${railOpen ? 'lg:hidden' : ''}`}
            data-testid="rail-open"
          >
            <Menu size={17} className="lg:hidden" />
            <PanelLeftOpen size={17} className="hidden lg:block" />
          </button>
          <div className="hidden sm:flex">
            <BrandMark size={40} variant="orbit" thinking={running} />
          </div>
          <div className="hidden min-w-0 md:block">
            <p className="truncate leading-tight">
              <BrandWordmark size={16} />
            </p>
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--tg-text-3)]">
              <span className={`h-1.5 w-1.5 rounded-full ${running ? 'bg-[var(--tg-gold)]' : 'bg-[var(--tg-teal)]'}`} />
              <span className="hidden lg:inline" data-testid="code-where">{running ? 'ishlayapti…' : desktop ? 'kompyuteringizda ishlaydi' : 'brauzeringizda ishlaydi'}</span>
            </p>
          </div>
        </div>
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <ModeSwitch mode="code" />
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={newTask} disabled={running} title="Yangi vazifa" aria-label="Yangi vazifa" className="flex items-center gap-1.5 rounded-lg border border-[var(--tg-border)] px-3 py-1.5 text-xs font-medium text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)] disabled:opacity-50 max-[359px]:hidden" data-testid="code-new">
            <Plus size={14} />
            <span className="hidden sm:inline">Yangi vazifa</span>
          </button>
          <Link href="/sozlamalar" title="Sozlamalar va profil" className="ml-1 flex h-8 w-8 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--tg-border)]">
            {user.image ? <img src={user.image} alt="" className="h-full w-full object-cover" /> : <User size={14} className="text-[var(--tg-text-2)]" />}
          </Link>
        </div>
      </header>

      <CodeRail
        open={mobileRail}
        railOpen={railOpen}
        chats={a.chats}
        activeId={chat?.id}
        running={running}
        access={access}
        desktop={desktop}
        updateTo={desktop && newer(latestApp, desktop.version) ? latestApp : ''}
        services={Boolean(access?.services)}
        onClose={() => setMobileRail(false)}
        onCollapse={() => toggleRail(false)}
        onNew={newTask}
        onOpen={(c) => {
          a.openChat(c);
          setMobileRail(false);
        }}
        onDelete={a.removeChat}
        onComputer={() => {
          setSheet(true);
          setMobileRail(false);
        }}
      />

      {!started ? (
        <main className="tg-scroll relative z-10 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto flex min-h-full max-w-[860px] flex-col items-center justify-center pb-[8vh]">
            <BrandMark size={72} variant="hero" />
            <h1 className="mt-5 min-h-[1.2em] text-center text-[30px] font-extrabold leading-[1.15] tracking-tight sm:text-[42px]" style={{ fontFamily: 'var(--font-display)' }}>
              <TypeText segments={[{ text: 'Nima qilib ' }, { text: 'beray?', className: 'tg-grad-gold' }]} delay={150} speed={38} />
            </h1>
            <p className="tg-in mt-2 max-w-[46ch] text-balance text-center text-[15px] leading-relaxed text-[var(--tg-text-2)]" style={{ '--d': '420ms' }}>
              {desktop ? 'Oddiy soʻz bilan yozing. Ishni shu kompyuterning oʻzida bajaraman.' : 'Oddiy soʻz bilan yozing. Ishni qurilmangizning kuchi bilan bajaraman.'}
            </p>
            <div className="tg-in mt-8 w-full" style={{ '--d': '220ms' }}>
              {composer}
            </div>
            {outOfLimit && (
              <p className="mt-3 text-center text-[13.5px] text-[var(--tg-gold)]" data-testid="code-limit">
                Bugungi {access.limit} ta vazifa tugadi, ertaga yana ochiladi.{' '}
                {access.planId !== 'promax' && (
                  <Link href="/tariflar" className="underline underline-offset-2">
                    Limitni oshirish
                  </Link>
                )}
              </p>
            )}
            {!desktop && !outOfLimit && (
              <Link href="/yuklab-olish" className="tg-in mt-5 inline-flex items-center gap-2 text-[13px] text-[var(--tg-text-3)] transition hover:text-[var(--tg-text-1)]" style={{ '--d': '620ms' }} data-testid="code-get-app">
                <MonitorDown size={15} /> Ilova bilan dastur va sozlamalar ham ishlaydi
              </Link>
            )}
          </div>
        </main>
      ) : (
        <>
          <main ref={mainRef} onScroll={onScroll} className="tg-scroll relative z-10 flex-1 overflow-y-auto px-3 py-6 sm:px-6">
            <div className="mx-auto max-w-3xl">
              <CodeItems
                chat={chat}
                running={running}
                desktop={desktop}
                onAnswer={a.answer}
                onVisualEvent={a.visualEvent}
                onSwap={a.swapVisual}
                onFix={(v, problem) => a.run(`«${v.title}» toʻliq ishlamayapti, tuzatib ber. Xato: ${String(problem).slice(0, 300)}`)}
              />
              {error && (
                <div className="tg-msg-in mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/[0.07] px-4 py-3 text-[14px]" role="alert" data-testid="code-error">
                  <TriangleAlert size={17} className="flex-shrink-0 text-rose-400" />
                  <span className="min-w-0 flex-1 basis-[200px]">{error.text}</span>
                  {error.retry && (
                    <button type="button" onClick={() => a.run('')} className="tg-btn tg-btn-secondary h-9 px-3.5 text-[13px]" data-testid="code-retry">
                      <RotateCcw size={14} /> Qayta urinish
                    </button>
                  )}
                  {error.upgrade && (
                    <Link href="/tariflar?plan=pro" className="tg-btn tg-btn-primary h-9 px-3.5 text-[13px]">
                      <span className="relative">Tariflarni koʻrish</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </main>
          <footer className="relative z-10 px-3 pb-3 pt-2 sm:px-6">
            {!atBottom && (
              <button
                type="button"
                onClick={() => {
                  stick.current = true;
                  mainRef.current?.scrollTo({ top: mainRef.current.scrollHeight, behavior: 'smooth' });
                }}
                aria-label="Pastga"
                className="tg-pop-in absolute -top-11 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--tg-border)] bg-[var(--tg-surface)] text-[var(--tg-text-2)] shadow-[var(--tg-shadow-md)] hover:text-[var(--tg-text-1)]"
              >
                <ArrowDown size={16} />
              </button>
            )}
            <div className="mx-auto max-w-3xl">{composer}</div>
          </footer>
        </>
      )}

      {sheet && desktop && <ComputerSheet desktop={desktop} local={local} refreshKey={a.agentsKey} onClose={() => setSheet(false)} />}
      {toast && (
        <div className="tg-msg-in fixed inset-x-0 bottom-28 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-3 rounded-full border border-[var(--tg-border)] bg-[var(--tg-surface)] py-2.5 pl-4 pr-2.5 text-[13.5px] shadow-[var(--tg-shadow-lg)]" role="status">
          {toast}
          <button type="button" onClick={() => setToast('')} aria-label="Yopish" className="tg-iconbtn h-7 w-7">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
