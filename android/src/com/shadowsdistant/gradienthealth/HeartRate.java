package com.shadowsdistant.gradienthealth;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Live heart rate from a watch or a chest strap, over Bluetooth's standard Heart Rate service
 * (0x180D): the person picks a device once, in Settings, and the app connects to it while a workout or
 * an activity is open. When to connect, look and try again is {@link HeartRateLogic.Link}'s to say;
 * this does it, keeps the readings ({@link HeartRateLogic.Readings}) for a page that sleeps with the
 * screen off, and tells the page with window.__gh.onHr(state), only while it's in front.
 *
 * The readings stay in memory and only the page takes them: nothing here stores or sends them. The
 * device's address and name are kept in heart_rate.xml, which no backup includes, and the address never
 * reaches the page (the devices found while it looks go by a number).
 *
 * It has no service of its own. While an activity records (ActivityService) or the lock-screen
 * controls are on (LiveService), their foreground service keeps the app running, and the connection
 * with it, with the screen off. Without either the connection lasts as long as Android leaves the app
 * alone, and comes back with the app.
 *
 * Permissions: Android 12 and newer ask for nearby devices (BLUETOOTH_SCAN, never for location, and
 * BLUETOOTH_CONNECT). Before that Android lets an app look for Bluetooth devices only with location
 * allowed and on. They're asked for when the person taps Connect, never before.
 *
 * Every field is guarded by the class's lock: the bridge calls in from its own thread, and Bluetooth's
 * answers come on the main thread.
 */
final class HeartRate {
    private static final UUID SERVICE = uuid(0x180D);
    private static final UUID MEASUREMENT = uuid(0x2A37);
    private static final UUID BATTERY_SERVICE = uuid(0x180F);
    private static final UUID BATTERY_LEVEL = uuid(0x2A19);
    private static final UUID NOTIFY_CONFIG = uuid(0x2902);
    private static final String PREFS = "heart_rate";
    private static final long PICK_MS = 20000; // how long the list of devices fills up
    private static final int PICK_MOST = 12;
    private static final long FRESH_MS = 10000; // an older number isn't shown
    private static final long FASTEST_MS = 200; // readings closer together than this are dropped
    private static final long CARD_MS = 5000;
    private static final long CHECK_MS = 5 * 60000L;
    private static final long LEFT_MS = 45 * 60000L; // with no word from the page, and nothing recording

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final HeartRateLogic.Link link = new HeartRateLogic.Link();
    private static final HeartRateLogic.Readings readings = new HeartRateLogic.Readings();
    private static Context app;
    private static BluetoothGatt gatt;
    private static ScanCallback looking; // for the device we know
    private static ScanCallback picking; // for the person to pick from
    private static boolean listening; // for Bluetooth going on and off
    private static final Map<String, Found> found = new LinkedHashMap<String, Found>();
    private static final Map<String, BluetoothDevice> heard = new LinkedHashMap<String, BluetoothDevice>();
    private static int foundSeq;
    private static String savedId; // the device to remember (null: none)
    private static String savedName;
    private static int battery = -1;
    private static HeartRateLogic.Reading last;
    private static long lastAt; // on the wall clock, as the page tells time
    private static long lastTick; // and on the one that doesn't jump
    private static long cardAt;
    private static long askedAt; // when the page last asked for anything

    private HeartRate() {
    }

    private static UUID uuid(int s) {
        return UUID.fromString(String.format("%08x-0000-1000-8000-00805f9b34fb", s));
    }

    /** A device answering to the heart rate service while the person picks one. */
    private static final class Found {
        int n; // what the page calls it
        String id;
        String name;
        int rssi;
    }

    // ---------------------------------------------------------------- for the bridge (any thread)

    /**
     * {"supported", "allowed": granted|ask|denied, "bluetooth", "location" (on, where looking needs it),
     * "device": name|null, "status", "tries", "unfit", "battery": 0 to 100|null, "picking", "found":
     * [{"n", "name", "rssi"}], "last": [t, bpm, contact]|null}.
     */
    static synchronized String state(Activity activity) {
        begin(activity);
        try {
            JSONObject o = new JSONObject();
            o.put("supported", supported());
            o.put("allowed", allowed(activity));
            o.put("bluetooth", on());
            o.put("location", locationOn());
            String name = link.id() != null ? link.name() : savedName;
            o.put("device", name == null ? JSONObject.NULL : name);
            o.put("status", link.state());
            o.put("tries", link.tries());
            o.put("unfit", link.unfit());
            o.put("battery", battery >= 0 ? (Object) battery : JSONObject.NULL);
            o.put("picking", picking != null);
            JSONArray list = new JSONArray();
            for (Found f : nearest()) {
                list.put(new JSONObject().put("n", f.n).put("name", f.name).put("rssi", f.rssi));
            }
            o.put("found", list);
            o.put("last", last == null ? JSONObject.NULL : new JSONArray().put(lastAt).put(last.bpm).put(last.contact));
            return o.toString();
        } catch (Throwable t) {
            return "{\"supported\":false}";
        }
    }

