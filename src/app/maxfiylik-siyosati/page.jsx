'use client';

import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { PageShell, PageHero, Doc } from '@/components/ui/kit';

// ============================================================
// Maxfiylik siyosati — HAMMAGA OCHIQ sahifa (tizimga kirish shart emas),
// chunki Play Market va foydalanuvchilar ro'yxatdan o'tishdan OLDIN ham
// buni o'qiy olishlari kerak. v2.5.0: bulutda saqlash, ulashish havolalari
// va Payme/Click to'lovlari qo'shildi.
//
// Diqqat: bu yuridik maslahat emas — rasmiy ro'yxatdan o'tish uchun kerak
// bo'lsa, yuristga ko'rsatib tasdiqlatishni maslahat beramiz.
// ============================================================
const SECTIONS = [
  ['yigiladi', 'Qanday maʼlumotlar yigʻiladi'],
  ['ishlatiladi', 'Maʼlumotlar qanday ishlatiladi'],
  ['uchinchi', 'Uchinchi tomon xizmatlari'],
  ['nazorat', 'Maʼlumotlaringizni nazorat qilish'],
  ['xavfsizlik', 'Xavfsizlik'],
  ['yosh', 'Yosh chegarasi'],
  ['ozgarish', 'Oʻzgarishlar va bogʻlanish'],
];

