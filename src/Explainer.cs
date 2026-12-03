// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Video explainers: stores each project (scenes, narration clips, pictures) in explainers\<id>\, serves it to the
// renderer, and exports MP4: headless Edge renders every 1080p frame of explainer.html (the same page as the
// preview) through the DevTools protocol, and ffmpeg encodes the frames with the narration into H.264 + AAC.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

static partial class OllamaChat
{
    static string ExplainersDir { get { var d = Path.Combine(Root, "explainers"); Directory.CreateDirectory(d); return d; } }
    static readonly Regex ExId = new Regex("^[a-z0-9][a-z0-9-]{5,63}$"), ExFile = new Regex(@"^[a-zA-Z0-9_.-]{1,100}\.(wav|png|jpg|jpeg|webp)$");
    static string ExDir(string id) { if (id == null || !ExId.IsMatch(id)) throw new Exception("bad id"); var d = Path.Combine(ExplainersDir, id); Directory.CreateDirectory(d); return d; }

    class ExJob { public string Id, Phase = "Starting…", File, Error; public int Frame, Frames; public bool Done, Cancel; public DateTime Started = DateTime.Now; }
    static readonly Dictionary<string, ExJob> exJobs = new Dictionary<string, ExJob>();
    static volatile string ffmpegInstall = null;   // progress text while ffmpeg downloads

