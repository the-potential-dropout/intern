// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Phone upload: scan a QR code, pick files on your phone, and they land in the chat.
// A tiny server on your Wi-Fi network (port 47823) that only accepts uploads carrying the one-time code from the QR.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

static partial class OllamaChat
{
    const int PhonePort = 47823;
    static TcpListener phoneListener;
    static string phoneToken;
    static DateTime phoneExpires;
    static readonly object PhoneLock = new object();
    static readonly List<Dictionary<string, object>> phoneFiles = new List<Dictionary<string, object>>();
    static string PhoneDir { get { var d = Path.Combine(Path.GetTempPath(), "Intern-phone"); Directory.CreateDirectory(d); return d; } }

    // ---------- API for the Intern window (localhost only) ----------
    static void PhoneApi(HttpListenerContext ctx, string path)
    {
        var req = ctx.Request; var res = ctx.Response;
        if (path == "/api/phone/start" && req.HttpMethod == "POST") {
            lock (PhoneLock) {
                if (phoneToken == null || DateTime.Now > phoneExpires) {
                    var b = new byte[12]; using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
                    phoneToken = Convert.ToBase64String(b).Replace('+', 'x').Replace('/', 'y').TrimEnd('=');
                }
                phoneExpires = DateTime.Now.AddMinutes(30);
            }
            string err = null;
            try { StartPhoneServer(); } catch (Exception e) { err = e.Message; }
            var ips = LanAddresses();
            Send(res, Json.Serialize(new Dictionary<string, object> {
                { "urls", ips.Select(ip => "http://" + ip + ":" + PhonePort + "/u/" + phoneToken).ToList() },
                { "error", err ?? (ips.Count == 0 ? "This computer isn't connected to a network your phone can reach." : null) } }), "application/json");
            return;
        }
        if (path == "/api/phone/files") {
            int since; int.TryParse(req.QueryString["since"], out since);
            lock (PhoneLock) Send(res, Json.Serialize(phoneFiles.Where(f => (int)f["seq"] > since).ToList()), "application/json");
            return;
        }
        if (path == "/api/phone/file") {
            Dictionary<string, object> f; lock (PhoneLock) f = phoneFiles.FirstOrDefault(x => (string)x["id"] == req.QueryString["id"]);
            if (f == null) { res.StatusCode = 404; return; }
            byte[] data = File.ReadAllBytes((string)f["path"]);
            res.ContentType = "application/octet-stream"; res.ContentLength64 = data.Length; res.OutputStream.Write(data, 0, data.Length);
            return;
        }
        res.StatusCode = 404;
    }

    static List<string> LanAddresses()
    {
        var list = new List<KeyValuePair<int, string>>();
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            string desc = (ni.Description + " " + ni.Name).ToLowerInvariant();
            if (desc.Contains("virtual") || desc.Contains("vethernet") || desc.Contains("hyper-v") || desc.Contains("vpn") || desc.Contains("tap") || desc.Contains("wsl")) continue;
            var props = ni.GetIPProperties();
            bool gateway = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
            foreach (var a in props.UnicastAddresses) {
                if (a.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                string ip = a.Address.ToString(); if (ip.StartsWith("169.254.")) continue;
                int score = (gateway ? 0 : 10) + (ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? 0 : 1);
                list.Add(new KeyValuePair<int, string>(score, ip));
            }
        }
        return list.OrderBy(k => k.Key).Select(k => k.Value).Distinct().ToList();
    }

    // ---------- the phone-facing server ----------
    static void StartPhoneServer()
    {
        lock (PhoneLock) {
            if (phoneListener != null) return;
            var l = new TcpListener(IPAddress.Any, PhonePort);
            l.Start();
            phoneListener = l;
        }
        new Thread(() => {
            while (true) {
                TcpClient c;
                try { c = phoneListener.AcceptTcpClient(); } catch { return; }
                ThreadPool.QueueUserWorkItem(_ => { try { HandlePhone(c); } catch { } finally { try { c.Close(); } catch { } } });
            }
        }) { IsBackground = true }.Start();
    }

    static void HandlePhone(TcpClient client)
    {
        client.ReceiveTimeout = 60000; client.SendTimeout = 60000;
        var s = client.GetStream();
        // Read the request head.
        var head = new MemoryStream(); int matched = 0;
        while (matched < 4) {
            int b = s.ReadByte(); if (b < 0) return;
            head.WriteByte((byte)b);
            matched = (b == (matched % 2 == 0 ? '\r' : '\n')) ? matched + 1 : (b == '\r' ? 1 : 0);
            if (head.Length > 16384) { Reply(s, 431, "text/plain", "Too large"); return; }
        }
        var lines = Encoding.ASCII.GetString(head.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.None);
        var first = lines[0].Split(' '); if (first.Length < 2) return;
        string method = first[0], target = first[1];
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var ln in lines.Skip(1)) { int i = ln.IndexOf(':'); if (i > 0) headers[ln.Substring(0, i).Trim()] = ln.Substring(i + 1).Trim(); }
        string pathOnly = target.Split('?')[0];
        string query = target.Contains("?") ? target.Substring(target.IndexOf('?') + 1) : "";

