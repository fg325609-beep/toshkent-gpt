'use strict';

// ============================================================
// "Ruxsat berasizmi?" — kompyuterning o'z (native) oynasi.
// Veb-sahifa bu oynani chetlab o'ta olmaydi: u faqat asosiy jarayonda
// (main process) chiqadi. Standart tugma — "Rad etish" (Enter bosilsa
// hech narsa bajarilmaydi).
// Test rejimi (faqat yig'ilmagan ilovada, TG_DESKTOP_TEST=1) oynani
// chiqarmasdan javobni env'dan oladi va oyna matnini faylga yozadi.
// ============================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const MAX_DETAIL = 2600;

function createApprover({ dialog, shell, getWindow, isTest, reviewDir, onAsk }) {
  async function openFull(text) {
    fs.mkdirSync(reviewDir, { recursive: true });
    const f = path.join(reviewDir, `korib-chiqish-${Date.now()}.txt`);
    fs.writeFileSync(f, text, 'utf8');
    await shell.openPath(f);
  }

  /**
   * @param {{ title: string, message: string, detail?: string, fullText?: string,
   *           warnings?: string[], remember?: string|null, danger?: boolean, signal?: AbortSignal }} req
   * @returns {Promise<{ approved: boolean, remember: boolean }>}
   */
  async function ask(req) {
    const warnings = (req.warnings || []).filter(Boolean);
    let detail = String(req.detail || '');
    const full = req.fullText ? String(req.fullText) : '';
    let shown = full;
    let truncated = false;
    if (full) {
      if (full.length > MAX_DETAIL) {
        shown = `${full.slice(0, MAX_DETAIL)}\n… (yana ${full.length - MAX_DETAIL} belgi — «Toʻliq koʻrish» tugmasini bosing)`;
        truncated = true;
      }
      detail = detail ? `${detail}\n\n${shown}` : shown;
    }
    if (warnings.length) detail = `${warnings.map((w) => `⚠️ ${w}`).join('\n')}\n\n${detail}`;

    if (isTest) {
      const answer = process.env.TG_DESKTOP_TEST_APPROVE || 'no';
      const logFile = process.env.TG_DESKTOP_TEST_LOG;
      if (logFile) fs.appendFileSync(logFile, `${JSON.stringify({ title: req.title, message: req.message, detail, warnings, remember: req.remember || null, answer })}\n`);
      if (answer === 'slow') await new Promise((r) => setTimeout(r, 4000));
      return { approved: answer.startsWith('yes') || answer === 'slow', remember: answer === 'yes-remember' && Boolean(req.remember) };
    }

    try {
      onAsk?.(req); // v1.4.0: ish ovoz bilan topshirilgan bo'lsa — «ekranda ruxsat so'rayapman» deb aytiladi
    } catch {}
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      win.flashFrame(true);
    }
    const buttons = ['Ruxsat berish', 'Rad etish'];
    if (truncated) buttons.push('Toʻliq koʻrish');
    for (;;) {
      const opts = {
        type: req.danger || warnings.length ? 'warning' : 'question',
        title: req.title || 'ToshkentGPT ruxsat soʻrayapti',
        message: req.message,
        detail,
        buttons,
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        normalizeAccessKeys: false,
        signal: req.signal,
      };
      if (req.remember) {
        opts.checkboxLabel = req.remember;
        opts.checkboxChecked = false;
      }
      const res = win && !win.isDestroyed() ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
      if (win && !win.isDestroyed()) win.flashFrame(false);
      if (res.response === 2 && truncated) {
        await openFull(full).catch(() => {});
        continue;
      }
      return { approved: res.response === 0 && !req.signal?.aborted, remember: res.response === 0 && Boolean(res.checkboxChecked) };
    }
  }

  return { ask };
}

module.exports = { createApprover, MAX_DETAIL, tmpReviewDir: (ws) => path.join(ws || os.tmpdir(), '.korib-chiqish') };
