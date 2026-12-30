import NextAuth, { CredentialsSignin } from 'next-auth';
import { headers } from 'next/headers';
import { after } from 'next/server';
import Google from 'next-auth/providers/google';
import Credentials from 'next-auth/providers/credentials';
import { getCredUser } from './app/api/_lib/cred-user';
import { verifyPassword } from './app/api/_lib/password';
import { deviceActive, registerDevice } from './app/api/_lib/devices';
import { sessionFresh } from './app/api/_lib/session-epoch';
import { loginAllowed, loginFailed, loginSucceeded } from './app/api/_lib/login-guard';
import { notifyNewDevice, notifyPasswordSignIn } from './app/api/_lib/security-notify';
import { platformFromUa } from './app/api/_lib/desktop-link';

/** v3.1.0: parol ko'p marta noto'g'ri terilgan — kirish vaqtincha yopiq (sahifa "locked" kodini ko'radi). */
class LockedSignin extends CredentialsSignin {
  code = 'locked';
}

function ipFrom(h) {
  const xf = h?.get?.('x-forwarded-for');
  return (xf ? xf.split(',')[0] : h?.get?.('x-real-ip') || '').trim().slice(0, 64);
}

/** So'rov tugagach bajariladigan ish (xabar yuborish) — javobni kechiktirmaydi. */
function later(fn) {
  try {
    after(fn);
  } catch {
    Promise.resolve().then(fn).catch(() => {});
  }
}

// JWT (stateless) sessiya — alohida ma'lumotlar bazasi shart emas.
// Google orqali kirgan foydalanuvchi ma'lumotlari (ism, email, rasm) token ichida saqlanadi.
// Email+parol orqali kirgan foydalanuvchi uchun ham xuddi shu token/sessiya
// mexanizmi ishlaydi — faqat `authorize()` Google o'rniga Redis'dagi
// ro'yxatdan o'tgan foydalanuvchini tekshiradi (src/app/api/_lib/cred-user.js).
export const { handlers, signIn, signOut, auth } = NextAuth({
  session: { strategy: 'jwt' },
  trustHost: true,
  callbacks: {
    // v3.1.0: XAVFSIZLIK.
    //  * Kompyuter ilovasidan kirilsa — u alohida qurilma sifatida ro'yxatga olinadi (token.did);
    //    Sozlamalar → Kompyuterlar'dan uzilsa, o'sha sessiya darhol yaroqsiz.
    //  * "Hamma joydan chiqish" — undan oldin berilgan barcha sessiyalar yaroqsiz.
    //  * Email+parol bilan kirilganda — egasiga xabar (push + Telegram).
    async jwt({ token, trigger, account }) {
      if (trigger === 'signIn' && token?.email) {
        let h = null;
        try {
          h = await headers();
        } catch {}
        const ua = h?.get?.('user-agent') || '';
        const ip = ipFrom(h);
        const email = token.email;
        if (/ToshkentGPT-Desktop\//.test(ua) && !token.did) {
          const platform = platformFromUa(ua);
          token.did = await registerDevice(email, { platform, ip });
          later(() => notifyNewDevice(email, { platform, ip }).catch(() => {}));
        } else if (account?.provider === 'credentials') {
          later(() => notifyPasswordSignIn(email, { where: 'Brauzer', ip }).catch(() => {}));
        }
        return token;
      }
      if (token?.did && token?.email && !(await deviceActive(token.email, token.did))) return null;
      if (token?.email && token?.iat && !(await sessionFresh(token.email, token.iat))) return null;
      return token;
    },
  },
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
      async authorize(credentials, request) {
        const email = String(credentials?.email || '').trim().toLowerCase();
        const password = String(credentials?.password || '');
        if (!email || !password) return null;

        // v3.1.0: parolni taxmin qilishdan himoya (email va IP bo'yicha).
        const ip = ipFrom(request?.headers);
        if (!(await loginAllowed(email, ip)).ok) throw new LockedSignin();

        const user = await getCredUser(email);
        const ok = user ? await verifyPassword(password, user.passwordHash) : false;
        if (!ok) {
          await loginFailed(email, ip);
          return null;
        }
        await loginSucceeded(email);

        return { id: email, email, name: user.name || email.split('@')[0] };
      },
    }),
  ],
});

