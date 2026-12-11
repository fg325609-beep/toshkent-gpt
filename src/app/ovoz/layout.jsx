// ============================================================
// "/ovoz" — Ovoz studiyasi (v2.6.0) uchun meta-ma'lumotlar.
// Sahifaning o'zi 'use client' bo'lgani uchun metadata shu layout'da.
// ============================================================
const TITLE = 'Ovoz studiyasi — matnni jonli ovozga aylantirish';
const DESCRIPTION =
  "Matnni ayol yoki erkak ovozida, maʼnosiga qarab hissiyot bilan oʻqitib MP3 oling. Oʻz ovozingizni klonlab, istalgan matnni oʻz ovozingizda eshiting.";

export const metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: true, follow: true },
  alternates: { canonical: 'https://toshkentgpt.uz/ovoz' },
  openGraph: {
    title: `${TITLE} · ToshkentGPT`,
    description: DESCRIPTION,
    url: 'https://toshkentgpt.uz/ovoz',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${TITLE} · ToshkentGPT`,
    description: DESCRIPTION,
  },
};

export default function Layout({ children }) {
  return children;
}
