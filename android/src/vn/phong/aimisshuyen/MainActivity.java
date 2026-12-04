package vn.phong.aimisshuyen;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;

public class MainActivity extends Activity {
    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private static final String FOLDER = "AI Miss Huyen";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#f7f3f8"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack?String(window.onBack()):'false'", v -> {
            if (v == null || !v.contains("true")) finish();
        });
    }

    private static JSONObject err(String m) {
        JSONObject o = new JSONObject();
        try { o.put("error", m); } catch (Exception ignored) {}
        return o;
    }

    class Bridge {
        @JavascriptInterface
        public void call(final int id, final String action, final String argsJson) {
            new Thread(() -> {
                JSONObject res;
                try {
                    JSONObject a = new JSONObject(argsJson == null ? "{}" : argsJson);
                    switch (action) {
                        case "http": res = http(a); break;
                        case "save": res = save(a); break;
                        case "share": res = share(a, false); break;
                        case "open": res = share(a, true); break;
                        case "copy": res = copy(a); break;
                        default: res = err("unknown action");
                    }
                } catch (Throwable e) {
                    res = err(e.getMessage() == null ? e.toString() : e.getMessage());
                }
                final String js = "window.__nativeCb(" + id + "," + res.toString() + ")";
                ui.post(() -> web.evaluateJavascript(js, null));
            }).start();
        }
    }

    private JSONObject http(JSONObject a) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(a.getString("url")).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(240000);
        c.setRequestMethod(a.optString("method", "GET"));
        JSONObject h = a.optJSONObject("headers");
        if (h != null) {
            Iterator<String> it = h.keys();
            while (it.hasNext()) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
        }
        if (a.has("body") && !a.isNull("body")) {
            byte[] body = a.getString("body").getBytes("UTF-8");
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(body.length);
            OutputStream os = c.getOutputStream();
            os.write(body); os.close();
        }
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        String text = "";
        if (in != null) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            in.close();
            text = bo.toString("UTF-8");
        }
        c.disconnect();
        JSONObject o = new JSONObject();
        o.put("status", code);
        o.put("body", text);
        return o;
    }

    private JSONObject save(JSONObject a) throws Exception {
        byte[] data = Base64.decode(a.getString("data"), Base64.DEFAULT);
        String name = a.getString("name");
        String mime = a.getString("mime");
        boolean image = mime.startsWith("image/");
        String dir = image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS;
        JSONObject o = new JSONObject();
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir + "/" + FOLDER);
            Uri coll = image ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                             : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            Uri uri = getContentResolver().insert(coll, v);
            if (uri == null) return err("Không tạo được file");
            OutputStream os = getContentResolver().openOutputStream(uri);
            os.write(data); os.close();
            o.put("uri", uri.toString());
        } else {
            if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                ui.post(() -> requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1));
                return err("Cần cho phép app lưu file. Bấm Cho phép rồi bấm lưu lại.");
            }
            File folder = new File(Environment.getExternalStoragePublicDirectory(dir), FOLDER);
            folder.mkdirs();
            File f = new File(folder, name);
            FileOutputStream fo = new FileOutputStream(f);
            fo.write(data); fo.close();
            final Object lock = new Object();
            final String[] got = {""};
            MediaScannerConnection.scanFile(this, new String[]{f.getAbsolutePath()}, new String[]{mime}, (p, uri) -> {
                synchronized (lock) { got[0] = uri == null ? "" : uri.toString(); lock.notifyAll(); }
            });
            synchronized (lock) { if (got[0].isEmpty()) lock.wait(4000); }
            o.put("uri", got[0]);
        }
        o.put("ok", true);
        o.put("where", (image ? "Ảnh (Pictures)" : "Tải về (Download)") + "/" + FOLDER);
        return o;
    }

    private JSONObject share(JSONObject a, boolean view) throws Exception {
        String u = a.optString("uri", "");
        if (u.isEmpty()) return err("Chưa có file để mở");
        final Uri uri = Uri.parse(u);
        final String mime = a.optString("mime", "*/*");
        final JSONObject o = new JSONObject();
        final Object lock = new Object();
        final String[] problem = {null};
        final boolean[] done = {false};
        ui.post(() -> {
            try {
                Intent i;
                if (view) {
                    i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, mime);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(i);
                } else {
                    i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Chia sẻ"));
                }
            } catch (ActivityNotFoundException e) {
                problem[0] = "Không có ứng dụng nào mở được file này";
            } catch (Exception e) {
                problem[0] = e.toString();
            }
            synchronized (lock) { done[0] = true; lock.notifyAll(); }
        });
        synchronized (lock) { if (!done[0]) lock.wait(4000); }
        if (problem[0] != null) return err(problem[0]);
        o.put("ok", true);
        return o;
    }

    private JSONObject copy(JSONObject a) throws Exception {
        final String text = a.optString("text", "");
        ui.post(() -> {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("AI Miss Huyen", text));
        });
        JSONObject o = new JSONObject();
        o.put("ok", true);
        return o;
    }
}
