using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

/// <summary>
/// WeDesk Printer: prints the jobs of a shop on this computer's printers when somebody presses Print in WeDesk.
/// Switches: /tray starts without a window, /remove [/quiet] removes it, /update is the first start of a newer version.
/// For tests: /site ADDRESS, /install does not ask.
/// </summary>
static class Program
{
    public const string Name = "WeDesk Printer";
    public const string QuitEvent = @"Local\WeDeskPrinterQuit";
    const string ShowEvent = @"Local\WeDeskPrinterShow";
    public static readonly string Version = Setup.Version.ToString(3);

    [STAThread]
    static void Main(string[] args)
    {
        AppDomain.CurrentDomain.UnhandledException += (s, e) => Log.Write("crash: " + e.ExceptionObject);
        Application.ThreadException += (s, e) => Log.Write("window: " + e.Exception);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        Predicate<string> has = name => Array.IndexOf(args, name) >= 0;
        int at = Array.IndexOf(args, "/site");
        string site = at >= 0 && at + 1 < args.Length ? args[at + 1].TrimEnd('/') : null;

        if (has("/remove")) { Setup.Remove(!has("/quiet")); return; }
        if (!Setup.Installed) { Setup.Install(site, !has("/install")); return; }

        bool first;
        using (var only = new Mutex(true, @"Local\WeDeskPrinter", out first))
        using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEvent))
        using (var quit = new EventWaitHandle(false, EventResetMode.AutoReset, QuitEvent))
        {
            if (!first && has("/update")) first = Wait(only); // for the older version to end
            if (!first)
            {
                AllowSetForegroundWindow(-1); // or the window of the running one only blinks in the task bar
                show.Set();
                return;
            }
            quit.Reset();
            if (has("/update")) Setup.Updated();
            // A printer driver runs inside this program and can take it down. Windows then starts it again.
            RegisterApplicationRestart("/tray", 0);
            Run(site, !has("/tray") && !has("/update"), show, quit);
        }
    }

    static void Run(string site, bool visible, WaitHandle show, WaitHandle quit)
    {
        string savedSite, key;
        Memory.Load(out savedSite, out key);
        if (site != null && site != savedSite) key = null;

        using (var window = new MainWindow())
        {
            var ui = SynchronizationContext.Current;
            SendOrPostCallback end = _ => Application.ExitThread();
            var worker = new Worker(site ?? savedSite ?? "https://wedesk.wefik.in", key, status => ui.Post(_ => window.Display(status), null), () => ui.Post(end, null));
            window.Connect += worker.Connect;
            window.Disconnect += worker.Disconnect;
            window.OpenSite += worker.OpenSite;
            window.Quit += Application.ExitThread;
            SystemEvents.PowerModeChanged += (s, e) => { if (e.Mode == PowerModes.Resume) worker.Awake(); };
            ThreadPool.RegisterWaitForSingleObject(show, (s, late) => ui.Post(_ => window.Reveal(), null), null, Timeout.Infinite, false);
            ThreadPool.RegisterWaitForSingleObject(quit, (s, late) => ui.Post(end, null), null, Timeout.Infinite, true);

            worker.Start();
            if (visible)
            {
                window.Reveal();
                if (key == null) worker.Connect();
            }
            Application.Run();
        }
    }

    static bool Wait(Mutex only)
    {
        try { return only.WaitOne(20000); }
        catch (AbandonedMutexException) { return true; } // it ended without giving it back, which is just as good
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern int RegisterApplicationRestart(string arguments, int flags);
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int process);
}
