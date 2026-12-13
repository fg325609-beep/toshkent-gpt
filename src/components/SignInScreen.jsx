'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { GoogleGlyph } from './icons/BrandIcons';
import GirihPattern from './GirihPattern';
import BrandMark from './BrandMark';

const CAPABILITIES = ['Suhbatlashadi', 'Rasm chizadi', 'Kod yozadi', 'Video va hujjat oʻqiydi', 'Podkastdan klip kesadi', 'Ovozda gapiradi'];

// ============================================================
// Kirish ekrani — foydalanuvchi hali tasdiqlanmagan bo'lsa shu ko'rinadi.
// Ikki usul bor: Google bilan bir bosishda kirish, yoki pastdagi "Email
// bilan kirish" havolasi orqali ochiladigan ism+email+parol formasi
// (ro'yxatdan o'tish / kirish). Ikkisi ham bir xil email bo'yicha hisobga
// ega bo'ladi (tg:profile:<email>), shuning uchun bitta email bilan
// avval Google, keyin parol orqali kirish ham, aksincha ham ishlaydi.
// Bu SAYTNING BIRINCHI TAASSUROTI, shuning uchun logo/sarlavhadan tashqari
// nima qila olishini ham qisqacha ko'rsatib qo'yamiz.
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
    <div className="relative flex h-dvh flex-col items-center justify-center overflow-hidden bg-[var(--tg-bg)] px-6 text-center">
      <div className="tg-aurora" />
      <GirihPattern />
      <div className="tg-pop-in relative z-10 flex w-full flex-col items-center overflow-y-auto py-6">
        <div className="tg-splash-logo relative mb-1">
          <BrandMark size={104} variant="hero" />
        </div>
        <h1
          className="mt-5 text-2xl font-extrabold tracking-tight text-[var(--tg-text-1)]"
          style={{
            fontFamily: 'var(--font-display)',
            backgroundImage: 'linear-gradient(90deg, var(--tg-logo-grad-start), var(--tg-logo-grad-end))',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          ToshkentGPT&apos;ga xush kelibsiz
        </h1>
        <p className="mt-2 max-w-xs text-sm text-[var(--tg-text-3)]">
          Koʻcha tilida gaplashadigan, ishingga yordam beradigan sunʼiy intellekt yordamchi.
        </p>

        <div className="mt-5 flex max-w-xs flex-wrap items-center justify-center gap-x-2 gap-y-1.5">
          {CAPABILITIES.map((item, i) => (
            <span key={item} className="flex items-center gap-2">
              <span className="text-xs font-medium text-[var(--tg-text-2)]">{item}</span>
              {i < CAPABILITIES.length - 1 && <span className="h-1 w-1 rounded-full bg-[var(--tg-border-strong)]" />}
            </span>
          ))}
        </div>

        <button
          onClick={() => signIn('google')}
          className="mt-8 flex items-center gap-3 rounded-full bg-white px-6 py-3 text-sm font-semibold text-gray-900 shadow-lg transition hover:scale-[1.03] hover:bg-gray-100 active:scale-[0.98]"
        >
          <GoogleGlyph />
          Google bilan kirish
        </button>

        {!isEmailOpen && (
          <>
            <div className="mt-4 flex w-full max-w-[280px] items-center gap-3 text-[11px] text-[var(--tg-text-4)]">
              <span className="h-px flex-1 bg-[var(--tg-border)]" />
              yoki
              <span className="h-px flex-1 bg-[var(--tg-border)]" />
            </div>
            <button
              onClick={() => openEmailForm('login')}
              className="mt-4 text-sm font-semibold text-[var(--tg-text-2)] underline decoration-[var(--tg-border-strong)] underline-offset-4 transition hover:text-[var(--tg-text-1)]"
            >
              Email bilan kirish
            </button>
          </>
        )}

        {isEmailOpen && (
          <form onSubmit={handleSubmit} className="mt-5 w-full max-w-[280px] text-left">
            <div className="tg-seg mb-3">
              <button
                type="button"
                aria-pressed={mode === 'login'}
                onClick={() => openEmailForm('login')}
              >
                Kirish
              </button>
              <button
                type="button"
                aria-pressed={mode === 'signup'}
                onClick={() => openEmailForm('signup')}
              >
                Ro&apos;yxatdan o&apos;tish
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {mode === 'signup' && (
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ismingiz"
                  autoComplete="name"
                  className="tg-input"
                />
              )}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email manzilingiz"
                autoComplete="email"
                className="tg-input"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Parol"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                className="tg-input"
              />
            </div>

            {error && <p className="mt-2 text-xs font-medium text-[#F87171]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="mt-3 w-full rounded-full bg-[var(--tg-text-1)] px-6 py-3 text-sm font-semibold text-[var(--tg-bg)] shadow-lg transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
            >
              {loading ? 'Yuborilmoqda…' : mode === 'signup' ? "Ro'yxatdan o'tish" : 'Kirish'}
            </button>

            <button
              type="button"
              onClick={() => setMode('closed')}
              className="mt-3 w-full text-center text-xs font-medium text-[var(--tg-text-4)] underline-offset-4 hover:underline"
            >
              Google bilan kirishga qaytish
            </button>
          </form>
        )}

        {!isEmailOpen && <p className="mt-4 text-[11px] text-[var(--tg-text-4)]">Bepul boshlash mumkin — karta shart emas</p>}

        <div className="mt-6 flex items-center gap-3 text-[10px] text-[var(--tg-text-4)]">
          <Link href="/maxfiylik-siyosati" className="underline hover:text-[var(--tg-text-3)]">
            Maxfiylik siyosati
          </Link>
          <span>·</span>
          <Link href="/foydalanish-shartlari" className="underline hover:text-[var(--tg-text-3)]">
            Foydalanish shartlari
          </Link>
        </div>
      </div>
    </div>
  );
}
