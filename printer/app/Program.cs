using System;
using System.Diagnostics;
using System.Threading;
using System.Windows.Forms;

// Entry point. One instance enforced by a named mutex.
// Switches: /site ADDRESS, /install, /update, /remove, /quiet.
static class Program
{
    public const string Version = "1.0.0";
    public const string Site    = "https://wedesk.wefik.in";

    static Mutex _mutex;
    static EventWaitHandle _evShow, _evQuit;
    static MainWindow _window;
    static Worker _worker;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            Log.Write("unhandled: " + e.ExceptionObject);
        Application.ThreadException += (_, e) =>
            Log.Write("thread: " + e.Exception.Message);

        // Parse switches.
        string site  = Site;
        bool install = false, update = false, remove = false, quiet = false;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "/site"    && i + 1 < args.Length) { site = args[++i]; }
            else if (args[i] == "/install") install = true;
            else if (args[i] == "/update")  update  = true;
            else if (args[i] == "/remove")  remove  = true;
            else if (args[i] == "/quiet")   quiet   = true;
        }

        Log.Init(Setup.Home);
        Memory.Init(Setup.Home);

        if (remove) { Setup.Remove(quiet); return; }

        // One instance: if another copy is running, tell it to show its window and exit.
        bool created;
        _mutex  = new Mutex(true, @"Local\WeDeskPrinter", out created);
        _evShow = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\WeDeskPrinterShow");
        _evQuit = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\WeDeskPrinterQuit");
        if (!created)
        {
            _evShow.Set();
            return;
        }

        // Listen for the quit event (used during install to let us die gracefully).
        new Thread(() =>
        {
            while (true)
            {
                _evQuit.WaitOne();
                Application.Exit();
                return;
            }
        }) { IsBackground = true }.Start();

        // Listen for the show event from a second instance.
        new Thread(() =>
        {
            while (true)
            {
                _evShow.WaitOne();
                _window?.Invoke(new Action(() => { _window.Show(); _window.WindowState = FormWindowState.Normal; _window.Activate(); }));
            }
        }) { IsBackground = true }.Start();

        // Install if not running from home.
        if (!Setup.RunningFromHome)
        {
            if (Setup.OfferInstall(site, install)) return;
        }

        if (update) Setup.FinishUpdate();

        // Load saved connection details.
        var (savedSite, key) = Memory.Load();
        if (savedSite != null) site = savedSite;

        Server.Init(site, key);

        _window = new MainWindow();

        var listener = new Listener(
            () => _worker?.Wake(),
            listening => Log.Write("listener: " + (listening ? "joined" : "left")));

        _worker = new Worker(site, key,
            listener,
            shop =>
            {
                if (shop != null) _window.ShowConnected(shop);
                // else: still unaccepted, stay in accept state
            },
            status => _window.SetStatus(status),
            () =>
            {
                Memory.Clear();
                Server.UpdateKey(null);
                _window.ShowRefused();
            });

        _window.OnConnect    = () => OpenBrowser(site);
        _window.OnDisconnect = Disconnect;

        if (key == null)
        {
            // Need to introduce ourselves and wait for acceptance.
            DoHello(site);
        }
        else
        {
            // Start the worker; it will show the shop name when the first answer comes.
            _worker.Start();
            // If started with Windows and already connected, don't show the window.
            // The worker's first answer will call ShowConnected; until then hide.
        }

        Application.Run(_window);
    }

    static void DoHello(string site)
    {
        try
        {
            var printers = GetPrinterArray();
            var (key, code, page) = Server.Hello(site, Environment.MachineName, Version, printers);
            Memory.Save(site, key);
            Server.UpdateKey(key);
            _window.ShowAccept(code);
            if (page != null && page.StartsWith(site, StringComparison.OrdinalIgnoreCase))
                OpenBrowser(page);
            _worker.Start();
        }
        catch (Exception ex)
        {
            Log.Write("hello: " + ex.Message);
            _window.ShowNotConnected();
        }
    }

    static void Disconnect()
    {
        try { Server.Goodbye(); } catch { }
        Memory.Clear();
        Server.UpdateKey(null);
        _window.ShowNotConnected();
    }

    static void OpenBrowser(string url)
    {
        try { Process.Start(url); }
        catch (Exception ex) { Log.Write("browser: " + ex.Message); }
    }

    static object[] GetPrinterArray()
    {
        var list = WindowsQueue.GetPrinters();
        var arr  = new object[list.Count];
        for (int i = 0; i < list.Count; i++)
        {
            var p = list[i];
            arr[i] = new System.Collections.Generic.Dictionary<string, object>
            { ["name"] = p.Name, ["color"] = p.Color, ["duplex"] = p.Duplex };
        }
        return arr;
    }
}
