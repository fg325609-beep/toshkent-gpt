'use client';
 
import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, HelpCircle, Search, MessageSquare } from 'lucide-react';
import { PageShell, PageHero, Callout, EmptyState } from '@/components/ui/kit';
import { RevealBox } from '@/components/fx/reveal';
 
// ============================================================
// Yordam / FAQ — tez-tez so'raladigan savollar, "akkordeon" ko'rinishida.
// MATNNI TAHRIRLASH: savol/javoblarni xohlaganingizcha o'zgartiring yoki
// qo'shing.
// ============================================================
 
const FAQ = [
  {
    q: 'Chat va Code — farqi nima?',
    a: 'Chat — savol-javob, matn yozish, tarjima, rasm chizish va fayl tahlili; javobni server tayyorlaydi. Code esa ishni bajaradi: oddiy soʻz bilan yozasiz («Yuklamalar papkamni tartiblab ber», «Kafem uchun reklama videosi qil»), AI uni kompyuteringizning oʻzida, uning kuchi bilan qiladi. Kod bilish shart emas. Tepadagi «Chat | Code» tugmasi bilan almashtiriladi. Code Pro, Max va Ultra tariflarida ochiladi.',
  },
  {
    q: 'ToshkentGPT kompyuter ilovasi nima qiladi?',
    a: 'Kompyuter ilovasi (Windows, macOS, Linux — «Yuklab olish» sahifasida) Chat va Code’ni oʻz ichiga oladi. Ilovada Code kompyuterning butun kuchidan foydalanadi: AI kompyuteringizni tekshiradi («nega sekin?»), ilovalarni ochadi, dastur oʻrnatadi, sozlamalarni oʻzgartiradi, fayllarni tartiblaydi, loyiha yaratib ishga tushiradi va jadval boʻyicha oʻzi ishlaydigan agentlar yasaydi. Code’ga kirib, vazifani oddiy soʻz bilan yozasiz. Ilovasiz, brauzerning oʻzida ham video, oʻyin, hisob-kitob va tanlangan papka bilan ishlash mumkin. Pro, Max va Ultra tariflarida.',
  },
  {
    q: 'AI kompyuterimda oʻzboshimchalik qila oladimi?',
    a: 'Yoʻq. Koʻrish (tizim maʼlumoti, papkalar roʻyxati) soʻramasdan boʻladi, lekin har bir oʻzgartiruvchi amal — buyruq, fayl yozish, ilova yoki sozlamani ochish, agent yaratish — oldidan kompyuteringizning oʻz oynasida aynan nima qilinishi koʻrsatiladi va «Ruxsat berasizmi?» deb soʻraladi. Standart tugma — «Rad etish». Diskni oʻchirish, antivirusni oʻchirish, parol/brauzer/Telegram maʼlumotlariga kirish kabi xavfli amallar umuman bloklangan. Barcha amallar «ToshkentGPT/logs/amallar.log» jurnaliga yoziladi.',
  },
  {
    q: 'Agent nima va uni qanday oʻchiraman?',
    a: 'Agent — kompyuteringizda jadval boʻyicha oʻzi ishlaydigan kichik dastur: masalan har kuni 21:00 da hujjatlarning zaxira nusxasini oladi yoki har soatda diskdagi boʻsh joyni tekshiradi. ToshkentGPT yopiq boʻlsa ham ishlaydi (Windows Task Scheduler, macOS launchd, Linux cron). Code → chapdagi «Kompyuterim va agentlar» oynasida har birini sinab koʻrish yoki bir bosishda oʻchirish mumkin.',
  },
  {
    q: 'Ovozli yordamchini qanday yoqaman?',
    a: 'Kompyuter ilovasida (1.4.0 va undan yangi): Koʻrinish → «Ovozli yordamchi». Mikrofonni yoqasiz, unga ism qoʻyasiz va ismini uch marta aytib oʻrgatasiz. Keyin «ismi, telegramni och» yoki «ismi, soat beshda ukamga telefon qilishni eslat» deb ayting. Oddiy buyruqlar, eslatmalar va namoz vaqtlari hammaga ochiq, katta ishlar uchun Pro kerak. Istalgan payt ekran chetidagi sharchani bosib oʻchirasiz.',
  },
  {
    q: 'Telefonga ilova bormi?',
    a: 'Android uchun Play Market versiyasi tayyorlanmoqda. Hozircha telefonda toshkentgpt.uz ni oching: Android’da Chrome → ⋮ → «Ilovani oʻrnatish», iPhone’da Safari → «Ulashish» → «Bosh ekranga». Ilova kabi alohida belgi bilan ochiladi. Kompyuter rejimi faqat kompyuter ilovasida ishlaydi.',
  },
  {
    q: 'Kunlik xabar limiti nima va u qachon yangilanadi?',
    a: 'Har bir tarifda kunlik xabar soni cheklangan (Lite — 15, Pro — 60 va h.k.). Limit har kuni belgilangan vaqtda avtomatik yangilanadi. Joriy holatingizni pastdagi progress-chiziqda ko\'rasiz.',
  },
  {
    q: '/rasm buyrug\'i qanday ishlaydi?',
    a: 'Chatga "/rasm <nima chizish kerak>" deb yozing — masalan "/rasm gitara chalayotgan mushuk". Bot AI orqali shu tavsifga mos rasm chizib beradi.',
  },
  {
    q: 'Matnni ovozga qanday aylantiraman?',
    a: 'Chatga "/ovoz <matn>" deb yozing yoki oddiy qilib "... shu so\'zni ovozga aylantirib ber" deng — bot MP3 ovoz tayyorlaydi, chatning o\'zida tinglaysiz va yuklab olasiz. Erkak ovozi kerak bo\'lsa: "/ovoz erkak <matn>" yoki "erkak ovozida o\'qib ber". Ovoz matnning ma\'nosiga qarab hissiyot bilan (quvonch, hayajon, xotirjamlik) o\'qiladi. Chap paneldagi "Ovoz studiyasi"da ayol va erkak ovozlarni eshitib, tanlab olasiz. Telegram botda ham /ovoz ishlaydi.',
  },
  {
    q: 'O\'z ovozimni klonlasam bo\'ladimi?',
    a: 'Ha — "Ovoz studiyasi" → "Mening ovozim". Avval paket olasiz (10 ta klon ovozli audio — 50 000 so\'m; Pro va Ultra tariflariga kirmaydi), keyin ekrandagi matnni 15–30 soniya o\'qib yozasiz va bitta rozilik gapini aytasiz — bir daqiqada ovozingiz tayyor. So\'ng chatda "mening ovozimda o\'qib ber" yoki "/ovoz klon <matn>" deb yozing. Faqat o\'z ovozingizni klonlash mumkin; ovoz modelini istalgan vaqt o\'chirasiz.',
  },
  {
    q: '/prezentatsiya buyrug\'i qanday ishlaydi?',
    a: '"/prezentatsiya <mavzu>" deb yozsangiz, bot mavzu bo\'yicha to\'liq PowerPoint (.pptx) fayl tayyorlab, yuklab olish havolasini beradi.',
  },
  {
    q: 'PDF yoki boshqa fayl yuklay olamanmi?',
    a: 'Ha — 📎 tugmasi orqali PDF, Word (.docx), Excel (.xlsx) yoki oddiy matnli fayl yuklasangiz, bot uning mazmunini o\'qib, savollaringizga javob beradi. Telegram botga ham rasm yoki fayl yuborsangiz bo\'ladi.',
  },
  {
    q: 'Video yoki podkast yuklasam, bot uni koʻradimi?',
    a: 'Ha — 📎 orqali video/audio tashlang (GB\'lab bo\'lsa ham), bot uni "ko\'radi" va "eshitadi": mazmunini aytib beradi, savolga javob beradi. Katta fayl avval yuklanadi (foiz ko\'rinadi), keyin AI qayta ishlaydi.',
  },
  {
    q: 'Podkast → klip qanday ishlaydi?',
    a: 'Chap paneldagi "Podkast → klip" (yoki Telegram\'da /klip <havola>) — uzun video yoki YouTube havolasini bering. AI eng kuchli momentlarni topadi, 2 daqiqagacha kesadi, pauzalarni olib tashlaydi, yuzga qarab 9:16 kadrlaydi, so\'zma-so\'z subtitr va sarlavha qo\'yadi. Max va Ultra tariflarida.',
  },
  {
    q: 'Bot internetdan o\'zi qidiradimi?',
    a: 'Ha — Pro va undan yuqori tariflarda bot kerak bo\'lganda (kurs, yangilik, narx) o\'zi Google\'dan qidiradi va havolalarni o\'qiydi; javob ostida manbalar chiqadi. /qidir buyrug\'i bilan majburan qidirtirsangiz ham bo\'ladi.',
  },
  {
    q: '"Chuqur o\'ylash" nima?',
    a: 'Yozish maydonidagi 🧠 tugmasi yoqilsa, bot javob berishdan oldin ko\'proq "o\'ylaydi" — javob sekinroq, lekin murakkab savollar (matematika, kod, tahlil) uchun sifatliroq bo\'ladi.',
  },
  {
    q: 'Do\'stimni taklif qilsam, nima olaman?',
    a: 'Sozlamalar → "Do\'stlarni taklif qilish"dan shaxsiy havolangizni oling. Do\'stingiz shu havola orqali ro\'yxatdan o\'tsa, ikkalangiz ham 2 kunlik Pro tarif (kuniga 60 xabar) bepul olasiz.',
  },
  {
    q: 'Telegram orqali ham foydalansam bo\'ladimi?',
    a: 'Ha — Sozlamalar → "Telegram bilan bog\'lash"ni bosib, ochilgan botga o\'ting. Shundan keyin Telegram\'dagi hisobingiz saytdagi bilan bir xil profil va tarifni ishlatadi.',
  },
  {
    q: '"Men nimani o\'rganishim kerak?" nima uchun kerak?',
    a: 'Agar ma\'lum bir kasbda (masalan shifokor, yurist, buxgalter) ishlasangiz, shu bo\'limda kasbingizni yozib, hujjat yuklasangiz, bot o\'sha soha bo\'yicha maxsus tayyorlangan yordamchiga aylanadi.',
  },
  {
    q: 'Bot men haqimda nimalarni biladi va ularni ko\'ra olamanmi?',
    a: 'Ha — Sozlamalar → "Men haqimda nima bilasan?" bo\'limida bot siz haqingizda o\'rgangan barcha faktlarni ko\'rishingiz va xohlasangiz o\'chirishingiz mumkin.',
  },
  {
    q: 'Tarifni qanday sotib olaman?',
    a: 'Sozlamalar → "Tariflar"dan tarifni tanlang va Payme yoki Click orqali to\'lang — tarif to\'lovdan so\'ng bir necha soniyada avtomatik yoqiladi. Yoki "Kartaga o\'tkazma + chek": ko\'rsatilgan kartaga pul o\'tkazasiz, chek skrinshotini yuklaysiz — admin tasdiqlashi bilan (odatda bir necha daqiqa, 24 soatgacha) tarif o\'zi yoqiladi.',
  },
  {
    q: 'Telegram Stars bilan to\'lasa bo\'ladimi?',
    a: 'Ha — narx o\'sha, faqat ⭐ da: Telegram botda /tolov deb yozing va tarifni tanlang yoki saytda to\'lov oynasidagi «Telegram Stars»ni bosing. To\'lov Telegram ichida o\'tadi va tarif (yoki ovoz paketi) darhol yoqiladi. Muammo bo\'lsa botda /paysupport deb yozing.',
  },
  {
    q: 'Google Pay orqali to\'lasa bo\'ladimi?',
    a: 'Google Pay O\'zbekistonda hozircha asosan do\'konlarda kontaktsiz to\'lov uchun ishlaydi. Payme yoki Click to\'lov sahifasi Google Pay\'ni qo\'shsa, u bizda ham avtomatik ko\'rinadi. Hozircha Payme/Click orqali Uzcard, Humo, Visa va Mastercard bilan to\'lashingiz mumkin.',
  },
  {
    q: 'Suhbatlarim telefon va kompyuterda bir xil bo\'ladimi?',
    a: 'Ha — "Bulutda saqlash" yoqilgan bo\'lsa (standart), bir Google hisobi bilan kirgan barcha qurilmalaringizda tarix bir xil ko\'rinadi. Sozlamalardan o\'chirib qo\'yish yoki bulutdagi tarixni tozalash mumkin.',
  },
  {
    q: 'Uzun javob yarmida to\'xtab qolsa nima bo\'ladi?',
    a: 'Endi to\'xtamaydi: internet uzilsa yoki ilovadan chiqib ketsangiz ham javob serverda yozilaveradi — qaytganingizda davomi o\'zi chiqadi. Juda uzun javoblarda bot davomini avtomatik yozib, o\'sha xabarga qo\'shadi.',
  },
  {
    q: 'Suhbatni do\'stimga qanday yuboraman?',
    a: 'Chap paneldagi suhbat yonidagi "…" → "Havola bilan ulashish". Havola nusxalanadi — uni ochgan odam suhbatni ko\'radi (ToshkentGPT\'ga kirmasdan ham).',
  },
  {
    q: 'Xabarim yoki takliflarim bo\'lsa, qayerga yozaman?',
    a: 'Sozlamalar → "Shikoyat va takliflar" orqali to\'g\'ridan-to\'g\'ri yuboring — bevosita ishlab chiquvchiga yetadi.',
  },
];
 
