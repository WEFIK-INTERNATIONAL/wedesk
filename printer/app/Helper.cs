using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

/// <summary>
/// Runs render.exe for one file. Files come from strangers, so this program never opens one itself. The helper may not
/// start anything, may not take all of the memory, ends when it is silent for too long, and never outlives this program.
/// </summary>
sealed class Helper : IDisposable
{
    const int Patience = 120000;
    readonly Sheet _paper;
    IntPtr _cage;
    readonly Process _process;
    readonly BinaryReader _from;
    readonly Timer _patience;
    readonly CancellationTokenRegistration _cancel;

    public readonly PageCount Count;

    public Helper(Order order, CancellationToken cancel)
    {
        _paper = order.Paper;
        _cage = Cage();
        try
        {
            string exe = Setup.Part("render.exe");
            _process = Process.Start(new ProcessStartInfo(exe)
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, WorkingDirectory = Path.GetDirectoryName(exe),
            });
            if (!AssignProcessToJobObject(_cage, _process.Handle)) throw new Win32Exception();
            _patience = new Timer(_ => Kill(), null, Patience, Timeout.Infinite);
            _cancel = cancel.Register(Kill);
            _from = new BinaryReader(_process.StandardOutput.BaseStream);
            try
            {
                order.Write(new BinaryWriter(_process.StandardInput.BaseStream));
                Count = PageCount.Read(_from);
            }
            catch (Exception e) { throw Why(e); }
        }
        catch (Exception) { Dispose(); throw; }
    }

    /// <summary>The next piece of the page. null at its end.</summary>
    public Piece Next()
    {
        try
        {
            var piece = Piece.Read(_from, _paper);
            _patience.Change(Patience, Timeout.Infinite);
            return piece;
        }
        catch (Exception e) { throw Why(e); }
    }

    Trouble Why(Exception e)
    {
        int code = _process.WaitForExit(3000) ? _process.ExitCode : -1;
        Log.Write("render.exe: " + code + ", " + e.GetType().Name);
        return new Trouble(code == PageCount.Locked ? "locked" : "broken");
    }

    void Kill()
    {
        try { _process.Kill(); }
        catch (Exception) { } // it has ended already
    }

    public void Dispose()
    {
        _cancel.Dispose();
        _patience?.Dispose();
        if (_process != null) { Kill(); _process.Dispose(); }
        // Only once: Windows may have given the same number to something else by then.
        if (_cage != IntPtr.Zero) CloseHandle(_cage);
        _cage = IntPtr.Zero;
    }

    static IntPtr Cage()
    {
        IntPtr cage = CreateJobObject(IntPtr.Zero, null);
        var limits = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        limits.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_PROCESS_MEMORY;
        limits.ActiveProcessLimit = 1;
        limits.ProcessMemoryLimit = new UIntPtr(1500u * 1024u * 1024u);
        if (!SetInformationJobObject(cage, JobObjectExtendedLimitInformation, ref limits, Marshal.SizeOf(limits))) throw new Win32Exception();
        return cage;
    }

    // ------------------------------------------------------------ winnt.h

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x8, JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x100, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int kind, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits, int size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
}
