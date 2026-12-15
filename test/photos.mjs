// Progress photos (src/photos.js): what's kept and where, what's deleted, and where they never go.
// Against a stand-in for the Android app's files (PhotoStore.java, with its rules: ids of lowercase
// letters and digits, JPEGs only, a size cap), a person with some history, and the saved state as
// the app writes it: a photo is never in the state, a backup, localStorage, or what Claude or the
// on-device coach is told; deleting one, all, or resetting the app removes the files.
import { load, check, section, done } from './lib.mjs';

// Browser-ish globals: localStorage, and the app's bridge with the photos' files as a Map.
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), key: (i) => [...ls.keys()][i] || null, get length() { return ls.size; } };
const files = new Map(); // name → bytes
const saved = []; // every state text the app wrote
const calls = [];
const bytesOf = (b64) => Uint8Array.from(Buffer.from(b64, 'base64'));
const isJpeg = (u8) => u8.length > 16 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff;
const ID = /^[0-9a-z]{8,32}$/;
globalThis.AndroidBridge = {
  save: (txt) => { saved.push(txt); return true; },
  load: () => saved[saved.length - 1] || '',
  photoSave: (id, full, thumb) => {
    calls.push(['save', id]);
    if (!ID.test(id)) return false;
    const f = bytesOf(full), t = bytesOf(thumb);
    if (!isJpeg(f) || !isJpeg(t) || f.length > 4 * 1024 * 1024 || t.length > 256 * 1024) return false;
    files.set(`${id}.t.jpg`, t); files.set(`${id}.jpg`, f);
    return true;
  },
  photoRead: (id, thumb) => { const b = ID.test(id) ? files.get(`${id}${thumb ? '.t' : ''}.jpg`) : null; return b ? Buffer.from(b).toString('base64') : ''; },
  photoList: () => JSON.stringify([...files.keys()].filter((n) => n.endsWith('.jpg') && !n.endsWith('.t.jpg')).map((n) => n.slice(0, -4)).sort()),
  photoDelete: (id) => { calls.push(['delete', id]); files.delete(`${id}.jpg`); files.delete(`${id}.t.jpg`); return true; },
  photoClear: () => { calls.push(['clear']); files.clear(); return true; },
  notifySchedule: () => true,
};

const GH = load('src/data/moves.js', 'src/data/moves-access.js', 'src/engine/pose.js', 'src/brain.js', 'src/access.js', 'src/insights.js', 'src/body.js', 'src/health.js', 'src/planweek.js', 'src/coach.js', 'src/store.js', 'src/chats.js', 'src/spend.js', 'src/person.js', 'src/devicecoach.js', 'src/ai.js', 'src/notify.js', 'src/photos.js');
const B = GH.brain, P = GH.photos;

// A picture: a JPEG's first bytes, then `n` of filler that says which one it is.
const jpeg = (n, mark) => new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), new Uint8Array(n).fill(mark)], { type: 'image/jpeg' });
const D0 = B.dayFromStr('2026-12-14'); // a Monday
const S = B.newState({ goals: ['abs', 'arms', 'chest'], age: 24, name: 'Alex', equipment: { db: [10] }, weightKg: 70 }, { curlL: 12, curlR: 14 }, D0 - 28);
for (const d of [D0 - 28, D0 - 27, D0 - 25, D0 - 21]) {
  B.startWorkout(S, d, { now: d * B.DAY_MS + 17 * 3600000 });
  let g = 0;
  while (S.active && S.active.idx < S.active.steps.length && g++ < 300) B.completeStep(S, {});
  B.finishWorkout(S, { rating: 'right', now: d * B.DAY_MS + 17.5 * 3600000 });
}
S.weights.push({ day: D0 - 27, kg: 71.4, src: 'manual' }, { day: D0 - 2, kg: 69.8, src: 'manual' }, { day: D0 + 6, kg: 60, src: 'manual' });
S.measurements = [{ day: D0 - 30, waist: 84, armL: 30, armR: 31 }, { day: D0 - 5, waist: 82.5 }, { day: D0 - 6, armL: 30.6, armR: 31.2 }];
GH.store.save(S);
const before = JSON.stringify(S);

