using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

/// <summary>Installs the program for one Windows user, which needs no administrator, keeps it up to date, and removes it.</summary>
static class Setup
{
    public static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Program.Name);
    static readonly string Exe = Path.Combine(Home, Program.Name + ".exe");
    static readonly string Old = Exe + ".old";
    static readonly string Parts = Path.Combine(Home, "parts");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Program.Name + ".lnk");
    const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string Uninstall = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WeDesk Printer";

    static readonly Assembly Own = typeof(Setup).Assembly;
    public static readonly Version Version = Own.GetName().Version;
    public static readonly bool Installed = string.Equals(Own.Location, Exe, StringComparison.OrdinalIgnoreCase);

    /// <summary>Asks, installs, and opens the installed program. Opening the download again only opens the program.</summary>
    public static void Install(string site, bool ask)
    {
        if (!ask || !File.Exists(Exe) || VersionOf(Exe) < Version)
        {
            const string question = "Install WeDesk Printer on this computer?\n\nIt prints the jobs of your shop on this computer's printers when you press Print in WeDesk. "
                + "It starts together with Windows and stays next to the clock. You can remove it at any time, like every other app.";
            if (ask && MessageBox.Show(question, Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            EndRunning();
            Directory.CreateDirectory(Home);
            // Only the content: with a copy Windows would remember that it was downloaded, and warn at every start.
            Patiently(() => File.WriteAllBytes(Exe, File.ReadAllBytes(Own.Location)));
            Register();
        }
        Process.Start(new ProcessStartInfo(Exe, site == null ? "" : "/site \"" + site + "\"") { WorkingDirectory = Home });
    }

    /// <summary>
    /// Puts a newer program in the place of this one and starts it. A running program cannot be overwritten, but renamed.
    /// False when it is not newer.
    /// </summary>
    public static bool Replace(byte[] program)
    {
        string next = Exe + ".new";
        File.WriteAllBytes(next, program);
        if (FileVersionInfo.GetVersionInfo(next).ProductName != Program.Name || VersionOf(next) <= Version)
        {
            File.Delete(next);
            return false;
        }
        File.Delete(Old);
        File.Move(Exe, Old);
        try
        {
            File.Move(next, Exe);
            Process.Start(new ProcessStartInfo(Exe, "/update") { WorkingDirectory = Home });
            return true;
        }
        catch (Exception)
        {
            File.Delete(Exe);
            File.Move(Old, Exe);
            throw;
        }
    }

    /// <summary>The first start of a newer version.</summary>
    public static void Updated()
    {
        Register();
        try { Patiently(() => File.Delete(Old)); }
        catch (Exception e) { Log.Write("old version: " + e.Message); }
    }

    public static void Remove(bool ask)
    {
        if (ask && MessageBox.Show("Remove WeDesk Printer from this computer? WeDesk can then no longer print here.", Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        EndRunning();
        string site, key;
        Memory.Load(out site, out key);
        if (key != null) new Server(site).Goodbye(key);
        using (var run = Registry.CurrentUser.CreateSubKey(Run)) run.DeleteValue(Program.Name, false);
        Registry.CurrentUser.DeleteSubKeyTree(Uninstall, false);
        File.Delete(Shortcut);
        // This program is in the folder itself, so somebody else has to delete it a moment later.
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c ping -n 4 127.0.0.1 >nul & rmdir /s /q \"" + Home + "\"")
        {
            UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath(),
        });
    }

    /// <summary>The path of render.exe and what it needs. They come out of this program, again after an update or when something is missing.</summary>
    public static string Part(string name)
    {
        string mark = Path.Combine(Parts, "version.txt"), version = Own.GetCustomAttribute<AssemblyInformationalVersionAttribute>().InformationalVersion;
        using (var zip = new ZipArchive(Own.GetManifestResourceStream("parts.zip"), ZipArchiveMode.Read))
        {
            bool complete = File.Exists(mark) && File.ReadAllText(mark) == version;
            foreach (var part in zip.Entries)
            {
                string path = Path.Combine(Parts, part.Name);
                if (complete && File.Exists(path) && new FileInfo(path).Length == part.Length) continue;
                Directory.CreateDirectory(Parts);
                using (var from = part.Open())
                using (var to = File.Create(path)) from.CopyTo(to);
            }
            if (!complete) File.WriteAllText(mark, version);
        }
        return Path.Combine(Parts, name);
    }

    static Version VersionOf(string exe)
    {
        var info = FileVersionInfo.GetVersionInfo(exe);
        return new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart, info.FilePrivatePart);
    }

    /// <summary>Start with Windows, the entry under installed apps, and the one in the Start menu.</summary>
    static void Register()
    {
        using (var run = Registry.CurrentUser.CreateSubKey(Run)) run.SetValue(Program.Name, "\"" + Exe + "\" /tray");
        using (var app = Registry.CurrentUser.CreateSubKey(Uninstall))
        {
            app.SetValue("DisplayName", Program.Name);
            app.SetValue("DisplayVersion", Program.Version);
            app.SetValue("DisplayIcon", Exe);
            app.SetValue("Publisher", "Wefik");
            app.SetValue("InstallLocation", Home);
            app.SetValue("UninstallString", "\"" + Exe + "\" /remove");
            app.SetValue("QuietUninstallString", "\"" + Exe + "\" /remove /quiet");
            app.SetValue("EstimatedSize", 12000, RegistryValueKind.DWord); // KB
            app.SetValue("NoModify", 1, RegistryValueKind.DWord);
            app.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        try
        {
            var link = (IShellLinkW)new ShellLink();
            link.SetPath(Exe);
            link.SetWorkingDirectory(Home);
            ((IPersistFile)link).Save(Shortcut, false);
        }
        catch (Exception e) { Log.Write("shortcut: " + e.Message); }
    }

    static void EndRunning()
    {
        EventWaitHandle quit;
        if (EventWaitHandle.TryOpenExisting(Program.QuitEvent, out quit)) quit.Set();
        int own = Process.GetCurrentProcess().Id;
        foreach (var other in Process.GetProcessesByName(Program.Name))
        {
            try
            {
                if (other.Id == own || !string.Equals(other.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase) || other.WaitForExit(8000)) continue;
                other.Kill();
                other.WaitForExit(5000);
            }
            catch (Exception e) { Log.Write("running program: " + e.Message); } // of another Windows user, or just gone
        }
    }

    /// <summary>A program that has just ended, or a virus scanner, can hold a file for another moment.</summary>
    static void Patiently(Action action)
    {
        for (int time = 1; ; time++)
        {
            try { action(); return; }
            catch (Exception e) when (time < 20 && (e is IOException || e is UnauthorizedAccessException)) { Thread.Sleep(250); }
        }
    }

    // ------------------------------------------------------------ shobjidl_core.h, for the entry in the Start menu

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    class ShellLink { }

    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("000214F9-0000-0000-C000-000000000046")]
    interface IShellLinkW // the order of the lines is what counts
    {
        void GetPath(IntPtr file, int size, IntPtr data, uint flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription(IntPtr text, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
        void GetWorkingDirectory(IntPtr folder, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
        void GetArguments(IntPtr arguments, int size);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string arguments);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int show);
        void SetShowCmd(int show);
        void GetIconLocation(IntPtr path, int size, out int index);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int index);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr window, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }
}
