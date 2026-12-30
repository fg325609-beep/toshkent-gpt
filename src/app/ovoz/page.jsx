'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  AudioLines,
  WandSparkles,
  Play,
  Pause,
  Download,
  Loader2,
  Mic,
  ShieldCheck,
  Trash2,
  RotateCcw,
  TriangleAlert,
  BadgeCheck,
  Sparkles,
} from 'lucide-react';
import { PageShell, PageHero, PageLoader, Section, Segmented, Callout, Badge, Button } from '@/components/ui/kit';
import Waveform from '@/components/fx/Waveform';
import { Sparkles as SparkleField } from '@/components/fx/effects';
import { PaymentOptions } from '@/components/billing';
import VoiceRecorder from '@/components/VoiceRecorder';
import AudioPlayer from '@/components/AudioPlayer';
import { showToast } from '@/lib/toast';

// ============================================================
// "Ovoz studiyasi" (v2.6.0)
//  * Matn -> MP3: ayol yoki erkak ovozi (bir nechta tanlov, namunasi bilan),
//    ma'nosiga qarab hissiyot bilan o'qish.
//  * Mening ovozim (klon): pullik paket (standart: 50 000 so'm = 10 ta ovoz),
//    to'lov — karta + chek; ovoz 1 daqiqada yoziladi (namuna + rozilik).
// ============================================================
const MAX_CHARS = 3000;
const PLACEHOLDER = "Masalan: Assalomu alaykum, aziz doʻstlar! Bugun sizga ajoyib yangilik bor — doʻkonimiz yangi filial ochdi!";

function b64ToUrl(b64, type = 'audio/mpeg') {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type }));
}

// v2.8.0: ovoz kartasi — shisha, 3D bo'lib "turib keladi", tanlanganda neon nur.
function VoiceOption({ voice, index = 0, selected, playing, loading, onSelect, onPlay }) {
  return (
    <div
      className={`tg-glass-card tg-in-3d relative flex min-h-[118px] flex-col transition ${
        selected
          ? 'border-[color-mix(in_srgb,var(--tg-gold-hi)_70%,transparent)] shadow-[0_0_0_1px_color-mix(in_srgb,var(--tg-gold-hi)_35%,transparent),0_16px_40px_-16px_rgba(246,200,96,0.55)]'
          : 'hover:border-[color-mix(in_srgb,var(--tg-neon)_45%,transparent)]'
      }`}
      style={{ '--d': `${200 + index * 90}ms` }}
    >
      <button type="button" onClick={onSelect} aria-pressed={selected} className="flex-1 rounded-[20px] px-3.5 pb-12 pt-3 text-left">
        <span className="flex items-center gap-1.5 text-[15.5px] font-bold tracking-tight">
          {voice.name || voice.id}
          {selected && <span className="h-1.5 w-1.5 rounded-full bg-[var(--tg-gold-hi)] shadow-[0_0_8px_var(--tg-gold-hi)]" />}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-[var(--tg-text-3)]">{voice.hint}</span>
      </button>
      <button
        type="button"
        onClick={onPlay}
        aria-label={`${voice.name || voice.id} ovozini tinglash`}
        className={`absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full transition ${
          playing
            ? 'bg-[var(--tg-neon)] text-[#04201d] shadow-[0_0_18px_-2px_var(--tg-neon)]'
            : 'border border-[var(--tg-glass-brd)] text-[var(--tg-text-2)] hover:border-[color-mix(in_srgb,var(--tg-neon)_55%,transparent)] hover:text-[var(--tg-neon)]'
        }`}
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : playing ? <Pause size={15} /> : <Play size={15} className="translate-x-[1px]" />}
      </button>
    </div>
  );
}

