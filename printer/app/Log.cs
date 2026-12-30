using System;
using System.IO;

/// <summary>Helps when something goes wrong in a shop. No keys, no addresses with keys, no names of people or files.</summary>
static class Log
{
    static readonly string Place = Path.Combine(Setup.Home, "log.txt");
    static readonly object Lock = new object();

    public static void Write(string line)
    {
        lock (Lock)
        {
            try
            {
                if (File.Exists(Place) && new FileInfo(Place).Length > 200000)
                {
                    File.Delete(Place + ".old");
                    File.Move(Place, Place + ".old");
                }
                File.AppendAllText(Place, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + line + Environment.NewLine);
            }
            catch (Exception) { } // a full disk must not stop the printing
        }
    }
}
