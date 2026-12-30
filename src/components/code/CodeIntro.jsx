'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Check, FileText, Film, Folder, Image as ImageIcon, Moon, Music, Send, ShieldCheck, Table2 } from 'lucide-react';
import BrandMark from '@/components/BrandMark';

// ============================================================
// v3.2.0: KOD BO'LIMI TANISHUVI — bo'limga birinchi kirganda bir marta.
// Yozilgan oddiy gap → kompyuterda nima bo'lishi, jonli ko'rinishda. Keyin
// o'zi chiqmaydi: faqat «Nimalar qila oladi» bosilganda (/code/tanishuv).
// ============================================================

const SCENES = [
  { id: 'files', ms: 7200, say: 'Yuklamalar papkamni tartiblab ber', title: 'Oddiy soʻz bilan yozasiz', text: 'Buyruq ham, kod ham kerak emas. Fayllaringizni oʻzi turiga qarab papkalarga joylaydi.' },
  { id: 'apps', ms: 6600, say: 'Telegramni och, tungi rejimni yoq', title: 'Ilova va sozlamalarni ochadi', text: 'Dasturni ochadi yoki oʻrnatadi, ovoz, yorqinlik, tungi rejim kabi sozlamalarni oʻzgartiradi.' },
  { id: 'health', ms: 7000, say: 'Kompyuterim nega sekin?', title: 'Muammoni topib, tuzatadi', text: 'Protsessor, xotira va diskni tekshiradi, sababini tushunarli qilib aytadi va yechimini taklif qiladi.' },
  { id: 'video', ms: 7000, say: 'Kafem uchun reklama videosi qil', title: 'Video, oʻyin va sayt yasaydi', text: 'Natija shu yerda jonlanadi. Videoni kompyuteringizning videokartasi MP4 qilib beradi.' },
  { id: 'agent', ms: 6600, say: 'Har kuni 21:00 da zaxira nusxa ol', title: 'Belgilangan vaqtda oʻzi ishlaydi', text: 'Takrorlanadigan ishni bir marta aytasiz. ToshkentGPT yopiq boʻlsa ham vaqtida bajaradi.' },
  { id: 'consent', ms: 0, say: '', title: 'Hal qiluvchi soʻz sizda', text: 'Oʻzgartirishdan oldin har safar ruxsat soʻraydi. AI bulutda oʻylaydi, ishni esa kompyuteringiz bajaradi.' },
];

/** Gap harfma-harf yoziladi va yuboriladi. */
function Say({ text }) {
  const n = text.length;
  return (
    <div className="ci-say" aria-hidden="true">
      <span className="ci-say-text" style={{ '--n': n, '--dur': `${Math.min(1700, n * 42)}ms` }}>
        {text}
      </span>
      <span className="ci-say-btn">
        <ArrowUp size={15} strokeWidth={2.6} />
      </span>
    </div>
  );
}

const KINDS = [
  { icon: ImageIcon, name: 'Rasmlar', c: 'var(--tg-gold-hi)' },
  { icon: Film, name: 'Videolar', c: 'var(--tg-neon)' },
  { icon: FileText, name: 'Hujjatlar', c: '#8ab4ff' },
  { icon: Table2, name: 'Jadvallar', c: '#7ddc9a' },
];
// 16 ta fayl: dastlab aralash, keyin turiga qarab ustunga teriladi va papkaga tushadi.
const FILES = [2, 0, 3, 1, 0, 2, 1, 0, 3, 2, 0, 1, 2, 3, 1, 0];

function FilesScene() {
  const seen = [0, 0, 0, 0];
  return (
    <div className="ci-files">
      {FILES.map((k, i) => {
        const I = KINDS[k].icon;
        const row = seen[k]++;
        return (
          <span key={i} className="ci-file" style={{ '--x0': i % 8, '--y0': Math.floor(i / 8), '--x1': k, '--y1': row, '--i': i, color: KINDS[k].c }}>
            <I size={20} strokeWidth={1.7} />
          </span>
        );
      })}
      {KINDS.map((k, i) => (
        <span key={k.name} className="ci-folder" style={{ '--x1': i }}>
          <Folder size={34} strokeWidth={1.4} />
          <span>{k.name}</span>
          <b>{FILES.filter((f) => f === i).length}</b>
        </span>
      ))}
    </div>
  );
}