section('Ids: the day, the pose and when it was added');
{
  const at = D0 * B.DAY_MS + 9 * 3600000;
  const id = P.makeId(D0, 'front', at);
  const m = P.parse(id);
  check('an id is the day, the pose\'s letter and a time, in lowercase letters and digits', /^\d{5}f[0-9a-z]{6,12}$/.test(id) && ID.test(id), id);
  check('and reads back to them', m && m.day === D0 && m.pose === 'front' && m.at === at && m.id === id, m);
  check('each pose has its letter', ['front', 'side', 'back', 'flex'].map((p) => P.parse(P.makeId(D0, p, at)).pose).join() === 'front,side,back,flex');
  check('no id for a pose that isn\'t one, a day before 2000 or no day', P.makeId(D0, 'selfie', at) === null && P.makeId(100, 'front', at) === null && P.makeId(NaN, 'front', at) === null);
  check('anything else isn\'t a photo\'s id', ['', null, '20801f', '20801qabcdefgh', '../../state', '20801f../x', 'state.json', '20801fABCDEFGH', `${id}.jpg`].every((x) => P.parse(x) === null));
  const mixed = P.metas([P.makeId(D0, 'side', at + 5), 'junk', P.makeId(D0 - 7, 'front', at), P.makeId(D0, 'front', at + 1), P.makeId(D0, 'front', at)]);
  check('a list is read oldest first, by the day shown then by when it was added, without what isn\'t one', mixed.length === 4 && mixed.map((x) => x.day).join() === [D0 - 7, D0, D0, D0].join() && mixed[1].at < mixed[2].at && mixed[2].at < mixed[3].at, mixed);
}

section('Kept on the phone, in the app\'s own files');
check('in the app, they go to its files (in a browser, to a database of its own)', P.can() && P.kind() === 'app');
check('none to start with', (await P.list()).length === 0);
const t0 = D0 * B.DAY_MS + 9.5 * 3600000;
const a = await P.add({ day: D0 - 28, pose: 'front', full: jpeg(40000, 1), thumb: jpeg(900, 1), at: t0 - 28 * B.DAY_MS });
const b = await P.add({ day: D0 - 28, pose: 'side', full: jpeg(41000, 2), thumb: jpeg(900, 2), at: t0 - 28 * B.DAY_MS + 60000 });
const c = await P.add({ day: D0, pose: 'front', full: jpeg(42000, 3), thumb: jpeg(900, 3), at: t0 });
check('a photo is kept as two files, the picture and a small one, named by its id', !!a && !!b && !!c && files.size === 6 && files.has(`${a.id}.jpg`) && files.has(`${a.id}.t.jpg`), [...files.keys()]);
{
  const back = await P.blob(c.id, false), small = await P.blob(c.id, true);
  const u8 = new Uint8Array(await back.arrayBuffer());
  check('and reads back byte for byte', back.size === 42020 && small.size === 920 && u8[0] === 0xff && u8[1] === 0xd8 && u8[30000] === 3 && back.type === 'image/jpeg', { size: back.size, small: small.size });
  check('there\'s no picture for an id that isn\'t one, or isn\'t there', (await P.blob('../state.json', false)) === null && (await P.blob(P.makeId(D0, 'back', 5), false)) === null);
}
{
  const l = await P.list(true);
  check('the list is read from the files themselves: no index kept anywhere', l.length === 3 && l.map((x) => x.id).join() === [a.id, b.id, c.id].join(), l);
  check('by pose, with the last of each', P.byPose(l, 'front').length === 2 && P.last(l, 'front').id === c.id && P.last(l, 'side').id === b.id && P.last(l, 'back') === null && P.lastDay(l) === D0);
}
{
  const same = await P.add({ day: D0, pose: 'front', full: jpeg(100, 4), thumb: jpeg(50, 4), at: t0 });
  check('two added in the same instant get ids of their own', !!same && same.id !== c.id && (await P.list()).length === 4, same && same.id);
  check('one that isn\'t a JPEG, or has no small copy, isn\'t kept', (await P.add({ day: D0, pose: 'back', full: new Blob([new Uint8Array(500)]), thumb: jpeg(50, 5) })) === null && (await P.add({ day: D0, pose: 'back', full: jpeg(100, 5) })) === null && (await P.list()).length === 4);
  check('nor one too large for a photo', (await P.add({ day: D0, pose: 'back', full: jpeg(4 * 1024 * 1024 + 1, 6), thumb: jpeg(50, 6) })) === null && files.size === 8);
  await P.remove(same.id);
}

