package in.wefik.wedesk.printer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Goes on printing after the phone was switched off, and after an update of the app. */
public final class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (Worker.needed(new Prefs(context))) context.startForegroundService(new Intent(context, PrintService.class));
    }
}
