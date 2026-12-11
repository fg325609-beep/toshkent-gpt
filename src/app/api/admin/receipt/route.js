import { auth } from '@/auth';
import { getReceipt } from '../../_lib/payments';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

// GET /api/admin/receipt?id=<so'rov ID> — to'lov cheki rasmi (faqat asosiy admin).
export async function GET(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!ADMIN_EMAIL || !email || email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    return Response.json({ error: "Ruxsat yo'q" }, { status: 403 });
  }
  const id = new URL(req.url).searchParams.get('id');
  const r = await getReceipt(id);
  if (!r?.data) return Response.json({ error: 'Chek topilmadi' }, { status: 404 });
  return new Response(Buffer.from(r.data, 'base64'), {
    headers: { 'Content-Type': r.mime || 'image/jpeg', 'Cache-Control': 'private, no-store' },
  });
}
