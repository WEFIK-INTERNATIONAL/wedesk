using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

/// <summary>
/// render.exe draws one file for WeDesk Printer. The file comes from a stranger, so this is a program of its own with low
/// rights: it reads an order from standard input, writes pieces of picture to standard output (shared/Pages.cs), and ends.
/// </summary>
static unsafe class Render
{
    const int Finest = 600; // dots per inch. More cannot be seen on paper and takes four times as long
    const int Strip = 1024; // rows that are drawn at once, so that a page never has to fit into memory. Even, for Bands

    static int Main()
    {
        SetErrorMode(SEM_FAILCRITICALERRORS | SEM_NOGPFAULTERRORBOX); // nobody is there to answer a question
        try
        {
            // Everything that is loaded from the disk is loaded before the rights are given up.
            Pdfium.FPDF_InitLibrary();
            using (var warm = new Bitmap(2, 2))
            using (var g = Graphics.FromImage(warm)) g.Clear(Color.White);
            if (!LowRights.Take()) Console.Error.WriteLine("could not give up its rights");

            var order = Order.Read(new BinaryReader(new BufferedStream(Console.OpenStandardInput(), 1 << 20)));
            var to = new BinaryWriter(new BufferedStream(Console.OpenStandardOutput(), 1 << 20));
            int code = order.Type == "pdf" ? DrawPdf(order, to) : DrawPhoto(order, to);
            to.Flush();
            return code;
        }
        catch (Exception e)
        {
            Console.Error.WriteLine(e.GetType().Name);
            return PageCount.Broken;
        }
    }

    /// <summary>Where a page goes, in dots of the picture from the corner of the printable area.</summary>
    struct Place
    {
        public int X, Y, Width, Height;
        public bool Turned;
    }

    /// <summary>
    /// Fits something of this size (in inches) into the area (in dots of the printer), or keeps its true size. What is wider
    /// than high is turned to the left, so that its top is at the left edge of the paper, where a folder has its holes.
    /// </summary>
    static Place Fit(double width, double height, double most, Sheet paper, Rectangle area, int zoomX, int zoomY)
    {
        if (!(width > 0 && height > 0 && width < 1000 && height < 1000)) throw new InvalidDataException("size");
        bool turned = width > height;
        double w = (turned ? height : width) * paper.DpiX, h = (turned ? width : height) * paper.DpiY;
        double scale = Math.Min(most, Math.Min(area.Width / w, area.Height / h));
        if (double.IsNaN(most)) scale = 1;
        w *= scale;
        h *= scale;
        // In the middle of the sheet, as long as the printer can reach everything there.
        double x = Within((paper.Width - w) / 2 - paper.Left, area.Left, area.Right - w), y = Within((paper.Height - h) / 2 - paper.Top, area.Top, area.Bottom - h);
        return new Place
        {
            X = (int)Math.Round(x / zoomX), Y = (int)Math.Round(y / zoomY),
            Width = Math.Max(1, (int)Math.Round(w / zoomX)), Height = Math.Max(1, (int)Math.Round(h / zoomY)), Turned = turned,
        };
    }

    static double Within(double at, double from, double to) { return to < from ? at : Math.Max(from, Math.Min(to, at)); }

    // ------------------------------------------------------------ PDF

