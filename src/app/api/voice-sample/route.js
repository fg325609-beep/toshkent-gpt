import { auth } from '@/auth';
import { voiceSample, VoiceError } from '../_lib/voice';
import { friendlyAiError } from '../_lib/ai-generation';

// GET /api/voice-sample?voice=Kore — ovoz namunasi (MP3). Bir marta yaratilib, keshlanadi.
export const maxDuration = 60;

export async function GET(req) {
  const session = await auth();
  if (!session?.user?.email) return Response.json({ error: 'Kirish talab qilinadi.' }, { status: 401 });
  const voice = new URL(req.url).searchParams.get('voice') || '';
  try {
    const mp3 = await voiceSample(voice);
    return new Response(Buffer.from(mp3, 'base64'), {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (err) {
    if (err instanceof VoiceError) return Response.json({ error: err.message }, { status: err.status });
    console.error('Ovoz namunasi xatosi:', err);
    return Response.json({ error: friendlyAiError(err) }, { status: 500 });
  }
}
