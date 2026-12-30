'use client';

// ============================================================
// v3.2.0: Kod bo'limi suhbatlari — shu kompyuterda saqlanadi (IndexedDB:
// videolar kodi localStorage'ga sig'maydi). Serverga yuborilmaydi.
// Har bir suhbat egasining emaili bilan — boshqa hisobga ko'rinmaydi.
// ============================================================

const DB = 'toshkentgpt-code';
const STORE = 'chats';
const MAX = 60;

let dbp = null;
function open() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'id' });
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error);
      rq.onblocked = () => reject(new Error('blocked'));
    }).catch((e) => {
      dbp = null;
      throw e;
    });
  }
  return dbp;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const rq = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(rq?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** Barcha suhbatlar (yangisi birinchi). Saqlash ishlamasa (maxfiy oyna) — bo'sh ro'yxat. */
export async function loadChats(owner) {
  try {
    const list = (await tx('readonly', (s) => s.getAll())) || [];
    return list.filter((c) => c.owner === owner).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  } catch {
    return [];
  }
}

export async function saveChat(chat) {
  try {
    await tx('readwrite', (s) => s.put(chat));
    const all = await loadChats(chat.owner);
    for (const old of all.slice(MAX)) await deleteChat(old.id);
    return true;
  } catch {
    return false;
  }
}

export async function deleteChat(id) {
  try {
    await tx('readwrite', (s) => s.delete(id));
  } catch {}
}

/** v2.9–3.1 dagi loyihalar va kompyuter vazifalarini yangi ko'rinishga bir marta ko'chiradi. */
export async function migrateOld(owner) {
  const read = (k) => {
    try {
      const v = JSON.parse(localStorage.getItem(k) || '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  };
  const projects = read('tg-code-projects-v1').filter((p) => p?.id && p.html);
  const tasks = read('tg-computer-tasks-v1').filter((t) => t?.id && Array.isArray(t.items));
  if (!projects.length && !tasks.length) return;
  let ok = true;
  for (const p of projects) {
    const vid = `v${String(p.id).slice(0, 12)}`;
    const at = p.updatedAt || new Date().toISOString();
    ok =
      (await saveChat({
        id: String(p.id),
        owner,
        title: p.title || 'Loyiha',
        updatedAt: at,
        contents: null,
        items: [
          { key: newId(), type: 'user', text: p.prompts?.[0] || p.title || 'Loyiha' },
          { key: newId(), type: 'visual', id: vid },
        ],
        visuals: { [vid]: { id: vid, kind: p.kind === 'app' ? 'app' : 'video', title: p.title || 'Loyiha', aspect: p.aspect || '9:16', duration: p.duration || 8, html: p.html } },
      })) && ok;
  }
  for (const t of tasks) {
    ok =
      (await saveChat({ id: String(t.id), owner, title: t.title || 'Vazifa', updatedAt: t.savedAt || t.startedAt || new Date().toISOString(), contents: null, items: t.items.map((it) => (it.state === 'running' ? { ...it, state: 'cancelled' } : it)), visuals: {} })) && ok;
  }
  if (!ok) return;
  try {
    localStorage.removeItem('tg-code-projects-v1');
    localStorage.removeItem('tg-computer-tasks-v1');
  } catch {}
}
