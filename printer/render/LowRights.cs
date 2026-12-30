using System;
using System.Runtime.InteropServices;

/// <summary>
/// Puts this process on the "low" level that browsers use for the inside of web pages. From then on it cannot change files
/// or settings of the Windows user, and there is no way back.
/// </summary>
static class LowRights
{
    public static bool Take()
    {
        IntPtr token, low;
        if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY | TOKEN_ADJUST_DEFAULT, out token) || !ConvertStringSidToSid("S-1-16-4096", out low)) return false;
        var label = new TOKEN_MANDATORY_LABEL { Sid = low, Attributes = SE_GROUP_INTEGRITY };
        return SetTokenInformation(token, TokenIntegrityLevel, ref label, Marshal.SizeOf(label) + GetLengthSid(low));
    }

    [StructLayout(LayoutKind.Sequential)]
    struct TOKEN_MANDATORY_LABEL
    {
        public IntPtr Sid;
        public uint Attributes;
    }

    const uint TOKEN_QUERY = 0x8, TOKEN_ADJUST_DEFAULT = 0x80, SE_GROUP_INTEGRITY = 0x20;
    const int TokenIntegrityLevel = 25;

    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool ConvertStringSidToSid(string text, out IntPtr sid);
    [DllImport("advapi32.dll")]
    static extern int GetLengthSid(IntPtr sid);
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool SetTokenInformation(IntPtr token, int kind, ref TOKEN_MANDATORY_LABEL label, int size);
}