section('Never in the saved state, a backup or localStorage');
GH.store.save(S);
const text = saved[saved.length - 1];
const ids = [a.id, b.id, c.id];
const holds = (s) => ids.some((id) => s.includes(id)) || /\/9j\/|data:image|\.jpg/.test(s);
check('adding photos changed nothing in the state', JSON.stringify(Object.assign({}, S, { updatedAt: 0 })) === JSON.stringify(Object.assign(JSON.parse(before), { updatedAt: 0 })));
check('the state as saved holds no photo, no id and no list of them', !!text && !holds(text) && !/"photos"\s*:/.test(text), text.length);
check('Copy my data (the backup) holds none either', !holds(GH.store.exportJson(S)) && !/"photos"\s*:/.test(GH.store.exportJson(S)));
check('nothing of them is in localStorage', [...ls.entries()].every(([k, v]) => !holds(k) && !holds(v) && !/photo/i.test(k)), [...ls.keys()]);
check('the one thing saved is the reminder\'s setting: off, with no day or time, until it\'s asked for', S.profile.prefs.notify.photo === false && !('photoAt' in S.profile.prefs.notify));
{
  const R = GH.store.importJson(GH.store.exportJson(S));
  check('a restored backup brings no photos back, and leaves the ones on the phone alone', R.ok && !holds(JSON.stringify(R.state)) && files.size === 6);
  const bent = JSON.parse(GH.store.exportJson(S));
  bent.state.profile.prefs.notify.photo = 'yes'; bent.state.profile.prefs.notify.photoAt = { wd: 9, min: 'noon' };
  const R2 = GH.store.importJson(JSON.stringify(bent));
  check('a backup with a bent reminder setting comes back with it off and no time', R2.ok && R2.state.profile.prefs.notify.photo === false && !('photoAt' in R2.state.profile.prefs.notify), R2.ok && R2.state.profile.prefs.notify);
}

section('Never in what a coach is told');
{
  S.profile.prefs.notify.on = true; S.profile.prefs.notify.photo = true; S.profile.prefs.notify.photoAt = P.slot(t0);
  const told = {
    'Claude\'s summary': GH.ai.summary(S, D0),
    'What gets sent': GH.ai.preview(S, D0),
    'the on-device coach\'s brief': GH.deviceCoach.brief(S, D0),
    'its system text': GH.deviceCoach.system(S, D0),
    'a question\'s messages': GH.deviceCoach.messages(S, D0, 'How am I doing?').map((m) => m.content).join('\n'),
    'who this is, for a model': JSON.stringify(GH.person.facts(S, D0, {})),
    'the built-in coach\'s report': JSON.stringify(GH.coach.report(S, D0)),
  };
  for (const [name, t] of Object.entries(told)) check(`${name} says nothing of photos, with three kept and the reminder on`, typeof t === 'string' && t.length > 40 && !/photo|picture|selfie|camera/i.test(t) && !holds(t), (t.match(/.{0,40}(photo|picture|selfie|camera).{0,40}/i) || [])[0]);
  S.profile.prefs.notify.on = false; S.profile.prefs.notify.photo = false; delete S.profile.prefs.notify.photoAt;
}

