'use client';

// ============================================================
// v3.1.0: "Kompyuter xotirasi" — kompyuter ilovasidagi AI eslab qolgan
// narsalar (faktlar, eslatmalar, fayl tahlili xulosalari).
//  * Ilovada: kompyuterdagi shifrlangan xotira + "akkaunt bilan sinxronlash".
//  * Brauzer/telefonda: akkauntga sinxronlangan nusxa (serverda shifrlangan).
// Har bir yozuvni o'chirish mumkin; o'chirish hamma joyga tarqaladi.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { HardDrive, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Section, IconChip, Toggle } from '@/components/ui/kit';
import { showToast } from '@/lib/toast';
import { desktopV2, syncMemory } from '@/lib/desktop-bridge';

const KIND_LABEL = { fakt: 'Fakt', eslatma: 'Eslatma', tahlil: 'Fayl tahlili' };

/** O'chirish belgisi — boshqa qurilmalarga ham "o'chirildi" deb tarqaladi. */
function tombstone(it) {
  return { id: it.id, deleted: true, updatedAt: Date.now(), createdAt: it.createdAt };
}

export default function ComputerMemorySection() {
  const [items, setItems] = useState(null);
  const [inApp, setInApp] = useState(false);
  const [sync, setSync] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    const d = desktopV2();
    setInApp(Boolean(d));
    try {
      if (d) {
        const r = await d.memory.list();
        setItems(r?.items || []);
        setSync(Boolean(r?.sync));
      } else {
        const r = await fetch('/api/memory', { cache: 'no-store' });
        const j = r.ok ? await r.json() : { items: [] };
        setItems((j.items || []).filter((it) => !it.deleted));
      }
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(it) {
    setBusyId(it.id);
    try {
      const d = desktopV2();
      if (d) {
        await d.memory.remove(it.id);
        await syncMemory();
      } else {
        const r = await fetch('/api/memory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: [tombstone(it)] }),
        });
        if (!r.ok) throw new Error('Oʻchirib boʻlmadi');
      }
      await load();
    } catch (err) {
      showToast(String(err?.message || err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSync() {
    const d = desktopV2();
    if (!d) return;
    const next = !sync;
    const r = await d.memory.setSync(next);
    setSync(Boolean(r?.sync));
    if (next) {
      setSyncing(true);
      const s = await syncMemory();
      setSyncing(false);
      showToast(s?.ok ? 'Xotira akkaunt bilan sinxronlandi' : 'Sinxronlab boʻlmadi — keyinroq qayta urinib koʻring', s?.ok ? 'success' : 'error');
      load();
    }
  }

  async function clearAll() {
    const d = desktopV2();
    if (!d) return;
    const r = await d.memory.clear();
    if (r?.ok) {
      await syncMemory();
      showToast('Xotira tozalandi', 'success');
      load();
    }
  }

  const list = items || [];
  if (!inApp && items !== null && list.length === 0) return null; // brauzerda va bo'sh — ko'rsatmaymiz

  return (
    <Section title="Kompyuter xotirasi" hint={inApp ? 'Kompyuteringizda shifrlangan holda saqlanadi' : 'Kompyuter ilovasidan sinxronlangan (shifrlangan)'}>
      {inApp && (
        <button type="button" onClick={toggleSync} className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left" data-testid="memory-sync">
          <IconChip icon={syncing ? RefreshCw : HardDrive} tone="teal" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-medium">Akkaunt bilan sinxronlash</span>
            <span className="mt-0.5 block text-[12px] leading-snug text-[var(--tg-text-3)]">Yoqilsa — telefon va saytdagi chat ham shu narsalarni eslaydi</span>
          </span>
          <Toggle on={sync} busy={syncing} />
        </button>
      )}
      {items === null ? (
        <div className="flex items-center gap-2 px-4 py-4 text-[13px] text-[var(--tg-text-3)]">
          <Loader2 size={15} className="animate-spin" /> Yuklanmoqda…
        </div>
      ) : list.length === 0 ? (
        <p className="px-4 py-4 text-[13px] leading-relaxed text-[var(--tg-text-3)]">
          Hozircha boʻsh. «Kompyuter» rejimida AI ga «buni eslab qol» desangiz yoki fayl tahlil qildirsangiz — shu yerda paydo boʻladi.
        </p>
      ) : (
        list.map((it) => (
          <div key={it.id} className="tg-row flex items-start gap-3 px-4 py-3" data-testid="memory-item">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--tg-text-4)]">{KIND_LABEL[it.kind] || 'Eslatma'}</p>
              <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">{it.text}</p>
            </div>
            <button
              type="button"
              onClick={() => remove(it)}
              disabled={busyId === it.id}
              aria-label="Oʻchirish"
              className="tg-iconbtn flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl hover:!text-[#F87171]"
            >
              {busyId === it.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
            </button>
          </div>
        ))
      )}
      {inApp && list.length > 0 && (
        <button type="button" onClick={clearAll} className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left text-[14px] font-medium text-[#F87171]">
          <Trash2 size={16} /> Kompyuter xotirasini tozalash
        </button>
      )}
    </Section>
  );
}
