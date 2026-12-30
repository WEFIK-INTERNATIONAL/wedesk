using System;
using System.Drawing;
using System.Windows.Forms;

/// <summary>The small window and the icon next to the clock. Closing the window only hides it.</summary>
sealed class MainWindow : Form
{
    public event Action Connect, Disconnect, OpenSite, Quit;
    readonly Label _head = Row(15, FontStyle.Bold), _code = Row(30, FontStyle.Bold), _line = Row(11, FontStyle.Regular), _small = Row(9.5f, FontStyle.Regular);
    readonly Button _first = Push(), _second = Push();
    readonly NotifyIcon _tray = new NotifyIcon();
    Action _onFirst;
    bool _told;

    public MainWindow()
    {
        SuspendLayout();
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        Font = new Font("Segoe UI", 10);
        Text = Program.Name;
        BackColor = SystemColors.Window;
        ForeColor = SystemColors.WindowText;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(460, 340);
        Icon = new Icon(typeof(MainWindow).Assembly.GetManifestResourceStream("icon.ico"), SystemInformation.IconSize);
        _code.Font = new Font("Consolas", 30, FontStyle.Bold);

        var buttons = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.None, WrapContents = false };
        buttons.Controls.Add(_first);
        buttons.Controls.Add(_second);
        var rows = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24, 16, 24, 16), ColumnCount = 1, RowCount = 5 };
        rows.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        int[] heights = { 20, 22, 20, 18, 20 };
        var parts = new Control[] { _head, _code, _line, _small, buttons };
        for (int i = 0; i < parts.Length; i++)
        {
            rows.RowStyles.Add(new RowStyle(SizeType.Percent, heights[i]));
            rows.Controls.Add(parts[i], 0, i);
        }
        Controls.Add(rows);
        ResumeLayout(true);

        _first.Click += (s, e) => _onFirst?.Invoke();
        _second.Text = "&Disconnect";
        _second.Click += (s, e) =>
        {
            if (Ask("Disconnect this computer? WeDesk can then no longer print here.")) Disconnect?.Invoke();
        };

        var menu = new ContextMenuStrip();
        menu.Items.Add("&Open " + Program.Name, null, (s, e) => Reveal());
        menu.Items.Add("Open &WeDesk", null, (s, e) => OpenSite?.Invoke());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("&Quit", null, (s, e) => { if (Ask("Quit WeDesk Printer? Nothing is printed until it is opened again.")) Quit?.Invoke(); });
        _tray.ContextMenuStrip = menu;
        _tray.Icon = new Icon(Icon, SystemInformation.SmallIconSize);
        _tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Reveal(); };
        _tray.Visible = true;
    }

    public void Display(Status status)
    {
        _code.Text = status.Code == null ? "" : status.Code.Insert(status.Code.Length / 2, " ");
        _second.Visible = status.Shop != null;
        if (status.Shop != null)
        {
            _head.Text = status.Shop == "" ? Program.Name : status.Shop;
            _line.Text = status.Line;
            _small.Text = "You can close this window. WeDesk Printer stays next to the clock.";
            _first.Text = "&Open WeDesk";
            _onFirst = OpenSite;
        }
        else if (status.Code != null)
        {
            _head.Text = "Accept this computer in WeDesk";
            _line.Text = status.Line ?? "WeDesk has opened in your browser. Check that it shows this code, then press Accept there.";
            _small.Text = "On a phone or another computer: open Settings, then Printer, and type the code.";
            _first.Text = "&Open WeDesk again";
            _onFirst = OpenSite;
        }
        else
        {
            _head.Text = "Not connected";
            _line.Text = status.Line;
            _small.Text = "";
            _first.Text = "&Connect";
            _onFirst = Connect;
        }
        string about = Program.Name + ": " + (status.Shop == null ? _head.Text : status.Line);
        _tray.Text = about.Length < 64 ? about : about.Substring(0, 60) + "..."; // Windows takes 63 letters and not one more
    }

    /// <summary>Opens the window in front of the others.</summary>
    public void Reveal()
    {
        Show();
        WindowState = FormWindowState.Normal;
        Activate();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.CloseReason != CloseReason.UserClosing) return;
        e.Cancel = true;
        Hide();
        if (_told) return;
        _told = true;
        _tray.ShowBalloonTip(5000, Program.Name, "It keeps printing. You find it here, next to the clock.", ToolTipIcon.None);
    }

    protected override bool ProcessCmdKey(ref Message message, Keys keys)
    {
        if (keys != Keys.Escape) return base.ProcessCmdKey(ref message, keys);
        Close();
        return true;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _tray.Dispose();
        base.Dispose(disposing);
    }

    bool Ask(string question)
    {
        return MessageBox.Show(this, question, Program.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }

    static Label Row(float size, FontStyle style)
    {
        return new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", size, style), UseMnemonic = false };
    }

    static Button Push()
    {
        return new Button { AutoSize = true, MinimumSize = new Size(140, 38), Margin = new Padding(6), BackColor = SystemColors.Control, ForeColor = SystemColors.ControlText };
    }
}
