package com.shadowsdistant.gradienthealth;

import java.util.ArrayList;
import java.util.List;

/**
 * What the heart rate connection does, with nothing of Android in it, so a plain JVM can run it
 * (test/java/HeartRateLogicTest.java, driven by test/hr.mjs): a measurement read out of the bytes a
 * device sends, its name made safe to show, the readings kept while the page sleeps, and the
 * connection itself ({@link Link}: when to connect, look, wait and try again). {@link HeartRate} does
 * the Bluetooth.
 *
 * Everything a device sends is untrusted: a reading that isn't the standard's shape is dropped, and a
 * name is plain text of at most {@link #MAX_NAME} characters.
 */
final class HeartRateLogic {
    private HeartRateLogic() {
    }

    // ---------------------------------------------------------------- what a device sends

    static final int MIN_BPM = 30;
    static final int MAX_BPM = 240;
    static final int MAX_NAME = 32;
    static final String UNNAMED = "Heart rate sensor";
    /** The sensor says nothing about skin contact, has none, or has it. */
    static final int CONTACT_UNKNOWN = -1;
    static final int CONTACT_LOST = 0;
    static final int CONTACT_OK = 1;

    /** One Heart Rate Measurement (characteristic 0x2A37). bpm is 0 when the sensor has no reading. */
    static final class Reading {
        final int bpm;
        final int contact;

        Reading(int bpm, int contact) {
            this.bpm = bpm;
            this.contact = contact;
        }
    }

    /**
     * Reads a measurement: a flags byte, then the heart rate in one byte or, with bit 0 set, two
     * (little-endian). Bit 2 says the sensor can tell whether it touches skin, bit 1 whether it does.
     * What may follow (energy, the time between beats) isn't used. Null when the bytes are cut short.
     * A rate no heart has (a strap with nobody in it sends 0) is a reading of 0.
     */
    static Reading parse(byte[] v) {
        if (v == null || v.length < 2) {
            return null;
        }
        int flags = v[0] & 0xff;
        boolean wide = (flags & 0x01) != 0;
        if (wide && v.length < 3) {
            return null;
        }
        int bpm = wide ? (v[1] & 0xff) | ((v[2] & 0xff) << 8) : v[1] & 0xff;
        int contact = (flags & 0x04) == 0 ? CONTACT_UNKNOWN : (flags & 0x02) != 0 ? CONTACT_OK : CONTACT_LOST;
        return new Reading(bpm < MIN_BPM || bpm > MAX_BPM ? 0 : bpm, contact);
    }

    /** A battery level (0x2A19): 0 to 100, or -1. */
    static int battery(byte[] v) {
        if (v == null || v.length < 1) {
            return -1;
        }
        int b = v[0] & 0xff;
        return b <= 100 ? b : -1;
    }

    /**
     * A device's name as it may be shown: one line of plain text, with no control, direction or other
     * invisible characters, at most {@link #MAX_NAME} long. {@link #UNNAMED} when nothing's left.
     */
    static String name(String s) {
        StringBuilder b = new StringBuilder();
        boolean gap = false;
        for (int i = 0; s != null && i < s.length() && b.length() < MAX_NAME; ) {
            int c = s.codePointAt(i);
            i += Character.charCount(c);
            int type = Character.getType(c);
            if (Character.isWhitespace(c) || Character.isSpaceChar(c)) {
                gap = b.length() > 0;
                continue;
            }
            if (type == Character.CONTROL || type == Character.FORMAT || type == Character.SURROGATE
                    || type == Character.PRIVATE_USE || type == Character.UNASSIGNED) {
                continue;
            }
            if (b.length() + (gap ? 1 : 0) + Character.charCount(c) > MAX_NAME) {
                break;
            }
            if (gap) {
                b.append(' ');
                gap = false;
            }
            b.appendCodePoint(c);
        }
        return b.length() == 0 ? UNNAMED : b.toString();
    }

    /** A Bluetooth address as Android writes one. */
    static boolean isAddress(String s) {
        return s != null && s.matches("[0-9A-F]{2}(:[0-9A-F]{2}){5}");
    }

    // ---------------------------------------------------------------- the readings kept for the page

    /** The newest readings, oldest dropped first: about six hours at one a second. */
    static final class Readings {
        static final int KEEP = 21600;
        /** At most this many in one answer: the page asks again from the last one it got. */
        static final int PAGE = 4000;
        private final long[] at = new long[KEEP];
        private final short[] bpm = new short[KEEP];
        private final byte[] contact = new byte[KEEP];
        private int head; // where the next one goes
        private int count;

