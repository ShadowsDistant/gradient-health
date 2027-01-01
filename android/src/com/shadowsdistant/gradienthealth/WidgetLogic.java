package com.shadowsdistant.gradienthealth;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * What the home-screen widgets say, from the snapshot the page left and the time. Nothing of Android
 * is used here, so it runs on any JVM: test/java/WidgetLogicTest.java drives it from test/widget.mjs,
 * against the page's own answers.
 *
 * The snapshot (src/widget.js) holds 14 days, each as the app would show it on that day if it isn't
 * opened before then: what the day holds, the workout after it, the streak and the week's marks. A
 * workout that's missed moves on in the app, and a streak can end, so tomorrow's entry isn't today's
 * with the days counted down: the page works each one out. All that's left to do here is find
 * today's entry and put it in words: "Today", "Tomorrow", "Thu". The app's day starts at the hour set
 * in Settings (4 am unless changed), not at midnight, as GH.brain.dayOf has it.
 *
 * A day outside the 14 (the app not opened for two weeks, or the clock set back) has no entry: the
 * widgets then ask to be opened rather than show what may no longer be true. So do they before the
 * first snapshot: a widget placed right after the update that brought them, with the app not opened
 * since, has nothing to show yet, which isn't the same as no plan.
 */
final class WidgetLogic {
    private WidgetLogic() {
    }

    /** The days a snapshot holds at most. */
    static final int DAYS = 14;
    private static final long HOUR_MS = 60L * 60L * 1000L;
    private static final String[] WEEKDAYS = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"};
    private static final String[] MONTHS = {"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"};
    private static final String DOT = " \u00b7 ";

    // What a day holds.
    static final String WORKOUT = "workout";
    static final String DONE = "done";
    static final String LIGHT = "light";
    static final String REST = "rest";
    static final String NONE = "none";

    // What a widget is in a position to show.
    /** The plan: a workout to come. */
    static final int PLAN = 0;
    /** Today's workout is done. */
    static final int FINISHED = 1;
    /** Nothing ahead in the plan. */
    static final int EMPTY = 2;
    /** No plan yet. */
    static final int SETUP = 3;
    /** Workouts are switched off. */
    static final int OFF = 4;
    /** The snapshot has no entry for today. */
    static final int STALE = 5;
    /** No snapshot yet: the app hasn't been opened since the widget (or the version with widgets) came. */
    static final int UNOPENED = 6;

    // A day's mark in the week widget.
    static final char MARK_DONE = 'd';
    static final char MARK_PLAN = 'w';
    static final char MARK_REST = 'r';
    static final char MARK_MISSED = 'm';

    /** One day, as the app would show it that day. */
    static final class Day {
        String kind = REST;
        /** The day's workout (to do, or done), or what a light day holds ("Walk and mobility"). */
        String title = "";
        /** Its minutes, 0 when not known. */
        int minutes;
        /** It's under way. */
        boolean active;
        /** A light day's walk and mobility are both done. */
        boolean did;
        /** Days until the workout after this day, 0 when there's none in sight. */
        int nextIn;
        String nextTitle = "";
        int nextMinutes;
        int streak;
        /**
         * The week's seven days, Monday first: d a workout done, L a light day done, w a workout to
         * come, l a light day, r a rest day, m missed, f missed with the streak kept, - before the plan.
         */
        String week = "";
    }

    static final class Snapshot {
        /** "ok", "setup" (no plan yet) or "off" (workouts switched off). */
        String state = "setup";
        /** The day number of days[0]. */
        long from;
        /** The hour a day starts. */
        int roll = 4;
        /** "frosted", "clear" or "solid". */
        String look = "frosted";
        Day[] days = new Day[0];
    }

    // ---------------------------------------------------------------- days

    /**
     * The app's day at a moment: the local date {@code rollHour} hours earlier, as days since 1970
     * (GH.brain.dayOf, which takes the hours off the time and reads the date there).
     */
    static long dayNumber(long nowMs, ZoneId zone, int rollHour) {
        return Instant.ofEpochMilli(nowMs - rollHour * HOUR_MS).atZone(zone).toLocalDate().toEpochDay();
    }

    /** When that day ends and the next begins. */
    static long nextRollover(long nowMs, ZoneId zone, int rollHour) {
        LocalDate day = Instant.ofEpochMilli(nowMs - rollHour * HOUR_MS).atZone(zone).toLocalDate();
        return day.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli() + rollHour * HOUR_MS;
    }

