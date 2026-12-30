import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Looper;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.InetAddress;
import java.net.MulticastSocket;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * A printer in the Wi-Fi of a pretend phone, which has no neighbours: runs on the phone itself, calls out its name as printers
 * do, and passes everything on to the pretend printer on the computer. app_process / Neighbour NAME PORT COMPUTER ITS-PORT GONE.
 * First it calls out the name of a printer that has gone and never says where it is.
 */
public final class Neighbour {
    public static void main(String[] args) {
        try { live(args); } catch (Throwable t) { t.printStackTrace(System.out); } // Android would only write it into its log
    }

    private static void live(String[] args) throws Exception {
        Looper.prepareMainLooper();
        Object system = Class.forName("android.app.ActivityThread").getMethod("systemMain").invoke(null);
        NsdManager nsd = ((Context) system.getClass().getMethod("getSystemContext").invoke(system)).getSystemService(NsdManager.class);
        nsd.discoverServices("_ipp._tcp", NsdManager.PROTOCOL_DNS_SD, new NsdManager.DiscoveryListener() {
            @Override public void onServiceFound(NsdServiceInfo info) { System.out.println("hears " + info.getServiceName()); }
            @Override public void onServiceLost(NsdServiceInfo info) { }
            @Override public void onDiscoveryStarted(String type) { }
            @Override public void onDiscoveryStopped(String type) { }
            @Override public void onStartDiscoveryFailed(String type, int code) { System.out.println("cannot hear: " + code); }
            @Override public void onStopDiscoveryFailed(String type, int code) { }
        });
        thread(() -> {
            for (int i = 0; i < 5; i++) {
                gone(args[4]);
                Thread.sleep(500);
            }
            NsdServiceInfo me = new NsdServiceInfo();
            me.setServiceName(args[0]);
            me.setServiceType("_ipp._tcp");
            me.setPort(Integer.parseInt(args[1]));
            me.setAttribute("rp", "ipp/print");
            nsd.registerService(me, NsdManager.PROTOCOL_DNS_SD, new NsdManager.RegistrationListener() {
                @Override public void onServiceRegistered(NsdServiceInfo info) { System.out.println("calls out " + info.getServiceName()); }
                @Override public void onRegistrationFailed(NsdServiceInfo info, int code) { System.out.println("cannot call out: " + code); }
                @Override public void onServiceUnregistered(NsdServiceInfo info) { }
                @Override public void onUnregistrationFailed(NsdServiceInfo info, int code) { }
            });
        });
        ServerSocket door = new ServerSocket(Integer.parseInt(args[1]));
        thread(() -> {
            for (;;) {
                Socket in = door.accept(), out = new Socket(args[2], Integer.parseInt(args[3]));
                thread(() -> pass(in, out));
                thread(() -> pass(out, in));
            }
        });
        Looper.loop();
    }

    /** An answer that nobody asked for, with a name and without an address (RFC 6762). */
    private static void gone(String who) throws Exception {
        byte[] name = "\4_ipp\4_tcp\5local\0".getBytes(StandardCharsets.ISO_8859_1);
        byte[] about = ("\0\14\0\1\0\0\21\224\0" + (char) (who.length() + 3) + (char) who.length() + who + "\300\14").getBytes(StandardCharsets.ISO_8859_1);
        byte[] b = new byte[12 + name.length + about.length];
        b[2] = (byte) 0x84;
        b[7] = 1;
        System.arraycopy(name, 0, b, 12, name.length);
        System.arraycopy(about, 0, b, 12 + name.length, about.length);
        try (MulticastSocket s = new MulticastSocket(5353)) {
            for (NetworkInterface each : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!each.isUp() || each.isLoopback() || !each.supportsMulticast()) continue;
                s.setNetworkInterface(each);
                try { s.send(new DatagramPacket(b, b.length, InetAddress.getByName("224.0.0.251"), 5353)); } catch (java.io.IOException e) { System.out.println(each.getName() + ": " + e.getMessage()); }
            }
        }
    }

    private static void pass(Socket from, Socket to) throws Exception {
        try (InputStream in = from.getInputStream(); OutputStream out = to.getOutputStream()) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        }
    }

    private interface Work { void run() throws Exception; }

    private static void thread(Work work) {
        new Thread(() -> {
            try { work.run(); } catch (Exception e) { System.out.println(e); }
        }).start();
    }
}
