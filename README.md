# ToshkentGPT

Toshkentcha, koʻcha tilida («jigar», «brat») gaplashadigan AI yordamchi. Veb-ilova (PWA), Telegram bot va jonli ovozli suhbat — hammasi bitta Next.js loyihasida.

**Sayt:** https://toshkentgpt.uz · **Stack:** Next.js 16 (App Router) · React 19 · Tailwind 4 · Google Gemini · Upstash Redis · NextAuth (Google) · Vercel

---

## Nimalar qila oladi

| Imkoniyat | Qayerda | Izoh |
|---|---|---|
| Matnli suhbat (streaming, xotira) | Veb, Telegram | Gemini Interactions API, suhbat ipi `previous_interaction_id` orqali davom etadi; **avtomatik vositalar** — model o'zi Google'dan qidiradi va havolalarni o'qiydi (manbalar javob ostida), **fikrlash qisqacha mazmuni** ko'rsatiladi, suhbatga avtomatik nom |
| Rasm, **video, audio**, PDF, Word (.docx), Excel (.xlsx), matnli fayllarni tushunish | Veb, Telegram | Kichik fayllar inline; kattalari (**5 GB gacha**, multipart) brauzerdan Vercel Blob'ga, so'ng **oqim bilan** (xotirasiz) Gemini Files API orqali modelga (AI tahlili uchun Gemini chegarasi 2 GB) — video ko'riladi, audio eshitiladi |
| **Podkast → klip** (`/klip`, Telegram `/klip`) | Veb, Telegram, Max/Ultra | Uzun video/YouTube (hajm chegarasiz) → Whisper transkript → Gemini hook'larni tanlaydi (soni avtomatik) → ffmpeg: 2 daqiqagacha kesish, **pauzalarni avtomatik olib tashlash**, **yuzga qarab 9:16 kadrlash** (ikki so'zlovchi — bo'lingan ekran), so'zma-so'z subtitr, hook sarlavha, brend/pul izohlari, **NVENC/crf 18 tiniq sifat**, loudnorm. Lokal worker'da bajariladi; tayyor bo'lgach Telegram'ga video keladi |
| `/rasm <tavsif>` — rasm chizish | Veb, Telegram | Tavsif avval inglizchaga oʻgiriladi; provayderlar: lokal worker → Gemini (Max/Ultra) → Pollinations (bepul) |
| `/qidir <savol>` — internet qidiruv | Veb, Telegram | Gemini `googleSearch` vositasi |
| `/kod <masala>` — Python kodini ishga tushirish | Veb, Telegram | Gemini `codeExecution`, grafik ham qaytaradi |
| `/prezentatsiya <mavzu>` — PowerPoint | Veb, Telegram | `pptxgenjs` bilan haqiqiy `.pptx` |
| Ovoz bilan yozish (STT) va ovozda eshitish (TTS, MP3) | Veb, Telegram | Gemini audio + Gemini 3.8 TTS: **ayol va erkak ovozlari**, maʼnosiga qarab **hissiyot bilan**, `/ovoz erkak …` |
| **Ovoz studiyasi** (`/ovoz`) va **ovoz klonlash** | Veb (klon — Telegram `/ovoz klon …` ham) | Oʻz ovozini 1 daqiqada klonlash (Gemini Voice replication), pullik paket — karta + chek |
| Jonli ovozli suhbat (kayfiyatga moslashadi) | Veb | `/api/voice` — transkript + kayfiyat + javob bitta soʻrovda |
| AI video (rasm → video) | Veb, Max/Ultra | Lokal worker (`local-worker/`) yoki fal.ai |
| «Sohaviy bilim» — kasbga oid hujjat yuklab, botni mutaxassisga aylantirish | Veb | `/mutaxassislik` |
| Tariflar (Lite / Pro / Max / Ultra), bepul sinov, referal bonus | Veb, Telegram | Limitlar Redis'da, toʻlov tasdigʻi admin orqali |
| **Kompyuter ilovasi** (Windows, macOS, Linux) va **Kod boʻlimi** | Kompyuter ilovasi, Pro/Max/Ultra | `desktop/` (Electron). AI kompyuterni tekshiradi, ilova ochadi, dastur oʻrnatadi, sozlama va fayllar bilan ishlaydi, jadval boʻyicha **agentlar** yaratadi — har bir oʻzgartiruvchi amal oldidan kompyuterning oʻz oynasida ruxsat soʻraladi. Yuklab olish: `/yuklab-olish` |
| Admin panel (`/admin`) | Veb | Serverdan jonli: **tizim holati** (Gemini, Redis, Blob, worker, Telegram webhook), **AI foydalanish** statistikasi (kunlik, kanal, tur, model, xatolar %, javob vaqti), **xatolar jurnali**, **e'lon banneri / texnik ishlar / funksiya tugmachalari**, foydalanuvchilar, bloklash, toʻlov soʻrovlari, boshlangʻich sarlavha |
| Push bildirishnomalar, PWA, qorongʻu/yorugʻ mavzu | Veb | `public/sw.js`, Vercel Cron eslatmalari |
| Moderatsiya | Veb, Telegram | Nomaqbul til → ogohlantirish, 3 martadan keyin avto-blok + admin'ga xabar |

Telegram botdagi qoʻshimcha buyruqlar: `/yangi` (suhbatni boshidan boshlash), `/holat` (tarif va limit), `/yordam`. Javobdan keyin davom-savollar tugma sifatida chiqadi.

