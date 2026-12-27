package io.github.bahnrat.nfcqrbarcode;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;

/**
 * Liest und schreibt NDEF direkt auf dem Chip, ohne den Umweg über den NDEF-Dienst von Android.
 * Grund: große Inhalte. Typ 2 (NTAG, Ultralight), Typ 4 (NTAG 424, DESFire, ST25TA) und Typ 5 (ISO 15693, ICODE, ST25DV/TV).
 * Bewusst ohne Android-Klassen, damit es am PC mit nachgebildeten Chips prüfbar ist.
 */
public abstract class TagIo {
    public interface Link {
        byte[] xfer(byte[] cmd) throws IOException;
        /** Funkfeld-Sitzung neu aufbauen (nach einem abgelehnten Befehl nötig). */
        void reset() throws IOException;
        int max();
    }
    public interface Progress { void at(int done, int total); }
    /** Fehler mit verständlicher Meldung, den ein erneuter Versuch nicht behebt. */
    public static class TagException extends IOException { public TagException(String m) { super(m); } }

    /** Der Chip lässt sich lesen, nimmt aber keine Daten an. */
    public static class Locked extends TagException {
        public Locked(boolean started) { super("Dieser Chip ist gesperrt. Er lässt sich lesen, aber nicht beschreiben, weil er schreibgeschützt oder mit einem Kennwort gesichert ist. " + (started ? "Ein Teil wurde schon geschrieben, der bisherige Inhalt ist möglicherweise nicht mehr vollständig." : "Der bisherige Inhalt ist unverändert.")); }
    }
    public static class Password extends Locked {
        public Password() { super(false); }
        @Override public String getMessage() { return "Dieser Chip ist mit einem Kennwort gegen Beschreiben geschützt. Lesen geht, schreiben nicht. Der bisherige Inhalt ist unverändert. Aufheben lässt sich der Schutz mit der App, mit der er eingerichtet wurde."; }
    }
    /** Kennwortschutz, soweit der Chip ihn verrät: 1 ja, 0 nein, -1 nicht erkennbar. Erst nach dem Lesen aufrufen, eine Ablehnung kann die Verbindung kosten. */
    public int password() throws IOException { return 0; }
    /** Stelle, an der gerade geschrieben wird, -1 sonst. Bricht es immer an derselben Stelle ab, ist es kein Wackelkontakt. */
    public int storing = -1; public boolean stored = false;

    protected final Link link;
    protected Progress progress = new Progress() { public void at(int d, int t) { } };
    public int capacity = -1;      // größte NDEF-Nachricht in Byte
    public boolean writable = true;
    public boolean formatted = true;
    public String detail = "";

    protected TagIo(Link l) { link = l; }
    public void setProgress(Progress p) { progress = p; }
    /** Chip erkennen, Kapazität bestimmen. */
    public abstract void open() throws IOException;
    /** NDEF-Nachricht lesen; leeres Feld = Chip ist leer. */
    public abstract byte[] read() throws IOException;
    public abstract void write(byte[] ndef) throws IOException;

    static int u(byte b) { return b & 0xFF; }
    static byte[] b(int... v) { byte[] r = new byte[v.length]; for (int i = 0; i < v.length; i++) r[i] = (byte) v[i]; return r; }
    static byte[] cat(byte[] a, byte[] c) { byte[] r = Arrays.copyOf(a, a.length + c.length); System.arraycopy(c, 0, r, a.length, c.length); return r; }
    protected void need(int n) throws TagException {
        if (!writable) throw new Locked(false);
        if (n > capacity) throw new TagException("Der Inhalt ist zu groß: " + n + " Byte, auf den Chip passen " + capacity + " Byte.");
    }

    /** Speicher als durchgehende Bytefolge; Grundlage für Typ 2 und Typ 5 (TLV-Aufbau). */
    abstract static class Tlv extends TagIo {
        int area;                       // Größe des Datenbereichs in Byte
        boolean[] skip = new boolean[0]; // reservierte Bytes (Lock-/Memory-Control-TLV)
        private byte[] cache = new byte[0];
        private int tlvAt = -1;

