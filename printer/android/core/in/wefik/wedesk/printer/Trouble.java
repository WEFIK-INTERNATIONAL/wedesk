package in.wefik.wedesk.printer;

/** Why a file cannot be printed, in the words of the site (PRINT_NOTES in src/lib/printer.ts). */
final class Trouble extends Exception {
    final String note;
    /** The true number of pages, when that is the trouble. Otherwise 0. */
    final int pages;

    Trouble(String note) { this(note, 0); }

    Trouble(String note, int pages) {
        super(note);
        this.note = note;
        this.pages = pages;
    }
}
