package in.wefik.wedesk.printer;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;

/** What the app remembers, in its own folder that no other app can read. It is left out of backups. */
final class Prefs implements Memory {
    private final SharedPreferences all;

    Prefs(Context context) { all = context.getSharedPreferences("wedesk", Context.MODE_PRIVATE); }

    @Override public String get(String name) { return all.getString(name, null); }

    @SuppressLint("ApplySharedPref") // on the disk before anybody relies on it
    @Override public void set(String name, String value) { all.edit().putString(name, value).commit(); }
}
