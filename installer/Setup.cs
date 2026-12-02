// Copyright (c) 2026 The Potential Dropout. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Intern-Setup.exe: a small installer. It downloads the latest Intern release from GitHub, installs it for the
// current user (no admin rights needed) in %LOCALAPPDATA%\Programs\Intern, adds Desktop and Start menu shortcuts
// and an entry in Settings → Apps for uninstalling. Upgrading keeps your chats, memory and settings.
// Build: powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Setup
{
    const string Repo = "the-potential-dropout/intern";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Intern";
    static string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Intern");
    // Your data inside the app folder: never touched by an upgrade, and only removed on uninstall if you say so.
    static readonly string[] UserData = { "chats", "memory.json", "intern-settings.json", "images", "audiobooks", "imagegen", "profile", "logs", "vendor", "plugins" };

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        int di = Array.IndexOf(args, "/dir"); if (di >= 0 && di + 1 < args.Length) Dir = Path.GetFullPath(args[di + 1]);
        if (args.Contains("/uninstall")) return Uninstall(args.Contains("/quiet"));
        if (args.Contains("/silent")) {   // unattended install: Intern-Setup.exe /silent [/dir <folder>] [/noshortcuts]; progress goes to install.log
            string log = Path.Combine(Path.GetTempPath(), "intern-setup.log");
            try { var gate = new object(); string v = Install((t, p) => { lock (gate) { try { File.AppendAllText(log, t + Environment.NewLine); } catch { } } }, !args.Contains("/noshortcuts"), !args.Contains("/noshortcuts")); File.AppendAllText(log, "OK " + v + Environment.NewLine); return 0; }
            catch (Exception e) { File.AppendAllText(log, "FAILED " + e.Message + Environment.NewLine); return 1; }
        }
        Application.Run(new SetupForm());
        return 0;
    }

    // ---------- install ----------
    class SetupForm : Form
    {
        readonly Label status = new Label { AutoSize = false, Height = 40, Dock = DockStyle.Top, Padding = new Padding(0, 6, 0, 0) };
        readonly ProgressBar bar = new ProgressBar { Dock = DockStyle.Top, Height = 14 };
        readonly Button go = new Button { Text = "Install", Width = 110, Height = 32 };
        readonly CheckBox desktop = new CheckBox { Text = "Add a Desktop shortcut", Checked = true, AutoSize = true };
        readonly CheckBox launch = new CheckBox { Text = "Open Intern when done", Checked = true, AutoSize = true };
        readonly LinkLabel ollama = new LinkLabel { AutoSize = true, Visible = false };
        bool done;

        public SetupForm()
        {
            Text = "Install Intern"; FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(520, 310); Font = new Font("Segoe UI", 9.5f); BackColor = Color.White; Padding = new Padding(22);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            var title = new Label { Text = "Intern", Font = new Font("Segoe UI Semibold", 18f), AutoSize = true, Location = new Point(22, 18) };
            var sub = new Label { Text = "Your private AI workspace and coding agent, running on your own computer.\r\nInstalls for you only, in " + Dir + ". No admin rights needed.", AutoSize = false, Size = new Size(476, 48), Location = new Point(24, 58), ForeColor = Color.FromArgb(90, 90, 90) };
            var box = new Panel { Location = new Point(24, 112), Size = new Size(472, 60) };
            box.Controls.Add(status); box.Controls.Add(bar);
            desktop.Location = new Point(24, 182); launch.Location = new Point(24, 206);
            ollama.Location = new Point(24, 234);
            var terms = new LinkLabel { AutoSize = true, Location = new Point(24, 258), Text = "By installing, you agree to the Terms of Use and the License (free for noncommercial use)." };
            terms.LinkArea = new LinkArea(terms.Text.IndexOf("Terms of Use"), "Terms of Use and the License".Length);
            terms.LinkClicked += (s2, e2) => Process.Start("https://github.com/" + Repo + "/blob/main/TERMS.md");
            terms.MaximumSize = new Size(350, 0);
            go.Location = new Point(386, 262);
            Controls.AddRange(new Control[] { title, sub, box, desktop, launch, ollama, terms, go });
            status.Text = "Ready to download and install the latest version.";
            go.Click += (s, e) => { if (done) { Close(); return; } go.Enabled = false; desktop.Enabled = launch.Enabled = false; new Thread(Run) { IsBackground = true }.Start(); };
            ollama.LinkClicked += (s, e) => Process.Start("https://ollama.com/download");
            if (!OllamaInstalled()) {
                ollama.Text = "Intern runs models with Ollama, which isn't installed yet. Get Ollama (free) →";
                ollama.LinkArea = new LinkArea(ollama.Text.IndexOf("Get Ollama"), "Get Ollama (free) →".Length);
                ollama.Visible = true;
            }
        }
        void Ui(Action a) { if (IsHandleCreated) BeginInvoke(a); }
        void Say(string t, int pct = -1) { Ui(() => { status.Text = t; if (pct >= 0) { bar.Style = ProgressBarStyle.Continuous; bar.Value = Math.Min(100, pct); } else bar.Style = ProgressBarStyle.Marquee; }); }

        void Run()
        {
            try {
                bool wantDesktop = false, wantLaunch = false;
                Invoke((Action)(() => { wantDesktop = desktop.Checked; wantLaunch = launch.Checked; }));
                string version = Install(Say, true, wantDesktop);
                Say("Intern " + version + " is installed. " + (OllamaInstalled() ? "" : "Install Ollama next, then download a model from Intern's Models page."), 100);
                done = true;
                Ui(() => { go.Text = "Close"; go.Enabled = true; });
                if (wantLaunch) Process.Start(new ProcessStartInfo(Path.Combine(Dir, "Intern.exe")) { WorkingDirectory = Dir });
            } catch (Exception e) {
                var msg = e is AggregateException && e.InnerException != null ? e.InnerException.Message : e.Message;
                Say("Install failed: " + msg + " Check your internet connection and try again.", 0);
                Ui(() => { go.Text = "Try again"; go.Enabled = true; desktop.Enabled = launch.Enabled = true; });
            }
        }
    }

    /* Downloads the latest release and installs it into Dir. Returns the version installed. */
    static string Install(Action<string, int> say, bool shortcuts, bool desktopShortcut)
    {
        string tmp = Path.Combine(Path.GetTempPath(), "intern-setup-" + Guid.NewGuid().ToString("N") + ".zip");
        try {
            say("Finding the latest version…", -1);
            string version, url; LatestRelease(out version, out url);
            say("Downloading Intern " + version + "…", 0);
            using (var wc = new WebClient()) {
                wc.Headers[HttpRequestHeader.UserAgent] = "Intern-Setup";
                wc.DownloadProgressChanged += (s, e) => say("Downloading Intern " + version + "… " + (e.BytesReceived / 1024) + " KB", e.ProgressPercentage);
                wc.DownloadFileTaskAsync(url, tmp).Wait();
            }
            say("Installing…", -1);
            foreach (var p in Process.GetProcessesByName("Intern")) {   // an older Intern running from this folder holds its files
                try { if (p.MainModule.FileName.StartsWith(Dir, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { }
            }
            Directory.CreateDirectory(Dir);
            string root = Path.GetFullPath(Dir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            using (var zip = ZipFile.OpenRead(tmp)) {
                foreach (var en in zip.Entries) {
                    string dest = Path.GetFullPath(Path.Combine(Dir, en.FullName));
                    if (!dest.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;   // ignore unsafe paths
                    if (string.IsNullOrEmpty(en.Name)) { Directory.CreateDirectory(dest); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    en.ExtractToFile(dest, true);   // app files are replaced; your chats, memory and settings aren't in the zip
                }
            }
            // A copy of this installer stays in the app folder so Settings → Apps can uninstall Intern.
            string self = Application.ExecutablePath, keep = Path.Combine(Dir, "Intern-Setup.exe");
            if (!string.Equals(Path.GetFullPath(self), Path.GetFullPath(keep), StringComparison.OrdinalIgnoreCase)) File.Copy(self, keep, true);
            string exe = Path.Combine(Dir, "Intern.exe");
            if (shortcuts) {
                Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Intern.lnk"), exe);
                if (desktopShortcut) Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Intern.lnk"), exe);
                Register(version, exe);
            }
            return version;
        } finally { try { File.Delete(tmp); } catch { } }
    }

    static void LatestRelease(out string version, out string url)
    {
        using (var wc = new WebClient()) {
            wc.Headers[HttpRequestHeader.UserAgent] = "Intern-Setup"; wc.Headers[HttpRequestHeader.Accept] = "application/vnd.github+json";
            string json = wc.DownloadString("https://api.github.com/repos/" + Repo + "/releases/latest");
            version = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"").Groups[1].Value;
            url = Regex.Match(json, "\"browser_download_url\"\\s*:\\s*\"(https://github\\.com/[^\"]+/Intern\\.zip)\"").Groups[1].Value;
            if (url == "") throw new Exception("The latest release has no Intern.zip.");
        }
    }

    static bool OllamaInstalled()
    {
        string local = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Ollama", "ollama.exe");
        if (File.Exists(local)) return true;
        return (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Any(p => { try { return File.Exists(Path.Combine(p.Trim(), "ollama.exe")); } catch { return false; } });
    }

    static void Shortcut(string lnk, string target)
    {
        // The shortcut is written to a plain temp path first: WScript.Shell can't save into folders with
        // non-English names (e.g. a Chinese "Desktop"), then it's moved into place.
        string tmpLnk = Path.Combine(Path.GetTempPath(), "intern-" + Guid.NewGuid().ToString("N") + ".lnk");
        var t = Type.GetTypeFromProgID("WScript.Shell"); object sh = Activator.CreateInstance(t);
        object sc = t.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, sh, new object[] { tmpLnk });
        var st = sc.GetType();
        st.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, sc, new object[] { target });
        st.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.SetProperty, null, sc, new object[] { Path.GetDirectoryName(target) });
        st.InvokeMember("IconLocation", System.Reflection.BindingFlags.SetProperty, null, sc, new object[] { target + ",0" });
        st.InvokeMember("Description", System.Reflection.BindingFlags.SetProperty, null, sc, new object[] { "Intern: your private AI workspace" });
        st.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, sc, null);
        Directory.CreateDirectory(Path.GetDirectoryName(lnk));
        if (File.Exists(lnk)) File.Delete(lnk);
        File.Move(tmpLnk, lnk);
    }
    /* Where a shortcut points, or "" if it can't be read. */
    static string ShortcutTarget(string lnk)
    {
        try {
            string tmpLnk = Path.Combine(Path.GetTempPath(), "intern-" + Guid.NewGuid().ToString("N") + ".lnk");
            File.Copy(lnk, tmpLnk, true);
            try {
                var t = Type.GetTypeFromProgID("WScript.Shell"); object sh = Activator.CreateInstance(t);
                object sc = t.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, sh, new object[] { tmpLnk });
                return (string)sc.GetType().InvokeMember("TargetPath", System.Reflection.BindingFlags.GetProperty, null, sc, null) ?? "";
            } finally { File.Delete(tmpLnk); }
        } catch { return ""; }
    }

    static void Register(string version, string exe)
    {
        using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey)) {
            k.SetValue("DisplayName", "Intern"); k.SetValue("DisplayVersion", version.TrimStart('v'));
            k.SetValue("Publisher", "The Potential Dropout"); k.SetValue("DisplayIcon", exe);
            k.SetValue("InstallLocation", Dir); k.SetValue("URLInfoAbout", "https://github.com/" + Repo);
            k.SetValue("UninstallString", "\"" + Path.Combine(Dir, "Intern-Setup.exe") + "\" /uninstall");
            k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            long kb = 0; try { kb = new DirectoryInfo(Dir).GetFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024; } catch { }
            k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, kb), RegistryValueKind.DWord);
        }
    }

    // ---------- uninstall ----------
    static int Uninstall(bool quiet)
    {
        // Windows can't delete a running program, so the uninstaller runs from a temporary copy.
        string me = Application.ExecutablePath;
        if (me.StartsWith(Dir, StringComparison.OrdinalIgnoreCase)) {
            string copy = Path.Combine(Path.GetTempPath(), "Intern-Uninstall.exe");
            File.Copy(me, copy, true);
            Process.Start(copy, "/uninstall" + (quiet ? " /quiet" : "") + " /dir \"" + Dir + "\"");
            return 0;
        }
        var keep = DialogResult.Yes;
        if (!quiet) {
            keep = MessageBox.Show("Remove Intern from this computer?\r\n\r\nYes: remove the app but KEEP your chats, memory, settings and downloads in\r\n" + Dir + "\r\n\r\nNo: remove everything, including your chats.\r\n\r\nYour Ollama models are not touched either way.",
                "Uninstall Intern", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
            if (keep == DialogResult.Cancel) return 1;
        }
        foreach (var p in Process.GetProcessesByName("Intern")) {   // only the copy being removed, never another install
            try { if (p.MainModule.FileName.StartsWith(Dir, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { }
        }
        Thread.Sleep(500);
        foreach (var lnk in new[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Intern.lnk"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Intern.lnk") })
            // Only remove shortcuts that open THIS copy of Intern, never ones pointing at another install.
            try { if (File.Exists(lnk) && ShortcutTarget(lnk).StartsWith(Dir, StringComparison.OrdinalIgnoreCase)) File.Delete(lnk); } catch { }
        try {
            using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey))
                if (k != null && string.Equals(((k.GetValue("InstallLocation") as string) ?? "").TrimEnd(Path.DirectorySeparatorChar), Dir.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
                    Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
        } catch { }
        if (Directory.Exists(Dir)) {
            if (keep == DialogResult.No) { try { Directory.Delete(Dir, true); } catch { } }
            else foreach (var path in Directory.GetFileSystemEntries(Dir)) {
                if (UserData.Contains(Path.GetFileName(path), StringComparer.OrdinalIgnoreCase)) continue;
                try { if (Directory.Exists(path)) Directory.Delete(path, true); else File.Delete(path); } catch { }
            }
        }
        if (!quiet) MessageBox.Show(keep == DialogResult.No ? "Intern was removed." : "Intern was removed. Your chats and settings are still in " + Dir + ".", "Uninstall Intern");
        return 0;
    }
}
