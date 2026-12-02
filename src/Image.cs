// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Image generation: runs stable-diffusion.cpp (sd-cli.exe) with Z-Image Turbo on this computer, one image at a time.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

static partial class OllamaChat
{
    static string ImgRoot { get { return Path.Combine(Root, "imagegen"); } }
    static string ImagesDir { get { var d = Path.Combine(Root, "images"); Directory.CreateDirectory(d); return d; } }
    static readonly object ImgLock = new object();
    static readonly Dictionary<string, Dictionary<string, object>> imgJobs = new Dictionary<string, Dictionary<string, object>>();
    static readonly Queue<string> imgQueue = new Queue<string>();
    static bool imgWorker;

    static string FindFile(string dir, string pattern)
    {
        try { return Directory.Exists(dir) ? Directory.GetFiles(dir, pattern, SearchOption.AllDirectories).OrderBy(f => f.Length).FirstOrDefault() : null; } catch { return null; }
    }
    static Dictionary<string, string> ImgParts()
    {
        var m = Path.Combine(ImgRoot, "models");
        return new Dictionary<string, string> {
            { "engine", FindFile(Path.Combine(ImgRoot, "bin"), "sd-cli.exe") ?? FindFile(Path.Combine(ImgRoot, "bin"), "sd.exe") },
            { "model", FindFile(m, "z_image_turbo*.gguf") },
            { "textEncoder", FindFile(m, "qwen3-4b*.gguf") },
            { "vae", FindFile(m, "ae.safetensors") } };
    }

