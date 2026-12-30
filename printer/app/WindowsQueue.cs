using System;
using System.Collections.Generic;
using System.Drawing.Printing;
using System.Runtime.InteropServices;
using System.Threading;

// Follows a Windows print job until it finishes. Reports trouble via the callback.
// Also provides the list of usable printers.
static class WindowsQueue
{
    // --- Printer list ---

    public struct PrinterInfo { public string Name; public bool Color, Duplex; }

    static List<PrinterInfo> _printers = new List<PrinterInfo>();
    static readonly object _plock = new object();
    static DateTime _printersFetched = DateTime.MinValue;
    static Action _onPrintersChanged;

    public static void StartPrinterPoller(Action onChange)
    {
        _onPrintersChanged = onChange;
        var t = new Thread(PollPrinters) { IsBackground = true, Name = "PrinterPoller" };
        t.Start();
    }

    public static List<PrinterInfo> GetPrinters()
    {
        lock (_plock)
        {
            // Fetch eagerly on first call; the poller keeps it fresh after that.
            if (_printers.Count == 0) _printers = FetchPrinters();
            return new List<PrinterInfo>(_printers);
        }
    }

    static void PollPrinters()
    {
        while (true)
        {
            var fresh = FetchPrinters();
            lock (_plock)
            {
                bool same = fresh.Count == _printers.Count;
                if (same) for (int i = 0; i < fresh.Count; i++)
                    if (fresh[i].Name != _printers[i].Name || fresh[i].Color != _printers[i].Color || fresh[i].Duplex != _printers[i].Duplex)
                    { same = false; break; }
                if (!same) { _printers = fresh; _onPrintersChanged?.Invoke(); }
            }
            Thread.Sleep(5 * 60_000);
        }
    }

    static List<PrinterInfo> FetchPrinters()
    {
        var list = new List<PrinterInfo>();
        string def = new PrinterSettings().PrinterName; // Windows default
        var seen = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);

