package com.shadowsdistant.gradienthealth;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.RemoteViews;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;
import org.robolectric.shadows.ShadowAppWidgetManager;
import org.robolectric.shadows.ShadowPendingIntent;

import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/**
 * The widgets drawn by Android's own code, on this machine (scripts/check-widgets.sh runs it under
 * Robolectric, on the framework jars of Android 8, 12 and 14): each look's layout inflated the way
 * a home screen inflates it (RemoteViews.apply, with its filter on what a widget may hold), what
 * Widgets.java sets applied to it, and the result read back. It's what stands in for a phone: a
 * view a widget may not hold, a method that can't be set by name, a missing resource, an ink or a
 * mark's colour the look's theme doesn't set, all fail here as they would on the home screen. So
 * does Clear's layout for a light wallpaper, drawn as a home screen that says so draws it (Android
 * 10 and newer: RemoteViews.getDarkTextViews, which AppWidgetHostView uses). Also the widgets placed
 * and drawn through AppWidgetManager, the alarm for the day's end, and a tap's token. Not part of
 * the app (scripts/build-apk.sh only takes android/src), nor of npm test (it needs Maven and the
 * framework jars).
 */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 31, 34})
public class WidgetInflateTest {
    private static final String[] LOOKS = {"frosted", "clear", "solid"};

    private Context ctx() {
        return RuntimeEnvironment.getApplication();
    }

    private int res(String type, String name) {
        int id = ctx().getResources().getIdentifier(name, type, ctx().getPackageName());
        assertTrue("no " + type + "/" + name, id != 0);
        return id;
    }

    private static String day(String kind, String title, int min, boolean active, int nextIn, String nextTitle, int nextMin, int streak, String week) {
        return "{\"kind\":\"" + kind + "\",\"title\":\"" + title + "\",\"min\":" + min + ",\"active\":" + active + ",\"streak\":" + streak + ",\"week\":\"" + week + "\""
                + (nextIn > 0 ? ",\"next\":{\"in\":" + nextIn + ",\"title\":\"" + nextTitle + "\",\"min\":" + nextMin + "}" : "") + "}";
    }

    private WidgetLogic.Snapshot snap(String look, long from, String... days) {
        StringBuilder b = new StringBuilder("{\"v\":1,\"at\":1,\"key\":\"k1\",\"state\":\"ok\",\"from\":" + from + ",\"roll\":4,\"units\":\"lb\",\"look\":\"" + look + "\",\"days\":[");
        for (int i = 0; i < days.length; i++) {
            b.append(i > 0 ? "," : "").append(days[i]);
        }
        String clean = WidgetData.clean(b.append("]}").toString());
        assertNotNull(clean);
        return WidgetData.parse(clean);
    }

    private RemoteViews views(String which, WidgetLogic.Snapshot s, long now, Bundle options) {
        return "weekViews".equals(which) ? Widgets.weekViews(ctx(), s, now, options) : Widgets.nextViews(ctx(), s, now, options);
    }

