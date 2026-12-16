// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// "What's using it?" for the Resources panel: the programs currently taking the most memory, processor,
// graphics memory and graphics card time, named in plain words (the AI model engine, the agent's commands,
// Intern's window…) instead of raw process names. Read-only: nothing here changes or stops a program.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;
using System.Text.RegularExpressions;

static partial class OllamaChat
{
    class ProcInfo { public int Pid, Parent; public string Name = "", Cmd = ""; public long Ram; }

    static void UsageApi(HttpListenerContext ctx)
    {
        string kind = ctx.Request.QueryString["kind"] ?? "ram";
        try { Send(ctx.Response, Json.Serialize(TopUsers(kind)), "application/json"); }
        catch (Exception e) { ctx.Response.StatusCode = 500; Send(ctx.Response, Json.Serialize(new Dictionary<string, object> { { "error", e.Message } }), "application/json"); }
    }

    /* Settings → Simultaneous generations: how many requests Ollama runs at once on one model (each gets an equal
       share of the processor and graphics card). Saved as the OLLAMA_NUM_PARALLEL setting for your Windows account;
       Ollama is restarted so it takes effect. */
    static void ParallelApi(HttpListenerContext ctx)
    {
        var res = ctx.Response; int n;
        if (ctx.Request.HttpMethod != "POST") {
            string cur = Environment.GetEnvironmentVariable("OLLAMA_NUM_PARALLEL", EnvironmentVariableTarget.User) ?? "";
            Send(res, Json.Serialize(new Dictionary<string, object> { { "parallel", cur } }), "application/json"); return;
        }
        if (!int.TryParse(ctx.Request.QueryString["n"], out n) || n < 1 || n > 4) { res.StatusCode = 400; return; }
        Environment.SetEnvironmentVariable("OLLAMA_NUM_PARALLEL", n.ToString(), EnvironmentVariableTarget.User);
        foreach (var name in new[] { "ollama app", "ollama" }) foreach (var p in Process.GetProcessesByName(name)) { try { p.Kill(); p.WaitForExit(4000); } catch { } }
        string app = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Ollama", "ollama app.exe");
        try {
            if (File.Exists(app)) {
                // Started fresh so it reads the new setting (a child process would inherit Intern's old environment).
                var psi = new ProcessStartInfo(app) { UseShellExecute = false };
                psi.EnvironmentVariables["OLLAMA_NUM_PARALLEL"] = n.ToString();
                foreach (var k in new[] { "OLLAMA_FLASH_ATTENTION", "OLLAMA_KV_CACHE_TYPE" }) { string v = Environment.GetEnvironmentVariable(k, EnvironmentVariableTarget.User); if (v != null) psi.EnvironmentVariables[k] = v; }
                Process.Start(psi);
            }
        } catch { }
        res.StatusCode = 204;
    }

    static Dictionary<int, ProcInfo> ProcessTable()
    {
        var t = new Dictionary<int, ProcInfo>();
        using (var s = new ManagementObjectSearcher("SELECT ProcessId, ParentProcessId, Name, WorkingSetSize, CommandLine FROM Win32_Process"))
            foreach (ManagementObject o in s.Get()) {
                var p = new ProcInfo { Pid = Convert.ToInt32(o["ProcessId"]), Parent = Convert.ToInt32(o["ParentProcessId"]), Name = (o["Name"] + ""), Cmd = (o["CommandLine"] + ""), Ram = Convert.ToInt64(o["WorkingSetSize"] ?? 0L) };
                t[p.Pid] = p;
            }
        return t;
    }

