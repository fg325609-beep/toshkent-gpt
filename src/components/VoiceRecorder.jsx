'use client';

// ============================================================
// Ovoz yozish / yuklash (v2.6.0, "Ovoz studiyasi" — klonlash uchun).
// Mikrofondan yozadi yoki tayyor fayl (audio/video) yuklanadi; natija
// brauzerning o'zida 24 kHz mono WAV'ga aylantiriladi (media-prep.js),
// boshidagi/oxiridagi jimlik kesiladi va sifat tekshiriladi.
// onChange(clip | null) — clip: { base64, seconds, url, peak, rms }
// ============================================================
import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Upload, RotateCcw, Loader2, CircleCheck, TriangleAlert } from 'lucide-react';
import { audioToWav24k } from '@/lib/media-prep';

function pickMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

export default function VoiceRecorder({ minSeconds = 10, maxSeconds = 30, onChange, testId }) {
  const [phase, setPhase] = useState('idle'); // idle | recording | processing | ready
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [clip, setClip] = useState(null);
  const [error, setError] = useState('');
  const recRef = useRef(null);
  const streamRef = useRef(null);
  const ctxRef = useRef(null);
  const rafRef = useRef(0);
  const timerRef = useRef(0);
  const urlRef = useRef('');

  function cleanupStream() {
    cancelAnimationFrame(rafRef.current);
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close?.().catch?.(() => {});
    ctxRef.current = null;
  }

  useEffect(() => {
    const raf = rafRef;
    const timer = timerRef;
    const stream = streamRef;
    const ctx = ctxRef;
    const url = urlRef;
    return () => {
      cancelAnimationFrame(raf.current);
      clearInterval(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
      ctx.current?.close?.().catch?.(() => {});
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);

  async function handleBlob(blob) {
    setPhase('processing');
    setError('');
    try {
      const out = await audioToWav24k(blob, { maxSeconds });
      if (out.seconds < minSeconds) {
        URL.revokeObjectURL(out.url);
        throw new Error(`Yozuv juda qisqa (${out.seconds.toFixed(1)} s). Kamida ${minSeconds} soniya gapiring.`);
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = out.url;
      setClip(out);
      setPhase('ready');
      onChange?.(out);
    } catch (err) {
      setClip(null);
      setPhase('idle');
      onChange?.(null);
      setError(err?.message || 'Yozuvni oʻqib boʻlmadi — boshqa fayl yoki qayta yozib koʻring.');
    }
  }

  async function start() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Brauzeringiz yozib olishni qoʻllamaydi — tayyor ovozli faylni yuklang.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
      rec.onstop = () => {
        cleanupStream();
        handleBlob(new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' }));
      };
      recRef.current = rec;

      // Ovoz balandligi ko'rsatkichi.
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        ctxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const loop = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += ((data[i] - 128) / 128) ** 2;
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
          rafRef.current = requestAnimationFrame(loop);
        };
        loop();
      }

      const startedAt = performance.now();
      setElapsed(0);
      timerRef.current = setInterval(() => {
        const sec = (performance.now() - startedAt) / 1000;
        setElapsed(sec);
        if (sec >= maxSeconds + 1.5 && recRef.current?.state === 'recording') recRef.current.stop();
      }, 200);
      rec.start(250);
      setPhase('recording');
    } catch (err) {
      cleanupStream();
      setPhase('idle');
      setError(
        err?.name === 'NotAllowedError'
          ? 'Mikrofonga ruxsat berilmadi. Brauzer manzil satridagi 🔒 belgisidan ruxsat bering yoki faylni yuklang.'
          : 'Mikrofonni yoqib boʻlmadi — tayyor ovozli faylni yuklang.'
      );
    }
  }

  function stop() {
    if (recRef.current?.state === 'recording') recRef.current.stop();
  }

  function reset() {
    setClip(null);
    setPhase('idle');
    setElapsed(0);
    onChange?.(null);
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleBlob(file);
  }

  const quiet = clip && clip.rms < 0.02;
  const loud = clip && clip.peak > 0.995;

  return (
    <div className="space-y-3" data-testid={testId}>
      {phase === 'recording' ? (
        <div className="flex items-center gap-3 rounded-2xl border border-[rgba(248,113,113,0.45)] bg-[rgba(248,113,113,0.06)] px-4 py-3">
          <span className="relative flex h-3 w-3 flex-shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#F87171] opacity-60" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[#F87171]" />
          </span>
          <span className="w-14 flex-shrink-0 font-mono text-[15px] font-semibold tabular-nums">{elapsed.toFixed(1)} s</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--tg-hover-strong)]" aria-hidden="true">
            <span className="block h-full rounded-full bg-[linear-gradient(90deg,#2F9E96,#E4A93B)] transition-[width] duration-100" style={{ width: `${Math.round(level * 100)}%` }} />
          </span>
          <button type="button" onClick={stop} className="tg-btn tg-btn-secondary h-10 px-4 text-[13px]">
            <Square size={14} />
            <span className="relative">Toʻxtatish</span>
          </button>
        </div>
      ) : phase === 'processing' ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--tg-border)] px-4 py-3 text-[13px] text-[var(--tg-text-3)]">
          <Loader2 size={16} className="animate-spin" /> Yozuv tayyorlanmoqda…
        </div>
      ) : phase === 'ready' && clip ? (
        <div className="space-y-2 rounded-2xl border border-[rgba(47,158,150,0.45)] bg-[rgba(47,158,150,0.06)] px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--tg-teal)]">
            <CircleCheck size={16} /> Yozildi — {clip.seconds.toFixed(1)} soniya
          </div>
          <audio controls src={clip.url} className="h-10 w-full" />
          {(quiet || loud) && (
            <p className="flex items-start gap-1.5 text-[12px] text-[var(--tg-gold)]">
              <TriangleAlert size={13} className="mt-0.5 flex-shrink-0" />
              {quiet ? 'Ovoz past chiqdi — mikrofonga yaqinroq gapirib qayta yozsangiz, natija yaxshiroq boʻladi.' : 'Ovoz juda baland (xirillashi mumkin) — mikrofondan biroz uzoqroq gapiring.'}
            </p>
          )}
          <button type="button" onClick={reset} className="tg-btn tg-btn-ghost h-9 px-3 text-[12.5px]">
            <RotateCcw size={14} />
            <span className="relative">Qayta yozish</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={start} className="tg-btn tg-btn-primary h-11 px-5 text-[14px]">
            <Mic size={16} />
            <span className="relative">Yozishni boshlash</span>
          </button>
          <label className="tg-btn tg-btn-secondary h-11 cursor-pointer px-4 text-[13.5px]">
            <Upload size={15} />
            <span className="relative">Fayl yuklash</span>
            <input type="file" accept="audio/*,video/*,.m4a,.mp3,.ogg,.opus,.wav,.aac,.webm" className="sr-only" onChange={onFile} data-testid={testId ? `${testId}-file` : undefined} />
          </label>
        </div>
      )}
      {error && <p className="text-[12.5px] text-[#F87171]">{error}</p>}
    </div>
  );
}
