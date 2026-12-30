'use client';

// ============================================================
// v3.2.0: KOD BO'LIMI — bitta suhbat, hamma ish shu yerda.
//
// Foydalanuvchi oddiy so'z bilan yozadi → server AI'dan keyingi qadamni
// so'raydi → AI asbob tanlaydi → asbob FOYDALANUVCHINING KOMPYUTERIDA ishlaydi:
//   - kompyuter ilovasida: window.tgDesktop (ruxsatni kompyuter oynasi so'raydi);
//   - brauzerda: lib/code-web-tools.js (ruxsat shu sahifada so'raladi);
//   - video / o'yin: create_visual, edit_visual — ikkala joyda ham shu yerda.
// Natija AI'ga qaytadi va ish tugaguncha davom etadi.
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { AGENT_MAX_STEPS, extractHtml, normalizeAspect, normalizeDuration, titleFromHtml } from '@/lib/code-studio';
import { deleteChat, loadChats, migrateOld, newId, saveChat } from '@/lib/code-chats';
import { createWebTools, webEnv } from '@/lib/code-web-tools';
import { desktopV2, generateCodeLocally, memoryContext, newReqId, reportLocalUsage } from '@/lib/desktop-bridge';
import { argSummary, resultSummary } from './action-text';

const MAX_TURNS = AGENT_MAX_STEPS * 2;
const MAX_BYTES = 760_000;

const now = () => new Date().toISOString();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Natijani AI'ga yuborish uchun ixchamlaydi. */
function forModel(r) {
  if (r?.ok) {
    let s = '';
    try {
      s = JSON.stringify(r.result ?? null);
    } catch {
      s = String(r.result);
    }
    return s.length > 45000 ? { result_truncated: s.slice(0, 45000) } : { result: r.result ?? null };
  }
  if (r?.denied) return { error: r.error || 'Denied', denied: true, note: 'The user DENIED this action. Do not try to do it another way; explain and stop or offer an alternative.' };
  if (r?.blocked) return { error: r.error || 'Blocked', blocked: true, note: 'Blocked by the safety policy. Do not retry.' };
  return { error: String(r?.error || 'Xato'), ...(r?.limit ? { limit: true } : {}) };
}

/** Uzun suhbatni (yoki eski, saqlanmagan kontekstni) qisqa mazmunga aylantiradi. */
function condense(items, visuals, text) {
  const lines = [];
  for (const it of items) {
    if (it.type === 'user') lines.push(`User: ${clip(it.text, 700)}`);
    else if (it.type === 'ai') lines.push(`You: ${clip(it.text, 700)}`);
    else if (it.type === 'action') lines.push(`(${it.name}${it.note ? ` ${clip(String(it.note), 120)}` : ''} → ${it.state}${it.summary ? `: ${clip(String(it.summary), 160)}` : ''})`);
    else if (it.type === 'visual' && visuals[it.id]) lines.push(`(made ${visuals[it.id].kind} id=${it.id} «${visuals[it.id].title}»)`);
  }
  let past = lines.join('\n');
  if (past.length > 7000) past = `…${past.slice(-7000)}`;
  return `${past ? `[Earlier in this chat — context only, already done]\n${past}\n\n[Now]\n` : ''}${text || 'Davom et.'}`;
}

const NET = 'Internet uzildi yoki server javob bermadi.';

