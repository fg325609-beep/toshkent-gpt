import { auth } from '@/auth';
import { billingConfig, createOrder, paymeCheckoutUrl, clickCheckoutUrl } from '../../_lib/billing';
import { PLANS } from '../../../plans';

// POST /api/billing/checkout { plan, provider: 'payme'|'click' } — buyurtma
// yaratadi va to'lov sahifasi havolasini qaytaradi. To'lovdan so'ng foydalanuvchi
// /tariflar?order=<id> ga qaytadi, tarif esa server tomonda avtomatik yoqiladi.
export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring' }, { status: 401 });

  const { plan, provider } = await req.json().catch(() => ({}));
  if (!PLANS[plan]?.paid) return Response.json({ error: "Noto'g'ri tarif" }, { status: 400 });

  const cfg = billingConfig();
  if (provider !== 'payme' && provider !== 'click') return Response.json({ error: "To'lov usuli noto'g'ri" }, { status: 400 });
  if (!cfg[provider].enabled) return Response.json({ error: `${provider === 'payme' ? 'Payme' : 'Click'} hali ulanmagan` }, { status: 400 });

  try {
    const order = await createOrder({ email, name: session.user.name, plan, provider });
    const origin = new URL(req.url).origin;
    const url = provider === 'payme' ? paymeCheckoutUrl(order, origin) : clickCheckoutUrl(order, origin);
    return Response.json({ orderId: order.id, url });
  } catch (err) {
    if (!err?.status) console.error('Checkout xatosi:', err);
    return Response.json({ error: err.message || "To'lovni boshlab bo'lmadi" }, { status: err?.status || 500 });
  }
}