Interfeys (v2.4): harakatlanuvchi logotip (halqa, orbita, nur — splash, kirish, boshlanish, header, AI avatari «oʻylayotganda» tezlashadi), aurora fon, e'lon banneri, brend uslubidagi 404/xato/yuklanish sahifalari, har bir sahifa uchun OG/Twitter kartasi va dinamik `opengraph-image`. Interfeys (v2.3): toʻliq kenglikdagi AI javoblari, kod bloklarida sintaksis ranglari va yuklab olish, `/` buyruq avtotoʻldirish, bir nechta biriktirma (sudrab tashlash, Ctrl+V), yuklanish foizi, javob holati («Oʻylayapman…», «Video qayta ishlanmoqda…»), davom-savol tugmalari, rasm lightbox, suhbatlarni qadash/qayta nomlash va sana boʻyicha guruhlash, Esc — toʻxtatish, Ctrl+Shift+O — yangi suhbat.

---

## Ishga tushirish (lokal)

```bash
git clone https://github.com/fg325609-beep/toshkent-gpt.git
cd toshkent-gpt
npm install
cp .env.example .env.local   # va qiymatlarni to'ldiring (pastga qarang)
npm run dev                  # http://localhost:3000
```

Boshqa buyruqlar:

```bash
npm run build            # production build
npm run lint             # ESLint
npm run export:profiles  # foydalanuvchi profillarini ./data ga eksport (admin uchun)
```

### Minimal sozlamalar

Ishlashi uchun kamida shular kerak (`.env.local`):

| Oʻzgaruvchi | Nima uchun |
|---|---|
| `GEMINI_API_KEY` | Chat, rasm, ovoz va internetdan qidirish; Kod boʻlimi uchun zaxira |
| `ANTHROPIC_API_KEY` | v3.3.0: Kod boʻlimining asosiy AI'si (Claude Haiku 5.5) va Chat uchun zaxira. Boʻlmasa Kod boʻlimi Gemini bilan ishlaydi |
| `GEMINI_MODEL_ASSISTANT` | (ixtiyoriy) v3.4.0: ovozli yordamchi buyruqlarini tushunadigan model. Boʻlmasa `GEMINI_MODEL` |
| `GOOGLE_CONNECT_CLIENT_ID`, `GOOGLE_CONNECT_CLIENT_SECRET` | v3.3.0: Gmail, Calendar, Drive'ni ulash. **Alohida** Google Cloud loyihasidan (kirish kaliti bilan bir xil boʻlmasin). Boʻlmasa bu xizmatlar koʻrinmaydi |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` | Google orqali kirish (kirish majburiy — aks holda API'ni istalgan odam sarflashi mumkin) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Tariflar, limitlar, profil, Telegram bogʻlash, admin. Bo'lmasa ham ishlaydi — hamma Lite, hech narsa saqlanmaydi |
| `BLOB_READ_WRITE_TOKEN` | Katta fayl/video/audio yuklash (Vercel → Storage → Blob). Bo'lmasa faqat 3 MB gacha fayl ishlaydi |
| `LOCAL_VIDEO_URL`, `WORKER_TOKEN` | Lokal worker (rasm, AI video, Podkast → klip) |

Toʻliq roʻyxat va izohlar: [`.env.example`](./.env.example).

### Telegram bot

1. @BotFather'dan token oling → `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`.
2. Webhook'ni oʻrnating (`TELEGRAM_WEBHOOK_SECRET` ni albatta bering):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -d "url=https://<sayt>/api/telegram/webhook" \
     -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   ```
3. Foydalanuvchi saytda **Sozlamalar → Telegram bilan bogʻlash** tugmasini bosadi — bot shu hisobning tarifi va profili bilan ishlaydi.

### Lokal worker (rasm/video/klip — bepul, oʻz kompyuteringizda)

`local-worker/README.md` ga qarang. Qisqacha: `python worker.py` → Cloudflare Tunnel → `LOCAL_VIDEO_URL`, `WORKER_TOKEN`, `IMAGE_PROVIDER=local`, `VIDEO_PROVIDER=local`. Podkast → klip uchun worker tomonida `GEMINI_API_KEY` (hook tanlash), `faster-whisper` (transkript) va `yt-dlp` (YouTube) kerak; NVIDIA kartada bir soatlik podkast ~5–10 daqiqada, CPU'da ancha sekin.

### Katta fayllar qanday ishlaydi

```
brauzer ──(token)──> /api/upload ──> Vercel Blob (5 GB gacha, multipart, serverdan o'tmaydi)
brauzer ──{url}──> /api/chat ──> _lib/attachments.js:
    rasm ≤ 7 MB      -> inline base64
    video/audio/katta -> Blob'dan OQIM -> Gemini Files API resumable upload (xotiraga olinmaydi)
                        -> {type:'video'|'audio'|'image'|'document', uri}
    PDF              -> matn (skanerlangan bo'lsa — hujjat sifatida modelga)
    DOCX/XLSX/matn   -> matn
```
Bir xil fayl qayta yuborilsa (masalan «qayta yozdirish»), Gemini'dagi nusxasi Redis keshidan olinadi.

### Uzun javoblar va qayta ulanish (v2.5.0)

