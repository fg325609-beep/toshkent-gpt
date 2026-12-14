'use client';
 
import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Upload, X, Film, Download, Music, ImagePlus } from 'lucide-react';
import { PageShell, PageHero, Card, Button, Field } from '@/components/ui/kit';
import { NeonFrame } from '@/components/fx/effects';
import { showToast } from '@/lib/toast';
 
// ============================================================
// "Rasmlardan video" — yuklangan rasmlardan slayd-shou video yasaydi.
//
// MUHIM: bu yerda AI ham, server ham, API kalit ham ISHLATILMAYDI.
// Hammasi foydalanuvchining O'Z BRAUZERIDA bajariladi:
//   Canvas'ga rasm chiziladi (sekin yaqinlashish + eritib o'tish effekti bilan)
//   -> canvas.captureStream() jonli video oqimini beradi
//   -> MediaRecorder o'sha oqimni .webm faylga yozadi
// Shu sabab: xarajat nol, kutish yo'q, maxfiylik to'liq (rasm hech qayerga
// yuborilmaydi).
// ============================================================
 
const W = 1080;
const H = 1080;
const FPS = 30;
 
export default function VideoPage() {
  const { status } = useSession();
  const router = useRouter();
 
  const [images, setImages] = useState([]); // { id, url, img }
  const [seconds, setSeconds] = useState(2.5);
  const [audioFile, setAudioFile] = useState(null);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultUrl, setResultUrl] = useState(null);
 
  const canvasRef = useRef(null);
  const cancelRef = useRef(false);
 
  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);
 
  // Brauzer yopilganda/sahifa almashganda yaratilgan vaqtinchalik URL'larni tozalaymiz.
  useEffect(() => {
    return () => {
      images.forEach((it) => URL.revokeObjectURL(it.url));
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
 
  async function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
 
    const loaded = [];
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = url;
      }).catch(() => null);
      if (img) loaded.push({ id: `${Date.now()}-${loaded.length}`, url, img });
    }
 
    if (!loaded.length) {
      showToast('Rasm yuklab boʻlmadi.', 'error');
      return;
    }
    setImages((prev) => [...prev, ...loaded]);
  }
 
  function removeImage(id) {
    setImages((prev) => {
      const item = prev.find((p) => p.id === id);
      if (item) URL.revokeObjectURL(item.url);
      return prev.filter((p) => p.id !== id);
    });
  }
 
  // Rasmni kadr ichiga "to'ldirib" (cover) chizadi — cho'zilib ketmasligi uchun.
  function drawCover(ctx, img, scale) {
    const base = Math.max(W / img.width, H / img.height);
    const s = base * scale;
    const w = img.width * s;
    const h = img.height * s;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }
 
  async function render() {
    if (images.length === 0) {
      showToast('Avval kamida bitta rasm yuklang.', 'error');
      return;
    }
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }
 
    setRendering(true);
    setProgress(0);
    cancelRef.current = false;
 
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(FPS);
 
    // Musiqa qo'shilgan bo'lsa, uni ham yozuvga qo'shamiz (WebAudio orqali).
    let audioEl = null;
    let audioCtx = null;
    if (audioFile) {
      try {
        audioEl = new Audio(URL.createObjectURL(audioFile));
        audioEl.loop = true;
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const src = audioCtx.createMediaElementSource(audioEl);
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(dest);
        dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        await audioEl.play().catch(() => {});
      } catch {
        // Musiqa qo'shilmasa ham video baribir yaratilaveradi.
      }
    }
 
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    const chunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
 
    const done = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });
 
    recorder.start();
 
    const perImageFrames = Math.round(seconds * FPS);
    const fadeFrames = Math.min(Math.round(0.4 * FPS), Math.floor(perImageFrames / 2));
    const totalFrames = perImageFrames * images.length;
    let frame = 0;
 
    // Kadrlarni real vaqt oqimida chizamiz — MediaRecorder canvas'ni jonli
    // kuzatib turgani uchun, kadrlar orasida haqiqiy pauza bo'lishi shart.
    for (let i = 0; i < images.length && !cancelRef.current; i++) {
      const cur = images[i].img;
      const next = images[i + 1]?.img || null;
 
      for (let f = 0; f < perImageFrames && !cancelRef.current; f++) {
        const t = f / perImageFrames;
        ctx.fillStyle = '#0D0F14';
        ctx.fillRect(0, 0, W, H);
 
        // Ken Burns: sekin yaqinlashish (1.0 -> 1.08)
        ctx.globalAlpha = 1;
        drawCover(ctx, cur, 1 + 0.08 * t);
 
        // Oxirgi kadrlarda keyingi rasmni ustiga sekin "eritib" chiqaramiz.
        if (next && f >= perImageFrames - fadeFrames) {
          const k = (f - (perImageFrames - fadeFrames)) / fadeFrames;
          ctx.globalAlpha = k;
          drawCover(ctx, next, 1);
          ctx.globalAlpha = 1;
        }
 
        frame++;
        setProgress(Math.round((frame / totalFrames) * 100));
        await new Promise((r) => setTimeout(r, 1000 / FPS));
      }
    }
 
    recorder.stop();
    const blob = await done;
 
    if (audioEl) {
      audioEl.pause();
      audioCtx?.close().catch(() => {});
    }
 
    setRendering(false);
    setProgress(100);
 
    if (cancelRef.current) {
      showToast('Bekor qilindi.', 'info');
      return;
    }
    setResultUrl(URL.createObjectURL(blob));
    showToast('Video tayyor! 🎬', 'success');
  }
 
  function downloadResult() {
    if (!resultUrl) return;
    const a = document.createElement('a');
    a.href = resultUrl;
    a.download = 'toshkentgpt-video.webm';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
 
  if (status !== 'authenticated') return null;
 
  const totalDuration = (images.length * seconds).toFixed(1);
 
  return (
    <PageShell title="Rasmlardan video" subtitle="Musiqa va silliq oʻtishlar bilan" back="/sozlamalar" width="sm" stars>
      <PageHero
        icon={Film} icon3d="video"
        tone="violet"
        title="Rasmlaringizni videoga aylantiring"
        text="Rasmlarni yuklang — ular musiqa va silliq oʻtish effektlari bilan tayyor videoga aylanadi. Hammasi shu qurilmada bajariladi, rasmlar hech qayerga yuborilmaydi."
      />

      <Card className="space-y-5 p-5">
        <label className="relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--tg-glass)] px-4 py-9 text-center transition hover:bg-[color-mix(in_srgb,var(--tg-neon)_6%,var(--tg-glass))]">
          <NeonFrame radius={20} />
          <span className="tg-upload-bob flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--tg-neon)_14%,transparent)] text-[var(--tg-neon)] shadow-[0_0_24px_-6px_var(--tg-neon)]">
            <ImagePlus size={22} />
          </span>
          <span className="text-[14px] font-medium">Rasmlarni tanlang</span>
          <span className="text-[12px] text-[var(--tg-text-3)]">Bir nechtasini birdan tanlash mumkin</span>
          <input type="file" accept="image/*" multiple onChange={handleFiles} className="hidden" />
        </label>

        {images.length > 0 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {images.map((it, i) => (
              <div key={it.id} className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--tg-border)]">
                <img src={it.url} alt="" className="h-full w-full object-cover" />
                <span className="absolute left-1 top-1 rounded-md bg-black/60 px-1.5 text-[10px] font-semibold text-white">{i + 1}</span>
                <button
                  onClick={() => removeImage(it.id)}
                  aria-label="Olib tashlash"
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-black/60 text-white transition hover:bg-red-500"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <Field label={`Har bir rasm: ${seconds} s · jami ~${totalDuration} s`}>
          <input
            type="range"
            min="1"
            max="5"
            step="0.5"
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
            className="w-full accent-[#E4A93B]"
          />
        </Field>

        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-3 transition hover:border-[var(--tg-border-strong)]">
          <span className="tg-chip tg-chip-rose h-9 w-9">
            <Music size={17} />
          </span>
          <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--tg-text-2)]">{audioFile ? audioFile.name : 'Musiqa qoʻshish (ixtiyoriy)'}</span>
          <Upload size={15} className="text-[var(--tg-text-4)]" />
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) setAudioFile(f);
            }}
            className="hidden"
          />
        </label>

        {rendering ? (
          <div className="space-y-3">
            <div className="tg-progress">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className="text-center text-[12.5px] text-[var(--tg-text-3)]">Yaratilmoqda… {progress}% — sahifani yopmang</p>
            <Button
              variant="danger"
              full
              onClick={() => {
                cancelRef.current = true;
              }}
            >
              Bekor qilish
            </Button>
          </div>
        ) : (
          <Button icon={Film} onClick={render} disabled={images.length === 0} full size="lg">
            Video yasash
          </Button>
        )}
      </Card>

      {resultUrl && !rendering && (
        <Card accent className="space-y-3 p-4">
          <video src={resultUrl} controls className="w-full rounded-xl" />
          <Button variant="secondary" icon={Download} onClick={downloadResult} full>
            Yuklab olish
          </Button>
        </Card>
      )}

      <canvas ref={canvasRef} width={W} height={H} className="hidden" />
    </PageShell>
  );
}
