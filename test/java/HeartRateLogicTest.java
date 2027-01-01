package com.shadowsdistant.gradienthealth;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

/**
 * The heart rate logic on a plain JVM, driven by test/hr.mjs: it reads one question a line (tabs
 * between its parts) and answers each on a line of its own. Not part of the app
 * (scripts/build-apk.sh only takes android/src).
 *
 *   parse   hex                      -> "bpm contact", or "null"
 *   battery hex                      -> the level, or -1
 *   name    text (with \\uXXXX)      -> the name as it's shown, escaped the same way
 *   address text                     -> true or false
 *   keep    n startMs stepMs         fills the readings with n of them (60, 61, ... wrapping at 180)
 *   since   ms                       -> how many come back, the first and the last
 *   link                             a new connection
 *   use     id name now | want on now | ready on now | connected now | services has now |
 *   subscribed ok now | heard now | lost now | found id name now | tick now
 *                                    -> state | what to do | tries | due in ms (or -) | id | unfit
 */
public final class HeartRateLogicTest {
    private HeartRateLogicTest() {
    }

    private static byte[] bytes(String hex) {
        byte[] b = new byte[hex.length() / 2];
        for (int i = 0; i < b.length; i++) {
            b[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
        }
        return b;
    }

    private static String unescape(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            if (s.startsWith("\\u", i)) {
                b.append((char) Integer.parseInt(s.substring(i + 2, i + 6), 16));
                i += 5;
            } else {
                b.append(s.charAt(i));
            }
        }
        return b.toString();
    }

    private static String escape(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            b.append(c >= 0x20 && c < 0x7f ? String.valueOf(c) : String.format("\\u%04x", (int) c));
        }
        return b.toString();
    }

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        PrintStream out = new PrintStream(System.out, false, "UTF-8");
        HeartRateLogic.Readings kept = new HeartRateLogic.Readings();
        HeartRateLogic.Link link = new HeartRateLogic.Link();
        for (String line = in.readLine(); line != null; line = in.readLine()) {
            String[] a = line.split("\t", -1);
            String cmd = a[0];
            if ("parse".equals(cmd)) {
                HeartRateLogic.Reading r = HeartRateLogic.parse("-".equals(a[1]) ? null : bytes(a[1]));
                out.println(r == null ? "null" : r.bpm + " " + r.contact);
            } else if ("battery".equals(cmd)) {
                out.println(HeartRateLogic.battery(bytes(a[1])));
            } else if ("name".equals(cmd)) {
                out.println(escape(HeartRateLogic.name("-".equals(a[1]) ? null : unescape(a[1]))));
            } else if ("address".equals(cmd)) {
                out.println(HeartRateLogic.isAddress(a[1]));
            } else if ("keep".equals(cmd)) {
                kept.clear();
                int n = Integer.parseInt(a[1]);
                long t = Long.parseLong(a[2]);
                long step = Long.parseLong(a[3]);
                for (int i = 0; i < n; i++) {
                    kept.add(t + i * step, new HeartRateLogic.Reading(60 + i % 120, HeartRateLogic.CONTACT_OK));
                }
                out.println("ok");
            } else if ("since".equals(cmd)) {
                out.println(kept.json(Long.parseLong(a[1])));
            } else {
                long now = a.length > 1 ? Long.parseLong(a[a.length - 1]) : 0L;
                List<String> todo = null;
                if ("link".equals(cmd)) {
                    link = new HeartRateLogic.Link();
                } else if ("use".equals(cmd)) {
                    todo = link.use("-".equals(a[1]) ? null : a[1], "-".equals(a[2]) ? null : a[2], now);
                } else if ("want".equals(cmd)) {
                    todo = link.want("1".equals(a[1]), now);
                } else if ("ready".equals(cmd)) {
                    todo = link.ready("1".equals(a[1]), now);
                } else if ("connected".equals(cmd)) {
                    todo = link.connected(now);
                } else if ("services".equals(cmd)) {
                    todo = link.services("1".equals(a[1]), now);
                } else if ("subscribed".equals(cmd)) {
                    todo = link.subscribed("1".equals(a[1]), now);
                } else if ("heard".equals(cmd)) {
                    link.heard(now);
                } else if ("lost".equals(cmd)) {
                    todo = link.lost(now);
                } else if ("found".equals(cmd)) {
                    todo = link.found(a[1], a[2], now);
                } else if ("tick".equals(cmd)) {
                    todo = link.tick(now);
                } else {
                    throw new IllegalArgumentException(cmd);
                }
                out.println(link.state() + "|" + (todo == null ? "" : String.join(",", todo)) + "|" + link.tries() + "|"
                        + (link.due() > 0 ? String.valueOf(link.due() - now) : "-") + "|" + link.id() + "|" + link.unfit());
            }
        }
        out.flush();
    }
}
