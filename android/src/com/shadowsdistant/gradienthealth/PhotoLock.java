package com.shadowsdistant.gradienthealth;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.view.WindowManager;

import org.json.JSONObject;

/**
 * The lock on progress photos: with it on, the page gets no picture until the person has confirmed
 * it's them, with the fingerprint, face, PIN, pattern or password the phone itself is unlocked with.
 * The check is Android's own screen; nothing about it reaches the app but yes or no.
 *
 * While they're unlocked the window is FLAG_SECURE: no screenshot, no screen recording, and a blank
 * card in Recents. They lock again when the page says it has left them, and by themselves once the
 * app has been out of sight for a minute (a shorter trip, to the gallery's picker say, doesn't count).
 * Whether the lock is on is kept here, not in the page's state, so a backup or a reset state can't
 * turn it off; turning it off takes the same check. Everything here runs on the main thread, but for
 * the reads (volatile) PhotoStore's bridge calls make.
 */
final class PhotoLock {
    static final int REQUEST_CONFIRM = 7411;
    static final long AWAY_MS = 60 * 1000L;

    private static final String PREFS = "photolock";
    private static volatile boolean open;
    private static boolean asking;
    private static long leftAt;

    private PhotoLock() {
    }

    static boolean on(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("on", false);
    }

    /** The phone has a screen lock to ask with. */
    private static boolean secure(Context context) {
        KeyguardManager km = context.getSystemService(KeyguardManager.class);
        return km != null && km.isDeviceSecure();
    }

    /** Pictures may be read: the lock is off, or it's been opened. */
    static boolean allows(Context context) {
        return open || !on(context);
    }

    /** {"can": the phone has a screen lock, "on", "open"}. */
    static String stateJson(Context context) {
        try {
            return new JSONObject().put("can", secure(context)).put("on", on(context)).put("open", allows(context)).toString();
        } catch (Throwable t) {
            return "{\"can\":false,\"on\":false,\"open\":true}";
        }
    }

    /** Turned on or off. Off only while they're open; on, they stay open until they're left. */
    static boolean set(MainActivity activity, boolean on) {
        if (on ? !secure(activity) || !open : !allows(activity)) {
            return false;
        }
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply();
        open = on;
        shield(activity);
        return true;
    }

    /** Locks them now: their page was left. */
    static void close(Activity activity) {
        open = false;
        shield(activity);
    }

    /** Asks for the phone's unlock; window.__gh.onPhotoLock(state and "ok") says how it went. */
    static void ask(final MainActivity activity, String title, String why) {
        if (asking) {
            return;
        }
        if (!secure(activity)) {
            answer(activity, false);
            return;
        }
        asking = true;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                Api30.ask(activity, title, why);
                return;
            }
            KeyguardManager km = activity.getSystemService(KeyguardManager.class);
            Intent confirm = km == null ? null : km.createConfirmDeviceCredentialIntent(title, why);
            if (confirm != null) {
                activity.startActivityForResult(confirm, REQUEST_CONFIRM);
                return;
            }
        } catch (Throwable ignored) {
            // Said below: not confirmed.
        }
        answer(activity, false);
    }

    /** What the person did with the question. */
    static void answer(MainActivity activity, boolean ok) {
        asking = false;
        if (ok) {
            open = true;
            leftAt = 0L;
        }
        shield(activity);
        try {
            JSONObject o = new JSONObject(stateJson(activity)).put("ok", ok);
            activity.callJs(MainActivity.jsCall("onPhotoLock", o.toString()));
        } catch (Throwable ignored) {
        }
    }

    /** The app went out of sight. */
    static void left() {
        leftAt = asking ? 0L : SystemClock.elapsedRealtime();
    }

    /** It's back: locked, when it was away long enough. */
    static void back(Activity activity) {
        if (open && leftAt > 0L && SystemClock.elapsedRealtime() - leftAt > AWAY_MS) {
            open = false;
            shield(activity);
        }
        leftAt = 0L;
    }

    /** No screenshots and nothing in Recents while locked photos are open. */
    private static void shield(Activity activity) {
        try {
            if (open && on(activity)) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
        } catch (Throwable ignored) {
        }
    }

    /** Android 11 and newer: a fingerprint or face, or the PIN, in one prompt. */
    private static final class Api30 {
        static void ask(final MainActivity activity, String title, String why) {
            BiometricPrompt prompt = new BiometricPrompt.Builder(activity).setTitle(title).setDescription(why)
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                    .setConfirmationRequired(false).build();
            prompt.authenticate(new CancellationSignal(), activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    answer(activity, true);
                }

                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    answer(activity, false);
                }
            });
        }
    }
}
