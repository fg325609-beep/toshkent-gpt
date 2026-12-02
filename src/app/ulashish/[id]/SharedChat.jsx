'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Share2, Sparkles, Link2 } from 'lucide-react';
import MarkdownMessage from '@/app/markdown-message';
import BrandMark from '@/components/BrandMark';
import { PageShell, Card, Button } from '@/components/ui/kit';

// Ulashilgan suhbatni o'qish uchun ko'rinish (faqat matn, amallarsiz).
export default function SharedChat({ data }) {
  const [copied, setCopied] = useState(false);
  const messages = (data.messages || []).filter((m) => m.id !== 'welcome');

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  function share() {
    if (navigator.share) navigator.share({ title: data.title, url: window.location.href }).catch(() => {});
    else copyLink();
  }

  const date = data.createdAt ? new Date(data.createdAt).toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long', year: 'numeric' }) : '';

  return (
    <PageShell
      title={data.title || 'Suhbat'}
      subtitle={`Ulashilgan suhbat${data.author ? ` · ${data.author}` : ''}${date ? ` · ${date}` : ''}`}
      back="/"
      width="md"
      actions={
        <button type="button" onClick={copyLink} className="tg-btn tg-btn-secondary h-9 px-3 text-[12.5px]" aria-label="Havolani nusxalash">
          {copied ? <Check size={14} className="text-[var(--tg-teal)]" /> : <Link2 size={14} />}
          <span className="hidden sm:inline">{copied ? 'Nusxalandi' : 'Havola'}</span>
        </button>
      }
    >
      <div className="space-y-7">
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end pl-10 sm:pl-16">
              <div className="max-w-full rounded-[20px] rounded-tr-md border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-2.5 text-[15px] leading-relaxed">
                {m.image?.url && <img src={m.image.url} alt="" className="mb-2 max-h-56 rounded-xl" />}
                <div className="whitespace-pre-wrap break-words">{m.content}</div>
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-3">
              <div className="mt-0.5 flex-shrink-0">
                <BrandMark size={32} variant="ring" />
              </div>
              <div className="tg-prose min-w-0 flex-1 text-[15px] leading-relaxed">
                {m.image?.url && <img src={m.image.url} alt="" className="mb-3 max-h-80 rounded-xl border border-[var(--tg-border)]" />}
                <MarkdownMessage content={m.content || ''} />
                {Array.isArray(m.sources) && m.sources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.sources.slice(0, 6).map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="max-w-[220px] truncate rounded-full border border-[var(--tg-border)] px-2.5 py-1 text-[11.5px] text-[var(--tg-text-3)] transition hover:border-[var(--tg-border-strong)] hover:text-[var(--tg-text-1)]"
                      >
                        {src.title || new URL(src.url).hostname}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>

      <Card accent className="flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
        <BrandMark size={52} variant="orbit" />
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold">
            <span className="tg-gradient-text">ToshkentGPT</span> bilan oʻzingiz ham suhbatlashing
          </p>
          <p className="mt-0.5 text-[13px] text-[var(--tg-text-3)]">Oʻzbek tilida, koʻcha uslubida — bepul.</p>
        </div>
        <div className="flex gap-2">
          <Button href="/" icon={Sparkles}>
            Boshlash
          </Button>
          <Button variant="secondary" icon={copied ? Check : Share2} onClick={share}>
            Ulashish
          </Button>
        </div>
      </Card>

      <p className="text-center text-[11.5px] text-[var(--tg-text-4)]">
        Bu suhbatni foydalanuvchi ulashgan. AI javoblari xato boʻlishi mumkin.
        <Link href="/foydalanish-shartlari" className="underline underline-offset-2">
          Shartlar
        </Link>
      </p>
    </PageShell>
  );
}
