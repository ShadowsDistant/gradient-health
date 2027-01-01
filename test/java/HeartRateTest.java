package com.shadowsdistant.gradienthealth;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.app.Application;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowBluetoothGatt;
import org.robolectric.shadows.ShadowBluetoothLeScanner;
import org.robolectric.util.ReflectionHelpers;
import org.robolectric.util.ReflectionHelpers.ClassParameter;

import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

/**
 * HeartRate.java, the Bluetooth side of live heart rate, run on Android's own classes with Robolectric's
 * stand-in for the radio: the whole of a first day (not allowed, a look, a pick, the connection, the
 * readings, the battery), a drop that comes back, Bluetooth going off and on, and forgetting it. Run by
 * scripts/check-widgets.sh. What a real radio does (range, pairing, a phone asleep) it can't say.
 */
@RunWith(RobolectricTestRunner.class)
@Config(application = Application.class)
public class HeartRateTest {
    private static final String STRAP = "C4:11:22:33:44:55";
    private Application app;
    private Activity activity;
    private MainActivity page;
    private BluetoothAdapter adapter;

    private static UUID uuid(int s) {
        return UUID.fromString(String.format("%08x-0000-1000-8000-00805f9b34fb", s));
    }

    @Before
    public void setUp() {
        app = RuntimeEnvironment.getApplication();
        // (Robolectric stands in for the descriptor write Android 12 and older use, not for 13's.)
        ReflectionHelpers.setStaticField(Build.VERSION.class, "SDK_INT", 32);
        shadowOf(app.getPackageManager()).setSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE, true);
        activity = Robolectric.buildActivity(Activity.class).setup().get();
        // (There's a page, out of sight: with none at all nothing is kept connected.)
        ReflectionHelpers.setStaticField(MainActivity.class, "current", new WeakReference<MainActivity>(page = Robolectric.buildActivity(MainActivity.class).get()));
        adapter = BluetoothAdapter.getDefaultAdapter();
        shadowOf(adapter).setEnabled(true);
    }

    private static void idle(long ms) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms));
    }

    private JSONObject state() throws Exception {
        return new JSONObject(HeartRate.state(activity));
    }

    private ShadowBluetoothLeScanner scanner() {
        return shadowOf(adapter.getBluetoothLeScanner());
    }

    /** A device heard by whatever is scanning: its advertisement holds the heart rate service and a name. */
    private void advertise(String address, String name, int rssi) {
        byte[] n = name.getBytes(StandardCharsets.UTF_8);
        byte[] ad = new byte[4 + 2 + n.length];
        ad[0] = 3;
        ad[1] = 3; // 16-bit services
        ad[2] = 0x0D;
        ad[3] = 0x18;
        ad[4] = (byte) (n.length + 1);
        ad[5] = 9; // the name
        System.arraycopy(n, 0, ad, 6, n.length);
        ScanRecord record = ReflectionHelpers.callStaticMethod(ScanRecord.class, "parseFromBytes", ClassParameter.from(byte[].class, ad));
        ScanResult r = new ScanResult(adapter.getRemoteDevice(address), 0x1b, 1, 0, 255, 127, rssi, 0, record, 1L);
        for (ScanCallback c : scanner().getScanCallbacks().toArray(new ScanCallback[0])) {
            c.onScanResult(1, r);
        }
    }

    private BluetoothGatt gatt(String address) {
        List<BluetoothGatt> all = shadowOf(adapter.getRemoteDevice(address)).getBluetoothGatts();
        return all.isEmpty() ? null : all.get(all.size() - 1);
    }

    /** The connection Android was last asked for comes up, with a heart rate service and a battery on it. */
    private BluetoothGattCharacteristic comesUp(String address) {
        BluetoothGatt g = gatt(address);
        ShadowBluetoothGatt s = shadowOf(g);
        BluetoothGattService hr = new BluetoothGattService(uuid(0x180D), BluetoothGattService.SERVICE_TYPE_PRIMARY);
        BluetoothGattCharacteristic c = new BluetoothGattCharacteristic(uuid(0x2A37), BluetoothGattCharacteristic.PROPERTY_NOTIFY, 0);
        c.addDescriptor(new BluetoothGattDescriptor(uuid(0x2902), BluetoothGattDescriptor.PERMISSION_WRITE));
        hr.addCharacteristic(c);
        s.addDiscoverableService(hr);
        s.allowCharacteristicNotification(c);
        s.getGattCallback().onConnectionStateChange(g, BluetoothGatt.GATT_SUCCESS, BluetoothProfile.STATE_CONNECTED);
        idle(50);
        return c;
    }

    private void beat(BluetoothGattCharacteristic c, int... bytes) {
        byte[] b = new byte[bytes.length];
        for (int i = 0; i < b.length; i++) {
            b[i] = (byte) bytes[i];
        }
        BluetoothGatt g = gatt(STRAP);
        shadowOf(g).getGattCallback().onCharacteristicChanged(g, c, b);
        idle(1000);
    }

    @Test
    public void aFirstDay() throws Exception {
        // Nothing allowed yet: it says so, and a look does nothing.
        assertTrue(state().getBoolean("supported"));
        assertEquals("ask", state().getString("allowed"));
        assertTrue(state().isNull("device"));
        assertFalse(HeartRate.paired(app));
        HeartRate.pick(app, true);
        idle(50);
        assertTrue("no scan without the permission", scanner().getScanCallbacks().isEmpty());

        // Allowed: a look for the heart rate service alone, and what it finds by number and name only.
        shadowOf(app).grantPermissions("android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT");
        HeartRate.changed(app);
        idle(50);
        assertEquals("granted", state().getString("allowed"));
        HeartRate.pick(app, true);
        idle(50);
        assertEquals(1, scanner().getActiveScans().size());
        assertEquals(uuid(0x180D), scanner().getActiveScans().iterator().next().scanFilters().get(0).getServiceUuid().getUuid());
        advertise("70:00:00:00:00:01", "Somebody\u202e\n's watch", -90);
        advertise(STRAP, "Polar H10 2F81", -50);
        advertise(STRAP, "Polar H10 2F81", -50);
        JSONArray found = state().getJSONArray("found");
        assertEquals(2, found.length());
        assertEquals("the nearest first", "Polar H10 2F81", found.getJSONObject(0).getString("name"));
        assertEquals("Somebody 's watch", found.getJSONObject(1).getString("name"));
        assertFalse("no address reaches the page", HeartRate.state(activity).contains(STRAP));

        // Picked: the scan stops and it connects, listens, and says what it hears.
        assertFalse(HeartRate.choose(app, 99));
        assertTrue(HeartRate.choose(app, found.getJSONObject(0).getInt("n")));
        idle(50);
        assertTrue(scanner().getScanCallbacks().isEmpty());
        assertEquals("connecting", state().getString("status"));
        assertFalse("not remembered before it has answered", HeartRate.paired(app));
        BluetoothGattCharacteristic c = comesUp(STRAP);
        assertEquals("live", state().getString("status"));
        assertTrue(HeartRate.paired(app));
        beat(c, 0x06, 72);
        beat(c, 0x07, 75, 0);
        beat(c, 0x01, 75); // cut short
        beat(c, 0x04, 76); // not on the skin
        JSONArray r = new JSONArray(HeartRate.readings(app, 0));
        assertEquals("[72,1][75,1][76,0]", "[" + r.getJSONArray(0).getInt(1) + "," + r.getJSONArray(0).getInt(2) + "][" + r.getJSONArray(1).getInt(1) + ","
                + r.getJSONArray(1).getInt(2) + "][" + r.getJSONArray(2).getInt(1) + "," + r.getJSONArray(2).getInt(2) + "]");
        assertEquals(3, r.length());
        assertEquals("the ones after a time", 1, new JSONArray(HeartRate.readings(app, r.getJSONArray(1).getLong(0))).length());
        assertEquals("nothing for a notification with no contact", "", HeartRate.note());
        beat(c, 0x06, 80);
        assertEquals(" \u00b7 80 bpm", HeartRate.note());
        idle(15000);
        assertEquals("nor an old one", "", HeartRate.note());

        // It drops: closed, tried again a second later, and back with nothing done.
        BluetoothGatt old = gatt(STRAP);
        beat(c, 0x06, 81);
        shadowOf(old).getGattCallback().onConnectionStateChange(old, 8, BluetoothProfile.STATE_DISCONNECTED);
        idle(100);
        assertEquals("waiting", state().getString("status"));
        assertTrue("the old connection is closed", shadowOf(old).isClosed());
        int before = shadowOf(adapter.getRemoteDevice(STRAP)).getBluetoothGatts().size();
        idle(1000);
        assertEquals(before + 1, shadowOf(adapter.getRemoteDevice(STRAP)).getBluetoothGatts().size());
        shadowOf(old).getGattCallback().onConnectionStateChange(old, 8, BluetoothProfile.STATE_DISCONNECTED); // late news
        c = comesUp(STRAP);
        assertEquals("live", state().getString("status"));
        beat(c, 0x06, 90);
        assertEquals(6, new JSONArray(HeartRate.readings(app, 0)).length());

        // Bluetooth off, and on again.
        shadowOf(adapter).setEnabled(false);
        app.sendBroadcast(new Intent(BluetoothAdapter.ACTION_STATE_CHANGED));
        idle(50);
        assertEquals("blocked", state().getString("status"));
        assertFalse(state().getBoolean("bluetooth"));
        shadowOf(adapter).setEnabled(true);
        app.sendBroadcast(new Intent(BluetoothAdapter.ACTION_STATE_CHANGED));
        idle(50);
        assertEquals("connecting", state().getString("status"));
        c = comesUp(STRAP);

        // The workout's over: let go. The next one connects to the same device, with nothing left from before.
        HeartRate.run(app, false);
        idle(50);
        assertEquals("off", state().getString("status"));
        assertTrue(shadowOf(gatt(STRAP)).isClosed());
        idle(600000);
        assertEquals("off", state().getString("status"));
        HeartRate.run(app, true);
        idle(50);
        assertEquals("connecting", state().getString("status"));
        assertEquals("[]", HeartRate.readings(app, 0));
        comesUp(STRAP);

        // Out of reach for long: it looks for it too, and finds it where it is.
        BluetoothGatt g = gatt(STRAP);
        shadowOf(g).getGattCallback().onConnectionStateChange(g, 8, BluetoothProfile.STATE_DISCONNECTED);
        for (int i = 0; i < 120 && scanner().getScanCallbacks().isEmpty(); i++) {
            idle(500);
        }
        assertEquals("looking", state().getString("status"));
        advertise("70:00:00:00:00:01", "Polar H10 2F81", -40); // (another with its name: not it, its address doesn't change)
        assertEquals("looking", state().getString("status"));
        advertise(STRAP, "Polar H10 2F81", -60);
        idle(50);
        assertEquals("connecting", state().getString("status"));
        assertTrue(scanner().getScanCallbacks().isEmpty());
        comesUp(STRAP);

        // The page gone with nothing recording: let go.
        HeartRate.pageGone(app);
        idle(50);
        assertEquals("off", state().getString("status"));

        // Forgotten: nothing of it is left.
        HeartRate.run(app, true);
        idle(50);
        HeartRate.forget(app);
        idle(50);
        assertFalse(HeartRate.paired(app));
        assertTrue(state().isNull("device"));
        assertEquals("off", state().getString("status"));
        assertTrue(app.getSharedPreferences("heart_rate", Context.MODE_PRIVATE).getAll().isEmpty());
        assertNotNull(HeartRate.state(activity));
    }
}
