package es.ripolletense.montanero;

import android.content.Context;
import android.location.Location;
import android.os.SystemClock;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/** Manda la posicion al grupo mientras se graba o se sigue una ruta. Va cifrada con la clave del codigo: el buzon no puede leerla. Gemelo de grupo.js. */
final class Grupo {
    static final long EVERY = 240_000;
    private static final ExecutorService NET = Executors.newSingleThreadExecutor();
    private static volatile long last;

    private Grupo() { }

    static byte[] sha(String s) throws Exception { return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)); }

    static String topic(String key) throws Exception {
        StringBuilder b = new StringBuilder("mr");
        byte[] h = sha("tema" + key);
        for (int i = 0; i < 15; i++) b.append(String.format("%02x", h[i]));
        return b.toString();
    }

    static String seal(String key, String text, byte[] iv) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(sha("clave" + key), "AES"), new GCMParameterSpec(128, iv));
        byte[] d = c.doFinal(text.getBytes(StandardCharsets.UTF_8)), o = new byte[iv.length + d.length];
        System.arraycopy(iv, 0, o, 0, iv.length);
        System.arraycopy(d, 0, o, iv.length, d.length);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(o);
    }

    static void tick(Context c, Location l, double alt) {
        long now = SystemClock.elapsedRealtime();
        if (last > 0 && now - last < EVERY || !l.hasAccuracy() || l.getAccuracy() > 60) return;
        String g = c.getSharedPreferences("app", Context.MODE_PRIVATE).getString("group", "");
        if (g.isEmpty()) return;
        long before = last;
        last = now;
        int bat = TrackService.battery(c);
        NET.execute(() -> {
            HttpURLConnection h = null;
            try {
                JSONObject q = new JSONObject(g);
                if (!q.optBoolean("on")) return;
                String key = q.getString("key");
                JSONObject o = new JSONObject().put("i", q.getString("id")).put("n", q.optString("name")).put("k", "p").put("t", System.currentTimeMillis()).put("b", bat)
                        .put("a", new JSONArray().put(Math.round(l.getLatitude() * 1e5) / 1e5).put(Math.round(l.getLongitude() * 1e5) / 1e5));
                if (!Double.isNaN(alt)) o.put("e", Math.round(alt));
                byte[] iv = new byte[12];
                new SecureRandom().nextBytes(iv);
                h = (HttpURLConnection) new URL("https://ntfy.sh/" + topic(key)).openConnection();
                h.setConnectTimeout(12000);
                h.setReadTimeout(20000);
                h.setRequestProperty("User-Agent", MainActivity.UA);
                h.setRequestProperty("Content-Type", "text/plain");
                h.setDoOutput(true);
                h.getOutputStream().write(seal(key, o.toString(), iv).getBytes(StandardCharsets.UTF_8));
                if (h.getResponseCode() != 200) throw new java.io.IOException("HTTP");
                try (InputStream in = h.getInputStream()) { MainActivity.readAll(in, 100_000); }
            } catch (Exception e) { last = before == 0 ? now - EVERY + 60_000 : now - EVERY + 90_000; // sin cobertura: se prueba otra vez en un rato
            } finally { if (h != null) h.disconnect(); }
        });
    }
}
