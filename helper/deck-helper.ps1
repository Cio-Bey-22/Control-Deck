# Control Deck helper.
# The Node server starts this once and keeps it running, so a button press does not pay for a new PowerShell.
# Protocol (ASCII only, one line each):
#   in : "<id> <base64 of UTF-8 JSON>"   e.g. {"cmd":"keys","vks":[17,16,77],"hold":40}
#   out: "<id> ok" | "<id> ok <base64 of UTF-8 JSON answer>" | "<id> err <base64 of UTF-8 message>"
# This file is kept ASCII-only: Windows PowerShell 5.1 reads BOM-less scripts in the ANSI code page.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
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
    const uint KEYEVENTF_SCANCODE = 0x0008;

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

    // scan: send the hardware scan code only ("game mode"): games that read the keyboard directly see these
    static INPUT Key(ushort vk, bool up, bool scan) {
        INPUT i = new INPUT();
        i.type = INPUT_KEYBOARD;
        i.u.ki.wVk = vk;
        i.u.ki.wScan = (ushort)MapVirtualKey(vk, 0);
        uint flags = up ? KEYEVENTF_KEYUP : 0;
        if (IsExtended(vk)) flags |= KEYEVENTF_EXTENDEDKEY;
        if (scan && i.u.ki.wScan != 0) { flags |= KEYEVENTF_SCANCODE; i.u.ki.wVk = 0; } // keys without a scan code (media keys) stay as they are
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
    public static void Combo(ushort[] vks, int holdMs, bool scan) {
        INPUT[] down = new INPUT[vks.Length];
        INPUT[] up = new INPUT[vks.Length];
        for (int k = 0; k < vks.Length; k++) {
            down[k] = Key(vks[k], false, scan);
            up[k] = Key(vks[vks.Length - 1 - k], true, scan);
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
            if (c == '\n') { list.Add(Key(0x0D, false, false)); list.Add(Key(0x0D, true, false)); continue; }
            if (c == '\t') { list.Add(Key(0x09, false, false)); list.Add(Key(0x09, true, false)); continue; }
            list.Add(Unicode(c, false));
            list.Add(Unicode(c, true));
        }
        if (list.Count > 0) Send(list.ToArray());
    }

    // The mouse, for the trackpad on the tablet: dx/dy in pixels, the wheel in notches of 120
    static INPUT Mouse(uint flags, int dx, int dy, int data) {
        INPUT i = new INPUT();
        i.type = 0;
        i.u.mi.dx = dx;
        i.u.mi.dy = dy;
        i.u.mi.mouseData = unchecked((uint)data);
        i.u.mi.dwFlags = flags;
        return i;
    }
    public static void MouseDo(string what, int x, int y) {
        switch (what) {
            case "move": Send(new INPUT[] { Mouse(0x0001, x, y, 0) }); break;
            case "scroll":
                List<INPUT> l = new List<INPUT>();
                if (y != 0) l.Add(Mouse(0x0800, 0, 0, y));
                if (x != 0) l.Add(Mouse(0x1000, 0, 0, x));
                if (l.Count > 0) Send(l.ToArray());
                break;
            case "click": Send(new INPUT[] { Mouse(0x0002, 0, 0, 0), Mouse(0x0004, 0, 0, 0) }); break;
            case "rclick": Send(new INPUT[] { Mouse(0x0008, 0, 0, 0), Mouse(0x0010, 0, 0, 0) }); break;
            case "mclick": Send(new INPUT[] { Mouse(0x0020, 0, 0, 0), Mouse(0x0040, 0, 0, 0) }); break;
            case "down": Send(new INPUT[] { Mouse(0x0002, 0, 0, 0) }); break;
            case "up": Send(new INPUT[] { Mouse(0x0004, 0, 0, 0) }); break;
            default: throw new ArgumentException("unknown mouse command: " + what);
        }
    }

    // Lets the window of an app we start come to the front instead of flashing in the taskbar.
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int dwProcessId);
    public static void AllowForeground() { AllowSetForegroundWindow(-1); }
}

// Lock, screens off, sleep, hibernate, restart, shut down.
public static class DeckPower {
    [DllImport("powrprof.dll")] static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);
    [DllImport("powrprof.dll")] static extern bool IsPwrHibernateAllowed();
    [DllImport("powrprof.dll")] static extern bool IsPwrSuspendAllowed();
    [DllImport("user32.dll", SetLastError = true)] static extern bool LockWorkStation();
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    // a moment later, so the answer reaches the phone before the PC goes to sleep or the screens go dark
    static void Later(ThreadStart what) {
        Thread t = new Thread(delegate () { try { Thread.Sleep(700); what(); } catch (Exception) { } });
        t.IsBackground = true;
        t.Start();
    }

    // SC_MONITORPOWER 2: every screen off; any mouse move or key wakes them
    static void ScreensOff() { PostMessage((IntPtr)0xFFFF, 0x0112, (IntPtr)0xF170, (IntPtr)2); }

    static void Shutdown(string args) {
        ProcessStartInfo p = new ProcessStartInfo("shutdown.exe", args);
        p.UseShellExecute = false;
        p.CreateNoWindow = true;
        Process.Start(p);
    }

    public static void Run(string what) {
        switch (what) {
            case "lock":
                if (!LockWorkStation()) throw new InvalidOperationException("lock-failed");
                return;
            case "screenoff":
                Later(ScreensOff);
                return;
            case "sleep":
                // PCs with "modern standby" have no classic sleep: turning the screens off puts them to sleep
                if (IsPwrSuspendAllowed()) Later(delegate () { SetSuspendState(false, false, false); });
                else Later(ScreensOff);
                return;
            case "hibernate":
                if (!IsPwrHibernateAllowed()) throw new InvalidOperationException("no-hibernate");
                Later(delegate () { SetSuspendState(true, false, false); });
                return;
            case "restart":
                Later(delegate () { Shutdown("/r /t 0"); });
                return;
            case "shutdown":
                Later(delegate () { Shutdown("/s /t 0"); });
                return;
        }
        throw new InvalidOperationException("unknown power command: " + what);
    }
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

# Sound devices, microphone mute and per-program volume. Compiled on first use only.
$audioSource = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

