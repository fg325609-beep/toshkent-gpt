import { GoogleGenAI } from '@google/genai';
import { auth } from '@/auth';
import { getRedis } from '../../_lib/redis';
import { translatePromptToEnglish } from '../../_lib/ai-generation';
import { rateLimit } from '../../_lib/desktop-link';
import { containsProfanity } from '../../_lib/moderation';

// ============================================================
// v3.1.0: Kompyuterda (lokal AI) rasm chizish uchun tavsifni inglizchaga
// o'girish. Rasmning o'zi foydalanuvchi kompyuterida chiziladi — serverga
// faqat qisqa tarjima so'rovi keladi (arzon, tez).
//   POST { prompt } -> { prompt: "english ..." }
// ============================================================
export const maxDuration = 20;

export async function POST(req) {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const prompt = String(body?.prompt || '').trim().slice(0, 600);
  if (!prompt) return Response.json({ error: 'Tavsif boʻsh.' }, { status: 400 });
  if (containsProfanity(prompt)) return Response.json({ error: 'Tavsifda nojoʻya soʻz bor.' }, { status: 400 });
  if (!(await rateLimit(getRedis(), `tg:imgprompt:rl:${email}`, 40, 3600))) return Response.json({ prompt });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ prompt });
  const ai = new GoogleGenAI({ apiKey: key });
  const english = await translatePromptToEnglish(ai, process.env.GEMINI_MODEL_LITE || 'gemini-3.5-flash-lite', prompt);
  return Response.json({ prompt: String(english || prompt).slice(0, 800) });
}
