/* Sharing a plan, the parts only the plans' screens ask for (on GH.customPlan; planUi in
 * scripts/build.mjs, after src/plancode.js; a Node script or test loads it after src/customplan.js).
 * test/customplan.mjs covers them.
 *
 * - readShared(): the plan in whatever someone pasted or shared to the app: a code, or a whole chat
 *   message with one in it (quotes, line breaks, words around it, two plans). A link works too: the
 *   app's own, and the web links 1.14 and 1.15 made, which are read for good.
 * - message(): the words Share sends: a short line, how to add the plan, and the plan's code.
 * - shareId(): a plan's share id (plan.sid), eight random characters made the first time it's shared
 *   and kept by every copy. A QR code carries it after the days, where 1.14 and 1.15 read past it;
 *   a plan code can't (format 1 is fixed for good).
 * - match(), whatChanged(), applyUpdate(), undoUpdate(): a newer version of a plan someone already has.
 *   The rule: the same share id is the same plan, whatever it's called now; without one on both
 *   sides, it's a plan someone shared with you under the same name, from the same sender when both
 *   say who (a code never does). Updating replaces the days and exercises and keeps the rest: the
 *   plan's own id (so everything logged with it stays as it is), its name, its weekdays when it has
 *   as many days as before, its progress (S.planProg) for the exercises that stay, and its place in
 *   the week.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const C = () => GH.customPlan;
  const B = () => GH.brain;
  const M = () => GH.moves;
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

  /* ================================================================== the share id */
  function shareId(plan) {
    if (!plan) return null;
    if (!plan.sid) {
      const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
      const b = new Uint8Array(8);
      if (G.crypto && G.crypto.getRandomValues) G.crypto.getRandomValues(b);
      else for (let i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
      plan.sid = Array.from(b, (v) => abc[v % 36]).join('');
    }
    return plan.sid;
  }

  /* ================================================================== the words Share sends */
  // o: { code, from (the sharer's first name, or ''), day (one workout, not a whole plan) }. Short,
  // with the code on a line of its own at the end: readShared() finds it in the whole message, so
  // the person it's sent to copies the message, or shares it to the app, and never picks the code out.
  function message(plan, o) {
    const what = o.day ? 'workout' : 'workout plan';
    const who = o.from ? `${o.from} shared a ${what} with you` : `Here's a ${what} for you`;
    return `${who}: ${plan.name} (${C().summary(plan)}).\nShare this message to Gradient Health, or copy it and tap Paste in Your plans.\n${o.code}`;
  }

  /* ================================================================== a plan out of any text */
  const MAX_TEXT = 16000, MAX_FOUND = 8, MAX_JOINS = 12;
  // A link with a plan's data: the app's own (what a QR code holds), an Android intent link, or a
  // web link as 1.14 and 1.15 made them (any host), up to the end of the data. %23 is a # some apps
  // write out.
  const LINKS = /(?:https?:\/\/[^\s#<>"']*?\/p\/?(?:index\.html)?(?:#|%23)(?:d=)?|(?:gradienthealth|intent):\/\/plan\/?\?(?:[^\s#]*?&)?d=)([A-Za-z0-9_-]{8,})/gi;
  // Something that starts the way a code does: GH and the format's digit.
  const CODEISH = /(^|[^0-9A-Za-z])G[\s-]*H[\s-]*[0-9]/i;
  // The pieces a line break or a space cut off the end of a link's data, in order.
  function tails(rest) {
    const out = [];
    let s = rest;
    for (let m; out.length < MAX_JOINS && (m = /^\s+([A-Za-z0-9_-]+)/.exec(s));) { out.push(m[1]); s = s.slice(m[0].length); }
    return out;
  }
  function candidates(s) {
    const found = [];
    LINKS.lastIndex = 0;
    for (let m; found.length < MAX_FOUND && (m = LINKS.exec(s));) found.push({ at: m.index, kind: 'link', data: m[1], tails: tails(s.slice(m.index + m[0].length)) });
    for (const c of GH.planCode.findAll(s)) if (found.length < MAX_FOUND * 2) found.push({ at: c.at, kind: 'code', code: c.code });
    return found.sort((a, b) => a.at - b.at);
  }
  async function open(c) {
    if (c.kind === 'code') return Object.assign(GH.planCode.fromCode(c.code), { src: c.code });
    // A link's data as it stands, then with the pieces after it joined on (a chat that wrapped it):
    // only the whole of it unpacks.
    let data = c.data, first = null;
    for (let k = 0; ; k++) {
      try { return Object.assign(await C().decode(C().appLink(data)), { src: C().appLink(data) }); } catch (e) {
        first = first || e;
        if (k >= c.tails.length || (e && (e.code === 'newer' || e.code === 'unsupported'))) throw first;
        data += c.tails[k];
      }
    }
  }
  // A plan as it shows: its name, its weekdays, each day by the name it goes by and its exercises. (A
  // code leaves out a day's title when it's what the app would call the day anyway, so the same plan
  // from a QR code and from a plan code differ in that and in nothing anyone sees.)
  const shown = (p) => JSON.stringify([p.name, p.weekdays, p.days.map((d, i) => [C().titleOf(p, i), d.items])]);
  // { plan, report, code?, src, more } or an Error as decode() gives them. src: the code or the link
  // it was read from, as the app writes it. more: how many other plans the text holds (the first one
  // in it is the one returned; the same plan as a link and as a code counts once, and reads as the
  // link, which also holds the note and who sent it). An error's .none says the text holds nothing
  // that looks like a plan at all.
  async function readShared(text) {
    let s = String(text == null ? '' : text).slice(0, MAX_TEXT).trim();
    let found = candidates(s);
    // A link inside another link (a chat's redirect), written out in %XX.
    if (!found.length && /%2F/i.test(s)) {
      s = s.replace(/%([0-7][0-9A-Fa-f])/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
      found = candidates(s);
    }
    const plans = [];
    let err = null;
    for (const c of found) {
      let got;
      try { got = await open(c); } catch (e) { err = err || (e && e.code ? e : C().codeError('broken')); continue; }
      const fp = shown(got.plan);
      const at = plans.findIndex((p) => p.fp === fp);
      if (at < 0) plans.push({ fp, got, kind: c.kind });
      else if (plans[at].kind === 'code' && c.kind === 'link') plans[at] = { fp, got, kind: c.kind };
    }
    if (plans.length) return Object.assign(plans[0].got, { more: plans.length - 1 });
    // Nothing whole in it: a code typed by hand (without its GH, or not all there yet), or no plan.
    try { return Object.assign(await C().decode(s), { src: s, more: 0 }); } catch (e) {
      if (!e || !e.code) throw e;
      if (err) throw err;
      e.none = !CODEISH.test(s) && (e.code === 'broken' || e.code === 'typo');
      throw e;
    }
  }

  /* ================================================================== a newer version of a plan */
  const nameKey = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const movesOf = (p) => { const out = []; for (const d of p.days) for (const it of d.items) if (!out.includes(it.move)) out.push(it.move); return out; };
  // How much of the smaller plan's exercises the other one has too (0 to 1).
  function overlap(a, b) {
    const x = movesOf(a), y = movesOf(b);
    return x.filter((id) => y.includes(id)).length / Math.max(1, Math.min(x.length, y.length));
  }
  // The plan of theirs an incoming one is a newer version of: { plan, by: 'id' | 'name' } or null.
  // Among several, the one changed last.
  function match(S, plan) {
    if (!plan) return null;
    const mine = C().list(S);
    const newest = (a) => a.slice().sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0))[0];
    if (plan.sid) {
      const same = mine.filter((p) => p.sid === plan.sid);
      if (same.length) return { plan: newest(same), by: 'id' };
    }
    const key = nameKey(plan.name);
    const named = mine.filter((p) => p.source === 'shared' && nameKey(p.name) === key
      // Two share ids that differ are two plans, whatever they're called.
      && !(p.sid && plan.sid)
      && (!p.from || !plan.from || nameKey(p.from) === nameKey(plan.from))
      // "My plan" is what any plan nobody named is called: it also has to look like the same plan.
      && (key !== 'my plan' || overlap(p, plan) >= 0.5));
    return named.length ? { plan: newest(named), by: 'name' } : null;
  }

  const setsWord = (n) => `${n} ${n === 1 ? 'set' : 'sets'}`;
  const amountOf = (it) => (it.secs != null ? it.secs : it.reps);
  const restOf = (it) => (it.rest == null ? 'automatic' : it.rest === 0 ? 'none' : `${it.rest} s`);
  // What's different about one exercise, in words ("4 sets of 12 reps, was 3 sets of 10 reps"), or ''.
  function changed(a, b) {
    const sets = a.sets !== b.sets, amt = amountOf(a) !== amountOf(b);
    const bits = [];
    if (sets && amt) bits.push(`${setsWord(b.sets)} of ${C().amountText(b)}, was ${setsWord(a.sets)} of ${C().amountText(a)}`);
    else if (sets) bits.push(`${setsWord(b.sets)}, was ${a.sets}`);
    else if (amt) bits.push(`${C().amountText(b)}, was ${b.secs != null ? `${amountOf(a)} s` : amountOf(a)}`);
    if ((a.rest == null ? null : a.rest) !== (b.rest == null ? null : b.rest)) bits.push(`rest ${restOf(b)}, was ${restOf(a)}`);
    return bits.join('; ');
  }
  // Which of the old plan's days each new day is: the one it shares the most exercises with (the
  // same place first among equals). Two days with nothing in common in the same place are that day
  // rewritten.
  function pairDays(old, next) {
    const shared = (a, b) => { const left = b.items.map((x) => x.move); let n = 0; for (const it of a.items) { const k = left.indexOf(it.move); if (k >= 0) { left.splice(k, 1); n++; } } return n; };
    const cand = [];
    old.days.forEach((a, i) => next.days.forEach((b, j) => { const s = shared(a, b); if (s) cand.push({ i, j, s }); }));
    cand.sort((x, y) => y.s - x.s || Math.abs(x.i - x.j) - Math.abs(y.i - y.j) || x.i - y.i);
    const toOld = new Map(), taken = new Set(), rewritten = new Set();
    for (const c of cand) if (!taken.has(c.i) && !toOld.has(c.j)) { taken.add(c.i); toOld.set(c.j, c.i); }
    next.days.forEach((d, j) => { if (!toOld.has(j) && j < old.days.length && !taken.has(j)) { taken.add(j); toOld.set(j, j); rewritten.add(j); } });
    return { toOld, taken, rewritten };
  }
  // What a newer version changes, in plain words: { lines: [{ kind, text }], same }. kind: 'add',
  // 'remove' or 'change' (for the mark beside it). Days are numbered as the newer version has them.
  // The name and the weekdays aren't compared: an update leaves them as they are (when the number
  // of days changes, the lines about the days say so).
  function whatChanged(old, next) {
    const c = C();
    const name = (id) => (own(M().MOVES, id) ? M().MOVES[id].name : 'An exercise');
    const many = old.days.length > 1 || next.days.length > 1;
    const count = (d) => `${d.items.length} ${d.items.length === 1 ? 'exercise' : 'exercises'}`;
    const { toOld, taken, rewritten } = pairDays(old, next);
    const days = [], adds = [], rems = [], changes = [], rest = [];
    next.days.forEach((d, j) => {
      if (!toOld.has(j)) { days.push({ kind: 'add', text: `Day ${j + 1} is new: ${c.titleOf(next, j)}, ${count(d)}.` }); return; }
      if (rewritten.has(j)) { days.push({ kind: 'change', text: `Day ${j + 1} is all new: ${c.titleOf(next, j)}, ${count(d)}.` }); return; }
      const i = toOld.get(j), o = old.days[i];
      const used = new Set(), order = [];
      d.items.forEach((it) => {
        const q = o.items.findIndex((x, k) => !used.has(k) && x.move === it.move);
        if (q < 0) { adds.push({ move: it.move, day: j }); return; }
        used.add(q); order.push(q);
        const t = changed(o.items[q], it);
        if (t) changes.push({ kind: 'change', text: `${name(it.move)}${many ? ` on day ${j + 1}` : ''}: ${t}.` });
      });
      o.items.forEach((x, k) => { if (!used.has(k)) rems.push({ move: x.move, day: j }); });
      if (order.some((q, k) => k && q < order[k - 1])) rest.push({ kind: 'change', text: many ? `Day ${j + 1} is in a new order.` : 'The exercises are in a new order.' });
      if (c.titleOf(old, i) !== c.titleOf(next, j) && (o.title || d.title)) rest.push({ kind: 'change', text: `Day ${j + 1} is now called ${c.titleOf(next, j)}.` });
    });
    old.days.forEach((o, i) => { if (!taken.has(i)) days.push({ kind: 'remove', text: `Day ${i + 1} (${c.titleOf(old, i)}) is gone.` }); });
    // An exercise taken out of one day and put into another has moved.
    const moved = [];
    for (let k = adds.length - 1; k >= 0; k--) {
      const r = rems.findIndex((x) => x.move === adds[k].move && x.day !== adds[k].day);
      if (r < 0) continue;
      moved.unshift({ kind: 'change', text: `${name(adds[k].move)} moved from day ${rems[r].day + 1} to day ${adds[k].day + 1}.` });
      rems.splice(r, 1); adds.splice(k, 1);
    }
    const where = (x, word) => (many ? ` ${word} day ${x.day + 1}` : '');
    // The days kept, in another order (a day put in or taken out moves the rest without that).
    const kept = next.days.map((d, j) => (toOld.has(j) ? toOld.get(j) : -1)).filter((i) => i >= 0);
    const lines = days
      .concat(adds.map((x) => ({ kind: 'add', text: `${name(x.move)} added${where(x, 'to')}.` })))
      .concat(rems.map((x) => ({ kind: 'remove', text: `${name(x.move)} removed${where(x, 'from')}.` })))
      .concat(moved, changes, rest);
    if (kept.some((i, k) => k && i < kept[k - 1])) lines.push({ kind: 'change', text: 'The days are in a new order.' });
    if (next.note && next.note !== (old.note || '')) lines.push({ kind: 'change', text: 'The note changed.' });
    return { lines, same: !lines.length };
  }

  const isPlanEvent = (e) => !!e && e.type === 'plan';
  // Progress on an exercise whose numbers the update changed: the weight it had reached goes with it
  // (the reps start from what the newer version says). An entry in the book is a move as it was
  // done, from the numbers it had: the plan's own move, or the one that stood in for it.
  function carry(book, old, next) {
    const MV = M().MOVES, c = C();
    const items = (p) => p.days.reduce((a, d) => a.concat(d.items), []);
    const was = items(old), now = items(next);
    const named = new Set(was.map((it) => it.move));
    const base = (it, m) => { try { return c.baseFor(it, m); } catch (e) { return NaN; } };
    for (const key of Object.keys(book)) {
      const cut = key.lastIndexOf(':'), id = key.slice(0, cut), from = Number(key.slice(cut + 1));
      const m = own(MV, id) ? MV[id] : null;
      const st = book[key];
      if (!m || !st || typeof st !== 'object') continue;
      const its = was.filter((it) => (named.has(id) ? it.move === id : own(MV, it.move) && MV[it.move].group === m.group) && base(it, m) === from);
      const stay = now.filter((it) => its.some((o) => o.move === it.move));
      if (!stay.length || stay.some((it) => base(it, m) === from)) continue; // gone, or asked for as it was
      for (const it of stay) {
        const to = base(it, m), k2 = `${id}:${to}`;
        if (!Number.isFinite(to) || book[k2]) continue;
        book[k2] = Object.assign({ reps: to, short: 0 }, st.kg != null ? { kg: st.kg } : null, st.w != null ? { w: st.w } : null, st.n ? { n: st.n } : null, st.last != null ? { last: st.last } : null);
      }
    }
  }
  // Where the week has got to with a plan in use: { from, behind }. from: the day a change to its
  // shape would start (today, or tomorrow once today's workout is done or under way); behind: how
  // many of its workouts this week are already behind that day (done, missed for good, or before
  // it). A plan that isn't the one in use has no place: { from: day, behind: 0 }.
  function weekPlace(S, id, day) {
    if (S.activePlan !== id) return { from: day, behind: 0 };
    const from = C().startDay(S, day);
    const week = (B().calendar(S, day).weeks || {})[B().weekStart(from)];
    return { from, behind: week ? week.sessions.filter((x) => x.custom === id && (x.done || x.dropped || x.day < from)).length : 0 };
  }
  // Brings a plan of theirs up to a newer version of it (day: today). Returns { plan, token }, the
  // token for undoUpdate(), or null.
  function applyUpdate(S, id, incoming, day) {
    const c = C(), plan = c.get(S, id);
    if (!plan || plan.deleted || !incoming || !Array.isArray(incoming.days) || !incoming.days.length) return null;
    c.ensure(S);
    const old = copy(plan);
    const token = { id, plan: old, prog: S.planProg[id] ? copy(S.planProg[id]) : null, events: S.events.filter(isPlanEvent).map(copy), active: S.activePlan };
    const { from, behind } = weekPlace(S, id, day);
    const sameDays = incoming.days.length === plan.days.length;
    c.update(S, id, (p) => {
      p.days = incoming.days.map((d) => ({ title: d.title || '', items: copy(d.items) }));
      // Their own weekdays stand while the plan has as many days; otherwise the newer version's.
      if (!sameDays) p.weekdays = incoming.weekdays ? incoming.weekdays.slice() : null;
      if (incoming.note) p.note = incoming.note;
      if (incoming.from && p.source === 'shared') p.from = incoming.from;
      if (incoming.sid) p.sid = incoming.sid;
    }, day);
    // A new shape that starts part-way through the week carries on from the day the week had
    // reached, not from day 1 again (customplan.js planWeek reads e.i).
    if (behind > 0) {
      const e = c.eventAt(S, from);
      const isNew = e && e.id === id && e.day === from && !token.events.some((x) => JSON.stringify(x) === JSON.stringify(e));
      if (isNew && !e.wd && from > B().weekStart(from)) e.i = Math.min(behind, 5);
    }
    if (S.planProg[id]) carry(S.planProg[id], old, plan);
    return { plan, token };
  }
  function undoUpdate(S, token) {
    const c = C(), plan = token ? c.get(S, token.id) : null;
    if (!plan) return null;
    Object.keys(plan).forEach((k) => { delete plan[k]; });
    Object.assign(plan, copy(token.plan));
    if (token.prog) S.planProg[token.id] = copy(token.prog); else delete S.planProg[token.id];
    S.events = S.events.filter((e) => !isPlanEvent(e)).concat(token.events.map(copy));
    S.activePlan = token.active;
    return plan;
  }

  const api = { shareId, message, readShared, match, whatChanged, weekPlace, applyUpdate, undoUpdate };
  GH.planShare = api;
  if (C()) Object.assign(C(), api);
})(typeof window !== 'undefined' ? window : globalThis);
