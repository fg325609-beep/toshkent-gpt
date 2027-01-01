'use strict';

// ============================================================
// v1.6.0: ilova o'zini o'zi yangilaydi (Windows va Linux AppImage).
//
// Yangi versiya GitHub relizidan orqa fonda yuklanadi (HTTPS, SHA-512 bilan tekshiriladi) va
// odamga xalaqit bermaydigan paytda o'rnatiladi: oyna yopilganda, kompyuter yonganda yoki
// oyna yopiq turib, hech kim ishlamayotganda. Ochiq turgan oyna o'zicha yopilib qolmaydi —
// u yerda F5 yoki "Yangilash" bosilganda so'raladi.
// Mac'da imzosiz ilova o'zini yangilay olmaydi, .deb esa parol so'raydi — ularda sayt orqali.
// ============================================================

const FIRST_MS = 25_000;
const EVERY_MS = 4 * 60 * 60_000;
const RETRY_MS = 30 * 60_000;
const TICK_MS = 20_000;
const IDLE_SEC = 180;
const BOOT_MS = 5 * 60_000; // kompyuter yongan payt (yordamchi jimgina ochilgan)
const CLOSED_MS = 15 * 60_000; // oyna yopilgandan keyin shuncha vaqt — qulay payt
const MAX_TRIES = 2;

/**
 * deps: { autoUpdater, version, platform, supported, quietStart, needsAdmin, load(), save(patch),
 *         isVisible(), isBusy(), idleSec(), page(), log(s), onChange(status), now() }
 * load/save — settings.json dagi "yangilanish" bo'limi: { tries: {v, n}, resume: {hidden, page, at} }
 */