export default function MaxfiylikSiyosatiPage() {
  return (
    <PageShell title="Maxfiylik siyosati" subtitle="Oxirgi yangilanish: 2027-yil yanvar" back="/sozlamalar">
      <PageHero
        icon={ShieldCheck} icon3d="himoya"
        tone="lime"
        title="Maxfiyligingiz — birinchi oʻrinda"
        text="Qanday maʼlumot yigʻilishi, qanday ishlatilishi va ular ustidan qanday nazorat qilishingiz mumkinligi haqida."
      />

      <nav className="tg-panel flex flex-wrap gap-1.5 p-3" aria-label="Mundarija">
        {SECTIONS.map(([id, label], i) => (
          <a key={id} href={`#${id}`} className="rounded-full border border-[var(--tg-border)] px-3 py-1 text-[12px] text-[var(--tg-text-2)] transition hover:border-[var(--tg-border-strong)] hover:bg-[var(--tg-hover)]">
            {i + 1}. {label}
          </a>
        ))}
      </nav>

      <Doc>
        <p>
          ToshkentGPT («biz», «xizmat») sizning maxfiyligingizni jiddiy qabul qiladi. Ushbu sahifa xizmatimizdan foydalanganingizda qanday
          maʼlumotlar yigʻilishini, ular qanday ishlatilishini va huquqlaringiz nimalardan iboratligini tushuntiradi.
        </p>

        <h2 id="yigiladi">1. Qanday maʼlumotlar yigʻiladi</h2>
        <ul>
          <li><strong>Hisob maʼlumotlari:</strong> Google orqali kirganingizda ism, email manzil va profil rasmingiz olinadi.</li>
          <li><strong>Suhbat tarixi:</strong> yozgan xabarlaringiz va AI javoblari xizmatni koʻrsatish uchun saqlanadi. «Bulutda saqlash» yoqilgan boʻlsa (standart), suhbatlar boshqa qurilmalaringizda ham koʻrinishi uchun serverimizda saqlanadi; uni Sozlamalardan oʻchirishingiz mumkin.</li>
          <li><strong>Profil faktlari:</strong> suhbat davomida aytgan ism, qiziqishlar kabi maʼlumotlar (shaxsiylashtirish uchun) — «Men haqimda nima bilasan?» sahifasida koʻrinadi va oʻchiriladi.</li>
          <li><strong>Yuklangan fayllar:</strong> rasm, video, PDF, Word yoki Excel mazmuni AI orqali tahlil qilinadi. Katta fayllar vaqtincha bulut omborida (Vercel Blob) saqlanadi.</li>
          <li><strong>Ulashilgan suhbatlar:</strong> «Havola bilan ulashish»ni bossangiz, oʻsha suhbatning matnli nusxasi 180 kun davomida havolani bilgan har kimga koʻrinadi.</li>
          <li><strong>Telegram (ixtiyoriy):</strong> Telegram hisobingizni bogʻlasangiz, Telegram ID raqamingiz email manzilingizga bogʻlanadi.</li>
          <li><strong>Toʻlovlar:</strong> tanlagan tarif, summa va toʻlov holati saqlanadi. Karta raqamingiz Payme yoki Click sahifasida kiritiladi — u BIZGA umuman yuborilmaydi va saqlanmaydi.</li>
        </ul>

        <h2 id="ishlatiladi">2. Maʼlumotlar qanday ishlatiladi</h2>
        <ul>
          <li>Sizga AI yordamida javob berish va suhbatni davom ettirish uchun;</li>
          <li>Xizmatni shaxsiylashtirish (ismingiz bilan murojaat, tanlagan tilingizda javob) uchun;</li>
          <li>Tarif, toʻlov va kunlik limitni nazorat qilish uchun;</li>
          <li>Xizmatni yaxshilash va texnik xatoliklarni tuzatish uchun.</li>
        </ul>
        <p>Maʼlumotlaringiz hech qachon sotilmaydi va reklama maqsadida uchinchi shaxslarga berilmaydi.</p>

        <h2 id="uchinchi">3. Uchinchi tomon xizmatlari</h2>
        <ul>
          <li><strong>Google</strong> — hisobga kirish; <strong>Google Gemini AI</strong> — suhbat, rasm, ovoz va fayl tahlili;</li>
          <li><strong>Anthropic (Claude AI)</strong> — Kod boʻlimidagi vazifalar va zaxira javoblar uchun; siz ruxsat bergan vazifada ekran rasmi ham AI’ga yuboriladi, lekin bizda saqlanmaydi;</li>
          <li><strong>Ovozli yordamchi (kompyuter ilovasi)</strong> — faqat oʻzingiz yoqsangiz ishlaydi. Mikrofon ovozi kompyuteringizning oʻzida tekshiriladi; yordamchining ismi (yoki unga juda oʻxshash soʻz) aytilmaguncha hech narsa yuborilmaydi va saqlanmaydi. Ismidan keyingi gap tushunilishi uchun serverimiz orqali AI’ga yuboriladi va ovozi saqlanmaydi. Eslatmalaringiz kompyuteringizda saqlanadi; buyruqni tushunish va ovoz bilan aytish uchun ularning matni ham AI’ga yuborilishi mumkin;</li>
          <li><strong>Kiruvchi xabarlarni ovoz bilan aytib berish (kompyuter ilovasi, ixtiyoriy)</strong> — yoqilsa, Telegram, WhatsApp, Viber, Instagram, Messenger, imo va SMS’dan kelgan bildirishnomalarni (kimdan va matnini) operatsion tizimning oʻz bildirishnoma roʻyxatidan oʻqiydi. Bularning barchasi faqat kompyuteringizning oʻzida, xotirada ishlanadi — bizning serverga yoki AI’ga yuborilmaydi; diskka faqat kunlik «nechta xabar kelgani» soni saqlanadi (matni emas). Telefon raqamlarining faqat oxirgi 4 ta raqami aytiladi. Xabarga javob yozish soʻralsa, buning uchun AI ishlatilsa, matn AI’ga yuboriladi — bu haqida har safar ruxsat soʻraladi;</li>
          <li><strong>Ekrandagi matnni oʻqish (kompyuter ilovasi, ixtiyoriy)</strong> — ovozli buyruq bilan soʻralgandagina, operatsion tizimning oʻz vositalari orqali ekrandagi matnni oʻqiydi (parol maydonlari hech qachon oʻqilmaydi). Bu butunlay kompyuteringizning oʻzida ishlaydi — hech qayerga, hatto bizning serverga ham yuborilmaydi;</li>
          <li><strong>Upstash (Redis)</strong> — maʼlumotlarni saqlash; <strong>Vercel</strong> — hosting va fayl ombori;</li>
          <li><strong>Payme, Click</strong> — onlayn toʻlovlar (ularning oʻz maxfiylik siyosatlari amal qiladi);</li>
          <li><strong>Telegram</strong> — botni ulasangiz, xabar almashish uchun;</li>
          <li><strong>Zaxira AI serverlari</strong> (masalan Groq) — asosiy AI vaqtincha ishlamay qolganda faqat matnli savolingizni qayta ishlash uchun.</li>
        </ul>

        <h2 id="ulangan">Ulangan xizmatlar (Gmail, Google Calendar, Google Drive, Notion)</h2>
        <p>
          Bu xizmatlarni faqat oʻzingiz ulaysiz. Xat, tadbir va hujjatlar siz bergan vazifani bajarish uchungina oʻqiladi: javob tayyorlash uchun AI’ga yuboriladi,
          bizning serverda saqlanmaydi, reklama uchun ishlatilmaydi va umumiy AI modellarini oʻqitishga berilmaydi. Ruxsat kaliti shifrlab saqlanadi;{' '}
          <Link href="/xizmatlar">Ulangan xizmatlar</Link> sahifasida uzsangiz, darhol oʻchiriladi. ToshkentGPT Google API’dan olgan maʼlumotlarni{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, jumladan
          Limited Use talablariga muvofiq ishlatadi.
        </p>

        <h2 id="nazorat">4. Maʼlumotlaringizni nazorat qilish</h2>
        <p>
          «Men haqimda nima bilasan?» sahifasida bot siz haqingizda bilgan barcha faktlarni koʻrishingiz va oʻchirishingiz, bulutdagi suhbatlar
          tarixini esa bir tugma bilan tozalashingiz mumkin. Hisobingizni butunlay oʻchirtirish uchun{' '}
          <Link href="/shikoyat">Shikoyat va takliflar</Link> sahifasi orqali bogʻlaning.
        </p>

        <h2 id="xavfsizlik">5. Xavfsizlik</h2>
        <p>
          Maʼlumotlar shifrlangan (HTTPS) ulanishlar orqali uzatiladi va sanoat standartidagi serverlarda saqlanadi. Toʻlov tizimlaridan kelgan
          xabarlar imzo/parol bilan tekshiriladi. Biroq internetdagi hech qanday tizim 100% xavfsiz emasligini yodda tuting.
        </p>

        <h2 id="yosh">6. Yosh chegarasi</h2>
        <p>
          Xizmat 13 yoshdan katta foydalanuvchilar uchun moʻljallangan. 18 yoshdan kichik boʻlsangiz, ota-onangiz yoki vasiyingiz roziligi bilan
          foydalanishingiz tavsiya etiladi.
        </p>

        <h2 id="ozgarish">7. Oʻzgarishlar va bogʻlanish</h2>
        <p>
          Ushbu siyosat vaqti-vaqti bilan yangilanishi mumkin — muhim oʻzgarishlar haqida ilova ichida xabar beramiz. Savollaringiz boʻlsa,{' '}
          <Link href="/shikoyat">Shikoyat va takliflar</Link> sahifasi orqali murojaat qiling.
        </p>
      </Doc>
    </PageShell>
  );
}
