package es.ripolletense.montanero;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.OnNmeaMessageListener;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.FileWriter;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Graba el track y vigila el seguimiento de rutas aunque la pantalla este apagada.
 * Cada punto se anade a rec.csv en cuanto llega: si el sistema mata la app no se pierde nada.
 */
public class TrackService extends Service implements LocationListener, OnNmeaMessageListener {
    static final String REC = "rec.csv", META = "rec.json", FOLLOW = "follow.json", MARKS = "marks.csv";
    static final float MAX_ACC = 35f, MIN_STEP = 3f;
    static final double OFF_ROUTE = 40;

    /** Puntos "lat,lon,alt,ms,precision,tramo". Compartida con la interfaz; se accede con synchronized. */
    static final List<String> points = new ArrayList<>();
    static volatile boolean running, recording, paused, following;
    static volatile double deviation = -1;

    private LocationManager lm;
    private PowerManager.WakeLock wake;
    private Location last;
    private double dist;
    private int seg;
    private long lastNote, lastAlert, mslAt;
    private double msl, geoid = Double.NaN;
    private boolean rawAlt;
    private int blind;
    private long batteryAt;
    private boolean batteryLow;
    private int offCount;
    private boolean joined;
    private long wokeAt;
    private TextToSpeech tts;
    private double[] route = new double[0];
    private double[][] cues = new double[0][];
    private String[] cueText = new String[0];
    private int cue;
    private double[] saidAt;
    private long stillSince, fastSince;
    private boolean stillSaid, fastSaid, onFoot;
    private Location pausedAt, stillRef;
    private boolean pauseSaid;
    private Sonido snd;
    private boolean arrived;
    private double atStart = -1;

    static void clear(Context c) {
        synchronized (points) { points.clear(); }
        new File(c.getFilesDir(), REC).delete();
        new File(c.getFilesDir(), META).delete();
        new File(c.getFilesDir(), MARKS).delete();
        new File(c.getFilesDir(), Pulse.LOG).delete();
    }

    /** Recupera en memoria una grabacion que quedo a medias. */
    static void restore(Context c) {
        synchronized (points) {
            if (!points.isEmpty()) return;
            File f = new File(c.getFilesDir(), REC);
            if (!f.exists()) return;
            try (InputStream in = new FileInputStream(f)) {
                String s = new String(MainActivity.readAll(in, 100_000_000), StandardCharsets.UTF_8);
                points.addAll(rows(s));
                // Si el movil se apago a medio escribir, el punto cortado se quita: el siguiente se pegaria a el
                String good = points.isEmpty() ? "" : String.join("\n", points) + "\n";
                if (!good.equals(s)) write(f, good);
            } catch (Exception ignored) { }
        }
    }

    static final Pattern ROW = Pattern.compile("-?\\d{1,2}\\.\\d+,-?\\d{1,3}\\.\\d+,(-?\\d+\\.\\d+)?,\\d{12,14},\\d{1,6},\\d{1,6}");

