package com.shadowsdistant.gradienthealth;

import java.time.Instant;
import java.time.ZoneId;

/** When reminders come, as arithmetic: nothing of Android's here, so test/notify.mjs runs it as it is. */
final class NotifyTime {
    private static final long MINUTE_MS = 60 * 1000L;
    private static final long HOUR_MS = 60 * MINUTE_MS;
    /** Nothing from 9:30 pm to 8 am. */
    static final int QUIET_FROM = 21 * 60 + 30;
    static final int QUIET_TO = 8 * 60;

    private NotifyTime() {
    }

    /**
     * The moment that reads the same on the clock in {@code to} as {@code at} does in {@code from}: a
     * 6 pm reminder is at 6 pm after a flight too.
     */
    static long sameClock(long at, ZoneId from, ZoneId to) {
        return Instant.ofEpochMilli(at).atZone(from).toLocalDateTime().atZone(to).toInstant().toEpochMilli();
    }

    static boolean quiet(long at, ZoneId zone) {
        java.time.LocalTime t = Instant.ofEpochMilli(at).atZone(zone).toLocalTime();
        int m = t.getHour() * 60 + t.getMinute();
        return m >= QUIET_FROM || m < QUIET_TO;
    }

    /** "In an hour", or 0 when that's too late in the day to be reminded (it isn't offered then). */
    static long later(long now, ZoneId zone) {
        long at = now + HOUR_MS;
        // (The alarm may come up to a quarter of an hour after its time.)
        return quiet(at, zone) || quiet(at + 15 * MINUTE_MS, zone) ? 0L : at;
    }
}
