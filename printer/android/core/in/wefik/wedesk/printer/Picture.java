package in.wefik.wedesk.printer;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.util.SortedSet;
import java.util.TreeSet;

/**
 * What a process without rights is asked to draw, where a page or a photo goes on the paper, and what comes back. The same
 * rules as in printer/render/Render.cs, so that a phone prints like a computer.
 */
final class Picture {
    /** The first number that comes back. After FINE: pages in the file, pages to print, 1 if the first one lies on its side, then the rows. */
    static final int FINE = 0, BROKEN = 1, LOCKED = 2, NO_SUCH_PAGES = 3;
    static final int ROWS = 1024; // that are drawn at once

    // ------------------------------------------------------------ the order

    static final class Order {
        String type, range;
        boolean color;
        Sheet sheet;
        byte[] file;
    }

    static void write(DataOutputStream to, String type, byte[] file, String range, boolean color, Sheet s) throws IOException {
        to.writeUTF(type);
        to.writeUTF(range == null ? "" : range);
        to.writeBoolean(color);
        for (int n : new int[] {s.dpi, s.width, s.height, s.left, s.top, s.printWidth, s.printHeight, file.length}) to.writeInt(n);
        to.write(file);
        to.flush();
    }

    static Order read(DataInputStream from) throws IOException {
        Order o = new Order();
        o.type = from.readUTF();
        o.range = from.readUTF();
        o.color = from.readBoolean();
        o.sheet = new Sheet(from.readInt(), from.readInt(), from.readInt(), from.readInt(), from.readInt(), from.readInt(), from.readInt());
        o.file = new byte[from.readInt()];
        from.readFully(o.file);
        return o;
    }

    /** Reads what comes back up to the first row. The other process may have been taken over by a harmful file. */
    static int[] counts(DataInputStream from) throws IOException, Trouble {
        int status;
        try {
            status = from.readInt();
        } catch (EOFException e) {
            status = BROKEN; // it has crashed
        }
        if (status == LOCKED) throw new Trouble("locked");
        if (status != FINE) throw new Trouble("broken");
        int inFile = from.readInt(), toPrint = from.readInt(), side = from.readInt();
        if (inFile < 1 || toPrint < 1 || toPrint > inFile || inFile > 99_999) throw new Trouble("broken");
        return new int[] {inFile, toPrint, side};
    }

    static void start(DataOutputStream to, int inFile, int toPrint, boolean onItsSide) throws IOException {
        for (int n : new int[] {FINE, inFile, toPrint, onItsSide ? 1 : 0}) to.writeInt(n);
    }

    // ------------------------------------------------------------ the place on the paper

    /** In dots from the corner of the part that the printer can reach. */
    static final class Place {
        final int x, y, width, height;
        /** A quarter to the left. */
        final boolean turned;