        Tlv(Link l) { super(l); }
        /** Mindestens n weitere Bytes ab Datenbereichs-Adresse at (blockgenau) liefern. */
        abstract byte[] fetch(int at, int n) throws IOException;
        abstract void store(int at, byte[] block) throws IOException;
        abstract int unit();

        private int at(int i) throws IOException {
            if (i >= area) throw new TagException("Der Chip ist beschädigt oder unvollständig beschrieben (Daten enden vor der angekündigten Länge).");
            while (cache.length <= i) {
                byte[] n = fetch(cache.length, 1);
                if (n.length == 0) throw new IOException("Keine Daten vom Chip");
                cache = cat(cache, n);
            }
            return u(cache[i]);
        }
        private int next(int i) { while (i < skip.length && skip[i]) i++; return i; }

        void clear() { cache = new byte[0]; }

        @Override public byte[] read() throws IOException {
            if (!formatted) return new byte[0];
            clear(); int i = next(0); tlvAt = i;
            while (i < area) {
                int t = at(i), start = i;
                if (t == 0) { i = next(i + 1); continue; }
                if (t == 0xFE) return new byte[0];
                i = next(i + 1); int n = at(i); i = next(i + 1);
                if (n == 0xFF) { n = at(i) << 8; i = next(i + 1); n |= at(i); i = next(i + 1); }
                if (t == 3) {
                    tlvAt = start;
                    byte[] r = new byte[n];
                    for (int k = 0; k < n; k++) { r[k] = (byte) at(i); i = next(i + 1); if ((k & 63) == 0) progress.at(k, n); }
                    progress.at(n, n);
                    return r;
                }
                byte[] v = new byte[n];
                for (int k = 0; k < n; k++) { v[k] = (byte) at(i); i = next(i + 1); }
                control(t, v);
                tlvAt = i;
            }
            return new byte[0];
        }
        void control(int t, byte[] v) { }

        void capacityFromArea() {
            int free = 0; for (int i = Math.max(0, tlvAt); i < area; i++) if (i >= skip.length || !skip[i]) free++;
            capacity = Math.max(0, free - 2 > 254 ? Math.min(free - 4, 65535) : free - 2);
        }
        /** Vorher read() aufrufen, damit Steuer-TLVs am Anfang erhalten bleiben. */
        @Override public void write(byte[] ndef) throws IOException {
            read(); capacityFromArea(); need(ndef.length);
            int n = ndef.length;
            byte[] head = n < 255 ? b(3, n) : b(3, 0xFF, n >> 8, n);
            byte[] all = cat(head, ndef);
            int un = unit(), start = tlvAt < 0 ? 0 : tlvAt;
            // letzte belegte Adresse bestimmen
            int end = next(start); for (int k = 0; k < all.length; k++) end = next(end) + 1;
            boolean term = next(end) < area; if (term) end = next(end) + 1;
            int first = start / un * un, last = (end + un - 1) / un * un;
            byte[] img = new byte[last - first];
            for (int i = first; i < start; i++) img[i - first] = (byte) at(i);
            for (int i = 0; i < skip.length && i < last; i++) if (skip[i] && i >= first) img[i - first] = (byte) at(i);
            int p = next(start); int lenAt = next(p + 1), l2 = next(lenAt + 1), l3 = next(l2 + 1);
            for (byte x : all) { p = next(p); img[p - first] = x; p++; }
            if (term) img[next(p) - first] = (byte) 0xFE;
            // Erst Länge 0 (Inhalt gilt als leer), dann Daten, zuletzt die Länge: ein Abbruch hinterlässt keinen halben Kontakt.
            byte[] fin = img.clone();
            img[lenAt - first] = 0;
            int hdrEnd = ((n < 255 ? lenAt : l3) / un + 1) * un;
            for (int i = first; i < last; i += un) {
                if (reserved(i, un)) continue;
                keep(i, Arrays.copyOfRange(img, i - first, i - first + un));
                progress.at(i - first, last - first);
            }
            for (int i = hdrEnd - un; i >= first; i -= un) {
                if (i + un <= lenAt || reserved(i, un)) continue;
                if (Arrays.equals(Arrays.copyOfRange(img, i - first, i - first + un), Arrays.copyOfRange(fin, i - first, i - first + un))) continue;
                keep(i, Arrays.copyOfRange(fin, i - first, i - first + un));
            }
            progress.at(1, 1); formatted = true; clear();
        }
        private void keep(int i, byte[] d) throws IOException {
            storing = i;
            try { store(i, d); } catch (Locked e) { throw new Locked(stored); }
            stored = true; storing = -1;
        }
        private boolean reserved(int i, int un) { for (int k = i; k < i + un; k++) if (k >= skip.length || !skip[k]) return false; return true; }
    }