        /** A reading at a time not after the last one's is kept a millisecond after it, so each has its own. */
        void add(long t, Reading r) {
            if (count > 0) {
                t = Math.max(t, at[(head - 1 + KEEP) % KEEP] + 1);
            }
            at[head] = t;
            bpm[head] = (short) r.bpm;
            contact[head] = (byte) r.contact;
            head = (head + 1) % KEEP;
            count = Math.min(KEEP, count + 1);
        }

        void clear() {
            head = 0;
            count = 0;
        }

        /** "[[t, bpm, contact], ...]" of the readings after {@code since}, oldest first. */
        String json(long since) {
            int lo = 0;
            int hi = count;
            int first = (head - count + KEEP) % KEEP;
            while (lo < hi) {
                int mid = (lo + hi) >>> 1;
                if (at[(first + mid) % KEEP] > since) {
                    hi = mid;
                } else {
                    lo = mid + 1;
                }
            }
            StringBuilder b = new StringBuilder("[");
            for (int i = lo; i < count && i < lo + PAGE; i++) {
                int k = (first + i) % KEEP;
                if (i > lo) {
                    b.append(',');
                }
                b.append('[').append(at[k]).append(',').append(bpm[k]).append(',').append(contact[k]).append(']');
            }
            return b.append(']').toString();
        }
    }

    // ---------------------------------------------------------------- the connection

    /**
     * The connection to one device, as a state machine: what happened goes in with its time, and what
     * to do comes out (the constants below). Nothing here waits or calls Bluetooth: {@link HeartRate}
     * asks again at {@link #due}.
     *
     * A connection that can't be made or drops is tried again for as long as it's wanted, further
     * apart each time (1 s, then 2, 4, 8, 15, 30, and every minute). Every other try looks for the
     * device first, since Android can't always reach one it hasn't just heard. The one at the same
     * address is it. A watch can change its address every so often: where the one remembered is of that
     * kind, the only one around with the same name will do once the look is over (never when there are
     * two: in a gym that's somebody else's watch). Past the first two tries a connection is left open
     * to Android (it comes when the device is next in reach), which works with the phone asleep.
     */
    static final class Link {
        // What to do.
        static final String CONNECT = "connect"; // to id(), at once
        static final String AWAIT = "await"; // to id(), when it's next in reach
        static final String DISCOVER = "discover";
        static final String SUBSCRIBE = "subscribe";
        static final String LISTENING = "listening"; // connected for real: remember it, read its battery
        static final String CLOSE = "close";
        static final String LOOK = "look"; // scan for it
        static final String STOP_LOOKING = "stop-looking";

        // What the page is told.
        static final String OFF = "off"; // not wanted now
        static final String BLOCKED = "blocked"; // Bluetooth off, or not allowed
        static final String CONNECTING = "connecting";
        static final String LOOKING = "looking";
        static final String LIVE = "live";
        static final String WAITING = "waiting"; // for the next try

        static final long CONNECT_MS = 15000;
        static final long AWAIT_MS = 60000;
        static final long LOOK_MS = 8000;
        static final long SERVICES_MS = 15000;
        static final long PAIR_MS = 40000; // a device that asks to be paired waits on the person
        static final long SILENT_MS = 45000; // connected, and not a word
        private static final long[] WAITS = {1000, 2000, 4000, 8000, 15000, 30000, 60000};

        private String id;
        private String name;
        private boolean wanted;
        private boolean ready; // allowed, and Bluetooth is on
        private String state = OFF;
        private boolean open; // a connection is asked for or up
        private int tries; // that failed, since it last gave a reading
        private boolean heard; // this connection has given one
        private boolean unfit; // the last one connected has no heart rate to give
        private long due; // when to look at the clock again (0: never)
        private String alike; // while looking: another address with the same name
        private boolean several; // and more than one of them

        String id() {
            return id;
        }

        String name() {
            return name;
        }

        String state() {
            return state;
        }

        /** How many tries in a row have failed. */
        int tries() {
            return tries;
        }

        boolean unfit() {
            return unfit;
        }

        boolean wanted() {
            return wanted;
        }

        long due() {
            return due;
        }

        /** The device to keep a connection to (null: none), whatever was going on with another. */
        List<String> use(String newId, String newName, long now) {
            List<String> out = new ArrayList<String>();
            drop(out);
            id = newId;
            name = newName;
            tries = 0;
            unfit = false;
            next(out, now);
            return out;
        }

        /** Whether a connection is wanted now (a workout or an activity is open). */
        List<String> want(boolean on, long now) {
            List<String> out = new ArrayList<String>();
            if (on == wanted) {
                return out;
            }
            wanted = on;
            tries = 0;
            if (on) {
                next(out, now);
            } else {
                drop(out);
                settle();
            }
            return out;
        }

