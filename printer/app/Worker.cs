using System;
using System.Collections.Generic;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

// Two background threads: one asks the server, one prints.
// Reports are kept until the question that sent them is answered.
class Worker
{
    readonly string _site;
    string _key;
    readonly Listener _listener;
    readonly Action<string> _onShop;      // null = not connected
    readonly Action<string> _onStatus;    // status line text
    readonly Action         _onLostKey;   // 401 — lost the key

    string _shop;
    bool _fresh = true;        // first question since we started
    int _nextSecs = 5;
    bool _ready = false;       // true when nothing is being drawn

    // Reports waiting to be confirmed.
    readonly object _rlock = new object();
    readonly List<ReportItem> _pending = new List<ReportItem>();
    readonly List<ReportItem> _sent    = new List<ReportItem>();

    // Current work being printed.
    WorkItem _work;
    readonly object _wlock = new object();

    // Internet backoff.
    int _backoffSecs = 2;

    // Event to wake the asker immediately.
    readonly ManualResetEventSlim _wake = new ManualResetEventSlim(false);

    // Update: try each version at most once per hour.
    string _lastUpdateVersion;
    DateTime _lastUpdateTry = DateTime.MinValue;

    public Worker(string site, string key, Listener listener, Action<string> onShop, Action<string> onStatus, Action onLostKey)
    {
        _site = site; _key = key; _listener = listener;
        _onShop = onShop; _onStatus = onStatus; _onLostKey = onLostKey;
    }

    public void Start()
    {
        SystemEvents.PowerModeChanged += (_, e) => { if (e.Mode == PowerModes.Resume) Wake(); };
        new Thread(AskLoop)   { IsBackground = true, Name = "Asker" }.Start();
        new Thread(PrintLoop) { IsBackground = true, Name = "Printer" }.Start();
        WindowsQueue.StartPrinterPoller(Wake);
    }

    public void Wake() => _wake.Set();

    // --- Asker thread ---

    void AskLoop()
    {
        while (true)
        {
            _wake.Wait(TimeSpan.FromSeconds(_nextSecs));
            _wake.Reset();
            TryAsk();
        }
    }

    void TryAsk()
    {
        try
        {
            var printers = GetPrinters();
            var body = BuildBody(printers);

            Answer ans;
            try { ans = Server.Ask(body); }
            catch (UnauthorizedException) { _onLostKey(); return; }
            catch (Exception ex) { OnNoInternet(ex); return; }

            _backoffSecs = 2;
            _fresh = false;

            // The server received our reports; drop them so they are not sent again.
            lock (_rlock) { _sent.Clear(); }

            _shop = ans.Shop;
            _onShop(ans.Shop);
            _nextSecs = Math.Max(1, ans.Next);

            if (ans.Listen.HasValue && _listener != null)
                _listener.SetInfo(ans.Listen.Value);

            // Check for a software update.
            if (ans.Version != null && ans.Version != Program.Version
                && ans.Version != _lastUpdateVersion
                && (DateTime.UtcNow - _lastUpdateTry).TotalHours >= 1)
            {
                _lastUpdateVersion = ans.Version;
                _lastUpdateTry = DateTime.UtcNow;
                TryUpdate(ans.Version);
            }

            // Hand work to the print thread.
            if (ans.Work != null)
            {
                lock (_wlock)
                {
                    if (_work == null) { _work = ans.Work; Monitor.Pulse(_wlock); }
                }
            }

            // Stop is handled by the print thread checking the stop list.
            if (ans.Stop != null && ans.Stop.Length > 0)
                foreach (var id in ans.Stop)
                    CancelWork(id);
        }
        catch (Exception ex) { Log.Write("ask: " + ex.Message); }
    }

    Dictionary<string, object> BuildBody(object[] printers)
    {
        List<ReportItem> reports;
        lock (_rlock)
        {
            // Move pending into sent so they can be re-sent if this question fails.
            _sent.Clear();
            _sent.AddRange(_pending);
            _pending.Clear();
            reports = new List<ReportItem>(_sent);
        }

        bool ready;
        lock (_wlock) { ready = _work == null && _ready; }

        var body = new Dictionary<string, object>
        {
            ["version"]   = Program.Version,
            ["listening"] = _listener?.Listening ?? false,
            ["ready"]     = ready,
            ["reports"]   = ReportItems(reports),
        };
        if (_fresh)       body["fresh"]    = true;
        if (printers != null) body["printers"] = printers;
        return body;
    }

