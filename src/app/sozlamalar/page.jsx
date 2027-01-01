'use client';

import { useEffect, useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Sun,
  Moon,
  Languages,
  Send,
  Bell,
  History,
  BrainCircuit,
  GraduationCap,
  Gift,
  Info,
  Users,
  HelpCircle,
  MessageSquare,
  ShieldCheck,
  FileCheck,
  Sparkles,
  LogOut,
  Film,
  Download,
  FolderOpen,
  Cloud,
  Clapperboard,
  Wand2,
  Crown,
  ChevronRight,
  CodeXml,
  MonitorDown,
} from 'lucide-react';
import { useTheme } from '@/app/use-theme';
import { showToast } from '@/lib/toast';
import { isPushSupported, subscribeToPush, getCurrentPushSubscription } from '@/lib/push';
import { APP_VERSION } from '@/lib/version';
import { PLANS } from '@/app/plans';
import { loadPlan } from '@/lib/plan-info';
import { untilText, uzDay } from '@/lib/plan-date';
import { storageKey, loadJSON } from '@/lib/storage';
import { PageShell, Section, Row, Toggle, Segmented, Card, Badge, PageLoader } from '@/components/ui/kit';
import DevicesSection from '@/components/settings/DevicesSection';

const LANGUAGES = [
  { value: 'auto', label: 'Avto' },
  { value: 'uz', label: 'Oʻzbek' },
  { value: 'ru', label: 'Русский' },
  { value: 'en', label: 'English' },
];