```
brauzer ──{genId}──> /api/chat ──SSE──> brauzer          (har 15 s "ping")
   aloqa uzildi?  -> server TO'XTAMAYDI (after()), holatni Redis'ga yozadi: tg:gen:<genId>
   brauzer qaytdi -> /api/chat/resume?id=<genId>  -> hozirgi matn / yakuniy javob
   "To'xtatish"   -> /api/chat/stop (sendBeacon)  -> server javobni to'xtatadi
   javob juda uzun (Gemini "incomplete" yoki ~265 s) -> imzoli bir martalik chipta
                  -> brauzer o'zi davomini so'raydi (limitdan yechilmaydi)
```
Modellar zanjiri: `GEMINI_MODEL` → `gemini-3.8-flash` → `3.6-flash` → `3.5-flash` → `3.5-flash-lite` → `3.1-flash-lite`; 429 bo'lsa kutmasdan keyingisiga, hammasi tugasa — tekin zaxira serverlar (Groq va h.k.).

### Bulut sinxroni va ulashish (v2.5.0)
`/api/chats` — suhbatlar Redis'da (`tg:chatmeta:<email>`, `tg:chat:<email>:<id>`), og'ir base64 fayllarsiz; o'chirishlar boshqa qurilmalarga ham yetadi. `/api/share` → ommaviy `/ulashish/<id>` sahifa (180 kun, Telegram/Instagram'da chiroyli preview).

### To'lovlar (v2.5.0)
Payme (`/api/billing/payme`, Merchant API JSON-RPC) va Click (`/api/billing/click/prepare|complete`). Env: `PAYME_MERCHANT_ID`, `PAYME_KEY` (`PAYME_TEST_MODE=1` + `PAYME_TEST_KEY` sinov uchun), `CLICK_SERVICE_ID`, `CLICK_MERCHANT_ID`, `CLICK_SECRET_KEY`. To'lov tasdiqlangach tarif o'zi yoqiladi, admin'ga Telegram xabari boradi. Kalitlar qo'yilmasa — eski "kartaga o'tkazma" usuli ishlayveradi.

### Ovoz va karta + chek (v2.6.0)
- **TTS** (`_lib/tts.js`): Gemini 3.8 TTS Interactions API — `text` faqat oʻqiladigan matn, ohang `speech_metadata.style`'da (ilgari koʻrsatma ham oʻqilib ketardi). Tez «rejissyor» modeli matnni maʼnosiga qarab boʻlaklarga ajratib, har biriga ohang (xursand, xafa, hayron…) va `<laugh>`, `<sigh>` kabi teglar qoʻyadi; soʻzlar oʻzgarmaganini tekshiradi. Ovozlar: ayol (Kore, Sulafat, Leda, Achernar), erkak (Charon, Achird, Puck, Algenib); standartlari admin panelida.
- **Klon ovoz** (`_lib/voice.js`): Gemini Voice replication (`POST /v1beta/voices`, `store: true`) — 10–30 s namuna + rozilik gapi (rus/turk/ingliz). Har bir klon audio = 1 kredit; paket (standart 50 000 soʻm = 10 ta) — admin panelida oʻzgaradi. **Talab: Google AI Studio loyihasida billing (Paid Tier 1)** — yoqilmagan boʻlsa klonlash oʻzi 6 soatga toʻxtaydi, admin'ga Telegram xabari boradi, kreditlar joyida qoladi. Bitta loyihada 200 tagacha ovoz (kod 190 da toʻxtaydi).
- **Karta + chek** (`_lib/payments.js`): foydalanuvchi chek rasmini yuklaydi → admin Telegram chatiga (`TELEGRAM_CHAT_ID`) ✅ / ❌ tugmalari bilan keladi → bosilsa tarif yoki kreditlar darhol yoqiladi. `/admin` → Toʻlov soʻrovlari'da ham chekni koʻrib tasdiqlash/rad etish mumkin. Yangi env shart emas.
- **Telegram Stars** (`_lib/stars.js`): botda `/tolov` (yoki `/holat`, limit tugaganda, ovoz paketi tugaganda) → ⭐ tugma → `sendInvoice` (XTR) → `pre_checkout_query` tekshiruvi → `successful_payment` → tarif yoki ovoz kreditlari darhol yoqiladi (bir toʻlov ikki marta hisoblanmaydi). Saytda «⭐ Telegram Stars» → `t.me/<bot>?start=pay_<token>` → bot shu hisob uchun invoice yuboradi, sahifa natijani oʻzi kutadi. Narx oʻzgarmaydi: ⭐ soni = soʻmdagi narx / kurs (standart 1 ⭐ = 200 soʻm, admin panelda). `/paysupport` — toʻlov murojaati adminga; `/admin` → buyurtmalar → «Qaytarish» (`refundStarPayment`, tarif oyi/kreditlar olib qoʻyiladi). Webhook `allowed_updates`'ida `pre_checkout_query` boʻlishi kerak (standart `setWebhook` — hammasi yoqilgan). Yangi env shart emas (`TELEGRAM_BOT_USERNAME` boʻlmasa `getMe` ishlatiladi).