        /** Whether Bluetooth can be used: it's on, and the app is allowed to. */
        List<String> ready(boolean on, long now) {
            List<String> out = new ArrayList<String>();
            if (on == ready) {
                return out;
            }
            ready = on;
            tries = 0;
            if (on) {
                next(out, now);
            } else {
                drop(out);
                settle();
            }
            return out;
        }

        List<String> connected(long now) {
            List<String> out = new ArrayList<String>();
            if (!open || LIVE.equals(state)) {
                return out;
            }
            state = CONNECTING;
            due = now + SERVICES_MS;
            out.add(DISCOVER);
            return out;
        }

        List<String> services(boolean heartRate, long now) {
            List<String> out = new ArrayList<String>();
            if (!open || LIVE.equals(state)) {
                return out;
            }
            if (!heartRate) {
                unfit = true;
                fail(out, now);
                return out;
            }
            due = now + PAIR_MS;
            out.add(SUBSCRIBE);
            return out;
        }

        List<String> subscribed(boolean ok, long now) {
            List<String> out = new ArrayList<String>();
            if (!open || LIVE.equals(state)) {
                return out;
            }
            if (!ok) {
                fail(out, now);
                return out;
            }
            state = LIVE;
            unfit = false;
            due = now + SILENT_MS;
            out.add(LISTENING);
            return out;
        }

        /** A reading came: the connection is good (so the next drop is tried again at once). */
        void heard(long now) {
            if (LIVE.equals(state)) {
                heard = true;
                tries = 0;
                due = now + SILENT_MS;
            }
        }

        /** The connection dropped, or couldn't be made. */
        List<String> lost(long now) {
            List<String> out = new ArrayList<String>();
            if (open) {
                fail(out, now);
            }
            return out;
        }

        /** Something that says it measures heart rate is near: is it ours? */
        List<String> found(String foundId, String foundName, long now) {
            List<String> out = new ArrayList<String>();
            if (!LOOKING.equals(state) || foundId == null) {
                return out;
            }
            if (foundId.equals(id)) {
                out.add(STOP_LOOKING);
                connect(out, now, CONNECT);
            } else if (changes(id) && name != null && !UNNAMED.equals(name) && name.equals(foundName)) {
                several |= alike != null && !alike.equals(foundId);
                alike = foundId;
            }
            return out;
        }

        /** An address of the kind a device makes up and changes (its first two bits are 01). */
        private static boolean changes(String address) {
            return address != null && "4567".indexOf(address.charAt(0)) >= 0;
        }

        /** The clock got to {@link #due}. */
        List<String> tick(long now) {
            List<String> out = new ArrayList<String>();
            if (due == 0 || now < due) {
                return out;
            }
            if (WAITING.equals(state)) {
                next(out, now);
            } else if (LOOKING.equals(state)) {
                out.add(STOP_LOOKING);
                if (alike != null && !several) {
                    id = alike;
                    connect(out, now, CONNECT);
                } else {
                    tries++;
                    rest(now);
                }
            } else if (open) {
                fail(out, now);
            } else {
                due = 0;
            }
            return out;
        }

        // The next try, if there's anything to try: it connects, looks, then awaits and looks in turn.
        private void next(List<String> out, long now) {
            if (!wanted || !ready || id == null) {
                settle();
                return;
            }
            if (tries % 2 == 1) {
                state = LOOKING;
                alike = null;
                several = false;
                due = now + LOOK_MS;
                out.add(LOOK);
            } else {
                connect(out, now, tries < 2 ? CONNECT : AWAIT);
            }
        }

        private void connect(List<String> out, long now, String how) {
            state = CONNECTING;
            open = true;
            heard = false;
            due = now + (AWAIT.equals(how) ? AWAIT_MS : CONNECT_MS);
            out.add(how);
        }

        private void fail(List<String> out, long now) {
            drop(out);
            // (One that worked and then dropped is tried again at once; one that connects and drops
            // without a reading counts as a failure, so it can't go round and round.)
            tries = heard ? 0 : tries + 1;
            rest(now);
        }

        private void rest(long now) {
            state = WAITING;
            due = now + WAITS[Math.min(tries, WAITS.length - 1)];
        }

        private void drop(List<String> out) {
            if (LOOKING.equals(state)) {
                out.add(STOP_LOOKING);
            }
            if (open) {
                out.add(CLOSE);
            }
            open = false;
            due = 0;
        }

        private void settle() {
            state = wanted && !ready && id != null ? BLOCKED : OFF;
            due = 0;
        }
    }
}
