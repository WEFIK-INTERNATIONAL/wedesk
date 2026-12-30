using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.Linq;
using System.Runtime.InteropServices;

/// <summary>What keeps paper from coming. The notes are the ones in src/lib/printer.ts.</summary>
sealed class Trouble : Exception
{
    public readonly string Note;
    public readonly int? Pages; // the true number, when it was not the one the shop was shown
    public Trouble(string note, int? pages = null) : base(note) { Note = note; Pages = pages; }
}

/// <summary>From a file to Windows' print queue.</summary>
static class Paper
{
    /// <summary>Prints a file with everything the customer chose. Adds its print jobs to the list and returns its number of pages.</summary>
    public static int Print(Work work, byte[] file, List<int> jobs)
    {
        var order = new Order { Type = work.type, Color = work.color, Range = work.range ?? "", File = file, Paper = Measure(work.printer, work.color, work.duplex) };
        using (var first = new Helper(order, work.Cancel.Token))
        {
            var count = first.Count;
            if (count.InFile > work.pages) throw new Trouble("pages", count.InFile); // the customer's phone said something else, so the price is wrong
            bool both = work.duplex && count.ToPrint > 1;
            bool halfSheet = both && count.ToPrint % 2 == 1;
            // Nobody promises that a driver starts the next copy on a new sheet, so then the copies are ours.
            bool byDriver = work.copies > 1 && !halfSheet && Spooler.CanCopy(work.printer, work.copies, count.ToPrint);

            if (work.slip != null) jobs.Add(PrintSlip(work));
            var sides = !both ? Duplex.Simplex : count.OnItsSide ? Duplex.Horizontal : Duplex.Vertical;
            using (var paper = new Document(work.printer, work.title, work.color, sides, byDriver ? work.copies : 1))
            {
                int copies = byDriver ? 1 : Math.Max(1, work.copies);
                for (int copy = 1; copy <= copies; copy++)
                {
                    using (var helper = copy == 1 ? first : new Helper(order, work.Cancel.Token))
                    {
                        for (int page = 0; page < count.ToPrint; page++)
                        {
                            paper.StartPage();
                            for (Piece piece; (piece = helper.Next()) != null;) paper.Draw(piece);
                            paper.EndPage();
                        }
                    }
                    if (halfSheet && copy < copies) { paper.StartPage(); paper.EndPage(); }
                }
                jobs.Add(paper.End());
            }
            return count.InFile;
        }
    }

    /// <summary>A sheet with the number of the job, on top of what belongs to it.</summary>
    static int PrintSlip(Work work)
    {
        using (var paper = new Document(work.printer, work.title + ", slip", false, Duplex.Simplex, 1))
        {
            paper.StartPage();
            paper.Draw((g, width, height) =>
            {
                float large;
                using (var probe = new Font("Segoe UI", 50, FontStyle.Bold, GraphicsUnit.Millimeter)) large = Math.Min(90, 50 * width * 0.95f / g.MeasureString(work.slip.code, probe).Width);
                using (var code = new Font("Segoe UI", large, FontStyle.Bold, GraphicsUnit.Millimeter))
                using (var text = new Font("Segoe UI", 8, GraphicsUnit.Millimeter))
                {
                    g.DrawString(work.slip.code, code, Brushes.Black, 0, 0);
                    g.DrawString(work.slip.text, text, Brushes.Black, new RectangleF(3, code.GetHeight(g) + 3, width - 6, height / 2));
                }
            });
            paper.EndPage();
            return paper.End();
        }
    }

