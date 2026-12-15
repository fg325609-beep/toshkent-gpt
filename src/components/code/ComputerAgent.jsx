'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AppWindow,
  Bell,
  Bot,
  Cpu,
  Download,
  Eye,
  FileText,
  FilePen,
  Folder,
  FolderOpen,
  Globe,
  ListChecks,
  Loader2,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  SquareTerminal,
  Trash2,
  TriangleAlert,
  Ban,
  Laptop,
} from 'lucide-react';
import MarkdownMessage from '@/app/markdown-message';
import TypeText from '@/components/fx/TypeText';
import { Icon3D } from '@/components/fx/effects';
import { AGENT_MAX_PROMPT, AGENT_MAX_STEPS, COMPUTER_IDEAS } from '@/lib/code-studio';
import { PLANS } from '@/app/plans';

// ============================================================
// v3.0.0: KOMPYUTER YORDAMCHISI (Code → "Kompyuter").
// Faqat ToshkentGPT kompyuter ilovasida ishlaydi (window.tgDesktop).
// Sikl: vazifa → server AI'dan keyingi qadamni so'raydi → AI asbob
// chaqiradi → ilova uni KOMPYUTERDA bajaradi (o'zgartiruvchi amallardan
// oldin kompyuterning o'z oynasida ruxsat so'raydi) → natija AI'ga
// qaytadi → ... → AI yakuniy xulosani yozadi.
// ============================================================

const HISTORY_KEY = 'tg-computer-tasks-v1';
const MAX_HISTORY = 8;

const TOOL_META = {
  system_info: { icon: Cpu, label: 'Kompyuterni tekshirish' },
  list_apps: { icon: AppWindow, label: 'Ilovalar roʻyxati' },
  open_app: { icon: AppWindow, label: 'Ilovani ochish' },
  open_url: { icon: Globe, label: 'Sahifani ochish' },
  open_settings: { icon: Settings2, label: 'Sozlamalarni ochish' },
  open_path: { icon: FolderOpen, label: 'Ochish' },
  list_dir: { icon: Folder, label: 'Papkani koʻrish' },
  find_files: { icon: Search, label: 'Fayllarni qidirish' },
  read_file: { icon: FileText, label: 'Faylni oʻqish' },
  write_file: { icon: FilePen, label: 'Fayl yozish' },
  run_command: { icon: SquareTerminal, label: 'Buyruq bajarish' },
  create_agent: { icon: Bot, label: 'Agent yaratish' },
  list_agents: { icon: Bot, label: 'Agentlar roʻyxati' },
  run_agent: { icon: Play, label: 'Agentni sinash' },
  remove_agent: { icon: Trash2, label: 'Agentni oʻchirish' },
  notify: { icon: Bell, label: 'Bildirishnoma' },
};

const STATE_LABEL = {
  running: 'Bajarilmoqda',
  ok: 'Bajarildi',
  denied: 'Rad etildi',
  blocked: 'Taqiqlangan',
  error: 'Xato',
  cancelled: 'Toʻxtatildi',
};

const READ_ONLY = new Set(['system_info', 'list_apps', 'list_dir', 'find_files', 'list_agents', 'notify']);

function newId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list.filter((t) => t && t.id && Array.isArray(t.items)) : [];
  } catch {
    return [];
  }
}

function saveHistory(list) {
  let items = list.slice(0, MAX_HISTORY);
  for (let i = 0; i < 6; i++) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
      return;
    } catch {
      items = items.slice(0, Math.max(1, items.length - 2)).map((t) => ({ ...t, contents: undefined }));
    }
  }
}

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
  return { error: String(r?.error || 'Xato') };
}

/** Saqlash uchun: katta natijalarni qisqartiramiz. */
function slimItem(it) {
  if (it.type !== 'action') return it;
  const out = { ...it };
  if (out.output && out.output.length > 2000) out.output = `${out.output.slice(0, 2000)}…`;
  if (out.detail && out.detail.length > 1500) out.detail = `${out.detail.slice(0, 1500)}…`;
  return out;
}