    // ---------------------------------------------------------------- Typ 2
    public static class Type2 extends Tlv {
        private int sector = 0; private boolean i2c2k = false;
        public Type2(Link l) { super(l); }
        @Override int unit() { return 4; }

        @Override public void open() throws IOException {
            byte[] v = null;
            try { v = link.xfer(b(0x60)); } catch (IOException e) { link.reset(); }
            if (v != null && v.length >= 8) detail = name(v); else { link.reset(); detail = "Typ 2 (Ultralight oder NTAG)"; }
            byte[] r = link.xfer(b(0x30, 3));
            if (r.length < 16) throw new IOException("Unerwartete Antwort vom Chip");
            if (u(r[0]) != 0xE1) { formatted = false; writable = false; capacity = 0; return; }
            area = u(r[2]) * 8;
            if (i2c2k) area = Math.max(area, 1872);
            writable = (r[3] & 0x0F) == 0;
            // Feste Sperrbits in Seite 2: Byte 2 (Bit 4 bis 7) für die Seiten 4 bis 7, Byte 3 für 8 bis 15. Viele Apps sperren nur damit.
            byte[] h = link.xfer(b(0x30, 0)); if (h.length >= 12 && ((h[10] & 0xF0) != 0 || h[11] != 0)) writable = false;
            if (i2c2k) { skip = new boolean[area + 120]; mark(888, 120); area += 120; }
            read(); capacityFromArea();
        }
        private String name(byte[] v) {
            int p = u(v[2]), maj = u(v[4]), sz = u(v[6]); if (u(v[1]) == 4 && (p == 3 || p == 4) && u(v[3]) != 5) config(sz);
            if (p == 4 && maj >= 1 && sz == 0x0F && u(v[3]) != 5) return "NTAG213";
            if (p == 4 && sz == 0x11) return "NTAG215";
            if (p == 4 && sz == 0x13 && u(v[3]) != 5) return "NTAG216";
            if (p == 4 && u(v[3]) == 5 && sz == 0x13) return "NTAG I2C 1k";
            if (p == 4 && u(v[3]) == 5 && sz == 0x15) { i2c2k = true; return "NTAG I2C 2k"; }
            if (p == 4 && sz == 0x0B) return "NTAG210";
            if (p == 4 && sz == 0x0E) return "NTAG212";
            if (p == 3) return "MIFARE Ultralight EV1";
            return "Typ 2";
        }
        /** Konfigurationsseite; ihr Byte 3 (AUTH0) nennt die erste Seite, für die ein Kennwort nötig ist. */
        private int cfg = 0, lastUser = 0;
        private void config(int sz) {
            int[][] t = {{0x0B, 16, 15}, {0x0E, 37, 35}, {0x0F, 41, 39}, {0x11, 131, 129}, {0x13, 227, 225}};
            for (int[] x : t) if (x[0] == sz) { cfg = x[1]; lastUser = x[2]; }
        }
        @Override public int password() throws IOException {
            if (i2c2k || cfg == 0) return -1;
            byte[] r = link.xfer(b(0x30, cfg)); if (r.length < 16) throw new IOException("Konfiguration nicht lesbar");
            return u(r[3]) <= lastUser ? 1 : 0;
        }
        private void mark(int from, int n) {
            if (from < 0) { n += from; from = 0; } if (n <= 0) return;
            if (skip.length < from + n) skip = Arrays.copyOf(skip, from + n);
            for (int i = from; i < from + n; i++) skip[i] = true;
        }
        /** Lock-Control- (01) und Memory-Control-TLV (02): reservierte Bereiche im Datenbereich auslassen. */
        @Override void control(int t, byte[] v) {
            if ((t != 1 && t != 2) || v.length < 3 || i2c2k) return;
            int addr = (u(v[0]) >> 4) * (1 << (v[2] & 0x0F)) + (v[0] & 0x0F);
            int size = u(v[1]) == 0 ? 256 : u(v[1]); if (t == 1) size = (size + 7) / 8;
            if (addr - 16 < area) mark(addr - 16, Math.min(size, area - (addr - 16)));
        }
        private void select(int s) throws IOException {
            if (s == sector) return;
            byte[] r = link.xfer(b(0xC2, 0xFF));
            if (r.length == 0 || (r[0] & 0x0F) != 0x0A) throw new IOException("Speicherbereich nicht wählbar");
            try { r = link.xfer(b(s, 0, 0, 0)); } catch (IOException ok) { r = null; } // Schweigen bedeutet Erfolg
            if (r != null && r.length == 1 && (r[0] & 0x0F) != 0x0A) throw new IOException("Speicherbereich nicht wählbar");
            sector = s;
        }
        @Override byte[] fetch(int at, int n) throws IOException {
            int page = 4 + at / 4;
            IOException last = null;
            for (int k = 0; k < 3; k++) {
                try {
                    select(page >> 8);
                    byte[] r = link.xfer(b(0x30, page));
                    if (r.length >= 16) return Arrays.copyOf(r, Math.min(16, Math.min(area - at, (256 - (page & 255)) * 4)));
                    last = new IOException("Lesen abgelehnt bei Seite " + page);
                } catch (IOException e) { last = e; }
                link.reset(); sector = 0;
            }
            throw last;
        }
        @Override void store(int at, byte[] d) throws IOException {
            int page = 4 + at / 4; IOException last = null;
            for (int k = 0; k < 3; k++) {
                try {
                    select(page >> 8);
                    byte[] r = link.xfer(cat(b(0xA2, page), d));
                    if (r.length == 0 || (r[0] & 0x0F) == 0x0A) return;
                    last = new Locked(false);
                } catch (IOException e) { last = e; }
                link.reset(); sector = 0;
            }
            // Dreimal nicht angenommen: Antwortet der Chip beim Lesen noch, ist er gesperrt und nicht verrutscht
            if (!(last instanceof Locked)) { byte[] now = Arrays.copyOf(fetch(at, 4), 4); if (Arrays.equals(now, d)) return; last = new Locked(false); }
            throw last;
        }
    }

