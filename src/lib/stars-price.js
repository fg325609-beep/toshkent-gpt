// ============================================================
// v2.6.0: Telegram Stars narxi — so'mdagi narxdan hisoblanadi, ya'ni
// mahsulot "o'z narxida" qoladi, faqat Stars bilan ham to'lash mumkin.
//   ⭐ soni = so'mdagi narx / kurs (1 ⭐ necha so'm), yuqoriga yaxlitlanadi.
// Kurs admin panelda (Sozlamalar → Telegram Stars) o'zgartiriladi.
// Bu fayl ham serverda, ham brauzerda ishlatiladi.
// ============================================================
export const DEFAULT_STAR_RATE = 200; // 1 ⭐ ≈ 200 so'm

export function starsFor(amountSom, rate) {
  const r = Number(rate) > 0 ? Number(rate) : DEFAULT_STAR_RATE;
  return Math.max(1, Math.ceil(Number(amountSom || 0) / r));
}
