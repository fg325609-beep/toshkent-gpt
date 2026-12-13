import { NextResponse } from 'next/server';
import { getCredUser, createCredUser } from '../../_lib/cred-user';
import { hashPassword } from '../../_lib/password';

// ============================================================
// Email + ism + parol bilan ro'yxatdan o'tish. Google'dan mustaqil,
// qo'shimcha kirish usuli. Muvaffaqiyatli bo'lsa, frontend shu email/parol
// bilan signIn('credentials', ...) chaqiradi.
// ============================================================

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Noto'g'ri so'rov" }, { status: 400 });
  }

  const name = String(body?.name || '').trim().slice(0, 80);
  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');

  if (!name || name.length < 2) {
    return NextResponse.json({ error: 'Ismingizni kiriting (kamida 2 ta harf)' }, { status: 400 });
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Email manzil noto'g'ri" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "Parol kamida 6 ta belgidan iborat bo'lishi kerak" }, { status: 400 });
  }

  const existing = await getCredUser(email);
  if (existing) {
    return NextResponse.json(
      { error: "Bu email bilan allaqachon ro'yxatdan o'tilgan. Kirish uchun pastdagi 'Kirish' tugmasidan foydalaning." },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);
  const ok = await createCredUser({ email, name, passwordHash });
  if (!ok) {
    return NextResponse.json(
      { error: "Ro'yxatdan o'tish hozircha ishlamayapti, keyinroq qayta urinib ko'ring" },
      { status: 503 }
    );
  }

  return NextResponse.json({ ok: true });
}
