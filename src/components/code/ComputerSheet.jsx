'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, Cpu, FolderOpen, Laptop, ListChecks, Loader2, Play, Trash2, X } from 'lucide-react';

// ============================================================
// v3.2.0: «Kompyuterim» oynasi (faqat ilovada): agentlar, ruxsat sozlamasi,
// papka va amallar jurnali. Asosiy sahifada joy egallamaydi — kerak bo'lsa ochiladi.
// ============================================================

function Agents({ refreshKey }) {
  const [agents, setAgents] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const r = await window.tgDesktop?.agents.list().catch(() => null);
    setAgents(r?.ok ? r.result.agents : []);
  }, []);
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function act(op, a) {
    setBusy(`${op}:${a.id}`);
    setMsg('');
    const r = await window.tgDesktop.agents[op](a.id).catch((e) => ({ ok: false, error: String(e) }));
    setBusy('');
    setMsg(r?.ok ? (op === 'run' ? `«${a.name}» ishladi.` : `«${a.name}» oʻchirildi.`) : r?.denied ? 'Rad etildi.' : r?.error || 'Bajarilmadi');
    load();
  }

  if (agents === null) return <p className="text-[13px] text-[var(--tg-text-3)]">Yuklanmoqda…</p>;
  if (!agents.length) return <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">Hali agent yoʻq. Suhbatda yozing: «Har kuni 21:00 da Hujjatlar papkamdan nusxa olib tur».</p>;
  return (
    <>
      <ul className="divide-y divide-[var(--tg-border)]">
        {agents.map((a) => (
          <li key={a.id} className="py-2.5 first:pt-0" data-testid="agent-row">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium">{a.name}</p>
                <p className="text-[12.5px] text-[var(--tg-text-3)]">
                  {a.label}
                  {a.lastRun ? `, oxirgi marta ${new Date(a.lastRun).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ', hali ishlamagan'}
                </p>
              </div>
              <button type="button" title="Hozir ishga tushirish" aria-label={`${a.name}: hozir ishga tushirish`} disabled={Boolean(busy)} onClick={() => act('run', a)} className="tg-iconbtn h-9 w-9">
                {busy === `run:${a.id}` ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              </button>
              <button type="button" title="Oʻchirish" aria-label={`${a.name}: oʻchirish`} disabled={Boolean(busy)} onClick={() => act('remove', a)} className="tg-iconbtn h-9 w-9 hover:text-rose-400">
                {busy === `remove:${a.id}` ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
              </button>
            </div>
            {a.lastLog && (
              <details className="mt-1">
                <summary className="cursor-pointer select-none text-[12.5px] text-[var(--tg-text-3)]">Oxirgi natija</summary>
                <pre className="tg-act-out tg-scroll mt-1">{a.lastLog}</pre>
              </details>
            )}
          </li>
        ))}
      </ul>
      {msg && <p className="mt-2 text-[13px] text-[var(--tg-text-2)]" role="status">{msg}</p>}
    </>
  );
}

export default function ComputerSheet({ desktop, local, refreshKey, onClose }) {
  const [autoRead, setAutoRead] = useState(Boolean(desktop?.autoApproveRead));
  useEffect(() => {
    window.tgDesktop?.info().then((i) => setAutoRead(Boolean(i?.autoApproveRead))).catch(() => {});
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function toggle() {
    const r = await window.tgDesktop?.settings.set({ autoApproveRead: !autoRead }).catch(() => null);
    if (r) setAutoRead(Boolean(r.autoApproveRead));
  }
  const btn = 'tg-btn tg-btn-secondary h-10 justify-start px-3.5 text-[13.5px]';

  return (
    <div className="tg-fade-in fixed inset-0 z-50 flex items-end justify-center bg-[var(--tg-overlay)] sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Kompyuterim" onClick={onClose}>
      <div className="tg-pop-in tg-scroll relative max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border border-[var(--tg-border)] bg-[var(--tg-bg)] p-5 shadow-[var(--tg-shadow-lg)] sm:max-w-lg sm:rounded-3xl sm:p-6" onClick={(e) => e.stopPropagation()} data-testid="computer-sheet">
        <div className="flex items-center gap-3">
          <Laptop size={19} className="text-[var(--tg-neon)]" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold leading-tight">Kompyuterim</h2>
            <p className="truncate text-[12.5px] text-[var(--tg-text-3)]">
              {desktop.osName}, ilova {desktop.version}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Yopish" className="tg-iconbtn h-9 w-9">
            <X size={17} />
          </button>
        </div>

        <h3 className="mt-6 flex items-center gap-2 text-[14px] font-semibold">
          <Clock size={15} className="text-[var(--tg-gold)]" /> Oʻzi ishlaydigan agentlar
        </h3>
        <div className="mt-2.5">
          <Agents refreshKey={refreshKey} />
        </div>

        <button type="button" onClick={toggle} className="mt-6 flex w-full items-center justify-between gap-4 border-t border-[var(--tg-border)] pt-5 text-left" role="switch" aria-checked={autoRead} data-testid="auto-read">
          <span className="text-[14px]">
            Fayllarni oʻqishga har safar soʻramaslik
            <span className="block text-[12.5px] text-[var(--tg-text-3)]">Oʻzgartirishdan oldin baribir soʻraladi</span>
          </span>
          <span className="tg-toggle" data-on={autoRead ? 'true' : 'false'} />
        </button>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => window.tgDesktop.open('workspace')} className={btn}>
            <FolderOpen size={15} /> ToshkentGPT papkasi
          </button>
          <button type="button" onClick={() => window.tgDesktop.open('log')} className={btn}>
            <ListChecks size={15} /> Bajarilgan amallar
          </button>
          {local && (
            <Link href="/desktop/sozlash?qayta=1#ai" className={`${btn} sm:col-span-2`} data-testid="engine-setup">
              <Cpu size={15} /> {local.installing != null ? `AI oʻrnatilyapti: ${Math.floor(local.installing)}%` : local.installed ? 'Kompyuterdagi AI sozlamalari' : 'AI’ni kompyuterning oʻziga oʻrnatish'}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