function AppsScene() {
  return (
    <div className="ci-desk">
      <span className="ci-night" />
      <div className="ci-win">
        <div className="ci-win-bar">
          <i />
          <i />
          <i />
        </div>
        <div className="flex h-full">
          <div className="ci-win-side">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} style={{ '--i': i }}>
                <b />
                <em />
              </span>
            ))}
          </div>
          <div className="ci-win-main">
            <span className="ci-bubble" style={{ '--i': 0 }} />
            <span className="ci-bubble ci-bubble-me" style={{ '--i': 1 }} />
            <span className="ci-bubble" style={{ '--i': 2 }} />
          </div>
        </div>
      </div>
      <span className="ci-dock">
        <span className="ci-dock-on">
          <Send size={17} />
        </span>
        <span>
          <Music size={17} />
        </span>
        <span>
          <Folder size={17} />
        </span>
        <span className="ci-dock-moon">
          <Moon size={17} />
        </span>
      </span>
    </div>
  );
}

function HealthScene() {
  const rows = [
    { n: 'Protsessor', v: 34 },
    { n: 'Xotira', v: 91, bad: true },
    { n: 'Disk', v: 62 },
  ];
  return (
    <div className="ci-health">
      {rows.map((r, i) => (
        <div key={r.n} className="ci-meter" data-bad={r.bad ? 'true' : undefined} style={{ '--v': r.v / 100, '--i': i }}>
          <span>{r.n}</span>
          <span className="ci-meter-bar">
            <i />
          </span>
          <b>{r.v}%</b>
        </div>
      ))}
      <p className="ci-answer">Sabab topildi: brauzerda 46 ta varaq ochiq, xotiraning yarmini oʻsha olyapti. Keraksizlarini yopaymi?</p>
    </div>
  );
}

/** Haqiqiy render: minglab nuqtadan yig'ilgan aylanuvchi tugun (Canvas, kutubxonasiz). */
function VideoScene() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!g) return undefined;
    const N = 2600;
    const pts = new Float32Array(N * 5);
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      const a = i * 2.39996;
      const r = 0.9 + 0.36 * Math.cos(3 * t);
      const tube = 0.2 + 0.03 * Math.sin(i * 0.7);
      pts[i * 5] = r * Math.cos(2 * t) + tube * Math.cos(a) * Math.cos(2 * t);
      pts[i * 5 + 1] = r * Math.sin(2 * t) + tube * Math.cos(a) * Math.sin(2 * t);
      pts[i * 5 + 2] = 0.42 * Math.sin(3 * t) + tube * Math.sin(a);
      pts[i * 5 + 3] = ((i * 7919) % 1000) / 1000 - 0.5;
      pts[i * 5 + 4] = ((i * 104729) % 1000) / 1000 - 0.5;
    }
    let raf = 0;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    const draw = (now) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * d)) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      const t = still ? 4 : (now - t0) / 1000;
      const k = Math.min(1, Math.max(0, (t - 1.9) / 1.6));
      const e = 1 - (1 - k) ** 3;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      const s = Math.min(w, h) * 0.31;
      const ry = t * 0.55;
      const rx = 0.9 + Math.sin(t * 0.3) * 0.25;
      const cy = Math.cos(ry);
      const sy = Math.sin(ry);
      const cx = Math.cos(rx);
      const sx = Math.sin(rx);
      for (let i = 0; i < N; i++) {
        const o = i * 5;
        const px = pts[o] * e + pts[o + 3] * (1 - e) * 7;
        const py = pts[o + 1] * e + pts[o + 4] * (1 - e) * 4;
        const pz = pts[o + 2] * e;
        const x = px * cy + pz * sy;
        let z = pz * cy - px * sy;
        const y = py * cx - z * sx;
        z = z * cx + py * sx;
        const p = 3.4 / (3.4 - z);
        const light = Math.max(0, Math.min(1, (z + 1.3) / 2.4));
        g.fillStyle = i % 5 === 0 ? `rgba(69,225,208,${0.12 + light * 0.6})` : `rgba(246,${170 + light * 60 | 0},${70 + light * 90 | 0},${0.1 + light * 0.75})`;
        const q = (0.7 + light * 1.5) * p;
        g.fillRect(w / 2 + x * s * p, h * 0.47 + y * s * p, q, q);
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="ci-video">
      <canvas ref={ref} />
      <div className="ci-video-bar">
        <i />
      </div>
      <span className="ci-video-ok">
        <Check size={14} strokeWidth={3} /> Video tayyor, MP4
      </span>
    </div>
  );
}

