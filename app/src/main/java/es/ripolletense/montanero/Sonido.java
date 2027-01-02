package es.ripolletense.montanero;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.SoundPool;
import android.os.Handler;
import android.os.Looper;
import java.util.HashMap;
import java.util.Map;

/** Avisos sonoros en ruta, con la pantalla apagada. Mientras suenan, la musica baja y luego vuelve a su sitio. */
final class Sonido {
    private static final String[] ALL = {"izquierda", "derecha", "cruce", "desvio", "vuelta", "km", "llegada", "pausa", "sigue", "aviso"};
    static final AudioAttributes GUIDE = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    private final Context c;
    private final AudioManager am;
    private final Map<String, Integer> ids = new HashMap<>();
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable free = this::release;
    private SoundPool pool;
    private AudioFocusRequest focus;
    private long until;

    Sonido(Context c) {
        this.c = c;
        am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        try {
            pool = new SoundPool.Builder().setMaxStreams(2).setAudioAttributes(GUIDE).build();
            for (String n : ALL) {
                try (AssetFileDescriptor f = c.getAssets().openFd("snd/" + n + ".ogg")) { ids.put(n, pool.load(f, 1)); }
            }
        } catch (Exception e) { close(); } // sin sonidos, los avisos siguen saliendo por vibracion y voz
    }

    /** 2 normal, 1 vibracion, 0 silencio. */
    static int ringer(Context c) {
        try { return ((AudioManager) c.getSystemService(Context.AUDIO_SERVICE)).getRingerMode(); } catch (Exception e) { return 2; }
    }

    private boolean phones() {
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == AudioDeviceInfo.TYPE_USB_HEADSET) return true;
        }
        return false;
    }

    /** Devuelve si ha sonado: entonces la voz espera un momento. */
    boolean play(String name) {
        try {
            SharedPreferences p = c.getSharedPreferences("app", Context.MODE_PRIVATE);
            Integer id = ids.get(name);
            if (pool == null || id == null || !p.getBoolean("sound", true) || ringer(c) != AudioManager.RINGER_MODE_NORMAL && !phones()) return false;
            float v = Math.max(.1f, Math.min(1f, p.getInt("volume", 70) / 100f));
            hold(name.equals("desvio") || name.equals("llegada") ? 1700 : 900);
            return pool.play(id, v, v, 1, 0, 1f) != 0;
        } catch (Exception e) { return false; }
    }

    /** Baja lo que este sonando durante estos milisegundos. */
    void hold(long ms) {
        try {
            long end = System.currentTimeMillis() + ms;
            if (end < until) return;
            until = end;
            if (focus == null) {
                focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(GUIDE).build();
                am.requestAudioFocus(focus);
            }
            h.removeCallbacks(free);
            h.postDelayed(free, ms);
        } catch (Exception ignored) { }
    }

    private void release() {
        if (focus != null) try { am.abandonAudioFocusRequest(focus); } catch (Exception ignored) { }
        focus = null;
        until = 0;
    }

    void close() {
        h.removeCallbacks(free);
        release();
        if (pool != null) pool.release();
        pool = null;
    }
}