    /* A friendly label for a process, what it is for, and whether Intern or its agent started it. */
    static string[] Describe(ProcInfo p, Dictionary<int, ProcInfo> t)
    {
        string n = Path.GetFileNameWithoutExtension(p.Name).ToLowerInvariant(), cmd = p.Cmd ?? "";
        // Who started it: walk up the parent chain (guarding against loops and reused process ids).
        string startedBy = null; var seen = new HashSet<int>(); ProcInfo cur = p;
        while (cur != null && seen.Add(cur.Pid) && t.ContainsKey(cur.Parent)) {
            var par = t[cur.Parent]; string pn = Path.GetFileNameWithoutExtension(par.Name).ToLowerInvariant();
            if (pn == "opencode") { startedBy = "agent"; break; }
            if (pn == "intern") { startedBy = "intern"; break; }
            cur = par;
        }
        if (n == "llama-server" && cmd.Contains("loyal-6gb")) return new[] { "AI model running (Loyal 6GB)", "The model answering your chats and agent tasks", "model" };
        if (n == "llama-server" || n == "ollama_llama_server") return new[] { "AI model running (Ollama)", "The model answering your chats and agent tasks", "model" };
        if (n == "ollama" || n == "ollama app") return new[] { "Ollama", "Manages and loads your AI models", "ollama" };
        if (n == "sd-cli") return new[] { "Image generation", "Drawing a picture with Z-Image Turbo", "image" };
        if (n == "opencode") return new[] { "Agent engine (OpenCode)", "Plans and runs the agent's steps", "agent" };
        if (n == "intern") return new[] { "Intern", "Intern's own server: chats, files, PDFs", "intern" };
        if (n == "lms" || n.StartsWith("lm studio") || n == "lm-studio") return new[] { "LM Studio", "Another way of running models", "lmstudio" };
        if (n == "msedge" && cmd.IndexOf(Path.Combine(Root, "profile"), StringComparison.OrdinalIgnoreCase) >= 0) return new[] { "Intern window", "The window you're looking at (Microsoft Edge)", "intern" };
        if (startedBy == "agent") return new[] { "Agent command: " + ScriptName(n, cmd), "Started by the agent in your workspace folder", "agent" };
        if (startedBy == "intern") return new[] { ScriptName(n, cmd), "Started by Intern", "intern" };
        return new[] { FriendlyName(n), "", "other" };
    }
    static string ScriptName(string n, string cmd)
    {
        // python foo.py / node build.js / powershell -File x.ps1 → show the script, not only the interpreter.
        var m = Regex.Match(cmd, @"[\\/""\s]([\w.-]+\.(py|js|mjs|ts|ps1|bat|cmd|sh))\b", RegexOptions.IgnoreCase);
        return m.Success ? n + " " + m.Groups[1].Value : n;
    }
    static readonly Dictionary<string, string> Friendly = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { "msedge", "Microsoft Edge" }, { "chrome", "Google Chrome" }, { "firefox", "Firefox" }, { "explorer", "File Explorer / Windows desktop" },
        { "dwm", "Windows screen drawing (dwm)" }, { "svchost", "Windows services" }, { "memcompression", "Windows memory compression" },
        { "system", "Windows (system)" }, { "code", "Visual Studio Code" }, { "claude", "Claude" }, { "teams", "Microsoft Teams" }, { "ms-teams", "Microsoft Teams" },
        { "searchhost", "Windows Search" }, { "msmpeng", "Microsoft Defender antivirus" }, { "onedrive", "OneDrive" }, { "spotify", "Spotify" },
        { "discord", "Discord" }, { "slack", "Slack" }, { "outlook", "Outlook" }, { "winword", "Word" }, { "excel", "Excel" }, { "powerpnt", "PowerPoint" },
        { "python", "Python" }, { "node", "Node.js" }, { "powershell", "PowerShell" }, { "pwsh", "PowerShell" }, { "cmd", "Command Prompt" },
        { "nvcontainer", "NVIDIA services" }, { "memory compression", "Windows memory compression" }, { "rustc", "Rust compiler" }, { "msedgewebview2", "Edge WebView (used inside other apps)" }, { "notion", "Notion" }, { "icloudhome", "iCloud" }, { "idle", "Idle" }, { "registry", "Windows registry" }, { "lsass", "Windows sign-in security" }, { "searchindexer", "Windows Search indexing" }, { "wmiprvse", "Windows management (WMI)" }, { "nvidia overlay", "NVIDIA overlay" }, { "audiodg", "Windows audio" }, { "csrss", "Windows (system)" },
    };
    static string FriendlyName(string n) { string f; return Friendly.TryGetValue(n, out f) ? f : n; }

    static Dictionary<string, object> TopUsers(string kind)
    {
        var t = ProcessTable();
        var by = new Dictionary<int, double>();
        string unit = "bytes";
        if (kind == "ram") { foreach (var p in t.Values) by[p.Pid] = p.Ram; }
        else if (kind == "cpu") {
            // Processor share over a short window, from each process's total processor time.
            unit = "percent";
            var a = new Dictionary<int, TimeSpan>(); var sw = Stopwatch.StartNew();
            foreach (var pr in Process.GetProcesses()) { try { a[pr.Id] = pr.TotalProcessorTime; } catch { } pr.Dispose(); }
            System.Threading.Thread.Sleep(700);
            double ms = sw.Elapsed.TotalMilliseconds * Environment.ProcessorCount;
            foreach (var pr in Process.GetProcesses()) { try { TimeSpan t0; if (a.TryGetValue(pr.Id, out t0)) by[pr.Id] = (pr.TotalProcessorTime - t0).TotalMilliseconds / ms * 100; } catch { } pr.Dispose(); }
        }
        else if (kind == "vram") {
            // Windows' per-process graphics memory counters (the same numbers Task Manager shows).
            foreach (var kv in ReadGpuCounter("GPU Process Memory", "Dedicated Usage")) by[kv.Key] = (by.ContainsKey(kv.Key) ? by[kv.Key] : 0) + kv.Value;
        }
        else if (kind == "gpu") {
            unit = "percent";
            // Busy time of each graphics engine per process over a short window; a process's load is its busiest engine.
            var a = ReadGpuEngines(); var sw = Stopwatch.StartNew();
            System.Threading.Thread.Sleep(700);
            var b = ReadGpuEngines(); double ticks = sw.Elapsed.TotalMilliseconds * 10000;
            foreach (var kv in b) {
                double before; if (!a.TryGetValue(kv.Key, out before)) continue;
                int pid = int.Parse(kv.Key.Split('|')[0]); double pct = (kv.Value - before) / ticks * 100;
                if (!by.ContainsKey(pid) || pct > by[pid]) by[pid] = pct;
            }
        }
        else throw new Exception("unknown kind");

        // Group by friendly label (e.g. all Edge helper processes together) and keep the biggest.
        var groups = new Dictionary<string, Dictionary<string, object>>();
        foreach (var kv in by.Where(x => x.Value > 0)) {
            ProcInfo p; if (!t.TryGetValue(kv.Key, out p)) p = new ProcInfo { Pid = kv.Key, Name = "process " + kv.Key };
            var d = Describe(p, t);
            Dictionary<string, object> g;
            if (!groups.TryGetValue(d[0], out g)) groups[d[0]] = g = new Dictionary<string, object> { { "label", d[0] }, { "detail", d[1] }, { "role", d[2] }, { "value", 0.0 }, { "count", 0 } };
            g["value"] = (double)g["value"] + kv.Value; g["count"] = (int)g["count"] + 1;
        }
        var top = groups.Values.OrderByDescending(g => (double)g["value"]).Take(10).ToList();
        foreach (var g in top) g["value"] = Math.Round((double)g["value"], unit == "percent" ? 1 : 0);
        return new Dictionary<string, object> { { "kind", kind }, { "unit", unit }, { "items", top }, { "cores", Environment.ProcessorCount } };
    }

    static Dictionary<int, double> ReadGpuCounter(string category, string counter)
    {
        var r = new Dictionary<int, double>();
        try {
            var data = new PerformanceCounterCategory(category).ReadCategory();
            if (!data.Contains(counter)) return r;
            foreach (InstanceData inst in data[counter].Values) {
                var m = Regex.Match(inst.InstanceName, @"pid_(\d+)"); if (!m.Success) continue;
                int pid = int.Parse(m.Groups[1].Value); r[pid] = (r.ContainsKey(pid) ? r[pid] : 0) + inst.RawValue;
            }
        } catch { }
        return r;
    }
    static Dictionary<string, double> ReadGpuEngines()
    {
        var r = new Dictionary<string, double>();
        try {
            var data = new PerformanceCounterCategory("GPU Engine").ReadCategory();
            if (!data.Contains("Running Time")) return r;
            foreach (InstanceData inst in data["Running Time"].Values) {
                var m = Regex.Match(inst.InstanceName, @"pid_(\d+).*engtype_(.+)$"); if (!m.Success) continue;
                string key = m.Groups[1].Value + "|" + m.Groups[2].Value;
                r[key] = (r.ContainsKey(key) ? r[key] : 0) + inst.RawValue;
            }
        } catch { }
        return r;
    }
}
