'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, Monitor, Apple, Terminal, Smartphone, ShieldCheck, Eye, Ban, Check, Lock, ArrowRight, Info } from 'lucide-react';
import { PageShell, Card, Section, Row, Callout, Badge } from '@/components/ui/kit';
import { Icon3D } from '@/components/fx/effects';

// ============================================================
// v3.0.0: ToshkentGPT kompyuter ilovasini yuklab olish sahifasi.
// Kompyuter turini o'zi aniqlaydi (Windows / Mac M-chip yoki Intel /
// Linux) va asosiy tugmani shunga moslaydi. Telefonda — Android va
// iPhone uchun "bosh ekranga o'rnatish" yo'riqnomasi.
// ============================================================

const OS_ICON = { windows: Monitor, mac: Apple, linux: Terminal };

function detectOS() {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  const p = navigator.userAgentData?.platform || navigator.platform || '';
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(p) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Win/i.test(p) || /Windows/i.test(ua)) return 'windows';
  if (/Mac/i.test(p) || /Mac OS X/i.test(ua)) return 'mac';
  if (/Linux|X11|CrOS/i.test(`${p} ${ua}`)) return 'linux';
  return 'unknown';
}

async function detectMacArch() {
  try {
    const v = await navigator.userAgentData?.getHighEntropyValues?.(['architecture']);
    if (v?.architecture) return v.architecture === 'arm' ? 'arm' : 'intel';
  } catch {}
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/Apple (M\d|GPU)/i.test(r)) return 'arm';
    if (/Intel|AMD|Radeon|NVIDIA/i.test(r)) return 'intel';
  } catch {}
  return 'arm';
}

const CAPABILITIES = [
  { icon: 'miya', title: 'Kompyuteringizni tekshiradi', text: '«Nega sekin?» — protsessor, xotira, disk va fondagi dasturlarni koʻrib, sababini oddiy tilda aytadi.' },
  { icon: 'sozlamalar', title: 'Sozlamalarni oʻzgartiradi', text: 'Tungi rejim, yorqinlik, ovoz, Wi-Fi, ishga tushadigan dasturlar — aytsangiz kifoya.' },
  { icon: 'fayllar', title: 'Fayllarni tartiblaydi', text: 'Yuklamalarni turlarga ajratadi, joy egallayotgan katta fayllarni topadi, keraksizini koʻrsatadi.' },
  { icon: 'kod', title: 'Dastur oʻrnatadi, loyiha yasaydi', text: 'VS Code, Telegram, Python — rasmiy manbadan oʻrnatadi. Sayt yoki skriptni yozib, oʻzi ishga tushiradi.' },
  { icon: 'robot', title: 'Agent yaratadi', text: 'Har kuni zaxira nusxa, har soatda disk tekshiruvi — jadval boʻyicha, ToshkentGPT yopiq boʻlsa ham ishlaydi.' },
  { icon: 'video', title: '3D video — kompyuter kuchi bilan', text: 'Code rejimidagi 3D animatsiyalar videokartangizda MP4 ga aylanadi va Yuklamalar papkasiga tushadi.' },
];

const INSTALL = {
  windows: [
    'Faylni yuklab oling va oching.',
    '«Windows kompyuteringizni himoya qildi» degan koʻk oyna chiqsa — «Batafsil» → «Baribir ishga tushirish» ni bosing. Bu ilova hali Microsoft sertifikati bilan imzolanmagani uchun chiqadi.',
    'Oʻrnatish tugagach, ToshkentGPT ish stoli va Start menyusida paydo boʻladi.',
  ],
  mac: [
    '.dmg faylni oching va ToshkentGPT belgisini Applications papkasiga torting.',
    'Birinchi ochishda «tekshirib boʻlmadi» desa: System Settings → Privacy & Security → pastdagi «Open Anyway» tugmasi.',
    'Keyingi safar odatdagidek ochiladi.',
  ],
  linux: [
    'Ubuntu/Debian: yuklangan papkada terminalni oching va «sudo apt install ./ToshkentGPT-linux-x64.deb» deb yozing.',
    'Boshqa tizimlar: AppImage faylga ishga tushirish huquqini bering (chmod +x) va oching. Ubuntu 24.04 da «libfuse2t64» paketi kerak boʻlishi mumkin.',
    'Ilova menyuda «ToshkentGPT» nomi bilan chiqadi.',
  ],
};

