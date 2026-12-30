using System;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

// Listens on the Supabase Realtime channel. Every broadcast wakes the worker.
// Never logs the address (it contains the key).
// Protocol: Phoenix 1.0.0 — JSON objects with topic, event, payload, ref, join_ref.
class Listener
{
    Action _wake;
    Action<bool> _onStatus; // true = listening
    ListenInfo _info;
    Thread _thread;
    bool _stop;
    int _ref;

    public bool Listening { get; private set; }

    public Listener(Action wake, Action<bool> onStatus)
    {
        _wake = wake;
        _onStatus = onStatus;
    }

    public void SetInfo(ListenInfo info)
    {
        _info = info;
        if (_thread == null) Start();
    }

    public void Stop()
    {
        _stop = true;
        _thread?.Interrupt();
    }

    void Start()
    {
        _thread = new Thread(Run) { IsBackground = true, Name = "Listener" };
        _thread.Start();
    }

    void Run()
    {
        var rng = new Random();
        int delay = 5;
        DateTime lastConnect = DateTime.MinValue;

        while (!_stop)
        {
            // Force a new connection every 24 hours.
            bool force24h = (DateTime.UtcNow - lastConnect).TotalHours >= 24;

            var ws = new ClientWebSocket();
            ws.Options.AddSubProtocol("websocket");
            try
            {
                ws.ConnectAsync(new Uri(_info.Url), CancellationToken.None).GetAwaiter().GetResult();
                lastConnect = DateTime.UtcNow;
                delay = 5;
                SetListening(false);
                Join(ws);
                Pump(ws);
            }
            catch (ThreadInterruptedException) { break; }
            catch (Exception ex) { Log.Write("listener: " + ex.GetType().Name); }
            finally
            {
                SetListening(false);
                try { ws.Dispose(); } catch { }
            }

            if (_stop) break;
            // Wait between 5 and 60 seconds before reconnecting.
            int wait = delay * 1000 + rng.Next(1000);
            delay = Math.Min(delay * 2, 60);
            try { Thread.Sleep(wait); } catch (ThreadInterruptedException) { break; }
        }
    }

    void Join(ClientWebSocket ws)
    {
        string joinRef = (++_ref).ToString();
        Send(ws, new { topic = _info.Topic, @event = "phx_join", payload = new {
            config = new { broadcast = new { ack = false, self = false }, presence = new { enabled = false }, @private = false }
        }, @ref = joinRef, join_ref = joinRef });
    }

    void Pump(ClientWebSocket ws)
    {
        var buf   = new byte[65536];
        var sb    = new StringBuilder();
        var timer = new System.Threading.Timer(_ => SendHeartbeat(ws), null, 25_000, 25_000);
        _heartbeatPending = false;
        DateTime lastHb = DateTime.UtcNow;
        string joinRef = _ref.ToString();

        try
        {
            while (!_stop && ws.State == WebSocketState.Open)
            {
                // Check if last heartbeat was not answered within ~30 seconds.
                if (_heartbeatPending && (DateTime.UtcNow - lastHb).TotalSeconds > 30)
                {
                    Log.Write("listener: heartbeat timeout, reconnecting");
                    return;
                }

                var seg = new ArraySegment<byte>(buf);
                var result = ws.ReceiveAsync(seg, CancellationToken.None).GetAwaiter().GetResult();
                if (result.MessageType == WebSocketMessageType.Close) return;

                sb.Append(Encoding.UTF8.GetString(buf, 0, result.Count));
                if (!result.EndOfMessage) continue;

                var text = sb.ToString(); sb.Clear();
                Dictionary<string, object> msg;
                try { msg = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text); }
                catch { continue; }

                var ev = msg.S("event");
                if (ev == "phx_reply")
                {
                    // Join confirmation.
                    if (msg.TryGetValue("payload", out var pl) && pl is Dictionary<string, object> pd && pd.S("status") == "ok"
                        && msg.S("join_ref") == joinRef)
                        SetListening(true);
                    // Heartbeat reply.
                    if (msg.S("topic") == "phoenix") { _heartbeatPending = false; lastHb = DateTime.UtcNow; }
                }
                else if (ev == "broadcast")
                {
                    _wake?.Invoke();
                }
                else if (ev == "phx_error" || ev == "phx_close")
                {
                    return;
                }
            }
        }
        finally { timer.Dispose(); }
    }

    // Shared flag between Pump (reads) and the timer callback (writes); bool writes are atomic on CLR.
    volatile bool _heartbeatPending;

    void SendHeartbeat(ClientWebSocket ws)
    {
        try
        {
            _heartbeatPending = true;
            Send(ws, new { topic = "phoenix", @event = "heartbeat", payload = new { }, @ref = (++_ref).ToString(), join_ref = (object)null });
        }
        catch { }
    }

    void Send(ClientWebSocket ws, object msg)
    {
        var json  = new JavaScriptSerializer().Serialize(msg);
        var bytes = Encoding.UTF8.GetBytes(json);
        ws.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None).GetAwaiter().GetResult();
    }

    void SetListening(bool v)
    {
        if (Listening == v) return;
        Listening = v;
        _onStatus?.Invoke(v);
    }
}
