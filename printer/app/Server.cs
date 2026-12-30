using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Web.Script.Serialization;

// Talks to the WeDesk server. JavaScriptSerializer, camelCase JSON, no SecurityProtocol override.
// 30-second timeout for questions, 120-second for file downloads. Files at most 11 MB, in memory only.
static class Server
{
    const int MaxFileBytes = 11 * 1024 * 1024;

    static string _site;
    static string _key;
    static readonly HttpClientHandler _handler = new HttpClientHandler { UseProxy = true, UseDefaultCredentials = true };
    static readonly HttpClient _ask   = new HttpClient(_handler, false) { Timeout = TimeSpan.FromSeconds(30) };
    static readonly HttpClient _fetch = new HttpClient(_handler, false) { Timeout = TimeSpan.FromSeconds(120) };

    public static void Init(string site, string key)
    {
        _site = site;
        _ask.BaseAddress = new Uri(site);
        _fetch.BaseAddress = new Uri(site);
        UpdateKey(key);
    }

    public static void UpdateKey(string key)
    {
        _key = key;
        _ask.DefaultRequestHeaders.Authorization  = key != null ? new AuthenticationHeaderValue("Bearer", key) : null;
        _fetch.DefaultRequestHeaders.Authorization = key != null ? new AuthenticationHeaderValue("Bearer", key) : null;
    }

    // POST /api/printer/hello — called before Init(), so builds its own one-off client.
    public static (string key, string code, string page) Hello(string site, string name, string version, object[] printers)
    {
        var body = new Dictionary<string, object> { ["name"] = name, ["version"] = version, ["printers"] = printers };
        using (var h = new HttpClientHandler { UseProxy = true, UseDefaultCredentials = true })
        using (var c = new HttpClient(h) { BaseAddress = new Uri(site), Timeout = TimeSpan.FromSeconds(30) })
        {
            var r = Post(c, null, "/api/printer/hello", body);
            return (r.S("key"), r.S("code"), r.S("page"));
        }
    }

    // POST /api/printer — returns Answer or throws UnauthorizedException / HttpRequestException.
    public static Answer Ask(Dictionary<string, object> body)
    {
        var r = Post(_ask, null, "/api/printer", body);
        return new Answer(r);
    }

    // GET /api/printer/files/ID — returns bytes or throws. GoneException = 410.
    public static byte[] GetFile(string id)
    {
        var resp = _fetch.GetAsync("/api/printer/files/" + Uri.EscapeDataString(id)).GetAwaiter().GetResult();
        if (resp.StatusCode == HttpStatusCode.Gone) throw new GoneException();
        if (resp.StatusCode == HttpStatusCode.Unauthorized) throw new UnauthorizedException();
        resp.EnsureSuccessStatusCode();
        var ms = new MemoryStream(MaxFileBytes);
        var buf = new byte[65536];
        int n;
        using (var stream = resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult())
        {
            while ((n = stream.Read(buf, 0, buf.Length)) > 0)
            {
                if (ms.Length + n > MaxFileBytes) throw new IOException("file too large");
                ms.Write(buf, 0, n);
            }
        }
        return ms.ToArray();
    }

    // DELETE /api/printer — say goodbye, best effort, at most 5 seconds.
    public static void Goodbye()
    {
        if (_key == null) return;
        try
        {
            var t = _ask.DeleteAsync("/api/printer");
            t.Wait(5000);
        }
        catch { }
    }

    // Download a URL to bytes (for self-update).
    public static byte[] Download(string url)
    {
        var resp = _fetch.GetAsync(url).GetAwaiter().GetResult();
        resp.EnsureSuccessStatusCode();
        var ms = new MemoryStream();
        var buf = new byte[65536];
        int n;
        using (var stream = resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult())
            while ((n = stream.Read(buf, 0, buf.Length)) > 0) ms.Write(buf, 0, n);
        return ms.ToArray();
    }

    static Dictionary<string, object> Post(HttpClient c, string key, string path, object body)
    {
        var json = new JavaScriptSerializer().Serialize(body);
        var req  = new HttpRequestMessage(HttpMethod.Post, path) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        if (key != null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        var resp = c.SendAsync(req).GetAwaiter().GetResult();
        if (resp.StatusCode == HttpStatusCode.Unauthorized) throw new UnauthorizedException();
        resp.EnsureSuccessStatusCode();
        var text = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
        return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text);
    }
}

// The server's answer to POST /api/printer.
class Answer
{
    public string Shop, Version;
    public int Next;
    public string[] Stop;
    public WorkItem Work;
    public ListenInfo? Listen;

    public Answer(Dictionary<string, object> d)
    {
        Shop    = d.S("shop");
        Next    = d.I("next");
        Stop    = d.Strings("stop");
        Version = d.S("version");
        if (d.TryGetValue("work",   out var w) && w is Dictionary<string, object> wd) Work   = new WorkItem(wd);
        if (d.TryGetValue("listen", out var l) && l is Dictionary<string, object> ld) Listen = new ListenInfo(ld.S("url"), ld.S("topic"));
    }
}

class WorkItem
{
    public string File, Type, Printer, Range, Title;
    public bool Color, Duplex;
    public int Copies;
    public int? Pages;
    public SlipInfo? Slip;

    public WorkItem(Dictionary<string, object> d)
    {
        File = d.S("file"); Type = d.S("type"); Printer = d.S("printer");
        Range = d.S("range"); Title = d.S("title");
        Color = d.B("color"); Duplex = d.B("duplex"); Copies = d.I("copies");
        if (d.TryGetValue("pages", out var p) && p != null) Pages = d.I("pages");
        if (d.TryGetValue("slip",  out var s) && s is Dictionary<string, object> sd) Slip = new SlipInfo(sd.S("code"), sd.S("text"));
    }
}

struct ListenInfo { public string Url, Topic; public ListenInfo(string u, string t) { Url = u; Topic = t; } }
struct SlipInfo   { public string Code, Text; public SlipInfo(string c, string t)   { Code = c; Text = t; } }

class UnauthorizedException : Exception { }
class GoneException         : Exception { }

// Dictionary helpers for JavaScriptSerializer deserialization.
static class DictExt
{
    public static string   S(this Dictionary<string, object> d, string k) { d.TryGetValue(k, out var v); return v as string; }
    public static int      I(this Dictionary<string, object> d, string k) { d.TryGetValue(k, out var v); return v is int i ? i : (v != null && int.TryParse(v.ToString(), out int n) ? n : 0); }
    public static bool     B(this Dictionary<string, object> d, string k) { d.TryGetValue(k, out var v); return v is bool b && b; }
    public static string[] Strings(this Dictionary<string, object> d, string k)
    {
        if (!d.TryGetValue(k, out var v) || !(v is System.Collections.ArrayList a)) return new string[0];
        var r = new string[a.Count];
        for (int i = 0; i < a.Count; i++) r[i] = a[i] as string;
        return r;
    }
}
