package es.ripolletense.montanero;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Surface;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends Activity implements LocationListener, SensorEventListener {
    static final String HOST = "montanero.app.local";
    static final String UPDATES = "https://github.com/munoznavarropablo/el-montanero-ripolletense/releases/latest/download/";
    static final String[] SERVICES = {"https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://api.openbeta.io/", "https://brouter.de/brouter?",
            "https://api.open-meteo.com/v1/", "https://nominatim.openstreetmap.org/search?",
            "https://nco.ign.es/server/rest/services/", "https://api.camptocamp.org/", "https://www.refuges.info/api/",
            "https://nominatim.openstreetmap.org/reverse?", "https://commons.wikimedia.org/w/api.php?",
            "https://static.avalanche.report/eaws_bulletins/", "https://ntfy.sh/mr", "https://raw.githubusercontent.com/munoznavarropablo/el-montanero-ripolletense/main/comunidad.json"};
    /** Resumen de un articulo en los idiomas que usan los mapas de por aqui. */
    static final String WIKI = "https://(es|ca|fr|en|eu|gl|it|de|pt|oc|an|ast)\\.wikipedia\\.org/api/rest_v1/page/summary/[^/?#]+";
    static final int REQ_LOC = 1, REQ_GPX = 2, REQ_PHOTO = 3, REQ_CAM = 4, REQ_SHOT = 5, REQ_BT = 6;
    private static final Pattern VIDEO = Pattern.compile("[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]{0,80}\\.(mp4|webm)");
    static final String UA = "ElMontaneroRipolletense/1.28 (Android; app personal de senderismo)";
    private WebView printing;
    private android.webkit.PermissionRequest camAsk;
    private boolean looking;
    private String pulseNext = "";
    static final String CRASH = "crash.txt", NAME = "[A-Za-z0-9_-]+\\.(json|jpg)";
    static final long TILE_LIFE = 30L * 24 * 3600 * 1000;

    private final ExecutorService refresher = Executors.newSingleThreadExecutor();
    private final Set<String> refreshing = ConcurrentHashMap.newKeySet();
    private WebView web;
    private LocationManager lm;
    private ValueCallback<Uri[]> chooser;
    private final java.util.concurrent.ConcurrentLinkedQueue<String> pendingGpx = new java.util.concurrent.ConcurrentLinkedQueue<>();
    private int pendingZip = -1;
    private volatile boolean ready;
    private boolean listening;
    private File photo;
    private SensorManager sensors;
    private Location where;
    private float heading = -999;
    private long headingAt;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        catchCrashes();
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        TrackService.restore(this);
        wipe(new File(getCacheDir(), "shared"));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        WebSettings s = web.getSettings();
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return intercept(r); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                launch(new Intent(Intent.ACTION_VIEW, r.getUrl()));
                return true;
            }
            /** Si el sistema cierra el visor por falta de memoria, se vuelve a abrir. La grabacion va aparte y no se entera. */
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                ready = false;
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            /** La camara solo para la propia app y solo video: nunca el microfono. */
            @Override public void onPermissionRequest(android.webkit.PermissionRequest r) {
                runOnUiThread(() -> {
                    boolean mine = HOST.equals(r.getOrigin().getHost()) && r.getResources().length == 1 && android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]);
                    if (!mine) { r.deny(); return; }
                    if (hasCamera()) { r.grant(r.getResources()); return; }
                    camAsk = r;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM);
                });
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { return pickPhoto(cb, p); }
        });
        setContentView(web);
        takeIntent(getIntent());
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); takeIntent(i); }

    @Override protected void onResume() { super.onResume(); web.onResume(); listen(); compass(true); js("App.resume()"); }

    @Override protected void onPause() {
        super.onPause();
        lm.removeUpdates(this);
        listening = false;
        compass(false);
        web.onPause();
    }

    @Override protected void onDestroy() { ready = false; refresher.shutdown(); web.destroy(); super.onDestroy(); }

    private void launch(Intent i) {
        runOnUiThread(() -> {
            try { startActivity(i); } catch (Exception e) { js("toast('No hay ninguna app instalada para abrir esto')"); }
        });
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.App ? App.back() : false", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
    }

    private void js(String code) {
        runOnUiThread(() -> { if (ready) web.evaluateJavascript(code, null); });
    }

    // ---- Posicion en pantalla (la grabacion la lleva TrackService) ----

    private boolean hasLocation() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void listen() {
        if (listening || !hasLocation()) return;
        try {
            if (lm.getAllProviders().contains(LocationManager.NETWORK_PROVIDER)) {
                Location l = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                if (l != null) onLocationChanged(l);
            }
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this, Looper.getMainLooper());
            listening = true;
        } catch (SecurityException | IllegalArgumentException ignored) { }
    }

    @Override public void onLocationChanged(Location l) {
        where = l;
        try {
            JSONObject o = new JSONObject().put("lat", l.getLatitude()).put("lon", l.getLongitude()).put("t", l.getTime()).put("age", Math.max(0, (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1000000))
                    .put("acc", l.hasAccuracy() ? l.getAccuracy() : 0).put("spd", l.hasSpeed() ? l.getSpeed() : 0);
            if (l.hasBearing()) o.put("brg", l.getBearing());
            js("App.location(" + o + ")");
        } catch (Exception ignored) { }
    }

    @Override public void onStatusChanged(String p, int st, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    private boolean hasCamera() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }

    private boolean hasBluetooth() {
        return Build.VERSION.SDK_INT < 31 || checkSelfPermission("android.permission.BLUETOOTH_SCAN") == PackageManager.PERMISSION_GRANTED && checkSelfPermission("android.permission.BLUETOOTH_CONNECT") == PackageManager.PERMISSION_GRANTED;
    }

    private void pulseDo(String cmd) {
        if (cmd.equals("scan")) Pulse.get(this).find();
        else if (cmd.startsWith("go:")) Pulse.get(this).go(cmd.substring(3));
        else Pulse.get(this).stop();
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == REQ_CAM && camAsk != null) {
            if (hasCamera()) camAsk.grant(camAsk.getResources()); else camAsk.deny();
            camAsk = null;
        }
        if (code == REQ_SHOT) {
            if (hasCamera()) shoot();
            else { if (chooser != null) chooser.onReceiveValue(null); chooser = null; js("toast('Sin permiso de cámara no se puede hacer la foto')"); }
        }
        if (code == REQ_BT) { if (hasBluetooth()) pulseDo(pulseNext); else js("App.pulse({st:'perm'})"); }
        if (code != REQ_LOC) return;
        listen();
        js("App.permission(" + hasLocation() + ")");
    }

    // ---- Brujula: hacia donde miras cuando estas parado ----

    private void compass(boolean on) {
        Sensor s = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (s == null) return;
        if (on) sensors.registerListener(this, s, SensorManager.SENSOR_DELAY_UI); else sensors.unregisterListener(this);
    }

    @Override public void onAccuracyChanged(Sensor s, int a) { }

    @Override public void onSensorChanged(SensorEvent e) {
        long now = SystemClock.elapsedRealtime();
        if (now - headingAt < (looking ? 40 : 200)) return;
        float[] m = new float[9], r = new float[9], o = new float[3];
        SensorManager.getRotationMatrixFromVector(m, e.values.length > 4 ? java.util.Arrays.copyOf(e.values, 4) : e.values); // algunos moviles mandan 5 y Android falla
        if (looking) {
            headingAt = now;
            double[] k = gaze(m, getWindowManager().getDefaultDisplay().getRotation());
            if (where != null) k[0] += new GeomagneticField((float) where.getLatitude(), (float) where.getLongitude(), 0f, System.currentTimeMillis()).getDeclination();
            js(String.format(java.util.Locale.US, "App.look(%.1f,%.1f,%.1f)", (k[0] + 360) % 360, k[1], k[2]));
            return;
        }
        int x = SensorManager.AXIS_X, y = SensorManager.AXIS_Y;
        switch (getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90: x = SensorManager.AXIS_Y; y = SensorManager.AXIS_MINUS_X; break;
            case Surface.ROTATION_180: x = SensorManager.AXIS_MINUS_X; y = SensorManager.AXIS_MINUS_Y; break;
            case Surface.ROTATION_270: x = SensorManager.AXIS_MINUS_Y; y = SensorManager.AXIS_X; break;
            default: break;
        }
        SensorManager.remapCoordinateSystem(m, x, y, r);
        SensorManager.getOrientation(r, o);
        float h = (float) Math.toDegrees(o[0]);
        if (where != null) h += new GeomagneticField((float) where.getLatitude(), (float) where.getLongitude(), 0f, System.currentTimeMillis()).getDeclination(); // norte del mapa, no el magnetico
        h = (h + 360) % 360;
        if (turn(h, heading) < 3) return;
        heading = h;
        headingAt = now;
        js("App.heading(" + Math.round(h) + ")");
    }

    /** Hacia donde mira la camara trasera: rumbo, inclinacion y giro, en grados. La matriz pasa de ejes del movil a este, norte y arriba. */
    static double[] gaze(float[] m, int rotation) {
        double fe = -m[2], fn = -m[5], fu = -m[8]; // la camara mira por detras de la pantalla
        double rx = m[6], ry = m[7]; // cuanto suben los ejes X e Y del movil
        double right, up;
        switch (rotation) {
            case Surface.ROTATION_90: right = -ry; up = rx; break;
            case Surface.ROTATION_180: right = -rx; up = -ry; break;
            case Surface.ROTATION_270: right = ry; up = -rx; break;
            default: right = rx; up = ry; break;
        }
        return new double[]{Math.toDegrees(Math.atan2(fe, fn)), Math.toDegrees(Math.asin(Math.max(-1, Math.min(1, fu)))), Math.toDegrees(Math.atan2(right, up))};
    }

    static float turn(float a, float b) { float d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }

    // ---- Informe si la app se cierra por un error ----

    private void catchCrashes() {
        Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        if (before instanceof Crash) return;
        Thread.setDefaultUncaughtExceptionHandler(new Crash(new File(getFilesDir(), CRASH), before));
    }

    static class Crash implements Thread.UncaughtExceptionHandler {
        private final File file;
        private final Thread.UncaughtExceptionHandler next;
        Crash(File f, Thread.UncaughtExceptionHandler n) { file = f; next = n; }
        @Override public void uncaughtException(Thread t, Throwable e) {
            try {
                StringWriter w = new StringWriter();
                e.printStackTrace(new PrintWriter(w));
                String s = w.toString();
                TrackService.write(file, s.length() > 6000 ? s.substring(0, 6000) : s);
            } catch (Exception ignored) { }
            if (next != null) next.uncaughtException(t, e);
        }
    }

    // ---- Copia completa en un zip: rutas, fotos, croquis, diario y sitios ----

    static int pack(File dir, java.io.OutputStream out) throws java.io.IOException {
        int n = 0;
        File[] l = dir.listFiles();
        try (ZipOutputStream z = new ZipOutputStream(out)) {
            if (l != null) for (File f : l) {
                String k = f.getName();
                if (!k.matches(NAME) || k.equals("index.json") || k.equals("draft.json") || k.equals("follow.json") || k.equals("errors.json") || k.startsWith("celda")) continue;
                z.putNextEntry(new ZipEntry(k));
                try (InputStream in = new FileInputStream(f)) { copy(in, z, Long.MAX_VALUE); }
                z.closeEntry();
                n++;
            }
        }
        return n;
    }

    /** Solo acepta nombres propios de la app: nada puede escribirse fuera de su carpeta. */
    static int unpack(InputStream src, File dir) throws java.io.IOException {
        wipe(dir);
        dir.mkdirs();
        int n = 0;
        long left = 3_000_000_000L;
        try (ZipInputStream z = new ZipInputStream(src)) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                if (e.isDirectory() || !e.getName().matches(NAME)) continue;
                try (FileOutputStream o = new FileOutputStream(new File(dir, e.getName()))) { left -= copy(z, o, left); }
                n++;
            }
        }
        return n;
    }

    static long copy(InputStream in, java.io.OutputStream out, long max) throws java.io.IOException {
        byte[] b = new byte[16384];
        long t = 0;
        for (int n; (n = in.read(b)) > 0; ) {
            t += n;
            if (t > max) throw new java.io.IOException("Demasiado grande");
            out.write(b, 0, n);
        }
        return t;
    }

    private File restoreDir() { return new File(getFilesDir(), "restore"); }

    // ---- Importar GPX y fotos ----

    private void takeIntent(Intent i) {
        if (i == null || i.getAction() == null) return;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = i.getParcelableExtra(Intent.EXTRA_STREAM);
        java.util.ArrayList<Uri> many = Intent.ACTION_SEND_MULTIPLE.equals(i.getAction()) ? i.getParcelableArrayListExtra(Intent.EXTRA_STREAM) : null;
        if (many != null) readGpx(many.toArray(new Uri[0]));
        else if (u != null) readGpx(u);
        i.setAction(null);
    }

    private void readGpx(Uri... all) {
        new Thread(() -> {
            for (Uri u : all) if (readOne(u)) return;
            js("App.incoming()");
        }).start();
    }

    /** Devuelve true si era una copia completa, que se trata aparte. */
    private boolean readOne(Uri u) {
        String txt;
        try (InputStream raw = getContentResolver().openInputStream(u); BufferedInputStream in = new BufferedInputStream(raw)) {
            in.mark(4);
            boolean zip = in.read() == 'P' && in.read() == 'K';
            in.reset();
            if (zip) {
                int n = unpack(in, restoreDir());
                runOnUiThread(() -> { if (ready) js("App.restore(" + n + ")"); else pendingZip = n; });
                return true;
            }
            txt = decode(readAll(in, 60_000_000));
        } catch (Exception e) { txt = ""; }
        pendingGpx.add(txt.isEmpty() ? "?" : txt);
        return false;
    }

    /** Hay GPX antiguos en ISO-8859-1 o UTF-16: se respeta lo que diga el propio archivo. */
    static String decode(byte[] d) {
        Charset c = StandardCharsets.UTF_8;
        if (d.length > 1 && ((d[0] == (byte) 0xFF && d[1] == (byte) 0xFE) || (d[0] == (byte) 0xFE && d[1] == (byte) 0xFF))) c = StandardCharsets.UTF_16;
        else {
            Matcher m = Pattern.compile("<\\?xml[^>]*encoding=[\"']([\\w.:-]+)").matcher(new String(d, 0, Math.min(d.length, 200), StandardCharsets.ISO_8859_1));
            try { if (m.find()) c = Charset.forName(m.group(1)); } catch (Exception ignored) { }
        }
        return new String(d, c);
    }

    private boolean pickPhoto(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = cb;
        try {
            Intent i;
            if (p.isCaptureEnabled()) {
                // Desde que la app pide la camara para las cimas, Android exige tenerla concedida tambien para abrir la app de fotos
                if (!hasCamera()) { requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_SHOT); return true; }
                return shoot();
            } else {
                photo = null;
                i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
            }
            startActivityForResult(i, REQ_PHOTO);
            return true;
        } catch (Exception e) {
            chooser = null;
            js("toast('No se ha podido abrir la cámara o la galería')");
            return false;
        }
    }

    private boolean shoot() {
        try {
            photo = new File(Files.dir(this), "foto.jpg");
            photo.delete();
            Uri u = Files.uri("foto.jpg");
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u);
            i.setClipData(ClipData.newRawUri("", u));
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(i, REQ_PHOTO);
            return true;
        } catch (Exception e) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = null;
            js("toast('No se ha podido abrir la cámara')");
            return true;
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent d) {
        super.onActivityResult(req, res, d);
        if (req == REQ_PHOTO && chooser != null) {
            Uri[] out = null;
            if (res == RESULT_OK) {
                if (photo != null && photo.length() > 0) out = new Uri[]{Files.uri("foto.jpg")};
                else if (d != null && d.getData() != null) out = new Uri[]{d.getData()};
            }
            chooser.onReceiveValue(out);
            chooser = null;
        } else if (req == REQ_GPX && res == RESULT_OK && d != null && d.getData() != null) {
            readGpx(d.getData());
        } else if (req == REQ_GPX && res == RESULT_OK && d != null && d.getClipData() != null) {
            Uri[] l = new Uri[d.getClipData().getItemCount()];
            for (int k = 0; k < l.length; k++) l[k] = d.getClipData().getItemAt(k).getUri();
            readGpx(l);
        }
    }

    // ---- Recursos locales y cache de mapas ----

    static { System.setProperty("http.maxConnections", "16"); }

    static boolean isTile(String h) {
        return h != null && (h.equals("www.ign.es") || h.equals("tile.openstreetmap.org") || h.equals("a.tile.opentopomap.org") || h.equals("servicios.idee.es") || h.equals("s3.amazonaws.com") || h.equals("tiles.mapterhorn.com") || h.equals("data.geopf.fr"));
    }

    private WebResourceResponse intercept(WebResourceRequest r) {
        Uri u = r.getUrl();
        if (HOST.equals(u.getHost())) {
            String p = String.valueOf(u.getPath()).substring(1);
            try { return new WebResourceResponse(mime(p), "utf-8", getAssets().open(p)); }
            catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0])); }
        }
        if (!isTile(u.getHost())) return null;
        byte[] d = tile(u.toString());
        if (d == null) return new WebResourceResponse("text/plain", "utf-8", 504, "Sin conexion", null, new ByteArrayInputStream(new byte[0]));
        WebResourceResponse o = new WebResourceResponse(d[0] == (byte) 0xFF ? "image/jpeg" : d[0] == (byte) 'R' ? "image/webp" : "image/png", null, new ByteArrayInputStream(d));
        o.setResponseHeaders(java.util.Collections.singletonMap("Access-Control-Allow-Origin", "*")); // la interfaz lee las alturas pixel a pixel
        return o;
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".ogg")) return "audio/ogg";
        return "text/plain";
    }

    private File tileFile(String url) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest(url.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte x : h) sb.append(String.format("%02x", x));
            File dir = new File(getNoBackupFilesDir(), "tiles/" + sb.substring(0, 2));
            dir.mkdirs();
            return new File(dir, sb.substring(2));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    /** Tesela desde el disco si la hay, aunque sea vieja: con mala cobertura no se puede esperar a la red. La vieja se renueva por detras. */
    private byte[] tile(String url) {
        File f = tileFile(url);
        if (f.length() == 0) return fetch(url, f);
        if (old(f) && refreshing.size() < 60 && refreshing.add(url)) refresher.execute(() -> { try { fetch(url, f); } finally { refreshing.remove(url); } });
        try (InputStream in = new FileInputStream(f)) { return readAll(in, 5_000_000); } catch (Exception e) { return null; }
    }

    static boolean old(File f) { return System.currentTimeMillis() - f.lastModified() > TILE_LIFE; }

    private static byte[] fetch(String url, File f) {
        HttpURLConnection c = null;
        boolean keep = false; // la conexion se reutiliza: abrir una nueva por cada imagen es lo que mas tarda
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(12000);
            c.setRequestProperty("User-Agent", UA);
            if (c.getResponseCode() != 200 || !String.valueOf(c.getContentType()).startsWith("image/")) return null;
            byte[] d;
            try (InputStream in = c.getInputStream()) { d = readAll(in, 5_000_000); }
            keep = true;
            if (d.length == 0) return null;
            store(f, d);
            return d;
        } catch (Exception e) { return null; } finally { if (c != null && !keep) c.disconnect(); }
    }

    /** Si no se puede guardar (disco lleno), el mapa se ve igual. */
    static void store(File f, byte[] d) {
        File tmp = null;
        try {
            f.getParentFile().mkdirs();
            tmp = File.createTempFile("tile", null, f.getParentFile()); // el prefijo exige 3 letras o mas
            try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(d); }
            if (!tmp.renameTo(f)) tmp.delete();
        } catch (Exception e) { if (tmp != null) tmp.delete(); }
    }

    static byte[] readAll(InputStream in, int max) throws java.io.IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) {
            o.write(b, 0, n);
            if (o.size() > max) throw new java.io.IOException("Demasiado grande");
        }
        return o.toByteArray();
    }

    static long size(File f) {
        File[] l = f.listFiles();
        if (l == null) return f.length();
        long n = 0;
        for (File x : l) n += size(x);
        return n;
    }

    static void wipe(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) wipe(x);
        f.delete();
    }

    /** Lo que la interfaz (assets/app.js) puede pedir al telefono. */
    class Bridge {
        private volatile boolean cancel;
        private final ConcurrentHashMap<Integer, String> replies = new ConcurrentHashMap<>();

        private File data(String name) {
            if (!name.matches(NAME)) throw new IllegalArgumentException(name);
            File d = new File(getFilesDir(), "data");
            d.mkdirs();
            return new File(d, name);
        }

        @JavascriptInterface public void ready() { runOnUiThread(() -> { ready = true; if (!pendingGpx.isEmpty()) js("App.incoming()"); if (pendingZip >= 0) { js("App.restore(" + pendingZip + ")"); pendingZip = -1; } listen(); }); }

        @JavascriptInterface public String list() {
            data("x.json");
            String[] l = new File(getFilesDir(), "data").list();
            JSONArray a = new JSONArray();
            if (l != null) for (String n : l) if (!n.endsWith(".tmp")) a.put(n);
            return a.toString();
        }

        @JavascriptInterface public String read(String name) {
            try (InputStream in = new FileInputStream(data(name))) { return new String(readAll(in, 100_000_000), StandardCharsets.UTF_8); }
            catch (Exception e) { return ""; }
        }

        @JavascriptInterface public boolean write(String name, String s) {
            try { TrackService.write(data(name), s); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface public void delete(String name) { data(name).delete(); }

        @JavascriptInterface public boolean hasLocation() { return MainActivity.this.hasLocation(); }

        @JavascriptInterface public boolean gpsOn() {
            try { return lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception e) { return false; }
        }

        @JavascriptInterface public void askLocation() {
            runOnUiThread(() -> requestPermissions(Build.VERSION.SDK_INT >= 33
                    ? new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}
                    : new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOC));
        }

        @JavascriptInterface public void openSettings(String which) {
            Uri me = Uri.parse("package:" + getPackageName());
            Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me), i = details;
            if ("gps".equals(which)) i = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
            if ("battery".equals(which)) i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, me);
            if ("notif".equals(which)) i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            if ("autostart".equals(which)) i = new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
            Intent first = i;
            runOnUiThread(() -> { try { startActivity(first); } catch (Exception e) { launch(details); } });
        }

        /** rec, pause, resume, stopRec, follow, stopFollow */
        @JavascriptInterface public boolean track(String action, String payload) {
            if (!MainActivity.this.hasLocation()) return false;
            try {
                if (action.equals("rec") && !new File(getFilesDir(), TrackService.META).exists()) {
                    TrackService.clear(MainActivity.this);
                    TrackService.write(new File(getFilesDir(), TrackService.META), payload);
                }
                if (action.equals("follow")) TrackService.write(new File(getFilesDir(), TrackService.FOLLOW), payload);
                startForegroundService(new Intent(MainActivity.this, TrackService.class).setAction(action));
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface public void setVoice(boolean on) {
            getSharedPreferences("app", MODE_PRIVATE).edit().putBoolean("voice", on).apply();
            poke("voice");
        }

        /** Avisos sonoros en ruta y volumen de 10 a 100. */
        @JavascriptInterface public void setSound(boolean on, int volume) {
            getSharedPreferences("app", MODE_PRIVATE).edit().putBoolean("sound", on).putInt("volume", Math.max(10, Math.min(100, volume))).apply();
        }

        @JavascriptInterface public int ringer() { return Sonido.ringer(MainActivity.this); }

        /** Un video llega en trozos: entero no cabe de una vez por el puente. */
        @JavascriptInterface public boolean filePart(String name, String b64, boolean first) {
            if (!VIDEO.matcher(name).matches()) return false;
            File f = new File(Files.dir(MainActivity.this), name);
            if (first) { File[] old = Files.dir(MainActivity.this).listFiles((d, n) -> n.endsWith(".mp4") || n.endsWith(".webm")); if (old != null) for (File o : old) o.delete(); }
            else if (!f.exists() || f.length() > 300_000_000) return false;
            try (FileOutputStream o = new FileOutputStream(f, !first)) { o.write(java.util.Base64.getDecoder().decode(b64)); return true; }
            catch (Exception e) { f.delete(); return false; }
        }

        @JavascriptInterface public boolean shareFile(String name, String type) {
            if (!VIDEO.matcher(name).matches() || !new File(Files.dir(MainActivity.this), name).exists()) return false;
            return send(name, name.endsWith(".mp4") ? "video/mp4" : "video/webm");
        }

        @JavascriptInterface public void setEco(boolean on) { getSharedPreferences("app", MODE_PRIVATE).edit().putBoolean("eco", on).apply(); poke("eco"); }

        /** Que un cambio en ajustes valga tambien para la salida en curso. */
        private void poke(String action) { if (TrackService.recording || TrackService.following) track(action, ""); }

        /** Horas en milisegundos; 0 quita el recordatorio. */
        @JavascriptInterface public void remind(String turn, String back) {
            Reminder.set(MainActivity.this, Reminder.TURN, Long.parseLong(turn));
            Reminder.set(MainActivity.this, Reminder.BACK, Long.parseLong(back));
        }

        @JavascriptInterface public void buzz(boolean end) {
            try {
                android.os.Vibrator v = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                v.vibrate(android.os.VibrationEffect.createOneShot(end ? 700 : 150, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                android.media.ToneGenerator t = new android.media.ToneGenerator(android.media.AudioManager.STREAM_ALARM, 80);
                t.startTone(android.media.ToneGenerator.TONE_PROP_BEEP2, end ? 600 : 150);
                web.postDelayed(t::release, 900);
            } catch (Exception ignored) { }
        }

        @JavascriptInterface public void shareText(String text) {
            launch(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Enviar"));
        }

        /** Estado de todo lo que puede hacer fallar una grabacion. */
        @JavascriptInterface public String status() {
            JSONObject o = new JSONObject();
            try {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                android.content.pm.PackageInfo wv = WebView.getCurrentWebViewPackage();
                o.put("loc", MainActivity.this.hasLocation()).put("gps", gpsOn())
                        .put("notif", getSystemService(NotificationManager.class).areNotificationsEnabled())
                        .put("battery", pm.isIgnoringBatteryOptimizations(getPackageName()))
                        .put("saver", pm.isPowerSaveMode())
                        .put("compass", sensors != null && sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null)
                        .put("maker", Build.MANUFACTURER).put("model", Build.MODEL).put("sdk", Build.VERSION.SDK_INT)
                        .put("version", pi.versionName).put("webview", wv == null ? "" : wv.versionName)
                        .put("free", getFilesDir().getUsableSpace() / 1048576).put("data", size(new File(getFilesDir(), "data")) / 1048576.0);
            } catch (Exception ignored) { }
            return o.toString();
        }

        @JavascriptInterface public String crash() {
            File f = new File(getFilesDir(), CRASH);
            try (InputStream in = new FileInputStream(f)) { return new String(readAll(in, 100_000), StandardCharsets.UTF_8); }
            catch (Exception e) { return ""; }
        }

        /** Mira si hay version nueva publicada en GitHub. */
        @JavascriptInterface public void checkUpdate(boolean manual) {
            new Thread(() -> {
                try {
                    JSONObject o = new JSONObject(new String(get(UPDATES + "version.json", 100_000), StandardCharsets.UTF_8));
                    int mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                    if (o.getInt("code") > mine) js("App.update(" + o + "," + manual + ")");
                    else js("App.update(null," + manual + ")");
                } catch (Exception e) { js("App.update(false," + manual + ")"); }
            }).start();
        }

        /** Baja el APK, comprueba que ha llegado entero y abre el instalador. Android exige ademas que la firma sea la misma. */
        @JavascriptInterface public void installUpdate(String sha256) {
            if (!getPackageManager().canRequestPackageInstalls()) {
                launch(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                js("App.updateState('perm')");
                return;
            }
            new Thread(() -> {
                try {
                    File f = new File(Files.dir(MainActivity.this), "actualizacion.apk");
                    byte[] d = get(UPDATES + "El-Montanero-Ripolletense.apk", 150_000_000);
                    StringBuilder sb = new StringBuilder();
                    for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) sb.append(String.format("%02x", x));
                    if (!sb.toString().equalsIgnoreCase(sha256)) throw new java.io.IOException("Descarga incompleta");
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(d); }
                    if (!sameSigner(f)) { js("App.updateState('sig')"); return; }
                    launch(new Intent(Intent.ACTION_VIEW).setDataAndType(Files.uri(f.getName()), "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    js("App.updateState('ok')");
                } catch (Exception e) { js("App.updateState('error')"); }
            }).start();
        }

        /** Android rechaza una actualizacion con otra firma: mejor explicarlo antes que un "no instalada". */
        private boolean sameSigner(File apk) {
            try {
                PackageManager pm = getPackageManager();
                android.content.pm.PackageInfo a = pm.getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES), b = pm.getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNATURES);
                return b == null || b.signatures == null || a.signatures == null || java.util.Arrays.equals(a.signatures, b.signatures);
            } catch (Exception e) { return true; }
        }

        private byte[] get(String url, int max) throws java.io.IOException {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            try {
                c.setConnectTimeout(12000);
                c.setReadTimeout(60000);
                c.setRequestProperty("User-Agent", UA);
                if (c.getResponseCode() != 200) throw new java.io.IOException("HTTP " + c.getResponseCode());
                try (InputStream in = c.getInputStream()) { return readAll(in, max); }
            } finally { c.disconnect(); }
        }

        // ---- Cimas a la vista ----

        @JavascriptInterface public void look(boolean on) {
            runOnUiThread(() -> {
                looking = on;
                heading = -999;
                Sensor s = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
                if (s == null) return;
                sensors.unregisterListener(MainActivity.this);
                sensors.registerListener(MainActivity.this, s, on ? SensorManager.SENSOR_DELAY_GAME : SensorManager.SENSOR_DELAY_UI);
            });
        }

        private double fov;

        /** Grados que abarca el lado largo de la camara trasera; 0 si no se sabe. */
        @JavascriptInterface public double camFov() {
            if (fov > 0) return fov;
            try {
                android.hardware.camera2.CameraManager cm = (android.hardware.camera2.CameraManager) getSystemService(CAMERA_SERVICE);
                for (String id : cm.getCameraIdList()) {
                    android.hardware.camera2.CameraCharacteristics c = cm.getCameraCharacteristics(id);
                    Integer side = c.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);
                    android.util.SizeF z = c.get(android.hardware.camera2.CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
                    float[] f = c.get(android.hardware.camera2.CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
                    if (side == null || side != android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK || z == null || f == null || f.length == 0) continue;
                    double v = Math.toDegrees(2 * Math.atan(Math.max(z.getWidth(), z.getHeight()) / 2 / f[0]));
                    if (v > 40 && v < 90) fov = v;
                    break;
                }
            } catch (Exception ignored) { }
            return fov;
        }

        // ---- Pulsometro ----

        @JavascriptInterface public void pulse(String cmd) {
            Pulse.ear = o -> js("App.pulse(" + o + ")");
            runOnUiThread(() -> {
                if (cmd.equals("stop") || hasBluetooth()) { pulseDo(cmd); return; }
                pulseNext = cmd;
                requestPermissions(new String[]{"android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"}, REQ_BT);
            });
        }

        @JavascriptInterface public String pulseLog() { return own(Pulse.LOG); }

        private String own(String name) {
            try (InputStream in = new FileInputStream(new File(getFilesDir(), name))) { return new String(readAll(in, 20_000_000), StandardCharsets.UTF_8); } catch (Exception e) { return ""; }
        }

        // ---- Grupo y puntos marcados desde el aviso ----

        @JavascriptInterface public void group(String json) { getSharedPreferences("app", MODE_PRIVATE).edit().putString("group", json).apply(); }

        /** Los puntos se entregan una vez. */
        @JavascriptInterface public String marks() {
            File f = new File(getFilesDir(), TrackService.MARKS);
            if (!f.exists()) return "";
            String s = own(TrackService.MARKS);
            f.delete();
            return s;
        }

        @JavascriptInterface public void clearCrash() { new File(getFilesDir(), CRASH).delete(); }

        @JavascriptInterface public void backup(String name) {
            new Thread(() -> {
                String n = name.replaceAll("[^\\p{L}\\p{N} ._-]", "").trim() + ".zip";
                File f = new File(Files.dir(MainActivity.this), n);
                try (FileOutputStream o = new FileOutputStream(f)) {
                    pack(new File(getFilesDir(), "data"), o);
                } catch (Exception e) {
                    f.delete();
                    js("App.backedUp(false)");
                    return;
                }
                Uri u = Files.uri(n);
                Intent i = new Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("", u));
                launch(Intent.createChooser(i, "Guardar la copia"));
                js("App.backedUp(true)");
            }).start();
        }

        @JavascriptInterface public String readRestore(String name) {
            data(name);
            try (InputStream in = new FileInputStream(new File(restoreDir(), name))) { return new String(readAll(in, 100_000_000), StandardCharsets.UTF_8); }
            catch (Exception e) { return ""; }
        }

        /** Pasa a la carpeta buena rutas, fotos y croquis. Los ficheros de lista los fusiona antes la interfaz. */
        @JavascriptInterface public int applyRestore() {
            int bad = 0;
            File[] l = restoreDir().listFiles();
            if (l != null) for (File f : l) {
                String k = f.getName();
                if (!k.matches("(r|p|t)_.+")) continue;
                if (!f.renameTo(data(k))) bad++; // sustituye de una vez: nunca queda sin ninguno de los dos
            }
            data("index.json").delete();
            wipe(restoreDir());
            return bad;
        }

        @JavascriptInterface public void dropRestore() { wipe(restoreDir()); }

        /** Telefono, mapas o web, siempre fuera de la app. */
        @JavascriptInterface public void openUri(String uri) {
            if (uri.matches("(?s)(geo|tel|https?):.+")) launch(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
        }

        @JavascriptInterface public void clearRec() { TrackService.clear(MainActivity.this); }

        @JavascriptInterface public String recState() {
            try {
                int n;
                synchronized (TrackService.points) { n = TrackService.points.size(); }
                File m = new File(getFilesDir(), TrackService.META);
                JSONObject o = new JSONObject().put("recording", TrackService.recording).put("paused", TrackService.paused)
                        .put("following", TrackService.following).put("dev", TrackService.deviation).put("n", n)
                        .put("bat", TrackService.battery(MainActivity.this)).put("chg", TrackService.charging(MainActivity.this));
                if (m.exists()) try (InputStream in = new FileInputStream(m)) {
                    o.put("meta", new JSONObject(new String(readAll(in, 1_000_000), StandardCharsets.UTF_8)));
                }
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface public String recPoints(int from) {
            synchronized (TrackService.points) {
                List<String> p = TrackService.points;
                return from >= p.size() ? "" : String.join("\n", p.subList(Math.max(0, from), p.size()));
            }
        }

        @JavascriptInterface public void pickGpx() {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), REQ_GPX);
                } catch (Exception e) { js("toast('No se ha podido abrir el selector de archivos')"); }
            });
        }

        /** Un archivo cada vez; vacio cuando no quedan. */
        @JavascriptInterface public String takeGpx() { String t = pendingGpx.poll(); return t == null ? "" : t; }

        @JavascriptInterface public boolean shareGpx(String name, String gpx) { return share(name, ".gpx", "application/gpx+xml", gpx); }

        @JavascriptInterface public boolean shareClimbs(String name, String json) { return share(name, ".json", "application/json", json); }

        /** Imagen JPEG en base64. */
        @JavascriptInterface public boolean sharePicture(String name, String b64) {
            try { return share(name, ".jpg", "image/jpeg", java.util.Base64.getDecoder().decode(b64)); } catch (Exception e) { return false; }
        }

        /** Abre la impresora del telefono, que tambien guarda en PDF. La pagina es nuestra y va sin scripts. */
        @JavascriptInterface public boolean printHtml(String name, String html) {
            runOnUiThread(() -> {
                try {
                    WebView w = new WebView(MainActivity.this);
                    w.getSettings().setJavaScriptEnabled(false);
                    w.getSettings().setBlockNetworkLoads(true);
                    w.setWebViewClient(new WebViewClient() {
                        private boolean sent;
                        @Override public void onPageFinished(WebView v, String url) {
                            if (sent || isFinishing()) return;
                            sent = true;
                            try {
                                getSystemService(android.print.PrintManager.class).print(name, v.createPrintDocumentAdapter(name),
                                        new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build());
                            } catch (Exception e) { js("toast('No se ha podido crear la guía')"); }
                        }
                    });
                    printing = w; // si no se guarda, Android la borra a media impresion
                    w.loadDataWithBaseURL("https://montanero.app.local/", html, "text/html", "UTF-8", null);
                } catch (Exception e) { js("toast('No se ha podido crear la guía')"); }
            });
            return true;
        }

        private boolean share(String name, String ext, String type, String text) { return share(name, ext, type, text.getBytes(StandardCharsets.UTF_8)); }

        private boolean share(String name, String ext, String type, byte[] bytes) {
            try {
                String n = name.replaceAll("[^\\p{L}\\p{N} ._-]", "").trim();
                if (n.isEmpty() || n.startsWith(".")) n = "ruta";
                n += ext;
                try (java.io.FileOutputStream f = new java.io.FileOutputStream(new File(Files.dir(MainActivity.this), n))) { f.write(bytes); }
                return send(n, type);
            } catch (Exception e) { return false; }
        }

        private boolean send(String n, String type) {
            try {
                Uri u = Files.uri(n);
                Intent i = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, u)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("", u));
                launch(Intent.createChooser(i, "Compartir"));
                return true;
            } catch (Exception e) { return false; }
        }

        /** Consulta un servicio de datos abiertos. El resultado se recoge con takeHttp. */
        @JavascriptInterface public void post(int id, String url, String type, String body) {
            new Thread(() -> {
                String out = url.startsWith("https://ntfy.sh/") ? "ERR" : ""; // ahi una respuesta vacia es que no hay mensajes
                HttpURLConnection c = null;
                try {
                    boolean ok = false;
                    for (String base : SERVICES) ok |= url.startsWith(base);
                    ok |= url.matches(WIKI);
                    if (!ok) throw new IllegalArgumentException(url);
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(12000);
                    c.setReadTimeout(60000);
                    c.setRequestProperty("User-Agent", UA);
                    c.setRequestProperty("Accept", "application/json");
                    if (!body.isEmpty()) {
                        c.setRequestProperty("Content-Type", type);
                        c.setDoOutput(true);
                        c.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8));
                    }
                    if (c.getResponseCode() == 200) try (InputStream in = c.getInputStream()) { out = new String(readAll(in, 30_000_000), StandardCharsets.UTF_8); }
                } catch (Exception ignored) {
                } finally { if (c != null) c.disconnect(); }
                replies.put(id, out);
                js("App.http(" + id + ")");
            }).start();
        }

        @JavascriptInterface public String takeHttp(int id) { String t = replies.remove(id); return t == null ? "" : t; }

        /** Baja una lista de teselas en segundo plano. Solo se usa con los mapas del IGN. */
        @JavascriptInterface public void download(String json) {
            cancel = false;
            new Thread(() -> {
                int ok = 0, bad = 0, total = 0;
                try {
                    JSONArray a = new JSONArray(json);
                    total = a.length();
                    for (int i = 0; i < total && !cancel; i++) {
                        String u = a.getString(i);
                        File f = tileFile(u);
                        boolean have = f.length() > 0;
                        if (u.startsWith("https://tiles.mapterhorn.com/")) { if (!have || old(f)) fetch(u, f); ok++; } // relieve: donde no hay detalle se usa el mas basto
                        else if (u.startsWith("https://www.ign.es/") && ((have && !old(f)) || fetch(u, f) != null || have)) ok++; else bad++;
                        if (i % 10 == 9) js("App.progress(" + (i + 1) + "," + total + ")");
                    }
                } catch (Exception e) { bad++; }
                js("App.downloaded(" + ok + "," + bad + "," + cancel + ")");
            }).start();
        }

        @JavascriptInterface public void cancelDownload() { cancel = true; }

        @JavascriptInterface public double cacheMb() { return size(new File(getNoBackupFilesDir(), "tiles")) / 1048576.0; }

        @JavascriptInterface public void clearCache() { wipe(new File(getNoBackupFilesDir(), "tiles")); }

        /** Barra de estado a juego con el modo noche. */
        @JavascriptInterface public void bars(boolean night) {
            runOnUiThread(() -> {
                getWindow().setStatusBarColor(night ? 0xFF1B1815 : getColor(R.color.bg));
                View d = getWindow().getDecorView();
                int f = d.getSystemUiVisibility();
                d.setSystemUiVisibility(night ? f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            });
        }

        @JavascriptInterface public void keepScreen(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }
}
