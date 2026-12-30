using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

// Runs render.exe in a job object (so it ends when we end) and talks to it via stdio.
// Checks the parts folder is complete before each start.
class Helper : IDisposable
{
    Process _proc;
    BinaryWriter _in;
    BinaryReader _out;
    IntPtr _job = IntPtr.Zero;

    const int TimeoutMs = 3 * 60_000; // 3 minutes without a new piece → broken

    // Returns the PageCount or throws HelperException.
    public static (Helper h, PageCount count) Start(Order order)
    {
        if (!Setup.PartsComplete())
        {
            Log.Write("parts missing, re-extracting");
            Setup.ExtractParts();
            if (!Setup.PartsComplete()) throw new HelperException("broken");
        }

        var exe = Path.Combine(Setup.Parts, "render.exe");
        var h = new Helper();
        try { h.Launch(exe, order); }
        catch { h.Dispose(); throw; }
        return (h, h.ReadPageCount());
    }

    void Launch(string exe, Order order)
    {
        // Create a job object that ends render.exe if we exit.
        _job = CreateJobObject(IntPtr.Zero, null);
        if (_job == IntPtr.Zero) throw new HelperException("broken");

        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags =
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
            JOB_OBJECT_LIMIT_ACTIVE_PROCESS |
            JOB_OBJECT_LIMIT_PROCESS_MEMORY;
        info.BasicLimitInformation.ActiveProcessLimit = 1;
        info.ProcessMemoryLimit = new UIntPtr(1_500UL * 1024 * 1024); // 1.5 GB
        int sz = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        var ptr = Marshal.AllocHGlobal(sz);
        try
        {
            Marshal.StructureToPtr(info, ptr, false);
            SetInformationJobObject(_job, 9 /*JobObjectExtendedLimitInformation*/, ptr, (uint)sz);
        }
        finally { Marshal.FreeHGlobal(ptr); }

        var psi = new ProcessStartInfo(exe)
        {
            UseShellExecute   = false,
            CreateNoWindow    = true,
            RedirectStandardInput  = true,
            RedirectStandardOutput = true,
        };
        _proc = Process.Start(psi);
        AssignProcessToJobObject(_job, _proc.Handle);

        _in  = new BinaryWriter(_proc.StandardInput.BaseStream);
        _out = new BinaryReader(_proc.StandardOutput.BaseStream);

        order.Write(_in);
    }

    PageCount ReadPageCount()
    {
        try { return PageCount.Read(_out); }
        catch (EndOfStreamException) { CheckExitCode(); throw new HelperException("broken"); }
    }

    // Read one piece (null = end of page). Throws HelperException on timeout or crash.
    public Piece ReadPiece(Sheet paper)
    {
        bool got = false;
        // We need a read with timeout. Use a separate thread.
        Piece piece = null;
        Exception err = null;
        var t = new System.Threading.Thread(() =>
        {
            try { piece = Piece.Read(_out, paper); got = true; }
            catch (Exception ex) { err = ex; }
        }) { IsBackground = true };
        t.Start();
        if (!t.Join(TimeoutMs)) { _proc?.Kill(); throw new HelperException("broken"); }
        if (err is EndOfStreamException) { CheckExitCode(); throw new HelperException("broken"); }
        if (err != null) throw new HelperException("broken");
        return piece;
    }

    void CheckExitCode()
    {
        if (_proc == null) return;
        try
        {
            _proc.WaitForExit(5000);
            switch (_proc.ExitCode)
            {
                case PageCount.Broken:    throw new HelperException("broken");
                case PageCount.Locked:    throw new HelperException("locked");
                case PageCount.NoSuchPages: throw new HelperException("pages");
            }
        }
        catch (HelperException) { throw; }
        catch { throw new HelperException("broken"); }
    }

    public void Dispose()
    {
        try { _proc?.Kill(); } catch { }
        try { _proc?.Dispose(); } catch { }
        if (_job != IntPtr.Zero) { CloseHandle(_job); _job = IntPtr.Zero; }
    }

    // Structures for job object (from jobapi2.h / winnt.h).
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long    PerProcessUserTimeLimit;
        public long    PerJobUserTimeLimit;
        public uint    LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint    ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint    PriorityClass;
        public uint    SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
    const uint JOB_OBJECT_LIMIT_ACTIVE_PROCESS     = 0x00000008;
    const uint JOB_OBJECT_LIMIT_PROCESS_MEMORY     = 0x00000100;

    [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a, string n);
    [DllImport("kernel32.dll")] static extern bool   SetInformationJobObject(IntPtr h, int c, IntPtr i, uint s);
    [DllImport("kernel32.dll")] static extern bool   AssignProcessToJobObject(IntPtr hJob, IntPtr hProc);
    [DllImport("kernel32.dll")] static extern bool   CloseHandle(IntPtr h);
}

class HelperException : Exception
{
    public string Note; // "broken", "locked", "pages"
    public HelperException(string note) : base(note) { Note = note; }
}
