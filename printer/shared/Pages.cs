using System;
using System.IO;

// What WeDesk Printer and its helper render.exe say to each other. Both programs compile this file.
//
// The helper gets one file from a stranger and the measures of the paper. It sends back nothing but pieces of picture.
// It may have been taken over by a harmful file, so everything it says is checked here before it is used.

/// <summary>The paper, in the printer's own dots. Left and Top are the edge the printer cannot reach.</summary>
struct Sheet
{
    public int DpiX, DpiY;
    public int Width, Height;
    public int Left, Top;
    public int PrintWidth, PrintHeight;

    public void Write(BinaryWriter to)
    {
        foreach (int n in new[] { DpiX, DpiY, Width, Height, Left, Top, PrintWidth, PrintHeight }) to.Write(n);
    }

    public static Sheet Read(BinaryReader from)
    {
        return new Sheet
        {
            DpiX = from.ReadInt32(), DpiY = from.ReadInt32(),
            Width = from.ReadInt32(), Height = from.ReadInt32(),
            Left = from.ReadInt32(), Top = from.ReadInt32(),
            PrintWidth = from.ReadInt32(), PrintHeight = from.ReadInt32(),
        };
    }
}

/// <summary>What the helper is asked to draw. One order for each start of the helper.</summary>
sealed class Order
{
    const int Mark = 0x314B4457; // "WDK1", so that two versions never misunderstand each other
    public string Type; // "pdf", "jpg" or "png"
    public bool Color;
    public string Range = ""; // "1-3, 5", or empty for every page
    public Sheet Paper;
    public byte[] File;

    public void Write(BinaryWriter to)
    {
        to.Write(Mark);
        to.Write(Type);
        to.Write(Color);
        to.Write(Range ?? "");
        Paper.Write(to);
        to.Write(File.Length);
        to.Write(File);
        to.Flush();
    }

    public static Order Read(BinaryReader from)
    {
        int mark = from.ReadInt32();
        // With some language settings of Windows, .NET puts three bytes of its own (a byte order mark) before everything else.
        if ((mark & 0xFFFFFF) == 0xBFBBEF) mark = (int)((uint)mark >> 24) | from.ReadUInt16() << 8 | from.ReadByte() << 24;
        if (mark != Mark) throw new InvalidDataException("not an order");
        var order = new Order { Type = from.ReadString(), Color = from.ReadBoolean(), Range = from.ReadString(), Paper = Sheet.Read(from) };
        int length = from.ReadInt32();
        order.File = from.ReadBytes(length);
        if (order.File.Length != length) throw new EndOfStreamException();
        return order;
    }
}

/// <summary>
/// The helper's first answer. Then comes, for each page, any number of pieces and an end mark (Piece.Write with null).
/// When there is nothing to draw it says nothing and ends with one of the exit codes.
/// </summary>
struct PageCount
{
    public const int Broken = 2, Locked = 3, NoSuchPages = 4; // exit codes. 0 is fine, anything else is a crash

    public int InFile;
    public int ToPrint;
    public bool OnItsSide; // the first page is wider than high, so paper printed on both sides turns over the short edge

    public void Write(BinaryWriter to)
    {
        to.Write(InFile);
        to.Write(ToPrint);
        to.Write(OnItsSide);
        to.Flush();
    }

    public static PageCount Read(BinaryReader from)
    {
        var count = new PageCount { InFile = from.ReadInt32(), ToPrint = from.ReadInt32(), OnItsSide = from.ReadBoolean() };
        if (count.InFile < 1 || count.ToPrint < 1 || count.ToPrint > count.InFile) throw new InvalidDataException("page count");
        return count;
    }
}

/// <summary>
/// A part of a page. White parts are never sent. Data is what Windows calls a DIB: the bottom row first, every row filled
/// up to a multiple of 4 bytes. 1 bit: 0 is black and 1 is white. 8 bits: grey, 0 is black. 24 bits: blue, green, red.
/// X and Y are the printer's dots from the top left corner of the printable area. Each dot of the picture covers
/// ZoomX times ZoomY dots of the printer.
/// </summary>
sealed class Piece
{
    public int X, Y, Width, Height, ZoomX, ZoomY, Bits;
    public byte[] Data;

    public static int Stride(int width, int bits) { return (width * bits + 31) / 32 * 4; }

    public static void Write(BinaryWriter to, Piece piece)
    {
        to.Write(piece != null);
        if (piece == null) { to.Flush(); return; }
        foreach (int n in new[] { piece.X, piece.Y, piece.Width, piece.Height, piece.ZoomX, piece.ZoomY, piece.Bits }) to.Write(n);
        to.Write(piece.Data, 0, Stride(piece.Width, piece.Bits) * piece.Height);
    }

    /// <summary>null at the end of a page.</summary>
    public static Piece Read(BinaryReader from, Sheet paper)
    {
        if (!from.ReadBoolean()) return null;
        var p = new Piece
        {
            X = from.ReadInt32(), Y = from.ReadInt32(), Width = from.ReadInt32(), Height = from.ReadInt32(),
            ZoomX = from.ReadInt32(), ZoomY = from.ReadInt32(), Bits = from.ReadInt32(),
        };
        // long, because a harmful helper would try numbers whose product starts again at zero.
        bool fits = p.X >= 0 && p.Y >= 0 && p.Width > 0 && p.Height > 0 && p.ZoomX > 0 && p.ZoomY > 0
            && p.X + (long)p.Width * p.ZoomX <= paper.PrintWidth + p.ZoomX && p.Y + (long)p.Height * p.ZoomY <= paper.PrintHeight + p.ZoomY
            && (p.Bits == 1 || p.Bits == 8 || p.Bits == 24);
        long size = fits ? (long)Stride(p.Width, p.Bits) * p.Height : 0;
        if (!fits || size > 256L * 1024 * 1024) throw new InvalidDataException("piece");
        p.Data = from.ReadBytes((int)size);
        if (p.Data.Length != size) throw new EndOfStreamException();
        return p;
    }
}
