// ============================================================
// v2.8.0: "Yozuv mashinkasi" matni — harflar birin-ketin paydo bo'ladi,
// oxirida kursor bir necha marta miltillab yo'qoladi.
//
// Faqat CSS (JS taymer yo'q): har bir harfga kechikish (--t) beriladi.
// Gradient qism (masalan ism) uchun ham ishlaydi — harflar opacity emas,
// visibility bilan ochiladi (background-clip: text shunda to'g'ri chiziladi).
// Ekran o'quvchilar uchun to'liq matn alohida (sr-only) beriladi.
// prefers-reduced-motion — matn darhol ko'rinadi.
//
// segments: [{ text, className }] — har bo'lak o'z uslubida (masalan gradient).
// ============================================================

// Matnni bo'lak → so'z/bo'shliq → harf ko'rinishiga keltiradi (har harfning umumiy tartib raqami bilan).
function buildModel(segs) {
  let idx = 0;
  const out = segs.map((seg) => {
    const parts = String(seg.text || '')
      .split(/(\s+)/)
      .filter(Boolean)
      .map((part) => {
        if (/^\s+$/.test(part)) {
          idx += part.length;
          return { space: part };
        }
        const chars = Array.from(part).map((ch) => ({ ch, i: idx++ }));
        return { chars };
      });
    return { className: seg.className, parts };
  });
  return { segs: out, total: idx };
}

export default function TypeText({ segments, text, speed = 42, delay = 0, className = '', caret = true, as: Tag = 'span' }) {
  const segs = segments || [{ text: text || '' }];
  const full = segs.map((s) => s.text).join('');
  const model = buildModel(segs);

  return (
    <Tag className={`tg-tw ${className}`}>
      <span className="sr-only">{full}</span>
      <span aria-hidden="true">
        {model.segs.map((seg, si) => (
          <span key={si} className={seg.className}>
            {seg.parts.map((part, pi) =>
              part.space ? (
                part.space
              ) : (
                <span key={pi} className="tg-tw-word">
                  {part.chars.map(({ ch, i }) => (
                    <span
                      key={i}
                      className={`tg-tw-c ${caret ? 'tg-tw-caret' : ''} ${caret && i === model.total - 1 ? 'tg-tw-last' : ''}`}
                      style={{ '--t': `${delay + i * speed}ms`, '--s': `${speed}ms` }}
                    >
                      {ch}
                    </span>
                  ))}
                </span>
              )
            )}
          </span>
        ))}
      </span>
    </Tag>
  );
}

/** Matn yozib bo'linguncha ketadigan vaqt (ms) — keyingi animatsiyalarni shunga moslash uchun. */
export function typeDuration(text, speed = 42, delay = 0) {
  return delay + String(text || '').length * speed;
}