    static int DrawPdf(Order order, BinaryWriter to)
    {
        // PDFium reads from these bytes until the end, so .NET must not move them.
        var file = GCHandle.Alloc(order.File, GCHandleType.Pinned);
        IntPtr document = Pdfium.FPDF_LoadMemDocument64(file.AddrOfPinnedObject(), new UIntPtr((uint)order.File.Length), null);
        if (document == IntPtr.Zero) return Pdfium.FPDF_GetLastError() == Pdfium.FPDF_ERR_PASSWORD ? PageCount.Locked : PageCount.Broken;
        int inFile = Pdfium.FPDF_GetPageCount(document);
        if (inFile < 1) return PageCount.Broken;
        var pages = Pages(order.Range, inFile);
        if (pages.Count == 0) return PageCount.NoSuchPages;

        // What somebody typed into a form is only drawn together with this. All of its functions may be missing.
        IntPtr info = Marshal.AllocHGlobal(1024);
        for (int i = 0; i < 1024; i += 4) Marshal.WriteInt32(info, i, 0);
        Marshal.WriteInt32(info, 1); // its version
        IntPtr form = Pdfium.FPDFDOC_InitFormFillEnvironment(document, info);
        if (form != IntPtr.Zero) Pdfium.FPDF_SetFormFieldHighlightAlpha(form, 0);

        var paper = order.Paper;
        int zoomX = Zoom(paper.DpiX, Finest), zoomY = Zoom(paper.DpiY, Finest);
        int width = paper.PrintWidth / zoomX, height = paper.PrintHeight / zoomY;
        double most = Pdfium.FPDF_VIEWERREF_GetPrintScaling(document) == 0 ? double.NaN : double.MaxValue; // "none": the true size
        int flags = Pdfium.FPDF_ANNOT | Pdfium.FPDF_PRINTING;
        // With dots this small, soft edges only print as fuzz.
        if (paper.DpiX / zoomX >= Bands.Fine && paper.DpiY / zoomY >= Bands.Fine) flags |= Pdfium.FPDF_RENDER_NO_SMOOTHTEXT | Pdfium.FPDF_RENDER_NO_SMOOTHPATH;

        var bands = new Bands(to, order.Color, paper, zoomX, zoomY);
        IntPtr dots = Marshal.AllocHGlobal(width * Strip * 4);
        for (int i = 0; i < pages.Count; i++)
        {
            IntPtr page = Pdfium.FPDF_LoadPage(document, pages[i]);
            if (page == IntPtr.Zero) return PageCount.Broken;
            if (form != IntPtr.Zero) Pdfium.FORM_OnAfterLoadPage(page, form);
            var place = Fit(Pdfium.FPDF_GetPageWidthF(page) / 72.0, Pdfium.FPDF_GetPageHeightF(page) / 72.0, most, paper, new Rectangle(0, 0, paper.PrintWidth, paper.PrintHeight), zoomX, zoomY);
            if (i == 0) new PageCount { InFile = inFile, ToPrint = pages.Count, OnItsSide = place.Turned }.Write(to);

            int turn = place.Turned ? 3 : 0; // quarters to the right, on top of the page's own rotation
            for (int top = 0; top < height; top += Strip)
            {
                int rows = Math.Min(Strip, height - top);
                IntPtr bitmap = Pdfium.FPDFBitmap_CreateEx(width, rows, Pdfium.FPDFBitmap_BGRx, dots, width * 4);
                if (bitmap == IntPtr.Zero) return PageCount.Broken;
                Pdfium.FPDFBitmap_FillRect(bitmap, 0, 0, width, rows, 0xFFFFFFFF);
                Pdfium.FPDF_RenderPageBitmap(bitmap, page, place.X, place.Y - top, place.Width, place.Height, turn, flags);
                if (form != IntPtr.Zero) Pdfium.FPDF_FFLDraw(form, bitmap, page, place.X, place.Y - top, place.Width, place.Height, turn, flags);
                Pdfium.FPDFBitmap_Destroy(bitmap);
                bands.Send((byte*)dots, width, rows, top);
            }
            Piece.Write(to, null);
            if (form != IntPtr.Zero) Pdfium.FORM_OnBeforeClosePage(page, form);
            Pdfium.FPDF_ClosePage(page);
        }
        return 0; // everything else ends together with the process
    }

    static int Zoom(int dpi, int finest)
    {
        if (dpi < 1) throw new InvalidDataException("resolution");
        return (dpi + finest - 1) / finest;
    }

    /// <summary>"2-3, 5" as numbers from 0, each once, in the order of the file. pagesInRange in src/lib/price.ts counts the same way.</summary>
    static List<int> Pages(string range, int count)
    {
        if (range.Trim() == "") return Enumerable.Range(0, count).ToList();
        var pages = new SortedSet<int>();
        foreach (string part in range.Split(','))
        {
            var ends = part.Split('-');
            int from, to;
            if (!int.TryParse(ends[0], out from) || !int.TryParse(ends[ends.Length - 1], out to)) continue;
            for (int page = Math.Max(from, 1); page <= Math.Min(to, count); page++) pages.Add(page - 1);
        }
        return pages.ToList();
    }

