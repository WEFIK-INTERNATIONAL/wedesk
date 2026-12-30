using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.Runtime.InteropServices;
using System.Text;

// Sends pages to the printer via GDI. Never uses the .NET printing path for the actual output,
// only PrinterSettings to build the DEVMODE so the driver's private data is correct.
// P/Invoke sources: docs.microsoft.com/en-us/windows/win32/api/wingdi/ and /printdocs/
static class Paper
{
    // GetDeviceCaps indices (wingdi.h)
    const int HORZRES         = 8;
    const int VERTRES         = 10;
    const int LOGPIXELSX      = 88;
    const int LOGPIXELSY      = 90;
    const int PHYSICALWIDTH   = 110;
    const int PHYSICALHEIGHT  = 111;
    const int PHYSICALOFFSETX = 112;
    const int PHYSICALOFFSETY = 113;

    const int SRCCOPY      = 0x00CC0020;
    const int COLORONCOLOR = 3;        // stretch mode
    const int DIB_RGB_COLORS = 0;

    // Build the Sheet that describes the printing area in printer dots.
    public static Sheet MakeSheet(string printerName, bool color, bool duplex, bool onItsSide)
    {
        IntPtr hDevMode = GetDevMode(printerName, color, duplex, onItsSide, 1, false);
        IntPtr pDevMode = GlobalLock(hDevMode);
        try
        {
            IntPtr hdc = CreateDC(null, printerName, null, pDevMode);
            if (hdc == IntPtr.Zero) throw new PrintException("error");
            try
            {
                return ReadSheet(hdc);
            }
            finally { DeleteDC(hdc); }
        }
        finally { GlobalUnlock(hDevMode); GlobalFree(hDevMode); }
    }

    // Print one copy of one file, all pages. Returns the Windows job ID.
    public static int PrintFile(string printerName, string title, bool color, bool duplex, bool onItsSide,
                                int copies, bool driverCanCopies, Helper helper, Sheet sheet, PageCount pageCount)
    {
        bool setDriverCopies = driverCanCopies && copies > 1;
        int driverCopies = setDriverCopies ? copies : 1;
        int softCopies   = setDriverCopies ? 1 : copies;

        IntPtr hDevMode = GetDevMode(printerName, color, duplex, onItsSide, driverCopies, driverCanCopies && copies > 1);
        IntPtr pDevMode = GlobalLock(hDevMode);
        IntPtr hdc = IntPtr.Zero;
        int jobId = 0;
        try
        {
            hdc = CreateDC(null, printerName, null, pDevMode);
            if (hdc == IntPtr.Zero) throw new PrintException("error");
            SetStretchBltMode(hdc, COLORONCOLOR);
            var di = new DOCINFO { cbSize = Marshal.SizeOf(typeof(DOCINFO)), lpszDocName = title };
            jobId = StartDocW(hdc, ref di);
            if (jobId <= 0) throw new PrintException("error");

            for (int copy = 0; copy < softCopies; copy++)
            {
                bool lastCopy = (copy == softCopies - 1);
                for (int pg = 0; pg < pageCount.ToPrint; pg++)
                {
                    bool lastPage = (pg == pageCount.ToPrint - 1);
                    if (StartPage(hdc) <= 0) { AbortDoc(hdc); throw new PrintException("error"); }
                    DrawPage(hdc, helper, sheet);
                    if (EndPage(hdc) <= 0) { AbortDoc(hdc); throw new PrintException("error"); }

                    // When printing both sides without driver collation and an odd number of pages:
                    // insert an empty page after the last real page of each non-final copy.
                    if (duplex && !setDriverCopies && !lastCopy && lastPage && (pageCount.ToPrint % 2 == 1))
                    {
                        if (StartPage(hdc) <= 0) { AbortDoc(hdc); throw new PrintException("error"); }
                        EndPage(hdc);
                    }

                    // For soft copies after the first, we re-run the helper.
                    // The helper object is owned by the caller; they must restart for each copy.
                }
            }
            if (EndDoc(hdc) <= 0) throw new PrintException("error");
        }
        finally { GlobalUnlock(hDevMode); GlobalFree(hDevMode); if (hdc != IntPtr.Zero) DeleteDC(hdc); }
        return jobId;
    }