function createUpdater(d) {
  const now = d.now || Date.now;
  const log = (s) => d.log?.(s);
  const startedAt = now();
  let state = d.supported ? 'idle' : 'off';
  let version = '';
  let percent = 0;
  let timer = null;
  let tick = null;
  let guard = null;
  let stopped = false;
  let closedAt = 0;

  const status = () => ({ state, version, percent, needsAdmin: Boolean(d.needsAdmin) });
  const change = (s, patch = {}) => {
    state = s;
    if (patch.version !== undefined) version = patch.version;
    if (patch.percent !== undefined) percent = patch.percent;
    d.onChange?.(status());
  };

  const u = d.autoUpdater;
  if (d.supported && u) {
    u.autoDownload = true;
    u.autoInstallOnAppQuit = !d.needsAdmin; // butunlay chiqilganda ham o'rnatiladi
    u.allowDowngrade = false;
    u.allowPrerelease = false;
    u.disableWebInstaller = true;
    u.logger = { info: () => {}, debug: () => {}, warn: (m) => log(`ogohlantirish: ${String(m).slice(0, 300)}`), error: (m) => log(`xato: ${String(m).slice(0, 300)}`) };
    u.on('update-available', (i) => change('downloading', { version: String(i?.version || ''), percent: 0 }));
    u.on('download-progress', (p) => {
      const n = Math.max(0, Math.min(99, Math.round(Number(p?.percent) || 0)));
      if (state === 'downloading' && n !== percent) change('downloading', { percent: n });
    });
    u.on('update-not-available', () => state !== 'ready' && change('idle', { version: '', percent: 0 }));
    u.on('update-downloaded', (i) => {
      change('ready', { version: String(i?.version || version), percent: 100 });
      log(`tayyor: ${version}`);
      tryQuiet();
    });
    u.on('error', (e) => {
      log(`xato: ${String(e?.message || e).slice(0, 300)}`);
      clearTimeout(guard);
      if (state === 'installing') change('ready');
      else if (state !== 'ready') change('idle', { percent: 0 });
    });
  }

  function plan(ms) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => check(), ms);
  }

  /** Tekshiradi (bor bo'lsa o'zi yuklay boshlaydi). Natija: status yoki { error: true }. */
  async function check() {
    if (!d.supported || stopped) return status();
    if (['downloading', 'ready', 'installing'].includes(state)) return plan(EVERY_MS), status();
    change('checking');
    try {
      const r = await u.checkForUpdates();
      r?.downloadPromise?.catch?.(() => {}); // xatosi 'error' hodisasida ko'riladi
      if (state === 'checking') change('idle', { version: '' });
      plan(EVERY_MS);
      return status();
    } catch (e) {
      log(`tekshirilmadi: ${String(e?.message || e).slice(0, 200)}`);
      if (state === 'checking') change('idle');
      plan(RETRY_MS);
      return { ...status(), error: true };
    }
  }

  /** Shu versiya avval o'rnatilmay qolganmi (masalan, antivirus to'sgan) — qayta-qayta urinib ilovani o'chirib yurmaymiz. */
  const blocked = () => {
    const t = d.load()?.tries;
    return t?.v === version && t.n >= MAX_TRIES;
  };

  function tryQuiet() {
    if (state !== 'ready' || d.needsAdmin || stopped || blocked()) return false;
    if (d.isVisible() || d.isBusy()) return false;
    const boot = d.quietStart && now() - startedAt < BOOT_MS;
    const closed = closedAt && now() - closedAt < CLOSED_MS;
    if (!boot && !closed && d.idleSec() < IDLE_SEC) return false;
    return install({ hidden: true });
  }

  /** Asosiy oyna yopildi: odam ishini tugatdi — eng qulay payt. */
  function windowClosed() {
    closedAt = now();
    setTimeout(tryQuiet, 1500); // yordamchi shu payt gapirayotgan bo'lsa — keyingi tekshiruvda
  }

  function install({ hidden = false } = {}) {
    if (state !== 'ready' || stopped) return false;
    const old = d.load()?.tries;
    d.save({ tries: { v: version, n: old?.v === version ? old.n + 1 : 1 }, resume: { hidden, page: hidden ? '' : d.page?.() || '', at: now() } });
    log(`oʻrnatilyapti: ${version}${hidden ? ' (jim)' : ''}`);
    change('installing');
    // Ilova 30 soniyada yopilmasa — o'rnatish boshlanmagan, odatdagi holatga qaytamiz.
    guard = setTimeout(() => state === 'installing' && change('ready'), 30_000);
    try {
      u.quitAndInstall(true, true);
      return true;
    } catch (e) {
      clearTimeout(guard);
      log(`oʻrnatilmadi: ${String(e?.message || e).slice(0, 200)}`);
      change('ready');
      return false;
    }
  }

  /** Yangilanishdan keyin qayta ochilganmizmi: { hidden, page } yoki null. Bir marta o'qiladi. */
  function resume() {
    const s = d.load() || {};
    const r = s.resume;
    if (!r) return null;
    d.save({ resume: null, ...(s.tries && s.tries.v === d.version ? { tries: null } : {}) });
    return now() - r.at < 15 * 60_000 ? { hidden: Boolean(r.hidden), page: /^\/(?!\/)[\w\-/?=&%.]{0,200}$/.test(r.page || '') ? r.page : '' } : null;
  }

  /** Oyna yana ochildi — endi kutamiz. */
  const windowOpened = () => (closedAt = 0);

  function start() {
    if (!d.supported) return;
    plan(FIRST_MS);
    tick = setInterval(tryQuiet, TICK_MS);
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(guard);
    clearInterval(tick);
  }

  return { start, stop, check, install, resume, status, windowClosed, windowOpened, tryQuiet };
}

/** O'zini yangilay oladimi: Windows (o'rnatilgan) va Linux AppImage. */
function canSelfUpdate({ platform, isPackaged, appImage }) {
  return Boolean(isPackaged && (platform === 'win32' || (platform === 'linux' && appImage)));
}

/** "Hamma uchun" o'rnatilgan (Program Files): har yangilashda Windows ruxsat so'raydi — o'zicha emas, faqat odam bosganda. */
function needsAdmin({ platform, execPath, env }) {
  if (platform !== 'win32') return false;
  const p = String(execPath || '').toLowerCase();
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].some((x) => x && p.startsWith(`${String(x).toLowerCase()}\\`));
}

module.exports = { createUpdater, canSelfUpdate, needsAdmin };
