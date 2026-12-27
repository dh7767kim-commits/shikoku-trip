package trip;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

/** 사이트 화면 파일을 기기에 두어 인터넷이 끊겨도 열리게 한다. 여행 내용은 여기 저장하지 않는다. */
class Cache {
  final File dir; final SharedPreferences tags; volatile long down = 0;
  Cache(Context c) { dir = new File(c.getFilesDir(), "site"); dir.mkdirs(); tags = c.getSharedPreferences("site", 0); }

  static final Map<String, String> TYPE = new HashMap<>();
  static { String[] t = {"html", "text/html", "js", "text/javascript", "css", "text/css", "json", "application/json", "png", "image/png", "webp", "image/webp", "svg", "image/svg+xml", "woff2", "font/woff2", "pbf", "application/x-protobuf"}; for (int i = 0; i < t.length; i += 2) TYPE.put(t[i], t[i + 1]); }

  static byte[] read(InputStream in) throws Exception { try { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); return o.toByteArray(); } finally { in.close(); } }

  WebResourceResponse get(Uri u) {
    String path = u.getPath(); if (path.endsWith("/")) path += "index.html"; String ext = path.substring(path.lastIndexOf('.') + 1), type = TYPE.get(ext); if (type == null) return null;
    String q = u.getQuery() == null ? "" : u.getQuery(); File f = new File(dir, Uri.encode(path)); boolean has = f.exists();
    try {
      if (has && !q.isEmpty() && q.equals(tags.getString(path + "?", null))) return reply(type, read(new FileInputStream(f))); // 버전이 같으면 다시 받지 않는다
      if (has && System.currentTimeMillis() - down < 20000) return reply(type, read(new FileInputStream(f)));
      HttpURLConnection h = (HttpURLConnection) new URL(u.toString()).openConnection(); h.setConnectTimeout(has ? 5000 : 15000); h.setReadTimeout(has ? 8000 : 30000); h.setUseCaches(false);
      if (has) h.setRequestProperty("If-None-Match", tags.getString(path, ""));
      int code = h.getResponseCode();
      if (code == 304 && has) return reply(type, read(new FileInputStream(f)));
      if (code != 200) { if (has && code >= 500) return reply(type, read(new FileInputStream(f))); return null; }
      byte[] b = read(h.getInputStream()); File t = File.createTempFile("t", null, dir); FileOutputStream o = new FileOutputStream(t); o.write(b); o.close();
      if (t.renameTo(f)) tags.edit().putString(path, String.valueOf(h.getHeaderField("ETag"))).putString(path + "?", q).apply();
      return reply(type, b);
    } catch (Exception e) {
      down = System.currentTimeMillis(); if (has) try { return reply(type, read(new FileInputStream(f))); } catch (Exception x) { } return null;
    }
  }

  static WebResourceResponse reply(String type, byte[] b) {
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("Content-Length", String.valueOf(b.length));
    return new WebResourceResponse(type, type.startsWith("text") || type.endsWith("json") ? "utf-8" : null, 200, "OK", h, new ByteArrayInputStream(b));
  }
}