    // Draw one page from the helper onto hdc.
    static void DrawPage(IntPtr hdc, Helper helper, Sheet sheet)
    {
        while (true)
        {
            Piece p = helper.ReadPiece(sheet);
            if (p == null) break;
            var info = MakeBitmapInfo(p.Width, p.Height, p.Bits);
            var pin  = GCHandle.Alloc(p.Data, GCHandleType.Pinned);
            var pinI = GCHandle.Alloc(info, GCHandleType.Pinned);
            try
            {
                int r = StretchDIBits(hdc,
                    p.X, p.Y, p.Width * p.ZoomX, p.Height * p.ZoomY,
                    0, 0, p.Width, p.Height,
                    pin.AddrOfPinnedObject(), pinI.AddrOfPinnedObject(),
                    DIB_RGB_COLORS, SRCCOPY);
                if (r == GDI_ERROR) Log.Write("StretchDIBits failed");
            }
            finally { pin.Free(); pinI.Free(); }
        }
    }

    const int GDI_ERROR = unchecked((int)0xFFFFFFFF);

    // Print the job slip (code large in upper half, text below) as a separate one-sided job.
    public static int PrintSlip(string printerName, string title, SlipInfo slip)
    {
        IntPtr hDevMode = GetDevMode(printerName, false /*black*/, false /*simplex*/, false, 1, false);
        IntPtr pDevMode = GlobalLock(hDevMode);
        IntPtr hdc = IntPtr.Zero;
        int jobId = 0;
        try
        {
            hdc = CreateDC(null, printerName, null, pDevMode);
            if (hdc == IntPtr.Zero) throw new PrintException("error");
            var sheet = ReadSheet(hdc);
            var di2 = new DOCINFO { cbSize = Marshal.SizeOf(typeof(DOCINFO)), lpszDocName = title + " (slip)" };
            jobId = StartDocW(hdc, ref di2);
            if (jobId <= 0) { DeleteDC(hdc); hdc = IntPtr.Zero; throw new PrintException("error"); }
            StartPage(hdc);
            using (var g = Graphics.FromHdc(hdc))
                DrawSlip(g, sheet, slip.Code, slip.Text);
            EndPage(hdc);
            EndDoc(hdc);
        }
        finally { GlobalUnlock(hDevMode); GlobalFree(hDevMode); if (hdc != IntPtr.Zero) DeleteDC(hdc); }
        return jobId;
    }

    // Print a test page.
    public static int PrintTest(string printerName, bool color)
    {
        IntPtr hDevMode = GetDevMode(printerName, color, false, false, 1, false);
        IntPtr pDevMode = GlobalLock(hDevMode);
        IntPtr hdc = IntPtr.Zero;
        int jobId = 0;
        try
        {
            hdc = CreateDC(null, printerName, null, pDevMode);
            if (hdc == IntPtr.Zero) throw new PrintException("error");
            var sheet = ReadSheet(hdc);
            var di3 = new DOCINFO { cbSize = Marshal.SizeOf(typeof(DOCINFO)), lpszDocName = "WeDesk test page" };
            jobId = StartDocW(hdc, ref di3);
            if (jobId <= 0) { DeleteDC(hdc); hdc = IntPtr.Zero; throw new PrintException("error"); }
            StartPage(hdc);
            using (var g = Graphics.FromHdc(hdc)) DrawTestPage(g, sheet, printerName, color);
            EndPage(hdc);
            EndDoc(hdc);
        }
        finally { GlobalUnlock(hDevMode); GlobalFree(hDevMode); if (hdc != IntPtr.Zero) DeleteDC(hdc); }
        return jobId;
    }

    // Returns true if the driver can collate the given copies without help.
    public static bool DriverCanCopies(string printerName, int copies, int pageCount)
    {
        var s = new PrinterSettings { PrinterName = printerName };
        if (s.MaximumCopies < copies) return false;
        if (pageCount == 1) return true;
        IntPtr hDevMode = GetDevMode(printerName, false, false, false, 1, false);
        IntPtr pDevMode = GlobalLock(hDevMode);
        try
        {
            int r = DeviceCapabilities(printerName, null, DC_COLLATE, null, pDevMode);
            return r == 1;
        }
        finally { GlobalUnlock(hDevMode); GlobalFree(hDevMode); }
    }
    const ushort DC_COLLATE = 2;

