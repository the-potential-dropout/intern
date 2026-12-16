// Intern: a small local wrapper. Serves the app on localhost, runs the agent engine, and opens the app in its own window.
// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

static partial class OllamaChat
{
    const int Port = 47821;
    static readonly string Url = "http://localhost:" + Port + "/";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    static DateTime lastSeen = DateTime.Now;

    static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        {".html", "text/html; charset=utf-8"}, {".ico", "image/x-icon"}, {".js", "text/javascript; charset=utf-8"},
        {".css", "text/css; charset=utf-8"}, {".md", "text/markdown; charset=utf-8"}, {".svg", "image/svg+xml"}, {".png", "image/png"}, {".ttf", "font/ttf"}
    };

    [STAThread]
    static void Main()
    {
        EnsureOllama();

        // Already running? Just open another window.
        if (IsUp(Url + "__ping")) { OpenWindow(); return; }

        var listener = new HttpListener();
        listener.Prefixes.Add(Url);
        try { listener.Start(); } catch { OpenWindow(); return; }
        OpenWindow();
        StartAgentBackendAsync();

        // Shut down a few minutes after the last window closes (the page pings every minute).
        var watchdog = new Thread(() => {
            while (true) {
                Thread.Sleep(15000);
                if ((DateTime.Now - lastSeen).TotalMinutes > 3) { try { listener.Stop(); } catch { } StopOpenCode(); StopLoyal(); Environment.Exit(0); }
            }
        }) { IsBackground = true };
        watchdog.Start();

        while (listener.IsListening) {
            HttpListenerContext ctx;
            try { ctx = listener.GetContext(); } catch { break; }
            ThreadPool.QueueUserWorkItem(_ => Serve(ctx));
        }
    }

    static readonly string ChatDir = Path.Combine(Root, "chats");
    static readonly object FileLock = new object();
    static readonly Regex IdRe = new Regex("^[a-z0-9]{4,40}$");

    static void Send(HttpListenerResponse res, string body, string type)
    {
        byte[] b = Encoding.UTF8.GetBytes(body);
        res.ContentType = type; res.Headers["Cache-Control"] = "no-store";
        res.ContentLength64 = b.Length; res.OutputStream.Write(b, 0, b.Length);
    }

    // Chat files: one JSON file per chat in the "chats" folder next to the app.
    static void ChatApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        // Only our own page may call this (blocks other websites from touching your chats).
        string origin = req.Headers["Origin"];
        if (req.Headers["X-OllamaChat"] != "1" || (origin != null && origin != Url.TrimEnd('/'))) { res.StatusCode = 403; return; }
        if (path == "/api/system/top") { UsageApi(ctx); return; }
        if (path == "/api/ollama/parallel") { ParallelApi(ctx); return; }
        if (path == "/api/ramguard") { RamGuardApi(ctx); return; }
        if (path == "/api/loyal" || path.StartsWith("/api/loyal/")) { LoyalApi(ctx, path); return; }
        if (path.StartsWith("/api/explainer/")) { ExplainerApi(ctx, path); return; }
        if (path == "/api/system" || path == "/api/agent/routes" || path == "/api/agent/context" || path == "/api/agent/route") { RouteApi(ctx, path); return; }
        if (path.StartsWith("/api/agent/") || path == "/api/pick-folder") { AgentApi(ctx, path); return; }
        if (path.StartsWith("/api/pdf/") || path == "/api/save" || path.StartsWith("/api/vendor/")) { FilesApi(ctx, path); return; }
        if (path.StartsWith("/api/phone/")) { PhoneApi(ctx, path); return; }
        if (path == "/api/storage" || path == "/api/image/install") { StorageApi(ctx, path); return; }
        if (path.StartsWith("/api/image/")) { ImageApi(ctx, path); return; }
        if (path.StartsWith("/api/web/")) { WebApi(ctx, path); return; }
        if (path.StartsWith("/api/plugins") || path == "/api/connectors") { PluginApi(ctx, path); return; }
        if (path.StartsWith("/api/audiobook/")) { BookApi(ctx, path); return; }
        if (path == "/api/memory") {
            // Always-true facts about the user, used in every chat. Kept in memory.json next to the app.
            string file = Path.Combine(Root, "memory.json");
            lock (FileLock) {
                if (req.HttpMethod == "PUT") {
                    string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                    File.WriteAllText(file + ".tmp", body, new UTF8Encoding(false));
                    if (File.Exists(file)) File.Delete(file);
                    File.Move(file + ".tmp", file);
                    res.StatusCode = 204; return;
                }
                if (req.HttpMethod == "POST" && req.QueryString["reveal"] == "1") {
                    if (File.Exists(file)) Process.Start("explorer.exe", "/select,\"" + file + "\""); else Process.Start("explorer.exe", "\"" + Root + "\"");
                    res.StatusCode = 204; return;
                }
                Send(res, File.Exists(file) ? File.ReadAllText(file, Encoding.UTF8) : "{\"about\":\"\",\"items\":[]}", "application/json; charset=utf-8");
            }
            return;
        }
        Directory.CreateDirectory(ChatDir);
        string rest = path.Substring("/api/chats".Length).Trim('/');

        if (path == "/api/open-folder" && req.HttpMethod == "POST") {
            string id = req.QueryString["id"];
            string file = id != null && IdRe.IsMatch(id) ? Path.Combine(ChatDir, id + ".json") : null;
            if (file != null && File.Exists(file)) Process.Start("explorer.exe", "/select,\"" + file + "\"");
            else Process.Start("explorer.exe", "\"" + ChatDir + "\"");
            res.StatusCode = 204; return;
        }
        if (path == "/api/folder") { Send(res, "{\"path\":\"" + ChatDir.Replace("\\", "\\\\") + "\"}", "application/json"); return; }

        lock (FileLock) {
            if (rest == "" && req.HttpMethod == "GET") {
                // Newline-delimited: one chat's JSON per line.
                var sb = new StringBuilder();
                foreach (var f in Directory.GetFiles(ChatDir, "*.json")) {
                    try { sb.Append(File.ReadAllText(f, Encoding.UTF8).Replace("\r", "").Replace("\n", " ")).Append('\n'); } catch { }
                }
                Send(res, sb.ToString(), "application/x-ndjson; charset=utf-8"); return;
            }
            if (rest == "" && req.HttpMethod == "DELETE") {
                foreach (var f in Directory.GetFiles(ChatDir, "*.json")) try { File.Delete(f); } catch { }
                res.StatusCode = 204; return;
            }
            if (!IdRe.IsMatch(rest)) { res.StatusCode = 400; return; }
            string target = Path.Combine(ChatDir, rest + ".json");
            if (req.HttpMethod == "PUT") {
                string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                string tmp = target + ".tmp";
                File.WriteAllText(tmp, body, new UTF8Encoding(false));
                if (File.Exists(target)) File.Delete(target);
                File.Move(tmp, target);
                res.StatusCode = 204; return;
            }
            if (req.HttpMethod == "DELETE") { if (File.Exists(target)) File.Delete(target); res.StatusCode = 204; return; }
        }
        res.StatusCode = 405;
    }

    static void Serve(HttpListenerContext ctx)
    {
        lastSeen = DateTime.Now;
        var res = ctx.Response;
        try {
            string path = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath);
            if (path == "/__ping") { res.StatusCode = 204; return; }
            if (path.StartsWith("/api/")) { ChatApi(ctx, path); return; }
            if (path.StartsWith("/oc/")) { ProxyOpenCode(ctx); return; }
            if (path.StartsWith("/lms/")) { ProxyLmStudio(ctx); return; }
            if (path.StartsWith("/loyal/")) { ProxyLoyal(ctx); return; }
            if (ServeGenerated(res, path)) return;
            if (ServeBook(ctx, path)) return;
            if (ServeExplainer(ctx, path)) return;
            if (path == "/") path = "/index.html";
            string file = Path.GetFullPath(Path.Combine(Root, path.TrimStart('/').Replace('/', '\\')));
            string ext = Path.GetExtension(file);
            if (!file.StartsWith(Root + "\\", StringComparison.OrdinalIgnoreCase) || !File.Exists(file) || !Types.ContainsKey(ext)) {
                res.StatusCode = 404; return;
            }
            byte[] bytes = File.ReadAllBytes(file);
            res.ContentType = Types[ext];
            res.Headers["Cache-Control"] = "no-cache";
            res.ContentLength64 = bytes.Length;
            res.OutputStream.Write(bytes, 0, bytes.Length);
        } catch { try { res.StatusCode = 500; } catch { } }
        finally { try { res.Close(); } catch { } }
    }

    static bool IsUp(string url)
    {
        try {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = 1500; req.Proxy = null;
            using (req.GetResponse()) return true;
        } catch { return false; }
    }

    static void EnsureOllama()
    {
        if (IsUp("http://127.0.0.1:11434/api/version")) return;
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string app = Path.Combine(local, @"Programs\Ollama\ollama app.exe");
        string cli = Path.Combine(local, @"Programs\Ollama\ollama.exe");
        try {
            if (File.Exists(app)) Process.Start(app);
            else Process.Start(new ProcessStartInfo(File.Exists(cli) ? cli : "ollama", "serve") { CreateNoWindow = true, UseShellExecute = false });
        } catch { }
    }

    static void OpenWindow()
    {
        string edge = FindEdge();
        string profile = Path.Combine(Root, "profile");
        try {
            if (edge != null)
                Process.Start(edge, "--app=" + Url + " --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check --window-size=1180,820");
            else
                Process.Start(Url);
        } catch { }
    }
}
