package in.wefik.wedesk.printer;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;

/** Finds printers by what they call out in the Wi-Fi (mDNS), as computers do. Everything here happens on the main thread. */
final class NetFinder implements Finder {
    private static final long LOOK = 30_000, REST = 10 * 60_000, PATIENCE = 10_000;

    private final Context context;
    private final NsdManager nsd;
    private NsdManager asker;
    private final WifiManager.MulticastLock ears; // or some phones do not hear the printers
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, String> found = new ConcurrentHashMap<>();
    private final List<NsdManager.DiscoveryListener> open = new ArrayList<>();
    private final Queue<NsdServiceInfo> names = new ArrayDeque<>();
    private final Map<String, long[]> asked = new HashMap<>(); // and not answered yet: when to ask again, and the pause before that
    private final Runnable look = this::look, rest = this::rest;
    private NsdManager.ResolveListener asking;
    private boolean again;
    private volatile boolean watched, over;

    NetFinder(Context context) {
        this.context = context;
        nsd = asker = context.getSystemService(NsdManager.class);
        ears = context.getApplicationContext().getSystemService(WifiManager.class).createMulticastLock("wedesk:find");
        ears.setReferenceCounted(false);
        main.post(look);
    }

    @Override public Map<String, String> now() { return found; }

    @Override public void lookAgain() {
        main.post(() -> {
            again = !open.isEmpty(); // it is looking, perhaps only for one more second. So once more after that
            if (again) return;
            main.removeCallbacks(look);
            look();
        });
    }

    /** While somebody looks at the app, who may be waiting for a printer to turn up, it does not rest. */
    void watched(boolean yes) {
        watched = yes;
        if (yes) lookAgain();
    }

    void stop() {
        over = true;
        main.post(rest);
    }

    private void look() {
        if (over || !open.isEmpty()) return;
        ears.acquire();
        for (String kind : new String[] {"_ipp._tcp", "_ipps._tcp"}) {
            NsdManager.DiscoveryListener listener = new NsdManager.DiscoveryListener() {
                @Override public void onServiceFound(NsdServiceInfo info) {
                    main.post(() -> {
                        names.add(info);
                        ask();
                    });
                }
                @Override public void onServiceLost(NsdServiceInfo info) { } // switched off. It stays in the list
                @Override public void onDiscoveryStarted(String type) { }
                @Override public void onDiscoveryStopped(String type) { }
                @Override public void onStartDiscoveryFailed(String type, int code) { main.post(() -> open.remove(this)); }
                @Override public void onStopDiscoveryFailed(String type, int code) { }
            };
            open.add(listener);
            nsd.discoverServices(kind, NsdManager.PROTOCOL_DNS_SD, listener);
        }
        main.removeCallbacks(rest);
        main.postDelayed(rest, LOOK);
    }

    private void rest() {
        for (NsdManager.DiscoveryListener listener : open) {
            try {
                nsd.stopServiceDiscovery(listener);
            } catch (IllegalArgumentException e) {
                // It never started
            }
        }
        open.clear();
        ears.release();
        if (!over) main.postDelayed(look, again || watched ? 0 : REST);
        again = false;
    }

    /**
     * Android asks for one address at a time. A printer that is switched off can still be in its list of names. It never answers,
     * and nobody may ask for another one before it does, except through a new manager. Those are never given back, so a name
     * that stays silent is asked again after 10, 20, 40 minutes and so on. Mostly it answers by itself once it is switched on.
     */
    @SuppressWarnings("deprecation") // the new way exists from Android 14 on, and the old one still works there
    private void ask() {
        if (over || asking != null) return;
        NsdServiceInfo next = names.poll();
        if (next == null) return;
        String who = next.getServiceName() + next.getServiceType();
        long now = SystemClock.elapsedRealtime();
        long[] before = asked.get(who);
        if (before != null && now < before[0]) {
            ask();
            return;
        }
        long pause = before == null ? REST : 2 * before[1];
        asked.put(who, new long[] {now + pause, pause});
        NsdManager.ResolveListener mine = asking = new NsdManager.ResolveListener() {
            @Override public void onServiceResolved(NsdServiceInfo info) { main.post(() -> known(this, who, info)); }
            @Override public void onResolveFailed(NsdServiceInfo info, int code) { main.post(() -> known(this, who, null)); }
        };
        asker.resolveService(next, mine);
        main.postDelayed(() -> {
            if (asking != mine) return;
            asking = null;
            asker = context.createConfigurationContext(context.getResources().getConfiguration()).getSystemService(NsdManager.class);
            ask();
        }, PATIENCE);
    }

    @SuppressWarnings("deprecation")
    private void known(NsdManager.ResolveListener from, String who, NsdServiceInfo info) {
        asked.remove(who);
        if (asking == from) asking = null;
        InetAddress host = info == null ? null : info.getHost();
        if (info != null && Build.VERSION.SDK_INT >= 34) for (InetAddress each : info.getHostAddresses()) if (host == null || each instanceof Inet4Address) host = each;
        if (host != null) {
            boolean safe = info.getServiceType().contains("_ipps");
            byte[] path = info.getAttributes().get("rp");
            String at = host.getHostAddress().replaceAll("%.*", ""), address = (safe ? "ipps://" : "ipp://") + (host instanceof Inet4Address ? at : "[" + at + "]") + ":" + info.getPort()
                + "/" + (path == null ? "ipp/print" : new String(path, StandardCharsets.UTF_8).replaceFirst("^/", ""));
            // The same printer calls out twice. The plain way is quicker, and it stays in this Wi-Fi.
            String old = found.get(info.getServiceName());
            if (!safe || old == null || old.startsWith("ipps:")) found.put(info.getServiceName(), address);
        }
        ask();
    }
}
