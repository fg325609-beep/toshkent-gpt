import Link from 'next/link';
import { PageShell, Card } from '@/components/ui/kit';
import { Icon3D } from '@/components/fx/effects';
import { RevealBox } from '@/components/fx/reveal';
 
// ============================================================
// SEO sahifasi — "ToshkentGPT nima?"
//
// MUHIM: bu sahifada 'use client' YO'Q — ya'ni u SERVER tomonda
// tayyor HTML bo'lib chiqadi. Saytning qolgan sahifalari brauzerda
// JavaScript orqali chiziladi, shuning uchun Google ularda matn
// ko'rmaydi. Bu sahifa esa Google uchun "o'qiladigan" matn beradi —
// odam "toshkent gpt" deb qidirganda topilishi uchun shu kerak.
// ============================================================
 
export const metadata = {
  title: 'ToshkentGPT nima? — oʻzbek tilida AI yordamchi',
  description:
    "ToshkentGPT — o'zbek tilida, ko'cha uslubida gaplashadigan sun'iy intellekt yordamchisi. Savol-javob, matn yozish, rasm va video yaratish, prezentatsiya tayyorlash imkoniyatlari bilan.",
  alternates: {
    canonical: 'https://toshkentgpt.uz/toshkentgpt-nima',
  },
};
 
const IMKONIYATLAR = [
  {
    sarlavha: 'Oʻzbek tilida suhbat',
    matn: "ToshkentGPT o'zbek tilini tushunadi va rasmiy emas, tirik, ko'cha uslubida javob beradi. Rus va ingliz tillarida ham gaplasha oladi.",
  },
  {
    sarlavha: 'Rasm yaratish',
    matn: "Tavsifni yozasiz — ToshkentGPT undan rasm chizib beradi. Masalan: «quyosh botayotgan Toshkent koʻchasi».",
  },
  {
    sarlavha: 'Video yaratish',
    matn: 'Yuklagan rasmingizni jonlantirib, qisqa video qilib beradi.',
  },
  {
    sarlavha: 'Prezentatsiya tayyorlash',
    matn: 'Mavzuni aytasiz — tayyor PowerPoint fayli qilib beradi.',
  },
  {
    sarlavha: 'Hujjat, rasm, video va audio',
    matn: 'PDF, Word, Excel, rasm, video va audio fayllarni (bir necha GB gacha) yuklab, ular haqida savol berishingiz mumkin — video va audioni ham koʻradi, eshitadi.',
  },
  {
    sarlavha: 'Podkast → klip',
    matn: 'Uzun podkastdan eng kuchli momentlarni topib, 2 daqiqagacha kesadi, soʻzma-soʻz subtitr va hook sarlavha qoʻyib, Reels/Shorts uchun tayyor qilib beradi.',
  },
  {
    sarlavha: 'Ovozli muloqot',
    matn: 'Yozish oʻrniga gapirishingiz, javobni esa ovozda eshitishingiz, istalgan matnni ayol yoki erkak ovozida — hissiyot bilan — MP3 ga aylantirishingiz, hatto oʻz ovozingizda oʻqitishingiz mumkin.',
  },
  {
    sarlavha: 'Internetdan qidiruv',
    matn: 'Yangiliklar, narxlar, kurslar — kerak boʻlsa oʻzi qidiradi va manbalarini koʻrsatadi.',
  },
  {
    sarlavha: 'Hamma qurilmada bir xil',
    matn: 'Suhbatlar tarixi bulutda saqlanadi: telefon va kompyuterda bir xil. Javob esa ilovadan chiqib ketsangiz ham yozilaveradi.',
  },
];

// v2.8.0: har bir imkoniyat uchun 3D ikonka (public/3d, MIT litsenziyali Fluent 3D).
const ICONS_3D = ['suhbat', 'rasm', 'video', 'prezentatsiya', 'fayllar', 'klip', 'ovoz', 'qidir', 'havola'];
const GLOWS = ['gold', 'teal', 'violet', 'teal', 'gold', 'teal', 'violet', 'teal', 'gold'];
 
