import { auth } from '@/auth';
import { getOrder } from '../../_lib/billing';

// GET /api/billing/order?id= — buyurtma holati (faqat egasiga). To'lov sahifasidan
// qaytgach brauzer shu orqali "to'landi"ni kutadi.
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });
  const order = await getOrder(new URL(req.url).searchParams.get('id'));
  if (!order || order.email !== email.toLowerCase()) return Response.json({ status: 'unknown' }, { status: 404 });
  const { id, plan, planName, amount, provider, status, createdAt, paidAt } = order;
  return Response.json({ id, plan, planName, amount, provider, status, createdAt, paidAt }, { headers: { 'Cache-Control': 'no-store' } });
}