    static void ImageApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/image/status") {
            var parts = ImgParts(); int queued; bool running;
            lock (ImgLock) { queued = imgQueue.Count; running = imgJobs.Values.Any(j => (string)j["status"] == "running"); }
            Send(res, Json.Serialize(new Dictionary<string, object> {
                { "installed", parts.Values.All(v => v != null) }, { "missing", parts.Where(kv => kv.Value == null).Select(kv => kv.Key).ToList() },
                { "model", parts["model"] != null ? Path.GetFileName(parts["model"]) : null }, { "queued", queued }, { "running", running }, { "folder", ImagesDir } }), "application/json");
            return;
        }
        if (path == "/api/image/generate" && req.HttpMethod == "POST") {
            string body; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) body = r.ReadToEnd();
            var a = Json.Deserialize<Dictionary<string, object>>(body);
            string prompt = (a.ContainsKey("prompt") ? a["prompt"] + "" : "").Trim();
            if (prompt.Length == 0) { res.StatusCode = 400; return; }
            int w = Clamp(a, "width", 768, 256, 1536), h = Clamp(a, "height", 768, 256, 1536), steps = Clamp(a, "steps", 8, 1, 50);
            long seed = a.ContainsKey("seed") && a["seed"] != null ? Convert.ToInt64(a["seed"]) : new Random().Next(1, int.MaxValue);
            string id = DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N").Substring(0, 6);
            var job = new Dictionary<string, object> { { "id", id }, { "status", "queued" }, { "prompt", prompt }, { "width", w - w % 64 }, { "height", h - h % 64 },
                { "steps", steps }, { "seed", seed }, { "step", 0 }, { "created", DateTime.Now.ToString("o") } };
            lock (ImgLock) { imgJobs[id] = job; imgQueue.Enqueue(id); if (!imgWorker) { imgWorker = true; new Thread(ImageWorker) { IsBackground = true }.Start(); } }
            Send(res, Json.Serialize(new Dictionary<string, object> { { "id", id } }), "application/json");
            return;
        }
        if (path == "/api/image/job") {
            Dictionary<string, object> j; lock (ImgLock) imgJobs.TryGetValue(req.QueryString["id"] ?? "", out j);
            if (j == null) { res.StatusCode = 404; return; }
            lock (ImgLock) Send(res, Json.Serialize(j), "application/json");
            return;
        }
        if (path == "/api/image/reveal" && req.HttpMethod == "POST") {
            string name = Path.GetFileName(req.QueryString["file"] ?? ""), f = Path.Combine(ImagesDir, name);
            if (name.Length > 0 && File.Exists(f)) Process.Start("explorer.exe", "/select,\"" + f + "\""); else Process.Start("explorer.exe", "\"" + ImagesDir + "\"");
            res.StatusCode = 204; return;
        }
        res.StatusCode = 404;
    }
    static int Clamp(Dictionary<string, object> a, string k, int def, int lo, int hi)
    {
        int v; if (!a.ContainsKey(k) || a[k] == null || !int.TryParse(a[k].ToString(), out v)) v = def;
        return Math.Max(lo, Math.Min(hi, v));
    }

    static void ImageWorker()
    {
        while (true) {
            string id; Dictionary<string, object> job;
            lock (ImgLock) { if (imgQueue.Count == 0) { imgWorker = false; return; } id = imgQueue.Dequeue(); job = imgJobs[id]; job["status"] = "running"; }
            try { RunImageJob(job); }
            catch (Exception e) { lock (ImgLock) { job["status"] = "error"; job["error"] = e.Message; } Log("image failed: " + e); }
        }
    }

    static void RunImageJob(Dictionary<string, object> job)
    {
        var p = ImgParts();
        if (p.Values.Any(v => v == null)) throw new Exception("Image generation isn't installed. Missing: " + string.Join(", ", p.Where(kv => kv.Value == null).Select(kv => kv.Key)));
        string outFile = Path.Combine(ImagesDir, (string)job["id"] + ".png");
        string prompt = ((string)job["prompt"]).Replace("\"", "'").Replace("\r", " ").Replace("\n", " ").TrimEnd('\\');
        string args = string.Format("--diffusion-model \"{0}\" --llm \"{1}\" --vae \"{2}\" -p \"{3}\" --cfg-scale 1.0 --steps {4} -W {5} -H {6} -s {7} --offload-to-cpu --flash-attn off,diffusion=on -o \"{8}\"",
            p["model"], p["textEncoder"], p["vae"], prompt, job["steps"], job["width"], job["height"], job["seed"], outFile);
        var psi = new ProcessStartInfo(p["engine"], args) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Path.GetDirectoryName(p["engine"]) };
        var log = new StringBuilder();
        var stepRe = new Regex(@"(\d+)/(\d+)");
        Action<string> onLine = line => {
            if (line == null) return;
            lock (log) { log.AppendLine(line); if (log.Length > 20000) log.Remove(0, 10000); }
            foreach (Match mm in stepRe.Matches(line)) {
                int a, b; if (int.TryParse(mm.Groups[1].Value, out a) && int.TryParse(mm.Groups[2].Value, out b) && b == (int)job["steps"] && a <= b) lock (ImgLock) job["step"] = a;
            }
            if (line.Contains("decod")) lock (ImgLock) job["phase"] = "Finishing";
            else if (line.Contains("sampling")) lock (ImgLock) job["phase"] = "Drawing";
            else if (line.Contains("load")) lock (ImgLock) job["phase"] = "Loading the image model";
        };
        var sw = Stopwatch.StartNew();
        using (var proc = Process.Start(psi)) {
            // sd-cli draws its progress bar with carriage returns, so read characters, not lines.
            var t1 = new Thread(() => ReadSplit(proc.StandardOutput, onLine)) { IsBackground = true }; t1.Start();
            var t2 = new Thread(() => ReadSplit(proc.StandardError, onLine)) { IsBackground = true }; t2.Start();
            if (!proc.WaitForExit(30 * 60 * 1000)) { try { proc.Kill(); } catch { } throw new Exception("Image generation took longer than 30 minutes and was stopped."); }
            t1.Join(2000); t2.Join(2000);
        }
        File.AppendAllText(Path.Combine(LogDir, "imagegen.log"), DateTime.Now.ToString("s") + " " + job["id"] + Environment.NewLine + log + Environment.NewLine);
        if (!File.Exists(outFile)) {
            string tail; lock (log) { var s = log.ToString().Trim(); tail = s.Length > 400 ? s.Substring(s.Length - 400) : s; }
            throw new Exception("The image engine stopped without an image. " + (tail.Contains("out of memory") ? "The graphics card ran out of memory; close other apps and try a smaller size." : tail));
        }
        lock (ImgLock) { job["status"] = "done"; job["file"] = Path.GetFileName(outFile); job["url"] = "/gen/" + Path.GetFileName(outFile); job["seconds"] = Math.Round(sw.Elapsed.TotalSeconds); job["step"] = job["steps"]; }
    }
    static void ReadSplit(StreamReader r, Action<string> onLine)
    {
        var sb = new StringBuilder(); int c;
        try {
            while ((c = r.Read()) >= 0) {
                if (c == '\r' || c == '\n') { if (sb.Length > 0) { onLine(sb.ToString()); sb.Clear(); } }
                else sb.Append((char)c);
            }
            if (sb.Length > 0) onLine(sb.ToString());
        } catch { }
    }

    // Generated images are served to the window from the images folder.
    static bool ServeGenerated(HttpListenerResponse res, string path)
    {
        if (!path.StartsWith("/gen/")) return false;
        string name = Path.GetFileName(path), f = Path.Combine(ImagesDir, name);
        if (!name.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || !File.Exists(f)) { res.StatusCode = 404; return true; }
        byte[] b = File.ReadAllBytes(f); res.ContentType = "image/png"; res.Headers["Cache-Control"] = "max-age=31536000"; res.ContentLength64 = b.Length; res.OutputStream.Write(b, 0, b.Length);
        return true;
    }
}