    object[] ReportItems(List<ReportItem> list)
    {
        var arr = new object[list.Count];
        for (int i = 0; i < list.Count; i++)
        {
            var r = list[i];
            var d = new Dictionary<string, object> { ["file"] = r.File, ["state"] = r.State, ["note"] = r.Note };
            if (r.Pages.HasValue) d["pages"] = r.Pages.Value;
            arr[i] = d;
        }
        return arr;
    }

    void OnNoInternet(Exception ex)
    {
        Log.Write("no internet: " + ex.GetType().Name);
        _onStatus("No internet. Trying again.");
        _nextSecs = _backoffSecs;
        _backoffSecs = Math.Min(_backoffSecs * 2, 60);
    }

    void CancelWork(string fileId)
    {
        lock (_wlock)
        {
            if (_work?.File == fileId) { _work = null; Monitor.Pulse(_wlock); }
        }
    }

    // --- Printer thread ---

    void PrintLoop()
    {
        while (true)
        {
            WorkItem work;
            lock (_wlock)
            {
                while (_work == null) Monitor.Wait(_wlock);
                work = _work;
            }
            _ready = false;
            _onStatus("Printing " + (_shop ?? ""));
            DoPrint(work);
            lock (_wlock) { if (_work == work) _work = null; }
            _ready = true;
            Wake();
        }
    }

    void DoPrint(WorkItem work)
    {
        if (work.Type == "test")
        {
            try
            {
                var printers = WindowsQueue.GetPrinters();
                bool color = work.Color;
                int jobId = Paper.PrintTest(work.Printer, color);
                Report(work.File, "printing", null, null);
                WatchJob(work.File, work.Printer, jobId);
            }
            catch (PrintException ex) { Report(work.File, "failed", ex.Message, null); }
            catch (Exception ex) { Log.Write("test print: " + ex.Message); Report(work.File, "failed", "error", null); }
            return;
        }

        // Download file bytes.
        byte[] fileBytes;
        try { fileBytes = Server.GetFile(work.File); }
        catch (GoneException) { Report(work.File, "failed", "error", null); return; }
        catch (UnauthorizedException) { _onLostKey(); return; }
        catch (Exception ex) { Log.Write("download: " + ex.Message); Report(work.File, "failed", "error", null); return; }

        // Print slip first.
        if (work.Slip.HasValue)
        {
            try
            {
                int slipJob = Paper.PrintSlip(work.Printer, work.Title, work.Slip.Value);
                WatchJob(work.File + ":slip", work.Printer, slipJob);
            }
            catch (Exception ex) { Log.Write("slip: " + ex.Message); }
        }

        // Build the order and start the helper to find the page count.
        var sheet = Paper.MakeSheet(work.Printer, work.Color, work.Duplex, false /*orientation found after render*/);
        var order = new Order
        {
            Type  = work.Type, Color = work.Color,
            Range = work.Range ?? "", Paper = sheet, File = fileBytes
        };

        Helper helper;
        PageCount count;
        try { (helper, count) = Helper.Start(order); }
        catch (HelperException ex) { Report(work.File, "failed", ex.Note, null); return; }
        catch (Exception ex) { Log.Write("helper start: " + ex.Message); Report(work.File, "failed", "broken", null); return; }

        using (helper)
        {
            // Check page count against what the shop was shown.
            if (work.Pages.HasValue && count.InFile > work.Pages.Value)
            {
                Report(work.File, "failed", "pages", count.InFile);
                return;
            }

            bool canCopies = Paper.DriverCanCopies(work.Printer, work.Copies, count.ToPrint);
            // Rebuild the sheet now we know orientation.
            sheet = Paper.MakeSheet(work.Printer, work.Color, work.Duplex, count.OnItsSide);

            Report(work.File, "printing", null, null);

            // Run the helper once per soft-copy. First copy already running.
            int softCopies = canCopies ? 1 : work.Copies;
            int jobId;
            try
            {
                jobId = Paper.PrintFile(work.Printer, work.Title, work.Color, work.Duplex, count.OnItsSide,
                    work.Copies, canCopies, helper, sheet, count);
            }
            catch (PrintException ex) { Report(work.File, "failed", ex.Message, null); return; }
            catch (HelperException ex) { Report(work.File, "failed", ex.Note, null); return; }
            catch (Exception ex) { Log.Write("print: " + ex.Message); Report(work.File, "failed", "error", null); return; }

            if (!canCopies && work.Copies > 1)
            {
                // Remaining copies: re-start the helper for each.
                for (int c = 1; c < work.Copies; c++)
                {
                    // Check whether we were asked to stop.
                    lock (_wlock) { if (_work == null) break; }

                    Helper h2 = null; PageCount c2;
                    try { (h2, c2) = Helper.Start(order); }
                    catch { break; }
                    using (h2)
                    {
                        try
                        {
                            Paper.PrintFile(work.Printer, work.Title, work.Color, work.Duplex, count.OnItsSide,
                                1, false, h2, sheet, c2);
                        }
                        catch { break; }
                    }
                }
            }

            WatchJob(work.File, work.Printer, jobId);
        }
    }

