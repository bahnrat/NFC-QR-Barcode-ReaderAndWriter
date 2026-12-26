package android.nfc; import android.app.Activity; import android.os.Bundle;
/** Nachbildung: Einschalten des Lesers erkennt einen aufliegenden Chip neu, genau wie echte Geräte. */
public class NfcAdapter { public interface ReaderCallback { void onTagDiscovered(Tag t); }
 public static final int FLAG_READER_NFC_A=1,FLAG_READER_NFC_B=2,FLAG_READER_NFC_F=4,FLAG_READER_NFC_V=8,FLAG_READER_SKIP_NDEF_CHECK=128; public static final String EXTRA_READER_PRESENCE_CHECK_DELAY="x";
 public static NfcAdapter it=new NfcAdapter(); public static volatile Tag field; ReaderCallback cb; public static int flags; int gen=0; public static int discoveries=0,restarts=0;
 public static NfcAdapter getDefaultAdapter(Object o){return it;} public boolean isEnabled(){return true;}
 public synchronized void enableReaderMode(Activity a,ReaderCallback c,int f,Bundle b){cb=c;flags=f;restarts++;poll();} public synchronized void disableReaderMode(Activity a){cb=null;gen++;}
 synchronized void poll(){ final int g=++gen; final Tag t=field; if(t==null||cb==null)return; final ReaderCallback c=cb; Thread x=new Thread(()->{try{Thread.sleep(60);}catch(Exception e){} if(g==gen&&field==t){discoveries++;c.onTagDiscovered(t);}});x.setDaemon(true);x.start(); }
 public void place(Tag t){field=t;poll();} public void lift(){field=null;} }