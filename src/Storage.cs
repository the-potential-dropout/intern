// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Storage report for the Models page (what is installed and how much disk it takes), plus the image engine installer.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Threading;

static partial class OllamaChat
{
    static long DirSize(string dir)
    {
        long total = 0;
        try {
            if (!Directory.Exists(dir)) return 0;
            var stack = new Stack<string>(); stack.Push(dir);
            while (stack.Count > 0) {
                var d = stack.Pop();
                try { foreach (var f in Directory.GetFiles(d)) try { total += new FileInfo(f).Length; } catch { } } catch { }
                try { foreach (var s in Directory.GetDirectories(d)) stack.Push(s); } catch { }
            }
        } catch { }
        return total;
    }
    static string FirstDir(params string[] dirs) { return dirs.FirstOrDefault(Directory.Exists); }

    static Dictionary<string, object> StorageReport()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string ollamaApp = FirstDir(Path.Combine(local, @"Programs\Ollama"), Path.Combine(pf, "Ollama"));
        string ollamaModels = Environment.GetEnvironmentVariable("OLLAMA_MODELS") ?? Path.Combine(home, @".ollama\models");
        string oc = FindOpenCode(); string ocDir = oc != null ? Path.GetDirectoryName(oc) : null;
        string lmsApp = FirstDir(Path.Combine(local, @"Programs\LM Studio"), Path.Combine(local, @"Programs\lm-studio"), Path.Combine(pf, "LM Studio"));
        string lmsModels = FirstDir(Path.Combine(home, @".lmstudio\models"), Path.Combine(home, @".cache\lm-studio\models"));
        var parts = new List<Dictionary<string, object>> {
            Part("Intern app", Root, DirSize(Root) - DirSize(Path.Combine(Root, "imagegen")) - DirSize(Path.Combine(Root, "profile"))),
            Part("Intern image engine + model", Path.Combine(Root, "imagegen"), DirSize(Path.Combine(Root, "imagegen"))),
            Part("Ollama app", ollamaApp, ollamaApp != null ? DirSize(ollamaApp) : 0),
            Part("Ollama models", ollamaModels, DirSize(ollamaModels)),
            Part("OpenCode", ocDir, ocDir != null && ocDir.Contains("WinGet") ? DirSize(ocDir) : (oc != null ? new FileInfo(oc).Length : 0)),
            Part("LM Studio app", lmsApp, lmsApp != null ? DirSize(lmsApp) : 0),
            Part("LM Studio models", lmsModels, lmsModels != null ? DirSize(lmsModels) : 0),
            Part("Loyal 6GB (model + engine)", LoyalDir, DirSize(LoyalDir)) };
        long free = 0, size = 0;
        try { var drive = new DriveInfo(Path.GetPathRoot(Root)); free = drive.AvailableFreeSpace; size = drive.TotalSize; } catch { }
        return new Dictionary<string, object> { { "parts", parts }, { "total", parts.Sum(x => (long)x["bytes"]) }, { "diskFree", free }, { "diskSize", size } };
    }
    static Dictionary<string, object> Part(string name, string path, long bytes)
    {
        return new Dictionary<string, object> { { "name", name }, { "path", path ?? "" }, { "bytes", Math.Max(0, bytes) }, { "installed", path != null && bytes > 0 } };
    }

    // ---------- image engine installer (stable-diffusion.cpp + Z-Image Turbo) ----------
    static volatile string imgInstallStatus = "idle"; static long imgInstallDone, imgInstallTotal; static string imgInstallError, imgInstallStep;
    static void StartImageInstall()
    {
        if (imgInstallStatus == "running") return;
        imgInstallStatus = "running"; imgInstallError = null; imgInstallDone = 0;
        new Thread(() => {
            try {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                // Latest stable-diffusion.cpp release for Windows (CUDA if an NVIDIA card is present, else Vulkan).
                bool nvidia = SystemInfo().ContainsKey("vramTotal");
                var rel = HttpJsonUA("https://api.github.com/repos/leejet/stable-diffusion.cpp/releases/latest");
                var assets = (rel["assets"] as System.Collections.ArrayList).Cast<Dictionary<string, object>>().ToList();
                Func<string, Dictionary<string, object>> find = pat => assets.FirstOrDefault(a => System.Text.RegularExpressions.Regex.IsMatch((string)a["name"], pat));
                var files = new List<Tuple<string, string, long>>();
                Action<Dictionary<string, object>, string> add = (a, to) => { if (a != null) files.Add(Tuple.Create((string)a["browser_download_url"], to, Convert.ToInt64(a["size"]))); };
                if (nvidia) { add(find(@"bin-win-cuda12-x64\.zip$"), "bin1.zip"); add(find(@"^cudart-sd-bin-win-cu12-x64\.zip$"), "bin2.zip"); }
                else add(find(@"bin-win-vulkan-x64\.zip$"), "bin1.zip");
                files.Add(Tuple.Create("https://huggingface.co/leejet/Z-Image-Turbo-GGUF/resolve/main/z_image_turbo-Q4_K.gguf", @"models\z_image_turbo-q4_k.gguf", 3860000000L));
                files.Add(Tuple.Create("https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf", @"models\qwen3-4b-instruct-q4_k_m.gguf", 2497281120L));
                files.Add(Tuple.Create("https://huggingface.co/Comfy-Org/z_image_turbo/resolve/main/split_files/vae/ae.safetensors", @"models\ae.safetensors", 335304388L));
                imgInstallTotal = files.Sum(f => f.Item3);
                string dir = ImgRoot; Directory.CreateDirectory(Path.Combine(dir, "models")); Directory.CreateDirectory(Path.Combine(dir, "downloads"));
                foreach (var f in files) {
                    string target = f.Item2.EndsWith(".zip") ? Path.Combine(dir, "downloads", f.Item2) : Path.Combine(dir, f.Item2);
                    imgInstallStep = Path.GetFileName(target);
                    if (File.Exists(target) && new FileInfo(target).Length >= f.Item3 * 0.98) { imgInstallDone += f.Item3; continue; }
                    long before = imgInstallDone;
                    using (var wc = new WebClient()) {
                        wc.Headers["User-Agent"] = "Intern";
                        wc.DownloadProgressChanged += (s, e) => imgInstallDone = before + e.BytesReceived;
                        wc.DownloadFileTaskAsync(new Uri(f.Item1), target + ".part").Wait();
                    }
                    if (File.Exists(target)) File.Delete(target); File.Move(target + ".part", target);
                    imgInstallDone = before + f.Item3;
                    if (target.EndsWith(".zip")) {
                        imgInstallStep = "Unpacking";
                        string binDir = Path.GetFullPath(Path.Combine(dir, "bin")); Directory.CreateDirectory(binDir);
                        using (var zip = System.IO.Compression.ZipFile.OpenRead(target))
                            foreach (var entry in zip.Entries) {
                                if (string.IsNullOrEmpty(entry.Name)) continue;
                                string dest = Path.GetFullPath(Path.Combine(binDir, entry.FullName));
                                if (!dest.StartsWith(binDir + "\\", StringComparison.OrdinalIgnoreCase)) continue;   // ignore unsafe paths in the archive
                                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                                System.IO.Compression.ZipFileExtensions.ExtractToFile(entry, dest, true);
                            }
                    }
                }
                try { Directory.Delete(Path.Combine(dir, "downloads"), true); } catch { }   // the zips aren't needed once unpacked
                imgInstallStatus = ImgParts().Values.All(v => v != null) ? "done" : "error";
                if (imgInstallStatus == "error") imgInstallError = "Some files are missing after installing.";
            } catch (Exception e) { imgInstallStatus = "error"; imgInstallError = (e.InnerException ?? e).Message; Log("image install failed: " + e); }
        }) { IsBackground = true }.Start();
    }
    static Dictionary<string, object> HttpJsonUA(string url)
    {
        var r = (HttpWebRequest)WebRequest.Create(url); r.UserAgent = "Intern"; r.Timeout = 20000;
        using (var res = r.GetResponse()) using (var sr = new StreamReader(res.GetResponseStream())) return Json.Deserialize<Dictionary<string, object>>(sr.ReadToEnd());
    }

    static void StorageApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/storage") { Send(res, Json.Serialize(StorageReport()), "application/json"); return; }
        if (path == "/api/image/install" && req.HttpMethod == "POST") { StartImageInstall(); res.StatusCode = 204; return; }
        if (path == "/api/image/install") {
            Send(res, Json.Serialize(new Dictionary<string, object> { { "status", imgInstallStatus }, { "done", imgInstallDone }, { "total", imgInstallTotal }, { "step", imgInstallStep }, { "error", imgInstallError } }), "application/json");
            return;
        }
        res.StatusCode = 404;
    }
}
