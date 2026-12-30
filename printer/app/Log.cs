using System;
using System.IO;
using System.Text;

// A rolling log file. Never writes keys, listen addresses, file names or people's names.
static class Log
{
    const int MaxBytes = 200 * 1024;
    static string _path;
    static readonly object _lock = new object();

    public static void Init(string folder)
    {
        _path = Path.Combine(folder, "log.txt");
    }

    public static void Write(string message)
    {
        if (_path == null) return;
        lock (_lock)
        {
            try
            {
                // Keep the last half when the file gets too large.
                if (File.Exists(_path))
                {
                    var info = new FileInfo(_path);
                    if (info.Length > MaxBytes)
                    {
                        var all = File.ReadAllBytes(_path);
                        int half = all.Length / 2;
                        // Start at the first newline after the halfway point.
                        while (half < all.Length && all[half] != '\n') half++;
                        half++;
                        File.WriteAllBytes(_path, Slice(all, half));
                    }
                }
                var line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message + "\r\n";
                File.AppendAllText(_path, line, Encoding.UTF8);
            }
            catch { /* log failure must never crash the app */ }
        }
    }

    static byte[] Slice(byte[] src, int from)
    {
        int len = src.Length - from;
        if (len <= 0) return new byte[0];
        var out_ = new byte[len];
        Buffer.BlockCopy(src, from, out_, 0, len);
        return out_;
    }
}