// Windows Core Audio: playback / recording devices, the default device, microphone mute, per-app volume.
public static class DeckAudio {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom { }
    [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigCom { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }
    [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int Item(int index, out IMMDevice device);
    }
    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }
    [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid fmtid; public int pid; }
    [StructLayout(LayoutKind.Explicit)] struct PropVariant {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pointer;
        [FieldOffset(16)] public IntPtr rest;
    }
    [Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
    }
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out int count);
        [PreserveSig] int SetMasterVolumeLevel(float db, IntPtr ctx);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr ctx);
        [PreserveSig] int GetMasterVolumeLevel(out float db);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(int channel, float db, IntPtr ctx);
        [PreserveSig] int SetChannelVolumeLevelScalar(int channel, float level, IntPtr ctx);
        [PreserveSig] int GetChannelVolumeLevel(int channel, out float db);
        [PreserveSig] int GetChannelVolumeLevelScalar(int channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2 {
        [PreserveSig] int GetAudioSessionControl(IntPtr sessionGuid, int flags, out IntPtr control);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr sessionGuid, int flags, out IntPtr volume);
        [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator sessions);
    }
    [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, [MarshalAs(UnmanagedType.IUnknown)] out object session);
    }
    [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2 {
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr ctx);
        [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr ctx);
        [PreserveSig] int GetGroupingParam(out Guid param);
        [PreserveSig] int SetGroupingParam(IntPtr param, IntPtr ctx);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr client);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr client);
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetProcessId(out int pid);
        [PreserveSig] int IsSystemSoundsSession();
    }
    [Guid("87CE5498-68D6-44E5-9215-6F7E4E6A0F6A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume {
        [PreserveSig] int SetMasterVolume(float level, IntPtr ctx);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    [Guid("1C158861-B533-4B30-B1CF-E853E51C59B8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IChannelAudioVolume {
        [PreserveSig] int GetChannelCount(out int count);
        [PreserveSig] int SetChannelVolume(int index, float level, IntPtr ctx);
        [PreserveSig] int GetChannelVolume(int index, out float level);
        [PreserveSig] int SetAllVolumes(int count, [MarshalAs(UnmanagedType.LPArray)] float[] levels, IntPtr ctx);
        [PreserveSig] int GetAllVolumes(int count, [MarshalAs(UnmanagedType.LPArray)] float[] levels);
    }
    [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation {
        [PreserveSig] int GetPeakValue(out float peak);
    }
    // not documented, but what the Sound control panel itself uses to change the default device
    [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig {
        [PreserveSig] int GetMixFormat(IntPtr a, IntPtr b);
        [PreserveSig] int GetDeviceFormat(IntPtr a, int b, IntPtr c);
        [PreserveSig] int ResetDeviceFormat(IntPtr a);
        [PreserveSig] int SetDeviceFormat(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int GetProcessingPeriod(IntPtr a, int b, IntPtr c, IntPtr d);
        [PreserveSig] int SetProcessingPeriod(IntPtr a, IntPtr b);
        [PreserveSig] int GetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int SetShareMode(IntPtr a, IntPtr b);
        [PreserveSig] int GetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int SetPropertyValue(IntPtr a, IntPtr b, IntPtr c);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
    }

    // not documented either: what Settings > Sound > Volume mixer uses to send one program to another device.
    // The interface got a new id with Windows 11 (21H2); the 19 methods in front are of no use here.
    [Guid("ab3d4648-e242-459f-b02f-541c70306324"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IAudioPolicyNew {
        [PreserveSig] int U1(); [PreserveSig] int U2(); [PreserveSig] int U3(); [PreserveSig] int U4(); [PreserveSig] int U5(); [PreserveSig] int U6(); [PreserveSig] int U7();
        [PreserveSig] int U8(); [PreserveSig] int U9(); [PreserveSig] int U10(); [PreserveSig] int U11(); [PreserveSig] int U12(); [PreserveSig] int U13(); [PreserveSig] int U14();
        [PreserveSig] int U15(); [PreserveSig] int U16(); [PreserveSig] int U17(); [PreserveSig] int U18(); [PreserveSig] int U19();
        [PreserveSig] int SetApp(uint pid, int flow, int role, IntPtr device);
        [PreserveSig] int GetApp(uint pid, int flow, int role, out IntPtr device);
    }
    [Guid("2a59116d-6c4f-45e0-a74f-707e3fef9258"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    interface IAudioPolicyOld {
        [PreserveSig] int U1(); [PreserveSig] int U2(); [PreserveSig] int U3(); [PreserveSig] int U4(); [PreserveSig] int U5(); [PreserveSig] int U6(); [PreserveSig] int U7();
        [PreserveSig] int U8(); [PreserveSig] int U9(); [PreserveSig] int U10(); [PreserveSig] int U11(); [PreserveSig] int U12(); [PreserveSig] int U13(); [PreserveSig] int U14();
        [PreserveSig] int U15(); [PreserveSig] int U16(); [PreserveSig] int U17(); [PreserveSig] int U18(); [PreserveSig] int U19();
        [PreserveSig] int SetApp(uint pid, int flow, int role, IntPtr device);
        [PreserveSig] int GetApp(uint pid, int flow, int role, out IntPtr device);
    }
    [DllImport("combase.dll", CharSet = CharSet.Unicode)] static extern int WindowsCreateString(string s, int length, out IntPtr h);
    [DllImport("combase.dll")] static extern int WindowsDeleteString(IntPtr h);
    [DllImport("combase.dll")] static extern IntPtr WindowsGetStringRawBuffer(IntPtr h, out int length);
    [DllImport("combase.dll")] static extern int RoGetActivationFactory(IntPtr cls, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object factory);

    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant pv);

    const int CLSCTX_ALL = 23;
    const int RENDER = 0, CAPTURE = 1;

    class Dev { public string Id; public string Name; public IMMDevice D; }
    // a program's volume: the mixer's own slider when Windows offers it, otherwise the session's channel volumes
    // (some Windows builds no longer hand out the slider to other programs)
    static Dictionary<string, float> beforeMute = new Dictionary<string, float>();
    static Dictionary<int, string> titles = new Dictionary<int, string>(); // process id -> program name (slow to read)
    class Session {
        public string App; public string Title; public int Pid; public IAudioMeterInformation Meter;
        public ISimpleAudioVolume Simple; public IChannelAudioVolume Channels;
        float[] All() {
            int n; Channels.GetChannelCount(out n);
            float[] v = new float[Math.Max(1, n)];
            if (n > 0) Channels.GetAllVolumes(n, v);
            return v;
        }
        public float Get() {
            float v;
            if (Simple != null) { Simple.GetMasterVolume(out v); return v; }
            v = 0; foreach (float x in All()) v = Math.Max(v, x);
            return v;
        }
        public void Set(float level) {
            if (Simple != null) { Check(Simple.SetMasterVolume(level, IntPtr.Zero)); return; }
            float[] v = All();
            for (int i = 0; i < v.Length; i++) v[i] = level;
            Check(Channels.SetAllVolumes(v.Length, v, IntPtr.Zero));
        }
        public bool Muted() {
            bool m;
            if (Simple != null) { Simple.GetMute(out m); return m; }
            return Get() < 0.005f;
        }
        public void Mute(bool on) {
            if (Simple != null) { Check(Simple.SetMute(on, IntPtr.Zero)); return; }
            string k = App.ToLowerInvariant();
            if (on) { float now = Get(); if (now >= 0.005f) beforeMute[k] = now; Set(0f); }
            else if (Muted()) { float back; Set(beforeMute.TryGetValue(k, out back) ? back : 1f); }
        }
    }

    static void Check(int hr) { if (hr != 0) Marshal.ThrowExceptionForHR(hr); }
    static IMMDeviceEnumerator Enumerator() { return (IMMDeviceEnumerator)new MMDeviceEnumeratorCom(); }

    static string Q(string s) {
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s ?? "") {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < 32) b.AppendFormat("\\u{0:x4}", (int)c);
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }
    static string B(bool v) { return v ? "true" : "false"; }

    static string NameOf(IMMDevice d) {
        IPropertyStore store;
        if (d.OpenPropertyStore(0, out store) != 0) return "";
        PropertyKey key = new PropertyKey();
        key.fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"); // PKEY_Device_FriendlyName
        key.pid = 14;
        PropVariant v;
        if (store.GetValue(ref key, out v) != 0) return "";
        string s = v.vt == 31 ? Marshal.PtrToStringUni(v.pointer) : "";
        PropVariantClear(ref v);
        return s ?? "";
    }

    static List<Dev> List(int flow) {
        IMMDeviceCollection c;
        Check(Enumerator().EnumAudioEndpoints(flow, 1, out c)); // DEVICE_STATE_ACTIVE
        int n;
        Check(c.GetCount(out n));
        List<Dev> list = new List<Dev>();
        for (int i = 0; i < n; i++) {
            IMMDevice d;
            if (c.Item(i, out d) != 0) continue;
            Dev x = new Dev();
            x.D = d;
            d.GetId(out x.Id);
            x.Name = NameOf(d);
            list.Add(x);
        }
        return list;
    }

    static Dev Default(int flow, int role) {
        IMMDevice d;
        if (Enumerator().GetDefaultAudioEndpoint(flow, role, out d) != 0) return null;
        Dev x = new Dev();
        x.D = d;
        d.GetId(out x.Id);
        x.Name = NameOf(d);
        return x;
    }

    static string DevJson(Dev d) {
        return d == null ? "null" : "{\"id\":" + Q(d.Id) + ",\"name\":" + Q(d.Name) + "}";
    }

    /** [{id, name, default}] of the playback (0) or recording (1) devices. */
    public static string Devices(int flow) {
        Dev def = Default(flow, 0);
        StringBuilder b = new StringBuilder("[");
        foreach (Dev d in List(flow)) {
            if (b.Length > 1) b.Append(',');
            b.Append("{\"id\":" + Q(d.Id) + ",\"name\":" + Q(d.Name) + ",\"default\":" + B(def != null && def.Id == d.Id) + "}");
        }
        return b.Append(']').ToString();
    }

    /** Makes a device the default one for everything (games, music and calls). Found by id, then by name. */
    public static string SetDefault(int flow, string id, string name) {
        List<Dev> list = List(flow);
        Dev hit = null;
        foreach (Dev d in list) if (hit == null && !string.IsNullOrEmpty(id) && d.Id == id) hit = d;
        foreach (Dev d in list) if (hit == null && string.Equals(d.Name, name, StringComparison.OrdinalIgnoreCase)) hit = d;
        if (!string.IsNullOrEmpty(name)) foreach (Dev d in list) if (hit == null && d.Name.IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0) hit = d;
        if (hit == null) throw new Exception("no-device");
        IPolicyConfig p = (IPolicyConfig)new PolicyConfigCom();
        for (int role = 0; role < 3; role++) Check(p.SetDefaultEndpoint(hit.Id, role));
        return DevJson(hit);
    }

    static IAudioEndpointVolume Volume(IMMDevice d) {
        Guid iid = typeof(IAudioEndpointVolume).GUID;
        object o;
        Check(d.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o));
        return (IAudioEndpointVolume)o;
    }

    // the default microphone for apps and the one for calls (Discord, Teams) can differ: both are muted together
    static List<Dev> Mics() {
        List<Dev> list = new List<Dev>();
        Dev a = Default(CAPTURE, 0), b = Default(CAPTURE, 2);
        if (a != null) list.Add(a);
        if (b != null && (a == null || a.Id != b.Id)) list.Add(b);
        if (list.Count == 0) throw new Exception("no-mic");
        return list;
    }

    /** state: 1 mute, 0 unmute, -1 the other way round. Returns whether the microphone is muted now. */
    public static bool SetMic(int state) {
        List<Dev> mics = Mics();
        bool now;
        Check(Volume(mics[0].D).GetMute(out now));
        bool want = state == 1 ? true : state == 0 ? false : !now;
        foreach (Dev d in mics) Check(Volume(d.D).SetMute(want, IntPtr.Zero));
        return want;
    }

    /** What the two-state buttons show: microphone muted, default playback and recording device. */
    public static string State() {
        string mic = "null";
        try { bool m; Check(Volume(Mics()[0].D).GetMute(out m)); mic = B(m); } catch (Exception) { }
        return "{\"mic\":" + mic + ",\"output\":" + DevJson(Default(RENDER, 0)) + ",\"input\":" + DevJson(Default(CAPTURE, 0)) + "}";
    }

    static List<Session> Sessions(bool withTitles) {
        List<Session> list = new List<Session>();
        Guid iid = typeof(IAudioSessionManager2).GUID;
        foreach (Dev dev in List(RENDER)) {
            object o;
            if (dev.D.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o) != 0) continue;
            IAudioSessionEnumerator en;
            if (((IAudioSessionManager2)o).GetSessionEnumerator(out en) != 0) continue;
            int n;
            en.GetCount(out n);
            for (int i = 0; i < n; i++) {
                object so;
                if (en.GetSession(i, out so) != 0) continue;
                IAudioSessionControl2 c = (IAudioSessionControl2)so;
                int st, pid;
                c.GetState(out st);
                if (st == 2 || c.IsSystemSoundsSession() == 0) continue; // expired, or Windows' own sounds
                c.GetProcessId(out pid);
                if (pid == 0) continue;
                Session s = new Session();
                s.Pid = pid;
                s.Meter = so as IAudioMeterInformation;
                s.Simple = so as ISimpleAudioVolume;
                if (s.Simple == null) s.Channels = so as IChannelAudioVolume;
                if (s.Simple == null && s.Channels == null) continue;
                try {
                    Process p = Process.GetProcessById(pid);
                    s.App = p.ProcessName;
                    if (withTitles) {
                        string t;
                        if (!titles.TryGetValue(pid, out t)) {
                            try { t = p.MainModule.FileVersionInfo.FileDescription; } catch (Exception) { t = null; }
                            if (titles.Count > 500) titles.Clear();
                            titles[pid] = t;
                        }
                        s.Title = t;
                    }
                } catch (Exception) { continue; }
                if (string.IsNullOrEmpty(s.Title)) s.Title = s.App;
                list.Add(s);
            }
        }
        return list;
    }

    /** Programs that play sound right now (one per program): [{app, title, volume, muted}]. */
    public static string Apps() {
        StringBuilder b = new StringBuilder("[");
        List<string> seen = new List<string>();
        foreach (Session s in Sessions(true)) {
            string k = s.App.ToLowerInvariant();
            if (seen.Contains(k)) continue;
            seen.Add(k);
            if (b.Length > 1) b.Append(',');
            b.Append("{\"app\":" + Q(s.App) + ",\"title\":" + Q(s.Title) + ",\"volume\":" + (int)Math.Round(s.Get() * 100) + ",\"muted\":" + B(s.Muted()) + "}");
        }
        return b.Append(']').ToString();
    }

    /** One program's volume: step in percent (+10, -10), mute 1 / 0 / -1 (the other way round) / -2 (leave). */
    static List<Session> FindApp(string app) {
        string want = (app ?? "").Trim();
        if (want.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) want = want.Substring(0, want.Length - 4);
        List<Session> hits = Sessions(false).FindAll(delegate (Session s) { return string.Equals(s.App, want, StringComparison.OrdinalIgnoreCase); });
        if (hits.Count == 0) throw new Exception("no-app");
        return hits;
    }

    public static string AppVolume(string app, int step, int mute) {
        List<Session> hits = FindApp(app);
        bool muted = hits[0].Muted();
        bool muteTo = mute == 1 ? true : mute == 0 ? false : mute == -1 ? !muted : (step > 0 ? false : muted); // turning up unmutes
        float level = hits[0].Get();
        if (step != 0) {
            if (muted && step > 0) { foreach (Session s in hits) s.Mute(false); level = hits[0].Get(); }
            level = Math.Max(0f, Math.Min(1f, level + step / 100f));
            foreach (Session s in hits) s.Set(level);
        }
        if (step == 0 || mute >= 0) foreach (Session s in hits) s.Mute(muteTo);
        return "{\"volume\":" + (int)Math.Round(hits[0].Get() * 100) + ",\"muted\":" + B(hits[0].Muted()) + "}";
    }

    /** One program's volume set to level (0-100, or -1 to leave), mute 1 / 0 / -1 (the other way round) / -2 (leave). */
    public static string AppSet(string app, int level, int mute) {
        List<Session> hits = FindApp(app);
        if (level >= 0) {
            if (level > 0 && mute == -2 && hits[0].Muted()) foreach (Session s in hits) s.Mute(false); // turning up unmutes
            foreach (Session s in hits) s.Set(Math.Min(100, level) / 100f);
        }
        if (mute != -2) {
            bool to = mute == 1 ? true : mute == 0 ? false : !hits[0].Muted();
            foreach (Session s in hits) s.Mute(to);
        }
        return "{\"volume\":" + Pct(hits[0].Get()) + ",\"muted\":" + B(hits[0].Muted()) + "}";
    }

    static int Pct(float v) { return (int)Math.Round(v * 100); }

    static string EndpointJson(Dev d, bool isDefault) {
        float v = 0;
        bool m = false;
        try { IAudioEndpointVolume ev = Volume(d.D); ev.GetMasterVolumeLevelScalar(out v); ev.GetMute(out m); } catch (Exception) { }
        return "{\"id\":" + Q(d.Id) + ",\"name\":" + Q(d.Name) + ",\"default\":" + B(isDefault) + ",\"volume\":" + Pct(v) + ",\"muted\":" + B(m) + "}";
    }

    static string EndpointList(int flow) {
        Dev def = Default(flow, 0);
        StringBuilder b = new StringBuilder("[");
        foreach (Dev d in List(flow)) {
            if (b.Length > 1) b.Append(',');
            b.Append(EndpointJson(d, def != null && def.Id == d.Id));
        }
        return b.Append(']').ToString();
    }

    /** What the sound tiles show: every playback and recording device with its volume, and the programs that play sound. */
    public static string Snapshot() {
        return "{\"outputs\":" + EndpointList(RENDER) + ",\"inputs\":" + EndpointList(CAPTURE) + ",\"apps\":" + Apps() + "}";
    }

    static Dev Find(int flow, string id) {
        if (string.IsNullOrEmpty(id)) return Default(flow, 0);
        foreach (Dev d in List(flow)) if (d.Id == id) return d;
        return null;
    }

    /** A device's volume (level 0-100, or -1 to leave) and mute (1 / 0 / -1 the other way round / -2 leave). No id: the default one. */
    public static string EndpointSet(int flow, string id, int level, int mute) {
        Dev d = Find(flow, id);
        if (d == null) throw new Exception(flow == CAPTURE && string.IsNullOrEmpty(id) ? "no-mic" : "no-device");
        IAudioEndpointVolume ev = Volume(d.D);
        bool m;
        if (level >= 0) {
            Check(ev.SetMasterVolumeLevelScalar(Math.Min(100, level) / 100f, IntPtr.Zero));
            Check(ev.GetMute(out m));
            // moving a speaker's slider up turns its sound back on (never a microphone's: that has to be on purpose)
            if (m && level > 0 && mute == -2 && flow == RENDER) Check(ev.SetMute(false, IntPtr.Zero));
        }
        if (mute != -2) {
            Check(ev.GetMute(out m));
            Check(ev.SetMute(mute == 1 ? true : mute == 0 ? false : !m, IntPtr.Zero));
        }
        return EndpointJson(d, false);
    }

    static IAudioMeterInformation meter;
    static string meterId;

    /** How loud the default microphone is right now (0-100; -1: no microphone). Only while a program uses it (Discord, a game). */
    public static int MicPeak() {
        Dev d = Default(CAPTURE, 0);
        if (d == null) return -1;
        if (meter == null || meterId != d.Id) {
            Guid iid = typeof(IAudioMeterInformation).GUID;
            object o;
            Check(d.D.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o));
            meter = (IAudioMeterInformation)o;
            meterId = d.Id;
        }
        float p;
        if (meter.GetPeakValue(out p) != 0) { meter = null; return 0; }
        return Pct(p);
    }

    /** For the automatic volume: how loud the default microphone is, 0 while it is muted (-1: no microphone). */
    public static int Talk() {
        int p = MicPeak();
        if (p <= 0) return p;
        bool m;
        Check(Volume(Default(CAPTURE, 0).D).GetMute(out m));
        return m ? 0 : p;
    }

    class Bar { public string Key; public IAudioMeterInformation M; }
    static List<Bar> bars;
    static DateTime barsAt;

    /** How loud everything is right now: {"out":{device id: 0-100},"app":{program: 0-100}}. The list of programs is
     *  looked up again every two seconds, in between only the meters are read. */
    public static string Levels() {
        if (bars == null || (DateTime.UtcNow - barsAt).TotalSeconds > 2) {
            List<Bar> list = new List<Bar>();
            Guid iid = typeof(IAudioMeterInformation).GUID;
            foreach (Dev d in List(RENDER)) {
                object o;
                if (d.D.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o) != 0) continue;
                Bar b = new Bar(); b.Key = "o" + d.Id; b.M = (IAudioMeterInformation)o; list.Add(b);
            }
            foreach (Session s in Sessions(false)) {
                if (s.Meter == null) continue;
                Bar b = new Bar(); b.Key = "a" + s.App.ToLowerInvariant(); b.M = s.Meter; list.Add(b);
            }
            bars = list;
            barsAt = DateTime.UtcNow;
        }
        Dictionary<string, float> top = new Dictionary<string, float>();
        foreach (Bar b in bars) {
            float p, old;
            if (b.M.GetPeakValue(out p) != 0) p = 0;
            top[b.Key] = top.TryGetValue(b.Key, out old) ? Math.Max(old, p) : p;
        }
        StringBuilder o1 = new StringBuilder(), a1 = new StringBuilder();
        foreach (KeyValuePair<string, float> k in top) {
            StringBuilder to = k.Key[0] == 'o' ? o1 : a1;
            if (to.Length > 0) to.Append(',');
            to.Append(Q(k.Key.Substring(1)) + ":" + Pct(k.Value));
        }
        return "{\"out\":{" + o1 + "},\"app\":{" + a1 + "}}";
    }

    /** Left / right of a playback device: -100 only left ... 0 the middle ... 100 only right. set: false only asks. */
    public static string Balance(string id, bool set, int value) {
        Dev d = Find(RENDER, id);
        if (d == null) throw new Exception("no-device");
        IAudioEndpointVolume ev = Volume(d.D);
        int n;
        Check(ev.GetChannelCount(out n));
        if (n < 2) throw new Exception("no-balance");
        float l, r;
        Check(ev.GetChannelVolumeLevelScalar(0, out l));
        Check(ev.GetChannelVolumeLevelScalar(1, out r));
        float top = Math.Max(l, r);
        if (set) {
            float b = Math.Max(-100, Math.Min(100, value)) / 100f;
            // the louder side keeps the volume, the other one goes down
            Check(ev.SetChannelVolumeLevelScalar(0, b > 0 ? top * (1 - b) : top, IntPtr.Zero));
            Check(ev.SetChannelVolumeLevelScalar(1, b < 0 ? top * (1 + b) : top, IntPtr.Zero));
            Check(ev.GetChannelVolumeLevelScalar(0, out l));
            Check(ev.GetChannelVolumeLevelScalar(1, out r));
            top = Math.Max(l, r);
        }
        return "{\"name\":" + Q(d.Name) + ",\"v\":" + (top <= 0 ? 0 : (int)Math.Round(100 * (r - l) / top)) + "}";
    }

    static object policy;
    static object Policy() {
        if (policy != null) return policy;
        string name = "Windows.Media.Internal.AudioPolicyConfig";
        IntPtr h;
        Check(WindowsCreateString(name, name.Length, out h));
        try {
            foreach (Type t in new Type[] { typeof(IAudioPolicyNew), typeof(IAudioPolicyOld) }) {
                Guid iid = t.GUID;
                object o;
                if (RoGetActivationFactory(h, ref iid, out o) == 0) { policy = o; return o; }
            }
        } finally { WindowsDeleteString(h); }
        throw new Exception("no-route");
    }

    const string RENDER_PATH = "#{e6327cad-dcec-4949-ae8a-991e976a79d2}";
    const string DEVICE_PATH = "\\\\?\\SWD#MMDEVAPI#";

    /** The device a program was sent to ('' : the default one). */
    static string RouteOf(int pid) {
        object p = Policy();
        IntPtr h;
        int hr = p is IAudioPolicyNew ? ((IAudioPolicyNew)p).GetApp((uint)pid, RENDER, 1, out h) : ((IAudioPolicyOld)p).GetApp((uint)pid, RENDER, 1, out h);
        if (hr != 0 || h == IntPtr.Zero) return "";
        try {
            int n;
            string s = Marshal.PtrToStringUni(WindowsGetStringRawBuffer(h, out n)) ?? "";
            if (s.StartsWith(DEVICE_PATH, StringComparison.OrdinalIgnoreCase)) s = s.Substring(DEVICE_PATH.Length);
            int at = s.LastIndexOf('#');
            return at > 0 ? s.Substring(0, at) : s;
        } finally { WindowsDeleteString(h); }
    }

    /** Programs that play sound and the device each one was sent to: [{app, title, id}]. */
    public static string Routes() {
        StringBuilder b = new StringBuilder("[");
        List<string> seen = new List<string>();
        foreach (Session s in Sessions(true)) {
            string k = s.App.ToLowerInvariant();
            if (seen.Contains(k)) continue;
            seen.Add(k);
            if (b.Length > 1) b.Append(',');
            b.Append("{\"app\":" + Q(s.App) + ",\"title\":" + Q(s.Title) + ",\"id\":" + Q(RouteOf(s.Pid)) + "}");
        }
        return b.Append(']').ToString();
    }

    /** Sends a program's sound to a device, found by id, then by name (both empty: back to the default one). */
    public static string Route(string app, string id, string name) {
        List<Session> hits = FindApp(app);
        Dev to = null;
        if (!string.IsNullOrEmpty(id) || !string.IsNullOrEmpty(name)) {
            List<Dev> list = List(RENDER);
            foreach (Dev d in list) if (to == null && !string.IsNullOrEmpty(id) && d.Id == id) to = d;
            foreach (Dev d in list) if (to == null && !string.IsNullOrEmpty(name) && d.Name.IndexOf(name, StringComparison.OrdinalIgnoreCase) >= 0) to = d;
            if (to == null) throw new Exception("no-device");
        }
        IntPtr h = IntPtr.Zero;
        if (to != null) { string path = DEVICE_PATH + to.Id + RENDER_PATH; Check(WindowsCreateString(path, path.Length, out h)); }
        try {
            object p = Policy();
            List<int> done = new List<int>();
            foreach (Session s in hits) {
                if (done.Contains(s.Pid)) continue;
                done.Add(s.Pid);
                foreach (int role in new int[] { 0, 1 }) { // games and system sounds, music and films
                    Check(p is IAudioPolicyNew ? ((IAudioPolicyNew)p).SetApp((uint)s.Pid, RENDER, role, h) : ((IAudioPolicyOld)p).SetApp((uint)s.Pid, RENDER, role, h));
                }
            }
        } finally { if (h != IntPtr.Zero) WindowsDeleteString(h); }
        return to == null ? "null" : DevJson(to);
    }

    /** Emergency mute: every playback and recording device (or only the microphones). Returns the ones that were on, so only those come back. */
    public static string Panic(bool onlyInputs) {
        StringBuilder b = new StringBuilder("{");
        for (int flow = 0; flow < 2; flow++) {
            b.Append(flow == RENDER ? "\"outputs\":[" : ",\"inputs\":[");
            bool first = true;
            if (!(onlyInputs && flow == RENDER)) foreach (Dev d in List(flow)) {
                try {
                    IAudioEndpointVolume ev = Volume(d.D);
                    bool m;
                    Check(ev.GetMute(out m));
                    if (m) continue;
                    Check(ev.SetMute(true, IntPtr.Zero));
                    if (!first) b.Append(',');
                    first = false;
                    b.Append(Q(d.Id));
                } catch (Exception) { }
            }
            b.Append(']');
        }
        return b.Append('}').ToString();
    }

    /** Turns the sound of these devices back on. */
    public static void Unmute(int flow, string[] ids) {
        foreach (Dev d in List(flow)) {
            if (Array.IndexOf(ids, d.Id) < 0) continue;
            try { Check(Volume(d.D).SetMute(false, IntPtr.Zero)); } catch (Exception) { }
        }
    }
}
'@

# Which program is in front, and which programs use the microphone or the camera. Compiled on first use only.
$watchSource = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

public static class DeckWatch {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int max);
    delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder name, ref uint size);

    public static string Q(string s) {
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s ?? "") {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < ' ') b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    static string PathOf(uint pid) {
        IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION: also works for programs run as administrator
        if (h == IntPtr.Zero) return "";
        try {
            StringBuilder b = new StringBuilder(1024);
            uint n = 1024;
            return QueryFullProcessImageName(h, 0, b, ref n) ? b.ToString() : "";
        } finally { CloseHandle(h); }
    }

    /** The program in front: { exe (no .exe), path, title, steam: the running Steam game's number or 0 }. */
    public static string Front() {
        IntPtr w = GetForegroundWindow();
        string path = "", title = "";
        if (w != IntPtr.Zero) {
            uint pid;
            GetWindowThreadProcessId(w, out pid);
            path = PathOf(pid);
            // Store apps sit inside a frame window that belongs to another process
            if (path.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) {
                uint inner = 0;
                EnumChildWindows(w, delegate (IntPtr c, IntPtr l) {
                    uint p;
                    GetWindowThreadProcessId(c, out p);
                    if (p != pid) { inner = p; return false; }
                    return true;
                }, IntPtr.Zero);
                if (inner != 0) path = PathOf(inner);
            }
            StringBuilder t = new StringBuilder(300);
            GetWindowText(w, t, 300);
            title = t.ToString();
        }
        int steam = 0;
        try {
            object v = Registry.GetValue("HKEY_CURRENT_USER\\Software\\Valve\\Steam", "RunningAppID", 0);
            if (v is int) steam = (int)v;
        } catch (Exception) { }
        string exe = path == "" ? "" : Path.GetFileNameWithoutExtension(path);
        return "{\"exe\":" + Q(exe) + ",\"path\":" + Q(path) + ",\"title\":" + Q(title) + ",\"steam\":" + steam + "}";
    }

    // Windows writes down which program uses the microphone / camera: "LastUsedTimeStop" is 0 while it is being used
    static void Collect(RegistryKey k, bool packaged, List<string> found) {
        if (k == null) return;
        foreach (string name in k.GetSubKeyNames()) {
            if (name == "NonPackaged") continue;
            using (RegistryKey a = k.OpenSubKey(name)) {
                if (a == null) continue;
                object start = a.GetValue("LastUsedTimeStart"), stop = a.GetValue("LastUsedTimeStop");
                if (!(start is long) || !(stop is long) || (long)start == 0 || (long)stop != 0) continue;
                string app = packaged ? name.Split('_')[0] : name.Substring(name.LastIndexOf('#') + 1);
                if (!found.Contains(app)) found.Add(app);
            }
        }
    }

    static string Using(string what) {
        List<string> found = new List<string>();
        string root = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\" + what;
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(root)) Collect(k, true, found);
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(root + "\\NonPackaged")) Collect(k, false, found);
        StringBuilder b = new StringBuilder("[");
        foreach (string f in found) { if (b.Length > 1) b.Append(','); b.Append(Q(f)); }
        return b.Append(']').ToString();
    }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);

    /** Programs with an open window, for picking one: [{ exe, title }]. */
    public static string Windows() {
        List<string> seen = new List<string>();
        StringBuilder b = new StringBuilder("[");
        EnumWindows(delegate (IntPtr w, IntPtr l) {
            if (!IsWindowVisible(w)) return true;
            StringBuilder t = new StringBuilder(300);
            if (GetWindowText(w, t, 300) == 0) return true;
            uint pid;
            GetWindowThreadProcessId(w, out pid);
            string exe = Path.GetFileNameWithoutExtension(PathOf(pid));
            if (exe == "" || seen.Contains(exe.ToLowerInvariant())) return true;
            seen.Add(exe.ToLowerInvariant());
            if (b.Length > 1) b.Append(',');
            b.Append("{\"exe\":" + Q(exe) + ",\"title\":" + Q(t.ToString()) + "}");
            return true;
        }, IntPtr.Zero);
        return b.Append(']').ToString();
    }

    // ---- clipboard (text only) ----
    [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterClipboardFormat(string name);
    [DllImport("user32.dll")] static extern bool IsClipboardFormatAvailable(uint format);
    [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr owner);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll")] static extern bool EmptyClipboard();
    [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint format);
    [DllImport("user32.dll")] static extern IntPtr SetClipboardData(uint format, IntPtr mem);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr mem);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr mem);
    [DllImport("kernel32.dll")] static extern IntPtr GlobalAlloc(uint flags, UIntPtr bytes);
    [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr mem);

    static bool Open() {
        for (int i = 0; i < 8; i++) { if (OpenClipboard(IntPtr.Zero)) return true; System.Threading.Thread.Sleep(15); }
        return false;
    }

    // Password managers mark what they copy as "not for clipboard history"; such text is never read here.
    static bool Private() {
        if (IsClipboardFormatAvailable(RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing"))) return true;
        if (IsClipboardFormatAvailable(RegisterClipboardFormat("Clipboard Viewer Ignore"))) return true;
        uint f = RegisterClipboardFormat("CanIncludeInClipboardHistory");
        if (!IsClipboardFormatAvailable(f)) return false;
        IntPtr h = GetClipboardData(f);
        IntPtr p = h == IntPtr.Zero ? IntPtr.Zero : GlobalLock(h);
        if (p == IntPtr.Zero) return true;
        try { return Marshal.ReadInt32(p) == 0; } finally { GlobalUnlock(h); }
    }

    /** { seq, text }: text only when the clipboard changed since "known", holds text and is not marked private. */
    public static string Clip(uint known) {
        uint seq = GetClipboardSequenceNumber();
        if (seq == known || !IsClipboardFormatAvailable(13)) return "{\"seq\":" + seq + "}";
        string s = "";
        if (!Open()) return "{\"seq\":" + known + "}"; // in use: the next look
        try {
            if (!Private()) {
                IntPtr h = GetClipboardData(13);
                IntPtr p = h == IntPtr.Zero ? IntPtr.Zero : GlobalLock(h);
                if (p != IntPtr.Zero) {
                    try { if ((long)GlobalSize(h).ToUInt64() <= 200000) s = Marshal.PtrToStringUni(p); } finally { GlobalUnlock(h); }
                }
            }
        } finally { CloseClipboard(); }
        return "{\"seq\":" + seq + ",\"text\":" + Q(s) + "}";
    }

    public static string SetClip(string s) {
        if (!Open()) throw new InvalidOperationException("clip-busy");
        try {
            EmptyClipboard();
            byte[] b = Encoding.Unicode.GetBytes(s + "\0");
            IntPtr h = GlobalAlloc(0x0042, new UIntPtr((uint)b.Length));
            IntPtr p = GlobalLock(h);
            Marshal.Copy(b, 0, p, b.Length);
            GlobalUnlock(h);
            SetClipboardData(13, h);
        } finally { CloseClipboard(); }
        return "{\"seq\":" + GetClipboardSequenceNumber() + "}";
    }

    // ---- programs: how much of the processor and the memory they use ----
    static Dictionary<int, double> lastCpu = new Dictionary<int, double>();
    static DateTime lastAt = DateTime.MinValue;

    class Prog { public string Name; public int N; public double Cpu; public long Mem; }

    /** [{ name, n: how many processes, cpu: percent, mem: MB }] grouped by name, only this user's session. */
    public static string Procs() {
        int session = System.Diagnostics.Process.GetCurrentProcess().SessionId;
        DateTime now = DateTime.UtcNow;
        double span = (now - lastAt).TotalMilliseconds * Environment.ProcessorCount;
        Dictionary<int, double> cpu = new Dictionary<int, double>();
        Dictionary<string, Prog> all = new Dictionary<string, Prog>(StringComparer.OrdinalIgnoreCase);
        foreach (System.Diagnostics.Process p in System.Diagnostics.Process.GetProcesses()) {
            using (p) {
                try {
                    if (p.SessionId != session) continue;
                    Prog g;
                    if (!all.TryGetValue(p.ProcessName, out g)) { g = new Prog(); g.Name = p.ProcessName; all[p.ProcessName] = g; }
                    g.N++;
                    g.Mem += p.WorkingSet64;
                    double t = p.TotalProcessorTime.TotalMilliseconds, before;
                    cpu[p.Id] = t;
                    if (lastCpu.TryGetValue(p.Id, out before) && t >= before) g.Cpu += t - before;
                } catch (Exception) { } // ended meanwhile, or runs as administrator
            }
        }
        lastCpu = cpu;
        lastAt = now;
        StringBuilder b = new StringBuilder("[");
        foreach (Prog g in all.Values) {
            if (b.Length > 1) b.Append(',');
            double pct = span > 0 ? Math.Min(100, 100 * g.Cpu / span) : 0;
            b.Append("{\"name\":" + Q(g.Name) + ",\"n\":" + g.N + ",\"cpu\":" + pct.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + ",\"mem\":" + (g.Mem / 1048576) + "}");
        }
        return b.Append(']').ToString();
    }

    /** Ends every process of that name in this session; how many were ended. */
    public static int Kill(string name) {
        int session = System.Diagnostics.Process.GetCurrentProcess().SessionId, n = 0;
        foreach (System.Diagnostics.Process p in System.Diagnostics.Process.GetProcessesByName(name)) {
            using (p) { try { if (p.SessionId == session) { p.Kill(); n++; } } catch (Exception) { } }
        }
        return n;
    }

    // ---- monitor brightness (DDC/CI) ----
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PHYSICAL_MONITOR { public IntPtr Handle; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description; }
    delegate bool MonProc(IntPtr mon, IntPtr hdc, ref RECT r, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonProc cb, IntPtr data);
    [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr mon, out uint n);
    [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr mon, uint n, [Out] PHYSICAL_MONITOR[] list);
    [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PHYSICAL_MONITOR[] list);
    [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint cur, out uint max);
    [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);

    /** set == "": [{ id: "ddc:<n>", name, v: percent }]; otherwise that monitor's brightness is set. */
    public static string Bright(string set, int value) {
        List<IntPtr> mons = new List<IntPtr>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr m, IntPtr h, ref RECT r, IntPtr d) { mons.Add(m); return true; }, IntPtr.Zero);
        StringBuilder b = new StringBuilder("[");
        int no = 0;
        bool done = false;
        foreach (IntPtr m in mons) {
            uint n;
            if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) continue;
            PHYSICAL_MONITOR[] list = new PHYSICAL_MONITOR[n];
            if (!GetPhysicalMonitorsFromHMONITOR(m, n, list)) continue;
            try {
                foreach (PHYSICAL_MONITOR p in list) {
                    string id = "ddc:" + (no++);
                    if (set != "" && set != id) continue;
                    uint min = 0, cur = 0, max = 0;
                    bool ok = false;
                    for (int i = 0; i < 3 && !ok; i++) { ok = GetMonitorBrightness(p.Handle, out min, out cur, out max); if (!ok) System.Threading.Thread.Sleep(40); }
                    if (!ok || max <= min) continue;
                    if (set != "") { done = SetMonitorBrightness(p.Handle, min + (uint)Math.Round((max - min) * value / 100.0)); continue; }
                    if (b.Length > 1) b.Append(',');
                    b.Append("{\"id\":" + Q(id) + ",\"name\":" + Q(p.Description) + ",\"v\":" + (100 * (cur - min) / (max - min)) + "}");
                }
            } finally { DestroyPhysicalMonitors(n, list); }
        }
        if (set != "" && !done) throw new InvalidOperationException("no-bright");
        return b.Append(']').ToString();
    }

    /** { mic: [programs using a microphone now], cam: [programs using a camera now] } */
    public static string InUse() { return "{\"mic\":" + Using("microphone") + ",\"cam\":" + Using("webcam") + "}"; }
}
'@

