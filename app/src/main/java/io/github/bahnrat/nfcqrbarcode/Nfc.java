package io.github.bahnrat.nfcqrbarcode;

import android.app.Activity;
import android.nfc.NdefMessage;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.IsoDep;
import android.nfc.tech.MifareClassic;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.nfc.tech.NfcA;
import android.nfc.tech.NfcB;
import android.nfc.tech.NfcF;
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
    private volatile String mode = "idle"; private volatile byte[] payload; private volatile boolean compat = false; private volatile byte[] compatId;
    private volatile boolean resumed = false; private long lastProg = 0;
    private volatile int watchGen = 0;                                    // beendet eine laufende Beobachtung
    private byte[] refusedId; private long refusedAt; private int refusedN; // Karte ohne lesbares NDEF, die nach der Absage neu gefunden wird
    private volatile byte[] settledId; private volatile long settledAt;   // zuletzt fertig behandelter Chip

    Nfc(Activity a, Out o) { act = a; out = o; adapter = NfcAdapter.getDefaultAdapter(a); }
    /** Ablaufprotokoll für die Fehlersuche: nur Schritte und Techniken, keine Seriennummern und keine Inhalte. */
    private final java.util.ArrayDeque<String> log = new java.util.ArrayDeque<String>(); private long t0 = System.currentTimeMillis();
    void log(String s) { synchronized (log) { log.add(String.format(java.util.Locale.ROOT, "%8.2f s  %s", (System.currentTimeMillis() - t0) / 1000.0, s)); while (log.size() > 80) log.remove(); } }
    String protocol() { StringBuilder b = new StringBuilder(); synchronized (log) { for (String s : log) b.append(s).append('\n'); } return b.toString(); }
    private volatile boolean busy = false; private volatile long lastFound = 0;
    /** Android verwirft das Einschalten manchmal still, wenn die App gerade erst nach vorn kommt. Deshalb kurz danach noch einmal. */
    void again() {
        if (!resumed || busy || System.currentTimeMillis() - lastFound < 1500) return;
        // Nach dem Start greift erst ein Neustart des Lesers; nochmals einschalten allein genügt nicht auf jedem Gerät.
        if (!cycled && adapter != null) { cycled = true; log("Leser neu gestartet"); try { adapter.disableReaderMode(act); } catch (RuntimeException e) { /* egal */ } } else log("Leser nochmals eingeschaltet");
        apply();
    }
    /** Kontakt beim Lesen oder Schreiben abgerissen: Leser neu starten, eine noch aufliegende Karte wird dann sofort neu gefunden. */
    private int tries = 0; private long triedAt = 0;
    private boolean retry(String m) {
        long now = System.currentTimeMillis(); if (now - triedAt > 6000) tries = 0;
        if (tries >= 4 || !("read".equals(m) || "write".equals(m))) { tries = 0; return false; }
        tries++; triedAt = now; log("neuer Versuch " + tries);
        act.runOnUiThread(new Runnable() { public void run() { if (!resumed || adapter == null) return; try { adapter.disableReaderMode(act); } catch (RuntimeException e) { /* egal */ } apply(); } });
        return true;
    }
    /** Bricht das Schreiben zweimal an genau derselben Stelle ab, lehnt der Chip es ab: Android meldet auch das nur als „Verbindung verloren“. */
    private byte[] stopId; private int stopAt = -1; private long stopTime = 0;
    private boolean refuses(byte[] id, TagIo io) {
        if (io == null || io.storing < 0) return false; long now = System.currentTimeMillis();
        boolean again = same(id, stopId) && stopAt == io.storing && now - stopTime < 10000; stopId = id; stopAt = io.storing; stopTime = now; return again;
    }
    /** Nach einem Ergebnis nie von selbst weiterschreiben, auch wenn die Karte liegen bleibt. */
    private void finish(String raw) { if (!"read".equals(raw) && raw.equals(mode)) mode = "idle"; }
    private byte[] stuckId; private long stuckAt = 0; // Karte, deren Lesen immer wieder scheitert: still weiter versuchen, nicht flackern
    private volatile boolean mute = false;
    private boolean cycled = false; private long handedAt = 0;
    /** Zweite Sicherung: Android hat die Karte selbst gefunden und uns übergeben, weil der Leser noch nicht an war. */
    void handed(final Tag t, byte[] ndef) {
        log("Karte kam über Android, " + (ndef == null ? "ohne Inhalt" : ndef.length + " Byte Inhalt"));
        if (ndef != null && "read".equals(mode)) { // Android hat schon gelesen; noch einmal lesen wäre nur eine Fehlerquelle
            JSONObject r = ev("tag"); StringBuilder tl = new StringBuilder(); for (String s : t.getTechList()) { if (tl.length() > 0) tl.append(", "); tl.append(s.substring(s.lastIndexOf('.') + 1)); }
            put(r, "uid", hex(t.getId(), ":")); put(r, "techs", tl.toString()); put(r, "mode", "read"); put(r, "formatted", true); put(r, "ndef", b64(ndef));
            Ndef n = Ndef.get(t); if (n != null) { put(r, "type", kind(n.getType())); put(r, "cap", n.getMaxSize()); put(r, "ro", !n.isWritable()); if (n.isWritable() && type2(t)) put(r, "unsure", true); } // ein Kennwort sieht Android nicht
            probeId = type2(t) ? t.getId() : null;
            settled(t.getId()); handedAt = lastFound = System.currentTimeMillis(); out.send(r); return;
        } final long at = System.currentTimeMillis();
        new Thread(new Runnable() { public void run() { try { Thread.sleep(500); } catch (InterruptedException e) { return; } if (!busy && lastFound < at) onTagDiscovered(t); } }, "nfc-uebergabe").start();
    }
    String state() { return adapter == null ? "none" : adapter.isEnabled() ? "on" : "off"; }
    /** Nur im UI-Thread. */
    void set(String m, byte[] p) {
        settledId = null; refusedId = null; stuckId = null; stopId = null; probeId = null;
        if ("read".equals(m) && "read".equals(mode)) return; // Leser läuft schon, nicht stören
        log("Betriebsart " + m); watchGen++; mode = m; payload = p; compat = "lock".equals(m); compatId = null; apply(); }
    void resume(boolean r) { watchGen++; if (System.currentTimeMillis() - handedAt > 1500) settledId = null; refusedId = null; resumed = r; log(r ? "App vorn" : "App im Hintergrund"); apply(); }
    private void apply() {
        if (adapter == null) return;
        try {
            // Solange die App vorn ist, bleibt der Leser auf jeder Seite an. Sonst übernimmt Android die Karte und öffnet z. B. die Kontakte.
            if (!resumed) { adapter.disableReaderMode(act); return; }
            Bundle b = new Bundle(); b.putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, 3000);
            // Zum Umschalten nie ausschalten: In der Lücke würde Android selbst zugreifen und die App-Auswahl zeigen.
            // NFC-V fehlt im Android-Weg absichtlich: Erst durch die geänderte Technikliste sucht der Leser neu und findet den aufliegenden Chip.
            adapter.enableReaderMode(act, this, compat ? TECHS & ~NfcAdapter.FLAG_READER_NFC_V : TECHS | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, b);
            log(compat ? "Leser an (über Android)" : "Leser an");
        } catch (RuntimeException e) { log("Leser ließ sich nicht einschalten: " + e); }
    }
    private void goCompat(final boolean c) { act.runOnUiThread(new Runnable() { public void run() { if (compat != c) { compat = c; apply(); } } }); }

    /** Gleicher Chip? Zufallsnummern (4 Byte, beginnend mit 08) gelten als gleich. */
    private static boolean same(byte[] a, byte[] b) { return a != null && b != null && (Arrays.equals(a, b) || (a.length == 4 && b.length == 4 && a[0] == 8 && b[0] == 8)); }
    private void settled(byte[] id) { tries = 0; settledAt = System.currentTimeMillis(); settledId = id; }

    /**
     * Nach dem Umweg über Android erst dann zurückschalten, wenn der Chip weg ist.
     * Das Umschalten startet den Leser neu; ein noch aufliegender Chip würde sonst endlos neu erkannt.
     */
    private void watch(final Tag tag, final TagTechnology used) {
        final int gen = ++watchGen;
        new Thread(new Runnable() { public void run() {
            TagTechnology t = used;
            try {
                if (t == null) { t = any(tag); if (t != null) t.connect(); }
                do Thread.sleep(300); while (gen == watchGen && t != null && t.isConnected());
            } catch (Exception e) { /* Chip ist weg */ }
            if (t != null) try { t.close(); } catch (Exception e) { /* egal */ }
            if (gen == watchGen && !"lock".equals(mode)) goCompat(false);
        } }, "nfc-warten").start();
    }
    private static TagTechnology any(Tag t) { TagTechnology x = NfcA.get(t); if (x == null) x = NfcB.get(t); if (x == null) x = NfcF.get(t); if (x == null) x = NfcV.get(t); return x; }

    /** Einrichten könnte Firmen- und Zutrittskarten beschädigen, deshalb nur nach ausdrücklicher Zustimmung (Modus "format"). */
    private static class NeedFormat extends TagIo.TagException { NeedFormat() { super("Diese Karte ist nicht für NDEF eingerichtet."); } }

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
        StringBuilder s = new StringBuilder(); for (String x : tag.getTechList()) s.append(' ').append(x.substring(x.lastIndexOf('.') + 1));
        NfcA na = NfcA.get(tag); lastFound = System.currentTimeMillis(); log("Karte gefunden, Betriebsart " + mode + ":" + s + (na == null ? "" : String.format(" SAK %02X ATQA %s", na.getSak(), hex(na.getAtqa(), ""))));
        busy = true; try { handle(tag); } finally { busy = false; lastFound = System.currentTimeMillis(); log("fertig"); }
    }
    private void handle(Tag tag) {
        final String raw = mode; final byte[] data = payload; if ("idle".equals(raw)) return;
        final boolean mayFormat = "format".equals(raw); final String m = mayFormat ? "write" : raw; byte[] id = tag.getId();
        if (same(id, settledId) && System.currentTimeMillis() - settledAt < 1500) { settled(id); log("schon gelesen, liegt noch auf"); if ("read".equals(raw) && Arrays.equals(id, probeId)) { probeId = null; probe(tag); settled(id); } return; }
        // Eine Karte, die unsere Schlüssel ablehnt, schweigt danach und wird vom Leser neu gefunden. Einmal still nachprüfen, dann in Ruhe lassen.
        boolean quiet = false;
        if (same(id, refusedId) && System.currentTimeMillis() - refusedAt < 5000 && "read".equals(m)) { if (refusedN > 1) { refusedAt = System.currentTimeMillis(); return; } quiet = true; } else refusedId = null;
        List<String> techs = Arrays.asList(tag.getTechList()); JSONObject r = ev("tag");
        StringBuilder tl = new StringBuilder(); for (String s : techs) { if (tl.length() > 0) tl.append(", "); tl.append(s.substring(s.lastIndexOf('.') + 1)); }
        put(r, "uid", hex(tag.getId(), ":")); put(r, "techs", tl.toString()); put(r, "mode", m);
        // Der Umweg über Android gilt nur für den Chip, der ihn ausgelöst hat (Zufallsnummern beginnen mit 08)
        boolean viaAndroid = compat && (compatId == null || same(id, compatId));
        TagTechnology tech = null; TagIo io = null;
        mute = quiet || "read".equals(m) && same(id, stuckId) && System.currentTimeMillis() - stuckAt < 8000;
        try {
            put(r, "begin", true); if (!mute) out.send(copy(r, "begin"));
            boolean classic = techs.contains("android.nfc.tech.MifareClassic");
            if (!viaAndroid) {
                if (techs.contains("android.nfc.tech.IsoDep")) { IsoDep d = IsoDep.get(tag); d.connect(); d.setTimeout(3000); tech = d; io = new TagIo.Type4(new ALink(d)); }
                else if (techs.contains("android.nfc.tech.NfcV")) { NfcV v = NfcV.get(tag); v.connect(); tech = v; io = new TagIo.Type5(new ALink(v)); }
                else if (techs.contains("android.nfc.tech.NfcA") && !classic) { NfcA a = NfcA.get(tag); if (a.getSak() == 0 && !Arrays.equals(a.getAtqa(), new byte[]{0, 0x0C})) { a.connect(); a.setTimeout(700); tech = a; io = new TagIo.Type2(new ALink(a)); } }
                if (io != null) {
                    io.setProgress(new TagIo.Progress() { public void at(int d, int t) { prog(d, t); } });
                    if (classic) { // Ausweis mit zwei Chipteilen: Hakt der ISO-Teil, bleibt noch der Classic-Teil
                        try { io.open(); } catch (IOException e) { log("ISO-Teil antwortet nicht: " + e); io = null; }
                    } else io.open();
                    log(io == null ? "weiter mit Classic" : io.formatted ? "NDEF vorhanden" : "kein NDEF");
                    if (io != null)
                    if (!io.formatted && !(io instanceof TagIo.Type5)) io = null; // Android kann solche Chips evtl. noch einrichten
                }
                if (io == null && tech instanceof IsoDep && "read".equals(m)) { // Fahrkarte auf Chipkarte?
                    KaCard k = null;
                    try { k = KaCard.read(new ALink(tech), new TagIo.Progress() { public void at(int d, int t) { prog(d, t); } }); } catch (IOException e) { log("Fahrkartensuche: " + e); if (!classic) throw e; }
                    if (k != null) {
                        JSONObject o = new JSONObject(); org.json.JSONArray l = new org.json.JSONArray(); for (byte[] x : k.tickets) l.put(b64(x));
                        put(o, "dir", b64(k.dir)); put(o, "app", b64(k.app)); put(o, "log", b64(k.log)); put(o, "tickets", l);
                        put(r, "ka", o); put(r, "type", "eTicket-Chipkarte (VDV-KA)"); put(r, "formatted", false); settled(id); out.send(r); return;
                    }
                }
                if (io == null && "read".equals(m) && classic) {
                    final MifareClassic mc = MifareClassic.get(tag);
                    if (mc != null) {
                        if (tech != null) { try { tech.close(); } catch (IOException e) { /* egal */ } tech = null; }
                        put(r, "type", "MIFARE Classic");
                        try { mc.connect(); } catch (IOException e) { log("Classic-Teil lässt sich nicht öffnen: " + e); throw new Classic.Refused(); }
                        tech = mc; log("Classic verbunden, " + mc.getSectorCount() + " Sektoren");
                        Classic k = Classic.read(new Classic.Card() {
                            public boolean auth(int s, byte[] key) throws IOException { try { boolean ok = mc.authenticateSectorWithKeyA(s, key); if (!ok || s == 0) log("Sektor " + s + (ok ? " offen" : " abgelehnt")); return ok; } catch (IOException e) { log("Sektor " + s + ": " + e); throw e; } }
                            public byte[] block(int n) throws IOException { return mc.readBlock(n); }
                            public int sectors() { return mc.getSectorCount(); }
                        }, new TagIo.Progress() { public void at(int d, int t) { prog(d, t); } });
                        put(r, "formatted", k != null); put(r, "ndef", k == null ? "" : b64(k.ndef)); if (k != null) put(r, "cap", k.capacity);
                        settled(id); out.send(r); return;
                    }
                }
                if (io == null && "read".equals(m) && tech != null) { // Typ 2 oder Typ 4 ohne NDEF: der Umweg über Android brächte nichts Neues
                    put(r, "type", tech instanceof IsoDep ? "Chipkarte (ISO-DEP)" : "Typ 2 ohne NDEF"); put(r, "formatted", false); put(r, "ndef", ""); settled(id); out.send(r); return;
                }
                if (io == null) { if (tech != null) tech.close(); compatId = id; goCompat(true); out.send(copy(r, "again")); return; }
                put(r, "type", io.detail); put(r, "raw", true);
                if ("write".equals(m)) {
                    if (!io.formatted && !mayFormat) throw new NeedFormat();
                    int before = io.formatted ? 1 : 0; if (io.formatted && io.writable && guarded(io) > 0) throw new TagIo.Password();
                    io.write(data);
                    byte[] back = io.read(); // Gegenlesen
                    if (!Arrays.equals(back, data)) throw new TagIo.TagException("Beim Gegenlesen stimmt der Inhalt nicht. Bitte noch einmal schreiben.");
                    put(r, "written", data.length); if (before == 0) put(r, "formattedNow", true);
                } else {
                    put(r, "ndef", Base64.encodeToString(io.read(), Base64.NO_WRAP));
                    if (io.formatted && io.writable) { int g = guarded(io); if (g > 0) { io.writable = false; put(r, "pw", true); } else if (g < 0) put(r, "unsure", true); }
                }
                put(r, "cap", io.capacity); put(r, "ro", !io.writable); put(r, "formatted", io.formatted);
            } else {
                Ndef n = Ndef.get(tag);
                if (n != null) {
                    n.connect(); tech = n; put(r, "cap", n.getMaxSize()); put(r, "ro", !n.isWritable()); put(r, "formatted", true); put(r, "type", kind(n.getType()));
                    if ("write".equals(m)) {
                        if (!n.isWritable()) throw new TagIo.Locked(false);
                        if (data.length > n.getMaxSize()) throw new TagIo.TagException("Der Inhalt ist zu groß: " + data.length + " Byte, auf den Chip passen " + n.getMaxSize() + " Byte.");
                        try { n.writeNdefMessage(new NdefMessage(data)); }
                        catch (IOException e) { log("Schreiben über Android: " + e); throw new TagIo.TagException("Der Chip hat die Daten nicht angenommen. Entweder ist er gesperrt, oder der Kontakt ist abgerissen. Bitte die Karte lesen und den Inhalt prüfen."); }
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
                        if (!mayFormat) throw new NeedFormat();
                        f.connect(); tech = f; f.format(new NdefMessage(data)); put(r, "written", data.length); put(r, "formattedNow", true); put(r, "unverified", true);
                    } else if ("lock".equals(m)) throw new TagIo.TagException("Dieser Chip lässt sich so nicht sperren.");
                    else { put(r, "ndef", ""); put(r, "canFormat", f != null); }
                }
            }
            settled(id); stuckId = null; finish(raw); out.send(r);
        } catch (Classic.Refused e) {
            log("kein lesbares NDEF" + (quiet ? ", Nachprüfung" : ""));
            put(r, "formatted", false); put(r, "ndef", ""); refusedId = id; refusedAt = System.currentTimeMillis(); refusedN = quiet ? 2 : 1;
            if (!quiet) out.send(r);
        } catch (Exception x) {
            Exception e = x; if (!(e instanceof TagIo.TagException) && e instanceof IOException && "write".equals(m) && refuses(id, io)) { log("zweimal an derselben Stelle abgelehnt: " + e); e = new TagIo.Locked(io.stored); }
            log("Fehler: " + e + (e.getStackTrace().length > 0 ? " in " + where(e) : ""));
            put(r, "err", e instanceof TagIo.TagException ? e.getMessage() : e instanceof TagLostException || e instanceof IOException || e instanceof SecurityException
                ? "Verbindung zum Chip verloren. Handy ruhig aufgelegt lassen und erneut anlegen." : "Unerwarteter Fehler: " + e);
            boolean lost = !(e instanceof TagIo.TagException) && (e instanceof IOException || e instanceof SecurityException);
            if (lost && !viaAndroid && !mayFormat && retry(m)) { if (!mute) out.send(copy(r, "retry")); return; }
            if (e instanceof TagIo.Locked) put(r, "locked", true);
            if (lost && "read".equals(m)) { stuckId = id; stuckAt = System.currentTimeMillis(); if (mute) return; }
            finish(raw);
            if (e instanceof NeedFormat) put(r, "needFormat", true);
            if (e instanceof TagIo.TagException) settled(id); // wird durch bloßes Wiederholen nicht besser
            out.send(r);
        } finally {
            if (viaAndroid && !"lock".equals(m)) watch(tag, tech);
            else if (tech != null) try { tech.close(); } catch (Exception e) { /* egal */ }
        }
    }
    private volatile byte[] probeId; // von Android übergebener Chip, dessen Art und Schreibschutz noch zu klären sind
    private static boolean type2(Tag t) { NfcA a = NfcA.get(t); return a != null && a.getSak() == 0 && !Arrays.asList(t.getTechList()).contains("android.nfc.tech.IsoDep"); }
    /** Inhalt ist schon da; nur Art und Schreibschutz nachreichen. Misslingt das, bleibt die Anzeige, wie sie ist. */
    private void probe(Tag tag) {
        NfcA a = NfcA.get(tag); if (a == null) return;
        try {
            a.connect(); a.setTimeout(700); TagIo io = new TagIo.Type2(new ALink(a)); io.open(); if (!io.formatted) return;
            JSONObject r = ev("more"); put(r, "mode", "read"); put(r, "uid", hex(tag.getId(), ":")); put(r, "type", io.detail); put(r, "cap", io.capacity);
            int g = io.writable ? guarded(io) : 0; put(r, "ro", !io.writable || g > 0); put(r, "pw", g > 0); put(r, "unsure", g < 0); out.send(r);
        } catch (IOException e) { log("Nachsehen nicht möglich: " + e); } catch (RuntimeException e) { log("Nachsehen nicht möglich: " + e); }
        finally { try { a.close(); } catch (Exception e) { /* egal */ } }
    }
    /** Kennwortschutz prüfen, ohne dass ein Fehlschlag das Ergebnis verdirbt. */
    private int guarded(TagIo io) {
        try { int g = io.password(); log("Kennwortschutz: " + (g > 0 ? "ja" : g == 0 ? "nein" : "nicht erkennbar")); return g; }
        catch (IOException e) { log("Kennwortschutz nicht lesbar: " + e); try { io.link.reset(); } catch (IOException x) { /* meldet sich beim nächsten Schritt */ } return -1; }
    }
    private static String where(Exception e) { StringBuilder b = new StringBuilder(); int n = 0; for (StackTraceElement x : e.getStackTrace()) if (n++ < 4) b.append(b.length() > 0 ? " < " : "").append(x.getMethodName()).append(':').append(x.getLineNumber()); return b.toString(); }
    private static JSONObject copy(JSONObject o, String ev) { try { JSONObject c = new JSONObject(); for (java.util.Iterator<String> i = o.keys(); i.hasNext(); ) { String k = i.next(); c.put(k, o.get(k)); } c.put("ev", ev); return c; } catch (org.json.JSONException e) { return o; } }
    private static String kind(String t) {
        if (Ndef.MIFARE_CLASSIC.equals(t)) return "MIFARE Classic"; if (Ndef.NFC_FORUM_TYPE_1.equals(t)) return "Typ 1 (Topaz)"; if (Ndef.NFC_FORUM_TYPE_2.equals(t)) return "Typ 2";
        if (Ndef.NFC_FORUM_TYPE_3.equals(t)) return "Typ 3 (FeliCa)"; if (Ndef.NFC_FORUM_TYPE_4.equals(t)) return "Typ 4"; return t;
    }
    private void prog(int d, int t) { if (mute) return; long now = System.currentTimeMillis(); if (now - lastProg < 120 && d < t) return; lastProg = now; JSONObject o = ev("prog"); put(o, "done", d); put(o, "total", t); out.send(o); }
}
