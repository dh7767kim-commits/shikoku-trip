package trip;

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

/** 사이트가 계산해 준 알림 목록을 앱 전용 저장소에 두고, 다음 하나만 예약한다. 울릴 때마다 그다음을 예약한다. */
public class Alarm extends BroadcastReceiver {
  static final long LATE = 45 * 60000L; // 꺼져 있던 동안 지난 알림은 이만큼까지만 뒤늦게 보인다

  static SharedPreferences store(Context c) { return c.getSharedPreferences("alarm", 0); }

  static JSONArray list(Context c) { try { return new JSONArray(store(c).getString("list", "[]")); } catch (Exception e) { return new JSONArray(); } }

  static void save(Context c, JSONArray list) {
    fire(c);
    store(c).edit().putString("list", list.toString()).putLong("last", System.currentTimeMillis()).commit();
    arm(c);
  }

  static boolean exact(Context c) { return Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms(); }

  static long next(Context c) {
    JSONArray l = list(c); long now = System.currentTimeMillis(), n = 0;
    for (int i = 0; i < l.length(); i++) { long at = l.optJSONObject(i).optLong("at"); if (at > now && (n == 0 || at < n)) n = at; }
    return n;
  }

  static void arm(Context c) {
    AlarmManager am = c.getSystemService(AlarmManager.class);
    PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Alarm.class).setAction("trip.FIRE"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    long n = next(c);
    if (n == 0) am.cancel(p);
    else if (exact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n, p);
    else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, n, p);
  }

  /** 지난번에 보인 뒤로 때가 된 알림을 보인다 */
  static void fire(Context c) {
    long now = System.currentTimeMillis(), last = store(c).getLong("last", now); JSONArray l = list(c);
    for (int i = 0; i < l.length(); i++) {
      JSONObject o = l.optJSONObject(i); long at = o.optLong("at");
      if (at > last && at <= now && now - at < LATE) show(c, o.optString("title"), o.optString("text"), o.optString("go"), o.optString("kind", "plan"), (int) (at / 60000) * 8 + i % 8);
    }
    store(c).edit().putLong("last", now).commit();
  }

  static void channels(Context c) {
    NotificationManager m = c.getSystemService(NotificationManager.class); String[][] a = {{"move", "출발 시각"}, {"meal", "식당 고르기"}, {"plan", "내일·오늘 일정"}, {"book", "남은 예약"}};
    for (String[] x : a) m.createNotificationChannel(new NotificationChannel(x[0], x[1], NotificationManager.IMPORTANCE_HIGH));
  }

  static void show(Context c, String title, String text, String go, String kind, int id) {
    channels(c);
    Intent i = new Intent(c, Main.class).putExtra("go", go).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    PendingIntent p = PendingIntent.getActivity(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification n = new Notification.Builder(c, kind).setSmallIcon(R.drawable.pin).setColor(0xFF1F4E79).setContentTitle(title).setContentText(text.replace('\n', ' '))
      .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(p).setAutoCancel(true).setShowWhen(true).setTimeoutAfter("move".equals(kind) ? 3600000L : "meal".equals(kind) ? 3 * 3600000L : 14 * 3600000L).build(); // 지난 알림은 저절로 사라진다
    c.getSystemService(NotificationManager.class).notify(id, n);
  }

  @Override public void onReceive(Context c, Intent i) { fire(c); arm(c); }
}
