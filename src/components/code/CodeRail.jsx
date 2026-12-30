'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CircleHelp, CreditCard, Laptop, MonitorDown, PanelLeftClose, Plug, Plus, RefreshCw, Search, Settings, Trash2, X } from 'lucide-react';
import BrandMark, { BrandWordmark } from '@/components/BrandMark';

// ============================================================
// Kod bo'limining chap paneli — Chat'dagi panel bilan bir xil ko'rinishda:
// yangi vazifa, oldingi vazifalar, pastda kerakli bo'limlar.
// ============================================================

function group(iso) {
  const t = Date.parse(iso) || 0;
  const n = new Date();
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return t >= today ? 'Bugun' : t >= today - 86400000 ? 'Kecha' : t >= today - 6 * 86400000 ? 'Oxirgi 7 kun' : 'Avvalgi';
}

export default function CodeRail({ open, railOpen, chats, activeId, running, access, desktop, updateTo, services, onClose, onCollapse, onNew, onOpen, onDelete, onComputer }) {
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState(''); // o'chirishni tasdiqlash kutilayotgan vazifa
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? chats.filter((c) => c.title?.toLowerCase().includes(s) || c.items?.some((i) => i.text?.toLowerCase().includes(s))) : chats;
    const m = new Map();
    for (const c of list) {
      const g = group(c.updatedAt);
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(c);
    }
    return [...m];
  }, [chats, q]);
  const pct = access?.limit ? Math.min(100, Math.round((access.used / access.limit) * 100)) : 0;
  const nav = 'tg-navlink flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-[var(--tg-text-2)] transition hover:bg-[var(--tg-hover)] hover:text-[var(--tg-text-1)]';

  const panel = (overlay) => (
    <div className="flex h-full w-full flex-col border-r border-[var(--tg-border)] bg-[var(--tg-surface-2)] p-3" data-testid={overlay ? 'code-rail-mobile' : 'code-rail'}>
      <div className="mb-3 flex items-center gap-2.5 px-1">
        <BrandMark size={30} variant="ring" />
        <h2 className="flex-1 truncate leading-none">
          <BrandWordmark size={15} />
        </h2>
        <button type="button" onClick={overlay ? onClose : onCollapse} title={overlay ? 'Yopish' : 'Panelni yopish'} aria-label="Panelni yopish" className="tg-iconbtn h-7 w-7">
          {overlay ? <X size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>
      <button type="button" onClick={onNew} disabled={running} className="tg-sendbtn mb-3 flex w-full flex-shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#0A0A0B] transition hover:opacity-90 disabled:opacity-50" data-testid="rail-new">
        <Plus size={16} /> Yangi vazifa
      </button>
      {chats.length > 4 && (
        <div className="relative mb-3 flex-shrink-0">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--tg-text-4)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Vazifalarda qidirish…" aria-label="Vazifalarda qidirish" className="w-full rounded-xl border border-[var(--tg-border)] bg-[var(--tg-hover)] py-2 pl-8 pr-3 text-xs outline-none placeholder:text-[var(--tg-text-4)] focus:border-[var(--tg-border-strong)]" />
        </div>
      )}
      <div className="tg-scroll flex-1 space-y-3 overflow-y-auto">
        {!chats.length && <p className="mt-6 px-3 text-center text-xs leading-relaxed text-[var(--tg-text-4)]">Vazifalaringiz shu yerda saqlanadi.</p>}
        {chats.length > 0 && !groups.length && <p className="mt-6 text-center text-xs text-[var(--tg-text-4)]">Hech narsa topilmadi.</p>}
        {groups.map(([label, list]) => (
          <div key={label}>
            <p className="mb-1 px-1 text-[11px] font-medium text-[var(--tg-text-4)]">{label}</p>
            <div className="space-y-0.5">
              {list.map((c) =>
                ask === c.id ? (
                  <div key={c.id} className="flex items-center gap-1 rounded-xl bg-[var(--tg-hover)] px-2.5 py-1.5 text-[12px]">
                    <span className="min-w-0 flex-1 truncate">Oʻchirilsinmi?</span>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 font-semibold text-rose-400 hover:bg-rose-500/10"
                      onClick={() => {
                        setAsk('');
                        onDelete(c.id);
                      }}
                      data-testid="rail-delete-yes"
                    >
                      Ha
                    </button>
                    <button type="button" className="rounded-md px-2 py-1 text-[var(--tg-text-2)] hover:bg-[var(--tg-hover-strong)]" onClick={() => setAsk('')}>
                      Yoʻq
                    </button>
                  </div>
                ) : (
                  <div key={c.id} className={`group flex items-center rounded-xl pl-2.5 pr-1 transition ${c.id === activeId ? 'bg-[var(--tg-hover-strong)]' : 'hover:bg-[var(--tg-hover)]'}`} data-testid="rail-item">
                    <button type="button" disabled={running && c.id !== activeId} onClick={() => c.id !== activeId && onOpen(c)} title={running && c.id !== activeId ? 'Avval joriy vazifa tugasin' : c.title} className="min-w-0 flex-1 truncate py-2 text-left text-[12.5px] font-medium text-[var(--tg-text-1)] disabled:opacity-50">
                      {c.title}
                    </button>
                    {!(running && c.id === activeId) && (
                      <button type="button" onClick={() => setAsk(c.id)} aria-label={`${c.title}: oʻchirish`} title="Oʻchirish" className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-[var(--tg-text-4)] opacity-70 transition hover:bg-[var(--tg-hover-strong)] hover:text-rose-400 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex-shrink-0 border-t border-[var(--tg-border)] pt-2">
        {access?.limit > 0 && (
          <Link href="/tariflar" className="mb-2 block rounded-xl border border-[var(--tg-border)] bg-[var(--tg-hover)] px-2.5 py-2 transition hover:border-[var(--tg-border-strong)]" data-testid="rail-limit">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold">Bugungi vazifalar</span>
              <span className="tabular-nums text-[var(--tg-text-3)]">
                {Math.min(access.used, access.limit)}/{access.limit}
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--tg-border)]">
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, var(--tg-gold), var(--tg-teal))' }} />
            </div>
          </Link>
        )}
        {desktop ? (
          <button type="button" onClick={onComputer} className={nav} data-testid="rail-computer">
            <Laptop size={15} className="text-[var(--tg-neon)]" /> Kompyuterim va agentlar
          </button>
        ) : (
          <Link href="/yuklab-olish" className={nav}>
            <MonitorDown size={15} className="text-[var(--tg-gold-hi)]" /> Kompyuterga yuklab olish
          </Link>
        )}
        {desktop && updateTo && (
          <Link href="/yuklab-olish" className={nav} data-testid="rail-update">
            <RefreshCw size={15} className="text-[var(--tg-gold)]" /> Ilovani yangilash ({updateTo})
          </Link>
        )}
        {services && (
          <Link href="/xizmatlar" className={nav} data-testid="rail-services">
            <Plug size={15} /> Ulangan xizmatlar
          </Link>
        )}
        <Link href="/code/tanishuv" className={nav} data-testid="rail-intro">
          <CircleHelp size={15} /> Nimalar qila oladi
        </Link>
        <Link href="/tariflar" className={nav}>
          <CreditCard size={15} /> Tariflar
        </Link>
        <Link href="/sozlamalar" className={nav}>
          <Settings size={15} /> Sozlamalar
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {railOpen && <aside className="fixed inset-y-0 left-0 z-30 hidden w-[272px] lg:block">{panel(false)}</aside>}
      {open && (
        <div className="fixed inset-0 z-40 flex justify-start lg:hidden">
          <div className="absolute inset-0 bg-[var(--tg-overlay)]" onClick={onClose} />
          <div className="tg-sidebar-in relative h-full w-full max-w-xs">{panel(true)}</div>
        </div>
      )}
    </>
  );
}
