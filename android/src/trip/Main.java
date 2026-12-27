package trip;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.OutputStream;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

/** 여행 사이트를 그대로 보여 주고, 사이트가 계산한 알림을 휴대폰에 예약한다. */
public class Main extends Activity {
  static final String HOST = "dh7767kim-commits.github.io", ROOT = "/shikoku-trip/", HOME = "https://" + HOST + ROOT;
  WebView web; Cache cache; boolean shown; String first = "", token = UUID.randomUUID().toString();

  static boolean ours(Uri u) { return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(ROOT); }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); cache = new Cache(this); Alarm.channels(this); Alarm.fire(this); Alarm.arm(this); build(goOf(getIntent()));
  }

  void build(String go) {
    shown = false; web = new WebView(this); setContentView(web, new ViewGroup.LayoutParams(-1, -1));
    WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setUserAgentString(s.getUserAgentString() + " TripApp/1");
    web.addJavascriptInterface(new Bridge(), "TripApp"); web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (!r.isForMainFrame() || ours(r.getUrl()) && !r.getUrl().getPath().endsWith(".apk")) return false; open(r.getUrl()); return true;
      }
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return "GET".equals(r.getMethod()) && ours(r.getUrl()) ? cache.get(r.getUrl()) : null; }
      /* 다리는 모든 프레임에 보이므로, 우리 사이트의 본문에만 이번 실행의 열쇠를 건넨다 */
      @Override public void onPageFinished(WebView v, String u) { if (!ours(Uri.parse(u))) return; shown = true; v.evaluateJavascript("window.Droid&&Droid.hello('" + token + "')", null); }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) { say("<h2>인터넷에 연결되지 않았습니다</h2><p>처음 한 번은 연결이 필요합니다.</p><p><a href='" + HOME + "'>다시 열기</a></p>"); final WebView w = v; v.postDelayed(new Runnable() { public void run() { if (w == web && !isDestroyed() && !ours(Uri.parse(String.valueOf(w.getUrl())))) w.loadUrl(HOME + first); } }, 4000); } }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); build(""); return true; }
    });
    first = go; int ver = 999; try { ver = Integer.parseInt(WebView.getCurrentWebViewPackage().versionName.split("\\.")[0]); } catch (Exception e) { }
    if (ver < 111) say("<h2>휴대폰의 웹 화면이 오래되었습니다</h2><p>Play 스토어에서 Android System WebView를 업데이트한 뒤 앱을 다시 열어 주세요.</p><p><a href='https://play.google.com/store/apps/details?id=com.google.android.webview'>업데이트하러 가기</a></p>");
    else web.loadUrl(HOME + go);
  }

  void say(String html) { web.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><meta name=color-scheme content='light dark'><body style='font:17px sans-serif;padding:32px'>" + html, "text/html", "utf-8", null); }

  static String goOf(Intent i) { String g = i == null ? null : i.getStringExtra("go"); return g != null && g.matches("#[a-z0-9-]{1,20}") ? g : ""; }

  void open(Uri u) {
    String s = u.getScheme(); if (!"https".equals(s) && !"http".equals(s) && !"tel".equals(s) && !"mailto".equals(s) && !"geo".equals(s)) return;
    try { startActivity(new Intent("tel".equals(s) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, u)); } catch (Exception e) { Toast.makeText(this, "열 수 있는 앱이 없습니다", Toast.LENGTH_SHORT).show(); }
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); String g = goOf(i); if (g.isEmpty()) return; first = g; if (shown) web.evaluateJavascript("location.hash='" + g + "'", null); else web.loadUrl(HOME + g); /* 화면이 뜨기 전이면 그 날로 바로 연다 */ }
  @Override protected void onResume() { super.onResume(); web.onResume(); Alarm.tidy(this); tell(); }
  @Override protected void onPause() { web.onPause(); super.onPause(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
  @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { tell(); }
  void tell() { web.evaluateJavascript("window.Droid&&Droid.changed&&Droid.changed()", null); }

  boolean allowed() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }

  class Bridge {
    boolean ok(String t) { return token.equals(t); }

    @JavascriptInterface public String state(String t) throws Exception {
      if (!ok(t)) return "{}"; PowerManager p = getSystemService(PowerManager.class);
      return new JSONObject().put("on", allowed()).put("exact", Alarm.exact(Main.this)).put("free", p.isIgnoringBatteryOptimizations(getPackageName())).put("next", Alarm.next(Main.this)).put("count", Alarm.list(Main.this).length()).toString();
    }
    @JavascriptInterface public boolean schedule(String t, String json) { if (!ok(t)) return false; try { JSONArray a = new JSONArray(json); if (a.length() > 600) return false; Alarm.save(Main.this, a); return true; } catch (Exception e) { return false; } }
    @JavascriptInterface public void test(String t) { if (ok(t)) Alarm.show(Main.this, "알림이 잘 옵니다", "여행 중에는 출발 시각과 식당 후보를 이렇게 알려 드립니다.", "#plan", "plan", 1); }
    @JavascriptInterface public void ask(final String t) {
      if (ok(t)) runOnUiThread(new Runnable() { public void run() {
        android.content.SharedPreferences s = Alarm.store(Main.this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && (!s.getBoolean("asked", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) { s.edit().putBoolean("asked", true).apply(); requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1); }
        else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
      } });
    }
    @JavascriptInterface public void battery(String t) { if (ok(t)) startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
    @JavascriptInterface public void copy(String t, String s) { if (ok(t)) getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("여행", s)); }
    @JavascriptInterface public String paste(String t) { if (!ok(t)) return ""; ClipData c = getSystemService(ClipboardManager.class).getPrimaryClip(); return c == null || c.getItemCount() == 0 ? "" : String.valueOf(c.getItemAt(0).coerceToText(Main.this)); }
    /** 다운로드 폴더에 저장하고, 바로 메신저로 보낼 수 있게 공유 창을 연다 */
    @JavascriptInterface public boolean share(String t, String name, String text) {
      if (!ok(t)) return false;
      try {
        ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[^\\w.-]", "_")); v.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); OutputStream o = getContentResolver().openOutputStream(u); o.write(text.getBytes("UTF-8")); o.close();
        startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_TITLE, name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "보낼 곳")); return true;
      } catch (Exception e) { return false; }
    }
  }
}
