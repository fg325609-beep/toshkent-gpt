'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Clapperboard,
  Gamepad2,
  Play,
  CodeXml,
  RotateCcw,
  Maximize2,
  Download,
  Cpu,
  Sparkles,
  Square,
  Loader2,
  TriangleAlert,
  WandSparkles,
  History,
  Plus,
  Trash2,
  X,
  Lock,
  MessageCircle,
  Undo2,
  Check,
  Laptop,
} from 'lucide-react';
import BrandMark from '@/components/BrandMark';
import ModeSwitch from '@/components/ModeSwitch';
import Constellation from '@/components/fx/Constellation';
import TypeText from '@/components/fx/TypeText';
import { Icon3D } from '@/components/fx/effects';
import StagePreview from './StagePreview';
import CodeView from './CodeView';
import RenderDialog from './RenderDialog';
import ComputerAgent from './ComputerAgent';
import { deviceInfo } from '@/lib/code-runtime';
import { CODE_ASPECTS, CODE_DURATIONS, CODE_FPS, CODE_IDEAS, CODE_KINDS, extractHtml, titleFromHtml } from '@/lib/code-studio';
import { PLANS } from '@/app/plans';

// ============================================================
// v2.9.0: CODE STUDIYASI.
// 1) Foydalanuvchi g'oyani yozadi → 2) AI kodini yozadi (jonli ko'rinadi) →
// 3) kod foydalanuvchining O'Z kompyuterida ishlaydi (jonli ko'rinish) →
// 4) "Video (MP4)" — kompyuteri kadrma-kadr render qiladi.
// Loyihalar shu brauzerda saqlanadi (oxirgi 12 tasi, har birida 4 ta oldingi versiya).
// Pro, Max, Ultra'da ochiq; qolganlarga — tushuntirish + jonli namuna.
// v3.0.0: uchinchi tur — "Kompyuter": AI kompyuterning o'zida ishlaydi
// (ToshkentGPT kompyuter ilovasi orqali) — components/code/ComputerAgent.jsx.
// ============================================================

const STORE_KEY = 'tg-code-projects-v1';
const MAX_PROJECTS = 12;
const MAX_VERSIONS = 4;

const SAMPLES = [
  { id: 'oltin-logotip', title: 'Oltin 3D logotip', url: '/code-samples/oltin-logotip.html', duration: 8 },
  { id: 'neon-zarrachalar', title: 'Neon zarrachalar', url: '/code-samples/neon-zarrachalar.html', duration: 6 },
];

const KIND_ICON = { video: Clapperboard, app: Gamepad2, computer: Laptop };
const KIND_KEY = 'tg-code-kind';

function loadProjects() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((p) => p && p.id && p.html) : [];
  } catch {
    return [];
  }
}

function saveProjects(list) {
  let items = list.slice(0, MAX_PROJECTS);
  // Joy yetmasa — eng eski loyihalarni (keyin versiyalarni) tashlab, qayta urinamiz.
  for (let i = 0; i < 8; i++) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(items));
      return;
    } catch {
      if (items.length > 1) items = items.slice(0, -1);
      else items = items.map((p) => ({ ...p, versions: [] }));
    }
  }
}

function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `p${Math.random().toString(36).slice(2)}`;
}

function timeAgo(iso) {
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(d)) return '';
  if (d < 60) return 'hozirgina';
  if (d < 3600) return `${Math.round(d / 60)} daqiqa oldin`;
  if (d < 86400) return `${Math.round(d / 3600)} soat oldin`;
  return `${Math.round(d / 86400)} kun oldin`;
}

function Chip({ active, onClick, children, title, disabled }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} title={title} disabled={disabled} className="tg-pill px-3 py-1.5 text-[12.5px] disabled:opacity-50">
      <span className="inline-flex items-center gap-1.5">{children}</span>
    </button>
  );
}

