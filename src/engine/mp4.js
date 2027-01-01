/* A small MP4 reader: one video track's samples, in the order they're decoded, and what a decoder needs
 * to be told about them. Enough for the rendered clips (figclip.js decodes them itself) and for the
 * test that checks them (test/media.mjs).
 */

// bytes: the whole file (Uint8Array). { codec, w, h, desc, n, samples: [{ i (its place in the order
// they're shown), key, at, size }] }, or an Error thrown for anything that isn't that.
export function demux(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = (p) => String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
  // The boxes between two places: { type: [[from, to] of its contents, …] }.
  const boxes = (from, to) => {
    const out = {};
    for (let p = from; p + 8 <= to;) {
      let size = v.getUint32(p), head = 8;
      if (size === 1) { size = Number(v.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = to - p;
      if (size < head || p + size > to) break;
      (out[name(p + 4)] = out[name(p + 4)] || []).push([p + head, p + size]);
      p += size;
    }
    return out;
  };
  const inside = (box, ...path) => path.reduce((b, k) => { const x = boxes(b[0], b[1])[k]; if (!x) throw new Error(`mp4: no ${k}`); return x[0]; }, box);
  const moov = boxes(0, bytes.length).moov;
  if (!moov) throw new Error('mp4: no moov');
  const trak = (boxes(...moov[0]).trak || []).find((t) => name(inside(t, 'mdia', 'hdlr')[0] + 8) === 'vide');
  if (!trak) throw new Error('mp4: no video');
  const table = boxes(...inside(trak, 'mdia', 'minf', 'stbl'));
  const get = (k) => (table[k] ? table[k][0][0] : 0);

  // What it's coded with.
  const entry = get('stsd') + 8, kind = name(entry + 4);
  const w = v.getUint16(entry + 32), h = v.getUint16(entry + 34);
  const conf = boxes(entry + 86, entry + v.getUint32(entry));
  const hx = (x) => x.toString(16).padStart(2, '0'), two = (x) => String(x).padStart(2, '0');
  let codec = null, desc = null;
  if (conf.avcC) {
    const [a, b] = conf.avcC[0];
    desc = bytes.slice(a, b);
    codec = `${kind}.${hx(desc[1])}${hx(desc[2])}${hx(desc[3])}`;
  } else if (conf.av1C) {
    const [a] = conf.av1C[0], x = bytes[a + 1], y = bytes[a + 2];
    codec = `av01.${x >> 5}.${two(x & 31)}${y & 128 ? 'H' : 'M'}.${y & 64 ? (y & 32 ? '12' : '10') : '08'}`;
  } else if (conf.vpcC) {
    const [a] = conf.vpcC[0];
    codec = `${kind}.${two(bytes[a + 4])}.${two(bytes[a + 5])}.${two(bytes[a + 6] >> 4)}`;
  } else throw new Error(`mp4: ${kind}?`);

  // Where each sample is, when it's shown, and which ones stand alone.
  const sz = get('stsz'), same = v.getUint32(sz + 4), n = v.getUint32(sz + 8);
  const size = (i) => same || v.getUint32(sz + 12 + i * 4);
  const big = !get('stco'), co = get(big ? 'co64' : 'stco'), sc = get('stsc');
  const chunk = (i) => (big ? Number(v.getBigUint64(co + 8 + i * 8)) : v.getUint32(co + 8 + i * 4));
  const keys = new Set();
  const ss = get('stss');
  if (ss) for (let i = 0; i < v.getUint32(ss + 4); i++) keys.add(v.getUint32(ss + 8 + i * 4) - 1);
  const samples = [];
  for (let c = 0, r = 0, i = 0; c < v.getUint32(co + 4) && i < n; c++) {
    while (r + 1 < v.getUint32(sc + 4) && c + 1 >= v.getUint32(sc + 8 + (r + 1) * 12)) r++;
    let at = chunk(c);
    for (let k = 0; k < v.getUint32(sc + 8 + r * 12 + 4) && i < n; k++, i++) { samples.push({ at, size: size(i), key: !ss || keys.has(i), i: 0 }); at += size(i); }
  }
  if (samples.length !== n || !n || samples[n - 1].at + samples[n - 1].size > bytes.length) throw new Error('mp4: cut short');
  const runs = (p, fn) => { let i = 0; for (let e = 0; e < v.getUint32(p + 4); e++) { const c = v.getUint32(p + 8 + e * 8), d = v.getInt32(p + 12 + e * 8); for (let k = 0; k < c; k++) fn(i++, d); } };
  const times = new Float64Array(n);
  let t = 0;
  runs(get('stts'), (i, d) => { if (i < n) { times[i] = t; t += d; } });
  if (get('ctts')) runs(get('ctts'), (i, d) => { if (i < n) times[i] += d; });
  Array.from(times.keys()).sort((a, b) => times[a] - times[b]).forEach((s, i) => { samples[s].i = i; });
  return { codec, w, h, desc, n, samples };
}
