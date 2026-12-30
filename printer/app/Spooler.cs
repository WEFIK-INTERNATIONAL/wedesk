using System;
using System.Collections.Generic;
using System.Drawing.Printing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

/// <summary>The printers Windows knows, and Windows' own print queue.</summary>
static class Spooler
{
    /// <summary>The printers that make paper. Windows' standard printer is the first one.</summary>
    public static List<Printer> Printers()
    {
        string standard = new PrinterSettings().PrinterName;
        var list = new List<Printer>();
        foreach (string name in Names().OrderBy(n => n != standard))
        {
            if (list.Count == 50 || name.Length > 260 || name.Any(char.IsControl) || !MakesPaper(name)) continue;
            int color = DeviceCapabilities(name, null, DC_COLORDEVICE, IntPtr.Zero, IntPtr.Zero);
            list.Add(new Printer
            {
                name = name,
                color = color < 0 ? new PrinterSettings { PrinterName = name }.SupportsColor : color == 1,
                duplex = DeviceCapabilities(name, null, DC_DUPLEX, IntPtr.Zero, IntPtr.Zero) == 1,
            });
        }
        return list;
    }

    /// <summary>Quick to ask, unlike what each printer can do.</summary>
    public static string[] Names() { return PrinterSettings.InstalledPrinters.Cast<string>().ToArray(); }

    /// <summary>The driver prints this many copies by itself, one whole set after the other.</summary>
    public static bool CanCopy(string printer, int copies, int pages)
    {
        return DeviceCapabilities(printer, null, DC_COPIES, IntPtr.Zero, IntPtr.Zero) >= copies
            && (pages == 1 || DeviceCapabilities(printer, null, DC_COLLATE, IntPtr.Zero, IntPtr.Zero) == 1);
    }

    // Printers that make a file. Most of them would also stop everything with a question on the screen.
    static readonly Regex NoPaper = new Regex(@"^(PORTPROMPT:|FILE:|NUL:|XPSPort:|SHRFAX:|CPW\d*:|FOXIT|PDFCMON|AD_Port|Microsoft\.Office)|\*\.\w+$", RegexOptions.IgnoreCase);

    static bool MakesPaper(string name)
    {
        PRINTER_INFO_2 info;
        return !Read(name, out info) || !NoPaper.IsMatch(info.pPortName ?? "");
    }

    /// <summary>What Windows says about one print job, together with its printer.</summary>
    public struct Look
    {
        public bool Over; // printed, or no longer there
        public bool Deleted; // somebody took it out of the queue
        public bool First; // nothing of anybody else comes before it
        public bool Started; // its pages are on their way to the printer
        public string Trouble; // why no paper is coming, one of the notes in src/lib/printer.ts
        public string Progress; // changes as long as something moves
    }

    public static Look At(string printer, int job)
    {
        IntPtr handle;
        if (!OpenPrinter(printer, out handle, IntPtr.Zero)) return new Look { Trouble = "offline" };
        try
        {
            PRINTER_INFO_2 at;
            Read(handle, out at);
            JOB_INFO_1 info;
            int size;
            GetJob(handle, job, 1, IntPtr.Zero, 0, out size);
            size += 1000; // its status can become longer between the two questions
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try
            {
                if (!GetJob(handle, job, 1, buffer, size, out size))
                    return Marshal.GetLastWin32Error() == ERROR_INVALID_PARAMETER ? new Look { Over = true, Trouble = WhatIsWrong(0, at.Status, at.Attributes) } : new Look { Trouble = "attention" };
                info = (JOB_INFO_1)Marshal.PtrToStructure(buffer, typeof(JOB_INFO_1));
            }
            finally { Marshal.FreeHGlobal(buffer); }

            bool printed = (info.Status & (JOB_STATUS_PRINTED | JOB_STATUS_COMPLETE)) != 0;
            return new Look
            {
                Over = printed,
                Deleted = !printed && (info.Status & (JOB_STATUS_DELETING | JOB_STATUS_DELETED)) != 0,
                First = info.Position <= 1,
                Started = (info.Status & JOB_STATUS_PRINTING) != 0,
                Trouble = WhatIsWrong(info.Status, at.Status, at.Attributes),
                Progress = info.Status + " " + info.Position + " " + info.TotalPages + " " + info.PagesPrinted + ";",
            };
        }
        finally { ClosePrinter(handle); }
    }

