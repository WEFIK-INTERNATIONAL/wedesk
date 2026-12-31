package in.wefik.wedesk.printer;

import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiManager;
import android.os.Binder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import java.net.Proxy;
import java.util.List;

/**
 * Prints while nobody looks at the phone. Android lets a program go on only when it says so in a notification, so there is
 * one as long as this phone belongs to a shop.
 */
public final class PrintService extends Service implements Screen {
    private static final String CHANNEL = "printer";
    /** How long the alarm waits while there may be work, and while the shop is closed. */
    private static final long OFTEN = 60_000, RARELY = 10 * 60_000;

    /** What the screen may do. */
    final class Local extends Binder {
        void watch(Screen s) {
            screen = s;
            finder.watched(s != null);
            if (s != null && last != null) s.show(last);
        }
        void connect() { worker.connect(); }
        void disconnect() { worker.disconnect(); }
        String page() { return worker.page(); }
        List<Printers.One> printers() { return worker.printers(); }
        boolean add(String address) { return worker.add(address); }
        void remove(String name) { worker.remove(name); }
    }

    private volatile Screen screen;
    private volatile Screen.State last;
    private Worker worker;
    private NetFinder finder;
    private PowerManager.WakeLock awake;
    private WifiManager.WifiLock wifi;
    private boolean started, busy; // busy: it has to stay awake
    private volatile boolean gone; // Android has ended it, perhaps while it was asking the site
    private final ConnectivityManager.NetworkCallback internet = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network n) { worker.awake(); }
    };
    /** Many small printers open a Wi-Fi of their own that leads nowhere else. The internet then comes over the mobile network. */
    private final ConnectivityManager.NetworkCallback near = new ConnectivityManager.NetworkCallback() {
        private Network last;

        @Override public void onAvailable(Network n) {
            last = n;
            Ipp.way = url -> n.openConnection(url, Proxy.NO_PROXY);
            finder.lookAgain();
        }
        @Override public void onLost(Network n) { if (n.equals(last)) Ipp.way = url -> url.openConnection(Proxy.NO_PROXY); } // the next one can come first
    };

    @Override public void onCreate() {
        NotificationChannel channel = new NotificationChannel(CHANNEL, getString(R.string.channel), NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);

        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "wedesk:print");
        awake.setReferenceCounted(false);
        wifi = wifi();
        wifi.setReferenceCounted(false);

        Prefs memory = new Prefs(this);
        finder = new NetFinder(this);
        worker = new Worker(site(this, memory), version(), Build.MANUFACTURER.equalsIgnoreCase("unknown") ? Build.MODEL : name(Build.MANUFACTURER, Build.MODEL), memory, finder, new SafeDrawer(this), this);

        ConnectivityManager networks = getSystemService(ConnectivityManager.class);
        networks.registerDefaultNetworkCallback(internet);
        networks.registerNetworkCallback(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), near);

        try {
            startForeground(1, note("One moment.", true));
        } catch (IllegalStateException e) { // from Android 12 on it is not always allowed to come back like this. The alarm is
            gone = true;
            stopSelf();
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        if (gone) return START_NOT_STICKY;
        boolean connect = intent != null && intent.hasExtra("connect");
        if (!connect && !Worker.needed(new Prefs(this))) { // Android has started it again, but it belongs to no shop
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!started) worker.start(); // not in onCreate(): up to Android 11 a service is sometimes created only to be dropped at once
        started = true;
        if (connect) worker.connect();
        else stir();
        return START_STICKY;
    }

    @Override public IBinder onBind(Intent intent) { return new Local(); }

    @Override public void onDestroy() {
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(internet);
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(near);
        worker.stop();
        finder.stop();
        synchronized (this) {
            hold(false);
            again(0);
            gone = true;
        }
    }

    @Override public void show(Screen.State state) {
        if (gone) return;
        last = state;
        hold(state.awake);
        Screen s = screen;
        if (s != null) s.show(state);
        boolean over = state.kind == Screen.State.Kind.OFF && !state.awake; // it belongs to no shop, so there is nothing to wait for
        if (over) stopForeground(state.line == null ? STOP_FOREGROUND_REMOVE : STOP_FOREGROUND_DETACH);
        if (!over || state.line != null) getSystemService(NotificationManager.class).notify(1, note(state.kind == Screen.State.Kind.ACCEPT ? "Accept this phone in WeDesk: " + state.code : state.line, !over));
        if (over) stopSelf();
    }

    /** A sleeping phone hears nothing. It may sleep while the shop is closed. */
    @SuppressLint("WakelockTimeout") // the site says when the shop is closed
    private synchronized void hold(boolean on) {
        if (gone) return;
        if (on && !busy) {
            awake.acquire();
            wifi.acquire();
        } else if (!on && busy) {
            if (awake.isHeld()) awake.release();
            wifi.release();
        }
        busy = on;
        again(on ? OFTEN : RARELY);
    }

    /** The alarm, or somebody has opened the app. A phone that may sleep gets half a minute to ask the site: the shop may have opened. */
    private synchronized void stir() {
        if (!busy) {
            awake.acquire(30_000);
            worker.awake();
        }
        again(busy ? OFTEN : RARELY);
    }

    /**
     * As long as this phone belongs to a shop there is an alarm on its way. It wakes a sleeping phone, and it brings the app
     * back when Android has ended it for want of memory. Android mostly does that itself, but up to Android 11 it often drops
     * the service again at once, and later ones may refuse to show it. Only an exact alarm is always allowed to start it.
     */
    private void again(long ms) {
        AlarmManager alarms = getSystemService(AlarmManager.class);
        long at = SystemClock.elapsedRealtime() + ms;
        if (!Worker.needed(new Prefs(this))) alarms.cancel(alarm());
        else if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, alarm());
        else alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, alarm());
    }

    private PendingIntent alarm() { return PendingIntent.getForegroundService(this, 1, new Intent(this, PrintService.class), PendingIntent.FLAG_IMMUTABLE); }

    @SuppressWarnings("deprecation") // the newer kind only works while somebody looks at the app
    private WifiManager.WifiLock wifi() {
        return getApplicationContext().getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "wedesk:print");
    }

    private Notification note(String line, boolean stays) {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Notification.Builder b = new Notification.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_notif).setContentTitle(getString(R.string.app_name)).setContentText(line)
            .setStyle(new Notification.BigTextStyle().bigText(line)).setOngoing(stays).setOnlyAlertOnce(true).setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE));
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            throw new AssertionError(e); // it is this app
        }
    }

    /** "vivo V2027" and "HUAWEI P30", but "Redmi Note 9" and not "Xiaomi Redmi Note 9 Redmi". The owner sees it when they accept. */
    private static String name(String maker, String model) {
        String all = model.toLowerCase().startsWith(maker.toLowerCase()) ? model : maker + " " + model;
        return all.length() > 80 ? all.substring(0, 80) : all;
    }

    /** Our own site. A build for tests can be sent to another one. */
    static String site(Context context, Memory memory) {
        String other = (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0 ? memory.get("site") : null;
        return other != null ? other : "https://wedesk.wefik.in";
    }
}