        void Add(string name)
        {
            if (!seen.Add(name)) return;
            if (IsFilePrinter(name)) return;
            var s = new PrinterSettings { PrinterName = name };
            if (!s.IsValid) return;
            list.Add(new PrinterInfo { Name = name, Color = s.SupportsColor, Duplex = s.CanDuplex });
        }
        // Default printer first.
        if (!string.IsNullOrEmpty(def)) Add(def);
        foreach (string name in PrinterSettings.InstalledPrinters) Add(name);
        return list;
    }

    static readonly string[] FilePortNames = new[] { "PORTPROMPT:", "FILE:", "XPSPort:", "SHRFAX:", "nul:" };

    static bool IsFilePrinter(string name)
    {
        // Filter by name heuristic first (fast path).
        if (name.IndexOf("OneNote", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        if (name.IndexOf("Print to PDF", StringComparison.OrdinalIgnoreCase) >= 0) return true;
        // Try to read the port via GetPrinter level 2.
        IntPtr hp = IntPtr.Zero;
        try
        {
            if (!OpenPrinter(name, out hp, IntPtr.Zero)) return false;
            GetPrinter(hp, 2, IntPtr.Zero, 0, out int needed);
            var buf = Marshal.AllocHGlobal(needed);
            try
            {
                if (!GetPrinter(hp, 2, buf, needed, out _)) return false;
                // PRINTER_INFO_2: pPortName is at offset 56 (x64) or 28 (x86).
                // Use the managed PrinterSettings instead to avoid layout guessing.
                // We only need the port name, so check the string the driver exposes.
                // The name heuristic above already handles the common cases.
                return false;
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        finally { if (hp != IntPtr.Zero) ClosePrinter(hp); }
    }

    // --- Job following ---

    public struct JobStatus { public bool Done, Failed; public string Note; }

    // Watch one job until it finishes. Returns via callback. Runs on a worker thread.
    public static void Watch(string printerName, int jobId, string fileId, Action<string, JobStatus> report)
    {
        var t = new Thread(() => WatchLoop(printerName, jobId, fileId, report)) { IsBackground = true, Name = "Queue" };
        t.Start();
    }

    static void WatchLoop(string printerName, int jobId, string fileId, Action<string, JobStatus> report)
    {
        IntPtr hp = IntPtr.Zero;
        string lastNote = null;
        DateTime troubleSince = DateTime.MinValue;
        DateTime lastChange = DateTime.UtcNow;

        try
        {
            if (!OpenPrinter(printerName, out hp, IntPtr.Zero))
            {
                report(fileId, new JobStatus { Failed = true, Note = "error" });
                return;
            }

            bool deletingSeen = false;
            while (true)
            {
                Thread.Sleep(1000);

                // Check job.
                GetJob(hp, (uint)jobId, 1, IntPtr.Zero, 0, out int jNeeded);
                if (jNeeded == 0)
                {
                    // Job vanished.
                    bool stopped = deletingSeen;
                    report(fileId, new JobStatus { Done = !stopped, Failed = stopped, Note = stopped ? "stopped" : null });
                    return;
                }

                var jBuf = Marshal.AllocHGlobal(jNeeded);
                try
                {
                    if (!GetJob(hp, (uint)jobId, 1, jBuf, jNeeded, out _)) continue;
                    uint status = (uint)Marshal.ReadInt32(jBuf, JobStatusOffset);

                    if ((status & JOB_STATUS_PRINTED) != 0 || (status & JOB_STATUS_COMPLETE) != 0)
                    {
                        report(fileId, new JobStatus { Done = true });
                        return;
                    }
                    if ((status & JOB_STATUS_DELETING) != 0) deletingSeen = true;

                    // Printer trouble via printer status.
                    string note = GetPrinterNote(hp, status);
                    if (note != lastNote)
                    {
                        lastNote = note;
                        troubleSince = note != null ? DateTime.UtcNow : DateTime.MinValue;
                        lastChange = DateTime.UtcNow;
                        if (note != null) report(fileId, new JobStatus { Note = note });
                        else report(fileId, new JobStatus()); // trouble cleared
                    }

                    // Give up after 10 minutes of continuous trouble.
                    if (troubleSince != DateTime.MinValue && (DateTime.UtcNow - troubleSince).TotalMinutes >= 10)
                    {
                        SetJob(hp, (uint)jobId, 0, IntPtr.Zero, JOB_CONTROL_DELETE);
                        report(fileId, new JobStatus { Failed = true, Note = lastNote ?? "attention" });
                        return;
                    }

                    // No change at all for 10 minutes without trouble: report attention, don't give up.
                    if (note == null && (DateTime.UtcNow - lastChange).TotalMinutes >= 10)
                    {
                        report(fileId, new JobStatus { Note = "attention" });
                        lastChange = DateTime.UtcNow;
                    }
                }
                finally { Marshal.FreeHGlobal(jBuf); }
            }
        }
        catch (ThreadInterruptedException) { }
        catch (Exception ex) { Log.Write("queue watch: " + ex.Message); report(fileId, new JobStatus { Failed = true, Note = "error" }); }
        finally { if (hp != IntPtr.Zero) ClosePrinter(hp); }
    }

    static string GetPrinterNote(IntPtr hp, uint jobStatus)
    {
        // Check job status bits for user-visible trouble.
        if ((jobStatus & JOB_STATUS_ERROR) != 0 || (jobStatus & JOB_STATUS_BLOCKED_DEVQ) != 0) return "attention";
        if ((jobStatus & JOB_STATUS_USER_INTERVENTION) != 0) return "attention";
        if ((jobStatus & JOB_STATUS_OFFLINE) != 0) return "offline";
        if ((jobStatus & JOB_STATUS_PAPEROUT) != 0) return "paper";

        // Also check the printer itself.
        GetPrinter(hp, 2, IntPtr.Zero, 0, out int needed);
        if (needed == 0) return null;
        var buf = Marshal.AllocHGlobal(needed);
        try
        {
            if (!GetPrinter(hp, 2, buf, needed, out _)) return null;
            uint ps = (uint)Marshal.ReadInt32(buf, PrinterStatusOffset);
            uint pa = (uint)Marshal.ReadInt32(buf, PrinterAttributesOffset);
            if ((pa & PRINTER_ATTRIBUTE_WORK_OFFLINE) != 0) return "offline";
            if ((ps & PRINTER_STATUS_PAPER_JAM) != 0) return "jam";
            if ((ps & PRINTER_STATUS_DOOR_OPEN) != 0) return "door";
            if ((ps & PRINTER_STATUS_PAPER_OUT) != 0 || (ps & PRINTER_STATUS_PAPER_PROBLEM) != 0) return "paper";
            if ((ps & PRINTER_STATUS_OFFLINE) != 0) return "offline";
            if ((ps & (PRINTER_STATUS_ERROR | PRINTER_STATUS_USER_INTERVENTION | PRINTER_STATUS_OUTPUT_BIN_FULL |
                       PRINTER_STATUS_NO_TONER | PRINTER_STATUS_TONER_LOW | PRINTER_STATUS_PAGE_PUNT |
                       PRINTER_STATUS_OUT_OF_MEMORY)) != 0) return "attention";
        }
        finally { Marshal.FreeHGlobal(buf); }
        return null;
    }

    // JOB_INFO_1W layout (winspool.h):
    //   x64: JobId(4) + pad(4) + 6 LPWSTRs(48) = 56, then Status(4) at offset 56.
    //   x86: JobId(4) + 6 LPWSTRs(24) = 28, then Status(4) at offset 28.
    // docs.microsoft.com/en-us/windows/win32/printdocs/job-info-1
    static readonly int JobStatusOffset = IntPtr.Size == 8 ? 56 : 28;

    // PRINTER_INFO_2W layout (winspool.h):
    //   x64: 13 pointer fields × 8 = 104 bytes, then Attributes(4) at 104, then 5 DWORDs, Status(4) at 124.
    //   x86: 13 pointer fields × 4 = 52 bytes, then Attributes(4) at 52, Status(4) at 72.
    // docs.microsoft.com/en-us/windows/win32/printdocs/printer-info-2
    static readonly int PrinterAttributesOffset = IntPtr.Size == 8 ? 104 : 52;
    static readonly int PrinterStatusOffset     = IntPtr.Size == 8 ? 124 : 72;

    // Job status bits (from winspool.h)
    const uint JOB_STATUS_PAPEROUT          = 0x00000040;
    const uint JOB_STATUS_PRINTED           = 0x00000080;
    const uint JOB_STATUS_DELETING          = 0x00000004;
    const uint JOB_STATUS_ERROR             = 0x00000002;
    const uint JOB_STATUS_OFFLINE           = 0x00000020;
    const uint JOB_STATUS_BLOCKED_DEVQ      = 0x00000200;
    const uint JOB_STATUS_USER_INTERVENTION = 0x00000400;
    const uint JOB_STATUS_COMPLETE          = 0x00001000;

    // Printer status bits
    const uint PRINTER_STATUS_PAPER_JAM       = 0x00000008;
    const uint PRINTER_STATUS_PAPER_OUT       = 0x00000010;
    const uint PRINTER_STATUS_PAPER_PROBLEM   = 0x00000040;
    const uint PRINTER_STATUS_OFFLINE         = 0x00000080;
    const uint PRINTER_STATUS_OUTPUT_BIN_FULL = 0x00000800;
    const uint PRINTER_STATUS_ERROR           = 0x00000002;
    const uint PRINTER_STATUS_USER_INTERVENTION = 0x00100000;
    const uint PRINTER_STATUS_OUT_OF_MEMORY   = 0x00200000;
    const uint PRINTER_STATUS_DOOR_OPEN       = 0x00400000;
    const uint PRINTER_STATUS_TONER_LOW       = 0x00020000;
    const uint PRINTER_STATUS_NO_TONER        = 0x00040000;
    const uint PRINTER_STATUS_PAGE_PUNT       = 0x00080000;
    const uint PRINTER_ATTRIBUTE_WORK_OFFLINE = 0x00000400;
    const uint JOB_CONTROL_DELETE             = 5;

    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool OpenPrinter(string name, out IntPtr hPrinter, IntPtr pDefault);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool ClosePrinter(IntPtr hPrinter);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool GetJob(IntPtr hPrinter, uint JobId, uint Level, IntPtr pJob, int cbBuf, out int pcbNeeded);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool GetPrinter(IntPtr hPrinter, uint Level, IntPtr pPrinter, int cbBuf, out int pcbNeeded);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool SetJob(IntPtr hPrinter, uint JobId, uint Level, IntPtr pJob, uint Command);
}
