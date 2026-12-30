'use client';

// ============================================================
// v3.1.0: Sozlamalar → Kompyuterlar. Akkauntingizga ulangan kompyuter
// ilovalari ro'yxati: har birini bir tugma bilan uzish mumkin — o'sha
// kompyuterdagi kirish darhol bekor bo'ladi. Notanish kompyuter ko'rinsa —
// uzing va parolingizni o'zgartiring.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { Laptop, Loader2, LogOut, ShieldAlert, Unplug } from 'lucide-react';
import { Section, IconChip } from '@/components/ui/kit';
import { showToast } from '@/lib/toast';

function ago(ms) {
  const s = Math.max(0, Math.round((Date.now() - Number(ms || 0)) / 1000));
  if (s < 90) return 'hozirgina';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} daqiqa oldin`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} soat oldin`;
  return `${Math.round(h / 24)} kun oldin`;
}

function day(ms) {
  try {
    return new Date(Number(ms)).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

export default function DevicesSection() {
  const [devices, setDevices] = useState(null);
  const [confirm, setConfirm] = useState(null); // did | 'all'
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    fetch('/api/desktop/devices', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { devices: [] }))
      .then((d) => setDevices(Array.isArray(d.devices) ? d.devices : []))
      .catch(() => setDevices([]));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Hamma joydan chiqish: brauzerlar, telefonlar va kompyuter ilovalari (shu qurilma ham).
  async function signOutAll() {
    setBusy('everywhere');
    try {
      const r = await fetch('/api/security/signout-all', { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Bajarib boʻlmadi');
      await signOut({ callbackUrl: '/' });
    } catch (err) {
      showToast(String(err?.message || err), 'error');
      setBusy(null);
    }
  }

  async function revoke(target) {
    setBusy(target);
    try {
      const r = await fetch('/api/desktop/devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(target === 'all' ? { all: true } : { did: target }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Uzib boʻlmadi');
      showToast(target === 'all' ? 'Hamma kompyuterlar uzildi' : 'Kompyuter uzildi', 'success');
      setConfirm(null);
      load();
    } catch (err) {
      showToast(String(err?.message || err), 'error');
    } finally {
      setBusy(null);
    }
  }

  const list = devices || [];
  return (
    <div id="kompyuterlar" className="scroll-mt-20">
      <Section
        title="Kompyuterlar"
        hint="Akkauntingizga ulangan kompyuter ilovalari"
        action={
          list.length > 1 ? (
            <button type="button" onClick={() => setConfirm('all')} className="text-[12px] font-semibold text-[#F87171] hover:underline" data-testid="devices-revoke-all">
              Hammasini uzish
            </button>
          ) : null
        }
      >
        {devices === null ? (
          <div className="flex items-center gap-2 px-4 py-4 text-[13px] text-[var(--tg-text-3)]">
            <Loader2 size={15} className="animate-spin" /> Yuklanmoqda…
          </div>
        ) : list.length === 0 ? (
          <div className="px-4 py-4 text-[13px] leading-relaxed text-[var(--tg-text-3)]" data-testid="devices-empty">
            Hali kompyuter ulanmagan.{' '}
            <Link href="/yuklab-olish" className="font-semibold text-[var(--tg-text-1)] underline-offset-2 hover:underline">
              Kompyuter ilovasini yuklab oling
            </Link>{' '}
            — AI kompyuteringizda ishlaydi.
          </div>
        ) : (
          list.map((d) => (
            <div key={d.did} className="tg-row flex items-center gap-3 px-4 py-3" data-testid="device-row">
              <IconChip icon={Laptop} tone="sky" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-medium">{d.platform || 'Kompyuter'}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--tg-text-3)]">
                  Ulangan: {day(d.linkedAt)} · Oxirgi faollik: {ago(d.lastSeen)}
                  {d.ip ? ` · IP ${d.ip}` : ''}
                </p>
              </div>
              {confirm === d.did ? (
                <span className="flex flex-shrink-0 items-center gap-1.5">
                  <button type="button" onClick={() => revoke(d.did)} disabled={busy === d.did} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[rgba(248,113,113,0.14)] px-2.5 text-[12px] font-semibold text-[#F87171]" data-testid="device-revoke-yes">
                    {busy === d.did ? <Loader2 size={13} className="animate-spin" /> : null} Ha, uzish
                  </button>
                  <button type="button" onClick={() => setConfirm(null)} className="h-8 rounded-lg px-2 text-[12px] text-[var(--tg-text-3)]">
                    Yoʻq
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirm(d.did)} className="inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-[var(--tg-border)] px-2.5 text-[12px] font-medium text-[var(--tg-text-2)] hover:text-[#F87171]" data-testid="device-revoke">
                  <Unplug size={13} /> Uzish
                </button>
              )}
            </div>
          ))
        )}
        {confirm === 'all' && (
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
            <span className="min-w-0 flex-1 text-[var(--tg-text-2)]">Hamma kompyuterlardagi kirish bekor qilinsinmi?</span>
            <button type="button" onClick={() => revoke('all')} disabled={busy === 'all'} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[rgba(248,113,113,0.14)] px-3 text-[12px] font-semibold text-[#F87171]" data-testid="devices-revoke-all-yes">
              {busy === 'all' ? <Loader2 size={13} className="animate-spin" /> : null} Ha, hammasini uzish
            </button>
            <button type="button" onClick={() => setConfirm(null)} className="h-8 rounded-lg px-2 text-[12px] text-[var(--tg-text-3)]">
              Yoʻq
            </button>
          </div>
        )}
        {confirm === 'everywhere' ? (
          <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-[13px]">
            <span className="min-w-0 flex-1 text-[var(--tg-text-2)]">Barcha brauzer, telefon va kompyuterlardan chiqilsinmi? Keyin qayta kirasiz.</span>
            <button type="button" onClick={signOutAll} disabled={busy === 'everywhere'} className="inline-flex h-8 items-center gap-1 rounded-lg bg-[rgba(248,113,113,0.14)] px-3 text-[12px] font-semibold text-[#F87171]" data-testid="signout-all-yes">
              {busy === 'everywhere' ? <Loader2 size={13} className="animate-spin" /> : null} Ha, chiqish
            </button>
            <button type="button" onClick={() => setConfirm(null)} className="h-8 rounded-lg px-2 text-[12px] text-[var(--tg-text-3)]">
              Yoʻq
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirm('everywhere')} className="tg-row flex w-full items-center gap-3 px-4 py-3 text-left" data-testid="signout-all">
            <span className="tg-chip tg-chip-red h-[34px] w-[34px]">
              <LogOut size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-medium text-[#F87171]">Hamma joydan chiqish</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-[var(--tg-text-3)]">Parolingiz begona qoʻlga tushgan deb oʻylasangiz — barcha sessiyalar bekor qilinadi</span>
            </span>
          </button>
        )}
        {list.length > 0 && (
          <div className="flex gap-2.5 px-4 py-3 text-[12px] leading-relaxed text-[var(--tg-text-3)]">
            <ShieldAlert size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" />
            <span>Notanish kompyuterni koʻrsangiz — darhol uzing. Yangi kompyuter ulanganda sizga xabar keladi.</span>
          </div>
        )}
      </Section>
    </div>
  );
}