        string token; DateTime exp; lock (PhoneLock) { token = phoneToken; exp = phoneExpires; }
        bool valid = token != null && DateTime.Now < exp;
        if (method == "GET" && valid && pathOnly == "/u/" + token) { Reply(s, 200, "text/html; charset=utf-8", PhonePage(token)); return; }
        if (method == "GET" && pathOnly == "/logo.png") { var f = Path.Combine(Root, "logo.png"); if (File.Exists(f)) { ReplyBytes(s, 200, "image/png", File.ReadAllBytes(f)); return; } }
        if (method == "POST" && valid && pathOnly == "/u/" + token + "/upload") {
            long len; if (!headers.ContainsKey("Content-Length") || !long.TryParse(headers["Content-Length"], out len)) { Reply(s, 411, "text/plain", "Length required"); return; }
            if (len > 500L * 1024 * 1024) { Reply(s, 413, "text/plain", "File too large (max 500 MB)"); return; }
            string name = "phone-file";
            foreach (var kv in query.Split('&')) { var p = kv.Split('='); if (p.Length == 2 && p[0] == "name") name = Uri.UnescapeDataString(p[1].Replace('+', ' ')); }
            name = SafeFileName(name);
            if (headers.ContainsKey("Expect") && headers["Expect"].ToLowerInvariant().Contains("100-continue")) { var c = Encoding.ASCII.GetBytes("HTTP/1.1 100 Continue\r\n\r\n"); s.Write(c, 0, c.Length); }
            string id = Guid.NewGuid().ToString("N"), file = Path.Combine(PhoneDir, id + Path.GetExtension(name));
            using (var fs = File.Create(file)) {
                var buf = new byte[65536]; long left = len;
                while (left > 0) { int n = s.Read(buf, 0, (int)Math.Min(buf.Length, left)); if (n <= 0) break; fs.Write(buf, 0, n); left -= n; }
                if (left > 0) { fs.Close(); File.Delete(file); return; }
            }
            lock (PhoneLock) phoneFiles.Add(new Dictionary<string, object> { { "id", id }, { "name", name }, { "size", len }, { "path", file }, { "seq", phoneFiles.Count + 1 },
                { "type", headers.ContainsKey("Content-Type") ? headers["Content-Type"] : "" } });
            Reply(s, 200, "application/json", "{\"ok\":true}");
            return;
        }
        Reply(s, valid ? 404 : 403, "text/html; charset=utf-8", "<meta name=viewport content='width=device-width'><body style='font:16px system-ui;padding:24px'><h3>This upload link has expired</h3><p>Open Intern on your computer and scan the QR code again.</p>");
    }

    static void Reply(Stream s, int code, string type, string body) { ReplyBytes(s, code, type, Encoding.UTF8.GetBytes(body)); }
    static void ReplyBytes(Stream s, int code, string type, byte[] body)
    {
        var h = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " " + (code == 200 ? "OK" : "Error") + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length +
            "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
        s.Write(h, 0, h.Length); s.Write(body, 0, body.Length); s.Flush();
    }

    static string PhonePage(string token)
    {
        return @"<!doctype html><html><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Send to Intern</title><style>
body{margin:0;font:16px/1.5 -apple-system,system-ui,sans-serif;background:#1f1f1d;color:#ecebe7;padding:24px 18px}
.head{display:flex;align-items:center;gap:12px;margin-bottom:18px}.head img{width:44px;height:44px;border-radius:12px}h1{font-size:22px;margin:0}
p{color:#a5a29b;margin:0 0 18px}label.pick{display:block;text-align:center;background:#5cbfa5;color:#10211c;font-weight:700;padding:18px;border-radius:16px;font-size:18px}
input{display:none}.row{display:flex;gap:10px;margin-top:10px}.row label{flex:1;text-align:center;border:1px solid #46453f;padding:14px;border-radius:14px;font-weight:600}
ul{list-style:none;padding:0;margin:22px 0 0}li{background:#2a2a27;border:1px solid #363632;border-radius:12px;padding:12px 14px;margin-bottom:8px}
.n{font-weight:600;word-break:break-all}.bar{height:6px;background:#363632;border-radius:4px;margin-top:8px;overflow:hidden}.bar i{display:block;height:100%;width:0;background:#5cbfa5}
.ok{color:#5cbfa5}.err{color:#e07a66}small{color:#77746e;display:block;margin-top:26px;text-align:center}</style></head><body>
<div class=head><img src=/logo.png alt=''><h1>Send to Intern</h1></div>
<p>Pick photos, PDFs or any files. They appear in the chat on your computer.</p>
<label class=pick>Choose files<input id=f type=file multiple></label>
<div class=row><label>Take photo<input id=c type=file accept='image/*' capture=environment></label><label>Photos<input id=p type=file accept='image/*,video/*' multiple></label></div>
<ul id=list></ul><small>Only works on your Wi-Fi, with this one-time link.</small>
<script>
const T=" + "'" + token + "'" + @";
function send(files){for(const f of files){const li=document.createElement('li');li.innerHTML='<div class=n></div><div class=bar><i></i></div><div class=s>Sending…</div>';li.querySelector('.n').textContent=f.name;list.prepend(li);
const x=new XMLHttpRequest();x.open('POST','/u/'+T+'/upload?name='+encodeURIComponent(f.name));x.setRequestHeader('Content-Type',f.type||'application/octet-stream');
x.upload.onprogress=e=>{if(e.lengthComputable)li.querySelector('i').style.width=(e.loaded/e.total*100)+'%'};
x.onload=()=>{const s=li.querySelector('.s');if(x.status==200){s.textContent='✓ In the chat on your computer';s.className='s ok';li.querySelector('i').style.width='100%'}else{s.textContent='Failed: '+x.responseText;s.className='s err'}};
x.onerror=()=>{const s=li.querySelector('.s');s.textContent='Failed: check you are on the same Wi-Fi';s.className='s err'};x.send(f)}}
for(const id of ['f','c','p'])document.getElementById(id).onchange=e=>{send(e.target.files);e.target.value=''};
</script></body></html>";
    }
}
