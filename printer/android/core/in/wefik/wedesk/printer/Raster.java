package in.wefik.wedesk.printer;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Pages as pictures, in the two forms that home printers take: PWG Raster (PWG 5102.4) and Apple's URF. Both are a
 * header for each page and then its lines, packed in the same way. Dots are one byte (0 is black) or red, green, blue.
 */
final class Raster {
    final boolean urf;
    final boolean color;
    final int width, height, dpi;
    private final OutputStream to;
    private final int size; // bytes for each dot
    private final byte[] line;
    private int same = -1; // how often `line` came, less one. -1: there is no line yet
    private byte[] packed;

    /** Both sides: turns over the long edge, over the short one, or not at all. */
    enum Sides { ONE, LONG, SHORT }

    Raster(OutputStream to, boolean urf, boolean color, int width, int height, int dpi, int pages) throws IOException {
        this.to = to;
        this.urf = urf;
        this.color = color;
        this.width = width;
        this.height = height;
        this.dpi = dpi;
        size = color ? 3 : 1;
        line = new byte[width * size];
        packed = new byte[line.length + width / 128 + 16];
        if (urf) to.write(ByteBuffer.allocate(12).put("UNIRAST\0".getBytes(StandardCharsets.US_ASCII)).putInt(pages).array());
        else to.write("RaS2".getBytes(StandardCharsets.US_ASCII));
    }

    /** flipX and flipY: some printers want the back of a sheet mirrored. Then the caller also sends it that way. */
    void page(Sides sides, int pages, boolean flipX, boolean flipY) throws IOException {
        if (urf) {
            ByteBuffer h = ByteBuffer.allocate(32);
            h.put((byte) (8 * size)).put((byte) (color ? 1 : 0)).put((byte) (sides == Sides.ONE ? 1 : sides == Sides.SHORT ? 2 : 3)).put((byte) 4);
            h.putInt(12, width).putInt(16, height).putInt(20, dpi);
            to.write(h.array());
            return;
        }
        ByteBuffer h = ByteBuffer.allocate(1796);
        h.put("PwgRaster".getBytes(StandardCharsets.US_ASCII));
        h.putInt(272, sides == Sides.ONE ? 0 : 1);
        h.putInt(276, dpi).putInt(280, dpi);
        h.putInt(352, Math.round(width * 72f / dpi)).putInt(356, Math.round(height * 72f / dpi)); // in points
        h.putInt(368, sides == Sides.SHORT ? 1 : 0);
        h.putInt(372, width).putInt(376, height);
        h.putInt(384, 8).putInt(388, 8 * size).putInt(392, line.length);
        h.putInt(400, color ? 19 : 18); // sRGB or grey
        h.putInt(420, size);
        h.putInt(452, pages).putInt(456, flipX ? -1 : 1).putInt(460, flipY ? -1 : 1);
        h.position(1732);
        h.put("iso_a4_210x297mm".getBytes(StandardCharsets.US_ASCII));
        to.write(h.array());
    }

    /** The next line of the page, from the top. */
    void line(byte[] dots, int from) throws IOException {
        if (same >= 0 && same < 255 && equal(dots, from)) {
            same++;
            return;
        }
        flush();
        System.arraycopy(dots, from, line, 0, line.length);
        same = 0;
    }

    void whiteLines(int count) throws IOException {
        byte[] white = new byte[line.length];
        Arrays.fill(white, (byte) 255);
        while (count-- > 0) line(white, 0);
    }

    /** Must be called at the end of every page. */
    void flush() throws IOException {
        if (same < 0) return;
        to.write(same);
        to.write(packed, 0, pack());
        same = -1;
    }

    private boolean equal(byte[] dots, int from) {
        for (int i = 0; i < line.length; i++) if (dots[from + i] != line[i]) return false;
        return true;
    }

    /** Up to 128 equal dots, or up to 128 different ones, behind a byte that says which and how many. */
    private int pack() {
        int n = 0;
        for (int x = 0; x < width; ) {
            int run = 1;
            while (x + run < width && dot(x + run, x)) run++;
            if (urf && x + run == width && white(x)) { // the rest of the line is empty
                packed[n++] = (byte) 128;
                break;
            }
            if (run > 1 || x + 1 == width) {
                for (int left = run; left > 0; left -= 128) {
                    packed[n++] = (byte) (Math.min(left, 128) - 1);
                    System.arraycopy(line, x * size, packed, n, size);
                    n += size;
                }
                x += run;
                continue;
            }
            int end = x + 1;
            while (end < width && end - x < 128 && !(end + 1 < width && dot(end + 1, end))) end++;
            int count = end - x;
            packed[n++] = (byte) (count == 1 ? 0 : 257 - count);
            System.arraycopy(line, x * size, packed, n, count * size);
            n += count * size;
            x = end;
        }
        return n;
    }

    private boolean dot(int a, int b) {
        a *= size;
        b *= size;
        return line[a] == line[b] && (size == 1 || line[a + 1] == line[b + 1] && line[a + 2] == line[b + 2]);
    }

    private boolean white(int x) {
        x *= size;
        return line[x] == -1 && (size == 1 || line[x + 1] == -1 && line[x + 2] == -1);
    }
}