/** Hero'dagi ilova ko'rinishi: AI amallari va kompyuterning o'z "Ruxsat berasizmi?" oynasi. */
function AppPreview() {
  const steps = [
    { t: 'Kompyuter tekshirildi', s: '16 GB xotiradan 13 GB band — Chrome’da 38 ta tab' },
    { t: 'Yuklamalar tartiblandi', s: '412 ta fayl → Rasmlar, Hujjatlar, Videolar' },
    { t: 'Tungi rejim yoqildi', s: 'Sozlamalar → Ranglar' },
  ];
  return (
    <div className="tg-dl-preview relative mx-auto w-full max-w-[460px]" aria-hidden="true">
      <div className="tg-dl-window">
        <div className="flex items-center gap-1.5 border-b border-[var(--tg-border)] px-3.5 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          <span className="ml-2 text-[11.5px] font-semibold text-[var(--tg-text-3)]">ToshkentGPT — Kompyuter</span>
        </div>
        <div className="space-y-2.5 p-4">
          <p className="tg-in rounded-2xl bg-[var(--tg-hover)] px-3.5 py-2.5 text-[12.5px] text-[var(--tg-text-2)]" style={{ '--d': '250ms' }}>
            Kompyuterim sekin ishlayapti, tartibga keltir
          </p>
          {steps.map((s, i) => (
            <div key={s.t} className="tg-in flex items-start gap-2.5 px-1" style={{ '--d': `${600 + i * 380}ms` }}>
              <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--tg-neon)_18%,transparent)] text-[var(--tg-neon)]">
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-semibold text-[var(--tg-text-1)]">{s.t}</span>
                <span className="block truncate text-[11.5px] text-[var(--tg-text-3)]">{s.s}</span>
              </span>
            </div>
          ))}
          <div className="tg-in flex items-center gap-2.5 px-1 opacity-80" style={{ '--d': '1750ms' }}>
            <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--tg-gold)]" />
            </span>
            <span className="text-[12.5px] text-[var(--tg-text-2)]">Keraksiz vaqtinchalik fayllarni tozalash…</span>
          </div>
        </div>
      </div>
      <div className="tg-dl-dialog tg-zoom" style={{ '--d': '2100ms' }}>
        <div className="flex items-start gap-3">
          <img src="/icons/icon-192.png" alt="" width={36} height={36} className="h-9 w-9 flex-shrink-0 rounded-full" />
          <div className="min-w-0">
            <p className="text-[13px] font-bold leading-snug text-[#111]">Bu buyruqni bajarishga ruxsat berasizmi?</p>
            <p className="mt-1 text-[11.5px] leading-snug text-[#555]">Vaqtinchalik fayllar (2,4 GB) oʻchiriladi.</p>
            <code className="mt-2 block truncate rounded-md bg-[#f1f1f3] px-2 py-1 text-[10.5px] text-[#333]">Remove-Item &quot;$env:TEMP\*&quot; -Recurse</code>
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <span className="rounded-md border border-[#d4d4d8] bg-white px-3 py-1 text-[11.5px] font-semibold text-[#222]">Rad etish</span>
          <span className="rounded-md bg-[#0b62d6] px-3 py-1 text-[11.5px] font-semibold text-white">Ruxsat berish</span>
        </div>
      </div>
    </div>
  );
}

