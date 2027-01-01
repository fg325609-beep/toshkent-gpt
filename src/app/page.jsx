'use client';
 
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
 
import { PLANS } from './plans';
import { storageKey, loadJSON, saveJSON } from '@/lib/storage';
import { blankWelcome, stampNow, newSession, freshSession, sessionTitle } from '@/lib/session';
import { ts, mergeRemoteSession, hasUserMessage, applyCloudState } from '@/lib/cloud-sync';
import { stripMarkdown } from '@/lib/format';
import { fileToDataUrl } from '@/lib/files';
import { prepareAttachment, toApiAttachment } from '@/lib/upload';
import { classifyFile } from '@/lib/upload-limits';
import { showToast } from '@/lib/toast';
import { APP_VERSION, CHANGELOG, QUIET_VERSION } from '@/lib/version';
import { loadPlan, onPlan } from '@/lib/plan-info';
import { CODE_PLANS } from '@/lib/code-studio';
import { isPushSupported, subscribeToPush, getCurrentPushSubscription } from '@/lib/push';
 
import SignInScreen from '@/components/SignInScreen';
import SplashScreen from '@/components/SplashScreen';
import OnboardingFlow from '@/components/OnboardingFlow';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import ChatMessages from '@/components/ChatMessages';
import ChatInput from '@/components/ChatInput';
import StartScreen from '@/components/StartScreen';
import VoiceMode from '@/components/VoiceMode';
import PlansModal from '@/components/PlansModal';
import { CodeLockDialog } from '@/components/code/CodeGate';
import WhatsNewModal from '@/components/WhatsNewModal';
import BrandMark from '@/components/BrandMark';
import { getAudioPlayer, pauseAllAudio } from '@/components/AudioPlayer';
import { desktopV2, generateImageLocally, newReqId, reportLocalUsage, syncMemory, useLocalAI } from '@/lib/desktop-bridge';
import { useTheme } from './use-theme';
 
// ============================================================
// Kirish darvozasi — avval Google orqali autentifikatsiyani tekshiradi.
// ============================================================
// v2.9.0: zastavka (splash) bir sahifa yuklanishida faqat BIR marta chiqadi. Chat | Code
// almashtirgichi bilan qaytib kelganda (sahifa ichida o'tish) qayta ko'rsatilmaydi.
// Serverda doim true — gidratsiya bilan mos (birinchi yuklanishda zastavka bor).
let splashDone = false;

export default function ToshkentGPTGate() {
  const { data: authData, status } = useSession();
 
  // Referral havolasi orqali kirilgan bo'lsa ("?ref=KOD"), buni ENG BIRINCHI
  // fursatda (hali tizimga kirmagan bo'lsa ham) saqlab qo'yamiz — chunki
  // Google orqali kirish (redirect) jarayonida URL'dagi parametr yo'qolib
  // qolishi mumkin, localStorage esa saqlanib qoladi.
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) {
      localStorage.setItem('tg-pending-referral', ref.toUpperCase().trim());
    }
  }, []);
 
  if (status === 'loading') {
    return (
      <div className="flex h-dvh items-center justify-center bg-[var(--tg-bg)]">
        <BrandMark size={72} variant="orbit" thinking />
      </div>
    );
  }
 
  if (status !== 'authenticated') {
    return <SignInScreen />;
  }
 
  return <ToshkentGPT user={authData.user} />;
}
 
