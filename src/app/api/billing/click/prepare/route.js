import { handleClickRequest } from '../../../_lib/billing';

// POST /api/billing/click/prepare — Click SHOP API (prepare bosqichi).
// Click so'rovni application/x-www-form-urlencoded ko'rinishida yuboradi.
export async function POST(req) {
  const raw = await req.text();
  let fields = {};
  try {
    fields = raw.trim().startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
  } catch {
    fields = {};
  }
  const out = await handleClickRequest(fields, 'prepare');
  return Response.json(out, { status: 200 });
}