    /// <summary>Shows the owner that everything arrives: the edges, grey, colours and small letters.</summary>
    public static int PrintTest(Work work)
    {
        using (var paper = new Document(work.printer, work.title, work.color, Duplex.Simplex, 1))
        {
            paper.StartPage();
            paper.Draw((g, width, height) =>
            {
                using (var line = new Pen(Color.Black, 0.3f)) g.DrawRectangle(line, 0.3f, 0.3f, width - 0.8f, height - 0.8f);
                using (var head = new Font("Segoe UI", 12, FontStyle.Bold, GraphicsUnit.Millimeter))
                using (var text = new Font("Segoe UI", 5, GraphicsUnit.Millimeter))
                {
                    g.DrawString("It prints.", head, Brushes.Black, 10, 12);
                    g.DrawString("WeDesk test page, " + DateTime.Now.ToString("d MMM yyyy, HH:mm") + "\n" + work.printer + "\nThe thin frame should be complete on all four sides.", text, Brushes.Black, new RectangleF(10, 32, width - 20, 40));
                }
                float step = (width - 20) / 8;
                for (int i = 0; i < 8; i++)
                    using (var grey = new SolidBrush(Color.FromArgb(i * 32, i * 32, i * 32))) g.FillRectangle(grey, 10 + i * step, 80, step, 20);
                if (work.color)
                {
                    var colors = new[] { Color.Cyan, Color.Magenta, Color.Yellow, Color.Black, Color.Red, Color.Lime, Color.Blue, Color.Orange };
                    for (int i = 0; i < 8; i++)
                        using (var one = new SolidBrush(colors[i])) g.FillRectangle(one, 10 + i * step, 105, step, 20);
                }
                float y = 135;
                foreach (int size in new[] { 6, 8, 10, 12 })
                    using (var text = new Font("Segoe UI", size, GraphicsUnit.Point))
                    {
                        g.DrawString("These letters are " + size + " points high. 0123456789", text, Brushes.Black, 10, y);
                        y += text.GetHeight(g) + 2;
                    }
            });
            paper.EndPage();
            return paper.End();
        }
    }

    static Sheet Measure(string printer, bool color, bool duplex)
    {
        IntPtr dc = Open(printer, color, duplex ? Duplex.Vertical : Duplex.Simplex, 1);
        try { return Measure(dc); }
        finally { DeleteDC(dc); }
    }

    static Sheet Measure(IntPtr dc)
    {
        var sheet = new Sheet
        {
            DpiX = GetDeviceCaps(dc, LOGPIXELSX), DpiY = GetDeviceCaps(dc, LOGPIXELSY),
            Width = GetDeviceCaps(dc, PHYSICALWIDTH), Height = GetDeviceCaps(dc, PHYSICALHEIGHT),
            Left = GetDeviceCaps(dc, PHYSICALOFFSETX), Top = GetDeviceCaps(dc, PHYSICALOFFSETY),
            PrintWidth = GetDeviceCaps(dc, HORZRES), PrintHeight = GetDeviceCaps(dc, VERTRES),
        };
        // Some drivers know only the part they can print on.
        if (sheet.Width < sheet.PrintWidth) sheet.Width = sheet.PrintWidth;
        if (sheet.Height < sheet.PrintHeight) sheet.Height = sheet.PrintHeight;
        return sheet;
    }

    /// <summary>
    /// The printer with our settings. .NET asks the driver to put them together, so what the shop has set up in Windows
    /// (paper tray, saving toner) stays as it is.
    /// </summary>
    static IntPtr Open(string printer, bool color, Duplex sides, int copies)
    {
        var settings = new PrinterSettings { PrinterName = printer };
        if (!settings.IsValid) throw new Trouble("no_printer");
        settings.Duplex = sides;
        settings.Copies = (short)copies;
        settings.Collate = copies > 1;
        var page = settings.DefaultPageSettings;
        page.Color = color;
        page.Landscape = false;
        var sizes = settings.PaperSizes.Cast<PaperSize>().ToList();
        var a4 = sizes.Find(s => s.Kind == PaperKind.A4) ?? sizes.Find(s => Math.Abs(s.Width - 827) < 5 && Math.Abs(s.Height - 1169) < 5); // hundredths of an inch
        if (a4 != null) page.PaperSize = a4;

        IntPtr mode = settings.GetHdevmode(page);
        try
        {
            IntPtr dc = CreateDC("WINSPOOL", printer, null, GlobalLock(mode));
            GlobalUnlock(mode);
            if (dc == IntPtr.Zero) throw new Trouble("error");
            return dc;
        }
        finally { GlobalFree(mode); }
    }

    /// <summary>One print job while it is being drawn. Unless it is finished with End, nothing of it stays in the queue.</summary>
    sealed class Document : IDisposable
    {
        readonly IntPtr _dc;
        readonly int _job;
        bool _over;

        public Document(string printer, string title, bool color, Duplex sides, int copies)
        {
            _dc = Open(printer, color, sides, copies);
            SetStretchBltMode(_dc, COLORONCOLOR);
            var info = new DOCINFO { cbSize = Marshal.SizeOf(typeof(DOCINFO)), lpszDocName = title };
            _job = StartDoc(_dc, ref info);
            if (_job > 0) return;
            var why = Failed("StartDoc");
            DeleteDC(_dc);
            throw why;
        }

