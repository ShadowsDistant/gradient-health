// Live heart rate (src/hr.js, GH.hr) and the Android side's own logic (HeartRateLogic.java, run on this
// machine's JVM through test/java/HeartRateLogicTest.java): a measurement read out of the bytes a
// device sends (both formats, cut short, garbage), names made safe, the readings kept for a page that
// slept, and the connection through drops, doubles and Bluetooth going off; then the number on screen
// (steadied, impossible ones dropped, no number once it's old), zones, a session's own target and the
// health rules, its line across dropouts and a closed app, a workout's heart rate from Health Connect,
// what goes back to Health Connect, and that none of it changes a word Claude is sent.
// Usage: node test/hr.mjs (the JVM part needs javac and java, and says so when they're missing)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load, check, section, done, root } from './lib.mjs';

const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/data/science.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/kindswhy.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/food.js', 'src/planweek.js', 'src/tailor.js', 'src/store.js', 'src/activity.js', 'src/coach.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/ai.js', 'src/customplan.js', 'src/planbuild.js', 'src/planreview.js', 'src/devicecoach.js', 'src/hr.js');
const H = GH.hr, A = GH.activity, B = GH.brain;
const read = (p) => readFileSync(join(root, p), 'utf8');
const JAVA = 'android/src/com/shadowsdistant/gradienthealth/';
const T0 = Date.UTC(2026, 10, 2, 18, 0, 0);
const DAY0 = B.dayFromStr('2026-11-02');
const person = (over) => B.newState(Object.assign({ goals: ['fat', 'legs'], experience: '1to3', recentActivity: 'some', days: 4, minutes: 30, age: 30, weightKg: 72, units: 'lb', equipment: { db: [10, 20], chair: true, wall: true } }, over), null, DAY0 - 21);

