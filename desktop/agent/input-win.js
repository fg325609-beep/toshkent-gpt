'use strict';

// ============================================================
// Windows: sichqoncha va klaviatura (v1.3.0).
//
// Qo'shimcha dastur (.exe, .dll) yo'q: Windows'ning o'zidagi PowerShell ichida
// kichik C# sinf yig'iladi va navbatdagi amallarni stdin'dan qator-qator oladi.
// Bitta jarayon butun vazifa davomida turadi — har amal bir necha millisoniya.
//
// Protokol: "move X Y" | "down B" | "up B" | "wheel DX DY" | "key VK 1|0" | "text BASE64" | "pos" | "fg"
// Javob:    "ok [...]" | "err BASE64"
// (C# 5 sintaksisi — Windows PowerShell 5.1 dagi kompilyator uchun.)
// ============================================================

const CS = `
using System; using System.Text; using System.Diagnostics; using System.Runtime.InteropServices; using System.Threading;
public static class TgInput {
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public int mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] public struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public UNION u; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
#if TEST
  static int SendInputs(INPUT[] a) { foreach (INPUT i in a) Console.Error.WriteLine(i.type == 0 ? "mouse " + i.u.mi.dwFlags + " " + i.u.mi.mouseData : "key " + i.u.ki.wVk + " " + i.u.ki.wScan + " " + i.u.ki.dwFlags); return a.Length; }
  static POINT cur; static bool SetPos(int x, int y) { cur.X = x; cur.Y = y; return true; } static POINT GetPos() { return cur; }
  static void Dpi() { } static string Fg() { return "notepad\\tEslatma"; }
#else
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] p, int size);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  static int SendInputs(INPUT[] a) { uint n = SendInput((uint)a.Length, a, Marshal.SizeOf(typeof(INPUT))); if (n == 0) throw new Exception("Windows bu oynaga bosishga ruxsat bermadi (oyna administrator nomidan ochilgan boʻlishi mumkin)"); return (int)n; }
  static bool SetPos(int x, int y) { return SetCursorPos(x, y); }
  static POINT GetPos() { POINT p; GetCursorPos(out p); return p; }
  static void Dpi() { try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch { } try { SetProcessDPIAware(); } catch { } }
  static string Fg() {
    IntPtr h = GetForegroundWindow(); StringBuilder s = new StringBuilder(512); GetWindowText(h, s, 512);
    uint pid; GetWindowThreadProcessId(h, out pid); string name = "";
    try { name = Process.GetProcessById((int)pid).ProcessName; } catch { }
    return name + "\\t" + s.ToString();
  }
#endif
  static INPUT Mouse(uint flags, int data) { INPUT i = new INPUT(); i.type = 0; i.u.mi.dwFlags = flags; i.u.mi.mouseData = data; return i; }
  static INPUT Key(ushort vk, ushort scan, uint flags) { INPUT i = new INPUT(); i.type = 1; i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = flags; return i; }
  static bool Extended(int vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C || vk == 0x5D || vk == 0xA3 || vk == 0xA5 || vk == 0x90 || vk == 0x2C || (vk >= 0xAD && vk <= 0xB3); }
  static void Text(string t) {
    for (int k = 0; k < t.Length; k++) {
      char c = t[k];
      if (c == '\\r') continue;
      if (c == '\\n' || c == '\\t') { ushort v = (ushort)(c == '\\n' ? 13 : 9); SendInputs(new INPUT[] { Key(v, 0, 0), Key(v, 0, 2) }); }
      else SendInputs(new INPUT[] { Key(0, c, 4), Key(0, c, 6) });
      Thread.Sleep(k % 20 == 19 ? 25 : 4);
    }
  }
  static string Run(string[] a) {
    switch (a[0]) {
      case "move": if (!SetPos(int.Parse(a[1]), int.Parse(a[2]))) throw new Exception("Sichqonchani siljitib boʻlmadi (ekran qulflangan boʻlishi mumkin)"); SendInputs(new INPUT[] { Mouse(1, 0) }); return "";
      case "down": SendInputs(new INPUT[] { Mouse(a[1] == "right" ? 8u : a[1] == "middle" ? 0x20u : 2u, 0) }); return "";
      case "up": SendInputs(new INPUT[] { Mouse(a[1] == "right" ? 0x10u : a[1] == "middle" ? 0x40u : 4u, 0) }); return "";
      case "wheel": { int x = int.Parse(a[1]); int y = int.Parse(a[2]); if (y != 0) SendInputs(new INPUT[] { Mouse(0x800, y) }); if (x != 0) SendInputs(new INPUT[] { Mouse(0x1000, x) }); return ""; }
      case "key": { int vk = int.Parse(a[1]); SendInputs(new INPUT[] { Key((ushort)vk, 0, (Extended(vk) ? 1u : 0u) | (a[2] == "1" ? 0u : 2u)) }); return ""; }
      case "text": Text(Encoding.UTF8.GetString(Convert.FromBase64String(a[1]))); return "";
      case "pos": { POINT p = GetPos(); return p.X + " " + p.Y; }
      case "fg": return Convert.ToBase64String(Encoding.UTF8.GetBytes(Fg()));
      case "size": return Marshal.SizeOf(typeof(INPUT)).ToString();
    }
    throw new Exception("nomalum amal");
  }
  public static void Loop() {
    Dpi(); Console.Out.WriteLine("ready"); Console.Out.Flush(); string line;
    while ((line = Console.In.ReadLine()) != null) {
      if (line.Trim().Length == 0) continue; string r;
      try { r = "ok " + Run(line.Trim().Split(' ')); } catch (Exception e) { r = "err " + Convert.ToBase64String(Encoding.UTF8.GetBytes(e.Message)); }
      Console.Out.WriteLine(r); Console.Out.Flush();
    }
  }
}`;