    static string WhatIsWrong(uint job, uint printer, uint attributes)
    {
        if ((printer & PRINTER_STATUS_PAPER_JAM) != 0) return "jam";
        if ((printer & PRINTER_STATUS_DOOR_OPEN) != 0) return "door";
        if ((printer & (PRINTER_STATUS_PAPER_OUT | PRINTER_STATUS_PAPER_PROBLEM)) != 0 || (job & JOB_STATUS_PAPEROUT) != 0) return "paper";
        if ((printer & (PRINTER_STATUS_OFFLINE | PRINTER_STATUS_NOT_AVAILABLE | PRINTER_STATUS_SERVER_OFFLINE)) != 0
            || (attributes & PRINTER_ATTRIBUTE_WORK_OFFLINE) != 0 || (job & JOB_STATUS_OFFLINE) != 0) return "offline";
        if ((printer & (PRINTER_STATUS_PAUSED | PRINTER_STATUS_ERROR | PRINTER_STATUS_OUTPUT_BIN_FULL | PRINTER_STATUS_NO_TONER
            | PRINTER_STATUS_USER_INTERVENTION | PRINTER_STATUS_OUT_OF_MEMORY)) != 0
            || (job & (JOB_STATUS_PAUSED | JOB_STATUS_ERROR | JOB_STATUS_BLOCKED_DEVQ | JOB_STATUS_USER_INTERVENTION)) != 0) return "attention";
        return null;
    }

    public static void Delete(string printer, int job)
    {
        IntPtr handle;
        if (!OpenPrinter(printer, out handle, IntPtr.Zero)) return;
        try { SetJob(handle, job, 0, IntPtr.Zero, JOB_CONTROL_DELETE); }
        finally { ClosePrinter(handle); }
    }

    /// <summary>
    /// Print jobs of ours from before the computer was switched off. WeDesk has already told the shop that they did not
    /// come out, so nothing may come out by surprise.
    /// </summary>
    public static void DeleteLeftovers()
    {
        foreach (string name in Names())
        {
            IntPtr handle;
            if (!OpenPrinter(name, out handle, IntPtr.Zero)) continue;
            try
            {
                int size, count;
                EnumJobs(handle, 0, 999, 1, IntPtr.Zero, 0, out size, out count);
                if (size == 0) continue;
                IntPtr buffer = Marshal.AllocHGlobal(size);
                try
                {
                    if (!EnumJobs(handle, 0, 999, 1, buffer, size, out size, out count)) continue;
                    for (int i = 0; i < count; i++)
                    {
                        var info = (JOB_INFO_1)Marshal.PtrToStructure(buffer + i * Marshal.SizeOf(typeof(JOB_INFO_1)), typeof(JOB_INFO_1));
                        bool ours = (info.pDocument ?? "").StartsWith("WeDesk ", StringComparison.Ordinal)
                            && string.Equals(info.pUserName, Environment.UserName, StringComparison.OrdinalIgnoreCase)
                            && string.Equals((info.pMachineName ?? "").TrimStart('\\'), Environment.MachineName, StringComparison.OrdinalIgnoreCase);
                        if (ours && SetJob(handle, info.JobId, 0, IntPtr.Zero, JOB_CONTROL_DELETE)) Log.Write("took an old print job out of the queue");
                    }
                }
                finally { Marshal.FreeHGlobal(buffer); }
            }
            finally { ClosePrinter(handle); }
        }
    }

    static bool Read(string name, out PRINTER_INFO_2 info)
    {
        info = default(PRINTER_INFO_2);
        IntPtr handle;
        if (!OpenPrinter(name, out handle, IntPtr.Zero)) return false;
        try { return Read(handle, out info); }
        finally { ClosePrinter(handle); }
    }

    static bool Read(IntPtr handle, out PRINTER_INFO_2 info)
    {
        info = default(PRINTER_INFO_2);
        int size;
        GetPrinter(handle, 2, IntPtr.Zero, 0, out size);
        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            if (!GetPrinter(handle, 2, buffer, size, out size)) return false;
            info = (PRINTER_INFO_2)Marshal.PtrToStructure(buffer, typeof(PRINTER_INFO_2));
            return true;
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    // ------------------------------------------------------------ winspool.h, wingdi.h, winerror.h

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct JOB_INFO_1
    {
        public int JobId;
        public string pPrinterName, pMachineName, pUserName, pDocument, pDatatype, pStatus;
        public uint Status;
        public int Priority, Position, TotalPages, PagesPrinted;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 8)] public short[] Submitted;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PRINTER_INFO_2
    {
        public string pServerName, pPrinterName, pShareName, pPortName, pDriverName, pComment, pLocation;
        public IntPtr pDevMode;
        public string pSepFile, pPrintProcessor, pDatatype, pParameters;
        public IntPtr pSecurityDescriptor;
        public uint Attributes, Priority, DefaultPriority, StartTime, UntilTime, Status, cJobs, AveragePPM;
    }