    /** A day number's weekday, Monday 0 (GH.brain.weekday). */
    static int weekday(long day) {
        return (int) ((((day + 3) % 7) + 7) % 7);
    }

    /** A day {@code ahead} days after {@code today}, in a word: Today, Tomorrow, Thu, or Thu, Dec 24 a week or more out. */
    static String when(int ahead, long today) {
        if (ahead <= 0) {
            return "Today";
        }
        if (ahead == 1) {
            return "Tomorrow";
        }
        long day = today + ahead;
        String wd = WEEKDAYS[weekday(day)];
        if (ahead < 7) {
            return wd;
        }
        LocalDate date = LocalDate.ofEpochDay(day);
        return wd + ", " + MONTHS[date.getMonthValue() - 1] + " " + date.getDayOfMonth();
    }

    /** Today's entry in a snapshot, or null when it has none (or isn't a plan). */
    static Day today(Snapshot s, long today) {
        if (s == null || !"ok".equals(s.state) || s.days == null) {
            return null;
        }
        long i = today - s.from;
        return i >= 0 && i < s.days.length && i < DAYS ? s.days[(int) i] : null;
    }

    private static int stateOf(Snapshot s, Day d) {
        if (s == null) {
            return UNOPENED;
        }
        if ("setup".equals(s.state)) {
            return SETUP;
        }
        if ("off".equals(s.state)) {
            return OFF;
        }
        return d == null ? STALE : PLAN;
    }

    // ---------------------------------------------------------------- the Next workout widget

    /**
     * The Next workout widget's words: a small line over the workout's name, and with room a third.
     *   Today · 20 min / Arms and abs / Then Thu · Legs and back
     *   Tomorrow · 25 min / Legs and back
     *   Done today / Thu · Legs and back / 25 min
     *   Light day today / Walk and mobility / Then tomorrow · Legs and back
     * The day and the minutes are short and go first, so a long name is what's cut, at its end.
     */
    static final class Next {
        int state = PLAN;
        /** The small line on top: "Today · 20 min", "Tomorrow · 25 min", "Done today", "In progress · 20 min". */
        String label = "";
        /** The workout's name (with its day, after "Done today"), or what there is to say instead. */
        String title = "";
        /** A third line where there's room: what comes after today's, the next one's minutes, or the rest of what there is to say. */
        String detail = "";
        /** There's no workout to name: the title is all there is to say (the small widget gives it both lines). */
        boolean message;
        /** Today's workout, or a light day's walk and mobility, is still to do: the Start target shows. */
        boolean start;
        /** What Start starts is a light day's. */
        boolean light;
        /** It's under way: the target says Resume. */
        boolean resume;
        int streak;
        /** The whole of it for a screen reader. */
        String say = "";
    }

    static Next next(Snapshot s, long nowMs, ZoneId zone) {
        Next n = new Next();
        long today = dayNumber(nowMs, zone, s == null ? 4 : s.roll);
        Day d = today(s, today);
        n.state = stateOf(s, d);
        if (n.state == UNOPENED) {
            return words(n, "Gradient Health", "Open to see your plan", "Your next workout will show here");
        }
        if (n.state == SETUP) {
            return words(n, "Gradient Health", "Set up your plan", "Open the app to start");
        }
        if (n.state == OFF) {
            return words(n, "Gradient Health", "Workouts are off", "Turn them on in Settings");
        }
        if (n.state == STALE) {
            return words(n, "It's been a while", "Open to refresh", "Tap to see what's next");
        }
        n.streak = Math.max(0, d.streak);
        boolean more = d.nextIn > 0;
        String nextWhen = more ? when(d.nextIn, today) : "";
        String nextTitle = d.nextTitle.isEmpty() ? "Workout" : d.nextTitle;
        if (WORKOUT.equals(d.kind)) {
            n.start = true;
            n.resume = d.active;
            n.label = dot(d.active ? "In progress" : "Today", minutes(d.minutes));
            n.title = d.title.isEmpty() ? "Workout" : d.title;
            n.detail = more ? "Then " + (d.nextIn == 1 ? "tomorrow" : nextWhen) + DOT + nextTitle : "";
            n.say = (d.active ? "Workout in progress: " : "Next workout: Today, ") + join(n.title, minutes(d.minutes), "") + "." + streakSay(n.streak);
        } else if (LIGHT.equals(d.kind) && !d.did && !d.title.isEmpty()) {
            n.start = true;
            n.light = true;
            n.label = "Light day today";
            n.title = d.title;
            n.detail = more ? "Then " + (d.nextIn == 1 ? "tomorrow" : nextWhen) + DOT + nextTitle : "";
            n.say = "Light day today: " + n.title + "." + (more ? " Next workout: " + join(nextWhen, nextTitle, minutes(d.nextMinutes)) + "." : "") + streakSay(n.streak);
        } else if (DONE.equals(d.kind) || (LIGHT.equals(d.kind) && d.did)) {
            n.state = FINISHED;
            n.label = "Done today";
            n.title = more ? nextWhen + DOT + nextTitle : "Nothing else planned yet";
            n.detail = more ? minutes(d.nextMinutes) : "";
            n.say = "Done today. " + (more ? "Next: " + join(nextWhen, nextTitle, n.detail) : n.title) + "." + streakSay(n.streak);
        } else if (more) {
            n.label = dot(nextWhen, minutes(d.nextMinutes));
            n.title = nextTitle;
            n.say = "Next workout: " + join(nextWhen, nextTitle, minutes(d.nextMinutes)) + "." + streakSay(n.streak);
        } else {
            n.state = EMPTY;
            n.message = true;
            n.label = "Next workout";
            n.title = "Nothing planned yet";
            n.detail = "Open your plan to add a workout";
            n.say = n.title + ". " + n.detail + "." + streakSay(n.streak);
        }
        return n;
    }

