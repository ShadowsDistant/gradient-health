package com.shadowsdistant.gradienthealth;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.Locale;

/**
 * Spoken splits while an activity records ("2 kilometres. Time, 10 minutes 24 seconds. Pace, 5
 * minutes 12 seconds per kilometre."), with Android's TextToSpeech: no permission needed. While it
 * speaks it holds transient audio focus that lets other audio duck, as navigation directions do, and
 * lets it go when it's done. The engine starts when the first split is due (or the voice is turned on)
 * and is shut down with the recording.
 *
 * The workout's voice coach speaks through it too ({@link LiveService}): its lines carry an id, and
 * a {@link Listener} hears when each has ended. Those stay unsaid while the media volume is off, and
 * a line can keep the music down a moment longer when the next one is about to follow.
 *
 * Call {@link #say}, {@link #hush} and {@link #close} on the main thread. The engine's own answers
 * can come on another thread.
 */
final class ActivityVoice implements TextToSpeech.OnInitListener {
    /** Hears each line that has an id end: said, or not (why: "muted", "none", "dropped", "error"). */
    interface Listener {
        void done(String id, boolean ok, String why);
    }

    /** The music stays down at most this long after a line, waiting for the next. */
    private static final long MAX_HOLD_MS = 6000;

    private final AudioAttributes speech = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextToSpeech tts;
    private boolean ready;
    private boolean failed;
    private String pending; // said once the engine is ready
    private String pendingId;
    private long pendingHold;
    private volatile AudioFocusRequest focus;
    private volatile long holdMs; // how long the line being said keeps the focus after it ends
    private int seq;
    private final Runnable letGo = new Runnable() {
        @Override
        public void run() {
            release();
        }
    };

    ActivityVoice(Context context) {
        this(context, null);
    }

