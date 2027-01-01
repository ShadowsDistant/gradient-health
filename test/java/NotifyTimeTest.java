package com.shadowsdistant.gradienthealth;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.time.ZoneId;

/**
 * Reminders' times on a plain JVM, driven by test/notify.mjs: a question a line, an answer a line.
 *   same  at from to   -> the moment that reads the same on the clock in "to"
 *   later now zone     -> when In an hour is, 0 when it isn't offered
 */
public final class NotifyTimeTest {
    private NotifyTimeTest() {
    }

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String line = in.readLine(); line != null; line = in.readLine()) {
            String[] a = line.split("\t");
            if ("same".equals(a[0])) {
                System.out.println(NotifyTime.sameClock(Long.parseLong(a[1]), ZoneId.of(a[2]), ZoneId.of(a[3])));
            } else {
                System.out.println(NotifyTime.later(Long.parseLong(a[1]), ZoneId.of(a[2])));
            }
        }
    }
}
