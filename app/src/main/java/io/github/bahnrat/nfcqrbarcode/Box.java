package io.github.bahnrat.nfcqrbarcode;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Die Ablage: eine einzige Datei im geschützten Bereich der App, immer mit einem Schlüssel aus dem Schlüsselspeicher von Android
 * verschlüsselt. Das wahlweise Kennwort kommt schon vorher dazu, davon weiß diese Klasse nichts.
 */
final class Box {
    private static final String STORE = "AndroidKeyStore", ALIAS = "ablage", ALG = "AES/GCM/NoPadding";
    /** Rückgabe von load, wenn eine Ablage da ist, sich aber nicht öffnen lässt. Sie wird dann nicht angerührt. */
    static final String BROKEN = "!";
    private final File f, tmp;
    Box(Context c) { f = new File(c.getFilesDir(), "ablage.bin"); tmp = new File(c.getFilesDir(), "ablage.neu"); }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore s = KeyStore.getInstance(STORE); s.load(null); SecretKey k = (SecretKey) s.getKey(ALIAS, null); if (k != null || !create) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }
    synchronized String load() {
        if (!f.exists()) return "";
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); InputStream in = new FileInputStream(f);
            try { byte[] b = new byte[16384]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n); } finally { in.close(); }
            byte[] d = o.toByteArray(); int n = d[0]; Cipher c = Cipher.getInstance(ALG); c.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, d, 1, n));
            return new String(c.doFinal(d, 1 + n, d.length - 1 - n), "UTF-8");
        } catch (Exception e) { return BROKEN; }
    }
    /** Erst vollständig daneben schreiben, dann austauschen: Bricht etwas ab, bleibt die alte Ablage stehen. */
    synchronized boolean save(String s) {
        if (s.isEmpty()) { tmp.delete(); return !f.exists() || f.delete(); }
        try {
            Cipher c = Cipher.getInstance(ALG); c.init(Cipher.ENCRYPT_MODE, key(true)); byte[] d = c.doFinal(s.getBytes("UTF-8")), iv = c.getIV();
            FileOutputStream o = new FileOutputStream(tmp); try { o.write(iv.length); o.write(iv); o.write(d); o.getFD().sync(); } finally { o.close(); }
            if (tmp.renameTo(f)) return true;
        } catch (Exception e) { /* unten aufräumen */ }
        tmp.delete(); return false;
    }
}
