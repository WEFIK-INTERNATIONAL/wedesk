using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

// What the site and this program say to each other, with the names it has on the way. src/lib/printing.ts is the other side.

struct Printer
{
    public string name;
    public bool color, duplex;
}

sealed class Hello
{
    public string key { get; set; }
    public string code { get; set; }
    public string page { get; set; }
}

sealed class Answer
{
    public string shop { get; set; } // null until the owner has accepted
    public int next { get; set; } // seconds until the next question
    public string[] stop { get; set; }
    public Work work { get; set; }
    public Channel listen { get; set; }
    public string version { get; set; } // of the program on the site
}

sealed class Work
{
    public string file { get; set; }
    public string type { get; set; } // "pdf", "jpg", "png" or "test"
    public string printer { get; set; }
    public bool color { get; set; }
    public bool duplex { get; set; }
    public int copies { get; set; }
    public string range { get; set; }
    public int? pages { get; set; }
    public string title { get; set; }
    public Slip slip { get; set; }

    /// <summary>Ends the work at once: the download, the drawing and the print job.</summary>
    public readonly CancellationTokenSource Cancel = new CancellationTokenSource();
}

sealed class Slip
{
    public string code { get; set; }
    public string text { get; set; }
}

sealed class Channel
{
    public string url { get; set; }
    public string topic { get; set; }
}

/// <summary>The site no longer knows our key.</summary>
sealed class Refused : Exception { }

/// <summary>The file was deleted or stopped this very moment.</summary>
sealed class Gone : Exception { }

sealed class Server
{
    // Nothing is written to the disk, so a file has to fit into memory. The site takes 10 MB at most.
    const int Most = 40 * 1024 * 1024;
    readonly HttpClient _questions, _files;

    public Server(string site)
    {
        // .NET asks a site whether it may send before it sends, and holds small messages back. Both cost time at every question.
        ServicePointManager.Expect100Continue = false;
        ServicePointManager.UseNagleAlgorithm = false;
        _questions = Client(site, 30);
        _files = Client(site, 300);
    }

    static HttpClient Client(string site, int seconds)
    {
        // Not following: the login page of somebody's Wi-Fi is not our site.
        return new HttpClient(new HttpClientHandler { AllowAutoRedirect = false })
        {
            BaseAddress = new Uri(site), Timeout = TimeSpan.FromSeconds(seconds), MaxResponseContentBufferSize = Most,
        };
    }

    public Hello Hello(string name, ICollection<Printer> printers)
    {
        return Json<Hello>(Send(_questions, HttpMethod.Post, "/api/printer/hello", null, new { name, version = Program.Version, printers }));
    }

    public Answer Ask(string key, Dictionary<string, object> question)
    {
        return Json<Answer>(Send(_questions, HttpMethod.Post, "/api/printer", key, question));
    }

    public byte[] File(string key, string id, CancellationToken cancel)
    {
        return Send(_files, HttpMethod.Get, "/api/printer/files/" + Uri.EscapeDataString(id), key, null, cancel);
    }

    public byte[] NewProgram()
    {
        return Send(_files, HttpMethod.Get, "/WeDesk-Printer.exe", null, null);
    }

    /// <summary>Ends the key. Nobody waits long for it, the owner can also disconnect in WeDesk.</summary>
    public void Goodbye(string key)
    {
        try
        {
            using (var patience = new CancellationTokenSource(5000)) Send(_questions, HttpMethod.Delete, "/api/printer", key, null, patience.Token);
        }
        catch (Exception e) { Log.Write("goodbye: " + e.GetBaseException().Message); }
    }

    static byte[] Send(HttpClient client, HttpMethod method, string path, string key, object body, CancellationToken cancel = default(CancellationToken))
    {
        using (var request = new HttpRequestMessage(method, path))
        {
            if (key != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            if (body != null) request.Content = new StringContent(new JavaScriptSerializer().Serialize(body), Encoding.UTF8, "application/json");
            using (var answer = client.SendAsync(request, cancel).GetAwaiter().GetResult())
            {
                if (answer.StatusCode == HttpStatusCode.Unauthorized) throw new Refused();
                if (answer.StatusCode == HttpStatusCode.Gone) throw new Gone();
                if (!answer.IsSuccessStatusCode) throw new HttpRequestException("the site answered " + (int)answer.StatusCode);
                return answer.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
            }
        }
    }

    static T Json<T>(byte[] bytes)
    {
        return new JavaScriptSerializer().Deserialize<T>(Encoding.UTF8.GetString(bytes));
    }
}