    // ------------------------------------------------------------ photos

    // Where a photo's own top left, top right and bottom left corner are when somebody looks at it, for each of the eight
    // ways of holding a phone (EXIF orientation 1 to 8). 0 is left or top, 1 is right or bottom.
    static readonly int[][] Held =
    {
        new[] { 0, 0, 1, 0, 0, 1 }, new[] { 1, 0, 0, 0, 1, 1 }, new[] { 1, 1, 0, 1, 1, 0 }, new[] { 0, 1, 1, 1, 0, 0 },
        new[] { 0, 0, 0, 1, 1, 0 }, new[] { 1, 0, 1, 1, 0, 0 }, new[] { 1, 1, 1, 0, 0, 1 }, new[] { 0, 1, 0, 0, 1, 1 },
    };

    static int DrawPhoto(Order order, BinaryWriter to)
    {
        var paper = order.Paper;
        // A photo has no edges as sharp as letters, 300 dots per inch are plenty.
        int zoomX = Zoom(paper.DpiX, 360), zoomY = Zoom(paper.DpiY, 360);
        int width = paper.PrintWidth / zoomX, height = paper.PrintHeight / zoomY;
        using (var image = Image.FromStream(new MemoryStream(order.File), false, false))
        {
            const int ORIENTATION = 0x0112;
            int held = image.PropertyIdList.Contains(ORIENTATION) ? (int)image.GetPropertyItem(ORIENTATION).Value.Take(2).DefaultIfEmpty().Max() : 1; // two bytes, whichever comes first
            var corners = Held[held >= 1 && held <= 8 ? held - 1 : 0];
            bool sideways = corners[0] == corners[2]; // its upper edge goes down instead of across
            // 8 mm to the edge of the sheet, and never larger than on a screen, where it has 96 dots for each inch.
            int left = Math.Max(0, (int)(paper.DpiX * 8 / 25.4) - paper.Left), top = Math.Max(0, (int)(paper.DpiY * 8 / 25.4) - paper.Top);
            int right = Math.Min(paper.PrintWidth, paper.Width - (int)(paper.DpiX * 8 / 25.4) - paper.Left), bottom = Math.Min(paper.PrintHeight, paper.Height - (int)(paper.DpiY * 8 / 25.4) - paper.Top);
            var place = Fit((sideways ? image.Height : image.Width) / 96.0, (sideways ? image.Width : image.Height) / 96.0, 1, paper, Rectangle.FromLTRB(left, top, right, bottom), zoomX, zoomY);

            var points = new PointF[3];
            for (int i = 0; i < 3; i++)
            {
                int x = corners[i * 2], y = corners[i * 2 + 1];
                if (place.Turned) { int old = x; x = y; y = 1 - old; }
                points[i] = new PointF(place.X + x * place.Width, place.Y + y * place.Height);
            }
            IntPtr dots = Marshal.AllocHGlobal(width * height * 4);
            using (var page = new Bitmap(width, height, width * 4, PixelFormat.Format32bppRgb, dots))
            using (var g = Graphics.FromImage(page))
            using (var edges = new ImageAttributes())
            {
                g.Clear(Color.White); // also behind what is transparent
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                edges.SetWrapMode(WrapMode.TileFlipXY); // or the outermost dots become pale
                g.DrawImage(image, points, new RectangleF(0, 0, image.Width, image.Height), GraphicsUnit.Pixel, edges);
            }
            new PageCount { InFile = 1, ToPrint = 1, OnItsSide = place.Turned }.Write(to);
            new Bands(to, order.Color, paper, zoomX, zoomY).Send((byte*)dots, width, height, 0);
            Piece.Write(to, null);
            return 0;
        }
    }

    const uint SEM_FAILCRITICALERRORS = 0x1, SEM_NOGPFAULTERRORBOX = 0x2;
    [DllImport("kernel32.dll")]
    static extern uint SetErrorMode(uint mode);
}
