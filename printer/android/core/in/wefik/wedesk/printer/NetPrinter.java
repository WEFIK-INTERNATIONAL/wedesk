package in.wefik.wedesk.printer;

import java.io.IOException;
import java.util.List;
import java.util.Map;

/**
 * A printer in the network: what it can do, and how it is at the moment. It is asked again before every job, because
 * somebody may have put in other paper or another cartridge.
 */
final class NetPrinter {
    private static final String[] WANTED = {
        "printer-state", "printer-state-reasons", "printer-dns-sd-name", "printer-info", "printer-make-and-model", "operations-supported",
        "document-format-supported", "urf-supported", "pwg-raster-document-resolution-supported", "pwg-raster-document-type-supported",
        "pwg-raster-document-sheet-back", "printer-resolution-supported", "color-supported", "sides-supported", "print-color-mode-supported",
        "print-scaling-supported", "media-supported", "media-col-default", "media-left-margin-supported", "media-top-margin-supported",
        "media-right-margin-supported", "media-bottom-margin-supported",
    };

    final String address, name;
    /** It knows none of the two languages for pictures of pages. Only its maker's app can print on it. */
    final boolean foreign;
    final boolean color, duplex;
    private final boolean urf, grey, creates;
    private final int dpi, colorDpi;
    private final int left, top, right, bottom;
    private final String back;
    private final Ipp.Answer answer;

    /** Throws when nobody answers. */
    static NetPrinter ask(String address) throws IOException {
        Ipp.Answer a = Ipp.ask(address, new Ipp.Question(Ipp.GET_PRINTER, address).user().keyword("requested-attributes", WANTED).end(), null, 10);
        if (!a.ok()) throw new IOException("the printer answered " + Integer.toHexString(a.status));
        return new NetPrinter(address, a);
    }

    private NetPrinter(String address, Ipp.Answer a) {
        this.address = address;
        answer = a;
        String called = "";
        for (String from : new String[] {"printer-dns-sd-name", "printer-info", "printer-make-and-model"}) if (called.isEmpty()) called = a.text(from).trim();
        name = called;
        boolean pwg = a.has("document-format-supported", "image/pwg-raster");
        urf = !pwg && a.has("document-format-supported", "image/urf");
        foreign = !pwg && !urf;
        creates = a.has("operations-supported", Ipp.CREATE_JOB) && a.has("operations-supported", Ipp.SEND_DOCUMENT);
        duplex = a.has("sides-supported", "two-sided-long-edge");
        String types = urf ? "urf-supported" : "pwg-raster-document-type-supported";
        grey = urf || a.may(types, "sgray_8");
        color = (a.has("color-supported", true) || a.has("print-color-mode-supported", "color")) && a.may(types, urf ? "SRGB24" : "srgb_8");
        dpi = resolution(a, 600);
        colorDpi = resolution(a, 300); // three bytes for each dot, and photos look no better with more
        left = edge(a, "left");
        top = edge(a, "top");
        right = edge(a, "right");
        bottom = edge(a, "bottom");
        back = urf ? a.has(types, "DM2") ? "flipped" : a.has(types, "DM3") ? "rotated" : a.has(types, "DM4") ? "manual-tumble" : "normal" : a.text("pwg-raster-document-sheet-back");
    }

    /** The best the printer takes, up to this. Otherwise the least it takes. */
    private int resolution(Ipp.Answer a, int most) {
        int best = 0, least = Integer.MAX_VALUE;
        if (urf) {
            for (Object o : a.all("urf-supported")) {
                String s = String.valueOf(o);
                if (!s.matches("RS\\d+(-\\d+)*")) continue;
                for (String n : s.substring(2).split("-")) {
                    int each = Integer.parseInt(n);
                    if (each <= most) best = Math.max(best, each);
                    least = Math.min(least, each);
                }
            }
        } else {
            List<Object> all = a.all("pwg-raster-document-resolution-supported");
            for (Object o : all.isEmpty() ? a.all("printer-resolution-supported") : all) {
                if (!(o instanceof int[]) || ((int[]) o)[0] != ((int[]) o)[1] || ((int[]) o)[0] < 72) continue;
                int each = ((int[]) o)[0];
                if (each <= most) best = Math.max(best, each);
                least = Math.min(least, each);
            }
        }
        return best > 0 ? best : least < Integer.MAX_VALUE ? least : 300;
    }

