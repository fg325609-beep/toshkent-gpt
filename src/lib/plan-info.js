'use client';

// v3.6.0: joriy tarif holati — bitta joydan olinadi (sahifa va PlanWatch bir vaqtda so'rasa, bitta so'rov ketadi).
// Yangilanganda butun sahifaga 'tg:plan' hodisasi boradi.
let inflight = null;
let last = { at: 0, data: null };

export function loadPlan({ maxAge = 3000 } = {}) {
  if (last.data && Date.now() - last.at < maxAge) return Promise.resolve(last.data);
  inflight ||= fetch('/api/plan', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.id) {
        last = { at: Date.now(), data };
        window.dispatchEvent(new CustomEvent('tg:plan', { detail: data }));
      }
      return data;
    })
    .catch(() => null)
    .finally(() => (inflight = null));
  return inflight;
}

export function onPlan(fn) {
  const h = (e) => fn(e.detail);
  window.addEventListener('tg:plan', h);
  return () => window.removeEventListener('tg:plan', h);
}
