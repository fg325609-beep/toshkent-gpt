'use client';

import { useEffect, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Mail, Lock, User, ArrowLeft, Loader2 } from 'lucide-react';
import { GoogleGlyph } from './icons/BrandIcons';
import BrandMark from './BrandMark';
import TypeText from './fx/TypeText';
import Constellation from './fx/Constellation';
import { Icon3D, OrbitStreak } from './fx/effects';

// Logotip atrofida "suzib" yuradigan imkoniyatlar (3D ikonkalar) —
// kompyuterda logotip atrofida, telefonda pastda ro'yxat bo'lib turadi.
const CAPABILITIES = [
  { icon: 'suhbat', label: 'Suhbatlashadi' },
  { icon: 'rasm', label: 'Rasm chizadi' },
  { icon: 'kod', label: 'Kod yozadi' },
  { icon: 'video', label: 'Video va hujjat oʻqiydi' },
  { icon: 'klip', label: 'Podkastdan klip kesadi' },
  { icon: 'ovoz', label: 'Ovozda gapiradi' },
];

// Logotip atrofidagi joylashuv (kompyuter): burchak (°) va masofa (%).
const ORBIT_SPOTS = [
  { a: -160, r: 50, s: 60 },
  { a: -100, r: 52, s: 56 },
  { a: -40, r: 50, s: 64 },
  { a: 18, r: 52, s: 58 },
  { a: 145, r: 50, s: 62 },
  { a: 200, r: 52, s: 56 },
];

