package in.wefik.wedesk.printer;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** The language that every printer in a network speaks (RFC 8010 and 8011), as much of it as printing needs. */
final class Ipp {
    static final int PRINT_JOB = 0x0002, CREATE_JOB = 0x0005, SEND_DOCUMENT = 0x0006, CANCEL_JOB = 0x0008, GET_JOB = 0x0009, GET_PRINTER = 0x000B;
    static final int NOT_FOUND = 0x0406, NOT_ACCEPTING = 0x0506, BUSY = 0x0507;
    private static final int INTEGER = 0x21, BOOLEAN = 0x22, ENUM = 0x23, RESOLUTION = 0x32, RANGE = 0x33, NAME = 0x42, KEYWORD = 0x44, URI = 0x45, CHARSET = 0x47, LANGUAGE = 0x48, MIME = 0x49;
    private static final int COLLECTION = 0x34, END_COLLECTION = 0x37, MEMBER = 0x4A;

    /** A question to a printer. First what belongs to the question itself, then, after job(), what belongs to the job. */
    static final class Question {
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private final DataOutputStream out = new DataOutputStream(bytes);

        Question(int operation, String printer) {
            try {
                out.writeShort(0x0101); // version 1.1: newer printers answer it, older ones refuse 2.0
                out.writeShort(operation);
                out.writeInt(1);
                out.writeByte(0x01);
            } catch (IOException e) {
                throw new AssertionError(e); // memory does not fail
            }
            add(CHARSET, "attributes-charset", "utf-8");
            add(LANGUAGE, "attributes-natural-language", "en");
            add(URI, "printer-uri", printer);
        }

        Question user() { return add(NAME, "requesting-user-name", "WeDesk"); }
        Question name(String name, String value) { return add(NAME, name, value); }
        Question mime(String name, String value) { return add(MIME, name, value); }
        Question keyword(String name, String... values) { return add(KEYWORD, name, values); }
        Question integer(String name, int value) { return raw(INTEGER, name, number(value)); }
        Question yes(String name) { return raw(BOOLEAN, name, new byte[] {1}); }

        Question job() {
            bytes.write(0x02);
            return this;
        }

        byte[] end() {
            bytes.write(0x03);
            return bytes.toByteArray();
        }

        private Question add(int tag, String name, String... values) {
            for (int i = 0; i < values.length; i++) raw(tag, i == 0 ? name : "", values[i].getBytes(StandardCharsets.UTF_8));
            return this;
        }

        private Question raw(int tag, String name, byte[] value) {
            try {
                out.writeByte(tag);
                byte[] n = name.getBytes(StandardCharsets.US_ASCII);
                out.writeShort(n.length);
                out.write(n);
                out.writeShort(value.length);
                out.write(value);
            } catch (IOException e) {
                throw new AssertionError(e);
            }
            return this;
        }

        private static byte[] number(int n) { return new byte[] {(byte) (n >> 24), (byte) (n >> 16), (byte) (n >> 8), (byte) n}; }
    }

    /** What the printer said. Values are Integer, Boolean, String, int[] (a resolution or a range) or a Map. */
    static final class Answer {
        final int status;
        private final Map<String, List<Object>> values = new HashMap<>();

        Answer(InputStream from) throws IOException {
            DataInputStream in = new DataInputStream(from);
            in.readShort();
            status = in.readUnsignedShort();
            in.readInt();
            List<Object> last = null;
            for (int tag = in.read(); tag != 0x03 && tag >= 0; tag = in.read()) {
                if (tag < 0x10) continue; // a new group. Names do not repeat in what we ask for
                String name = text(in);
                Object value = value(tag, in);
                if (!name.isEmpty()) {
                    last = new ArrayList<>();
                    values.put(name, last);
                }
                if (last != null && value != null) last.add(value);
            }
        }

        boolean ok() { return status < 0x0100; }
        List<Object> all(String name) { return values.getOrDefault(name, Collections.emptyList()); }
        boolean has(String name, Object value) { return all(name).contains(value); }
        String text(String name) { return all(name).isEmpty() ? "" : String.valueOf(all(name).get(0)); }
        /** Printers do not have to say what they can do. Then we hope for the best. */
        boolean may(String name, Object value) { return all(name).isEmpty() || has(name, value); }

        int number(String name, int otherwise) {
            List<Object> found = all(name);
            return !found.isEmpty() && found.get(0) instanceof Integer ? (Integer) found.get(0) : otherwise;
        }

        private static String text(DataInputStream in) throws IOException {
            byte[] b = new byte[in.readUnsignedShort()];
            in.readFully(b);
            return new String(b, StandardCharsets.UTF_8);
        }

