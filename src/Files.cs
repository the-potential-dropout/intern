// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// File conversion: PDF in (page images + text, via Windows' built-in PDF renderer and OCR), PDF out (via Edge).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using Windows.Data.Pdf;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

static partial class OllamaChat
{
    const int PdfImageWidth = 1280;

    static void FilesApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/pdf/read" && req.HttpMethod == "POST") {
            byte[] pdf; using (var ms = new MemoryStream()) { req.InputStream.CopyTo(ms); pdf = ms.ToArray(); }
            int maxImages; if (!int.TryParse(req.QueryString["images"], out maxImages)) maxImages = 20;
            try { Send(res, Json.Serialize(ReadPdf(pdf, maxImages)), "application/json"); }
            catch (Exception e) {
                res.StatusCode = 422;
                string msg = e.InnerException != null ? e.InnerException.Message : e.Message;
                Send(res, Json.Serialize(new Dictionary<string, object> { { "error", "Couldn't read this PDF (" + msg.Trim() + "). It may be password-protected or damaged." } }), "application/json");
            }
            return;
        }
        if (path == "/api/save" && req.HttpMethod == "POST") {
            // Save a file the model produced into the user's Downloads folder, then show it in File Explorer.
            string name = SafeFileName(req.QueryString["name"] ?? "intern-file.txt");
            string dir = DownloadsFolder(); Directory.CreateDirectory(dir);
            string target = Path.Combine(dir, name);
            string stem = Path.GetFileNameWithoutExtension(name), ext = Path.GetExtension(name);
            for (int n = 1; File.Exists(target); n++) target = Path.Combine(dir, stem + " (" + n + ")" + ext);
            using (var f = File.Create(target)) req.InputStream.CopyTo(f);
            if (req.QueryString["reveal"] != "0") Process.Start("explorer.exe", "/select,\"" + target + "\"");
            Send(res, Json.Serialize(new Dictionary<string, object> { { "path", target }, { "name", Path.GetFileName(target) } }), "application/json");
            return;
        }
        if (path == "/api/vendor/mermaid" && req.HttpMethod == "POST") {
            // Optional diagram support: the open-source Mermaid library (MIT), downloaded once when you click Install.
            try {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                string dir = Path.Combine(Root, "vendor"); Directory.CreateDirectory(dir);
                string tmp = Path.Combine(dir, "mermaid.min.js.part");
                using (var wc = new WebClient()) wc.DownloadFile("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js", tmp);
                if (new FileInfo(tmp).Length < 100000) throw new Exception("download was incomplete");
                string dest = Path.Combine(dir, "mermaid.min.js"); if (File.Exists(dest)) File.Delete(dest); File.Move(tmp, dest);
                res.StatusCode = 204;
            } catch (Exception e) { res.StatusCode = 502; Send(res, Json.Serialize(new Dictionary<string, object> { { "error", e.Message } }), "application/json"); }
            return;
        }
        if (path == "/api/pdf/make" && req.HttpMethod == "POST") {
            string html; using (var r = new StreamReader(req.InputStream, Encoding.UTF8)) html = r.ReadToEnd();
            try {
                byte[] pdf = HtmlToPdf(html);
                res.ContentType = "application/pdf"; res.ContentLength64 = pdf.Length; res.OutputStream.Write(pdf, 0, pdf.Length);
            } catch (Exception e) { res.StatusCode = 500; Send(res, Json.Serialize(new Dictionary<string, object> { { "error", e.Message } }), "application/json"); }
            return;
        }
        res.StatusCode = 404;
    }

    // Each page -> JPEG image (for the model's vision) + recognized text.
    static Dictionary<string, object> ReadPdf(byte[] bytes, int maxImages)
    {
        var src = new InMemoryRandomAccessStream();
        var w = new DataWriter(src); w.WriteBytes(bytes); Done(w.StoreAsync()); w.DetachStream();
        src.Seek(0);
        var doc = Done(PdfDocument.LoadFromStreamAsync(src));
        var ocr = OcrEngine.TryCreateFromUserProfileLanguages() ?? OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language("en-US"));
        var pages = new List<Dictionary<string, object>>();
        for (uint i = 0; i < doc.PageCount; i++) {
            using (var page = doc.GetPage(i)) {
                var img = new InMemoryRandomAccessStream();
                var opts = new PdfPageRenderOptions { BitmapEncoderId = BitmapEncoder.JpegEncoderId };
                if (page.Size.Width > 0) {
                    opts.DestinationWidth = PdfImageWidth;
                    opts.DestinationHeight = (uint)Math.Round(page.Size.Height * PdfImageWidth / page.Size.Width);
                }
                Done(page.RenderToStreamAsync(img, opts));

                string text = "";
                if (ocr != null) {
                    img.Seek(0);
                    var dec = Done(BitmapDecoder.CreateAsync(img));
                    var bmp = Done(dec.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied));
                    var result = Done(ocr.RecognizeAsync(bmp));
                    text = string.Join("\n", result.Lines.Select(l => l.Text));
                }
                var entry = new Dictionary<string, object> { { "page", i + 1 }, { "text", text } };
                if (i < maxImages) {
                    var data = new byte[img.Size];
                    var rd = new DataReader(img.GetInputStreamAt(0)); Done(rd.LoadAsync((uint)img.Size)); rd.ReadBytes(data);
                    entry["image"] = Convert.ToBase64String(data);
                }
                pages.Add(entry);
            }
        }
        return new Dictionary<string, object> { { "pageCount", (int)doc.PageCount }, { "pages", pages } };
    }

    // Wait for a Windows async operation without needing the full Windows SDK.
    static void WaitInfo(IAsyncInfo op)
    {
        while (op.Status == AsyncStatus.Started) System.Threading.Thread.Sleep(3);
        if (op.Status == AsyncStatus.Error) throw new Exception(op.ErrorCode != null ? op.ErrorCode.Message : "Windows operation failed");
        if (op.Status == AsyncStatus.Canceled) throw new Exception("Cancelled");
    }
    static T Done<T>(IAsyncOperation<T> op) { WaitInfo(op); return op.GetResults(); }
    static void Done(IAsyncAction op) { WaitInfo(op); op.GetResults(); }

    static byte[] HtmlToPdf(string html)
    {
        string edge = FindEdge(); if (edge == null) throw new Exception("Microsoft Edge is needed to make PDFs.");
        string dir = Path.Combine(Path.GetTempPath(), "OllamaChatPdf_" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try {
            string inFile = Path.Combine(dir, "doc.html"), outFile = Path.Combine(dir, "doc.pdf");
            File.WriteAllText(inFile, html, new UTF8Encoding(false));
            var p = Process.Start(new ProcessStartInfo(edge,
                "--headless=new --disable-gpu --no-first-run --no-pdf-header-footer --user-data-dir=\"" + Path.Combine(dir, "p") + "\" " +
                "--print-to-pdf=\"" + outFile + "\" \"" + new Uri(inFile).AbsoluteUri + "\"") { UseShellExecute = false, CreateNoWindow = true });
            p.WaitForExit(60000);
            for (int i = 0; i < 20 && !File.Exists(outFile); i++) System.Threading.Thread.Sleep(250);
            if (!File.Exists(outFile)) throw new Exception("Edge didn't produce a PDF.");
            return File.ReadAllBytes(outFile);
        } finally { try { Directory.Delete(dir, true); } catch { } }
    }

    [System.Runtime.InteropServices.DllImport("shell32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)]
    static extern int SHGetKnownFolderPath([System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out string path);

    static string DownloadsFolder()
    {
        string p;
        if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out p) == 0 && !string.IsNullOrEmpty(p)) return p;
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
    }

    static string SafeFileName(string name)
    {
        name = Path.GetFileName(name.Replace('/', '\\'));
        foreach (char c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '-');
        name = name.Trim().TrimStart('.');
        if (name.Length > 120) name = name.Substring(0, 100) + Path.GetExtension(name);
        return string.IsNullOrEmpty(name) ? "intern-file.txt" : name;
    }

    static string FindEdge()
    {
        foreach (var p in new[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe") })
            if (File.Exists(p)) return p;
        return null;
    }
}
