using System;
using System.Drawing;
using System.Windows.Forms;

// The small window and the icon next to the clock.
// Closing hides it (the first time a balloon explains where it went).
// States: accept (waiting for the owner to press Accept in WeDesk),
//         connected (shop name, status line), refused (401), not connected.
class MainWindow : Form
{
    // Controls
    Label _big;         // code or shop name
    Label _sub;         // description or status line
    Button _btn1;       // main action
    Button _btn2;       // secondary (Disconnect, Open WeDesk again)
    Label _hint;        // small print (type the code on another device)
    NotifyIcon _tray;
    bool _hiddenOnce;

    string _shop;
    string _code;
    bool _refused;

    public Action OnConnect;       // button: open WeDesk / retry
    public Action OnDisconnect;    // button: Disconnect (asks first)

    public MainWindow()
    {
        Text            = "WeDesk Printer";
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox     = false;
        MinimizeBox     = false;
        AutoScaleMode   = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96f, 96f);
        ClientSize      = new Size(440, 380);
        BackColor       = Color.White;
        Font            = new Font("Segoe UI", 10f);
        StartPosition   = FormStartPosition.CenterScreen;

        _big = new Label { AutoSize = false, TextAlign = ContentAlignment.MiddleCenter, BackColor = Color.White, ForeColor = Color.Black };
        _sub = new Label { AutoSize = false, TextAlign = ContentAlignment.MiddleCenter, BackColor = Color.White, ForeColor = Color.FromArgb(80, 80, 80) };
        _hint = new Label { AutoSize = false, TextAlign = ContentAlignment.MiddleCenter, BackColor = Color.White, ForeColor = Color.FromArgb(120, 120, 120) };
        _btn1 = new Button { FlatStyle = FlatStyle.Standard };
        _btn2 = new Button { FlatStyle = FlatStyle.Standard };

        Layout += (_, __) => Reflow();
        Controls.AddRange(new Control[] { _big, _sub, _hint, _btn1, _btn2 });

        _btn1.Click += (_, __) => _btn1Tag?.Invoke();
        _btn2.Click += (_, __) => _btn2Tag?.Invoke();

        BuildTray();
        FormClosing += OnFormClosing;
        Shown += (_, __) => { if (!_hiddenOnce) { } }; // force first layout
    }

    Action _btn1Tag, _btn2Tag;

    void Reflow()
    {
        int w = ClientSize.Width, h = ClientSize.Height;
        _big.SetBounds(20, 30, w - 40, 120);
        _sub.SetBounds(20, 155, w - 40, 60);
        _hint.SetBounds(20, 215, w - 40, 40);
        _btn1.SetBounds(w / 2 - 150, 290, 140, 36);
        _btn2.SetBounds(w / 2 + 10,  290, 140, 36);
    }

    // --- Public state setters (safe to call from any thread) ---

    public void ShowAccept(string code)
    {
        _code = code;
        Run(() =>
        {
            _shop = null; _refused = false;
            _big.Font = new Font("Courier New", 36f, FontStyle.Bold);
            _big.Text = FormatCode(code);
            _sub.Text = "WeDesk has opened in your browser.\r\nCheck that it shows this code, then press Accept.";
            _hint.Text = "On another device open Settings, Printer in WeDesk and type the code.";
            _btn1.Text = "&Open WeDesk again";
            _btn2.Text = "";
            _btn1Tag = () => OnConnect?.Invoke();
            _btn2Tag = null;
            _btn2.Visible = false;
            _tray.Text = "WeDesk Printer — waiting for Accept";
            Visible = true;
        });
    }

    public void ShowConnected(string shop)
    {
        Run(() =>
        {
            _shop = shop; _refused = false;
            _big.Font = new Font("Segoe UI", 20f, FontStyle.Bold);
            _big.Text = shop;
            _sub.Text = "Connected. You can close this window.\r\nWeDesk Printer stays next to the clock.";
            _hint.Text = "";
            SetStatus("Waiting for jobs");
            _btn1.Text = "&Open WeDesk";
            _btn2.Text = "Dis&connect";
            _btn1Tag = () => OnConnect?.Invoke();
            _btn2Tag = AskDisconnect;
            _btn2.Visible = true;
            _tray.Text = "WeDesk Printer — " + shop;
        });
    }

    public void SetStatus(string text)
    {
        Run(() => { if (_shop != null) _sub.Text = text; });
    }

    public void ShowRefused()
    {
        Run(() =>
        {
            _refused = true; _shop = null;
            _big.Font = new Font("Segoe UI", 14f);
            _big.Text = "This computer no longer prints for a shop.";
            _sub.Text = "";
            _hint.Text = "";
            _btn1.Text = "&Connect";
            _btn2.Text = "";
            _btn1Tag = () => OnConnect?.Invoke();
            _btn2Tag = null;
            _btn2.Visible = false;
            _tray.Text = "WeDesk Printer — not connected";
            Visible = true;
        });
    }

    public void ShowNotConnected()
    {
        Run(() =>
        {
            _shop = null; _refused = false;
            _big.Font = new Font("Segoe UI", 14f);
            _big.Text = "Not connected to a shop.";
            _sub.Text = "";
            _hint.Text = "";
            _btn1.Text = "&Connect";
            _btn2.Text = "";
            _btn1Tag = () => OnConnect?.Invoke();
            _btn2Tag = null;
            _btn2.Visible = false;
            _tray.Text = "WeDesk Printer";
        });
    }

    // --- Keyboard ---

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == Keys.Escape) { Hide(); return true; }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    // --- Tray ---

    void BuildTray()
    {
        _tray = new NotifyIcon { Text = "WeDesk Printer", Visible = true };
        try { _tray.Icon = Icon.ExtractAssociatedIcon(Setup.Exe); } catch { _tray.Icon = SystemIcons.Application; }

        var menu = new ContextMenuStrip();
        menu.Items.Add("Open &WeDesk",   null, (_, __) => OnConnect?.Invoke());
        menu.Items.Add("&Show window",   null, (_, __) => ShowSelf());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("&Quit",          null, (_, __) => { if (ConfirmQuit()) { _tray.Visible = false; Application.Exit(); } });
        _tray.ContextMenuStrip = menu;
        _tray.DoubleClick += (_, __) => ShowSelf();
    }

    void ShowSelf()
    {
        Show(); WindowState = FormWindowState.Normal; Activate();
    }

    void OnFormClosing(object sender, FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            if (!_hiddenOnce)
            {
                _hiddenOnce = true;
                _tray.BalloonTipTitle = "WeDesk Printer is still running";
                _tray.BalloonTipText  = "It stays next to the clock. Click the icon to open the window.";
                _tray.ShowBalloonTip(4000);
            }
        }
    }

    void AskDisconnect()
    {
        if (MessageBox.Show(this,
            "Disconnect this computer from WeDesk?\r\nIt will stop receiving print jobs.",
            "WeDesk Printer", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
            OnDisconnect?.Invoke();
    }

    bool ConfirmQuit()
    {
        return MessageBox.Show(this,
            "Quit WeDesk Printer? It will stop printing until you open it again.",
            "WeDesk Printer", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }

    static string FormatCode(string code)
    {
        if (code?.Length == 8) return code.Substring(0, 4) + "  " + code.Substring(4);
        return code ?? "";
    }

    void Run(Action a)
    {
        if (InvokeRequired) BeginInvoke(a);
        else a();
    }
}
