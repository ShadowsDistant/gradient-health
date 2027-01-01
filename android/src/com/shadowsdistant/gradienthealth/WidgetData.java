package com.shadowsdistant.gradienthealth;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The widgets' snapshot as the page hands it over (src/widget.js, AndroidBridge.widgetSnapshot):
 * checked before it's kept, and read back into {@link WidgetLogic}'s terms. Only JSON here, nothing
 * else of Android, so test/widget.mjs can run it on a JVM too, where the framework jar is at hand.
 *
 * {"v": 1, "at": ms, "key": "...", "state": "ok" | "setup" | "off", "from": day number, "roll": 0-23,
 * "units": "lb" | "kg", "look": "frosted" | "clear" | "solid", "days": [{"kind": "workout" | "done" |
 * "light" | "rest" | "none", "title"?, "min"?, "active"?, "next"?: {"in", "title", "min"}, "streak",
 * "week": 7 marks}]} with at most 14 days.
 */
final class WidgetData {
    private WidgetData() {
    }

    /** What the page may send. */
    static final int MAX_JSON = 16 * 1024;
    static final int MAX_TITLE = 60;
    private static final int MAX_MINUTES = 600;
    private static final int MAX_STREAK = 100000;
    private static final long MAX_DAY = 200000L; // day numbers: about the year 2500
    private static final String[] STATES = {"ok", "setup", "off"};
    static final String[] LOOKS = {"frosted", "clear", "solid"};
    private static final String[] KINDS = {WidgetLogic.WORKOUT, WidgetLogic.DONE, WidgetLogic.LIGHT, WidgetLogic.REST, WidgetLogic.NONE};
    private static final String MARKS = "dLwlrmf-";

    /**
     * The snapshot with only what's known kept, each part within its bounds, as JSON to store; null
     * when it isn't one (not JSON, too long, another version, a state or a look nobody knows, more
     * than 14 days). A day that isn't right is no reason to drop the others: it's kept as a rest day
     * with nothing after it, which the widgets can still draw.
     */
    static String clean(String json) {
        try {
            if (json == null || json.length() > MAX_JSON) {
                return null;
            }
            JSONObject in = new JSONObject(json);
            String state = in.optString("state", "");
            String look = in.optString("look", "frosted");
            JSONArray days = in.optJSONArray("days");
            long from = in.optLong("from", -1L);
            if (in.optInt("v", 0) != 1 || !has(STATES, state) || !has(LOOKS, look) || from < 0 || from > MAX_DAY
                    || (days != null && days.length() > WidgetLogic.DAYS)) {
                return null;
            }
            JSONObject out = new JSONObject();
            out.put("v", 1);
            out.put("at", Math.max(0L, in.optLong("at", 0L)));
            out.put("key", key(in.optString("key", "")));
            out.put("state", state);
            out.put("from", from);
            out.put("roll", clamp(in.optInt("roll", 4), 0, 23));
            out.put("units", "kg".equals(in.optString("units", "")) ? "kg" : "lb");
            out.put("look", look);
            JSONArray list = new JSONArray();
            for (int i = 0; "ok".equals(state) && days != null && i < days.length(); i++) {
                list.put(day(days.optJSONObject(i)));
            }
            out.put("days", list);
            return out.toString();
        } catch (Throwable t) {
            return null;
        }
    }

    private static JSONObject day(JSONObject o) throws Exception {
        JSONObject x = new JSONObject();
        if (o == null) {
            o = new JSONObject();
        }
        String kind = o.optString("kind", "");
        x.put("kind", has(KINDS, kind) ? kind : WidgetLogic.REST);
        x.put("title", text(o.optString("title", "")));
        x.put("min", clamp(o.optInt("min", 0), 0, MAX_MINUTES));
        x.put("active", o.optBoolean("active", false) && WidgetLogic.WORKOUT.equals(kind));
        x.put("did", o.optBoolean("did", false) && WidgetLogic.LIGHT.equals(kind));
        x.put("streak", clamp(o.optInt("streak", 0), 0, MAX_STREAK));
        String week = o.optString("week", "");
        boolean marks = week.length() == 7;
        for (int i = 0; marks && i < 7; i++) {
            marks = MARKS.indexOf(week.charAt(i)) >= 0;
        }
        x.put("week", marks ? week : "rrrrrrr");
        JSONObject next = o.optJSONObject("next");
        int in = next == null ? 0 : next.optInt("in", 0);
        if (in >= 1 && in <= 60) {
            x.put("next", new JSONObject().put("in", in).put("title", text(next.optString("title", "")))
                    .put("min", clamp(next.optInt("min", 0), 0, MAX_MINUTES)));
        }
        return x;
    }

