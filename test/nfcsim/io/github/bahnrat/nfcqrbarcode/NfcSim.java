package io.github.bahnrat.nfcqrbarcode;

import android.app.Activity;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import java.io.ByteArrayOutputStream;
import java.util.*;
import org.json.JSONObject;

/** Prüft den Ablauf in Nfc.java: jede Karte nur einmal lesen, nie ungefragt einrichten, nie die App-Auswahl von Android auslösen. */
public class NfcSim {
    static List<JSONObject> ev = Collections.synchronizedList(new ArrayList<JSONObject>()); static int bad = 0;
    static Activity a = new Activity(); static Nfc n; static NfcAdapter A = NfcAdapter.it;

    static Tag tag(int id, boolean ndef, boolean fmt, String... t) {
        Tag x = new Tag(); x.id = new byte[]{(byte) id, 1, 2, 3}; x.isNdef = ndef; x.formatable = fmt; if (ndef) x.ndef = new byte[]{(byte) 0xD0, 0, 0};
        x.techs = new String[t.length]; for (int i = 0; i < t.length; i++) x.techs[i] = "android.nfc.tech." + t[i]; return x;
    }
    static byte[] rnd(int n) { byte[] b = new byte[n]; new Random(n).nextBytes(b); return b; }
    static String b64(byte[] b) { return android.util.Base64.encodeToString(b, 2); }
    /** MIFARE-Classic-Speicher mit NDEF-Verzeichnis aufbauen. */
    static byte[] card(int sectors, byte[] msg) {
        int blocks = sectors == 16 ? 64 : 256; byte[] m = new byte[blocks * 16];
        for (int s = 1; s < 16; s++) { m[16 + 2 + (s - 1) * 2] = 3; m[16 + 3 + (s - 1) * 2] = (byte) 0xE1; }
        if (sectors > 16) for (int s = 17; s < 40; s++) { m[1024 + 2 + (s - 17) * 2] = 3; m[1024 + 3 + (s - 17) * 2] = (byte) 0xE1; }
        ByteArrayOutputStream o = new ByteArrayOutputStream(); o.write(3);
        if (msg.length < 255) o.write(msg.length); else { o.write(255); o.write(msg.length >> 8); o.write(msg.length); }
        o.write(msg, 0, msg.length); o.write(0xFE); byte[] d = o.toByteArray(); int p = 0;
        for (int b = 4; b < blocks && p < d.length; b++) {
            boolean trailer = b < 128 ? b % 4 == 3 : (b - 128) % 16 == 15; if (trailer || (b >= 64 && b < 68)) continue;
            int k = Math.min(16, d.length - p); System.arraycopy(d, p, m, b * 16, k); p += k;
        }
        return m;
    }
    /** NTAG216 mit Inhalt; lock: cc, bits, kennwort, teil */
    static Tag ntag(int id, String lock, byte[] msg) {
        Tag t = tag(id, true, false, "NfcA", "MifareUltralight", "Ndef"); byte[] m = t.mem = new byte[231 * 4]; t.lock = lock;
        m[12] = (byte) 0xE1; m[13] = 0x10; m[14] = 0x6D; m[227 * 4 + 3] = (byte) (lock.equals("kennwort") ? 4 : 0xFF); if (lock.equals("cc")) m[15] = 0x0F; if (lock.equals("bits")) { m[10] = (byte) 0xF8; m[11] = (byte) 0xFF; }
        m[16] = 3; m[17] = (byte) msg.length; System.arraycopy(msg, 0, m, 18, msg.length); m[18 + msg.length] = (byte) 0xFE; return t;
    }
    static void ui(Runnable r) throws Exception { a.runOnUiThread(r); Thread.sleep(30); }
    static int count(String e) { int c = 0; synchronized (ev) { for (JSONObject o : ev) if (e.equals(o.opt("ev"))) c++; } return c; }
    static Object last(String k) { synchronized (ev) { for (int i = ev.size() - 1; i >= 0; i--) if ("tag".equals(ev.get(i).opt("ev"))) return ev.get(i).opt(k); } return null; }
    static void chk(String s, boolean ok) {
        ok &= NfcAdapter.chooser == 0; if (!ok) bad++;
        System.out.println((ok ? "ok     " : "FEHLER ") + s + "  [Ergebnisse " + count("tag") + ", Erkennungen " + NfcAdapter.discoveries + ", App-Auswahl " + NfcAdapter.chooser + "]");
    }
    static void mode(final String m) throws Exception {
        A.lift(); Thread.sleep(1800); ev.clear(); NfcAdapter.discoveries = 0; NfcAdapter.chooser = 0;
        ui(new Runnable() { public void run() { n.set(m, m.equals("write") || m.equals("format") ? new byte[]{(byte) 0xD1, 1, 1, 0x54, 0} : null); } });
    }
    static void put(Tag t, int ms) throws Exception { A.place(t); Thread.sleep(ms); }

