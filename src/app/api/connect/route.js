import { auth } from '@/auth';
import { SERVICES } from '../_lib/connect/tools';
import { disconnect, userServices } from '../_lib/connect';

// Ulangan xizmatlar holati.
//   GET    /api/connect            — { services: [{id, label, connected, account}] }
//   DELETE /api/connect?service=x  — uzish (token o'chiriladi)
export const dynamic = 'force-dynamic';

export async function GET() {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ services: [] }, { status: 401 });
  const s = await userServices(email);
  const ids = Object.keys(SERVICES).filter((id) => s.connected.includes(id) || s.available.includes(id));
  return Response.json({ email, services: ids.map((id) => ({ id, label: SERVICES[id].label, connected: s.connected.includes(id), account: s.accounts[id] || '' })) }, { headers: { 'cache-control': 'no-store' } });
}

export async function DELETE(req) {
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ error: 'Avval tizimga kiring.' }, { status: 401 });
  const service = new URL(req.url).searchParams.get('service') || '';
  if (!SERVICES[service]) return Response.json({ error: 'Nomaʼlum xizmat' }, { status: 400 });
  await disconnect(email, service);
  return Response.json({ ok: true });
}
