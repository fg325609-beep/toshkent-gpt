import { handlePaymeRequest } from '../../_lib/billing';

// POST /api/billing/payme — Payme Merchant API (JSON-RPC). Payme kabinetida
// "Endpoint URL" sifatida shu manzil ko'rsatiladi. Javob doim HTTP 200.
export async function POST(req) {
  const bodyText = await req.text();
  const out = await handlePaymeRequest({ authorization: req.headers.get('authorization'), bodyText });
  return Response.json(out, { status: 200 });
}
