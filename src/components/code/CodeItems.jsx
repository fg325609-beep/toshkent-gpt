'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Ban, CalendarDays, Check, ChevronDown, Download, ExternalLink, FileText, FolderOpen, Hand, Loader2, Mail, MonitorDown, Plug, Send, ShieldCheck, TriangleAlert } from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import MarkdownMessage from '@/app/markdown-message';
import VisualCard from './VisualCard';
import { actionTitle, READ_ONLY, SERVICE_LABEL } from './action-text';

// ============================================================
// v3.2.0: Kod bo'limi suhbatining qatorlari. Buyruq va kod o'rniga — oddiy
// gap: «Papka ko'rildi, 412 ta fayl». Batafsili bosilganda ochiladi.
// ============================================================

function StateDot({ state }) {
  const base = 'mt-[3px] flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-full';
  if (state === 'running') return <Loader2 size={18} className="mt-[3px] flex-shrink-0 animate-spin text-[var(--tg-gold)]" />;
  if (state === 'ok') return <span className={`${base} bg-[color-mix(in_srgb,var(--tg-neon)_20%,transparent)] text-[var(--tg-neon)]`}><Check size={11} strokeWidth={3} /></span>;
  if (state === 'denied' || state === 'blocked') return <span className={`${base} bg-[color-mix(in_srgb,var(--tg-gold)_18%,transparent)] text-[var(--tg-gold)]`}><Ban size={11} strokeWidth={2.6} /></span>;
  if (state === 'error') return <span className={`${base} bg-rose-500/15 text-rose-400`}><TriangleAlert size={11} strokeWidth={2.6} /></span>;
  return <span className={`${base} bg-[var(--tg-hover-strong)] text-[var(--tg-text-3)]`}><span className="h-1.5 w-1.5 rounded-full bg-current" /></span>;
}

