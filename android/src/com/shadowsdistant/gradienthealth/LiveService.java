package com.shadowsdistant.gradienthealth;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.ValueCallback;

import org.json.JSONObject;

import java.util.regex.Pattern;

/**
 * While you train: the voice coach's voice, and the workout's notification with the lock-screen
 * controls. The page works out what to say and show from the workout player's events (src/live.js)
 * and hands it over through the bridge (the live* methods); this speaks and shows it, and keeps the
 * time. Nothing is stored and nothing leaves the phone.
 *
 * The voice is {@link ActivityVoice}, the one the spoken splits use: Android's text-to-speech, with
 * audio focus that turns other audio down while it speaks and gives it back. One line at a time: the
 * page sends the next when it hears the last has ended (window.__gh.onLive("said", {id, ok, why})).
 * The engine starts with a workout and is let go a minute after its last line.
 *
 * The notification (with the lock-screen controls on) is ongoing and public, so it shows on the lock
 * screen: the move's name, "Set 2 of 3 · 12 reps", the countdown of a hold or a rest as the
 * notification's own chronometer (it keeps time with the page asleep), and Done or Next and Pause or
 * Resume as buttons, drawn in the collapsed notification too (the media layout, with no media
 * session). A button reaches the page as window.__gh.onLive("next" | "pause" | "resume"); a page
 * that doesn't answer has no workout open, and the notification goes.
 *
 * It stays alive as a foreground service of type specialUse, started while the app is in front. The
 * other types don't fit: health needs a granted body-sensor or physical-activity permission, which a
 * workout's timers don't use; mediaPlayback is for audio, and with the voice off there is none;
 * shortService ends after three minutes. Where Android won't let the service start (the app isn't in
 * front, Android 12 and newer), the notification is posted without it and still shows and counts.
 * The service isn't sticky, and it stops when the page says the workout closed or finished, when the
 * page or the app's task goes away, and after 45 minutes with nothing happening. A notification
 * posted without the service also has a time to go by itself, and a new launch of the app clears
 * any that's left (no workout is open in a page that has just started).
 *
 * A countdown's end is kept here, because the page's timers stall when it's out of sight: a partial
 * wake lock is held until then (an hour at most), the page is woken at the end
 * (onLive("tick")), and if it has said nothing new a moment later this says the end itself, the
 * line the page left for it, or buzzes, and shows it. The page can also ask to be woken at a time
 * (liveWake), for a line of its own that's due.
 *
 * Everything static here runs on the main thread; the bridge's calls hop to it.
 */