    private static Bundle size(int w, int h) {
        Bundle b = new Bundle();
        b.putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w);
        b.putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h);
        return b;
    }

    /** The real path a home screen takes: RemoteViews.apply, with its filter on what may be inflated. */
    private View apply(RemoteViews rv) {
        FrameLayout parent = new FrameLayout(ctx());
        View v = rv.apply(ctx(), parent);
        assertNotNull(v);
        parent.addView(v);
        parent.measure(View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(200, View.MeasureSpec.EXACTLY));
        parent.layout(0, 0, 600, 200);
        return v;
    }

    private String text(View root, String id) {
        TextView t = root.findViewById(res("id", id));
        assertNotNull(id, t);
        return t.getText().toString();
    }

    private boolean shown(View root, String id) {
        View v = root.findViewById(res("id", id));
        assertNotNull(id, v);
        for (View x = v; x != null && x != root.getParent(); x = x.getParent() instanceof View ? (View) x.getParent() : null) {
            if (x.getVisibility() != View.VISIBLE) {
                return false;
            }
        }
        return true;
    }

    private static void collect(View v, List<View> out) {
        out.add(v);
        if (v instanceof ViewGroup) {
            for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
                collect(((ViewGroup) v).getChildAt(i), out);
            }
        }
    }

    private long nowAt(long day, int hour) {
        return java.time.LocalDate.ofEpochDay(day).atTime(hour, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    private void everyLookAndState(boolean night) throws Exception {
        long day = 20738; // a Monday
        long now = nowAt(day, 9);
        int ink = ctx().getColor(res("color", "widget_ink"));
        int ink2 = ctx().getColor(res("color", "widget_ink2"));
        assertEquals(night ? 0xfff4f5f8 : 0xff0c0d12, ink);
        for (String look : LOOKS) {
            WidgetLogic.Snapshot s = snap(look, day,
                    day("workout", "Arms, legs and abs", 25, false, 1, "Arms, chest and back", 24, 16, "wwlwwll"),
                    day("done", "Arms, chest and back", 0, false, 2, "Legs and back", 23, 17, "ddlwwll"),
                    day("light", "", 0, false, 1, "Legs and back", 23, 17, "ddLwwll"),
                    day("workout", "Legs and back", 23, true, 1, "Arms", 20, 0, "fmlwwll"));
            // --- Next workout, one row: the day, the minutes and the streak over the name
            View v = apply(views("nextViews", s, now, size(250, 70)));
            assertEquals(android.R.id.background, v.getId());
            assertNotNull(v.getBackground());
            assertEquals("Today \u00b7 25 min", text(v, "w_label"));
            assertEquals("Arms, legs and abs", text(v, "w_title"));
            assertTrue(shown(v, "w_top") && shown(v, "w_label") && shown(v, "w_title") && !shown(v, "w_title_tall") && !shown(v, "w_msg") && !shown(v, "w_detail"));
            assertTrue(shown(v, "w_start") && !shown(v, "w_start_label") && shown(v, "w_streak"));
            assertEquals("16", text(v, "w_streak_n"));
            // the streak is on the small line, after the words, not beside the name
            assertEquals(res("id", "w_top"), ((View) v.findViewById(res("id", "w_streak")).getParent()).getId());
            assertEquals("Next workout: Today, Arms, legs and abs, 25 min. 16 day streak.", v.getContentDescription().toString());
            TextView title = v.findViewById(res("id", "w_title"));
            TextView label = v.findViewById(res("id", "w_label"));
            boolean clear = "clear".equals(look);
            assertEquals(look, clear ? 0xffffffff : ink, title.getCurrentTextColor());
            assertEquals(look, clear ? 0xe6ffffff : ink2, label.getCurrentTextColor());
            assertEquals(look, clear ? 0xa6000000 : 0, title.getShadowColor());
            assertEquals(1, title.getMaxLines());
            assertEquals(12f * ctx().getResources().getDisplayMetrics().scaledDensity, label.getTextSize(), 0.01f);
            assertTrue(v.findViewById(res("id", "w_start")).getBackground() != null);
            assertTrue(v.hasOnClickListeners());
            assertTrue(v.findViewById(res("id", "w_start")).hasOnClickListeners());
            assertEquals("Start today's workout", v.findViewById(res("id", "w_start")).getContentDescription().toString());
            // every view is one a home screen can draw, and images have their pictures
            List<View> all = new ArrayList<View>();
            collect(v, all);
            for (View x : all) {
                String c = x.getClass().getName();
                assertTrue(c, c.equals("android.widget.FrameLayout") || c.equals("android.widget.LinearLayout") || c.equals("android.widget.TextView") || c.equals("android.widget.ImageView"));
                if (x instanceof ImageView) {
                    assertNotNull(((ImageView) x).getDrawable());
                }
            }
            // --- wide: Start with its word; narrow: a round Start and no streak; narrowest: no Start
            v = apply(views("nextViews", s, now, size(300, 70)));
            assertTrue(shown(v, "w_start_label"));
            assertEquals("Start", text(v, "w_start_label"));
            v = apply(views("nextViews", s, now, size(150, 70)));
            assertTrue(shown(v, "w_start") && !shown(v, "w_streak") && !shown(v, "w_start_label"));
            v = apply(views("nextViews", s, now, size(120, 70)));
            assertTrue(!shown(v, "w_start") && !shown(v, "w_streak") && shown(v, "w_title"));
            v = apply(views("nextViews", s, nowAt(day + 2, 9), size(150, 70)));
            assertTrue(!shown(v, "w_streak")); // narrow without Start: still the words' room
            v = apply(views("nextViews", s, now, size(250, 40)));
            assertTrue(!shown(v, "w_top") && shown(v, "w_title"));
            // --- tall: the name on two lines, and a third line
            v = apply(views("nextViews", s, now, size(250, 180)));
            assertTrue(shown(v, "w_top") && shown(v, "w_title_tall") && !shown(v, "w_title") && shown(v, "w_detail") && shown(v, "w_streak"));
            assertEquals("Today \u00b7 25 min", text(v, "w_label"));
            assertEquals("Arms, legs and abs", text(v, "w_title_tall"));
            assertEquals("Then tomorrow \u00b7 Arms, chest and back", text(v, "w_detail"));
            assertEquals(2, ((TextView) v.findViewById(res("id", "w_title_tall"))).getMaxLines());
            assertEquals(13f * ctx().getResources().getDisplayMetrics().scaledDensity, ((TextView) v.findViewById(res("id", "w_label"))).getTextSize(), 0.01f);
            // --- the days after, with nothing new from the page
            v = apply(views("nextViews", s, nowAt(day + 1, 9), size(250, 70)));
            assertEquals("Done today", text(v, "w_label"));
            assertEquals("Thu \u00b7 Legs and back", text(v, "w_title"));
            assertTrue(!shown(v, "w_start") && shown(v, "w_streak"));
            v = apply(views("nextViews", s, nowAt(day + 2, 9), size(250, 70)));
            assertEquals("Tomorrow \u00b7 23 min", text(v, "w_label"));
            assertEquals("Legs and back", text(v, "w_title"));
            v = apply(views("nextViews", s, nowAt(day + 3, 9), size(300, 70)));
            assertEquals("In progress \u00b7 23 min", text(v, "w_label"));
            assertEquals("Resume", text(v, "w_start_label"));
            assertTrue(!shown(v, "w_streak"));
            v = apply(views("nextViews", s, nowAt(day + 4, 9), size(250, 180)));
            assertEquals("It's been a while", text(v, "w_label"));
            assertEquals("Open to refresh", text(v, "w_title_tall"));
            assertEquals("Tap to see what's next", text(v, "w_detail"));
            assertTrue(!shown(v, "w_start") && !shown(v, "w_streak") && !shown(v, "w_msg"));
            // one row high, what there is to say has both lines, smaller in the narrowest widget
            v = apply(views("nextViews", s, nowAt(day + 4, 9), size(150, 70)));
            assertEquals("Open to refresh", text(v, "w_msg"));
            assertTrue(shown(v, "w_msg") && !shown(v, "w_title") && !shown(v, "w_top"));
            assertEquals(2, ((TextView) v.findViewById(res("id", "w_msg"))).getMaxLines());
            assertEquals(15f * ctx().getResources().getDisplayMetrics().scaledDensity, ((TextView) v.findViewById(res("id", "w_msg"))).getTextSize(), 0.01f);
            v = apply(views("nextViews", s, nowAt(day + 4, 9), size(120, 70)));
            assertEquals(13f * ctx().getResources().getDisplayMetrics().scaledDensity, ((TextView) v.findViewById(res("id", "w_msg"))).getTextSize(), 0.01f);

            // --- This week
            v = apply(views("weekViews", s, now, size(300, 70)));
            assertNotNull(v.getBackground());
            assertTrue(shown(v, "w_days") && !shown(v, "w_msg") && !shown(v, "w_head") && shown(v, "w_streak"));
            assertEquals("This week: 0 of 4 workouts done. 16 day streak.", v.getContentDescription().toString());
            for (int i = 0; i < 7; i++) {
                ImageView m = v.findViewById(res("id", "w_m" + i));
                assertNotNull(m.getDrawable());
                // a mark's colours come from the look's theme, so they must be resolved by now
                assertTrue(look + " mark " + i + " has colours its theme didn't give", !m.getDrawable().canApplyTheme());
                View cell = v.findViewById(res("id", "w_d" + i));
                assertEquals(look + " day " + i, i == 0, cell.getBackground() != null);
                if (i == 0) {
                    assertTrue(look + " today's shade", !cell.getBackground().canApplyTheme());
                }
            }
            v = apply(views("weekViews", s, nowAt(day + 2, 9), size(300, 180)));
            assertTrue(shown(v, "w_head"));
            assertEquals("This week \u00b7 2 of 4 done", text(v, "w_head"));
            assertNotNull(v.findViewById(res("id", "w_d2")).getBackground());
            assertNull(v.findViewById(res("id", "w_d0")).getBackground());
            v = apply(views("weekViews", s, nowAt(day + 2, 9), size(200, 70)));
            assertTrue(!shown(v, "w_streak"));
            v = apply(views("weekViews", s, nowAt(day + 9, 9), size(300, 70)));
            assertTrue(!shown(v, "w_days") && shown(v, "w_msg") && !shown(v, "w_streak"));
            assertEquals("Open to refresh", text(v, "w_msg"));

            // --- over a light wallpaper (Android 10 and newer): what a home screen that says so draws
            // (AppWidgetHostView.setOnLightBackground). Clear turns to dark words on its own layout,
            // with everything set on it; the other looks have their own panel and stay as they are.
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                v = apply(views("nextViews", s, now, size(300, 70)).getDarkTextViews());
                title = v.findViewById(res("id", "w_title"));
                assertEquals("Arms, legs and abs", title.getText().toString());
                assertEquals("16", text(v, "w_streak_n"));
                assertTrue(shown(v, "w_start") && shown(v, "w_start_label") && v.hasOnClickListeners());
                assertEquals(look, clear ? 0xff0c0d12 : ink, title.getCurrentTextColor());
                assertEquals(look, clear ? 0x99ffffff : 0, title.getShadowColor());
                v = apply(views("weekViews", s, nowAt(day + 2, 9), size(300, 180)).getDarkTextViews());
                assertEquals("This week · 2 of 4 done", text(v, "w_head"));
                assertEquals(look, clear ? 0xff2b2e36 : ink2, ((TextView) v.findViewById(res("id", "w_head"))).getCurrentTextColor());
                for (int i = 0; i < 7; i++) {
                    assertTrue(look + " light mark " + i, !((ImageView) v.findViewById(res("id", "w_m" + i))).getDrawable().canApplyTheme());
                }
                assertNotNull(v.findViewById(res("id", "w_d2")).getBackground());
            }
        }
        // nothing kept at all: the frosted look, asking for set-up
        View v = apply(views("nextViews", null, now, null));
        assertEquals("Open to see your plan", text(v, "w_msg"));
        v = apply(views("weekViews", null, now, null));
        assertEquals("Open to see your week", text(v, "w_msg"));
        // what the picker and a widget just placed show: the layouts as they're written
        for (String name : new String[] {"widget_loading", "widget_next_frosted", "widget_week_frosted"}) {
            View p = apply(new RemoteViews(ctx().getPackageName(), res("layout", name)));
            assertNotNull(p.getBackground());
        }
    }

    @Test
    public void light() throws Exception {
        everyLookAndState(false);
    }

    @Test
    @Config(qualifiers = "night")
    public void dark() throws Exception {
        everyLookAndState(true);
    }

    @Test
    public void placedWidgetsAreDrawnTheAlarmIsSetAndTapsAreTheirs() throws Exception {
        long day = WidgetLogic.dayNumber(System.currentTimeMillis(), ZoneId.systemDefault(), 4);
        AppWidgetManager m = AppWidgetManager.getInstance(ctx());
        ShadowAppWidgetManager sm = Shadows.shadowOf(m);
        sm.setRequestPinAppWidgetSupported(true);
        int next = sm.createWidget(NextWidget.class, res("layout", "widget_loading"));
        int week = sm.createWidget(WeekWidget.class, res("layout", "widget_loading"));
        String json = "{\"v\":1,\"at\":1,\"key\":\"abc\",\"state\":\"ok\",\"from\":" + day + ",\"roll\":4,\"units\":\"lb\",\"look\":\"clear\",\"days\":["
                + day("workout", "Arms and abs", 20, false, 2, "Legs", 25, 5, "ddwlwrr") + "]}";
        assertTrue(Widgets.store(ctx(), json));
        assertTrue(!Widgets.store(ctx(), "{\"v\":7}"));
        View v = sm.getViewFor(next);
        assertEquals("Arms and abs", text(v, "w_title"));
        assertEquals("Today \u00b7 20 min", text(v, "w_label"));
        View w = sm.getViewFor(week);
        assertEquals("This week: 2 of 4 workouts done. 5 day streak.", w.getContentDescription().toString());
        String state = Widgets.stateJson(ctx());
        assertTrue(state, state.contains("\"pin\":true") && state.contains("\"next\":1") && state.contains("\"week\":1") && state.contains("\"key\":\"abc\""));
        assertTrue(Widgets.pin(ctx(), "next") && Widgets.pin(ctx(), "week") && !Widgets.pin(ctx(), "other"));

        // one alarm, for the day's end, not waking the phone
        ShadowAlarmManager am = Shadows.shadowOf((AlarmManager) ctx().getSystemService(Context.ALARM_SERVICE));
        assertEquals(1, am.getScheduledAlarms().size());
        ShadowAlarmManager.ScheduledAlarm a = am.getScheduledAlarms().get(0);
        assertEquals(AlarmManager.RTC, a.getType());
        assertEquals(WidgetLogic.nextRollover(System.currentTimeMillis(), ZoneId.systemDefault(), 4) + 1000L, a.getTriggerAtMs(), 2000);
        ShadowPendingIntent pi = Shadows.shadowOf(a.operation);
        assertTrue(pi.isBroadcastIntent() && pi.isImmutable());
        assertEquals(Widgets.ACTION_TICK, pi.getSavedIntent().getAction());
        assertEquals(WidgetReceiver.class.getName(), pi.getSavedIntent().getComponent().getClassName());
        // the receiver draws them again and keeps the one alarm
        new WidgetReceiver().onReceive(ctx(), new Intent(Intent.ACTION_TIMEZONE_CHANGED));
        Thread.sleep(500);
        assertEquals(1, am.getScheduledAlarms().size());

        // a tap: only with this install's token
        PendingIntent start = Widgets.open(ctx(), Widgets.START);
        PendingIntent today = Widgets.open(ctx(), Widgets.TODAY);
        assertTrue(Shadows.shadowOf(start).isActivityIntent() && Shadows.shadowOf(start).isImmutable() && !start.equals(today));
        Intent si = Shadows.shadowOf(start).getSavedIntent();
        assertEquals(MainActivity.class.getName(), si.getComponent().getClassName());
        assertEquals(Widgets.START, Widgets.target(ctx(), si));
        assertEquals(Widgets.TODAY, Widgets.target(ctx(), Shadows.shadowOf(today).getSavedIntent()));
        assertNull(Widgets.target(ctx(), new Intent(ctx(), MainActivity.class).setAction(Widgets.ACTION_OPEN).putExtra(Widgets.EXTRA_TARGET, Widgets.START)));
        assertNull(Widgets.target(ctx(), new Intent(ctx(), MainActivity.class).setAction(Widgets.ACTION_OPEN).putExtra(Widgets.EXTRA_TARGET, Widgets.START).putExtra(Widgets.EXTRA_TOKEN, "00000000000000000000000000000000")));
        assertNull(Widgets.target(ctx(), new Intent(Intent.ACTION_MAIN)));

        // forgotten: back to asking for set-up
        assertTrue(Widgets.store(ctx(), ""));
        assertEquals("Open to see your plan", text(sm.getViewFor(next), "w_msg"));
        // the corner: the home screen's own from Android 12, ours before
        float radius = ctx().getResources().getDimension(res("dimen", "widget_radius"));
        assertTrue("radius " + radius, radius > 0);
        System.out.println("  Android API " + android.os.Build.VERSION.SDK_INT + ": drawn, the corner " + radius + " px");
        assertTrue(Widgets.stateJson(ctx()).contains("\"key\":\"\""));
    }
}
