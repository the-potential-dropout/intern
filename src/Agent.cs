// Agent backend: runs OpenCode headless, wired to local models from Ollama and LM Studio.
// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

static partial class OllamaChat
{
    const int OcPort = 47822;
    // AgentContext (the agent models' memory window) is a setting: see Router.cs
    const string Ollama = "http://127.0.0.1:11434";
    const string LmStudio = "http://127.0.0.1:1234";

    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
    static readonly object AgentLock = new object();
    static Process ocProc;
    static string ocPassword;
    static volatile string agentStatus = "starting";   // starting | ready | error
    static volatile string agentDetail = "Starting the agent engine…";
    static List<Dictionary<string, object>> agentModels = new List<Dictionary<string, object>>();
    static List<string> agentNotes = new List<string>();
    static string ocExe;

    static string LogDir { get { var d = Path.Combine(Root, "logs"); Directory.CreateDirectory(d); return d; } }
    static void Log(string msg) { try { File.AppendAllText(Path.Combine(LogDir, "agent.log"), DateTime.Now.ToString("s") + "  " + msg + Environment.NewLine); } catch { } }

    // ---------- HTTP helpers ----------
    static string HttpText(string method, string url, string body = null, int timeoutMs = 10000, string auth = null)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.Method = method; req.Proxy = null; req.Timeout = timeoutMs; req.ReadWriteTimeout = timeoutMs;
        if (auth != null) req.Headers["Authorization"] = auth;
        if (body != null) {
            byte[] b = Encoding.UTF8.GetBytes(body);
            req.ContentType = "application/json"; req.ContentLength = b.Length;
            using (var s = req.GetRequestStream()) s.Write(b, 0, b.Length);
        }
        using (var res = (HttpWebResponse)req.GetResponse())
        using (var r = new StreamReader(res.GetResponseStream(), Encoding.UTF8)) return r.ReadToEnd();
    }
    static Dictionary<string, object> HttpJson(string method, string url, object body = null, int timeoutMs = 10000, string auth = null)
    {
        return Json.Deserialize<Dictionary<string, object>>(HttpText(method, url, body == null ? null : Json.Serialize(body), timeoutMs, auth));
    }
    static string OcAuth { get { return "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("opencode:" + ocPassword)); } }
    static IEnumerable<Dictionary<string, object>> Items(object list)
    {
        var a = list as ArrayList; if (a == null) yield break;
        foreach (var o in a) { var d = o as Dictionary<string, object>; if (d != null) yield return d; }
    }
    static string Str(Dictionary<string, object> d, string k) { object v; return d != null && d.TryGetValue(k, out v) && v != null ? v.ToString() : null; }

    // ---------- startup ----------
    static void StartAgentBackendAsync()
    {
        ServicePointManager.DefaultConnectionLimit = 256;   // event streams hold connections open
        new Thread(() => { try { StartAgentBackend(); } catch (Exception e) { agentStatus = "error"; agentDetail = e.Message; Log("start failed: " + e); } }) { IsBackground = true }.Start();
    }

    static void StartAgentBackend()
    {
        lock (AgentLock) {
            agentStatus = "starting"; agentDetail = "Looking for OpenCode…";
            ocExe = FindOpenCode();
            if (ocExe == null) { agentStatus = "error"; agentDetail = "OpenCode isn't installed. Install it with: winget install Anomaly.OpenCode"; return; }

            agentDetail = "Waiting for Ollama…";
            for (int i = 0; i < 60 && !IsUp(Ollama + "/api/version"); i++) Thread.Sleep(1000);

            agentDetail = "Finding your models…";
            var notes = new List<string>();
            var models = new List<Dictionary<string, object>>();
            var providers = new Dictionary<string, object>();

            // Ollama: every tool-capable model gets a lightweight "-agent" copy with a bigger memory window.
            var ollamaModels = new Dictionary<string, object>();
            try {
                var tags = HttpJson("GET", Ollama + "/api/tags");
                var tagList = Items(tags["models"]).ToList();
                var names = tagList.Select(m => Str(m, "name")).Where(n => n != null).ToList();
                int ctxWanted = AgentContext;
                // Above 128K the vision part and work buffers no longer fit on small graphics cards and loading fails with
                // "CUDA out of memory" (measured on a 4 GB card with the q8_0 KV cache). Run those huge-context copies on the
                // processor only: they load reliably and lose little speed, since big models already sit mostly in RAM.
                bool cpuOnly = ctxWanted > 131072;
                foreach (var name in names.Where(n => !IsAgentVariant(n))) {
                    var caps = new List<string>(); Dictionary<string, object> show = null;
                    try { show = HttpJson("POST", Ollama + "/api/show", new Dictionary<string, object> { { "model", name } }, 30000); caps = ((show.ContainsKey("capabilities") ? show["capabilities"] : null) as ArrayList ?? new ArrayList()).Cast<object>().Select(x => x.ToString()).ToList(); } catch { }
                    // Embedding and voice models aren't chat brains, even if they list tool support.
                    if (caps.Contains("embedding") || caps.Contains("speech") || !caps.Contains("completion") || name.Contains("embed")) continue;
                    if (!caps.Contains("tools")) { notes.Add(name + " (Ollama) can't use tools, so it's chat-only."); continue; }
                    string variant = AgentVariantName(name);
                    // Recreate the agent copy if the chosen context window changed.
                    if (names.Contains(variant)) {
                        try {
                            var vs = HttpJson("POST", Ollama + "/api/show", new Dictionary<string, object> { { "model", variant } }, 30000);
                            var m = System.Text.RegularExpressions.Regex.Match(Str(vs, "parameters") ?? "", @"num_ctx\s+(\d+)");
                            bool onCpu = System.Text.RegularExpressions.Regex.IsMatch(Str(vs, "parameters") ?? "", @"num_gpu\s+0");
                            if (!m.Success || int.Parse(m.Groups[1].Value) != ctxWanted || onCpu != cpuOnly) { names.Remove(variant); Log("resizing " + variant + " to " + ctxWanted); }
                        } catch { }
                    }
                    var tag = tagList.FirstOrDefault(t => Str(t, "name") == name);
                    double size = 0; double.TryParse(Str(tag, "size"), out size);
                    double pars = 0; var det = tag != null && tag.ContainsKey("details") ? tag["details"] as Dictionary<string, object> : null;
                    var pm = System.Text.RegularExpressions.Regex.Match(Str(det, "parameter_size") ?? "", @"([\d.]+)\s*([BM])", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    if (pm.Success) { pars = double.Parse(pm.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture); if (pm.Groups[2].Value.ToUpperInvariant() == "M") pars /= 1000; }
                    if (!names.Contains(variant)) {
                        agentDetail = "Preparing " + name + " for agent work…";
                        HttpText("POST", Ollama + "/api/create", Json.Serialize(new Dictionary<string, object> {
                            { "model", variant }, { "from", name }, { "stream", false },
                            { "parameters", cpuOnly ? new Dictionary<string, object> { { "num_ctx", ctxWanted }, { "num_gpu", 0 } } : new Dictionary<string, object> { { "num_ctx", ctxWanted } } } }), 120000);
                        Log("created " + variant);
                    }
                    bool vision = caps.Contains("vision"), thinking = caps.Contains("thinking");
                    var input = new List<string> { "text" }; if (vision) input.Add("image");
                    ollamaModels[variant] = new Dictionary<string, object> {
                        { "name", name }, { "type", "chat" },
                        { "capabilities", new Dictionary<string, object> { { "tools", true }, { "input", input }, { "output", new[] { "text" } } } },
                        { "limit", new Dictionary<string, object> { { "context", ctxWanted }, { "output", 8192 } } } };
                    models.Add(new Dictionary<string, object> { { "providerID", "ollama" }, { "id", variant }, { "name", name }, { "source", "Ollama" }, { "vision", vision }, { "thinking", thinking }, { "size", size }, { "params", pars } });
                }
            } catch (Exception e) { notes.Add("Couldn't read Ollama models: " + e.Message); }
            if (ollamaModels.Count > 0)
                providers["ollama"] = new Dictionary<string, object> {
                    { "name", "Ollama" }, { "package", "@ai-sdk/openai-compatible" },
                    { "settings", new Dictionary<string, object> { { "baseURL", Ollama + "/v1" }, { "apiKey", "ollama" }, { "timeout", false }, { "chunkTimeout", 600000 } } },
                    { "compatibility", new Dictionary<string, object> { { "reasoningField", "reasoning" } } },
                    { "models", ollamaModels } };

            // LM Studio: start its local server if it's installed, then use its chat models.
            var lmModels = new Dictionary<string, object>();
            string lms = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), @".lmstudio\bin\lms.exe");
            if (File.Exists(lms)) {
                try {
                    if (!IsUp(LmStudio + "/v1/models")) {
                        agentDetail = "Starting LM Studio's server…";
                        RunHidden(lms, "server start", 30000);
                        for (int i = 0; i < 15 && !IsUp(LmStudio + "/v1/models"); i++) Thread.Sleep(1000);
                    }
                    var list = HttpJson("GET", LmStudio + "/api/v0/models");
                    foreach (var m in Items(list["data"])) {
                        string type = Str(m, "type"), id = Str(m, "id");
                        if (id == null || (type != "llm" && type != "vlm")) continue;
                        bool vision = type == "vlm";
                        int ctx = AgentContext; int mc; if (int.TryParse(Str(m, "max_context_length"), out mc) && mc > 0) ctx = Math.Min(mc, AgentContext);
                        var input = new List<string> { "text" }; if (vision) input.Add("image");
                        lmModels[id] = new Dictionary<string, object> {
                            { "name", id }, { "type", "chat" },
                            { "capabilities", new Dictionary<string, object> { { "tools", true }, { "input", input }, { "output", new[] { "text" } } } },
                            { "limit", new Dictionary<string, object> { { "context", ctx }, { "output", 8192 } } } };
                        models.Add(new Dictionary<string, object> { { "providerID", "lmstudio" }, { "id", id }, { "name", id }, { "source", "LM Studio" }, { "vision", vision }, { "thinking", false } });
                    }
                } catch (Exception e) { notes.Add("LM Studio isn't available right now (" + e.Message + ")."); }
            }
            if (lmModels.Count > 0)
                providers["lmstudio"] = new Dictionary<string, object> {
                    { "name", "LM Studio" }, { "package", "@ai-sdk/openai-compatible" },
                    { "settings", new Dictionary<string, object> { { "baseURL", LmStudio + "/v1" }, { "apiKey", "lm-studio" }, { "timeout", false }, { "chunkTimeout", 600000 } } },
                    { "compatibility", new Dictionary<string, object> { { "reasoningField", "reasoning_content" } } },
                    { "models", lmModels } };

            if (models.Count == 0) { agentModels = models; agentNotes = notes; agentStatus = "error"; agentDetail = "No tool-capable local models found. Download one with Ollama (for example: ollama pull qwen3) and click Refresh."; return; }

            var config = new Dictionary<string, object> {
                { "providers", providers }, { "share", "disabled" },
                // The agent's web_search tool rotates between OpenCode's built-in search providers (no account needed).
                { "websearch", new Dictionary<string, object> { { "provider", "random" } } },
                { "model", models[0]["providerID"] + "/" + models[0]["id"] } };

            var mcp = AppDict("mcp");
            if (mcp.Count > 0) config["mcp"] = new Dictionary<string, object> { { "servers", mcp } };

            // Smart routing: each helper role gets the fastest model that fits in memory next to the main one.
            object pref; LoadAppSettings().TryGetValue("agentMain", out pref);
            routePlan = PlanRoutes(models, pref as string);
            var roles = routePlan.ContainsKey("roles") ? routePlan["roles"] as Dictionary<string, object> : null;
            if (roles != null && roles.Count > 0) {
                config["model"] = ((Dictionary<string, object>)roles["build"])["model"];
                var agentsCfg = new Dictionary<string, object>();
                foreach (var role in new[] { "explore", "general", "title", "summary", "compaction" })
                    if (roles.ContainsKey(role)) agentsCfg[role] = new Dictionary<string, object> { { "model", ((Dictionary<string, object>)roles[role])["model"] } };
                config["agents"] = agentsCfg;
                Log("routes: " + Json.Serialize(roles));
            }

            agentDetail = "Starting OpenCode…";
            StopOpenCode();
            KillStrayOpenCode();
            if (ocPassword == null) {
                var bytes = new byte[24]; using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
                ocPassword = Convert.ToBase64String(bytes).Replace('+', 'a').Replace('/', 'b').TrimEnd('=');
            }
            var psi = new ProcessStartInfo(ocExe, "serve --port " + OcPort + " --hostname 127.0.0.1") {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true,
                WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
            psi.EnvironmentVariables["OPENCODE_SERVER_PASSWORD"] = ocPassword;
            psi.EnvironmentVariables["OPENCODE_CONFIG_CONTENT"] = Json.Serialize(config);
            psi.EnvironmentVariables["OPENCODE_DISABLE_FREE_MODELS"] = "1";   // keep everything on this computer
            psi.EnvironmentVariables["OPENCODE_DISABLE_AUTOUPDATE"] = "1";
            var p = Process.Start(psi);
            var log = Path.Combine(LogDir, "opencode.log");
            p.OutputDataReceived += (s, e) => { if (e.Data != null) try { File.AppendAllText(log, e.Data + Environment.NewLine); } catch { } };
            p.ErrorDataReceived += (s, e) => { if (e.Data != null) try { File.AppendAllText(log, e.Data + Environment.NewLine); } catch { } };
            p.BeginOutputReadLine(); p.BeginErrorReadLine();
            ocProc = p;

            string api = "http://127.0.0.1:" + OcPort + "/api/";
            bool up = false;
            for (int i = 0; i < 60 && !up; i++) {
                if (p.HasExited) break;
                try { HttpText("GET", api + "info", null, 2000, OcAuth); up = true; } catch { Thread.Sleep(1000); }
            }
            if (!up) { agentStatus = "error"; agentDetail = "OpenCode didn't start. See logs\\opencode.log in the app folder."; return; }
            // Model list loads a moment after the server is up.
            for (int i = 0; i < 30; i++) {
                try { var ml = HttpJson("GET", api + "model", null, 5000, OcAuth); if (Items(ml["data"]).Any()) break; } catch { }
                Thread.Sleep(1000);
            }
            agentModels = models; agentNotes = notes;
            agentStatus = "ready"; agentDetail = "Ready";
            Log("ready with " + models.Count + " model(s)");
        }
    }

    static bool IsAgentVariant(string name) { return name.Contains("-agent:"); }
    static string AgentVariantName(string name)
    {
        int c = name.LastIndexOf(':');
        string repo = c >= 0 ? name.Substring(0, c) : name, tag = c >= 0 ? name.Substring(c + 1) : "latest";
        return repo + "-agent:" + tag;
    }

    static string FindOpenCode()
    {
        foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) {
            try { var f = Path.Combine(dir.Trim(), "opencode.exe"); if (File.Exists(f)) return f; } catch { }
        }
        string pk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\WinGet\Packages");
        try { foreach (var d in Directory.GetDirectories(pk, "*OpenCode*")) { var f = Path.Combine(d, "opencode.exe"); if (File.Exists(f)) return f; } } catch { }
        return null;
    }

    static void RunHidden(string exe, string args, int waitMs)
    {
        try { var p = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, CreateNoWindow = true }); p.WaitForExit(waitMs); } catch { }
    }

    static void StopOpenCode()
    {
        try { if (ocProc != null && !ocProc.HasExited) { ocProc.Kill(); ocProc.WaitForExit(5000); } } catch { }
        ocProc = null;
    }

    // An OpenCode left over from a crashed run would hold our port: stop it.
    static void KillStrayOpenCode()
    {
        try {
            foreach (var p in Process.GetProcessesByName("opencode")) {
                try {
                    using (var s = new System.Management.ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId=" + p.Id))
                        foreach (System.Management.ManagementObject o in s.Get())
                            if ((o["CommandLine"] ?? "").ToString().Contains("--port " + OcPort)) { p.Kill(); p.WaitForExit(3000); }
                } catch { }
            }
        } catch { }
    }

    // ---------- API for the page ----------
    static void AgentApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/agent/status") {
            Send(res, Json.Serialize(new Dictionary<string, object> {
                { "status", agentStatus }, { "detail", agentDetail }, { "models", agentModels }, { "notes", agentNotes }, { "context", AgentContext }, { "routes", routePlan.ContainsKey("roles") ? routePlan["roles"] : null } }), "application/json");
            return;
        }
        if (path == "/api/agent/reload" && req.HttpMethod == "POST") {
            if (agentStatus != "starting") { agentStatus = "starting"; agentDetail = "Restarting…"; StartAgentBackendAsync(); }
            res.StatusCode = 204; return;
        }
        if (path == "/api/agent/logs" && req.HttpMethod == "POST") { Process.Start("explorer.exe", "\"" + LogDir + "\""); res.StatusCode = 204; return; }
        if (path == "/api/agent/open" && req.HttpMethod == "POST") {
            string dir = req.QueryString["dir"];
            if (dir != null && File.Exists(dir)) Process.Start("explorer.exe", "/select,\"" + dir + "\"");
            else if (dir != null && Directory.Exists(dir)) Process.Start("explorer.exe", "\"" + dir + "\"");
            res.StatusCode = 204; return;
        }
        if (path == "/api/pick-folder" && req.HttpMethod == "POST") {
            string picked = PickFolder(req.QueryString["start"]);
            Send(res, Json.Serialize(new Dictionary<string, object> { { "path", picked } }), "application/json");
            return;
        }
        res.StatusCode = 404;
    }

    // Pass-through from the page (/oc/...) to OpenCode (/api/...), streaming, with OpenCode's password added here
    // so the page never needs it.
    static void ProxyOpenCode(HttpListenerContext ctx)
    {
        var req = ctx.Request; var res = ctx.Response;
        string origin = req.Headers["Origin"];
        if (req.Headers["X-OllamaChat"] != "1" || (origin != null && origin != Url.TrimEnd('/'))) { res.StatusCode = 403; return; }
        if (agentStatus != "ready") { res.StatusCode = 503; Send(res, "{\"message\":\"Agent engine is not ready\"}", "application/json"); return; }
        string rest = req.Url.AbsolutePath.Substring("/oc/".Length);
        ProxyTo(ctx, "http://127.0.0.1:" + OcPort + "/api/" + rest + req.Url.Query, OcAuth);
    }

    // LM Studio's server doesn't allow browser pages to call it directly, so chat mode goes through here.
    static void ProxyLmStudio(HttpListenerContext ctx)
    {
        var req = ctx.Request; var res = ctx.Response;
        string origin = req.Headers["Origin"];
        if (req.Headers["X-OllamaChat"] != "1" || (origin != null && origin != Url.TrimEnd('/'))) { res.StatusCode = 403; return; }
        string rest = req.Url.AbsolutePath.Substring("/lms/".Length);
        ProxyTo(ctx, LmStudio + "/" + rest + req.Url.Query, null);
    }

    static void ProxyTo(HttpListenerContext ctx, string url, string auth)
    {
        var req = ctx.Request; var res = ctx.Response;
        var up = (HttpWebRequest)WebRequest.Create(url);
        up.Method = req.HttpMethod; up.Proxy = null; if (auth != null) up.Headers["Authorization"] = auth;
        up.AllowReadStreamBuffering = false; up.Timeout = Timeout.Infinite; up.ReadWriteTimeout = Timeout.Infinite;
        if (req.Headers["Accept"] != null) up.Accept = req.Headers["Accept"];
        if (req.HasEntityBody) {
            up.ContentType = req.ContentType ?? "application/json";
            using (var s = up.GetRequestStream()) req.InputStream.CopyTo(s);
        } else if (req.HttpMethod == "POST" || req.HttpMethod == "PUT" || req.HttpMethod == "PATCH") up.ContentLength = 0;

        HttpWebResponse r;
        try { r = (HttpWebResponse)up.GetResponse(); }
        catch (WebException we) { r = we.Response as HttpWebResponse; if (r == null) { res.StatusCode = 502; return; } }
        using (r) {
            res.StatusCode = (int)r.StatusCode;
            if (r.ContentType != null) res.ContentType = r.ContentType;
            res.Headers["Cache-Control"] = "no-store";
            res.SendChunked = true;
            var src = r.GetResponseStream(); var buf = new byte[16384]; int n;
            while ((n = src.Read(buf, 0, buf.Length)) > 0) { res.OutputStream.Write(buf, 0, n); res.OutputStream.Flush(); }
        }
    }

    // ---------- native Windows folder picker ----------
    [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDialogCom { }
    [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog
    {
        [PreserveSig] int Show(IntPtr parent);
        void SetFileTypes(uint c, IntPtr spec); void SetFileTypeIndex(uint i); void GetFileTypeIndex(out uint i);
        void Advise(IntPtr sink, out uint cookie); void Unadvise(uint cookie);
        void SetOptions(uint fos); void GetOptions(out uint fos);
        void SetDefaultFolder(IShellItem si); void SetFolder(IShellItem si);
        void GetFolder(out IShellItem si); void GetCurrentSelection(out IShellItem si);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n); void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t); void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t); void GetResult(out IShellItem si);
    }
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem
    {
        void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
        void GetParent(out IShellItem si);
        void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItem item);

    static string PickFolder(string start)
    {
        string result = null;
        var t = new Thread(() => {
            using (var owner = new Form { TopMost = true, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None, Opacity = 0, StartPosition = FormStartPosition.CenterScreen, Size = new System.Drawing.Size(1, 1) }) {
                owner.Show(); owner.Activate();
                var dlg = (IFileDialog)new FileOpenDialogCom();
                dlg.SetOptions(0x20 | 0x40 | 0x800);          // pick folders, file system only, path must exist
                dlg.SetTitle("Choose a project folder for the agent");
                dlg.SetOkButtonLabel("Use this folder");
                if (!string.IsNullOrEmpty(start) && Directory.Exists(start)) {
                    try { IShellItem si; SHCreateItemFromParsingName(start, IntPtr.Zero, typeof(IShellItem).GUID, out si); dlg.SetFolder(si); } catch { }
                }
                if (dlg.Show(owner.Handle) == 0) {
                    IShellItem item; dlg.GetResult(out item);
                    string p; item.GetDisplayName(0x80058000, out p);   // SIGDN_FILESYSPATH
                    result = p;
                }
                Marshal.ReleaseComObject(dlg);
            }
        });
        t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
        return result;
    }
}