    ActivityVoice(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    /** "ready", "starting" (the engine is binding), "none" (this phone has no voice) or "off". */
    String state() {
        return failed ? "none" : ready ? "ready" : tts != null ? "starting" : "off";
    }

    /** True when the media volume, which the voice plays at, is all the way down. */
    static boolean muted(Context context) {
        try {
            AudioManager am = context.getSystemService(AudioManager.class);
            return am != null && am.getStreamVolume(AudioManager.STREAM_MUSIC) <= 0;
        } catch (Throwable t) {
            return false;
        }
    }

    /** The media volume, 0 to 1 (1 when it can't be read). */
    static double volume(Context context) {
        try {
            AudioManager am = context.getSystemService(AudioManager.class);
            int max = am == null ? 0 : am.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            return max > 0 ? Math.max(0, Math.min(1, am.getStreamVolume(AudioManager.STREAM_MUSIC) / (double) max)) : 1;
        } catch (Throwable t) {
            return 1;
        }
    }

    /** Starts the engine ahead of the first split (it takes a moment to bind). */
    void open() {
        if (tts != null || failed) {
            return;
        }
        try {
            tts = new TextToSpeech(context, this);
        } catch (Throwable t) {
            tts = null;
            failed = true; // no engine on this phone: the splits stay silent
        }
    }

    @Override
    public void onInit(int status) {
        TextToSpeech t = tts;
        if (t == null) {
            return;
        }
        if (status != TextToSpeech.SUCCESS) {
            failed = true;
            close();
            return;
        }
        try {
            // The app's words are English: a phone set to another language keeps its own voice
            // for everything else.
            int lang = t.setLanguage(Locale.US);
            if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                t.setLanguage(Locale.ENGLISH);
            }
            t.setAudioAttributes(speech);
            t.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String id) {
                }

                @Override
                public void onDone(String id) {
                    ended(id, true, null);
                }

                @Override
                @SuppressWarnings("deprecation") // abstract, so it has to be here
                public void onError(String id) {
                    ended(id, false, "error");
                }

                @Override
                public void onError(String id, int code) {
                    ended(id, false, "error");
                }

                @Override
                public void onStop(String id, boolean interrupted) {
                    // Cut short by the next line or by hush(): whoever did that looks after the focus.
                    tell(id, false, "dropped");
                }
            });
            ready = true;
        } catch (Throwable e) {
            failed = true;
            close();
            return;
        }
        String p = pending;
        String id = pendingId;
        long hold = pendingHold;
        pending = null;
        pendingId = null;
        if (p != null) {
            say(p, id, hold);
        }
    }

    /** Says it now (a split that was waiting for the engine is dropped for a newer one). */
    void say(String text) {
        say(text, null, 0L);
    }

    /**
     * Says it now, in place of anything still being said. With an id, the listener hears how it ended,
     * and it isn't said at all while the media volume is off. hold: how long the music stays down
     * after it, in ms, when another line is about to follow (so it doesn't come up between the two).
     */
    void say(String text, String id, long hold) {
        if (text == null) {
            return;
        }
        if (failed) {
            tell(id, false, "none");
            return;
        }
        if (id != null && muted(context)) {
            tell(id, false, "muted");
            return;
        }
        if (!ready) {
            String waiting = pendingId;
            pending = text;
            pendingId = id;
            pendingHold = hold;
            if (waiting != null && !waiting.equals(id)) {
                tell(waiting, false, "dropped");
            }
            open();
            if (failed) {
                pending = null;
                pendingId = null;
                tell(id, false, "none");
            }
            return;
        }
        try {
            take();
            holdMs = Math.max(0L, Math.min(hold, MAX_HOLD_MS));
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f);
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id != null ? id : "split-" + (++seq)) != TextToSpeech.SUCCESS) {
                release();
                tell(id, false, "error");
            }
        } catch (Throwable t) {
            release();
            tell(id, false, "error");
        }
    }

    /** Stops what's being said, and what was waiting for the engine. */
    void hush() {
        String waiting = pendingId;
        pending = null;
        pendingId = null;
        TextToSpeech t = tts;
        if (t != null) {
            try {
                t.stop();
            } catch (Throwable ignored) {
            }
        }
        main.removeCallbacks(letGo);
        release();
        tell(waiting, false, "dropped");
    }

    void close() {
        TextToSpeech t = tts;
        String waiting = pendingId;
        tts = null;
        ready = false;
        pending = null;
        pendingId = null;
        if (t != null) {
            try {
                t.stop();
                t.shutdown();
            } catch (Throwable ignored) {
            }
        }
        main.removeCallbacks(letGo);
        release();
        tell(waiting, false, failed ? "none" : "dropped");
    }

    /** A line has ended: the focus goes back now, or after the hold it asked for. */
    private void ended(String id, boolean ok, String why) {
        long hold = holdMs;
        if (hold > 0) {
            main.removeCallbacks(letGo);
            main.postDelayed(letGo, hold);
        } else {
            release();
        }
        tell(id, ok, why);
    }

    private void tell(String id, boolean ok, String why) {
        Listener l = listener;
        if (l != null && id != null) {
            try {
                l.done(id, ok, why);
            } catch (Throwable ignored) {
            }
        }
    }

    /** Other audio ducks while the split is said. */
    private void take() {
        main.removeCallbacks(letGo);
        if (focus != null) {
            return; // still held from the line before
        }
        AudioManager am = context.getSystemService(AudioManager.class);
        if (am == null) {
            return;
        }
        AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(speech)
                .build();
        if (am.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            focus = req;
        }
    }

    private void release() {
        AudioFocusRequest req = focus;
        focus = null;
        if (req == null) {
            return;
        }
        try {
            AudioManager am = context.getSystemService(AudioManager.class);
            if (am != null) {
                am.abandonAudioFocusRequest(req);
            }
        } catch (Throwable ignored) {
        }
    }

    // ---------------------------------------------------------------- the words

    /**
     * "3 kilometres. Time, 15 minutes 40 seconds. Pace, 5 minutes 10 seconds per kilometre." (the
     * split just finished), or for a ride, "Speed, 21.5 kilometres per hour."
     */
    static String words(ActivityTrack.Split s) {
        boolean miles = "mi".equals(s.units);
        String unit = miles ? "mile" : "kilometre";
        StringBuilder b = new StringBuilder();
        b.append(s.n).append(' ').append(s.n == 1 ? unit : unit + "s").append(". Time, ").append(duration(s.clockMs)).append(". ");
        if ("cycle".equals(s.type) || "other".equals(s.type)) {
            double hours = s.splitMs / 3600000.0;
            if (hours > 0) {
                b.append("Speed, ").append(String.format(Locale.US, "%.1f", 1.0 / hours)).append(miles ? " miles per hour." : " kilometres per hour.");
            }
        } else if (s.splitMs > 0) {
            b.append("Pace, ").append(duration(s.splitMs)).append(" per ").append(unit).append('.');
        }
        return b.toString().trim();
    }

    /** "1 hour 2 minutes 3 seconds", "5 minutes", "40 seconds". */
    static String duration(long ms) {
        long s = Math.max(0L, Math.round(ms / 1000.0));
        long h = s / 3600L;
        long m = (s % 3600L) / 60L;
        long sec = s % 60L;
        StringBuilder b = new StringBuilder();
        if (h > 0) {
            b.append(h).append(h == 1 ? " hour" : " hours");
        }
        if (m > 0) {
            b.append(b.length() > 0 ? " " : "").append(m).append(m == 1 ? " minute" : " minutes");
        }
        if (sec > 0 || b.length() == 0) {
            b.append(b.length() > 0 ? " " : "").append(sec).append(sec == 1 ? " second" : " seconds");
        }
        return b.toString();
    }
}
