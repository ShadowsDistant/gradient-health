package com.shadowsdistant.gradienthealth;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/**
 * The Week widget: the week's seven days (done, to come, rest, today) and the streak. Drawn by
 * {@link Widgets} from the snapshot the page left, like {@link NextWidget}.
 */
public final class WeekWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Widgets.refresh(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        Widgets.refresh(context);
    }

    @Override
    public void onEnabled(Context context) {
        Widgets.refresh(context);
    }

    @Override
    public void onDisabled(Context context) {
        Widgets.refresh(context);
    }
}
