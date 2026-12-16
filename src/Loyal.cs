// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Loyal 6GB: a ternary 27B model that needs its own build of llama.cpp, so neither Ollama nor LM Studio can run it.
// Intern runs that build itself, hidden, on a local port. The page talks to it through /loyal/ (OpenAI format).
// Files live in %USERPROFILE%\loyal-6gb (or the "loyalDir" setting): model\loyal-6gb.gguf and the llama.cpp build.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Threading;

static partial class OllamaChat
{
    const int LoyalPort = 47824;
    const string LoyalId = "loyal-6gb";
    static readonly string LoyalUrl = "http://127.0.0.1:" + LoyalPort;
    static readonly object LoyalLock = new object();
    static Process loyalProc;
    static int loyalCtx;

    static string LoyalDir
    {
        get {
            object v; string d = LoadAppSettings().TryGetValue("loyalDir", out v) ? v + "" : "";
            return d != "" ? d : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "loyal-6gb");
        }
    }
    static string LoyalModel { get { return Path.Combine(LoyalDir, @"model\loyal-6gb.gguf"); } }
    static string LoyalExe { get { return FirstFile(Path.Combine(LoyalDir, @"llama.cpp\build\bin\Release\llama-server.exe"), Path.Combine(LoyalDir, @"llama.cpp\build\bin\llama-server.exe")); } }
    static string FirstFile(params string[] files) { return files.FirstOrDefault(File.Exists); }
    static bool LoyalInstalled { get { return LoyalExe != null && File.Exists(LoyalModel); } }
    static bool LoyalRunning { get { var p = loyalProc; try { return p != null && !p.HasExited; } catch { return false; } } }

    /* Starts the engine with at least this context window and waits until it answers. Returns null, or what went wrong. */
    static string StartLoyal(int ctx)
    {
        lock (LoyalLock) {
            if (LoyalRunning && loyalCtx >= ctx && IsUp(LoyalUrl + "/health")) return null;
            StopLoyal();
            if (!LoyalInstalled) return "Loyal 6GB isn't installed in " + LoyalDir + ".";
            // One slot and a compressed cache keep memory low. After 30 idle minutes the engine drops the model from
            // memory by itself, and loads it again when the next message arrives.
            string args = "-m \"" + LoyalModel + "\" --alias " + LoyalId + " --host 127.0.0.1 --port " + LoyalPort +
                " -c " + ctx + " -np 1 -t " + Math.Max(1, PhysicalCores()) + " -fa on -ctk q8_0 -ctv q8_0 --cache-ram 0 --jinja --reasoning-format deepseek" +
                " --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0 --presence-penalty 1.5 --sleep-idle-seconds 1800 --no-webui";
            string log = Path.Combine(LogDir, "loyal.log");
            try { File.WriteAllText(log, args + Environment.NewLine); } catch { }
            var p = new Process { StartInfo = new ProcessStartInfo(LoyalExe, args) {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = LoyalDir } };
            DataReceivedEventHandler write = (s, e) => { if (e.Data != null) lock (log) { try { File.AppendAllText(log, e.Data + Environment.NewLine); } catch { } } };
            p.OutputDataReceived += write; p.ErrorDataReceived += write;
            try { p.Start(); } catch (Exception e) { return "Loyal's engine couldn't start: " + e.Message; }
            TieToIntern(p);
            p.BeginOutputReadLine(); p.BeginErrorReadLine();
            loyalProc = p; loyalCtx = ctx;
            for (int i = 0; i < 360; i++) {
                if (p.HasExited) { loyalProc = null; return "Loyal's engine stopped while loading. See logs\\loyal.log in the app folder."; }
                if (IsUp(LoyalUrl + "/health")) return null;   // answers 503 until the model is loaded
                Thread.Sleep(500);
            }
            StopLoyal();
            return "Loyal took too long to load. See logs\\loyal.log in the app folder.";
        }
    }

    static void StopLoyal()
    {
        var p = loyalProc; loyalProc = null;
        try { if (p != null && !p.HasExited) { p.Kill(); p.WaitForExit(5000); } } catch { }
    }

    static int PhysicalCores()
    {
        try {
            using (var s = new System.Management.ManagementObjectSearcher("SELECT NumberOfCores FROM Win32_Processor"))
                return s.Get().Cast<System.Management.ManagementObject>().Sum(o => Convert.ToInt32(o["NumberOfCores"]));
        } catch { return Environment.ProcessorCount / 2; }
    }

    // GET /api/loyal                -> { installed, running, context, dir }
    // POST /api/loyal/start?ctx=N   -> loads the model (waits until it's ready)
    // POST /api/loyal/stop          -> frees its memory
    static void LoyalApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/loyal") {
            Send(res, Json.Serialize(new Dictionary<string, object> { { "installed", LoyalInstalled }, { "running", LoyalRunning }, { "context", loyalCtx }, { "dir", LoyalDir } }), "application/json"); return;
        }
        if (path == "/api/loyal/start" && req.HttpMethod == "POST") {
            int n; if (!int.TryParse(req.QueryString["ctx"], out n) || n < 2048 || n > 262144) { res.StatusCode = 400; return; }
            Send(res, Json.Serialize(new Dictionary<string, object> { { "error", StartLoyal(n) } }), "application/json"); return;
        }
        if (path == "/api/loyal/stop" && req.HttpMethod == "POST") { lock (LoyalLock) StopLoyal(); res.StatusCode = 204; return; }
        res.StatusCode = 404;
    }

    static void ProxyLoyal(HttpListenerContext ctx)
    {
        var req = ctx.Request; var res = ctx.Response;
        string origin = req.Headers["Origin"];
        if (req.Headers["X-OllamaChat"] != "1" || (origin != null && origin != Url.TrimEnd('/'))) { res.StatusCode = 403; return; }
        ProxyTo(ctx, LoyalUrl + "/" + req.Url.AbsolutePath.Substring("/loyal/".Length) + req.Url.Query, null);
    }

    // ---------- the engine must never outlive Intern: Windows ends it with us, even if Intern crashes ----------
    static IntPtr loyalJob;
    static void TieToIntern(Process p)
    {
        try {
            if (loyalJob == IntPtr.Zero) {
                loyalJob = CreateJobObject(IntPtr.Zero, null);
                var info = new JobLimits(); info.Basic.LimitFlags = 0x2000;   // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                SetInformationJobObject(loyalJob, 9, ref info, Marshal.SizeOf(typeof(JobLimits)));
            }
            AssignProcessToJobObject(loyalJob, p.Handle);
        } catch (Exception e) { Log("loyal job object: " + e.Message); }
    }
    [StructLayout(LayoutKind.Sequential)] struct JobBasic
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] struct JobLimits
    {
        public JobBasic Basic; public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref JobLimits info, int size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
}
