using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;

/// <summary>What the window shows. Neither a shop nor a code: not connected. The shop is "" until the first answer.</summary>
sealed class Status
{
    public string Shop, Code, Line;
}

/// <summary>
/// Asks the site for work, has it printed, and says what became of it. Four threads: one asks, one prints, one follows the
/// print jobs in Windows' queue, one looks for new printers. What they share is behind one lock.
/// </summary>
sealed class Worker
{
    sealed class Report
    {
        public string File, State, Note;
        public int? Pages;
    }

    /// <summary>So many files may stand in Windows' queue while nothing is wrong. The printer never waits, and Stop is easy.</summary>
    const int Ahead = 3;

    readonly string _site;
    readonly Server _server;
    readonly Listener _listener;
    readonly Action<Status> _show;
    readonly Action _replaced;
    readonly AutoResetEvent _wake = new AutoResetEvent(false);
    readonly ManualResetEvent _listed = new ManualResetEvent(false);

    readonly object _lock = new object();
    readonly List<Report> _reports = new List<Report>();
    readonly List<Followed> _followed = new List<Followed>();
    Work _work;

    // Only the thread that asks touches these, except for what the window and Windows want from it.
    string _key, _page;
    bool _accepted, _fresh = true;
    volatile bool _connect, _disconnect, _slept;
    volatile List<Printer> _printers;
    List<Printer> _told;
    DateTime _nextUpdate;

    readonly Status _status = new Status();

    /// <param name="key">null when it is not connected yet.</param>
    /// <param name="show">Called from any thread.</param>
    /// <param name="replaced">A newer version has been started in place of this one.</param>
    public Worker(string site, string key, Action<Status> show, Action replaced)
    {
        _site = site;
        _key = key;
        _accepted = key != null;
        _show = show;
        _replaced = replaced;
        _server = new Server(site);
        _listener = new Listener(Wake);
    }

    public void Start()
    {
        Show(_key == null ? null : "", null, _key == null ? "This computer is not connected." : "One moment.");
        foreach (var loop in new Action[] { Ask, Print, Follow, LookForPrinters }) new Thread(() => loop()) { IsBackground = true, Name = loop.Method.Name }.Start();
    }

    public void Wake() { _wake.Set(); }

    /// <summary>The computer was asleep. The line to Supabase is dead by now, even if nobody has noticed.</summary>
    public void Awake() { _slept = true; Wake(); }

    public void Connect() { _connect = true; Wake(); }

    public void Disconnect() { _disconnect = true; Wake(); }

    /// <summary>The page where the owner accepts this computer, or the job list.</summary>
    public void OpenSite()
    {
        string page = _page ?? _site + "/dashboard";
        // Windows starts whatever it is given, so it only ever gets a page of our own site.
        if (!page.StartsWith(_site + "/", StringComparison.Ordinal)) return;
        try { Process.Start(page); }
        catch (Exception e) { Log.Write("browser: " + e.Message); }
    }

    void Show(string shop, string code, string line)
    {
        lock (_status)
        {
            if (_status.Shop == shop && _status.Code == code && _status.Line == line) return;
            _status.Shop = shop;
            _status.Code = code;
            _status.Line = line;
            _show(new Status { Shop = shop, Code = code, Line = line });
        }
    }

    void Show(string line) { Show(_status.Shop, _status.Code, line); }

    // ------------------------------------------------------------ asking

    void Ask()
    {
        for (int failed = 0; ;)
        {
            int seconds;
            try
            {
                seconds = Question();
                failed = 0;
            }
            catch (Refused)
            {
                Forget(_accepted ? "WeDesk no longer prints on this computer. Press Connect to change that." : "This computer was not accepted. Press Connect to try again.");
                seconds = -1;
            }
            catch (Exception e)
            {
                Log.Write("question: " + e.GetBaseException().Message);
                seconds = Math.Min(60, 2 << failed);
                failed = Math.Min(failed + 1, 5);
                if (failed > 1) Show("WeDesk cannot be reached. Trying again.");
            }
            _wake.WaitOne(seconds < 0 ? Timeout.Infinite : seconds * 1000);
            Thread.Sleep(100); // two things that happen together are one question
        }
    }

