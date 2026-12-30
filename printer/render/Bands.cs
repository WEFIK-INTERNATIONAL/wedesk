using System;
using System.IO;

/// <summary>
/// Cuts a picture into bands and keeps print jobs small: what is white is left out, what is only black and white (nearly
/// every page) goes with one bit for each dot, and photos and tones go at half the resolution.
/// </summary>
sealed unsafe class Bands
{
    public const int Fine = 500; // from so many dots per inch on, half of them are enough for tones
    const int Rows = 64;
    const uint White = 0xFFFFFF;

    readonly BinaryWriter _to;
    readonly bool _color;
    readonly int _zoomX, _zoomY, _stepX, _stepY;
    byte[] _data = new byte[0];

    public Bands(BinaryWriter to, bool color, Sheet paper, int zoomX, int zoomY)
    {
        _to = to;
        _color = color;
        _zoomX = zoomX;
        _zoomY = zoomY;
        _stepX = paper.DpiX / zoomX >= Fine ? 2 : 1;
        _stepY = paper.DpiY / zoomY >= Fine ? 2 : 1;
    }

    /// <summary>Four bytes for each dot: blue, green, red and one that means nothing. The first row is number `top` of the page.</summary>
    public void Send(byte* dots, int width, int rows, int top)
    {
        for (int first = 0; first < rows; first += Rows) SendBand((uint*)dots + (long)first * width, width, Math.Min(Rows, rows - first), top + first);
    }

    void SendBand(uint* dots, int width, int rows, int top)
    {
        // The smallest rectangle around everything that is not white.
        int left = width, right = -1, up = -1, down = -1;
        for (int y = 0; y < rows; y++)
        {
            uint* row = dots + (long)y * width;
            int l = 0, r = width - 1;
            while (l < width && (row[l] & White) == White) l++;
            if (l == width) continue;
            while ((row[r] & White) == White) r--;
            if (up < 0) up = y;
            down = y;
            left = Math.Min(left, l);
            right = Math.Max(right, r);
        }
        if (up < 0) return;

        bool plain = true, grey = true; // only black and white, only tones of grey
        for (int y = up; y <= down && (grey || !_color); y++)
        {
            uint* dot = dots + (long)y * width + left;
            for (uint* end = dot + (right - left + 1); dot < end; dot++)
            {
                uint v = *dot & White;
                if (v == 0 || v == White) continue;
                if (!_color) *dot = v = (299 * (v >> 16) + 587 * (v >> 8 & 255) + 114 * (v & 255) + 500) / 1000 * 0x010101;
                if (v == 0 || v == White) continue;
                plain = false;
                if ((v & 0xFFFF) != v >> 8) grey = false;
            }
        }

        int stepX = plain ? 1 : _stepX, stepY = plain ? 1 : _stepY;
        left -= left % stepX;
        up -= up % stepY;
        var piece = new Piece
        {
            X = left * _zoomX, Y = (top + up) * _zoomY, Width = (right - left) / stepX + 1, Height = (down - up) / stepY + 1,
            ZoomX = _zoomX * stepX, ZoomY = _zoomY * stepY, Bits = plain ? 1 : grey ? 8 : 24,
        };
        int stride = Piece.Stride(piece.Width, piece.Bits), parts = piece.Bits / 8;
        if (_data.Length < stride * piece.Height) _data = new byte[stride * piece.Height];
        piece.Data = _data;
        fixed (byte* data = _data)
        {
            for (int y = 0; y < piece.Height; y++)
            {
                int row = up + (piece.Height - 1 - y) * stepY; // Windows wants the lowest row first
                byte* to = data + y * stride;
                int used = 0;
                if (plain)
                {
                    uint* dot = dots + (long)row * width + left;
                    for (int x = 0; x < piece.Width; x += 8)
                    {
                        int bits = 0;
                        for (int i = Math.Min(7, piece.Width - 1 - x); i >= 0; i--) if ((dot[x + i] & 1) != 0) bits |= 128 >> i;
                        to[used++] = (byte)bits;
                    }
                }
                else
                {
                    // The middle of 2 x 2 dots, or of four times the same one. At the edge there may be only one.
                    byte* a = (byte*)(dots + (long)row * width), b = (byte*)(dots + (long)Math.Min(row + stepY - 1, rows - 1) * width);
                    for (int x = 0; x < piece.Width; x++)
                    {
                        int at = left + x * stepX, one = at * 4, two = Math.Min(at + stepX - 1, width - 1) * 4;
                        for (int part = 0; part < parts; part++) to[used++] = (byte)((a[one + part] + a[two + part] + b[one + part] + b[two + part] + 2) >> 2);
                    }
                }
                while (used < stride) to[used++] = 0;
            }
        }
        Piece.Write(_to, piece);
    }
}
