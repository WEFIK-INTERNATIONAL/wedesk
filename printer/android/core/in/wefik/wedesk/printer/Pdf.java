package in.wefik.wedesk.printer;

import java.io.IOException;

/** A PDF file in PDFium. The C part is in jni/draw.c. */
final class Pdf implements PdfDoc {
    private static final int PASSWORD = 4; // FPDF_ERR_PASSWORD

    private long doc;

    private Pdf(long doc) { this.doc = doc; }

    static PdfDoc open(byte[] file) throws Trouble {
        long doc = open0(file);
        if (doc == -PASSWORD) throw new Trouble("locked");
        if (doc <= 0 && doc >= -99) throw new Trouble("broken");
        return new Pdf(doc);
    }

    @Override public int pages() { return pages(doc); }
    @Override public float width(int page) throws IOException { return size(page, false); }
    @Override public float height(int page) throws IOException { return size(page, true); }
    @Override public boolean mayBeScaled() { return scaled(doc); }

    private float size(int page, boolean height) throws IOException {
        float size = size(doc, page, height);
        if (size < 0) throw new IOException("page " + page);
        return size;
    }

    @Override public void draw(int page, byte[] out, int width, int first, int rows, Picture.Place at, boolean color, boolean smooth) throws IOException {
        if (!draw(doc, page, out, width, first, rows, at.x, at.y, at.width, at.height, at.turned ? 3 : 0, color, smooth)) throw new IOException("page " + page);
    }

    @Override public void close() {
        if (doc != 0) close(doc);
        doc = 0;
    }

    private static native long open0(byte[] file);
    private static native int pages(long doc);
    private static native float size(long doc, int page, boolean height);
    private static native boolean scaled(long doc);
    private static native boolean draw(long doc, int page, byte[] out, int width, int first, int rows, int x, int y, int sizeX, int sizeY, int turn, boolean color, boolean smooth);
    private static native void close(long doc);
}