    /// <summary>One conversation with the site. Returns the seconds until the next one, or -1 when there is nothing to ask.</summary>
    int Question()
    {
        if (_slept)
        {
            _slept = false;
            _listener.Listen(null); // and again with the next answer
        }
        if (_disconnect)
        {
            _disconnect = false;
            if (_key != null) _server.Goodbye(_key);
            Forget("This computer is not connected.");
        }
        if (_key == null)
        {
            if (!_connect) return -1;
            _listed.WaitOne(30000);
            var hello = _server.Hello(Environment.MachineName, _printers ?? new List<Printer>());
            _connect = false;
            _key = hello.key;
            _page = hello.page;
            lock (_lock) _reports.Clear();
            Log.Write("asks to be accepted with the code " + hello.code);
            Show(null, hello.code, null);
            OpenSite();
        }

        List<Report> reports;
        var printers = _printers;
        var question = new Dictionary<string, object> { { "version", Program.Version }, { "listening", _listener.Joined } };
        if (_fresh) question["fresh"] = true;
        if (printers != null && printers != _told) question["printers"] = printers;
        lock (_lock)
        {
            reports = _reports.Take(100).ToList();
            question["reports"] = reports.Select(Wire).ToList();
            question["holding"] = _followed.Select(f => f.File).Concat(_work == null ? new string[0] : new[] { _work.file }).ToList();
            question["ready"] = _work == null && _followed.Count(f => f.Trouble == null) < Ahead;
        }
        var answer = _server.Ask(_key, question);
        lock (_lock) _reports.RemoveAll(reports.Contains);
        if (printers != null) _told = printers;
        if (answer.shop == null) return Math.Max(2, answer.next); // the owner is still looking at the code

        if (!_accepted)
        {
            Memory.Save(_site, _key);
            _accepted = true;
            _page = null;
        }
        _fresh = false;
        _listener.Listen(answer.listen);
        bool busy;
        string line;
        lock (_lock)
        {
            foreach (string file in answer.stop ?? new string[0])
            {
                if (_work != null && _work.file == file) _work.Cancel.Cancel();
                foreach (var one in _followed) if (one.File == file) one.Stop("stopped");
            }
            if (answer.work != null) { _work = answer.work; Monitor.PulseAll(_lock); }
            busy = _work != null || _followed.Count > 0;
            line = _followed.Any(f => f.Trouble != null) ? "The printer has stopped. Look at the printer, or in WeDesk."
                : _work != null ? "Printing " + _work.title.Replace("WeDesk ", "") + "."
                : busy ? "The printer is working." : "Waiting for jobs.";
        }
        Show(answer.shop, null, line);
        if (!busy && Update(answer.version)) return -1;

        int next = answer.work != null ? 60 : Math.Max(1, answer.next); // with work it is woken when it can take more
        return busy && !_listener.Joined ? Math.Min(next, 4) : next; // without the line it hears of Stop only by asking
    }

    /// <summary>The key is worth nothing any more. What is on its way to the printer belongs to nobody now.</summary>
    void Forget(string line)
    {
        Memory.Clear();
        _listener.Listen(null);
        _key = _page = null;
        _accepted = false;
        _fresh = true;
        _told = null;
        lock (_lock)
        {
            _work?.Cancel.Cancel();
            foreach (var one in _followed) one.Stop("stopped");
        }
        Show(null, null, line);
    }

    /// <summary>True when a newer version is taking over. Tried at most once an hour.</summary>
    bool Update(string version)
    {
        Version theirs;
        if (!Version.TryParse(version ?? "", out theirs) || theirs <= Setup.Version || DateTime.UtcNow < _nextUpdate) return false;
        _nextUpdate = DateTime.UtcNow.AddHours(1);
        try
        {
            Log.Write("getting version " + version);
            if (!Setup.Replace(_server.NewProgram())) return false;
        }
        catch (Exception e)
        {
            Log.Write("update: " + e.GetBaseException().Message);
            return false;
        }
        _replaced();
        return true;
    }

