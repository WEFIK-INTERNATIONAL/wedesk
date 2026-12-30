package in.wefik.wedesk.printer;

import java.io.DataInputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Hears the empty message that says "there is something to do", over Supabase Realtime. Without it the app has to ask every
 * few seconds. Android has no WebSocket of its own, so the little that is needed of one is here (RFC 6455).
 */
final class Listener {
    private static final int BEAT = 25_000;

    private final Runnable wake;
    private final SecureRandom random = new SecureRandom();
    private String url, topic;
    private int round;
    private volatile boolean joined;
    private volatile Socket socket;

    Listener(Runnable wake) { this.wake = wake; }

    /** It would hear a message now. */
    boolean joined() { return joined; }

    /** null: stop listening. The same channel again: nothing changes. */
    synchronized void listen(String url, String topic) {
        if (java.util.Objects.equals(url, this.url) && java.util.Objects.equals(topic, this.topic)) return;
        this.url = url;
        this.topic = topic;
        int mine = ++round;
        joined = false;
        close(socket);
        if (url == null) return;
        Thread t = new Thread(() -> stay(url, topic, mine), "listener");
        t.setDaemon(true);
        t.start();
    }

    private synchronized boolean over(int mine) { return mine != round; }

    private void stay(String url, String topic, int mine) {
        for (int pause = 5; !over(mine); pause = Math.min(pause * 2, 120)) {
            try {
                hear(url, topic, mine);
            } catch (IOException | RuntimeException e) {
                // The next try. The address contains a key, so it is not written anywhere
            }
            if (over(mine)) return;
            if (joined) pause = 5;
            joined = false;
            try { Thread.sleep(pause * 1000L); } catch (InterruptedException e) { return; }
        }
    }

    private void hear(String address, String topic, int mine) throws IOException {
        URI at = URI.create(address);
        boolean safe = at.getScheme().equals("wss");
        int port = at.getPort() > 0 ? at.getPort() : safe ? 443 : 80;
        Socket s = new Socket();
        socket = s;
        try {
            s.connect(new InetSocketAddress(at.getHost(), port), 10_000);
            s.setSoTimeout(15_000);
            if (safe) {
                SSLSocket tls = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault()).createSocket(s, at.getHost(), port, true);
                SSLParameters rules = tls.getSSLParameters();
                rules.setEndpointIdentificationAlgorithm("HTTPS"); // or nobody looks whose certificate it is
                tls.setSSLParameters(rules);
                tls.startHandshake();
                socket = s = tls;
            }
            if (over(mine)) return;
            DataInputStream in = new DataInputStream(new java.io.BufferedInputStream(s.getInputStream()));
            OutputStream out = s.getOutputStream();
            byte[] key = new byte[16];
            random.nextBytes(key);
            out.write(("GET " + at.getRawPath() + (at.getRawQuery() == null ? "" : "?" + at.getRawQuery()) + " HTTP/1.1\r\nHost: " + at.getHost() + (at.getPort() > 0 ? ":" + port : "")
                + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + Base64.getEncoder().encodeToString(key) + "\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            if (!line(in).startsWith("HTTP/1.1 101")) throw new IOException("no WebSocket");
            while (!line(in).isEmpty()) { }

            say(out, "{\"topic\":" + Json.write(topic) + ",\"event\":\"phx_join\",\"payload\":{\"config\":{\"broadcast\":{\"ack\":false,\"self\":false},\"presence\":{\"enabled\":false},\"private\":false}},\"ref\":\"1\",\"join_ref\":\"1\"}");
            s.setSoTimeout(BEAT);
            boolean quiet = false;
            long beat = System.nanoTime();
            StringBuilder text = new StringBuilder();
            for (;;) {
                int first = -1;
                try {
                    first = in.readUnsignedByte();
                    quiet = false;
                } catch (SocketTimeoutException e) {
                    // Every heartbeat is answered. Two of them without a sound: the line is dead, whatever Android believes.
                    if (quiet) throw e;
                    quiet = true;
                }
                // Also when there is a lot to hear: Supabase hangs up on somebody who says nothing for a minute.
                if (quiet || System.nanoTime() - beat > BEAT * 1_000_000L) {
                    beat = System.nanoTime();
                    say(out, "{\"topic\":\"phoenix\",\"event\":\"heartbeat\",\"payload\":{},\"ref\":\"2\"}");
                }
                if (quiet) continue;
                int size = in.readUnsignedByte() & 127;
                long length = size == 126 ? in.readUnsignedShort() : size == 127 ? in.readLong() : size;
                if (length < 0 || length > 1 << 20) throw new IOException("too long");
                byte[] data = new byte[(int) length];
                in.readFully(data);
                int kind = first & 15;
                if (kind == 8) return;
                if (kind == 9) frame(out, 10, data);
                if (kind > 1) continue;
                text.append(new String(data, StandardCharsets.UTF_8)); // what we get is plain ASCII, so parts of letters do not occur
                if ((first & 128) == 0) continue;
                Map<String, Object> message = Json.map(text.toString());
                text.setLength(0);
                String what = String.valueOf(message.get("event"));
                if (what.equals("phx_reply") && "1".equals(message.get("ref"))) {
                    if (!"ok".equals(((Map<?, ?>) message.get("payload")).get("status"))) return;
                    synchronized (this) { joined = mine == round; }
                    wake.run(); // whatever was said before it could hear
                } else if (what.equals("broadcast")) wake.run();
                else if (what.equals("phx_error") || what.equals("phx_close")) return;
            }
        } finally {
            close(s);
        }
    }

    private static String line(DataInputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n'; ) {
            if (c < 0 || b.length() > 8000) throw new EOFException();
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }

    private void say(OutputStream out, String text) throws IOException { frame(out, 1, text.getBytes(StandardCharsets.UTF_8)); }

    /** What a client sends is always mixed with four random bytes. */
    private void frame(OutputStream out, int kind, byte[] data) throws IOException {
        byte[] mask = new byte[4];
        random.nextBytes(mask);
        ByteBuffer b = ByteBuffer.allocate(data.length + 8).put((byte) (128 | kind));
        if (data.length < 126) b.put((byte) (128 | data.length));
        else b.put((byte) (128 | 126)).putShort((short) data.length);
        b.put(mask);
        for (int i = 0; i < data.length; i++) b.put((byte) (data[i] ^ mask[i & 3]));
        out.write(b.array(), 0, b.position());
        out.flush();
    }

    private static void close(Socket s) {
        try {
            if (s != null) s.close();
        } catch (IOException e) {
            // It is gone either way
        }
    }
}
