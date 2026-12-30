'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Download, Loader2, RefreshCw, TriangleAlert } from 'lucide-react';

// ============================================================
// v3.1.0: Ovozli javob pleeri (chat va Ovoz studiyasi).
//   * Ijro / pauza, ovoz to'lqini ko'rinishidagi progress (bosib yoki
//     barmoq bilan surib o'tkazish mumkin), o'tgan vaqt / davomiylik,
//     MP3 yuklab olish.
//   * state='loading' — ovoz tayyorlanayotganda jonli to'lqin;
//     state='error'   — xato matni va «Qayta urinish» tugmasi.
//   * Bir vaqtda bitta audio: boshqasi boshlansa, oldingisi to'xtaydi.
//   * Telefon va kompyuterda: katta bosish maydoni, klaviatura (← → Home End).
// ============================================================

let current = null; // hozir ijro etilayotgan <audio>
const registry = new Map(); // xabar ID -> { play, pause, toggle }

/** Hamma ovozlarni to'xtatadi (yangi suhbat ochilganda va h.k.). */
export function pauseAllAudio() {
  try {
    current?.pause();
  } catch {}
}

/** Xabar ostidagi pleer (bo'lsa) — tashqaridan ijro/pauza qilish uchun. */
export function getAudioPlayer(id) {
  return (id && registry.get(id)) || null;
}

/** base64 MP3 yoki havola -> <audio> manbasi. */
export function audioSrc(value, mimeType = 'audio/mpeg') {
  if (!value) return '';
  if (/^(https?:|blob:|data:)/.test(value)) return value;
  return `data:${mimeType};base64,${value}`;
}

function fmt(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Har bir audio uchun o'ziga xos (lekin barqaror) to'lqin shakli.
function barHeights(seed, n) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const r = ((h >>> 0) % 1000) / 1000;
    const envelope = 0.55 + 0.45 * Math.sin(((i + 0.5) / n) * Math.PI);
    out.push(Math.max(0.16, Math.min(1, (0.32 + r * 0.68) * envelope)));
  }
  return out;
}

const BARS = 42;