    void WatchJob(string fileId, string printerName, int jobId)
    {
        using (var done = new ManualResetEventSlim(false))
        {
            WindowsQueue.Watch(printerName, jobId, fileId, (id, s) =>
            {
                if (s.Done)   { Report(id, "done",   null,   null); done.Set(); }
                else if (s.Failed) { Report(id, "failed", s.Note, null); done.Set(); }
                else if (s.Note != null) Report(id, "printing", s.Note, null);
                Wake();
            });
            done.Wait();
        }
    }

    void Report(string file, string state, string note, int? pages)
    {
        lock (_rlock) _pending.Add(new ReportItem { File = file, State = state, Note = note, Pages = pages });
        Wake();
    }

    // --- Printers ---

    object[] _lastPrinters;

    object[] GetPrinters()
    {
        var list = WindowsQueue.GetPrinters();
        var arr  = new object[list.Count];
        for (int i = 0; i < list.Count; i++)
        {
            var p = list[i];
            arr[i] = new Dictionary<string, object> { ["name"] = p.Name, ["color"] = p.Color, ["duplex"] = p.Duplex };
        }
        // Send only when changed.
        string json = new JavaScriptSerializer().Serialize(arr);
        string last = _lastPrinters != null ? new JavaScriptSerializer().Serialize(_lastPrinters) : null;
        if (json == last) return null;
        _lastPrinters = arr;
        return arr;
    }

    // --- Self-update ---

    void TryUpdate(string version)
    {
        // Only update when nothing is printing.
        lock (_wlock) { if (_work != null) return; }
        try
        {
            var url   = _site.TrimEnd('/') + "/WeDesk-Printer.exe";
            Log.Write("updating to " + version);
            var bytes = Server.Download(url);
            // Verify: must be a Windows PE and have the right ProductVersion.
            if (!IsPe(bytes)) { Log.Write("update: not a PE"); return; }
            var pv = ReadProductVersion(bytes);
            if (pv != version) { Log.Write("update: version mismatch " + pv); return; }
            System.IO.File.WriteAllBytes(Setup.Exe, bytes);
            System.Diagnostics.Process.Start(Setup.Exe, "/update");
            Environment.Exit(0);
        }
        catch (Exception ex) { Log.Write("update: " + ex.Message); }
    }

    static bool IsPe(byte[] b)
    {
        if (b.Length < 64) return false;
        if (b[0] != 'M' || b[1] != 'Z') return false;
        int pe = BitConverter.ToInt32(b, 60);
        return pe > 0 && pe + 4 < b.Length && b[pe] == 'P' && b[pe + 1] == 'E';
    }

    static string ReadProductVersion(byte[] b)
    {
        // Scan for the VS_VERSION_INFO block marker — good enough for our own exe.
        try
        {
            var marker = System.Text.Encoding.Unicode.GetBytes("VS_VERSION_INFO");
            for (int i = 0; i < b.Length - marker.Length; i++)
            {
                bool ok = true;
                for (int j = 0; j < marker.Length; j++) if (b[i + j] != marker[j]) { ok = false; break; }
                if (!ok) continue;
                // Skip 2 bytes padding, then VS_FIXEDFILEINFO starts 6 bytes in. ProductVersion at offset 48 from struct start.
                int vi = i + marker.Length + 2;
                if (vi + 52 > b.Length) break;
                // VS_FIXEDFILEINFO.dwProductVersionMS (offset 48) and dwProductVersionLS (offset 52).
                int ms = BitConverter.ToInt32(b, vi + 48);
                int ls = BitConverter.ToInt32(b, vi + 52);
                int maj = (ms >> 16) & 0xFFFF, min = ms & 0xFFFF;
                int bld = (ls >> 16) & 0xFFFF;
                return maj + "." + min + "." + bld;
            }
        }
        catch { }
        return null;
    }
}

struct ReportItem { public string File, State, Note; public int? Pages; }