export function ActionRow({ it, desktop }) {
  const [open, setOpen] = useState(false);
  const details = Boolean(it.output || it.code);
  const line = [String(it.note || '').replace(/[.\s]+$/, ''), it.summary].filter(Boolean).join(', ');
  return (
    <div className="tg-step tg-msg-in" data-state={it.state} data-testid="code-step">
      <StateDot state={it.state} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => details && setOpen((x) => !x)} disabled={!details} aria-expanded={details ? open : undefined} className="group flex w-full items-start gap-2 text-left disabled:cursor-default">
          <span className="min-w-0 flex-1 text-[14px] leading-[1.55]">
            <span className={it.state === 'running' ? 'tg-shimmer-text font-medium' : 'font-medium text-[var(--tg-text-1)]'}>{actionTitle(it.name, it.state)}</span>
            {line && <span className="break-words text-[var(--tg-text-3)]">: {line}</span>}
          </span>
          {details && <ChevronDown size={15} className={`mt-1 flex-shrink-0 text-[var(--tg-text-4)] transition group-hover:text-[var(--tg-text-2)] ${open ? 'rotate-180' : ''}`} />}
        </button>
        {it.state === 'running' && desktop && !READ_ONLY.has(it.name) && !(it.name === 'computer' && it.summary !== undefined) && (
          <p className="tg-step-hint mt-0.5 flex items-center gap-1.5 text-[12.5px] text-[var(--tg-gold)]">
            <Hand size={13} /> Kompyuteringizdagi oynada ruxsat soʻralgan boʻlsa — tasdiqlang
          </p>
        )}
        {open && (
          <div className="mt-1.5 space-y-1.5">
            {it.code && <pre className="tg-act-out tg-scroll">{it.code}</pre>}
            {it.output && <pre className="tg-act-out tg-scroll">{it.output}</pre>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Hisob belgisi: brauzerda boshqa hisob ochiq bo'lsa ogohlantirish uchun (email manzilga yozilmaydi). */
async function accountTag(email) {
  try {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).toLowerCase()));
    return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

/** Xizmatni ulash: ruxsat sahifasi oddiy brauzerda ochiladi, ulangach suhbat o'zi davom etadi. */
function ConnectCard({ it, onAnswer }) {
  const [opened, setOpened] = useState(false);
  const label = SERVICE_LABEL[it.service] || it.service;
  useEffect(() => {
    if (!opened) return undefined;
    let live = true;
    const check = async () => {
      try {
        const j = await (await fetch('/api/connect', { cache: 'no-store' })).json();
        if (live && j.services?.some((s) => s.id === it.service && s.connected)) onAnswer(it.key, { ok: true, name: label });
      } catch {}
    };
    const t = setInterval(check, 3000);
    window.addEventListener('focus', check);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener('focus', check);
    };
  }, [opened, it.key, it.service, label, onAnswer]);
  async function open() {
    // Oyna bosish paytida ochiladi (aks holda brauzer uni bloklaydi), manzil keyin qo'yiladi.
    const tab = window.tgDesktop?.openExternal ? null : window.open('about:blank', '_blank');
    let tag = '';
    try {
      tag = await accountTag((await (await fetch('/api/connect', { cache: 'no-store' })).json()).email);
    } catch {}
    const url = `${window.location.origin}/xizmatlar?ulash=${encodeURIComponent(it.service)}${tag ? `&h=${tag}` : ''}`;
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else if (window.tgDesktop?.openExternal) window.tgDesktop.openExternal(url);
    else window.location.assign(url);
    setOpened(true);
  }
  return (
    <div className="tg-ask tg-msg-in" data-testid="ask-connect">
      <p className="flex items-start gap-2 text-[15px] font-semibold leading-snug">
        <Plug size={17} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> {it.title}
      </p>
      {it.text && <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">{it.text}</p>}
      <p className="mt-1 text-[13px] leading-relaxed text-[var(--tg-text-3)]">{opened ? 'Brauzerda ruxsat bering. Ulangach, ish shu yerdan davom etadi.' : 'Brauzer ochiladi va siz oʻzingiz ruxsat berasiz. Parolingiz bizga koʻrinmaydi.'}</p>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <button type="button" onClick={open} className="tg-btn tg-btn-primary h-10 px-4 text-[13.5px]" data-testid="ask-connect-open">
          {opened ? <Loader2 size={15} className="animate-spin" /> : <Plug size={15} />} <span className="relative">{opened ? 'Kutilyapti, qayta ochish' : `${label}ni ulash`}</span>
        </button>
        <button type="button" onClick={() => onAnswer(it.key, { ok: false })} className="tg-btn tg-btn-ghost h-10 px-3.5 text-[13.5px]" data-testid="ask-no">
          Kerak emas
        </button>
      </div>
    </div>
  );
}

/** Birovga boradigan yoki o'zgartiradigan amal: mazmuni to'liq ko'rinadi, keyin tasdiqlanadi. */
function ConfirmCard({ it, onAnswer }) {
  const Icon = /xat/i.test(it.title) ? Mail : /kalendar/i.test(it.title) ? CalendarDays : ShieldCheck;
  return (
    <div className="tg-ask tg-msg-in" data-warn={it.warn ? 'true' : undefined} data-testid="ask-confirm">
      <p className="flex items-start gap-2 text-[15px] font-semibold leading-snug">
        <Icon size={17} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" /> {it.title}
      </p>
      <div className="tg-scroll mt-2.5 max-h-72 space-y-1 overflow-y-auto rounded-xl bg-[var(--tg-hover)] px-3.5 py-3 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
        {(it.rows || []).map((l, i) => (
          <p key={i} className="break-words">{l}</p>
        ))}
        {it.body && <p className="whitespace-pre-wrap break-words border-t border-[var(--tg-border)] pt-2 text-[var(--tg-text-1)] first:border-0 first:pt-0">{it.body}</p>}
      </div>
      <div className="mt-3.5 flex flex-wrap gap-2">
        <button type="button" onClick={() => onAnswer(it.key, { ok: true })} className="tg-btn tg-btn-primary h-10 px-4 text-[13.5px]" data-testid="ask-yes">
          {it.yes === 'Yuborish' ? <Send size={15} /> : <Check size={15} />} <span className="relative">{it.yes || 'Ha'}</span>
        </button>
        <button type="button" onClick={() => onAnswer(it.key, { ok: false })} className="tg-btn tg-btn-secondary h-10 px-4 text-[13.5px]" data-testid="ask-no">
          Yoʻq
        </button>
      </div>
    </div>
  );
}

function AskCard({ it, onAnswer }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  if (it.state !== 'waiting') {
    // Javob berilgan savol: faqat ochilgan papka eslatib turiladi — natijani amal qatorining o'zi aytadi.
    if (it.kind === 'approve' || it.kind === 'confirm' || it.state === 'cancelled') return null;
    const yes = it.state === 'yes';
    const service = SERVICE_LABEL[it.service] || '';
    const text = it.kind === 'connect' ? (yes ? `${service} ulandi` : `${service} ulanmadi`) : yes ? `Papka ochildi: ${it.note || ''}` : 'Papka tanlanmadi';
    return (
      <div className="tg-step" data-state={yes ? 'ok' : 'denied'}>
        <StateDot state={yes ? 'ok' : 'denied'} />
        <p className="text-[14px] leading-[1.55] text-[var(--tg-text-2)]">{text}</p>
      </div>
    );
  }
  if (it.kind === 'connect') return <ConnectCard it={it} onAnswer={onAnswer} />;
  if (it.kind === 'confirm') return <ConfirmCard it={it} onAnswer={onAnswer} />;
  if (it.kind === 'folder' || it.kind === 'grant') {
    const grant = it.kind === 'grant';
    async function pick() {
      setErr('');
      setBusy(true);
      try {
        if (grant) {
          // Ilova: papkani kompyuterning o'z oynasida foydalanuvchi tanlaydi.
          const ob = window.tgDesktop.onboarding;
          const r = await ob.pickFolder();
          if (!r?.ok) {
            if (r?.error) setErr(r.error);
            return;
          }
          const s = await ob.status();
          const res = await ob.setFolders([...new Set([...(s?.allowedRoots || []), r.path])]);
          const bad = (res?.results || []).find((x) => x.path === r.path && !x.ok);
          if (bad) setErr(bad.error);
          else onAnswer(it.key, { ok: true, name: r.path.split(/[\\/]/).pop() });
          return;
        }
        const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'tg-code' });
        onAnswer(it.key, { ok: true, handle });
      } catch (e) {
        if (e?.name !== 'AbortError') setErr(grant ? 'Papka ochilmadi, qayta urinib koʻring.' : 'Bu papkani brauzer ochmadi. Uning ichidagi boshqa papkani tanlang yoki kompyuter ilovasidan foydalaning.');
      } finally {
        setBusy(false);
      }
    }
    return (
      <div className="tg-ask tg-msg-in" data-testid="ask-folder">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <FolderOpen size={17} className="flex-shrink-0 text-[var(--tg-neon)]" /> {grant ? 'Bu papkaga hali ruxsat bermagansiz' : 'Qaysi papkada ishlaylik?'}
        </p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">{grant ? (
            <>
              {it.path && <b className="break-all font-semibold text-[var(--tg-text-1)]">{it.path}</b>} papkasini tanlab, ruxsat bering. Ish shu yerdan davom etadi.
            </>
          ) : (
            'Papkani tanlang — faqat oʻsha papka ochiladi. Fayllaringiz serverga koʻchirilmaydi, oʻzgarishdan oldin sizdan soʻraladi.'
          )}
        </p>
        {err && <p className="mt-2 text-[13px] text-[var(--tg-gold)]" role="alert">{err}</p>}
        <div className="mt-3.5 flex flex-wrap gap-2">
          <button type="button" onClick={pick} disabled={busy} className="tg-btn tg-btn-primary h-10 px-4 text-[13.5px]" data-testid="ask-folder-pick">
            <FolderOpen size={15} /> <span className="relative">Papkani tanlash</span>
          </button>
          <button type="button" onClick={() => onAnswer(it.key, { ok: false })} className="tg-btn tg-btn-ghost h-10 px-3.5 text-[13.5px]" data-testid="ask-no">
            Kerak emas
          </button>
        </div>
      </div>
    );
  }
  const lines = it.lines || [];
  return (
    <div className="tg-ask tg-msg-in" data-warn={it.warn ? 'true' : undefined} data-testid="ask-approve">
      <p className="flex items-start gap-2 text-[15px] font-semibold leading-snug">
        <ShieldCheck size={17} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" /> {it.title}
      </p>
      {it.note && <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">{it.note}</p>}
      {lines.length > 0 && (
        <ul className="tg-scroll mt-2.5 max-h-52 space-y-1 overflow-y-auto rounded-xl bg-[var(--tg-hover)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--tg-text-2)]">
          {lines.map((l, i) => (
            <li key={i} className="break-words">{l}</li>
          ))}
        </ul>
      )}
      {it.detail && (
        <details className="mt-2">
          <summary className="cursor-pointer select-none text-[12.5px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]">Ichida nima yoziladi</summary>
          <pre className="tg-act-out tg-scroll mt-1.5">{it.detail}</pre>
        </details>
      )}
      <div className="mt-3.5 flex flex-wrap gap-2">
        <button type="button" onClick={() => onAnswer(it.key, { ok: true })} className="tg-btn tg-btn-primary h-10 px-4 text-[13.5px]" data-testid="ask-yes">
          <Check size={15} /> <span className="relative">Ruxsat berish</span>
        </button>
        <button type="button" onClick={() => onAnswer(it.key, { ok: false })} className="tg-btn tg-btn-secondary h-10 px-4 text-[13.5px]" data-testid="ask-no">
          Rad etish
        </button>
      </div>
    </div>
  );
}

