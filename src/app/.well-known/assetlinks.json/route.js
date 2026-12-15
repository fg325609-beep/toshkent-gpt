// ============================================================
// v3.0.0: Android ilovasi (Play Market, TWA) uchun Digital Asset Links.
// Play Console'dagi "App signing key certificate" SHA-256 barmoq izini
// Vercel → Environment Variables → ANDROID_SHA256_CERT_FINGERPRINTS ga
// yozasiz (bir nechta bo'lsa — vergul bilan). Shunda ilova manzil satrisiz,
// haqiqiy ilova kabi ochiladi. Paket nomi: ANDROID_PACKAGE_NAME
// (standart — uz.toshkentgpt.app).
// ============================================================
export const dynamic = 'force-dynamic';

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME || 'uz.toshkentgpt.app';
  const prints = String(process.env.ANDROID_SHA256_CERT_FINGERPRINTS || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = prints.length
    ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { 'cache-control': 'public, max-age=3600' } });
}
