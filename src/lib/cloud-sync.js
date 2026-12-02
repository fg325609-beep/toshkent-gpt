// ============================================================
// Bulut sinxroni uchun sof yordamchilar (v2.5.0) — React'ga bog'liq emas,
// shuning uchun alohida sinab ko'rish oson.
// ============================================================

export function ts(value) {
  return Date.parse(value || '') || 0;
}

/**
 * Serverdan kelgan (yengillashtirilgan) suhbatni mahalliy nusxa bilan
 * birlashtiradi: matn/sarlavha serverdan, og'ir narsalar (base64 rasm,
 * ovoz, "qayta yozdirish" uchun saqlangan fayllar) mahalliy nusxadan.
 */
export function mergeRemoteSession(local, remote) {
  const localMsgs = new Map((local?.messages || []).map((m) => [m.id, m]));
  const messages = (remote?.messages || []).map((rm) => {
    const lm = localMsgs.get(rm.id);
    const out = { ...(lm || {}), ...rm };
    if (rm.image) {
      out.image = rm.image.omitted ? lm?.image : { ...rm.image, dataUrl: rm.image.url || rm.image.dataUrl };
      if (!out.image) delete out.image;
    }
    if (rm.file?.omitted) {
      out.file = lm?.file;
      if (!out.file) delete out.file;
    }
    if (Array.isArray(rm.attachments)) {
      out.attachments = rm.attachments.map((a) => {
        const la = lm?.attachments?.find((x) => x.id === a.id);
        return { ...(la || {}), ...a, previewUrl: a.previewUrl || la?.previewUrl || null };
      });
    }
    if (lm?.audio?.base64 && !rm.audio?.url) out.audio = lm.audio;
    return out;
  });
  return { ...(local || {}), ...remote, messages: messages.length ? messages : local?.messages || [] };
}

/** Suhbatda foydalanuvchi xabari bormi (bo'sh "Yangi suhbat"lar bulutga yuborilmaydi). */
export function hasUserMessage(session) {
  return Boolean(session?.messages?.some((m) => m.role === 'user'));
}

/**
 * Mahalliy ro'yxatga server ma'lumotini qo'llaydi.
 * remoteFull — to'liq olib kelingan suhbatlar; deleted — [{id, at}].
 */
export function applyCloudState(localSessions, remoteFull, deleted) {
  const del = new Map((deleted || []).map((d) => [d.id, d.at]));
  let next = localSessions.filter((s) => {
    const at = del.get(s.id);
    return !(at && ts(s.updatedAt) < at);
  });
  for (const remote of remoteFull || []) {
    const i = next.findIndex((s) => s.id === remote.id);
    const merged = mergeRemoteSession(i >= 0 ? next[i] : null, remote);
    if (i >= 0) next[i] = merged;
    else next.push(merged);
  }
  next = [...next].sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
  return next;
}