// ============================================================
// Sozlamalar (v2.5.0 — yangi dizayn): profil kartasi + bugungi limit,
// mavzu bo'yicha guruhlangan ro'yxatlar (zamonaviy AI ilovalardagi kabi),
// bulutda saqlash kaliti, mavzu va tilni tez almashtirish.
// ============================================================
export default function SozlamalarPage() {
  const { status, data: authData } = useSession();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();

  const [profile, setProfile] = useState(null);
  const [plan, setPlan] = useState(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [hasNewNotification, setHasNewNotification] = useState(false);
  const [cloudSync, setCloudSync] = useState(true);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    fetch('/api/profile')
      .then((r) => r.json())
      .then(setProfile)
      .catch(() => setProfile({}));
    loadPlan().then((p) => p?.id && setPlan(p));
    if (isPushSupported()) {
      getCurrentPushSubscription().then((sub) => setPushEnabled(Boolean(sub)));
    }
    try {
      setCloudSync(localStorage.getItem('tg-cloud-sync') !== '0');
    } catch {}
    fetch('/api/notifications')
      .then((r) => r.json())
      .then((data) => {
        const latest = data?.notifications?.[0];
        if (!latest) return;
        const lastSeen = localStorage.getItem('tg-last-seen-notification');
        if (latest.createdAt !== lastSeen) setHasNewNotification(true);
      })
      .catch(() => {});
  }, [status]);

  function changeLanguage(lang) {
    setProfile((prev) => {
      const next = { ...(prev || {}), til: lang };
      fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {});
      return next;
    });
  }

  function toggleCloudSync() {
    const next = !cloudSync;
    setCloudSync(next);
    try {
      localStorage.setItem('tg-cloud-sync', next ? '1' : '0');
    } catch {}
    showToast(
      next ? 'Bulutda saqlash yoqildi — tarix boshqa qurilmalarda ham koʻrinadi ☁️' : 'Bulutda saqlash oʻchirildi — tarix faqat shu qurilmada.',
      'info',
      5000
    );
  }

  function downloadCurrentChat() {
    const userEmail = authData?.user?.email;
    const SESSIONS_KEY = storageKey('toshkentgpt.sessions.v1', userEmail);
    const ACTIVE_KEY = storageKey('toshkentgpt.activeId.v1', userEmail);

    const sessions = loadJSON(SESSIONS_KEY, []);
    const activeId = localStorage.getItem(ACTIVE_KEY);
    const active = sessions.find((s) => s.id === activeId) || sessions[0];

    if (!active || !active.messages?.length) {
      showToast('Yuklab olish uchun suhbat topilmadi.', 'error');
      return;
    }

    const lines = [`ToshkentGPT — ${active.title || 'Suhbat'}`, '='.repeat(40), ''];
    for (const msg of active.messages) {
      const who = msg.role === 'user' ? profile?.ism || 'Siz' : 'ToshkentGPT';
      const time = msg.time ? new Date(msg.time).toLocaleString('uz-UZ') : '';
      lines.push(`[${time}] ${who}:`);
      lines.push(msg.content || (msg.image ? '(rasm)' : ''));
      lines.push('');
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toshkentgpt-${(active.title || 'suhbat').slice(0, 40).replace(/[^\p{L}\p{N}\s-]/gu, '')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function connectTelegram() {
    try {
      const res = await fetch('/api/telegram/link-token', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.token) {
        showToast(data?.error || "Telegram bilan bog'lashda xatolik yuz berdi.", 'error');
        return;
      }
      if (!data.botUsername) {
        showToast('Telegram bot hali sozlanmagan.', 'error');
        return;
      }
      window.open(`https://t.me/${data.botUsername}?start=${data.token}`, '_blank');
    } catch {
      showToast("Telegram bilan bog'lashda xatolik yuz berdi.", 'error');
    }
  }

  async function togglePush() {
    if (!isPushSupported()) {
      showToast('Brauzeringiz push-bildirishnomani qoʻllab-quvvatlamaydi.', 'error');
      return;
    }
    const registrations = await navigator.serviceWorker.getRegistrations();
    if (registrations.length === 0) {
      showToast('Bu funksiya faqat production saytda ishlaydi.', 'error', 6000);
      return;
    }

    setPushBusy(true);
    try {
      if (pushEnabled) {
        const sub = await getCurrentPushSubscription();
        if (sub) {
          await fetch('/api/push/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          }).catch(() => {});
          await sub.unsubscribe().catch(() => {});
        }
        setPushEnabled(false);
        showToast('Bildirishnomalar oʻchirildi.', 'info');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showToast('Bildirishnoma uchun ruxsat berilmadi.', 'error');
        return;
      }
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey) {
        showToast('Push-bildirishnoma hali sozlanmagan.', 'error');
        return;
      }
      const subscription = await subscribeToPush(vapidPublicKey);
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription),
      });
      setPushEnabled(true);
      showToast('Bildirishnomalar yoqildi! 🔔', 'success');
    } catch (err) {
      showToast(err.message || 'Xatolik yuz berdi.', 'error');
    } finally {
      setPushBusy(false);
    }
  }

  if (status !== 'authenticated' || !profile) return <PageLoader label="Sozlamalar ochilmoqda…" />;

  const user = authData?.user;
  const planId = plan?.id || 'lite';
  const planName = PLANS[planId]?.name || 'Lite';
  const used = plan?.used ?? 0;
  const limit = plan?.limit ?? PLANS[planId]?.dailyLimit ?? 0;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <PageShell title="Sozlamalar" subtitle="Hisob, koʻrinish va maʼlumotlar" back="/">
      {/* --- Profil kartasi --- */}
      <Card accent className="overflow-hidden p-5">
        <div className="flex items-center gap-4">
          <div className="relative flex-shrink-0">
            <span className="absolute -inset-1 rounded-full bg-[conic-gradient(from_0deg,#E4A93B,#2F9E96,#E4A93B)] opacity-80 blur-[1px]" />
            {user?.image ? (
              <img src={user.image} alt="" className="relative h-14 w-14 rounded-full border-2 border-[var(--tg-surface)] object-cover" />
            ) : (
              <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-[var(--tg-surface)] bg-[var(--tg-hover-strong)] text-lg font-bold">
                {(user?.name || 'U')[0]}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-[16px] font-semibold">{user?.name || profile?.ism || 'Foydalanuvchi'}</p>
              <Badge tone={planId === 'lite' ? 'slate' : 'gold'}>
                {planId !== 'lite' && <Crown size={11} />}
                {planName}
              </Badge>
            </div>
            <p className="truncate text-[12.5px] text-[var(--tg-text-3)]">{user?.email}</p>
            {plan?.paidPlan === planId && plan?.expiresAt && (
              <p className="mt-0.5 text-[12px] text-[var(--tg-text-3)]" data-testid="plan-until">{untilText(plan.expiresAt)}</p>
            )}
            {plan?.expired && (
              <p className="mt-0.5 text-[12px] text-[var(--tg-text-3)]">{plan.expired.name} tarifi {uzDay(plan.expired.at)} kuni tugagan</p>
            )}
          </div>
        </div>

        {limit > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[12px] text-[var(--tg-text-3)]">
              <span>{plan?.mode === 'trial' ? 'Bepul sinov' : 'Bugungi xabarlar'}</span>
              <span className="font-semibold text-[var(--tg-text-2)]">
                {used} / {limit}
              </span>
            </div>
            <div className="tg-progress">
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        <Link
          href="/tariflar"
          className="tg-btn tg-btn-primary mt-4 h-11 w-full text-[14px]"
        >
          <Sparkles size={16} />
          <span className="relative">{planId === 'lite' ? 'Tarifni oshirish' : 'Tariflar va toʻlov'}</span>
        </Link>
      </Card>

      {/* --- HISOB --- */}
      <Section title="Shaxsiy">
        <Row icon={BrainCircuit} tone="violet" label="Men haqimda nima bilasan?" hint="AI eslab qolgan maʼlumotlar" href="/mening-malumotlarim" />
        <Row icon={GraduationCap} tone="teal" label="Mutaxassislik" hint="Sohangiz boʻyicha maxsus yordamchi" href="/mutaxassislik" />
        <Row icon={Gift} tone="rose" label="Doʻstlarni taklif qilish" hint="Ikkalangizga ham bepul Pro kunlar" href="/taklif" />
      </Section>

      {/* --- SUHBAT --- */}
      <Section title="Suhbatlar">
        <Row
          icon={Cloud}
          tone="sky"
          label="Bulutda saqlash"
          hint="Tarix telefon va kompyuterda bir xil boʻladi"
          onClick={toggleCloudSync}
          right={<Toggle on={cloudSync} />}
        />
        <Row icon={Download} tone="slate" label="Joriy suhbatni yuklab olish" hint=".txt fayl" onClick={downloadCurrentChat} />
        <Row icon={FolderOpen} tone="orange" label="Fayllar tarixi" hint="Yuklangan va AI yaratgan fayllar" href="/fayllar" />
      </Section>

      {/* --- IJOD --- */}
      <Section title="Ijod studiyasi">
        <Row icon={CodeXml} tone="teal" label="Code" hint="Yozasiz, ishni kompyuteringiz bajaradi" href="/code" />
        <Row icon={MonitorDown} tone="sky" label="Kompyuter ilovasi" hint="Windows, macOS, Linux — AI kompyuteringizda ishlaydi" href="/yuklab-olish" />
        <Row icon={Clapperboard} tone="gold" label="Podkast → klip" hint="Uzun videodan subtitrli qisqa kliplar" href="/klip" />
        <Row icon={Film} tone="violet" label="Rasmlardan video" href="/video" />
        <Row icon={Wand2} tone="rose" label="AI video" href="/video-ai" />
      </Section>

      {/* --- KO'RINISH --- */}
      <Section title="Koʻrinish">
        <Row
          icon={theme === 'dark' ? Moon : Sun}
          tone="gold"
          label={theme === 'dark' ? 'Tungi rejim' : 'Yorugʻ rejim'}
          hint="Koʻzga qulay mavzu"
          onClick={toggleTheme}
          right={<Toggle on={theme === 'dark'} />}
        />
        <div className="px-4 py-3.5">
          <div className="mb-2.5 flex items-center gap-3">
            <span className="tg-chip tg-chip-teal h-[34px] w-[34px]">
              <Languages size={17} />
            </span>
            <span>
              <span className="block text-[14.5px] font-medium">Javob tili</span>
              <span className="block text-[12px] text-[var(--tg-text-3)]">AI qaysi tilda javob bersin</span>
            </span>
          </div>
          <Segmented ariaLabel="Javob tili" options={LANGUAGES} value={profile?.til || 'auto'} onChange={changeLanguage} />
        </div>
      </Section>

      {/* --- ULANISHLAR --- */}
      <Section title="Ulanishlar">
        <Row icon={Send} tone="sky" label="Telegram bilan bogʻlash" hint="Botda ham xuddi shu hisob" onClick={connectTelegram} />
        <Row icon={Bell} tone="orange" label="Push-bildirishnomalar" onClick={togglePush} right={<Toggle on={pushEnabled} busy={pushBusy} />} />
        <Row
          icon={History}
          tone="slate"
          label="Bildirishnomalar tarixi"
          href="/bildirishnomalar"
          right={
            hasNewNotification ? (
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--tg-gold)]" />
                <ChevronRight size={16} className="text-[var(--tg-text-4)]" />
              </span>
            ) : undefined
          }
        />
      </Section>

      {/* --- v3.1.0: XAVFSIZLIK — ulangan kompyuterlar --- */}
      <DevicesSection />

      {/* --- MA'LUMOT VA YORDAM --- */}
      <Section title="Maʼlumot va yordam">
        <Row icon={Info} tone="gold" label="ToshkentGPT haqida" href="/toshkentgpt-haqida" />
        <Row icon={Users} tone="teal" label="Biz haqimizda" href="/biz-haqimizda" />
        <Row icon={HelpCircle} tone="violet" label="Yordam" hint="Koʻp soʻraladigan savollar" href="/yordam" />
        <Row icon={MessageSquare} tone="rose" label="Shikoyat va takliflar" href="/shikoyat" />
      </Section>

      {/* --- HUQUQIY --- */}
      <Section title="Huquqiy">
        <Row icon={ShieldCheck} tone="lime" label="Maxfiylik siyosati" href="/maxfiylik-siyosati" />
        <Row icon={FileCheck} tone="slate" label="Foydalanish shartlari" href="/foydalanish-shartlari" />
      </Section>

      <Section>
        <Row icon={LogOut} label="Hisobdan chiqish" danger onClick={() => signOut()} right={<span />} />
      </Section>

      <p className="pt-2 text-center text-[11px] text-[var(--tg-text-4)]">
        ToshkentGPT v{APP_VERSION} · Toshkentda ❤️ bilan yaratilgan
      </p>
    </PageShell>
  );
}
