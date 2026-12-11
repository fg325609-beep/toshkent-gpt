import { billingConfig } from '../../_lib/billing';
import { getSettings } from '../../_lib/settings';
import { starsEnabled } from '../../_lib/stars';
import { PAYMENT_CARD } from '../../../plans';

// GET /api/billing/methods — qaysi to'lov usullari yoqilganini aytadi (kalitlarni emas).
export const dynamic = 'force-dynamic';

export async function GET() {
  const cfg = billingConfig();
  const settings = await getSettings().catch(() => null);
  return Response.json(
    {
      payme: cfg.payme.enabled,
      paymeTest: cfg.payme.enabled && cfg.payme.test,
      click: cfg.click.enabled,
      card: PAYMENT_CARD,
      // v2.6.0: Telegram Stars (⭐ soni = so'mdagi narx / rate)
      stars: settings && starsEnabled(settings) ? { rate: settings.stars.rate } : null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