        private static Object value(int tag, DataInputStream in) throws IOException {
            if (tag == COLLECTION) {
                text(in);
                Map<String, Object> inside = new HashMap<>();
                String member = "";
                for (;;) {
                    int next = in.readUnsignedByte();
                    text(in); // always empty in here
                    if (next == MEMBER) member = text(in);
                    else if (next == END_COLLECTION) {
                        text(in);
                        return inside;
                    } else {
                        Object v = value(next, in);
                        if (v != null && !inside.containsKey(member)) inside.put(member, v);
                    }
                }
            }
            byte[] b = new byte[in.readUnsignedShort()];
            in.readFully(b);
            if (tag < 0x20) return null; // "unknown", "no value"
            switch (tag) {
                case INTEGER: case ENUM: return number(b, 0);
                case BOOLEAN: return b.length > 0 && b[0] != 0;
                case RESOLUTION: return new int[] {number(b, 0), number(b, 4), b.length > 8 ? b[8] : 3};
                case RANGE: return new int[] {number(b, 0), number(b, 4)};
                default: return new String(b, StandardCharsets.UTF_8);
            }
        }

        private static int number(byte[] b, int at) {
            return b.length < at + 4 ? 0 : (b[at] & 255) << 24 | (b[at + 1] & 255) << 16 | (b[at + 2] & 255) << 8 | b[at + 3] & 255;
        }
    }

    /** The document that follows a question, written while it is being drawn. */
    interface Body {
        void write(OutputStream to) throws IOException;
        /** disconnect() on this line, from any thread, ends a write that is waiting for the printer. */
        void through(HttpURLConnection line);
    }

    /** How to reach the printer. On a phone that is the Wi-Fi, even when the internet comes from somewhere else. */
    interface Way { java.net.URLConnection open(URL url) throws IOException; }
    static final Way USUAL = url -> url.openConnection(java.net.Proxy.NO_PROXY);
    static volatile Way way = USUAL;

    /** address: ipp://192.168.1.20:631/ipp/print, or ipps://... for a printer that insists on it. seconds: 0 is for ever. */
    static Answer ask(String address, byte[] question, Body document, int seconds) throws IOException {
        URL url = new URL(address.replaceFirst("^ipp", "http")); // ipps becomes https
        Way first = way;
        HttpURLConnection c = line(first, url, question, document, seconds);
        try {
            c.connect();
        } catch (IOException e) {
            // The Wi-Fi leads nowhere, or a VPN forbids it. The way that everything else takes may still do.
            if (first == USUAL) throw e;
            c = line(USUAL, url, question, document, seconds);
        }
        try {
            try (OutputStream out = c.getOutputStream()) {
                out.write(question);
                if (document != null) document.write(out);
            }
            if (c.getResponseCode() != 200) throw new IOException("the printer answered " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) {
                return new Answer(in);
            }
        } finally {
            c.disconnect();
        }
    }

    private static HttpURLConnection line(Way by, URL url, byte[] question, Body document, int seconds) throws IOException {
        HttpURLConnection c = (HttpURLConnection) by.open(url);
        if (c instanceof HttpsURLConnection) trustPrinter((HttpsURLConnection) c);
        c.setConnectTimeout(5000);
        c.setReadTimeout(seconds * 1000);
        c.setRequestMethod("POST");
        c.setRequestProperty("Content-Type", "application/ipp");
        c.setRequestProperty("Accept", "application/ipp");
        c.setUseCaches(false);
        c.setDoOutput(true);
        if (document == null) c.setFixedLengthStreamingMode(question.length);
        else c.setChunkedStreamingMode(16 * 1024); // the size is not known before the last page is drawn
        if (document != null) document.through(c);
        return c;
    }

    /** Printers sign their own certificates, so there is nothing to check them against. This is for printers only. */
    private static void trustPrinter(HttpsURLConnection c) throws IOException {
        try {
            TrustManager any = new X509TrustManager() {
                @Override public void checkClientTrusted(X509Certificate[] chain, String type) {}
                @Override public void checkServerTrusted(X509Certificate[] chain, String type) {}
                @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            };
            SSLContext tls = SSLContext.getInstance("TLS");
            tls.init(null, new TrustManager[] {any}, new SecureRandom());
            c.setSSLSocketFactory(tls.getSocketFactory());
            c.setHostnameVerifier((host, session) -> true);
        } catch (java.security.GeneralSecurityException e) {
            throw new IOException(e);
        }
    }

    private Ipp() {}
}
