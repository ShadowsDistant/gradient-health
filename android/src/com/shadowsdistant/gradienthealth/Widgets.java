package com.shadowsdistant.gradienthealth;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.View;
import android.webkit.ValueCallback;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.security.SecureRandom;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The home-screen widgets: Next workout ({@link NextWidget}) and Week ({@link WeekWidget}).
 *
 * The page works out what they show (src/widget.js) and hands it over each time it changes
 * (AndroidBridge.widgetSnapshot): 14 days, each as the app would show it that day, with the look
 * picked in Settings. It's kept in the "widgets" SharedPreferences (left out of backups, res/xml*:
 * the next phone's page makes its own), and the widgets are drawn from it here with no page running:
 * {@link WidgetLogic} finds today's entry and puts it in words. They're drawn again when a new
 * snapshot comes, when a widget is added or resized, as the app's day turns over (one inexact alarm,
 * {@link WidgetReceiver}), when the clock or the time zone is set, after a restart or an update, and
 * every few hours by Android itself (updatePeriodMillis, in case the alarm was lost). After 14 days
 * without the app they ask to be opened.
 *
 * The look is a layout per look (res/layout/widget_*_frosted, _clear, _solid): the same content
 * under a theme that sets its inks and the Week widget's marks, on a rounded panel that's
 * translucent, barely there or solid. RemoteViews can't blur what's behind them, so the frost is the
 * panel's alpha, and over a bare wallpaper (Clear) the words are white with a shadow, or dark where
 * the home screen says the wallpaper is light ({@link #views}). Light and dark come from the
 * resources (values-night), so a widget follows the phone's theme without being drawn again. The
 * build has no R class, so resources are looked up by name (test/widget.mjs checks each one is
 * there).
 *
 * A tap opens the app on Today; the Start target opens today's workout. Both reach the page as
 * window.__gh.onWidgetTap, or AndroidBridge.widgetTap() for the one the app was started from.
 */
final class Widgets {
    private Widgets() {
    }

    /** The day turning over: the alarm's broadcast (WidgetReceiver). */
    static final String ACTION_TICK = "com.shadowsdistant.gradienthealth.WIDGET_TICK";
    /** A widget tapped: opens the app (MainActivity). */
    static final String ACTION_OPEN = "com.shadowsdistant.gradienthealth.OPEN_WIDGET";
    static final String EXTRA_TARGET = "widgetTarget";
    static final String EXTRA_TOKEN = "widgetToken";
    /** Where a tap leads: Today, or straight into today's workout (a light day's walk or mobility). */
    static final String TODAY = "today";
    static final String START = "start";

    private static final String PREFS = "widgets";
    private static final int TICK_REQUEST = 4601;
    private static final int TODAY_REQUEST = 4602;
    private static final int START_REQUEST = 4603;
    /** The alarm may come up to this long after the day turns (inexact: no exact-alarm permission). */
    private static final long TICK_WINDOW_MS = 10 * 60 * 1000L;
    /** A tap the page hasn't taken is forgotten after this long. */
    private static final long TAP_KEEP_MS = 60 * 1000L;

    // Sizes, in dp at the usual text size (a larger one needs more room for the same lines).
    private static final int TALL_DP = 104; // room for a name on two lines and its minutes
    private static final int TINY_DP = 46; // one line only
    private static final int START_DP = 140; // room for Start beside the words (narrower, a tap opens Today)
    private static final int NARROW_DP = 200; // Start as a round button, and no streak
    private static final int WIDE_DP = 280; // Start with its word
    private static final int WEEK_STREAK_DP = 220; // seven days and the streak side by side

    private static final Object LOCK = new Object();
    private static final Map<String, Integer> IDS = new HashMap<String, Integer>();
    /** A widget's tap, until the page takes it: {"target", "id", "at"}. */
    private static final AtomicReference<String> pendingTap = new AtomicReference<String>();

    // ---------------------------------------------------------------- the snapshot

    /**
     * The page's snapshot, checked ({@link WidgetData#clean}) and kept in place of the last one; an
     * empty one forgets it (Reset everything). The widgets are drawn again. False if it isn't one.
     */
    static boolean store(Context context, String json) {
        Context app = app(context);
        String clean = null;
        if (json != null && !json.isEmpty()) {
            clean = WidgetData.clean(json);
            if (clean == null) {
                return false;
            }
        }
        synchronized (LOCK) {
            SharedPreferences.Editor e = prefs(app).edit();
            if (clean == null) {
                e.remove("snapshot").remove("key");
            } else {
                String key = "";
                try {
                    key = new JSONObject(clean).optString("key", "");
                } catch (Throwable ignored) {
                }
                e.putString("snapshot", clean).putString("key", key);
            }
            e.apply();
        }
        refresh(app);
        return true;
    }

    /** {"pin": can ask the home screen to add one, "next", "week": how many of each are placed, "key"} for the page. */
    static String stateJson(Context context) {
        Context app = app(context);
        boolean pin = false;
        int next = 0;
        int week = 0;
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(app);
            if (m != null) {
                pin = m.isRequestPinAppWidgetSupported();
                next = m.getAppWidgetIds(new ComponentName(app, NextWidget.class)).length;
                week = m.getAppWidgetIds(new ComponentName(app, WeekWidget.class)).length;
            }
        } catch (Throwable ignored) {
            // No widgets on this phone: nothing to add or count.
        }
        try {
            return new JSONObject().put("pin", pin).put("next", next).put("week", week)
                    .put("key", prefs(app).getString("key", "")).toString();
        } catch (Throwable t) {
            return "{\"pin\":false,\"next\":0,\"week\":0,\"key\":\"\"}";
        }
    }

    /**
     * Asks the home screen to add a widget ("next" or "week"); it shows its own sheet, and the person
     * places it or doesn't. False where the home screen can't be asked (the page then only explains
     * the long press).
     */
    static boolean pin(Context context, String kind) {
        Class<?> provider = "next".equals(kind) ? NextWidget.class : "week".equals(kind) ? WeekWidget.class : null;
        if (provider == null) {
            return false;
        }
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(context);
            return m != null && m.isRequestPinAppWidgetSupported()
                    && m.requestPinAppWidget(new ComponentName(app(context), provider), null, null);
        } catch (Throwable t) {
            return false; // not in front, or a home screen that says it can and then can't
        }
    }

    // ---------------------------------------------------------------- drawing

    /**
     * Draws every widget placed from the snapshot as it is now, and sets the alarm for the day's
     * end (or cancels it when none is placed). Safe from any thread; never throws.
     */
    static void refresh(Context context) {
        Context app = app(context);
        synchronized (LOCK) {
            boolean any = false;
            int roll = 4;
            try {
                AppWidgetManager m = AppWidgetManager.getInstance(app);
                if (m == null) {
                    return;
                }
                int[] next = m.getAppWidgetIds(new ComponentName(app, NextWidget.class));
                int[] week = m.getAppWidgetIds(new ComponentName(app, WeekWidget.class));
                any = next.length + week.length > 0;
                if (any) {
                    WidgetLogic.Snapshot s = WidgetData.parse(prefs(app).getString("snapshot", null));
                    roll = s == null ? 4 : s.roll;
                    long now = System.currentTimeMillis();
                    for (int id : next) {
                        m.updateAppWidget(id, nextViews(app, s, now, m.getAppWidgetOptions(id)));
                    }
                    for (int id : week) {
                        m.updateAppWidget(id, weekViews(app, s, now, m.getAppWidgetOptions(id)));
                    }
                }
            } catch (Throwable ignored) {
                // A widget that can't be drawn keeps what it shows; the next refresh tries again.
            }
            arm(app, any, roll);
        }
    }

    /** The Next workout widget as it is at {@code now}, for a widget of the size in {@code options}. */
    static RemoteViews nextViews(Context context, WidgetLogic.Snapshot s, long now, Bundle options) {
        WidgetLogic.Next n = WidgetLogic.next(s, now, ZoneId.systemDefault());
        RemoteViews v = views(context, "widget_next_", look(s));
        float scale = textScale(context);
        int width = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int height = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        boolean tall = height >= TALL_DP * scale;
        boolean tiny = !tall && height > 0 && height < TINY_DP * scale;
        boolean narrow = width > 0 && width < NARROW_DP;
        boolean wide = width >= WIDE_DP;
        boolean start = n.start && !(width > 0 && width < START_DP);
        // With no workout to name and room for two lines only, what there is to say gets both.
        boolean msg = n.message && !tall;

        // The words: the small line (the day, the minutes, the streak) over the workout's name; with
        // room, the name on two lines and a third line under it.
        int small = tall ? 13 : 12;
        v.setTextViewTextSize(id(context, "w_label"), TypedValue.COMPLEX_UNIT_SP, small);
        v.setTextViewTextSize(id(context, "w_streak_n"), TypedValue.COMPLEX_UNIT_SP, small);
        v.setTextViewText(id(context, "w_label"), n.label);
        v.setViewVisibility(id(context, "w_top"), tiny || msg ? View.GONE : View.VISIBLE);
        String title = tall ? "w_title_tall" : msg ? "w_msg" : "w_title";
        for (String t : new String[] {"w_title", "w_title_tall", "w_msg"}) {
            v.setViewVisibility(id(context, t), t.equals(title) ? View.VISIBLE : View.GONE);
        }
        v.setTextViewText(id(context, title), n.title);
        // (Smaller in the narrowest widget, so "Open to see your plan" fits its two lines.)
        v.setTextViewTextSize(id(context, "w_msg"), TypedValue.COMPLEX_UNIT_SP, width > 0 && width < START_DP ? 13 : 15);
        v.setTextViewText(id(context, "w_detail"), n.detail);
        v.setViewVisibility(id(context, "w_detail"), tall && !n.detail.isEmpty() ? View.VISIBLE : View.GONE);

        // The streak, after the day: not in a narrow widget, where the words need the room.
        boolean streak = n.streak > 0 && !narrow;
        v.setViewVisibility(id(context, "w_streak"), streak ? View.VISIBLE : View.GONE);
        if (streak) {
            v.setTextViewText(id(context, "w_streak_n"), String.valueOf(n.streak));
        }

        // Start (or Resume), on a day with a workout still to do.
        v.setViewVisibility(id(context, "w_start"), start ? View.VISIBLE : View.GONE);
        if (start) {
            v.setTextViewText(id(context, "w_start_label"), n.resume ? "Resume" : "Start");
            v.setViewVisibility(id(context, "w_start_label"), wide ? View.VISIBLE : View.GONE);
            v.setContentDescription(id(context, "w_start"), n.resume ? "Resume today's workout" : n.light ? "Start today's light day" : "Start today's workout");
            v.setOnClickPendingIntent(id(context, "w_start"), open(context, START));
        }
        v.setContentDescription(android.R.id.background, n.say);
        v.setOnClickPendingIntent(android.R.id.background, open(context, TODAY));
        return v;
    }

    /** The Week widget, likewise. */
    static RemoteViews weekViews(Context context, WidgetLogic.Snapshot s, long now, Bundle options) {
        WidgetLogic.Week w = WidgetLogic.week(s, now, ZoneId.systemDefault());
        RemoteViews v = views(context, "widget_week_", look(s));
        float scale = textScale(context);
        int width = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int height = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        boolean plan = w.state == WidgetLogic.PLAN;

        v.setViewVisibility(id(context, "w_days"), plan ? View.VISIBLE : View.GONE);
        v.setViewVisibility(id(context, "w_msg"), plan ? View.GONE : View.VISIBLE);
        v.setViewVisibility(id(context, "w_head"), plan && height >= TALL_DP * scale ? View.VISIBLE : View.GONE);
        if (plan) {
            v.setTextViewText(id(context, "w_head"), "This week \u00b7 " + w.done + " of " + w.planned + " done");
            for (int i = 0; i < 7; i++) {
                char c = w.marks[i];
                String mark = c == WidgetLogic.MARK_DONE ? "widget_mark_done" : c == WidgetLogic.MARK_PLAN ? "widget_mark_plan"
                        : c == WidgetLogic.MARK_MISSED ? "widget_mark_missed" : "widget_mark_rest";
                // (A mark takes the look's colours from its theme, on whichever layout the home
                // screen picked.)
                v.setImageViewResource(id(context, "w_m" + i), res(context, "drawable", mark));
                v.setInt(id(context, "w_d" + i), "setBackgroundResource", i == w.today ? res(context, "drawable", "widget_today") : 0);
            }
        } else {
            v.setTextViewText(id(context, "w_msg"), w.title);
        }
        boolean streak = plan && w.streak > 0 && !(width > 0 && width < WEEK_STREAK_DP);
        v.setViewVisibility(id(context, "w_streak"), streak ? View.VISIBLE : View.GONE);
        if (streak) {
            v.setTextViewText(id(context, "w_streak_n"), String.valueOf(w.streak));
        }
        v.setContentDescription(android.R.id.background, w.say);
        v.setOnClickPendingIntent(android.R.id.background, open(context, TODAY));
        return v;
    }

    private static String look(WidgetLogic.Snapshot s) {
        return s == null ? "frosted" : s.look;
    }

    /**
     * A widget's views in a look ("widget_next_" + "clear": res/layout/widget_next_clear.xml). Clear
     * has a second layout with dark words, which the home screen uses in its place where it says the
     * wallpaper is light (Android 10 and newer; Pixel's and other home screens built on Android's own
     * do, and switch as the wallpaper changes). Everything set on the views applies to either.
     */
    private static RemoteViews views(Context context, String widget, String look) {
        RemoteViews v = new RemoteViews(context.getPackageName(), res(context, "layout", widget + look));
        if ("clear".equals(look) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            v.setLightBackgroundLayoutId(res(context, "layout", widget + "clear_light"));
        }
        return v;
    }

    /** How much larger than usual the phone's text is set (1 or more). */
    private static float textScale(Context context) {
        try {
            return Math.max(1f, context.getResources().getConfiguration().fontScale);
        } catch (Throwable t) {
            return 1f;
        }
    }

    private static int id(Context context, String name) {
        return res(context, "id", name);
    }

    /** A resource by its name (the build makes no R class). One that isn't there stops the drawing. */
    private static int res(Context context, String type, String name) {
        String key = type + "/" + name;
        Integer known = IDS.get(key);
        if (known != null) {
            return known;
        }
        int id = context.getResources().getIdentifier(name, type, context.getPackageName());
        if (id == 0) {
            throw new IllegalStateException("no " + key);
        }
        IDS.put(key, id);
        return id;
    }

    // ---------------------------------------------------------------- the day's end

    /**
     * One alarm for when the app's day turns over (4 am unless changed), while a widget is placed:
     * inexact within ten minutes and not waking the phone, since a widget only needs to be right
     * when the screen is on. Set again after each one, a restart and an update (WidgetReceiver).
     */
    private static void arm(Context context, boolean any, int roll) {
        try {
            AlarmManager am = context.getSystemService(AlarmManager.class);
            if (am == null) {
                return;
            }
            PendingIntent pi = PendingIntent.getBroadcast(context, TICK_REQUEST,
                    new Intent(context, WidgetReceiver.class).setAction(ACTION_TICK),
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            if (!any) {
                am.cancel(pi);
                return;
            }
            long at = WidgetLogic.nextRollover(System.currentTimeMillis(), ZoneId.systemDefault(), roll) + 1000L;
            am.setWindow(AlarmManager.RTC, at, TICK_WINDOW_MS, pi);
        } catch (Throwable ignored) {
            // No alarm: Android's own periodic update still draws them.
        }
    }

    // ---------------------------------------------------------------- taps

    /** What a tap sends: MainActivity, with where it leads and this install's token. */
    static PendingIntent open(Context context, String target) {
        Intent open = new Intent(context, MainActivity.class)
                .setAction(ACTION_OPEN)
                .putExtra(EXTRA_TARGET, target)
                .putExtra(EXTRA_TOKEN, token(context))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, START.equals(target) ? START_REQUEST : TODAY_REQUEST, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /**
     * A word only this install's widgets carry, so that another app's intent with the same action
     * can't start a workout: MainActivity is exported, and only a tap on a widget should do that.
     */
    private static String token(Context context) {
        SharedPreferences p = prefs(context);
        String t = p.getString("token", null);
        if (t == null || t.length() != 32) {
            byte[] b = new byte[16];
            new SecureRandom().nextBytes(b);
            StringBuilder s = new StringBuilder();
            for (byte x : b) {
                s.append(Character.forDigit((x >> 4) & 0xf, 16)).append(Character.forDigit(x & 0xf, 16));
            }
            t = s.toString();
            p.edit().putString("token", t).apply();
        }
        return t;
    }

    /** Where a widget's tap leads (TODAY or START), or null for any other intent. */
    static String target(Context context, Intent intent) {
        if (intent == null || !ACTION_OPEN.equals(intent.getAction())) {
            return null;
        }
        try {
            String token = intent.getStringExtra(EXTRA_TOKEN);
            if (token == null || !token.equals(prefs(app(context)).getString("token", null))) {
                return null;
            }
            return START.equals(intent.getStringExtra(EXTRA_TARGET)) ? START : TODAY;
        } catch (Throwable t) {
            return null;
        }
    }

    /**
     * MainActivity was opened, or brought back, by {@code intent}: a widget's tap goes to the page
     * (window.__gh.onWidgetTap), and waits for it when the page isn't up yet (it asks with
     * AndroidBridge.widgetTap() once it is). {@code fresh}: not the same intent handed back, as when
     * the activity is made again or reopened from Recents.
     */
    static void opened(MainActivity activity, Intent intent, boolean fresh) {
        final String target = fresh ? target(activity, intent) : null;
        if (target == null) {
            return;
        }
        final String tap;
        try {
            tap = new JSONObject().put("target", target).put("id", SystemClock.elapsedRealtime())
                    .put("at", System.currentTimeMillis()).toString();
        } catch (Throwable t) {
            return;
        }
        pendingTap.set(tap);
        activity.evalJs("(window.__gh&&window.__gh.onWidgetTap)?(window.__gh.onWidgetTap(" + MainActivity.jsSafe(tap) + "),true):false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) {
                            pendingTap.compareAndSet(tap, null);
                        }
                    }
                });
    }

    /** AndroidBridge.widgetTap(): the tap the app was opened with ({"target", "id", "at"}), once; null for none. */
    static String takeTap() {
        String tap = pendingTap.getAndSet(null);
        if (tap == null) {
            return null;
        }
        try {
            return System.currentTimeMillis() - new JSONObject(tap).optLong("at", 0L) > TAP_KEEP_MS ? null : tap;
        } catch (Throwable t) {
            return null;
        }
    }

    // ---------------------------------------------------------------- small helpers

    private static Context app(Context context) {
        Context app = context.getApplicationContext();
        return app != null ? app : context;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