    public static void main(String[] x) throws Exception {
        n = new Nfc(a, new Nfc.Out() { public void send(JSONObject o) { ev.add(o); } }); ui(new Runnable() { public void run() { n.resume(true); } });
        Tag badge = tag(0x11, false, true, "NfcA", "MifareClassic", "NdefFormatable"), k1 = tag(0x22, true, false, "NfcA", "MifareClassic", "Ndef"), k4 = tag(0x44, true, false, "NfcA", "MifareClassic", "Ndef");
        byte[] m1 = rnd(700), m4 = rnd(3300); k1.mem = card(16, m1); k4.mem = card(40, m4);
        put(k1, 300); chk("vor dem ersten Lesen", count("tag") == 0); // App gerade gestartet
        for (int i = 0; i < 2; i++) { // zwei Arten, wie Android eine abgelehnte Karte meldet
            badge.lost = i == 1; String w = i == 1 ? " (meldet Verlust)" : "";
            mode("read"); put(badge, 9000); chk("Firmenausweis 9 s aufgelegt" + w, count("tag") == 1 && NfcAdapter.discoveries == 3 && Boolean.FALSE.equals(last("formatted")) && last("err") == null);
            A.lift(); Thread.sleep(5200); put(badge, 800); chk("erneut angelegt, wieder gelesen" + w, count("tag") == 2);
        }
        badge.lost = false;
        Tag duo = tag(0x66, false, false, "IsoDep", "NfcA", "MifareClassic"); duo.noswitch = true;
        mode("read"); put(duo, 2500); chk("Ausweis mit zwei Chipteilen", count("tag") == 1 && last("err") == null && Boolean.FALSE.equals(last("formatted")));
        for (int i = 0; i < 2; i++) { // Android war schneller und übergibt die Karte: Pause, Übergabe, wieder vorn
            final Tag des = tag(8, i == 0, false, "IsoDep", "NfcA", "Ndef"); final byte[] in = i == 0 ? rnd(891) : null; mode("read");
            ui(new Runnable() { public void run() { n.resume(false); n.handed(des, in); n.resume(true); } }); put(des, 2500);
            chk("von Android übergeben, " + (i == 0 ? "mit" : "ohne") + " Inhalt", count("tag") == 1 && last("err") == null && (in == null || b64(in).equals(last("ndef"))));
        }
        mode("read"); put(k1, 1500); chk("Classic 1K mit 700 Byte", count("tag") == 1 && NfcAdapter.discoveries == 1 && b64(m1).equals(last("ndef")) && Integer.valueOf(716).equals(last("cap")));
        k1.drops = 2; mode("read"); put(k1, 1500); chk("Kontakt reißt zweimal ab", count("tag") == 1 && count("retry") == 2 && b64(m1).equals(last("ndef")));
        k1.drops = 99; mode("read"); put(k1, 1500); A.lift(); chk("Kontakt reißt immer ab: Fehler statt Endlosschleife", count("retry") == 4 && count("tag") == 1 && last("err") != null); k1.drops = 0;
        mode("read"); put(k4, 1500); chk("Classic 4K mit 3300 Byte", count("tag") == 1 && b64(m4).equals(last("ndef")));
        mode("read"); put(tag(8, false, false, "IsoDep", "NfcA"), 2500); chk("Bankkarte", count("tag") == 1 && NfcAdapter.discoveries == 1);
        mode("read"); put(tag(0x55, true, false, "NfcF", "Ndef"), 3000); chk("FeliCa über Android", count("tag") == 1 && NfcAdapter.discoveries == 2 && last("ndef") != null);
        A.lift(); Thread.sleep(800); chk("danach zurückgeschaltet", (NfcAdapter.flags & 128) != 0);
        mode("write"); put(badge, 2500); chk("Firmenausweis wird nicht beschrieben", badge.formats == 0 && count("tag") == 1 && Boolean.TRUE.equals(last("needFormat")));
        mode("write"); put(k1, 1500); chk("Classic mit NDEF beschrieben", count("tag") == 1 && last("written") != null);
        ui(new Runnable() { public void run() { n.set("idle", null); } }); Thread.sleep(1500); chk("Karte bleibt nach dem Schreiben liegen", count("tag") == 1);
        Tag leer = tag(0x33, false, true, "NfcA", "MifareClassic", "NdefFormatable");
        mode("format"); put(leer, 1500); chk("leerer Chip nach Zustimmung eingerichtet", leer.formats == 1 && last("written") != null);
        byte[] alt = {(byte) 0xD1, 1, 2, 0x54, 0, 65}; String[] art = {"cc", "bits", "kennwort", "fremd"};
        for (String l : art) {
            Tag g = ntag(0x70 + l.length(), l, alt); byte[] vor = g.mem.clone();
            mode("read"); put(g, 1500); chk("gesperrt (" + l + "): lesen", count("tag") == 1 && b64(alt).equals(last("ndef")) && Boolean.valueOf(!l.equals("fremd")).equals(last("ro")) && (last("pw") != null) == l.equals("kennwort") && (last("unsure") != null) == l.equals("fremd"));
            mode("write"); put(g, 12000); chk("gesperrt (" + l + "): Meldung statt Endlosschleife", count("tag") == 1 && count("retry") <= 1 && NfcAdapter.discoveries <= (l.equals("fremd") ? 3 : 1) && Boolean.TRUE.equals(last("locked")) && String.valueOf(last("err")).contains("unverändert") && Arrays.equals(vor, g.mem));
        }
        for (final String l : new String[]{"kennwort", "bits", "", "fremd"}) { // Android liest zuerst und übergibt, die Karte bleibt liegen
            final Tag g = ntag(0x60 + l.length(), l, alt); final byte[] in = alt; mode("read"); ui(new Runnable() { public void run() { n.resume(false); n.handed(g, in); n.resume(true); } }); put(g, 1300);
            JSONObject o = null; synchronized (ev) { for (JSONObject x2 : ev) if ("more".equals(x2.opt("ev"))) o = x2; }
            chk("übergebener NTAG (" + (l.isEmpty() ? "frei" : l) + "): Angaben nachgereicht", count("tag") == 1 && count("more") == 1 && last("err") == null && Boolean.valueOf(l.equals("kennwort")).equals(o.opt("pw")) && Boolean.valueOf(l.equals("kennwort") || l.equals("bits")).equals(o.opt("ro")) && Boolean.valueOf(l.equals("fremd")).equals(o.opt("unsure")));
        }
        Tag teil = ntag(0x7A, "teil", alt), frei = ntag(0x7B, "", alt); final byte[] lang = rnd(200);
        mode("idle"); ui(new Runnable() { public void run() { n.set("write", lang); } }); put(teil, 8000); chk("teilweise gesperrt", count("tag") == 1 && Boolean.TRUE.equals(last("locked")) && String.valueOf(last("err")).contains("nicht mehr vollständig"));
        mode("read"); put(frei, 1200); chk("freier NTAG216: Schreibschutz nein", Boolean.FALSE.equals(last("ro")) && last("unsure") == null);
        mode("write"); frei.drops = 1; put(frei, 3000); chk("Wackler beim Schreiben: setzt neu an und schafft es", count("tag") == 1 && count("retry") == 1 && Integer.valueOf(5).equals(last("written")));
        Thread.sleep(3000); chk("schreibt danach nicht von selbst weiter", count("tag") == 1);
        Tag cl = tag(0x7C, true, false, "NfcA", "MifareClassic", "Ndef"); cl.mem = card(16, m1); cl.lock = "rechte";
        mode("write"); put(cl, 12000); chk("Classic mit gesperrten Rechten", count("tag") == 1 && NfcAdapter.discoveries <= 4 && String.valueOf(last("err")).contains("nicht angenommen"));
        Tag kaputt = ntag(0x7D, "", rnd(100)); kaputt.noRead = 1;
        mode("read"); put(kaputt, 14000); chk("nie lesbar: ein Fehler, kein Flackern", count("tag") == 1 && count("begin") <= 5); kaputt.noRead = 0; kaputt.dropped = true; Thread.sleep(4000); A.lift(); A.place(kaputt); Thread.sleep(1500); chk("danach doch noch gelesen", last("ndef") != null && last("err") == null);
        System.out.println(bad == 0 ? "ALLE OK" : "FEHLER " + bad); System.exit(bad);
    }
}
