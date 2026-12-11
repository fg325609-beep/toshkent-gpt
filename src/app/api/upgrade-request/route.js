import { auth } from '@/auth';
import { createManualRequest, getRequest, publicRequest } from '../_lib/payments';

// ============================================================
// Karta orqali to'lov so'rovi (v2.6.0: chek rasmi bilan).
//   POST { plan: 'pro'|'max'|'promax' }  yoki  { product: 'voice' }
//        + receipt: "data:image/jpeg;base64,..." (ixtiyoriy, tavsiya etiladi)
//   GET  ?id=<so'rov ID> — o'z so'rovining holati (pending/approved/rejected)
// Admin Telegram'da ✅/❌ tugmasi bilan yoki /admin sahifasida tasdiqlaydi.
// ============================================================
export const maxDuration = 30;

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) {
    return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  try {
    const request = await createManualRequest({
      email,
      name: session.user.name || null,
      plan: body?.plan,
      product: body?.product === 'voice' ? 'voice' : undefined,
      receipt: typeof body?.receipt === 'string' ? body.receipt : null,
    });
    return Response.json({ ok: true, id: request.id, request: publicRequest(request) });
  } catch (err) {
    const status = err?.status || 500;
    if (status >= 500) console.error("To'lov so'rovi xatosi:", err);
    return Response.json({ error: err?.message || "So'rov yuborilmadi" }, { status });
  }
}

export async function GET(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });
  const id = new URL(req.url).searchParams.get('id');
  const r = await getRequest(id);
  if (!r || r.email !== String(email).toLowerCase()) {
    return Response.json({ error: "So'rov topilmadi" }, { status: 404 });
  }
  return Response.json({ request: publicRequest(r) }, { headers: { 'Cache-Control': 'no-store' } });
}
