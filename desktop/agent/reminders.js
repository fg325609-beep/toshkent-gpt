'use strict';

// ============================================================
// Eslatmalar, vazifalar va taymerlar (v1.4.0) — faqat shu kompyuterda saqlanadi.
// Vaqti kelganda onFire(item, { late }) chaqiriladi. Kompyuter uxlab yotgan paytda o'tib ketgani —
// uyg'onishi bilan aytiladi (12 soatdan eskisi — jim ro'yxatda qoladi).
// ============================================================

const fs = require('node:fs');
const path = require('node:path');

const MAX_ITEMS = 300;
const MAX_LOG = 400;
const LATE_MS = 12 * 3600e3;
const dayKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

/** Takrorlanadigan eslatmaning keyingi vaqti (after dan keyingisi). */
function nextTime(at, repeat, after) {
  if (!repeat) return null;
  let d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  if (repeat.kind === 'every') {
    const step = Math.max(60e3, Number(repeat.everyMs) || 0);
    const k = Math.floor((after - d) / step) + 1;
    return new Date(d.getTime() + Math.max(1, k) * step);
  }
  for (let i = 0; i < 800; i++) {
    const n = new Date(d);
    if (repeat.kind === 'yearly') n.setFullYear(n.getFullYear() + 1);
    else n.setDate(n.getDate() + 1);
    d = n;
    if (d <= after) continue;
    if (repeat.kind === 'weekdays' && [0, 6].includes(d.getDay())) continue;
    if (repeat.kind === 'weekly' && !(repeat.days || []).includes(d.getDay())) continue;
    return d;
  }
  return null;
}

function cleanRepeat(r) {
  if (!r || typeof r !== 'object') return null;
  if (['daily', 'weekdays', 'yearly'].includes(r.kind)) return { kind: r.kind };
  if (r.kind === 'weekly') {
    const days = [...new Set((r.days || []).map(Number))].filter((n) => n >= 0 && n <= 6);
    return days.length ? { kind: 'weekly', days } : null;
  }
  if (r.kind === 'every') {
    const ms = Math.round(Number(r.everyMs) || 0);
    return ms >= 60e3 && ms <= 7 * 86400e3 ? { kind: 'every', everyMs: ms } : null;
  }
  return null;
}