/* ------------------------------------------------------------------ the Android side's logic */
section('What a device sends (HeartRateLogic.java, on a JVM)');
const LOGIC = read(`${JAVA}HeartRateLogic.java`);
check('HeartRateLogic uses nothing of Android (so it runs here)', !/^import (android|org\.json)/m.test(LOGIC));
const has = (t) => spawnSync(t, ['-version'], { encoding: 'utf8' }).status === 0;
if (!has('javac') || !has('java')) console.log('\n  (no JDK here: the checks of HeartRateLogic.java on a JVM are skipped)');
else {
  const dir = mkdtempSync(join(tmpdir(), 'gh-hr-'));
  const c = spawnSync('javac', ['--release', '8', '-Xlint:-options', '-proc:none', '-encoding', 'UTF-8', '-d', dir, join(root, `${JAVA}HeartRateLogic.java`), join(root, 'test/java/HeartRateLogicTest.java')], { encoding: 'utf8' });
  check('it compiles as the app\'s build compiles it (release 8)', c.status === 0, (c.stderr || '').split('\n').filter((l) => !/^Picked up/.test(l)).slice(0, 8).join('\n'));
  // Runs a list of questions, one answer a line.
  const ask = (lines) => {
    const r = spawnSync('java', ['-cp', dir, 'com.shadowsdistant.gradienthealth.HeartRateLogicTest'], { input: lines.join('\n') + '\n', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.split('\n').slice(0, lines.length);
  };
  const parse = (...hex) => ask(hex.map((h) => `parse\t${h}`));
  check('one byte: 72 and 190, no word on contact', parse('0048', '00be').join() === '72 -1,190 -1', parse('0048', '00be'));
  check('two bytes, little-endian: 72, and 184 with its high byte there', parse('014800', '01b800').join() === '72 -1,184 -1', parse('014800', '01b800'));
  check('contact: it can tell and there is (1), it can tell and there isn\'t (0), it can\'t tell (-1)', parse('0648', '0448', '0248', '054800').join() === '72 1,72 0,72 -1,72 0', parse('0648', '0448', '0248', '054800'));
  check('energy and the time between beats after it change nothing', parse('1e480a00000400', '1648aa03b003', '1f4800ffff0004').join() === '72 1,72 1,72 1', parse('1e480a00000400', '1648aa03b003', '1f4800ffff0004'));
  check('cut short: nothing at all, a flags byte alone, half of a two-byte rate', parse('-', '', '00', '01', '0148', '0748').join() === 'null,null,null,null,null,null', parse('-', '', '00', '01', '0148', '0748'));
  check('rates no heart has are "no reading": 0, 29, 241, 255, and 65535 in two bytes', parse('0000', '001d', '00f1', '00ff', '01ffff', '012c01').join() === '0 -1,0 -1,0 -1,0 -1,0 -1,0 -1', parse('0000', '001d', '00f1', '00ff', '01ffff', '012c01'));
  check('the edges count: 30 and 240', parse('001e', '00f0').join() === '30 -1,240 -1');
  {
    // Any bytes at all: always an answer, and never a rate outside 30 to 240.
    let seed = 7;
    const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const junk = Array.from({ length: 4000 }, () => Array.from({ length: rnd(12) }, () => rnd(256).toString(16).padStart(2, '0')).join(''));
    const out = ask(junk.map((h) => `parse\t${h}`));
    check('4,000 packets of noise: each is no packet, no reading, or a rate from 30 to 240', out.every((x) => { if (x === 'null') return true; const m = /^(\d+) (-1|0|1)$/.exec(x); return m && (+m[1] === 0 || (+m[1] >= 30 && +m[1] <= 240)); }), out.find((x) => x !== 'null' && !/^\d+ (-1|0|1)$/.test(x)));
  }
  check('a battery level is 0 to 100, or not one', ask(['battery\t53', 'battery\t64', 'battery\t65', 'battery\tff', 'battery\t']).join() === '83,100,-1,-1,-1');

  section('Its name is a stranger\'s text');
  const name = (...s) => ask(s.map((x) => `name\t${x}`));
  check('a plain one stays as it is', name('Polar H10 2F81CD2B')[0] === 'Polar H10 2F81CD2B');
  check('control characters, line breaks and direction marks go, spaces close up', name('  Polar\\u0000\\u000a\\u0009 \\u202eH10\\u200b\\ufeff ')[0] === 'Polar H10', name('  Polar\\u0000\\u000a\\u0009 \\u202eH10\\u200b\\ufeff '));
  check('32 characters at most, never half an emoji', name('x'.repeat(500))[0].length === 32 && name(`${'x'.repeat(31)}\\ud83d\\ude00`)[0] === 'x'.repeat(31), name(`${'x'.repeat(31)}\\ud83d\\ude00`));
  check('none, or nothing left of it: "Heart rate sensor"', name('-', '', '\\u202e\\u200b').every((x) => x === 'Heart rate sensor'), name('-', '', '\\u202e\\u200b'));
  check('the page reads names the same way, whatever it\'s handed', H.cleanName(' Polar\u0000\n\u202eH10 ') === 'PolarH10' && H.cleanName('x'.repeat(99)).length === 32 && H.cleanName(7) === '' && H.cleanName(null) === '' && H.state({ supported: true, device: '\u200b' }).device === 'Heart rate sensor', H.cleanName(' Polar\u0000\n\u202eH10 '));
  check('only an address Android writes is one', ask(['address\tAA:BB:CC:00:11:22', 'address\taa:bb:cc:00:11:22', 'address\tAA:BB:CC:00:11', 'address\tAA:BB:CC:00:11:22; rm']).join() === 'true,false,false,false');

  section('The readings kept for a page that slept');
  {
    const [, all, some, none, , most, rest, oldest] = ask(['keep\t10\t1000\t1000', 'since\t0', 'since\t7000', 'since\t99999', 'keep\t25000\t1000000\t1000', 'since\t0', 'since\t12000000', 'since\t25000000']);
    const n = (x) => JSON.parse(x);
    check('all of them, those after a time, or none', n(all).length === 10 && n(all)[0].join() === '1000,60,1' && n(some).map((x) => x[0]).join() === '8000,9000,10000' && n(none).length === 0, some);
    check('about six hours are kept: the oldest go first', n(most)[0][0] === 1000000 + (25000 - 21600) * 1000, n(most)[0]);
    check('4,000 in an answer, so a page asks again from the last', n(most).length === 4000 && n(rest).length === 4000 && n(rest)[0][0] === 12001000, [n(most).length, n(rest).length]);
    check('up to the newest', n(oldest).length === 999 && n(oldest)[998][0] === 25999000, [n(oldest).length, n(oldest).slice(-1)]);
  }

  section('The connection, through what goes wrong');
  {
    const ME = '5A:11:22:33:44:55'; // (an address a device makes up: its first bits are 01)
    const steps = (...q) => ask(['link', ...q]).slice(1).map((x) => { const [state, todo, tries, due, id, unfit] = x.split('|'); return { state, todo, tries: +tries, due: due === '-' ? null : +due, id, unfit: unfit === 'true' }; });
    const up = [`use\t${ME}\tWatch\t0`, 'ready\t1\t0', 'want\t1\t0', 'connected\t500', 'services\t1\t800', 'subscribed\t1\t1000'];
    let s = steps(...up);
    check('nothing happens until it\'s wanted and allowed; then it connects, finds the service and listens', s.map((x) => x.todo).join('|') === '||connect|discover|subscribe|listening' && s[2].state === 'connecting' && s[5].state === 'live', s);
    s = steps(`use\t${ME}\tWatch\t0`, 'want\t1\t0', 'ready\t1\t50', 'ready\t0\t60', 'ready\t1\t90');
    check('wanted with Bluetooth off (or not allowed) is "blocked"; it connects as Bluetooth comes on, and again after it went', s[1].state === 'blocked' && s[2].todo === 'connect' && s[3].state === 'blocked' && s[3].todo === 'close' && s[4].todo === 'connect', s);
    s = steps(...up, 'heard\t2000', 'lost\t3000', 'tick\t3999', 'tick\t4000', 'connected\t4200', 'services\t1\t4300', 'subscribed\t1\t4400');
    check('a drop: closed, and tried again a second later', s[7].state === 'waiting' && s[7].todo === 'close' && s[7].due === 1000 && s[8].todo === '' && s[9].todo === 'connect' && s[12].state === 'live' && s[12].tries === 0, s.slice(6));
    // Out of reach for a long while: each clock run to where it asks, for 20 tries.
    {
      const q = [...up, 'heard\t2000', 'lost\t3000'];
      const log = [];
      let now = 3000;
      for (let i = 0; i < 40; i++) {
        const r = steps(...q).slice(-1)[0];
        log.push(r);
        now += r.due;
        q.push(`tick\t${now}`);
      }
      const waits = log.filter((x) => x.state === 'waiting').map((x) => x.due / 1000);
      check('out of reach: tried again further and further apart, to once a minute, for as long as it\'s wanted', waits.slice(0, 8).join() === '1,2,4,8,15,30,60,60' && waits.slice(8).every((x) => x === 60), waits);
      const how = log.map((x) => x.todo.split(',').pop()).filter((x) => /^(connect|look|await)$/.test(x));
      check('it connects, looks for it, then waits for it to be near and looks in turn', how.slice(0, 6).join() === 'connect,look,await,look,await,look', how);
      check('every look is stopped and every connection closed before the next', log.every((x, i) => !i || !/look$/.test(log[i - 1].todo) || /^stop-looking/.test(x.todo)) && log.every((x, i) => !i || !/(connect|await)$/.test(log[i - 1].todo) || /^close/.test(x.todo)), log.map((x) => x.todo));
    }
    const look = [`use\t${ME}\tWatch\t0`, 'ready\t1\t0', 'want\t1\t0', 'lost\t100', 'tick\t2100'];
    s = steps(...look, `found\tAA:00:00:00:00:01\tSomebody\t2200`, `found\t${ME}\tWatch\t2300`);
    check('looking: another device is let be, the same address is it', s[4].todo === 'look' && s[5].todo === '' && s[6].todo === 'stop-looking,connect' && s[6].id === ME, s.slice(3));
    s = steps(...look, 'found\t61:00:00:00:00:01\tWatch\t2200', 'found\t61:00:00:00:00:01\tWatch\t2300', 'tick\t10100');
    check('a watch that changed its address is known by its name, once the look is over and it\'s the only one', s[5].todo === '' && s[7].todo === 'stop-looking,connect' && s[7].id === '61:00:00:00:00:01', s.slice(4));
    s = steps(...look, 'found\t61:00:00:00:00:01\tWatch\t2200', 'found\t62:00:00:00:00:02\tWatch\t2300', 'tick\t10100');
    check('two with that name (a gym): neither, one of them is somebody else\'s', s[7].state === 'waiting' && s[7].id === ME, s.slice(4));
    const fixed = 'C4:11:22:33:44:55';
    s = steps(`use\t${fixed}\tHRM\t0`, 'ready\t1\t0', 'want\t1\t0', 'lost\t100', 'tick\t2100', 'found\t61:00:00:00:00:01\tHRM\t2200', 'tick\t10100');
    check('a strap whose address never changes is only ever that one', s[6].state === 'waiting' && s[6].id === fixed, s.slice(4));
    s = steps(...look.map((x) => x.replace('Watch', 'Heart rate sensor')), 'found\t61:00:00:00:00:01\tHeart rate sensor\t2200', 'tick\t10100');
    check('and one with no name is never guessed at', s[6].id === ME && s[6].state === 'waiting', s.slice(4));
    s = steps(`use\t${ME}\tPhone\t0`, 'ready\t1\t0', 'want\t1\t0', 'connected\t500', 'services\t0\t800');
    check('something with no heart rate to give is let go, and says so', s[4].unfit && /close/.test(s[4].todo) && s[4].state === 'waiting', s[4]);
    s = steps(...up, 'tick\t46000', 'tick\t48000', `found\t${ME}\tWatch\t48100`, 'connected\t48500', 'services\t1\t48600', 'subscribed\t1\t48700', 'lost\t48800');
    check('connected and silent for 45 s: closed and tried again; one that connects and drops without a reading backs off', /close/.test(s[6].todo) && s[6].tries === 1 && s[11].state === 'live' && s[12].tries === 2 && s[12].due === 4000, s.slice(5));
    s = steps(...up, 'want\t0\t5000', 'lost\t5100', 'tick\t99999', 'connected\t99999');
    check('not wanted any more: closed at once, and nothing that comes late starts it again', s[6].todo === 'close' && s[6].state === 'off' && s[6].due === null && s.slice(7).every((x) => x.todo === '' && x.state === 'off'), s.slice(5));
    s = steps(...up, 'use\t-\t-\t6000', 'want\t0\t6000', 'want\t1\t6100');
    check('forgotten: closed, with nothing to connect to', s[6].todo === 'close' && s[8].state === 'off' && s[8].todo === '', s.slice(5));
  }
  rmSync(dir, { recursive: true, force: true });
}

/* ------------------------------------------------------------------ what the page is handed */
section('What Android hands over');
const R = (t, b, c = -1) => [T0 + t * 1000, b, c];
check('readings as JSON text or a list, oldest first', H.readings(JSON.stringify([R(2, 90), R(1, 88)])).map((r) => r[1]).join() === '88,90' && H.readings([R(1, 88, 1)])[0][2] === 1);
check('cut short, or not JSON at all: none', [null, undefined, '', '[[1793642400000, 9', 'nonsense', '{"a":1}', '7', {}, 5].every((x) => H.readings(x).length === 0));
check('only what has a time and a rate counts', H.readings(JSON.stringify([R(1, 88), null, 7, [], ['x', 80, 1], [T0, 'NaN', 1], [T0, -5, 1], [T0, 9999, 1], [0, 80, 1], [T0 + 9000, 80, 7]])).length === 2);
check('a state that isn\'t one is an unsupported, disconnected one', JSON.stringify(H.state('garbage')) === JSON.stringify(H.state({})) && H.state(null).supported === false && H.state(null).device === null && H.state(null).status === 'off');
{
  const s = H.state(JSON.stringify({ supported: true, allowed: 'yes', bluetooth: 1, device: '<img src=x onerror=alert(1)>', status: 'owned', tries: 'x', battery: 400, picking: true, found: [{ n: 1, name: 'A', rssi: -50 }, { n: 'x', name: 'B' }, null, { n: 3, name: 5, rssi: -90 }].concat(Array.from({ length: 50 }, (_, i) => ({ n: 10 + i, name: 'z' }))) }));
  check('each part is one of what it may be, and the list is short', s.allowed === 'ask' && s.bluetooth === false && s.status === 'off' && s.tries === 0 && s.battery === null && s.found.length <= 12 && s.found.every((f) => Number.isInteger(f.n) && typeof f.name === 'string') && s.device.length <= 32, s);
}

/* ------------------------------------------------------------------ the number */
section('The number on screen');
{
  const m = H.monitor();
  check('no reading yet: no number', m.at(T0).bpm === null && m.at(T0).why === 'none');
  for (let i = 0; i < 10; i++) m.add(R(i, 100 + i));
  check('steadied over the last 4 seconds', m.at(T0 + 9000).bpm === 108, m.at(T0 + 9000));
  check('it stands for 10 seconds after the last one, then there\'s no number, never the old one', m.at(T0 + 18900).bpm === 108 && m.at(T0 + 19100).bpm === null && m.at(T0 + 19100).why === 'lost');
  m.add(R(40, 131));
  check('back after a dropout, it starts from the new reading (however far off)', m.at(T0 + 40000).bpm === 131);
}
{
  const m = H.monitor();
  for (let i = 0; i < 5; i++) m.add(R(i, 90));
  check('a rate no heart has isn\'t taken', [0, 12, 29, 231, 250].every((b, i) => m.add(R(5 + i / 10, b)) === null) && m.at(T0 + 5500).bpm === 90);
  check('a jump no heart makes isn\'t, when it\'s a blip', m.add(R(6, 180)) === null && m.add(R(7, 91)) !== null && m.at(T0 + 7000).bpm <= 91, m.at(T0 + 7000));
  check('three in a row that agree are', m.add(R(8, 150)) === null && m.add(R(9, 152)) === null && m.add(R(10, 151)) !== null && m.at(T0 + 10000).bpm === 151, m.at(T0 + 10000));
  check('three that don\'t agree with each other aren\'t', m.add(R(11, 60)) === null && m.add(R(12, 210)) === null && m.add(R(13, 90)) === null && m.at(T0 + 13000).bpm === 151, m.at(T0 + 13000));
  const fast = H.monitor();
  let b = 80, all = true;
  for (let i = 0; i < 30; i++) { b += 3; all = all && fast.add(R(i, b)) !== null; }
  check('a heart climbing 3 beats a second is followed', all && fast.at(T0 + 29000).bpm > 160);
  check('a reading older than the last, or the same again, is let go', fast.add(R(29, 170)) === null && fast.add(R(3, 170)) === null);
}
{
  const m = H.monitor();
  for (let i = 0; i < 5; i++) m.add(R(i, 90, 1));
  m.add(R(5, 90, 0));
  check('off the skin: no number within a few seconds, and it says why', m.at(T0 + 5000).bpm === 90 && m.at(T0 + 8000).bpm === null && m.at(T0 + 8000).why === 'contact', m.at(T0 + 8000));
  m.add(R(9, 92, 1));
  check('back on: the number again', m.at(T0 + 9000).bpm !== null);
}

/* ------------------------------------------------------------------ zones, targets, health */
section('Zones, a session\'s own target, and who gets neither');
{
  const S = person();
  const max = A.hrMaxFor(30); // 187
  check('the zone of a rate, by name, as activities have them', H.zone(S.profile, 100).n === 1 && H.zone(S.profile, 140).name === 'Moderate' && H.zone(S.profile, 175).n === 5, H.zone(S.profile, 140));
  check('no age, no zones (the maximum would be a guess)', H.zone(Object.assign({}, S.profile, { age: null }), 140) === null && !H.zonesOk({}) && !H.zonesOk(null));
  const cond = (...c) => person({ conditions: c, retinopathy: 'no', fractures: 'no' }).profile;
  for (const c of ['heart', 'bp', 'diabetes', 'seated']) check(`${c}: the number alone, no zones and no hints`, !H.zonesOk(cond(c)) && H.zone(cond(c), 150) === null && H.side(cond(c), 'brisk', 185) === 0 && !GH.access.hrZones(cond(c)));
  check('a condition that doesn\'t change the heart rate keeps them', ['ra', 'oa', 'osteo', 'back', 'balance', 'hands'].every((c) => H.zonesOk(cond(c))) && GH.access.CONDITIONS.every((c) => ['heart', 'bp', 'diabetes', 'seated', 'ra', 'oa', 'osteo', 'back', 'balance', 'hands'].includes(c.id)));
  check('with one that does among others, neither', !H.zonesOk(cond('oa', 'bp')));
  const p = S.profile;
  const pct = (x) => Math.round(max * x);
  check('past a target, under it, or in it', H.side(p, 'brisk', pct(0.9)) === 1 && H.side(p, 'brisk', pct(0.5)) === -1 && H.side(p, 'brisk', pct(0.72)) === 0 && H.side(p, null, 180) === 0 && H.side(p, 'hard', pct(0.5)) === 0);
  const hint = (o) => H.hint(Object.assign({ aim: 'brisk', ran: 200, over: 0, under: 0 }, o));
  check('"Ease off a little" once it has lasted 15 seconds, not before', hint({ over: 14 }) === null && hint({ over: 15 }) === 'Ease off a little');
  check('an easy part gets a minute for the heart to come down after a fast one', hint({ aim: 'walk', over: 60, ran: 60 }) === null && hint({ aim: 'walk', over: 60, ran: 80 }) === 'Ease off a little');
  check('"Go quicker if you can" only well into a part that\'s meant to be quick', hint({ under: 60, ran: 60 }) === null && hint({ under: 60, ran: 120 }) === 'Go quicker if you can' && Object.entries(H.AIM).every(([k, [lo]]) => (lo > 0) === ['brisk', 'fast'].includes(k)));

  // The targets are the sessions' own (src/kinds.js).
  const K = GH.kinds;
  const aims = (over, blocks) => {
    const S1 = person(Object.assign({ goals: ['endurance'], likes: ['auto'], breath: 'bursts' }, over));
    const s = K.compose(S1, DAY0, blocks, { kind: 'walk', title: 'x', tpl: 'k:w', wk: K.week(S1, B.weekStart(DAY0)), budget: 30 });
    return K.steps(S1, s).filter((st) => st.kind === 'interval').map((st) => [st.item.name, H.aimOf(st)]);
  };
  const of = (list, n) => [...new Set(list.filter(([x]) => x === n).map(([, a]) => a))].join();
  const walk = aims({}, [{ t: 'W-2', min: 30 }]);
  check('an interval walk: easy, then fast', of(walk, 'Easy walk') === 'walk' && of(walk, 'Fast walk') === 'fast', walk);
  check('a brisk walk: brisk in the middle', of(aims({}, [{ t: 'W-1', min: 20 }]), 'Brisk walk') === 'brisk');
  const own = aims({}, [{ t: 'W-1', min: 20, own: true }]);
  check('a walk at your own pace asks for nothing', of(own, 'Walk at your own pace') === '', own);
  const std = aims({}, [{ t: 'I-2', min: 20 }]);
  check('intervals: the effort the session says', std.filter(([, a]) => a === 'hard').length >= 8 && !std.some(([, a]) => a === undefined), std.slice(0, 3));
  check('the ones eased in, when getting out of breath is what usually gets in the way, are held to easy', aims({ blocker: 'hard', startDay: DAY0 }, [{ t: 'I-1', min: 15 }]).some(([, a]) => a === 'easy'));
  const S2 = person();
  const st = B.buildSession(S2, DAY0, 0, {});
  check('a strength session has none', !(st.items || []).some((it) => it.aim));
}
{
  const p = person().profile, max = A.hrMaxFor(30);
  check('far above the estimated maximum while resting: a calm line, with no alarm and no diagnosis', H.highAtRest(p, max + 13) && !H.highAtRest(p, max + 12) && /^High for a rest\. Stop and sit down until it settles\. If you feel unwell, get help\.$/.test(H.REST_LINE) && !/danger|emergency|911|arrhythm|attack|!/i.test(H.REST_LINE));
  check('it\'s for people without zones too, and for no age against a young heart\'s', H.highAtRest(person({ conditions: ['heart'] }).profile, 205) && !H.highAtRest({}, 205) && H.highAtRest({}, 210));
}

/* ------------------------------------------------------------------ a session's line */
section('A session\'s line');
{
  const S = person();
  const rec = H.recorder(T0);
  for (let t = 0; t < 1200; t++) if (!(t >= 300 && t < 420)) rec.add(T0 + t * 1000, t < 600 ? 100 : 160); // (two minutes with no signal)
  const list = rec.list();
  check('means of 5 seconds, with the dropout left out', list.length === 216 && list[1].join() === '5,100' && !list.some(([s]) => s >= 300 && s < 420), [list.length, list[1]]);
  const hr = H.stats(S, rec, { start: T0, end: T0 + 1200000 });
  check('average, highest and the time in each zone', hr.avg === Math.round((100 * 495 + 160 * 600) / 1095) && hr.max === 160 && hr.hrMax === 187 && hr.live === true, hr);
  const total = hr.zones.reduce((a, x) => a + x, 0) / 1000;
  check('time without a signal is in no zone (the last reading counts for 15 s, not for the gap)', total >= 1080 && total <= 1095 && Math.abs(hr.zones[3] / 1000 - 600) <= 5, hr.zones);
  check('at most 120 points, for the graph', hr.pts.length <= 121 && hr.pts.every((p) => p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1])), hr.pts.length);
  check('the line breaks where the signal did', hr.pts.every((p, i) => !i || p[0] - hr.pts[i - 1][0] < 60 || (hr.pts[i - 1][0] < 300 && p[0] >= 415)));
  check('under a minute of it isn\'t kept', H.stats(S, (() => { const r = H.recorder(T0); for (let t = 0; t < 50; t++) r.add(T0 + t * 1000, 100); return r; })(), { start: T0, end: T0 + 60000 }) === null);
  // The app closed and opened half-way: what was kept carries on.
  const a = H.recorder(T0), whole = H.recorder(T0);
  for (let t = 0; t < 900; t++) { const b = 110 + Math.round(20 * Math.sin(t / 50)); whole.add(T0 + t * 1000, b); if (t < 452) a.add(T0 + t * 1000, b); }
  const b = H.recorder(T0, JSON.parse(JSON.stringify(a.list())));
  check('kept with the workout as it goes: it says from when it needs more', b.until >= T0 + 450000 && b.until <= T0 + 455000, (b.until - T0) / 1000);
  for (let t = 0; t < 900; t++) if (T0 + t * 1000 > b.until) b.add(T0 + t * 1000, 110 + Math.round(20 * Math.sin(t / 50)));
  const x = H.stats(S, b, { start: T0, end: T0 + 900000 }), y = H.stats(S, whole, { start: T0, end: T0 + 900000 });
  check('and a closed app changes nothing that shows', Math.abs(x.avg - y.avg) <= 1 && Math.abs(x.max - y.max) <= 1 && Math.abs(b.list().length - whole.list().length) <= 1, [x.avg, y.avg, x.max, y.max]);
  check('a seed that isn\'t a line is nothing', H.recorder(T0, 'x').list().length === 0 && H.recorder(T0, [[1, 'a'], null, [-5, 90], [3, 900], [9, 90]]).list().length === 1);
  const long = H.recorder(T0);
  for (let t = 0; t < 6 * 3600; t++) long.add(T0 + t * 1000, 120);
  check('six hours are as small as one', long.list().length <= 720 && long.width === 40 && JSON.stringify(long.list()).length < 9000, [long.list().length, long.width]);
}
{
  const S = person();
  check('saved ones are checked before they\'re drawn (a backup can hold anything)', H.saved(null) === null && H.saved({ avg: 'x' }) === null && H.saved({ avg: 900, max: 1000, hrMax: 180 }) === null && H.saved({ avg: 120, max: 150, hrMax: 187, zones: 'x', pts: [[0, 'a'], [5, 120]] }).pts.length === 1 && H.saved({ avg: 120, max: 150, hrMax: 187, zones: [1, 2], pts: 7 }).zones.join() === '0,0,0,0,0');
  for (let i = 0; i < 80; i++) S.log.push({ type: 'workout', day: DAY0 + i, hr: { avg: 120, max: 150, hrMax: 187, zones: [0, 0, 0, 0, 0], pts: [[0, 120], [5, 121]] } });
  H.trim(S);
  check('the newest 60 workouts keep their graph; older ones keep the numbers', S.log.filter((l) => l.hr && l.hr.pts).length === 60 && !S.log[0].hr.pts && S.log[0].hr.avg === 120 && !!S.log[79].hr.pts);
}

