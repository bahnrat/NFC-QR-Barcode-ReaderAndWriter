package io.github.bahnrat.nfcqrbarcode;

import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import java.io.FileOutputStream;
import java.io.IOException;

/** Reicht ein in der App gezeichnetes PDF unverändert an den Druckdialog weiter. Es liegt nur im Arbeitsspeicher. */
final class Blatt extends PrintDocumentAdapter {
    private final String name; private final byte[] pdf; private final int pages;
    Blatt(String name, byte[] pdf, int pages) { this.name = name; this.pdf = pdf; this.pages = pages; }
    @Override public void onLayout(PrintAttributes old, PrintAttributes now, CancellationSignal c, LayoutResultCallback cb, Bundle x) {
        if (c.isCanceled()) { cb.onLayoutCancelled(); return; }
        cb.onLayoutFinished(new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(pages).build(), old == null);
    }
    @Override public void onWrite(PageRange[] r, ParcelFileDescriptor to, CancellationSignal c, WriteResultCallback cb) {
        try {
            FileOutputStream o = new FileOutputStream(to.getFileDescriptor()); o.write(pdf); o.flush();
            if (c.isCanceled()) cb.onWriteCancelled(); else cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
        } catch (IOException e) { cb.onWriteFailed(null); }
    }
}
