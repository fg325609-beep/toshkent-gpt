'use client';

import Link from 'next/link';
import { FileCheck } from 'lucide-react';
import { PageShell, PageHero, Doc } from '@/components/ui/kit';

// ============================================================
// Foydalanish shartlari — hammaga ochiq sahifa (tizimga kirish shart emas).
// v2.5.0: yangi dizayn; Payme/Click onlayn to'lovlari qo'shildi.
// MUHIM: bu yuridik maslahat emas — rasmiy talab bo'lsa, yuristga
// ko'rsatib tasdiqlatish tavsiya etiladi.
// ============================================================
export default function FoydalanishShartlariPage() {
  return (
    <PageShell title="Foydalanish shartlari" subtitle="Oxirgi yangilanish: 2026-yil dekabr" back="/sozlamalar">
      <PageHero
        icon={FileCheck} icon3d="shartlar"
        tone="slate"
        title="Foydalanish shartlari"
        text="ToshkentGPT'dan foydalanish orqali siz quyidagi shartlarga rozilik bildirasiz. Iltimos, diqqat bilan oʻqing."
      />

      <Doc>
        <h2>1. Xizmat tavsifi</h2>
        <p>
          ToshkentGPT — sunʼiy intellekt asosidagi suhbat yordamchisi boʻlib, matnli va ovozli suhbat, internetdan qidiruv, rasm yaratish,
          hujjat va video tahlili, prezentatsiya tuzish, podkastdan klip tayyorlash va boshqa funksiyalarni taqdim etadi.
        </p>

        <h2>2. Hisob va masʼuliyat</h2>
        <ul>
          <li>Xizmatdan foydalanish uchun haqiqiy Google hisobingiz bilan kirishingiz kerak.</li>
          <li>Hisobingiz xavfsizligi uchun siz masʼulsiz.</li>
          <li>Noqonuniy, haqoratli yoki boshqalarga zarar yetkazadigan maqsadlarda foydalanish taqiqlanadi.</li>
          <li>Nomaqbul til ishlatgan foydalanuvchilarning hisobi ogohlantirishdan soʻng (takrorlansa) bloklanishi mumkin.</li>
        </ul>

        <h2>3. Sunʼiy intellekt javoblari haqida</h2>
        <p>
          AI javoblari har doim 100% aniq boʻlishi kafolatlanmaydi. Muhim qarorlar (tibbiy, huquqiy, moliyaviy va h.k.) uchun botning
          javobini yakuniy manba sifatida emas, faqat yordamchi vosita sifatida ishlating va zarur boʻlganda mutaxassisga murojaat qiling.
        </p>

        <h2>4. Tariflar va toʻlov</h2>
        <ul>
          <li>Lite tarif bepul, kunlik xabar limiti bilan taqdim etiladi.</li>
          <li>Pullik tariflar (Pro, Max, Pro Max) qoʻshimcha imkoniyatlar va yuqoriroq kunlik limit beradi; narxlar «Tariflar» sahifasida.</li>
          <li>Toʻlov <strong>Payme</strong> yoki <strong>Click</strong> orqali onlayn (tarif toʻlovdan soʻng avtomatik yoqiladi) yoki kartaga oʻtkazma orqali (admin tasdiqlaydi) amalga oshiriladi.</li>
          <li>Obuna avtomatik yechilmaydi: tarif muddati (1 oy) tugagach, hisob Lite tarifga qaytadi.</li>
          <li>Tarif yoqilgandan soʻng xizmat koʻrsatilgan hisoblanadi; qaytarish masalalari boʻyicha <Link href="/shikoyat">biz bilan bogʻlaning</Link>.</li>
        </ul>

        <h2>5. Kontent va mualliflik huquqi</h2>
        <p>
          AI yaratgan matn, rasm va prezentatsiyalardan shaxsiy va tijorat maqsadlarida foydalanishingiz mumkin. Biroq boshqa shaxslarning
          mualliflik huquqini buzadigan kontent yaratish uchun xizmatdan foydalanish taqiqlanadi. Ulashilgan suhbat havolasi uchun mazmuni
          bilan siz javobgarsiz.
        </p>

        <h2>6. Xizmatning oʻzgarishi</h2>
        <p>
          Xizmat funksiyalari, tariflari yoki narxlari xabardor qilingan holda oʻzgartirilishi mumkin. Xizmatni istalgan vaqt toʻxtatish
          yoki cheklash huquqini oʻzimizda saqlab qolamiz.
        </p>

        <h2>7. Javobgarlikni cheklash</h2>
        <p>Xizmat «bor holicha» taqdim etiladi. Biz AI javoblaridan kelib chiqadigan har qanday zarar uchun javobgar emasmiz.</p>

        <h2>8. Bogʻlanish</h2>
        <p>
          Savollaringiz boʻlsa, <Link href="/shikoyat">Shikoyat va takliflar</Link> sahifasi orqali murojaat qiling. Maxfiylik siyosatimiz
          bilan <Link href="/maxfiylik-siyosati">shu yerda</Link> tanishishingiz mumkin.
        </p>
      </Doc>
    </PageShell>
  );
}