// ============================================================
// Asosiy chat ilovasi — foydalanuvchi tasdiqlangandan keyingina ishga tushadi.
// Bu komponent barcha holatni (state) o'zida ushlaydi va uni pastki
// komponentlarga (Header, Sidebar, ChatMessages, ChatInput, modallar) props
// orqali uzatadi. Har bir komponentning o'zi qanday ko'rinishini
// src/components/ papkasidagi tegishli faylida ko'rish mumkin.
// ============================================================
function ToshkentGPT({ user }) {
  const router = useRouter();
  const userEmail = user?.email || null;
  const SESSIONS_KEY = storageKey('toshkentgpt.sessions.v1', userEmail);
  const ACTIVE_KEY = storageKey('toshkentgpt.activeId.v1', userEmail);
  const ALIVE_KEY = storageKey('toshkentgpt.alive', userEmail);
  const PROFILE_KEY = storageKey('toshkentgpt.profile.v1', userEmail);
 
  const [session, setSession] = useState(newSession);
  const [sessions, setSessions] = useState([]);
  const [profile, setProfile] = useState({});
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null);
  // v3.1.0: kompyuter ilovasi — lokal rasm AI va xotira sinxroni (oddiy brauzerda jim).
  const localAI = useLocalAI();
  const localImageReady = Boolean(localAI.status?.ok && localAI.status.image?.installed);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [speakingId, setSpeakingId] = useState(null);
  const [ttsLoadingId, setTtsLoadingId] = useState(null);
  const [audioCache, setAudioCache] = useState({}); // { [msgId]: base64Mp3 | url } — qayta so'ramaslik uchun
  const [ttsErrors, setTtsErrors] = useState({}); // v3.1.0: { [msgId]: xato matni } — pleerda «Qayta urinish»
  const [ttsAutoPlayId, setTtsAutoPlayId] = useState(null); // v3.1.0: yangi tayyorlangan ovoz o'zi boshlanadi
  const [deepThink, setDeepThink] = useState(false);
  // Biriktirmalar — bir nechta bo'lishi mumkin (rasm, video, audio, hujjat).
  const [attachments, setAttachments] = useState([]);
  // AI yozayotgandagi holat satri ("O'ylayapman…", "Video yuklanmoqda…").
  const [assistantStatus, setAssistantStatus] = useState('');
  // Faylni sahifaga sudrab tashlash (drag & drop) qatlami.
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  // v2.5.0 — asinxron kod (qayta ulanish, bulut sinxroni) uchun "eng so'nggi
  // qiymat" ref'lari va saqlashni kechiktirish taymeri.
  const sessionRef = useRef(session);
  const sessionsRef = useRef(sessions);
  const isLoadingRef = useRef(false);
  const saveTimerRef = useRef(null);
  const lastSaveAtRef = useRef(0);
  const lastPushedRef = useRef({});
  const cloudPulledRef = useRef(false);
  const resumeCheckedRef = useRef(false);
  const [cloudSyncOn, setCloudSyncOn] = useState(true);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);
  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Katta ekrandagi doimiy yon panel ochiqmi? (Yopish tugmasi bilan boshqariladi.)
  const [railOpen, setRailOpen] = useState(true);
  // Boshlanish ekranidagi katta sarlavha — admin panelidan boshqariladi.
  const [hero, setHero] = useState(null);
  // Jonli (onlayn) ovozli suhbat oynasi.
  const [voiceOpen, setVoiceOpen] = useState(false);
  // Admin paneldan boshqariladigan e'lon va sozlamalar (/api/settings).
  const [appSettings, setAppSettings] = useState(null);
  const [announceClosed, setAnnounceClosed] = useState(false);
 
  // --- Ro'yxatdan o'tishdagi bosqichli tanishuv (ism-familiya so'rash) ---
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [obStep, setObStep] = useState(1);
  const [obIsm, setObIsm] = useState('');
  const [obFamiliya, setObFamiliya] = useState('');
 
  // Tarif belgisi (Sozlamalar menyusidagi "Lite"/"Pro" kabi yozuv) uchun —
  // /tariflar va /shikoyat endi alohida sahifalar, shu yerda faqat hozirgi
  // tarifni bilib turish kifoya.
  const [planInfo, setPlanInfo] = useState(null); // { id, name, mode, limit, used, remaining, resetAt }
 
  // PlansModal — endi faqat chatda limitga/sinov muddatiga yetilganda ("interrupt"
  // sifatida) ochiladi. Oddiy "Tariflar" havolasi esa alohida /tariflar sahifasiga olib boradi.
  const [plansOpen, setPlansOpen] = useState(false);
  const [codeLockOpen, setCodeLockOpen] = useState(false);
  const [plansView, setPlansView] = useState('list'); // list | trial-ended | pay
  const [paymentPlanId, setPaymentPlanId] = useState('pro');
  const [trialStarting, setTrialStarting] = useState(false);
  const [trialEndInfo, setTrialEndInfo] = useState(null); // { planId, unlockAt }
 
  const [showSplash, setShowSplash] = useState(() => !(typeof window !== 'undefined' && splashDone));
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
 
  const { theme, toggleTheme } = useTheme();
 
  const textareaRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const audioRef = useRef(null);
 
  // --- Ilova ochilganda: profil + suhbatlarni tiklash ---
  // Agar bu shunchaki sahifa yangilanishi bo'lsa (F5), oxirgi suhbat davom etadi.
  // Agar ilova haqiqatan yopib qayta ochilgan bo'lsa (yangi tab/oyna), yangi suhbat
  // boshlanadi — eski suhbat esa "Tarix"da saqlanib qoladi.
  useEffect(() => {
    const storedProfile = loadJSON(PROFILE_KEY, {});
    setProfile(storedProfile);
 
    // Foydalanuvchi birinchi marta kirgan (hali tanishuv o'tmagan) bo'lsa — ism-familiya
    // so'raymiz. Google hisobidan kelgan ism-familiyani standart qiymat sifatida to'ldirib qo'yamiz.
    if (!storedProfile?.onboarded) {
      const [gFirst, ...gRest] = (user?.name || '').trim().split(/\s+/).filter(Boolean);
      setObIsm(gFirst || '');
      setObFamiliya(gRest.join(' ') || '');
      setObStep(1);
      setOnboardingOpen(true);
    }
 
    const stored = loadJSON(SESSIONS_KEY, []);
    const wasAlive = sessionStorage.getItem(ALIVE_KEY);
    const firstName = storedProfile?.ism;
 
    if (wasAlive && stored.length > 0) {
      const activeId = localStorage.getItem(ACTIVE_KEY);
      setSessions(stored);
      setSession(stored.find((s) => s.id === activeId) || stored[0]);
    } else {
      const fresh = freshSession(firstName);
      const next = [fresh, ...stored];
      setSessions(next);
      setSession(fresh);
      saveJSON(SESSIONS_KEY, next);
      localStorage.setItem(ACTIVE_KEY, fresh.id);
    }
    sessionStorage.setItem(ALIVE_KEY, '1');
    setHydrated(true);
 
    const t = setTimeout(
      () => {
        splashDone = true;
        setShowSplash(false);
      },
      splashDone ? 0 : 1400
    );
 
    // Referral havolasi orqali kirgan bo'lsa (ToshkentGPTGate localStorage'ga
    // yozib qo'ygan), shu yerda "ishlatib" qo'yamiz — natija (bonus yoki xato)
    // haqida bir marta bildirishnoma ko'rsatamiz, keyin izni tozalaymiz.
    const pendingRef = localStorage.getItem('tg-pending-referral');
    if (pendingRef) {
      localStorage.removeItem('tg-pending-referral');
      fetch('/api/referral/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pendingRef }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.ok) {
            showToast(`🎁 Tabriklaymiz! Siz va do'stingiz ${data.days} kunlik Pro tarif (kuniga 60 xabar) oldingiz!`, 'success', 6000);
          }
        })
        .catch(() => {});
    }
 
    // Serverdagi (Redis) profilni ham olib kelamiz — bu qurilmalar orasida
    // haqiqiy manba hisoblanadi (localStorage faqat shu brauzerga xos "kesh").
    // Masalan boshqa qurilmada tanishuvdan o'tgan bo'lsa, shu yerda bilib olamiz.
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((serverProfile) => {
        if (!serverProfile || !Object.keys(serverProfile).length) return;
        setProfile((prev) => {
          const next = { ...prev, ...serverProfile };
          saveJSON(PROFILE_KEY, next);
          return next;
        });
        if (serverProfile.onboarded) setOnboardingOpen(false);
        if (serverProfile.ism) {
          setSession((prev) =>
            prev.messages.length === 1 && prev.messages[0].id === 'welcome'
              ? { ...prev, messages: [stampNow(blankWelcome(serverProfile.ism))] }
              : prev
          );
        }
      })
      .catch(() => {});
 
    // Joriy tarif/limit holatini ham darhol olib kelamiz — shunda
    // pastdagi progress-chiziq birinchi xabar yuborilishidan oldin ham ko'rinadi.
    loadPlan().then((plan) => plan && setPlanInfo(plan));
 
    // Telefonda "Ulashish → ToshkentGPT" (PWA share_target) orqali kelgan matn/havola
    // yozish qatoriga tushadi — foydalanuvchi faqat "yuborish"ni bosadi.
    try {
      const sp = new URLSearchParams(window.location.search);
      const shared = [sp.get('title'), sp.get('text'), sp.get('url')].filter(Boolean).join('\n').trim();
      if (shared) {
        setInput(shared.slice(0, 4000));
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {}
 
    // Serverdagi ilova sozlamalari: e'lon banneri, texnik ishlar, funksiyalar.
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setAppSettings(data);
        try {
          const key = data.announcement?.text ? `tg-announce-closed:${data.announcement.text.slice(0, 40)}` : null;
          if (key && localStorage.getItem(key)) setAnnounceClosed(true);
        } catch {}
      })
      .catch(() => {});
 
    // Admin panelida yozilgan sarlavha (matn, rang, shrift).
    fetch('/api/hero')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.text) setHero(data);
      })
      .catch(() => {});
 
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userEmail]);
 
  // v3.6.0: tarif tugasa yoki uzaytirilsa (PlanWatch) — shu sahifadagi holat ham yangilanadi.
  useEffect(() => onPlan((p) => setPlanInfo((prev) => ({ ...prev, ...p }))), []);

  // --- Yangilanish bo'lganda ("Nimalar yangilandi?") — FAQAT eski
  // foydalanuvchilarga, yangi ro'yxatdan o'tganlar allaqachon tanishuv
  // jarayonidan o'tayotgani uchun ularga ortiqcha. ---
  useEffect(() => {
    if (!hydrated) return;
    const lastSeenVersion = localStorage.getItem('tg-last-seen-version');
    if (lastSeenVersion === APP_VERSION) return;
 
    const isExistingUser = Boolean(loadJSON(PROFILE_KEY, {})?.onboarded);
    localStorage.setItem('tg-last-seen-version', APP_VERSION);
    if (isExistingUser && APP_VERSION !== QUIET_VERSION) setWhatsNewOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);
 
  // --- Joriy suhbatni saqlab boramiz ("istoriya") ---
  // v2.5.0: ilgari javob oqimining HAR BIR bo'lagida butun tarix JSON qilinib
  // localStorage'ga yozilardi — uzun javobda sahifa qotib qolardi. Endi
  // saqlash kechiktiriladi (javob yozilayotganda ~1.5 s, ko'pi bilan 4 s da bir).
  function persistSessionNow(current) {
    lastSaveAtRef.current = Date.now();
    const withCurrent = (list) =>
      list.some((s) => s.id === current.id) ? list.map((s) => (s.id === current.id ? current : s)) : [current, ...list];
    // MUHIM: localStorage'ga DARHOL (sinxron) yozamiz. Ilgari yozuv setSessions
    // ichida edi — sahifa yangilanayotganda/yopilayotganda (pagehide) React u
    // funksiyani bajarishga ulgurmasdi va endigina yuborilgan savol + yozilayotgan
    // javob yo'qolib, "qayta ulanish" ishlamay qolardi.
    const base = sessionsRef.current?.length ? sessionsRef.current : loadJSON(SESSIONS_KEY, []);
    const next = withCurrent(base);
    // localStorage ~5 MB: katta ovoz (base64 MP3) tarixga yozilmaydi — aks holda
    // butun suhbatlar ro'yxati saqlanmay qolardi. Havola (Blob URL) saqlanadi;
    // base64 bo'lsa, keyin "🔊" bosilganda qayta yaratiladi.
    const slim = next.map((s) =>
      s.messages?.some((m) => m.audio?.base64)
        ? { ...s, messages: s.messages.map((m) => (m.audio?.base64 ? { ...m, audio: { ...m.audio, base64: undefined } } : m)) }
        : s
    );
    saveJSON(SESSIONS_KEY, slim);
    try {
      localStorage.setItem(ACTIVE_KEY, current.id);
    } catch {}
    sessionsRef.current = next;
    setSessions((prev) => withCurrent(prev));
  }

  useEffect(() => {
    if (!hydrated) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const sinceLast = Date.now() - lastSaveAtRef.current;
    const delay = isLoadingRef.current ? (sinceLast > 4000 ? 0 : 1500) : 250;
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      persistSessionNow(sessionRef.current);
    }, delay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, hydrated]);

  // Sahifa yopilayotganda kechiktirilgan saqlashni darhol bajaramiz.
  useEffect(() => {
    function flushSave() {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        persistSessionNow(sessionRef.current);
      }
    }
    function onHide() {
      if (document.visibilityState === 'hidden') flushSave();
    }
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [SESSIONS_KEY]);

  // Yangi xabar qo'shilganda pastga silliq tushamiz. Javob yozilayotgandagi
  // "pastga yopishish"ni ChatMessages o'zi bajaradi (har bo'lakda silliq
  // aylantirish sahifani titratardi).
  const messageCount = session.messages.length;
  useEffect(() => {
    // v2.8.0: telefonda yangi savol yuborilganda pastga tushmaymiz — ChatMessages
    // savolni ekran tepasiga chiqaradi va javob yozilayotganda ekran qimirlamaydi.
    const msgs = sessionRef.current.messages || [];
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
    if (window.matchMedia('(max-width: 767px)').matches && lastUser && Date.now() - Date.parse(lastUser.time || 0) < 20000) return;
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messageCount]);
 

  // --- Sahifa javob yozilayotgan paytda yangilangan bo'lsa — davomini olamiz (v2.5.0) ---
  useEffect(() => {
    if (!hydrated || resumeCheckedRef.current) return;
    resumeCheckedRef.current = true;
    const msgs = sessionRef.current.messages || [];
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'assistant' || !last.pending || !last.genId) return;
    if (Date.now() - ts(last.time) > 15 * 60 * 1000) {
      updateMessages((prev) => prev.map((m) => (m.id === last.id ? { ...m, pending: undefined, genId: undefined } : m)));
      return;
    }
    const userMsg = [...msgs].reverse().find((m) => m.role === 'user');
    streamAssistantReply({
      assistantId: last.id,
      finalText: userMsg?.apiText ?? userMsg?.content ?? '',
      files: [],
      previousInteractionId: last.prevInteractionId ?? null,
      deepThink: false,
      resumeGenId: last.genId,
      base: last.segmentBase || '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // --- Bulut sinxroni: kirishda serverdagi tarixni olib kelamiz (v2.5.0) ---
  const cloudReadyRef = useRef(false);
  useEffect(() => {
    if (!hydrated || cloudPulledRef.current) return;
    cloudPulledRef.current = true;
    let pref = true;
    try {
      pref = localStorage.getItem('tg-cloud-sync') !== '0';
    } catch {}
    if (!pref) {
      setCloudSyncOn(false);
      return;
    }
    (async () => {
      try {
        const res = await fetch('/api/chats', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!data?.enabled) {
          setCloudSyncOn(false);
          return;
        }
        const remoteMeta = data.chats || [];
        const deleted = data.deleted || [];
        const localById = new Map(sessionsRef.current.map((x) => [x.id, x]));
        const needIds = remoteMeta
          .filter((m) => {
            const l = localById.get(m.id);
            return !l || ts(m.updatedAt) > ts(l.updatedAt) + 500;
          })
          .slice(0, 40)
          .map((m) => m.id);
        let fetched = [];
        for (let i = 0; i < needIds.length; i += 20) {
          const r = await fetch(`/api/chats?ids=${encodeURIComponent(needIds.slice(i, i + 20).join(','))}`, { cache: 'no-store' });
          if (r.ok) fetched = fetched.concat((await r.json())?.chats || []);
        }

        if (fetched.length || deleted.length) {
          setSessions((prev) => {
            const next = applyCloudState(prev, fetched, deleted);
            saveJSON(SESSIONS_KEY, next.map((x) => (x.messages?.some((m) => m.audio?.base64) ? { ...x, messages: x.messages.map((m) => (m.audio?.base64 ? { ...m, audio: { ...m.audio, base64: undefined } } : m)) } : x)));
            return next;
          });
          const active = sessionRef.current;
          const delAt = deleted.find((d) => d.id === active.id)?.at;
          const remoteActive = fetched.find((x) => x.id === active.id);
          if (delAt && ts(active.updatedAt) < delAt) {
            setSession(freshSession(profile?.ism));
          } else if (remoteActive && !isLoadingRef.current) {
            setSession(mergeRemoteSession(active, remoteActive));
          }
        }

        // Sinxron bo'lganlarni belgilaymiz; faqat shu qurilmada bor yoki yangiroq bo'lganlarni yuboramiz.
        const remoteById = new Map(remoteMeta.map((m) => [m.id, m]));
        for (const f of fetched) lastPushedRef.current[f.id] = f.updatedAt;
        for (const l of sessionsRef.current) {
          const r = remoteById.get(l.id);
          if (r && Math.abs(ts(r.updatedAt) - ts(l.updatedAt)) <= 500) lastPushedRef.current[l.id] = l.updatedAt;
        }
        const deletedIds = new Set(deleted.map((d) => d.id));
        const toPush = sessionsRef.current
          .filter((x) => hasUserMessage(x) && !deletedIds.has(x.id))
          .filter((x) => {
            const r = remoteById.get(x.id);
            return !r || ts(x.updatedAt) > ts(r.updatedAt) + 500;
          })
          .slice(0, 30);
        cloudReadyRef.current = true;
        for (const x of toPush) await pushSessionToCloud(x);
      } catch {
        // Bulut ishlamasa ham ilova mahalliy tarix bilan ishlayveradi.
      } finally {
        cloudReadyRef.current = true;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // --- Joriy suhbat o'zgarsa (javob tugagach) — 2.5 s dan keyin bulutga ---
  useEffect(() => {
    if (!hydrated || !cloudSyncOn || isLoading) return;
    if (!hasUserMessage(session) || lastPushedRef.current[session.id] === session.updatedAt) return;
    const t = setTimeout(() => {
      if (cloudReadyRef.current) pushSessionToCloud(sessionRef.current);
    }, 2500);
    return () => clearTimeout(t);
  }, [session, isLoading, hydrated, cloudSyncOn]);

  // ChatMessages'ga beriladigan BARQAROR funksiyalar — xabarlar memo bo'lgani
  // uchun har renderda yangi funksiya berilmasin, lekin doim eng so'nggi holat ishlasin.
  const handlersRef = useRef({});
  useEffect(() => {
    handlersRef.current = { copyMessage, toggleSpeak, downloadAudio, regenerateMessage, startEditMessage, rateMessage, handleSendText, audioPlaying };
  });
  const stableHandlers = useMemo(
    () => ({
      onCopy: (...a) => handlersRef.current.copyMessage(...a),
      onToggleSpeak: (...a) => handlersRef.current.toggleSpeak(...a),
      onDownloadAudio: (...a) => handlersRef.current.downloadAudio(...a),
      onRegenerate: (...a) => handlersRef.current.regenerateMessage(...a),
      onEdit: (...a) => handlersRef.current.startEditMessage(...a),
      onRate: (...a) => handlersRef.current.rateMessage(...a),
      onFollowup: (q) => handlersRef.current.handleSendText(q),
      onAudioPlaying: (...a) => handlersRef.current.audioPlaying(...a),
    }),
    []
  );

  // Yon panelning ochiq/yopiqligi brauzerda eslab qolinadi.
  useEffect(() => {
    if (localStorage.getItem('tg-rail-open') === '0') setRailOpen(false);
  }, []);
 
  function toggleRail(next) {
    setRailOpen(next);
    try {
      localStorage.setItem('tg-rail-open', next ? '1' : '0');
    } catch {}
  }
 
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);
 
  useEffect(() => {
    const supported = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
    setSpeechSupported(supported);
  }, []);

  // v3.1.0: kompyuter ilovasidagi xotira <-> akkaunt (foydalanuvchi yoqqan bo'lsa) — kirganda va har 15 daqiqada.
  useEffect(() => {
    if (!userEmail || !desktopV2()) return undefined;
    syncMemory();
    const t = setInterval(syncMemory, 15 * 60 * 1000);
    return () => clearInterval(t);
  }, [userEmail]);
 
  // Klaviatura: Esc — javobni to'xtatish, Ctrl/Cmd+Shift+O — yangi suhbat.
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && abortRef.current) {
        abortRef.current.abort();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'O' || e.key === 'o')) {
        e.preventDefault();
        handleNewChat();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.ism]);

  function updateMessages(updater) {
    setSession((prev) => {
      const messages = updater(prev.messages);
      return {
        ...prev,
        messages,
        // Foydalanuvchi o'zi nom bergan bo'lsa (customTitle), uni o'zgartirmaymiz.
        title: prev.customTitle || prev.autoTitled ? prev.title : sessionTitle(messages),
        updatedAt: new Date().toISOString(),
      };
    });
  }
 
  function addMessage(role, content, extra = {}) {
    const msg = { id: crypto.randomUUID(), role, content, time: new Date().toISOString(), ...extra };
    updateMessages((prev) => [...prev, msg]);
    return msg;
  }
 
  // Tanishuv oxirida (yoki o'tkazib yuborilganda) chaqiriladi — ismni profilga
  // (demak, xotiraga) yozib qo'yamiz va ochilish xabarini yangi ism bilan yangilaymiz.
  function finishOnboarding({ skip } = {}) {
    const ism = skip ? '' : obIsm.trim();
    const familiya = skip ? '' : obFamiliya.trim();
 
    setProfile((prev) => {
      const next = { ...prev, onboarded: true };
      if (ism) next.ism = ism;
      if (familiya) next.familiya = familiya;
      saveJSON(PROFILE_KEY, next);
      // Serverga (Redis) ham yozamiz — shunda boshqa qurilmadan kirsa ham
      // qayta so'ralmaydi. Tarmoq xatosi bo'lsa ham interfeysni to'smaymiz.
      fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {});
      return next;
    });
 
    if (ism) {
      setSession((prev) =>
        prev.messages.length === 1 && prev.messages[0].id === 'welcome'
          ? { ...prev, messages: [stampNow(blankWelcome(ism))] }
          : prev
      );
    }
    setOnboardingOpen(false);
  }
 
  function downloadChat() {
    if (!session.messages.length) {
      showToast("Suhbat hali bo'sh.", 'error');
      return;
    }
 
    const lines = [`ToshkentGPT — ${session.title || 'Suhbat'}`, '='.repeat(40), ''];
    for (const msg of session.messages) {
      const who = msg.role === 'user' ? (profile?.ism || 'Siz') : 'ToshkentGPT';
      const time = msg.time ? new Date(msg.time).toLocaleString('uz-UZ') : '';
      lines.push(`[${time}] ${who}:`);
      lines.push(msg.content || (msg.image ? '(rasm)' : ''));
      lines.push('');
    }
 
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toshkentgpt-${(session.title || 'suhbat').slice(0, 40).replace(/[^\p{L}\p{N}\s-]/gu, '')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
 
  async function stopGeneration() {
    abortRef.current?.abort();
  }
 
  async function handleSendText(overrideText) {
    const text = (overrideText ?? input).trim();
    if (isLoading) return;
    if (attachments.some((a) => a.status === 'uploading')) {
      showToast('Fayl yuklanishini kuting.', 'error');
      return;
    }
    const currentAttachments = attachments.filter((a) => a.status !== 'uploading');
    if (!text && !currentAttachments.length) return;

    const previousInteractionId = session.lastInteractionId;

    setInput('');
    setAttachments([]);

    // Serverga yuboriladigan ko'rinish (regenerate uchun xabar ichida ham saqlanadi).
    const apiFiles = currentAttachments.map(toApiAttachment);
    // Ko'rsatish uchun: kichik rasmlar data: URL sifatida (sahifa yangilansa ham
    // ko'rinadi), kattalari — vaqtinchalik ko'rinish havolasi.
    const displayAttachments = currentAttachments.map((a) => ({
      id: a.id,
      category: a.category,
      name: a.name,
      size: a.size,
      previewUrl:
        a.category === 'image' && a.kind === 'inline' && a.size <= 1_000_000
          ? `data:${a.mimeType};base64,${a.data}`
          : a.category === 'image' || a.category === 'video'
            ? a.previewUrl || a.url || null
            : null,
    }));

    addMessage('user', text, {
      attachments: displayAttachments,
      apiText: text,
      // localStorage sig'imi (~5 MB) uchun: katta inline (base64) fayllar xabar
      // ichida saqlanmaydi — "qayta yozdirish" ularni qayta yubormaydi.
      apiFiles: apiFiles.filter((f) => f.kind === 'blob' || (f.data || '').length < 400_000),
      prevInteractionId: previousInteractionId,
    });

    // Bot javobi kelayotganda to'ldirib boriladigan bo'sh xabar — "so'z-so'z" effekti shundan.
    const assistantId = crypto.randomUUID();
    updateMessages((prev) => [
      ...prev,
      { id: assistantId, role: 'assistant', content: '', time: new Date().toISOString(), prevInteractionId: previousInteractionId },
    ]);

    await streamAssistantReply({ assistantId, finalText: text, files: apiFiles, previousInteractionId, deepThink });
  }

  // "Qayta generatsiya qilish" (regenerate) tugmasi bosilganda: oldingi
  // foydalanuvchi xabari (matn/rasm) o'sha holicha qayta yuboriladi, lekin
  // YANGI foydalanuvchi pufakchasi qo'shilmaydi — faqat AI javobi (assistantMsg)
  // o'rniga yangisi yoziladi.
  async function regenerateMessage(assistantMsg) {
    if (isLoading) return;
    const idx = session.messages.findIndex((m) => m.id === assistantMsg.id);
    const userMsg = session.messages[idx - 1];
    if (!userMsg || userMsg.role !== 'user') return;
 
    audioRef.current?.pause();
    pauseAllAudio();
    setSpeakingId(null);
    updateMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? { ...m, content: '', rating: null } : m)));
 
    await streamAssistantReply({
      assistantId: assistantMsg.id,
      finalText: userMsg.apiText ?? userMsg.content,
      files: userMsg.apiFiles || [],
      // Eski (2.2 gacha) xabarlar uchun — ularda alohida maydonlar bor edi.
      imagePayload: userMsg.apiImage || undefined,
      pdfPayload: userMsg.apiPdf || undefined,
      documentPayload: userMsg.apiDocument || undefined,
      previousInteractionId: assistantMsg.prevInteractionId ?? userMsg.prevInteractionId ?? null,
      deepThink,
    });
  }
 
  // "Tahrirlash" tugmasi — faqat suhbatdagi ENG OXIRGI foydalanuvchi xabari
  // uchun ishlaydi (aks holda AI xotirasi va tarix bir-biriga mos kelmay
  // qoladi). Xabar va undan keyingi javob o'chiriladi, matn kiritish
  // maydoniga qaytariladi — foydalanuvchi tahrirlab, qayta yuboradi.
  function startEditMessage(userMsg) {
    if (isLoading) return;
    const idx = session.messages.findIndex((m) => m.id === userMsg.id);
    if (idx === -1) return;
 
    updateMessages((prev) => prev.slice(0, idx));
    setSession((prev) => ({ ...prev, lastInteractionId: userMsg.prevInteractionId ?? null }));
    setInput(userMsg.content);
    setAttachments([]);
    textareaRef.current?.focus();
  }
 
  // Assistant javobiga 👍/👎 belgisi qo'yish. Faqat vizual holat sifatida
  // saqlanadi, shu bilan birga adminга ko'rish uchun serverga ham (xatoga
  // chidamli, interfeysni to'smaydigan tarzda) yuboriladi.
  function rateMessage(msg, rating) {
    const nextRating = msg.rating === rating ? null : rating;
    updateMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, rating: nextRating } : m)));
 
    if (nextRating) {
      fetch('/api/rate-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: nextRating, content: msg.content }),
      }).catch(() => {});
    }
  }
 
  // Suhbat nomini AI bilan qisqartirish — faqat birinchi almashinuvdan keyin,
  // bir marta. Xato bo'lsa — eski (birinchi xabarning boshi) nom qolaveradi.
  function maybeAutoTitle(userText, assistantText) {
    setSession((prev) => {
      if (prev.customTitle || prev.autoTitled) return prev;
      const userCount = prev.messages.filter((m) => m.role === 'user').length;
      if (userCount !== 1) return prev;
      const sessionId = prev.id;
      fetch('/api/title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: (userText || '').slice(0, 1200), assistant: (assistantText || '').slice(0, 1200) }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data?.title) return;
          setSession((cur) => (cur.id === sessionId && !cur.customTitle ? { ...cur, title: data.title, autoTitled: true } : cur));
          setSessions((list) => {
            const next = list.map((x) => (x.id === sessionId && !x.customTitle ? { ...x, title: data.title, autoTitled: true } : x));
            saveJSON(SESSIONS_KEY, next);
            return next;
          });
        })
        .catch(() => {});
      return { ...prev, autoTitled: true };
    });
  }
 
  // ============================================================
  // AI JAVOBINI OLISH (v2.5.0 — qayta yozildi)
  //
  //  * Tezlik: oqim bo'laklari ~70 ms da bir marta ekranga chiqariladi
  //    (ilgari har bir bo'lakda butun sahifa qayta chizilardi).
  //  * Aloqa uzilsa (telefon uxladi, tab almashdi, internet uzildi) — javob
  //    serverda davom etadi; brauzer /api/chat/resume orqali qayta ulanadi.
  //  * Javob juda uzun bo'lsa — server "davom ettirish chiptasi" beradi va
  //    davomi avtomatik so'raladi, xuddi shu xabarga qo'shiladi.
  // ============================================================
  function newGenId() {
    try {
      return crypto.randomUUID();
    } catch {
      return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  function sendStopSignal(genId) {
    if (!genId) return;
    try {
      const body = JSON.stringify({ id: genId });
      if (!navigator.sendBeacon?.('/api/chat/stop', body)) {
        fetch('/api/chat/stop', { method: 'POST', body, keepalive: true }).catch(() => {});
      }
    } catch {}
  }

  function sleep(ms, signal) {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, ms);
      signal?.addEventListener?.('abort', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  // Server "done" natijasini xabarga yozish. base — oldingi bo'laklar matni.
  function applyDone(evt, { assistantId, base, finalText, final }) {
    const finalContent = `${base}${evt.text || ''}`;
    updateMessages((prev) =>
      prev.map((m) => {
        if (m.id !== assistantId) return m;
        const sources = base
          ? [...(m.sources || []), ...(evt.sources || [])].filter((x, i, arr) => arr.findIndex((y) => y.url === x.url) === i)
          : evt.sources || [];
        return {
          ...m,
          content: finalContent,
          image: evt.image || m.image,
          file: evt.file || m.file,
          audio: evt.audio || m.audio,
          followups: evt.followups || [],
          sources,
          time: new Date().toISOString(),
          pending: final ? undefined : m.pending,
          genId: final ? undefined : m.genId,
        };
      })
    );
    if (evt.interactionId) {
      setSession((prev) => ({ ...prev, lastInteractionId: evt.interactionId }));
    }
    // Javobdagi holatda muddat maydonlari yo'q — avvalgisi saqlanadi.
    if (evt.plan) setPlanInfo((prev) => ({ ...prev, ...evt.plan }));
    if (final) maybeAutoTitle(finalText, finalContent);
    if (evt.facts && Object.keys(evt.facts).length) {
      setProfile((prev) => {
        const next = { ...prev, ...evt.facts };
        saveJSON(PROFILE_KEY, next);
        return next;
      });
    }
  }

  // Aloqa uzilgandan keyin serverdagi javobni kuzatish.
  // Qaytaradi: { done } | { stopped: true } | { error } | null (topilmadi).
  async function resumeSegment({ genId, assistantId, base, signal, withThinking }) {
    setAssistantStatus('Aloqa uzildi — javobga qayta ulanyapman…');
    const startedAt = Date.now();
    let unknownSince = null;
    while (Date.now() - startedAt < 8 * 60 * 1000) {
      if (signal?.aborted) return { stopped: true };
      let state = null;
      try {
        const r = await fetch(`/api/chat/resume?id=${encodeURIComponent(genId)}`, { cache: 'no-store', signal });
        state = await r.json();
      } catch {
        state = null; // tarmoq hali yo'q — kutamiz
      }
      if (state?.status && state.status !== 'unknown') {
        unknownSince = null;
        if (state.status === 'streaming') {
          const text = state.text || '';
          updateMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: `${base}${text}`, ...(withThinking && state.thinking ? { thinking: state.thinking } : {}) } : m
            )
          );
          setAssistantStatus(text ? '' : 'Javob tayyorlanmoqda… (qayta ulandi)');
        } else if (state.status === 'done') {
          return { done: { ...state, type: 'done' } };
        } else if (state.status === 'stopped') {
          updateMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: `${base}${state.text || ''}` || '_Toʻxtatildi._', pending: undefined, genId: undefined } : m))
          );
          return { stopped: true };
        } else if (state.status === 'error') {
          return { error: state.message || 'Xatolik yuz berdi.' };
        }
      } else if (state?.status === 'unknown') {
        unknownSince = unknownSince || Date.now();
        if (Date.now() - unknownSince > 20_000) return null;
      }
      await sleep(typeof navigator !== 'undefined' && navigator.onLine === false ? 3000 : 1500, signal);
    }
    return null;
  }

  // Bitta so'rov (javob yoki uning davomi). Qaytaradi: { done } | { stopped } | { error } | null.
  async function runSegment({ assistantId, finalText, files, imagePayload, pdfPayload, documentPayload, previousInteractionId, deepThink, continuation, base, chainSignal }) {
    const genId = newGenId();
    const segController = new AbortController();
    const onChainAbort = () => segController.abort();
    chainSignal.addEventListener('abort', onChainAbort);

    let streamedText = '';
    let thinkingBuf = '';
    let flushTimer = null;
    let serverError = false;
    let stalled = false;
    let lastDataAt = Date.now();

    // Xabarni "yozilmoqda" deb belgilaymiz (sahifa yangilansa ham davomini topish uchun).
    updateMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, pending: true, genId, segmentBase: base || undefined } : m)));

    function flush() {
      flushTimer = null;
      const content = `${base}${streamedText}`;
      const thinking = thinkingBuf;
      updateMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content, ...(thinking ? { thinking } : {}) } : m)));
    }
    function schedule() {
      if (!flushTimer) flushTimer = setTimeout(flush, 70);
    }

    // Ulanish "jim" qolsa (40 s hech narsa kelmasa — server har 15 s "ping" yuboradi)
    // yoki sahifaga qaytilganda oqim to'xtab qolgan bo'lsa — qayta ulanamiz.
    function checkStall() {
      if (Date.now() - lastDataAt > 40_000 && !segController.signal.aborted) {
        stalled = true;
        segController.abort();
      }
    }
    const watchdog = setInterval(checkStall, 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastDataAt > 8000 && !segController.signal.aborted) {
        stalled = true;
        segController.abort();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    try {
      const history = (sessionRef.current.messages || [])
        .filter((m) => m.id !== assistantId && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
      if (history.length && history[history.length - 1].role === 'user' && history[history.length - 1].content === finalText) history.pop();

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          genId,
          history,
          text: continuation ? '' : finalText,
          files: continuation ? [] : files || [],
          image: continuation ? undefined : imagePayload,
          pdf: continuation ? undefined : pdfPayload,
          document: continuation ? undefined : documentPayload,
          previousInteractionId,
          profile,
          deepThink,
          continuation: continuation || undefined,
        }),
        signal: segController.signal,
      });

      if (!res.ok || !res.body) {
        serverError = true;
        const data = await res.json().catch(() => null);
        if (data?.unlockAt) {
          setTrialEndInfo({ planId: data.suggestedPlan === 'pro' ? 'pro' : planInfo?.id || 'pro', unlockAt: data.unlockAt });
          setPaymentPlanId(data.suggestedPlan || 'pro');
          setPlansView('trial-ended');
          setPlansOpen(true);
        } else if (data?.requiresUpgrade) {
          setPaymentPlanId(data.suggestedPlan || 'pro');
          setPlansView('list');
          setPlansOpen(true);
        }
        throw new Error(data?.response || `Server xatosi: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let doneEvt = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        lastDataAt = Date.now();
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data:')) continue;
          let evt;
          try {
            evt = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }

          if (evt.type === 'status') {
            setAssistantStatus(evt.text || '');
          } else if (evt.type === 'thinking') {
            if (!continuation) {
              thinkingBuf += evt.text || '';
              schedule();
            }
          } else if (evt.type === 'chunk') {
            if (!streamedText) setAssistantStatus('');
            streamedText += evt.text || '';
            schedule();
          } else if (evt.type === 'done') {
            doneEvt = evt;
          } else if (evt.type === 'error') {
            serverError = true;
            throw new Error(evt.message || 'Server xatosi');
          }
        }
      }

      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (doneEvt) return { done: doneEvt };
      // Oqim "done"siz tugadi — aloqa uzilgan. Serverdagi javobni olib kelamiz.
      throw new Error('stream-ended');
    } catch (err) {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flush();
      }
      if (chainSignal.aborted) {
        // Foydalanuvchi "To'xtatish"ni bosdi — serverdagi javobni ham to'xtatamiz.
        sendStopSignal(genId);
        updateMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: m.content || '_Toʻxtatildi._', pending: undefined, genId: undefined } : m))
        );
        return { stopped: true };
      }
      if (serverError) {
        return { error: err.message || 'Server xatosi' };
      }
      // Tarmoq xatosi / ulanish uzildi / jim qoldi — davomini serverdan olamiz.
      if (stalled) console.warn('Oqim jim qoldi — qayta ulanmoqda');
      const resumed = await resumeSegment({ genId, assistantId, base, signal: chainSignal, withThinking: !continuation });
      if (resumed) return resumed;
      return { lost: true };
    } finally {
      clearInterval(watchdog);
      document.removeEventListener('visibilitychange', onVisible);
      chainSignal.removeEventListener('abort', onChainAbort);
    }
  }

  // /api/chat'ga so'rov yuborish + javobni oxirigacha olish (kerak bo'lsa davomlari bilan).
  // handleSendText (yangi xabar), regenerateMessage va sahifa yangilangandan keyin
  // davom ettirish — hammasi shu funksiyadan foydalanadi.
  // v3.1.0: kompyuter ilovasida rasm AI o'rnatilgan bo'lsa — "/rasm ..." kompyuterning
  // o'zida chiziladi (serverga yuk yo'q, limit sarflanmaydi). Chiqmasa — odatdagidek serverda.
  async function drawImageLocally(assistantId, prompt) {
    setIsLoading(true);
    setErrorBanner(null);
    const chain = new AbortController();
    abortRef.current = chain;
    const reqId = newReqId();
    const stop = () => desktopV2()?.localAI.stop(reqId);
    chain.signal.addEventListener('abort', stop, { once: true });
    setAssistantStatus('Kompyuteringizda chizilyapti… 🎨');
    try {
      const r = await generateImageLocally(prompt, {
        reqId,
        onProgress: (pct) => setAssistantStatus(`Kompyuteringizda chizilyapti… ${Math.round(pct)}% 🎨`),
      });
      updateMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: `Mana, tayyor! 🖼️\n\n_Kompyuteringizda chizildi · ${Math.max(1, Math.round((r.ms || 0) / 1000))} s_`, image: { dataUrl: r.dataUrl, mimeType: 'image/png', local: true }, time: new Date().toISOString() }
            : m
        )
      );
      reportLocalUsage('rasm', true, 'sd-turbo');
      return true;
    } catch (err) {
      if (chain.signal.aborted) {
        updateMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: m.content || '_Toʻxtatildi._' } : m)));
        return true;
      }
      reportLocalUsage('rasm', false, 'sd-turbo');
      console.warn('[rasm] kompyuterda chizilmadi, serverga o‘tamiz:', err?.message || err);
      return false;
    } finally {
      chain.signal.removeEventListener('abort', stop);
      setIsLoading(false);
      setAssistantStatus('');
      if (abortRef.current === chain) abortRef.current = null;
    }
  }

  async function streamAssistantReply({ assistantId, finalText, files, imagePayload, pdfPayload, documentPayload, previousInteractionId, deepThink, resumeGenId, base: startBase = '' }) {
    const localImage = !resumeGenId && !files?.length && !imagePayload && localImageReady ? /^\/rasm\s+([\s\S]+)/i.exec(String(finalText || '').trim()) : null;
    if (localImage && (await drawImageLocally(assistantId, localImage[1].trim()))) return;
    setIsLoading(true);
    setErrorBanner(null);
    setAssistantStatus(resumeGenId ? 'Javobga qayta ulanyapman…' : files?.length ? 'Fayllar tayyorlanmoqda...' : '');

    const chain = new AbortController();
    abortRef.current = chain;
    let base = startBase;
    let continuation = null;

    try {
      for (let segment = 0; segment < 6; segment++) {
        const result =
          segment === 0 && resumeGenId
            ? (await resumeSegment({ genId: resumeGenId, assistantId, base, signal: chain.signal, withThinking: !base })) || { lost: true }
            : await runSegment({
                assistantId,
                finalText,
                files,
                imagePayload,
                pdfPayload,
                documentPayload,
                previousInteractionId,
                deepThink,
                continuation,
                base,
                chainSignal: chain.signal,
              });

        if (result.done) {
          const next = !chain.signal.aborted ? result.done.continuation : null;
          applyDone(result.done, { assistantId, base, finalText, final: !next });
          if (!next) break;
          base = `${base}${result.done.text || ''}`;
          continuation = next;
          setAssistantStatus('Javob uzun — davomini yozyapman…');
          continue;
        }
        if (result.stopped) break;
        if (result.error) {
          setErrorBanner(result.error);
          // Hech narsa kelmagan bo'lsa — bo'sh xabarni olib tashlaymiz.
          updateMessages((prev) =>
            prev
              .filter((m) => !(m.id === assistantId && !m.content))
              .map((m) => (m.id === assistantId ? { ...m, pending: undefined, genId: undefined } : m))
          );
          break;
        }
        // Javob topilmadi (server qayta ishga tushgan yoki Redis yo'q).
        updateMessages((prev) =>
          prev
            .filter((m) => !(m.id === assistantId && !m.content))
            .map((m) =>
              m.id === assistantId
                ? { ...m, content: `${m.content}\n\n_(aloqa uzilib qoldi — javobni qayta yozdirib ko'ring)_`, pending: undefined, genId: undefined }
                : m
            )
        );
        setErrorBanner('Aloqa uzildi. Javobni qayta yozdirib koʻring.');
        break;
      }
    } finally {
      setIsLoading(false);
      setAssistantStatus('');
      if (abortRef.current === chain) abortRef.current = null;
    }
  }
 
  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  }
 
  // Buyruq tugmasi bosilganda: xabarni DARHOL yubormaymiz, faqat buyruqni
  // yozish qatoriga qo'yib, kursorni oxiriga olib boramiz.
  function handleCommandPick(prefix) {
    setInput(prefix);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prefix.length, prefix.length);
    });
  }
 
  function handleNewChat() {
    audioRef.current?.pause();
    pauseAllAudio();
    setSpeakingId(null);
    const fresh = freshSession(profile?.ism);
    setSession(fresh);
    setErrorBanner(null);
    setInput('');
    setAttachments([]);
    setHistoryOpen(false);
  }
 
  function openSession(s) {
    audioRef.current?.pause();
    pauseAllAudio();
    setSpeakingId(null);
    setSession(s);
    setHistoryOpen(false);
  }
 
  function deleteSession(id, e) {
    e?.stopPropagation?.();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveJSON(SESSIONS_KEY, next);
      return next;
    });
    if (session.id === id) {
      setSession(freshSession(profile?.ism));
    }
    if (cloudSyncOn) fetch(`/api/chats?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }

  // ---------- Bulut sinxroni va ulashish (v2.5.0) ----------
  async function pushSessionToCloud(s) {
    if (!s?.id || !hasUserMessage(s)) return;
    if (s.messages?.some((m) => m.pending)) return; // javob hali yozilmoqda
    try {
      const res = await fetch('/api/chats', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: s }),
      });
      const data = await res.json().catch(() => null);
      if (data?.enabled === false) setCloudSyncOn(false);
      if (res.ok && data?.ok) lastPushedRef.current[s.id] = s.updatedAt;
    } catch {}
  }

  async function shareSession(id) {
    const s = id === session.id ? session : sessionsRef.current.find((x) => x.id === id);
    if (!s) return;
    try {
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: s }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) throw new Error(data?.error || "Ulashib bo'lmadi");
      let copied = false;
      try {
        await navigator.clipboard.writeText(data.url);
        copied = true;
      } catch {}
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        navigator.share({ title: s.title || 'ToshkentGPT suhbati', url: data.url }).catch(() => {});
      }
      showToast(copied ? 'Havola nusxalandi — istalgan joyga yuboring 🔗' : data.url, 'success', 6000);
    } catch (err) {
      showToast(err.message || "Ulashib bo'lmadi", 'error');
    }
  }

  // Suhbatni qadash (ro'yxat tepasida "Qadalgan" bo'limida turadi).
  function togglePinSession(id) {
    const now = new Date().toISOString();
    setSessions((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned, updatedAt: now } : s));
      saveJSON(SESSIONS_KEY, next);
      return next;
    });
    if (session.id === id) setSession((prev) => ({ ...prev, pinned: !prev.pinned, updatedAt: now }));
    else if (cloudSyncOn) {
      const s = sessionsRef.current.find((x) => x.id === id);
      if (s) pushSessionToCloud({ ...s, pinned: !s.pinned, updatedAt: now });
    }
  }

  // Suhbatga o'z nomini berish — keyin avtomatik sarlavha uni bosib ketmaydi.
  function renameSession(id, title) {
    const clean = title.trim().slice(0, 80);
    if (!clean) return;
    const now = new Date().toISOString();
    setSessions((prev) => {
      const next = prev.map((s) => (s.id === id ? { ...s, title: clean, customTitle: true, updatedAt: now } : s));
      saveJSON(SESSIONS_KEY, next);
      return next;
    });
    if (session.id === id) setSession((prev) => ({ ...prev, title: clean, customTitle: true, updatedAt: now }));
    else if (cloudSyncOn) {
      const s = sessionsRef.current.find((x) => x.id === id);
      if (s) pushSessionToCloud({ ...s, title: clean, customTitle: true, updatedAt: now });
    }
  }
 
  async function toggleListening() {
    if (!speechSupported) return;
 
    if (listening) {
      // Yozib olishni to'xtatamiz — qolgani (yuborish, matnga o'girish)
      // recorder'ning "onstop" hodisasida davom etadi.
      mediaRecorderRef.current?.stop();
      setListening(false);
      return;
    }
 
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
 
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
 
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
 
        if (blob.size < 500) return; // deyarli bo'sh yozuv — hech narsa qilmaymiz
 
        setTranscribing(true);
        try {
          const dataUrl = await fileToDataUrl(blob);
          const base64 = dataUrl.split(',')[1];
          const res = await fetch('/api/stt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audio: base64, mimeType: blob.type }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) throw new Error(data?.error || "Ovozni matnga o'girib bo'lmadi.");
          if (data?.text) {
            setInput((prev) => (prev ? `${prev} ${data.text}` : data.text));
          }
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          setTranscribing(false);
        }
      };
 
      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch {
      showToast("Mikrofonga ruxsat berilmadi yoki topilmadi.", 'error');
      setListening(false);
    }
  }
 
  function playAudio(msgId, base64Mp3) {
    audioRef.current?.pause();
    const audio = new Audio(`data:audio/mpeg;base64,${base64Mp3}`);
    audioRef.current = audio;
    audio.onended = () => setSpeakingId(null);
    audio.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    audio.play().catch(() => setSpeakingId(null));
  }
 
  // v3.1.0: pleer ijro/pauza holatini xabar ostidagi 🔊 tugmasiga bildiradi.
  function audioPlaying(id, playing) {
    setSpeakingId((cur) => (playing ? id : cur === id ? null : cur));
  }

  async function toggleSpeak(msg) {
    // v3.1.0: xabar ostida pleer bo'lsa — o'sha boshqaradi (ijro / pauza).
    const player = getAudioPlayer(msg.id);
    if (player) {
      player.toggle();
      return;
    }
    if (speakingId === msg.id) {
      audioRef.current?.pause();
      setSpeakingId(null);
      return;
    }
    audioRef.current?.pause();
    pauseAllAudio();
    setSpeakingId(null);
 
    // "Ovozga aylantir" javobi — tayyor MP3 bor bo'lsa, o'shani ijro etamiz.
    if (msg.audio?.url) {
      audioRef.current?.pause();
      const audio = new Audio(msg.audio.url);
      audioRef.current = audio;
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      setSpeakingId(msg.id);
      audio.play().catch(() => setSpeakingId(null));
      return;
    }
    if (msg.audio?.base64) {
      playAudio(msg.id, msg.audio.base64);
      return;
    }

    // Avval yaratilgan bo'lsa, qayta so'ramaymiz — keshdagi pleer o'zi boshlanadi.
    if (audioCache[msg.id]) {
      setTtsAutoPlayId(null);
      requestAnimationFrame(() => setTtsAutoPlayId(msg.id));
      return;
    }

    setTtsLoadingId(msg.id);
    setTtsAutoPlayId(null);
    setTtsErrors((prev) => {
      if (!prev[msg.id]) return prev;
      const next = { ...prev };
      delete next[msg.id];
      return next;
    });
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: (msg.audio?.text || stripMarkdown(msg.content)).slice(0, 3000) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !(data?.audio || data?.url)) throw new Error(data?.error || "Ovoz yaratib bo'lmadi.");
      setAudioCache((prev) => ({ ...prev, [msg.id]: data.audio || data.url }));
      setTtsAutoPlayId(msg.id);
      if (data.note) showToast(data.note, 'info', 6000);
    } catch (err) {
      setTtsErrors((prev) => ({ ...prev, [msg.id]: err.message || "Ovoz yaratib bo'lmadi." }));
    } finally {
      setTtsLoadingId(null);
    }
  }
 
  function downloadAudio(msgId) {
    const value = audioCache[msgId];
    if (!value) return;
    const a = document.createElement('a');
    a.href = /^https?:/.test(value) ? value : `data:audio/mpeg;base64,${value}`;
    if (/^https?:/.test(value)) {
      // Boshqa domendagi fayl — chat sahifasi o'rnida ochilib ketmasin.
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
    a.download = 'toshkentgpt-ovoz.mp3';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
 
  async function copyMessage(msg) {
    try {
      await navigator.clipboard.writeText(msg.content);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = msg.content;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1500);
  }
 
  // Fayl(lar)ni biriktirish — bir nechta bo'lishi mumkin. Kichiklari darhol
  // (base64), kattalari va video/audio Vercel Blob'ga yuklanadi (foiz bilan).
  async function handleFiles(fileList) {
    const list = Array.from(fileList || []).filter(Boolean);
    if (!list.length) return;
    if (attachments.length + list.length > 6) {
      showToast("Bir xabarga ko'pi bilan 6 ta fayl biriktirish mumkin.", 'error');
      return;
    }

    await Promise.all(
      list.map(async (file) => {
        const tempId = crypto.randomUUID();
        setAttachments((prev) => [
          ...prev,
          { id: tempId, status: 'uploading', progress: 0, name: file.name, category: classifyFile(file.name, file.type), size: file.size },
        ]);
        try {
          const att = await prepareAttachment(file, {
            email: userEmail,
            onProgress: (pct) => setAttachments((prev) => prev.map((a) => (a.id === tempId ? { ...a, progress: pct } : a))),
          });
          setAttachments((prev) => prev.map((a) => (a.id === tempId ? { ...att, id: tempId } : a)));
        } catch (err) {
          setAttachments((prev) => prev.filter((a) => a.id !== tempId));
          showToast(err.message || "Faylni biriktirib bo'lmadi.", 'error');
        }
      })
    );
  }

  function removeAttachment(id) {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  }

  async function handleFilePicked(e) {
    const files = e.target.files;
    await handleFiles(files);
    e.target.value = '';
  }

  // Matn maydoniga Ctrl+V bilan rasm/fayl joylashtirilsa — biriktirma
  // sifatida qo'shamiz (oddiy matn joylashtirish odatdagidek ishlayveradi).
  function handlePaste(e) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length) {
      e.preventDefault();
      handleFiles(files);
    }
  }

  // --- Sudrab tashlash (drag & drop) — butun sahifa ---
  function onDragEnter(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  }
  function onDragOver(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  }
  function onDragLeave(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  }
  function onDrop(e) {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  }

  async function startTrial(planId) {
    setTrialStarting(true);
    try {
      const res = await fetch('/api/start-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planId }),
      });
      if (!res.ok) throw new Error((await res.json())?.error || 'Xato');
      setPlanInfo({
        id: planId,
        name: PLANS[planId].name,
        mode: 'trial',
        limit: PLANS[planId].trial.limit,
        used: 0,
        remaining: PLANS[planId].trial.limit,
        resetAt: null,
      });
      setPlansOpen(false);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setTrialStarting(false);
    }
  }
 
  function openUpgrade(planId) {
    setPaymentPlanId(planId);
    setPlansView('pay');
    setPlansOpen(true);
  }
 
  function goToPayFromTrialEnd(planId) {
    setPaymentPlanId(planId || 'pro');
    setPlansView('pay');
  }
 
  // Suhbat hali boshlanmagan bo'lsa — yozish qatori ekran o'rtasida turadi.
  const isStart = session.messages.length === 1 && !isLoading;
  const wasStartRef = useRef(isStart);
 
  // Birinchi xabar yuborilgach yozish qatori pastga ko'chadi — kursor unda qolsin.
  useEffect(() => {
    if (wasStartRef.current === isStart) return;
    wasStartRef.current = isStart;
    if (!isStart) textareaRef.current?.focus();
  }, [isStart]);
 
  // ChatInput ikki joyda (o'rtada va pastda) ishlatilgani uchun proplari bir marta yig'iladi.
  const chatInputProps = {
    planInfo,
    attachments,
    onRemoveAttachment: removeAttachment,
    fileInputRef,
    onFilesPicked: handleFilePicked,
    textareaRef,
    input,
    onInputChange: setInput,
    onKeyDown: handleKeyDown,
    onPaste: handlePaste,
    speechSupported,
    listening,
    transcribing,
    onToggleListening: toggleListening,
    isLoading,
    onStop: stopGeneration,
    onSend: () => handleSendText(),
    deepThink,
    onToggleDeepThink: () => setDeepThink((v) => !v),
    onCommandPick: handleCommandPick,
    onOpenVoice: () => setVoiceOpen(true),
  };
 
  // v3.2.0: Pro bo'lmasa Code bosilganda bo'limga o'tilmaydi — «Proga obuna bo'ling» oynasi.
  const codeLocked = Boolean(planInfo) && !(CODE_PLANS.includes(planInfo.id) && planInfo.mode === 'active');
  const openCodeLock = () => setCodeLockOpen(true);
  const closeCodeLock = () => setCodeLockOpen(false);
  const sortedSessions = [...sessions].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
 
  return (
    <div
      className={`relative flex h-dvh flex-col overflow-hidden bg-[var(--tg-bg)] text-[var(--tg-text-1)] ${railOpen ? 'lg:pl-[272px]' : ''}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {showSplash && <SplashScreen />}

      {dragActive && (
        <div className="tg-dropzone tg-fade-in pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <div className="rounded-3xl border-2 border-dashed border-[var(--tg-gold)]/70 bg-[var(--tg-surface)]/80 px-10 py-8 text-center shadow-[var(--tg-shadow-lg)]">
            <p className="text-lg font-semibold text-[var(--tg-text-1)]">Faylni shu yerga tashlang</p>
            <p className="mt-1 text-sm text-[var(--tg-text-3)]">Rasm, video, audio, PDF, Word, Excel — GBʼlab fayl ham boʻladi</p>
          </div>
        </div>
      )}
 
      {!showSplash && onboardingOpen && (
        <OnboardingFlow
          step={obStep}
          ism={obIsm}
          familiya={obFamiliya}
          userImage={user?.image}
          onIsmChange={setObIsm}
          onFamiliyaChange={setObFamiliya}
          onNext={() => setObStep(2)}
          onBack={() => setObStep(1)}
          onFinish={() => finishOnboarding()}
          onSkip={() => finishOnboarding({ skip: true })}
        />
      )}
 
      <div className="tg-ambient-bg pointer-events-none fixed inset-0" />
 
      <Header
        user={user}
        railOpen={railOpen}
        thinking={isLoading}
        onOpenHistory={() => {
          setHistoryOpen(true);
          toggleRail(true);
        }}
        onNewChat={handleNewChat}
        codeLocked={codeLocked}
        onCodeLocked={openCodeLock}
      />
 
      {appSettings?.announcement?.text && !announceClosed && (
        <div
          className={`tg-announce tg-fade-in relative z-10 flex items-center gap-3 px-4 py-2 text-[12.5px] text-[var(--tg-text-1)] sm:px-6 ${
            appSettings.announcement.level === 'warn' ? 'tg-announce-warn' : appSettings.announcement.level === 'success' ? 'tg-announce-success' : ''
          }`}
        >
          <span className="flex-1">
            {appSettings.announcement.text}
            {appSettings.announcement.link && (
              <a href={appSettings.announcement.link} className="ml-2 font-semibold underline underline-offset-2" target={/^https?:/.test(appSettings.announcement.link) ? '_blank' : undefined} rel="noopener noreferrer">
                Batafsil →
              </a>
            )}
          </span>
          <button
            type="button"
            aria-label="Yopish"
            onClick={() => {
              setAnnounceClosed(true);
              try {
                localStorage.setItem(`tg-announce-closed:${appSettings.announcement.text.slice(0, 40)}`, '1');
              } catch {}
            }}
            className="tg-iconbtn h-7 w-7"
          >
            ×
          </button>
        </div>
      )}
 
      {appSettings?.maintenance?.enabled && (
        <div className="relative z-10 border-b border-red-500/20 bg-red-500/10 px-4 py-2 text-center text-xs text-red-300 sm:px-6">
          🛠 {appSettings.maintenance.message || 'Texnik ishlar olib borilmoqda — ba\'zi funksiyalar vaqtincha ishlamasligi mumkin.'}
        </div>
      )}
 
      {errorBanner && (
        <div className="relative z-10 border-b border-red-500/20 bg-red-500/10 px-4 py-2 text-center text-xs text-red-300 sm:px-6">
          {errorBanner}
        </div>
      )}
 
      {isStart ? (
        <StartScreen
          paused={showSplash}
          hero={hero}
          firstName={profile?.ism}
          onCommandPick={handleCommandPick}
          onSuggestionClick={(q) => handleSendText(q)}
          codeLocked={codeLocked}
          onCodeLocked={openCodeLock}
        >
          <ChatInput {...chatInputProps} centered />
        </StartScreen>
      ) : (
        <>
          <ChatMessages
            messages={session.messages}
            userImage={user?.image}
            isLoading={isLoading}
            assistantStatus={assistantStatus}
            copiedId={copiedId}
            speakingId={speakingId}
            ttsLoadingId={ttsLoadingId}
            audioCache={audioCache}
            ttsErrors={ttsErrors}
            ttsAutoPlayId={ttsAutoPlayId}
            onCopy={stableHandlers.onCopy}
            onToggleSpeak={stableHandlers.onToggleSpeak}
            onDownloadAudio={stableHandlers.onDownloadAudio}
            onAudioPlaying={stableHandlers.onAudioPlaying}
            onRegenerate={stableHandlers.onRegenerate}
            onEdit={stableHandlers.onEdit}
            onRate={stableHandlers.onRate}
            onFollowup={stableHandlers.onFollowup}
            scrollAnchorRef={scrollAnchorRef}
          />
 
          <ChatInput {...chatInputProps} />
        </>
      )}
 
      <Sidebar
        open={historyOpen}
        sessions={sortedSessions}
        activeSessionId={session.id}
        onClose={() => setHistoryOpen(false)}
        onNewChat={handleNewChat}
        onOpenSession={openSession}
        onDeleteSession={deleteSession}
        onTogglePin={togglePinSession}
        onRenameSession={renameSession}
        onShareSession={appSettings?.features?.shareLinks === false ? undefined : shareSession}
        railOpen={railOpen}
        onCollapse={() => toggleRail(false)}
        onCommandPick={handleCommandPick}
        chatStarted={!isStart}
        planInfo={planInfo}
        user={user}
        theme={theme}
        onToggleTheme={toggleTheme}
        codeLocked={codeLocked}
        onCodeLocked={openCodeLock}
      />
 
      {/* Jonli ovozli suhbat — butun ekranni egallaydi. */}
      <VoiceMode
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onPlanUpdate={setPlanInfo}
        onExchange={(userText, replyText) => {
          // Ovozda gaplashilgani ham suhbat tarixida qolsin.
          if (!userText && !replyText) return;
          updateMessages((prev) => [
            ...prev,
            { id: crypto.randomUUID(), role: 'user', content: userText, time: new Date().toISOString(), voice: true },
            { id: crypto.randomUUID(), role: 'assistant', content: replyText, time: new Date().toISOString(), voice: true },
          ]);
        }}
      />
 
      {codeLockOpen && (
        <CodeLockDialog
          trial={planInfo?.mode === 'trial'}
          onClose={closeCodeLock}
          onUpgrade={() => {
            setCodeLockOpen(false);
            openUpgrade('pro');
          }}
        />
      )}

      <PlansModal
        open={plansOpen}
        onClose={() => setPlansOpen(false)}
        view={plansView}
        currentPlanId={planInfo?.id}
        paid={planInfo ? { id: planInfo.paidPlan, expiresAt: planInfo.expiresAt } : null}
        expired={planInfo?.expired || null}
        trialAvailable={planInfo?.trialAvailable !== false}
        paymentPlanId={paymentPlanId}
        trialEndInfo={trialEndInfo}
        trialStarting={trialStarting}
        onStartTrial={startTrial}
        onOpenUpgrade={openUpgrade}
        onGoToPayFromTrialEnd={goToPayFromTrialEnd}
        onBackToList={() => setPlansView('list')}
      />
 
      <WhatsNewModal
        open={whatsNewOpen}
        version={APP_VERSION}
        items={CHANGELOG[0]?.items || []}
        onClose={() => setWhatsNewOpen(false)}
      />
    </div>
  );
}
 