    // ---------------------------------------------------------------- Typ 5
    public static class Type5 extends Tlv {
        private int bs = 4, blocks = 0, ccLen = 4; private boolean multi = true, option = false, extOld = false;
        public Type5(Link l) { super(l); }
        @Override int unit() { return bs; }

        private byte[] ask(byte[] c) throws IOException {
            IOException last = null;
            for (int k = 0; k < 3; k++) {
                try { byte[] r = link.xfer(c); if (r.length > 0) return r; last = new IOException("Leere Antwort"); }
                catch (IOException e) { last = e; }
                link.reset();
            }
            throw last;
        }
        private static boolean good(byte[] r) { return (r[0] & 1) == 0; }

        private byte[] block(int n) throws IOException {
            if (n < 256) { byte[] r = ask(b(0x02, 0x20, n)); if (good(r)) return Arrays.copyOfRange(r, 1, r.length); throw new TagException("Block " + n + " ist nicht lesbar."); }
            if (!extOld) {
                byte[] r = null; try { r = ask(b(0x02, 0x30, n, n >> 8)); } catch (IOException e) { link.reset(); }
                if (r != null && good(r)) return Arrays.copyOfRange(r, 1, r.length);
            }
            byte[] r = ask(b(0x0A, 0x20, n, n >> 8)); // ältere ST-Chips (M24LR)
            if (good(r)) { extOld = true; return Arrays.copyOfRange(r, 1, r.length); }
            throw new TagException("Block " + n + " ist nicht lesbar.");
        }
        @Override public void open() throws IOException {
            detail = "Typ 5 (ISO 15693)";
            byte[] b0 = block(0); bs = b0.length;
            if (bs < 1 || bs > 32) throw new IOException("Unerwartete Blockgröße");
            byte[] cc = b0; for (int i = 1; cc.length < 8; i++) { try { cc = cat(cc, block(i)); } catch (TagException e) { break; } }
            cc = Arrays.copyOf(cc, 8);
            info();
            int m = u(cc[0]);
            if (m != 0xE1 && m != 0xE2) {
                formatted = false; if (blocks == 0) { capacity = 0; writable = false; return; }
                int total = blocks * bs; ccLen = (total - 4) / 8 > 255 ? 8 : 4;
                span((total - ccLen) / 8 * 8); capacityFromArea(); return;
            }
            writable = (cc[1] & 3) == 0;
            multi = true;
            // Länge 0 im CC heißt: 8 Byte langes CC mit 16-Bit-Länge. Genau daran scheitern manche Apps und melden 0 Byte.
            if (cc[2] == 0) { ccLen = 8; span((u(cc[6]) << 8 | u(cc[7])) * 8); } else { ccLen = 4; span(u(cc[2]) * 8); }
            option = (cc[3] & 0x10) != 0;
            if (blocks > 0) area = Math.min(area, blocks * bs);
            read(); capacityFromArea();
        }
        /** Adressraum ab Block 0; das CC am Anfang gilt als reserviert. */
        private void span(int data) { area = ccLen + data; skip = new boolean[ccLen]; Arrays.fill(skip, true); }
        private void info() {
            try {
                byte[] r = link.xfer(b(0x02, 0x2B));
                if (r.length >= 10 && good(r)) {
                    int f = u(r[1]), p = 10; if ((f & 1) != 0) p++; if ((f & 2) != 0) p++;
                    if ((f & 4) != 0 && r.length >= p + 2) blocks = u(r[p]) + 1;
                }
            } catch (IOException e) { try { link.reset(); } catch (IOException x) { /* weiter */ } }
            // Große Chips melden ihre Größe nur über den erweiterten Befehl
            try {
                byte[] r = link.xfer(b(0x02, 0x3B, 0x04));
                if (r.length >= 13 && good(r) && (r[1] & 4) != 0) blocks = (u(r[10]) | u(r[11]) << 8) + 1;
            } catch (IOException e) { try { link.reset(); } catch (IOException x) { /* weiter */ } }
        }
        @Override byte[] fetch(int at, int n) throws IOException {
            int bl = at / bs, off = at % bs, lastBl = (area - 1) / bs;
            int cnt = Math.min(Math.min(32 - bl % 32, lastBl - bl + 1), Math.max(1, (link.max() - 4) / bs));
            if (bl < 256) cnt = Math.min(cnt, 256 - bl);
            if (multi && !extOld && cnt > 1) {
                try {
                    byte[] r = link.xfer(bl < 256 ? b(0x02, 0x23, bl, cnt - 1) : b(0x02, 0x33, bl, bl >> 8, cnt - 1, 0));
                    if (r.length == 1 + cnt * bs && good(r)) return Arrays.copyOfRange(r, 1 + off, r.length);
                } catch (IOException e) { /* einzeln weiter */ }
                link.reset(); multi = false;
            }
            byte[] r = block(bl);
            return Arrays.copyOfRange(r, off, r.length);
        }
        @Override void store(int at, byte[] d) throws IOException { put(at / bs, d); }

