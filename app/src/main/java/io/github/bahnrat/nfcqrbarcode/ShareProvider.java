package io.github.bahnrat.nfcqrbarcode;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;

/** Gibt nur Dateien aus dem eigenen Teilen-Ordner heraus, und nur an Apps, die der Nutzer beim Teilen wählt. */
public class ShareProvider extends ContentProvider {
    static File dir(Context c) { File d = new File(c.getCacheDir(), "teilen"); d.mkdirs(); return d; }
    /** Geteilte Dateien nicht länger aufheben als nötig: beim nächsten Teilen und bei jedem Start der App */
    static void clear(Context c) { File[] old = dir(c).listFiles(); if (old != null) for (File f : old) f.delete(); }
    static Uri put(Context c, String name, byte[] data) throws IOException {
        clear(c);
        String n = name.replaceAll("[^A-Za-z0-9._-]", "_");
        FileOutputStream o = new FileOutputStream(new File(dir(c), n));
        try { o.write(data); } finally { o.close(); }
        return Uri.parse("content://" + c.getPackageName() + ".teilen/" + n);
    }
    private File file(Uri u) { return new File(dir(getContext()), new File(u.getLastPathSegment()).getName()); }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("nur lesen");
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        if (p == null) p = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(p); Object[] r = new Object[p.length]; File f = file(u);
        for (int i = 0; i < p.length; i++) r[i] = OpenableColumns.DISPLAY_NAME.equals(p[i]) ? f.getName() : OpenableColumns.SIZE.equals(p[i]) ? (Object) f.length() : null;
        c.addRow(r); return c;
    }
    @Override public String getType(Uri u) {
        String n = u.getLastPathSegment().toLowerCase();
        if (n.endsWith(".vcf")) return "text/x-vcard"; if (n.endsWith(".png")) return "image/png"; if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".pdf")) return "application/pdf"; if (n.endsWith(".eps")) return "application/postscript"; if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".ics")) return "text/calendar"; if (n.endsWith(".txt")) return "text/plain"; return "application/octet-stream";
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