function saveFile(f) {
  const type = /\.html?$/i.test(f.name) ? 'text/html' : /\.csv$/i.test(f.name) ? 'text/csv' : /\.json$/i.test(f.name) ? 'application/json' : 'text/plain';
  // Excel o'zbekcha harflarni to'g'ri ochishi uchun CSV boshiga BOM qo'yamiz.
  const body = type === 'text/csv' && !f.content.startsWith('\uFEFF') ? `\uFEFF${f.content}` : f.content;
  const url = URL.createObjectURL(new Blob([body], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** AI tomoni: birinchi qatorda logotip, qolganlari shu ustunda. */
function Side({ first, thinking, children }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 w-[30px] flex-shrink-0">{first && <BrandMark size={30} variant="static" thinking={thinking} />}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export default function CodeItems({ chat, running, desktop, onAnswer, onVisualEvent, onSwap, onFix }) {
  const { items, visuals = {} } = chat;
  const lastVisual = [...items].reverse().find((it) => it.type === 'visual' && ['ok', 'fixing'].includes(it.state))?.key;
  const last = items[items.length - 1];
  // AI keyingi qadamni o'ylayapti: oxirgi qatorda ish ketmayotgan bo'lsa ko'rsatamiz.
  const waiting = running && !['running', 'waiting', 'making', 'fixing'].includes(last?.state);

  const asking = items.some((it) => it.type === 'ask' && it.state === 'waiting');

  return (
    <div className="space-y-3.5" data-testid="code-items">
      {items.map((it, i) => {
        if (it.type === 'ask' && it.state !== 'waiting' && (it.kind === 'approve' || it.kind === 'confirm' || it.state === 'cancelled')) return null;
        if (asking && it.type === 'action' && it.state === 'running') return null; // avval ruxsat
        if (it.type === 'user') {
          return (
            <div key={it.key} className="tg-msg-in flex justify-end pl-10 pt-3 first:pt-0 sm:pl-16" data-testid="code-user">
              <div className="max-w-full whitespace-pre-wrap break-words rounded-[20px] rounded-tr-md border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-2.5 text-[15px] leading-relaxed">{it.text}</div>
            </div>
          );
        }
        const first = i === 0 || items[i - 1].type === 'user' || (items[i - 1].type === 'ask' && items[i - 2]?.type === 'user' && items[i - 1].kind === 'approve');
        let body = null;
        if (it.type === 'ai') {
          body = (
            <div className={`tg-msg-in text-[15px] leading-relaxed ${it.final ? '' : 'text-[var(--tg-text-2)]'}`} data-testid={it.final ? 'code-final' : 'code-say'}>
              <MarkdownMessage content={it.text} />
            </div>
          );
        } else if (it.type === 'action') body = <ActionRow it={it} desktop={desktop} />;
        else if (it.type === 'ask') body = <AskCard it={it} onAnswer={onAnswer} />;
        else if (it.type === 'visual') body = <VisualCard it={it} v={visuals[it.id]} active={it.key === lastVisual} onEvent={onVisualEvent} onSwap={onSwap} onFix={onFix} busy={running} />;
        else if (it.type === 'files') {
          body = (
            <div className="flex flex-wrap gap-2">
              {it.files.map((f, k) => (
                <button key={k} type="button" onClick={() => saveFile(f)} className="tg-msg-in flex max-w-full items-center gap-2.5 rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-3.5 py-2.5 text-left text-[13.5px] transition hover:border-[var(--tg-border-strong)]" data-testid="code-file">
                  <FileText size={16} className="flex-shrink-0 text-[var(--tg-gold)]" />
                  <span className="min-w-0 truncate font-medium">{f.name}</span>
                  <Download size={15} className="flex-shrink-0 text-[var(--tg-text-3)]" />
                </button>
              ))}
            </div>
          );
        } else if (it.type === 'link') {
          body = (
            <a href={it.url} target="_blank" rel="noreferrer" className="tg-btn tg-btn-secondary tg-msg-in inline-flex h-10 max-w-full px-4 text-[13.5px]" data-testid="code-link">
              <ExternalLink size={15} className="flex-shrink-0" /> <span className="truncate">{it.text}</span>
            </a>
          );
        } else if (it.type === 'app') {
          body = (
            <div className="tg-ask tg-msg-in" data-testid="code-need-app">
              <p className="flex items-center gap-2 text-[15px] font-semibold">
                <MonitorDown size={17} className="text-[var(--tg-gold)]" /> Buning uchun kompyuter ilovasi kerak
              </p>
              {it.text && <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">{it.text}</p>}
              <Link href="/yuklab-olish" className="tg-btn tg-btn-primary mt-3.5 inline-flex h-10 px-4 text-[13.5px]">
                <Download size={15} /> <span className="relative">Ilovani yuklab olish</span>
              </Link>
            </div>
          );
        } else if (it.type === 'note') body = <p className="text-[12.5px] text-[var(--tg-text-4)]">{it.text}</p>;
        if (!body) return null;
        return (
          <Side key={it.key} first={first} thinking={running && it === last}>
            {body}
          </Side>
        );
      })}
      {waiting && (
        <Side first={last?.type === 'user'} thinking>
          <p className="tg-shimmer-text pt-1 text-[14px]" aria-live="polite" data-testid="code-thinking">
            {last?.type === 'user' ? 'Oʻylayapman…' : 'Davom etyapman…'}
          </p>
        </Side>
      )}
    </div>
  );
}