/** Chat va Code farqi — har ikkala tomonda ko'rinadi, odamlar ajrata olsin. */
function ModeExplainer({ compact = false }) {
  return (
    <div className={`grid gap-2.5 ${compact ? '' : 'sm:grid-cols-2'}`}>
      <div className="tg-mode-card tg-mode-card-chat rounded-2xl p-3.5">
        <p className="flex items-center gap-2 text-[13.5px] font-bold">
          <span className="tg-mode-ico tg-mode-ico-chat">
            <MessageCircle size={14} strokeWidth={2.4} />
          </span>
          Chat
        </p>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">Savol-javob, matn yozish, tarjima, rasm chizish, fayl tahlili. Javobni server tayyorlaydi.</p>
      </div>
      <div className="tg-mode-card tg-mode-card-code rounded-2xl p-3.5">
        <p className="flex items-center gap-2 text-[13.5px] font-bold">
          <span className="tg-mode-ico tg-mode-ico-code">
            <CodeXml size={14} strokeWidth={2.4} />
          </span>
          Code
        </p>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
          AI kod yozadi, uni <b className="text-[var(--tg-text-2)]">sizning kompyuteringiz</b> ishga tushiradi: 3D animatsiyali video (MP4), oʻyin, sayt. Kompyuter ilovasida esa — dastur oʻrnatadi, sozlama va fayllar bilan ishlaydi, agent yaratadi.
        </p>
      </div>
    </div>
  );
}

function DeviceCard({ device }) {
  if (!device) return null;
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-hover)] p-3.5" data-testid="device-card">
      <span className="tg-mode-ico tg-mode-ico-code mt-0.5">
        <Cpu size={14} strokeWidth={2.4} />
      </span>
      <div className="min-w-0 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
        <p className="font-semibold text-[var(--tg-text-1)]">Kompyuteringiz ishlaydi</p>
        <p className="truncate">
          {device.gpu ? `Videokarta: ${device.gpu}` : 'Videokarta: WebGL'}
          {device.cores ? ` · ${device.cores} yadro` : ''}
        </p>
        <p>
          Video yozish: {device.webcodecs ? <span className="text-[var(--tg-neon)]">bor ✓</span> : <span className="text-[var(--tg-gold)]">bu brauzerda yoʻq — Chrome/Edge tavsiya</span>}
        </p>
      </div>
    </div>
  );
}