    const ushort DC_DUPLEX = 7, DC_COPIES = 18, DC_COLLATE = 22, DC_COLORDEVICE = 32;
    const uint JOB_CONTROL_DELETE = 5;
    const int ERROR_INVALID_PARAMETER = 87;
    const uint JOB_STATUS_PAUSED = 0x1, JOB_STATUS_ERROR = 0x2, JOB_STATUS_DELETING = 0x4, JOB_STATUS_PRINTING = 0x10, JOB_STATUS_OFFLINE = 0x20, JOB_STATUS_PAPEROUT = 0x40,
        JOB_STATUS_PRINTED = 0x80, JOB_STATUS_DELETED = 0x100, JOB_STATUS_BLOCKED_DEVQ = 0x200, JOB_STATUS_USER_INTERVENTION = 0x400, JOB_STATUS_COMPLETE = 0x1000;
    const uint PRINTER_STATUS_PAUSED = 0x1, PRINTER_STATUS_ERROR = 0x2, PRINTER_STATUS_PAPER_JAM = 0x8, PRINTER_STATUS_PAPER_OUT = 0x10,
        PRINTER_STATUS_PAPER_PROBLEM = 0x40, PRINTER_STATUS_OFFLINE = 0x80, PRINTER_STATUS_OUTPUT_BIN_FULL = 0x800, PRINTER_STATUS_NOT_AVAILABLE = 0x1000,
        PRINTER_STATUS_NO_TONER = 0x40000, PRINTER_STATUS_USER_INTERVENTION = 0x100000, PRINTER_STATUS_OUT_OF_MEMORY = 0x200000,
        PRINTER_STATUS_DOOR_OPEN = 0x400000, PRINTER_STATUS_SERVER_OFFLINE = 0x2000000;
    const uint PRINTER_ATTRIBUTE_WORK_OFFLINE = 0x400;

    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern int DeviceCapabilities(string device, string port, ushort capability, IntPtr output, IntPtr mode);
    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool OpenPrinter(string name, out IntPtr printer, IntPtr defaults);
    [DllImport("winspool.drv", SetLastError = true)]
    static extern bool ClosePrinter(IntPtr printer);
    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool GetPrinter(IntPtr printer, int level, IntPtr buffer, int size, out int needed);
    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool GetJob(IntPtr printer, int job, int level, IntPtr buffer, int size, out int needed);
    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetJob(IntPtr printer, int job, int level, IntPtr info, uint command);
    [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool EnumJobs(IntPtr printer, int first, int most, int level, IntPtr buffer, int size, out int needed, out int count);
}

/// <summary>The print jobs of one file, from the moment they stand in Windows' queue until the paper is out.</summary>
sealed class Followed
{
    static readonly TimeSpan GiveUp = TimeSpan.FromMinutes(10);
    public readonly string File;
    public readonly int Pages;
    readonly string _printer;
    readonly List<int> _jobs;
    string _progress;
    bool _started;
    DateTime _well = DateTime.UtcNow, _moved = DateTime.UtcNow, _deleted;
    volatile string _end;

    public Followed(string file, int pages, string printer, List<int> jobs)
    {
        File = file;
        Pages = pages;
        _printer = printer;
        _jobs = jobs;
    }

    /// <summary>Why no paper is coming at the moment. It can pass.</summary>
    public string Trouble { get; private set; }

    /// <summary>Why it did not come out. null when it did.</summary>
    public string End { get { return _end; } }

    /// <summary>Takes it out of the queue at the next look.</summary>
    public void Stop(string why) { if (_end == null) _end = why; }

    /// <summary>True when it is over.</summary>
    public bool Look()
    {
        var now = DateTime.UtcNow;
        string trouble = null, progress = "";
        bool first = false;
        foreach (int job in _jobs.ToArray())
        {
            var look = Spooler.At(_printer, job);
            _started |= look.Started;
            // By hand, in Windows' own window. Also when it is gone although the printer stood still all the time.
            if (look.Deleted || look.Over && !_started && Trouble != null && look.Trouble != null) Stop("stopped");
            if (look.Over) { _jobs.Remove(job); continue; }
            if (_end != null && !look.Deleted) Spooler.Delete(_printer, job);
            trouble = trouble ?? look.Trouble;
            progress += look.Progress;
            first |= look.First;
        }
        if (_jobs.Count == 0) return true;

        if (_end != null)
        {
            // A printer that is switched off can keep a deleted job in the queue for a long time. Nobody has to wait for that.
            if (_deleted == default(DateTime)) _deleted = now;
            return now - _deleted > TimeSpan.FromSeconds(20);
        }
        if (trouble == null) _well = now;
        else if (now - _well > GiveUp) Stop(trouble);
        if (progress != _progress || !first) _moved = now;
        _progress = progress;
        // Some printers never say what is wrong. Such a job is not given up, a long document looks the same.
        Trouble = trouble ?? (now - _moved > GiveUp ? "attention" : null);
        return false;
    }
}