# Window layouts, display modes, time at the PC, batteries. Compiled on first use only.
$deskSource = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class DeckDesk {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct PLACEMENT { public int length; public int flags; public int showCmd; public POINT min; public POINT max; public RECT normal; }
    [StructLayout(LayoutKind.Sequential)] struct LASTINPUT { public uint cbSize; public uint dwTime; }
    delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr w, uint cmd);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int index);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr w, ref PLACEMENT p);
    [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr w, ref PLACEMENT p);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr w, int cmd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUT info);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w, int attr, out int value, int size);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder name, ref uint size);

    static string Q(string s) {
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s ?? "") {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < ' ') b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    static string PathOf(uint pid) {
        IntPtr h = OpenProcess(0x1000, false, pid);
        if (h == IntPtr.Zero) return "";
        try {
            StringBuilder b = new StringBuilder(1024);
            uint n = 1024;
            return QueryFullProcessImageName(h, 0, b, ref n) ? b.ToString() : "";
        } finally { CloseHandle(h); }
    }

    // a Store app sits inside a frame window that belongs to another process
    static string PathOfWindow(IntPtr w) {
        uint pid;
        GetWindowThreadProcessId(w, out pid);
        string path = PathOf(pid);
        if (!path.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) return path;
        uint inner = 0;
        EnumChildWindows(w, delegate (IntPtr c, IntPtr l) {
            uint p;
            GetWindowThreadProcessId(c, out p);
            if (p != pid) { inner = p; return false; }
            return true;
        }, IntPtr.Zero);
        return inner != 0 ? PathOf(inner) : path;
    }

    static string TextOf(IntPtr w) { StringBuilder b = new StringBuilder(400); GetWindowText(w, b, 400); return b.ToString(); }
    static string ClassOf(IntPtr w) { StringBuilder b = new StringBuilder(260); GetClassName(w, b, 260); return b.ToString(); }

    // ---- window layouts ----

    class Win { public IntPtr H; public string Exe; public string Cls; public string Title; public bool Used; }

    /** The windows a person sees on this desktop: with a title, not a helper window, not on another virtual desktop. */
    static List<Win> List() {
        List<Win> list = new List<Win>();
        EnumWindows(delegate (IntPtr w, IntPtr l) {
            if (!IsWindowVisible(w) || GetWindow(w, 4) != IntPtr.Zero) return true; // GW_OWNER: a dialog follows its program
            int ex = GetWindowLong(w, -20);
            if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true; // a tool window that is not on the taskbar
            int cloaked;
            if (DwmGetWindowAttribute(w, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            string t = TextOf(w);
            if (t == "") return true;
            Win x = new Win();
            x.H = w; x.Title = t; x.Cls = ClassOf(w);
            if (x.Cls == "Progman" || x.Cls == "WorkerW" || x.Cls == "Shell_TrayWnd") return true;
            x.Exe = Path.GetFileNameWithoutExtension(PathOfWindow(w));
            if (x.Exe != "") list.Add(x);
            return true;
        }, IntPtr.Zero);
        return list;
    }

    /** Where every window is: [{ exe, cls, title, show, n: [normal place], r: [place on the screen] }]. only: one program (tests). */
    public static string Save(string only) {
        IntPtr old = SetThreadDpiAwarenessContext((IntPtr)(-4)); // real pixels, whatever the scaling of each monitor
        try {
            StringBuilder b = new StringBuilder("[");
            foreach (Win w in List()) {
                if (only != "" && !string.Equals(only, w.Exe, StringComparison.OrdinalIgnoreCase)) continue;
                PLACEMENT p = new PLACEMENT(); p.length = Marshal.SizeOf(typeof(PLACEMENT));
                RECT r;
                if (!GetWindowPlacement(w.H, ref p) || !GetWindowRect(w.H, out r)) continue;
                if (b.Length > 1) b.Append(',');
                b.Append("{\"exe\":" + Q(w.Exe) + ",\"cls\":" + Q(w.Cls) + ",\"title\":" + Q(w.Title) + ",\"show\":" + p.showCmd +
                    ",\"n\":[" + p.normal.L + "," + p.normal.T + "," + p.normal.R + "," + p.normal.B + "],\"r\":[" + r.L + "," + r.T + "," + r.R + "," + r.B + "]}");
            }
            return b.Append(']').ToString();
        } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }

    /** Puts windows back. pos: nine numbers for each one (show, normal place, place on the screen). Same program and kind of
     *  window; when there are several, the one with the same title first. Returns { moved, missing }. */
    public static string Place(string[] exes, string[] classes, string[] titles, int[] pos) {
        IntPtr old = SetThreadDpiAwarenessContext((IntPtr)(-4));
        try {
            List<Win> now = List();
            Win[] hit = new Win[exes.Length];
            for (int round = 0; round < 2; round++) for (int i = 0; i < exes.Length; i++) {
                if (hit[i] != null) continue;
                foreach (Win w in now) {
                    if (w.Used || w.Cls != classes[i] || !string.Equals(w.Exe, exes[i], StringComparison.OrdinalIgnoreCase)) continue;
                    if (round == 0 && w.Title != titles[i]) continue;
                    w.Used = true; hit[i] = w; break;
                }
            }
            int moved = 0, missing = 0;
            // the one that was in front when it was saved comes last, so it ends up on top
            for (int i = exes.Length - 1; i >= 0; i--) {
                if (hit[i] == null) { missing++; continue; }
                IntPtr h = hit[i].H;
                int k = i * 9, show = pos[k];
                PLACEMENT p = new PLACEMENT(); p.length = Marshal.SizeOf(typeof(PLACEMENT));
                GetWindowPlacement(h, ref p);
                p.normal.L = pos[k + 1]; p.normal.T = pos[k + 2]; p.normal.R = pos[k + 3]; p.normal.B = pos[k + 4];
                p.flags = 0;
                p.showCmd = show == 2 ? 7 : 4; // minimized, or its normal size (without taking the focus)
                bool ok = SetWindowPlacement(h, ref p);
                if (show == 3) { ok = ok && ShowWindowAsync(h, 3); } // full size again, now on the right monitor
                else if (show != 2) ok = SetWindowPos(h, IntPtr.Zero, pos[k + 5], pos[k + 6], pos[k + 7] - pos[k + 5], pos[k + 8] - pos[k + 6], 0x10) && ok; // snapped windows: where it really was
                if (ok) moved++;
            }
            if (moved == 0) throw new Exception("no-layout");
            return "{\"moved\":" + moved + ",\"missing\":" + missing + "}";
        } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }

    // ---- one program on the tablet: finding its window, parking it beside the screen, taps and typing ----

    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT mon; public RECT work; public uint flags; }
    [StructLayout(LayoutKind.Sequential)] struct GUITHREAD { public int cbSize; public int flags; public IntPtr active, focus, capture, menu, move, caret; public RECT rc; }
    delegate bool MonProc(IntPtr mon, IntPtr dc, IntPtr rc, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr mon, ref MONITORINFO mi);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr w, uint flags);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr w);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "PostMessageW")] static extern bool PostMessageW(IntPtr w, uint msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")] static extern bool ScreenToClient(IntPtr w, ref POINT p);
    [DllImport("user32.dll")] static extern IntPtr ChildWindowFromPointEx(IntPtr w, POINT p, uint flags);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w, uint flags);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint tid, ref GUITHREAD g);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, int data, UIntPtr extra);
    [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmRect(IntPtr w, int attr, out RECT r, int size);

    static T Real<T>(Func<T> f) { // in real pixels, whatever the scaling of each monitor
        IntPtr old = SetThreadDpiAwarenessContext((IntPtr)(-4));
        try { return f(); } finally { if (old != IntPtr.Zero) SetThreadDpiAwarenessContext(old); }
    }

    /** A window without its invisible edges: what a picture of it shows. */
    static RECT Seen(IntPtr w) {
        RECT r;
        if (DwmRect(w, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0 || r.R <= r.L) GetWindowRect(w, out r);
        return r;
    }

    static IntPtr Alive(long h) {
        IntPtr w = (IntPtr)h;
        if (h == 0 || !IsWindow(w)) throw new Exception("no-window");
        return w;
    }

    /** The window of a program: the one from last time while it is there, else the one in front that is not minimized. "null": not open. */
    public static string Find(string exe, long known) {
        return Real<string>(delegate {
            Win best = null; bool bestMin = true;
            foreach (Win w in List()) {
                if (!string.Equals(w.Exe, exe, StringComparison.OrdinalIgnoreCase)) continue;
                bool min = IsIconic(w.H);
                if ((long)w.H == known) { best = w; bestMin = min; break; }
                if (best == null || (bestMin && !min)) { best = w; bestMin = min; }
            }
            if (best == null) return "null";
            RECT r = Seen(best.H);
            return "{\"h\":" + (long)best.H + ",\"title\":" + Q(best.Title) + ",\"min\":" + (bestMin ? "true" : "false") + ",\"front\":" + (GetForegroundWindow() == best.H ? "true" : "false") + ",\"w\":" + (r.R - r.L) + ",\"hh\":" + (r.B - r.T) + "}";
        });
    }

    public static void Wake(long h) { IntPtr w = Alive(h); if (IsIconic(w)) ShowWindowAsync(w, 4); }

    /** The corner a window hides behind: the top left one of the leftmost monitor. */
    static POINT Corner() {
        POINT c = new POINT(); bool any = false;
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr m, IntPtr dc, IntPtr rc, IntPtr l) {
            MONITORINFO mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            if (GetMonitorInfo(m, ref mi) && (!any || mi.mon.L < c.X)) { c.X = mi.mon.L; c.Y = mi.mon.T; any = true; }
            return true;
        }, IntPtr.Zero);
        return c;
    }

    /** Parks a window beside the screen, as big as the tablet's (wide x high at 100 %). One pixel of its invisible edge
     *  stays on the screen, above everything: a browser or Discord stops drawing when nothing of it can be seen.
     *  Returns how it was, for Back: { show, n: [normal place], r: [place on the screen], top, at: [x, y] of the parked corner }. */
    public static string Away(long h, int wide, int high) {
        return Real<string>(delegate {
            IntPtr w = Alive(h);
            PLACEMENT p = new PLACEMENT(); p.length = Marshal.SizeOf(typeof(PLACEMENT));
            RECT r;
            if (!GetWindowPlacement(w, ref p) || !GetWindowRect(w, out r)) throw new Exception("no-window");
            bool top = (GetWindowLong(w, -20) & 8) != 0;
            string was = "\"show\":" + p.showCmd + ",\"n\":[" + p.normal.L + "," + p.normal.T + "," + p.normal.R + "," + p.normal.B + "],\"r\":[" + r.L + "," + r.T + "," + r.R + "," + r.B + "],\"top\":" + (top ? "true" : "false");
            if (p.showCmd != 1) { p.flags = 0; p.showCmd = 4; SetWindowPlacement(w, ref p); System.Threading.Thread.Sleep(120); }
            POINT c = Corner();
            double k = GetDpiForWindow(w) / 96.0; if (k < 1) k = 1;
            RECT o, s;
            GetWindowRect(w, out o); s = Seen(w);
            int cx = (int)(wide * k) + (o.R - o.L) - (s.R - s.L), cy = (int)(high * k) + (o.B - o.T) - (s.B - s.T);
            if (!SetWindowPos(w, (IntPtr)(-1), c.X - cx + 1, c.Y - cy + 1, cx, cy, 0x10)) throw new Exception("no-move"); // a program that runs as administrator
            GetWindowRect(w, out o);
            if (o.R != c.X + 1 || o.B != c.Y + 1) SetWindowPos(w, (IntPtr)(-1), c.X + 1 - (o.R - o.L), c.Y + 1 - (o.B - o.T), 0, 0, 0x11); // it has a smallest size of its own
            GetWindowRect(w, out o);
            return "{" + was + ",\"at\":[" + o.R + "," + o.B + "]}";
        });
    }

    /** Brings a parked window back to where it was, under the window in front. One that somebody moved meanwhile only stops being on top. */
    public static bool Back(long h, int show, int[] n, int[] r, bool top, int[] at) {
        return Real<bool>(delegate {
            IntPtr w = (IntPtr)h;
            if (!IsWindow(w)) return false;
            IntPtr front = GetForegroundWindow();
            RECT now;
            GetWindowRect(w, out now);
            if (!top) SetWindowPos(w, (IntPtr)(-2), 0, 0, 0, 0, 0x13);
            if (!IsIconic(w) && (Math.Abs(now.R - at[0]) > 2 || Math.Abs(now.B - at[1]) > 2)) return false;
            PLACEMENT p = new PLACEMENT(); p.length = Marshal.SizeOf(typeof(PLACEMENT));
            GetWindowPlacement(w, ref p);
            p.normal.L = n[0]; p.normal.T = n[1]; p.normal.R = n[2]; p.normal.B = n[3];
            p.flags = 0;
            p.showCmd = show == 2 ? 7 : show == 3 ? 3 : 4;
            SetWindowPlacement(w, ref p);
            if (show != 2 && show != 3) SetWindowPos(w, IntPtr.Zero, r[0], r[1], r[2] - r[0], r[3] - r[1], 0x14);
            if (front != IntPtr.Zero && front != w) {
                if (!top) SetWindowPos(w, front, 0, 0, 0, 0, 0x13);
                if (GetForegroundWindow() == w) Front(front);
            }
            return true;
        });
    }

    static void Front(IntPtr w) {
        if (GetForegroundWindow() == w) return;
        uint pid, me = GetCurrentThreadId(), his = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        bool tied = his != 0 && his != me && AttachThreadInput(me, his, true); // Windows lets only the program in front hand the place on
        SetForegroundWindow(w);
        if (tied) AttachThreadInput(me, his, false);
    }

    /** A game or a film over a whole monitor. */
    static bool Whole(IntPtr w) {
        if (w == IntPtr.Zero) return false;
        string c = ClassOf(w);
        if (c == "Progman" || c == "WorkerW") return false;
        MONITORINFO mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        RECT r;
        return GetWindowRect(w, out r) && GetMonitorInfo(MonitorFromWindow(w, 2), ref mi) && r.L <= mi.mon.L && r.T <= mi.mon.T && r.R >= mi.mon.R && r.B >= mi.mon.B && (GetWindowLong(w, -16) & 0xC00000) != 0xC00000;
    }

    static void GiveBack(IntPtr front, IntPtr w) {
        if (front == w || !Whole(front)) return;
        System.Threading.Thread.Sleep(120);
        if (GetForegroundWindow() != front) Front(front);
    }

    static IntPtr At(int x, int y) { return (IntPtr)(int)(((uint)(ushort)(short)y << 16) | (ushort)(short)x); }

    static void Clicks(string what, int delta) {
        if (what == "wheel") { mouse_event(0x0800, 0, 0, delta, UIntPtr.Zero); return; }
        bool right = what == "rtap";
        mouse_event(right ? 8u : 2u, 0, 0, 0, UIntPtr.Zero);
        System.Threading.Thread.Sleep(30);
        mouse_event(right ? 16u : 4u, 0, 0, 0, UIntPtr.Zero);
    }

    /** A finger on the picture of a window. x, y: where, 0..1 of its width and height; roll: how far a drag went, in heights.
     *  mouse: with the real mouse, which comes back afterwards; else the window gets the click by itself, even beside the screen. */
    public static void Tap(long h, string what, double x, double y, double roll, bool mouse) {
        Real<bool>(delegate {
            IntPtr w = Alive(h);
            if (IsIconic(w)) throw new Exception("minimized");
            RECT s = Seen(w);
            POINT p; p.X = s.L + (int)(x * (s.R - s.L - 1)); p.Y = s.T + (int)(y * (s.B - s.T - 1));
            int delta = (int)Math.Round(roll * (s.B - s.T) * 1.2);
            IntPtr front = GetForegroundWindow();
            if (mouse) {
                Front(w);
                System.Threading.Thread.Sleep(30);
                if (GetAncestor(WindowFromPoint(p), 2) != w) throw new Exception("covered");
                POINT was; GetCursorPos(out was);
                SetCursorPos(p.X, p.Y);
                Clicks(what, delta);
                System.Threading.Thread.Sleep(20);
                SetCursorPos(was.X, was.Y);
            } else {
                IntPtr t = w; // the control under the finger; browsers and the like do that themselves
                string cls = ClassOf(w);
                if (!cls.StartsWith("Chrome_WidgetWin") && !cls.StartsWith("Mozilla")) for (int i = 0; i < 12; i++) {
                    POINT q = p; ScreenToClient(t, ref q);
                    IntPtr c = ChildWindowFromPointEx(t, q, 7);
                    if (c == IntPtr.Zero || c == t) break;
                    t = c;
                }
                POINT k = p; ScreenToClient(t, ref k);
                IntPtr at = At(k.X, k.Y);
                if (what == "wheel") { PostMessageW(t, 0x20A, (IntPtr)(int)((uint)(ushort)(short)Math.Max(-32000, Math.Min(32000, delta)) << 16), At(p.X, p.Y)); return true; }
                bool right = what == "rtap";
                PostMessageW(t, 0x200, IntPtr.Zero, at);
                PostMessageW(t, right ? 0x204u : 0x201u, (IntPtr)(right ? 2 : 1), at);
                System.Threading.Thread.Sleep(40);
                PostMessageW(t, right ? 0x205u : 0x202u, IntPtr.Zero, at);
            }
            if (what != "wheel") GiveBack(front, w);
            return true;
        });
    }

    /** The same on a whole monitor: always the real mouse, which stays there. */
    public static void Point(string what, int x, int y, int delta) {
        Real<bool>(delegate { SetCursorPos(x, y); Clicks(what, delta); return true; });
    }

    /** Types into the field of a window that was tapped last. The letters go to that window only, never to the program in front. */
    public static void Type(long h, string text, bool enter) {
        IntPtr w = Alive(h), front = GetForegroundWindow();
        uint pid, tid = GetWindowThreadProcessId(w, out pid);
        if (front != w) { Front(w); System.Threading.Thread.Sleep(120); } // a browser takes letters only while it is in front
        GUITHREAD g = new GUITHREAD(); g.cbSize = Marshal.SizeOf(typeof(GUITHREAD));
        IntPtr t = GetGUIThreadInfo(tid, ref g) && g.focus != IntPtr.Zero ? g.focus : w;
        foreach (char c in text) PostMessageW(t, 0x102, (IntPtr)(c == '\n' || c == '\r' || c == '\t' ? ' ' : c), (IntPtr)1);
        if (enter) {
            System.Threading.Thread.Sleep(30);
            PostMessageW(t, 0x100, (IntPtr)13, (IntPtr)0x001C0001);
            PostMessageW(t, 0x101, (IntPtr)13, (IntPtr)unchecked((int)0xC01C0001));
        }
        GiveBack(front, w);
    }

    // ---- display modes ----

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DISPLAY_DEVICE {
        public int cb;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
        public int StateFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra;
        public int dmFields, dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
        public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels;
        public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
        public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
    }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string dev, uint n, ref DISPLAY_DEVICE d, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettingsEx(string dev, int mode, ref DEVMODE m, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string dev, ref DEVMODE m, IntPtr w, uint flags, IntPtr p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettingsEx(string dev, IntPtr m, IntPtr w, uint flags, IntPtr p);
    [DllImport("user32.dll")] static extern int SetDisplayConfig(uint n1, IntPtr p, uint n2, IntPtr m, uint flags);

    static DEVMODE Mode(string dev) {
        DEVMODE m = new DEVMODE();
        m.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        if (!EnumDisplaySettingsEx(dev, -1, ref m, 0)) throw new Exception("no-display");
        return m;
    }

    /** The monitors in use: [{ dev, name, w, h, hz, x, y, turn }]. */
    public static string Displays() {
        StringBuilder b = new StringBuilder("[");
        for (uint i = 0; ; i++) {
            DISPLAY_DEVICE d = new DISPLAY_DEVICE(); d.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
            if (!EnumDisplayDevices(null, i, ref d, 0)) break;
            if ((d.StateFlags & 1) == 0) continue;
            DEVMODE m;
            try { m = Mode(d.DeviceName); } catch (Exception) { continue; }
            DISPLAY_DEVICE mon = new DISPLAY_DEVICE(); mon.cb = d.cb;
            string name = EnumDisplayDevices(d.DeviceName, 0, ref mon, 0) ? mon.DeviceString : "";
            if (b.Length > 1) b.Append(',');
            b.Append("{\"dev\":" + Q(d.DeviceName) + ",\"name\":" + Q(name) + ",\"w\":" + m.dmPelsWidth + ",\"h\":" + m.dmPelsHeight + ",\"hz\":" + m.dmDisplayFrequency +
                ",\"x\":" + m.dmPositionX + ",\"y\":" + m.dmPositionY + ",\"turn\":" + m.dmDisplayOrientation + "}");
        }
        return b.Append(']').ToString();
    }

    /** Sets saved modes. v: six numbers for each monitor (w, h, hz, x, y, turn). Every mode is tried out first: either all of
     *  them fit or nothing changes. Returns how many monitors changed. */
    public static int SetDisplays(string[] devs, int[] v) {
        DEVMODE[] want = new DEVMODE[devs.Length];
        bool[] other = new bool[devs.Length];
        int n = 0;
        for (int i = 0; i < devs.Length; i++) {
            DEVMODE m = Mode(devs[i]);
            int k = i * 6;
            other[i] = m.dmPelsWidth != v[k] || m.dmPelsHeight != v[k + 1] || m.dmDisplayFrequency != v[k + 2] || m.dmPositionX != v[k + 3] || m.dmPositionY != v[k + 4] || m.dmDisplayOrientation != v[k + 5];
            m.dmPelsWidth = v[k]; m.dmPelsHeight = v[k + 1]; m.dmDisplayFrequency = v[k + 2]; m.dmPositionX = v[k + 3]; m.dmPositionY = v[k + 4]; m.dmDisplayOrientation = v[k + 5];
            m.dmFields = 0x20 | 0x80 | 0x80000 | 0x100000 | 0x400000; // position, turn, width, height, frequency
            want[i] = m;
            if (!other[i]) continue;
            n++;
            if (ChangeDisplaySettingsEx(devs[i], ref m, IntPtr.Zero, 2, IntPtr.Zero) != 0) throw new Exception("no-display"); // CDS_TEST
        }
        if (n == 0) return 0;
        for (int i = 0; i < devs.Length; i++) if (other[i]) ChangeDisplaySettingsEx(devs[i], ref want[i], IntPtr.Zero, 0x10000001, IntPtr.Zero);
        if (ChangeDisplaySettingsEx(null, IntPtr.Zero, IntPtr.Zero, 0, IntPtr.Zero) != 0) throw new Exception("no-display");
        return n;
    }

    /** Like Win+P: which monitors show the picture. test: only asks whether it would work. */
    public static void Project(string to, bool test) {
        uint t = to == "internal" ? 1u : to == "clone" ? 2u : to == "extend" ? 4u : 8u;
        if (SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, t | (test ? 0x40u : 0x80u)) != 0) throw new Exception("no-display");
    }

    // ---- time at the PC ----

    static Dictionary<string, string> names = new Dictionary<string, string>();

    /** The program in front and how long nobody touched mouse or keyboard: { exe, name, idle (seconds) }. */
    public static string Use() {
        IntPtr w = GetForegroundWindow();
        string path = w == IntPtr.Zero ? "" : PathOfWindow(w), name;
        if (!names.TryGetValue(path, out name)) {
            name = "";
            try { if (path != "") name = FileVersionInfo.GetVersionInfo(path).FileDescription ?? ""; } catch (Exception) { }
            if (names.Count > 300) names.Clear();
            names[path] = name;
        }
        LASTINPUT li = new LASTINPUT(); li.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUT));
        uint idle = GetLastInputInfo(ref li) ? unchecked((uint)Environment.TickCount - li.dwTime) / 1000 : 0;
        return "{\"exe\":" + Q(path == "" ? "" : Path.GetFileNameWithoutExtension(path)) + ",\"name\":" + Q(name.Trim()) + ",\"idle\":" + idle + "}";
    }

    // ---- batteries ----

    [StructLayout(LayoutKind.Sequential)] struct PROPKEY { public Guid fmtid; public uint pid; }
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_List_Size(out uint len, string filter, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_List(string filter, char[] buf, uint len, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNode(out uint inst, string id, uint flags);
    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode, EntryPoint = "CM_Get_DevNode_PropertyW")] static extern int CM_Get_DevNode_Property(uint inst, ref PROPKEY key, out uint type, byte[] buf, ref uint size, uint flags);
    [StructLayout(LayoutKind.Sequential)] struct POWER { public byte AC, Flag, Percent, Saver; public int Left, Full; }
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out POWER p);
    [DllImport("xinput1_4.dll")] static extern int XInputGetBatteryInformation(int user, byte type, out short info);

    static byte[] Prop(uint inst, string fmtid, uint pid) {
        PROPKEY k = new PROPKEY(); k.fmtid = new Guid(fmtid); k.pid = pid;
        uint type, size = 512;
        byte[] buf = new byte[512];
        if (CM_Get_DevNode_Property(inst, ref k, out type, buf, ref size, 0) != 0) return null;
        byte[] r = new byte[size];
        Array.Copy(buf, r, size);
        return r;
    }

    static string Address(string id) {
        System.Text.RegularExpressions.Match m = System.Text.RegularExpressions.Regex.Match(id, "(?:DEV_|&)([0-9A-F]{12})(?:_|\\\\|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        return m.Success ? m.Groups[1].Value.ToUpperInvariant() : "";
    }

    /** What Windows knows about batteries: [{ name, v: 0-100, on: charging, kind }]. */
    public static string Batteries() {
        StringBuilder b = new StringBuilder("[");
        POWER p;
        if (GetSystemPowerStatus(out p) && (p.Flag & 128) == 0 && p.Percent <= 100)
            b.Append("{\"name\":\"\",\"kind\":\"pc\",\"v\":" + p.Percent + ",\"on\":" + (p.AC == 1 ? "true" : "false") + "}");
        Dictionary<string, string> name = new Dictionary<string, string>();
        Dictionary<string, int> level = new Dictionary<string, int>();
        List<string> away = new List<string>();
        foreach (string kind in new string[] { "BTHENUM", "BTHLE", "BTHLEDEVICE" }) {
            uint len;
            if (CM_Get_Device_ID_List_Size(out len, kind, 0x101) != 0 || len < 2) continue; // of this kind, present
            char[] buf = new char[len];
            if (CM_Get_Device_ID_List(kind, buf, len, 0x101) != 0) continue;
            foreach (string id in new string(buf).Split('\0')) {
                string a = id == "" ? "" : Address(id);
                uint inst;
                if (a == "" || CM_Locate_DevNode(out inst, id, 0) != 0) continue;
                byte[] v = Prop(inst, "104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2);
                if (v != null && v.Length == 1 && v[0] <= 100) level[a] = v[0];
                if (id.IndexOf("\\DEV_", StringComparison.OrdinalIgnoreCase) < 0) continue;
                byte[] n = Prop(inst, "a45c254e-df1c-4efd-8020-67d146a850e0", 14);
                if (n != null) name[a] = Encoding.Unicode.GetString(n).TrimEnd('\0');
                byte[] c = Prop(inst, "83DA6326-97A6-4088-9453-A1923F573B29", 15); // connected right now
                if (c != null && c.Length == 1 && c[0] == 0) away.Add(a);
            }
        }
        foreach (KeyValuePair<string, int> x in level) {
            string n;
            if (away.Contains(x.Key)) continue;
            if (b.Length > 1) b.Append(',');
            b.Append("{\"name\":" + Q(name.TryGetValue(x.Key, out n) ? n : "Bluetooth") + ",\"kind\":\"bt\",\"v\":" + x.Value + ",\"on\":false}");
        }
        try {
            for (int i = 0; i < 4; i++) {
                short info; // low byte: kind of battery, high byte: empty, low, medium, full
                if (XInputGetBatteryInformation(i, 0, out info) != 0) continue;
                int t = info & 255, l = (info >> 8) & 255;
                if (t != 2 && t != 3) continue;
                if (b.Length > 1) b.Append(',');
                b.Append("{\"name\":\"\",\"kind\":\"pad\",\"n\":" + (i + 1) + ",\"v\":" + new int[] { 5, 30, 65, 100 }[Math.Min(3, l)] + ",\"on\":false,\"about\":true}");
            }
        } catch (DllNotFoundException) { }
        return b.Append(']').ToString();
    }
}
'@

# "Now playing": what Windows shows in its media flyout (Spotify, browsers, players). Loaded on first use.
$script:mediaManager = $null
function Wait-WinRt($op, [Type]$type) {
    $task = $script:asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if (-not $task.Wait(3000)) { throw 'timeout' }
    $task.Result
}
function Open-Media {
    if (-not $script:mediaManager) {
        Add-Type -AssemblyName System.Runtime.WindowsRuntime
        $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
        $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
        $script:asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
        } | Select-Object -First 1
        # PowerShell cannot pick this overload for a WinRT stream by itself; reflection can
        $script:asStream = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))
        $script:mediaManager = Wait-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    }
}
# The chosen player ($want: its app id); otherwise the one Windows shows, or one that really plays while that one is paused.
function Get-MediaSession([string]$want) {
    Open-Media
    $all = @($script:mediaManager.GetSessions())
    if ($want) {
        foreach ($x in $all) { if ($x.SourceAppUserModelId -eq $want) { return $x } }
    }
    $s = $script:mediaManager.GetCurrentSession()
    if ($s -and [string]$s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { return $s }
    foreach ($x in $all) { if ([string]$x.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { return $x } }
    if ($s) { return $s }
    if ($all.Count) { return $all[0] }
}
function Get-NowPlaying([string]$known, [string]$want) {
    $s = Get-MediaSession $want
    if (-not $s) { return '{"none":true}' }
    $p = Wait-WinRt ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info = $s.GetPlaybackInfo()
    $tl = $s.GetTimelineProperties()
    $playing = [string]$info.PlaybackStatus -eq 'Playing'
    $pos = $tl.Position.TotalSeconds
    if ($playing -and $tl.LastUpdatedTime.Year -gt 2000) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
    $r = [ordered]@{
        app = [string]$s.SourceAppUserModelId
        title = [string]$p.Title
        artist = [string]$p.Artist
        album = [string]$p.AlbumTitle
        playing = $playing
        pos = [Math]::Round($pos, 1)
        dur = [Math]::Round($tl.EndTime.TotalSeconds, 1)
        seek = [bool]$info.Controls.IsPlaybackPositionEnabled
        shuffle = $info.IsShuffleActive
        repeat = [string]$info.AutoRepeatMode
        sources = @($script:mediaManager.GetSessions() | ForEach-Object { [string]$_.SourceAppUserModelId } | Select-Object -Unique)
    }
    $r.key = "$($r.app)|$($r.title)|$($r.artist)"
    if ($r.key -ne $known -and $p.Thumbnail) {
        try {
            $stream = Wait-WinRt ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
            $ns = $script:asStream.Invoke($null, @($stream))
            $ms = New-Object System.IO.MemoryStream
            $ns.CopyTo($ms)
            $ns.Dispose()
            if ($ms.Length -gt 0 -and $ms.Length -lt 4MB) { $r.cover = [Convert]::ToBase64String($ms.ToArray()) }
        } catch { }
    }
    ConvertTo-Json -InputObject $r -Compress
}

# Play / pause, next, previous, a position in the song, shuffle, repeat: for the chosen player only.
function Set-Media([string]$what, [string]$want, [double]$value) {
    $s = Get-MediaSession $want
    if (-not $s) { throw 'no-media' }
    $op = switch ($what) {
        'toggle' { $s.TryTogglePlayPauseAsync() }
        'next' { $s.TrySkipNextAsync() }
        'prev' { $s.TrySkipPreviousAsync() }
        'pause' { $s.TryPauseAsync() }
        'seek' { $s.TryChangePlaybackPositionAsync([long]($value * 10000000)) }
        'shuffle' { $s.TryChangeShuffleActiveAsync(-not [bool]$s.GetPlaybackInfo().IsShuffleActive) }
        'repeat' {
            $now = [string]$s.GetPlaybackInfo().AutoRepeatMode
            $next = if ($now -eq 'None' -or -not $now) { 'List' } elseif ($now -eq 'List') { 'Track' } else { 'None' }
            $s.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]$next)
        }
        default { throw "unknown media command: $what" }
    }
    if (-not (Wait-WinRt $op ([bool]))) { throw 'media-refused' }
}

