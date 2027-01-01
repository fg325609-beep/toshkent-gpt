// ============================================================
// Ilova versiyasi — HAR SAFAR muhim funksiya qo'shilganda shu raqam
// oshiriladi (masalan 2.0.0 -> 2.1.0). Interfeysning bir necha joyida
// (Sidebar, Sozlamalar) ko'rsatiladi, va CHANGELOG "Nimalar yangilandi?"
// oynasida foydalanuvchiga ko'rsatiladi (page.jsx'da localStorage bilan
// solishtirib, versiya oshgan bo'lsa avtomatik chiqadi).
// ============================================================
export const APP_VERSION = '3.6.0';
/** Shu versiyada «Nimalar yangilandi?» oynasi o'zi ochilmaydi (roʻyxat Sozlamalarda turadi). */
export const QUIET_VERSION = '3.6.0';
 
export const CHANGELOG = [
  {
    version: '3.6.0',
    items: [
      '📅 Tarif roppa-rosa 1 oy: qaysi sanada olinsa, keyingi oyning oʻsha kuni tugaydi va xabar beriladi',
      '🔄 Kompyuter ilovasi (1.6.0) endi oʻzini oʻzi yangilaydi, F5 ham ishlaydi',
    ],
  },
  {
    version: '3.5.0',
    items: [
      '🔊 Yordamchi (ilova 1.5.0) endi oʻz ichki oʻzbekcha ovozida gapiradi: internetsiz va limitsiz',
      '💬 Kelgan xabarlarni aytadi, soʻrasangiz oʻqib beradi',
      '🌙 Kun yakuni va ertangi reja, fokus rejimi, ekrandagi matnni oʻqib berish',
    ],
  },
  {
    version: '3.4.2',
    items: ['✨ Ekrandagi yordamchi endi ToshkentGPT logotipi bilan (ilova 1.4.2)'],
  },
  {
    version: '3.4.1',
    items: [
      '🔊 Ovozli yordamchi (ilova 1.4.1): ovozini sinab koʻrish va karnayni tanlash mumkin, ovoz chiqmasa sababini aytadi',
      '✍️ Unga xohlagan ismingizni, eslatmaga xohlagan narsangizni oʻzingiz yozasiz',
      '⏰ «Ertaga soat 9 da bankka borish» deb yozsangiz, vaqtini oʻzi tushunadi',
    ],
  },
  {
    version: '3.4.0',
    items: [
      '🎙 Kompyuter ilovasida ovozli yordamchi (1.4.0): ismini aytsangiz javob beradi, ismini oʻzingiz tanlaysiz',
      '🖥 Aytgan ishingizni bajaradi: ilova va saytlarni ochadi, qidiradi, fayl va hujjatlar bilan ishlaydi',
      '⏰ Oʻzi eslatadi: namoz vaqtlari, yozib qoʻygan ishlaringiz, telefonga qoʻngʻiroq, kun rejasi',
    ],
  },
  {
    version: '3.3.0',
    items: [
      '⚡️ Kod boʻlimi tezroq va barqarorroq: AI javobi kechiksa, ish uzilib qolmaydi',
      '🔌 Gmail, Google Calendar, Google Drive va Notion’ni ulash mumkin («Ulangan xizmatlar»)',
      '💻 Kompyuter ilovasi yangilandi (1.3.0)',
      '🔧 Tuzatildi: «Server javob bermadi» xatosi, kompyuter modeli koʻrinmasligi',
    ],
  },
  {
    version: '3.2.0',
    items: [
      '💬 Kod boʻlimi endi Chat bilan bir xil: bitta katta yozish qatori, oddiy soʻz bilan yozasiz',
      '💻 Yozgan ishingizni AI kompyuteringizning oʻzida bajaradi: fayllar, ilovalar, sozlamalar, video va oʻyinlar',
      '🌐 Ilovasiz ham ishlaydi: brauzerda papka tanlab, fayllarni saralash, hisob-kitob, video yasash mumkin',
      '👋 Birinchi kirishda qisqa tanishuv chiqadi; keyin faqat «Nimalar qila oladi» bosilganda',
      '🔑 Tuzatildi: kompyuter ilovasida «Google bilan kirish» 404 xato bermaydi',
    ],
  },
  {
    version: '3.1.0',
    items: [
      '🎙 Yangi oʻzbekcha ovozlar (ElevenLabs): Dilzoda, Laylo, Davronbek va boshqalar — ayol/erkak tanlanadi',
      '🗣 «…haqida ovozli aytib ber» — AI javobni oʻzi ovoz bilan aytadi; matn ham yonida turadi',
      '▶️ Yangi audio pleyer: toʻlqin, vaqt, oldinga-orqaga surish, yuklab olish; xato boʻlsa — «Qayta urinish»',
      '⌨️ Code boʻlimida yozish qatori chatdagidek — telefon va planshetda ekran pastida doim koʻrinadi',
      '💻 Kompyuter kuchi: kuchli kompyuterda kod va rasm AI shu yerning oʻzida ishlaydi — limit sarflanmaydi',
      '🧠 Kompyuter xotirasi: AI muhim narsalarni shifrlangan holda eslab qoladi, xohlasangiz — akkaunt bilan sinxron',
      '📊 Excel, CSV, JSON fayllarni kompyuterning oʻzida tahlil qilish — fayl serverga yuborilmaydi',
      '🔐 Xavfsizlik: yangi kompyuter ulansa — xabar; Sozlamalar → Kompyuterlar’dan bir tugma bilan uzish, «Hamma joydan chiqish»',
      '🛡 Parolni taxmin qilishdan himoya: koʻp notoʻgʻri urinishda kirish vaqtincha yopiladi',
      '✅ Ilova birinchi ochilganda ruxsatlar ketma-ket soʻraladi; lokal AI foiz bilan yuklanadi',
    ],
  },
  {
    version: '3.0.0',
    items: [
      '💻 ToshkentGPT endi kompyuterga oʻrnatiladi: Windows, macOS va Linux — «Yuklab olish» sahifasida',
      '🤖 Code’da yangi «Kompyuter» rejimi: AI ilovalarni ochadi, dastur oʻrnatadi, sozlamalarni oʻzgartiradi, fayllarni tartiblaydi',
      '🩺 «Kompyuterim nega sekin?» — AI tekshirib, sababini va yechimini aytadi',
      '⏰ Agentlar: jadval boʻyicha oʻzi ishlaydigan avtomatlashtirish (zaxira nusxa, tozalash, eslatma)',
      '🛡 Har bir amaldan oldin kompyuteringiz «Ruxsat berasizmi?» deb soʻraydi; xavfli amallar bloklangan',
      '💳 Yangi narxlar: Pro — 100 000, Max — 150 000, Ultra (avvalgi Pro Max) — 200 000 soʻm',
      '⬆️ Yuqoriroq tarifga oʻtsangiz — eski tarif oʻrniga yangisi bugundan 1 oyga beriladi',
    ],
  },
  {
    version: '2.9.0',
    items: [
      '🧑‍💻 Yangi rejim — Code: tepadagi «Chat | Code» tugmasi bilan almashtiriladi',
      '🎬 3D animatsiyali video: gʻoyani yozasiz — AI kodini yozadi, kompyuteringiz MP4 qilib beradi',
      '⚡ Ogʻir ish serverda emas, sizning videokartangizda — sifatli va tez (Reels, YouTube formatlari)',
      '🕹 Interaktiv rejim: mini-oʻyin, 3D sahna yoki sayt — brauzerning oʻzida ishlaydi',
      '🎵 Videoga oʻz musiqangizni qoʻshish, xato boʻlsa — «AI tuzatsin» bir tugma bilan',
      '🔓 Code — Pro, Max va Pro Max tariflarida (qolganlarga jonli namuna koʻrsatiladi)',
    ],
  },
  {
    version: '2.8.0',
    items: [
      '✨ Yangi dizayn: jonli animatsiyalar, nurli kartalar va 3D ikonkalar — butun ilovada',
      '👋 Salomlashuv harfma-harf yoziladi, «Tezkor boshlash» kartalari 3D boʻlib chiqadi',
      '🔐 Kirish sahifasi yangilandi: yulduzlar turkumi foni va logotip atrofida imkoniyatlar',
      '🎙 Ovoz studiyasida nurli ovoz toʻlqini, tariflar atrofida aylanuvchi nur',
      '🎁 Doʻstlarni taklif qilish: yangi sahifa va havola endi rasmiy toshkentgpt.uz manzilida',
      '🧭 Yon panelda «Doʻstlarni taklif qilish» alohida, «Taklif va shikoyat» toʻgʻri sahifani ochadi',
      '📱 Telefonda javob yozilayotganda ekran sakramaydi: savol tepada turadi, javob ostida yoziladi',
      '🌊 Sahifalarni pastga aylantirganda bloklar chiroyli paydo boʻladi',
    ],
  },
  {
    version: '2.6.0',
    items: [
      '🎙 Ovoz endi toza: boshida ortiqcha gap oʻqilmaydi — faqat sizning matningiz',
      '👨 Erkak ovozi qoʻshildi: «erkak ovozida oʻqib ber» yoki /ovoz erkak … (ayol ovozi ham qoldi)',
      '🎭 Hissiyot bilan oʻqiydi: quvonch, hayrat, gʻam, hazil — maʼnosiga qarab, xuddi odamdek',
      '🧬 Oʻz ovozingizni klonlang: 1 daqiqa yozasiz — istalgan matn oʻz ovozingizda (pullik paket)',
      '🎚 Yangi «Ovoz studiyasi» sahifasi: ovozlarni tinglab tanlash, MP3 yuklab olish',
      '🧾 Kartaga toʻlov endi chek rasmi bilan — admin bir tugma bilan tasdiqlaydi, tezroq yoqiladi',
      '⭐ Telegram Stars bilan toʻlov: botda /tolov yoki saytda «Telegram Stars» — narx oʻsha, tarif darhol yoqiladi',
    ],
  },
  {
    version: '2.5.0',
    items: [
      '🎨 Barcha sahifalar (Sozlamalar, Tariflar, Yordam, Fayllar, Huquqiy…) yangi zamonaviy dizaynda',
      '⚡ Uzun javoblar endi qotmaydi va uzilmaydi: tez chizish, juda uzun javob avtomatik davom etadi',
      '🔄 Javob fonda yoziladi — internet uzilsa yoki ilovadan chiqsangiz ham, qaytganingizda davomi chiqadi',
      '☁️ Suhbatlar bulutda: telefon va kompyuterda bir xil tarix',
      '🔗 Suhbatni havola bilan ulashish',
      '💳 Payme va Click orqali toʻlov — tarif darhol yoqiladi (javob yozilayotgan paytda toʻlasangiz ham yoʻqolmaydi)',
      '💾 Sahifani yangilasangiz yoki yopsangiz ham endigina yozgan savolingiz va javob saqlanib qoladi',
      '🧠 Eng yangi Gemini 3.8 Flash + AI oʻzi kod yozib hisoblaydi',
    ],
  },
  {
    version: '2.4.1',
    items: [
      '🛠️ «So\'rovlar juda ko\'p» xatosi tuzatildi: limit tugasa bot kutib qolmaydi — darhol boshqa modelga o\'tadi',
      '🆓 Tekin zaxira serverlar (Groq va boshqalar): Gemini limiti tugasa ham suhbat davom etadi',
      '🔊 «Ovozga aylantir» endi chatda ishlaydi — MP3 pleyer va yuklab olish; yangi /ovoz buyrug\'i (Telegram\'da ham)',
      '⏱️ Uzoq o\'ylash/qidiruvda ulanish uzilmaydi',
    ],
  },
  {
    version: '2.4.0',
    items: [
      '🌐 Bot endi o\'zi internetdan qidiradi va havolalarni o\'qiydi — javob ostida manbalar chiqadi (Pro va undan yuqori)',
      '🧠 «Fikrlash jarayoni» — javobdan oldin bot nimani o\'ylayotganini ko\'rasiz',
      '🎬 5 GB gacha video/audio — GB\'lab podkastni ham tashlang, AI ko\'radi va eshitadi',
      '✂️ Podkast → klip: tiniq sifat (NVIDIA tezlashtirish), pauzalarni o\'zi kesadi, yuzga qarab 9:16 kadrlash, klip sonini o\'zi tanlaydi',
      '✨ Harakatlanuvchi logotip, yangi boshlanish ekrani, suhbatga avtomatik nom, e\'lon banneri',
      '🛡️ Xatolarga chidamlilik: server band bo\'lsa qayta urinish, tushunarli xabarlar, qisman javob saqlanadi',
      '📣 Har bir sahifa uchun ijtimoiy tarmoq kartasi (Telegram, Instagram, WhatsApp, X) va dinamik OG rasm',
      '📊 Admin panel: tizim holati, AI foydalanish statistikasi, xatolar jurnali, e\'lon va texnik ishlar rejimi',
    ],
  },
  {
    version: '2.3.0',
    items: [
      '✨ Yangi, zamonaviy interfeys: toʻliq kenglikdagi javoblar, kod ranglari, davom-savol tugmalari, sudrab tashlash',
      '🎬 Video va audio yuklab tahlil qildiring — 500 MB gacha, bir xabarga 6 tagacha fayl',
      '✂️ Podkast → klip: uzun videodan hookʼli, subtitrli, 9:16 kliplar (Max / Pro Max)',
      '📌 Suhbatlarni qadash, qayta nomlash; sana boʻyicha guruhlar; Ctrl+Shift+O — yangi suhbat, Esc — toʻxtatish',
      '🤖 Telegram bot: davom-savollar tugma sifatida',
      '📊 Admin panel: bugungi faol/yangi foydalanuvchilar, boʻlimlar navigatsiyasi',
    ],
  },
  {
    version: '2.2.0',
    items: [
      '📄 Word (.docx) va Excel (.xlsx) fayllarni ham yuklab, mazmuni boʻyicha savol bering',
      '🤖 Telegram bot endi rasm va fayllarni (PDF, Word, Excel, matn) tushunadi',
      '🧹 Telegram: /yangi — suhbatni boshidan boshlash, /holat — tarif va limit, /yordam',
      '📅 Bot bugungi sana va Toshkent vaqtini biladi',
      '🖼️ Telegramdagi /rasm ham saytdagi kabi sifatli — tavsif inglizchaga oʻgirilib chiziladi',
      '🛡️ Moderatsiya aniqroq — oddiy soʻzlar (masalan "рубля") endi nomaqbul deb hisoblanmaydi',
    ],
  },
  {
    version: '2.1.0',
    items: [
      "🎓 \"Men nimani o'rganishim kerak?\" — kasbingizga oid hujjat yuklab, botni o'z sohangiz bo'yicha maxsus yordamchiga aylantiring",
      '🎨 Yangi, aniq koʻrinadigan logotip va ilova belgilari',
      "🚫 Nomaqbul tilni aniqlab, avtomatik ogohlantirish/bloklash tizimi",
      "🔊 MP3 sifatida yuklab olinadigan, barqaror ovozli oʻqish",
      "💳 Toʻlovni tasdiqlashda summaga qarab avtomatik oy hisoblash",
    ],
  },
  {
    version: '2.0.0',
    items: [
      "🎨 /rasm — AI orqali rasm chizish",
      "📊 /prezentatsiya — haqiqiy PowerPoint fayl yaratish",
      "📄 PDF fayllarni yuklab, mazmunini muhokama qilish",
      "🌍 Bot javoblarini boshqa tilda (rus/ingliz) olish",
      "🤖 Telegram bot — hisobingizni bogʻlab, Telegramdan ham foydalaning",
      "🎁 Doʻstlarni taklif qilib ikkovlashib bonus tarif oling",
      "🔄 Javobni qayta yozdirish, tahrirlash va baholash",
    ],
  },
];
 