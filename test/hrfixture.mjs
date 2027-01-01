// The Android side of live heart rate (HeartRate.java, through the bridge's hr* methods), faked: a
// scripted watch the page looks for, connects to and hears from once a second on the page's clock. It
// answers as the real one does: the whole state as JSON through window.__gh.onHr at each change, the
// readings kept for hrReadings(since), nothing measured unless the page asked for it (hrRun), the
// device remembered only once it has connected. window.__hr has the knobs:
//   allowed, answer      the permission now, and what the person answers when asked
//   bluetooth            on or off (hrBluetooth turns it on)
//   nearby               the devices a look finds: [{ name, rssi, refuse, unfit }]
//   saved                the name of the device remembered (null: none)
//   bpm, contact         what it measures: a number, and whether it touches skin
//   away                 out of reach: the connection drops, and comes back after this goes false
//   mute                 connected, and not a word
//   calls                what the page asked for
// Serialized into the page (addInitScript), after seedBridge: it uses nothing from here. The device
// and its readings live in sessionStorage, so a reload finds them as the app's process would.
export function hrBridge() {
  const KEY = 'hr-fake';
  const keptNow = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } })();
  const F = window.__hr = Object.assign({
    supported: true, allowed: 'ask', answer: 'granted', bluetooth: true, location: true, nearby: [{ name: 'Polar H10 2F81', rssi: -52 }],
    saved: null, bpm: 72, contact: 1, away: false, mute: false, battery: 83, calls: [], readings: [],
  }, window.__hr || {}, keptNow || {});
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ allowed: F.allowed, saved: F.saved, readings: F.readings, bpm: F.bpm, nearby: F.nearby })); } catch (e) { /* ignore */ } };
  let run = false, picking = false, found = [], device = F.saved, status = 'off', tries = 0, unfit = false, seq = 0, pickTimer = 0;
  const ready = () => F.supported && F.allowed === 'granted' && F.bluetooth;
  const state = () => JSON.stringify({
    supported: F.supported, allowed: F.allowed, bluetooth: F.bluetooth, location: F.location, device: device || F.saved, status, tries, unfit,
    battery: status === 'live' ? F.battery : null, picking, found: found.map((f) => ({ n: f.n, name: f.name, rssi: f.rssi })), last: F.readings[F.readings.length - 1] || null,
  });
  const tell = () => { keep(); if (window.__gh && window.__gh.onHr) window.__gh.onHr(state()); };
  let going = 0;
  // A try at connecting: about a second, then it's there, or it isn't.
  function connect() {
    const me = ++going;
    if (!run || !device) { status = 'off'; return; }
    if (!ready()) { status = 'blocked'; return; }
    status = 'connecting';
    setTimeout(() => {
      if (me !== going) return;
      const d = F.nearby.find((x) => x.name === device) || {};
      if (F.away || d.refuse || d.unfit) { tries++; unfit = !!d.unfit; status = 'waiting'; tell(); setTimeout(() => { if (me === going) { connect(); tell(); } }, 1000 * Math.min(60, 2 ** tries)); return; }
      status = 'live'; unfit = false; F.saved = device;
      tell();
    }, 900);
  }
  setInterval(() => {
    if (status !== 'live') return;
    if (F.away) { tries = 0; status = 'waiting'; const me = ++going; tell(); setTimeout(() => { if (me === going) { connect(); tell(); } }, 1000); return; }
    if (!F.bluetooth) { going++; status = 'blocked'; tell(); return; }
    if (F.mute) return;
    F.readings.push([Date.now(), F.contact ? Math.round(F.bpm) : 0, F.contact]);
    tries = 0;
    tell();
  }, 1000);
  const b = window.AndroidBridge;
  const on = (name, fn) => { b[name] = (...a) => { F.calls.push([name, ...a]); return fn(...a); }; };
  b.hrState = state;
  b.hrPaired = () => !!F.saved;
  b.hrReadings = (since) => JSON.stringify(F.readings.filter((r) => r[0] > since).slice(0, 4000));
  on('hrRequest', () => { setTimeout(() => { if (F.allowed !== 'granted') F.allowed = F.answer; connect(); tell(); }, 40); });
  on('hrBluetooth', () => { setTimeout(() => { F.bluetooth = true; connect(); tell(); }, 40); });
  on('hrLook', (yes) => {
    clearTimeout(pickTimer);
    picking = !!yes && ready();
    if (yes) found = [];
    if (picking) {
      F.nearby.forEach((d, i) => setTimeout(() => { if (picking && !found.some((f) => f.name === d.name)) { found.push(Object.assign({ n: ++seq }, d)); tell(); } }, 700 + 500 * i));
      pickTimer = setTimeout(() => { picking = false; tell(); }, 20000);
    } else if (device !== F.saved && status !== 'live') { device = F.saved; connect(); }
    setTimeout(tell, 0);
  });
  on('hrChoose', (n) => { const f = found.find((x) => x.n === n); if (!f) return false; picking = false; device = f.name; run = true; tries = 0; unfit = false; connect(); setTimeout(tell, 0); return true; });
  on('hrRun', (yes) => { if (!!yes === run) return; run = !!yes; if (run) { F.readings = []; device = F.saved; connect(); } else { going++; status = 'off'; tries = 0; } setTimeout(tell, 0); });
  on('hrForget', () => { going++; device = null; F.saved = null; F.readings = []; status = 'off'; setTimeout(tell, 0); });
  b.actOpenSettings = b.actOpenSettings || (() => { F.calls.push(['actOpenSettings']); });
  // (Android's Bluetooth switch, flipped from the phone's own settings.)
  F.radio = (yes) => { F.bluetooth = yes; if (yes) connect(); else if (run) { going++; status = 'blocked'; } tell(); };
}