# A laptop's own screen answers through WMI, monitors on a cable through DDC/CI.
function Set-Bright([string]$what, [string]$id, [int]$value) {
    if ($what -eq 'set' -and $id -eq 'wmi') {
        $m = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
        $null = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]0; Brightness = [byte]$value }
        return ''
    }
    if ($what -eq 'set') { $null = [DeckWatch]::Bright($id, $value); return '' }
    $list = [DeckWatch]::Bright('', 0)
    try {
        $w = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1
        if ($w) {
            $one = '{"id":"wmi","name":"","v":' + [int]$w.CurrentBrightness + '}'
            $list = if ($list -eq '[]') { "[$one]" } else { "[$one," + $list.Substring(1) }
        }
    } catch { }
    if ($list -eq '[]') { throw 'no-bright' }
    return $list
}

# A photo made small enough for the tablet and turned the right way up (EXIF), saved as JPEG.
function Save-Photo([string]$from, [string]$to, [int]$max) {
    Add-Type -AssemblyName System.Drawing
    $img = [System.Drawing.Image]::FromFile($from)
    try {
        if ($img.PropertyIdList -contains 274) {
            $turn = switch ([int]$img.GetPropertyItem(274).Value[0]) { 3 { 'Rotate180FlipNone' } 6 { 'Rotate90FlipNone' } 8 { 'Rotate270FlipNone' } default { '' } }
            if ($turn) { $img.RotateFlip([System.Drawing.RotateFlipType]$turn) }
        }
        $k = [Math]::Min(1, $max / [Math]::Max($img.Width, $img.Height))
        $bmp = New-Object System.Drawing.Bitmap ([Math]::Max(1, [int]($img.Width * $k))), ([Math]::Max(1, [int]($img.Height * $k)))
        try {
            $g = [System.Drawing.Graphics]::FromImage($bmp)
            $g.InterpolationMode = 'HighQualityBicubic'
            $g.DrawImage($img, 0, 0, $bmp.Width, $bmp.Height)
            $g.Dispose()
            $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
            $q = New-Object System.Drawing.Imaging.EncoderParameters 1
            $q.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]82)
            $bmp.Save($to, $enc, $q)
        } finally { $bmp.Dispose() }
    } finally { $img.Dispose() }
}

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
        $out = ''
        switch ([string]$m.cmd) {
            'keys' { [DeckInput]::Combo([uint16[]]$m.vks, [int]$m.hold, [bool]$m.scan) }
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
            'audio' {
                if (-not ('DeckAudio' -as [type])) { Add-Type -TypeDefinition $audioSource }
                $flow = if ($m.flow -eq 'input') { 1 } else { 0 }
                switch ([string]$m.op) {
                    'devices' { $out = [DeckAudio]::Devices($flow) }
                    'default' { $out = [DeckAudio]::SetDefault($flow, [string]$m.id, [string]$m.name) }
                    'mic' { $out = if ([DeckAudio]::SetMic([int]$m.state)) { 'true' } else { 'false' } }
                    'state' { $out = [DeckAudio]::State() }
                    'apps' { $out = [DeckAudio]::Apps() }
                    'appvol' { $out = [DeckAudio]::AppVolume([string]$m.app, [int]$m.step, [int]$m.mute) }
                    'appset' { $out = [DeckAudio]::AppSet([string]$m.app, [int]$m.level, [int]$m.mute) }
                    'endpoint' { $out = [DeckAudio]::EndpointSet($flow, [string]$m.id, [int]$m.level, [int]$m.mute) }
                    'snapshot' { $out = [DeckAudio]::Snapshot() }
                    'meter' { $out = [string][DeckAudio]::MicPeak() }
                    'talk' { $out = [string][DeckAudio]::Talk() }
                    'levels' { $out = [DeckAudio]::Levels() }
                    'balance' { $out = [DeckAudio]::Balance([string]$m.id, ($null -ne $m.value), [int]$m.value) }
                    'routes' { $out = [DeckAudio]::Routes() }
                    'route' { $out = [DeckAudio]::Route([string]$m.app, [string]$m.id, [string]$m.name) }
                    'panic' { $out = [DeckAudio]::Panic([bool]$m.inputs) }
                    'unmute' {
                        [DeckAudio]::Unmute(0, [string[]]@($m.outputs | Where-Object { $_ }))
                        [DeckAudio]::Unmute(1, [string[]]@($m.inputs | Where-Object { $_ }))
                    }
                    default { throw "unknown audio command: $($m.op)" }
                }
            }
            'mouse' { [DeckInput]::MouseDo([string]$m.op, [int]$m.x, [int]$m.y) }
            'photo' { Save-Photo ([string]$m.from) ([string]$m.to) ([int]$m.max) }
            'power' { [DeckPower]::Run([string]$m.op) }
            'nowplaying' { $out = Get-NowPlaying ([string]$m.known) ([string]$m.want) }
            'mediactl' { Set-Media ([string]$m.op) ([string]$m.want) ([double]$m.value) }
            'watch' {
                if (-not ('DeckWatch' -as [type])) { Add-Type -TypeDefinition $watchSource }
                $out = switch ([string]$m.op) {
                    'inuse' { [DeckWatch]::InUse() }
                    'windows' { [DeckWatch]::Windows() }
                    'clip' { [DeckWatch]::Clip([uint32]$m.known) }
                    'procs' { [DeckWatch]::Procs() }
                    'kill' { [string][DeckWatch]::Kill([string]$m.name) }
                    default { [DeckWatch]::Front() }
                }
            }
            'setclip' {
                if (-not ('DeckWatch' -as [type])) { Add-Type -TypeDefinition $watchSource }
                $out = [DeckWatch]::SetClip([string]$m.text)
            }
            'desk' {
                if (-not ('DeckDesk' -as [type])) { Add-Type -TypeDefinition $deskSource }
                switch ([string]$m.op) {
                    'use' { $out = [DeckDesk]::Use() }
                    'battery' { $out = [DeckDesk]::Batteries() }
                    'save' { $out = [DeckDesk]::Save([string]$m.only) }
                    'place' {
                        $pos = New-Object System.Collections.Generic.List[int]
                        foreach ($w in $m.list) { $pos.Add([int]$w.show); foreach ($x in $w.n) { $pos.Add([int]$x) }; foreach ($x in $w.r) { $pos.Add([int]$x) } }
                        $out = [DeckDesk]::Place([string[]]@($m.list | ForEach-Object { [string]$_.exe }), [string[]]@($m.list | ForEach-Object { [string]$_.cls }), [string[]]@($m.list | ForEach-Object { [string]$_.title }), $pos.ToArray())
                    }
                    'displays' { $out = [DeckDesk]::Displays() }
                    'setdisplays' {
                        $v = New-Object System.Collections.Generic.List[int]
                        foreach ($d in $m.list) { foreach ($x in @($d.w, $d.h, $d.hz, $d.x, $d.y, $d.turn)) { $v.Add([int]$x) } }
                        $out = [string][DeckDesk]::SetDisplays([string[]]@($m.list | ForEach-Object { [string]$_.dev }), $v.ToArray())
                    }
                    'project' { [DeckDesk]::Project([string]$m.to, [bool]$m.test) }
                    'find' { $out = [DeckDesk]::Find([string]$m.exe, [long]$m.h) }
                    'wake' { [DeckDesk]::Wake([long]$m.h) }
                    'away' { $out = [DeckDesk]::Away([long]$m.h, [int]$m.w, [int]$m.hh) }
                    'back' { [void][DeckDesk]::Back([long]$m.h, [int]$m.show, [int[]]@($m.n), [int[]]@($m.r), [bool]$m.top, [int[]]@($m.at)) }
                    'tap' { [DeckDesk]::Tap([long]$m.h, [string]$m.what, [double]$m.x, [double]$m.y, [double]$m.roll, [bool]$m.mouse) }
                    'point' { [DeckDesk]::Point([string]$m.what, [int]$m.x, [int]$m.y, [int]$m.delta) }
                    'type' { [DeckDesk]::Type([long]$m.h, [string]$m.text, [bool]$m.enter) }
                    default { throw "unknown desk command: $($m.op)" }
                }
            }
            'bright' {
                if (-not ('DeckWatch' -as [type])) { Add-Type -TypeDefinition $watchSource }
                $out = Set-Bright ([string]$m.op) ([string]$m.id) ([int]$m.value)
            }
            'ping' { }
            default { throw "unknown command: $($m.cmd)" }
        }
        Send-Reply $id 'ok' $out
    } catch {
        $e = $_.Exception
        if ($e -is [System.Management.Automation.MethodInvocationException] -and $e.InnerException) { $e = $e.InnerException } # the real reason of a failed .NET call
        Send-Reply $id 'err' $e.Message
    }
}
