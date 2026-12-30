package in.wefik.wedesk.printer;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;

/**
 * Turns a stranger's file into rows of dots. On a phone this happens in a process without any rights (DrawService),
 * because the file may be made to do harm. So whoever reads the rows checks their number and trusts nothing else.
 */
interface Drawer {
    /**
     * type: "pdf", "jpg" or "png". range: "1-3, 5", or null for every page.
     * Throws Trouble with the notes "locked" or "broken", which is also said when none of the wanted pages exists.
     * The last drawing has to be closed before the next one begins.
     */
    Drawn draw(String type, byte[] file, String range, boolean color, Sheet sheet) throws Trouble, IOException;

    /** The pages of one file, one after another. */
    final class Drawn implements Closeable {
        final int inFile, toPrint;
        /** The first page is wider than high. Paper printed on both sides then turns over the short edge. */
        final boolean onItsSide;
        /**
         * For each page printHeight rows from the top, each of printWidth dots: one byte (0 is black), or red, green and
         * blue. Only the printable part of the sheet; the edge is added later.
         */
        final InputStream rows;
        private final Closeable end;

        Drawn(int inFile, int toPrint, boolean onItsSide, InputStream rows, Closeable end) {
            this.inFile = inFile;
            this.toPrint = toPrint;
            this.onItsSide = onItsSide;
            this.rows = rows;
            this.end = end;
        }

        /** Also ends a drawing that is not finished. */
        @Override public void close() throws IOException {
            rows.close();
            end.close();
        }
    }
}
