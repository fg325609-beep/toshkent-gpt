import { auth } from '@/auth';
import { approveRequest, rejectRequest } from '../../_lib/payments';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

// POST { id, months }              — tasdiqlash (tarif: oylar soni; ovoz paketi: kreditlar)
// POST { id, action: 'reject' }    — rad etish
export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;

  if (!ADMIN_EMAIL) {
    return Response.json({ error: 'ADMIN_EMAIL sozlanmagan' }, { status: 500 });
  }
  if (!email || email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  }

  const { id, months, action, reason } = await req.json().catch(() => ({}));
  if (!id) {
    return Response.json({ error: "So'rov ID kerak" }, { status: 400 });
  }

  try {
    const res =
      action === 'reject'
        ? await rejectRequest(id, { by: email, reason, via: 'admin' })
        : await approveRequest(id, { months, by: email, via: 'admin' });
    if (res.busy) return Response.json({ error: 'Bu soʻrov hozir boshqa joyda bajarilmoqda — biroz kuting.' }, { status: 409 });
    if (res.notFound) return Response.json({ error: "So'rov topilmadi" }, { status: 404 });
    if (res.rejected) return Response.json({ error: "Bu so'rov avval rad etilgan" }, { status: 409 });
    return Response.json({ ok: true, already: Boolean(res.already), request: res.request, credits: res.credits ?? null });
  } catch (err) {
    console.error('Tasdiqlashda xato:', err);
    return Response.json({ error: err?.message || 'Xatolik' }, { status: 500 });
  }
}