        private void put(int n, byte[] d) throws IOException {
            IOException last = null; boolean answers = false;
            for (int k = 0; k < 4; k++) {
                byte[] c = n < 256 ? b(option ? 0x42 : 0x02, 0x21, n) : extOld ? b(option ? 0x4A : 0x0A, 0x21, n, n >> 8) : b(option ? 0x42 : 0x02, 0x31, n, n >> 8);
                try {
                    byte[] r = link.xfer(cat(c, d));
                    if (r.length > 0 && good(r)) return;
                    int code = r.length > 1 ? u(r[1]) : 0;
                    if (code == 0x12 || code == 0x11) throw new Locked(false);
                    if (code == 0x03) option = !option; // manche Chips verlangen das Optionsbit
                    if (n >= 256 && (code == 1 || code == 2)) extOld = !extOld;
                    last = new TagException("Schreiben abgelehnt bei Block " + n + " (Fehler " + code + ").");
                    continue;
                } catch (TagException e) { throw e; } catch (IOException e) { last = e; }
                link.reset();
                try { byte[] now = block(n); if (Arrays.equals(now, d)) return; answers = true; } catch (IOException e) { last = e; answers = false; } // Antwort verloren, Daten aber angekommen
            }
            if (answers && !(last instanceof TagException)) throw new Locked(false);
            throw last;
        }
        @Override public void write(byte[] ndef) throws IOException {
            if (!formatted) {
                need(ndef.length);
                int mlen = (area - ccLen) / 8;
                byte[] cc = ccLen == 8 ? b(0xE2, 0x40, 0, 0, 0, 0, mlen >> 8, mlen) : b(0xE1, 0x40, mlen, 0);
                byte[] img = Arrays.copyOf(cat(cc, b(3, 0, 0xFE)), (cc.length + 3 + bs - 1) / bs * bs); // CC und leere Nachricht
                for (int i = 0; i < img.length; i += bs) put(i / bs, Arrays.copyOfRange(img, i, i + bs));
                formatted = true;
            }
            super.write(ndef);
        }
    }

