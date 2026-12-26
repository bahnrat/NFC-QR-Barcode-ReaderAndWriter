import io.github.bahnrat.nfcqrbarcode.*; import java.io.*; import java.util.*;
/** Nachgebildete eTicket-Karte (VDV-KA) mit zwei Fahrkarten, Logbuch und einem Block über 256 Byte. */
public class SimKa {
  static byte[] b(int... v){byte[] r=new byte[v.length];for(int i=0;i<v.length;i++)r[i]=(byte)v[i];return r;}
  static byte[] c(byte[]... a){ByteArrayOutputStream o=new ByteArrayOutputStream();for(byte[] x:a)o.write(x,0,x.length);return o.toByteArray();}
  static byte[] t(int tag,byte[]... a){byte[] v=c(a);int n=v.length;return c(n<128?b(tag,n):n<256?b(tag,0x81,n):b(tag,0x82,n>>8,n),v);}
  static byte[] i(long v,int n){byte[] r=new byte[n];for(int k=n-1;k>=0;k--){r[k]=(byte)v;v>>=8;}return r;}
  static byte[] d(int y,int m,int g,int h,int mi){return i(((long)(y-1990)<<25)|(m<<21)|(g<<16)|(h<<11)|(mi<<5),4);}
  public static void main(String[] a) throws Exception {
    byte[] s1=t(0x83,i(4711123,4),i(6262,2),i(9999,2),i(5000,2),i(5900,2),d(2023,5,1,0,0),d(2024,5,1,3,0)), s2=t(0x83,i(99,4),i(70,2),i(1234,2),i(70,2),i(5900,2),d(2026,1,1,0,0),d(2099,1,1,3,0));
    byte[] tx=t(0x89,i(5,2),i(77,4),i(1234,3),i(6262,2),i(2,1),i(815,2),i(6262,2),d(2024,4,12,14,37),i(1,1),i(8000128,3),i(6262,2),i(9,1));
    final byte[] dir=t(0xE0,t(0xE2,t(0xC0,b(1)),t(0x81,i(123456789,4),i(6262,2),b(0x11),d(2023,4,20,0,0),d(2028,4,20,0,0))),t(0xE4,t(0xC0,b(3)),t(0x82,i(5,2))),t(0xE9,t(0xC0,b(5)),s1,t(0x84,b(7,1))),t(0xE9,t(0xC0,b(6)),s2,t(0x84,b(3,4))));
    final Map<Integer,byte[]> f=new HashMap<>();
    f.put(0xE101,t(0xE1,t(0x80,b(1,1)))); f.put(0xE303,t(0xE3,tx));
    f.put(0xE805,t(0xE8,t(0xEA,t(0x85,t(0xDB,b(0),b(0x19,0x70,0x05,0x17),"Jörg#Muster".getBytes("UTF-8")),t(0xDC,b(0x0F),i(5000,2),i(1,2)))),t(0x8A,new byte[300]),tx));
    f.put(0xE806,t(0xE8,t(0xEA,t(0x85,b(1,2,3,4)))));
    TagIo.Link l=new TagIo.Link(){ int off=0; public void reset(){} public int max(){return 253;}
      byte[] ok(byte[] x){return c(x,b(0x90,0));}
      public byte[] xfer(byte[] q){ int ins=q[1]&255; if(ins==0xA4) return q[4]==0x0C?ok(dir):b(0x6A,0x82); if(ins!=0xCA||(q[5]&255)<0xE0) return b(0x6D,0);
        byte[] x=f.get((q[5]&255)<<8|q[6]); if(x==null) return b(0x6A,0x88); if(q[0]==0){byte[] r=Arrays.copyOfRange(x,Math.min(off,x.length),x.length);off=0;return ok(r);} byte[] r=Arrays.copyOfRange(x,off,Math.min(x.length,off+256)); off+=r.length; return ok(r); } };
    TagIo.Type4 t4=new TagIo.Type4(l); t4.open(); if(t4.formatted) throw new Exception("als NDEF erkannt");
    KaCard k=KaCard.read(l,new TagIo.Progress(){public void at(int d,int t){}}); Base64.Encoder e=Base64.getEncoder(); StringBuilder s=new StringBuilder("{\"dir\":\""+e.encodeToString(k.dir)+"\",\"app\":\""+e.encodeToString(k.app)+"\",\"log\":\""+e.encodeToString(k.log)+"\",\"tickets\":["); for(int n=0;n<k.tickets.size();n++) s.append(n>0?",":"").append("\"").append(e.encodeToString(k.tickets.get(n))).append("\""); System.out.println(s+"]}");
    if(KaCard.read(new TagIo.Link(){public byte[] xfer(byte[] c){return b(0x6A,0x82);}public void reset(){}public int max(){return 253;}},null)!=null) throw new Exception("fremde Karte");
  }}
