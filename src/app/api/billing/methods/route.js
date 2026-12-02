import { billingConfig } from '../../_lib/billing';
import { PAYMENT_CARD } from '../../../plans';

// GET /api/billing/methods — qaysi to'lov usullari yoqilganini aytadi (kalitlarni emas).
export const dynamic = 'force-dynamic';

export async function GET() {
  const cfg = billingConfig();
  return Response.json(
    {
      payme: cfg.payme.enabled,
      paymeTest: cfg.payme.enabled && cfg.payme.test,
      click: cfg.click.enabled,
      card: PAYMENT_CARD,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