function FaqItem({ item, isOpen, onToggle, index = 0 }) {
  return (
    <RevealBox className="tg-row" reveal="rise" delay={Math.min(index, 8) * 45}>
      <button type="button" onClick={onToggle} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left">
        <span className="text-[14.5px] font-medium text-[var(--tg-text-1)]">{item.q}</span>
        <ChevronDown size={16} className={`flex-shrink-0 text-[var(--tg-text-3)] transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <p className="px-4 pb-4 text-[13.5px] leading-relaxed text-[var(--tg-text-3)]">{item.a}</p>
        </div>
      </div>
    </RevealBox>
  );
}

export default function YordamPage() {
  const [openIndex, setOpenIndex] = useState(0);
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const items = q ? FAQ.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)) : FAQ;

  return (
    <PageShell title="Yordam" subtitle="Koʻp soʻraladigan savollar" back="/sozlamalar">
      <PageHero icon={HelpCircle} icon3d="yordam" tone="violet" title="Qanday yordam bera olamiz?" text="Savolingizni qidiring yoki roʻyxatdan tanlang." />

      <div className="relative">
        <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--tg-text-4)]" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpenIndex(0);
          }}
          placeholder="Masalan: toʻlov, ovoz, klip…"
          className="tg-input pl-10"
          aria-label="Savollardan qidirish"
        />
      </div>

      {items.length ? (
        <div className="tg-group">
          {items.map((item, i) => (
            <FaqItem key={item.q} item={item} index={i} isOpen={openIndex === i} onToggle={() => setOpenIndex(openIndex === i ? -1 : i)} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Search} icon3d="qidir" title="Hech narsa topilmadi" text="Boshqa soʻz bilan qidirib koʻring yoki bizga toʻgʻridan-toʻgʻri yozing." />
      )}

      <Callout icon={MessageSquare} tone="rose" title="Javob topilmadimi?">
        <Link href="/shikoyat" className="font-semibold text-[var(--tg-gold)] underline underline-offset-4">
          Shikoyat va takliflar
        </Link>{' '}
        orqali yozing — bevosita ishlab chiquvchiga yetadi.
      </Callout>
    </PageShell>
  );
}