export default function DownloadPage({ release, urls }) {
  const [os, setOs] = useState('unknown');
  const [macArch, setMacArch] = useState('arm');
  const [installEvt, setInstallEvt] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [desktop, setDesktop] = useState(null);

  useEffect(() => {
    const o = detectOS();
    setOs(o);
    if (o === 'mac') detectMacArch().then(setMacArch);
    if (window.tgDesktop) window.tgDesktop.info().then((i) => setDesktop(i || {})).catch(() => setDesktop({}));
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // 'none' — reliz hali yo'q (GitHub Actions yig'yapti); 'unknown' — GitHub javob bermadi, havolalar baribir ishlaydi.
  const ready = release?.status !== 'none';
  const primaryKey = os === 'windows' ? 'windows' : os === 'mac' ? (macArch === 'intel' ? 'macIntel' : 'macArm') : os === 'linux' ? 'linuxDeb' : null;
  const mobile = os === 'android' || os === 'ios';
  const rows = useMemo(
    () => [
      { key: 'windows', icon: Monitor, label: 'Windows', hint: 'Windows 10 va 11 · 64-bit' },
      { key: 'macArm', icon: Apple, label: 'macOS — Apple M1–M4', hint: '2020-yildan keyingi Mac’lar' },
      { key: 'macIntel', icon: Apple, label: 'macOS — Intel', hint: 'Intel protsessorli Mac’lar' },
      { key: 'linuxDeb', icon: Terminal, label: 'Linux — .deb', hint: 'Ubuntu, Debian, Mint' },
      { key: 'linuxAppImage', icon: Terminal, label: 'Linux — AppImage', hint: 'Boshqa distributivlar' },
    ],
    []
  );
  const size = (k) => (release?.files?.[k]?.sizeMB ? `${release.files[k].sizeMB} MB` : '');
  const PrimaryIcon = OS_ICON[os] || Download;
  const primaryLabel = { windows: 'Windows uchun yuklab olish', macArm: 'Mac (Apple M) uchun yuklab olish', macIntel: 'Mac (Intel) uchun yuklab olish', linuxDeb: 'Linux uchun yuklab olish' }[primaryKey];
  const installOs = os === 'mac' || os === 'linux' ? os : 'windows';

  const hero = (
    <section className="grid items-center gap-8 pt-1 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
      <div className="min-w-0">
        <p className="tg-in mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--tg-border)] bg-[var(--tg-surface)] px-3 py-1 text-[12px] text-[var(--tg-text-2)]" style={{ '--d': '60ms' }}>
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--tg-neon)] shadow-[0_0_8px_var(--tg-neon)]" /> Yangi: Kompyuter yordamchisi
        </p>
        <h2 className="tg-in text-[34px] font-extrabold leading-[1.05] tracking-tight sm:text-[46px]" style={{ fontFamily: 'var(--font-display)', '--d': '120ms' }}>
          <span className="tg-gradient-text">ToshkentGPT endi kompyuteringizda ishlaydi</span>
        </h2>
        <p className="tg-in mt-4 max-w-[52ch] text-[15px] leading-relaxed text-[var(--tg-text-2)]" style={{ '--d': '260ms' }}>
          Ilovani oching va oddiy soʻz bilan ayting: dasturni oʻrnatsin, fayllarni tartiblasin, sozlamani oʻzgartirsin yoki har kuni oʻzi ishlaydigan agent yasasin. Har bir amaldan oldin kompyuteringiz sizdan ruxsat soʻraydi.
        </p>

        <div className="tg-in mt-6" style={{ '--d': '380ms' }}>
          {desktop ? (
            <Callout icon={Check} tone="teal" title={`Siz ToshkentGPT ilovasidasiz${desktop.version ? ` (versiya ${desktop.version})` : ''}`}>
              {release?.version && desktop.version && desktop.version !== release.version ? (
                <>Yangi versiya chiqqan: <b>{release.version}</b>. Pastdan yuklab oling va ustidan oʻrnating.</>
              ) : (
                <>
                  Kompyuter rejimi: <Link href="/code?rejim=kompyuter" className="underline underline-offset-2">Code → Kompyuter</Link>
                </>
              )}
            </Callout>
          ) : mobile ? (
            <a href="#telefon" className="tg-cta inline-flex h-12 items-center px-6 text-[15px]">
              <span className="relative inline-flex items-center gap-2">
                <Smartphone size={17} /> Telefonga oʻrnatish
              </span>
            </a>
          ) : (
            <div className="flex flex-col items-start gap-2.5">
              {ready && primaryKey ? (
                <a href={urls[primaryKey]} className="tg-cta inline-flex h-12 items-center px-6 text-[15px]" data-testid="dl-primary">
                  <span className="relative inline-flex items-center gap-2">
                    <PrimaryIcon size={17} /> {primaryLabel}
                  </span>
                </a>
              ) : ready ? (
                <a href="#barcha" className="tg-cta inline-flex h-12 items-center px-6 text-[15px]">
                  <span className="relative inline-flex items-center gap-2">
                    <Download size={17} /> Yuklab olish
                  </span>
                </a>
              ) : (
                <span className="inline-flex h-12 cursor-not-allowed items-center gap-2 rounded-full border border-dashed border-[var(--tg-border)] px-6 text-[14px] text-[var(--tg-text-3)]" data-testid="dl-pending">
                  <Download size={17} /> Ilova tayyorlanmoqda — tez orada
                </span>
              )}
              <p className="text-[12.5px] text-[var(--tg-text-3)]">
                {ready ? (
                  <>
                    {release?.version ? `Versiya ${release.version}` : 'Eng soʻnggi versiya'}
                    {primaryKey && size(primaryKey) ? ` · ${size(primaryKey)}` : ''} · Bepul ·{' '}
                    <a href="#barcha" className="underline underline-offset-2 hover:text-[var(--tg-text-1)]">
                      boshqa tizimlar
                    </a>
                  </>
                ) : (
                  'Oʻrnatish fayllari yigʻilyapti. Birozdan keyin shu sahifani yangilang.'
                )}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="tg-in-3d" style={{ '--d': '200ms' }}>
        <AppPreview />
      </div>
    </section>
  );

  return (
    <PageShell title="Yuklab olish" subtitle="ToshkentGPT — kompyuter va telefon uchun" back="/" width="xl" stars hero={hero}>
      <Section title="Nimalar qila oladi" plain>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((c, i) => (
            <Card key={c.title} className="flex gap-3.5 p-4" reveal="fade-up" revealDelay={i * 60}>
              <Icon3D name={c.icon} size={44} glow={i % 2 ? 'teal' : 'gold'} />
              <div className="min-w-0">
                <p className="text-[14.5px] font-bold leading-snug">{c.title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--tg-text-3)]">{c.text}</p>
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="Har bir amal — sizning ruxsatingiz bilan">
        <Row icon={Eye} tone="sky" label="Koʻrish — soʻramasdan" hint="Kompyuter haqidagi maʼlumot va papkalar roʻyxati faqat oʻqiladi, hech narsa oʻzgarmaydi." />
        <Row icon={ShieldCheck} tone="teal" label="Oʻzgartirish — faqat ruxsatingiz bilan" hint="Buyruq, fayl yoki sozlamadan oldin kompyuteringizning oʻz oynasida aynan nima qilinishi koʻrsatiladi. «Rad etish» — doim birinchi tanlov." />
        <Row icon={Ban} tone="red" label="Xavfli amallar — umuman yoʻq" hint="Diskni oʻchirish, antivirusni oʻchirish, parol, brauzer va Telegram maʼlumotlariga kirish bloklangan. Har bir amal jurnalga yoziladi." />
        <Row icon={Lock} tone="gold" label="Kompyuter rejimi — Pro, Max va Ultra’da" hint="Ilovaning oʻzi bepul: Chat va boshqa imkoniyatlar tarifingizga koʻra ishlaydi." href="/tariflar" />
      </Section>

      <section id="barcha" className="scroll-mt-24">
        <Section title="Barcha versiyalar" hint={!ready ? 'Fayllar tayyorlanmoqda' : release?.version ? `Versiya ${release.version}${release.publishedAt ? ` · ${new Date(release.publishedAt).toLocaleDateString('ru-RU')}` : ''}` : 'Eng soʻnggi versiya'}>
          {rows.map((r) => (
            <Row
              key={r.key}
              icon={r.icon}
              tone={r.key === primaryKey ? 'teal' : 'slate'}
              label={r.label}
              hint={`${r.hint}${size(r.key) ? ` · ${size(r.key)}` : ''}`}
              href={ready ? urls[r.key] : undefined}
              external={false}
              disabled={!ready}
              right={ready ? <Download size={16} className="flex-shrink-0 text-[var(--tg-text-3)]" /> : <Badge tone="slate">tez orada</Badge>}
            />
          ))}
        </Section>
      </section>

      <Section title={`Oʻrnatish — ${installOs === 'mac' ? 'macOS' : installOs === 'linux' ? 'Linux' : 'Windows'}`} plain>
        <Card className="p-5">
          <ol className="space-y-3">
            {INSTALL[installOs].map((s, i) => (
              <li key={s} className="flex gap-3 text-[13.5px] leading-relaxed text-[var(--tg-text-2)]">
                <span className="tg-step-num">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--tg-text-3)]">
            <Info size={14} className="mt-0.5 flex-shrink-0" /> Ilova ochilgach, hisobingizga kiring: Google bilan — brauzer orqali bir marta tasdiqlanadi; email bilan — toʻgʻridan-toʻgʻri.
          </p>
        </Card>
      </Section>

      <section id="telefon" className="scroll-mt-24">
        <Section title="Telefon uchun" hint="Telefonda Chat, ovoz, rasm va boshqa imkoniyatlar ishlaydi. Kompyuter rejimi — faqat kompyuter ilovasida." plain>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="p-5">
              <p className="flex items-center gap-2 text-[15px] font-bold">
                <Smartphone size={17} className="text-[var(--tg-neon)]" /> Android
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-[var(--tg-text-3)]">
                Play Market’da tez orada. Hozircha Chrome’da toshkentgpt.uz ni oching → ⋮ menyu → «Ilovani oʻrnatish» — ilova kabi alohida belgi bilan ochiladi.
              </p>
              {installEvt && !installed && (
                <button
                  type="button"
                  onClick={async () => {
                    installEvt.prompt();
                    const r = await installEvt.userChoice.catch(() => null);
                    if (r?.outcome === 'accepted') setInstalled(true);
                    setInstallEvt(null);
                  }}
                  className="tg-btn tg-btn-primary mt-4 h-10 px-4 text-[13.5px]"
                >
                  <Download size={15} /> <span className="relative">Hozir oʻrnatish</span>
                </button>
              )}
              {installed && <p className="mt-3 text-[13px] font-semibold text-[var(--tg-neon)]">Oʻrnatildi ✓</p>}
            </Card>
            <Card className="p-5">
              <p className="flex items-center gap-2 text-[15px] font-bold">
                <Apple size={17} className="text-[var(--tg-gold)]" /> iPhone va iPad
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-[var(--tg-text-3)]">
                Safari’da toshkentgpt.uz ni oching → pastdagi «Ulashish» tugmasi → «Bosh ekranga» (Add to Home Screen). App Store versiyasi keyinroq.
              </p>
            </Card>
          </div>
        </Section>
      </section>

      <p className="flex flex-wrap items-center justify-center gap-x-2 px-2 text-center text-[12.5px] text-[var(--tg-text-4)]">
        Savollar boʻlsa — <Link href="/yordam" className="underline underline-offset-2">Yordam markazi</Link>
        <ArrowRight size={12} aria-hidden="true" />
        <Link href="/code" className="underline underline-offset-2">
          Code rejimi
        </Link>
      </p>
    </PageShell>
  );
}