function AgentScene() {
  const days = ['Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha', 'Ya'];
  return (
    <div className="ci-agent">
      <div className="ci-clock">
        21<span>:</span>00
      </div>
      <div className="ci-days">
        {days.map((d, i) => (
          <span key={d} style={{ '--i': i }}>
            <b>
              <Check size={16} strokeWidth={3} />
            </b>
            {d}
          </span>
        ))}
      </div>
      <p className="ci-answer">Hujjatlar papkasidan nusxa olindi</p>
    </div>
  );
}

function ConsentScene() {
  return (
    <div className="ci-consent">
      <div className="ci-dialog">
        <ShieldCheck size={26} strokeWidth={1.7} />
        <p>412 ta faylni papkalarga joylashga ruxsat berasizmi?</p>
        <div>
          <span>Rad etish</span>
          <span className="ci-yes">Ruxsat berish</span>
        </div>
      </div>
    </div>
  );
}

const VIEW = { files: FilesScene, apps: AppsScene, health: HealthScene, video: VideoScene, agent: AgentScene, consent: ConsentScene };

/**
 * onDone() — «Boshlash» yoki «O'tkazib yuborish».
 * doneLabel — oxirgi tugma matni (Pro bo'lmaganlarga: «Proga obuna bo'lish»).
 */
export default function CodeIntro({ onDone, doneLabel = 'Boshlash', skipLabel = 'Oʻtkazib yuborish' }) {
  const [i, setI] = useState(0);
  const s = SCENES[i];
  const lastOne = i === SCENES.length - 1;
  const View = VIEW[s.id];
  const go = useCallback((d) => setI((x) => Math.max(0, Math.min(SCENES.length - 1, x + d))), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onDone]);

  return (
    <div className="ci" data-testid="code-intro" data-scene={s.id}>
      <header className="ci-top">
        <BrandMark size={34} variant="ring" />
        <div className="ci-steps" role="group" aria-label={`${i + 1}-qism, jami ${SCENES.length}`}>
          {SCENES.map((x, k) => (
            <button key={x.id} type="button" onClick={() => setI(k)} aria-label={x.title} aria-current={k === i ? 'step' : undefined} data-on={k < i ? 'past' : k === i ? 'now' : undefined}>
              <span key={k === i ? `r${i}` : 'x'} style={k === i && x.ms ? { animationDuration: `${x.ms}ms` } : undefined} onAnimationEnd={k === i && x.ms ? () => go(1) : undefined} />
            </button>
          ))}
        </div>
        <button type="button" onClick={onDone} className="ci-skip" data-testid="intro-skip">
          {skipLabel}
        </button>
      </header>

      <main className="ci-main">
        <div className="ci-copy" key={`t${i}`}>
          <h1>{s.title}</h1>
          <p>{s.text}</p>
        </div>
        <div className="ci-screen" key={s.id} aria-hidden="true">
          <div className="ci-view">
            <View />
          </div>
          {s.say && <Say text={s.say} />}
        </div>
        <div className="ci-nav">
          <button type="button" onClick={() => go(-1)} disabled={i === 0} aria-label="Orqaga" className="ci-back" data-testid="intro-back">
            <ArrowLeft size={18} />
          </button>
          <button type="button" onClick={lastOne ? onDone : () => go(1)} className="tg-cta h-12 px-8 text-[15px]" data-testid="intro-next">
            <span className="relative inline-flex items-center gap-2">
              {lastOne ? doneLabel : 'Keyingi'} <ArrowRight size={16} />
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