    // --- Drawing helpers ---

    static void DrawSlip(Graphics g, Sheet sheet, string code, string text)
    {
        float dpi = g.DpiX;
        float width  = sheet.PrintWidth  / dpi * 96; // logical points
        float height = sheet.PrintHeight / dpi * 96;
        // Code as large as the width allows in the upper half.
        float codeSize = Math.Min(width / code.Length * 1.2f, height * 0.3f);
        var codeFont = new Font("Courier New", codeSize, FontStyle.Bold, GraphicsUnit.Pixel);
        var textFont = new Font("Segoe UI",    height * 0.04f, GraphicsUnit.Pixel);
        g.DrawString(code, codeFont, Brushes.Black, 0, 10);
        g.DrawString(text, textFont, Brushes.Black, 0, codeSize + 20);
        codeFont.Dispose(); textFont.Dispose();
    }

    static void DrawTestPage(Graphics g, Sheet sheet, string printerName, bool color)
    {
        float w = sheet.PrintWidth, h = sheet.PrintHeight;
        float margin = Math.Min(w, h) * 0.03f;
        var pen   = new Pen(Color.Black, 1);
        var small = new Font("Segoe UI",  9, GraphicsUnit.Point);
        var med   = new Font("Segoe UI", 12, GraphicsUnit.Point);

        g.DrawString("WeDesk",       med,   Brushes.Black, margin, margin);
        g.DrawString(printerName,    small, Brushes.Black, margin, margin + 24);
        g.DrawString(DateTime.Now.ToString("d MMM yyyy HH:mm"), small, Brushes.Black, margin, margin + 42);

        // Frame at the edge of the printable area.
        g.DrawRectangle(pen, 1, 1, w - 2, h - 2);

        // Grey steps.
        float gx = margin, gy = h * 0.4f, bw = w * 0.08f, bh = h * 0.06f;
        for (int i = 0; i < 8; i++)
        {
            int v = i * 32; g.FillRectangle(new SolidBrush(Color.FromArgb(v, v, v)), gx + i * bw, gy, bw, bh);
        }

        // Colour fields.
        if (color)
        {
            float cy = gy + bh + 10;
            g.FillRectangle(Brushes.Red,   gx,              cy, bw * 2, bh);
            g.FillRectangle(Brushes.Green, gx + bw * 2,     cy, bw * 2, bh);
            g.FillRectangle(Brushes.Blue,  gx + bw * 4,     cy, bw * 2, bh);
            g.FillRectangle(Brushes.Black, gx + bw * 6,     cy, bw * 2, bh);
        }

        // Sample text at a few sizes.
        float ty = h * 0.6f;
        foreach (int pt in new[] { 6, 8, 10, 12 })
        {
            using (var f = new Font("Segoe UI", pt, GraphicsUnit.Point))
            {
                g.DrawString($"{pt}pt — The quick brown fox", f, Brushes.Black, margin, ty);
                ty += f.GetHeight(g) + 4;
            }
        }

        pen.Dispose(); small.Dispose(); med.Dispose();
    }

    // --- DEVMODE via PrinterSettings ---

    static IntPtr GetDevMode(string printerName, bool color, bool duplex, bool onItsSide, int copies, bool collate)
    {
        var s = new PrinterSettings { PrinterName = printerName };
        s.Copies = (short)Math.Max(1, copies);
        if (copies > 1) s.Collate = collate;

        // Choose A4 from the printer's list; fall back to a custom size (hundredths of an inch).
        var page = s.DefaultPageSettings;
        page.Landscape = false;
        page.Color     = color;
        bool foundA4 = false;
        foreach (PaperSize ps in s.PaperSizes)
        {
            if (ps.Kind == PaperKind.A4) { page.PaperSize = ps; foundA4 = true; break; }
        }
        if (!foundA4) page.PaperSize = new PaperSize("A4", 827, 1169);

        if (duplex && s.CanDuplex)
            s.Duplex = onItsSide ? Duplex.Horizontal : Duplex.Vertical; // short-edge : long-edge
        else
            s.Duplex = Duplex.Simplex;

        return s.GetHdevmode(page);
    }

    // --- Bitmap info builder ---

