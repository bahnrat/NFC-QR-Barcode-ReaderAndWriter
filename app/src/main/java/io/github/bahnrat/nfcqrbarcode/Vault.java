package io.github.bahnrat.nfcqrbarcode;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Merkt sich auf Wunsch ein Kennwort. Es liegt nur verschlüsselt in den Einstellungen der App; der Schlüssel dazu entsteht im
 * Schlüsselspeicher von Android und lässt sich nicht auslesen. Ab Werk ist nichts eingeschaltet.
 */
final class Vault {
    private static final String STORE = "AndroidKeyStore", ALIAS = "kennwort", ALG = "AES/GCM/NoPadding";
    private final SharedPreferences p;
    Vault(Context c) { p = c.getSharedPreferences("kennwort", Context.MODE_PRIVATE); }

    /** 0 aus, 1 merken, 2 merken und selbst einsetzen */
    int mode() { return p.getInt("art", 0); }
    void mode(int m) { p.edit().putInt("art", m).apply(); if (m == 0) clear(); }

    private static KeyStore store() throws Exception { KeyStore k = KeyStore.getInstance(STORE); k.load(null); return k; }
    private static SecretKey key(boolean create) throws Exception {
        SecretKey k = (SecretKey) store().getKey(ALIAS, null); if (k != null || !create) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }
    boolean save(String pw) {
        if (mode() == 0 || pw.isEmpty()) return false;
        try {
            Cipher c = Cipher.getInstance(ALG); c.init(Cipher.ENCRYPT_MODE, key(true)); byte[] d = c.doFinal(pw.getBytes("UTF-8"));
            p.edit().putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP)).putString("daten", Base64.encodeToString(d, Base64.NO_WRAP)).apply(); return true;
        } catch (Exception e) { clear(); return false; }
    }
    /** Leer, wenn nichts gemerkt ist oder der Schlüssel nicht mehr gilt. */
    String load() {
        String iv = p.getString("iv", ""), d = p.getString("daten", ""); if (mode() == 0 || iv.isEmpty() || d.isEmpty()) return "";
        try {
            Cipher c = Cipher.getInstance(ALG); c.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(c.doFinal(Base64.decode(d, Base64.NO_WRAP)), "UTF-8");
        } catch (Exception e) { clear(); return ""; }
    }
    private void clear() {
        p.edit().remove("iv").remove("daten").apply();
        try { store().deleteEntry(ALIAS); } catch (Exception e) { /* ohne Daten ist der Schlüssel wertlos */ }
    }
}