const SAVOLLAR = [
  {
    savol: 'ToshkentGPT bepulmi?',
    javob:
      "Ha, asosiy imkoniyatlari bepul. Kuchliroq modellar va rasm/video yaratish kabi qoʻshimcha funksiyalar uchun Pro, Max va Pro Max tariflari mavjud.",
  },
  {
    savol: 'ToshkentGPTdan qanday foydalanaman?',
    javob:
      "Saytga kiring va Google hisobingiz bilan roʻyxatdan oʻting — shundan soʻng darhol yozishni boshlashingiz mumkin. Telefonga ilova sifatida ham oʻrnatiladi.",
  },
  {
    savol: 'ToshkentGPT kim tomonidan yaratilgan?',
    javob:
      "ToshkentGPT — Oʻzbekistonda, oʻzbek tilida soʻzlashuvchi foydalanuvchilar uchun yaratilgan AI yordamchi. Muallif: Farhod Gʻofurov.",
  },
  {
    savol: 'Telegram orqali ishlatsa boʻladimi?',
    javob:
      'Ha, ToshkentGPT Telegram boti orqali ham ishlaydi — hisobingizni bogʻlab, xuddi saytdagidek suhbatlashishingiz mumkin.',
  },
];
 
export default function ToshkentGptNimaPage() {
  return (
    <PageShell title="ToshkentGPT nima?" subtitle="Oʻzbek tilida AI yordamchi" back="/" width="lg">
      <section className="pt-2 text-center">
        <Icon3D name="robot" size={96} glow="teal" float priority enter="tg-zoom" className="mx-auto mb-3" />
        <h1 className="text-[30px] font-extrabold leading-tight tracking-tight sm:text-[40px]">
          <span className="tg-gradient-text">ToshkentGPT nima?</span>
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--tg-text-2)]">
          <b>ToshkentGPT</b> — oʻzbek tilida gaplashadigan sunʼiy intellekt (AI) yordamchisi. U quruq, kitobiy tilda emas, balki tirik, samimiy
          va hazilkash toshkentcha uslubda javob beradi. Savolingizga javob topish, matn yozish, rasm va video yaratish, prezentatsiya
          tayyorlash — hammasi bitta joyda.
        </p>
        <p className="mx-auto mt-3 max-w-2xl text-[14px] leading-relaxed text-[var(--tg-text-3)]">
          Brauzerda ham, telefonda ilova sifatida ham ishlaydi — Google hisobingiz bilan kirish kifoya.
        </p>
        <Link href="/" className="tg-btn tg-btn-primary mt-6 inline-flex h-12 px-6 text-[15px]">
          <span className="relative">ToshkentGPT bilan suhbatni boshlash</span>
        </Link>
      </section>

      <section>
        <h2 className="mb-4 text-[20px] font-bold">ToshkentGPT nimalar qila oladi?</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {IMKONIYATLAR.map((item, i) => (
            <Card
              key={item.sarlavha}
              interactive
              className="flex gap-3.5 p-4"
              // Ekranga kirganda ustun bo'yicha birin-ketin chiqadi (AOS uslubi).
              reveal="fade-up"
              revealDelay={(i % 3) * 90}
            >
              <Icon3D name={ICONS_3D[i % ICONS_3D.length]} size={46} glow={GLOWS[i % GLOWS.length]} />
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold">{item.sarlavha}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--tg-text-3)]">{item.matn}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-[20px] font-bold">Koʻp beriladigan savollar</h2>
        <div className="tg-group">
          {SAVOLLAR.map((item, i) => (
            <RevealBox key={item.savol} className="px-5 py-4" reveal="rise" delay={i * 60}>
              <h3 className="text-[15px] font-semibold">{item.savol}</h3>
              <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">{item.javob}</p>
            </RevealBox>
          ))}
        </div>
      </section>

      <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2 border-t border-[var(--tg-border)] pt-6 text-[13px] text-[var(--tg-text-3)]">
        <Link href="/" className="hover:text-[var(--tg-text-1)]">
          Bosh sahifa
        </Link>
        <Link href="/yordam" className="hover:text-[var(--tg-text-1)]">
          Yordam
        </Link>
        <Link href="/tariflar" className="hover:text-[var(--tg-text-1)]">
          Tariflar
        </Link>
        <Link href="/maxfiylik-siyosati" className="hover:text-[var(--tg-text-1)]">
          Maxfiylik siyosati
        </Link>
        <Link href="/foydalanish-shartlari" className="hover:text-[var(--tg-text-1)]">
          Foydalanish shartlari
        </Link>
      </nav>

      {/* Google savol-javoblarni qidiruv natijalarida koʻrsatishi uchun. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: SAVOLLAR.map((item) => ({
              '@type': 'Question',
              name: item.savol,
              acceptedAnswer: { '@type': 'Answer', text: item.javob },
            })),
          }),
        }}
      />
    </PageShell>
  );
}