    private static Next words(Next n, String label, String title, String detail) {
        n.message = true;
        n.label = label;
        n.title = title;
        n.detail = detail;
        n.say = title + ". " + detail + ".";
        return n;
    }

    private static String dot(String a, String b) {
        return b.isEmpty() ? a : a + DOT + b;
    }

    // ---------------------------------------------------------------- the Week widget

    /** The Week widget: seven marks, Monday first, today's place among them and the streak. */
    static final class Week {
        int state = PLAN;
        /** MARK_DONE, MARK_PLAN, MARK_REST or MARK_MISSED for each day. */
        char[] marks = {MARK_REST, MARK_REST, MARK_REST, MARK_REST, MARK_REST, MARK_REST, MARK_REST};
        /** Today's place, 0 (Monday) to 6. */
        int today;
        int streak;
        /** Workouts done this week, and the week's workouts in all. */
        int done;
        int planned;
        /** What there is to say when there are no marks to show. */
        String title = "";
        String say = "";
    }

    static Week week(Snapshot s, long nowMs, ZoneId zone) {
        Week w = new Week();
        long today = dayNumber(nowMs, zone, s == null ? 4 : s.roll);
        Day d = today(s, today);
        w.today = weekday(today);
        w.state = stateOf(s, d);
        if (w.state != PLAN) {
            w.title = w.state == UNOPENED ? "Open to see your week" : w.state == SETUP ? "Set up your plan" : w.state == OFF ? "Workouts are off" : "Open to refresh";
            w.say = w.title + ".";
            return w;
        }
        w.streak = Math.max(0, d.streak);
        for (int i = 0; i < 7; i++) {
            char c = i < d.week.length() ? d.week.charAt(i) : 'r';
            if (c == 'd' || c == 'w' || c == 'm' || c == 'f') {
                w.planned++;
            }
            if (c == 'd') {
                w.done++;
            }
            w.marks[i] = c == 'd' || c == 'L' ? MARK_DONE : c == 'w' ? MARK_PLAN : c == 'm' || c == 'f' ? MARK_MISSED : MARK_REST;
        }
        w.say = "This week: " + w.done + " of " + w.planned + (w.planned == 1 ? " workout" : " workouts") + " done." + streakSay(w.streak);
        return w;
    }

    // ---------------------------------------------------------------- words

    static String minutes(int min) {
        return min > 0 ? min + " min" : "";
    }

    /** "5 day streak", for a screen reader ("" for none). */
    static String streakSay(int streak) {
        return streak > 0 ? " " + streak + " day streak." : "";
    }

    private static String join(String a, String b, String c) {
        StringBuilder out = new StringBuilder();
        for (String s : new String[] {a, b, c}) {
            if (s != null && !s.isEmpty()) {
                out.append(out.length() > 0 ? ", " : "").append(s);
            }
        }
        return out.toString();
    }
}
