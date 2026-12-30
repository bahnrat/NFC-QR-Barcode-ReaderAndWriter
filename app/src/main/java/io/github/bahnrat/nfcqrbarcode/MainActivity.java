package io.github.bahnrat.nfcqrbarcode;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final String HOST = "nfcqrbarcode.local", BASE = "https://" + HOST + "/";
    private static final int CAM = 1, PICK = 2, SAVE = 3;
    private WebView web; private View frame; private Nfc nfc; private PermissionRequest camReq; private ValueCallback<Uri[]> picker;
    private byte[] saveData; private String incoming; private boolean ready = false;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        nfc = new Nfc(this, new Nfc.Out() { public void send(JSONObject o) { js("onNfc", o); } });
        web = new WebView(this) {
            /** Die Tastatur soll sich Eingaben nicht merken, auch nicht bei sichtbaren Kennwörtern (IME_FLAG_NO_PERSONALIZED_LEARNING). */
            @Override public android.view.inputmethod.InputConnection onCreateInputConnection(android.view.inputmethod.EditorInfo i) { android.view.inputmethod.InputConnection c = super.onCreateInputConnection(i); i.imeOptions |= 0x1000000; return c; }
        }; frame = Rand.frame(this, web); setContentView(frame);
        bars(); Rand.back(this, android.os.Build.VERSION.SDK_INT, new Runnable() { public void run() { goBack(); } });
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(true); /* für die Dateiauswahl */
        s.setMediaPlaybackRequiresUserGesture(false); s.setGeolocationEnabled(false); s.setDomStorageEnabled(false);
        if (b == null) ShareProvider.clear(this); web.setWebViewClient(new Assets()); web.setWebChromeClient(new Chrome()); web.addJavascriptInterface(new Bridge(), "Native");
        if (b == null) take(getIntent());
        web.loadUrl(BASE + "index.html");
    }
    private void bars() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = Color.parseColor(dark ? "#12171C" : "#F3F5F6"); web.setBackgroundColor(bg); frame.setBackgroundColor(bg);
        getWindow().setStatusBarColor(bg); getWindow().setNavigationBarColor(bg);
        web.setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* helle Navigationsleiste */);
    }
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); bars(); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); android.nfc.Tag t = i.getParcelableExtra(android.nfc.NfcAdapter.EXTRA_TAG); if (t != null) {
            android.os.Parcelable[] m = i.getParcelableArrayExtra(android.nfc.NfcAdapter.EXTRA_NDEF_MESSAGES);
            nfc.handed(t, m != null && m.length > 0 ? ((android.nfc.NdefMessage) m[0]).toByteArray() : null); return;
        } take(i); if (ready) web.evaluateJavascript("window.onIncoming&&onIncoming()", null); }
    @Override protected void onResume() { super.onResume(); web.onResume(); nfc.resume(true); guard(true); for (int ms : new int[]{400, 1500}) web.postDelayed(again, ms); if (ready) web.evaluateJavascript("window.onNativeResume&&onNativeResume()", null); }
    @Override protected void onPause() { web.removeCallbacks(again); guard(false); nfc.resume(false); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
    /** Bis Android 15; danach meldet sich das System über Rand.back. */
    @Override public void onBackPressed() { goBack(); }
    private void goBack() {
        web.evaluateJavascript("!!(window.onBack&&onBack())", new ValueCallback<String>() { public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); } });
    }

    private final Runnable again = new Runnable() { public void run() { nfc.again(); } };
    /** Findet Android trotz allem selbst eine Karte, bekommt sie diese App und nicht die Kontakte oder die App-Auswahl. */
    private void guard(boolean on) {
        if (nfc.adapter == null) return;
        try {
            if (on) nfc.adapter.enableForegroundDispatch(this, android.app.PendingIntent.getActivity(this, 0, new Intent(this, getClass()).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 31 ? 0x02000000 /* FLAG_MUTABLE */ : 0)), null, null);
            else nfc.adapter.disableForegroundDispatch(this);
        } catch (RuntimeException e) { nfc.log("Vorrang der App: " + e); }
    }

    private void js(final String fn, final JSONObject o) {
        runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript("window." + fn + "&&" + fn + "(" + o.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")", null); } });
    }

    /** Liefert nur mitgelieferte Dateien. Alles andere wird abgewiesen, die App hat zudem keine Internet-Berechtigung. */
    private class Assets extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl(); String sch = u.getScheme(); if ("blob".equals(sch) || "data".equals(sch)) return null;
            HashMap<String, String> h = new HashMap<String, String>();
            if (HOST.equals(u.getHost())) try {
                String p = u.getPath().substring(1); if (p.contains("..")) throw new IOException();
                String m = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".wasm") ? "application/wasm" : p.endsWith(".png") ? "image/png" : "text/plain";
                h.put("Cache-Control", "no-store");
                return new WebResourceResponse(m, m.startsWith("text") ? "utf-8" : null, 200, "OK", h, getAssets().open(p));
            } catch (IOException e) { /* 404 */ }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Nicht vorhanden", h, new ByteArrayInputStream(new byte[0]));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(BASE); }
        @Override public void onPageFinished(WebView v, String url) { ready = true; }
    }

    private class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(final PermissionRequest r) {
            runOnUiThread(new Runnable() { public void run() {
                boolean cam = false; for (String x : r.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x)) cam = true;
                if (!cam || !HOST.equals(r.getOrigin().getHost())) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                else { camReq = r; requestPermissions(new String[]{Manifest.permission.CAMERA}, CAM); }
            } });
        }
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picker != null) picker.onReceiveValue(null); picker = cb;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT); i.addCategory(Intent.CATEGORY_OPENABLE);
            String[] a = p.getAcceptTypes(); i.setType(a.length > 0 && a[0].startsWith("image/") ? "image/*" : "*/*");
            try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picker = null; return false; }
            return true;
        }
    }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] g) {
        if (c != CAM || camReq == null) return;
        if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) camReq.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camReq.deny();
        camReq = null;
    }
    @Override protected void onActivityResult(int c, int res, Intent d) {
        Uri u = res == RESULT_OK && d != null ? d.getData() : null;
        if (c == PICK && picker != null) { picker.onReceiveValue(u == null ? null : new Uri[]{u}); picker = null; }
        if (c == SAVE && u != null && saveData != null) {
            String msg = "Gespeichert";
            try { OutputStream o = getContentResolver().openOutputStream(u); try { o.write(saveData); } finally { o.close(); } } catch (Exception e) { msg = "Speichern nicht möglich"; }
            JSONObject j = new JSONObject(); try { j.put("text", msg); } catch (JSONException e) { /* nie */ } js("onToast", j);
        }
        if (c == SAVE) saveData = null;
    }

    /** Aus anderen Apps geteilte oder geöffnete Inhalte übernehmen (VCF, Text, Bild). */
    private void take(Intent i) {
        if (i == null || i.getAction() == null) return;
        Uri u = Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : Intent.ACTION_VIEW.equals(i.getAction()) ? i.getData() : null;
        String text = Intent.ACTION_SEND.equals(i.getAction()) ? i.getStringExtra(Intent.EXTRA_TEXT) : null;
        try {
            JSONObject o = new JSONObject();
            if (u != null && "content".equals(u.getScheme()) && !(getPackageName() + ".teilen").equals(u.getAuthority())) {
                InputStream in = getContentResolver().openInputStream(u); ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] x = new byte[16384]; int n;
                try { while ((n = in.read(x)) > 0) { b.write(x, 0, n); if (b.size() > 20000000) throw new IOException("zu groß"); } } finally { in.close(); }
                String t = i.getType() != null ? i.getType() : getContentResolver().getType(u);
                o.put("mime", t == null ? "" : t); o.put("data", Base64.encodeToString(b.toByteArray(), Base64.NO_WRAP));
            } else if (text != null) { o.put("mime", "text/plain"); o.put("data", Base64.encodeToString(text.getBytes("UTF-8"), Base64.NO_WRAP)); } else return;
            incoming = o.toString();
        } catch (Exception e) { incoming = "{\"err\":\"Die Datei konnte nicht gelesen werden.\"}"; }
    }

    private class Bridge {
        private final Vault vault = new Vault(MainActivity.this);
        private final Box box = new Box(MainActivity.this);
        @JavascriptInterface public String boxLoad() { return box.load(); }
        @JavascriptInterface public boolean boxSave(String s) { return box.save(s); }
        /** Gewählte Sprache, leer = wie das Handy */
        @JavascriptInterface public String lang() { return getPreferences(MODE_PRIVATE).getString("sprache", ""); }
        @JavascriptInterface public void setLang(String s) { getPreferences(MODE_PRIVATE).edit().putString("sprache", s == null ? "" : s).apply(); }
        @JavascriptInterface public boolean pwShow() { return getPreferences(MODE_PRIVATE).getBoolean("klartext", false); }
        @JavascriptInterface public void setPwShow(boolean on) { getPreferences(MODE_PRIVATE).edit().putBoolean("klartext", on).apply(); }
        /** Auf dem Prüfblatt gemessene Länge in mm, leer = kein Ausgleich */
        @JavascriptInterface public String printCal() { return getPreferences(MODE_PRIVATE).getString("druckmass", ""); }
        @JavascriptInterface public void setPrintCal(String s) { getPreferences(MODE_PRIVATE).edit().putString("druckmass", s == null ? "" : s).apply(); }
        @JavascriptInterface public int pwMode() { return vault.mode(); }
        @JavascriptInterface public void setPwMode(int m) { vault.mode(m); }
        @JavascriptInterface public boolean pwSave(String pw) { return vault.save(pw); }
        @JavascriptInterface public String pwLoad() { return vault.load(); }
        /** Gespeicherte Einstellung: der Expertenmodus. */
        @JavascriptInterface public boolean advanced() { return getPreferences(MODE_PRIVATE).getBoolean("fortgeschritten", false); }
        @JavascriptInterface public void setAdvanced(boolean on) { getPreferences(MODE_PRIVATE).edit().putBoolean("fortgeschritten", on).apply(); }
        @JavascriptInterface public String nfcState() { return nfc.state(); }
        @JavascriptInterface public void nfc(final String mode, final String b64) { final byte[] d = b64 == null || b64.isEmpty() ? null : Base64.decode(b64, Base64.DEFAULT); runOnUiThread(new Runnable() { public void run() { nfc.set(mode, d); } }); }
        @JavascriptInterface public String nfcLog() {
            String v = ""; try { v = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { /* nie */ }
            return "NFC QR Barcode " + v + ", Android " + android.os.Build.VERSION.RELEASE + ", " + android.os.Build.MODEL + ", NFC " + nfc.state() + "\n" + nfc.protocol();
        }
        @JavascriptInterface public void nfcSettings() { go(new Intent(Settings.ACTION_NFC_SETTINGS)); }
        @JavascriptInterface public void appSettings() { go(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
        @JavascriptInterface public String incoming() { String s = incoming; incoming = null; return s == null ? "" : s; }
        @JavascriptInterface public void buzz() { runOnUiThread(new Runnable() { public void run() { web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); } }); }
        @JavascriptInterface public void copy(final String t, final boolean secret) { runOnUiThread(new Runnable() { public void run() {
            ClipData c = ClipData.newPlainText("NFC QR Barcode", t);
            if (secret && android.os.Build.VERSION.SDK_INT >= 24) try { android.os.PersistableBundle x = new android.os.PersistableBundle(); x.putBoolean("android.content.extra.IS_SENSITIVE", true); c.getDescription().getClass().getMethod("setExtras", android.os.PersistableBundle.class).invoke(c.getDescription(), x); } catch (Exception e) { /* ältere Geräte */ }
            ((ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(c); } }); }
        /** Text aus der Zwischenablage, nur auf Knopfdruck gelesen; leer, wenn keiner da ist */
        @JavascriptInterface public String paste() {
            try {
                ClipData c = ((ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE)).getPrimaryClip();
                CharSequence t = c == null || c.getItemCount() == 0 ? null : c.getItemAt(0).getText(); return t == null ? "" : t.toString();
            } catch (RuntimeException e) { return ""; }
        }
        @JavascriptInterface public boolean openUri(String s) {
            Uri u = Uri.parse(s); String k = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
            if ("smsto".equals(k) || "sms".equals(k) || "mailto".equals(k)) return go(new Intent(Intent.ACTION_SENDTO, u));
            if ("tel".equals(k)) return go(new Intent(Intent.ACTION_DIAL, u));
            if ("http".equals(k) || "https".equals(k) || "geo".equals(k)) return go(new Intent(Intent.ACTION_VIEW, u));
            return false;
        }
        @JavascriptInterface public void save(final String name, final String mime, String b64) {
            final byte[] d = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(new Runnable() { public void run() { saveData = d;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType(mime); i.putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, SAVE); } catch (ActivityNotFoundException e) { saveData = null; } } });
        }
        @JavascriptInterface public boolean share(String name, String mime, String b64, boolean view) {
            try {
                Uri u = ShareProvider.put(MainActivity.this, name, Base64.decode(b64, Base64.DEFAULT));
                Intent i = new Intent(view ? Intent.ACTION_VIEW : Intent.ACTION_SEND); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (view) i.setDataAndType(u, mime); else { i.setType(mime); i.putExtra(Intent.EXTRA_STREAM, u); i.setClipData(ClipData.newRawUri(name, u)); }
                return go(view ? i : Intent.createChooser(i, null));
            } catch (IOException e) { return false; }
        }
        /** Übergibt ein fertiges PDF an den Druckdialog von Android. Der braucht keine Berechtigung der App. */
        @JavascriptInterface public boolean print(final String name, String b64, final int pages) {
            final android.print.PrintManager m = (android.print.PrintManager) getSystemService(Context.PRINT_SERVICE); if (m == null) return false;
            final byte[] d = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(new Runnable() { public void run() {
                try { m.print(name, new Blatt(name + ".pdf", d, pages), new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build()); }
                catch (RuntimeException e) { js("onToast", toast("Drucken ist auf diesem Gerät nicht möglich")); }
            } });
            return true;
        }
        private JSONObject toast(String s) { JSONObject o = new JSONObject(); try { o.put("text", s); } catch (JSONException e) { /* nie */ } return o; }
        /* Öffnet das Kontaktformular mit fertigen Datenzeilen. Gespeichert wird erst dort, deshalb ohne Kontakte-Berechtigung. */
        @JavascriptInterface public boolean addContact(String name, String json) {
            try {
                org.json.JSONArray a = new org.json.JSONArray(json); java.util.ArrayList<android.content.ContentValues> l = new java.util.ArrayList<android.content.ContentValues>();
                for (int k = 0; k < a.length(); k++) { JSONObject o = a.getJSONObject(k); android.content.ContentValues v = new android.content.ContentValues(); for (java.util.Iterator<String> it = o.keys(); it.hasNext(); ) { String key = it.next(); if (key.equals("data2") && !o.optString("mimetype").endsWith("/name")) v.put(key, Integer.valueOf(o.getString(key))); else v.put(key, o.getString(key)); } l.add(v); }
                Intent i = new Intent(Intent.ACTION_INSERT); i.setType(android.provider.ContactsContract.Contacts.CONTENT_TYPE);
                i.putExtra(android.provider.ContactsContract.Intents.Insert.NAME, name); i.putParcelableArrayListExtra(android.provider.ContactsContract.Intents.Insert.DATA, l);
                return go(i);
            } catch (JSONException e) { return false; }
        }
        private boolean go(Intent i) { try { startActivity(i); return true; } catch (RuntimeException e) { return false; } }
    }
}
