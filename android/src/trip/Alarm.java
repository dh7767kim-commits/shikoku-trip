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
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;

/** 사이트가 계산해 준 알림 목록을 앱 전용 저장소에 두고, 다음 하나만 예약한다. 울릴 때마다 그다음을 예약한다. */
public class Alarm extends BroadcastReceiver {
  static final int GROUP = 2;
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
    long keep = "move".equals(kind) ? 3600000L : "meal".equals(kind) ? 3 * 3600000L : 14 * 3600000L; // 지난 알림은 저절로 사라진다
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.notify(id, new Notification.Builder(c, kind).setSmallIcon(R.drawable.pin).setColor(0xFF1F4E79).setContentTitle(title).setContentText(text.replace('\n', ' '))
      .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(p).setAutoCancel(true).setShowWhen(true).setTimeoutAfter(keep).setGroup("trip").setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN).build());
    if (others(m, id) == 0) return;
    /* 여러 개가 쌓이면 휴대폰이 하나로 묶는다. 묶음을 눌러도 가장 최근 알림의 날이 열리게 묶음을 직접 만든다 */
    m.notify(GROUP, new Notification.Builder(c, kind).setSmallIcon(R.drawable.pin).setColor(0xFF1F4E79).setContentTitle(title).setContentText(text.replace('\n', ' '))
      .setContentIntent(PendingIntent.getActivity(c, GROUP, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).setAutoCancel(true).setTimeoutAfter(14 * 3600000L).setGroup("trip").setGroupSummary(true).setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN).build());
  }

  static int others(NotificationManager m, int id) { int n = 0; for (StatusBarNotification x : m.getActiveNotifications()) if (x.getId() != id && x.getId() != GROUP) n++; return n; }

  /** 낱개를 모두 지운 뒤 묶음만 남지 않게 한다 */
  static void tidy(Context c) { NotificationManager m = c.getSystemService(NotificationManager.class); if (others(m, GROUP) == 0) m.cancel(GROUP); }

  @Override public void onReceive(Context c, Intent i) { fire(c); arm(c); }
}
