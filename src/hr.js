/* Live heart rate (GH.hr, in the lazy `hr` part with src/ui/hr.js): what the app makes of the readings
 * a watch or chest strap sends over Bluetooth (the Android shell's HeartRate.java), with no page and no
 * phone in it, so test/hr.mjs plays whole sessions through it.
 *
 * - What Android hands over is read defensively (state, readings): the device's name and its numbers
 *   come from a stranger's radio.
 * - monitor() turns readings into the number on screen: readings no heart has, or that jump further
 *   than one can, are dropped; the rest are steadied over a few seconds; and after 10 seconds without
 *   one there's no number ("No signal"), never an old one.
 * - recorder() keeps a session's line in a few hundred points, and stats() sums it up when it's over
 *   (GH.activity.hrStats: average, highest, time in each zone).
 * - zonesOk, aimOf and hint are what a number may be held against. Effort ("could you still talk?")
 *   stays the guide: a hint only says a session's own target is well passed. Someone whose condition
 *   or its medicine changes their heart rate gets the number alone (GH.access.hrZones).
 * - due() and fill() add a finished workout's heart rate from Health Connect, for a watch that
 *   recorded it on its own.
 *
 * It all stays on the phone; nothing here is ever part of what Claude is sent.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const A = () => GH.activity;
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const obj = (v) => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } } return v && typeof v === 'object' ? v : null; };
  const MIN = 30, MAX = 230;

  /* ---------------------------------------------------------------- what Android hands over */
  // A device's name as it may be shown: one line of plain text, 32 characters at most. (Android has
  // made it so already; the page doesn't take its word for it, and still escapes it.)
  const cleanName = (s) => (typeof s === 'string' ? s.replace(/[\p{C}\u2028\u2029]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 32).trim() : '');
  const STATUS = ['off', 'blocked', 'connecting', 'looking', 'live', 'waiting'];
  const ALLOWED = ['granted', 'ask', 'denied'];
  function state(raw) {
    const o = obj(raw) || {};
    const one = (list, v, other) => (list.includes(v) ? v : other);
    const battery = isNum(o.battery) && o.battery >= 0 && o.battery <= 100 ? Math.round(o.battery) : null;
    const found = (Array.isArray(o.found) ? o.found : []).slice(0, 12).filter((f) => f && Number.isInteger(f.n)).map((f) => ({ n: f.n, name: cleanName(f.name) || 'Heart rate sensor', near: isNum(f.rssi) ? f.rssi > -70 : false }));
    return {
      supported: o.supported === true, allowed: one(ALLOWED, o.allowed, 'ask'), bluetooth: o.bluetooth === true, location: o.location !== false,
      device: o.device == null ? null : cleanName(o.device) || 'Heart rate sensor', status: one(STATUS, o.status, 'off'),
      tries: isNum(o.tries) && o.tries > 0 ? Math.round(o.tries) : 0, unfit: o.unfit === true, battery, picking: o.picking === true, found,
    };
  }
  // Readings, oldest first: [[t, bpm, contact], ...]. bpm 0: the sensor has none. contact: 1 it
  // touches skin, 0 it doesn't, -1 it can't tell. Anything else isn't a reading.
  function readings(raw) {
    const o = obj(raw);
    if (!Array.isArray(o)) return [];
    return o.filter((r) => Array.isArray(r) && isNum(r[0]) && r[0] > 0 && isNum(r[1]) && r[1] >= 0 && r[1] <= 300)
      .map((r) => [r[0], Math.round(r[1]), r[2] === 0 || r[2] === 1 ? r[2] : -1]).sort((a, b) => a[0] - b[0]);
  }

  /* ---------------------------------------------------------------- the number on screen */
  const STEADY = 4000; // the number is the mean of this many ms of readings
  const STALE = 10000; // after this long without one there's no number
  // A heart climbs by a few beats a second at most. A reading further off than that (a strap slipping,
  // a watch that took up the rhythm of your arms) waits until three in a row agree with each other.
  function monitor() {
    let good = []; // the last half minute taken: [t, bpm]
    let odd = []; // the ones that jumped, in a row
    let lastT = 0, off = false; // off: the newest reading says nothing's there to measure
    const mean = (l) => l.reduce((a, x) => a + x[1], 0) / l.length;
    return {
      // Takes a reading; returns it as [t, bpm] when it counts, else null.
      add(r) {
        const [t, bpm, contact] = r;
        if (!(t > lastT)) return null;
        lastT = t;
        if (contact === 0 || bpm < MIN || bpm > MAX) { off = true; return null; }
        off = false;
        const p = good[good.length - 1];
        if (p && t - p[0] < STALE && Math.abs(bpm - p[1]) > 12 + 5 * ((t - p[0]) / 1000)) {
          if (odd.length && Math.abs(bpm - odd[odd.length - 1][1]) > 12) odd = [];
          odd.push([t, bpm]);
          if (odd.length < 3) return null;
          good = odd;
          odd = [];
          return [t, bpm];
        }
        odd = [];
        good.push([t, bpm]);
        while (good[0][0] < t - 30000) good.shift();
        return [t, bpm];
      },
      // What to show at a time: { bpm: the number, or null }, and why there's none: 'none' (never a
      // reading), 'contact' (it isn't on your skin), 'lost'.
      at(now) {
        const p = good[good.length - 1];
        if (!p) return { bpm: null, why: off ? 'contact' : 'none' };
        if (off && now - p[0] > 3000) return { bpm: null, why: 'contact' };
        if (now - p[0] > STALE || p[0] - now > STALE) return { bpm: null, why: 'lost' };
        return { bpm: Math.round(mean(good.filter((x) => x[0] > p[0] - STEADY))), why: null };
      },
      get last() { return lastT; },
      reset() { good = []; odd = []; lastT = 0; off = false; },
    };
  }

  /* ---------------------------------------------------------------- a session's line */
  // Kept as means of a few seconds each, [[seconds from the start, bpm], ...]: 5 s to begin with, and
  // twice as wide whenever there are more than 720 (an hour), so a day-long hike is as small as a
  // workout. seed: what was kept before the app was closed.
  const MOST = 720;
  function recorder(start, seed) {
    let w = 5, b = []; // [index, sum, count]
    for (const p of line(seed)) put(p[0], p[1], 1);
    function put(sec, bpm, n) {
      const i = Math.floor(sec / w), at = b[b.length - 1];
      if (at && at[0] === i) { at[1] += bpm * n; at[2] += n; } else if (!at || i > at[0]) b.push([i, bpm * n, n]);
      if (b.length <= MOST) return;
      w *= 2;
      const old = b;
      b = [];
      for (const x of old) { const k = x[0] >> 1, l = b[b.length - 1]; if (l && l[0] === k) { l[1] += x[1]; l[2] += x[2]; } else b.push([k, x[1], x[2]]); }
    }
    return {
      start,
      add(t, bpm) { if (t >= start) put((t - start) / 1000, bpm, 1); },
      list: () => b.map((x) => [x[0] * w, Math.round(x[1] / x[2])]),
      // (When the next reading it needs was taken: everything up to there is in.)
      get until() { const l = b[b.length - 1]; return l ? start + (l[0] + 1) * w * 1000 - 1 : start - 1; },
      get width() { return w; },
    };
  }
  const line = (l) => (Array.isArray(l) ? l.filter((p) => Array.isArray(p) && isNum(p[0]) && p[0] >= 0 && isNum(p[1]) && p[1] >= MIN && p[1] <= MAX) : []);
  // A session's heart rate, summed up, or null with under a minute of it. o: { start, end, pauses }.
  // A stretch without a signal counts for nothing (each point for at most three of its widths).
  function stats(S, rec, o) {
    const list = rec.list();
    if (list.length * rec.width < 60) return null;
    const hr = A().hrStats(list.map(([s, b]) => [rec.start + s * 1000, b]), { start: o.start, end: o.end, pauses: o.pauses, age: S.profile.age, points: 120, hold: rec.width * 3000 });
    return hr ? Object.assign(hr, { live: true }) : null;
  }
  // Heart rate saved with a workout or an activity, if it's whole (a backup can hold anything).
  function saved(h) {
    if (!h || typeof h !== 'object' || ![h.avg, h.max, h.hrMax].every((x) => isNum(x) && x >= MIN && x <= 240)) return null;
    const z = Array.isArray(h.zones) && h.zones.length === 5 && h.zones.every((x) => isNum(x) && x >= 0) ? h.zones : [0, 0, 0, 0, 0];
    return { avg: Math.round(h.avg), max: Math.round(h.max), hrMax: Math.round(h.hrMax), zones: z, pts: line(h.pts), live: h.live === true };
  }

  /* ---------------------------------------------------------------- what it's held against */
  const aged = (p) => isNum(p && p.age) && p.age >= 13 && p.age <= 110;
  // Zones are shares of a maximum estimated from your age: none without an age, or where a condition or
  // its medicine changes the heart rate.
  const zonesOk = (p) => aged(p) && !(GH.access && GH.access.hrZones && !GH.access.hrZones(p));
  function zone(p, bpm) {
    if (!zonesOk(p) || !bpm) return null;
    const z = A().zoneOf(bpm, A().hrMaxFor(p.age));
    return { n: z + 1, name: A().ZONES[z][1] };
  }
  // The most a session's own target asks for, as a share of the maximum, and the least where going
  // quicker is the point of it. src/kinds.js gives the target in words of effort; the shares are the
  // ones exercise guidelines give those words (ACSM: moderate is 64 to 76%, vigorous 77 to 95%), a few
  // points kinder, as the maximum is only an estimate.
  const AIM = { easy: [0, 0.8], moderate: [0, 0.88], hard: [0, 0.95], walk: [0, 0.76], brisk: [0.6, 0.82], fast: [0.68, 0.92] };
  const aimOf = (step) => { const a = step && step.kind === 'interval' && step.item && step.item.aim; return a && AIM[a] ? a : null; };
  // A hint for the part of a session that's running, or null. o: { bpm, age (the profile's p), aim,
  // ran: seconds this part has run, over and under: seconds in a row above and below its target }.
  const TOO_MUCH = 15, TOO_LITTLE = 40;
  function side(p, aim, bpm) {
    const a = AIM[aim];
    if (!a || !bpm || !zonesOk(p)) return 0;
    const x = bpm / A().hrMaxFor(p.age);
    return x > a[1] ? 1 : x < a[0] ? -1 : 0;
  }
  function hint(o) {
    // (An easy part follows a fast one: a minute for the heart to come down before it's too much.)
    if (o.over >= TOO_MUCH && (o.aim !== 'walk' || o.ran >= 75)) return 'Ease off a little';
    if (o.under >= TOO_LITTLE && o.ran >= 90) return 'Go quicker if you can';
    return null;
  }
  // Well above the most your heart is likely to reach, while you rest: said once it has lasted, and a
  // rest has had time to show. Anyone with an age gets it, zones or not.
  const REST_LINE = 'High for a rest. Stop and sit down until it settles. If you feel unwell, get help.';
  const highAtRest = (p, bpm) => bpm > A().hrMaxFor(aged(p) ? p.age : 18) + 12;

  /* ---------------------------------------------------------------- afterwards, from Health Connect */
  const DAY = 86400000, AGAIN = 180000, TRIES = 8, KEEP = 60;
  // When a workout ran, as Health Connect is told it (GH.health.workoutRecord): null when it can't be
  // said honestly, or nothing of it was done.
  function when(S, l) {
    const r = l && l.startedAt && GH.health && GH.health.workoutRecord(S, l);
    return r ? { id: `workout-${l.day}`, start: r.start, end: r.end } : null;
  }
  // Workouts of the last day with no heart rate yet, to ask Health Connect about again: a watch's own
  // app can take a while to hand it over. (8 times at most, 3 minutes apart.)
  function due(S, now) {
    return S.log.slice(-4).filter((l) => l && l.type === 'workout' && !l.hr && now - l.endedAt < DAY && now >= l.endedAt - 60000
      && !(l.hc && (l.hc.tries >= TRIES || now - l.hc.at < AGAIN)) && when(S, l));
  }
  // What Health Connect answered (A.hcSession): true when it had any.
  function fill(S, l, res, now) {
    const w = when(S, l);
    l.hc = { at: now, tries: ((l.hc && l.hc.tries) || 0) + 1 };
    if (!w || !res || !res.ok || l.hr) return false;
    const hr = A().hrStats(res.hr, { start: w.start, end: w.end, age: S.profile.age, points: 120 });
    if (!hr) return false;
    l.hr = hr;
    l.hc.from = (Array.isArray(res.sources) ? res.sources : []).slice(0, 3).map((s) => cleanName(String(s))).filter(Boolean);
    trim(S);
    return true;
  }
  // The newest 60 workouts keep their line; the ones before keep the average, the highest and the zones.
  function trim(S) {
    let n = 0;
    for (let i = S.log.length - 1; i >= 0; i--) { const h = S.log[i] && S.log[i].hr; if (h && h.pts && ++n > KEEP) delete h.pts; }
  }

  GH.hr = { cleanName, state, readings, monitor, recorder, stats, saved, zonesOk, zone, AIM, aimOf, side, hint, REST_LINE, highAtRest, when, due, fill, trim, STALE };
})(typeof window !== 'undefined' ? window : globalThis);
