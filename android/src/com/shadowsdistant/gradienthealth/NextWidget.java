package com.shadowsdistant.gradienthealth;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/**
 * The Next workout widget: when the next workout is and what it is, a done state, the streak, and a
 * Start target on a day with one still to do. Everything it shows is drawn by {@link Widgets} from
 * the snapshot the page left; this only says when to draw: added, resized, or Android's own update.
 */
public final class NextWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Widgets.refresh(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        Widgets.refresh(context); // a new size: other words fit
    }

    @Override
    public void onEnabled(Context context) {
        Widgets.refresh(context); // the first one placed: the alarm for the day's end starts
    }

    @Override
    public void onDisabled(Context context) {
        Widgets.refresh(context); // the last one gone: the alarm stops unless a Week widget is placed
    }
}