public final class LiveService extends Service {
    static final String ACTION_BUTTON = "com.shadowsdistant.gradienthealth.live.BUTTON";
    static final String EXTRA_NAME = "name";
    private static final String ACTION_SHOW = "com.shadowsdistant.gradienthealth.live.SHOW";
    private static final String CHANNEL = "live";
    private static final int NOTIFICATION_ID = 4601;
    private static final int OPEN_REQUEST = 4602;
    private static final int BUTTON_REQUEST = 4603; // and the two after it, one per button
    private static final int BRAND = 0xFF3E95F9; // the logo's blue, its gradient's first colour
    /** After a countdown's end, how long the page has to say what's next before this does. */
    private static final long GRACE_MS = 1500;
    /** The longest the wake lock is held for one countdown (an easy cardio block runs 30 minutes). */
    private static final long MAX_AWAKE_MS = 60 * 60000L;
    /** A countdown's end is at most this far ahead. */
    private static final long MAX_AHEAD_MS = 2 * 3600000L;
    private static final long IDLE_MS = 45 * 60000L;
    private static final long VOICE_IDLE_MS = 60000L;
    // What the page may send.
    static final int MAX_JSON = 4096;
    static final int MAX_TEXT = 80;
    static final int MAX_SAY = 200;
    private static final String[] BUTTONS = {"next", "pause", "resume"};
    private static final String[] MAIN_LABELS = {"Done", "Next", "Skip rest"};
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,24}");

    private static final Handler main = new Handler(Looper.getMainLooper());
    // Main thread only.
    private static LiveService running;
    private static boolean starting; // asked for, not up yet
    private static Card card; // what the notification shows (null: none)
    private static int endSeq;
    private static int wakeSeq;
    private static long endDue; // when the countdown ends and when the page asked to be woken, on the
    private static long wakeDue; // clock that doesn't jump (0: neither)
    private static PowerManager.WakeLock wakeLock;
    private static ActivityVoice voice;
    private static boolean voiceKept;
    private static int endLine;

    private boolean foreground;

    // ---------------------------------------------------------------- what the page sends

    /** The notification as the page worked it out (GH.live's card), checked. */
    private static final class Card {
        String title = "Workout";
        String text = "";
        String sub = "";
        long endAt; // wall-clock ms the countdown ends (0: none)
        String main; // the main button's words, or null for none
        String pause; // "pause", "resume" or null
        boolean buzz;
        // At the countdown's end, if the page says nothing new first.
        String endSay = "";
        String endTitle = "";
        String endText = "";

        static Card from(JSONObject o, long now) {
            Card c = new Card();
            c.title = text(o.optString("title", ""), MAX_TEXT);
            if (c.title.isEmpty()) {
                c.title = "Workout";
            }
            c.text = text(o.optString("text", ""), MAX_TEXT);
            c.sub = text(o.optString("sub", ""), MAX_TEXT);
            long end = o.optLong("endAt", 0L);
            c.endAt = end > now && end <= now + MAX_AHEAD_MS ? end : 0L;
            String m = o.isNull("main") ? "" : o.optString("main", "");
            c.main = index(MAIN_LABELS, m) >= 0 ? m : null;
            String p = o.isNull("pause") ? "" : o.optString("pause", "");
            c.pause = "pause".equals(p) || "resume".equals(p) ? p : null;
            c.buzz = o.optBoolean("buzz", false);
            JSONObject e = o.optJSONObject("end");
            if (e != null && c.endAt > 0) {
                c.endSay = text(e.optString("say", ""), MAX_SAY);
                c.endTitle = text(e.optString("title", ""), MAX_TEXT);
                c.endText = text(e.optString("text", ""), MAX_TEXT);
            }
            return c;
        }

        /** The same once its countdown has run out: what the page left for then, and no clock. */
        Card over() {
            Card c = new Card();
            c.title = endTitle.isEmpty() ? title : endTitle;
            c.text = endText;
            c.sub = sub;
            c.main = "Next";
            c.pause = pause;
            c.buzz = buzz;
            return c;
        }
    }

    /** Plain text, trimmed and capped: no control characters. */
    private static String text(String s, int max) {
        if (s == null) {
            return "";
        }
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length() && b.length() < max; i++) {
            char ch = s.charAt(i);
            b.append(ch < 0x20 || ch == 0x7f ? ' ' : ch);
        }
        return b.toString().trim();
    }

    private static int index(String[] list, String s) {
        for (int i = 0; i < list.length; i++) {
            if (list[i].equals(s)) {
                return i;
            }
        }
        return -1;
    }

    // ---------------------------------------------------------------- for the bridge (any thread)

    /** liveState(): {"voice": ready|starting|none|off, "volume": 0 to 1, "notifications": granted|ask|denied}. */
    static String state(Activity activity) {
        try {
            JSONObject o = new JSONObject();
            ActivityVoice v = voice;
            o.put("voice", v == null ? "off" : v.state());
            o.put("volume", ActivityVoice.volume(activity));
            String allowed = ActivityPermissions.notifications(activity);
            // (Switched off for this kind alone in Android's settings: only they can turn it back on.)
            if ("granted".equals(allowed) && channelOff(activity)) {
                allowed = "denied";
            }
            o.put("notifications", allowed);
            return o.toString();
        } catch (Throwable t) {
            return "{\"voice\":\"off\",\"volume\":1,\"notifications\":\"ask\"}";
        }
    }

    /** liveVoice(on): the engine started ahead of a workout's first line, or let go after its last. */
    static void keepVoice(Context context, final boolean on) {
        final Context app = context.getApplicationContext();
        main.post(new Runnable() {
            @Override
            public void run() {
                voiceKept = on;
                if (on) {
                    voice(app).open();
                }
                voiceIdle();
            }
        });
    }

    /**
     * liveSay(id, text, hold): one line, now. False if it isn't a line (an id of 1 to 24 plain
     * characters, 1 to 200 characters of text). The page hears how it ended: onLive("said", ...).
     */
    static boolean say(Context context, final String id, String text, final long hold) {
        final String line = text(text, MAX_SAY);
        if (id == null || !ID.matcher(id).matches() || line.isEmpty()) {
            return false;
        }
        final Context app = context.getApplicationContext();
        main.post(new Runnable() {
            @Override
            public void run() {
                voice(app).say(line, id, hold);
                voiceIdle();
                idleAgain(app);
            }
        });
        return true;
    }

    /** liveHush(): what's being said stops. */
    static void hush() {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (voice != null) {
                    voice.hush();
                }
            }
        });
    }

    /**
     * liveCard(json): the notification, in place of the last ({"on": false} takes it away). False if
     * it isn't one. See {@link Card} for what's kept of it.
     */
    static boolean show(Context context, String json) {
        final Context app = context.getApplicationContext();
        final Card c;
        try {
            if (json == null || json.length() > MAX_JSON) {
                return false;
            }
            JSONObject o = new JSONObject(json);
            c = o.optBoolean("on", false) ? Card.from(o, System.currentTimeMillis()) : null;
        } catch (Throwable t) {
            return false;
        }
        main.post(new Runnable() {
            @Override
            public void run() {
                if (c == null) {
                    stopNow(app);
                } else {
                    apply(app, c);
                }
            }
        });
        return true;
    }

    /** liveWake(at): wakes the page at that time (wall-clock ms; 0: no need any more). */
    static void wake(Context context, final long at) {
        final Context app = context.getApplicationContext();
        main.post(new Runnable() {
            @Override
            public void run() {
                final int seq = ++wakeSeq;
                long wait = at - System.currentTimeMillis();
                if (at <= 0 || card == null || wait > MAX_AWAKE_MS) {
                    wakeDue = 0L;
                    awake(app);
                    return;
                }
                wait = Math.max(0L, wait);
                wakeDue = SystemClock.elapsedRealtime() + wait;
                awake(app);
                main.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (seq != wakeSeq) {
                            return;
                        }
                        wakeDue = 0L;
                        tell("tick", null);
                        awake(app);
                    }
                }, wait);
            }
        });
    }

    /** The page or the app's task has gone, or the workout closed: everything stops. Any thread. */
    static void stop(Context context) {
        final Context app = context.getApplicationContext();
        main.post(new Runnable() {
            @Override
            public void run() {
                stopNow(app);
                voiceKept = false;
                if (voice != null) {
                    voice.hush();
                }
                voiceIdle();
            }
        });
    }

    // ---------------------------------------------------------------- the notification's life

    private static void apply(Context app, Card c) {
        card = c;
        armEnd(app);
        idleAgain(app);
        LiveService s = running;
        if (s != null && s.foreground) {
            post(app);
        } else if (!starting) {
            starting = true;
            if (!launch(app)) {
                starting = false;
                post(app); // no service now: the notification alone, which still shows and counts
            }
        }
        // (Else the service is on its way up: it shows the newest card when it's there.)
    }

    /** Starts the service. Android 12 and newer only allow that while the app is in front. */
    private static boolean launch(Context app) {
        try {
            Intent intent = new Intent(app, LiveService.class).setAction(ACTION_SHOW);
            if (Build.VERSION.SDK_INT >= 26) {
                app.startForegroundService(intent);
            } else {
                app.startService(intent);
            }
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static void post(Context app) {
        Card c = card;
        if (c == null) {
            return;
        }
        try {
            NotificationManager nm = app.getSystemService(NotificationManager.class);
            if (nm != null) {
                channel(app);
                LiveService s = running;
                nm.notify(NOTIFICATION_ID, build(app, c, System.currentTimeMillis(), s != null && s.foreground));
            }
        } catch (Throwable ignored) {
        }
    }

    /** [hr] The heart rate beside it has changed (HeartRate): shown again as it is. Any thread. */
    static void again(final Context context) {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (running != null && running.foreground) {
                    post(context.getApplicationContext());
                }
            }
        });
    }

    private static void stopNow(Context app) {
        card = null;
        endSeq++;
        wakeSeq++;
        endDue = 0L;
        wakeDue = 0L;
        main.removeCallbacks(idle);
        awake(app);
        LiveService s = running;
        if (s != null && !starting) {
            s.shutDown();
        }
        // (A service still on its way up has to go foreground first: onStartCommand ends it then.)
        try {
            NotificationManager nm = app.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.cancel(NOTIFICATION_ID);
            }
        } catch (Throwable ignored) {
        }
    }

    /** Left alone for 45 minutes with no countdown running: it goes, and the page is told. */
    private static Context idleApp;
    private static final Runnable idle = new Runnable() {
        @Override
        public void run() {
            Context app = idleApp;
            if (app == null || card == null) {
                return;
            }
            if (card.endAt > System.currentTimeMillis()) {
                main.postDelayed(this, IDLE_MS);
                return;
            }
            stopNow(app);
            tell("stopped", null);
        }
    };

    private static void idleAgain(Context app) {
        idleApp = app;
        main.removeCallbacks(idle);
        if (card != null) {
            main.postDelayed(idle, IDLE_MS);
        }
    }

    // ---------------------------------------------------------------- the countdown's end

    /** The card's countdown, kept here: the page is woken at its end, and answered for a moment later. */
    private static void armEnd(final Context app) {
        final int seq = ++endSeq;
        Card c = card;
        long left = c == null || c.endAt <= 0 ? -1L : c.endAt - System.currentTimeMillis();
        if (left < 0) {
            endDue = 0L;
            awake(app);
            return;
        }
        endDue = SystemClock.elapsedRealtime() + left + GRACE_MS;
        awake(app);
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (seq != endSeq) {
                    return;
                }
                tell("tick", null);
                main.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (seq == endSeq) {
                            ended(app);
                        }
                    }
                }, GRACE_MS);
            }
        }, left);
    }

    /** The countdown ran out and the page has said nothing new: its line, or a buzz, and what it left to show. */
    private static void ended(Context app) {
        Card c = card;
        endDue = 0L;
        if (c == null) {
            awake(app);
            return;
        }
        boolean said = false;
        if (!c.endSay.isEmpty() && !ActivityVoice.muted(app)) {
            ActivityVoice v = voice(app);
            if (!"none".equals(v.state())) {
                v.say(c.endSay, "end-" + (++endLine), 0L);
                voiceIdle();
                said = true;
            }
        }
        if (!said && c.buzz) {
            buzz(app);
        }
        card = c.over();
        post(app);
        tell("ended", null);
        // (A few seconds more awake, for the line to be said and the page to catch up.)
        wakeDue = SystemClock.elapsedRealtime() + 6000L;
        awake(app);
    }

    /** A timer's end as the page buzzes it, as an alarm: the kind Android lets through with the app out of sight. */
    private static void buzz(Context app) {
        try {
            Object service = app.getSystemService(Context.VIBRATOR_SERVICE);
            if (!(service instanceof Vibrator)) {
                return;
            }
            Vibrator v = (Vibrator) service;
            VibrationEffect effect = VibrationEffect.createWaveform(new long[]{0, 140, 90, 220}, -1);
            if (Build.VERSION.SDK_INT >= 33) {
                v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
            } else {
                v.vibrate(effect, new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
            }
        } catch (Throwable ignored) {
        }
    }

    /**
     * The wake lock, held until the later of the countdown's end and the page's wake time (an hour
     * at most), and let go when there's neither. Without it the phone sleeps with the screen
     * off and neither comes on time.
     */
    private static void awake(Context app) {
        long now = SystemClock.elapsedRealtime();
        long until = Math.max(endDue, wakeDue);
        try {
            if (until <= now) {
                if (wakeLock != null && wakeLock.isHeld()) {
                    wakeLock.release();
                }
                return;
            }
            if (wakeLock == null) {
                PowerManager pm = app.getSystemService(PowerManager.class);
                if (pm == null) {
                    return;
                }
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gradienthealth:live");
                wakeLock.setReferenceCounted(false);
            }
            long ms = Math.min(until - now + 3000L, MAX_AWAKE_MS);
            wakeLock.acquire(ms);
        } catch (Throwable ignored) {
            // No wake lock: the countdown still shows, and its end is said when the phone next wakes.
        }
    }

    // ---------------------------------------------------------------- the voice

    private static final ActivityVoice.Listener heard = new ActivityVoice.Listener() {
        @Override
        public void done(String id, boolean ok, String why) {
            try {
                JSONObject o = new JSONObject();
                o.put("id", id);
                o.put("ok", ok);
                if (why != null) {
                    o.put("why", why);
                }
                tell("said", o.toString());
            } catch (Throwable ignored) {
            }
        }
    };

    private static ActivityVoice voice(Context app) {
        if (voice == null) {
            voice = new ActivityVoice(app, heard);
        }
        return voice;
    }

    private static final Runnable voiceOff = new Runnable() {
        @Override
        public void run() {
            if (!voiceKept && voice != null) {
                voice.close();
                voice = null;
            }
        }
    };

    /** The engine is let go a minute after the last line, unless a workout is keeping it. */
    private static void voiceIdle() {
        main.removeCallbacks(voiceOff);
        if (!voiceKept) {
            main.postDelayed(voiceOff, VOICE_IDLE_MS);
        }
    }

    // ---------------------------------------------------------------- to the page

    /** window.__gh.onLive(name, arg), if the page is there (arg: a JSON literal, or null). Any thread. */
    private static void tell(String name, String arg) {
        MainActivity page = MainActivity.live();
        if (page != null) {
            page.callJs(MainActivity.jsCall("onLive", JSONObject.quote(name) + (arg == null ? "" : "," + arg)));
        }
    }

    /**
     * A button on the notification. The page gets it as onLive(name); with no page, or one that has
     * no such hook (it was loaded again, and has no workout open), the notification is out of date
     * and goes.
     */
    static void press(Context context, String name) {
        final Context app = context.getApplicationContext();
        if (index(BUTTONS, name) < 0) {
            return;
        }
        main.post(new Runnable() {
            @Override
            public void run() {
                idleAgain(app);
            }
        });
        MainActivity page = MainActivity.live();
        if (page == null) {
            stop(app);
            return;
        }
        page.evalJs("(window.__gh&&window.__gh.onLive)?(window.__gh.onLive(" + JSONObject.quote(name) + "),true):false",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) {
                            stop(app);
                        }
                    }
                });
    }

    /** The notification's buttons. Not exported: only the app's own PendingIntents reach it. */
    public static final class Buttons extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !ACTION_BUTTON.equals(intent.getAction())) {
                return;
            }
            String name = intent.getStringExtra(EXTRA_NAME);
            if ("next".equals(name)) {
                press(context, "next");
            } else if ("pause".equals(name)) {
                press(context, "pause");
            } else if ("resume".equals(name)) {
                press(context, "resume");
            }
        }
    }

    // ---------------------------------------------------------------- the service

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        starting = false;
        Card c = card;
        // startForegroundService() must be followed by startForeground(), whatever comes next.
        channel(this);
        Notification n = build(this, c != null ? c : new Card(), System.currentTimeMillis(), true);
        boolean ok = goForeground(n);
        if (c == null) {
            shutDown(); // taken away while the service was coming up
        } else if (!ok) {
            shutDown();
            post(getApplicationContext()); // not allowed now: the notification alone
        }
        return START_NOT_STICKY;
    }

    private boolean goForeground(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, n);
            }
            foreground = true;
            return true;
        } catch (Throwable t) {
            // Android started counting the app as in the background meanwhile (12 and newer).
            return false;
        }
    }

    private void shutDown() {
        if (foreground) {
            try {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } catch (Throwable ignored) {
            }
            foreground = false;
        }
        stopSelf();
    }

    /** The app was swiped away from the recent apps: the page is gone, so the workout isn't open. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopNow(getApplicationContext());
        voiceKept = false;
        voiceOff.run();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        if (running == this) {
            running = null;
        }
        super.onDestroy();
    }

    // ---------------------------------------------------------------- building it

    /** The channel: on the lock screen in full, and quiet (no sound, no buzz of its own). */
    private static void channel(Context context) {
        if (Build.VERSION.SDK_INT < 26) {
            return;
        }
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null || nm.getNotificationChannel(CHANNEL) != null) {
                return;
            }
            NotificationChannel c = new NotificationChannel(CHANNEL, "Workout in progress", NotificationManager.IMPORTANCE_DEFAULT);
            c.setDescription("The move, the timer and Done and Pause while you train");
            c.setSound(null, null);
            c.enableVibration(false);
            c.setShowBadge(false);
            c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(c);
        } catch (Throwable ignored) {
        }
    }

    private static boolean channelOff(Context context) {
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            NotificationChannel c = nm == null || Build.VERSION.SDK_INT < 26 ? null : nm.getNotificationChannel(CHANNEL);
            return c != null && c.getImportance() == NotificationManager.IMPORTANCE_NONE;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * service: shown by the foreground service, which takes it away when it stops. Without one
     * (Android wouldn't start it) the notification would outlive the app if Android ended the app's
     * process, so it's given a time to go by itself, moved on by every update.
     */
    private static Notification build(Context context, Card c, long now, boolean service) {
        Notification.Builder b = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(drawable(context, "ic_stat_activity"))
                .setContentTitle(c.title)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setColor(BRAND)
                .setCategory(Notification.CATEGORY_WORKOUT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(openApp(context));
        if (!c.text.isEmpty()) {
            b.setContentText(c.text);
        }
        String sub = (c.sub + HeartRate.note()).replaceFirst("^ · ", ""); // [hr] "3 of 24 · 128 bpm"
        if (!sub.isEmpty()) {
            b.setSubText(sub);
        }
        if (c.endAt > now) {
            // The notification's own clock, counting down to the end.
            b.setWhen(c.endAt).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);
        } else {
            b.setShowWhen(false);
        }
        int actions = 0;
        if (c.main != null) {
            b.addAction(button(context, c.main, "next", "Done".equals(c.main) ? "ic_stat_check" : "ic_stat_next"));
            actions++;
        }
        if (c.pause != null) {
            boolean pause = "pause".equals(c.pause);
            b.addAction(button(context, pause ? "Pause" : "Resume", c.pause, pause ? "ic_stat_pause" : "ic_stat_play"));
            actions++;
        }
        if (actions > 0) {
            // The media layout draws the buttons in the collapsed notification too, which is how
            // the lock screen shows it. (No media session: it's a notification like any other.)
            int[] compact = new int[actions];
            for (int i = 0; i < actions; i++) {
                compact[i] = i;
            }
            b.setStyle(new Notification.MediaStyle().setShowActionsInCompactView(compact));
        }
        if (!service) {
            b.setTimeoutAfter(Math.max(IDLE_MS, c.endAt - now + 5 * 60000L));
        } else if (Build.VERSION.SDK_INT >= 31) {
            b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        return b.build();
    }

    /** A tap opens the app as it is (the player is still open in the page). */
    private static PendingIntent openApp(Context context) {
        Intent intent = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, OPEN_REQUEST, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static Notification.Action button(Context context, String title, String name, String iconName) {
        Intent intent = new Intent(context, Buttons.class).setAction(ACTION_BUTTON).setPackage(context.getPackageName()).putExtra(EXTRA_NAME, name);
        PendingIntent pi = PendingIntent.getBroadcast(context, BUTTON_REQUEST + Math.max(0, index(BUTTONS, name)), intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder(Icon.createWithResource(context, drawable(context, iconName)), title, pi).build();
    }

    /** A drawable's id by name (the build doesn't generate an R class). */
    private static int drawable(Context context, String name) {
        try {
            int id = context.getResources().getIdentifier(name, "drawable", context.getPackageName());
            return id != 0 ? id : context.getApplicationInfo().icon;
        } catch (Throwable t) {
            return context.getApplicationInfo().icon;
        }
    }
}
