package io.github.bahnrat.nfcqrbarcode;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

/**
 * Liest NDEF von MIFARE Classic mit den öffentlich dokumentierten NDEF-Schlüsseln. Schreibt nie und probiert keine anderen Schlüssel:
 * Firmen- und Zutrittskarten bleiben damit unangetastet. Ohne Android-Klassen, damit am PC prüfbar.
 */
final class Classic {
    interface Card {
        /** Sektor mit Schlüssel A öffnen; false, wenn der Schlüssel nicht passt. */
        boolean auth(int sector, byte[] key) throws IOException;
        byte[] block(int n) throws IOException;
        int sectors();
    }
    static final byte[] MAD = TagIo.b(0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5), NDEF = TagIo.b(0xD3, 0xF7, 0xD3, 0xF7, 0xD3, 0xF7);
    private static final int AID = 0x03E1; // "NDEF" im Verzeichnis der Karte
    byte[] ndef = new byte[0]; int capacity = 0;
    /** Die Karte lässt sich mit den NDEF-Schlüsseln nicht öffnen. Danach schweigt sie, bis der Leser sie neu findet. */
    static final class Refused extends IOException { Refused() { super("kein NDEF lesbar"); } }
    private static boolean open(Card c, int s, byte[] k) throws Refused { try { if (c.auth(s, k)) return true; } catch (IOException e) { /* abgelehnte Karten antworten oft gar nicht mehr */ } throw new Refused(); }
    private static byte[] dir(Card c, int from, int to) throws Refused { ByteArrayOutputStream o = new ByteArrayOutputStream(); try { for (int i = from; i <= to; i++) o.write(c.block(i), 0, 16); } catch (IOException e) { throw new Refused(); } return o.toByteArray(); }

    static int first(int sector) { return sector < 32 ? sector * 4 : 128 + (sector - 32) * 16; }
    static int count(int sector) { return sector < 32 ? 4 : 16; }

    /** null, wenn das Verzeichnis der Karte kein NDEF nennt; Refused, wenn sie sich nicht öffnen lässt. */
    static Classic read(Card c, TagIo.Progress p) throws IOException {
        open(c, 0, MAD);
        boolean[] use = new boolean[c.sectors()]; int n = 0;
        n += mark(use, dir(c, 1, 2), 1);
        // Zweites Verzeichnis nur öffnen, wenn das erste NDEF kennt
        if (n > 0 && c.sectors() > 16) { open(c, 16, MAD); n += mark(use, dir(c, 64, 66), 17); }
        if (n == 0) return null;
        ByteArrayOutputStream o = new ByteArrayOutputStream(); Classic r = new Classic(); int bytes = 0, need = -1, done = 0;
        for (int s = 1; s < use.length; s++) if (use[s]) bytes += (count(s) - 1) * 16;
        r.capacity = bytes - 4;
        for (int s = 1; s < use.length; s++) {
            if (!use[s]) continue;
            if (done == 0) open(c, s, NDEF); else if (!c.auth(s, NDEF)) throw new TagIo.TagException("Sektor " + s + " lässt sich nicht lesen.");
            for (int i = 0; i < count(s) - 1; i++) { o.write(c.block(first(s) + i), 0, 16); need = end(o.toByteArray()); if (need >= 0 && o.size() >= need) break; }
            done++; p.at(o.size(), need > 0 ? need : bytes);
            if (need >= 0 && o.size() >= need) break;
        }
        byte[] d = o.toByteArray(); int i = 0;
        while (i + 1 < d.length) {
            int t = TagIo.u(d[i++]); if (t == 0) continue; if (t == 0xFE) break;
            int l = TagIo.u(d[i++]); if (l == 0xFF) { if (i + 2 > d.length) break; l = TagIo.u(d[i]) << 8 | TagIo.u(d[i + 1]); i += 2; }
            if (i + l > d.length) throw new TagIo.TagException("Der Inhalt der Karte ist unvollständig.");
            if (t == 3) { r.ndef = java.util.Arrays.copyOfRange(d, i, i + l); break; }
            i += l;
        }
        return r;
    }
    private static int mark(boolean[] use, byte[] mad, int from) {
        int n = 0; for (int i = 2, s = from; i + 1 < mad.length && s < use.length; i += 2, s++) if ((TagIo.u(mad[i]) << 8 | TagIo.u(mad[i + 1])) == AID) { use[s] = true; n++; }
        return n;
    }
    /** Ende der NDEF-Nachricht in Byte, -1 solange unbekannt. */
    private static int end(byte[] d) {
        int i = 0; while (i + 1 < d.length) { int t = TagIo.u(d[i++]); if (t == 0) continue; if (t == 0xFE) return i; int l = TagIo.u(d[i++]); if (l == 0xFF) { if (i + 2 > d.length) return -1; l = TagIo.u(d[i]) << 8 | TagIo.u(d[i + 1]); i += 2; } i += l; if (t == 3) return i; }
        return -1;
    }
}
