package io.github.bahnrat.nfcqrbarcode;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * eTicket-Chipkarten nach VDV-Kernapplikation: liest nur, was die Karte ohne Schlüssel herausgibt, und schreibt nie.
 * Befehle und Feldaufbau nach parse-vdv-chipcard von Christian Zietz (MIT). Die Deutung der Daten steht in assets/tickets.js.
 */
public class KaCard {
    private static final byte[] SELECT = TagIo.b(0, 0xA4, 4, 0x0C, 0x0C, 0xD2, 0x76, 0, 1, 0x35, 0x4B, 0x41, 0x4E, 0x4D, 0x30, 0x31, 0, 0);
    public byte[] dir, app = new byte[0], log = new byte[0];
    public final List<byte[]> tickets = new ArrayList<byte[]>();
    private final TagIo.Link link;
    private KaCard(TagIo.Link l) { link = l; }

    /** null, wenn die Karte keine eTicket-Karte ist. */
    public static KaCard read(TagIo.Link l, TagIo.Progress p) throws IOException {
        KaCard k = new KaCard(l);
        byte[] r = l.xfer(SELECT);
        if (sw(r) >> 8 == 0x61) r = l.xfer(TagIo.b(0, 0xC0, 0, 0, r[r.length - 1]));
        if (sw(r) != 0x9000 || r.length < 4) return null;
        k.dir = body(r);
        List<Integer> todo = k.pointers(0xE9), a = k.pointers(0xE2), g = k.pointers(0xE4);
        int total = Math.min(16, todo.size()) + 2, n = 0;
        for (int i = 0; i < todo.size() && i < 16; i++) { k.tickets.add(k.get(0xE8, todo.get(i))); p.at(++n, total); }
        if (!a.isEmpty()) k.app = k.get(0xE1, a.get(0)); p.at(++n, total);
        if (!g.isEmpty()) k.log = k.get(0xE3, g.get(0)); p.at(total, total);
        return k;
    }
    private static int sw(byte[] r) { return r.length < 2 ? 0 : TagIo.u(r[r.length - 2]) << 8 | TagIo.u(r[r.length - 1]); }
    private static byte[] body(byte[] r) { return Arrays.copyOf(r, r.length - 2); }

    /** Verkettetes GET DATA; -1 oder abgelehnte Einträge ergeben ein leeres Feld. */
    private byte[] get(int tag, int ptr) throws IOException {
        byte[] out = new byte[0]; if (ptr < 0) return out;
        for (int i = 0; i < 40; i++) {
            byte[] r = link.xfer(TagIo.b(0x10, 0xCA, 1, 0xF0, 2, tag, ptr, 0));
            if (sw(r) != 0x9000) return out;
            out = TagIo.cat(out, body(r)); if (r.length - 2 < 256) break;
        }
        byte[] r = link.xfer(TagIo.b(0, 0xCA, 1, 0xF0, 2, tag, ptr, 0));
        if (sw(r) == 0x9000 && r.length > 2 && out.length > 0 && out.length % 256 == 0) out = TagIo.cat(out, body(r));
        return out;
    }
    /** Zeiger (C0) aller Verzeichniseinträge mit diesem Tag, in Reihenfolge der Karte. */
    private List<Integer> pointers(int want) { List<Integer> o = new ArrayList<Integer>(); walk(dir, 0, dir.length, want, -1, o); return o; }
    private static void walk(byte[] d, int p, int end, int want, int in, List<Integer> out) {
        while (p + 2 <= end) {
            int t = TagIo.u(d[p++]); if (t == 0) continue;
            int l = TagIo.u(d[p++]); if (l > 0x80) { int c = l & 0x7F; l = 0; while (c-- > 0 && p < end) l = l << 8 | TagIo.u(d[p++]); }
            int e = l < 0 ? end : Math.min(end, p + l);
            if (t == 0xC0 && in >= 0) { if (e > p) out.set(in, TagIo.u(d[p])); }
            else if ((t & 0x20) != 0 && t != 0xED) { int slot = -1; if (t == want) { out.add(-1); slot = out.size() - 1; } walk(d, p, e, want, slot, out); }
            p = e;
        }
    }
}
