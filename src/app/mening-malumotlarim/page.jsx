'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Trash2, Loader2, ShieldCheck, BrainCircuit, Cloud, User, Languages, Sparkles } from 'lucide-react';
import { showToast } from '@/lib/toast';
import { PageShell, PageHero, Section, Callout, EmptyState, InlineLoader, Button, IconChip } from '@/components/ui/kit';
import ComputerMemorySection from '@/components/settings/ComputerMemorySection';

// ============================================================
// "Men haqimda nima bilasan?" — shaffoflik sahifasi. ToshkentGPT suhbat
// davomida eslab qolgan faktlar (ism, qiziqishlar...) shu yerda ko'rinadi va
// o'chiriladi. v2.5.0: bulutdagi suhbatlar tarixini o'chirish ham shu yerda.
// ============================================================

const LABELS = {
  ism: 'Ism',
  familiya: 'Familiya',
  til: 'Javob tili',
};

const LANGUAGE_LABELS = { auto: 'Avtomatik', uz: 'Oʻzbekcha', ru: 'Ruscha', en: 'Inglizcha' };

// Bular ichki texnik belgilar — foydalanuvchiga "fakt" sifatida ko'rsatilmaydi.
const HIDDEN_KEYS = new Set(['onboarded', 'mutaxassislik']);

function labelFor(key) {
  return LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
}

function displayValue(key, value) {
  if (key === 'til') return LANGUAGE_LABELS[value] || value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function iconFor(key) {
  if (key === 'ism' || key === 'familiya') return User;
  if (key === 'til') return Languages;
  return Sparkles;
}

export default function MeningMalumotlarimPage() {
  const { status } = useSession();
  const router = useRouter();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deletingKey, setDeletingKey] = useState(null);
  const [clearingAll, setClearingAll] = useState(false);
  const [clearingCloud, setClearingCloud] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/profile')
      .then((r) => r.json())
      .then((data) => setProfile(data || {}))
      .catch(() => setProfile({}))
      .finally(() => setLoading(false));
  }, [status]);

  async function deleteFact(key) {
    setDeletingKey(key);
    try {
      await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      setProfile((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } finally {
      setDeletingKey(null);
    }
  }

  async function clearAll() {
    if (!confirm("Haqingizdagi BARCHA maʼlumotlarni oʻchirishni xohlaysizmi? Buni qaytarib boʻlmaydi.")) return;
    setClearingAll(true);
    try {
      await fetch('/api/profile', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      setProfile({});
      showToast('Hammasi oʻchirildi.', 'success');
    } finally {
      setClearingAll(false);
    }
  }

  async function clearCloudChats() {
    if (!confirm("Bulutda saqlangan BARCHA suhbatlar oʻchirilsinmi? (Shu qurilmadagi nusxa qoladi.)")) return;
    setClearingCloud(true);
    try {
      const res = await fetch('/api/chats?all=1', { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error();
      showToast(`Bulutdan ${data?.removed ?? 0} ta suhbat oʻchirildi.`, 'success');
    } catch {
      showToast("Oʻchirib boʻlmadi — keyinroq urinib koʻring.", 'error');
    } finally {
      setClearingCloud(false);
    }
  }

  if (status !== 'authenticated') return null;

  const entries = Object.entries(profile || {}).filter(([key, value]) => !HIDDEN_KEYS.has(key) && value);

  return (
    <PageShell title="Men haqimda nima bilasan?" subtitle="Maʼlumotlaringiz ustidan toʻliq nazorat" back="/sozlamalar">
      <PageHero
        icon={BrainCircuit} icon3d="miya"
        tone="violet"
        title="AI xotirasi"
        text="Suhbat davomida aytgan baʼzi narsalaringizni (ism, qiziqishlar) eslab qolaman — har safar qaytadan tanishmaslik uchun. Xohlagan vaqt oʻchirasiz."
      />

      {loading && <InlineLoader />}

      {!loading && entries.length === 0 && (
        <EmptyState icon={Sparkles} icon3d="miya" title="Hozircha hech narsa bilmayman" text="Suhbatlashgan sari oʻrganib boraman 🙂" />
      )}

      {!loading && entries.length > 0 && (
        <Section title="Eslab qolinganlar" hint={`${entries.length} ta maʼlumot`}>
          {entries.map(([key, value]) => (
            <div key={key} className="tg-row flex items-center gap-3 px-4 py-3">
              <IconChip icon={iconFor(key)} tone="violet" />
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--tg-text-4)]">{labelFor(key)}</p>
                <p className="truncate text-[14.5px]">{displayValue(key, value)}</p>
              </div>
              <button
                onClick={() => deleteFact(key)}
                disabled={deletingKey === key}
                aria-label={`${labelFor(key)}ni oʻchirish`}
                className="tg-iconbtn flex h-9 w-9 items-center justify-center rounded-xl hover:!text-[#F87171]"
              >
                {deletingKey === key ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
              </button>
            </div>
          ))}
        </Section>
      )}

      {!loading && entries.length > 0 && (
        <Button variant="danger" icon={Trash2} loading={clearingAll} onClick={clearAll} full>
          Barcha maʼlumotlarni oʻchirish
        </Button>
      )}

      {/* v3.1.0: kompyuter ilovasidagi xotira */}
      <ComputerMemorySection />

      <Section title="Suhbatlar tarixi (bulut)">
        <div className="px-4 py-4">
          <div className="flex gap-3">
            <IconChip icon={Cloud} tone="sky" />
            <p className="text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
              Suhbatlaringiz boshqa qurilmalarda ham koʻrinishi uchun bulutda (shifrlangan ulanish orqali) saqlanadi. Bu funksiyani{' '}
              <b>Sozlamalar → Bulutda saqlash</b> orqali oʻchirishingiz mumkin.
            </p>
          </div>
          <Button variant="secondary" icon={Trash2} loading={clearingCloud} onClick={clearCloudChats} full className="mt-4">
            Bulutdagi suhbatlarni oʻchirish
          </Button>
        </div>
      </Section>

      <Callout icon={ShieldCheck} tone="teal" title="Maxfiylik">
        Maʼlumotlaringiz uchinchi shaxslarga sotilmaydi va reklama uchun ishlatilmaydi. Batafsil — Maxfiylik siyosatida.
      </Callout>
    </PageShell>
  );
}
