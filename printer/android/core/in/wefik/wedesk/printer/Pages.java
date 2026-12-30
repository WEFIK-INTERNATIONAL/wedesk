package in.wefik.wedesk.printer;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;

/** Puts drawn pages on sheets of paper, in the way one printer wants them. Knows which side of a sheet comes next. */
final class Pages {
    private final boolean urf, color;
    private final Sheet sheet;
    private final Raster.Sides sides;
    private final String back;
    private final int count;
    private final int size; // bytes for each dot
    private Raster raster;
    private boolean onBack;

    /** back: how the printer wants the back of a sheet, a word of pwg-raster-document-sheet-back. count: all pages of the job. */
    Pages(boolean urf, boolean color, Sheet sheet, Raster.Sides sides, String back, int count) {
        this.urf = urf;
        this.color = color;
        this.sheet = sheet;
        this.sides = sides;
        this.back = back;
        this.count = count;
        size = color ? 3 : 1;
    }

    void to(OutputStream out) throws IOException {
        raster = new Raster(out, urf, color, sheet.width, sheet.height, sheet.dpi, count);
        onBack = false;
    }

    /** One page. rows: only the part the printer can reach. null: an empty page. */
    void page(InputStream rows) throws IOException {
        // Paper that is turned over inside a printer arrives there upside down or mirrored. Some printers put that right
        // themselves, others want the picture already turned (PWG 5102.4, 4.3.5, and libcups' cupsRasterInitPWGHeader).
        boolean shortEdge = sides == Raster.Sides.SHORT;
        boolean turned = onBack && (back.equals("rotated") && !shortEdge || back.equals("manual-tumble") && shortEdge);
        boolean mirror = turned || onBack && back.equals("flipped") && shortEdge, upwards = turned || onBack && back.equals("flipped") && !shortEdge;
        raster.page(sides, count, mirror, upwards);
        onBack = sides != Raster.Sides.ONE && !onBack;
        if (rows == null) raster.whiteLines(sheet.height);
        else {
            int below = sheet.height - sheet.top - sheet.printHeight;
            byte[] line = new byte[sheet.width * size];
            Arrays.fill(line, (byte) 255);
            int from = (mirror ? sheet.width - sheet.left - sheet.printWidth : sheet.left) * size, length = sheet.printWidth * size;
            raster.whiteLines(upwards ? below : sheet.top);
            if (upwards) {
                byte[] all = new byte[length * sheet.printHeight];
                fill(rows, all, 0, all.length);
                for (int y = sheet.printHeight - 1; y >= 0; y--) {
                    System.arraycopy(all, y * length, line, from, length);
                    if (mirror) mirror(line, from);
                    raster.line(line, 0);
                }
            } else {
                for (int y = 0; y < sheet.printHeight; y++) {
                    fill(rows, line, from, length);
                    if (mirror) mirror(line, from);
                    raster.line(line, 0);
                }
            }
            raster.whiteLines(upwards ? sheet.top : below);
        }
        raster.flush();
    }

    private void mirror(byte[] line, int from) {
        for (int a = from, b = from + (sheet.printWidth - 1) * size; a < b; a += size, b -= size)
            for (int i = 0; i < size; i++) {
                byte old = line[a + i];
                line[a + i] = line[b + i];
                line[b + i] = old;
            }
    }

    private static void fill(InputStream from, byte[] to, int at, int length) throws IOException {
        for (int n; length > 0; at += n, length -= n) if ((n = from.read(to, at, length)) < 0) throw new EOFException("a page is cut off");
    }
}