    // ---------------------------------------------------------------- Typ 4
    public static class Type4 extends TagIo {
        private int fid = -1, fileMax = 0, mle = 59, mlc = 52; private boolean ext = false;
        public Type4(Link l) { super(l); }

        private static int sw(byte[] r) { return r.length < 2 ? 0 : u(r[r.length - 2]) << 8 | u(r[r.length - 1]); }
        private byte[] apdu(byte[] c, String what) throws IOException {
            byte[] r = link.xfer(c); int s = sw(r);
            if (s == 0x9000) return Arrays.copyOf(r, r.length - 2);
            if (s == 0x6982) throw new Auth(what + ": Der Chip verlangt eine Anmeldung.");
            throw new ApduException(what + " (Status " + Integer.toHexString(s).toUpperCase() + ")", s);
        }
        static class Auth extends TagException { Auth(String m) { super(m); } }
        static class ApduException extends TagException { final int sw; ApduException(String m, int s) { super(m); sw = s; } }

        @Override public void open() throws IOException {
            detail = "Typ 4 (ISO-DEP)";
            try { apdu(b(0, 0xA4, 4, 0, 7, 0xD2, 0x76, 0, 0, 0x85, 1, 1, 0), "NDEF-Anwendung"); }
            catch (ApduException e) { formatted = false; writable = false; capacity = 0; return; }
            sel(0xE103);
            byte[] cc = apdu(b(0, 0xB0, 0, 0, 15), "Beschreibungsdatei");
            if (cc.length < 15) throw new IOException("Beschreibungsdatei zu kurz");
            int ccl = Math.min(u(cc[0]) << 8 | u(cc[1]), 255);
            if (ccl > cc.length) { try { cc = apdu(b(0, 0xB0, 0, 0, ccl), "Beschreibungsdatei"); } catch (ApduException e) { /* die ersten 15 Byte genügen meist */ } }
            mle = Math.max(15, u(cc[3]) << 8 | u(cc[4])); mlc = Math.max(1, u(cc[5]) << 8 | u(cc[6]));
            int wr = 0xFF, rd = 0xFF;
            for (int p = 7; p + 8 <= cc.length; p += 2 + u(cc[p + 1])) {
                int t = u(cc[p]);
                if (t == 4) { fid = u(cc[p + 2]) << 8 | u(cc[p + 3]); fileMax = u(cc[p + 4]) << 8 | u(cc[p + 5]); rd = u(cc[p + 6]); wr = u(cc[p + 7]); break; }
                if (t == 6 && p + 10 <= cc.length) { ext = true; fid = u(cc[p + 2]) << 8 | u(cc[p + 3]); fileMax = u(cc[p + 4]) << 24 | u(cc[p + 5]) << 16 | u(cc[p + 6]) << 8 | u(cc[p + 7]); rd = u(cc[p + 8]); wr = u(cc[p + 9]); break; }
            }
            if (fid < 0) throw new TagException("Der Chip nennt keine NDEF-Datei.");
            if (rd != 0) throw new TagException("Die NDEF-Datei ist lesegeschützt.");
            writable = wr == 0; capacity = fileMax - (ext ? 4 : 2);
            sel(fid);
        }
        private void sel(int f) throws IOException { apdu(b(0, 0xA4, 0, 0x0C, 2, f >> 8, f), "Datei wählen"); }

