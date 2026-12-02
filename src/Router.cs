// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Hardware-aware model routing: measures RAM, GPU memory and CPU, then picks a model for each agent role so that
// everything that may be loaded at the same time fits, and nothing clogs the computer.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Management;
using System.Net;

static partial class OllamaChat
{
    // ---------- settings that live next to the app (context window size) ----------
    static string SettingsFile { get { return Path.Combine(Root, "intern-settings.json"); } }
    static Dictionary<string, object> LoadAppSettings()
    {
        try { return File.Exists(SettingsFile) ? Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(SettingsFile)) : new Dictionary<string, object>(); }
        catch { return new Dictionary<string, object>(); }
    }
    static void SaveAppSetting(string k, object v) { var s = LoadAppSettings(); s[k] = v; File.WriteAllText(SettingsFile, Json.Serialize(s)); }
    static int AgentContext
    {
        get { object v; int n; var s = LoadAppSettings(); return s.TryGetValue("context", out v) && int.TryParse(v + "", out n) && n >= 8192 ? Math.Min(n, 262144) : 32768; }
    }

    // ---------- hardware ----------
    static Dictionary<string, object> SystemInfo()
    {
        var d = new Dictionary<string, object>();
        try {
            using (var s = new ManagementObjectSearcher("SELECT TotalVisibleMemorySize, FreePhysicalMemory FROM Win32_OperatingSystem"))
                foreach (ManagementObject o in s.Get()) { d["ramTotal"] = Convert.ToInt64(o["TotalVisibleMemorySize"]) * 1024; d["ramFree"] = Convert.ToInt64(o["FreePhysicalMemory"]) * 1024; }
        } catch { }
        try {
            using (var s = new ManagementObjectSearcher("SELECT LoadPercentage, NumberOfLogicalProcessors, Name FROM Win32_Processor"))
                foreach (ManagementObject o in s.Get()) { d["cpuLoad"] = Convert.ToInt32(o["LoadPercentage"] ?? 0); d["cpuThreads"] = Convert.ToInt32(o["NumberOfLogicalProcessors"]); d["cpuName"] = (o["Name"] + "").Trim(); break; }
        } catch { }
        try {
            var p = Process.Start(new ProcessStartInfo("nvidia-smi", "--query-gpu=name,memory.total,memory.used,utilization.gpu --format=csv,noheader,nounits") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true });
            string line = p.StandardOutput.ReadLine(); p.WaitForExit(3000);
            var f = (line ?? "").Split(',').Select(x => x.Trim()).ToArray();
            if (f.Length >= 4) { d["gpuName"] = f[0]; d["vramTotal"] = long.Parse(f[1]) * 1048576; d["vramUsed"] = long.Parse(f[2]) * 1048576; d["gpuLoad"] = int.Parse(f[3]); }
        } catch { }
        return d;
    }

    // ---------- routing ----------
    static Dictionary<string, object> routePlan = new Dictionary<string, object>();

    /* models: agent-capable entries { providerID, id, name, size(bytes), params(billions), vision }.
       Picks the main model (largest = smartest), then for helper roles the fastest model that can stay loaded next to it. */
    static Dictionary<string, object> PlanRoutes(List<Dictionary<string, object>> models, string preferredMain = null)
    {
        var sys = SystemInfo();
        long ram = sys.ContainsKey("ramTotal") ? (long)sys["ramTotal"] : 16L << 30;
        long vram = sys.ContainsKey("vramTotal") ? (long)sys["vramTotal"] : 0;
        // Budget for models loaded at the same time: RAM + GPU memory, minus room for Windows and your apps.
        long budget = (long)(ram * 0.78) + (long)(vram * 0.85) - (4L << 30);
        Func<Dictionary<string, object>, long> cost = m => (long)(Convert.ToDouble(m["size"]) * 1.15) + (long)(AgentContext / 1024.0 * 40 * 1048576); // weights + working memory
        var ollama = models.Where(m => (string)m["providerID"] == "ollama").ToList();
        var plan = new Dictionary<string, object> { { "budgetGB", Math.Round(budget / 1073741824.0, 1) }, { "system", sys } };
        if (ollama.Count == 0) { plan["roles"] = new Dictionary<string, object>(); return plan; }
        var byPower = ollama.OrderByDescending(m => Convert.ToDouble(m["params"])).ThenByDescending(m => Convert.ToDouble(m["size"])).ToList();
        var main = ollama.FirstOrDefault(m => (m["providerID"] + "/" + m["id"]) == preferredMain) ?? byPower[0];   // the model you picked, else the strongest
        long mainCost = cost(main);
        var helpers = ollama.Where(m => m != main && cost(m) + mainCost <= budget).OrderBy(m => ((string)m["name"]).Contains("-vl") ? 1 : 0).ThenBy(m => Convert.ToDouble(m["size"])).ToList();   // text helpers: prefer non-vision models (vision ones tend to over-think)
        var fast = helpers.FirstOrDefault();                                      // smallest that fits next to the main model
        var mid = helpers.Where(m => Convert.ToDouble(m["params"]) >= 6).OrderBy(m => Convert.ToDouble(m["size"])).FirstOrDefault() ?? fast;
        Func<Dictionary<string, object>, string> key = m => m == null ? null : m["providerID"] + "/" + m["id"];
        Func<Dictionary<string, object>, string, string> why = (m, r) => m == null ? "Uses the main model (no smaller model fits in memory next to it)" : r;
        plan["roles"] = new Dictionary<string, object> {
            { "build", new Dictionary<string, object> { { "model", key(main) }, { "name", main["name"] }, { "why", preferredMain != null && (main["providerID"] + "/" + main["id"]) == preferredMain ? "The model you picked for the agent" : "Strongest model you have: does the main work" } } },
            { "explore", new Dictionary<string, object> { { "model", key(fast ?? main) }, { "name", (fast ?? main)["name"] }, { "why", why(fast, "Fast model for searching and reading files, fits in memory next to the main model") } } },
            { "general", new Dictionary<string, object> { { "model", key(mid ?? main) }, { "name", (mid ?? main)["name"] }, { "why", why(mid, "Mid-size model for side tasks, fits next to the main model") } } },
            { "title", new Dictionary<string, object> { { "model", key(fast ?? main) }, { "name", (fast ?? main)["name"] }, { "why", why(fast, "Smallest model, for chat titles") } } },
            { "summary", new Dictionary<string, object> { { "model", key(fast ?? main) }, { "name", (fast ?? main)["name"] }, { "why", why(fast, "Smallest model, for summaries") } } },
            { "compaction", new Dictionary<string, object> { { "model", key(main) }, { "name", main["name"] }, { "why", "Main model: compaction needs to understand the whole session" } } } };
        plan["mainGB"] = Math.Round(mainCost / 1073741824.0, 1);
        return plan;
    }

    static void RouteApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/system") { Send(res, Json.Serialize(SystemInfo()), "application/json"); return; }
        if (path == "/api/agent/routes") { Send(res, Json.Serialize(routePlan), "application/json"); return; }
        if (path == "/api/agent/route" && req.HttpMethod == "POST") {
            // The agent's main model changed: re-plan the helper models around it (restarts the engine if idle).
            string main = req.QueryString["main"] ?? "";
            object cur; var st = LoadAppSettings();
            if (!(st.TryGetValue("agentMain", out cur) && (cur + "") == main)) {
                SaveAppSetting("agentMain", main);
                if (agentStatus != "starting") { agentStatus = "starting"; agentDetail = "Re-planning models for " + main.Split('/').Last() + "…"; StartAgentBackendAsync(); }
            }
            res.StatusCode = 204; return;
        }
        if (path == "/api/agent/context" && req.HttpMethod == "POST") {
            int n; if (!int.TryParse(req.QueryString["size"], out n) || n < 8192 || n > 262144) { res.StatusCode = 400; return; }
            SaveAppSetting("context", n);
            if (agentStatus != "starting") { agentStatus = "starting"; agentDetail = "Resizing the context window…"; StartAgentBackendAsync(); }
            res.StatusCode = 204; return;
        }
        res.StatusCode = 404;
    }
}