    /** Whether a device is remembered (asked as a workout opens, before anything else is loaded). */
    static synchronized boolean paired(Context context) {
        begin(context);
        return savedId != null;
    }

    /** The readings after {@code since} (epoch ms), oldest first, 4,000 at most: [[t, bpm, contact], ...]. */
    static synchronized String readings(Context context, long since) {
        begin(context);
        return readings.json(since);
    }

    /** A workout or an activity is open (true), or none is any more. */
    static synchronized void run(Context context, final boolean on) {
        begin(context);
        onMain(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    if (on && !link.wanted()) {
                        readings.clear();
                        last = null;
                    }
                    listen();
                    act(link.ready(ready(), now()));
                    act(link.want(on, now()));
                    listen();
                }
            }
        });
    }

    /**
     * Fills the list to pick from, for 20 seconds (true), or stops (false: with nothing picked that
     * worked, back to the device remembered before).
     */
    static synchronized void pick(Context context, final boolean on) {
        begin(context);
        onMain(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    stopPicking();
                    if (on) {
                        found.clear();
                        startPicking();
                    } else if (link.id() != null && !link.id().equals(savedId) && !HeartRateLogic.Link.LIVE.equals(link.state())) {
                        act(link.use(savedId, savedName, now()));
                    }
                    tell();
                }
            }
        });
    }

    /** Connects to one of the devices found, by its number. It's remembered once it's sent a reading's worth. */
    static synchronized boolean choose(Context context, final int n) {
        begin(context);
        for (final Found f : found.values()) {
            if (f.n == n) {
                onMain(new Runnable() {
                    @Override
                    public void run() {
                        synchronized (HeartRate.class) {
                            stopPicking();
                            battery = -1;
                            last = null;
                            act(link.ready(ready(), now()));
                            act(link.use(f.id, f.name, now()));
                            act(link.want(true, now()));
                            listen();
                            tell();
                        }
                    }
                });
                return true;
            }
        }
        return false;
    }

    /** Disconnects and forgets the device. */
    static synchronized void forget(Context context) {
        begin(context);
        onMain(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    savedId = null;
                    savedName = null;
                    prefs().edit().clear().apply();
                    stopPicking();
                    act(link.want(false, now()));
                    act(link.use(null, null, now()));
                    battery = -1;
                    last = null;
                    readings.clear();
                    found.clear();
                    heard.clear();
                    listen();
                    tell();
                }
            }
        });
    }

    /** What changed outside the app may have changed what it can do: a permission answered, the app back in front. */
    static void changed(Context context) {
        begin(context);
        onMain(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    act(link.ready(ready(), now()));
                    tell();
                }
            }
        });
    }

    /** The page has gone. A recording goes on without one, and keeps its heart rate; nothing else does. */
    static void pageGone(Context context) {
        begin(context);
        onMain(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    stopPicking();
                    if (link.wanted() && !recording()) {
                        act(link.want(false, now()));
                        listen();
                    }
                }
            }
        });
    }

    /** " · 128 bpm" for a notification, or nothing: no device, or no fresh number from it. */
    static synchronized String note() {
        return last != null && last.bpm > 0 && last.contact != HeartRateLogic.CONTACT_LOST && now() - lastTick < FRESH_MS
                ? " · " + last.bpm + " bpm" : "";
    }

    // ---------------------------------------------------------------- permissions and Bluetooth itself

    /** What to ask for before looking or connecting: nearby devices, or location before Android 12. */
    static String[] permissions() {
        return Build.VERSION.SDK_INT >= 31
                ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
                : new String[]{ActivityPermissions.FINE, ActivityPermissions.COARSE};
    }

    private static String allowed(Activity activity) {
        String out = "granted";
        for (String p : permissions()) {
            if (ActivityPermissions.COARSE.equals(p)) {
                continue; // (comes with precise location, which is what Android 10 and 11 look with)
            }
            String s = ActivityPermissions.state(activity, p);
            if ("denied".equals(s)) {
                return s;
            }
            if (!"granted".equals(s)) {
                out = s;
            }
        }
        return out;
    }

    private static boolean mayUse() {
        return ActivityPermissions.granted(app, permissions()[0])
                && (Build.VERSION.SDK_INT < 31 || ActivityPermissions.granted(app, permissions()[1]));
    }

    private static boolean supported() {
        return app.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE) && adapter() != null;
    }

    private static BluetoothAdapter adapter() {
        try {
            BluetoothManager bm = app.getSystemService(BluetoothManager.class);
            return bm == null ? null : bm.getAdapter();
        } catch (Throwable t) {
            return null;
        }
    }

    private static boolean on() {
        try {
            BluetoothAdapter a = adapter();
            return a != null && a.isEnabled();
        } catch (Throwable t) {
            return false;
        }
    }

    /** Before Android 12 a look finds nothing with the phone's location switched off. */
    private static boolean locationOn() {
        if (Build.VERSION.SDK_INT >= 31) {
            return true;
        }
        try {
            LocationManager lm = app.getSystemService(LocationManager.class);
            return lm != null && (Build.VERSION.SDK_INT >= 28 ? lm.isLocationEnabled()
                    : lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
        } catch (Throwable t) {
            return true;
        }
    }

    private static boolean ready() {
        return supported() && mayUse() && on();
    }

    private static final BroadcastReceiver radio = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            synchronized (HeartRate.class) {
                if (!on()) {
                    stopPicking();
                }
                act(link.ready(ready(), now()));
                tell();
            }
        }
    };

    /**
     * Hears Bluetooth go on and off while a connection is wanted or the person is picking. Exported,
     * since the broadcast comes from Android's Bluetooth app and not the system itself, which an
     * unexported receiver wouldn't hear. Only Android may send it, and nothing in it is read.
     */
    private static void listen() {
        boolean want = link.wanted() || picking != null;
        if (want == listening) {
            return;
        }
        try {
            if (want) {
                IntentFilter f = new IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED);
                if (Build.VERSION.SDK_INT >= 33) {
                    app.registerReceiver(radio, f, Context.RECEIVER_EXPORTED);
                } else {
                    app.registerReceiver(radio, f);
                }
            } else {
                app.unregisterReceiver(radio);
            }
            listening = want;
        } catch (Throwable ignored) {
        }
    }

    // ---------------------------------------------------------------- looking

    private static BluetoothLeScanner scanner() {
        BluetoothAdapter a = adapter();
        return a == null ? null : a.getBluetoothLeScanner();
    }

    /** A scan for the heart rate service alone. (Android keeps a filtered one going with the screen off.) */
    private static boolean scan(ScanCallback callback, int mode) {
        try {
            BluetoothLeScanner s = scanner();
            if (s == null || !mayUse()) {
                return false;
            }
            List<ScanFilter> only = Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build());
            s.startScan(only, new ScanSettings.Builder().setScanMode(mode).build(), callback);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static void stopScan(ScanCallback callback) {
        try {
            BluetoothLeScanner s = scanner();
            if (s != null && callback != null) {
                s.stopScan(callback);
            }
        } catch (Throwable ignored) {
            // Bluetooth is off: the scan went with it.
        }
    }

    private static String nameOf(ScanResult r) {
        ScanRecord rec = r.getScanRecord();
        String name = rec == null ? null : rec.getDeviceName();
        if (name == null) {
            try {
                name = r.getDevice().getName();
            } catch (Throwable ignored) {
            }
        }
        return HeartRateLogic.name(name);
    }

    private static void startPicking() {
        final ScanCallback c = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                synchronized (HeartRate.class) {
                    if (picking != this || r == null || r.getDevice() == null) {
                        return;
                    }
                    String id = r.getDevice().getAddress();
                    Found f = found.get(id);
                    boolean isNew = f == null;
                    if (isNew) {
                        if (found.size() >= PICK_MOST || !HeartRateLogic.isAddress(id)) {
                            return;
                        }
                        f = new Found();
                        f.n = ++foundSeq;
                        f.id = id;
                        found.put(id, f);
                    }
                    String name = nameOf(r);
                    isNew |= !name.equals(f.name);
                    f.name = name;
                    f.rssi = r.getRssi();
                    heard.put(id, r.getDevice());
                    if (isNew) {
                        tell();
                    }
                }
            }

            @Override
            public void onScanFailed(int error) {
                synchronized (HeartRate.class) {
                    if (picking == this) {
                        picking = null;
                        listen();
                        tell();
                    }
                }
            }
        };
        if (!ready() || !scan(c, ScanSettings.SCAN_MODE_LOW_LATENCY)) {
            return;
        }
        picking = c;
        listen();
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    if (picking == c) {
                        stopPicking();
                        tell();
                    }
                }
            }
        }, PICK_MS);
    }

    private static void stopPicking() {
        ScanCallback c = picking;
        picking = null;
        stopScan(c);
        listen();
    }

    private static List<Found> nearest() {
        List<Found> out = new ArrayList<Found>(found.values());
        Collections.sort(out, new Comparator<Found>() {
            @Override
            public int compare(Found a, Found b) {
                return b.rssi - a.rssi;
            }
        });
        return out;
    }

    private static void look() {
        final ScanCallback c = new ScanCallback() {
            @Override
            public void onScanResult(int type, ScanResult r) {
                synchronized (HeartRate.class) {
                    if (looking != this || r == null || r.getDevice() == null) {
                        return;
                    }
                    String id = r.getDevice().getAddress();
                    if (!HeartRateLogic.isAddress(id) || (heard.size() > 200 && !heard.containsKey(id))) {
                        return;
                    }
                    heard.put(id, r.getDevice());
                    act(link.found(id, nameOf(r), now()));
                }
            }
        };
        if (scan(c, ScanSettings.SCAN_MODE_BALANCED)) {
            looking = c;
        }
    }

    // ---------------------------------------------------------------- the connection

    /** Does what the link says to, in order, then sets the clock for when it wants to be asked again. */
    private static void act(List<String> todo) {
        String was = link.state();
        for (String what : todo) {
            if (HeartRateLogic.Link.CONNECT.equals(what)) {
                connect(false);
            } else if (HeartRateLogic.Link.AWAIT.equals(what)) {
                connect(true);
            } else if (HeartRateLogic.Link.DISCOVER.equals(what)) {
                if (gatt == null || !gatt.discoverServices()) {
                    later(link.lost(now()));
                }
            } else if (HeartRateLogic.Link.SUBSCRIBE.equals(what)) {
                if (!subscribe()) {
                    later(link.subscribed(false, now()));
                }
            } else if (HeartRateLogic.Link.LISTENING.equals(what)) {
                remember();
                readBattery();
            } else if (HeartRateLogic.Link.CLOSE.equals(what)) {
                close();
            } else if (HeartRateLogic.Link.LOOK.equals(what)) {
                look();
            } else if (HeartRateLogic.Link.STOP_LOOKING.equals(what)) {
                stopScan(looking);
                looking = null;
            }
        }
        main.removeCallbacks(clock);
        if (link.due() > 0) {
            main.postDelayed(clock, Math.max(0L, Math.min(CHECK_MS, link.due() - now())));
        } else if (link.wanted()) {
            main.postDelayed(clock, CHECK_MS);
        }
        if (!todo.isEmpty()) {
            tell();
        }
        if (!was.equals(link.state())) {
            card(true);
        }
    }

    private static void later(final List<String> todo) {
        main.post(new Runnable() {
            @Override
            public void run() {
                synchronized (HeartRate.class) {
                    act(todo);
                }
            }
        });
    }

    private static final Runnable clock = new Runnable() {
        @Override
        public void run() {
            synchronized (HeartRate.class) {
                // Left on with nobody there: the page hasn't asked for anything for a long while (or
                // is gone), and no activity is recording.
                if (link.wanted() && !recording() && (MainActivity.live() == null || now() - askedAt > LEFT_MS)) {
                    act(link.want(false, now()));
                    listen();
                    return;
                }
                act(link.tick(now()));
            }
        }
    };

    private static boolean recording() {
        try {
            return ActivityTrack.get(app).isActive();
        } catch (Throwable t) {
            return false;
        }
    }

    private static void connect(boolean whenNear) {
        close();
        try {
            String id = link.id();
            BluetoothDevice d = heard.get(id); // (as it was heard, which says what kind of address it has)
            if (d == null) {
                d = adapter().getRemoteDevice(id);
            }
            gatt = d.connectGatt(app, whenNear, new Connection(), BluetoothDevice.TRANSPORT_LE, BluetoothDevice.PHY_LE_1M_MASK, main);
        } catch (Throwable t) {
            gatt = null;
        }
        if (gatt == null) {
            later(link.lost(now()));
        }
    }

    private static void close() {
        BluetoothGatt g = gatt;
        gatt = null;
        if (g != null) {
            try {
                g.disconnect();
                g.close();
            } catch (Throwable ignored) {
            }
        }
    }

    @SuppressWarnings("deprecation") // writing a descriptor by setValue: the other way is API 33+
    private static boolean subscribe() {
        try {
            BluetoothGattService s = gatt.getService(SERVICE);
            BluetoothGattCharacteristic c = s.getCharacteristic(MEASUREMENT);
            BluetoothGattDescriptor d = c.getDescriptor(NOTIFY_CONFIG);
            if (d == null || !gatt.setCharacteristicNotification(c, true)) {
                return false;
            }
            if (Build.VERSION.SDK_INT >= 33) {
                return gatt.writeDescriptor(d, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0;
            }
            d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
            return gatt.writeDescriptor(d);
        } catch (Throwable t) {
            return false;
        }
    }

    private static void readBattery() {
        try {
            BluetoothGattService s = gatt.getService(BATTERY_SERVICE);
            BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(BATTERY_LEVEL);
            if (c != null) {
                gatt.readCharacteristic(c);
            }
        } catch (Throwable ignored) {
            // It doesn't say.
        }
    }

    /** What Android says about the connection (on the main thread). An old connection's news is let go. */
    private static final class Connection extends BluetoothGattCallback {
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int now) {
            synchronized (HeartRate.class) {
                if (g != gatt) {
                    return;
                }
                if (now == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    act(link.connected(now()));
                } else if (now == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                    act(link.lost(now()));
                }
            }
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            synchronized (HeartRate.class) {
                if (g != gatt) {
                    return;
                }
                BluetoothGattService s = status == BluetoothGatt.GATT_SUCCESS ? g.getService(SERVICE) : null;
                act(link.services(s != null && s.getCharacteristic(MEASUREMENT) != null, now()));
            }
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
            synchronized (HeartRate.class) {
                if (g == gatt && d != null && NOTIFY_CONFIG.equals(d.getUuid())) {
                    act(link.subscribed(status == BluetoothGatt.GATT_SUCCESS, now()));
                }
            }
        }

        // Android 13 and newer call the ones with the value, older ones the others.
        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value) {
            value(g, c, value);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            value(g, c, c.getValue());
        }

        @Override
        public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] value, int status) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                value(g, c, value);
            }
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                value(g, c, c.getValue());
            }
        }

        private void value(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v) {
            synchronized (HeartRate.class) {
                if (g != gatt || c == null) {
                    return;
                }
                if (BATTERY_LEVEL.equals(c.getUuid())) {
                    battery = HeartRateLogic.battery(v);
                    tell();
                } else if (MEASUREMENT.equals(c.getUuid())) {
                    measured(HeartRateLogic.parse(v));
                }
            }
        }
    }

    private static void measured(HeartRateLogic.Reading r) {
        if (r == null || (last != null && now() - lastTick < FASTEST_MS)) {
            return;
        }
        last = r;
        lastTick = now();
        lastAt = System.currentTimeMillis();
        readings.add(lastAt, r);
        link.heard(now());
        main.removeCallbacks(clock);
        main.postDelayed(clock, Math.max(0L, link.due() - now()));
        tell();
        card(false);
    }

    /** The device has answered as one should: it's the one to connect to from now on. */
    private static void remember() {
        if (link.id() == null || (link.id().equals(savedId) && link.name().equals(savedName))) {
            return;
        }
        savedId = link.id();
        savedName = link.name();
        prefs().edit().putString("id", savedId).putString("name", savedName).apply();
    }

    // ---------------------------------------------------------------- shared

    private static SharedPreferences prefs() {
        return app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The app's context, the device remembered (read once), and the page heard from. */
    private static synchronized void begin(Context context) {
        askedAt = now();
        if (app != null) {
            return;
        }
        app = context.getApplicationContext();
        SharedPreferences p = prefs();
        String id = p.getString("id", null);
        if (HeartRateLogic.isAddress(id)) {
            savedId = id;
            savedName = HeartRateLogic.name(p.getString("name", null));
            link.use(savedId, savedName, now());
        }
    }

    private static long now() {
        return SystemClock.elapsedRealtime();
    }

    private static void onMain(Runnable r) {
        main.post(r);
    }

    /** window.__gh.onHr(state), if the page is in front. (Out of sight it asks for what it missed when it's back.) */
    private static void tell() {
        final MainActivity page = MainActivity.inFront();
        if (page != null) {
            long asked = askedAt;
            page.callJs(MainActivity.jsCall("onHr", state(page)));
            askedAt = asked; // (telling the page isn't the page asking)
        }
    }

    /** The workout's lock-screen notification shows the number too: brought up to date every 5 seconds. */
    private static void card(boolean atOnce) {
        long t = now();
        if (atOnce || t - cardAt >= CARD_MS) {
            cardAt = t;
            LiveService.again(app);
        }
    }
}
