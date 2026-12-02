// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Web page reader for chat mode: fetches a public web page and returns its readable text.
// Refuses addresses on this computer or the local network, so a web page can't make the AI reach private devices.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

static partial class OllamaChat
{
    static void WebApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/web/fetch") {
            string url = req.QueryString["url"] ?? "";
            try { Send(res, Json.Serialize(FetchPage(url)), "application/json"); }
            catch (Exception e) { res.StatusCode = 502; Send(res, Json.Serialize(new Dictionary<string, object> { { "error", e.Message } }), "application/json"); }
            return;
        }
        res.StatusCode = 404;
    }

    static bool IsPublicAddress(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return false;
        if (ip.AddressFamily == AddressFamily.InterNetworkV6) {
            if (ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.Equals(IPAddress.IPv6Loopback)) return false;
            if (ip.IsIPv4MappedToIPv6) return IsPublicAddress(ip.MapToIPv4());
            var b6 = ip.GetAddressBytes(); if ((b6[0] & 0xFE) == 0xFC) return false;   // unique local fc00::/7
            return true;
        }
        var b = ip.GetAddressBytes();
        if (b[0] == 10 || b[0] == 127 || b[0] == 0) return false;
        if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return false;
        if (b[0] == 192 && b[1] == 168) return false;
        if (b[0] == 169 && b[1] == 254) return false;
        if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return false;   // carrier-grade NAT
        if (b[0] >= 224) return false;
        return true;
    }

    static Dictionary<string, object> FetchPage(string url)
    {
        Uri u;
        if (!Uri.TryCreate(url, UriKind.Absolute, out u) || (u.Scheme != "http" && u.Scheme != "https")) throw new Exception("Only http(s) web addresses can be read.");
        for (int hop = 0; hop < 5; hop++) {
            var addrs = Dns.GetHostAddresses(u.DnsSafeHost);
            if (addrs.Length == 0 || addrs.Any(a => !IsPublicAddress(a))) throw new Exception("That address points to this computer or a private network, which Intern doesn't read.");
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var r = (HttpWebRequest)WebRequest.Create(u);
            r.AllowAutoRedirect = false; r.Timeout = 20000; r.ReadWriteTimeout = 20000;
            r.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Intern/0.3 (+https://github.com/the-potential-dropout/intern)";
            r.Accept = "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5";
            r.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            HttpWebResponse resp;
            try { resp = (HttpWebResponse)r.GetResponse(); } catch (WebException we) { resp = we.Response as HttpWebResponse; if (resp == null) throw new Exception("Couldn't reach the page: " + we.Message); }
            using (resp) {
                int code = (int)resp.StatusCode;
                if (code >= 300 && code < 400 && resp.Headers["Location"] != null) { u = new Uri(u, resp.Headers["Location"]); continue; }
                if (code >= 400) throw new Exception("The page answered with error " + code + ".");
                string type = resp.ContentType ?? "";
                if (!(type.Contains("html") || type.Contains("text") || type.Contains("json") || type.Contains("xml"))) throw new Exception("That link isn't a web page (" + type + ").");
                var ms = new MemoryStream(); var buf = new byte[65536]; int n; var s = resp.GetResponseStream();
                while ((n = s.Read(buf, 0, buf.Length)) > 0 && ms.Length < 3000000) ms.Write(buf, 0, n);
                var enc = Encoding.UTF8;
                try { if (!string.IsNullOrEmpty(resp.CharacterSet)) enc = Encoding.GetEncoding(resp.CharacterSet.Trim('"')); } catch { }
                string html = enc.GetString(ms.ToArray());
                string title = Regex.Match(html, @"<title[^>]*>([\s\S]*?)</title>", RegexOptions.IgnoreCase).Groups[1].Value;
                return new Dictionary<string, object> { { "url", u.ToString() }, { "title", WebUtility.HtmlDecode(title).Trim() }, { "text", type.Contains("html") ? HtmlToText(html) : html } };
            }
        }
        throw new Exception("Too many redirects.");
    }

    static string HtmlToText(string html)
    {
        html = Regex.Replace(html, @"<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?</\1\s*>", " ", RegexOptions.IgnoreCase);
        html = Regex.Replace(html, @"<!--[\s\S]*?-->", " ");
        html = Regex.Replace(html, @"<(br|/p|/div|/li|/h[1-6]|/tr|/section|/article)[^>]*>", "\n", RegexOptions.IgnoreCase);
        html = Regex.Replace(html, @"<li[^>]*>", "\n- ", RegexOptions.IgnoreCase);
        html = Regex.Replace(html, @"<h([1-6])[^>]*>", m => "\n" + new string('#', int.Parse(m.Groups[1].Value)) + " ", RegexOptions.IgnoreCase);
        html = Regex.Replace(html, @"<[^>]+>", " ");
        html = WebUtility.HtmlDecode(html);
        html = Regex.Replace(html, @"[ \t ]+", " ");
        html = Regex.Replace(html, @"\s*\n\s*", "\n");
        html = Regex.Replace(html, @"\n{3,}", "\n\n").Trim();
        return html.Length > 60000 ? html.Substring(0, 60000) : html;
    }
}
