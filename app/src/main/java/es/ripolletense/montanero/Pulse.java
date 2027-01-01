package es.ripolletense.montanero;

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
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import java.io.File;
import java.io.FileWriter;
import java.util.Collections;
import java.util.UUID;
import java.util.function.Consumer;
import org.json.JSONObject;

/** Pulsometro Bluetooth estandar (servicio 180D). Sigue vivo con la pantalla apagada mientras TrackService mantiene la app en marcha. */
final class Pulse {
    static final String LOG = "pulse.csv";
    private static final UUID SERVICE = id("180d"), RATE = id("2a37"), NOTIFY = id("2902");
    private static Pulse now;
    static volatile Consumer<JSONObject> ear;

    private final Context ctx;
    private final Handler main = new Handler(Looper.getMainLooper());
    private BluetoothLeScanner scanner;
    private ScanCallback scan;
    private BluetoothGatt gatt;
    private boolean any;
    private long logged;

    private Pulse(Context c) { ctx = c.getApplicationContext(); }

    private static UUID id(String s) { return UUID.fromString("0000" + s + "-0000-1000-8000-00805f9b34fb"); }

    static synchronized Pulse get(Context c) { if (now == null) now = new Pulse(c); return now; }

    private static void tell(String k, Object v) { Consumer<JSONObject> e = ear; if (e != null) try { e.accept(new JSONObject().put(k, v)); } catch (Exception ignored) { } }

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) ctx.getSystemService(Context.BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null) { tell("st", "no"); return null; }
        if (!a.isEnabled()) { tell("st", "off"); return null; }
        return a;
    }

    synchronized void find() {
        stop();
        try {
            BluetoothAdapter a = adapter();
            if (a == null) return;
            scanner = a.getBluetoothLeScanner();
            any = false;
            scan = new ScanCallback() {
                @Override public void onScanResult(int type, ScanResult r) {
                    try {
                        any = true;
                        String n = r.getDevice().getName();
                        tell("add", new JSONObject().put("a", r.getDevice().getAddress()).put("n", n == null ? "" : n));
                    } catch (Exception ignored) { }
                }
                @Override public void onScanFailed(int code) { tell("st", "none"); }
            };
            ScanCallback mine = scan;
            scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build()), new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan);
            main.postDelayed(() -> { if (scan == mine) { endScan(); if (!any) tell("st", "none"); } }, 25000);
        } catch (Exception e) { tell("st", "none"); }
    }

    private synchronized void endScan() {
        try { if (scanner != null && scan != null) scanner.stopScan(scan); } catch (Exception ignored) { }
        scan = null;
    }

    synchronized void go(String address) {
        stop();
        try {
            BluetoothAdapter a = adapter();
            if (a == null || !BluetoothAdapter.checkBluetoothAddress(address)) return;
            gatt = a.getRemoteDevice(address).connectGatt(ctx, false, new Link(), BluetoothDevice.TRANSPORT_LE);
        } catch (Exception e) { tell("st", "none"); }
    }

    synchronized void stop() {
        endScan();
        try { if (gatt != null) { gatt.disconnect(); gatt.close(); } } catch (Exception ignored) { }
        gatt = null;
    }

    private class Link extends BluetoothGattCallback {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            try {
                if (g != gatt) return;
                if (state == BluetoothProfile.STATE_CONNECTED) g.discoverServices();
                else if (state == BluetoothProfile.STATE_DISCONNECTED) { tell("st", "lost"); main.postDelayed(() -> { try { if (g == gatt) g.connect(); } catch (Exception ignored) { } }, 1500); } // se queda esperando a que vuelva
            } catch (Exception ignored) { }
        }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            try {
                BluetoothGattService s = g.getService(SERVICE);
                BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(RATE);
                if (c == null) { tell("st", "none"); return; }
                g.setCharacteristicNotification(c, true);
                BluetoothGattDescriptor d = c.getDescriptor(NOTIFY);
                if (d != null) { d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE); g.writeDescriptor(d); }
                tell("st", "on");
            } catch (Exception ignored) { }
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            int b = rate(c.getValue());
            if (b < 25 || b > 250) return;
            tell("bpm", b);
            long t = System.currentTimeMillis();
            if (!TrackService.recording || TrackService.paused || t - logged < 2000) return;
            logged = t;
            try (FileWriter w = new FileWriter(new File(ctx.getFilesDir(), LOG), true)) { w.write(t + "," + b + "\n"); } catch (Exception ignored) { }
        }
    }

    /** El primer bit dice si el pulso va en uno o en dos bytes. */
    static int rate(byte[] v) {
        if (v == null || v.length < 2) return 0;
        if ((v[0] & 1) == 0) return v[1] & 0xff;
        return v.length < 3 ? 0 : (v[1] & 0xff) | (v[2] & 0xff) << 8;
    }
}
