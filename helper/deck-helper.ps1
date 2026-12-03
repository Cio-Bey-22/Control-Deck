# Control Deck helper.
# The Node server starts this once and keeps it running, so a button press does not pay for a new PowerShell.
# Protocol (ASCII only, one line each):
#   in : "<id> <base64 of UTF-8 JSON>"   e.g. {"cmd":"keys","vks":[17,16,77],"hold":40}
#   out: "<id> ok" | "<id> err <base64 of UTF-8 message>"
# This file is kept ASCII-only: Windows PowerShell 5.1 reads BOM-less scripts in the ANSI code page.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

public static class DeckInput {
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
    [StructLayout(LayoutKind.Explicit)]
    struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public InputUnion u; }

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("user32.dll")]
    static extern uint MapVirtualKey(uint uCode, uint uMapType);

    const uint INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_UNICODE = 0x0004;

    static bool IsExtended(ushort vk) {
        switch (vk) {
            case 0x21: case 0x22: case 0x23: case 0x24: // Page Up, Page Down, End, Home
            case 0x25: case 0x26: case 0x27: case 0x28: // arrows
            case 0x2C: case 0x2D: case 0x2E:            // Print Screen, Insert, Delete
            case 0x5B: case 0x5C: case 0x5D:            // left/right Windows, Apps
            case 0x6F: case 0x90:                       // numpad divide, Num Lock
            case 0xA3: case 0xA5:                       // right Ctrl, right Alt
                return true;
        }
        return vk >= 0xA6 && vk <= 0xB7;                // browser, volume and media keys
    }

    static INPUT Key(ushort vk, bool up) {
        INPUT i = new INPUT();
        i.type = INPUT_KEYBOARD;
        i.u.ki.wVk = vk;
        i.u.ki.wScan = (ushort)MapVirtualKey(vk, 0);
        uint flags = up ? KEYEVENTF_KEYUP : 0;
        if (IsExtended(vk)) flags |= KEYEVENTF_EXTENDEDKEY;
        i.u.ki.dwFlags = flags;
        return i;
    }

    static INPUT Unicode(char c, bool up) {
        INPUT i = new INPUT();
        i.type = INPUT_KEYBOARD;
        i.u.ki.wVk = 0;
        i.u.ki.wScan = c;
        i.u.ki.dwFlags = KEYEVENTF_UNICODE | (up ? KEYEVENTF_KEYUP : 0);
        return i;
    }

    static void Send(INPUT[] inputs) {
        uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        if (sent != inputs.Length)
            throw new InvalidOperationException("SendInput " + sent + "/" + inputs.Length + " (win32 " + Marshal.GetLastWin32Error() + ")");
    }

    // Presses the keys in order, holds them for a moment (games poll key state), releases them in reverse order.
    public static void Combo(ushort[] vks, int holdMs) {
        INPUT[] down = new INPUT[vks.Length];
        INPUT[] up = new INPUT[vks.Length];
        for (int k = 0; k < vks.Length; k++) {
            down[k] = Key(vks[k], false);
            up[k] = Key(vks[vks.Length - 1 - k], true);
        }
        Send(down);
        if (holdMs > 0) Thread.Sleep(holdMs);
        Send(up);
    }

    // Types text as Unicode characters, so it does not depend on the keyboard layout (Turkish letters, emoji).
    public static void Text(string text) {
        List<INPUT> list = new List<INPUT>();
        foreach (char c in text) {
            if (c == '\r') continue;
            if (c == '\n') { list.Add(Key(0x0D, false)); list.Add(Key(0x0D, true)); continue; }
            if (c == '\t') { list.Add(Key(0x09, false)); list.Add(Key(0x09, true)); continue; }
            list.Add(Unicode(c, false));
            list.Add(Unicode(c, true));
        }
        if (list.Count > 0) Send(list.ToArray());
    }

    // Lets the window of an app we start come to the front instead of flashing in the taskbar.
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int dwProcessId);
    public static void AllowForeground() { AllowSetForegroundWindow(-1); }
}
'@