function CloneWizard({ st, onCreated, onCancel }) {
  const [sample, setSample] = useState(null);
  const [consent, setConsent] = useState(null);
  const [lang, setLang] = useState(st.consent?.[0]?.id || 'ru-RU');
  const [agree, setAgree] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const phrase = st.consent?.find((c) => c.id === lang) || st.consent?.[0];
  const ready = sample && consent && agree && !creating;

  async function create() {
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/voice-clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: sample.base64, consent: consent.base64, consentLang: lang }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Ovozni yaratib boʻlmadi — qayta urinib koʻring.');
      onCreated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-5 px-4 py-4" data-testid="clone-wizard">
      <div>
        <p className="mb-1 text-[14px] font-semibold">1. Ovozingizdan namuna — 10–30 soniya</p>
        <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
          Jim xonada, oddiy ovozingizda quyidagi matnni oʻqing (yoki oʻzingizning istalgan gapingiz). Faqat siz gapiring — musiqa va boshqa ovozlarsiz.
        </p>
        <blockquote className="mb-3 rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-3 text-[14px] leading-relaxed">{st.sampleScript}</blockquote>
        <VoiceRecorder minSeconds={10} maxSeconds={30} onChange={setSample} testId="rec-sample" />
      </div>

      <div>
        <p className="mb-1 text-[14px] font-semibold">2. Rozilik gapi</p>
        <p className="mb-3 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
          Google talabi: ovoz egasi oʻzi roziligini aytishi kerak. Oʻzbek tili hozircha roʻyxatda yoʻq — oʻzingizga qulay tilni tanlang va gapni aniq oʻqing. Ikkala yozuv bir xil joyda yozilsin.
        </p>
        <div className="mb-3">
          <Segmented ariaLabel="Rozilik tili" value={lang} onChange={setLang} options={(st.consent || []).map((c) => ({ value: c.id, label: c.label }))} />
        </div>
        <blockquote lang={lang} className="mb-3 rounded-2xl border border-[rgba(139,124,246,0.4)] bg-[rgba(139,124,246,0.07)] px-4 py-3 text-[15px] font-medium leading-relaxed">
          {phrase?.text}
        </blockquote>
        <VoiceRecorder minSeconds={2} maxSeconds={20} onChange={setConsent} testId="rec-consent" />
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-[var(--tg-text-2)]">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 flex-shrink-0 accent-[#E4A93B]" />
        <span>Bu — mening oʻz ovozim. Boshqa odamning ovozini uning roziligisiz klonlamayman va klon ovozdan aldash uchun foydalanmayman.</span>
      </label>

      {error && <p className="rounded-xl bg-[rgba(248,113,113,0.1)] px-3 py-2 text-[12.5px] text-[#F87171]">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <Button icon={Sparkles} loading={creating} disabled={!ready} onClick={create}>
          {creating ? 'Ovozingiz oʻrganilmoqda… (30–60 s)' : 'Ovozimni yaratish'}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} disabled={creating}>
            Bekor qilish
          </Button>
        )}
      </div>
    </div>
  );
}

