'use client';

import { useEffect, useRef, useState } from 'react';
import { X, Clapperboard, Download, Music, Cpu, Square, Loader2, TriangleAlert, RotateCcw } from 'lucide-react';
import { buildSandboxDoc, makeToken, SANDBOX } from '@/lib/code-runtime';
import { renderVideo, canRenderVideo } from '@/lib/code-render';
import { CODE_ASPECTS, CODE_FPS } from '@/lib/code-studio';
import { Icon3D } from '@/components/fx/effects';

// ============================================================
// v2.9.0: Videoni FOYDALANUVCHI KOMPYUTERIDA render qilish oynasi.
// Kichik oynada sahna kadrma-kadr chiziladi (ko'rinib turadi), brauzer
// kodeki (videokarta) MP4 qiladi. Server ishtirok etmaydi, limit sarflanmaydi.
// ============================================================
function slug(s) {
  return (
    String(s || 'video')
      .toLowerCase()
      .replace(/[ʻʼ'`’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'video'
  );
}

function fmtSec(s) {
  if (!Number.isFinite(s)) return '…';
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  return `${Math.floor(s / 60)} daq ${Math.round(s % 60)} s`;
}

export default function RenderDialog({ html, aspect = '9:16', duration = 8, title = 'Video', device, onClose }) {
  const a = CODE_ASPECTS[aspect] || CODE_ASPECTS['9:16'];
  const frameRef = useRef(null);
  const abortRef = useRef(null);
  const [phase, setPhase] = useState('setup'); // setup | loading | rendering | done | error
  const [music, setMusic] = useState(null);
  const [prog, setProg] = useState({ frame: 0, total: Math.round(duration * CODE_FPS), fps: 0, eta: NaN });
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const supported = typeof window === 'undefined' ? true : canRenderVideo();
  const previewScale = Math.min(220 / a.height, 300 / a.width);

  // Oyna yopilsa — render to'xtaydi; eski video havolasi xotiradan bo'shatiladi.
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    const url = result?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [result]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && phase !== 'rendering' && phase !== 'loading') onClose?.();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onClose]);

  async function start() {
    setError('');
    setResult(null);
    setPhase('loading');
    const frame = frameRef.current;
    const token = makeToken();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      // 1) Sahnani "export" rejimida yuklaymiz va tayyor bo'lishini kutamiz.
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error('LOAD_TIMEOUT'));
        }, 30000);
        function onMsg(ev) {
          if (ev.source !== frame.contentWindow) return;
          const d = ev.data;
          if (!d || d.__tg !== token) return;
          if (d.type === 'ready') {
            cleanup();
            if (!d.hasCanvas) reject(new Error('NO_CANVAS'));
            else resolve();
          }
        }
        function cleanup() {
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          ctrl.signal.removeEventListener('abort', onAbort);
        }
        function onAbort() {
          cleanup();
          reject(new DOMException('Toʻxtatildi', 'AbortError'));
        }
        window.addEventListener('message', onMsg);
        ctrl.signal.addEventListener('abort', onAbort);
        frame.srcdoc = buildSandboxDoc(html, { mode: 'export', token, width: a.width, height: a.height, fps: CODE_FPS, duration, seed: 1337 });
      });
      // 2) Kadrma-kadr render + kodlash.
      setPhase('rendering');
      const out = await renderVideo({
        iframe: frame,
        token,
        width: a.width,
        height: a.height,
        fps: CODE_FPS,
        duration,
        audioFile: music,
        signal: ctrl.signal,
        onProgress: (p) => setProg(p),
      });
      const url = URL.createObjectURL(out.blob);
      setResult({ ...out, url, size: out.blob.size, name: `${slug(title)}-${a.width}x${a.height}.${out.ext}` });
      setPhase('done');
    } catch (err) {
      if (err?.name === 'AbortError') {
        setPhase('setup');
        return;
      }
      const m = String(err?.message || err);
      setError(
        m === 'UNSUPPORTED'
          ? 'Bu brauzer video yozishni qoʻllamaydi. Chrome, Edge yoki yangi Safari’da oching.'
          : m === 'LOAD_TIMEOUT' || m === 'FIRST_FRAME_TIMEOUT'
            ? 'Sahna ishga tushmadi (internet sekin yoki kodda xato). Koʻrish oynasida ishlayotganini tekshirib, qayta urinib koʻring.'
            : m === 'NO_CANVAS'
              ? 'Kodda kanvas topilmadi — bu loyiha videoga aylantirilmaydi (interaktiv rejim).'
              : `Render toʻxtadi: ${m.slice(0, 160)}`
      );
      setPhase('error');
    } finally {
      if (frame) frame.srcdoc = '';
    }
  }

  const pct = prog.total ? Math.round((prog.frame / prog.total) * 100) : 0;
  const busy = phase === 'loading' || phase === 'rendering';

  return (
    <div className="tg-fade-in fixed inset-0 z-[70] flex items-end justify-center bg-[var(--tg-overlay)] p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Videoga aylantirish">
      <div className="tg-glass-card tg-in-3d relative max-h-[94dvh] w-full max-w-[560px] overflow-y-auto rounded-b-none p-5 sm:rounded-[22px] sm:p-6">
        <button
          type="button"
          onClick={() => (busy ? abortRef.current?.abort() : onClose?.())}
          aria-label={busy ? 'Toʻxtatish' : 'Yopish'}
          className="tg-iconbtn absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl"
        >
          <X size={17} />
        </button>

        <div className="flex items-center gap-3 pr-10">
          <Icon3D name="video" size={46} glow="teal" />
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold leading-tight">Videoga aylantirish</h2>
            <p className="text-[12.5px] text-[var(--tg-text-3)]">
              {a.width}×{a.height} · {duration} s · {CODE_FPS} kadr/s — kompyuteringizda render qilinadi
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          {/* Render jarayonini ko'rsatuvchi kichik oyna (export iframe) */}
          <div
            className="tg-stage-frame relative mx-auto overflow-hidden rounded-xl bg-black"
            style={{ width: Math.round(a.width * previewScale), height: Math.round(a.height * previewScale) }}
          >
            {phase === 'done' && result ? (
              <video src={result.url} className="h-full w-full object-contain" autoPlay muted loop playsInline controls={false} />
            ) : (
              <iframe
                ref={frameRef}
                title="Render"
                sandbox={SANDBOX}
                className="absolute left-0 top-0 origin-top-left border-0"
                style={{ width: a.width, height: a.height, transform: `scale(${previewScale})` }}
              />
            )}
            {phase === 'setup' && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-[12px] text-white/80">
                <Clapperboard size={22} />
              </div>
            )}
          </div>

          <div className="min-w-0">
            {phase === 'setup' && (
              <>
                <p className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--tg-text-2)]">
                  <Cpu size={16} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" />
                  <span>
                    Har bir kadr {device?.gpu ? <b className="text-[var(--tg-text-1)]">{device.gpu}</b> : 'videokartangiz'} yordamida chiziladi va MP4 ga
                    yoziladi. Internet va limit sarflanmaydi.
                  </span>
                </p>
                <label className="tg-pill mt-3 inline-flex cursor-pointer items-center gap-2 px-3.5 py-2 text-[13px]">
                  <Music size={15} />
                  <span className="max-w-[220px] truncate">{music ? music.name : 'Musiqa qoʻshish (ixtiyoriy)'}</span>
                  <input type="file" accept="audio/*" className="sr-only" onChange={(e) => setMusic(e.target.files?.[0] || null)} />
                </label>
                {music && (
                  <button type="button" onClick={() => setMusic(null)} className="ml-2 text-[12px] text-[var(--tg-text-3)] underline underline-offset-4">
                    olib tashlash
                  </button>
                )}
                {!supported && (
                  <p className="mt-3 flex items-start gap-2 rounded-xl border border-[rgba(228,169,59,0.4)] bg-[rgba(228,169,59,0.08)] p-3 text-[12.5px] text-[var(--tg-text-2)]">
                    <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" />
                    Bu brauzer video yozishni qoʻllamaydi. Chrome, Edge yoki yangi Safari’da oching.
                  </p>
                )}
              </>
            )}

            {busy && (
              <div aria-live="polite">
                <p className="flex items-center gap-2 text-[14px] font-semibold">
                  <Loader2 size={16} className="animate-spin text-[var(--tg-neon)]" />
                  {phase === 'loading' ? 'Sahna yuklanyapti…' : `Render: ${pct}%`}
                </p>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--tg-hover)]">
                  <div className="tg-render-bar h-full rounded-full" style={{ width: `${phase === 'loading' ? 4 : Math.max(4, pct)}%` }} />
                </div>
                <p className="mt-2 text-[12.5px] tabular-nums text-[var(--tg-text-3)]">
                  {phase === 'rendering'
                    ? `Kadr ${prog.frame}/${prog.total} · ${prog.fps ? prog.fps.toFixed(1) : '…'} kadr/s · ~${fmtSec(prog.eta)} qoldi`
                    : 'Kompyuteringiz sahnani tayyorlayapti'}
                </p>
              </div>
            )}

            {phase === 'done' && result && (
              <div>
                <p className="text-[14px] font-semibold text-[var(--tg-neon)]">Tayyor! {result.withAudio ? 'Musiqa bilan, ' : ''}{(result.size / 1048576).toFixed(1)} MB</p>
                <p className="mt-1 text-[12.5px] text-[var(--tg-text-3)]">
                  {fmtSec(result.seconds)} da render qilindi · {result.codec === 'avc' ? 'H.264 MP4 — Instagram, Telegram, YouTube uchun' : 'WebM'}
                </p>
              </div>
            )}

            {phase === 'error' && (
              <p className="flex items-start gap-2 rounded-xl border border-[rgba(244,63,94,0.35)] bg-[rgba(244,63,94,0.08)] p-3 text-[12.5px] leading-relaxed text-[var(--tg-text-2)]">
                <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-rose-400" />
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {(phase === 'setup' || phase === 'error') && (
            <button type="button" onClick={start} disabled={!supported} className="tg-cta h-11 flex-1 px-5 text-[14px] disabled:opacity-50" data-testid="render-start">
              <span className="relative inline-flex items-center gap-2">
                {phase === 'error' ? <RotateCcw size={16} /> : <Clapperboard size={16} />}
                {phase === 'error' ? 'Qayta urinish' : 'Renderni boshlash'}
              </span>
            </button>
          )}
          {busy && (
            <button type="button" onClick={() => abortRef.current?.abort()} className="tg-btn h-11 flex-1 border border-[var(--tg-border)] px-5 text-[14px]">
              <Square size={14} /> Toʻxtatish
            </button>
          )}
          {phase === 'done' && result && (
            <>
              <a href={result.url} download={result.name} className="tg-cta inline-flex h-11 flex-1 items-center justify-center px-5 text-[14px]" data-testid="render-download">
                <span className="relative inline-flex items-center gap-2">
                  <Download size={16} /> Yuklab olish ({result.ext.toUpperCase()})
                </span>
              </a>
              <button type="button" onClick={() => setPhase('setup')} className="tg-btn h-11 border border-[var(--tg-border)] px-4 text-[13.5px]">
                <RotateCcw size={14} /> Qayta
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
