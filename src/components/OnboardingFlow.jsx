'use client';

import { User, ArrowRight, ArrowLeft, Check } from 'lucide-react';
import Constellation from './fx/Constellation';
import TypeText from './fx/TypeText';
import { Icon3D, OrbitStreak, Sparkles } from './fx/effects';

// ============================================================
// Ro'yxatdan o'tishdagi tanishuv — Google bilan birinchi marta kirgandan keyin
// ism (va ixtiyoriy familiya) so'raladi. Natija profilga (demak, "xotira"ga) yoziladi.
// Ota komponent (page.jsx) barcha state'ni ushlaydi, bu yerga faqat props keladi.
// v2.8.0: kirish sahifasi bilan bir uslubda — yulduzlar turkumi, orbitali
// avatar, harfma-harf yoziladigan sarlavha, shisha karta.
// ============================================================
export default function OnboardingFlow({
  step,
  ism,
  familiya,
  userImage,
  onIsmChange,
  onFamiliyaChange,
  onNext,
  onBack,
  onFinish,
  onSkip,
}) {
  function handleStep1Submit(e) {
    e.preventDefault();
    if (ism.trim()) onNext();
  }

  function handleStep2Submit(e) {
    e.preventDefault();
    onFinish();
  }

  const inputCls =
    'tg-input mt-5 h-12 text-center text-[15px] focus:shadow-[0_0_0_1px_color-mix(in_srgb,var(--tg-neon)_30%,transparent),0_0_26px_-8px_var(--tg-neon)]';

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[var(--tg-bg)] px-5 text-center">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="tg-aurora" />
        <Constellation density={0.7} />
        <div className="tg-vignette" />
      </div>

      <div className="relative z-10 flex w-full max-w-sm flex-col items-center">
        <OrbitStreak className="tg-zoom h-[120px] w-[170px]" rx={46} ry={18} tilt={-12} duration={5} color="gold" showTrack={false}>
          <div className="flex h-[120px] items-center justify-center">
            {userImage ? (
              <img src={userImage} alt="" className="h-[76px] w-[76px] rounded-full border-2 border-[rgba(246,200,96,0.55)] object-cover shadow-[0_0_30px_-6px_rgba(246,200,96,0.6)]" />
            ) : (
              <span className="flex h-[76px] w-[76px] items-center justify-center rounded-full border border-[rgba(246,200,96,0.35)] bg-[rgba(246,200,96,0.1)] shadow-[0_0_30px_-8px_rgba(246,200,96,0.6)]">
                <User size={30} className="text-[var(--tg-gold-hi)]" />
              </span>
            )}
          </div>
        </OrbitStreak>

        <div className="tg-glass-card tg-in-3d mt-4 w-full p-6" style={{ '--d': '200ms' }}>
          {step === 1 ? (
            <form key="s1" onSubmit={handleStep1Submit} className="w-full">
              <div className="mx-auto mb-1 flex justify-center">
                <Icon3D name="suhbat" size={46} glow="teal" enter="tg-zoom" delay={350} priority />
              </div>
              <h1 className="text-[24px] font-extrabold tracking-tight text-[var(--tg-text-1)]" style={{ fontFamily: 'var(--font-display)' }}>
                <TypeText segments={[{ text: 'Tanishib ' }, { text: 'olaylik!', className: 'tg-grad-gold' }]} delay={420} speed={45} />
              </h1>
              <p className="tg-in mt-2 text-sm text-[var(--tg-text-3)]" style={{ '--d': '700ms' }}>
                Sizni qanday chaqiray, jigar?
              </p>
              <input autoFocus value={ism} onChange={(e) => onIsmChange(e.target.value)} placeholder="Ismingiz" maxLength={40} className={inputCls} />
              <button type="submit" disabled={!ism.trim()} className="tg-cta mt-4 h-12 w-full text-[14.5px]">
                <span className="tg-cta-shine" />
                <span className="relative">Davom etish</span>
                <ArrowRight size={16} className="relative" />
              </button>
              <button
                type="button"
                onClick={onSkip}
                className="mt-3 text-[11.5px] text-[var(--tg-text-4)] underline underline-offset-2 hover:text-[var(--tg-text-2)]"
              >
                Hozircha oʻtkazib yuborish
              </button>
            </form>
          ) : (
            <form key="s2" onSubmit={handleStep2Submit} className="w-full">
              <div className="relative mx-auto mb-1 flex w-fit justify-center">
                <Sparkles count={7} seed={5} className="-inset-3" />
                <Icon3D name="bayram" size={46} glow="gold" enter="tg-zoom" priority />
              </div>
              <h1 className="text-[24px] font-extrabold tracking-tight text-[var(--tg-text-1)]" style={{ fontFamily: 'var(--font-display)' }}>
                <TypeText segments={[{ text: 'Rahmat, ' }, { text: `${ism.trim()}!`, className: 'tg-grad-gold' }]} delay={120} speed={40} />
              </h1>
              <p className="tg-in mt-2 text-sm text-[var(--tg-text-3)]" style={{ '--d': '400ms' }}>
                Familiyangizni ham qoldirasizmi? (ixtiyoriy)
              </p>
              <input autoFocus value={familiya} onChange={(e) => onFamiliyaChange(e.target.value)} placeholder="Familiyangiz" maxLength={40} className={inputCls} />
              <button type="submit" className="tg-cta mt-4 h-12 w-full text-[14.5px]">
                <span className="tg-cta-shine" />
                <Check size={16} className="relative" />
                <span className="relative">Boshlaymiz</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="mt-3 flex w-full items-center justify-center gap-1 text-[11.5px] text-[var(--tg-text-4)] hover:text-[var(--tg-text-2)]"
              >
                <ArrowLeft size={12} />
                Orqaga
              </button>
            </form>
          )}
        </div>

        <div className="mt-5 flex items-center gap-1.5">
          <span className={`h-1.5 rounded-full transition-all duration-500 ${step === 1 ? 'w-6 bg-[var(--tg-gold-hi)] shadow-[0_0_10px_var(--tg-gold-hi)]' : 'w-1.5 bg-[var(--tg-border-strong)]'}`} />
          <span className={`h-1.5 rounded-full transition-all duration-500 ${step === 2 ? 'w-6 bg-[var(--tg-gold-hi)] shadow-[0_0_10px_var(--tg-gold-hi)]' : 'w-1.5 bg-[var(--tg-border-strong)]'}`} />
        </div>
      </div>
    </div>
  );
}