export default function CodeStudio() {
  const [access, setAccess] = useState(null);
  const [device, setDevice] = useState(null);
  const [kind, setKind] = useState('video');
  const [aspect, setAspect] = useState('9:16');
  const [duration, setDuration] = useState(8);
  const [prompt, setPrompt] = useState('');
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [sample, setSample] = useState({ ...SAMPLES[0], html: '' });
  const [gen, setGen] = useState(null); // { status, code, seconds, mode }
  const [genError, setGenError] = useState('');
  const [tab, setTab] = useState('preview');
  const [runKey, setRunKey] = useState(0);
  const [runError, setRunError] = useState('');
  const [renderOpen, setRenderOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const stageRef = useRef(null);
  const abortRef = useRef(null);
  const codeBufRef = useRef('');

  const allowed = Boolean(access?.allowed);
  const locked = access ? !access.allowed : false;
  const generating = Boolean(gen);

  // --- Boshlang'ich ma'lumotlar ---
  const refreshAccess = useCallback(() => {
    fetch('/api/code', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setAccess)
      .catch(() => setAccess({ signedIn: false, enabled: true, allowed: false, limit: 0, used: 0, remaining: 0 }));
  }, []);

  useEffect(() => {
    refreshAccess();
    setDevice(deviceInfo());
    setProjects(loadProjects());
    // v3.0.0: ?rejim=kompyuter (ilova menyusi) yoki oxirgi tanlangan tur.
    let initial = null;
    try {
      const q = new URLSearchParams(window.location.search).get('rejim');
      if (q === 'kompyuter') initial = 'computer';
      else if (q === 'video' || q === 'app') initial = q;
      else initial = localStorage.getItem(KIND_KEY) || (window.tgDesktop ? 'computer' : null);
    } catch {}
    if (initial && CODE_KINDS.some((k) => k.id === initial)) setKind(initial);
  }, [refreshAccess]);

  function chooseKind(id) {
    setKind(id);
    try {
      localStorage.setItem(KIND_KEY, id);
    } catch {}
  }

  // Namuna kodini yuklash (jonli demo).
  useEffect(() => {
    let alive = true;
    fetch(sample.url)
      .then((r) => r.text())
      .then((html) => alive && setSample((s) => (s.url === sample.url ? { ...s, html } : s)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sample.url]);

  // AI yozayotgan kodni 10 marta/soniya ekranga chiqaramiz.
  useEffect(() => {
    if (!generating) return undefined;
    const t0 = performance.now();
    const id = setInterval(() => {
      setGen((g) => (g ? { ...g, code: codeBufRef.current, seconds: Math.round((performance.now() - t0) / 1000) } : g));
    }, 100);
    return () => clearInterval(id);
  }, [generating]);

  const persist = useCallback((next) => {
    setProjects(next);
    saveProjects(next);
  }, []);

  // Ko'rsatiladigan natija: loyiha bo'lsa — loyiha, bo'lmasa — namuna.
  const view = project
    ? { html: project.html, kind: project.kind, aspect: project.aspect, duration: project.duration, title: project.title, isSample: false }
    : { html: sample.html, kind: 'video', aspect: '9:16', duration: sample.duration, title: sample.title, isSample: true };

  const onRuntimeEvent = useCallback((d) => {
    if (d.type === 'error') setRunError((e) => e || String(d.message || 'Xato').slice(0, 400));
  }, []);

  function openProject(p) {
    setProject(p);
    setKind(p.kind);
    setAspect(p.aspect);
    setDuration(p.duration);
    setPrompt('');
    setRunError('');
    setGenError('');
    setTab('preview');
    setDrawer(false);
  }

  function startNew() {
    abortRef.current?.abort();
    setProject(null);
    setPrompt('');
    setRunError('');
    setGenError('');
    setTab('preview');
    setDrawer(false);
  }

  function deleteProject(id) {
    const next = projects.filter((p) => p.id !== id);
    persist(next);
    if (project?.id === id) startNew();
  }

  function undo() {
    if (!project?.versions?.length) return;
    const [prev, ...rest] = project.versions;
    const p = { ...project, html: prev.html, title: titleFromHtml(prev.html, project.title), versions: rest, updatedAt: new Date().toISOString() };
    setProject(p);
    persist([p, ...projects.filter((x) => x.id !== p.id)]);
    setRunError('');
    setRunKey((k) => k + 1);
  }

  async function generate({ fixError = '' } = {}) {
    if (generating || !allowed) return;
    const editing = Boolean(project);
    const text = prompt.trim();
    if (!fixError && !text) return;
    setGenError('');
    setRunError('');
    codeBufRef.current = '';
    const mode = fixError ? 'fix' : editing ? 'edit' : 'new';
    setGen({ status: fixError ? 'Xatoni tuzatyapman…' : editing ? 'Oʻzgartiryapman…' : 'AI oʻylayapti…', code: '', seconds: 0, mode });
    setTab('code');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const k = editing ? project.kind : kind;
    const asp = editing ? project.aspect : aspect;
    const dur = editing ? project.duration : duration;
    let finalHtml = '';
    let finalTitle = '';
    try {
      const res = await fetch('/api/code', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: k, aspect: asp, duration: dur, prompt: text, baseHtml: editing ? project.html : undefined, error: fixError || undefined }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        if (res.status === 402) refreshAccess();
        throw new Error(j.error || 'Xatolik yuz berdi — qayta urinib koʻring.');
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let evt;
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }
          if (evt.type === 'delta') codeBufRef.current += evt.text || '';
          else if (evt.type === 'status') setGen((g) => (g ? { ...g, status: evt.text } : g));
          else if (evt.type === 'done') {
            finalHtml = evt.html;
            finalTitle = evt.title;
          } else if (evt.type === 'error') throw new Error(evt.error);
        }
      }
      if (!finalHtml) finalHtml = extractHtml(codeBufRef.current);
      if (!finalHtml) throw new Error('AI toʻliq kod qaytarmadi — qayta urinib koʻring.');
      const now = new Date().toISOString();
      const title = finalTitle || titleFromHtml(finalHtml);
      const p = editing
        ? {
            ...project,
            html: finalHtml,
            title,
            prompts: [...(project.prompts || []), fixError ? '🔧 Xato tuzatildi' : text].slice(-12),
            versions: [{ html: project.html, at: project.updatedAt }, ...(project.versions || [])].slice(0, MAX_VERSIONS),
            updatedAt: now,
          }
        : { id: newId(), title, kind: k, aspect: asp, duration: dur, html: finalHtml, prompts: [text], versions: [], createdAt: now, updatedAt: now };
      setProject(p);
      persist([p, ...projects.filter((x) => x.id !== p.id)]);
      setPrompt('');
      setTab('preview');
      setRunKey((x) => x + 1);
    } catch (err) {
      if (err?.name !== 'AbortError') setGenError(String(err?.message || err));
    } finally {
      setGen(null);
      abortRef.current = null;
      refreshAccess();
    }
  }

  function downloadHtml() {
    const blob = new Blob([view.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(view.title || 'loyiha').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const kindPicker = (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Natija turi" data-testid="kind-picker">
      {CODE_KINDS.map((k) => {
        const I = KIND_ICON[k.id];
        return (
          <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => chooseKind(k.id)} className="tg-kind-btn tg-kind-btn-3" data-testid={`kind-${k.id}`}>
            <I size={18} />
            <span className="text-left">
              <span className="block text-[13px] font-bold leading-tight">{k.label}</span>
              <span className="mt-0.5 block text-[11px] leading-snug text-[var(--tg-text-3)]">{k.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
  const computerMode = kind === 'computer' && !project;
  const KindIcon = KIND_ICON[project?.kind || kind] || Clapperboard;
  const ideas = CODE_IDEAS.filter((i) => i.kind === kind).slice(0, 4);
  const showStageCode = tab === 'code' || (generating && !view.html);
  const codeForView = generating ? gen.code : view.html;

  return (
    <div className="relative flex min-h-dvh flex-col bg-[var(--tg-bg)] text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="tg-aurora tg-aurora-code" />
        <Constellation density={0.55} />
        <div className="tg-vignette" />
      </div>

      {/* ---------------- Tepa panel ---------------- */}
      <header className="tg-glass sticky top-0 z-30 border-b border-[var(--tg-border)]">
        <div className="relative mx-auto flex h-[60px] max-w-[1440px] items-center gap-2.5 px-3 sm:px-5">
          <Link href="/" aria-label="Chatga qaytish" className="tg-iconbtn flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]">
            <ArrowLeft size={17} />
          </Link>
          <Link href="/" className="hidden items-center gap-2 md:flex" aria-label="ToshkentGPT">
            <BrandMark size={30} variant="orbit" />
            <span className="text-[14px] font-bold">ToshkentGPT</span>
          </Link>
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <ModeSwitch mode="code" codeLocked={locked} />
          </div>
          <div className="ml-auto flex items-center gap-2">
            {allowed && (
              <span className="hidden rounded-full border border-[var(--tg-border)] px-2.5 py-1 text-[11.5px] tabular-nums text-[var(--tg-text-3)] sm:inline" title="Bugun ishlatilgan / kunlik limit">
                Bugun {access.used}/{access.limit}
              </span>
            )}
            <button
              type="button"
              onClick={() => setDrawer(true)}
              aria-label="Loyihalarim"
              className="tg-iconbtn relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]"
            >
              <History size={17} />
              {projects.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--tg-neon)] px-1 text-[9.5px] font-bold text-[#0d0f14]">{projects.length}</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ---------------- Asosiy qism ---------------- */}
      <main className="relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 gap-5 px-3 py-4 sm:px-5 lg:grid-cols-[minmax(340px,420px)_1fr] lg:py-5">
        {computerMode ? (
          <ComputerAgent access={access} kindPicker={kindPicker} onUsage={refreshAccess} />
        ) : (
        <>
        {/* --- Natija (telefonda tepada) --- */}
        <section className="order-1 flex min-h-0 flex-col gap-3 lg:order-2">
          <div className="flex items-center gap-2">
            <div className="tg-seg inline-flex rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)] p-1" role="tablist">
              <button type="button" role="tab" aria-selected={!showStageCode} onClick={() => setTab('preview')} className="tg-seg-btn">
                <Play size={13} /> Koʻrish
              </button>
              <button type="button" role="tab" aria-selected={showStageCode} onClick={() => setTab('code')} className="tg-seg-btn">
                <CodeXml size={13} /> Kod
              </button>
            </div>
            <p className="ml-1 hidden min-w-0 flex-1 truncate text-[13px] font-semibold sm:block">
              {view.isSample ? <span className="text-[var(--tg-text-3)]">Namuna: </span> : null}
              {view.title}
            </p>
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" title="Boshidan" aria-label="Boshidan oʻynatish" onClick={() => { setRunError(''); setRunKey((k) => k + 1); }} className="tg-iconbtn flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]">
                <RotateCcw size={15} />
              </button>
              <button type="button" title="Toʻliq ekran" aria-label="Toʻliq ekran" onClick={() => { setTab('preview'); stageRef.current?.fullscreen(); }} className="tg-iconbtn flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]">
                <Maximize2 size={15} />
              </button>
              {!view.isSample && (
                <button type="button" title="HTML faylni yuklab olish" aria-label="HTML yuklab olish" onClick={downloadHtml} className="tg-iconbtn flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]">
                  <Download size={15} />
                </button>
              )}
              {view.kind === 'video' && (
                <button
                  type="button"
                  onClick={() => (allowed ? setRenderOpen(true) : null)}
                  disabled={!allowed || !view.html || generating}
                  title={allowed ? 'Kompyuteringizda MP4 videoga aylantirish' : 'Pro, Max, Ultra tariflarida'}
                  className="tg-cta h-9 px-3.5 text-[13px] disabled:opacity-60"
                  data-testid="open-render"
                >
                  <span className="relative inline-flex items-center gap-1.5">
                    {allowed ? <Clapperboard size={14} /> : <Lock size={13} />} <span className="hidden sm:inline">Video</span> MP4
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="tg-stage relative lg:min-h-0 lg:flex-1" data-aspect={view.kind === 'app' ? 'app' : view.aspect}>
            {/* Ko'rish (iframe) doim tirik — Kod yorlig'iga o'tganda ham to'xtamaydi */}
            <div className={`absolute ${view.kind === 'app' ? 'inset-0' : 'inset-2.5 sm:inset-3'} ${showStageCode ? 'invisible' : ''}`}>
              {view.html ? (
                <StagePreview ref={stageRef} html={view.html} kind={view.kind} aspect={view.aspect} duration={view.duration} runKey={runKey} onEvent={onRuntimeEvent} />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <Loader2 size={22} className="animate-spin text-[var(--tg-text-3)]" />
                </div>
              )}
            </div>
            {showStageCode && (
              <div className="absolute inset-0 z-[1]">
                <CodeView code={codeForView} streaming={generating} />
              </div>
            )}
            {generating && !showStageCode && (
              <div className="absolute inset-x-3 top-3 z-10 flex items-center gap-2 rounded-xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/90 px-3 py-2 text-[12.5px] backdrop-blur">
                <Loader2 size={14} className="animate-spin text-[var(--tg-neon)]" /> {gen.status}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--tg-text-3)]">
            <span className="inline-flex items-center gap-1.5">
              <KindIcon size={13} /> {view.kind === 'app' ? 'Interaktiv — sichqoncha yoki barmoq bilan' : `${CODE_ASPECTS[view.aspect]?.width}×${CODE_ASPECTS[view.aspect]?.height} · ${view.duration} s · ${CODE_FPS} kadr/s`}
            </span>
            {view.isSample && <span className="text-[var(--tg-neon)]">● Namuna hozir sizning kompyuteringizda ishlayapti</span>}
          </div>

          {runError && !generating && (
            <div className="flex flex-wrap items-start gap-2.5 rounded-2xl border border-[rgba(244,63,94,0.35)] bg-[rgba(244,63,94,0.07)] p-3" data-testid="run-error">
              <TriangleAlert size={16} className="mt-0.5 flex-shrink-0 text-rose-400" />
              <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-[var(--tg-text-2)]">
                <b className="text-[var(--tg-text-1)]">Kodda xato:</b> {runError}
              </p>
              {allowed && !view.isSample && (
                <button type="button" onClick={() => generate({ fixError: runError })} className="tg-btn h-8 border border-[var(--tg-border)] px-3 text-[12.5px]">
                  <WandSparkles size={13} /> AI tuzatsin
                </button>
              )}
            </div>
          )}
        </section>

        {/* --- Boshqaruv paneli (telefonda pastda) --- */}
        <section className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          {access === null ? (
            <div className="tg-glass-card flex h-40 items-center justify-center rounded-[22px]">
              <Loader2 size={20} className="animate-spin text-[var(--tg-text-3)]" />
            </div>
          ) : !allowed ? (
            /* -------- Qulf: tushuntirish + tarif -------- */
            <div className="tg-glass-card tg-in-3d rounded-[22px] p-5 sm:p-6">
              <div className="mb-4">{kindPicker}</div>
              <div className="flex items-center gap-3">
                <Icon3D name="kod" size={64} glow="teal" float priority enter="tg-zoom" />
                <div className="min-w-0">
                  <h1 className="text-[21px] font-extrabold leading-tight tracking-tight">
                    <TypeText segments={[{ text: 'Ogʻir ishlar — ' }, { text: 'kompyuteringizda', className: 'tg-grad-gold' }]} speed={30} delay={200} />
                  </h1>
                  <p className="mt-1 text-[12.5px] text-[var(--tg-text-3)]">Code rejimi · Pro, Max va Ultra tariflarida</p>
                </div>
              </div>
              <div className="mt-4">
                <ModeExplainer compact />
              </div>
              <ol className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-[var(--tg-text-2)]">
                <li className="flex gap-2.5"><span className="tg-step-num">1</span> Gʻoyangizni yozasiz: «oltin 3D logotip aylanib chiqsin».</li>
                <li className="flex gap-2.5"><span className="tg-step-num">2</span> AI uning kodini yozadi — jonli koʻrib turasiz.</li>
                <li className="flex gap-2.5"><span className="tg-step-num">3</span> Kompyuteringiz uni jonlantiradi va MP4 video qilib beradi (Reels, YouTube uchun).</li>
              </ol>
              {!access.enabled ? (
                <p className="mt-5 rounded-xl border border-[var(--tg-border)] p-3 text-[13px] text-[var(--tg-text-2)]">Code rejimi vaqtincha oʻchirilgan. Birozdan keyin qaytib keling.</p>
              ) : !access.signedIn ? (
                <Link href="/" className="tg-cta mt-5 inline-flex h-11 w-full items-center justify-center text-[14px]">
                  <span className="relative">Kirish va boshlash</span>
                </Link>
              ) : (
                <>
                  <Link href="/tariflar" className="tg-cta mt-5 inline-flex h-11 w-full items-center justify-center text-[14px]" data-testid="code-upgrade">
                    <span className="relative inline-flex items-center gap-2">
                      <Sparkles size={15} /> Pro tarifida ochish — {PLANS.pro.priceLabel.replace("so'm", 'soʻm')}
                    </span>
                  </Link>
                  <p className="mt-2 text-center text-[11.5px] text-[var(--tg-text-3)]">Doʻstingizni taklif qilsangiz — 2 kunlik Pro bepul, Code bilan birga.</p>
                </>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                {SAMPLES.map((s) => (
                  <Chip key={s.id} active={sample.id === s.id} onClick={() => setSample({ ...s, html: '' })}>
                    <Play size={12} /> {s.title}
                  </Chip>
                ))}
              </div>
            </div>
          ) : (
            /* -------- Ochiq: yaratish / o'zgartirish -------- */
            <div className="tg-glass-card rounded-[22px] p-4 sm:p-5">
              {project ? (
                <div className="mb-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-semibold text-[var(--tg-text-3)]">Loyiha</p>
                    <p className="truncate text-[15px] font-bold" data-testid="project-title">{project.title}</p>
                  </div>
                  {project.versions?.length > 0 && (
                    <button type="button" onClick={undo} disabled={generating} title="Oldingi versiyaga qaytish" className="tg-btn h-8 border border-[var(--tg-border)] px-2.5 text-[12px]">
                      <Undo2 size={13} /> Oldingi
                    </button>
                  )}
                  <button type="button" onClick={startNew} disabled={generating} className="tg-btn h-8 border border-[var(--tg-border)] px-2.5 text-[12px]">
                    <Plus size={13} /> Yangi
                  </button>
                </div>
              ) : (
                <>
                  <h1 className="text-[19px] font-extrabold leading-tight tracking-tight">
                    <TypeText segments={[{ text: 'Nima ' }, { text: 'yaratamiz?', className: 'tg-grad-gold' }]} speed={34} delay={150} />
                  </h1>
                  <div className="mt-3">{kindPicker}</div>
                </>
              )}

              {project?.prompts?.length > 0 && (
                <ul className="mb-3 max-h-28 space-y-1 overflow-y-auto text-[12px] text-[var(--tg-text-3)]">
                  {project.prompts.slice(-4).map((p, i) => (
                    <li key={`${i}-${p}`} className="flex gap-1.5">
                      <Check size={12} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" />
                      <span className="line-clamp-2">{p}</span>
                    </li>
                  ))}
                </ul>
              )}

              <label className="sr-only" htmlFor="code-prompt">
                {project ? 'Nimani oʻzgartiramiz?' : 'Gʻoyangiz'}
              </label>
              <textarea
                id="code-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) generate();
                }}
                rows={project ? 3 : 4}
                maxLength={2000}
                disabled={generating}
                placeholder={
                  project
                    ? 'Nimani oʻzgartiramiz? Masalan: rangini koʻk qil, matnni kattaroq qil, oxirida logotip chiqsin'
                    : kind === 'video'
                      ? 'Masalan: oltin 3D harflardan «Biznesim» yozuvi yigʻilib, atrofida nur aylansin'
                      : 'Masalan: tepadan tushayotgan kublarni savat bilan yigʻadigan oʻyin, hisob bilan'
                }
                className={`tg-composer ${project ? '' : 'mt-3'} w-full resize-none rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-3 text-[14px] leading-relaxed outline-none placeholder:text-[var(--tg-text-4)]`}
                data-testid="code-prompt"
              />

              {!project && ideas.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {ideas.map((i) => (
                    <button key={i.text} type="button" onClick={() => setPrompt(i.text)} disabled={generating} className="tg-idea">
                      {i.text}
                    </button>
                  ))}
                </div>
              )}

              {!project && kind === 'video' && (
                <div className="mt-4 space-y-3">
                  <div>
                    <p className="mb-1.5 text-[11.5px] font-semibold text-[var(--tg-text-3)]">Format</p>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.values(CODE_ASPECTS).map((a) => (
                        <Chip key={a.id} active={aspect === a.id} onClick={() => setAspect(a.id)} title={`${a.width}×${a.height}`}>
                          <b>{a.label}</b> <span className="text-[11px] opacity-75">{a.hint}</span>
                        </Chip>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[11.5px] font-semibold text-[var(--tg-text-3)]">Davomiylik</p>
                    <div className="flex flex-wrap gap-1.5">
                      {CODE_DURATIONS.map((d) => (
                        <Chip key={d} active={duration === d} onClick={() => setDuration(d)}>
                          {d} s
                        </Chip>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-4 flex gap-2">
                {generating ? (
                  <>
                    <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-hover)] px-3.5 text-[13px]" aria-live="polite">
                      <Loader2 size={16} className="flex-shrink-0 animate-spin text-[var(--tg-neon)]" />
                      <span className="truncate">{gen.status}</span>
                      <span className="ml-auto tabular-nums text-[var(--tg-text-3)]">{gen.seconds} s</span>
                    </div>
                    <button type="button" onClick={() => abortRef.current?.abort()} className="tg-btn h-11 border border-[var(--tg-border)] px-3.5 text-[13px]" aria-label="Toʻxtatish">
                      <Square size={14} />
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => generate()} disabled={!prompt.trim() || access.remaining <= 0} className="tg-cta h-11 flex-1 text-[14px] disabled:opacity-55" data-testid="code-generate">
                    <span className="relative inline-flex items-center gap-2">
                      {project ? <WandSparkles size={16} /> : <CodeXml size={16} />}
                      {project ? 'Oʻzgartirish' : 'Kod yozish'}
                    </span>
                  </button>
                )}
              </div>
              {access.remaining <= 0 && !generating && (
                <p className="mt-2 text-[12px] text-[var(--tg-gold)]">Bugungi limit tugadi ({access.limit} ta). Ertaga yana ochiladi.</p>
              )}
              {genError && (
                <p className="mt-2.5 flex items-start gap-2 text-[12.5px] leading-relaxed text-rose-400" role="alert" data-testid="code-error">
                  <TriangleAlert size={14} className="mt-0.5 flex-shrink-0" /> {genError}
                </p>
              )}
              <p className="mt-2.5 text-[11.5px] text-[var(--tg-text-4)]">
                Ctrl+Enter — yuborish · Kod 1–2 daqiqada yoziladi · Bugun qoldi: {access.remaining}
              </p>
            </div>
          )}

          <DeviceCard device={device} />
          {allowed && (
            <details className="rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/60 p-3.5 text-[13px]">
              <summary className="cursor-pointer select-none font-semibold">Chat va Code — farqi nimada?</summary>
              <div className="mt-3">
                <ModeExplainer compact />
              </div>
            </details>
          )}
        </section>
        </>
        )}
      </main>

      {/* ---------------- Loyihalar ---------------- */}
      {drawer && (
        <div className="tg-fade-in fixed inset-0 z-[60] flex justify-end bg-[var(--tg-overlay)] backdrop-blur-sm" onClick={() => setDrawer(false)}>
          <aside className="tg-in-left h-full w-full max-w-[360px] overflow-y-auto border-l border-[var(--tg-border)] bg-[var(--tg-bg)] p-4" onClick={(e) => e.stopPropagation()} aria-label="Loyihalarim">
            <div className="mb-4 flex items-center gap-2">
              <h2 className="flex-1 text-[16px] font-bold">Loyihalarim</h2>
              <button type="button" onClick={startNew} className="tg-btn h-8 border border-[var(--tg-border)] px-2.5 text-[12px]">
                <Plus size={13} /> Yangi
              </button>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Yopish" className="tg-iconbtn flex h-8 w-8 items-center justify-center rounded-lg">
                <X size={16} />
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--tg-border)] p-5 text-center text-[13px] text-[var(--tg-text-3)]">
                Hali loyiha yoʻq. Yaratganlaringiz shu yerda saqlanadi (shu brauzerda).
              </p>
            ) : (
              <ul className="space-y-2">
                {projects.map((p) => {
                  const I = KIND_ICON[p.kind] || Clapperboard;
                  return (
                    <li key={p.id} className={`group flex items-center gap-2 rounded-2xl border p-3 ${project?.id === p.id ? 'border-[var(--tg-neon)]/60 bg-[var(--tg-hover)]' : 'border-[var(--tg-border)]'}`}>
                      <button type="button" onClick={() => openProject(p)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        <span className="tg-mode-ico tg-mode-ico-code">
                          <I size={14} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-semibold">{p.title}</span>
                          <span className="block text-[11.5px] text-[var(--tg-text-3)]">
                            {p.kind === 'app' ? 'Interaktiv' : `${p.aspect} · ${p.duration} s`} · {timeAgo(p.updatedAt)}
                          </span>
                        </span>
                      </button>
                      <button type="button" onClick={() => deleteProject(p.id)} aria-label={`${p.title} — oʻchirish`} className="tg-iconbtn flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-[var(--tg-text-3)] hover:text-rose-400">
                        <Trash2 size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      )}

      {renderOpen && view.html && (
        <RenderDialog html={view.html} aspect={view.aspect} duration={view.duration} title={view.title} device={device} onClose={() => setRenderOpen(false)} />
      )}
    </div>
  );
}
