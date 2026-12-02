import { auth } from '@/auth';
import { getSettings } from '../_lib/settings';
import { listChats, getChats, putChat, deleteChat, deleteAllChats, isValidChatId } from '../_lib/chat-store';

// ============================================================
// /api/chats — suhbatlar tarixini qurilmalar o'rtasida sinxronlash (v2.5.0).
//   GET                 -> { enabled, chats: [meta...], deleted: [{id, at}] }
//   GET ?ids=a,b,c      -> { chats: [to'liq suhbatlar] }
//   PUT { session }     -> saqlash / yangilash
//   DELETE ?id=X        -> bitta suhbatni o'chirish
//   DELETE ?all=1       -> hammasini o'chirish ("Mening ma'lumotlarim" sahifasidan)
// Admin "cloudSync" funksiyasini o'chirsa yoki CHAT_SYNC=0 bo'lsa — ishlamaydi.
// ============================================================
export const dynamic = 'force-dynamic';

async function guard() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return { error: Response.json({ error: 'Avval tizimga kiring' }, { status: 401 }) };
  const settings = await getSettings().catch(() => null);
  const enabled = process.env.CHAT_SYNC !== '0' && settings?.features?.cloudSync !== false;
  return { email, enabled };
}

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req) {
  const g = await guard();
  if (g.error) return g.error;
  if (!g.enabled) return Response.json({ enabled: false, chats: [], deleted: [] }, { headers: NO_STORE });

  const ids = new URL(req.url).searchParams.get('ids');
  try {
    if (ids) {
      const chats = await getChats(g.email, ids.split(',').map((x) => x.trim()).filter(Boolean));
      return Response.json({ enabled: true, chats }, { headers: NO_STORE });
    }
    const { chats, deleted } = await listChats(g.email);
    return Response.json({ enabled: true, chats, deleted }, { headers: NO_STORE });
  } catch (err) {
    console.error('Suhbatlarni o\'qishda xato:', err);
    return Response.json({ enabled: true, chats: [], deleted: [], error: 'read-failed' }, { status: 500, headers: NO_STORE });
  }
}

export async function PUT(req) {
  const g = await guard();
  if (g.error) return g.error;
  if (!g.enabled) return Response.json({ ok: false, enabled: false });
  const body = await req.json().catch(() => null);
  if (!body?.session || !isValidChatId(body.session.id)) {
    return Response.json({ ok: false, error: 'Suhbat noto\'g\'ri' }, { status: 400 });
  }
  try {
    const result = await putChat(g.email, body.session);
    return Response.json(result, { status: result.ok ? 200 : 413 });
  } catch (err) {
    console.error('Suhbatni saqlashda xato:', err);
    return Response.json({ ok: false, error: 'write-failed' }, { status: 500 });
  }
}

export async function DELETE(req) {
  const g = await guard();
  if (g.error) return g.error;
  const sp = new URL(req.url).searchParams;
  try {
    if (sp.get('all') === '1') {
      const removed = await deleteAllChats(g.email);
      return Response.json({ ok: true, removed });
    }
    const id = sp.get('id');
    if (!isValidChatId(id)) return Response.json({ ok: false }, { status: 400 });
    await deleteChat(g.email, id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error('Suhbatni o\'chirishda xato:', err);
    return Response.json({ ok: false }, { status: 500 });
  }
}
