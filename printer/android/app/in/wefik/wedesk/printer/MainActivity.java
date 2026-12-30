package in.wefik.wedesk.printer;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.util.Locale;

/** The one screen of the app. It is put together again whenever something has changed. */
public final class MainActivity extends Activity implements Screen, ServiceConnection {
    private static final int INK = 0xFF17181C, SOFT = 0xFF545861, COUNTER = 0xFFEBEEF1, YELLOW = 0xFFFFD42A, WHITE = 0xFFFFFFFF, LINE = 0xFFD5DAE0;

    private ScrollView scroll;
    private LinearLayout page;
    private PrintService.Local service;
    private Screen.State state = new Screen.State(Screen.State.Kind.OFF, null, null, null, false, null);
    private boolean bound, opening;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        String other = getIntent().getStringExtra("site");
        if (other != null) new Prefs(this).set("site", other); // PrintService.site() looks at it only in a build for tests
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(COUNTER);
        scroll.setFillViewport(true);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(page);
        setContentView(scroll);
        getWindow().setStatusBarColor(COUNTER); // Android 15 and later draw the page there instead, which looks the same
        getWindow().setNavigationBarColor(COUNTER);
        scroll.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        build();
    }

    @Override protected void onStart() {
        super.onStart();
        // Does not start it: before somebody presses Connect there is nothing to do.
        bound = bindService(new Intent(this, PrintService.class), this, 0);
        if (service == null && new Prefs(this).get("key") != null) startForegroundService(new Intent(this, PrintService.class));
    }

    @Override protected void onStop() {
        super.onStop();
        if (service != null) service.watch(null);
        if (bound) unbindService(this);
        bound = false;
        service = null;
    }

    @Override public void onServiceConnected(ComponentName name, IBinder binder) {
        service = (PrintService.Local) binder;
        service.watch(this);
    }

    @Override public void onServiceDisconnected(ComponentName name) {
        service = null;
        show(new Screen.State(Screen.State.Kind.OFF, null, null, null, false, null));
    }

    @Override public void show(Screen.State now) {
        runOnUiThread(() -> {
            state = now;
            build();
            if (opening && state.kind == Screen.State.Kind.ACCEPT && service != null) {
                opening = false;
                open(service.page());
            }
        });
    }

    // ------------------------------------------------------------ what is on it

    private void build() {
        page.removeAllViews();
        page.setPadding(dp(20), dp(28), dp(20), dp(28));
        switch (state.kind) {
            case OFF:
                text("Print from this phone", 24, INK, true, 0);
                text("When somebody presses Print in WeDesk, this phone sends the job to a printer in the same Wi-Fi.", 16, SOFT, false, 12);
                if (state.line != null) text(state.line, 16, INK, false, 16);
                button("Connect to my shop", true, this::connect);
                break;
            case ACCEPT:
                text("Accept this phone in WeDesk", 24, INK, true, 0);
                code(state.code);
                text(state.line != null ? state.line : "WeDesk has opened in your browser. Check that it shows this code, then press Accept there.", 16, SOFT, false, 16);
                text("On another phone or a computer: open Settings, then Printer, and type the code.", 14, SOFT, false, 12);
                button("Open WeDesk again", false, () -> { if (service != null) open(service.page()); });
                break;
            default:
                text(state.shop == null || state.shop.isEmpty() ? getString(R.string.app_name) : state.shop, 24, INK, true, 0);
                text(state.line, 17, INK, false, 8).setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
                if (state.newer != null) {
                    text("There is a newer version of this app.", 16, INK, false, 20);
                    button("Get it", true, () -> open(PrintService.site(this, new Prefs(this)) + "/WeDesk-Printer.apk"));
                }
                button("Open WeDesk", false, () -> { if (service != null) open(service.page()); });
                rule();
                printers();
                rule();
                battery();
                button("Disconnect this phone", false, () -> ask("Stop printing on this phone?", "Disconnect", () -> { if (service != null) service.disconnect(); }));
        }
    }

    private void printers() {
        text("Printers in this Wi-Fi", 17, INK, true, 0);
        java.util.List<Printers.One> all = service == null ? java.util.List.of() : service.printers();
        if (all.isEmpty()) text("None yet. The printer has to be switched on and in the same Wi-Fi as this phone. It can take half a minute.", 15, SOFT, false, 8);
        for (Printers.One one : all) {
            TextView row = text(one.name + (one.foreign ? "\nIt only understands the app of its maker. In WeDesk use the share button for it." : one.color ? "\nColour" : "\nBlack and white") + (!one.foreign && one.duplex ? ", both sides" : ""), 15, one.foreign ? SOFT : INK, false, 0);
            row.setMinHeight(dp(48));
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setOnClickListener(v -> ask("Take " + one.name + " out of the list?", "Remove", () -> {
                if (service != null) service.remove(one.name);
                build();
            }));
        }
        button("Add a printer by its address", false, this::add);
    }

    private void battery() {
        text("When the screen is off", 17, INK, true, 0);
        String more = (getSystemService(NotificationManager.class).areNotificationsEnabled() ? "" : "Allow notifications for this app. Many phones end an app that shows none. ") + maker();
        boolean free = getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName());
        text(free ? "Android lets this app print all day." : "Android stops apps to save power. Let this one go on, or it stops printing after a while.", 15, SOFT, false, 8);
        if (!free) button("Let it print all day", false, this::letItRun);
        if (more.isEmpty()) return;
        text(more, 15, SOFT, false, 12);
        button("Open the settings of this app", false, () -> start(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));
    }

    @SuppressLint("BatteryLife") // the whole purpose of this app is to work while nobody touches the phone
    private void letItRun() { start(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }

    /** These makers have a switch of their own that Android knows nothing about. */
    private static String maker() {
        switch (Build.MANUFACTURER.toLowerCase(Locale.ROOT)) {
            case "xiaomi": case "redmi": case "poco": return "On this phone also switch on Autostart, and set Battery saver to No restrictions.";
            case "vivo": case "iqoo": return "On this phone also allow Autostart, and high power use in the background.";
            case "oppo": case "realme": case "oneplus": return "On this phone also allow Auto launch and background activity, under Battery usage.";
            case "samsung": return "On this phone also set Battery to Unrestricted.";
            case "huawei": case "honor": return "On this phone also set App launch to Manage manually, with all three switches on.";
            case "tecno": case "infinix": case "itel": return "On this phone also allow Auto-start in Phone Master.";
            default: return "";
        }
    }

    // ------------------------------------------------------------ what it does

    private void connect() {
        opening = true;
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
        startForegroundService(new Intent(this, PrintService.class).putExtra("connect", true));
        if (bound) unbindService(this); // from one that has ended
        bound = bindService(new Intent(this, PrintService.class), this, 0);
        Toast.makeText(this, "One moment", Toast.LENGTH_SHORT).show();
    }

    private void add() {
        EditText field = new EditText(this);
        field.setHint("192.168.1.20");
        field.setSingleLine();
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        LinearLayout around = new LinearLayout(this);
        around.setPadding(dp(20), dp(8), dp(20), 0);
        around.addView(field, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(this).setTitle("Address of the printer").setMessage("The printer shows it on its screen, or on the page it prints about its network.").setView(around)
            .setNegativeButton("Cancel", null).setPositiveButton("Add", (d, w) -> {
                PrintService.Local s = service;
                String address = field.getText().toString();
                if (s == null || address.trim().isEmpty()) return;
                new Thread(() -> {
                    boolean found = s.add(address);
                    runOnUiThread(() -> {
                        Toast.makeText(this, found ? "Added" : "No printer answers there", Toast.LENGTH_LONG).show();
                        build();
                    });
                }).start();
            }).show();
    }

    private void ask(String question, String yes, Runnable then) {
        new AlertDialog.Builder(this).setMessage(question).setNegativeButton("Cancel", null).setPositiveButton(yes, (d, w) -> then.run()).show();
    }

    private void open(String address) { start(new Intent(Intent.ACTION_VIEW, Uri.parse(address))); }

    private void start(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "This phone has no app for that", Toast.LENGTH_LONG).show();
        }
    }

    // ------------------------------------------------------------ how it looks

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private <V extends View> V put(V view, int above) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(above);
        page.addView(view, p);
        return view;
    }

    private TextView text(String words, int size, int color, boolean bold, int above) {
        TextView t = new TextView(this);
        t.setText(words);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(0, 1.15f);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return put(t, above);
    }

    private void code(String code) {
        TextView t = text(code.substring(0, code.length() / 2) + " " + code.substring(code.length() / 2), 36, INK, true, 20);
        t.setTypeface(Typeface.create(Typeface.MONOSPACE, Typeface.BOLD));
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(8), dp(22), dp(8), dp(22));
        t.setMaxLines(1);
        t.setAutoSizeTextTypeUniformWithConfiguration(20, 40, 1, android.util.TypedValue.COMPLEX_UNIT_SP);
        t.setContentDescription(String.join(" ", code.split("")));
        t.setBackground(box(YELLOW, YELLOW));
    }

    private void button(String words, boolean first, Runnable then) {
        Button b = new Button(this);
        b.setText(words);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(INK);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setMinHeight(dp(52));
        b.setStateListAnimator(null);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x22000000), box(first ? YELLOW : WHITE, first ? YELLOW : LINE), null));
        b.setOnClickListener(v -> then.run());
        put(b, 14);
    }

    private GradientDrawable box(int color, int edge) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setStroke(dp(1), edge);
        d.setCornerRadius(dp(12));
        return d;
    }

    private void rule() {
        View v = put(new View(this), 24);
        v.setBackgroundColor(LINE);
        v.getLayoutParams().height = dp(1);
        ((LinearLayout.LayoutParams) v.getLayoutParams()).bottomMargin = dp(20);
    }
}
