// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// RAM Guard: a small background watcher (tools\ram-guard.ps1) that unloads local AI models before Windows runs out
// of memory and freezes. Intern starts it, and the shield button in the top bar turns it on or off ("ramGuard").
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;

static partial class OllamaChat
{
    static string RamGuardScript { get { return Path.Combine(Root, "tools", "ram-guard.ps1"); } }
    static string RamGuardLog { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Intern\RamGuard\ram-guard.log"); } }

    static bool RamGuardOn
    {
        get { object v; return !(LoadAppSettings().TryGetValue("ramGuard", out v) && v is bool && !(bool)v); }   // on unless switched off
    }

    static bool RamGuardRunning()
    {
        try
        {
            using (var q = new ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE Name='powershell.exe'"))
                foreach (ManagementObject p in q.Get())
                    if ((p["CommandLine"] + "").IndexOf("ram-guard.ps1", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        }
        catch { }
        return false;
    }

    static void StartRamGuard()
    {
        if (!File.Exists(RamGuardScript) || RamGuardRunning()) return;
        var psi = new ProcessStartInfo("powershell.exe", "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"" + RamGuardScript + "\" -SettingsFile \"" + SettingsFile + "\"")
        { UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden };
        try { Process.Start(psi); } catch { }
    }

    static string RamGuardLastTrip()
    {
        try
        {
            if (!File.Exists(RamGuardLog)) return null;
            string last = null;
            using (var fs = new FileStream(RamGuardLog, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var sr = new StreamReader(fs))
            { string l; while ((l = sr.ReadLine()) != null) if (l.Contains(" TRIP: ")) last = l; }
            return last;
        }
        catch { return null; }
    }

    // GET /api/ramguard          -> status (and starts the guard if it's switched on but not running)
    // POST /api/ramguard?on=1|0  -> switch it on or off
    static void RamGuardApi(HttpListenerContext ctx)
    {
        var req = ctx.Request;
        if (req.HttpMethod == "POST")
        {
            bool on = req.QueryString["on"] == "1";
            SaveAppSetting("ramGuard", on);
        }
        bool isOn = RamGuardOn;
        if (isOn) StartRamGuard();
        var d = new Dictionary<string, object> {
            { "on", isOn }, { "installed", File.Exists(RamGuardScript) }, { "running", RamGuardRunning() },
            { "lastTrip", RamGuardLastTrip() }, { "log", RamGuardLog } };
        Send(ctx.Response, Json.Serialize(d), "application/json");
    }
}