        private byte[] rb(int off, int n) throws IOException {
            if (off <= 0x7FFF) return apdu(b(0, 0xB0, off >> 8, off, n), "Lesen");
            byte[] r = apdu(b(0, 0xB1, 0, 0, 5, 0x54, 3, off >> 16, off >> 8, off, Math.min(255, n + 3)), "Lesen");
            int p = 1, l = r.length < 2 ? 0 : u(r[p++]); if (l == 0x81) l = u(r[p++]); else if (l == 0x82) { l = u(r[p]) << 8 | u(r[p + 1]); p += 2; }
            return Arrays.copyOfRange(r, p, Math.min(r.length, p + l));
        }
        private byte[] readAt(int off, int n, boolean show) throws IOException {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); int step = Math.min(Math.min(mle, 250), link.max() - 3);
            while (o.size() < n) {
                int want = Math.min(step, n - o.size()); byte[] r;
                if (off + o.size() < 0x8000) want = Math.min(want, 0x8000 - off - o.size());
                try { r = rb(off + o.size(), want); }
                catch (ApduException e) { if (step > 16 && ((e.sw >> 8) == 0x67 || (e.sw >> 8) == 0x6C)) { step /= 2; continue; } throw e; }
                if (r.length == 0) throw new TagException("Der Chip liefert keine weiteren Daten.");
                o.write(r, 0, Math.min(r.length, n - o.size()));
                if (show) progress.at(o.size(), n);
            }
            return o.toByteArray();
        }
        @Override public byte[] read() throws IOException {
            if (!formatted) return new byte[0];
            int h = ext ? 4 : 2; byte[] l = readAt(0, h, false); int n = 0; for (byte x : l) n = n << 8 | u(x);
            if (n < 0 || n > fileMax) throw new TagException("Die Längenangabe auf dem Chip ist ungültig.");
            return n == 0 ? new byte[0] : readAt(h, n, true);
        }
        private void wb(int off, byte[] d) throws IOException {
            storing = off;
            try { wb0(off, d); } catch (ApduException e) { if (e.sw == 0x6985 || e.sw == 0x6986) throw new Locked(stored); throw e; } catch (Auth e) { throw new Locked(stored); }
            stored = true; storing = -1;
        }
        private void wb0(int off, byte[] d) throws IOException {
            if (off <= 0x7FFF) { apdu(cat(b(0, 0xD6, off >> 8, off, d.length), d), "Schreiben"); return; }
            byte[] tl = d.length < 128 ? b(0x53, d.length) : b(0x53, 0x81, d.length);
            apdu(cat(cat(b(0, 0xD7, 0, 0, 5 + tl.length + d.length, 0x54, 3, off >> 16, off >> 8, off), tl), d), "Schreiben");
        }
        @Override public void write(byte[] ndef) throws IOException {
            if (!formatted) throw new TagException("Der Chip ist nicht für NDEF eingerichtet.");
            need(ndef.length);
            int h = ext ? 4 : 2, n = ndef.length, step = Math.max(1, Math.min(Math.min(mlc, 240), link.max() - 13));
            wb(0, new byte[h]);
            for (int p = 0; p < n; ) {
                int c = Math.min(step, n - p); if (h + p < 0x8000) c = Math.min(c, 0x8000 - h - p);
                wb(h + p, Arrays.copyOfRange(ndef, p, p + c)); p += c; progress.at(p, n);
            }
            wb(0, ext ? b(n >> 24, n >> 16, n >> 8, n) : b(n >> 8, n));
        }
    }
}
