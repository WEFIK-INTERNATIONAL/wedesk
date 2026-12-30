package in.wefik.wedesk.printer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Talks to the site. src/app/api/printer is the other side. */
final class Site {
    private static final int MOST = 16 * 1024 * 1024; // the site takes files of 10 MB at most

    /** The site no longer knows our key. */
    static final class Refused extends IOException {}

    /** The file was deleted or stopped this very moment. */
    static final class Gone extends IOException {}

    final String base;

    Site(String base) { this.base = base; }

    Map<String, Object> hello(Map<String, Object> about) throws IOException { return json(send("POST", "/api/printer/hello", null, about, 30)); }

    Map<String, Object> ask(String key, Map<String, Object> question) throws IOException { return json(send("POST", "/api/printer", key, question, 30)); }

    byte[] file(String key, String id) throws IOException { return send("GET", "/api/printer/files/" + id, key, null, 60); }

    void goodbye(String key) throws IOException { send("DELETE", "/api/printer", key, null, 5); }

    private byte[] send(String method, String path, String key, Map<String, Object> body, int seconds) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        try {
            c.setConnectTimeout(10_000);
            c.setReadTimeout(seconds * 1000);
            c.setInstanceFollowRedirects(false); // the login page of somebody's Wi-Fi is not our site
            c.setUseCaches(false);
            c.setRequestMethod(method);
            if (key != null) c.setRequestProperty("Authorization", "Bearer " + key);
            if (body != null) {
                byte[] bytes = Json.write(body).getBytes(StandardCharsets.UTF_8);
                c.setRequestProperty("Content-Type", "application/json");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
            }
            int status = c.getResponseCode();
            if (status == 401) throw new Refused();
            if (status == 410) throw new Gone();
            if (status != 200 && status != 204) throw new IOException("the site answered " + status);
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] part = new byte[16 * 1024];
                for (int n; (n = in.read(part)) >= 0; ) {
                    all.write(part, 0, n);
                    if (all.size() > MOST) throw new IOException("too much");
                }
            }
            return all.toByteArray();
        } finally {
            c.disconnect();
        }
    }

    private static Map<String, Object> json(byte[] bytes) throws IOException {
        try {
            return Json.map(new String(bytes, StandardCharsets.UTF_8));
        } catch (RuntimeException e) {
            throw new IOException("the site did not answer like our site");
        }
    }
}