        Place(int x, int y, int width, int height, boolean turned) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
            this.turned = turned;
        }
    }

    /**
     * Fits something of this size (in inches) into the area, at most `most` times as large, or in its true size (NaN). What is
     * wider than high is turned to the left, so that its top is at the left edge of the paper.
     */
    private static Place fit(double width, double height, double most, Sheet paper, int left, int top, int right, int bottom) throws IOException {
        if (!(width > 0 && height > 0 && width < 1000 && height < 1000)) throw new IOException("size");
        boolean turned = width > height;
        double w = (turned ? height : width) * paper.dpi, h = (turned ? width : height) * paper.dpi;
        double scale = Double.isNaN(most) ? 1 : Math.min(most, Math.min((right - left) / w, (bottom - top) / h));
        w *= scale;
        h *= scale;
        // In the middle of the sheet, as long as the printer can reach everything there.
        double x = within((paper.width - w) / 2 - paper.left, left, right - w), y = within((paper.height - h) / 2 - paper.top, top, bottom - h);
        return new Place((int) Math.round(x), (int) Math.round(y), Math.max(1, (int) Math.round(w)), Math.max(1, (int) Math.round(h)), turned);
    }

    private static double within(double at, double from, double to) { return to < from ? at : Math.max(from, Math.min(to, at)); }

    static Place page(PdfDoc pdf, int page, Sheet paper) throws IOException {
        return fit(pdf.width(page) / 72.0, pdf.height(page) / 72.0, pdf.mayBeScaled() ? Double.MAX_VALUE : Double.NaN, paper, 0, 0, paper.printWidth, paper.printHeight);
    }

    // Where a photo's own top left, top right and bottom left corner are when somebody looks at it, for each of the eight
    // ways of holding a phone (EXIF orientation 1 to 8). 0 is left or top, 1 is right or bottom.
    private static final int[][] HELD = {
        {0, 0, 1, 0, 0, 1}, {1, 0, 0, 0, 1, 1}, {1, 1, 0, 1, 1, 0}, {0, 1, 1, 1, 0, 0}, {0, 0, 0, 1, 1, 0}, {1, 0, 1, 1, 0, 0}, {1, 1, 1, 0, 0, 1}, {0, 1, 0, 0, 1, 1},
    };

    private static int[] held(int orientation) { return HELD[orientation >= 1 && orientation <= 8 ? orientation - 1 : 0]; }

    /** A photo keeps 8 mm to the edge of the sheet and is never larger than on a screen with 96 dots for each inch. */
    static Place photo(int width, int height, int orientation, Sheet paper) throws IOException {
        boolean sideways = held(orientation)[0] == held(orientation)[2]; // its upper edge goes down instead of across
        int edge = (int) (paper.dpi * 8 / 25.4);
        return fit((sideways ? height : width) / 96.0, (sideways ? width : height) / 96.0, 1, paper, Math.max(0, edge - paper.left), Math.max(0, edge - paper.top),
            Math.min(paper.printWidth, paper.width - edge - paper.left), Math.min(paper.printHeight, paper.height - edge - paper.top));
    }

    /** Where those three corners of the photo go on the paper: x and y of each. */
    static float[] corners(int orientation, Place at) {
        float[] to = new float[6];
        for (int i = 0; i < 6; i += 2) {
            int x = held(orientation)[i], y = held(orientation)[i + 1];
            if (at.turned) {
                int old = x;
                x = y;
                y = 1 - old;
            }
            to[i] = at.x + x * at.width;
            to[i + 1] = at.y + y * at.height;
        }
        return to;
    }

    // ------------------------------------------------------------ the pages of a PDF

    static void draw(PdfDoc pdf, Order order, DataOutputStream to) throws IOException {
        Sheet s = order.sheet;
        int[] pages = pages(order.range, pdf.pages());
        if (pages.length == 0) {
            to.writeInt(NO_SUCH_PAGES);
            return;
        }
        int size = order.color ? 3 : 1;
        byte[] rows = new byte[s.printWidth * size * Math.min(ROWS, s.printHeight)];
        for (int i = 0; i < pages.length; i++) {
            Place at = page(pdf, pages[i], s);
            if (i == 0) start(to, pdf.pages(), pages.length, at.turned);
            for (int first = 0; first < s.printHeight; first += ROWS) {
                int count = Math.min(ROWS, s.printHeight - first);
                // With dots this small, soft edges only print as fuzz.
                pdf.draw(pages[i], rows, s.printWidth, first, count, at, order.color, s.dpi < 500);
                to.write(rows, 0, s.printWidth * size * count);
            }
        }
    }

    /** "2-3, 5" as numbers from 0, each once, in the order of the file. pagesInRange in src/lib/price.ts counts the same way. */
    static int[] pages(String range, int count) {
        SortedSet<Integer> pages = new TreeSet<>();
        if (range.trim().isEmpty()) for (int i = 0; i < count; i++) pages.add(i);
        else for (String part : range.split(",")) {
            String[] ends = part.trim().split("-");
            try {
                int from = Integer.parseInt(ends[0].trim()), to = Integer.parseInt(ends[ends.length - 1].trim());
                for (int page = Math.max(from, 1); page <= Math.min(to, count); page++) pages.add(page - 1);
            } catch (NumberFormatException e) {
                // Not a page
            }
        }
        return pages.stream().mapToInt(i -> i).toArray();
    }

    private Picture() {}
}
