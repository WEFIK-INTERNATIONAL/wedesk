package in.wefik.wedesk.printer;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Our own two pages, written as small PDF files so that they are drawn like everything else. */
final class Slip {
    /** A sheet with the number of the job, on top of what belongs to it. */
    static byte[] job(String code, String text) {
        // Helvetica Bold: digits and most capital letters are at most 0.78 as wide as they are high.
        int large = Math.min(220, (int) (520 / (0.78 * Math.max(1, code.length()))));
        return pdf(words("B", large, 36, 790 - large * 0.72, code) + words("R", 24, 40, 740 - large * 0.72, text));
    }

    /** Shows the owner that everything arrives: the edges, grey, colours and small letters. */
    static byte[] test(boolean color, String when) {
        StringBuilder b = new StringBuilder("0.8 w 1 1 593 840 re S\n");
        b.append(words("B", 34, 40, 770, "It prints.")).append(words("R", 14, 40, 740, "WeDesk test page, " + when));
        b.append(words("R", 14, 40, 720, "The thin frame should be complete on all four sides."));
        for (int i = 0; i < 8; i++) b.append(String.format(Locale.ROOT, "%.3f g %d 610 64 60 re f\n", i / 8f, 40 + i * 64));
        String[] colors = {"0 1 1", "1 0 1", "1 1 0", "0 0 0", "1 0 0", "0 1 0", "0 0 1", "1 0.6 0"};
        if (color) for (int i = 0; i < 8; i++) b.append(String.format(Locale.ROOT, "%s rg %d 540 64 60 re f\n", colors[i], 40 + i * 64));
        int y = 500;
        for (int size : new int[] {6, 8, 10, 12}) b.append(words("R", size, 40, y -= size * 2, "These letters are " + size + " points high. 0123456789"));
        return pdf(b.toString());
    }

    private static String words(String font, int size, int x, double y, String text) {
        String plain = text.replaceAll("[\\s\\u00a0\\u202f]", " ").replaceAll("[^ -~]", "?").replaceAll("([()\\\\])", "\\\\$1");
        return String.format(Locale.ROOT, "0 g BT /%s %d Tf %d %.1f Td (%s) Tj ET\n", font, size, x, y, plain);
    }

    private static byte[] pdf(String content) {
        List<String> objects = List.of(
            "<< /Type /Catalog /Pages 2 0 R >>",
            "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 4 0 R /B 5 0 R >> >> /Contents 6 0 R >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
            "<< /Length " + content.length() + " >>\nstream\n" + content + "\nendstream");
        StringBuilder b = new StringBuilder("%PDF-1.4\n");
        List<Integer> places = new ArrayList<>();
        for (int i = 0; i < objects.size(); i++) {
            places.add(b.length());
            b.append(i + 1).append(" 0 obj\n").append(objects.get(i)).append("\nendobj\n");
        }
        int table = b.length();
        b.append("xref\n0 7\n0000000000 65535 f \n");
        for (int at : places) b.append(String.format(Locale.ROOT, "%010d 00000 n \n", at));
        b.append("trailer << /Size 7 /Root 1 0 R >>\nstartxref\n").append(table).append("\n%%EOF\n");
        return b.toString().getBytes(StandardCharsets.US_ASCII);
    }

    private Slip() {}
}
