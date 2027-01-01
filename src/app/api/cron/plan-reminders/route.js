import { listTrackedUsers } from '../../_lib/admin';
import { getUserState } from '../../_lib/user-plan';
import { tellPlan } from '../../_lib/plan-notify';

// ============================================================
// Vercel Cron har kuni shu manzilga so'rov yuboradi (vercel.json'da sozlangan).
// Tarifi bir kun ichida tugaydigan va bugun tugagan foydalanuvchilarga xabar beradi
// (push va Telegram), har biriga bir martadan. Tarifning o'zi aniq vaqtida, cron'siz uziladi.
// ============================================================
export const maxDuration = 60;

export async function GET(req) {
  // Faqat Vercel Cron'ning o'zi (yoki CRON_SECRET bilgan kishi) chaqira olishi kerak —
  // aks holda istalgan kishi bu manzilni ochib, hammaga keraksiz push yubortirib yuborishi mumkin.
  const authHeader = req.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Forbidden', { status: 403 });
  }

  const users = await listTrackedUsers();
  let remindersSent = 0;
  // 10 tadan parallel: foydalanuvchi ko'paysa ham bir daqiqaga sig'adi.
  for (let i = 0; i < users.length; i += 10) {
    const done = await Promise.all(
      users.slice(i, i + 10).map(async (u) => {
        try {
          return await tellPlan(u.email, await getUserState(u.email));
        } catch (err) {
          console.error('[tarif eslatmasi]', err?.message || err);
          return false;
        }
      })
    );
    remindersSent += done.filter(Boolean).length;
  }
  return Response.json({ ok: true, checkedUsers: users.length, remindersSent });
}