const WEEKDAY_UZ = { mon: 'dushanba', tue: 'seshanba', wed: 'chorshanba', thu: 'payshanba', fri: 'juma', sat: 'shanba', sun: 'yakshanba' };

function scheduleText(s) {
  if (!s || typeof s !== 'object') return '';
  if (s.kind === 'daily') return `har kuni ${s.time || ''}`.trim();
  if (s.kind === 'weekly') return `har ${WEEKDAY_UZ[String(s.weekday || '').slice(0, 3)] || 'hafta'} ${s.time || ''}`.trim();
  if (s.kind === 'interval' || s.kind === 'hourly') return `har ${s.kind === 'hourly' ? 60 : s.minutes || 60} daqiqada`;
  if (s.kind === 'startup') return 'kompyuter yoqilganda';
  return '';
}

function argSummary(name, a = {}) {
  switch (name) {
    case 'run_command':
      return { note: a.explanation, code: a.command, badge: a.admin ? 'administrator' : '' };
    case 'open_app':
      return { note: a.name };
    case 'open_url':
      return { note: a.url };
    case 'open_settings':
      return { note: a.page };
    case 'open_path':
    case 'list_dir':
    case 'read_file':
      return { note: a.path };
    case 'write_file':
      return { note: a.path, code: typeof a.content === 'string' ? a.content.slice(0, 1200) : '' };
    case 'find_files':
      return { note: [a.root || '~', a.pattern, a.minSizeMB ? `≥ ${a.minSizeMB} MB` : ''].filter(Boolean).join(' · ') };
    case 'create_agent':
      return { note: [a.name, scheduleText(a.schedule)].filter(Boolean).join(' — '), code: a.script };
    case 'run_agent':
    case 'remove_agent':
      return { note: a.id };
    case 'notify':
      return { note: a.body };
    case 'list_apps':
      return { note: a.query || '' };
    default:
      return {};
  }
}

function resultSummary(name, r) {
  if (!r) return { text: '' };
  if (!r.ok) return { text: r.error || '' };
  const v = r.result || {};
  switch (name) {
    case 'system_info': {
      const disks = (v.disks || []).map((d) => `${d.mount} ${d.freeGB} GB boʻsh`).join(', ');
      return {
        text: [v.osName, v.cpu?.model && `${v.cpu.model} (${v.cpu.cores} yadro)`, v.memory && `RAM ${v.memory.totalGB} GB, ${v.memory.usedPercent}% band`, disks].filter(Boolean).join(' · '),
        output: v.topCpu?.length ? `Eng koʻp CPU: ${v.topCpu.slice(0, 5).map((p) => `${p.name} ${p.cpu}%`).join(', ')}\nEng koʻp xotira: ${(v.topMemory || []).slice(0, 5).map((p) => `${p.name} ${p.memMB} MB`).join(', ')}` : '',
      };
    }
    case 'run_command':
      return { text: v.ok ? `Tugadi (${v.seconds} s)` : `Chiqish kodi ${v.exitCode ?? '—'}`, output: v.output, warn: !v.ok };
    case 'list_dir':
      return { text: `${v.total} ta element`, output: (v.entries || []).slice(0, 60).map((e) => `${e.type === 'dir' ? '📁' : '📄'} ${e.name}${e.size ? `  (${e.size})` : ''}`).join('\n') };
    case 'find_files':
      return { text: `${(v.results || []).length} ta natija`, output: (v.results || []).slice(0, 60).map((x) => `${x.path}${x.size ? `  (${x.size})` : ''}`).join('\n') };
    case 'list_apps':
      return { text: v.query ? (v.best ? `Topildi: ${v.best}` : 'Topilmadi') : `${v.total} ta ilova` };
    case 'read_file':
      return { text: `${v.size || ''}`, output: v.text ? v.text.slice(0, 3000) : '' };
    case 'write_file':
      return { text: v.created ? 'Yangi fayl yaratildi' : 'Fayl yangilandi' };
    case 'create_agent':
      return { text: `${v.name} — ${v.schedule}` };
    case 'run_agent':
      return { text: `Chiqish kodi ${v.exitCode ?? '—'}`, output: v.output };
    case 'list_agents':
      return { text: `${(v.agents || []).length} ta agent` };
    default:
      return { text: v.opened ? `Ochildi: ${v.opened}` : '' };
  }
}

