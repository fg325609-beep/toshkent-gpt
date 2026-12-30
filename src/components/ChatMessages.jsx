'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import MessageBubble from './MessageBubble';

// ============================================================
// O'rtadagi aylanadigan (scroll) xabarlar maydoni.
//
// Foydalanuvchi yuqoriga ko'tarilgan bo'lsa, yangi matn kelganda uni
// majburan pastga tushirmaymiz — o'ng pastda "pastga" tugmasi chiqadi.
//
// v2.8.0 (telefon): yangi savol yuborilganda u ekran tepasiga chiqadi, javob
// uning ostida yoziladi va ekran umuman qimirlamaydi — bemalol o'qiladi.
// Javob ekrandan oshsa — "pastga" tugmasi. Kompyuterda avvalgidek.
// ============================================================
const isPhone = () => window.matchMedia('(max-width: 767px)').matches;
export default function ChatMessages({
  messages,
  userImage,
  isLoading,
  assistantStatus,
  copiedId,
  speakingId,
  ttsLoadingId,
  audioCache,
  ttsErrors,
  ttsAutoPlayId,
  onCopy,
  onToggleSpeak,
  onDownloadAudio,
  onAudioPlaying,
  onRegenerate,
  onEdit,
  onRate,
  onFollowup,
  scrollAnchorRef,
}) {
  const mainRef = useRef(null);
  const spacerRef = useRef(null);
  const pinRef = useRef(null);
  const [atBottom, setAtBottom] = useState(true);
  const atBottomRef = useRef(true);
  const lastMessageId = messages[messages.length - 1]?.id;

  // "Qayta generatsiya" faqat ENG OXIRGI AI javobida, "Tahrirlash" esa faqat
  // ENG OXIRGI foydalanuvchi xabarida ko'rinadi — aks holda suhbat tarixi
  // va AI xotirasi (interactionId) chalkashib ketadi.
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    function onScroll() {
      const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      atBottomRef.current = bottom;
      setAtBottom(bottom);
    }
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // Javob yozilayotganda: foydalanuvchi pastda bo'lsa — matn bilan birga pastga
  // "yopishib" boramiz (silliq emas, darhol — aks holda animatsiyalar to'planib
  // sahifa titraydi). Yuqoriga ko'tarilgan bo'lsa — tegmaymiz.
  useEffect(() => {
    const el = mainRef.current;
    if (!el || !atBottomRef.current || isPhone()) return;
    const id = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, [messages]);

  // Telefon: yangi savolni tepaga "qadab" qo'yamiz. Ostidagi bo'sh joy (spacer)
  // aynan javob uchun yetadigan qilib hisoblanadi va javob o'sgani sari kichrayadi —
  // shuning uchun sahifa balandligi o'zgarmaydi va ekran sakramaydi.
  useEffect(() => {
    const el = mainRef.current;
    const spacer = spacerRef.current;
    if (!el || !spacer) return undefined;
    const raf = requestAnimationFrame(() => {
      if (!isPhone()) {
        pinRef.current = null;
        spacer.style.height = '0px';
        return;
      }
      const fresh = lastUserMsg && lastUserMsg.id !== pinRef.current && Date.now() - Date.parse(lastUserMsg.time || 0) < 20000;
      if (fresh) pinRef.current = lastUserMsg.id;
      const pinned = pinRef.current ? el.querySelector(`[data-mid="${CSS.escape(pinRef.current)}"]`) : null;
      if (!pinned) {
        pinRef.current = null;
        spacer.style.height = '0px';
        return;
      }
      const top = Math.max(0, pinned.offsetTop - 12);
      const current = parseFloat(spacer.style.height) || 0;
      const next = Math.max(0, Math.round(current + (top + el.clientHeight - el.scrollHeight)));
      spacer.style.height = `${next}px`;
      if (fresh) el.scrollTo({ top, behavior: 'smooth' });
      const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      atBottomRef.current = bottom;
      setAtBottom(bottom);
    });
    return () => cancelAnimationFrame(raf);
  }, [messages, lastUserMsg]);

  function scrollToBottom() {
    scrollAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <main ref={mainRef} className="relative z-10 flex-1 overflow-y-auto px-3 pb-4 pt-6 sm:px-6 tg-scroll">
      <div className="mx-auto flex max-w-3xl flex-col gap-7">
        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            msg={msg}
            userImage={userImage}
            isLastAssistant={msg.id === lastMessageId}
            isLoading={msg.id === lastMessageId ? isLoading : false}
            status={msg.id === lastMessageId ? assistantStatus : ''}
            copiedId={copiedId === msg.id ? copiedId : null}
            speakingId={speakingId === msg.id ? speakingId : null}
            ttsLoading={ttsLoadingId === msg.id}
            hasAudio={Boolean(audioCache?.[msg.id])}
            ttsAudio={audioCache?.[msg.id] || null}
            ttsError={ttsErrors?.[msg.id] || null}
            ttsAutoPlay={ttsAutoPlayId === msg.id}
            canRegenerate={!isLoading && msg.id === lastAssistantMsg?.id}
            canEdit={!isLoading && msg.id === lastUserMsg?.id}
            showFollowups={msg.id === lastAssistantMsg?.id && msg.id === lastMessageId}
            onCopy={onCopy}
            onToggleSpeak={onToggleSpeak}
            onDownloadAudio={onDownloadAudio}
            onAudioPlaying={onAudioPlaying}
            onRegenerate={onRegenerate}
            onEdit={onEdit}
            onRate={onRate}
            onFollowup={onFollowup}
          />
        ))}

        <div ref={spacerRef} aria-hidden="true" className="-mt-7 flex-shrink-0" />
        <div ref={scrollAnchorRef} className="h-px" />
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Pastga"
          className="tg-pop-in sticky bottom-2 z-20 mx-auto mt-2 flex w-fit rounded-full border border-[var(--tg-border)] bg-[var(--tg-surface)] p-2 text-[var(--tg-text-2)] shadow-[var(--tg-shadow-md)] transition hover:text-[var(--tg-text-1)]"
        >
          <ArrowDown size={15} />
        </button>
      )}
    </main>
  );
}
