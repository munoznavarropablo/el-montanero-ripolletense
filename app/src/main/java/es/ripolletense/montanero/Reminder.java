package es.ripolletense.montanero;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Recordatorios del plan de salida: hora de dar la vuelta y hora de avisar de que has vuelto. */
public class Reminder extends BroadcastReceiver {
    static final int TURN = 11, BACK = 12;

    @Override public void onReceive(Context c, Intent i) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("plan", "Plan de salida", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
        boolean turn = i.getIntExtra("id", BACK) == TURN;
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        nm.notify(turn ? TURN : BACK, new Notification.Builder(c, "plan").setSmallIcon(R.drawable.ic_stat).setColor(0xFFB3241A)
                .setContentTitle(turn ? "Es tu hora de dar la vuelta" : "¿Ya has vuelto?")
                .setContentText(turn ? "La que te pusiste para llegar con margen" : "Avisa a quien le mandaste el plan")
                .setContentIntent(open).setAutoCancel(true).build());
    }

    static void set(Context c, int id, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, id, new Intent(c, Reminder.class).putExtra("id", id), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(p);
        if (at > System.currentTimeMillis()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        else c.getSystemService(NotificationManager.class).cancel(id);
    }
}
