using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;

/// <summary>The site and our key to it, encrypted by Windows so that only this Windows user can read them.</summary>
static class Memory
{
    static readonly string Place = Path.Combine(Setup.Home, "connection.dat");

    /// <summary>Both null when it was never connected, or when the file belongs to somebody else.</summary>
    public static void Load(out string site, out string key)
    {
        site = key = null;
        try
        {
            var parts = Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(Place), null, DataProtectionScope.CurrentUser)).Split('\n');
            if (parts.Length == 2) { site = parts[0]; key = parts[1]; }
        }
        catch (Exception) { }
    }

    public static void Save(string site, string key)
    {
        File.WriteAllBytes(Place, ProtectedData.Protect(Encoding.UTF8.GetBytes(site + "\n" + key), null, DataProtectionScope.CurrentUser));
    }

    public static void Clear()
    {
        try { File.Delete(Place); }
        catch (Exception e) { Log.Write("forget: " + e.Message); }
    }
}
