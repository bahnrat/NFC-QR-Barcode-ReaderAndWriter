import io.github.bahnrat.nfcqrbarcode.TagIo;
import java.io.*; import java.util.*;
/** Nachgebildete Chips: schreiben, lesen, vergleichen. */
public class Sim {
  static int u(byte b){return b&255;}
  static abstract class L implements TagIo.Link { int n=0,failEvery=0; boolean dead=false; Random r=new Random(7);
    public void reset(){dead=false;} public int max(){return 253;}
    abstract byte[] go(byte[] c) throws IOException;
    public byte[] xfer(byte[] c) throws IOException { n++; if(c.length>max()) throw new RuntimeException("zu lang "+c.length); if(dead) throw new IOException("dead"); if(failEvery>0&&n%failEvery==0) throw new IOException("Funkstörung"); return go(c);} }
  static class T2 extends L { byte[][] m; int sec=0; boolean wait=false; byte[] ver; int ro=-1;
    T2(int pages,int cc,byte[] ver){m=new byte[pages][4]; m[3]=new byte[]{(byte)0xE1,0x10,(byte)cc,0}; m[4]=new byte[]{3,0,(byte)0xFE,0}; this.ver=ver;}
    public void reset(){super.reset();sec=0;wait=false;}
    byte[] go(byte[] c) throws IOException { if(wait){wait=false; sec=c[0]; throw new IOException("schweigt");}
      switch(u(c[0])){ case 0x60: if(ver==null){dead=true;throw new IOException();} return ver;
        case 0x30: {byte[] r=new byte[16]; for(int i=0;i<16;i++){int p=sec*256+u(c[1])+i/4; if(i==0&&p>=m.length){dead=true;return new byte[]{0};} r[i]= p<m.length? m[p][i%4]:0;} return r;}
        case 0xC2: wait=true; return new byte[]{0x0A};
        case 0xA2: {int p=sec*256+u(c[1]); if(p>=m.length||p==ro){dead=true;return new byte[]{0};} if(p>=0xE2&&p<0x100&&m.length>256) throw new RuntimeException("Konfigurationsseite überschrieben! "+p); m[p]=Arrays.copyOfRange(c,2,6); return new byte[]{0x0A};} }
      throw new IOException(); } }
  static class T5 extends L { byte[][] m; boolean multi,ext,opt; int bs;
    T5(int blocks,int bs,boolean multi,boolean ext,boolean opt,byte[] cc){m=new byte[blocks][bs];this.bs=bs;this.multi=multi;this.ext=ext;this.opt=opt; for(int i=0;i<cc.length;i++)m[i/bs][i%bs]=cc[i]; if(cc.length>0){int q=cc.length; m[q/bs][q%bs]=3; m[(q+2)/bs][(q+2)%bs]=(byte)0xFE;}}
    byte[] err(int e){return new byte[]{1,(byte)e};}
    byte[] go(byte[] c) throws IOException { int f=u(c[0]),k=u(c[1]); boolean old=(f&8)!=0;
      if(k==0x2B){ if(m.length>256) return err(1); byte[] r=new byte[15]; r[1]=0x0F; r[12]=(byte)(m.length-1); r[13]=(byte)(bs-1); return r;}
      if(k==0x3B){ if(!ext) return err(1); byte[] r=new byte[14]; r[1]=4; r[10]=(byte)(m.length-1); r[11]=(byte)((m.length-1)>>8); r[12]=(byte)(bs-1); return r;}
      int n; int a; if(k==0x30||k==0x31||k==0x33){ if(!ext) return err(1); n=u(c[2])|u(c[3])<<8; a=4;} else if(old){ if(ext) return err(3); n=u(c[2])|u(c[3])<<8; a=4;} else {n=u(c[2]);a=3;}
      if(n>=m.length) return err(0x10);
      if(k==0x20||k==0x30){byte[] r=new byte[1+bs];System.arraycopy(m[n],0,r,1,bs);return r;}
      if(k==0x23||k==0x33){ if(!multi) return err(1); int q=u(c[a])+1; if(n+q>m.length) return err(0x10); byte[] r=new byte[1+q*bs]; for(int i=0;i<q;i++)System.arraycopy(m[n+i],0,r,1+i*bs,bs); return r;}
      if(k==0x21||k==0x31){ if(opt!=((f&0x40)!=0)) return err(3); m[n]=Arrays.copyOfRange(c,a,a+bs); if(m[n].length!=bs||c.length!=a+bs) throw new RuntimeException("Blocklänge"); return new byte[]{0};}
      return err(1);} }
  static class T4 extends L { byte[] cc,f; int cur=0,mle,mlc; 
    T4(int size,int mle,int mlc,boolean ext){f=new byte[size];this.mle=mle;this.mlc=mlc; ByteArrayOutputStream o=new ByteArrayOutputStream(); int[] h={0,ext?17:15,ext?0x30:0x20,mle>>8,mle,mlc>>8,mlc}; for(int x:h)o.write(x); int[] t= ext?new int[]{6,8,0xE1,4,size>>24,size>>16,size>>8,size,0,0}:new int[]{4,6,0xE1,4,size>>8,size,0,0}; for(int x:t)o.write(x); cc=o.toByteArray();}
    byte[] sw(int s){return new byte[]{(byte)(s>>8),(byte)s};} byte[] ok(byte[] d,int a,int n){byte[] r=new byte[n+2];System.arraycopy(d,a,r,0,n);r[n]=(byte)0x90;return r;}
    byte[] go(byte[] c){ int ins=u(c[1]); byte[] x=cur==0xE103?cc:f;
      if(ins==0xA4){ if(c[2]==4) return sw(0x9000); cur=u(c[5])<<8|u(c[6]); return sw(cur==0xE103||cur==0xE104?0x9000:0x6A82);}
      if(ins==0xB0){int o=u(c[2])<<8|u(c[3]),n=u(c[4]); if(o>0x7FFF||n>mle) return sw(0x6700); n=Math.min(n,x.length-o); return ok(x,o,n);}
      if(ins==0xB1){int o=u(c[7])<<16|u(c[8])<<8|u(c[9]),n=u(c[10])-3; n=Math.min(n,x.length-o); byte[] r=new byte[n+(n>127?3:2)]; int p=0; r[p++]=0x53; if(n>127)r[p++]=(byte)0x81; r[p++]=(byte)n; System.arraycopy(x,o,r,p,n); return ok(r,0,r.length);}
      if(ins==0xD6){int o=u(c[2])<<8|u(c[3]),n=u(c[4]); if(o>0x7FFF||n>mlc||c.length!=5+n) return sw(0x6700); System.arraycopy(c,5,f,o,n); return sw(0x9000);}
      if(ins==0xD7){int o=u(c[7])<<16|u(c[8])<<8|u(c[9]); int p=11,n=u(c[p++]); if(n==0x81)n=u(c[p++]); if(c.length!=p+n||c.length-5!=u(c[4])) return sw(0x6700); System.arraycopy(c,p,f,o,n); return sw(0x9000);}
      return sw(0x6D00);} }
  static int bad=0;
  static void t(String name,TagIo t,L l,int size) throws Exception { try{ t.open(); int cap=t.capacity; if(size<0) size=cap; byte[] d=new byte[size]; new Random(size).nextBytes(d); boolean emp=t.read().length==0; t.write(d); 
      TagIo z=t.getClass().getConstructor(TagIo.Link.class).newInstance(l); l.reset(); l.n=0; z.open(); byte[] r=z.read(); boolean ok=emp&&Arrays.equals(r,d)&&z.capacity==cap; 
      String over="?"; try{z.write(new byte[cap+1]);over="ÜBERLAUF";bad++;}catch(TagIo.TagException e){over="ok";} z.write(new byte[]{1,2,3}); ok&=Arrays.equals(z.read(),new byte[]{1,2,3});
      System.out.println((ok?"ok     ":"FEHLER ")+name+": "+size+" Byte, Kapazität "+cap+", "+t.detail+", Grenze "+over); if(!ok)bad++; }catch(Exception e){bad++;System.out.println("FEHLER "+name+": "+e);e.printStackTrace(System.out);} }
  static byte[] v(int st,int sz){return new byte[]{0,4,4,(byte)st,1,0,(byte)sz,3};}
  static byte[] cc4(int m,int f){return new byte[]{(byte)0xE1,0x40,(byte)m,(byte)f};}
  static byte[] cc8(int m){return new byte[]{(byte)0xE2,0x40,0,1,0,0,(byte)(m>>8),(byte)m};}
  public static void main(String[] a) throws Exception { L l;
    l=new T2(45,0x12,v(2,0x0F)); t("NTAG213",new TagIo.Type2(l),l,-1);
    l=new T2(231,0x6D,v(2,0x13)); t("NTAG216 randvoll",new TagIo.Type2(l),l,-1);
    l=new T2(231,0x6D,v(2,0x13)); l.failEvery=17; t("NTAG216 mit Funkstörungen",new TagIo.Type2(l),l,800);
    l=new T2(45,0x12,null); ((T2)l).m[4]=new byte[]{1,3,(byte)0xA0,0x0C}; ((T2)l).m[5]=new byte[]{0x34,3,0,(byte)0xFE}; t("NTAG213 mit Lock-TLV",new TagIo.Type2(l),l,-1);
    l=new T2(512,0xEA,v(5,0x15)); t("NTAG I2C 2k",new TagIo.Type2(l),l,-1);
    l=new T5(28,4,true,false,false,cc4(13,0)); t("ICODE SLIX",new TagIo.Type5(l),l,-1);
    l=new T5(80,4,false,false,false,cc4(39,0)); t("Typ 5 ohne Mehrblock",new TagIo.Type5(l),l,-1);
    l=new T5(64,4,true,false,true,cc4(31,0)); t("Typ 5 mit Optionsbit",new TagIo.Type5(l),l,200);
    l=new T5(2048,4,true,true,false,cc8(1023)); t("ST25DV64K",new TagIo.Type5(l),l,-1);
    l=new T5(2048,4,true,true,false,cc8(1023)); l.failEvery=23; t("ST25DV64K mit Störungen",new TagIo.Type5(l),l,6000);
    l=new T5(2048,4,true,true,false,new byte[0]); t("ST25DV64K fabrikneu",new TagIo.Type5(l),l,8000);
    l=new T5(2048,4,true,false,false,cc8(1023)); t("M24LR64 (alt)",new TagIo.Type5(l),l,8000);
    l=new T5(80,4,true,false,false,new byte[0]); t("ICODE fabrikneu",new TagIo.Type5(l),l,-1);
    l=new T5(256,8,true,false,false,cc4(255,0)); t("Typ 5 mit 8-Byte-Blöcken",new TagIo.Type5(l),l,1900);
    l=new T5(1024,8,true,true,false,new byte[0]); t("Typ 5 fabrikneu, 8-Byte",new TagIo.Type5(l),l,-1);
    l=new T4(256,255,255,false); t("NTAG 424",new TagIo.Type4(l),l,-1);
    l=new T4(8192,59,52,false); t("DESFire 8K",new TagIo.Type4(l),l,-1);
    l=new T4(65534,255,255,false); t("Typ 4, 64K",new TagIo.Type4(l),l,-1);
    l=new T4(120000,255,255,true); t("Typ 4 Version 3, 120K",new TagIo.Type4(l),l,-1);
    System.out.println(bad==0?"ALLE OK":"FEHLER: "+bad); System.exit(bad==0?0:1);
  }}
