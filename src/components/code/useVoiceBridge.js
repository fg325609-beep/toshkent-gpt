import { useEffect, useRef } from 'react';
import { actionTitle } from './action-text';

const FRESH_MS = 10 * 60 * 1000; // shundan ko'p vaqt o'tsa — yangi suhbat (eski ish aralashmasin)

/**
 * Ovozli yordamchi ↔ Kod agenti: vazifa keladi → agent bajaradi → qadam, savol va natija qaytadi.
 * a — useCodeAgent natijasi; on — faqat ishchi oynada true.
 */
export function useVoiceBridge(a, on) {
  const ref = useRef(a);
  const cur = useRef(null); // { id, started, step, asked:Set }
  const last = useRef(0);
  useEffect(() => {
    ref.current = a;
  });

  useEffect(() => {
    const b = on ? window.tgDesktop?.assistant : null;
    if (!b) return undefined;
    const offs = [
      b.on('task', ({ id, text }) => {
        const g = ref.current;
        if (g.running) return b.report({ type: 'done', id, ok: false, error: 'Hozir boshqa ish bajarilyapti.' });
        if (Date.now() - last.current > FRESH_MS) g.newChat();
        cur.current = { id, started: false, step: '', asked: new Set() };
        return g.run(text);
      }),
      b.on('answer', ({ key, ok }) => ref.current.answer(key, { ok: Boolean(ok) })),
      b.on('stop', () => {
        cur.current = null;
        ref.current.stop();
      }),
    ];
    b.report({ type: 'ready' });
    return () => offs.forEach((f) => f());
  }, [on]);

  const { chat, running, error } = a;
  useEffect(() => {
    const b = on ? window.tgDesktop?.assistant : null;
    const t = cur.current;
    if (!b || !t) return;
    const items = chat?.items || [];
    if (running) {
      t.started = true;
      const now = items[items.length - 1];
      const step = now?.type === 'action' ? actionTitle(now.name, now.state) : now?.type === 'ai' && !now.final ? now.text : '';
      if (step && step !== t.step) {
        t.step = step;
        b.report({ type: 'step', id: t.id, text: step.slice(0, 160) });
      }
      for (const q of items) {
        if (q.type !== 'ask' || q.state !== 'waiting' || t.asked.has(q.key)) continue;
        t.asked.add(q.key);
        b.report({ type: 'ask', id: t.id, key: q.key, kind: q.kind === 'confirm' ? 'confirm' : 'open', text: [q.kind === 'confirm' && q.rows?.length ? `${q.rows.join('. ')}.` : '', q.title, q.text].filter(Boolean).join(' ') });
      }
    } else if (t.started) {
      cur.current = null;
      last.current = Date.now();
      const final = [...items].reverse().find((x) => x.type === 'ai');
      b.report(error ? { type: 'done', id: t.id, ok: false, error: error.text, ...(error.upgrade ? { code: 'pro' } : {}) } : { type: 'done', id: t.id, ok: true, text: String(final?.text || '').slice(0, 1500) });
    }
  }, [on, chat, running, error]);
}