export default function AudioPlayer({
  id,
  src = '',
  filename = 'toshkentgpt-ovoz.mp3',
  label = '',
  state = 'ready',
  error = '',
  onRetry,
  autoPlay = false,
  onPlayingChange,
  flush = false,
  className = '',
}) {
  const audioRef = useRef(null);
  const trackRef = useRef(null);
  const draggingRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState(false);

  const loading = state === 'loading';
  const failed = state === 'error' || (state === 'ready' && mediaError);
  const ready = state === 'ready' && Boolean(src) && !mediaError;
  const seed = useMemo(() => String(id || '') + (src ? `${src.length}:${src.slice(-40)}` : ''), [id, src]);
  const heights = useMemo(() => barHeights(seed || 'tg', BARS), [seed]);
  const progress = duration > 0 ? Math.min(1, time / duration) : 0;

  const play = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (current && current !== a) {
      try {
        current.pause();
      } catch {}
    }
    current = a;
    const p = a.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }, []);
  const pause = useCallback(() => audioRef.current?.pause(), []);
  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) play();
    else a.pause();
  }, [play]);

  useEffect(() => {
    if (!id || !ready) return undefined;
    const api = { play, pause, toggle };
    registry.set(id, api);
    return () => {
      if (registry.get(id) === api) registry.delete(id);
    };
  }, [id, ready, play, pause, toggle]);

  useEffect(() => {
    if (autoPlay && ready) play();
  }, [autoPlay, ready, play]);

  // Pleer yo'qolsa (yoki audio xato bersa) — ovoz to'xtaydi.
  useEffect(() => {
    if (!ready) return undefined;
    const a = audioRef.current;
    return () => {
      if (!a) return;
      try {
        a.pause();
      } catch {}
      if (current === a) current = null;
    };
  }, [ready]);

  function seekTo(clientX) {
    const a = audioRef.current;
    const el = trackRef.current;
    if (!a || !el || !(duration > 0)) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    a.currentTime = ratio * duration;
    setTime(a.currentTime);
  }

  function onPointerDown(e) {
    if (!ready) return;
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    seekTo(e.clientX);
  }
  function onPointerMove(e) {
    if (draggingRef.current) seekTo(e.clientX);
  }
  function onPointerUp(e) {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {}
  }
  function onKeyDown(e) {
    const a = audioRef.current;
    if (!a || !(duration > 0)) return;
    let next = null;
    if (e.key === 'ArrowRight') next = Math.min(duration, a.currentTime + 5);
    else if (e.key === 'ArrowLeft') next = Math.max(0, a.currentTime - 5);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = Math.max(0, duration - 0.05);
    else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggle();
      return;
    }
    if (next === null) return;
    e.preventDefault();
    a.currentTime = next;
    setTime(next);
  }

  const on = Math.round(progress * BARS);

  return (
    <div
      className={`tg-audio tg-fade-in ${flush ? '' : 'mt-2.5 max-w-md'} flex w-full flex-col gap-1.5 rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-2.5 py-2 ${className}`}
      data-state={loading ? 'loading' : failed ? 'error' : 'ready'}
      data-testid="audio-player"
      aria-busy={loading ? 'true' : undefined}
    >
      <div className="flex items-center gap-2.5">
        {loading ? (
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[var(--tg-hover-strong)] text-[var(--tg-gold)]">
            <Loader2 size={18} className="animate-spin" />
          </span>
        ) : failed ? (
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[rgba(248,113,113,0.12)] text-[#F87171]">
            <TriangleAlert size={17} />
          </span>
        ) : (
          <button
            type="button"
            onClick={toggle}
            disabled={!ready}
            aria-label={playing ? 'Pauza' : 'Tinglash'}
            className="tg-sendbtn flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-[#0b0b0c] transition active:scale-95 disabled:opacity-50"
            data-testid="audio-toggle"
          >
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="translate-x-[1px]" />}
          </button>
        )}

        <div className="min-w-0 flex-1">
          <div
            ref={trackRef}
            role={ready ? 'slider' : undefined}
            tabIndex={ready ? 0 : -1}
            aria-label="Audio holati"
            aria-valuemin={ready ? 0 : undefined}
            aria-valuemax={ready ? Math.round(duration) : undefined}
            aria-valuenow={ready ? Math.round(time) : undefined}
            aria-valuetext={ready ? `${fmt(time)} / ${fmt(duration)}` : undefined}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            className={`tg-audio-bars ${ready ? 'cursor-pointer' : ''} touch-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--tg-gold)]/50`}
            data-loading={loading ? '1' : undefined}
            data-testid="audio-progress"
          >
            {heights.map((h, i) => (
              <span key={i} data-on={!loading && !failed && i < on ? '1' : undefined} style={{ height: `${Math.round(h * 100)}%`, animationDelay: loading ? `${(i % 12) * 70}ms` : undefined }} />
            ))}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--tg-text-3)]">
            {loading ? (
              <span className="tg-shimmer-text">Ovoz tayyorlanyapti…</span>
            ) : failed ? (
              <span className="truncate text-[#F87171]" title={error || ''}>
                {error || 'Audioni ochib boʻlmadi'}
              </span>
            ) : (
              <span data-testid="audio-time">
                {fmt(time)} / {fmt(duration)}
              </span>
            )}
            {label && !loading && !failed && <span className="truncate text-right text-[var(--tg-text-4)]">{label}</span>}
          </div>
        </div>

        {failed && onRetry ? (
          <button type="button" onClick={onRetry} className="tg-btn h-9 flex-shrink-0 border border-[var(--tg-border)] px-2.5 text-[12px]" data-testid="audio-retry">
            <RefreshCw size={13} /> Qayta urinish
          </button>
        ) : (
          ready && (
            <a
              href={src}
              download={filename}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="MP3 yuklab olish"
              title="MP3 yuklab olish"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[var(--tg-text-3)] transition hover:bg-[var(--tg-hover)] hover:text-[var(--tg-gold)]"
              data-testid="audio-download"
            >
              <Download size={16} />
            </a>
          )
        )}
      </div>

      {state === 'ready' && src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          className="hidden"
          onPlay={() => {
            setPlaying(true);
            onPlayingChange?.(id, true);
          }}
          onPause={() => {
            setPlaying(false);
            onPlayingChange?.(id, false);
          }}
          onEnded={(e) => {
            setPlaying(false);
            onPlayingChange?.(id, false);
            try {
              e.currentTarget.currentTime = 0;
            } catch {}
            setTime(0);
          }}
          onTimeUpdate={(e) => {
            if (!draggingRef.current) setTime(e.currentTarget.currentTime || 0);
          }}
          onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onError={() => setMediaError(true)}
        />
      )}
    </div>
  );
}