/* ------------------------------------------------------------------ from Health Connect */
section('From Health Connect, for a watch that records on its own');
// A state with today's workout done: its entry. kind: a session of another kind in its place.
function trained(over, o = {}) {
  const S = person(over);
  const day = DAY0;
  const t0 = o.start || T0;
  if (o.blocks) {
    const K = GH.kinds, s = K.compose(S, day, o.blocks, { kind: o.kind, title: 'Session', tpl: 'k:x', wk: K.week(S, B.weekStart(day)), budget: 30 });
    S.active = { day, tpl: 'k:x', startedAt: t0, session: s, steps: K.steps(S, s), idx: 0, logs: s.items.map((it) => ({ moveId: it.moveId, kind: it.kind, sets: [], target: it.target, timed: it.timed })), finisher: null, tests: {}, testLines: [], activeMs: 0 };
  } else { let d = day; while (B.todayPlan(S, d).type !== 'workout') d--; B.startWorkout(S, d, { now: t0 }); }
  let now = t0;
  for (let g = 0; S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; now += 20000; B.completeStep(S, Object.assign({ now }, st.kind === 'test' ? { value: 12 } : {})); if (st.askRir) B.setRir(S, st.item, '12'); }
  const res = B.finishWorkout(S, { rating: 'right', now: now + 30000 });
  return { S, l: res.entry, end: now + 30000 };
}
const samples = (from, to, every, f) => { const out = []; for (let t = from; t <= to; t += every) out.push([t, f((t - from) / 1000)]); return out; };
for (const [what, o] of [['a strength workout', {}], ['a walk', { kind: 'walk', blocks: [{ t: 'W-1', min: 20 }] }], ['intervals', { kind: 'intervals', blocks: [{ t: 'I-1', min: 15 }] }], ['a stretch session', { kind: 'flow', blocks: [{ t: 'M-1', min: 10 }] }]]) {
  const { S, l, end } = trained({}, o);
  const w = H.when(S, l);
  check(`${what}: asked for, for as long as it took`, H.due(S, end + 60000).includes(l) && w && w.start === l.startedAt && w.end > w.start && w.end <= end, [w, l.kind]);
  const got = H.fill(S, l, { ok: true, hr: samples(w.start - 60000, w.end + 600000, 5000, (s) => 110 + (s % 60) / 2), sources: ['com.sec.android.app.shealth'] }, end + 60000);
  check('  and filled in: average, highest, zones, a graph, and where it came from', got && l.hr.avg > 100 && l.hr.max <= 140 && l.hr.zones.some((x) => x > 0) && l.hr.pts.length > 10 && l.hr.pts.length <= 121 && l.hr.pts[l.hr.pts.length - 1][0] * 1000 <= w.end - w.start && !l.hr.live && l.hc.from[0] === 'com.sec.android.app.shealth', l.hr && { avg: l.hr.avg, max: l.hr.max, n: l.hr.pts.length });
  check('  once: it isn\'t asked for again', !H.due(S, end + 9e6).includes(l) && H.fill(S, l, { ok: true, hr: samples(w.start, w.end, 5000, () => 99) }, end) === false && l.hr.avg > 100);
}
{
  const { S, l, end } = trained({});
  const tries = [];
  let now = end + 1000;
  for (let i = 0; i < 400 && now - end < 90000000; i++) { if (H.due(S, now).includes(l)) { tries.push(now); H.fill(S, l, { ok: true, hr: [], sources: [] }, now); } now += 60000; }
  check('nothing there yet: asked again, 3 minutes apart or more, 8 times at most', tries.length === 8 && tries.every((t, i) => !i || t - tries[i - 1] >= 180000) && !l.hr, tries.length);
  const { S: S2, l: l2, end: e2 } = trained({});
  check('not after a day', H.due(S2, e2 + 86400001).length === 0 && H.due(S2, e2 + 80000000).includes(l2));
  check('a read that failed (or timed out) leaves it to ask again', H.fill(S2, l2, null, e2) === false && H.fill(S2, l2, { ok: false, error: 'timeout' }, e2) === false && !l2.hr && H.due(S2, e2 + 200000).includes(l2));
  const { S: S3, l: l3, end: e3 } = trained({});
  l3.hr = { avg: 120, max: 150, hrMax: 187, zones: [0, 0, 0, 0, 0], pts: [], live: true };
  check('one read live is left as it is', !H.due(S3, e3 + 60000).includes(l3) && H.fill(S3, l3, { ok: true, hr: samples(e3 - 600000, e3, 5000, () => 90) }, e3) === false && l3.hr.avg === 120);
  const { S: S4, end: e4 } = trained({});
  S4.log.push({ type: 'workout', day: DAY0 + 1, startedAt: null, endedAt: null, checkedIn: true, kind: 'walk', min: 20, items: [] });
  check('a walk ticked off without a start time has nothing to ask about', H.due(S4, e4 + 60000).every((x) => x.startedAt));
  const bad = trained({});
  H.fill(bad.S, bad.l, { ok: true, hr: samples(bad.l.startedAt, bad.end, 5000, () => 110), sources: ['<b>x</b>\u202e', null, 7, 'd', 'e'] }, bad.end);
  check('names of apps are plain text, three at most', bad.l.hc.from.length <= 3 && bad.l.hc.from.every((x) => typeof x === 'string' && !/[\u202e]/.test(x) && x.length <= 32), bad.l.hc);
}

