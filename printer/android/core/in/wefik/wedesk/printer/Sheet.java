package in.wefik.wedesk.printer;

/** The paper, in dots of the picture that goes to the printer. left and top: the edge it cannot print on. */
final class Sheet {
    final int dpi, width, height, left, top, printWidth, printHeight;

    Sheet(int dpi, int width, int height, int left, int top, int printWidth, int printHeight) {
        this.dpi = dpi;
        this.width = width;
        this.height = height;
        this.left = left;
        this.top = top;
        this.printWidth = printWidth;
        this.printHeight = printHeight;
    }

    /** An upright A4 page. The margins are in hundredths of a millimetre, the way printers say them. */
    static Sheet a4(int dpi, int left, int top, int right, int bottom) {
        int width = 21000 * dpi / 2540, height = 29700 * dpi / 2540; // never a dot more than the paper has
        int l = up(left, dpi), t = up(top, dpi);
        return new Sheet(dpi, width, height, l, t, width - l - up(right, dpi), height - t - up(bottom, dpi));
    }

    private static int up(int hundredths, int dpi) { return (int) Math.ceil(hundredths * dpi / 2540.0); }
}