    /** The part of the paper it cannot reach, in hundredths of a millimetre. A photo printer also says 0, which costs ink and cuts. */
    private static int edge(Ipp.Answer a, String side) {
        int most = -1;
        for (Object o : a.all("media-" + side + "-margin-supported")) if (o instanceof Integer) most = Math.max(most, (Integer) o);
        Object standard = a.all("media-col-default").isEmpty() ? null : a.all("media-col-default").get(0);
        Object own = standard instanceof Map ? ((Map<?, ?>) standard).get("media-" + side + "-margin") : null;
        if (most < 0 && own instanceof Integer) most = (Integer) own;
        return most < 0 ? 500 : Math.min(most, 1500);
    }

    /** Whether pages for it are drawn in colour. A printer that takes no grey pages makes them grey itself. */
    boolean drawsColor(boolean wanted) { return wanted && color || !grey; }

    Sheet sheet(boolean inColor) { return Sheet.a4(inColor ? colorDpi : dpi, left, top, right, bottom); }

    Pages pages(boolean inColor, Raster.Sides sides, int count) { return new Pages(urf, inColor, sheet(inColor), sides, back, count); }

    /** Asks for a place in its queue. With document: for printers that want everything at once. */
    Ipp.Answer start(String title, boolean wantsColor, Raster.Sides sides, Ipp.Body document) throws IOException {
        Ipp.Question q = new Ipp.Question(creates ? Ipp.CREATE_JOB : Ipp.PRINT_JOB, address).user().name("job-name", title);
        if (!creates) q.mime("document-format", format());
        q.job();
        if (answer.may("media-supported", "iso_a4_210x297mm")) q.keyword("media", "iso_a4_210x297mm");
        if (duplex) q.keyword("sides", sides == Raster.Sides.ONE ? "one-sided" : sides == Raster.Sides.LONG ? "two-sided-long-edge" : "two-sided-short-edge");
        String mode = wantsColor ? "color" : "monochrome";
        if (answer.has("print-color-mode-supported", mode)) q.keyword("print-color-mode", mode);
        if (answer.has("print-scaling-supported", "none")) q.keyword("print-scaling", "none"); // the page already fits
        return Ipp.ask(address, q.end(), creates ? null : document, creates ? 15 : 0);
    }

    /** After start(), the pages belong to this job. */
    boolean creates() { return creates; }

    Ipp.Answer send(int job, Ipp.Body document) throws IOException {
        return Ipp.ask(address, new Ipp.Question(Ipp.SEND_DOCUMENT, address).integer("job-id", job).user().mime("document-format", format()).yes("last-document").end(), document, 0);
    }

    private String format() { return urf ? "image/urf" : "image/pwg-raster"; }

    /** Why no paper is coming, in the words of the site, or null. From printer-state and printer-state-reasons (RFC 8011, 5.4.12). */
    static String trouble(Ipp.Answer a) {
        for (Object o : a.all("printer-state-reasons")) {
            String reason = String.valueOf(o);
            if (reason.endsWith("-report") || reason.endsWith("-warning")) continue; // it goes on all the same
            if (reason.startsWith("media-empty") || reason.startsWith("media-needed") || reason.startsWith("input-tray-missing")) return "paper";
            if (reason.startsWith("media-jam")) return "jam";
            if (reason.startsWith("cover-open") || reason.startsWith("door-open") || reason.startsWith("interlock-open")) return "door";
            if (reason.startsWith("shutdown")) return "offline";
            if (reason.startsWith("toner-empty") || reason.startsWith("marker-supply-empty") || reason.startsWith("marker-waste-full") || reason.startsWith("output-area-full")
                || reason.startsWith("output-tray-missing") || reason.startsWith("fuser") || reason.startsWith("paused")) return "attention";
        }
        return a.number("printer-state", 0) == 5 ? "attention" : null; // it has stopped and does not say why
    }
}