### Kod boʻlimi (v3.2.0) — «Chat | Code»
- **Koʻrinishi Chat bilan bir xil** (`src/components/code/CodeChat.jsx`): chapda vazifalar, oʻrtada katta yozish qatori, suhbat boshlangach qator pastda. Oddiy soʻz bilan yoziladi; tur tanlash, namuna va alohida koʻrish oynasi yoʻq.
- **Kim nimani koʻradi** (`CodeSection.jsx`, `CodeGate.jsx`): Pro emas — boʻlimga oʻtilmaydi, «Proga obuna boʻling» (Chat ichida — oyna `CodeLockDialog`, `/code` da — eshik sahifasi); Pro, birinchi marta — tanishuv (`CodeIntro.jsx`, hisobga bir marta, `tg:codeintro:<email>`; keyin faqat «Nimalar qila oladi» → `/code/tanishuv`); Pro, oddiy brauzer — «Avval kompyuteringizga yuklab oling» yoki shu brauzerda davom etish; ilovada — toʻgʻridan-toʻgʻri suhbat.
- **Qanday ishlaydi** (`useCodeAgent.js`): xabar → `/api/code/agent` (Gemini function calling) keyingi qadamni qaytaradi → asbob foydalanuvchi kompyuterida bajariladi → natija AI'ga qaytadi. Ilovada — `desktop/agent/tools.js`; brauzerda — `src/lib/code-web-tools.js` (foydalanuvchi tanlagan bitta papka, internetsiz sandbox'da hisob-kitob; oʻzgartirishdan oldin sahifada ruxsat soʻraladi). Suhbatlar shu qurilmada saqlanadi (IndexedDB, `src/lib/code-chats.js`).
- **Video, 3D, oʻyin**: `create_visual` / `edit_visual` asboblari `/api/code` ni chaqiradi, natija suhbat ichida jonlanadi (`VisualCard.jsx`) — **izolyatsiya qilingan iframe** (`sandbox="allow-scripts"`, sayt cookie'lariga tega olmaydi). Sahna xato bersa — oʻzi bir marta tuzatadi. MP4: `src/lib/code-runtime.js` vaqtni virtual qiladi, `src/lib/code-render.js` WebCodecs + [mediabunny](https://mediabunny.dev) bilan yigʻadi; serverga yuk tushmaydi.
- **Limit**: Pro 15, Max 40, Ultra 100 vazifa/kun (`src/lib/code-studio.js`); vazifadagi birinchi video va 2 tagacha avtomatik tuzatish vazifaning oʻziga kiradi. Bepul sinovdagi Pro'da yopiq. Natija chiqmasa limit qaytariladi. Admin → Sozlamalar → «Kod boʻlimi».
- **Model:** tarif modeli yoki ixtiyoriy `GEMINI_MODEL_CODE` (video/oʻyin), `GEMINI_MODEL_AGENT` (suhbat).

### Deploy tekshiruvi (v3.2.0)
`npm run build` oldidan `scripts/check-deploy.mjs` ishlaydi: muhim sahifa/API fayllari joyidami va `.vercelignore` qoidalari sayt kodini oʻchirib yubormaydimi. (v3.0.0 da `.vercelignore` dagi `desktop/` qatori `src/app/desktop` ni ham olib tashlab, ilovadagi «Google bilan kirish» 404 bergan edi. Toʻgʻrisi — `/desktop/`.)

### Kompyuter ilovasi (v3.0.0)
- **Ilova** (`desktop/`, Electron 45): oyna `https://www.toshkentgpt.uz` ni ochadi — Chat, Code va hamma narsa saytdagidek (doim eng yangi versiya). `contextIsolation` + `sandbox`, `nodeIntegration` yoʻq; sayt faqat `preload.js` dagi cheklangan koʻprik (`window.tgDesktop`) orqali gapiradi, har bir IPC soʻrovi qaysi sahifadan kelgani tekshiriladi. Boshqa saytlar tizim brauzerida ochiladi; yuklab olinganlar `Yuklamalar/ToshkentGPT` ga tushadi.
- **Kod boʻlimi ilovada**: vazifa → `/api/code/agent` (Gemini function calling, `_lib/agent-prompt.js`) AI'ning keyingi qadamini qaytaradi → asbobni **foydalanuvchi kompyuteridagi ilova** bajaradi (`desktop/agent/tools.js`) → natija AI'ga qaytadi. Server kompyuterga hech qachon toʻgʻridan-toʻgʻri buyruq yubora olmaydi.
- **Ruxsat siyosati**: koʻrish (`system_info`, `list_dir`, `find_files`, `list_apps`) — soʻramasdan; `open_*`, `read_file`, `write_file` — kompyuterning oʻz oynasida ruxsat bilan («shu vazifada qayta soʻramaslik» belgisi bilan); `run_command`, `create_agent`, `run_agent`, `remove_agent` — **har safar** ruxsat, buyruq toʻliq koʻrsatiladi. `desktop/agent/safety.js` diskni oʻchirish, himoyani oʻchirish, parol/cookie/Telegram sessiyasiga kirish, yashirin (base64) buyruqlar kabilarni umuman bloklaydi. Mavjud fayl ustidan yozilsa — eski nusxa `~/ToshkentGPT/.zaxira` ga. Barcha amallar: `~/ToshkentGPT/logs/amallar.log`.
- **Agentlar**: jadval boʻyicha ishlaydigan skriptlar — Windows Task Scheduler (`ToshkentGPT-<id>`) yoki Startup papkasi, macOS LaunchAgents (`uz.toshkentgpt.agent.*`), Linux crontab (`# toshkentgpt:<id>`) yoki systemd --user. Skript va jurnal — `~/ToshkentGPT/agents`, `~/ToshkentGPT/logs`.
- **Kirish**: email+parol — ilovaning oʻzida. Google ichki oynada kirishga ruxsat bermaydi, shuning uchun `/desktop/kirish` kod koʻrsatadi va tizim brauzerida `/desktop/ulash` ni ochadi; foydalanuvchi u yerda tasdiqlaydi → ilova bir martalik sessiya oladi (`/api/desktop/link/*`, Redis, 10 daqiqa; boshqa tarmoqdan tasdiqlansa kodni qoʻlda kiritish shart).
- **Limit**: vazifa Code kunlik limitidan 1 ta oladi; bitta vazifada ≤ 40 qadam; kunlik qadamlar: Pro 250, Max 600, Ultra 1500 (`src/lib/code-studio.js`). Papkaga ruxsat berilmagan boʻlsa — suhbatning oʻzida soʻraladi (v3.2.0). Sahifa almashsa, kutib turgan ruxsat oynasi yopiladi (ilova 1.2.0).
- **Yigʻish va tarqatish**: `.github/workflows/desktop.yml` — `main` ga `desktop/` oʻzgarishi push qilinsa Windows (NSIS), macOS (dmg, Apple M va Intel) va Linux (AppImage, deb) yigʻiladi va Releases'ga `desktop-v<versiya>` boʻlib qoʻyiladi. `/yuklab-olish` fayllarni `releases/latest/download/...` dan beradi (`src/lib/desktop.js`; boshqa joy uchun `NEXT_PUBLIC_DESKTOP_DOWNLOAD_BASE`). Yangi versiya: `desktop/package.json` → `version`. Ilova oʻzi yangi versiyani tekshiradi (`/api/desktop/latest`).
- **Imzo**: hozircha imzosiz (Windows SmartScreen «Baribir ishga tushirish», macOS «Open Anyway» — `/yuklab-olish` da tushuntirilgan). Keyin: Windows — Azure Trusted Signing yoki kod-imzo sertifikati; macOS — Apple Developer ($99/yil) + notarization.
- **Telefon**: PWA (bosh ekranga oʻrnatish). Android/Play Market uchun TWA tayyor: `/.well-known/assetlinks.json` (`ANDROID_SHA256_CERT_FINGERPRINTS`, `ANDROID_PACKAGE_NAME`).
- **Testlar**: `cd desktop && npm test` (xavfsizlik qoidalari, jadval, asboblar — 100+ tekshiruv).

### ElevenLabs ovozi (v3.1.0)
- **Arxitektura oʻzgarmadi:** matnni doim Gemini yozadi, ElevenLabs faqat ovoz (oʻzbekcha MP3) beradi. Oddiy matnli chat ElevenLabs'ni **hech qachon** chaqirmaydi. Uch yoʻl: (1) «…haqida ovozli aytib ber» — Gemini javob yozadi → ElevenLabs oʻqiydi (`/api/chat`, Telegram ham); (2) «Tinglash» / `/ovoz` — matnni oʻqish (`/api/tts`); (3) jonli ovozli suhbat (`/api/voice`).
- **Kod:** `src/app/api/_lib/elevenlabs.js` (REST, javob tekshiruvi: status, content-type, MP3 baytlari; bir marta qayta urinish; xato turiga qarab vaqtincha toʻxtatish — kalit/kredit/model), `_lib/voice.js` (`speakAs`, `speakLive`; ElevenLabs ishlamasa — Gemini TTS'ga oʻtadi, admin oʻchirmagan boʻlsa).
- **Ovozlar:** ayol — Dilzoda (standart), Laylo; erkak — Davronbek (standart), Akmal, Mirjalol, Farruh. Admin → «Ovoz (ElevenLabs)»: standart ovozlar, ID boʻyicha yangi ovoz qoʻshish, kutubxonadan qidirish va tinglab koʻrish, yashirish.
- **Xarajat nazorati:** kesh (bir xil matn+ovoz — qayta pul toʻlanmaydi; Blob yoki Redis), matn uzunligi chegarasi, tarif boʻyicha kunlik limit (Lite 3 / Pro 20 / Max 40 / Ultra 80, admin oʻzgartiradi, foydalanuvchiga alohida limit), kunlik umumiy belgi chegarasi. Statistika: jami, bugun, foydalanuvchilar, belgilar, xatolar, taxminiy narx.
- **Env:** `ELEVENLABS_API_KEY` (majburiy, faqat Vercel'da), `ELEVENLABS_VOICE_ID` (ixtiyoriy). Kalit hech qayerga (javob, log, mijoz kodi) chiqmaydi.

### Ilova o'zini o'zi yangilaydi (v3.6.0, ilova 1.6.0)
- `desktop/agent/updater.js` (`electron-updater`, MIT): yangi reliz orqa fonda yuklanadi (SHA-512 tekshiruvi, faqat oʻzgargan qismlar), oyna yopilganda, kompyuter yonganda yoki oyna yopiq va hech kim ishlamayotganda jim oʻrnatiladi. Ochiq oyna oʻzicha yopilmaydi: F5 yoki Ctrl+R bosilsa yoki yon paneldagi «Yangi versiya tayyor» bosilsa — soʻraladi. Ikki marta oʻrnatilmay qolgan versiyaga oʻzi qayta urinmaydi. Jurnal: `%APPDATA%\ToshkentGPT\yangilanish.log`.
- **Qayerda:** Windows va Linux AppImage. Mac (Apple imzosi kerak) va `.deb` — yuklab olish sahifasi orqali. «Hamma uchun» (Program Files) oʻrnatilgan boʻlsa, faqat tugma bosilganda.
- **Reliz:** `desktop.yml` GitHub relizga `latest.yml`, `latest-linux.yml` va `.blockmap` ni ham qoʻyadi (`desktop/scripts/release-yml.js` manzillarni teg bilan yozadi). Bu fayllarni oʻchirmang — ilovalar yangilanishni shulardan biladi.
- Yangi versiya chiqarish avvalgidek: `desktop/package.json` dagi `version` ni oshirib push qilish. Test: `desktop/test/v16.mjs`.

### Ovozli yordamchi (v3.4.0–3.5.0, ilova 1.5.0)

- **Ilova:** `desktop/agent/assistant.js` (boshqaruv), `assistant-core.js` (ism, vaqt va buyruqni tushunish), `namoz.js`, `reminders.js`, `calls-win.js`, `speech-model.js`; sahifalar — `desktop/assistant/` (`ear` — yashirin quloq, `orb` — ekran chetidagi sharcha va panel).
- **Nutq modeli:** `vosk-model-small-uz-0.22` (Apache 2.0, alphacephei.com), `vosk-browser` bilan kompyuterning oʻzida ishlaydi. Yigʻish paytida `desktop/scripts/before-pack.js` uni SHA-256 bilan yuklab, oʻrnatish fayliga soladi; boʻlmasa ilova birinchi yoqilganda yuklaydi.
- **Server:** `/api/assistant` (holat), `/api/assistant/listen` (buyruqni tushunish), `/api/assistant/say` (ovoz), ishchi oyna `/desktop/yordamchi` — Kod boʻlimi agenti. Oʻchirish: admin panel → «Ovozli yordamchi».
- **Ovoz (ilova 1.5.0):** oʻzbekcha ovoz ilovaning ichida — internetsiz, limitsiz va bepul. Model: `ali10x/ovoz-tts-v1` (Apache 2.0, 21 MB, SHA-256 bilan qatʼiy versiya — `desktop/agent/speech-model.js` → `VOICE`), dvigatel: `onnxruntime-web` (MIT, WASM, bitta oqim) — `desktop/assistant/voice-worker.mjs`. Ikkalasini `npm run build` paytida `scripts/before-pack.js` oʻrnatish fayliga qoʻshadi. Erkak ovozi — oʻsha ovozning balandligi pasaytirilgani. Matnni tayyorlash: `forSpeech`, `speechChunks` (`assistant-core.js`). Ichki ovoz ishlamasa — server ovozi (`/api/assistant/say`, eski ilovalar ham shundan foydalanadi), keyin kompyuterning oʻz ovozi, u ham boʻlmasa sababi yoziladi (`voiceErr`). Google ovoz modellarining chegarasi past (daqiqasiga ~10, kuniga ~100), shuning uchun server ovozi faqat zaxira.
- **Kelgan xabarlar** (faqat Windows, `calls-win.js` → `inbox.js`): Telegram, WhatsApp, Viber, Instagram, SMS (Phone Link) bildirishnomalari Windows bazasidan faqat oʻqiladi. Telegram'da «Use Windows notifications» yoqilgan boʻlishi shart. Matni faqat xotirada turadi va faqat ichki ovozda oʻqiladi (`keep`), serverga ketmaydi. Javob yuborish: tasdiqdan keyin Kod agenti yozadi; Pro boʻlmasa — matn nusxalanadi.
- **Ekrandagini oʻqish** (`read-screen.js`): belgilangan matn yoki ochiq sahifa — Windows UI Automation, macOS Accessibility, Linux belgilangan matn; nusxa olingan matn ham. AI ishlatilmaydi.
- **Fokus, kun yakuni, ertangi reja** — `assistant.js`, hammasi kompyuterda. Qisqa javoblarni («ha», «yoʻq», «oʻqi») quloq yonma-yon ikkinchi, faqat shu soʻzlarni biladigan eshituvchi bilan tekshiradi (`WORDS`, `ear.js`).
- **Eski ilovalar:** yangi amallar serverda faqat `can: 2` yuborgan ilovaga taklif qilinadi (`ACTIONS_2`).
- **Testlar:** `cd desktop && npm test` (1.5.0 uchun — `test/v15.mjs`).
- **Sharcha** (`desktop/assistant/orb.js`): ichida ToshkentGPT logotipi (`desktop/assets/icon.png`), atrofidagi nur ovozga qarab oʻynaydi: yashil — tinglayapti, tilla — gapiryapti, aylanuvchi chiziq — ishlayapti, kulrang — mikrofon ishlamayapti.
- **Namoz vaqtlari** internetsiz hisoblanadi va eʼlon qilingan jadvallar bilan solishtirilgan (`desktop/test/v14.mjs`, farq 1 daqiqagacha).

### Kompyuter kuchi, xotira va xavfsizlik (v3.1.0)
- **Lokal AI** (`desktop/agent/localai.js`, ilova 1.1.0): kompyuter quvvatiga qarab reja — kuchli (videokarta ≥ 8 GB yoki Apple M + 16 GB) — Qwen3 8B; oʻrtacha — Qwen3 4B; rasm — SD-Turbo (RAM ≥ 8 GB); kuchsiz — bulut. Dastur: llama.cpp `b13400`, stable-diffusion.cpp `master-1257-9496c7b`; modellar Hugging Face'dan **qatʼiy versiya + SHA-256** bilan yuklanadi (faqat github.com / huggingface.co, HTTPS, qolgan joyidan davom etadi). Server `127.0.0.1` da, tasodifiy kalit bilan — tarmoqdagi boshqa kompyuterlar ulana olmaydi. Code (`Kompyuterda / Bulutda`) va chatdagi `/rasm` kompyuterda bajariladi, ishlamasa — avtomatik bulutga oʻtadi. Kompyuterda bajarilgan ish limitdan olinmaydi (admin statistikasida «Kompyuter (lokal AI)» kanali, matnsiz).
- **Xotira** (`desktop/agent/memory.js`): kompyuterda shifrlangan (OS keychain — `safeStorage`; Linux'da kalit faylli AES-256-GCM). Ixtiyoriy sinxron: `/api/memory` (`_lib/memory-store.js`, serverda AES-256-GCM, kalit `AUTH_SECRET` yoki `MEMORY_ENC_KEY`dan, email bilan bogʻlangan). Chat va Code mos yozuvlarni kontekst sifatida oladi. Boshqaruv: Sozlamalar → «Men haqimda nima bilasan?» → Kompyuter xotirasi.
- **Fayl tahlili** (`desktop/agent/analyze.js`): CSV/TSV/XLSX/JSON/matn kompyuterda tahlil qilinadi (ustunlar, min/max/oʻrtacha, eng koʻp qiymatlar) — serverga faqat qisqa xulosa boradi.
- **Ruxsatlar oynasi** (`/desktop/sozlash`): birinchi ishga tushirishda ketma-ket — papkalar (AI faqat tanlangan papkalarda ishlaydi), bildirishnomalar, mikrofon, kompyuter kuchi (foiz, tezlik, qolgan vaqt), xotira. Ilova menyusi → «Ruxsatlar va lokal AI».
- **Xavfsizlik:** har bir kompyuter alohida qurilma (`_lib/devices.js`, sessiya ichida `did`); Sozlamalar → Kompyuterlar'dan uzilsa sessiya darhol (≤ 1 daqiqa) bekor. (v3.1.0 dan oldin ulangan ilova sessiyalari roʻyxatda yoʻq — ularni «Hamma joydan chiqish» bekor qiladi.) Yangi kompyuter ulansa yoki email+parol bilan kirilsa — egasiga push + Telegram xabar. «Hamma joydan chiqish» (`_lib/session-epoch.js`). Parolni taxmin qilish: bir email'ga 15 daqiqada 8 ta xato → 15 daqiqa qulf (`_lib/login-guard.js`).
- **Yuklab olish sahifasi:** bosilganda jonli yoʻriqnoma ochiladi. Brauzerdagi aniq foizni GitHub boshqa saytga bermaydi (CORS), shuning uchun u brauzerning oʻz yuklab olishlar belgisida koʻrinadi; ilova ichidagi yuklab olishlar haqiqiy foiz bilan.

### Tarif muddati (v3.6.0)
Tarif **roppa-rosa 1 oy**: 1-yanvar 14:30 da olinsa — 1-fevral 14:30 da oʻzi uziladi (`src/lib/plan-date.js`, Toshkent vaqti; 31-yanvar → 28-fevral → 31-mart). Uzilgach hamma tarif bir xil — bepul Lite'ga oʻtadi (`resolveEffectivePlan` → `expired`), bepul sinovga tushmaydi va qayta sinov berilmaydi (`trialAvailable`; faqat bonus kunlari tugaganlarga beriladi). Foydalanuvchiga: sayt va ilovada «Tarifingiz tugadi» oynasi (`components/PlanWatch.jsx`, oʻsha daqiqada), bir kun oldin va tugagan kuni push + Telegram (`_lib/plan-notify.js`, kunlik cron).

### Tariflar va oʻtish (v3.0.0)
Pro — 100 000, Max — 150 000, **Ultra** (avvalgi «Pro Max», ichki id `promax` oʻzgarmagan) — 200 000 soʻm/oy. Yuqoriroq tarif sotib olinsa — eski tarif oʻchadi, yangisi **bugundan 1 oy** (`planPurchaseEffect`, `_lib/user-plan.js`). Xuddi shu tarif — muddat uzayadi. Pastroq tarif — faol yuqori tarif tugaguncha Payme/Click/Stars'da bloklanadi; karta + chek orqali kelsa — tasdiqlanganda pullik qiymatiga mos kun qoʻshiladi.

### Dizayn va animatsiyalar (v2.8.0)
- **Harakat tizimi** (`globals.css` → «v2.8.0 — HARAKAT VA NUR TIZIMI», `src/components/fx/`): `TypeText` (harfma-harf yoziladigan sarlavha, gradient bilan ham), `Constellation` (yulduzlar turkumi foni, canvas), `Waveform` (nurli ovoz toʻlqini), `OrbitStreak` (obyekt atrofida aylanuvchi kometa), `NeonFrame` (yuguruvchi neon punktir), `Sparkles`, `Icon3D`, `useTilt`, `CountUp`. Hammasi `prefers-reduced-motion`ni hurmat qiladi; canvas animatsiyalar ekrandan chiqsa/tab yashirinsa toʻxtaydi.
- **Scroll animatsiyalari (AOS uslubida, kutubxonasiz)**: `src/components/fx/reveal.jsx` → `useReveal`, `RevealBox`; `Card`'ga `reveal="fade-up|rise|zoom-in|flip-up…"` prop. Holat React ichida (bitta umumiy IntersectionObserver), JS ishlamasa `layout.jsx`'dagi zaxira 4 s da kontentni ochadi.
- **Chat (telefon)**: yangi savol ekran tepasiga chiqadi, javob ostida yoziladi — ekran sakramaydi (`ChatMessages.jsx`). Kompyuterda avvalgidek pastga yopishadi.
- **3D ikonkalar**: `public/3d/*.webp` — Microsoft Fluent Emoji 3D (MIT, `public/3d/LICENSE-fluent-emoji.txt`); `sovga.webp` oltin-oq rangga boʻyalgan.
- **Referal havola**: `src/lib/site.js` → `PUBLIC_SITE_URL` (standart `https://toshkentgpt.uz`, xohlasangiz `NEXT_PUBLIC_SITE_URL`). toshkentgpt.uz → www.toshkentgpt.uz ga `?ref=` bilan yoʻnaltiriladi, Google kirish shu domenda ishlaydi.

---

## Loyiha tuzilishi

```
src/
  app/
    page.jsx                 # asosiy chat (butun holat shu yerda)
    layout.jsx               # meta, shriftlar, mavzu
    plans.js                 # tariflar konfiguratsiyasi (frontend + backend)
    admin/                   # admin paneli
    api/
      chat/route.js          # veb-chat: SSE streaming, buyruqlar, fayllar
      upload/route.js        # Vercel Blob client-upload tokeni (katta fayllar)
      clips/                 # Podkast → klip: worker'ga yuborish, holat, fayl proksi
      telegram/webhook/      # Telegram bot (chat bilan bir xil mantiq)
      voice/, stt/, tts/     # ovoz
      video-ai/, expertise/, referral/, plan/, profile/, admin/...
      _lib/
        ai-generation.js     # UMUMIY AI mantiq: tizim ko'rsatmasi, model/tarif,
                             # rasm (provayderlar), qidiruv, kod, taqdimot
        user-plan.js         # tariflar, limitlar, sinov oynalari
        user-profile.js      # Redis'dagi profil (+ AI o'rgangan faktlar)
        moderation.js        # nomaqbul til, bloklash
        telegram.js          # Telegram Bot API yordamchilari
        document-extract.js  # PDF/DOCX/XLSX -> matn
        attachments.js       # biriktirmalar: Blob -> inline / Gemini Files API
        redis.js, admin.js, push.js, tts.js, ai-video.js, ...
    klip/page.jsx            # Podkast → klip studiyasi
    (sahifalar: tariflar, sozlamalar, yordam, mutaxassislik, video-ai, ...)
  components/                # Header, Sidebar, ChatInput, MessageBubble, VoiceMode, ...
  lib/                       # brauzer tomonidagi sof yordamchilar (storage, session, files, upload, version)
  auth.js                    # NextAuth (Google, JWT)
local-worker/                # Python worker: rasm (Stable Diffusion) va video (SVD)
public/                      # ikonkalar, manifest, service worker
```

### Muhim dizayn qarorlari

- **Bitta AI mantiq — ikki kanal.** `_lib/ai-generation.js` ham veb-chat, ham Telegram tomonidan ishlatiladi: tizim koʻrsatmasi (sana/vaqt, profil faktlari, til, sohaviy bilim), tarifga qarab model va «oʻylash darajasi», rasm chizish provayderlari zanjiri.
- **Foydalanuvchi faqat serverda aniqlanadi.** Email sessiyadan olinadi; mijoz yuborgan profil/emailga ishonilmaydi (limitni chetlab oʻtish va prompt injection oldini olish uchun). AI oʻzi yozadigan `[[ESLA: kalit=qiymat]]` faktlari uzunlik va soni boʻyicha cheklangan, tizim maydonlarini (`onboarded`, `mutaxassislik`) oʻzgartira olmaydi.
- **Redis ishlamasa ham chat toʻxtamaydi** — hamma joyda «xatoga chidamli» (fallback Lite).
- **Streaming xavfsiz yopiladi** — foydalanuvchi «Toʻxtatish»ni bossa, Gemini oqimi ham toʻxtatiladi (token tejaladi), yopilgan oqimga yozish xato bermaydi.
- **Xatolarga chidamlilik** (`withRetry`, `friendlyAiError` — `_lib/ai-generation.js`): 429/5xx/tarmoq xatosida 2 marta qayta urinish, model topilmasa standart modelga tushish, vositalar xato bersa ularsiz, eski suhbat ipi eskirgan bo'lsa usiz; qisman kelgan javob yo'qotilmaydi; foydalanuvchiga texnik emas, tushunarli xabar.
- **Server-boshqaruvli sozlamalar** (`_lib/settings.js`, `/api/settings`): e'lon banneri, texnik ishlar rejimi (chat va Telegram 503 bilan to'xtaydi), funksiya tugmachalari (avto vositalar, davom-savollar, fikrlash, klip…) — admin paneldan, deploy'siz.
- **Telemetriya** (`_lib/stats.js`): faqat sonlar (kanal, tur, model, muvaffaqiyat, vaqt), xabar mazmuni saqlanmaydi; oxirgi 200 xato jurnali.
- **Telegram update dedup** — Telegram bir xil update'ni qayta yuborsa (uzoq javoblarda boʻladi), ikki marta javob berilmaydi.

---

## Deploy (Vercel)

1. Repozitoriyni Vercel'ga ulang, `.env.example`dagi oʻzgaruvchilarni Environment Variables'ga kiriting.
2. Marketplace'dan **Upstash for Redis** qoʻshing (env'lar oʻzi toʻldiriladi).
3. `vercel.json` da cron bor: har kuni 08:00 UTC `/api/cron/plan-reminders` (tarifi tugayotganlarga push). `CRON_SECRET` ni sozlang.
4. Request body ~4.5 MB bilan cheklangan — shuning uchun 3 MB dan katta fayllar va barcha video/audio Vercel Blob orqali yuklanadi (`BLOB_READ_WRITE_TOKEN`). `/api/chat` `maxDuration = 300` (Fluid compute) — katta video Gemini'da qayta ishlanguncha kutadi.

---

## Versiya va oʻzgarishlar

Joriy versiya va «Nimalar yangilandi?» roʻyxati: [`src/lib/version.js`](./src/lib/version.js). Yangi funksiya qoʻshilganda `APP_VERSION` oshiriladi — eski foydalanuvchilarga avtomatik oyna chiqadi.

Muallif: Farhod Gʻofurov.
