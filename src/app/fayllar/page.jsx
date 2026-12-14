'use client';
 
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { FileText, Download, Inbox, FolderOpen, Image as ImageIcon, AudioLines } from 'lucide-react';
import { PageShell, PageHero, Segmented, EmptyState, InlineLoader, Card } from '@/components/ui/kit';
import { storageKey, loadJSON } from '@/lib/storage';
 
// ============================================================
// "Fayllar tarixi" — barcha suhbatlar (localStorage'dagi barcha
// sessiyalar) bo'ylab yurib, yuklangan va bot yaratgan rasm/fayllarni
// bitta ro'yxatga yig'adi. Ma'lumotlar serverda emas, shu qurilmaning
// localStorage'ida saqlanadi — shuning uchun bu sahifa ham to'g'ridan-to'g'ri
// shu yerdan o'qiydi (aynan chat sahifasi qanday saqlasa, shundan).
// ============================================================
export default function FayllarPage() {
  const { status, data: authData } = useSession();
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
 
  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);
 
  useEffect(() => {
    if (status !== 'authenticated') return;
    const userEmail = authData?.user?.email;
    const SESSIONS_KEY = storageKey('toshkentgpt.sessions.v1', userEmail);
    const sessions = loadJSON(SESSIONS_KEY, []);
 
    const collected = [];
    for (const s of sessions) {
      for (const msg of s.messages || []) {
        // v2.3: foydalanuvchi biriktirmalari (bir nechta) — rasm va video
        // ko'rinishi bo'lsa shu yerda ham chiqadi.
        for (const att of msg.attachments || []) {
          if (att.previewUrl && (att.category === 'image' || att.category === 'video')) {
            collected.push({
              id: `${msg.id}-${att.id}`,
              kind: att.category === 'video' ? 'file' : 'image',
              source: 'Yuklangan',
              name: att.name || 'fayl',
              dataUrl: att.previewUrl,
              sessionTitle: s.title,
              time: msg.time,
            });
          }
        }
        if (msg.image?.dataUrl) {
          collected.push({
            id: msg.id,
            kind: 'image',
            source: msg.role === 'user' ? 'Yuklangan' : 'Bot yaratgan',
            name: msg.image.name || 'rasm.png',
            dataUrl: msg.image.dataUrl,
            sessionTitle: s.title,
            time: msg.time,
          });
        }
        // v2.5.0: "ovozga aylantir" natijalari (MP3).
        if (msg.audio?.url || msg.audio?.base64) {
          collected.push({
            id: `${msg.id}-audio`,
            kind: 'audio',
            source: 'Bot yaratgan',
            name: msg.audio.filename || 'ovoz.mp3',
            dataUrl: msg.audio.url || `data:${msg.audio.mimeType || 'audio/mpeg'};base64,${msg.audio.base64}`,
            sessionTitle: s.title,
            time: msg.time,
          });
        }
        if (msg.file?.base64) {
          collected.push({
            id: msg.id,
            kind: 'file',
            source: 'Bot yaratgan',
            name: msg.file.filename || 'fayl',
            dataUrl: `data:${msg.file.mimeType};base64,${msg.file.base64}`,
            sessionTitle: s.title,
            time: msg.time,
          });
        }
      }
    }
 
    collected.sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
    setItems(collected);
    setLoaded(true);
  }, [status, authData]);
 
  function download(item) {
    const a = document.createElement('a');
    a.href = item.dataUrl;
    a.download = item.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
 
  const [filter, setFilter] = useState('all');

  if (status !== 'authenticated') return null;

  const visible = filter === 'all' ? items : items.filter((x) => x.kind === filter);
  const counts = {
    image: items.filter((x) => x.kind === 'image').length,
    file: items.filter((x) => x.kind === 'file').length,
    audio: items.filter((x) => x.kind === 'audio').length,
  };

  return (
    <PageShell title="Fayllar tarixi" subtitle="Yuklangan va AI yaratgan fayllar" back="/sozlamalar" width="lg">
      <PageHero icon={FolderOpen} icon3d="fayllar" tone="orange" title="Barcha fayllaringiz bir joyda" text="Suhbatlarda yuklagan rasmlaringiz va ToshkentGPT yaratgan rasm, prezentatsiya va ovozlar." />

      {!loaded && <InlineLoader />}

      {loaded && items.length === 0 && (
        <EmptyState icon={Inbox} icon3d="fayllar" title="Hozircha fayl yoʻq" text="Yuklagan yoki bot yaratgan rasm, prezentatsiya va ovozlar shu yerda koʻrinadi." />
      )}

      {loaded && items.length > 0 && (
        <>
          <Segmented
            ariaLabel="Fayl turi"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `Hammasi (${items.length})` },
              { value: 'image', label: `Rasmlar (${counts.image})` },
              { value: 'file', label: `Fayllar (${counts.file})` },
              { value: 'audio', label: `Ovozlar (${counts.audio})` },
            ]}
          />

          {visible.length === 0 ? (
            <EmptyState icon={Inbox} title="Bu turdagi fayl yoʻq" />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((item, i) => (
                <Card key={item.id} interactive className="group flex flex-col overflow-hidden" reveal="zoom-in" revealDelay={(i % 4) * 70}>
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--tg-hover)]">
                    {item.kind === 'image' ? (
                      <img src={item.dataUrl} alt={item.name} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <span className={`tg-chip ${item.kind === 'audio' ? 'tg-chip-rose' : 'tg-chip-sky'} h-14 w-14 rounded-2xl`}>
                          {item.kind === 'audio' ? <AudioLines size={24} /> : <FileText size={24} />}
                        </span>
                      </div>
                    )}
                    <button
                      onClick={() => download(item)}
                      aria-label={`${item.name} — yuklab olish`}
                      className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-xl bg-black/55 text-white opacity-100 backdrop-blur transition hover:bg-black/70 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Download size={15} />
                    </button>
                  </div>
                  <div className="min-w-0 p-3">
                    <p className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                      {item.kind === 'image' && <ImageIcon size={12} className="flex-shrink-0 text-[var(--tg-text-4)]" />}
                      <span className="truncate">{item.name}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--tg-text-4)]">
                      {item.source} · {item.time ? new Date(item.time).toLocaleDateString('uz-UZ') : ''}
                    </p>
                    {item.kind === 'audio' && <audio controls preload="none" src={item.dataUrl} className="mt-2 h-8 w-full" />}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </PageShell>
  );
}
