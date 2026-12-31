package in.wefik.wedesk.printer;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The app without Android, on any computer: java ...Desk SITE FILE [NAME=ADDRESS]... FILE is what it remembers. It prints what
 * the screen would show and listens to: connect, disconnect, awake, end, nowhere, add ADDRESS, remove NAME, found NAME=ADDRESS.
 */
final class Desk {
    public static void main(String[] args) throws Exception {
        Path file = Path.of(args[1]);
        Memory memory = new Memory() {
            private final Properties all = new Properties();
            { if (Files.exists(file)) try (var in = Files.newInputStream(file)) { all.load(in); } }
            @Override public synchronized String get(String name) { return all.getProperty(name); }
            @Override public synchronized void set(String name, String value) {
                if (value == null) all.remove(name);
                else all.setProperty(name, value);
                try (var out = Files.newOutputStream(file)) { all.store(out, null); } catch (IOException e) { throw new RuntimeException(e); }
            }
        };
        Map<String, String> found = new ConcurrentHashMap<>();
        for (int i = 2; i < args.length; i++) found.put(args[i].split("=", 2)[0], args[i].split("=", 2)[1]);
        Finder finder = new Finder() {
            @Override public Map<String, String> now() { return found; }
            @Override public void lookAgain() { say("looks", "again"); }
        };
        Worker worker = new Worker(args[0], "1.0.0", "Pretend phone", memory, finder, Desk::draw, s -> say("kind", s.kind.name(), "code", s.code, "shop", s.shop, "line", s.line, "awake", s.awake, "newer", s.newer));
        worker.start();
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
        for (String line; (line = in.readLine()) != null; ) {
            String[] w = line.split(" ", 2);
            switch (w[0]) {
                case "connect": worker.connect(); break;
                case "disconnect": worker.disconnect(); break;
                case "awake": worker.awake(); break;
                case "end": worker.stop(); break;
                case "add": say("added", worker.add(w[1])); break;
                case "remove": worker.remove(w[1]); break;
                case "nowhere": Ipp.way = url -> new java.net.URL(url.getProtocol(), "127.0.0.1", 9, url.getFile()).openConnection(java.net.Proxy.NO_PROXY); break; // a Wi-Fi without any printer
                case "found": found.put(w[1].split("=", 2)[0], w[1].split("=", 2)[1]); break;
                default: say("unknown", line);
            }
        }
        worker.stop();
    }

    private static synchronized void say(Object... pairs) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) m.put((String) pairs[i], pairs[i + 1]);
        System.out.println(Json.write(m));
    }

    private static final java.util.concurrent.atomic.AtomicBoolean drawing = new java.util.concurrent.atomic.AtomicBoolean();

    /** What DrawService does on a phone, in this process. It draws one file at a time, and ends with it. */
    private static Drawer.Drawn draw(String type, byte[] file, String range, boolean color, Sheet sheet) throws Trouble, IOException {
        if (drawing.getAndSet(true)) throw new IllegalStateException("it is still drawing the last file");
        PipedInputStream rows = new PipedInputStream(1 << 20);
        PipedOutputStream end = new PipedOutputStream(rows);
        Picture.Order order = new Picture.Order();
        order.type = type;
        order.file = file;
        order.range = range == null ? "" : range;
        order.color = color;
        order.sheet = sheet;
        new Thread(() -> {
            try (DataOutputStream to = new DataOutputStream(end)) {
                if (!type.equals("pdf")) photo(order, to);
                else try (PdfDoc pdf = open(file)) {
                    Picture.draw(pdf, order, to);
                } catch (Trouble t) {
                    to.writeInt(t.note.equals("locked") ? Picture.LOCKED : Picture.BROKEN);
                }
            } catch (Exception e) {
                // The other end has seen enough, or the page is broken
            }
        }).start();
        DataInputStream in = new DataInputStream(rows);
        try {
            int[] n = Picture.counts(in);
            return new Drawer.Drawn(n[0], n[1], n[2] == 1, in, () -> drawing.set(false));
        } catch (Trouble | IOException e) {
            drawing.set(false);
            throw e;
        }
    }

    /** -Dpdf=CLASS takes another reader of PDF files than the one in jni/. */
    private static PdfDoc open(byte[] file) throws Exception {
        String other = System.getProperty("pdf");
        if (other == null) {
            System.loadLibrary("draw");
            return Pdf.open(file);
        }
        try {
            return (PdfDoc) Class.forName(other).getDeclaredMethod("open", byte[].class).invoke(null, (Object) file);
        } catch (java.lang.reflect.InvocationTargetException e) {
            throw (Exception) e.getCause();
        }
    }

    /** Photos are DrawService's own business. This is only here to try Picture.photo() and corners(). */
    private static void photo(Picture.Order o, DataOutputStream to) throws IOException {
        BufferedImage image = javax.imageio.ImageIO.read(new ByteArrayInputStream(o.file));
        if (image == null) {
            to.writeInt(Picture.BROKEN);
            return;
        }
        int held = Integer.getInteger("held", 1), w = o.sheet.printWidth, h = o.sheet.printHeight;
        Picture.Place at = Picture.photo(image.getWidth(), image.getHeight(), held, o.sheet);
        float[] c = Picture.corners(held, at);
        BufferedImage page = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = page.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, w, h);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.drawImage(image, new AffineTransform((c[2] - c[0]) / image.getWidth(), (c[3] - c[1]) / image.getWidth(), (c[4] - c[0]) / image.getHeight(), (c[5] - c[1]) / image.getHeight(), c[0], c[1]), null);
        Picture.start(to, 1, 1, at.turned);
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            int p = page.getRGB(x, y), r = p >> 16 & 255, green = p >> 8 & 255, b = p & 255;
            if (o.color) to.write(new byte[] {(byte) r, (byte) green, (byte) b});
            else to.write((299 * r + 587 * green + 114 * b) / 1000);
        }
    }
}