section('What goes with a photo\'s day');
{
  const f0 = P.facts(S, D0 - 28), f1 = P.facts(S, D0);
  check('the nearest weigh-in within 3 days (in kg, as the state keeps it): the day\'s own before a neighbour\'s', f0.kg === 70 && P.facts(S, D0 - 26).kg === 71.4 && f1.kg === 69.8, [f0.kg, P.facts(S, D0 - 26).kg, f1.kg]);
  check('each measurement\'s nearest within a week', f0.waist === 84 && f0.armL === 30 && f1.waist === 82.5 && f1.armL === 30.6 && f1.armR === 31.2, [f0, f1]);
  const f2 = P.facts(S, D0 - 14);
  check('none when nothing was logged near that day', f2.kg === null && f2.waist === null && f2.armL === null && f2.armR === null, f2);
  check('a weigh-in four days off doesn\'t count', P.facts(S, D0 - 6).kg === null && P.facts(S, D0 + 1).kg === 69.8);
  check('a state with no logs has none', Object.values(P.facts({}, D0)).every((v) => v === null));
}
{
  const l = await P.list();
  check('front, side and back for everyone; a flexed arm for someone whose goal is arms', P.poses(S, l).map(([k]) => k).join() === 'front,side,back,flex' && P.poses({ profile: { goals: ['legs'] } }, []).map(([k]) => k).join() === 'front,side,back');
  check('or who already has one', P.poses({ profile: { goals: ['legs'] } }, [{ id: 'x', day: D0, pose: 'flex', at: 1 }]).some(([k]) => k === 'flex'));
  const s = P.slot(new Date(2026, 11, 13, 9, 7).getTime()); // a Sunday, 9:07 am
  check('the reminder\'s slot is the photo\'s weekday and time, to the quarter hour', s.wd === 6 && s.min === 9 * 60, s);
  check('held between 8 am and 8 pm', P.slot(new Date(2026, 11, 14, 6, 30).getTime()).min === 480 && P.slot(new Date(2026, 11, 14, 22, 50).getTime()).min === 1200 && P.slot(new Date(2026, 11, 14, 6, 30).getTime()).wd === 0);
}

section('Deleting');
{
  const ok = await P.remove(b.id);
  check('one photo: both its files go, the others stay', ok && !files.has(`${b.id}.jpg`) && !files.has(`${b.id}.t.jpg`) && files.size === 4 && (await P.list()).length === 2);
  check('and the files agree when read again', (await P.list(true)).map((x) => x.id).join() === [a.id, c.id].join());
  check('an id that isn\'t one deletes nothing', (await P.remove('../state.json')) === false && files.size === 4 && !calls.some(([k, id]) => k === 'delete' && id !== b.id && !ID.test(id)));
  const all = await P.clear();
  check('all of them', all && files.size === 0 && (await P.list()).length === 0 && (await P.list(true)).length === 0);
}
{
  await P.add({ day: D0, pose: 'front', full: jpeg(3000, 7), thumb: jpeg(300, 7), at: t0 + 9 });
  await P.add({ day: D0, pose: 'side', full: jpeg(3000, 8), thumb: jpeg(300, 8), at: t0 + 10 });
  ls.set('gh.v1.insights', '{}');
  const n = calls.filter(([k]) => k === 'clear').length;
  GH.store.clear();
  check('Reset everything deletes the photos too, whether or not their part is loaded', files.size === 0 && calls.filter(([k]) => k === 'clear').length === n + 1 && saved[saved.length - 1] === '');
  check('and what was read of them is let go', P.now() === null && (await P.list()).length === 0);
  const src = (await import('node:fs')).readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');
  const clear = (src.match(/function clear\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  check('the reset asks the app\'s files and a browser\'s database both, by name, with no part needed', /b\.photoClear\(\)/.test(clear) && /indexedDB\.deleteDatabase\('gh-photos'\)/.test(clear) && P.DB === 'gh-photos');
}

section('Without anywhere to keep them');
{
  const br = globalThis.AndroidBridge;
  globalThis.AndroidBridge = { save: br.save, load: br.load };
  P.forget();
  check('an app too old for photos (and no database) keeps none and says so', P.can() === false && P.kind() === null && (await P.list()).length === 0 && (await P.add({ day: D0, pose: 'front', full: jpeg(10, 1), thumb: jpeg(10, 1) })) === null && (await P.blob('20801fabcdefgh', false)) === null);
  globalThis.AndroidBridge = br;
  P.forget();
}

done();
