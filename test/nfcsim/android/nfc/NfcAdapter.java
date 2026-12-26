package android.nfc; import android.app.Activity; import android.os.Bundle;
/** Nachbildung: Einschalten des Lesers erkennt einen aufliegenden Chip neu, genau wie echte Geräte. */
public class NfcAdapter { public interface ReaderCallback { void onTagDiscovered(Tag t); }
 public static final int FLAG_READER_NFC_A=1,FLAG_READER_NFC_B=2,FLAG_READER_NFC_F=4,FLAG_READER_NFC_V=8,FLAG_READER_SKIP_NDEF_CHECK=128; public static final String EXTRA_READER_PRESENCE_CHECK_DELAY="x";
 public static NfcAdapter it=new NfcAdapter(); public static volatile Tag field; ReaderCallback cb; public static int flags; int gen=0; public static int discoveries=0,chooser=0;
 public static NfcAdapter getDefaultAdapter(Object o){return it;} public boolean isEnabled(){return true;}
 /* Neu gesucht wird nur, wenn der Leser aus war oder sich die Technikliste ändert. Ist er bei aufliegender Karte aus, zeigt Android die App-Auswahl. */
 public synchronized void enableReaderMode(Activity a,ReaderCallback c,int f,Bundle b){boolean neu=cb==null||(flags&15)!=(f&15);cb=c;flags=f;if(neu)poll();} public synchronized void disableReaderMode(Activity a){if(cb!=null&&field!=null&&field.drops==0&&!field.dropped)chooser++;cb=null;gen++;}
 synchronized void poll(){ final int g=++gen; final Tag t=field; if(t==null||cb==null)return; final ReaderCallback c=cb; Thread x=new Thread(()->{try{Thread.sleep(60);}catch(Exception e){} if(g==gen&&field==t){discoveries++;t.halt=false;c.onTagDiscovered(t); /* Anwesenheitsprüfung */ try{Thread.sleep(1700);}catch(Exception e){} if(g==gen&&field==t&&t.halt)poll();}});x.setDaemon(true);x.start(); }
 public void place(Tag t){if(cb==null)chooser++;field=t;poll();} public void lift(){field=null;} }