section('To Health Connect, and never to Claude');
{
  const { S, l } = trained({});
  const rec0 = GH.health.workoutRecord(S, l);
  check('a workout with no live heart rate goes as it did', rec0 && rec0.hr === undefined);
  l.hr = { avg: 120, max: 150, hrMax: 187, zones: [0, 1, 2, 0, 0], pts: [[0, 100], [5, 120], [10, 150]] };
  check('heart rate that came from Health Connect isn\'t sent back to it', GH.health.workoutRecord(S, l).hr === undefined);
  l.hr.live = true;
  check('read live, it goes along at its own times', JSON.stringify(GH.health.workoutRecord(S, l).hr) === JSON.stringify([[l.startedAt, 100], [l.startedAt + 5000, 120], [l.startedAt + 10000, 150]]));
  const act = { id: 'a', type: 'walk', title: 'Walk', start: T0, end: T0 + 600000, hr: l.hr };
  check('and so does an activity\'s, while a watch\'s own stays out', JSON.stringify(A.writeRecord(act).hr) === JSON.stringify([[T0, 100], [T0 + 5000, 120], [T0 + 10000, 150]]) && A.writeRecord(Object.assign({}, act, { hr: Object.assign({}, l.hr, { live: false }) })).hr === undefined);
  const live = { id: 'a', type: 'walk', start: T0, end: T0 + 600000, pauses: [], hr: l.hr };
  A.withWatch(S, live, { ok: true, hr: samples(T0, T0 + 600000, 5000, () => 99), steps: 900, sources: ['x'] });
  check('an activity\'s live heart rate stands when the watch\'s comes too (with its steps)', live.hr.avg === 120 && live.hc.steps === 900);
  const HB = read(`${JAVA}HealthBridge.java`);
  check('Android saves it only with its own permission', /if \(in == null \|\| in\.length\(\) == 0 \|\| !isGranted\(context, WRITE_HEART_RATE\)\) \{\s*return;/.test(HB) && /uses-permission android:name="android\.permission\.health\.WRITE_HEART_RATE"/.test(read('android/AndroidManifest.xml')));
}
{
  // The same person with heart rate in every workout and activity, and mid-workout, and without any:
  // every text a model could be sent is the same, letter for letter.
  const make = (hr) => {
    const S = person({ conditions: [] });
    for (let d = DAY0 - 21; d < DAY0; d++) {
      const t = B.todayPlan(S, d);
      if (t.type !== 'workout') continue;
      B.startWorkout(S, d, { now: d * B.DAY_MS + 64800000 });
      for (let g = 0; S.active.idx < S.active.steps.length && g < 800; g++) { const st = S.active.steps[S.active.idx]; B.completeStep(S, st.kind === 'test' ? { value: 12 } : {}); if (st.askRir) B.setRir(S, st.item, '12'); }
      B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 66600000 });
    }
    S.activities = [{ v: 1, id: 'a1', type: 'run', title: 'Run', start: (DAY0 - 2) * B.DAY_MS + 3e7, end: (DAY0 - 2) * B.DAY_MS + 32e6, day: DAY0 - 2, distanceM: 5000, movingMs: 1700000, elapsedMs: 2000000, records: [], hr: null }];
    if (hr) {
      const h = () => ({ avg: 177, max: 199, hrMax: 187, zones: [0, 1e5, 2e5, 3e5, 0], pts: [[0, 177], [5, 199]], live: true });
      for (const l of S.log) if (l.type === 'workout') { l.hr = h(); l.hc = { at: 1, tries: 1, from: ['com.sec.android.app.shealth'] }; }
      S.activities[0].hr = h();
    }
    let d = DAY0;
    while (B.todayPlan(S, d).type !== 'workout') d++;
    B.startWorkout(S, d, { now: d * B.DAY_MS + 64800000 });
    if (hr) S.active.hrs = [[0, 177], [5, 199]];
    return { S, d };
  };
  const a = make(false), b = make(true);
  const texts = ({ S, d }) => {
    S.ai.consentAt = 1; S.ai.consentV = GH.ai.CONSENT;
    const out = { summary: GH.ai.summary(S, d), state: '' };
    try { out.report = JSON.stringify(GH.coach.report(S, d)); } catch (e) { out.report = e.message; }
    try { out.brief = GH.deviceCoach ? JSON.stringify(Object.values(GH.deviceCoach).filter((f) => typeof f === 'function' && /brief/i.test(f.name)).map((f) => f(S, d))) : ''; } catch (e) { out.brief = e.message; }
    return out;
  };
  const x = texts(a), y = texts(b);
  check('what Claude is sent about someone is the same with heart rate and without', typeof x.summary === 'string' && x.summary.length > 500 && x.summary === y.summary, x.summary.length);
  check('and so are the coach\'s report and the on-device coach\'s brief', x.report === y.report && x.brief === y.brief && x.report.length > 200);
  check('no number of it is in any of them', !/\b(177|199)\b/.test(JSON.stringify(y)));
  const files = ['src/ai.js', 'src/claude.js', 'src/person.js', 'src/coach.js', 'src/devicecoach.js', 'src/planreview.js', 'src/planbuild.js', 'src/tailor.js'];
  check('and no file that writes to a model reads it', files.every((f) => !/\.hrs\b|\.hr\b|GH\.hr\b/.test(read(f))), files.filter((f) => /\.hrs\b|\.hr\b|GH\.hr\b/.test(read(f))));
}
{
  const P = GH.PRIVACY || (load('src/data/privacy.js'), GH.PRIVACY);
  const t = P.markdown();
  check('the privacy policy says where it comes from, that it stays, and what Bluetooth is for', /live heart rate/i.test(t) && /nearby devices/i.test(t) && /never sent to Claude/i.test(t) && /heart rate read live/.test(t));
}