    static byte[] MakeBitmapInfo(int w, int h, int bits)
    {
        int colours = bits == 24 ? 0 : (bits == 1 ? 2 : 256);
        var buf = new byte[40 + colours * 4];
        int i = 0;
        Write4(buf, ref i, 40); Write4(buf, ref i, w); Write4(buf, ref i, h);
        Write2(buf, ref i, 1); Write2(buf, ref i, (short)bits);
        Write4(buf, ref i, 0); Write4(buf, ref i, 0); Write4(buf, ref i, 0); Write4(buf, ref i, 0);
        Write4(buf, ref i, colours); Write4(buf, ref i, 0);
        if (bits == 1)
        {
            // index 0 = black, index 1 = white (RGBQUAD: B G R reserved)
            Write4(buf, ref i, 0x00000000);
            buf[i++] = 255; buf[i++] = 255; buf[i++] = 255; buf[i++] = 0;
        }
        else if (bits == 8)
            for (int c = 0; c < 256; c++) { buf[i++] = (byte)c; buf[i++] = (byte)c; buf[i++] = (byte)c; buf[i++] = 0; }
        return buf;
    }
    static void Write4(byte[] b, ref int i, int v) { b[i++] = (byte)v; b[i++] = (byte)(v>>8); b[i++] = (byte)(v>>16); b[i++] = (byte)(v>>24); }
    static void Write2(byte[] b, ref int i, short v) { b[i++] = (byte)v; b[i++] = (byte)(v>>8); }

    static Sheet ReadSheet(IntPtr hdc)
    {
        return new Sheet
        {
            DpiX         = GetDeviceCaps(hdc, LOGPIXELSX),
            DpiY         = GetDeviceCaps(hdc, LOGPIXELSY),
            Width        = GetDeviceCaps(hdc, PHYSICALWIDTH),
            Height       = GetDeviceCaps(hdc, PHYSICALHEIGHT),
            Left         = GetDeviceCaps(hdc, PHYSICALOFFSETX),
            Top          = GetDeviceCaps(hdc, PHYSICALOFFSETY),
            PrintWidth   = GetDeviceCaps(hdc, HORZRES),
            PrintHeight  = GetDeviceCaps(hdc, VERTRES),
        };
    }

    // --- P/Invoke (wingdi.h, kernel32.dll, winspool.drv) ---

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct DOCINFO
    {
        public int    cbSize;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpszDocName;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpszOutput;
        [MarshalAs(UnmanagedType.LPWStr)] public string lpszDatatype;
        public int    fwType;
    }

    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-createdcw
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateDC(string lpszDriver, string lpszDevice, string lpszPort, IntPtr pdm);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-deletedc
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr hdc);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-getdevicecaps
    [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr hdc, int nIndex);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-startdocw
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern int StartDocW(IntPtr hdc, [In] ref DOCINFO lpdi);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-startpage
    [DllImport("gdi32.dll")] static extern int StartPage(IntPtr hdc);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-endpage
    [DllImport("gdi32.dll")] static extern int EndPage(IntPtr hdc);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-enddoc
    [DllImport("gdi32.dll")] static extern int EndDoc(IntPtr hdc);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-abortdoc
    [DllImport("gdi32.dll")] static extern int AbortDoc(IntPtr hdc);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-stretchdibits
    [DllImport("gdi32.dll")] static extern int StretchDIBits(IntPtr hdc, int xd, int yd, int wd, int hd, int xs, int ys, int ws, int hs, IntPtr bits, IntPtr bmi, uint usage, uint rop);
    // docs.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-setstretchbltmode
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr hdc, int mode);
    // docs.microsoft.com/en-us/windows/win32/printdocs/devicecapabilities
    [DllImport("winspool.drv", CharSet = CharSet.Unicode)] static extern int DeviceCapabilities(string pDevice, string pPort, ushort fwCapability, StringBuilder pOutput, IntPtr pDevMode);
    // docs.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-globallock
    [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr hMem);
    // docs.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-globalunlock
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr hMem);
    // docs.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-globalfree
    [DllImport("kernel32.dll")] static extern IntPtr GlobalFree(IntPtr hMem);
}

class PrintException : Exception { public PrintException(string msg) : base(msg) { } }
