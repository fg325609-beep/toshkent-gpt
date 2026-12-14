'use client';
 
import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Sparkles, Download, X, Wand2, ImagePlus, Crown } from 'lucide-react';
import { PageShell, PageHero, Card, Button, Field, Segmented, Badge } from '@/components/ui/kit';
import { NeonFrame } from '@/components/fx/effects';
import { fileToDataUrl } from '@/lib/files';
import { showToast } from '@/lib/toast';
 
// ============================================================
// "AI video" — bitta surat + tavsif berilsa, uni JONLANTIRADI.
//
// Ishlash tartibi (Vercel 60s cheklovi tufayli 2 bosqichli):
//   1) POST /api/video-ai   -> so'rov navbatga qo'yiladi, requestId qaytadi
//   2) har 5 soniyada GET /api/video-ai?requestId=... -> tayyor bo'lguncha
// ============================================================
export default function VideoAiPage() {
  const { status } = useSession();
  const router = useRouter();
 
  const [image, setImage] = useState(null); // { dataUrl, name }
  const [prompt, setPrompt] = useState('');
  const [duration, setDuration] = useState('5');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [videoUrl, setVideoUrl] = useState(null);
 
  const pollRef = useRef(null);
 
  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);
 
  // Sahifadan chiqilganda tekshiruv siklini to'xtatamiz.
  useEffect(() => () => clearInterval(pollRef.current), []);
 
  async function pickImage(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6_000_000) {
      showToast('Rasm juda katta (6 MB dan kichik boʻlsin).', 'error');
      return;
    }
    const dataUrl = await fileToDataUrl(file);
    setImage({ dataUrl, name: file.name });
    setVideoUrl(null);
  }
 
  async function generate() {
    if (!image) {
      showToast('Avval rasm yuklang.', 'error');
      return;
    }
    setBusy(true);
    setVideoUrl(null);
    setStage('Soʻrov yuborilmoqda...');
 
    try {
      const res = await fetch('/api/video-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: image.dataUrl, prompt, duration }),
      });
      const data = await res.json().catch(() => null);
 
      if (!res.ok) {
        if (data?.requiresUpgrade) {
          showToast(data.error, 'error', 6000);
          router.push('/tariflar');
          return;
        }
        throw new Error(data?.error || 'Xatolik yuz berdi.');
      }
 
      setStage('Video yaratilmoqda... (1-5 daqiqa)');
 
      // Tayyor bo'lguncha har 5 soniyada tekshiramiz.
      const query = `requestId=${encodeURIComponent(data.requestId)}&model=${encodeURIComponent(data.model)}`;
      pollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`/api/video-ai?${query}`);
          const s = await r.json().catch(() => null);
 
          if (s?.state === 'done') {
            clearInterval(pollRef.current);
            setVideoUrl(s.videoUrl);
            setBusy(false);
            setStage('');
            showToast('Video tayyor! 🎬', 'success');
          } else if (s?.state === 'error') {
            clearInterval(pollRef.current);
            setBusy(false);
            setStage('');
            showToast(s.message || 'Video yaratishda xatolik.', 'error');
          }
        } catch {
          // Vaqtinchalik tarmoq uzilishi — keyingi tekshiruvda davom etamiz.
        }
      }, 5000);
    } catch (err) {
      setBusy(false);
      setStage('');
      showToast(err.message, 'error');
    }
  }
 
  if (status !== 'authenticated') return null;
 
  return (
    <PageShell title="AI video" subtitle="Suratni jonlantirish" back="/sozlamalar" width="sm" stars>
      <PageHero icon={Wand2} icon3d="video-ai" tone="rose" title="Suratni jonlantiring" text="Suratni yuklang va qanday harakat boʻlishini yozing — AI uni qisqa videoga aylantiradi.">
        <div className="mt-2 flex items-center gap-2">
          <Badge tone="gold">
            <Crown size={11} /> Max va Pro Max
          </Badge>
        </div>
      </PageHero>

      <Card className="space-y-5 p-5">
        {image ? (
          <div className="relative overflow-hidden rounded-2xl border border-[var(--tg-border)] bg-black/20">
            <img src={image.dataUrl} alt="" className="max-h-80 w-full object-contain" />
            <button
              onClick={() => setImage(null)}
              aria-label="Suratni olib tashlash"
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white transition hover:bg-red-500"
            >
              <X size={15} />
            </button>
          </div>
        ) : (
          <label className="relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[20px] bg-[var(--tg-glass)] px-4 py-10 text-center transition hover:bg-[color-mix(in_srgb,var(--tg-neon)_6%,var(--tg-glass))]">
            <NeonFrame radius={20} />
            <span className="tg-upload-bob flex h-12 w-12 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--tg-neon)_14%,transparent)] text-[var(--tg-neon)] shadow-[0_0_24px_-6px_var(--tg-neon)]">
              <ImagePlus size={22} />
            </span>
            <span className="text-[14px] font-medium">Suratni tanlang</span>
            <span className="text-[12px] text-[var(--tg-text-3)]">6 MB gacha</span>
            <input type="file" accept="image/*" onChange={pickImage} className="hidden" />
          </label>
        )}

        <Field label="Qanday harakat boʻlsin?">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Masalan: kamera sekin yaqinlashadi, shamol sochlarini uchiradi"
            className="tg-input resize-none"
          />
        </Field>

        <Field label="Davomiyligi">
          <Segmented
            ariaLabel="Davomiyligi"
            value={duration}
            onChange={setDuration}
            options={[
              { value: '5', label: '5 soniya' },
              { value: '10', label: '10 soniya' },
            ]}
          />
        </Field>

        <Button icon={Sparkles} loading={busy} onClick={generate} disabled={!image} full size="lg">
          {busy ? 'Yaratilmoqda…' : 'Video yasash'}
        </Button>
        {busy && stage && <p className="text-center text-[12.5px] text-[var(--tg-text-3)]">{stage} — sahifani yopmang</p>}
      </Card>

      {videoUrl && !busy && (
        <Card accent className="space-y-3 p-4">
          <video src={videoUrl} controls className="w-full rounded-xl" />
          <a href={videoUrl} download="toshkentgpt-ai-video.mp4" className="tg-btn tg-btn-secondary h-11 w-full text-[14px]">
            <Download size={16} />
            <span>Yuklab olish</span>
          </a>
        </Card>
      )}
    </PageShell>
  );
}
