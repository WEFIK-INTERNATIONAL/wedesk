using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;

// Stores the site URL and the key on disk, encrypted for the current Windows user.
// If the file cannot be read, the program behaves as if it has never connected.
static class Memory
{
    const string FileName = "memory.dat";
    static string _path;

    public static void Init(string folder)
    {
        _path = Path.Combine(folder, FileName);
    }

    public static (string site, string key) Load()
    {
        try
        {
            var cipher = File.ReadAllBytes(_path);
            var plain = ProtectedData.Unprotect(cipher, null, DataProtectionScope.CurrentUser);
            var text = Encoding.UTF8.GetString(plain);
            var parts = text.Split('\n');
            if (parts.Length >= 2) return (parts[0].Trim(), parts[1].Trim());
        }
        catch { /* unreadable = not connected */ }
        return (null, null);
    }

    public static void Save(string site, string key)
    {
        try
        {
            var text = site + "\n" + key;
            var plain = Encoding.UTF8.GetBytes(text);
            var cipher = ProtectedData.Protect(plain, null, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(_path, cipher);
        }
        catch (Exception ex) { Log.Write("memory save: " + ex.Message); }
    }

    public static void Clear()
    {
        try { File.Delete(_path); } catch { }
    }
}