function ActionCard({ it }) {
  const meta = TOOL_META[it.name] || { icon: Sparkles, label: it.name };
  const I = meta.icon;
  return (
    <li className="tg-act tg-in p-3" data-state={it.state} style={{ '--d': '0ms' }} data-testid="agent-action">
      <div className="flex items-start gap-2.5">
        <span className="tg-mode-ico tg-mode-ico-code mt-0.5">
          <I size={13} strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-[13px] font-bold">{meta.label}</p>
            {READ_ONLY.has(it.name) && <span className="text-[11px] text-[var(--tg-text-4)]">faqat koʻrish</span>}
            {it.badge && <span className="tg-status-chip" data-s="asking">{it.badge}</span>}
            <span className="tg-status-chip ml-auto" data-s={it.state}>
              {it.state === 'running' ? <Loader2 size={11} className="animate-spin" /> : null}
              {it.state === 'running' && !READ_ONLY.has(it.name) ? 'Ruxsat / bajarilmoqda' : STATE_LABEL[it.state]}
            </span>
          </div>
          {it.note && <p className="mt-0.5 break-words text-[12.5px] text-[var(--tg-text-2)]">{it.note}</p>}
          {it.code && <pre className="tg-act-out mt-2">{it.code}</pre>}
          {it.summary && <p className={`mt-1.5 text-[12px] ${it.warn || it.state === 'error' || it.state === 'denied' || it.state === 'blocked' ? 'text-rose-400' : 'text-[var(--tg-text-3)]'}`}>{it.summary}</p>}
          {it.output && (
            <details className="mt-1.5">
              <summary className="cursor-pointer select-none text-[12px] text-[var(--tg-text-3)] hover:text-[var(--tg-text-1)]">Natijani koʻrish</summary>
              <pre className="tg-act-out mt-1.5">{it.output}</pre>
            </details>
          )}
        </div>
      </div>
    </li>
  );
}

