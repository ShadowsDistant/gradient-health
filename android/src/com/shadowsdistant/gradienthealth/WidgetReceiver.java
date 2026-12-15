package com.shadowsdistant.gradienthealth;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * When the widgets' day can have changed with nothing new from the page (see {@link Widgets}): the
 * alarm at the day's end, the clock or the time zone set, and after a restart or an update, when
 * alarms are gone. Each draws the widgets again and sets the next alarm; with none placed it only
 * makes sure no alarm is left. Off the main thread (goAsync): it reads the snapshot.
 */
public final class WidgetReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final String action = intent == null ? null : intent.getAction();
        if (!Widgets.ACTION_TICK.equals(action) && !Intent.ACTION_TIME_CHANGED.equals(action) && !Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                && !Intent.ACTION_BOOT_COMPLETED.equals(action) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }
        final Context app = context.getApplicationContext() != null ? context.getApplicationContext() : context;
        final PendingResult result = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Widgets.refresh(app);
                } finally {
                    if (result != null) {
                        result.finish();
                    }
                }
            }
        }, "gradient-widgets").start();
    }
}