    static Dictionary<string, object> Wire(Report report)
    {
        var wire = new Dictionary<string, object> { { "file", report.File }, { "state", report.State }, { "note", report.Note } };
        if (report.Pages != null) wire["pages"] = report.Pages;
        return wire;
    }

    /// <summary>Kept until the site has heard it. Only the newest word about a file that is still printing matters.</summary>
    void Say(string file, string state, string note, int? pages = null)
    {
        _reports.RemoveAll(r => r.File == file && r.State == "printing");
        _reports.Add(new Report { File = file, State = state, Note = note, Pages = pages });
    }

    // ------------------------------------------------------------ printing

    void Print()
    {
        try { Spooler.DeleteLeftovers(); }
        catch (Exception e) { Log.Write("leftovers: " + e.Message); }
        for (;;)
        {
            Work work;
            lock (_lock)
            {
                while (_work == null) Monitor.Wait(_lock);
                work = _work;
            }
            var jobs = new List<int>();
            int pages = 1;
            Trouble trouble = null;
            try
            {
                if (work.type == "test") jobs.Add(Paper.PrintTest(work));
                else pages = Paper.Print(work, Download(work), jobs);
            }
            catch (Exception e)
            {
                trouble = work.Cancel.IsCancellationRequested ? new Trouble("stopped") : e as Trouble ?? new Trouble("error");
                if (!(e is Trouble)) Log.Write("printing: " + e);
                foreach (int job in jobs) Spooler.Delete(work.printer, job); // no slip without its papers
            }
            lock (_lock)
            {
                if (trouble != null) Say(work.file, "failed", trouble.Note, trouble.Pages);
                else
                {
                    var followed = new Followed(work.file, pages, work.printer, jobs);
                    if (work.Cancel.IsCancellationRequested) followed.Stop("stopped"); // a moment too late
                    _followed.Add(followed);
                    Monitor.PulseAll(_lock);
                }
                _work = null;
            }
            Wake();
        }
    }

    byte[] Download(Work work)
    {
        for (int time = 1; ; time++)
        {
            try { return _server.File(_key, work.file, work.Cancel.Token); }
            catch (Gone) { throw new Trouble("stopped"); }
            catch (Refused) { throw new Trouble("stopped"); }
            catch (Exception e)
            {
                if (time == 6 || work.Cancel.IsCancellationRequested) throw;
                Log.Write("download: " + e.GetBaseException().Message);
                work.Cancel.Token.WaitHandle.WaitOne(time * 2000);
            }
        }
    }

    // ------------------------------------------------------------ following

    void Follow()
    {
        for (;;)
        {
            Followed[] list;
            lock (_lock)
            {
                while (_followed.Count == 0) Monitor.Wait(_lock);
                list = _followed.ToArray();
            }
            foreach (var one in list)
            {
                try
                {
                    string before = one.Trouble;
                    bool over = one.Look();
                    if (!over && one.Trouble == before) continue;
                    lock (_lock)
                    {
                        if (over)
                        {
                            _followed.Remove(one);
                            Say(one.File, one.End == null ? "done" : "failed", one.End, one.End == null ? one.Pages : (int?)null);
                        }
                        else Say(one.File, "printing", one.Trouble);
                    }
                    Wake();
                }
                catch (Exception e) { Log.Write("following: " + e.Message); }
            }
            Thread.Sleep(500);
        }
    }

    // ------------------------------------------------------------ printers

    void LookForPrinters()
    {
        for (;;)
        {
            string names = "";
            try
            {
                names = string.Join("\n", Spooler.Names());
                var list = Spooler.Printers();
                if (_printers == null || !list.SequenceEqual(_printers)) { _printers = list; Wake(); }
            }
            catch (Exception e) { Log.Write("printers: " + e.Message); }
            _listed.Set();
            // A new printer is noticed at once, a change to one after five minutes.
            for (int i = 0; i < 30; i++)
            {
                Thread.Sleep(10000);
                try { if (string.Join("\n", Spooler.Names()) != names) break; }
                catch (Exception) { }
            }
        }
    }
}
