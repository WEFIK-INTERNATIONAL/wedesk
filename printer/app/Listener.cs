using System;
using System.Collections.Generic;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

/// <summary>
/// Hears the empty message that says "there is something to do", over Supabase Realtime. Without it the program has to ask
/// every few seconds. The address contains a key, so it is never written to the log.
/// </summary>
sealed class Listener
{
    readonly Action _wake;
    Channel _channel;
    CancellationTokenSource _end = new CancellationTokenSource();
    volatile bool _joined;

    public Listener(Action wake) { _wake = wake; }

    /// <summary>It would hear a message now.</summary>
    public bool Joined { get { return _joined; } }

    /// <summary>null: stop listening. The same channel again: nothing changes.</summary>
    public void Listen(Channel to)
    {
        if (to?.url == _channel?.url && to?.topic == _channel?.topic) return;
        _end.Cancel();
        _joined = false;
        _channel = to;
        if (to == null) return;
        _end = new CancellationTokenSource();
        var end = _end.Token;
        Task.Run(() => Stay(to, end));
    }

    async Task Stay(Channel to, CancellationToken end)
    {
        for (int pause = 5; !end.IsCancellationRequested; pause = Math.Min(pause * 2, 120))
        {
            try { await Hear(to, end); }
            catch (Exception e) { if (!end.IsCancellationRequested) Log.Write("channel: " + e.GetBaseException().GetType().Name); }
            if (end.IsCancellationRequested) return;
            if (_joined) pause = 5;
            _joined = false;
            await Task.Delay(pause * 1000);
        }
    }

    async Task Hear(Channel to, CancellationToken end)
    {
        // Every heartbeat is answered. A minute without any sound means that the line is dead, whatever Windows believes.
        using (var silence = CancellationTokenSource.CreateLinkedTokenSource(end))
        using (var socket = new ClientWebSocket())
        {
            silence.CancelAfter(60000);
            await socket.ConnectAsync(new Uri(to.url), silence.Token);
            var config = new { broadcast = new { ack = false, self = false }, presence = new { enabled = false }, @private = false };
            await Say(socket, to.topic, "phx_join", new { config }, "1", silence.Token);
            var beats = Beat(socket, silence.Token);

            var part = new byte[8192];
            var text = new MemoryStream();
            for (;;)
            {
                var got = await socket.ReceiveAsync(new ArraySegment<byte>(part), silence.Token);
                if (got.MessageType == WebSocketMessageType.Close) break;
                silence.CancelAfter(60000);
                text.Write(part, 0, got.Count);
                if (!got.EndOfMessage) continue;
                var message = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(text.ToArray()));
                text.SetLength(0);

                string what = message["event"] as string;
                if (what == "phx_reply" && message["ref"] as string == "1")
                {
                    var reply = message["payload"] as Dictionary<string, object>;
                    if (reply == null || reply["status"] as string != "ok") break;
                    _joined = !end.IsCancellationRequested;
                    _wake(); // whatever was said before it could hear
                }
                else if (what == "broadcast") _wake();
                else if (what == "phx_error" || what == "phx_close") break;
            }
            silence.Cancel();
            try { await beats; } catch (Exception) { } // it ends because of the line above
        }
    }

    static async Task Beat(ClientWebSocket socket, CancellationToken end)
    {
        for (int n = 2; ; n++)
        {
            await Task.Delay(25000, end);
            await Say(socket, "phoenix", "heartbeat", new { }, n.ToString(), end);
        }
    }

    static Task Say(ClientWebSocket socket, string topic, string what, object payload, string number, CancellationToken end)
    {
        string text = new JavaScriptSerializer().Serialize(new { topic, @event = what, payload, @ref = number, join_ref = topic == "phoenix" ? null : "1" });
        return socket.SendAsync(new ArraySegment<byte>(Encoding.UTF8.GetBytes(text)), WebSocketMessageType.Text, true, end);
    }
}