# App icons in large size (the shell's own icon, like the Start menu shows it). Compiled on first use only.
$shellIconSource = @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class DeckShellIcon {
    [StructLayout(LayoutKind.Sequential)]
    struct SIZE { public int cx; public int cy; }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory {
        [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr pbc,
        [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);

    [StructLayout(LayoutKind.Sequential)]
    struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits; }
    [StructLayout(LayoutKind.Sequential)]
    struct BITMAPINFOHEADER { public uint biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount; public uint biCompression; public uint biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter; public uint biClrUsed; public uint biClrImportant; }
    [StructLayout(LayoutKind.Sequential)]
    struct DIBSECTION { public BITMAP dsBm; public BITMAPINFOHEADER dsBmih; public uint dsBitfield0; public uint dsBitfield1; public uint dsBitfield2; public IntPtr dshSection; public uint dsOffset; }

    [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, ref DIBSECTION ds);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

    public static void Save(string name, int px, string outFile) {
        IShellItemImageFactory factory;
        SHCreateItemFromParsingName(name, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out factory);
        SIZE size; size.cx = px; size.cy = px;
        IntPtr hbm;
        int hr = factory.GetImage(size, 0x4, out hbm); // SIIGBF_ICONONLY
        if (hr != 0) Marshal.ThrowExceptionForHR(hr);
        try {
            DIBSECTION ds = new DIBSECTION();
            int got = GetObject(hbm, Marshal.SizeOf(typeof(DIBSECTION)), ref ds);
            if (got == 0 || ds.dsBm.bmBitsPixel != 32 || ds.dsBm.bmBits == IntPtr.Zero) {
                using (Bitmap plain = Image.FromHbitmap(hbm)) plain.Save(outFile, ImageFormat.Png);
                return;
            }
            // wrap the 32-bit pixels with their alpha (Image.FromHbitmap would drop it), then copy before the HBITMAP is freed
            using (Bitmap view = new Bitmap(ds.dsBm.bmWidth, ds.dsBm.bmHeight, ds.dsBm.bmWidthBytes, PixelFormat.Format32bppPArgb, ds.dsBm.bmBits))
            using (Bitmap copy = new Bitmap(view.Width, view.Height, PixelFormat.Format32bppArgb)) {
                using (Graphics g = Graphics.FromImage(copy)) g.DrawImage(view, 0, 0, view.Width, view.Height);
                if (ds.dsBmih.biHeight > 0) copy.RotateFlip(RotateFlipType.RotateNoneFlipY); // bottom-up rows
                copy.Save(outFile, ImageFormat.Png);
            }
        } finally {
            DeleteObject(hbm);
        }
    }
}
'@

function Send-Reply([string]$id, [string]$status, [string]$message) {
    $line = "$id $status"
    if ($message) { $line += ' ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($message)) }
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
}

[Console]::Out.WriteLine('ready')
[Console]::Out.Flush()

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $parts = $line.Trim().Split(' ')
    if ($parts.Length -lt 2) { continue }
    $id = $parts[0]
    try {
        $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
        $m = $json | ConvertFrom-Json
        switch ([string]$m.cmd) {
            'keys' { [DeckInput]::Combo([uint16[]]$m.vks, [int]$m.hold) }
            'text' { [DeckInput]::Text([string]$m.text) }
            'open' {
                $p = @{ FilePath = [string]$m.target }
                if ($m.args) { $p.ArgumentList = [string]$m.args }
                if ($m.cwd) { $p.WorkingDirectory = [string]$m.cwd }
                if ($m.hidden) { $p.WindowStyle = 'Hidden' }
                [DeckInput]::AllowForeground()
                Start-Process @p
            }
            'icon' {
                if (-not ('DeckShellIcon' -as [type])) {
                    Add-Type -TypeDefinition $shellIconSource -ReferencedAssemblies System.Drawing
                }
                [DeckShellIcon]::Save([string]$m.name, [int]$m.size, [string]$m.out)
            }
            'ping' { }
            default { throw "unknown command: $($m.cmd)" }
        }
        Send-Reply $id 'ok' ''
    } catch {
        Send-Reply $id 'err' $_.Exception.Message
    }
}
