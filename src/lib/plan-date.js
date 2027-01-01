// ============================================================
// v3.6.0: tarif muddati sanalari — doim Toshkent vaqti bilan (UTC+5, yozgi vaqt yo'q).
// Server UTC'da ishlaydi: oddiy setMonth() 31-yanvarga 1 oy qo'shsa 3-mart chiqarardi,
// kechasi 00:00–05:00 orasidagi to'lovlarda esa sana bir kunga surilardi.
// ============================================================
const SHIFT = 5 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

const local = (d) => new Date(new Date(d).getTime() + SHIFT);

/** Toshkent bo'yicha oyning kuni (1–31). */
export const dayOf = (d) => local(d).getUTCDate();

/**
 * Sanaga oy qo'shadi: soat-daqiqasi o'sha, kuni ham o'sha (1-yanvar → 1-fevral).
 * Oyda bunday kun bo'lmasa — oyning oxirgi kuni (31-yanvar → 28-fevral).
 * day — asl to'lov kuni: uzaytirilganda 28-fevral → yana 31-mart bo'ladi.
 */
export function addMonths(from, months, day) {
  const d = local(from);
  const want = day || d.getUTCDate();
  const r = new Date(d);
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(want, last));
  return new Date(r.getTime() - SHIFT).toISOString();
}

/** "1-fevral" (boshqa yil bo'lsa — "1-fevral 2028"). */
export function uzDay(iso, now = Date.now()) {
  const d = local(iso);
  const year = d.getUTCFullYear();
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}${year === local(now).getUTCFullYear() ? '' : ` ${year}`}`;
}

/** "14:30" — Toshkent vaqti. */
export const uzClock = (iso) => local(iso).toISOString().slice(11, 16);

/** Tugashigacha necha kalendar kun: 0 — bugun, 1 — ertaga. */
export const daysLeft = (iso, now = Date.now()) => Math.floor(local(iso).getTime() / DAY) - Math.floor(local(now).getTime() / DAY);

/** Tarif qachongacha: "1-fevral kunigacha" / "Ertaga soat 14:30 da tugaydi". */
export function untilText(iso, now = Date.now()) {
  const n = daysLeft(iso, now);
  if (n <= 0) return `Bugun soat ${uzClock(iso)} da tugaydi`;
  if (n === 1) return `Ertaga soat ${uzClock(iso)} da tugaydi`;
  if (n === 2) return `2 kun qoldi, ${uzDay(iso, now)} kuni tugaydi`;
  return `${uzDay(iso, now)} kunigacha`;
}