/** /api/code oqimini o'qiydi: { html, title }. */
async function generateInCloud(body, { signal, onStatus }) {
  let res;
  try {
    res = await fetch('/api/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error(NET);
  }
  if (!res.ok || !res.body) {
    const j = await res.json().catch(() => ({}));
    throw Object.assign(new Error(j.error || 'Natija chiqmadi — qayta urinib koʻring.'), { limit: Boolean(j.limitReached), status: res.status });
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let raw = '';
  let out = null;
  const handle = (line) => {
    if (!line.trim()) return;
    let evt;
    try {
      evt = JSON.parse(line);
    } catch {
      return;
    }
    if (evt.type === 'delta') {
      raw += evt.text || '';
      onStatus?.({ chars: raw.length });
    } else if (evt.type === 'status') onStatus?.({ text: evt.text });
    else if (evt.type === 'done') out = { html: evt.html, title: evt.title };
    else if (evt.type === 'error') throw new Error(evt.error);
  };
  for (;;) {
    const { done, value } = await reader.read().catch((e) => {
      if (signal.aborted) throw e;
      throw new Error(NET);
    });
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      handle(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
    }
  }
  handle(buf);
  if (!out) {
    const html = extractHtml(raw);
    if (html && /<\/html>/i.test(html)) out = { html, title: titleFromHtml(html) };
  }
  if (!out) throw new Error('Natija toʻliq chiqmadi — qayta urinib koʻring.');
  return out;
}

export function useCodeAgent({ owner, desktop, engine, onUsage }) {
  const [chats, setChats] = useState([]);
  const [chat, setChat] = useState(null); // { id, title, items, contents, visuals, taskId, updatedAt }
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null); // { text, retry, upgrade }
  const [folder, setFolder] = useState('');
  const [agentsKey, setAgentsKey] = useState(0);
  const chatRef = useRef(null);
  const abortRef = useRef(null);
  const asksRef = useRef(new Map()); // key → resolve
  const watchRef = useRef(new Map()); // visual id → (msg) => void
  const webRef = useRef(null);
  const engineRef = useRef(engine);
  const aliveRef = useRef(true);

  useEffect(() => {
    engineRef.current = engine;
  }, [engine]);

  useEffect(() => {
    aliveRef.current = true;
    const asks = asksRef.current;
    let live = true;
    (async () => {
      await migrateOld(owner);
      const list = await loadChats(owner);
      if (live) setChats(list);
    })();
    return () => {
      live = false;
      aliveRef.current = false;
      // Bo'limdan chiqib ketilsa — ish ham, ochiq qolgan ruxsat oynasi ham yopiladi.
      if (abortRef.current) window.tgDesktop?.cancel?.(chatRef.current?.taskId)?.catch?.(() => {});
      for (const resolve of asks.values()) resolve({ ok: false, cancelled: true });
      asks.clear();
      abortRef.current?.abort();
    };
  }, [owner]);

  const commit = useCallback((next) => {
    chatRef.current = next;
    if (aliveRef.current) setChat(next);
    return next;
  }, []);
  const patch = useCallback((p) => commit({ ...chatRef.current, ...p }), [commit]);
  const add = useCallback((item) => patch({ items: [...chatRef.current.items, { key: newId(), ...item }] }), [patch]);
  const setItem = useCallback((key, p) => patch({ items: chatRef.current.items.map((it) => (it.key === key ? { ...it, ...p } : it)) }), [patch]);

  const persist = useCallback(async () => {
    const c = chatRef.current;
    if (!c || !c.items.length) return;
    const saved = {
      ...c,
      owner,
      updatedAt: now(),
      items: c.items.map((it) =>
        it.type === 'action'
          ? { ...it, state: it.state === 'running' ? 'cancelled' : it.state, output: it.output ? clip(it.output, 3000) : it.output, code: it.code ? clip(it.code, 1500) : it.code }
          : it.type === 'ask' && it.state === 'waiting'
            ? { ...it, state: 'cancelled' }
            : it
      ),
    };
    await saveChat(saved);
    const list = await loadChats(owner);
    if (aliveRef.current) setChats(list.length ? list : (old) => [saved, ...old.filter((x) => x.id !== saved.id)]);
  }, [owner]);

  // ---------- Sahifadagi savol (papka tanlash, ruxsat) ----------
  const ask = useCallback(
    (q) =>
      new Promise((resolve) => {
        const key = newId();
        const { lines, ...rest } = q;
        const item = { key, type: 'ask', ...rest, lines: lines?.slice(0, 500), state: 'waiting' };
        // Savol — shu amal qatoridan oldin turadi (avval ruxsat, keyin natija).
        const list = chatRef.current.items;
        const at = list[list.length - 1]?.state === 'running' ? list.length - 1 : list.length;
        patch({ items: [...list.slice(0, at), item, ...list.slice(at)] });
        asksRef.current.set(key, resolve);
      }),
    [patch]
  );
  const answer = useCallback(
    (key, r) => {
      const resolve = asksRef.current.get(key);
      if (!resolve) return;
      asksRef.current.delete(key);
      setItem(key, { state: r.ok ? 'yes' : r.cancelled ? 'cancelled' : 'no', ...(r.handle ? { note: r.handle.name } : r.name ? { note: r.name } : {}) });
      resolve(r);
    },
    [setItem]
  );

  const web = useCallback(() => {
    if (!webRef.current) webRef.current = createWebTools({ ask, onFolder: (n) => aliveRef.current && setFolder(n) });
    return webRef.current;
  }, [ask]);

  // ---------- Video / o'yin ----------
  /** Karta (jonli ko'rinish) yuborgan xabarlar. */
  const visualEvent = useCallback((id, msg) => watchRef.current.get(id)?.(msg), []);

  /** Sahna haqiqatan ishga tushdimi — ekrandagi kartadan kutamiz: { ok } yoki { error }. */
  function watch(id, signal) {
    return new Promise((resolve) => {
      let t = 0;
      const end = (r) => {
        clearTimeout(t);
        watchRef.current.delete(id);
        signal.removeEventListener('abort', stop);
        resolve(r);
      };
      const stop = () => end({ ok: true });
      signal.addEventListener('abort', stop);
      watchRef.current.set(id, (msg) => {
        if (msg.type === 'error') end({ error: String(msg.message || 'Xato').slice(0, 1200) });
        else if (msg.type === 'ready') {
          clearTimeout(t);
          t = setTimeout(() => end({ ok: true }), 1500);
        }
      });
      t = setTimeout(() => end({ ok: true, slow: true }), 14000);
    });
  }

  async function produce(req, { signal, onStatus }) {
    const local = desktopV2();
    if (engineRef.current === 'local' && local) {
      const reqId = newReqId();
      const stop = () => local.localAI.stop(reqId);
      signal.addEventListener('abort', stop);
      try {
        onStatus({ text: 'Kompyuteringizdagi AI yasayapti…' });
        let n = 0;
        const r = await generateCodeLocally({
          ...req,
          reqId,
          onDelta: (d) => {
            n += typeof d === 'string' ? d.length : String(d?.text || '').length;
            onStatus({ chars: n });
          },
        });
        reportLocalUsage('code', true, r.model);
        return r;
      } catch (e) {
        if (signal.aborted) throw e;
        reportLocalUsage('code', false);
        onStatus({ text: 'Bulutdagi AI davom ettiryapti…', chars: 0 });
      } finally {
        signal.removeEventListener('abort', stop);
      }
    }
    return generateInCloud(req, { signal, onStatus });
  }

  async function makeVisual(name, args, { signal, taskId, memory }) {
    const isEdit = name === 'edit_visual';
    const c = chatRef.current;
    const old = isEdit ? c.visuals[String(args.id || '')] : null;
    if (isEdit && !old) return { ok: false, error: `No result with id ${args.id}. Known ids: ${Object.keys(c.visuals).join(', ') || 'none'}` };
    const id = old?.id || `v${newId().replace(/[^a-z0-9]/gi, '').slice(0, 8)}`;
    const kind = old?.kind || (args.kind === 'app' ? 'app' : 'video');
    const aspect = old?.aspect || normalizeAspect(args.aspect);
    const duration = old?.duration || normalizeDuration(args.duration);
    const title = old?.title || clip(String(args.title || 'Yangi ish'), 60);
    const key = newId();
    const t0 = Date.now();
    patch({ items: [...c.items, { key, type: 'visual', id, state: 'making', kind, title, edit: isEdit, note: 'Gʻoya oʻylanyapti…', at: t0 }] });
    let shown = 0;
    const onStatus = (s) => {
      if (signal.aborted) return;
      if (s.text) setItem(key, { note: s.text });
      // Har belgida emas — sahifa yengil qolsin.
      if (Number.isFinite(s.chars) && (s.chars === 0 || s.chars - shown > 600)) {
        shown = s.chars;
        setItem(key, { chars: s.chars });
      }
    };
    const base = { kind, aspect, duration, taskId, ...(memory.length ? { memory } : {}) };
    try {
      let out = await produce({ ...base, prompt: isEdit ? String(args.change || '') : String(args.brief || args.title || ''), baseHtml: old?.html || '' }, { signal, onStatus });
      const put = (html, state) => {
        const cur = chatRef.current;
        commit({
          ...cur,
          visuals: { ...cur.visuals, [id]: { id, kind, title, aspect, duration, html, prev: old?.html || '' } },
          // O'zgartirilganda eski karta "avvalgi ko'rinish" bo'lib yig'iladi — yangisi pastda.
          items: cur.items.map((it) => (it.key === key ? { ...it, state, note: '' } : it.type === 'visual' && it.id === id ? { ...it, state: 'old' } : it)),
        });
      };
      put(out.html, 'ok');
      let check = await watch(id, signal);
      if (check.error && !signal.aborted) {
        setItem(key, { state: 'fixing', note: 'Kichik xato chiqdi — tuzatilyapti…' });
        try {
          out = await produce({ ...base, prompt: '', baseHtml: out.html, error: check.error }, { signal, onStatus: () => {} });
          put(out.html, 'ok');
          check = await watch(id, signal);
        } catch (e) {
          if (signal.aborted) throw e;
          setItem(key, { state: 'ok', note: '' });
        }
      }
      if (check.error) {
        setItem(key, { problem: check.error });
        return { ok: true, result: { id, title, shown: true, warning: `It still reports an error on this device: ${check.error.slice(0, 300)}. Tell the user it may not work fully and offer to try again.` } };
      }
      return { ok: true, result: { id, title, kind, shown: true, seconds: Math.round((Date.now() - t0) / 1000), ...(kind === 'video' ? { save: 'The card has a «Video qilib saqlash» button (MP4).' } : {}) } };
    } catch (e) {
      if (signal.aborted) {
        setItem(key, { state: 'cancelled', note: 'Toʻxtatildi' });
        return { ok: false, cancelled: true, error: 'Stopped by the user' };
      }
      setItem(key, { state: 'error', note: String(e?.message || e) });
      return { ok: false, error: String(e?.message || e), limit: Boolean(e?.limit) };
    }
  }

  // ---------- Bitta asbobni bajarish ----------
  async function runTool(call, ctx) {
    const { name, args = {} } = call;
    if (name === 'create_visual' || name === 'edit_visual') return makeVisual(name, args, ctx);
    if (!desktop && name === 'suggest_app') {
      add({ type: 'app', text: clip(String(args.reason || ''), 240) });
      return { ok: true, result: { shown: true } };
    }
    if (!desktop && name === 'open_url') {
      let url = null;
      try {
        url = new URL(String(args.url));
      } catch {}
      if (!url || !/^https?:$/.test(url.protocol)) return { ok: false, error: 'Only http(s) links' };
      add({ type: 'link', url: url.href, text: clip(String(args.label || url.hostname), 80) });
      return { ok: true, result: { shown: true, note: 'A button is shown; the user opens it.' } };
    }
    const key = newId();
    const s = argSummary(name, args);
    patch({ items: [...chatRef.current.items, { key, type: 'action', name, state: 'running', note: s.note, code: s.code, badge: s.badge }] });
    let r;
    try {
      const exec = () => (desktop ? window.tgDesktop.tool({ taskId: ctx.taskId, name, args }) : web().run(name, args, { signal: ctx.signal }));
      r = await exec();
      // Ilovada bu papkaga hali ruxsat berilmagan — menyudan qidirtirmay, shu yerning o'zida so'raymiz.
      if (desktop && !r?.ok && /papkaga ruxsat berilmagan/i.test(r?.error || '') && window.tgDesktop.onboarding && !ctx.signal.aborted) {
        const yes = await ask({ kind: 'grant', path: String(args.path || args.root || '') });
        r = yes?.ok ? await exec() : { ok: false, denied: true, error: 'The user did not open this folder' };
      }
    } catch (e) {
      r = { ok: false, error: String(e?.message || e) };
    }
    const state = r?.ok ? 'ok' : r?.cancelled || ctx.signal.aborted ? 'cancelled' : r?.denied ? 'denied' : r?.blocked ? 'blocked' : 'error';
    const rs = resultSummary(name, r);
    setItem(key, { state, summary: rs.text, output: rs.output, warn: rs.warn, ...(rs.code ? { code: rs.code } : {}) });
    if (r?.files?.length) add({ type: 'files', files: r.files });
    if (['create_agent', 'remove_agent', 'run_agent'].includes(name)) setAgentsKey((k) => k + 1);
    return r;
  }

  // ---------- Asosiy sikl ----------
  async function run(input) {
    const text = String(input || '').trim();
    const cur = chatRef.current;
    if (running || (!text && !cur)) return;
    setError(null);
    const base = cur || { id: newId(), title: clip(text.replace(/\s+/g, ' '), 70), items: [], contents: [], visuals: {}, taskId: newId(), createdAt: now() };
    let contents = base.contents ? [...base.contents] : null;
    const items = text ? [...base.items, { key: newId(), type: 'user', text }] : base.items;
    if (!contents) contents = [{ role: 'user', parts: [{ text: condense(base.items, base.visuals, text) }] }];
    else if (text) {
      const last = contents[contents.length - 1];
      // Oldingi so'rov javobsiz qolgan bo'lsa (internet uzilgan) — bitta xabarga qo'shamiz.
      if (last?.role === 'user' && last.parts.every((p) => typeof p.text === 'string')) contents[contents.length - 1] = { role: 'user', parts: [...last.parts, { text }] };
      else contents.push({ role: 'user', parts: [{ text }] });
    }
    commit({ ...base, items, contents, taskId: base.taskId || newId() });
    setRunning(true);
    persist();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const { signal } = ctrl;
    const memory = desktopV2() && text ? await memoryContext(text) : [];
    const env = () =>
      desktop
        ? {
            platform: desktop.platform,
            osName: desktop.osName,
            release: desktop.release,
            arch: desktop.arch,
            user: desktop.user,
            home: desktop.home,
            workspace: desktop.workspace,
            shell: desktop.shell,
            locale: desktop.locale,
            version: desktop.version,
            caps: ['visual'],
          }
        : webEnv(webRef.current?.folderName() || '');

    const noteStop = () => {
      const l = chatRef.current.items;
      if (l[l.length - 1]?.state !== 'cancelled') add({ type: 'note', text: 'Toʻxtatildi' });
    };
    let turned = 0;
    /** Suhbat cho'zilib ketsa — qisqa mazmun bilan yangi vazifaga ko'chadi (foydalanuvchiga sezilmaydi). */
    const rotate = () => {
      const c = chatRef.current;
      const lastUser = [...c.items].reverse().find((it) => it.type === 'user');
      const done = c.items.slice(0, c.items.lastIndexOf(lastUser) + 1);
      const after = c.items.slice(done.length);
      contents = [{ role: 'user', parts: [{ text: condense(c.items.filter((it) => it !== lastUser), c.visuals, `${lastUser?.text || ''}${after.length ? '\n(Part of this is already done above — continue from there.)' : ''}`).slice(0, 11500) }] }];
      patch({ contents, taskId: newId() });
    };

    try {
      let finished = false;
      for (let guard = 0; guard < AGENT_MAX_STEPS * 3; guard++) {
        if (contents.length > MAX_TURNS || JSON.stringify(contents).length > MAX_BYTES) {
          if (turned >= 2) break;
          turned += 1;
          rotate();
        }
        const c = chatRef.current;
        const body = JSON.stringify({ taskId: c.taskId, contents, env: env(), ...(memory.length ? { memory } : {}) });
        let res = null;
        for (let attempt = 0; attempt < 2 && !res; attempt++) {
          try {
            res = await fetch('/api/code/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal });
          } catch (e) {
            if (signal.aborted) throw e;
            if (attempt) throw new Error(`${NET} Tekshirib, qayta urining.`);
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          if ((j.stepLimit || j.tooLarge) && turned < 2) {
            turned += 1;
            rotate();
            continue;
          }
          throw Object.assign(new Error(j.error || 'Server javob bermadi — birozdan keyin qayta urining.'), { upgrade: res.status === 402 || res.status === 401, limit: Boolean(j.limitReached), status: res.status });
        }
        contents = [...contents, j.content];
        if (j.text) add({ type: 'ai', text: j.text, final: j.done });
        patch({ contents });
        if (j.done) {
          finished = true;
          break;
        }
        const parts = [];
        for (const call of j.calls || []) {
          const r = signal.aborted ? { ok: false, error: 'Stopped by the user', cancelled: true } : await runTool(call, { signal, taskId: chatRef.current.taskId, memory });
          parts.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: forModel(r) } });
        }
        contents = [...contents, { role: 'user', parts: parts.length ? parts : [{ text: '(davom et)' }] }];
        patch({ contents });
        if (signal.aborted) break;
        persist();
      }
      if (signal.aborted) noteStop();
      else if (!finished) add({ type: 'ai', final: true, text: 'Ish juda uzun chiqdi, shu yerda toʻxtadim. Davom ettirish uchun «davom et» deb yozing.' });
    } catch (e) {
      if (signal.aborted) noteStop();
      else setError({ text: String(e?.message || e), upgrade: Boolean(e?.upgrade), retry: !e?.upgrade && !e?.limit });
    } finally {
      // Javobsiz qolgan amal chaqiruvi bo'lsa — keyin davom eta olishi uchun yopamiz.
      const last = contents[contents.length - 1];
      const pending = last?.role === 'model' ? (last.parts || []).filter((p) => p.functionCall) : [];
      if (pending.length) contents = [...contents, { role: 'user', parts: pending.map((p) => ({ functionResponse: { ...(p.functionCall.id ? { id: p.functionCall.id } : {}), name: p.functionCall.name, response: { error: 'Stopped by the user' } } })) }];
      patch({ contents, items: chatRef.current.items.map((it) => (it.state === 'running' || it.state === 'making' || it.state === 'fixing' ? { ...it, state: 'cancelled' } : it)) });
      window.tgDesktop?.cancel?.(chatRef.current.taskId)?.catch?.(() => {});
      abortRef.current = null;
      if (aliveRef.current) setRunning(false);
      persist();
      onUsage?.();
    }
  }

  function stop() {
    for (const key of [...asksRef.current.keys()]) answer(key, { ok: false, cancelled: true });
    abortRef.current?.abort();
    const c = chatRef.current;
    if (c) window.tgDesktop?.cancel?.(c.taskId)?.catch?.(() => {});
  }

  function newChat() {
    if (running) return;
    commit(null);
    setError(null);
  }

  function openChat(c) {
    if (running) return;
    commit({ ...c, visuals: c.visuals || {} });
    setError(null);
  }

  async function removeChat(id) {
    if (running && chatRef.current?.id === id) return;
    await deleteChat(id);
    setChats((l) => l.filter((x) => x.id !== id));
    if (chatRef.current?.id === id) newChat();
  }

  /** O'zgartirishdan oldingi ko'rinishni qaytarish (yana bossa — yangisi). */
  function swapVisual(id) {
    const c = chatRef.current;
    const v = c?.visuals[id];
    if (!v?.prev || running) return;
    patch({ visuals: { ...c.visuals, [id]: { ...v, html: v.prev, prev: v.html } } });
    persist();
  }

  return { chats, chat, running, error, folder, agentsKey, run, stop, newChat, openChat, removeChat, answer, visualEvent, swapVisual, dismissError: () => setError(null) };
}
