package in.wefik.wedesk.printer;

import java.io.Closeable;
import java.io.IOException;

/** An open PDF file. */
interface PdfDoc extends Closeable {
    int pages();

    /** In points, with the page's own rotation. */
    float width(int page) throws IOException;

    float height(int page) throws IOException;

    /** False when the file says that it has to keep its true size. */
    boolean mayBeScaled();

    /**
     * Draws some rows of a picture that is `width` dots wide, from row `first` on: one byte for each dot (0 is black), or
     * red, green and blue. The page is where `at` says.
     */
    void draw(int page, byte[] out, int width, int first, int rows, Picture.Place at, boolean color, boolean smooth) throws IOException;
}