    static void ExplainerApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response; string id = req.QueryString["id"];
        Action<object> json = o => Send(res, Json.Serialize(o), "application/json");
        try {
            if (path == "/api/explainer/project" && req.HttpMethod == "PUT") {
                string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
                Json.Deserialize<Dictionary<string, object>>(body);   // must be valid JSON
                string f = Path.Combine(ExDir(id), "project.json"), tmp = f + ".tmp";
                File.WriteAllText(tmp, body, new UTF8Encoding(false)); if (File.Exists(f)) File.Delete(f); File.Move(tmp, f);
                res.StatusCode = 204; return;
            }
            if (path == "/api/explainer/file" && req.HttpMethod == "POST") {
                string name = req.QueryString["name"] ?? ""; if (!ExFile.IsMatch(name)) { res.StatusCode = 400; return; }
                using (var f = File.Create(Path.Combine(ExDir(id), name))) req.InputStream.CopyTo(f);
                json(new Dictionary<string, object> { { "url", "/explainers/" + id + "/" + name } }); return;
            }
            if (path == "/api/explainer/import-image" && req.HttpMethod == "POST") {
                // Copies a generated picture into the project so the video keeps working if the picture is deleted.
                string src = Path.Combine(Root, "images", Path.GetFileName(req.QueryString["from"] ?? "")), name = req.QueryString["name"] ?? "";
                if (!File.Exists(src) || !ExFile.IsMatch(name)) { res.StatusCode = 404; return; }
                File.Copy(src, Path.Combine(ExDir(id), name), true);
                json(new Dictionary<string, object> { { "url", "/explainers/" + id + "/" + name } }); return;
            }
            if (path == "/api/explainer/import-audio" && req.HttpMethod == "POST") {
                // A podcast episode becomes the narration of a video: copy its audio and report its length.
                string src = Path.Combine(BooksDir, Path.GetFileName(req.QueryString["from"] ?? ""));
                if (!File.Exists(src)) { res.StatusCode = 404; json(new Dictionary<string, object> { { "error", "The episode's audio file is missing." } }); return; }
                string dst = Path.Combine(ExDir(id), "narration.wav"); File.Copy(src, dst, true);
                double dur = 0;
                using (var br = new BinaryReader(File.OpenRead(dst))) {
                    br.ReadBytes(12); int byteRate = 0;
                    while (br.BaseStream.Position + 8 <= br.BaseStream.Length) {
                        string tag = Encoding.ASCII.GetString(br.ReadBytes(4)); int size = br.ReadInt32();
                        if (tag == "fmt ") { br.ReadBytes(8); byteRate = br.ReadInt32(); br.ReadBytes(size - 12); }
                        else if (tag == "data") { if (byteRate > 0) dur = size / (double)byteRate; break; }
                        else br.BaseStream.Seek(size + (size & 1), SeekOrigin.Current);
                    }
                }
                json(new Dictionary<string, object> { { "dur", Math.Round(dur, 3) } }); return;
            }
            if (path == "/api/explainer/ffmpeg") {
                if (req.HttpMethod == "POST") { if (ffmpegInstall == null) { ffmpegInstall = "Starting…"; new Thread(InstallFfmpeg) { IsBackground = true }.Start(); } res.StatusCode = 204; return; }
                string ff = FindFfmpeg();
                json(new Dictionary<string, object> { { "found", ff != null }, { "path", ff ?? "" }, { "installing", ffmpegInstall ?? "" } }); return;
            }
            if (path == "/api/explainer/export" && req.HttpMethod == "POST") {
                ExDir(id);
                lock (exJobs) {
                    ExJob j; if (exJobs.TryGetValue(id, out j) && !j.Done) { json(Status(j)); return; }
                    j = new ExJob { Id = id }; exJobs[id] = j;
                    new Thread(() => RunExport(j)) { IsBackground = true }.Start();
                    json(Status(j));
                }
                return;
            }
            if (path == "/api/explainer/job") { ExJob j; lock (exJobs) exJobs.TryGetValue(id ?? "", out j); json(j == null ? new Dictionary<string, object> { { "none", true } } : Status(j)); return; }
            if (path == "/api/explainer/cancel" && req.HttpMethod == "POST") { ExJob j; lock (exJobs) exJobs.TryGetValue(id ?? "", out j); if (j != null) j.Cancel = true; res.StatusCode = 204; return; }
            if (path == "/api/explainer/download" && req.HttpMethod == "POST") {
                // The finished MP4 goes to Downloads, and File Explorer opens with it selected.
                string src = Path.Combine(ExDir(id), Path.GetFileName(req.QueryString["file"] ?? "")); if (!File.Exists(src)) { res.StatusCode = 404; return; }
                string dst = Path.Combine(DownloadsFolder(), Path.GetFileName(src)), stem = Path.GetFileNameWithoutExtension(dst);
                for (int n = 1; File.Exists(dst); n++) dst = Path.Combine(DownloadsFolder(), stem + " (" + n + ").mp4");
                File.Copy(src, dst);
                string srtSrc = Path.ChangeExtension(src, ".srt"); if (File.Exists(srtSrc)) File.Copy(srtSrc, Path.ChangeExtension(dst, ".srt"), true);   // captions travel with the video
                Process.Start("explorer.exe", "/select,\"" + dst + "\"");
                json(new Dictionary<string, object> { { "path", dst } }); return;
            }
            if (path == "/api/explainer/reveal" && req.HttpMethod == "POST") { Process.Start("explorer.exe", "\"" + ExDir(id) + "\""); res.StatusCode = 204; return; }
            res.StatusCode = 404;
        } catch (Exception e) { res.StatusCode = 500; json(new Dictionary<string, object> { { "error", e.Message } }); }
    }

    static Dictionary<string, object> Status(ExJob j)
    {
        return new Dictionary<string, object> { { "phase", j.Phase }, { "frame", j.Frame }, { "frames", j.Frames }, { "done", j.Done }, { "error", j.Error ?? "" }, { "file", j.File ?? "" },
            { "url", j.File != null ? "/explainers/" + j.Id + "/" + Uri.EscapeDataString(j.File) : "" }, { "seconds", (int)(DateTime.Now - j.Started).TotalSeconds } };
    }

    // ---------- serving project files (with byte ranges, so audio and video can seek) ----------
    static bool ServeExplainer(HttpListenerContext ctx, string path)
    {
        if (!path.StartsWith("/explainers/")) return false;
        var res = ctx.Response; var parts = path.Substring(12).Split('/');
        if (parts.Length != 2 || !ExId.IsMatch(parts[0])) { res.StatusCode = 404; return true; }
        string f = Path.Combine(ExplainersDir, parts[0], Path.GetFileName(parts[1])), ext = Path.GetExtension(f).ToLowerInvariant();
        var types = new Dictionary<string, string> { { ".json", "application/json; charset=utf-8" }, { ".wav", "audio/wav" }, { ".png", "image/png" }, { ".jpg", "image/jpeg" }, { ".jpeg", "image/jpeg" }, { ".webp", "image/webp" }, { ".mp4", "video/mp4" } };
        if (!types.ContainsKey(ext) || !File.Exists(f)) { res.StatusCode = 404; return true; }
        using (var fs = File.Open(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {
            long len = fs.Length, start = 0, end = len - 1; string range = ctx.Request.Headers["Range"];
            if (range != null && range.StartsWith("bytes=")) {
                var p = range.Substring(6).Split('-'); long s2, e2;
                if (long.TryParse(p[0], out s2)) start = s2; if (p.Length > 1 && long.TryParse(p[1], out e2)) end = Math.Min(e2, len - 1);
                res.StatusCode = 206; res.Headers["Content-Range"] = "bytes " + start + "-" + end + "/" + len;
            }
            res.ContentType = types[ext]; res.Headers["Accept-Ranges"] = "bytes"; res.Headers["Cache-Control"] = "no-cache"; res.ContentLength64 = end - start + 1;
            fs.Seek(start, SeekOrigin.Begin); var buf = new byte[65536]; long left = end - start + 1; int n;
            try { while (left > 0 && (n = fs.Read(buf, 0, (int)Math.Min(buf.Length, left))) > 0) { res.OutputStream.Write(buf, 0, n); left -= n; } } catch { }
        }
        return true;
    }

    // ---------- ffmpeg ----------
    static string FindFfmpeg()
    {
        var c = new List<string> { Path.Combine(Root, "vendor", "ffmpeg", "bin", "ffmpeg.exe"), @"C:\ffmpeg\bin\ffmpeg.exe" };
        c.AddRange((Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Where(p => p.Trim() != "").Select(p => { try { return Path.Combine(p.Trim(), "ffmpeg.exe"); } catch { return ""; } }));
        return c.FirstOrDefault(p => p != "" && File.Exists(p));
    }
    static void InstallFfmpeg()
    {
        // Official Windows builds of FFmpeg (GPL, includes the H.264 encoder) from github.com/BtbN/FFmpeg-Builds.
        string zip = Path.Combine(Path.GetTempPath(), "intern-ffmpeg.zip"), dest = Path.Combine(Root, "vendor", "ffmpeg");
        try {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using (var wc = new WebClient()) {
                wc.Headers[HttpRequestHeader.UserAgent] = "Intern";
                wc.DownloadProgressChanged += (s, e) => ffmpegInstall = "Downloading ffmpeg… " + (e.BytesReceived / 1048576) + " MB" + (e.TotalBytesToReceive > 0 ? " of " + (e.TotalBytesToReceive / 1048576) + " MB" : "");
                wc.DownloadFileTaskAsync("https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip", zip).Wait();
            }
            ffmpegInstall = "Unpacking ffmpeg…";
            Directory.CreateDirectory(Path.Combine(dest, "bin"));
            using (var z = ZipFile.OpenRead(zip))
                foreach (var en in z.Entries.Where(x => x.FullName.Contains("/bin/") && x.Name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)))
                    en.ExtractToFile(Path.Combine(dest, "bin", en.Name), true);
            ffmpegInstall = null;
        } catch (Exception e) { ffmpegInstall = "failed: " + (e.InnerException ?? e).Message; }
        finally { try { File.Delete(zip); } catch { } }
    }

    // ---------- export ----------
    static void RunExport(ExJob j)
    {
        string dir = ExDir(j.Id), profile = Path.Combine(Path.GetTempPath(), "intern-export-" + Guid.NewGuid().ToString("N"));
        Process edge = null, ff = null;
        try {
            string ffPath = FindFfmpeg(); if (ffPath == null) throw new Exception("ffmpeg isn't installed. Click \"Install ffmpeg\" (about 90 MB) and try again.");
            string edgePath = FindEdge(); if (edgePath == null) throw new Exception("Microsoft Edge wasn't found.");
            var proj = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(dir, "project.json"), Encoding.UTF8));
            string fmt = Str(proj, "format") ?? "h"; int W = fmt == "h" ? 1920 : 1080, H = fmt == "v" ? 1920 : 1080, fps = 30;   // 16:9, 9:16 or 1:1
            string title = Str(proj, "title") ?? "Explainer";
            j.Phase = "Opening the renderer…";
            int port; var l = new TcpListener(IPAddress.Loopback, 0); l.Start(); port = ((IPEndPoint)l.LocalEndpoint).Port; l.Stop();
            edge = Process.Start(new ProcessStartInfo(edgePath, "--headless=new --hide-scrollbars --mute-audio --no-first-run --no-default-browser-check --disable-extensions --disable-background-timer-throttling --disable-renderer-backgrounding --force-device-scale-factor=1" +
                " --window-size=" + W + "," + H + " --remote-debugging-port=" + port + " \"--user-data-dir=" + profile + "\" about:blank") { UseShellExecute = false, CreateNoWindow = true });
            try { edge.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }   // exporting never makes the computer sluggish
            string wsUrl = null;
            for (int i = 0; i < 100 && wsUrl == null; i++) {
                Thread.Sleep(200);
                try { using (var wc = new WebClient()) { var m = Regex.Match(wc.DownloadString("http://127.0.0.1:" + port + "/json/list"), "\"type\"\\s*:\\s*\"page\"[\\s\\S]*?\"webSocketDebuggerUrl\"\\s*:\\s*\"([^\"]+)\""); if (m.Success) wsUrl = m.Groups[1].Value; } } catch { }
            }
            if (wsUrl == null) throw new Exception("The renderer didn't start.");
            using (var cdp = new Cdp(wsUrl)) {
                cdp.Call("Emulation.setDeviceMetricsOverride", "{\"width\":" + W + ",\"height\":" + H + ",\"deviceScaleFactor\":1,\"mobile\":false}");
                cdp.Call("Page.navigate", "{\"url\":" + Json.Serialize(Url + "explainer.html?render=1&id=" + j.Id) + "}");
                double dur = 0;
                for (int i = 0; i < 300 && dur <= 0; i++) {
                    Thread.Sleep(200);
                    var m = Regex.Match(cdp.Call("Runtime.evaluate", "{\"expression\":\"window.EXAPI && EXAPI.ready ? EXAPI.duration : 0\",\"returnByValue\":true}"), "\"value\"\\s*:\\s*([0-9.]+)");
                    if (m.Success) dur = double.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
                }
                if (dur <= 0) throw new Exception("The video page didn't load.");
                j.Frames = (int)Math.Ceiling(dur * fps);
                string wav = Path.Combine(dir, "narration.wav"), outName = SafeFileName(title) + ".mp4"; if (!outName.EndsWith(".mp4")) outName += ".mp4";
                string outFile = Path.Combine(dir, outName), tmpOut = Path.Combine(dir, "rendering.mp4");
                // Subtitles from the narration: saved as .srt next to the MP4 and embedded as a caption track players can switch on.
                string srtFile = Path.ChangeExtension(outFile, ".srt"), srt = null;
                try { var r = Json.Deserialize<Dictionary<string, object>>(cdp.Call("Runtime.evaluate", "{\"expression\":\"EXAPI.srt()\",\"returnByValue\":true}"));
                      srt = (((r["result"] as Dictionary<string, object>)["result"] as Dictionary<string, object>)["value"] ?? "") + ""; } catch { }
                bool hasSubs = !string.IsNullOrWhiteSpace(srt); if (hasSubs) File.WriteAllText(srtFile, srt.Replace("\n", "\r\n"), new UTF8Encoding(false));
                bool hasWav = File.Exists(wav);
                string args = "-y -loglevel error -f image2pipe -framerate " + fps + " -c:v mjpeg -i -" + (hasWav ? " -i \"" + wav + "\"" : "") + (hasSubs ? " -i \"" + srtFile + "\"" : "") +
                    " -map 0:v" + (hasWav ? " -map 1:a -c:a aac -b:a 192k" : "") + (hasSubs ? " -map " + (hasWav ? 2 : 1) + ":s -c:s mov_text -metadata:s:s:0 language=eng -metadata:s:s:0 title=Captions" : "") +
                    " -vf scale=in_range=full:out_range=tv,format=yuv420p -c:v libx264 -preset medium -crf 18 -profile:v high -color_range tv -r " + fps + " -t " + dur.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + " -movflags +faststart \"" + tmpOut + "\"";
                ff = Process.Start(new ProcessStartInfo(ffPath, args) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardError = true });
                try { ff.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
                var errText = new StringBuilder(); ff.ErrorDataReceived += (s, e) => { if (e.Data != null) lock (errText) errText.AppendLine(e.Data); }; ff.BeginErrorReadLine();
                var stdin = ff.StandardInput.BaseStream;
                for (int f = 0; f < j.Frames; f++) {
                    if (j.Cancel) throw new Exception("Stopped.");
                    j.Frame = f + 1; j.Phase = "Rendering frames…";
                    double t = f / (double)fps;
                    cdp.Call("Runtime.evaluate", "{\"expression\":\"EXAPI.seekAsync(" + t.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture) + ")\",\"awaitPromise\":true}");
                    string shot = cdp.Call("Page.captureScreenshot", "{\"format\":\"jpeg\",\"quality\":93,\"optimizeForSpeed\":true}");
                    int a = shot.IndexOf("\"data\":\""); if (a < 0) throw new Exception("A frame couldn't be captured.");
                    a += 8; int b = shot.IndexOf('"', a);
                    byte[] img = Convert.FromBase64String(shot.Substring(a, b - a));
                    stdin.Write(img, 0, img.Length);
                }
                j.Phase = "Encoding the MP4…";
                stdin.Close(); ff.WaitForExit();
                if (ff.ExitCode != 0) throw new Exception("ffmpeg failed: " + errText.ToString().Trim().Split('\n').LastOrDefault());
                if (File.Exists(outFile)) File.Delete(outFile); File.Move(tmpOut, outFile);
                j.File = outName; j.Phase = "Done";
            }
        } catch (Exception e) { j.Error = (e.InnerException ?? e).Message; j.Phase = "Failed"; }
        finally {
            j.Done = true;
            try { if (ff != null && !ff.HasExited) ff.Kill(); } catch { }
            try { if (edge != null && !edge.HasExited) edge.Kill(); } catch { }
            new Thread(() => { Thread.Sleep(3000); try { Directory.Delete(profile, true); } catch { } }) { IsBackground = true }.Start();
        }
    }

    /* Minimal Chrome DevTools Protocol client: one request at a time, events ignored. */
    sealed class Cdp : IDisposable
    {
        readonly ClientWebSocket ws = new ClientWebSocket(); int next = 0;
        public Cdp(string url) { ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(30); ws.ConnectAsync(new Uri(url), CancellationToken.None).Wait(10000); }
        public string Call(string method, string paramsJson)
        {
            int id = ++next;
            var msg = Encoding.UTF8.GetBytes("{\"id\":" + id + ",\"method\":\"" + method + "\",\"params\":" + paramsJson + "}");
            ws.SendAsync(new ArraySegment<byte>(msg), WebSocketMessageType.Text, true, CancellationToken.None).Wait();
            var buf = new byte[1 << 20];
            while (true) {
                var ms = new MemoryStream(); WebSocketReceiveResult r;
                do {
                    var task = ws.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None);
                    if (!task.Wait(120000)) throw new Exception("The renderer stopped responding.");
                    r = task.Result; if (r.MessageType == WebSocketMessageType.Close) throw new Exception("The renderer closed.");
                    ms.Write(buf, 0, r.Count);
                } while (!r.EndOfMessage);
                string text = Encoding.UTF8.GetString(ms.ToArray());
                if (text.StartsWith("{\"id\":" + id + ",") || text.StartsWith("{\"id\":" + id + "}")) {
                    if (text.Contains("\"error\":{") && !text.Contains("\"result\"")) throw new Exception(method + " failed: " + text.Substring(0, Math.Min(200, text.Length)));
                    return text;
                }
            }
        }
        public void Dispose() { try { ws.Dispose(); } catch { } }
    }
}
