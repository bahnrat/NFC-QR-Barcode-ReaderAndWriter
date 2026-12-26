#include <emscripten.h>
#include <stdlib.h>
#include <string.h>
#include "zint/zint.h"
#define K EMSCRIPTEN_KEEPALIVE
extern int zint_qr_aim;
static struct zint_symbol *s;
static struct zint_seg segs[256];
static int nseg;
K void zw_new(int id){ int i; if(s) ZBarcode_Delete(s); for(i=0;i<nseg;i++) free(segs[i].source); nseg=0; s=ZBarcode_Create(); s->symbology=id; zint_qr_aim=-1; }
K void zw_int(int k,int v){ switch(k){
 case 1:s->option_1=v;break; case 2:s->option_2=v;break; case 3:s->option_3=v;break;
 case 4:s->input_mode=v;break; case 5:s->output_options|=v;break; case 6:s->show_hrt=v;break;
 case 7:s->structapp.index=v;break; case 8:s->structapp.count=v;break; case 9:s->whitespace_width=v;break;
 case 10:s->whitespace_height=v;break; case 11:s->border_width=v;break; case 12:zint_qr_aim=v;break; } }
K void zw_float(int k,float v){ if(k==1)s->height=v; if(k==2)s->scale=v; if(k==3)s->dot_size=v; }
K void zw_str(int k,const char*v){ switch(k){
 case 1: strncpy(s->primary,v,127);break; case 2: strncpy(s->structapp.id,v,31);break;
 case 3: strncpy(s->fgcolour,v,15);break; case 4: strncpy(s->bgcolour,v,15);break; case 5: strncpy(s->outfile,v,255);break; } }
K void zw_seg(const unsigned char*d,int n,int eci){ if(nseg>=256)return; segs[nseg].source=malloc(n+1); memcpy(segs[nseg].source,d,n); segs[nseg].source[n]=0; segs[nseg].length=n; segs[nseg].eci=eci; nseg++; }
/* file=0: Rasterbild, file=1: Datei im Speicher nach outfile-Endung */
K int zw_run(int file,int rot){ int r; if(file) s->output_options|=BARCODE_MEMORY_FILE;
 if(nseg==1){ s->eci=segs[0].eci; r=ZBarcode_Encode(s,segs[0].source,segs[0].length);} else r=ZBarcode_Encode_Segs(s,segs,nseg);
 if(r<ZINT_ERROR){ char keep[100]; int e; strcpy(keep,s->errtxt); e= file?ZBarcode_Print(s,rot):ZBarcode_Buffer(s,rot); if(e>=ZINT_ERROR) return e; if(!s->errtxt[0]) strcpy(s->errtxt,keep); if(e>r) r=e; }
 return r; }
K const char*zw_err(void){return s->errtxt;} K const char*zw_hrt(void){return (char*)s->text;}
K unsigned char*zw_bmp(void){return s->bitmap;} K int zw_bw(void){return s->bitmap_width;} K int zw_bh(void){return s->bitmap_height;}
K unsigned char*zw_mem(void){return s->memfile;} K int zw_memn(void){return s->memfile_size;}
K int zw_get(int k){ switch(k){case 1:return s->option_1;case 2:return s->option_2;case 3:return s->option_3;case 4:return s->rows;case 5:return s->width;case 6:return s->eci;} return 0;}
K unsigned zw_cap(int id){return ZBarcode_Cap(id,0xFFFF);} K int zw_ver(void){return ZBarcode_Version();}