    /** A kept snapshot (what {@link #clean} gave), for WidgetLogic; null when there's none to read. */
    static WidgetLogic.Snapshot parse(String json) {
        try {
            if (json == null || json.isEmpty()) {
                return null;
            }
            JSONObject o = new JSONObject(json);
            WidgetLogic.Snapshot s = new WidgetLogic.Snapshot();
            String state = o.optString("state", "");
            String look = o.optString("look", "");
            if (o.optInt("v", 0) != 1 || !has(STATES, state)) {
                return null;
            }
            s.state = state;
            s.look = has(LOOKS, look) ? look : "frosted";
            s.from = o.optLong("from", 0L);
            s.roll = clamp(o.optInt("roll", 4), 0, 23);
            JSONArray days = o.optJSONArray("days");
            int n = days == null ? 0 : Math.min(days.length(), WidgetLogic.DAYS);
            s.days = new WidgetLogic.Day[n];
            for (int i = 0; i < n; i++) {
                JSONObject x = days.optJSONObject(i);
                WidgetLogic.Day d = new WidgetLogic.Day();
                if (x != null) {
                    String kind = x.optString("kind", "");
                    d.kind = has(KINDS, kind) ? kind : WidgetLogic.REST;
                    d.title = text(x.optString("title", ""));
                    d.minutes = clamp(x.optInt("min", 0), 0, MAX_MINUTES);
                    d.active = x.optBoolean("active", false);
                    d.did = x.optBoolean("did", false);
                    d.streak = clamp(x.optInt("streak", 0), 0, MAX_STREAK);
                    d.week = x.optString("week", "");
                    JSONObject next = x.optJSONObject("next");
                    if (next != null) {
                        d.nextIn = clamp(next.optInt("in", 0), 0, 60);
                        d.nextTitle = text(next.optString("title", ""));
                        d.nextMinutes = clamp(next.optInt("min", 0), 0, MAX_MINUTES);
                    }
                }
                s.days[i] = d;
            }
            return s;
        } catch (Throwable t) {
            return null;
        }
    }

    /** The key the page gave its snapshot (what it was made from, in short), "" if it isn't a plain one. */
    static String key(String key) {
        if (key == null || key.isEmpty() || key.length() > 40) {
            return "";
        }
        for (int i = 0; i < key.length(); i++) {
            char c = key.charAt(i);
            if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == '_')) {
                return "";
            }
        }
        return key;
    }

    /** One line of plain words, 60 characters at most: no control or direction characters. */
    static String text(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder out = new StringBuilder();
        boolean space = false;
        for (int i = 0; i < s.length() && out.length() < MAX_TITLE; i++) {
            char c = s.charAt(i);
            boolean plain = c > 0x1f && !(c >= 0x7f && c <= 0x9f) && !(c >= 0x200b && c <= 0x200f) && !(c >= 0x202a && c <= 0x202e)
                    && !(c >= 0x2066 && c <= 0x2069) && c != 0x2028 && c != 0x2029 && c != 0xfeff;
            if (!plain || c == ' ') {
                space = out.length() > 0;
                continue;
            }
            if (space) {
                out.append(' ');
                space = false;
                if (out.length() >= MAX_TITLE) {
                    break;
                }
            }
            out.append(c);
        }
        // (Never half of a pair: a title cut at the limit ends on a whole character.)
        if (out.length() > 0 && Character.isHighSurrogate(out.charAt(out.length() - 1))) {
            out.setLength(out.length() - 1);
        }
        return out.toString();
    }

    private static int clamp(int x, int lo, int hi) {
        return Math.max(lo, Math.min(hi, x));
    }

    private static boolean has(String[] list, String s) {
        for (String x : list) {
            if (x.equals(s)) {
                return true;
            }
        }
        return false;
    }
}
