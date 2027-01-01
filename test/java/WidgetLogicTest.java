package com.shadowsdistant.gradienthealth;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;

/**
 * The widgets' logic on a plain JVM, driven by test/widget.mjs: it reads one question a line (tabs
 * between its parts) and answers each on a line of its own, so the test can hold the Android side's
 * answers against the page's. Not part of the app (scripts/build-apk.sh only takes android/src).
 *
 *   day   nowMs zone roll            -> dayNumber, nextRollover
 *   when  ahead today                -> "Today", "Tomorrow", "Thu", "Thu, Dec 24"
 *   snap  state from roll look n     then n lines: kind title min active nextIn nextTitle nextMin streak week did
 *   json  text                       the snapshot through WidgetData.clean and parse (needs org.json
 *                                    on the class path; answers the cleaned text, "null" or "unavailable")
 *   text  words                      -> WidgetData.text (or "unavailable")
 *   next  nowMs zone                 -> state label title detail start resume streak say message
 *   week  nowMs zone                 -> state marks today streak done planned title say
 */
public final class WidgetLogicTest {
    private WidgetLogicTest() {
    }

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        PrintStream out = new PrintStream(System.out, false, "UTF-8");
        WidgetLogic.Snapshot snap = null;
        for (String line = in.readLine(); line != null; line = in.readLine()) {
            String[] a = line.split("\t", -1);
            String cmd = a[0];
            if ("day".equals(cmd)) {
                ZoneId zone = ZoneId.of(a[2]);
                int roll = Integer.parseInt(a[3]);
                long now = Long.parseLong(a[1]);
                out.println(WidgetLogic.dayNumber(now, zone, roll) + "\t" + WidgetLogic.nextRollover(now, zone, roll));
            } else if ("when".equals(cmd)) {
                out.println(WidgetLogic.when(Integer.parseInt(a[1]), Long.parseLong(a[2])));
            } else if ("snap".equals(cmd)) {
                snap = "none".equals(a[1]) ? null : new WidgetLogic.Snapshot();
                int n = Integer.parseInt(a[5]);
                if (snap != null) {
                    snap.state = a[1];
                    snap.from = Long.parseLong(a[2]);
                    snap.roll = Integer.parseInt(a[3]);
                    snap.look = a[4];
                    snap.days = new WidgetLogic.Day[n];
                }
                for (int i = 0; i < n; i++) {
                    String[] d = in.readLine().split("\t", -1);
                    WidgetLogic.Day day = new WidgetLogic.Day();
                    day.kind = d[0];
                    day.title = d[1];
                    day.minutes = Integer.parseInt(d[2]);
                    day.active = "1".equals(d[3]);
                    day.did = d.length > 9 && "1".equals(d[9]);
                    day.nextIn = Integer.parseInt(d[4]);
                    day.nextTitle = d[5];
                    day.nextMinutes = Integer.parseInt(d[6]);
                    day.streak = Integer.parseInt(d[7]);
                    day.week = d[8];
                    snap.days[i] = day;
                }
                out.println("ok");
            } else if ("json".equals(cmd) || "text".equals(cmd)) {
                // WidgetData reads JSON with org.json, which a plain JVM only has with the framework jar.
                try {
                    Class<?> data = Class.forName("com.shadowsdistant.gradienthealth.WidgetData");
                    if ("text".equals(cmd)) {
                        out.println(data.getDeclaredMethod("text", String.class).invoke(null, a[1]));
                    } else {
                        Method clean = data.getDeclaredMethod("clean", String.class);
                        Method parse = data.getDeclaredMethod("parse", String.class);
                        String kept = (String) clean.invoke(null, a[1]);
                        snap = (WidgetLogic.Snapshot) parse.invoke(null, kept);
                        out.println(kept == null ? "null" : kept);
                    }
                } catch (ClassNotFoundException | NoClassDefFoundError e) {
                    out.println("unavailable");
                }
            } else if ("next".equals(cmd)) {
                WidgetLogic.Next n = WidgetLogic.next(snap, Long.parseLong(a[1]), ZoneId.of(a[2]));
                out.println(n.state + "\t" + n.label + "\t" + n.title + "\t" + n.detail + "\t" + (n.start ? 1 : 0) + "\t"
                        + (n.resume ? 1 : 0) + "\t" + n.streak + "\t" + n.say + "\t" + (n.message ? 1 : 0));
            } else if ("week".equals(cmd)) {
                WidgetLogic.Week w = WidgetLogic.week(snap, Long.parseLong(a[1]), ZoneId.of(a[2]));
                out.println(w.state + "\t" + new String(w.marks) + "\t" + w.today + "\t" + w.streak + "\t" + w.done + "\t" + w.planned + "\t"
                        + w.title + "\t" + w.say);
            } else {
                out.println("?");
            }
        }
        out.flush();
    }
}
