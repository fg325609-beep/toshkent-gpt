import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import Credentials from 'next-auth/providers/credentials';
import { getCredUser } from './app/api/_lib/cred-user';
import { verifyPassword } from './app/api/_lib/password';

// JWT (stateless) sessiya — alohida ma'lumotlar bazasi shart emas.
// Google orqali kirgan foydalanuvchi ma'lumotlari (ism, email, rasm) token ichida saqlanadi.
// Email+parol orqali kirgan foydalanuvchi uchun ham xuddi shu token/sessiya
// mexanizmi ishlaydi — faqat `authorize()` Google o'rniga Redis'dagi
// ro'yxatdan o'tgan foydalanuvchini tekshiradi (src/app/api/_lib/cred-user.js).
export const { handlers, signIn, signOut, auth } = NextAuth({
  session: { strategy: 'jwt' },
  trustHost: true,
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
    Credentials({
      name: 'Email',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Parol', type: 'password' },
      },
      async authorize(credentials) {
        const email = String(credentials?.email || '').trim().toLowerCase();
        const password = String(credentials?.password || '');
        if (!email || !password) return null;

        const user = await getCredUser(email);
        if (!user) return null;

        const ok = await verifyPassword(password, user.passwordHash);
        if (!ok) return null;

        return { id: email, email, name: user.name || email.split('@')[0] };
      },
    }),
  ],
});

