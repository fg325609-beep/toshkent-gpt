import { auth } from '@/auth';
import { codeAccess } from '../_lib/code-access';
import { getSettings } from '../_lib/settings';

// Kompyuter ilovasidagi ovozli yordamchi uchun: kim kirgan va nimalar ochiq.
export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  const off = (await getSettings().catch(() => null))?.features?.assistant === false;
  if (!email) return Response.json({ signedIn: false, pro: false, off });
  const a = await codeAccess(email);
  return Response.json({ signedIn: true, pro: a.allowed && !off, name: String(session.user.name || '').slice(0, 40), plan: a.planId, off }, { headers: { 'cache-control': 'no-store' } });
}
