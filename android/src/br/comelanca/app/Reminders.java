package br.comelanca.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

// Lembrete diário: o app calcula o resumo dos próximos dias e agenda aqui; o Android mostra na hora certa,
// mesmo com o app fechado. Depois de reiniciar o celular, os alarmes são refeitos.
public class Reminders extends BroadcastReceiver {
    static final String PREFS = "lembretes";
    static final String CHANNEL = "lembretes";
    static final int MAX = 14;

    static void schedule(Context ctx, String json) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putString("list", json == null ? "[]" : json).apply();
        apply(ctx);
    }

    static void apply(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int i = 0; i < MAX; i++) am.cancel(pending(ctx, i, null, null));
        JSONArray a;
        try { a = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("list", "[]")); } catch (Exception e) { return; }
        long now = System.currentTimeMillis();
        for (int i = 0; i < a.length() && i < MAX; i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) continue;
            long at = o.optLong("at", 0);
            if (at <= now) continue;
            PendingIntent pi = pending(ctx, i, o.optString("title", "Lembrança"), o.optString("body", ""));
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static PendingIntent pending(Context ctx, int i, String title, String body) {
        Intent it = new Intent(ctx, Reminders.class).setAction("br.comelanca.app.LEMBRETE_" + i);
        if (title != null) { it.putExtra("title", title); it.putExtra("body", body); }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getBroadcast(ctx, i, it, flags);
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String act = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(act) || "android.intent.action.MY_PACKAGE_REPLACED".equals(act)) { apply(ctx); return; }
        if (act == null || !act.startsWith("br.comelanca.app.LEMBRETE_")) return;
        show(ctx, intent.getStringExtra("title"), intent.getStringExtra("body"));
    }

    static void show(Context ctx, String title, String body) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Lembrete diário", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Resumo das tarefas do dia");
            nm.createNotificationChannel(ch);
            b = new Notification.Builder(ctx, CHANNEL);
        } else {
            b = new Notification.Builder(ctx);
        }
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("module", "gov");
        PendingIntent pi = PendingIntent.getActivity(ctx, 100, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        b.setSmallIcon(R.drawable.ic_notify).setContentTitle(title == null ? "Lembrança" : title).setContentText(body == null ? "" : body)
            .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body)).setAutoCancel(true).setContentIntent(pi).setColor(0xFF5A3820);
        nm.notify(1, b.build());
    }
}
