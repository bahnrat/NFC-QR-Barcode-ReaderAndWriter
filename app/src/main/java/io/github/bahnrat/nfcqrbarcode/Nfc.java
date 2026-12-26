package io.github.bahnrat.nfcqrbarcode;

import android.app.Activity;
import android.nfc.NdefMessage;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.IsoDep;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.nfc.tech.NfcA;
import android.nfc.tech.NfcV;
import android.nfc.tech.TagTechnology;
import android.os.Bundle;
import android.util.Base64;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import org.json.JSONObject;

/** Verbindet den NFC-Leser von Android mit TagIo; für übrige Chips (MIFARE Classic, FeliCa, Topaz) der Weg über Android. */
class Nfc implements NfcAdapter.ReaderCallback {
    interface Out { void send(JSONObject o); }
    private static final int TECHS = NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V;
    private final Activity act; private final Out out; final NfcAdapter adapter;
    private volatile String mode = "off"; private volatile byte[] payload; private volatile boolean compat = false; private volatile byte[] compatId;
    private boolean resumed = false; private long lastProg = 0;

    Nfc(Activity a, Out o) { act = a; out = o; adapter = NfcAdapter.getDefaultAdapter(a); }
    String state() { return adapter == null ? "none" : adapter.isEnabled() ? "on" : "off"; }
    /** Nur im UI-Thread. */
    void set(String m, byte[] p) { mode = m; payload = p; compat = "lock".equals(m); compatId = null; apply(); }
    void resume(boolean r) { resumed = r; apply(); }
    private void apply() {
        if (adapter == null) return;
        try {
            if (!resumed || "off".equals(mode)) { adapter.disableReaderMode(act); return; }
            Bundle b = new Bundle(); b.putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, 3000);
            adapter.enableReaderMode(act, this, TECHS | (compat ? 0 : NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK), b);
        } catch (RuntimeException e) { /* NFC gerade nicht verfügbar */ }
    }
    private void goCompat(final boolean c) { act.runOnUiThread(new Runnable() { public void run() { if (compat != c) { compat = c; if (adapter != null && resumed) adapter.disableReaderMode(act); apply(); } } }); }

    private static String hex(byte[] b, String sep) { StringBuilder s = new StringBuilder(); for (byte x : b) { if (s.length() > 0) s.append(sep); s.append(String.format("%02X", x & 0xFF)); } return s.toString(); }
    private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.NO_WRAP); }
    private JSONObject ev(String t) { JSONObject o = new JSONObject(); put(o, "ev", t); return o; }
    private static void put(JSONObject o, String k, Object v) { try { o.put(k, v); } catch (org.json.JSONException e) { /* nie */ } }

    static final class ALink implements TagIo.Link {
        final TagTechnology t; ALink(TagTechnology t) { this.t = t; }
        public byte[] xfer(byte[] c) throws IOException { return t instanceof NfcA ? ((NfcA) t).transceive(c) : t instanceof NfcV ? ((NfcV) t).transceive(c) : ((IsoDep) t).transceive(c); }
        public void reset() throws IOException { try { t.close(); } catch (IOException e) { /* egal */ } t.connect(); }
        public int max() { int m = t instanceof NfcA ? ((NfcA) t).getMaxTransceiveLength() : t instanceof NfcV ? ((NfcV) t).getMaxTransceiveLength() : ((IsoDep) t).getMaxTransceiveLength(); return Math.min(m, 255); }
    }

    @Override public void onTagDiscovered(Tag tag) {
        final String m = mode; final byte[] data = payload; if ("off".equals(m)) return;
        List<String> techs = Arrays.asList(tag.getTechList()); JSONObject r = ev("tag");
        StringBuilder tl = new StringBuilder(); for (String s : techs) { if (tl.length() > 0) tl.append(", "); tl.append(s.substring(s.lastIndexOf('.') + 1)); }
        put(r, "uid", hex(tag.getId(), ":")); put(r, "techs", tl.toString()); put(r, "mode", m);
        // Der Umweg über Android gilt nur für den Chip, der ihn ausgelöst hat (Zufallsnummern beginnen mit 08)
        byte[] id = tag.getId(); boolean viaAndroid = compat && (compatId == null || Arrays.equals(id, compatId) || (id.length == 4 && compatId.length == 4 && id[0] == 8 && compatId[0] == 8));
        TagTechnology tech = null;
        try {
            put(r, "begin", true); out.send(copy(r, "begin"));
            boolean classic = techs.contains("android.nfc.tech.MifareClassic");
            TagIo io = null;
            if (!viaAndroid) {
                if (techs.contains("android.nfc.tech.IsoDep")) { IsoDep d = IsoDep.get(tag); d.connect(); d.setTimeout(3000); tech = d; io = new TagIo.Type4(new ALink(d)); }
                else if (techs.contains("android.nfc.tech.NfcV")) { NfcV v = NfcV.get(tag); v.connect(); tech = v; io = new TagIo.Type5(new ALink(v)); }
                else if (techs.contains("android.nfc.tech.NfcA") && !classic) { NfcA a = NfcA.get(tag); if (a.getSak() == 0 && !Arrays.equals(a.getAtqa(), new byte[]{0, 0x0C})) { a.connect(); a.setTimeout(700); tech = a; io = new TagIo.Type2(new ALink(a)); } }
                if (io != null) {
                    io.setProgress(new TagIo.Progress() { public void at(int d, int t) { prog(d, t); } });
                    io.open();
                    if (!io.formatted && !(io instanceof TagIo.Type5)) io = null; // Android kann solche Chips evtl. noch einrichten
                }
                if (io == null && tech instanceof IsoDep && "read".equals(m)) { // Fahrkarte auf Chipkarte?
                    KaCard k = KaCard.read(new ALink(tech), new TagIo.Progress() { public void at(int d, int t) { prog(d, t); } });
                    if (k != null) {
                        JSONObject o = new JSONObject(); org.json.JSONArray l = new org.json.JSONArray(); for (byte[] x : k.tickets) l.put(b64(x));
                        put(o, "dir", b64(k.dir)); put(o, "app", b64(k.app)); put(o, "log", b64(k.log)); put(o, "tickets", l);
                        put(r, "ka", o); put(r, "type", "eTicket-Chipkarte (VDV-KA)"); put(r, "formatted", false); if (compat) goCompat(false); out.send(r); return;
                    }
                }
                if (io == null) { if (tech != null) tech.close(); compatId = id; goCompat(true); out.send(copy(r, "again")); return; }
                if (compat) goCompat(false);
                put(r, "type", io.detail); put(r, "raw", true);
                if ("write".equals(m)) {
                    int before = io.formatted ? 1 : 0; io.write(data);
                    byte[] back = io.read(); // Gegenlesen
                    if (!Arrays.equals(back, data)) throw new TagIo.TagException("Beim Gegenlesen stimmt der Inhalt nicht. Bitte noch einmal schreiben.");
                    put(r, "written", data.length); if (before == 0) put(r, "formattedNow", true);
                } else put(r, "ndef", Base64.encodeToString(io.read(), Base64.NO_WRAP));
                put(r, "cap", io.capacity); put(r, "ro", !io.writable); put(r, "formatted", io.formatted);
            } else {
                Ndef n = Ndef.get(tag);
                if (n != null) {
                    n.connect(); tech = n; put(r, "cap", n.getMaxSize()); put(r, "ro", !n.isWritable()); put(r, "formatted", true); put(r, "type", kind(n.getType()));
                    if ("write".equals(m)) {
                        if (!n.isWritable()) throw new TagIo.TagException("Der Chip ist schreibgeschützt.");
                        if (data.length > n.getMaxSize()) throw new TagIo.TagException("Der Inhalt ist zu groß: " + data.length + " Byte, auf den Chip passen " + n.getMaxSize() + " Byte.");
                        n.writeNdefMessage(new NdefMessage(data));
                        NdefMessage back = n.getNdefMessage();
                        if (back == null || !Arrays.equals(back.toByteArray(), data)) throw new TagIo.TagException("Beim Gegenlesen stimmt der Inhalt nicht. Bitte noch einmal schreiben.");
                        put(r, "written", data.length);
                    } else if ("lock".equals(m)) {
                        if (!n.canMakeReadOnly() || !n.makeReadOnly()) throw new TagIo.TagException("Dieser Chip lässt sich so nicht sperren.");
                        put(r, "locked", true);
                    } else { NdefMessage msg = n.getNdefMessage(); put(r, "ndef", msg == null ? "" : Base64.encodeToString(msg.toByteArray(), Base64.NO_WRAP)); }
                } else {
                    NdefFormatable f = NdefFormatable.get(tag);
                    put(r, "formatted", false); put(r, "type", classic ? "MIFARE Classic" : "ohne NDEF");
                    if ("write".equals(m)) {
                        if (f == null) throw new TagIo.TagException("Dieser Chip kann keine NDEF-Daten aufnehmen (z. B. Ausweis, Bankkarte oder fremd verschlüsselt).");
                        f.connect(); tech = f; f.format(new NdefMessage(data)); put(r, "written", data.length); put(r, "formattedNow", true); put(r, "unverified", true);
                    } else if ("lock".equals(m)) throw new TagIo.TagException("Dieser Chip lässt sich so nicht sperren.");
                    else { put(r, "ndef", ""); put(r, "canFormat", f != null); }
                }
                if (!"lock".equals(m)) goCompat(false);
            }
            out.send(r);
        } catch (Exception e) {
            put(r, "err", e instanceof TagIo.TagException ? e.getMessage() : e instanceof TagLostException || e instanceof IOException || e instanceof SecurityException
                ? "Verbindung zum Chip verloren. Handy ruhig aufgelegt lassen und erneut anlegen." : "Unerwarteter Fehler: " + e);
            if (compat && !"lock".equals(m)) goCompat(false);
            out.send(r);
        } finally { if (tech != null) try { tech.close(); } catch (Exception e) { /* egal */ } }
    }
    private static JSONObject copy(JSONObject o, String ev) { try { JSONObject c = new JSONObject(o.toString()); c.put("ev", ev); return c; } catch (org.json.JSONException e) { return o; } }
    private static String kind(String t) {
        if (Ndef.MIFARE_CLASSIC.equals(t)) return "MIFARE Classic"; if (Ndef.NFC_FORUM_TYPE_1.equals(t)) return "Typ 1 (Topaz)"; if (Ndef.NFC_FORUM_TYPE_2.equals(t)) return "Typ 2";
        if (Ndef.NFC_FORUM_TYPE_3.equals(t)) return "Typ 3 (FeliCa)"; if (Ndef.NFC_FORUM_TYPE_4.equals(t)) return "Typ 4"; return t;
    }
    private void prog(int d, int t) { long now = System.currentTimeMillis(); if (now - lastProg < 120 && d < t) return; lastProg = now; JSONObject o = ev("prog"); put(o, "done", d); put(o, "total", t); out.send(o); }
}