/* ------------------------------------------------------------------ the two sides agree */
section('The page and Android name the same things');
{
  const ui = read('src/ui/hr.js'), lazy = read('src/ui/lazy.js'), store = read('src/store.js'), bridge = read(`${JAVA}Bridge.java`), hr = read(`${JAVA}HeartRate.java`);
  const used = new Set([...ui.matchAll(/call\('(hr\w+)'/g)].map((m) => m[1]).concat([...(lazy + store).matchAll(/\b(?:AndroidBridge|bridge\(\))\.(hr\w+)\(/g)].map((m) => m[1])));
  const given = new Set([...bridge.matchAll(/public [\w<>[\]]+ (hr\w+)\(/g)].map((m) => m[1]));
  check('every hr* method the page calls is there, and none is left over', used.size >= 9 && [...used].every((n) => given.has(n)) && [...given].every((n) => used.has(n)), { used: [...used], given: [...given] });
  const words = [...LOGIC.matchAll(/static final String (?:OFF|BLOCKED|CONNECTING|LOOKING|LIVE|WAITING) = "(\w+)"/g)].map((m) => m[1]);
  check('the page knows each state the connection can be in', words.length === 6 && words.every((w) => H.state({ status: w }).status === w), words);
  const keys = [...hr.matchAll(/\bo\.put\("(\w+)"/g)].map((m) => m[1]);
  check('and reads each part of what Android says', ['supported', 'allowed', 'bluetooth', 'location', 'device', 'status', 'tries', 'unfit', 'battery', 'picking', 'found'].every((k) => keys.includes(k) && new RegExp(`o\\.${k}\\b`).test(read('src/hr.js'))), keys);
  check('Android tells the page through __gh.onHr', /jsCall\("onHr"/.test(hr) && /hooks\.onHr = /.test(ui));
}
{
  const M = read('android/AndroidManifest.xml'), hr = read(`${JAVA}HeartRate.java`);
  const perm = (n) => (new RegExp(`<uses-permission android:name="android\\.permission\\.${n}"([^>]*)/>`).exec(M) || [])[1];
  check('Android 12 and newer: scanning, never for location, and connecting', /usesPermissionFlags="neverForLocation"/.test(perm('BLUETOOTH_SCAN') || '') && perm('BLUETOOTH_CONNECT') !== undefined);
  check('11 and older: the two old ones, and only there', /maxSdkVersion="30"/.test(perm('BLUETOOTH') || '') && /maxSdkVersion="30"/.test(perm('BLUETOOTH_ADMIN') || ''));
  check('a phone without Bluetooth can still install the app', /<uses-feature android:name="android\.hardware\.bluetooth_le" android:required="false" \/>/.test(M));
  check('no BLUETOOTH_ADVERTISE, and no new kind of service', !/BLUETOOTH_ADVERTISE|FOREGROUND_SERVICE_CONNECTED_DEVICE|FOREGROUND_SERVICE_HEALTH/.test(M));
  const MA = read(`${JAVA}MainActivity.java`), BR = read(`${JAVA}Bridge.java`);
  check('the permissions are asked for in one place, and only the page\'s hrRequest gets there', (MA.match(/REQUEST_HEART_PERMISSIONS/g) || []).length === 3 && (BR.match(/requestHeartPermissions/g) || []).length === 1 && !/requestPermissions/.test(hr) && /U\.act\.hrAllow = \(\) => \{[^}]*call\('hrRequest'\)/.test(read('src/ui/hr.js')) && (read('src/ui/hr.js').match(/'hrRequest'/g) || []).length === 1);
  check('every look is for the heart rate service alone', (hr.match(/startScan\(/g) || []).length === 1 && /startScan\(only,/.test(hr) && /setServiceUuid\(new ParcelUuid\(SERVICE\)\)/.test(hr));
  check('it can hear Bluetooth go off: that broadcast is from Android\'s Bluetooth app, which an unexported receiver misses', /registerReceiver\(radio, f, Context\.RECEIVER_EXPORTED\)/.test(hr) && (hr.match(/registerReceiver\(/g) || []).length === 3 && /new IntentFilter\(BluetoothAdapter\.ACTION_STATE_CHANGED\)/.test(hr) && !/intent\.get/.test(hr));
  check('the device\'s address never reaches the page', !/put\("(id|address)"/.test(hr) && /"n", f\.n\)\.put\("name", f\.name\)\.put\("rssi"/.test(hr));
  check('nothing of it is stored but the device (its address and name), which no backup takes', (hr.match(/\.put(String|Int|Long|Float|Boolean)\(/g) || []).length === 2 && !/openFileOutput|FileOutputStream|Log\.[a-z]\(/.test(hr) && (read('android/res/xml/data_extraction_rules.xml').match(/heart_rate\.xml"/g) || []).length === 2 && /heart_rate\.xml"/.test(read('android/res/xml-v28/backup_rules.xml')));
}

done();