// ============================================================
// Kirish ekrani (v2.8.0 — yangi dizayn, namuna videoga qarab).
// Foydalanuvchi hali tasdiqlanmagan bo'lsa shu ko'rinadi.
//
// Ikki usul bor: Google bilan bir bosishda kirish, yoki "Email bilan kirish"
// orqali ochiladigan ism+email+parol formasi (ro'yxatdan o'tish / kirish).
// Ikkisi ham bir xil email bo'yicha bitta hisobga ega bo'ladi.
// Bu SAYTNING BIRINCHI TAASSUROTI: harakatlanuvchi yulduzlar turkumi foni,
// neon orbitali logotip, harfma-harf yoziladigan sarlavha va 3D ikonkalar.
// ============================================================
export default function SignInScreen() {
  // 'closed' — faqat Google tugmasi va "Email bilan kirish" havolasi
  // 'login' / 'signup' — email formasi shu rejimda ochiq
  const [mode, setMode] = useState('closed');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  // v3.0.0: kompyuter ilovasida Google ichki oynada kirishga ruxsat bermaydi —
  // kirish tizim brauzeri orqali (/desktop/kirish) bo'ladi.
  const [isDesktop, setIsDesktop] = useState(false);
  const router = useRouter();
  useEffect(() => {
    setIsDesktop(Boolean(window.tgDesktop));
  }, []);

  const isEmailOpen = mode === 'login' || mode === 'signup';

  function openEmailForm(nextMode) {
    setError('');
    setMode(nextMode);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Email va parolni kiriting');
      return;
    }
    if (mode === 'signup' && name.trim().length < 2) {
      setError('Ismingizni kiriting');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), email: trimmedEmail, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error || "Ro'yxatdan o'tishda xatolik yuz berdi");
          setLoading(false);
          return;
        }
      }

      const result = await signIn('credentials', {
        email: trimmedEmail,
        password,
        redirect: false,
      });

      if (!result || result.error) {
        // v3.1.0: parol ko'p marta noto'g'ri terilgan — kirish vaqtincha yopiq.
        if (result?.code === 'locked') {
          setError('Juda koʻp notoʻgʻri urinish. Xavfsizlik uchun kirish 15 daqiqaga yopildi — keyinroq urinib koʻring.');
          setLoading(false);
          return;
        }
        setError(mode === 'signup' ? 'Roʻyxatdan oʻtildi, lekin kirishda xatolik. Qayta urinib koʻring.' : "Email yoki parol noto'g'ri");
        setLoading(false);
        return;
      }
      // Muvaffaqiyatli — useSession holati o'zi "authenticated"ga o'tadi,
      // bu ekran avtomatik yopiladi.
    } catch {
      setError("Internet aloqasida muammo bo'ldi, qayta urinib ko'ring");
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[var(--tg-bg)] text-[var(--tg-text-1)]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="tg-aurora" />
        <Constellation density={0.9} />
        <div className="tg-vignette" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-5 py-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14 lg:px-10">
        {/* ---------- Chap: brend va imkoniyatlar ---------- */}
        <section className="flex flex-col items-center text-center lg:items-start lg:text-left">
          {/* Logotip + orbitadagi 3D ikonkalar (kompyuterda) */}
          <div className="relative mb-6 flex h-[150px] w-[150px] items-center justify-center lg:mb-12 lg:ml-[130px] lg:h-[230px] lg:w-[230px]">
            <OrbitStreak className="tg-zoom flex h-full w-full items-center justify-center" rx={49} ry={22} tilt={-16} duration={6}>
              <div className="flex h-[150px] w-[150px] items-center justify-center lg:h-[230px] lg:w-[230px]">
                <BrandMark size={108} variant="hero" />
              </div>
            </OrbitStreak>
            {CAPABILITIES.map((c, i) => {
              const spot = ORBIT_SPOTS[i];
              const rad = (spot.a * Math.PI) / 180;
              return (
                <span
                  key={c.icon}
                  className="tg-zoom pointer-events-none absolute hidden lg:block"
                  style={{
                    left: `calc(50% + ${(Math.cos(rad) * spot.r * 1.9).toFixed(1)}% - ${spot.s / 2}px)`,
                    top: `calc(50% + ${(Math.sin(rad) * spot.r * 1.15).toFixed(1)}% - ${spot.s / 2}px)`,
                    '--d': `${500 + i * 110}ms`,
                  }}
                >
                  <Icon3D name={c.icon} size={spot.s} float glow={i % 2 ? 'teal' : 'gold'} alt="" priority />
                </span>
              );
            })}
          </div>

          <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight sm:text-[42px] lg:text-[52px]" style={{ fontFamily: 'var(--font-display)' }}>
            <TypeText segments={[{ text: 'ToshkentGPT’ga ' }, { text: 'xush kelibsiz', className: 'tg-grad-gold' }]} delay={350} speed={45} />
          </h1>
          <p className="tg-in mt-3 max-w-md text-[15px] leading-relaxed text-[var(--tg-text-2)]" style={{ '--d': '700ms' }}>
            Koʻcha tilida gaplashadigan, ishingga yordam beradigan sunʼiy intellekt yordamchi.
          </p>

          {/* Imkoniyatlar — telefonda ikonka bilan ro'yxat */}
          <ul className="mt-6 grid w-full max-w-md grid-cols-2 gap-2 sm:grid-cols-3 lg:hidden">
            {CAPABILITIES.map((c, i) => (
              <li
                key={c.icon}
                className="tg-glass-card tg-in flex items-center gap-2 rounded-2xl px-2.5 py-2 text-left text-[12px] font-medium text-[var(--tg-text-2)]"
                style={{ '--d': `${800 + i * 70}ms` }}
              >
                <Icon3D name={c.icon} size={28} glow={false} alt="" priority />
                <span className="leading-tight">{c.label}</span>
              </li>
            ))}
          </ul>
          <ul className="mt-7 hidden flex-wrap gap-x-3 gap-y-2 lg:flex">
            {CAPABILITIES.map((c, i) => (
              <li key={c.icon} className="tg-in flex items-center gap-2 text-[13px] font-medium text-[var(--tg-text-2)]" style={{ '--d': `${900 + i * 70}ms` }}>
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--tg-neon)] shadow-[0_0_8px_var(--tg-neon)]" />
                {c.label}
              </li>
            ))}
          </ul>
        </section>

        {/* ---------- O'ng: kirish kartasi ---------- */}
        <section className="tg-in-3d mx-auto w-full max-w-[400px]" style={{ '--d': '450ms' }}>
          <div className="tg-glass-card overflow-hidden p-6 sm:p-7">
            <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[rgba(69,225,208,0.14)] blur-3xl" />
            <div className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-[rgba(246,200,96,0.14)] blur-3xl" />

            <div className="relative">
              <p className="text-[20px] font-bold tracking-tight">{isEmailOpen ? (mode === 'signup' ? 'Hisob ochish' : 'Email bilan kirish') : 'Hisobingizga kiring'}</p>
              <p className="mt-1 text-[13px] text-[var(--tg-text-3)]">Bepul boshlash mumkin — karta shart emas</p>

              {!isEmailOpen && (
                <div className="mt-6 space-y-3">
                  <button
                    onClick={() => {
                      setGoogleBusy(true);
                      if (isDesktop) router.push('/desktop/kirish');
                      else signIn('google');
                    }}
                    className="group relative flex h-12 w-full items-center justify-center gap-3 overflow-hidden rounded-full bg-white text-[14.5px] font-semibold text-gray-900 shadow-[0_10px_30px_-12px_rgba(255,255,255,0.5)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-10px_rgba(69,225,208,0.55)] active:scale-[0.98]"
                  >
                    {googleBusy ? <Loader2 size={18} className="animate-spin" /> : <GoogleGlyph />}
                    {isDesktop ? 'Google bilan kirish (brauzer orqali)' : 'Google bilan kirish'}
                  </button>

                  <div className="flex items-center gap-3 py-1 text-[11px] text-[var(--tg-text-4)]">
                    <span className="h-px flex-1 bg-[var(--tg-border)]" />
                    yoki
                    <span className="h-px flex-1 bg-[var(--tg-border)]" />
                  </div>

                  <button
                    onClick={() => openEmailForm('login')}
                    className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--tg-glass-brd)] bg-[var(--tg-hover)] text-[14px] font-semibold text-[var(--tg-text-1)] transition hover:border-[color-mix(in_srgb,var(--tg-neon)_50%,transparent)] hover:shadow-[0_0_22px_-8px_var(--tg-neon)]"
                  >
                    <Mail size={17} className="text-[var(--tg-neon)]" />
                    Email bilan kirish
                  </button>
                </div>
              )}

              {isEmailOpen && (
                <form onSubmit={handleSubmit} className="tg-in mt-5 text-left" style={{ '--d': '0ms' }}>
                  <div className="tg-seg mb-3">
                    <button type="button" aria-pressed={mode === 'login'} onClick={() => openEmailForm('login')}>
                      Kirish
                    </button>
                    <button type="button" aria-pressed={mode === 'signup'} onClick={() => openEmailForm('signup')}>
                      Ro&apos;yxatdan o&apos;tish
                    </button>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {mode === 'signup' && (
                      <label className="relative block">
                        <User size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--tg-text-4)]" />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Ismingiz"
                          autoComplete="name"
                          className="tg-input pl-10"
                        />
                      </label>
                    )}
                    <label className="relative block">
                      <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--tg-text-4)]" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email manzilingiz"
                        autoComplete="email"
                        className="tg-input pl-10"
                      />
                    </label>
                    <label className="relative block">
                      <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--tg-text-4)]" />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Parol"
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        className="tg-input pl-10"
                      />
                    </label>
                  </div>

                  {error && <p className="mt-2.5 text-xs font-medium text-[#F87171]">{error}</p>}

                  <button type="submit" disabled={loading} className="tg-cta mt-4 h-12 w-full text-[14.5px]">
                    <span className="tg-cta-shine" />
                    {loading && <Loader2 size={17} className="relative animate-spin" />}
                    <span className="relative">{loading ? 'Yuborilmoqda…' : mode === 'signup' ? "Ro'yxatdan o'tish" : 'Kirish'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('closed')}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 text-center text-xs font-medium text-[var(--tg-text-3)] transition hover:text-[var(--tg-text-1)]"
                  >
                    <ArrowLeft size={13} />
                    Google bilan kirishga qaytish
                  </button>
                </form>
              )}

              <div className="mt-6 flex items-center justify-center gap-3 text-[11px] text-[var(--tg-text-4)]">
                <Link href="/maxfiylik-siyosati" className="underline underline-offset-2 hover:text-[var(--tg-text-2)]">
                  Maxfiylik siyosati
                </Link>
                <span aria-hidden="true">·</span>
                <Link href="/foydalanish-shartlari" className="underline underline-offset-2 hover:text-[var(--tg-text-2)]">
                  Foydalanish shartlari
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
