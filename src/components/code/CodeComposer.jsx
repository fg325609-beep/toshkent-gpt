'use client';

// ============================================================
// Kod bo'limining yozish qatori — Chat'dagi bilan bir xil: suhbat boshlanmaganda
// o'rtada va katta, keyin pastda. Enter — yuborish, Shift+Enter — yangi qator.
// Kompyuter ilovasida lokal AI o'rnatilgan bo'lsa — «Kompyuterda / Bulutda».
// ============================================================

import { useEffect, useRef } from 'react';
import { ArrowUp, Cloud, Cpu, Folder, Loader2, Mic, Square } from 'lucide-react';
import { AGENT_MAX_PROMPT } from '@/lib/code-studio';
import { useDictation } from './useDictation';

export default function CodeComposer({ value, onChange, onSend, onStop, busy = false, big = false, cantSend = false, placeholder = '', engine = 'cloud', local = null, onEngine, folder = '', onError, footnote = '' }) {
  const taRef = useRef(null);
  const mic = useDictation({ onText: (t) => onChange((v) => (v ? `${v} ${t}` : t)), onError });

  useEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, big ? 320 : 200)}px`;
  }, [value, big]);

  // Kompyuterda — sahifa ochilishi bilan yozsa bo'ladi (telefonda klaviatura o'zi chiqib ketmasin).
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) taRef.current?.focus({ preventScroll: true });
  }, [big]);

  const canSend = Boolean(value.trim()) && !busy && !cantSend;

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      if (canSend) onSend();
    }
  }

  const seg = (id, icon, label, title) => (
    <button
      type="button"
      role="radio"
      aria-checked={engine === id}
      onClick={() => onEngine(id)}
      disabled={busy}
      title={title}
      className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition ${engine === id ? 'bg-[var(--tg-hover-strong)] text-[var(--tg-text-1)]' : 'text-[var(--tg-text-3)]'}`}
      data-testid={`engine-${id}`}
    >
      {icon} {label}
    </button>
  );

  return (
    <div className="w-full">
      <div className={`tg-composer rounded-[26px] border border-[var(--tg-border)] bg-[var(--tg-surface-2)] px-2.5 pb-2 pt-2 transition ${big ? 'shadow-[var(--tg-shadow-lg)]' : 'shadow-[var(--tg-shadow-md)]'}`} data-testid="code-composer">
        <label className="sr-only" htmlFor="code-prompt">
          Vazifa
        </label>
        <textarea
          ref={taRef}
          id="code-prompt"
          data-testid="code-prompt"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={AGENT_MAX_PROMPT}
          enterKeyHint="send"
          placeholder={placeholder}
          className={`w-full resize-none bg-transparent leading-relaxed text-[var(--tg-text-1)] placeholder-[var(--tg-text-4)] outline-none tg-scroll ${big ? 'min-h-[84px] px-3 py-2.5 text-[16px] lg:min-h-[112px] lg:text-[17px]' : 'min-h-[44px] px-2.5 py-2 text-[15px]'}`}
        />
        <div className="flex items-center gap-1.5 pt-0.5">
          {local?.installed && onEngine && (
            <div className="inline-flex flex-shrink-0 rounded-full border border-[var(--tg-border)] bg-[var(--tg-surface)] p-0.5" role="radiogroup" aria-label="Video va oʻyinni qaysi AI yasaydi" data-testid="code-engine">
              {seg('local', <Cpu size={12} />, 'Kompyuterda', 'Video va oʻyinlarni kompyuteringizdagi AI yasaydi — limit sarflanmaydi')}
              {seg('cloud', <Cloud size={12} />, 'Bulutda', 'Video va oʻyinlarni bulutdagi kuchli AI yasaydi')}
            </div>
          )}
          {folder && (
            <span className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full border border-[var(--tg-border)] px-2.5 text-[11.5px] text-[var(--tg-text-2)]" title={`Ochilgan papka: ${folder}`} data-testid="code-folder">
              <Folder size={12} className="flex-shrink-0 text-[var(--tg-neon)]" /> <span className="truncate">{folder}</span>
            </span>
          )}
          <div className="flex-1" />
          {mic.supported && (
            <button
              type="button"
              onClick={mic.toggle}
              disabled={mic.state === 'working'}
              title={mic.state === 'working' ? 'Matnga oʻgirilyapti…' : mic.state === 'listening' ? 'Yozishni toʻxtatish' : 'Ovoz bilan yozish'}
              aria-label={mic.state === 'listening' ? 'Yozishni toʻxtatish' : 'Ovoz bilan yozish'}
              className={`tg-iconbtn disabled:opacity-60 ${mic.state === 'listening' ? 'tg-recording bg-red-500/15 text-red-400' : ''}`}
              data-testid="code-mic"
            >
              {mic.state === 'working' ? <Loader2 size={15} className="animate-spin" /> : mic.state === 'listening' ? <Square size={14} /> : <Mic size={16} />}
            </button>
          )}
          {busy ? (
            <button type="button" onClick={onStop} title="Toʻxtatish" aria-label="Toʻxtatish" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-text-1)] text-[var(--tg-bg)] transition hover:opacity-90" data-testid="code-stop">
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button type="button" onClick={onSend} disabled={!canSend} title="Yuborish (Enter)" aria-label="Yuborish" className="tg-sendbtn flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[#0A0A0B] transition disabled:cursor-not-allowed disabled:opacity-30" data-testid="code-send">
              <ArrowUp size={17} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>
      {footnote && <p className="mt-2 text-center text-[11px] text-[var(--tg-text-4)]">{footnote}</p>}
    </div>
  );
}
