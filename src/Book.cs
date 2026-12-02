// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Audiobooks: saves finished episodes in the "audiobooks" folder and plays them back in the window.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;

static partial class OllamaChat
{
    static string BooksDir { get { var d = Path.Combine(Root, "audiobooks"); Directory.CreateDirectory(d); return d; } }

    static void BookApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/audiobook/save" && req.HttpMethod == "POST") {
            string name = SafeFileName(req.QueryString["name"] ?? "audiobook.wav");
            if (!name.EndsWith(".wav", StringComparison.OrdinalIgnoreCase)) name += ".wav";
            string target = Path.Combine(BooksDir, name), stem = Path.GetFileNameWithoutExtension(name);
            for (int n = 1; File.Exists(target); n++) target = Path.Combine(BooksDir, stem + " (" + n + ").wav");
            using (var f = File.Create(target)) req.InputStream.CopyTo(f);
            string file = Path.GetFileName(target);
            Send(res, Json.Serialize(new Dictionary<string, object> { { "name", file }, { "url", "/books/" + Uri.EscapeDataString(file) } }), "application/json");
            return;
        }
        if (path == "/api/audiobook/reveal" && req.HttpMethod == "POST") {
            string f = Path.Combine(BooksDir, Path.GetFileName(req.QueryString["file"] ?? ""));
            if (File.Exists(f)) Process.Start("explorer.exe", "/select,\"" + f + "\""); else Process.Start("explorer.exe", "\"" + BooksDir + "\"");
            res.StatusCode = 204; return;
        }
        res.StatusCode = 404;
    }

    // Streams an audiobook to the player, with byte ranges so you can skip around.
    static bool ServeBook(HttpListenerContext ctx, string path)
    {
        if (!path.StartsWith("/books/")) return false;
        var res = ctx.Response;
        string f = Path.Combine(BooksDir, Path.GetFileName(path));
        if (!f.EndsWith(".wav", StringComparison.OrdinalIgnoreCase) || !File.Exists(f)) { res.StatusCode = 404; return true; }
        using (var fs = File.OpenRead(f)) {
            long len = fs.Length, start = 0, end = len - 1;
            string range = ctx.Request.Headers["Range"];
            if (range != null && range.StartsWith("bytes=")) {
                var p = range.Substring(6).Split('-');
                long s2, e2;
                if (long.TryParse(p[0], out s2)) start = s2;
                if (p.Length > 1 && long.TryParse(p[1], out e2)) end = Math.Min(e2, len - 1);
                res.StatusCode = 206; res.Headers["Content-Range"] = "bytes " + start + "-" + end + "/" + len;
            }
            res.ContentType = "audio/wav"; res.Headers["Accept-Ranges"] = "bytes"; res.ContentLength64 = end - start + 1;
            fs.Seek(start, SeekOrigin.Begin);
            var buf = new byte[65536]; long left = end - start + 1; int n;
            try { while (left > 0 && (n = fs.Read(buf, 0, (int)Math.Min(buf.Length, left))) > 0) { res.OutputStream.Write(buf, 0, n); left -= n; } } catch { }
        }
        return true;
    }
}