    /** Solo filas enteras: una linea rota no puede impedir que se recupere el resto. */
    static List<String> rows(String s) {
        List<String> o = new ArrayList<>();
        int a = 0;
        for (int b; (b = s.indexOf('\n', a)) >= 0; a = b + 1) { // lo que quede sin salto de linea esta a medias
            String l = s.substring(a, b);
            if (ROW.matcher(l).matches()) o.add(l);
        }
        return o;
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("rec", "Grabación en curso", NotificationManager.IMPORTANCE_LOW));
        NotificationChannel al = new NotificationChannel("off", "Aviso de desvío", NotificationManager.IMPORTANCE_HIGH);
        al.enableVibration(true);
        al.setVibrationPattern(new long[]{0, 400, 200, 400});
        nm.createNotificationChannel(al);
        wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "montanero:track");
        wake.setReferenceCounted(false);
        snd = new Sonido(this);
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        String a = intent == null ? "restore" : String.valueOf(intent.getAction());
        // Hay que pasar a primer plano antes de nada, tambien cuando vamos a parar.
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(1, note());
        } catch (Exception e) {
            lost();
            stopSelf(); // los puntos siguen en rec.csv: la app ofrecera continuar
            return START_NOT_STICKY;
        }
        switch (a) {
            case "rec":
            case "restore":
                // Si ya se habia pulsado Terminar, no se vuelve a grabar sola
                if (a.equals("rec") || (new File(getFilesDir(), META).exists() && prefs().getBoolean("rec", true))) {
                    if (!recording) { restore(this); resumeFromPoints(); }
                    recording = true;
                    began = 0;
                    onFoot = footAct();
                    stillSince = 0; stillSaid = false; fastSince = 0; fastSaid = false;
                    prefs().edit().putBoolean("rec", true).apply();
                    getSystemService(NotificationManager.class).cancel(4);
                    paused = a.equals("restore") && prefs().getBoolean("paused", false);
                }
                if (a.equals("restore")) loadRoute();
                break;
            case "pause": if (!paused) snd.play("pausa"); paused = true; last = null; pausedAt = null; pauseSaid = false; getSystemService(NotificationManager.class).cancel(6); break;
            case "resume": if (paused) snd.play("sigue"); paused = false; last = null; seg++; stillSince = 0; stillSaid = false; getSystemService(NotificationManager.class).cancel(6); break;
            case "stopRec": getSystemService(NotificationManager.class).cancel(6); recording = false; paused = false; prefs().edit().putBoolean("rec", false).apply(); break;
            case "mark": mark(); break;
            case "follow": loadRoute(); break;
            case "stopFollow":
                following = false; deviation = -1; route = new double[0]; cues = new double[0][];
                new File(getFilesDir(), FOLLOW).delete();
                getSystemService(NotificationManager.class).cancel(2);
                break;
            case "eco": lm.removeUpdates(this); lm.removeNmeaListener(this); running = false; break; // cambia el ritmo sin parar
            default: break;
        }
        prefs().edit().putBoolean("paused", recording && paused).apply();
        if (!recording && !following) { stopSelf(); return START_NOT_STICKY; }
        if (tts == null && voice()) tts = new TextToSpeech(this, s -> { if (s == TextToSpeech.SUCCESS && tts != null) tune(); });
        if (!listen()) { lost(); stopSelf(); return START_NOT_STICKY; }
        notifyNow();
        return START_STICKY;
    }

    /** Se ha cortado sin que nadie lo pidiera: hay que decirlo, no dejar que se descubra en casa. */
    private void lost() {
        boolean was = recording || (new File(getFilesDir(), META).exists() && prefs().getBoolean("rec", true)), route = following || new File(getFilesDir(), FOLLOW).exists();
        recording = following = false;
        if (!was && !route) return;
        try {
            getSystemService(NotificationManager.class).notify(4, new Notification.Builder(this, "off").setSmallIcon(R.drawable.ic_stat)
                    .setContentTitle(was ? "Se ha cortado la grabación" : "Ya no sigo la ruta")
                    .setContentText(was ? "Lo grabado está guardado. Toca para continuar." : "Toca para volver a activarlo.")
                    .setColor(0xFFB3241A).setContentIntent(open()).setAutoCancel(true).build());
        } catch (Exception ignored) { }
    }

    private void resumeFromPoints() {
        synchronized (points) {
            dist = 0; seg = 0; last = null;
            double[] p = null; int ps = -1;
            for (String l : points) {
                String[] f = l.split(",");
                double[] q = {Double.parseDouble(f[0]), Double.parseDouble(f[1])};
                int s = Integer.parseInt(f[5]);
                if (p != null && s == ps) dist += metres(p[0], p[1], q[0], q[1]);
                p = q; ps = s;
            }
            if (ps >= 0) seg = ps + 1;
        }
    }

    private void loadRoute() {
        File f = new File(getFilesDir(), FOLLOW);
        if (!f.exists()) return;
        try (BufferedReader r = new BufferedReader(new FileReader(f))) {
            StringBuilder sb = new StringBuilder();
            for (String l; (l = r.readLine()) != null; ) sb.append(l);
            JSONArray a = new JSONObject(sb.toString()).getJSONArray("line");
            route = new double[a.length()];
            for (int i = 0; i < route.length; i++) route[i] = a.getDouble(i);
            following = route.length >= 4;
            offCount = 0; lastAlert = 0;
            boolean same = loadCues(new JSONObject(sb.toString()));
            if (!same) { joined = false; doneAt = -1; arrived = false; atStart = -1; }
            along = lengths(route);
            cueAlong = new double[cues.length];
            double p = -1;
            for (int i = 0; i < cues.length; i++) cueAlong[i] = p = progress(route, along, cues[i][0], cues[i][1], p);
        } catch (Exception e) { following = false; }
    }

    private String followId = "";
    private double[] along = new double[0], cueAlong = new double[0];
    private double doneAt = -1;
    private long began, markedAt;


    /** Cruces de la ruta. Si solo han llegado los cruces de la ruta que ya se seguia, no se empieza de cero. */
    private boolean loadCues(JSONObject o) throws org.json.JSONException {
        JSONArray a = o.optJSONArray("cues");
        int n = a == null ? 0 : a.length();
        double[][] q = new double[n][];
        String[] t = new String[n];
        for (int i = 0; i < n; i++) { JSONArray c = a.getJSONArray(i); q[i] = new double[]{c.getDouble(0), c.getDouble(1)}; t[i] = c.getString(2); }
        cues = q; cueText = t; cue = 0; saidAt = null;
        String id = o.optString("id");
        boolean same = !id.isEmpty() && id.equals(followId);
        followId = id;
        return same;
    }

    /** El siguiente cruce que toca avisar en este sitio, o -1. En una ida y vuelta se pasa dos veces por el mismo. */
    static int cueAt(double[][] cues, int from, double[] said, double lat, double lon, double radius) {
        boolean gone = said == null || metres(said[0], said[1], lat, lon) > radius + 25;
        for (int i = from; i < cues.length; i++) {
            if (!gone && i > from) return -1;
            if (metres(cues[i][0], cues[i][1], lat, lon) > radius) continue;
            if (!gone && metres(cues[i][0], cues[i][1], said[0], said[1]) < 15) return -1;
            return i;
        }
        return -1;
    }

    private void checkCues(Location l, float acc) {
        if (cues.length == 0) return;
        double radius = Math.max(40, Math.min(130, (l.hasSpeed() ? l.getSpeed() : 1) * 9)) + Math.min(acc, 20);
        if (saidAt != null && metres(saidAt[0], saidAt[1], l.getLatitude(), l.getLongitude()) > radius + 25) saidAt = null; // ya ha salido de ese cruce
        int i = cueAt(cues, cue, saidAt, l.getLatitude(), l.getLongitude(), radius);
        if (i < 0) return;
        cue = i + 1; saidAt = cues[i];
        long d = Math.round(metres(cues[i][0], cues[i][1], l.getLatitude(), l.getLongitude()) / 10) * 10;
        say(d < 20 ? "Ahora, " + cueText[i] : "En " + d + " metros, " + cueText[i], turn(cueText[i]));
    }

    /** Al llegar al final, una sola vez y habiendo hecho al menos media ruta: en las circulares la salida es la llegada. */
    private void checkEnd() {
        if (along.length < 2 || doneAt < 0) return;
        double tot = along[along.length - 1];
        if (atStart < 0) atStart = doneAt;
        if (arrived || tot < 300 || tot - doneAt > 35 || atStart > tot * .7) return;
        arrived = true;
        say("Has llegado al final de la ruta", "llegada");
    }

    private boolean footAct() {
        try (InputStream in = new FileInputStream(new File(getFilesDir(), META))) {
            return new JSONObject(new String(MainActivity.readAll(in, 100_000), StandardCharsets.UTF_8)).optString("act").matches("Senderismo|Trail running|Alpinismo|Raquetas|Vía ferrata|Paseo");
        } catch (Exception e) { return false; }
    }

    private void hint(String title, String text) {
        say(title, "aviso");
        getSystemService(NotificationManager.class).notify(6, new Notification.Builder(this, "off").setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title).setContentText(text).setColor(0xFFB3241A).setContentIntent(open()).setAutoCancel(true).build());
    }

    /** Despistes de siempre: seguir en pausa, no parar al acabar o grabar la vuelta en coche. Se dice una vez. */
    private void checkSlips(Location l) {
        if (!recording || !l.hasAccuracy() || l.getAccuracy() > MAX_ACC) return;
        long now = SystemClock.elapsedRealtime();
        if (paused) {
            if (pausedAt == null) { pausedAt = l; return; }
            if (!pauseSaid && metres(pausedAt.getLatitude(), pausedAt.getLongitude(), l.getLatitude(), l.getLongitude()) > 200) { pauseSaid = true; hint("La grabación sigue en pausa", "Te has movido 200 metros. Toca para reanudar."); }
            return;
        }
        if (onFoot && l.hasSpeed() && l.getSpeed() > 9) {
            if (fastSince == 0) fastSince = now;
            else if (!fastSaid && now - fastSince > 60_000) { fastSaid = true; hint("¿Vas en coche?", "Sigues grabando la ruta. Toca para terminarla."); }
        } else if (!l.hasSpeed() || l.getSpeed() < 3) fastSince = 0;
        if (stillSince > 0 && !stillSaid && now - stillSince > 25 * 60_000) { stillSaid = true; hint("Llevas 25 minutos parado", "Si has acabado, toca para terminar la ruta."); }
    }

    private android.content.SharedPreferences prefs() { return getSharedPreferences("app", MODE_PRIVATE); }

    /** Ahorro: un punto cada 5 s en vez de cada segundo. */
    private boolean eco() { return prefs().getBoolean("eco", false); }

    static int battery(Context c) { return ((BatteryManager) c.getSystemService(BATTERY_SERVICE)).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY); }

    static boolean charging(Context c) { return ((BatteryManager) c.getSystemService(BATTERY_SERVICE)).isCharging(); }

    private void checkBattery() {
        long now = SystemClock.elapsedRealtime();
        if (batteryLow || (batteryAt > 0 && now - batteryAt < 60000)) return;
        batteryAt = now;
        int b = battery(this);
        if (b <= 0 || b > 15 || charging(this)) return;
        batteryLow = true;
        say("Te queda poca batería", "aviso");
        getSystemService(NotificationManager.class).notify(3, new Notification.Builder(this, "off").setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("Queda un " + b + " % de batería").setContentText("Guarda algo para una llamada de emergencia")
                .setColor(0xFFB3241A).setContentIntent(open()).setAutoCancel(true).build());
    }

    private boolean voice() { return prefs().getBoolean("voice", false); }

    private void say(String text) { say(text, null); }

    /** Primero la senal, que se entiende sin escuchar, y detras la frase. */
    private void say(String text, String sound) {
        boolean rang = sound != null && snd.play(sound);
        if (tts == null || !voice()) return;
        long wait = !rang ? 0 : sound.equals("desvio") || sound.equals("llegada") ? 1250 : 600;
        if (wait > 0) tts.playSilentUtterance(wait, TextToSpeech.QUEUE_ADD, "pausa");
        tts.speak(text, TextToSpeech.QUEUE_ADD, null, "aviso");
        snd.hold(wait + 1200 + text.length() * 75L);
    }

    /** La mejor voz en espanol que haya instalada y que no necesite conexion. */
    private void tune() {
        tts.setLanguage(new Locale("es", "ES"));
        try {
            tts.setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
            android.speech.tts.Voice best = tts.getVoice();
            if (tts.getVoices() != null) for (android.speech.tts.Voice v : tts.getVoices()) {
                if (v.isNetworkConnectionRequired() || !v.getLocale().getLanguage().equals("es") || !v.getLocale().getCountry().equals("ES")) continue;
                if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                if (best == null || !"ES".equals(best.getLocale().getCountry()) || v.getQuality() > best.getQuality()) best = v;
            }
            if (best != null) tts.setVoice(best);
        } catch (Exception ignored) { } // algunos motores no dejan elegir: vale la que traen
    }

    /** La senal de un cruce segun lo que diga su texto. */
    static String turn(String t) {
        String s = t.toLowerCase(Locale.ROOT);
        return s.contains("izquierda") ? "izquierda" : s.contains("derecha") ? "derecha" : "cruce";
    }

    private boolean listen() {
        if (running) return true;
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, eco() ? 5000 : 1000, 0, this, Looper.getMainLooper());
            lm.addNmeaListener(this, new Handler(Looper.getMainLooper()));
            running = true;
            wake.acquire(24 * 3600 * 1000L);
            wokeAt = SystemClock.elapsedRealtime();
            return true;
        } catch (SecurityException | IllegalArgumentException e) { return false; }
    }

    @Override public void onDestroy() {
        lm.removeUpdates(this);
        lm.removeNmeaListener(this);
        if (tts != null) { tts.stop(); tts.shutdown(); tts = null; }
        if (wake.isHeld()) wake.release();
        snd.close();
        running = false;
        getSystemService(NotificationManager.class).cancel(5);
    }

    /** El GPS da altura sobre el elipsoide (unos 50 m de mas en Espana); la trama GGA trae la altura sobre el mar. */
    @Override public void onNmeaMessage(String m, long t) {
        double v = ggaAltitude(m);
        if (!Double.isNaN(v)) { msl = v; mslAt = SystemClock.elapsedRealtime(); }
    }

    static double ggaAltitude(String m) {
        if (m == null || m.length() < 6 || !m.startsWith("GGA", 3)) return Double.NaN;
        String[] f = m.split(",");
        if (f.length < 10 || f[9].isEmpty() || f[6].equals("0")) return Double.NaN;
        try { return Double.parseDouble(f[9]); } catch (NumberFormatException e) { return Double.NaN; }
    }

    @Override public void onLocationChanged(Location l) {
        checkBattery();
        if (SystemClock.elapsedRealtime() - wokeAt > 3600_000) { wokeAt = SystemClock.elapsedRealtime(); wake.acquire(24 * 3600 * 1000L); } // travesias de varios dias
        if (following) checkRoute(l);
        Grupo.tick(this, l, altitudeNow(l));
        checkSlips(l);
        if (!recording || paused || !l.hasAccuracy() || l.getAccuracy() > MAX_ACC) return;
        if (last != null) {
            double d = metres(last.getLatitude(), last.getLongitude(), l.getLatitude(), l.getLongitude());
            double dt = (l.getTime() - last.getTime()) / 1000.0;
            if (dt <= 0 || d < Math.max(MIN_STEP, l.getAccuracy() / 3)) { if (stillSince == 0) stillSince = SystemClock.elapsedRealtime(); return; } // parado, el GPS baila: no sumar metros falsos
            if (d / dt > 80) return; // salto imposible del GPS
            if ((int) ((dist + d) / 1000) > (int) (dist / 1000)) {
                int k = (int) ((dist + d) / 1000);
                say(k == 1 ? "Un kilómetro" : k + " kilómetros", "km");
            }
            dist += d;
            if (stillRef == null || metres(stillRef.getLatitude(), stillRef.getLongitude(), l.getLatitude(), l.getLongitude()) > 60) { stillRef = l; stillSince = 0; stillSaid = false; } // el baile del GPS no cuenta como andar
            else if (stillSince == 0) stillSince = SystemClock.elapsedRealtime();
        }
        last = l;
        double h = altitude(l);
        String alt = Double.isNaN(h) ? "" : String.format(Locale.US, "%.1f", h);
        String row = String.format(Locale.US, "%.6f,%.6f,%s,%d,%.0f,%d",
                l.getLatitude(), l.getLongitude(), alt, l.getTime(), l.getAccuracy(), seg);
        synchronized (points) { points.add(row); }
        try (FileWriter w = new FileWriter(new File(getFilesDir(), REC), true)) { w.write(row + "\n"); }
        catch (Exception ignored) { }
        long now = SystemClock.elapsedRealtime();
        if (now - lastNote > 5000) { lastNote = now; notifyNow(); }
    }

    /** Nunca mezcla las dos referencias de altura en una misma ruta: apareceria una subida falsa de 50 m. */
    private double altitude(Location l) {
        if (!rawAlt) {
            if (mslAt > 0 && SystemClock.elapsedRealtime() - mslAt < 5000) {
                if (l.hasAltitude()) geoid = l.getAltitude() - msl;
                return msl;
            }
            if (!Double.isNaN(geoid) && l.hasAltitude()) return l.getAltitude() - geoid;
            if (Build.VERSION.SDK_INT >= 34 && l.hasMslAltitude()) return l.getMslAltitudeMeters();
            if (++blind < 20 || !l.hasAltitude()) return Double.NaN; // margen para que llegue la trama GGA
            rawAlt = Double.isNaN(geoid) && mslAt == 0;
        }
        return rawAlt && l.hasAltitude() ? l.getAltitude() : Double.NaN;
    }

    private void checkRoute(Location l) {
        double min = distanceTo(route, l.getLatitude(), l.getLongitude());
        deviation = min;
        float acc = l.hasAccuracy() ? l.getAccuracy() : 0;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (min < OFF_ROUTE + acc) {
            if (offCount >= (eco() ? 2 : 4)) { nm.cancel(2); say("Has vuelto a la ruta", "vuelta"); }
            offCount = 0;
            joined = true;
            doneAt = progress(route, along, l.getLatitude(), l.getLongitude(), doneAt);
            checkCues(l, acc);
            checkEnd();
            if (!recording && SystemClock.elapsedRealtime() - lastNote > 8000) { lastNote = SystemClock.elapsedRealtime(); notifyNow(); }
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (++offCount >= (eco() ? 2 : 4) && (lastAlert == 0 || (joined && now - lastAlert > 60000))) { // camino del inicio basta con decirlo una vez
            lastAlert = now;
            say(joined ? "Te has desviado de la ruta" : "Aún no estás en la ruta", joined ? "desvio" : "aviso");
            nm.notify(2, new Notification.Builder(this, "off").setSmallIcon(R.drawable.ic_stat)
                    .setContentTitle(joined ? "Te has desviado de la ruta" : "Aún no estás en la ruta")
                    .setContentText("La tienes a " + (min < 1000 ? Math.round(min) + " m" : String.format(new Locale("es"), "%.1f km", min / 1000)))
                    .setColor(0xFFB3241A).setContentIntent(open()).setAutoCancel(true).build());
        }
    }

    /** Altura sin tocar el estado de la grabacion. */
    private double altitudeNow(Location l) {
        if (mslAt > 0 && SystemClock.elapsedRealtime() - mslAt < 8000) return msl;
        return !Double.isNaN(geoid) && l.hasAltitude() ? l.getAltitude() - geoid : Double.NaN;
    }

    /** Punto marcado desde el aviso, sin desbloquear. La interfaz lo recoge al abrirse. */
    private void mark() {
        Location l = last;
        if (!recording || l == null) return;
        double h = altitudeNow(l);
        try (FileWriter w = new FileWriter(new File(getFilesDir(), MARKS), true)) {
            w.write(String.format(Locale.US, "%.6f,%.6f,%s,%d%n", l.getLatitude(), l.getLongitude(), Double.isNaN(h) ? "" : String.format(Locale.US, "%.1f", h), System.currentTimeMillis()));
            markedAt = System.currentTimeMillis();
            say("Punto marcado", "aviso");
        } catch (Exception ignored) { }
    }

    /** Metros recorridos en cada vertice. */
    static double[] lengths(double[] r) {
        double[] o = new double[r.length / 2];
        for (int i = 1; i < o.length; i++) o[i] = o[i - 1] + metres(r[i * 2 - 2], r[i * 2 - 1], r[i * 2], r[i * 2 + 1]);
        return o;
    }

    /** Metros desde la salida hasta aqui. Si la ruta pasa dos veces por el sitio, sigue desde donde ibas. */
    static double progress(double[] r, double[] len, double lat, double lon, double prev) {
        double kx = 111320 * Math.cos(Math.toRadians(lat)), ky = 110574, min = distanceTo(r, lat, lon), best = -1, cost = Double.MAX_VALUE;
        for (int i = 0; i + 3 < r.length; i += 2) {
            double ax = (r[i + 1] - lon) * kx, ay = (r[i] - lat) * ky, dx = (r[i + 3] - lon) * kx - ax, dy = (r[i + 2] - lat) * ky - ay, l2 = dx * dx + dy * dy;
            double t = l2 == 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)), d = Math.hypot(ax + t * dx, ay + t * dy);
            if (d > min + 25) continue;
            double at = len[i / 2] + t * (len[i / 2 + 1] - len[i / 2]), c = d + (prev < 0 ? at * 1e-3 : Math.min(400, Math.abs(at - prev)) * .5 + Math.abs(at - prev) * 1e-3);
            if (c < cost) { cost = c; best = at; }
        }
        return best;
    }

    private static String far(double m) { return m < 1000 ? Math.round(m / 10) * 10 + " m" : String.format(new Locale("es"), "%.1f km", m / 1000); }

    /** Distancia en metros del punto a la polilinea [lat,lon,lat,lon...]. */
    static double distanceTo(double[] r, double lat, double lon) {
        double kx = 111320 * Math.cos(Math.toRadians(lat)), ky = 110574, best = Double.MAX_VALUE;
        for (int i = 0; i + 3 < r.length; i += 2) {
            double ax = (r[i + 1] - lon) * kx, ay = (r[i] - lat) * ky, bx = (r[i + 3] - lon) * kx, by = (r[i + 2] - lat) * ky;
            double dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
            double t = len == 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
            best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
        }
        return best;
    }

    static double metres(double la1, double lo1, double la2, double lo2) {
        double p = Math.PI / 180, a = Math.pow(Math.sin((la2 - la1) * p / 2), 2)
                + Math.cos(la1 * p) * Math.cos(la2 * p) * Math.pow(Math.sin((lo2 - lo1) * p / 2), 2);
        return 12742000 * Math.asin(Math.sqrt(a));
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent act(String a, int code) {
        return PendingIntent.getService(this, code, new Intent(this, TrackService.class).setAction(a), PendingIntent.FLAG_IMMUTABLE);
    }

    /** Lo que se ve con la pantalla bloqueada. Lleva distancias, nunca la posicion. */
    private Notification note() {
        String km = String.format(new Locale("es"), "%.2f km", dist / 1000);
        List<String> t = new ArrayList<>();
        int pct = -1;
        if (following && doneAt >= 0 && along.length > 1) {
            double tot = along[along.length - 1], left = Math.max(0, tot - doneAt);
            pct = tot > 0 ? (int) Math.round(doneAt / tot * 1000) : -1;
            t.add(deviation >= OFF_ROUTE * 1.6 ? "Fuera de la ruta, a " + far(deviation) : left < 30 ? "Has llegado" : "Quedan " + far(left));
            for (int i = 0; i < cueAlong.length; i++) if (cueAlong[i] > doneAt + 5) { t.add("En " + far(cueAlong[i] - doneAt) + ", " + cueText[i]); break; }
        } else if (following) t.add("Te aviso si te desvías");
        if (markedAt > 0 && System.currentTimeMillis() - markedAt < 60_000) t.add("Punto marcado");
        String title = recording ? (paused ? "En pausa, " : "Grabando, ") + km : "Siguiendo ruta";
        Notification.Builder b = new Notification.Builder(this, "rec").setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title).setContentText(t.isEmpty() ? (recording ? "Toca para abrir" : "") : String.join(". ", t))
                .setStyle(new Notification.BigTextStyle().bigText(t.isEmpty() ? "Toca para abrir" : String.join("\n", t)))
                .setVisibility(Notification.VISIBILITY_PUBLIC).setColor(0xFFB3241A).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open());
        if (pct >= 0) b.setProgress(1000, Math.min(1000, pct), false);
        if (recording && !paused) {
            if (began == 0) began = start();
            if (began > 0) b.setShowWhen(true).setWhen(began).setUsesChronometer(true);
        }
        if (recording) {
            b.addAction(new Notification.Action.Builder(null, paused ? "Reanudar" : "Pausar", act(paused ? "resume" : "pause", 1)).build());
            if (!paused && last != null) b.addAction(new Notification.Action.Builder(null, "Marcar punto", act("mark", 3)).build());
        } else if (following) b.addAction(new Notification.Action.Builder(null, "Dejar de seguir", act("stopFollow", 2)).build()); // si se olvida, gasta la bateria
        return b.build();
    }

    private long start() {
        try (InputStream in = new FileInputStream(new File(getFilesDir(), META))) {
            return new JSONObject(new String(MainActivity.readAll(in, 100_000), StandardCharsets.UTF_8)).optLong("start", -1);
        } catch (Exception e) { return -1; }
    }

    private void notifyNow() { getSystemService(NotificationManager.class).notify(1, note()); }

    // Obligatorios en Android 8 a 10, donde aun no traen implementacion por defecto.
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { getSystemService(NotificationManager.class).cancel(5); }

    @Override public void onProviderDisabled(String p) {
        if (!recording && !following) return;
        say("El GPS está apagado", "aviso");
        getSystemService(NotificationManager.class).notify(5, new Notification.Builder(this, "off").setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("El GPS está apagado").setContentText(recording ? "No se está grabando. Enciende la ubicación." : "No puedo avisarte si te desvías.")
                .setColor(0xFFB3241A).setContentIntent(open()).setAutoCancel(true).build());
    }

    static void write(File f, String s) throws java.io.IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) {
            o.write(s.getBytes(StandardCharsets.UTF_8));
            o.getFD().sync();
        }
        if (!tmp.renameTo(f)) throw new java.io.IOException("rename");
    }
}
