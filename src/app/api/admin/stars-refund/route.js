import { auth } from '@/auth';
import { refundStarsOrder, StarsError } from '../../_lib/stars';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

// v2.6.0: POST { id } — Telegram Stars to'lovini qaytarish (faqat ADMIN_EMAIL).
// Yulduzlar foydalanuvchiga Telegram orqali qaytadi, berilgan tarif oyi / ovoz kreditlari olib qo'yiladi.
export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!ADMIN_EMAIL) return Response.json({ error: 'ADMIN_EMAIL sozlanmagan' }, { status: 500 });
  if (!email || email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const { id } = await req.json().catch(() => ({}));
  if (!id) return Response.json({ error: 'Buyurtma ID kerak' }, { status: 400 });
  try {
    const res = await refundStarsOrder(String(id), { by: email });
    return Response.json({ ok: true, already: Boolean(res.already), order: res.order });
  } catch (err) {
    if (!(err instanceof StarsError)) console.error('[stars] qaytarishda xato:', err);
    return Response.json({ error: err?.message || 'Xatolik' }, { status: err?.status || 500 });
  }
}
