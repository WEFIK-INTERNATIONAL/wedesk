using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

// Install, update and remove the program. Home: %LOCALAPPDATA%\WeDesk Printer.
// A Start menu shortcut is left out: creating it needs the Windows Script Host COM object
// (IWshRuntimeLibrary), which requires a COM reference that the csproj avoids.
static class Setup
{
    public static readonly string Home = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WeDesk Printer");
    public static readonly string Exe  = Path.Combine(Home, "WeDesk Printer.exe");
    public static readonly string Parts = Path.Combine(Home, "parts");
    const string RegRun    = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string RegUninst = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WeDesk Printer";

    public static bool RunningFromHome => string.Equals(
        Assembly.GetExecutingAssembly().Location, Exe, StringComparison.OrdinalIgnoreCase);

    // Ask the user, then install. Returns true when this process should exit.
    public static bool OfferInstall(string site, bool silent)
    {
        if (!silent)
        {
            using (var dlg = new InstallDialog())
            {
                if (dlg.ShowDialog() != DialogResult.OK) return true;
            }
        }
        Install(site);
        return true; // the installed copy takes over
    }

    public static void Install(string site)
    {
        // Ask a running older copy to quit.
        try
        {
            var ev = EventWaitHandle.OpenExisting(@"Local\WeDeskPrinterQuit");
            ev.Set();
            // Wait up to 10 seconds, then end the old process ourselves.
            if (!WaitForOldExeToLeave(10_000))
            {
                var old = FindOldProcess();
                old?.Kill();
            }
        }
        catch (WaitHandleCannotBeOpenedException) { /* nobody is running */ }

        Directory.CreateDirectory(Home);
        File.Copy(Assembly.GetExecutingAssembly().Location, Exe, overwrite: true);
        ExtractParts();
        RegisterStartup(site);
        RegisterUninstall();
        // Start the installed copy and exit.
        Process.Start(Exe);
    }

    // Called by the installed copy on /update. The new exe was placed next to it; we just restart it.
    public static void FinishUpdate()
    {
        // Caller already verified the new exe. It was written to Exe already (see Worker.TryUpdate).
        ExtractParts();
        RegisterStartup(null); // keep existing site
    }

    public static void Remove(bool quiet)
    {
        if (!quiet)
        {
            if (MessageBox.Show(
                "Remove WeDesk Printer from this computer?",
                "WeDesk Printer",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        }
        // Tell the server we are going.
        Server.Goodbye();
        // Ask the running instance to quit.
        try
        {
            var ev = EventWaitHandle.OpenExisting(@"Local\WeDeskPrinterQuit");
            ev.Set();
            WaitForOldExeToLeave(5000);
        }
        catch (WaitHandleCannotBeOpenedException) { }

        // Remove registry entries.
        Registry.CurrentUser.DeleteSubKey(RegUninst, throwOnMissingSubKey: false);
        using (var run = Registry.CurrentUser.OpenSubKey(RegRun, writable: true))
            run?.DeleteValue("WeDesk Printer", throwOnMissingValue: false);

        // Schedule folder deletion via cmd because the running exe cannot delete itself.
        var folder = Home;
        var args = $"/c ping 127.0.0.1 -n 4 >nul & rmdir /s /q \"{folder}\"";
        Process.Start(new ProcessStartInfo("cmd.exe", args)
        {
            CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden, UseShellExecute = true
        });
    }

    public static void ExtractParts()
    {
        Directory.CreateDirectory(Parts);
        var zipBytes = GetEmbeddedParts();
        using (var ms = new System.IO.MemoryStream(zipBytes))
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Read))
        {
            foreach (var entry in zip.Entries)
            {
                var dest = Path.Combine(Parts, entry.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                using (var src = entry.Open())
                using (var dst = File.Create(dest))
                    src.CopyTo(dst);
            }
        }
    }

    public static bool PartsComplete()
    {
        return File.Exists(Path.Combine(Parts, "render.exe")) &&
               File.Exists(Path.Combine(Parts, "pdfium.dll"));
    }

    static byte[] GetEmbeddedParts()
    {
        var asm = Assembly.GetExecutingAssembly();
        using (var s = asm.GetManifestResourceStream("parts.zip"))
        {
            var buf = new byte[s.Length];
            s.Read(buf, 0, buf.Length);
            return buf;
        }
    }

    static void RegisterStartup(string site)
    {
        using (var key = Registry.CurrentUser.OpenSubKey(RegRun, writable: true))
        {
            var val = "\"" + Exe + "\"";
            if (site != null) val += " /site \"" + site + "\"";
            key?.SetValue("WeDesk Printer", val);
        }
    }

    static void RegisterUninstall()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(RegUninst))
        {
            if (key == null) return;
            var v = Program.Version;
            key.SetValue("DisplayName",      "WeDesk Printer");
            key.SetValue("DisplayVersion",   v);
            key.SetValue("DisplayIcon",      Exe);
            key.SetValue("Publisher",        "Wefik");
            key.SetValue("UninstallString",  "\"" + Exe + "\" /remove");
            key.SetValue("QuietUninstallString", "\"" + Exe + "\" /remove /quiet");
            key.SetValue("NoModify",  1, RegistryValueKind.DWord);
            key.SetValue("NoRepair",  1, RegistryValueKind.DWord);
            key.SetValue("EstimatedSize", 5000, RegistryValueKind.DWord); // KB
        }
    }

    static bool WaitForOldExeToLeave(int ms)
    {
        // Poll until the file is not locked, up to ms milliseconds.
        var end = Environment.TickCount + ms;
        while (Environment.TickCount < end)
        {
            try
            {
                using (File.Open(Exe, FileMode.Open, FileAccess.Write, FileShare.None)) return true;
            }
            catch (IOException) { Thread.Sleep(200); }
        }
        return false;
    }

    static Process FindOldProcess()
    {
        foreach (var p in Process.GetProcessesByName("WeDesk Printer"))
        {
            try
            {
                if (string.Equals(p.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase)) return p;
            }
            catch { }
        }
        return null;
    }
}

// A small modal dialog shown before installation.
class InstallDialog : Form
{
    public InstallDialog()
    {
        Text = "WeDesk Printer";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false; MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new System.Drawing.Size(400, 200);
        Font = new System.Drawing.Font("Segoe UI", 10f);

        var msg = new Label
        {
            Text = "Install WeDesk Printer?\r\n\r\n" +
                   "It prints the jobs of your shop on this computer's printers when you " +
                   "press Print in WeDesk. It starts with Windows and stays next to the clock. " +
                   "You can remove it at any time under Installed apps.",
            AutoSize = false,
            Size = new System.Drawing.Size(360, 120),
            Location = new System.Drawing.Point(20, 15),
        };
        var install = new Button { Text = "&Install", DialogResult = DialogResult.OK,  Location = new System.Drawing.Point(220, 155), Size = new System.Drawing.Size(80, 30) };
        var cancel  = new Button { Text = "Cancel",  DialogResult = DialogResult.Cancel, Location = new System.Drawing.Point(310, 155), Size = new System.Drawing.Size(70, 30) };
        AcceptButton = install; CancelButton = cancel;
        Controls.AddRange(new Control[] { msg, install, cancel });
    }
}