        public void StartPage() { if (Paper.StartPage(_dc) <= 0) throw Failed("StartPage"); }

        public void EndPage() { if (Paper.EndPage(_dc) <= 0) throw Failed("EndPage"); }

        public int End()
        {
            if (EndDoc(_dc) <= 0) throw Failed("EndDoc");
            _over = true;
            return _job;
        }

        public void Dispose()
        {
            if (!_over) AbortDoc(_dc);
            DeleteDC(_dc);
        }

        public void Draw(Piece p)
        {
            int colors = p.Bits == 24 ? 0 : 1 << p.Bits; // from black to white
            var info = new byte[40 + colors * 4]; // BITMAPINFO
            info[0] = 40;
            BitConverter.GetBytes(p.Width).CopyTo(info, 4);
            BitConverter.GetBytes(p.Height).CopyTo(info, 8);
            info[12] = 1;
            info[14] = (byte)p.Bits;
            for (int i = 0; i < colors; i++) for (int part = 0; part < 3; part++) info[40 + i * 4 + part] = (byte)(i * 255 / (colors - 1));
            int lines = StretchDIBits(_dc, p.X, p.Y, p.Width * p.ZoomX, p.Height * p.ZoomY, 0, 0, p.Width, p.Height, p.Data, info, DIB_RGB_COLORS, SRCCOPY);
            if (lines <= 0) throw Failed("StretchDIBits"); // better no page than one with a part missing
        }

        /// <summary>Draws letters and lines, measured in millimetres from the corner of the printable area.</summary>
        public void Draw(Action<Graphics, float, float> draw)
        {
            var sheet = Measure(_dc);
            using (var g = Graphics.FromHdc(_dc))
            {
                g.PageUnit = GraphicsUnit.Millimeter;
                draw(g, sheet.PrintWidth * 25.4f / sheet.DpiX, sheet.PrintHeight * 25.4f / sheet.DpiY);
            }
        }

        static Trouble Failed(string what)
        {
            int why = Marshal.GetLastWin32Error();
            Log.Write(what + " failed: " + why);
            return new Trouble(why == ERROR_PRINT_CANCELLED || why == ERROR_CANCELLED ? "stopped" : "error");
        }
    }

    // ------------------------------------------------------------ wingdi.h, winbase.h, winerror.h

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct DOCINFO
    {
        public int cbSize;
        public string lpszDocName, lpszOutput, lpszDatatype;
        public int fwType;
    }

    const int HORZRES = 8, VERTRES = 10, LOGPIXELSX = 88, LOGPIXELSY = 90, PHYSICALWIDTH = 110, PHYSICALHEIGHT = 111, PHYSICALOFFSETX = 112, PHYSICALOFFSETY = 113;
    const int COLORONCOLOR = 3, DIB_RGB_COLORS = 0, SRCCOPY = 0xCC0020;
    const int ERROR_PRINT_CANCELLED = 63, ERROR_CANCELLED = 1223;

    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateDC(string driver, string device, string port, IntPtr mode);
    [DllImport("gdi32.dll")]
    static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    static extern int GetDeviceCaps(IntPtr dc, int what);
    [DllImport("gdi32.dll")]
    static extern int SetStretchBltMode(IntPtr dc, int mode);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern int StartDoc(IntPtr dc, ref DOCINFO info);
    [DllImport("gdi32.dll", SetLastError = true)]
    static extern int StartPage(IntPtr dc);
    [DllImport("gdi32.dll", SetLastError = true)]
    static extern int EndPage(IntPtr dc);
    [DllImport("gdi32.dll", SetLastError = true)]
    static extern int EndDoc(IntPtr dc);
    [DllImport("gdi32.dll")]
    static extern int AbortDoc(IntPtr dc);
    [DllImport("gdi32.dll", SetLastError = true)]
    static extern int StretchDIBits(IntPtr dc, int x, int y, int width, int height, int fromX, int fromY, int fromWidth, int fromHeight, byte[] bits, byte[] info, int colors, int how);
    [DllImport("kernel32.dll")]
    static extern IntPtr GlobalLock(IntPtr memory);
    [DllImport("kernel32.dll")]
    static extern bool GlobalUnlock(IntPtr memory);
    [DllImport("kernel32.dll")]
    static extern IntPtr GlobalFree(IntPtr memory);
}