const PS = `$ErrorActionPreference='Stop'\nAdd-Type -TypeDefinition @'\n${CS}\n'@\n[TgInput]::Loop()`;

// Claude/xdotool nomlari → Windows virtual kodlari.
const VK = {
  ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, option: 0x12, super: 0x5b, win: 0x5b, meta: 0x5b, cmd: 0x11, command: 0x11,
  return: 13, enter: 13, kp_enter: 13, tab: 9, space: 32, backspace: 8, delete: 0x2e, del: 0x2e, insert: 0x2d, escape: 27, esc: 27,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, page_up: 0x21, pageup: 0x21, prior: 0x21, page_down: 0x22, pagedown: 0x22, next: 0x22,
  caps_lock: 0x14, print: 0x2c, menu: 0x5d, plus: 0xbb, equal: 0xbb, minus: 0xbd, comma: 0xbc, period: 0xbe, slash: 0xbf, semicolon: 0xba, grave: 0xc0, bracketleft: 0xdb, bracketright: 0xdd, backslash: 0xdc, apostrophe: 0xde,
  '=': 0xbb, '-': 0xbd, ',': 0xbc, '.': 0xbe, '/': 0xbf, ';': 0xba, '`': 0xc0, '[': 0xdb, ']': 0xdd, '\\': 0xdc, "'": 0xde,
  xf86audiomute: 0xad, xf86audiolowervolume: 0xae, xf86audioraisevolume: 0xaf, xf86audioplay: 0xb3, xf86audionext: 0xb0, xf86audioprev: 0xb1,
};
function winKey(name) {
  const k = String(name).toLowerCase();
  if (VK[k]) return VK[k];
  if (/^[a-z0-9]$/.test(k)) return k.toUpperCase().charCodeAt(0);
  const f = k.match(/^f(\d{1,2})$/);
  if (f && Number(f[1]) >= 1 && Number(f[1]) <= 24) return 0x6f + Number(f[1]);
  throw new Error(`Nomaʼlum tugma: ${name}`);
}

function createWinInput({ spawn, launch }) {
  let child = null;
  let ready = null;
  let buf = '';
  const waiting = [];

  function start() {
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      const [file, args, opts] = launch ? launch() : ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { windowsHide: true }];
      child = spawn(file, args, { ...opts, stdio: ['pipe', 'pipe', 'ignore'] });
      const timer = setTimeout(() => fail(new Error('Sichqoncha va klaviatura vositasi ishga tushmadi')), 25000);
      const fail = (err) => {
        clearTimeout(timer);
        reject(err);
        while (waiting.length) waiting.shift().reject(err);
        stop();
      };
      child.on('error', fail);
      child.on('exit', () => fail(new Error('Windows bu imkoniyatni toʻxtatib qoʻydi (PowerShell cheklangan boʻlishi mumkin)')));
      child.stdin.on('error', () => {});
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (d) => {
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line === 'ready') {
            clearTimeout(timer);
            resolve();
          } else if (/^(ok|err)\b/.test(line)) {
            const w = waiting.shift();
            if (!w) continue;
            if (line.startsWith('ok')) w.resolve(line.slice(3));
            else w.reject(new Error(Buffer.from(line.slice(4), 'base64').toString('utf8')));
          }
        }
      });
    });
    return ready;
  }

  async function cmd(line) {
    await start();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        reject(new Error('Kompyuter amalga javob bermadi'));
        stop();
      }, 60000);
      waiting.push({ resolve: (v) => (clearTimeout(t), resolve(v)), reject: (e) => (clearTimeout(t), reject(e)) });
      child.stdin.write(`${line}\n`);
    });
  }

  function stop() {
    const c = child;
    child = null;
    ready = null;
    buf = '';
    if (!c) return;
    c.removeAllListeners('exit');
    try {
      c.stdin.end();
    } catch {}
    setTimeout(() => {
      try {
        c.kill();
      } catch {}
    }, 500).unref?.();
  }

  return {
    physical: true, // koordinatalar — haqiqiy piksellarda
    move: (x, y) => cmd(`move ${Math.round(x)} ${Math.round(y)}`),
    down: (b) => cmd(`down ${b}`),
    up: (b) => cmd(`up ${b}`),
    // xdotool kabi: musbat dy — pastga; Windows'da pastga = manfiy.
    wheel: (dx, dy) => cmd(`wheel ${dx * 120} ${-dy * 120}`),
    keyDown: (k) => cmd(`key ${winKey(k)} 1`),
    keyUp: (k) => cmd(`key ${winKey(k)} 0`),
    type: (t) => cmd(`text ${Buffer.from(t, 'utf8').toString('base64')}`),
    async foreground() {
      const [app = '', title = ''] = Buffer.from(await cmd('fg'), 'base64').toString('utf8').split('\t');
      return { app, title };
    },
    stop,
  };
}

module.exports = { createWinInput, winKey, _internal: { CS, PS } };
