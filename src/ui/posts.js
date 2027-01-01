/* Ready-made posts: a finished picture of a workout, a week, a milestone or a before and after, drawn
 * on a canvas on the phone and handed to the app the person picks (Android's share sheet) or kept in
 * their gallery. There's no account, no server and no feed: a post is a picture, and it leaves only
 * when Share or Save is tapped.
 *
 * - What each post holds is GH.posts' (src/posts.js). This file draws it (GH.postCard.draw) in the
 *   app's look, with the badge card's own pieces (GH.shareCard.kit): square (1080 x 1080) or story
 *   (1080 x 1920), light or dark.
 * - Nothing overflows: every word goes through one pen that makes it fit its box (smaller first,
 *   then cut with an ellipsis) and notes the box it took (the canvas's ghBoxes, which
 *   test/ui-posts.mjs reads), and a list shows the rows there's room for and says how many more.
 * - The composer (U.postCompose): the picture as it will go, what to share, its shape, what it
 *   shows (body weight, measurements and the name are off until turned on), a line of the person's
 *   own, the colours, then Share or Save.
 * In the share card's part (GH.lazy('shareCard')); a before and after reads its two photos through
 * the photos' part.
 */
(function (G) {
  'use strict';
  const GH = G.GH || (G.GH = {});
  const U = GH.ui = GH.ui || {};
  U.act = U.act || {}; U.on = U.on || {};
  const PO = () => GH.posts;
  const K = () => GH.shareCard.kit;
  const doc = G.document;

  // What the posts add to the card's two looks: the accent, the gradient of the app's icon (blue
  // into mint) for numbers and marks, a tile's glass and the hairlines.
  const INK = {
    light: { accent: '#0957cf', a: '#0957cf', b: '#0f8279', tile: 'rgba(255,255,255,0.6)', line: 'rgba(12,13,18,0.1)', faint: 'rgba(12,13,18,0.07)', on: '#ffffff', tag: 'rgba(12,13,18,0.62)' },
    dark: { accent: '#7fb2ff', a: '#58a4ff', b: '#3fd3b8', tile: 'rgba(255,255,255,0.075)', line: 'rgba(255,255,255,0.13)', faint: 'rgba(255,255,255,0.09)', on: '#06121f', tag: 'rgba(0,0,0,0.6)' },
  };
  const MX = 72; // the side margin; what's between is 936 wide
  // Where a shape's content goes: below `top`, above `bottom` (a story keeps clear of what the apps
  // that show one put over its top and bottom), with the app's name at the foot.
  const ROOM = { square: { top: 78, bottom: 1012, k: 1 }, story: { top: 250, bottom: 1650, k: 1.1 } };

  /* ---------------------------------------------------------------- the pen */
  function tools(ctx, L, I, w, k, boxes) {
    const kit = K();
    const IW = w - 2 * MX;
    const font = (size, weight) => `${weight || 400} ${Math.round(size)}px ${kit.FONT}`;
    const grad = (x0, x1) => { const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, I.a); g.addColorStop(1, I.b); return g; };
    // One line that always fits maxW: smaller down to o.min, then cut with an ellipsis. Notes its box.
    function line(str, x, y, o) {
      let size = Math.round(o.size);
      const min = Math.round(o.min || o.size * 0.72);
      const maxW = Math.max(24, o.maxW);
      let t = String(str == null ? '' : str);
      kit.spaced(ctx, o.spacing || 0);
      ctx.font = font(size, o.weight);
      let tw = ctx.measureText(t).width;
      while (tw > maxW && size > min) { size -= 2; ctx.font = font(size, o.weight); tw = ctx.measureText(t).width; }
      let cut = false;
      if (tw > maxW) {
        cut = true;
        while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
        t = `${t.replace(/[\s,.:·]+$/, '')}…`;
        tw = ctx.measureText(t).width;
      }
      const align = o.align || 'left';
      const left = align === 'right' ? x - tw : align === 'center' ? x - tw / 2 : x;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = o.color === 'grad' ? grad(left, left + Math.max(1, tw)) : o.color;
      if (!o.dry) ctx.fillText(t, left, y);
      kit.spaced(ctx, 0);
      if (!o.dry) boxes.push({ text: t, x: left, y: y - size * 0.82, w: tw, h: size * 1.06, maxW, size, cut });
      return { w: tw, size, text: t };
    }
    // Words wrapped at the largest of `sizes` that takes `max` lines or fewer, each line fitted as
    // above. Returns the y under the last line.
    function wrap(str, x, y, o) {
      const sizes = o.sizes || [o.size];
      let use = null;
      for (const s of sizes) {
        ctx.font = font(s, o.weight);
        const ls = kit.lines(ctx, str, o.maxW, 99);
        if (ls.length <= o.max && ls.every((l) => ctx.measureText(l).width <= o.maxW)) { use = { s, ls }; break; }
      }
      if (!use) { const s = sizes[sizes.length - 1]; ctx.font = font(s, o.weight); use = { s, ls: kit.lines(ctx, str, o.maxW, o.max) }; }
      const lh = Math.round(use.s * (o.lh || 1.1));
      let yy = y + use.s * 0.82;
      for (const l of use.ls) { line(l, x, yy, Object.assign({}, o, { size: use.s, min: use.s * 0.6 })); yy += lh; }
      return yy - lh + use.s * 0.3;
    }
    // A glass panel: its shadow, its fill, a fine rim and a lit top edge.
    function glass(x, y, pw, ph, r) {
      ctx.save();
      ctx.shadowColor = L.shadow;
      ctx.shadowBlur = 48;
      ctx.shadowOffsetY = 18;
      kit.roundRect(ctx, x, y, pw, ph, r);
      ctx.fillStyle = L.card;
      ctx.fill();
      ctx.restore();
      kit.roundRect(ctx, x + 1, y + 1, pw - 2, ph - 2, r - 1);
      ctx.lineWidth = 2;
      ctx.strokeStyle = L.rim;
      ctx.stroke();
    }
    function tile(x, y, pw, ph, r) {
      kit.roundRect(ctx, x, y, pw, ph, r);
      ctx.fillStyle = I.tile;
      ctx.fill();
      kit.roundRect(ctx, x + 1, y + 1, pw - 2, ph - 2, r - 1);
      ctx.lineWidth = 2;
      ctx.strokeStyle = L.rim;
      ctx.stroke();
    }

    /* The pieces a layout is made of. Each draws at y and returns the y under it. */
    // The small label of what this is, and its date on the right.
    function head(label, date, y) {
      const by = y + 30 * k;
      const d = date ? line(date, w - MX, by, { size: 30 * k, weight: 500, color: L.label2, maxW: IW * 0.55, align: 'right' }) : { w: 0 };
      line(String(label).toUpperCase(), MX, by, { size: 28 * k, weight: 700, color: I.accent, maxW: IW - d.w - 32, spacing: 4.5 });
      return by + 26 * k;
    }
    // (o.dry: only measured, for a layout that sizes something else by the room its words leave.)
    function title(str, y, o) {
      const x = o && o.center ? w / 2 : MX;
      return wrap(str, x, y, { sizes: (o && o.sizes) || [80 * k, 70 * k, 62 * k, 54 * k], weight: 800, color: L.label, maxW: IW, max: (o && o.max) || 2, align: o && o.center ? 'center' : 'left', lh: 1.08, dry: !!(o && o.dry) });
    }
    // Two or three numbers, each in a tile: a small label over the value and its unit.
    function stats(list, y) {
      const n = Math.max(1, list.length), gap = 20, tw = (IW - gap * (n - 1)) / n, th = 148 * k;
      list.forEach((s, i) => {
        const x = MX + i * (tw + gap);
        tile(x, y, tw, th, 34);
        line(String(s.label).toUpperCase(), x + 28, y + 50 * k, { size: 22 * k, weight: 700, color: L.label2, maxW: tw - 56, spacing: 2.5 });
        // The number is never cut short: it gets smaller first (its unit too, which may be cut).
        const U0 = { size: 30 * k, min: 20 * k, weight: 600, color: L.label2, maxW: tw * 0.36 };
        const u = s.unit ? line(s.unit, 0, 0, Object.assign({ dry: true }, U0)) : { w: 0 };
        const v = line(s.value, x + 28, y + th - 30 * k, { size: 68 * k, min: 22 * k, weight: 800, color: 'grad', maxW: tw - 56 - (u.w ? u.w + 12 : 0) });
        if (s.unit) line(s.unit, x + 28 + v.w + 12, y + th - 30 * k, U0);
      });
      return y + th;
    }
    // A list in a glass panel that ends by `end`: the rows there's room for, and how many more.
    function list(rows, y, end, o) {
      const rh = Math.round(((o && o.row) || 74) * k), pad = 18;
      const room = Math.floor((end - y - 2 * pad) / rh);
      if (room < 1 || !rows.length) return y;
      const c = PO().cap(rows, Math.min(room, (o && o.max) || 99));
      const n = c.rows.length + (c.more ? 1 : 0);
      const ph = n * rh + 2 * pad;
      glass(MX, y, IW, ph, 44);
      let ry = y + pad;
      const x0 = MX + 36, x1 = w - MX - 36;
      c.rows.forEach((r, i) => {
        if (i) { ctx.fillStyle = I.line; ctx.fillRect(x0, ry - 1, x1 - x0, 2); }
        const by = ry + rh / 2 + 12 * k;
        const d = r.detail ? line(r.detail, x1, by, { size: 30 * k, min: 24 * k, weight: 500, color: L.label2, maxW: (x1 - x0) * 0.56, align: 'right' }) : { w: 0 };
        line(r.name, x0, by, { size: 34 * k, min: 28 * k, weight: 600, color: L.label, maxW: x1 - x0 - d.w - (d.w ? 28 : 0) });
        ry += rh;
      });
      if (c.more) {
        // "+3 more" under the rows shown; with room for that line alone, how many there are in all.
        if (c.rows.length) { ctx.fillStyle = I.line; ctx.fillRect(x0, ry - 1, x1 - x0, 2); }
        const noun = (o && o.noun) || ['more', 'more'];
        line(c.rows.length ? `+${c.more} more` : `${c.more} ${c.more === 1 ? noun[0] : noun[1]}`, x0, ry + rh / 2 + 11 * k, { size: 30 * k, weight: 600, color: I.accent, maxW: x1 - x0 });
      }
      return y + ph;
    }
    // A quiet line in the middle (a streak, a weight).
    const note = (str, y, o) => { line(str, w / 2, y + 30 * k, { size: 32 * k, min: 24 * k, weight: 600, color: (o && o.color) || L.label2, maxW: IW, align: 'center' }); return y + 44 * k; };
    // The person's own line, in quotes, two lines at most.
    const quoteH = (str) => { ctx.font = font(36 * k, 600); return Math.min(2, kit.lines(ctx, `“${str}”`, IW - 40, 2).length) * Math.round(36 * k * 1.25) + 6; };
    const quote = (str, y) => wrap(`“${str}”`, w / 2, y, { sizes: [36 * k], weight: 600, color: L.label, maxW: IW - 40, max: 2, align: 'center', lh: 1.25 });
    return { ctx, w, k, IW, L, I, font, grad, line, wrap, glass, tile, head, title, stats, list, note, quote, quoteH, kit };
  }

  /* ---------------------------------------------------------------- the layouts */
  // Each draws its post from y = 0 into a space `avail` high and returns the height it took.
  function drawWorkout(d, m, avail) {
    let y = d.head(m.eyebrow, m.date, 0);
    y = d.title(m.title, y + 14 * d.k);
    y = d.stats(m.stats, y + 34 * d.k);
    const tail = (m.body ? 44 * d.k + 14 : 0) + (m.line ? d.quoteH(m.line) + 26 : 0);
    y = d.list(m.rows, y + 26 * d.k, avail - tail, { max: d.k > 1 ? 10 : 6, noun: ['exercise', 'exercises'] });
    if (m.body) y = d.note(m.body, y + 14);
    if (m.line) y = d.quote(m.line, y + 26);
    return y;
  }
  // A week's seven days: a filled mark for a workout, a ring with a dot for a light day, a quiet
  // disc otherwise (a planned day ahead has a ring; a missed one is a day like any other).
  function days(d, list, y) {
    const { ctx, w, k, I, L } = d;
    const n = list.length, r = 46 * k, gap = (d.IW - n * 2 * r) / (n - 1);
    list.forEach((x, i) => {
      const cx = MX + r + i * (2 * r + gap), cy = y + r;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (x.state === 'work') {
        ctx.fillStyle = d.grad(cx - r, cx + r); ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - 17 * k, cy + 1 * k); ctx.lineTo(cx - 5 * k, cy + 13 * k); ctx.lineTo(cx + 18 * k, cy - 12 * k);
        ctx.lineWidth = 8 * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = I.on; ctx.stroke();
      } else {
        ctx.fillStyle = I.faint; ctx.fill();
        if (x.state === 'light' || x.state === 'plan') {
          ctx.beginPath(); ctx.arc(cx, cy, r - 4 * k, 0, Math.PI * 2);
          ctx.lineWidth = 6 * k; ctx.strokeStyle = x.state === 'light' ? d.grad(cx - r, cx + r) : I.line; ctx.stroke();
        }
        if (x.state === 'light') { ctx.beginPath(); ctx.arc(cx, cy, 9 * k, 0, Math.PI * 2); ctx.fillStyle = d.grad(cx - r, cx + r); ctx.fill(); }
      }
      d.line(x.letter, cx, y + 2 * r + 40 * k, { size: 26 * k, weight: 700, color: x.state === 'work' || x.state === 'light' ? L.label : L.label2, maxW: 2 * r, align: 'center' });
    });
    return y + 2 * r + 50 * k;
  }
  function drawWeek(d, m, avail) {
    const { k, w, L } = d;
    let y = d.head(m.eyebrow, m.date, 0) + 10 * k;
    // The number of workouts, large, with what it counts beside it.
    const big = d.line(m.hero, MX, y + 172 * k, { size: 220 * k, min: 120 * k, weight: 800, color: 'grad', maxW: d.IW * 0.5 });
    const tx = MX + big.w + 30 * k;
    d.line(m.title, tx, y + 104 * k, { size: 76 * k, min: 44 * k, weight: 800, color: L.label, maxW: w - MX - tx });
    d.line(m.sub, tx, y + 156 * k, { size: 34 * k, min: 24 * k, weight: 500, color: L.label2, maxW: w - MX - tx });
    y += 206 * k;
    y = days(d, m.days, y + 20 * k);
    y = d.stats(m.stats, y + 30 * k);
    const tail = (m.body ? 44 * k + 14 : 0) + (m.line ? d.quoteH(m.line) + 26 : 0);
    if (k > 1 && m.rows.length) y = d.list(m.rows, y + 26 * k, avail - tail, { max: 7, noun: ['workout', 'workouts'] });
    if (m.body) y = d.note(m.body, y + 14);
    if (m.line) y = d.quote(m.line, y + 26);
    return y;
  }
  // A milestone's mark: a disc in the icon's gradient inside a soft ring, with a star (a personal
  // best), stacked chevrons (a level up) or an arrow (a heavier weight).
  function emblem(d, kind, cx, cy, r) {
    const { ctx, I } = d;
    const halo = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.9);
    halo.addColorStop(0, I.faint);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.28, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = I.line; ctx.stroke();
    ctx.save();
    ctx.shadowColor = d.L.shadow; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, I.a); g.addColorStop(1, I.b);
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    ctx.fillStyle = I.on; ctx.strokeStyle = I.on; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const s = r / 100;
    if (kind === 'pr') {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? 24 * s : 56 * s; ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * q, cy + 3 * s + Math.sin(a) * q); }
      ctx.closePath(); ctx.lineWidth = 8 * s; ctx.stroke(); ctx.fill();
    } else if (kind === 'level') {
      ctx.lineWidth = 15 * s;
      for (const dy of [-22, 10, 42]) { ctx.beginPath(); ctx.moveTo(cx - 38 * s, cy + (dy + 2) * s); ctx.lineTo(cx, cy + (dy - 30) * s); ctx.lineTo(cx + 38 * s, cy + (dy + 2) * s); ctx.globalAlpha = dy === -22 ? 1 : dy === 10 ? 0.75 : 0.45; ctx.stroke(); }
      ctx.globalAlpha = 1;
    } else {
      ctx.lineWidth = 16 * s;
      ctx.beginPath(); ctx.moveTo(cx, cy + 46 * s); ctx.lineTo(cx, cy - 42 * s); ctx.moveTo(cx - 36 * s, cy - 8 * s); ctx.lineTo(cx, cy - 44 * s); ctx.lineTo(cx + 36 * s, cy - 8 * s); ctx.stroke();
    }
  }
  function drawMilestone(d, m, avail) {
    const { k, w } = d;
    let y = d.head(m.eyebrow, m.date, 0);
    const T = { center: true, max: 3, sizes: [76 * k, 66 * k, 58 * k, 50 * k] };
    const under = [m.sub, m.streak].filter(Boolean).join(' · ');
    // The mark takes the room the words leave: large over a short line, smaller over three.
    const words = d.title(m.title, 0, Object.assign({ dry: true }, T)) + (under ? 60 * k : 0) + (m.line ? 30 * k + d.quoteH(m.line) : 0);
    const r = Math.max(60 * k, Math.min(132 * k, (avail - y - words - 96 * k) / 2.56));
    emblem(d, m.kind, w / 2, y + 52 * k + r * 1.28, r);
    y += 52 * k + r * 2.56 + 44 * k;
    y = d.title(m.title, y, T);
    if (under) y = d.note(under, y + 16 * k);
    if (m.line) y = d.quote(m.line, y + 30 * k);
    return y;
  }
  // A photo filling a rounded box (its middle, a little above centre: heads stay in), with its tag.
  function photo(d, pic, x, y, pw, ph, tag) {
    const { ctx, I, k } = d;
    ctx.save();
    ctx.shadowColor = d.L.shadow; ctx.shadowBlur = 44; ctx.shadowOffsetY = 16;
    d.kit.roundRect(ctx, x, y, pw, ph, 40); ctx.fillStyle = I.faint; ctx.fill();
    ctx.restore();
    ctx.save();
    d.kit.roundRect(ctx, x, y, pw, ph, 40); ctx.clip();
    if (pic) {
      const sw = pic.naturalWidth || pic.width, sh = pic.naturalHeight || pic.height, ar = pw / ph;
      let cw = sw, ch = sh;
      if (sw / sh > ar) cw = sh * ar; else ch = sw / ar;
      ctx.drawImage(pic, (sw - cw) / 2, (sh - ch) * 0.42, cw, ch, x, y, pw, ph);
    }
    ctx.restore();
    // The tag: a dark pill at the photo's foot, whatever the post's colours (it's over a picture).
    const th = 52 * k, tx = x + 16, ty = y + ph - th - 16;
    const t = d.line(tag, 0, 0, { size: 26 * k, min: 20 * k, weight: 700, color: '#ffffff', maxW: pw - 32 - 40, dry: true });
    d.kit.roundRect(ctx, tx, ty, t.w + 40, th, th / 2); ctx.fillStyle = 'rgba(0,0,0,0.58)'; ctx.fill();
    d.line(tag, tx + 20, ty + th / 2 + 9 * k, { size: 26 * k, min: 20 * k, weight: 700, color: '#ffffff', maxW: pw - 32 - 40 });
  }
  function drawPhotos(d, m, avail, pics) {
    const { k, w } = d;
    let y = d.head(m.eyebrow, m.date, 0) + 8 * k;
    const tail = 30 * k + 92 * k + (m.body ? 44 * k + 10 : 0) + (m.line ? d.quoteH(m.line) + 26 : 0);
    const gap = 24, pw = (d.IW - gap) / 2;
    // The photos take the room the words leave: 3:4 on a square, taller on a story, never squat.
    const ph = Math.round(Math.max(pw * 0.92, Math.min(pw * (k > 1 ? 1.72 : 1.3334), avail - y - tail)));
    photo(d, pics && pics.before, MX, y, pw, ph, m.before.label);
    photo(d, pics && pics.after, MX + pw + gap, y, pw, ph, m.after.label);
    y += ph + 30 * k;
    y = d.title(m.title, y, { center: true, max: 1, sizes: [76 * k, 64 * k, 54 * k] });
    if (m.body) y = d.note(m.body, y + 10);
    if (m.line) y = d.quote(m.line, y + 26);
    return y;
  }
  // A route: its line, in the brand's colours, on glass that takes the room the words leave.
  function drawRoute(d, m, avail) {
    const { ctx, k, L, I } = d;
    let y = d.head(m.eyebrow, m.date, 0);
    y = d.title(m.title, y + 14 * k, { max: 2 });
    const tail = 30 * k + 148 * k + 26 * k + (m.line ? d.quoteH(m.line) + 26 : 0);
    const ph = Math.max(300 * k, Math.min(d.IW * 1.05, avail - y - 26 * k - tail)), pad = 56 * k;
    y += 26 * k;
    d.glass(MX, y, d.IW, ph, 48);
    const s = m.shape, z = Math.min((d.IW - 2 * pad) / Math.max(s.w, 0.01), (ph - 2 * pad) / Math.max(s.h, 0.01));
    const ox = MX + (d.IW - s.w * z) / 2, oy = y + (ph - s.h * z) / 2;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const pass of [{ w: 22 * k, c: L.shadow || 'rgba(0,0,0,.12)', a: 0.35 }, { w: 13 * k, c: d.grad(ox, ox + Math.max(1, s.w * z)), a: 1 }]) {
      ctx.globalAlpha = pass.a; ctx.lineWidth = pass.w; ctx.strokeStyle = pass.c;
      for (const l of s.lines) { ctx.beginPath(); l.forEach(([x, q], i) => ctx[i ? 'lineTo' : 'moveTo'](ox + x * z, oy + q * z)); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
    // (Where it starts and ends, only when they're asked for.)
    if (!m.ends) {
      const a = s.lines[0][0], b = s.lines[s.lines.length - 1].slice(-1)[0];
      for (const [p, c] of [[b, L.label], [a, I.b]]) { ctx.beginPath(); ctx.arc(ox + p[0] * z, oy + p[1] * z, 15 * k, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 5 * k; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
    }
    ctx.restore();
    y = d.stats(m.stats, y + ph + 30 * k);
    if (m.line) y = d.quote(m.line, y + 26);
    return y;
  }
  const LAYOUT = { workout: drawWorkout, week: drawWeek, milestone: drawMilestone, photos: drawPhotos, route: drawRoute };

  /* Draws a post into `canvas` (a new one if none). model: one of GH.posts' (workout, week,
   * milestone, photos); o: { shape: 'square' | 'story', theme: 'light' | 'dark', pics: { before,
   * after } (a before and after's two pictures) }. Resolves with the canvas: its ghBoxes are the
   * boxes its words took ({ text, x, y, w, h, maxW, cut }), and its dataset says what it shows. */
  async function draw(model, o, canvas) {
    const kit = K();
    const shape = PO().SHAPES[o.shape] ? o.shape : 'square';
    const { w, h } = PO().SHAPES[shape];
    const room = ROOM[shape];
    const theme = o.theme === 'dark' ? 'dark' : 'light';
    const [logo] = await Promise.all([GH.LOGO ? kit.image(GH.LOGO).catch(() => null) : null, kit.fontsReady()]);
    const cv = canvas || doc.createElement('canvas');
    const L = kit.look(theme), I = INK[theme];
    const boxes = [];
    // The post itself is drawn on a sheet of its own from the top, then set in the room there is: in
    // the middle when it's shorter (a little above it), so a short post isn't stranded at the top.
    const stage = doc.createElement('canvas');
    stage.width = w; stage.height = h;
    const sctx = stage.getContext('2d');
    const footH = 66 * room.k;
    const avail = room.bottom - room.top - footH - 34 * room.k;
    const d = tools(sctx, L, I, w, room.k, boxes);
    const used = Math.min(avail, Math.ceil(LAYOUT[model.layout](d, model, avail, o.pics)));
    const dy = Math.round(room.top + Math.max(0, avail - used) * 0.42);
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.save();
    // The page's glow, a little paler in light than behind the badge's card: here it's the whole
    // picture's ground, with words straight on it.
    kit.backdrop(ctx, theme === 'light' ? Object.assign({}, L, { glow: 0.46 }) : L, w, h);
    ctx.drawImage(stage, 0, dy);
    for (const b of boxes) b.y += dy;
    // The foot: the app's mark and name, and who it's by when the person turned that on.
    const f = tools(ctx, L, I, w, room.k, boxes);
    const fy = room.bottom - footH, ls = Math.round(60 * room.k);
    if (logo) { ctx.save(); kit.roundRect(ctx, MX, fy + (footH - ls) / 2, ls, ls, ls * 0.27); ctx.clip(); ctx.drawImage(logo, MX, fy + (footH - ls) / 2, ls, ls); ctx.restore(); }
    const who = model.by ? f.line(model.by, w - MX, fy + footH / 2 + 11 * room.k, { size: 30 * room.k, weight: 600, color: L.label2, maxW: f.IW * 0.42, align: 'right' }) : { w: 0 };
    f.line('Gradient Health', MX + (logo ? ls + 20 : 0), fy + footH / 2 + 12 * room.k, { size: 34 * room.k, weight: 700, color: L.label, maxW: f.IW - (logo ? ls + 20 : 0) - who.w - 30 });
    ctx.restore();
    cv.ghBoxes = boxes;
    cv.dataset.layout = model.layout;
    cv.dataset.shape = shape;
    cv.dataset.theme = theme;
    return cv;
  }
  GH.postCard = { draw, ROOM, MX };

  /* ---------------------------------------------------------------- saving a picture */
  const toBlob = (cv) => new Promise((ok) => cv.toBlob(ok, 'image/png'));
  const toB64 = (blob) => new Promise((ok, no) => { const r = new G.FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  // Whether a picture can be kept on this phone: the app on Android 10 and newer (its gallery, with
  // no permission), or a browser (a download).
  U.imageSaveCan = () => {
    const b = G.AndroidBridge;
    if (!b) return true;
    try { return !!(b.imageSave && b.imageSaveSupported && b.imageSaveSupported()); } catch (e) { return false; }
  };
  // Keeps a picture (a PNG or JPEG Blob) under `name`. Resolves true once it's kept.
  U.imageSave = async (blob, name) => {
    const file = /^[\w.-]{1,80}\.(png|jpg)$/.test(name || '') ? name : 'gradient-health.png';
    const b = G.AndroidBridge;
    try {
      if (b) return !!(b.imageSave && b.imageSave(await toB64(blob), file));
      const url = G.URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = url; a.download = file; a.rel = 'noopener';
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => G.URL.revokeObjectURL(url), 30000);
      return true;
    } catch (e) { return false; }
  };

  /* ---------------------------------------------------------------- the composer */
  // The two photos a before and after starts from: the first and the last of the pose with the
  // longest stretch between them (front first when it's a tie).
  function pairOf(list) {
    let best = null;
    for (const [pose] of GH.photos.POSES) {
      const set = GH.photos.byPose(list, pose);
      if (set.length < 2) continue;
      const span = set[set.length - 1].day - set[0].day;
      if (!best || span > best.span) best = { a: set[0], b: set[set.length - 1], span };
    }
    return best;
  }
  /* o: { from: 'workout' (the finish screen) | 'progress' | 'photos' (compare, with a and b: two
   * photo ids) | 'activity' (its summary, with act: its id), layout? }. Opens the composer, or says there's nothing to share yet. */
  U.postCompose = (o) => {
    const S = U.S;
    const from = (o && o.from) || 'progress';
    if (!S || !S.profile || !PO()) return null;
    const day = U.today();
    const cur = String(GH.platform && GH.platform.currentTheme ? GH.platform.currentTheme() : '').startsWith('dark') ? 'dark' : 'light';
    const src = { entry: null, weekDay: PO().weekDay(S, day), mile: null, pair: null, pics: null, act: o && o.act && GH.activity ? GH.activity.get(S, o.act) : null };
    src.entry = PO().lastWorkout(S, day);
    // From the finish screen, a milestone is this workout's own when it brought one.
    const miles = PO().milestones(S);
    src.mile = (from === 'workout' && src.entry && miles.find((x) => x.day === src.entry.day)) || miles[0] || null;
    const st = { layout: null, shape: 'square', theme: cur, opt: PO().defaults(), busy: false };
    const layouts = () => PO().available(S, day, from, { entry: src.entry, pairs: !!src.pair, act: src.act });
    const names = () => layouts().map((k) => PO().LAYOUTS.find(([x]) => x === k));
    const model = () => {
      const x = st.opt;
      if (st.layout === 'workout') return PO().workout(S, src.entry, x);
      if (st.layout === 'week') return PO().week(S, src.weekDay, x);
      if (st.layout === 'milestone') return PO().milestone(S, src.mile, x);
      if (st.layout === 'route') return PO().route(S, src.act, x);
      return src.pair ? PO().photos(S, src.pair.a, src.pair.b, x) : null;
    };
    const pick = () => { const l = layouts(); st.layout = o && o.layout && l.includes(o.layout) ? o.layout : l.includes(st.layout) ? st.layout : l[0] || null; };
    pick();
    const wantsPhotos = from === 'photos' || (o && o.layout === 'photos');
    if (!st.layout && !wantsPhotos) { U.toast('Nothing to share yet', 'neutral', 'Finish a workout and you can share it from here.'); return null; }

    const note = () => (st.layout === 'route'
      ? `A route can show where you live. There's no map${st.opt.place ? '' : ' and no place name'} on it${st.opt.ends ? ', and its first and last stretch are left off' : ''}. Only this picture goes, and only when you tap Share or Save.`
      : 'Only this picture goes, and only when you tap Share or Save. Your body weight, measurements and name stay off unless you turn them on.');
    const body = () => {
      const m = st.layout ? model() : null;
      const sz = PO().SHAPES[st.shape];
      const ls = names();
      return `<div class="sheet-pad po-compose">
          <div class="po-preview" data-key="preview" data-shape="${st.shape}" data-theme-card="${st.theme}"><canvas class="po-canvas" width="${sz.w}" height="${sz.h}" role="img" aria-label="${U.esc(m ? m.alt : 'Your post')}"></canvas></div>
          ${ls.length > 1 ? U.choice('poLayout', ls, st.layout, 'What to share', ' data-on="poLayout" data-hscroll') : ''}
          ${U.choice('poShape', Object.keys(PO().SHAPES).map((k) => [k, PO().SHAPES[k].name]), st.shape, 'Shape', ' data-on="poShape"')}
          <ul class="rf-list po-opts" data-key="opts-${st.layout}">${PO().switches(S, st.layout, { act: src.act }).map(([k, label]) => U.sw(label, !!st.opt[k], `data-on="poOpt" data-k="${k}"`)).join('')}</ul>
          <div class="rf-field" data-key="line"><label class="rf-field-label" for="poLine">A line of your own (optional)</label><div class="rf-field-control"><input class="rf-input" id="poLine" type="text" maxlength="${PO().LINE_MAX}" autocomplete="off" enterkeyhint="done" placeholder="Felt strong today" value="${U.esc(st.opt.line)}"></div></div>
          ${U.choice('poTheme', [['light', 'Light'], ['dark', 'Dark']], st.theme, 'Colours', ' data-on="poTheme"')}
          <p class="t-footnote rf-muted po-note" data-key="note">${note()}</p>
          <div class="po-actions" data-key="acts">${U.imageSaveCan() ? `<button type="button" class="rf-btn" data-variant="gray" data-size="lg" data-act="poSave">${U.icon('download')}Save</button>` : ''}<button type="button" class="rf-btn rf-glass" data-variant="tinted" data-size="lg" data-act="poShare">${U.icon('share')}Share</button></div>
        </div>`;
    };
    let drawing = Promise.resolve();
    let ctl = null;
    const canvasEl = () => ctl.el.querySelector('.po-canvas');
    // The before and after's two pictures, read once per pair.
    const pics = async () => {
      if (st.layout !== 'photos' || !src.pair) return null;
      const key = `${src.pair.a.id}|${src.pair.b.id}`;
      if (!src.pics || src.pics.key !== key) {
        await GH.lazy('photos');
        // (Locked, they're opened first. Not opened, the post is of something else, or there's none.)
        if (!(await U.photosOpen())) { src.pair = null; if (ctl.closed) return null; if (layouts().length) { st.layout = null; pick(); render(); } else ctl.close('cancel'); return null; }
        const [before, after] = await Promise.all([U.photoImage(src.pair.a.id), U.photoImage(src.pair.b.id)]);
        src.pics = { key, before, after };
      }
      return src.pics;
    };
    const redraw = () => {
      drawing = drawing.then(async () => {
        const cv = ctl && !ctl.closed ? canvasEl() : null;
        const m = cv && st.layout ? model() : null;
        if (!m) return;
        await draw(m, { shape: st.shape, theme: st.theme, pics: await pics() }, cv);
        cv.setAttribute('aria-label', m.alt);
      }).catch((e) => { if (G.console) G.console.error(e); });
      return drawing;
    };
    // The layouts' row scrolls sideways on a small phone: the one picked stays in sight.
    const showPicked = () => {
      const chip = ctl && ctl.el.querySelector('.gh-chipseg[data-hscroll] > [aria-checked="true"]');
      if (!chip) return;
      const rail = chip.parentElement, pad = 16;
      const from = chip.offsetLeft - pad, to = chip.offsetLeft + chip.offsetWidth + pad - rail.clientWidth;
      if (rail.scrollLeft > from) rail.scrollLeft = Math.max(0, from);
      else if (rail.scrollLeft < to) rail.scrollLeft = to;
    };
    const render = () => { if (!ctl || ctl.closed) return; U.morph(ctl.body, body()); redraw(); showPicked(); };
    ctl = U.sheet({ title: 'Share', size: 'full', cls: 'po-sheet', body: body(), onClose: () => { if (U.photosClose) U.photosClose(); }, after: () => setTimeout(() => { redraw(); showPicked(); }, 0) });
    // Two photos of one pose make a before and after: looked for once the sheet is up (the photos'
    // part may still be loading), or the two that compare was showing.
    (async () => {
      try {
        await GH.lazy('photos');
        const list = await GH.photos.list();
        const a = o && o.a ? list.find((x) => x.id === o.a) : null, b = o && o.b ? list.find((x) => x.id === o.b) : null;
        src.pair = a && b && a.id !== b.id ? { a, b } : pairOf(list);
      } catch (e) { src.pair = null; }
      if (ctl.closed) return;
      if (!src.pair && !st.layout) { ctl.close('cancel'); U.toast('Nothing to share yet', 'neutral', 'Two photos of the same pose make a before and after.'); return; }
      if (src.pair) { pick(); render(); }
    })();
    ctl.el.addEventListener('input', (e) => {
      if (!e.target || e.target.id !== 'poLine') return;
      st.opt.line = PO().cleanLine(e.target.value);
      clearTimeout(st.typing);
      st.typing = setTimeout(redraw, 160);
    });
    U.on.poLayout = (el, ev, v) => { if (layouts().includes(v)) { st.layout = v; render(); } };
    U.on.poShape = (el, ev, v) => { if (PO().SHAPES[v]) { st.shape = v; render(); } };
    U.on.poTheme = (el, ev, v) => { st.theme = v === 'dark' ? 'dark' : 'light'; const box = ctl.el.querySelector('.po-preview'); if (box) box.setAttribute('data-theme-card', st.theme); redraw(); };
    U.on.poOpt = (el, ev, v) => { const k = el.dataset.k; if (k in st.opt && k !== 'line') { st.opt[k] = !!v; redraw(); const p = ctl.el.querySelector('.po-note'); if (p) p.textContent = note(); } };
    // The picture as the preview shows it, drawn afresh, as a PNG.
    const picture = async () => { clearTimeout(st.typing); await redraw(); return toBlob(canvasEl()); };
    const fileName = () => `gradient-health-${st.layout}-${st.shape}.png`;
    U.act.poShare = async () => {
      if (st.busy || !st.layout) return;
      st.busy = true;
      try {
        const m = model();
        const blob = await picture();
        const ok = blob && GH.platform && GH.platform.shareImage ? await GH.platform.shareImage(await toB64(blob), m.text, fileName()) : false;
        if (ok) {
          U.haptic('send');
          if (!ctl.closed) ctl.close('ok');
        } else if (ok === false) U.toast('Couldn\'t share the picture', 'caution', 'Try again in a moment.');
        // null: the share sheet was closed without sharing, so the composer simply stays.
      } catch (e) {
        if (G.console) G.console.error(e);
        U.toast('Couldn\'t share the picture', 'caution');
      } finally { st.busy = false; }
    };
    U.act.poSave = async () => {
      if (st.busy || !st.layout) return;
      st.busy = true;
      try {
        const blob = await picture();
        if (blob && await U.imageSave(blob, fileName())) { U.haptic('save'); U.toast(G.AndroidBridge ? 'Saved to your gallery' : 'Saved', 'positive'); } else U.toast('Couldn\'t save the picture', 'caution', 'Try again in a moment.');
      } catch (e) {
        if (G.console) G.console.error(e);
        U.toast('Couldn\'t save the picture', 'caution');
      } finally { st.busy = false; }
    };
    return ctl;
  };
})(typeof window !== 'undefined' ? window : globalThis);
