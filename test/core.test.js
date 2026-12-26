const fs=require('fs'),C=require('../app/src/main/assets/core.js'),vm=require('vm');
(async()=>{
const Zm=await require('../app/src/main/assets/zint.js')({wasmBinary:fs.readFileSync(__dirname+'/../app/src/main/assets/zint.wasm')});C.useZint(Zm);
const ctx={...globalThis,ImageData:class{constructor(d,w,h){this.data=d;this.width=w;this.height=h}},TextDecoder,TextEncoder,WebAssembly,URL,console,Blob,Uint8Array,Uint8ClampedArray,document:{currentScript:{src:'x'}}};
globalThis.ImageData=ctx.ImageData;globalThis.document=undefined;
(0,eval)(fs.readFileSync(__dirname+'/../app/src/main/assets/zxing.js','utf8')+';globalThis.ZX=ZXingWASM');
ZX.prepareZXingModule({overrides:{wasmBinary:fs.readFileSync(__dirname+'/../app/src/main/assets/zxing_reader.wasm').buffer}});
const read=(r,o={})=>ZX.readBarcodes(new ImageData(r.rgba,r.w,r.h),{textMode:'Plain',...o});
let ok=0,bad=0;const chk=(n,c,x='')=>{c?ok++:(bad++,console.log('FEHLER',n,x))};
console.log('zint',C.zver());
const T=(id,txt,o={})=>C.encode({id,segs:[{bytes:C.utf8(txt),eci:o.eci}],mode:1,scale:2,wsx:6,wsy:6,...o});
// QR: alle Versionen, ECC, Masken
for(let v=1;v<=40;v++){const r=T(58,'V'+v,{o2:v,o1:1+v%4,o3:((v%8)+1)<<8});const q=(await read(r))[0];chk('QR v'+v,q&&q.text=='V'+v&&q.version==String(v)&&q.ecLevel=='LMQH'[v%4],q&&[q.text,q.version,q.ecLevel]);}
for(let v=1;v<=4;v++){const q=(await read(T(97,'12',{o2:v})))[0];chk('MicroQR'+v,q&&q.text=='12'&&q.format=='MicroQRCode',q&&q.format)}
for(let v=1;v<=32;v++){const q=(await read(T(145,'12',{o2:v})))[0];chk('rMQR'+v,q&&q.text=='12',q&&q.format)}
for(const [t,e] of [['Grüße',0],['Привет',0],['日本語テスト漢字',0],['中文 🙂 Ж',0],['Žluťoučký',4],['Привет',7],['漢字',20],['Ünï🙂',26]]){const r=T(58,t,{eci:e});const q=(await read(r))[0];chk('Zeichensatz '+t,q&&q.text==t,q&&q.text+' '+r.warn)}
{const r=C.encode({id:58,segs:[{bytes:C.utf8('Grüße 🙂')}],mode:0,scale:2,wsx:4,wsy:4});const q=(await read(r))[0];chk('utf8 roh',q.text=='Grüße 🙂',q.text)}
{const r=C.encode({id:58,segs:[{bytes:C.utf8('Abc ÄÖ '),eci:3},{bytes:C.utf8('Привет '),eci:7},{bytes:C.utf8('漢字'),eci:20}],mode:1,scale:2,wsx:4,wsy:4});const q=(await read(r))[0];chk('Segmente',q.text=='Abc ÄÖ Привет 漢字',q.text)}
{const q=(await read(T(58,'[01]09501101530003[17]271231[10]ABC123',{mode:2})))[0];chk('GS1',q.contentType=='GS1'&&q.symbologyIdentifier==']Q3',[q.contentType,q.symbologyIdentifier])}
{const q=(await read(T(58,'AA1234BBB112text text text text',{aim:37})))[0];chk('FNC1-2 (37)',q&&q.symbologyIdentifier==']Q5'&&q.text.endsWith('AA1234BBB112text text text text'),q&&[q.symbologyIdentifier,q.text])}
{const q=(await read(T(58,'HALLO%WELT 100',{aim:165})))[0];chk('FNC1-2 (A)',q&&q.symbologyIdentifier==']Q5'&&q.text.endsWith('HALLO%WELT 100'),q&&[q.symbologyIdentifier,q.text])}
{const b=new Uint8Array(500).map((_,i)=>i);const q=(await read(C.encode({id:58,segs:[{bytes:b}],mode:0,scale:2,wsx:4,wsy:4})))[0];chk('binär',Buffer.compare(Buffer.from(q.bytes),Buffer.from(b))==0)}
{const max='A'.repeat(4296);const q=(await read(T(58,max,{o1:1})))[0];chk('Max 4296',q&&q.text==max)}
// große VCF -> Structured Append
{const vcf=C.makeVcard({first:'Jörg',last:'Müller',org:'Größe & Söhne; GmbH',cell:'+49123'}).replace('END:','PHOTO;ENCODING=b;TYPE=JPEG:'+('QUJD'.repeat(18)+'\r\n ').repeat(300)+'\r\nEND:');
 const b=C.utf8(vcf);const rs=C.splitQR({id:58,mode:0,o1:1,scale:2,wsx:4,wsy:4},b,0);const col=new C.Collector();let last;for(const r of rs.reverse()){const q=(await read(r))[0];last=col.add(q)}
 console.log('VCF',b.length,'Byte ->',rs.length,'QR');chk('SA',last.done&&last.parityOk&&C.decodeText(last.bytes)==vcf);
 const s=C.slimVcf(vcf);chk('slim',!/PHOTO/.test(s)&&/END:VCARD/.test(s)&&C.parseVcf(s)[0].name=='Jörg Müller',s);chk('parse',C.parseVcf(vcf)[0].photo>1000);
 const m=C.buildNdef([C.rec.mime('text/vcard',b),C.rec.uri('https://www.example.org/ä'),C.rec.text('Hallo')]);const p=C.parseNdef(m).map(C.describe);chk('NDEF',p[0].text==vcf&&p[1].text=='https://www.example.org/ä'&&p[2].text=='Hallo');
 const w=C.describe(C.parseNdef(C.buildNdef([C.rec.wifi('Netz','geheim')]))[0]);chk('wifi',C.classify(w.text).ssid=='Netz'&&C.classify(w.text).pass=='geheim',w.text)}
// Rundlauf aller lesbaren Formate
const fmts=JSON.parse(process.argv[2]||'null')||[[71,'Data Matrix ü'],[92,'Aztec Ü'],[55,'PDF417 Test'],[56,'Compact'],[84,'Micro'],[57,'Maxi',{o1:4}],[128,'25'],[8,'CODE39'],[9,'Code39x'],[25,'CODE93'],[20,'Code128'],[60,'Code128B'],[16,'[01]09501101530003'],[18,'A1234B'],[3,'123456'],[89,'0950110153000'],[13,'4006381333931'],[13,'9638507'],[34,'01234567890'],[37,'0123456'],[29,'0950110153000'],[30,'0950110153000'],[31,'[01]09501101530003[10]AB'],[79,'0950110153000'],[80,'0950110153000'],[81,'[01]09501101530003[10]ABCDEF'],[69,'9783161484100'],[52,'2758089'],[32,'Telepen'],[129,'14352312'],[147,'79-1/7A']];
for(const [id,t,o] of fmts){try{const r=T(id,t,{scale:3,wsx:12,...o});const q=(await read(r,{formats:[]}))[0];chk('Format '+id+' '+t,!!q,'nicht gelesen');if(q)console.log(id,q.format,JSON.stringify(q.text))}catch(e){chk('Format '+id,false,e.message)}}
console.log('ok',ok,'fehler',bad);process.exitCode=bad?1:0;
})();
