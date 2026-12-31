'use strict';

// ============================================================
// Ekrandagi matnni olish (v1.5.0) — "shuni o'qib ber" uchun. AI ham, server ham kerak emas:
//   Windows — tizimning o'zidagi UI Automation (ko'zi ojizlar dasturlari ham shundan foydalanadi);
//   macOS   — Accessibility; Linux — belgilangan matn.
// Tartibi: 1) belgilangan matn; 2) ochiq sahifa yoki hujjat (ekranda ko'rinib turgan joyidan oxirigacha).
// Parol maydonlari o'qilmaydi. Olingan matn faqat xotirada turadi.
// ============================================================

const MAX = 30000;

// Windows PowerShell 5.1 sintaksisi. Natija: bitta qator JSON, matn — base64 (belgilar buzilmasin).
const PS = `
$ErrorActionPreference = 'Stop'
function Send($kind, $text, $title) {
  $b = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$text))
  $t = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$title))
  [Console]::Out.WriteLine('{"kind":"' + $kind + '","text":"' + $b + '","title":"' + $t + '"}')
  exit 0
}
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type -Namespace Tg -Name Win -MemberDefinition '[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();'
  $AE = [System.Windows.Automation.AutomationElement]
  $TP = [System.Windows.Automation.TextPattern]::Pattern
  $End = [System.Windows.Automation.Text.TextPatternRangeEndpoint]::End
  $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $h = [Tg.Win]::GetForegroundWindow()
  if ($h -eq [IntPtr]::Zero) { Send 'none' '' '' }
  $win = $AE::FromHandle($h)
  $title = $win.Current.Name
  function Pattern($e) { $p = $null; if ($e -ne $null -and $e.TryGetCurrentPattern($TP, [ref]$p)) { return $p }; return $null }
  $isDoc = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
  $isEdit = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  $best = ''
  for ($i = 0; $i -lt 6; $i++) {
    # 1) belgilangan matn: fokusdagi joydan yuqoriga qarab
    try {
      $e = $AE::FocusedElement
      for ($k = 0; $k -lt 12 -and $e -ne $null; $k++) {
        if ($e.Current.IsPassword) { break }
        $p = Pattern $e
        if ($p -ne $null) {
          $sel = ''
          foreach ($r in $p.GetSelection()) { $sel += $r.GetText(${MAX}) + [Environment]::NewLine }
          if ($sel.Trim().Length -gt 2) { Send 'selection' $sel $title }
        }
        if ($e.Current.NativeWindowHandle -eq [int64]$h) { break }
        $e = $walker.GetParent($e)
      }
    } catch { }
    # 2) sahifa yoki hujjat: ko'rinib turgan joyidan boshlab
    foreach ($cond in @($isDoc, $isEdit)) {
      try {
        $d = $win.FindFirst([System.Windows.Automation.TreeScope]::Subtree, $cond)
        if ($d -ne $null -and -not $d.Current.IsPassword) {
          $p = Pattern $d
          if ($p -ne $null) {
            $all = $p.DocumentRange
            $text = ''
            try {
              $v = $p.GetVisibleRanges()
              if ($v.Length -gt 0) { $r = $v[0].Clone(); $r.MoveEndpointByRange($End, $all, $End); $text = $r.GetText(${MAX}) }
            } catch { }
            if ($text.Trim().Length -lt 40) { $text = $all.GetText(${MAX}) }
            if ($text.Trim().Length -gt $best.Trim().Length) { $best = $text }
          }
        }
      } catch { }
      if ($best.Trim().Length -ge 40) { break }
    }
    if ($best.Trim().Length -ge 40) { Send 'window' $best $title }
    # Brauzer matnni birinchi so'rovdan keyin tayyorlaydi — biroz kutamiz.
    Start-Sleep -Milliseconds 450
  }
  if ($best.Trim().Length -gt 2) { Send 'window' $best $title }
  Send 'none' '' $title
} catch { Send 'error' $_.Exception.Message '' }
`;

const JXA = `
function run() {
  const se = Application('System Events');
  const p = se.applicationProcesses.whose({ frontmost: true })[0];
  const get = (e, a) => { try { const v = e.attributes.byName(a).value(); return typeof v === 'string' ? v : ''; } catch (x) { return ''; } };
  let f = null;
  try { f = p.attributes.byName('AXFocusedUIElement').value(); } catch (x) {}
  if (!f) return JSON.stringify({ kind: 'none' });
  if (get(f, 'AXSubrole') === 'AXSecureTextField') return JSON.stringify({ kind: 'none' });
  const s = get(f, 'AXSelectedText');
  if (s.trim().length > 2) return JSON.stringify({ kind: 'selection', text: s.slice(0, ${MAX}) });
  const v = get(f, 'AXValue');
  return JSON.stringify(v.trim().length > 2 ? { kind: 'window', text: v.slice(0, ${MAX}) } : { kind: 'none' });
}`;

const encode = (ps) => Buffer.from(ps, 'utf16le').toString('base64');

/**
 * @returns {Promise<{ kind: 'selection'|'window'|'none'|'error', text: string, title: string }>}
 * run(file, args, timeout) → { ok, out }
 */
async function grabText({ platform, run, clipboard }) {
  const none = { kind: 'none', text: '', title: '' };
  try {
    if (platform === 'win32') {
      const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-EncodedCommand', encode(PS)], 14000);
      const line = r.out.split(/\r?\n/).reverse().find((x) => x.startsWith('{'));
      if (!line) return { ...none, kind: 'error', text: 'javob yoʻq' };
      const j = JSON.parse(line);
      const dec = (s) => Buffer.from(s || '', 'base64').toString('utf8');
      return { kind: j.kind, text: dec(j.text), title: dec(j.title) };
    }
    if (platform === 'darwin') {
      const r = await run('osascript', ['-l', 'JavaScript', '-e', JXA], 8000);
      return r.ok ? { ...none, ...JSON.parse(r.out.trim() || '{}') } : { ...none, kind: 'error' };
    }
    const s = String((await clipboard?.selection?.readText()) || '');
    return s.trim().length > 2 ? { kind: 'selection', text: s.slice(0, MAX), title: '' } : none;
  } catch (err) {
    return { ...none, kind: 'error', text: String(err?.message || err).slice(0, 200) };
  }
}

module.exports = { grabText, PS };
