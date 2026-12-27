package android.nfc.tech; import android.nfc.*; import java.io.*; import java.util.*;
/** Mit mem und ohne MifareClassic: ein NTAG. Eine Ablehnung legt den Chip schlafen, Android meldet das nur als verlorene Verbindung. */
public class NfcA extends Base { NfcA(Tag t){super(t);} public static NfcA get(Tag t){return has(t,"NfcA")?new NfcA(t):null;} public short getSak(){return (short)(has(t,"MifareClassic")?8:0);} public byte[] getAtqa(){return new byte[]{(byte)(t.mem!=null&&!has(t,"MifareClassic")?0x44:4),0};}
 public void connect() throws IOException { if(t.halt) throw new IOException(); super.connect(); }
 private IOException gone(){t.halt=true;t.dropped=true;return new TagLostException();}
 public byte[] transceive(byte[] b) throws IOException { if(t.mem==null) return super.transceive(b); if(NfcAdapter.field!=t||t.halt) throw new TagLostException(); int p=b.length>1?b[1]&255:0;
  if(b[0]==0x60) return new byte[]{0,4,4,2,1,0,(byte)(t.lock.equals("fremd")?0x55:0x13),3};
  if(b[0]==0x30){ if(t.noRead>0&&p>8) throw gone(); byte[] r=new byte[16]; for(int i=0;i<16;i++) if(p*4+i<t.mem.length) r[i]=t.mem[p*4+i]; return r; }
  if((b[0]&255)==0xA2){ if(t.lock.equals("kennwort")||t.lock.equals("fremd")||t.lock.equals("bits")||t.lock.equals("teil")&&p>=16) throw gone(); if(t.drops>0){t.drops--;throw gone();} t.writes++; System.arraycopy(b,2,t.mem,p*4,4); return new byte[]{0x0A}; }
  throw new IOException("?"); } }