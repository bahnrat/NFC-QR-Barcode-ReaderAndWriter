package io.github.bahnrat.nfcqrbarcode; import android.app.Activity; import android.nfc.*; import java.util.*; import org.json.JSONObject;
/** Prüft den Ablauf in Nfc.java: aufliegende Karten dürfen nur einmal gelesen und nie ungefragt eingerichtet werden. */
public class NfcSim { static List<JSONObject> ev=Collections.synchronizedList(new ArrayList<>()); static int bad=0; static Activity a=new Activity(); static Nfc n;
 static Tag tag(int id,boolean ndef,boolean fmt,String... t){Tag x=new Tag();x.id=new byte[]{(byte)id,1,2,3};x.isNdef=ndef;x.formatable=fmt;if(ndef)x.ndef=new byte[]{(byte)0xD0,0,0};x.techs=new String[t.length];for(int i=0;i<t.length;i++)x.techs[i]="android.nfc.tech."+t[i];return x;}
 static void ui(Runnable r) throws Exception{a.runOnUiThread(r);Thread.sleep(30);} static int count(String e){int c=0;synchronized(ev){for(JSONObject o:ev)if(e.equals(o.opt("ev")))c++;}return c;}
 static JSONObject last(){synchronized(ev){for(int i=ev.size()-1;i>=0;i--)if("tag".equals(ev.get(i).opt("ev")))return ev.get(i);}return new JSONObject();}
 static void chk(String s,boolean ok){System.out.println((ok?"ok     ":"FEHLER ")+s+"  [Ergebnisse "+count("tag")+", Erkennungen "+NfcAdapter.discoveries+", Neustarts "+NfcAdapter.restarts+"]");if(!ok)bad++;}
 static void mode(String m) throws Exception{ev.clear();NfcAdapter.discoveries=0;NfcAdapter.restarts=0;ui(()->n.set(m,m.equals("write")||m.equals("format")?new byte[]{(byte)0xD1,1,1,0x54,0}:null));}
 public static void main(String[] x) throws Exception { n=new Nfc(a,ev::add); ui(()->n.resume(true)); NfcAdapter A=NfcAdapter.it;
  Tag badge=tag(0x11,false,true,"NfcA","MifareClassic","NdefFormatable"), ndef=tag(0x22,true,false,"NfcA","MifareClassic","Ndef"), bank=tag(8,false,false,"IsoDep","NfcA");
  mode("read"); A.place(badge); Thread.sleep(5000); chk("Firmenausweis 5 s aufgelegt",count("tag")==1&&NfcAdapter.discoveries<=2); A.lift(); Thread.sleep(800); chk("nach dem Abheben zurückgeschaltet",(NfcAdapter.flags&128)!=0);
  Thread.sleep(1200); A.place(badge); Thread.sleep(1500); chk("erneut angelegt, wieder gelesen",count("tag")==2); A.lift(); Thread.sleep(2000);
  mode("read"); A.place(ndef); Thread.sleep(2500); chk("Classic mit NDEF",count("tag")==1&&last().opt("ndef")!=null&&last().opt("err")==null); A.lift(); Thread.sleep(2000);
  mode("read"); A.place(bank); Thread.sleep(2500); chk("Bankkarte",count("tag")==1); A.lift(); Thread.sleep(2000);
  mode("write"); A.place(badge); Thread.sleep(2500); chk("Firmenausweis wird nicht beschrieben",badge.formats==0&&count("tag")==1&&Boolean.TRUE.equals(last().opt("needFormat"))); A.lift(); Thread.sleep(2000);
  mode("write"); A.place(ndef); Thread.sleep(1500); chk("Classic mit NDEF beschrieben",count("tag")==1&&last().opt("written")!=null); A.lift(); Thread.sleep(2000);
  Tag leer=tag(0x33,false,true,"NfcA","MifareClassic","NdefFormatable"); mode("format"); A.place(leer); Thread.sleep(1500); chk("leerer Chip nach Zustimmung eingerichtet",leer.formats==1&&last().opt("written")!=null); A.lift();
  System.out.println(bad==0?"ALLE OK":"FEHLER "+bad); System.exit(bad); } }