function AgentsPanel({ refreshKey }) {
  const [agents, setAgents] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await window.tgDesktop?.agents.list().catch(() => null);
    setAgents(r?.ok ? r.result.agents : []);
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function act(op, a) {
    setBusy(`${op}:${a.id}`);
    setMsg('');
    const r = await window.tgDesktop.agents[op](a.id).catch((e) => ({ ok: false, error: String(e) }));
    setBusy('');
    if (r?.ok) setMsg(op === 'run' ? `«${a.name}» ishladi.` : `«${a.name}» oʻchirildi.`);
    else if (r?.denied) setMsg('Rad etildi.');
    else setMsg(r?.error || 'Xatolik');
    load();
  }

  return (
    <div className="rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/60 p-3.5" data-testid="agents-panel">
      <p className="flex items-center gap-2 text-[13.5px] font-bold">
        <Bot size={15} className="text-[var(--tg-neon)]" /> Agentlarim
        {agents?.length ? <span className="text-[11.5px] font-normal text-[var(--tg-text-3)]">{agents.length} ta</span> : null}
      </p>
      {agents === null ? (
        <p className="mt-2 text-[12px] text-[var(--tg-text-3)]">Yuklanmoqda…</p>
      ) : agents.length === 0 ? (
        <p className="mt-2 text-[12px] leading-relaxed text-[var(--tg-text-3)]">
          Hali agent yoʻq. Masalan yozing: «Har kuni soat 21:00 da Hujjatlar papkasining zaxira nusxasini oladigan agent yarat».
        </p>
      ) : (
        <ul className="mt-2.5 space-y-2">
          {agents.map((a) => (
            <li key={a.id} className="rounded-xl border border-[var(--tg-border)] p-2.5" data-testid="agent-row">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{a.name}</p>
                  <p className="text-[11.5px] text-[var(--tg-text-3)]">
                    {a.label}
                    {a.lastRun ? ` · oxirgi: ${new Date(a.lastRun).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ' · hali ishlamagan'}
                  </p>
                </div>
                <button type="button" title="Hozir ishga tushirish" aria-label={`${a.name} — hozir ishga tushirish`} disabled={Boolean(busy)} onClick={() => act('run', a)} className="tg-iconbtn flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tg-border)]">
                  {busy === `run:${a.id}` ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                </button>
                <button type="button" title="Oʻchirish" aria-label={`${a.name} — oʻchirish`} disabled={Boolean(busy)} onClick={() => act('remove', a)} className="tg-iconbtn flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tg-border)] hover:text-rose-400">
                  {busy === `remove:${a.id}` ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                </button>
              </div>
              {a.lastLog && (
                <details className="mt-1.5">
                  <summary className="cursor-pointer select-none text-[11.5px] text-[var(--tg-text-3)]">Oxirgi natija</summary>
                  <pre className="tg-act-out mt-1">{a.lastLog}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="mt-2 text-[12px] text-[var(--tg-text-2)]">{msg}</p>}
    </div>
  );
}

/** Ilovada emas (oddiy brauzer) — tushuntirish va yuklab olish. */
function DesktopOnly({ kindPicker }) {
  return (
    <div className="tg-glass-card rounded-[22px] p-5 sm:p-6" data-testid="computer-download">
      {kindPicker}
      <div className="mt-4 flex items-center gap-3">
        <Icon3D name="robot" size={58} glow="teal" float priority enter="tg-zoom" />
        <div className="min-w-0">
          <h1 className="text-[19px] font-extrabold leading-tight tracking-tight">Kompyuteringizda ishlaydigan AI</h1>
          <p className="mt-1 text-[12.5px] text-[var(--tg-text-3)]">ToshkentGPT kompyuter ilovasida · Pro, Max va Ultra</p>
        </div>
      </div>
      <ul className="mt-4 space-y-2 text-[13px] leading-relaxed text-[var(--tg-text-2)]">
        <li className="flex gap-2"><AppWindow size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> Ilovalarni ochadi, dastur oʻrnatadi</li>
        <li className="flex gap-2"><Settings2 size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> Sozlamalarni oʻzgartiradi, kompyuterni tekshiradi</li>
        <li className="flex gap-2"><Folder size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> Fayllarni tartiblaydi, loyiha yaratib ishga tushiradi</li>
        <li className="flex gap-2"><Bot size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> Jadval boʻyicha ishlaydigan agentlar yasaydi</li>
        <li className="flex gap-2"><ShieldCheck size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-gold)]" /> Har bir amaldan oldin kompyuteringiz ruxsat soʻraydi</li>
      </ul>
      <Link href="/yuklab-olish" className="tg-cta mt-5 inline-flex h-11 w-full items-center justify-center text-[14px]" data-testid="computer-download-cta">
        <span className="relative inline-flex items-center gap-2">
          <Download size={16} /> Kompyuter ilovasini yuklab olish
        </span>
      </Link>
      <p className="mt-2 text-center text-[11.5px] text-[var(--tg-text-3)]">Windows, macOS, Linux · bepul</p>
    </div>
  );
}

function EmptyConsole() {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center" data-testid="console-empty">
      <Icon3D name="robot" size={72} glow="teal" float />
      <p className="mt-4 text-[16px] font-bold">Vazifani oddiy soʻz bilan yozing</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-[var(--tg-text-3)]">AI rejani tuzadi va bajaradi. Har bir oʻzgartiruvchi amaldan oldin kompyuteringiz oynasida ruxsat soʻraladi.</p>
      <div className="mt-6 grid w-full max-w-md gap-2 text-left text-[12.5px]">
        <p className="flex items-start gap-2.5 rounded-xl border border-[var(--tg-border)] p-2.5"><Eye size={15} className="mt-0.5 flex-shrink-0 text-sky-400" /> <span><b>Koʻrish</b> — soʻramasdan: tizim maʼlumoti, papkalar roʻyxati.</span></p>
        <p className="flex items-start gap-2.5 rounded-xl border border-[var(--tg-border)] p-2.5"><ShieldCheck size={15} className="mt-0.5 flex-shrink-0 text-[var(--tg-neon)]" /> <span><b>Oʻzgartirish</b> — faqat ruxsatingiz bilan, aniq nima qilinishi koʻrsatiladi.</span></p>
        <p className="flex items-start gap-2.5 rounded-xl border border-[var(--tg-border)] p-2.5"><Ban size={15} className="mt-0.5 flex-shrink-0 text-rose-400" /> <span><b>Xavfli amallar</b> — umuman bajarilmaydi.</span></p>
      </div>
    </div>
  );
}

export default function ComputerAgent({ access, kindPicker, onUsage }) {
  const [desktop, setDesktop] = useState(undefined); // undefined — tekshirilmoqda, null — ilova emas
  const [prompt, setPrompt] = useState('');
  const [task, setTask] = useState(null); // { id, title, contents, items, step, done }
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [autoRead, setAutoRead] = useState(false);
  const [agentsKey, setAgentsKey] = useState(0);
  const abortRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!window.tgDesktop) {
      setDesktop(null);
      return;
    }
    window.tgDesktop
      .info()
      .then((i) => {
        setDesktop(i?.ok === false ? null : i);
        setAutoRead(Boolean(i?.autoApproveRead));
      })
      .catch(() => setDesktop(null));
    setHistory(loadHistory());
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [task?.items?.length, running]);

  const allowed = Boolean(access?.allowed && access?.computerEnabled !== false);

  const persist = useCallback((t) => {
    setHistory((h) => {
      const next = [{ ...t, items: t.items.map(slimItem), contents: undefined, savedAt: new Date().toISOString() }, ...h.filter((x) => x.id !== t.id)];
      saveHistory(next);
      return next;
    });
  }, []);

  async function run() {
    const text = prompt.trim();
    if (!text || running || !desktop) return;
    setError('');
    const id = task && !task.readOnly ? task.id : newId();
    const base = task && !task.readOnly ? task : { id, title: text.slice(0, 120), contents: [], items: [], step: 0, done: false, startedAt: new Date().toISOString() };
    let contents = [...base.contents, { role: 'user', parts: [{ text }] }];
    let items = [...base.items, { key: newId(), type: 'user', text }];
    let step = base.step;
    const sync = (patch = {}) => setTask({ ...base, contents, items, step, done: false, ...patch });
    sync();
    setPrompt('');
    setRunning(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const env = {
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
    };
    let finished = false;
    try {
      for (let guard = 0; guard < AGENT_MAX_STEPS + 2; guard++) {
        const res = await fetch('/api/code/agent', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskId: id, contents, env }),
          signal: ctrl.signal,
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 402) onUsage?.();
          throw new Error(j.error || 'Xatolik yuz berdi — qayta urinib koʻring.');
        }
        contents = [...contents, j.content];
        step = j.step || step + 1;
        if (j.text) items = [...items, { key: newId(), type: 'ai', text: j.text, final: j.done }];
        if (j.done) {
          finished = true;
          sync({ done: true });
          break;
        }
        const responses = [];
        for (const call of j.calls || []) {
          const key = newId();
          const s = argSummary(call.name, call.args);
          items = [...items, { key, type: 'action', name: call.name, state: 'running', note: s.note, code: s.code, badge: s.badge }];
          sync();
          let r;
          if (ctrl.signal.aborted) r = { ok: false, error: 'Foydalanuvchi toʻxtatdi', cancelled: true };
          else {
            try {
              r = await window.tgDesktop.tool({ taskId: id, name: call.name, args: call.args });
            } catch (err) {
              r = { ok: false, error: String(err?.message || err) };
            }
          }
          const state = r?.ok ? 'ok' : r?.denied ? 'denied' : r?.blocked ? 'blocked' : r?.cancelled || ctrl.signal.aborted ? 'cancelled' : 'error';
          const rs = resultSummary(call.name, r);
          items = items.map((it) => (it.key === key ? { ...it, state, summary: rs.text, output: rs.output, warn: rs.warn } : it));
          responses.push({ functionResponse: { ...(call.id ? { id: call.id } : {}), name: call.name, response: forModel(r) } });
          if (['create_agent', 'remove_agent', 'run_agent'].includes(call.name)) setAgentsKey((k) => k + 1);
        }
        contents = [...contents, { role: 'user', parts: responses.length ? responses : [{ text: '(davom et)' }] }];
        sync();
        if (ctrl.signal.aborted) break;
      }
      if (!finished && !ctrl.signal.aborted) items = [...items, { key: newId(), type: 'note', text: 'Vazifa juda uzun boʻlib ketdi — davomini yozing yoki yangi vazifa boshlang.' }];
    } catch (err) {
      if (err?.name === 'AbortError' || ctrl.signal.aborted) {
        items = [...items, { key: newId(), type: 'note', text: 'Toʻxtatildi.' }];
      } else {
        setError(String(err?.message || err));
      }
      // Javobsiz qolgan amal chaqiruvlari bo'lsa — AI keyin davom eta olishi uchun yopamiz.
      const last = contents[contents.length - 1];
      if (last?.role === 'model') {
        const pending = (last.parts || []).filter((p) => p.functionCall);
        if (pending.length) {
          contents = [...contents, { role: 'user', parts: pending.map((p) => ({ functionResponse: { ...(p.functionCall.id ? { id: p.functionCall.id } : {}), name: p.functionCall.name, response: { error: 'Foydalanuvchi toʻxtatdi' } } })) }];
        }
      }
      items = items.map((it) => (it.state === 'running' ? { ...it, state: 'cancelled' } : it));
    } finally {
      window.tgDesktop?.cancel(id).catch(() => {});
      const final = { ...base, contents, items, step, done: finished };
      setTask(final);
      persist(final);
      setRunning(false);
      abortRef.current = null;
      onUsage?.();
    }
  }

  function stop() {
    abortRef.current?.abort();
    if (task) window.tgDesktop?.cancel(task.id).catch(() => {});
  }

  function newTask() {
    if (running) return;
    setTask(null);
    setPrompt('');
    setError('');
  }

  async function toggleAutoRead() {
    const r = await window.tgDesktop?.settings.set({ autoApproveRead: !autoRead }).catch(() => null);
    if (r) setAutoRead(Boolean(r.autoApproveRead));
  }

  // ---------- Holatlar ----------
  if (desktop === undefined || access === null || access === undefined) {
    return (
      <div className="tg-glass-card flex h-40 items-center justify-center rounded-[22px] lg:col-span-2">
        <Loader2 size={20} className="animate-spin text-[var(--tg-text-3)]" />
      </div>
    );
  }

  const controls = !desktop ? (
    <DesktopOnly kindPicker={kindPicker} />
  ) : !allowed ? (
    <div className="tg-glass-card rounded-[22px] p-5 sm:p-6" data-testid="computer-locked">
      {kindPicker}
      <div className="mt-4 flex items-center gap-3">
        <Icon3D name="robot" size={58} glow="teal" float priority />
        <div>
          <h1 className="text-[19px] font-extrabold leading-tight">Kompyuter yordamchisi</h1>
          <p className="mt-1 text-[12.5px] text-[var(--tg-text-3)]">{access?.computerEnabled === false ? 'Vaqtincha oʻchirilgan' : 'Pro, Max va Ultra tariflarida ochiq'}</p>
        </div>
      </div>
      {access?.computerEnabled !== false && (
        <Link href="/tariflar" className="tg-cta mt-5 inline-flex h-11 w-full items-center justify-center text-[14px]">
          <span className="relative inline-flex items-center gap-2">
            <Lock size={14} /> Pro tarifida ochish — {PLANS.pro.priceLabel.replace("so'm", 'soʻm')}
          </span>
        </Link>
      )}
    </div>
  ) : (
    <div className="tg-glass-card rounded-[22px] p-4 sm:p-5">
      {kindPicker}
      {task ? (
        <div className="mt-4 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-semibold text-[var(--tg-text-3)]">Vazifa{task.readOnly ? ' (tarix)' : ''}</p>
            <p className="line-clamp-2 text-[14px] font-bold" data-testid="task-title">{task.title}</p>
          </div>
          <button type="button" onClick={newTask} disabled={running} className="tg-btn h-8 border border-[var(--tg-border)] px-2.5 text-[12px]" data-testid="task-new">
            <Plus size={13} /> Yangi
          </button>
        </div>
      ) : (
        <h1 className="mt-4 text-[19px] font-extrabold leading-tight tracking-tight">
          <TypeText segments={[{ text: 'Kompyuterga ' }, { text: 'nima qilay?', className: 'tg-grad-gold' }]} speed={34} delay={120} />
        </h1>
      )}
      <label className="sr-only" htmlFor="computer-prompt">
        Vazifa
      </label>
      <textarea
        id="computer-prompt"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run();
        }}
        rows={task ? 2 : 4}
        maxLength={AGENT_MAX_PROMPT}
        disabled={running}
        placeholder={task && !task.readOnly ? 'Javob yozing yoki davom ettiring…' : 'Masalan: Yuklamalar papkasini tartiblab ber'}
        className="tg-composer mt-3 w-full resize-none rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)] px-4 py-3 text-[14px] leading-relaxed outline-none placeholder:text-[var(--tg-text-4)]"
        data-testid="computer-prompt"
      />
      {!task && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {COMPUTER_IDEAS.slice(0, 6).map((i) => (
            <button key={i.text} type="button" onClick={() => setPrompt(i.text)} disabled={running} className="tg-idea" title={i.text}>
              <b className="text-[var(--tg-neon)]">{i.tag}:</b> {i.text}
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 flex gap-2">
        {running ? (
          <>
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-hover)] px-3.5 text-[13px]" aria-live="polite">
              <Loader2 size={16} className="flex-shrink-0 animate-spin text-[var(--tg-neon)]" />
              <span className="truncate">AI ishlayapti…</span>
              <span className="ml-auto tabular-nums text-[var(--tg-text-3)]">
                {task?.step || 0}/{AGENT_MAX_STEPS}
              </span>
            </div>
            <button type="button" onClick={stop} className="tg-btn h-11 border border-[var(--tg-border)] px-3.5 text-[13px]" aria-label="Toʻxtatish" data-testid="computer-stop">
              <Square size={14} />
            </button>
          </>
        ) : (
          <button type="button" onClick={run} disabled={!prompt.trim() || (!task && access.remaining <= 0)} className="tg-cta h-11 flex-1 text-[14px] disabled:opacity-55" data-testid="computer-run">
            <span className="relative inline-flex items-center gap-2">
              {task && !task.readOnly ? <Send size={15} /> : <Play size={15} />}
              {task && !task.readOnly ? 'Davom ettirish' : 'Bajarish'}
            </span>
          </button>
        )}
      </div>
      {!task && access.remaining <= 0 && <p className="mt-2 text-[12px] text-[var(--tg-gold)]">Bugungi limit tugadi ({access.limit} ta). Ertaga yana ochiladi.</p>}
      {error && (
        <p className="mt-2.5 flex items-start gap-2 text-[12.5px] leading-relaxed text-rose-400" role="alert" data-testid="computer-error">
          <TriangleAlert size={14} className="mt-0.5 flex-shrink-0" /> {error}
        </p>
      )}
      <p className="mt-2.5 text-[11.5px] text-[var(--tg-text-4)]">Ctrl+Enter — yuborish · Bugun qoldi: {access.remaining} ta vazifa</p>
    </div>
  );

  return (
    <>
      {/* --- Konsol: AI qadamlari (telefonda tepada) --- */}
      <section className="order-1 flex min-h-0 flex-col gap-3 lg:order-2">
        <div className="tg-stage relative flex min-h-[420px] flex-col lg:min-h-0 lg:flex-1" data-aspect="app">
          {!task ? (
            <EmptyConsole />
          ) : (
            <ul ref={listRef} className="tg-scroll absolute inset-0 space-y-2.5 overflow-y-auto p-3 sm:p-4" data-testid="agent-console">
              {task.items.map((it) =>
                it.type === 'user' ? (
                  <li key={it.key} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[color-mix(in_srgb,var(--tg-neon)_14%,var(--tg-surface))] px-3.5 py-2.5 text-[13.5px]">
                    {it.text}
                  </li>
                ) : it.type === 'ai' ? (
                  <li key={it.key} className={`text-[13.5px] leading-relaxed ${it.final ? 'tg-panel p-3.5' : 'px-1 text-[var(--tg-text-2)]'}`} data-testid={it.final ? 'agent-final' : 'agent-say'}>
                    <MarkdownMessage content={it.text} />
                  </li>
                ) : it.type === 'note' ? (
                  <li key={it.key} className="px-1 text-center text-[12px] text-[var(--tg-text-3)]">
                    {it.text}
                  </li>
                ) : (
                  <ActionCard key={it.key} it={it} />
                )
              )}
              {running && (
                <li className="flex items-center gap-2 px-1 text-[12.5px] text-[var(--tg-text-3)]">
                  <Loader2 size={13} className="animate-spin" /> Oʻylayapti…
                </li>
              )}
            </ul>
          )}
        </div>
        {task && !running && task.done === false && !task.readOnly && (
          <p className="text-center text-[12px] text-[var(--tg-text-3)]">
            Vazifa tugallanmadi — davomini yozing yoki{' '}
            <button type="button" onClick={newTask} className="underline underline-offset-2">
              yangisini boshlang
            </button>
            .
          </p>
        )}
      </section>

      {/* --- Boshqaruv (telefonda pastda) --- */}
      <section className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
        {controls}
        {desktop && allowed && (
          <>
            <AgentsPanel refreshKey={agentsKey} />
            <div className="rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/60 p-3.5 text-[12.5px]">
              <p className="flex items-center gap-2 font-semibold text-[var(--tg-text-1)]">
                <Laptop size={14} className="text-[var(--tg-neon)]" /> {desktop.osName}
                <span className="font-normal text-[var(--tg-text-3)]">· ilova {desktop.version}</span>
              </p>
              <button type="button" onClick={toggleAutoRead} className="mt-2.5 flex w-full items-center justify-between gap-3 text-left" data-testid="auto-read">
                <span className="text-[var(--tg-text-2)]">Fayllarni oʻqishga har safar soʻramaslik</span>
                <span className="tg-toggle" data-on={autoRead ? 'true' : 'false'} role="switch" aria-checked={autoRead} />
              </button>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => window.tgDesktop.open('workspace')} className="tg-pill px-2.5 py-1 text-[12px]">
                  <span className="inline-flex items-center gap-1.5">
                    <FolderOpen size={12} /> ToshkentGPT papkasi
                  </span>
                </button>
                <button type="button" onClick={() => window.tgDesktop.open('log')} className="tg-pill px-2.5 py-1 text-[12px]">
                  <span className="inline-flex items-center gap-1.5">
                    <ListChecks size={12} /> Amallar jurnali
                  </span>
                </button>
              </div>
            </div>
            {history.length > 0 && (
              <details className="rounded-2xl border border-[var(--tg-border)] bg-[var(--tg-surface)]/60 p-3.5 text-[13px]">
                <summary className="cursor-pointer select-none font-semibold">Oxirgi vazifalar</summary>
                <ul className="mt-2 space-y-1">
                  {history.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setTask({ ...h, readOnly: true })}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--tg-hover)]"
                      >
                        <RotateCcw size={12} className="flex-shrink-0 text-[var(--tg-text-4)]" />
                        <span className="min-w-0 flex-1 truncate">{h.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>
    </>
  );
}