export default function OvozPage() {
  const { status } = useSession();
  const router = useRouter();
  const [st, setSt] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState('female'); // female | male | clone
  const [picked, setPicked] = useState({ female: 'Kore', male: 'Charon' });
  const [expressive, setExpressive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [result, setResult] = useState(null); // { url, label, note }
  const [genError, setGenError] = useState(''); // v3.1.0: pleerda xato + «Qayta urinish»
  const [buyOpen, setBuyOpen] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [preview, setPreview] = useState(null); // klon namunasi URL
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sample, setSample] = useState({ playing: null, loading: null });
  const audioRef = useRef(null);
  const sampleUrls = useRef({});
  const resultUrl = useRef('');
  const cloneRef = useRef(null);

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/');
  }, [status, router]);

  async function load() {
    try {
      const r = await fetch('/api/voice-studio', { cache: 'no-store' });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data) throw new Error(data?.error || 'Yuklab boʻlmadi');
      setSt(data);
      return data;
    } catch (err) {
      setLoadError(err.message);
      return null;
    }
  }

  useEffect(() => {
    if (status !== 'authenticated') return;
    load().then((data) => {
      if (!data) return;
      setPicked({ female: data.pref.female, male: data.pref.male });
      setMode(data.pref.gender === 'male' ? 'male' : 'female');
      try {
        if (window.location.hash === '#klon') setTimeout(() => cloneRef.current?.scrollIntoView({ behavior: 'smooth' }), 200);
      } catch {}
    });
  }, [status]);

  useEffect(() => {
    const urls = sampleUrls.current;
    const res = resultUrl;
    const audio = audioRef;
    return () => {
      Object.values(urls).forEach((u) => URL.revokeObjectURL(u));
      if (res.current) URL.revokeObjectURL(res.current);
      audio.current?.pause();
    };
  }, []);

  function savePref(gender, voice) {
    fetch('/api/voice-studio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender, voice }),
    }).catch(() => {});
  }

  function chooseMode(m) {
    setMode(m);
    setResult(null);
    if (m === 'female' || m === 'male') savePref(m, picked[m]);
  }

  function chooseVoice(gender, id) {
    setPicked((p) => ({ ...p, [gender]: id }));
    savePref(gender, id);
  }

  async function playSample(id) {
    if (sample.playing === id) {
      audioRef.current?.pause();
      setSample({ playing: null, loading: null });
      return;
    }
    audioRef.current?.pause();
    try {
      let url = sampleUrls.current[id];
      if (!url) {
        setSample({ playing: null, loading: id });
        const r = await fetch(`/api/voice-sample?voice=${encodeURIComponent(id)}`);
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'Namunani olib boʻlmadi');
        url = URL.createObjectURL(await r.blob());
        sampleUrls.current[id] = url;
      }
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => setSample({ playing: null, loading: null });
      setSample({ playing: id, loading: null });
      await a.play();
    } catch (err) {
      setSample({ playing: null, loading: null });
      showToast(err.message || 'Namunani ijro etib boʻlmadi', 'error');
    }
  }

  async function generate() {
    const body = text.trim();
    if (!body) {
      showToast('Avval matn yozing.', 'error');
      return;
    }
    setBusy(true);
    setResult(null);
    setGenError('');
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: body, voice: mode === 'clone' ? 'clone' : picked[mode], expressive }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !(data?.audio || data?.url)) throw new Error(data?.error || 'Ovoz yaratib boʻlmadi.');
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
      resultUrl.current = data.audio ? b64ToUrl(data.audio) : '';
      setResult({ url: resultUrl.current || data.url, label: data.label, note: data.note || '' });
      if (typeof data.credits === 'number') setSt((s) => ({ ...s, credits: data.credits }));
      if (st?.engine === 'elevenlabs' && st?.quota && mode !== 'clone') {
        setSt((s) => (s?.quota ? { ...s, quota: { ...s.quota, used: Math.min(s.quota.limit, s.quota.used + (data.engine === 'elevenlabs' ? 1 : 0)) } } : s));
      }
    } catch (err) {
      setGenError(err.message || 'Ovoz yaratib boʻlmadi.');
    } finally {
      setBusy(false);
    }
  }

  async function removeClone() {
    setDeleting(true);
    try {
      const r = await fetch('/api/voice-clone', { method: 'DELETE' });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'Oʻchirib boʻlmadi');
      setSt((s) => ({ ...s, clone: null }));
      if (mode === 'clone') setMode('female');
      setPreview(null);
      showToast('Klon ovoz oʻchirildi.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  function onCreated(data) {
    setSt((s) => ({ ...s, clone: data.clone }));
    setWizard(false);
    setMode('clone');
    if (data.preview) setPreview(b64ToUrl(data.preview));
    showToast('Ovozingiz tayyor! 🎉', 'success');
  }

  if (status !== 'authenticated' || (!st && !loadError)) return <PageLoader label="Ovoz studiyasi yuklanmoqda…" />;

  if (!st) {
    return (
      <PageShell title="Ovoz studiyasi" subtitle="Matnni jonli ovozga aylantirish" back="/" width="md">
        <Callout icon={TriangleAlert} tone="red" title="Yuklab boʻlmadi">
          {loadError} — sahifani yangilang.
        </Callout>
      </PageShell>
    );
  }

  const hasClone = Boolean(st.clone && !st.clone.stale);
  const cloneOff = !st.cloneEnabled;
  const voicesOf = (g) => st.voices?.[g] || [];

  return (
    <PageShell title="Ovoz studiyasi" subtitle="Matnni jonli ovozga aylantirish" back="/" width="md">
      <PageHero
        icon={AudioLines} icon3d="ovoz"
        tone="violet"
        title="Matn — jonli ovozda"
        text="Ayol yoki erkak ovozida, maʼnosiga qarab hissiyot bilan oʻqib beradi: quvonch, hayrat, gʻam, hazil. Oʻz ovozingizni klonlab, istalgan matnni oʻz ovozingizda eshitishingiz ham mumkin."
      />

      <Section title="Matn" plain>
        <div className="tg-panel p-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
            rows={6}
            maxLength={MAX_CHARS}
            placeholder={PLACEHOLDER}
            className="tg-input min-h-[150px] w-full resize-y text-[15px] leading-relaxed"
            data-testid="tts-text"
          />
          <div className="mt-2 flex items-center justify-between gap-3 px-1">
            <button
              type="button"
              role="switch"
              aria-checked={expressive}
              onClick={() => setExpressive((v) => !v)}
              className="flex items-center gap-2 text-[12.5px] text-[var(--tg-text-2)]"
            >
              <span className="tg-toggle" data-on={expressive ? 'true' : 'false'} />
              Hissiyot bilan (maʼnosiga qarab)
            </button>
            <span className="text-[11.5px] tabular-nums text-[var(--tg-text-4)]">
              {text.length}/{MAX_CHARS}
            </span>
          </div>
        </div>
      </Section>

      <Section title="Ovoz" plain>
        <div className="space-y-3">
          <Segmented
            ariaLabel="Ovoz turi"
            value={mode}
            onChange={chooseMode}
            options={[
              { value: 'female', label: 'Ayol' },
              { value: 'male', label: 'Erkak' },
              { value: 'clone', label: 'Mening ovozim' },
            ]}
          />
          {mode === 'clone' ? (
            <div className="tg-panel flex items-center gap-3 p-4">
              <span className="tg-chip tg-chip-violet h-10 w-10 flex-shrink-0 rounded-xl">
                <Mic size={18} />
              </span>
              <div className="min-w-0 flex-1 text-[13px] leading-relaxed text-[var(--tg-text-2)]">
                {hasClone ? (
                  <>
                    Oʻz ovozingizda oʻqiladi — har bir audio 1 ta kredit. Qoldi: <b className="text-[var(--tg-text-1)]">{st.credits} ta</b>.
                  </>
                ) : (
                  <>Avval oʻz ovozingizni yarating — quyida, «Mening ovozim» boʻlimida.</>
                )}
              </div>
              {!hasClone && (
                <Button size="sm" variant="secondary" onClick={() => cloneRef.current?.scrollIntoView({ behavior: 'smooth' })}>
                  Yaratish
                </Button>
              )}
            </div>
          ) : (
            <>
            {st.engine === 'elevenlabs' && st.quota && (
              <p className="px-1 text-[12px] text-[var(--tg-text-3)]" data-testid="el-quota">
                Oʻzbekcha jonli ovozlar (ElevenLabs) · bugun{' '}
                <b className="tabular-nums text-[var(--tg-text-1)]">
                  {Math.min(st.quota.used, st.quota.limit)}/{st.quota.limit}
                </b>
                {st.quota.limit > 0 && st.quota.used >= st.quota.limit ? ' — limit tugadi, standart ovozda tayyorlanadi' : ''}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2.5 [perspective:1000px] sm:grid-cols-4">
              {voicesOf(mode).map((v, i) => (
                <VoiceOption
                  key={`${mode}-${v.id}`}
                  index={i}
                  voice={v}
                  selected={picked[mode] === v.id}
                  playing={sample.playing === v.id}
                  loading={sample.loading === v.id}
                  onSelect={() => chooseVoice(mode, v.id)}
                  onPlay={() => playSample(v.id)}
                />
              ))}
            </div>
            </>
          )}
        </div>
      </Section>

      <div className="space-y-3">
        {/* Nurli ovoz to'lqini — ovoz tayyorlanayotganda yoki eshitilayotganda "gapiradi" */}
        <Waveform active={busy || audioPlaying || Boolean(sample.playing)} height={112} className="-mt-2" />
        <div className="relative flex justify-center">
          <SparkleField count={16} seed={3} className="-inset-x-2 -inset-y-4" />
          <button
            type="button"
            disabled={busy || !text.trim() || (mode === 'clone' && (!hasClone || st.credits < 1))}
            onClick={generate}
            data-testid="tts-generate"
            className="tg-cta w-full max-w-md"
          >
            <span className="tg-cta-shine" />
            {busy ? <Loader2 size={18} className="relative animate-spin" /> : <WandSparkles size={18} className="relative" />}
            <span className="relative">{busy ? 'Ovoz tayyorlanmoqda…' : mode === 'clone' ? 'Oʻz ovozimda oʻqish · 1 kredit' : 'Ovozga aylantirish'}</span>
          </button>
        </div>
        {busy && (
          <div className="tg-panel space-y-1 p-4" data-testid="tts-loading">
            <AudioPlayer state="loading" flush />
          </div>
        )}
        {!busy && genError && (
          <div className="tg-panel space-y-1 p-4" data-testid="tts-error">
            <AudioPlayer state="error" error={genError} onRetry={generate} flush />
          </div>
        )}
        {result && (
          <div className="tg-panel tg-panel-accent space-y-3 p-4" data-testid="tts-result">
            <p className="flex items-center gap-2 text-[13.5px] font-semibold">
              <BadgeCheck size={16} className="text-[var(--tg-teal)]" /> Tayyor — {result.label}
            </p>
            {result.note && <p className="text-[12px] text-[var(--tg-text-3)]">{result.note}</p>}
            <AudioPlayer
              src={result.url}
              filename="toshkentgpt-ovoz.mp3"
              autoPlay
              flush
              onPlayingChange={(_, playing) => setAudioPlaying(playing)}
            />
            <a href={result.url} download="toshkentgpt-ovoz.mp3" target="_blank" rel="noopener noreferrer" className="tg-btn tg-btn-secondary h-10 w-full text-[13.5px]">
              <Download size={15} />
              <span className="relative">MP3 yuklab olish</span>
            </a>
          </div>
        )}
      </div>

      <div ref={cloneRef} id="klon" className="scroll-mt-20">
        <Section title="Mening ovozim" hint="Oʻz ovozingizni klonlang — istalgan matnni oʻz ovozingizda eshiting" plain>
          {cloneOff ? (
            <Callout icon={TriangleAlert} tone="gold" title="Vaqtincha oʻchirilgan">
              Ovoz klonlash hozir oʻchirilgan. Ayol va erkak ovozlari ishlayveradi.
            </Callout>
          ) : (
            <div className="space-y-3">
              {st.blocked && (
                <Callout icon={TriangleAlert} tone="gold" title="Ovoz klonlash vaqtincha toʻxtagan">
                  Texnik sozlash ketmoqda — admin xabardor. Kreditlaringiz joyida, birozdan keyin qayta urinib koʻring.
                </Callout>
              )}

              <div className="tg-panel p-4">
                <div className="flex items-start gap-3">
                  <span className="tg-chip tg-chip-violet h-11 w-11 flex-shrink-0 rounded-xl">
                    <Mic size={20} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                      {hasClone ? 'Ovozingiz tayyor' : 'Klon ovoz'}
                      {hasClone ? <Badge tone="teal">faol</Badge> : null}
                      <Badge tone={st.credits > 0 ? 'gold' : 'slate'}>{st.credits} ta ovoz qoldi</Badge>
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
                      {hasClone
                        ? `Yaratilgan: ${new Date(st.clone.createdAt).toLocaleDateString('uz-UZ')} · ${st.clone.uses || 0} marta ishlatildi. Har bir audio — 1 kredit.`
                        : st.clone?.stale
                          ? 'Server yangilangani uchun ovozingizni qayta yozib olish kerak (kredit ketmaydi).'
                          : `Paket: ${st.pack.credits} ta klon ovozli audio — ${Number(st.pack.price).toLocaleString('ru-RU')} soʻm. Pro va Ultra tariflariga kirmaydi.`}
                    </p>
                  </div>
                </div>

                {preview && (
                  <div className="mt-3 rounded-xl border border-[var(--tg-border)] p-3">
                    <p className="mb-2 text-[12.5px] font-medium text-[var(--tg-text-2)]">Namuna — oʻz ovozingizda:</p>
                    <audio controls autoPlay src={preview} className="h-10 w-full" />
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {!buyOpen && (
                    <Button size="sm" variant={st.credits > 0 ? 'secondary' : 'primary'} onClick={() => setBuyOpen(true)}>
                      {st.credits > 0 ? 'Yana paket olish' : `Paket olish — ${Number(st.pack.price).toLocaleString('ru-RU')} soʻm`}
                    </Button>
                  )}
                  {st.credits > 0 && !wizard && !st.blocked && (
                    <Button size="sm" icon={hasClone ? RotateCcw : Mic} variant={hasClone ? 'ghost' : 'primary'} onClick={() => setWizard(true)}>
                      {hasClone || st.clone?.stale ? 'Qayta yozib olish' : 'Ovozimni yaratish'}
                    </Button>
                  )}
                  {st.clone &&
                    (confirmDelete ? (
                      <span className="flex items-center gap-2 text-[12.5px]">
                        Rostdan oʻchirilsinmi?
                        <Button size="sm" variant="ghost" loading={deleting} onClick={removeClone}>
                          Ha, oʻchirish
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                          Yoʻq
                        </Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setConfirmDelete(true)}>
                        Ovozimni oʻchirish
                      </Button>
                    ))}
                </div>
              </div>

              {buyOpen && (
                <div className="tg-panel p-4">
                  <PaymentOptions
                    product="voice"
                    pack={st.pack}
                    onBack={() => setBuyOpen(false)}
                    onApproved={() => {
                      load();
                      showToast('Toʻlov tasdiqlandi — kreditlar qoʻshildi! 🎉', 'success');
                      // "Toʻlov tasdiqlandi" bir oz koʻrinib tursin, keyin panel yopiladi.
                      setTimeout(() => setBuyOpen(false), 4000);
                    }}
                  />
                </div>
              )}

              {wizard && (
                <div className="tg-panel">
                  <CloneWizard st={st} onCreated={onCreated} onCancel={() => setWizard(false)} />
                </div>
              )}

              <Callout icon={ShieldCheck} tone="teal" title="Ovozingiz xavfsiz">
                Yozuvlarning oʻzi saqlanmaydi — faqat ovoz modeli (Google, SynthID belgisi bilan). Istalgan vaqt «Ovozimni oʻchirish» bilan butunlay oʻchirasiz. Faqat oʻz ovozingizni
                klonlash mumkin: rozilik gapi va namuna bir odamniki boʻlmasa, Google rad etadi.
              </Callout>
            </div>
          )}
        </Section>
      </div>
    </PageShell>
  );
}