function createReminders({ file, onFire, onChange, clock = () => new Date() }) {
  let data = { items: [], log: [] };
  let timer = null;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(j.items)) data = { items: j.items.slice(0, MAX_ITEMS), log: Array.isArray(j.log) ? j.log.slice(-MAX_LOG) : [] };
  } catch {}

  function save() {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
    } catch {}
    onChange?.();
  }

  function schedule() {
    clearTimeout(timer);
    const now = clock().getTime();
    const next = data.items.filter((x) => x.at && !x.done && !x.fired).map((x) => Date.parse(x.at)).sort((a, b) => a - b)[0];
    if (next === undefined) return;
    // Uzoq kutishda kompyuter uxlashi mumkin — har 30 soniyada qayta qaraymiz.
    timer = setTimeout(tick, Math.max(50, Math.min(30e3, next - now)));
  }

  function tick() {
    const now = clock();
    let changed = false;
    for (const it of [...data.items]) {
      if (!it.at || it.done || it.fired || Date.parse(it.at) > now.getTime()) continue;
      let late = now.getTime() - Date.parse(it.at);
      const snap = { ...it };
      if (it.repeat) {
        // Bir necha marta o'tib ketgan bo'lsa — faqat eng oxirgisi hisobga olinadi.
        let last = new Date(it.at);
        for (let i = 0; i < 400; i++) {
          const x = nextTime(last, it.repeat, last);
          if (!x || x > now) break;
          last = x;
        }
        late = now - last;
        // "Har soatda suv iching" uxlab turgan paytdagisi — kechikib aytilmaydi.
        if (it.repeat.kind === 'every' && late > 90e3) late = Infinity;
        const n = it.base && Date.parse(it.base) > now.getTime() ? new Date(it.base) : nextTime(it.base || it.at, it.repeat, now);
        it.at = n ? n.toISOString() : null;
        delete it.base;
      } else if (it.kind === 'timer') data.items = data.items.filter((x) => x !== it);
      else it.fired = now.toISOString();
      changed = true;
      if (late <= LATE_MS) {
        try {
          onFire?.(snap, { late: late > 90e3 });
        } catch {}
      }
    }
    if (changed) save();
    schedule();
  }

  function add({ text = '', at = null, repeat = null, kind = 'remind' }) {
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const when = at ? new Date(at) : null;
    if (when && Number.isNaN(when.getTime())) throw new Error('Vaqt notoʻgʻri');
    if (!t && kind !== 'timer') throw new Error('Matn yoʻq');
    if (data.items.length >= MAX_ITEMS) {
      // Eng eski bajarilganlarini chiqaramiz.
      const i = data.items.findIndex((x) => x.done || x.fired);
      if (i < 0) throw new Error('Eslatmalar juda koʻp');
      data.items.splice(i, 1);
    }
    const it = { id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind: ['remind', 'todo', 'timer'].includes(kind) ? kind : 'remind', text: t, at: when ? when.toISOString() : null, repeat: when ? cleanRepeat(repeat) : null, created: clock().toISOString() };
    data.items.push(it);
    save();
    schedule();
    return it;
  }

  const get = (id) => data.items.find((x) => x.id === id) || null;

  function update(id, patch) {
    const it = get(id);
    if (!it) return null;
    if (typeof patch.text === 'string' && patch.text.trim()) it.text = patch.text.trim().slice(0, 300);
    if ('at' in patch) {
      const d = patch.at ? new Date(patch.at) : null;
      if (d && Number.isNaN(d.getTime())) throw new Error('Vaqt notoʻgʻri');
      it.at = d ? d.toISOString() : null;
      delete it.fired;
      delete it.base;
      if (!d) it.repeat = null;
    }
    if ('repeat' in patch) it.repeat = it.at ? cleanRepeat(patch.repeat) : null;
    save();
    schedule();
    return it;
  }

  /** "Bajarildi": bir martalik — ro'yxatdan "qilingan ishlar"ga o'tadi, takrorlanadigani — faqat bugungisi. */
  function done(id) {
    const it = get(id);
    if (!it) return false;
    addLog(it.text, 'odam');
    if (!it.repeat) {
      it.done = clock().toISOString();
      it.at = null;
    }
    save();
    schedule();
    return true;
  }

  function snooze(id, minutes = 10) {
    const it = get(id);
    if (!it) return null;
    const at = new Date(clock().getTime() + Math.max(1, Math.min(1440, minutes)) * 60e3);
    if (it.repeat) {
      if (!it.base) it.base = it.at; // asl jadval buzilmasin
    }
    it.at = at.toISOString();
    delete it.fired;
    delete it.done;
    save();
    schedule();
    return at;
  }

  function remove(id) {
    const n = data.items.length;
    data.items = data.items.filter((x) => x.id !== id);
    if (data.items.length === n) return false;
    save();
    schedule();
    return true;
  }

  function addLog(text, by = 'yordamchi') {
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!t) return;
    data.log.push({ at: clock().toISOString(), text: t, by });
    data.log = data.log.slice(-MAX_LOG);
    save();
  }

  /** Bugungi ishlar: vaqti bugun keladigan eslatmalar va muddatsiz vazifalar. */
  function today() {
    const k = dayKey(clock());
    const open = data.items.filter((x) => !x.done && x.kind !== 'timer');
    return {
      timed: open.filter((x) => x.at && !x.fired && dayKey(x.at) === k).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
      todo: open.filter((x) => !x.at || x.fired),
      done: data.log.filter((x) => dayKey(x.at) === k),
    };
  }

  function list() {
    const open = data.items.filter((x) => !x.done);
    const key = (x) => (x.at && !x.fired ? Date.parse(x.at) : Number.MAX_SAFE_INTEGER);
    return open.sort((a, b) => key(a) - key(b)).map((x) => ({ ...x }));
  }

  schedule();
  return { add, update, done, snooze, remove, list, get, today, addLog, tick, stop: () => clearTimeout(timer) };
}

module.exports = { createReminders, nextTime, cleanRepeat, dayKey };
