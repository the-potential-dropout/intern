// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Plugins and connectors. Plugins live in Intern\plugins\<id>\ (see plugins\PLUGINS.md for the contract): this file
// lists them, remembers which are switched on, serves their code to the sandbox, and performs their network requests
// only to the hosts their manifest declares. Connectors are MCP servers handed to the agent engine (OpenCode).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

static partial class OllamaChat
{
    static string PluginsDir { get { var d = Path.Combine(Root, "plugins"); Directory.CreateDirectory(d); return d; } }
    static readonly Regex PluginIdRe = new Regex("^[a-z0-9][a-z0-9-]{1,39}$");

    static Dictionary<string, object> AppDict(string key)
    {
        object v; var s = LoadAppSettings();
        return s.TryGetValue(key, out v) && v is Dictionary<string, object> ? (Dictionary<string, object>)v : new Dictionary<string, object>();
    }

    static List<Dictionary<string, object>> ListPlugins()
    {
        var enabled = AppDict("plugins"); var list = new List<Dictionary<string, object>>();
        foreach (var dir in Directory.GetDirectories(PluginsDir)) {
            string id = Path.GetFileName(dir), mf = Path.Combine(dir, "plugin.json");
            var entry = new Dictionary<string, object> { { "id", id }, { "folder", dir } };
            try {
                if (!File.Exists(mf)) continue;
                var m = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(mf, Encoding.UTF8));
                var errors = new List<string>();
                if (Str(m, "schema") != "intern-plugin/1") errors.Add("schema must be \"intern-plugin/1\"");
                if (Str(m, "id") != id) errors.Add("id must equal the folder name (" + id + ")");
                if (!PluginIdRe.IsMatch(id)) errors.Add("id may only use lowercase letters, digits and dashes");
                string main = Str(m, "main") ?? "main.js";
                if (!File.Exists(Path.Combine(dir, main)) || Path.GetFullPath(Path.Combine(dir, main)).IndexOf(dir, StringComparison.OrdinalIgnoreCase) != 0) errors.Add("main file \"" + main + "\" not found");
                entry["manifest"] = m; entry["errors"] = errors;
                entry["enabled"] = errors.Count == 0 && enabled.ContainsKey(id) && (enabled[id] is bool) && (bool)enabled[id];
            } catch (Exception e) { entry["errors"] = new List<string> { "plugin.json is not valid JSON: " + e.Message }; entry["enabled"] = false; }
            list.Add(entry);
        }
        return list;
    }

    static List<string> PluginHosts(string id)
    {
        var p = ListPlugins().FirstOrDefault(x => (string)x["id"] == id);
        var m = p != null && p.ContainsKey("manifest") ? p["manifest"] as Dictionary<string, object> : null;
        var perms = m != null && m.ContainsKey("permissions") ? m["permissions"] as Dictionary<string, object> : null;
        var net = perms != null && perms.ContainsKey("network") ? perms["network"] as ArrayList : null;
        return net == null ? new List<string>() : net.Cast<object>().Select(x => (x + "").ToLowerInvariant()).ToList();
    }
    static bool HostAllowed(List<string> allowed, string host)
    {
        host = host.ToLowerInvariant();
        return allowed.Any(a => a.StartsWith("*.") ? host.EndsWith(a.Substring(1)) || host == a.Substring(2) : host == a);
    }

    static void PluginApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/plugins") {
            Send(res, Json.Serialize(new Dictionary<string, object> { { "folder", PluginsDir }, { "plugins", ListPlugins() } }), "application/json"); return;
        }
        if (path == "/api/plugins/enable" && req.HttpMethod == "POST") {
            string id = req.QueryString["id"] ?? ""; if (!PluginIdRe.IsMatch(id)) { res.StatusCode = 400; return; }
            var en = AppDict("plugins"); en[id] = req.QueryString["on"] == "1"; SaveAppSetting("plugins", en);
            res.StatusCode = 204; return;
        }
        if (path == "/api/plugins/code") {
            var p = ListPlugins().FirstOrDefault(x => (string)x["id"] == req.QueryString["id"] && (bool)x["enabled"]);
            if (p == null) { res.StatusCode = 404; return; }
            var m = (Dictionary<string, object>)p["manifest"];
            Send(res, File.ReadAllText(Path.Combine((string)p["folder"], Str(m, "main") ?? "main.js"), Encoding.UTF8), "text/javascript; charset=utf-8"); return;
        }
        if (path == "/api/plugins/open" && req.HttpMethod == "POST") {
            string id = req.QueryString["id"], dir = id != null && PluginIdRe.IsMatch(id) && Directory.Exists(Path.Combine(PluginsDir, id)) ? Path.Combine(PluginsDir, id) : PluginsDir;
            Process.Start("explorer.exe", "\"" + dir + "\""); res.StatusCode = 204; return;
        }
        if (path == "/api/plugins/fetch" && req.HttpMethod == "POST") {
            // A plugin's network request: only to hosts its manifest lists, never to this computer or the local network.
            string id = req.QueryString["id"] ?? "";
            var p = ListPlugins().FirstOrDefault(x => (string)x["id"] == id && (bool)x["enabled"]);
            if (p == null) { res.StatusCode = 403; Send(res, "{\"error\":\"plugin is not enabled\"}", "application/json"); return; }
            string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
            var a = Json.Deserialize<Dictionary<string, object>>(body);
            Uri u;
            if (!Uri.TryCreate(Str(a, "url") ?? "", UriKind.Absolute, out u) || (u.Scheme != "https" && u.Scheme != "http")) { res.StatusCode = 400; Send(res, "{\"error\":\"invalid url\"}", "application/json"); return; }
            if (!HostAllowed(PluginHosts(id), u.Host)) { res.StatusCode = 403; Send(res, Json.Serialize(new Dictionary<string, object> { { "error", u.Host + " is not in this plugin's permissions.network list" } }), "application/json"); return; }
            try {
                var addrs = Dns.GetHostAddresses(u.DnsSafeHost);
                if (addrs.Length == 0 || addrs.Any(x => !IsPublicAddress(x))) throw new Exception("that address is on this computer or a private network");
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                var up = (HttpWebRequest)WebRequest.Create(u);
                up.Method = (Str(a, "method") ?? "GET").ToUpperInvariant(); up.Timeout = 20000; up.ReadWriteTimeout = 20000; up.AllowAutoRedirect = false;
                up.UserAgent = "Intern-plugin/" + id; up.AutomaticDecompression = DecompressionMethods.GZip;
                var hdrs = a.ContainsKey("headers") ? a["headers"] as Dictionary<string, object> : null;
                if (hdrs != null) foreach (var kv in hdrs) {
                    string k = kv.Key.ToLowerInvariant();
                    if (k == "content-type") up.ContentType = kv.Value + ""; else if (k == "accept") up.Accept = kv.Value + ""; else if (k != "host" && k != "cookie" && k != "user-agent") up.Headers[kv.Key] = kv.Value + "";
                }
                string reqBody = Str(a, "body");
                if (reqBody != null && up.Method != "GET") { var bb = Encoding.UTF8.GetBytes(reqBody); up.ContentLength = bb.Length; using (var s = up.GetRequestStream()) s.Write(bb, 0, bb.Length); }
                HttpWebResponse resp;
                try { resp = (HttpWebResponse)up.GetResponse(); } catch (WebException we) { resp = we.Response as HttpWebResponse; if (resp == null) throw; }
                using (resp) {
                    var ms = new MemoryStream(); var buf = new byte[65536]; int n; var st = resp.GetResponseStream();
                    while ((n = st.Read(buf, 0, buf.Length)) > 0 && ms.Length < 2000000) ms.Write(buf, 0, n);
                    Send(res, Json.Serialize(new Dictionary<string, object> { { "status", (int)resp.StatusCode }, { "text", Encoding.UTF8.GetString(ms.ToArray()) } }), "application/json");
                }
            } catch (Exception e) { res.StatusCode = 502; Send(res, Json.Serialize(new Dictionary<string, object> { { "error", e.Message } }), "application/json"); }
            return;
        }
        // ---------- MCP connectors for the agent ----------
        if (path == "/api/connectors") {
            if (req.HttpMethod == "POST") {
                string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                var a = Json.Deserialize<Dictionary<string, object>>(body);
                string name = (Str(a, "name") ?? "").Trim();
                if (!Regex.IsMatch(name, "^[A-Za-z0-9_-]{1,40}$")) { res.StatusCode = 400; Send(res, "{\"error\":\"name: letters, digits, - and _ only\"}", "application/json"); return; }
                var all = AppDict("mcp");
                if (a.ContainsKey("remove") && a["remove"] is bool && (bool)a["remove"]) all.Remove(name);
                else if (a.ContainsKey("config")) all[name] = a["config"];
                SaveAppSetting("mcp", all);
                if (agentStatus != "starting") { agentStatus = "starting"; agentDetail = "Restarting with your connectors…"; StartAgentBackendAsync(); }
                res.StatusCode = 204; return;
            }
            Send(res, Json.Serialize(AppDict("mcp")), "application/json"); return;
        }
        res.StatusCode = 404;
    }
}
