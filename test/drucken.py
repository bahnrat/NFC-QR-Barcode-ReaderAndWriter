"""Drucken: PDF erzeugen, mit 600 dpi rendern, nachmessen und die Codes zurücklesen"""
import os,threading,http.server,base64,subprocess,tempfile
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8145),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,x if x!='' else '')
def warte(pg):
    for _ in range(100):
        if pg.evaluate('!!window.dr'): return pg.evaluate('dr')
        pg.wait_for_timeout(100)
    raise SystemExit('kein Druck: '+pg.inner_text('dialog'))
D=tempfile.mkdtemp()
def render(b,n,dpi=600):
    open(f'{D}/{n}.pdf','wb').write(b); r=subprocess.run(['pdftoppm','-r',str(dpi),'-png',f'{D}/{n}.pdf',f'{D}/{n}'],capture_output=True,text=True); return [Image.open(f'{D}/{f}').convert('RGB') for f in sorted(os.listdir(D)) if f.startswith(n+'-')],r.stderr
def box(im): return im.convert('L').point(lambda v:255 if v<200 else 0).getbbox()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.Native={lang:()=>'',nfcState:()=>'on',nfc(){},nfcLog:()=>'',incoming:()=>'',buzz(){},copy(){},save(){},share(){return true},advanced:()=>true,setAdvanced(){},pwMode:()=>0,pwLoad:()=>'',pwShow:()=>false,boxLoad:()=>'',boxSave(){return true},print(...a){window.dr=a;return true},printCal:()=>window.KAL||'',setPrintCal(v){window.KAL=v}}")
    pg.goto('http://127.0.0.1:8145/index.html'); pg.wait_for_selector('body[data-ready]')
    def read(im,fmt):
        im.save(D+'/r.png'); s=base64.b64encode(open(D+'/r.png','rb').read()).decode()
        return pg.evaluate("async([s,f])=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const q=await readImg(x.getImageData(0,0,c.width,c.height),{formats:f,maxNumberOfSymbols:50});return q.map(z=>z.text)}",[s,fmt])
    def mk(sym,text,w,n='1',cap='',shot=None,opt=None):
        pg.evaluate("window.dr=null;go('make')"); pg.evaluate("([s,t])=>setSym(s,null,t)",[sym,text]) if False else pg.evaluate("s=>setSym(s)",sym)
        if opt: pg.evaluate(opt)
        pg.locator('#form textarea, #form input').first.fill(text); pg.wait_for_timeout(900); pg.click('#mkact [data-x=print]'); std=pg.locator('dialog input').nth(0).input_value()
        if w: pg.locator('dialog input').nth(0).fill(str(w))
        if n=='voll': pg.get_by_role('button',name='Blatt füllen').click()
        else: pg.locator('dialog input').nth(1).fill(n)
        pg.locator('dialog input').nth(2).fill(cap)
        if shot: pg.screenshot(path=O+shot)
        inf=pg.inner_text('dialog .hint >> nth=0'); pg.locator('dialog').get_by_role('button',name='Drucken').click(); d=warte(pg); return base64.b64decode(d[1]),d[2],std,inf
    mm=lambda px:px/600*25.4
    B,n,std,inf=mk(58,'Hallo Drucker',30,shot='drucken.png'); I,e=render(B,'a'); x=box(I[0]); chk('PDF ohne Beanstandung',not e,e); chk('A4',abs(mm(I[0].width)-210)<.1 and abs(mm(I[0].height)-297)<.1); chk('30 mm breit',abs(mm(x[2]-x[0])-30)<.1,round(mm(x[2]-x[0]),2)); chk('waagerecht mittig',abs((x[0]+x[2])-I[0].width)<4); chk('lesbar',read(I[0],['QRCode'])==['Hallo Drucker'])
    B,n,_,inf=mk(58,'Hallo Drucker',30,'voll','Gleis 3 · Lücke'); I,e=render(B,'b',200); r=read(I[0],['QRCode']); I[0].save(O+'blatt_voll.png'); chk('Blatt gefüllt, alle lesbar',n==1 and len(r)==int(inf.split('passen ')[1].split()[0])>=15,[len(r),inf]); chk('Rand frei',min(box(I[0])[:2])/200*25.4>=9.9)
    B,n,_,inf=mk(58,'Hallo Drucker',30,'50'); I,e=render(B,'c',150); chk('50 Stück auf mehreren Blättern',n==len(I)>1 and sum(len(read(i,['QRCode'])) for i in I)==50,[n,inf])
    T='Mehrteilig äöü '*400; B,n,std,inf=mk(58,T,None); I,e=render(B,'d',300); tot=pg.evaluate('parts.length'); r=sum(len(read(i,['QRCode'])) for i in I); I[0].save(O+'blatt_teile.png'); chk('mehrteilig vollständig',tot>1 and r==tot,[tot,r,std,inf])
    B,n,std,_=mk(58,'x'*2500,None); I,e=render(B,'e'); chk('großer Code in Vorschlagsgröße',read(I[0],['QRCode'])==['x'*2500],std+' mm')
    B,n,std,_=mk(13,'590123412345',40); I,e=render(B,'f'); x=box(I[0]); chk('EAN-13 mit Klartext',read(I[0],['EAN13'])==['5901234123457'] and abs(mm(x[2]-x[0])-40)<.15,round(mm(x[2]-x[0]),2)); I[0].crop((x[0]-40,x[1]-40,x[2]+40,x[3]+40)).save(O+'druck_ean.png')
    for s,f,t in ((20,'Code128','Gleis 12'),(71,'DataMatrix','Wagen 7'),(92,'Aztec','Zug 5'),(55,'PDF417','Fahrplan'),(57,'MaxiCode','Maxi')):
        B,n,std,_=mk(s,t,None); I,e=render(B,'s%d'%s); chk(f,read(I[0],[f])==[t],[std+' mm',read(I[0],[f])])
    B,n,_,_=mk(58,'Farbe',30,opt="setSym(58);$('#opts').open=true;opt.fg.value='#0B3D91';opt.bg.value='#FFEEAA'"); I,e=render(B,'g',300); cs={c for _,c in I[0].getcolors(1<<24)}; chk('eigene Farben',(11,61,145) in cs and (255,238,170) in cs and read(I[0],['QRCode'])==['Farbe'],len(cs))
    pg.evaluate("go('make');setSym(58)"); pg.locator('#form textarea').first.fill('x'); pg.wait_for_timeout(600); pg.click('#mkact [data-x=print]')
    for w,t in (('500','nicht auf das Blatt'),('2','mindestens 5'),('','mindestens 5')): pg.locator('dialog input').nth(0).fill(w); chk('Eingabe %r abgefangen'%w,t in pg.inner_text('dialog .err') and pg.locator('dialog .pri').is_disabled())
    pg.evaluate("closeDlg();window.dr=null"); pg.click('#mkact [data-x=print]'); pg.click('.cal summary'); pg.get_by_role('button',name='Prüfblatt drucken').click(); d=warte(pg); I,e=render(base64.b64decode(d[1]),'p'); x=box(I[0]); chk('Prüfblatt: Linie 150 mm',not e and abs(mm(x[2]-x[0])-150)<.1 and pg.evaluate('dlg.open'),round(mm(x[2]-x[0]),2)); I[0].resize((700,990)).save(O+'pruefblatt.png')
    M=pg.get_by_label('Gemessene Länge in mm'); M.fill('145'); chk('Ausgleich angezeigt','96,7' in pg.inner_text('.cal') and pg.evaluate('KAL')=='145',pg.inner_text('.cal')); pg.screenshot(path=O+'ausgleich.png'); M.fill('90'); chk('Unsinn abgefangen, alter Wert bleibt','zwischen 130 und 165' in pg.inner_text('.cal') and pg.evaluate('KAL')=='145'); M.fill('145'); pg.evaluate('closeDlg()')
    def papier(im,q): # so verkleinert ein Drucker: ganze Seite gestaucht, mittig
        t=im.resize((round(im.width*q),round(im.height*q)),Image.LANCZOS); o=Image.new('RGB',im.size,'white'); o.paste(t,((im.width-t.width)//2,(im.height-t.height)//2)); return o
    for ms in (145,132):
        pg.evaluate("m=>{window.KAL=String(m)}",ms); B,n,_,inf=mk(58,'Hallo Drucker',30); I,e=render(B,'k%d'%ms); x=box(papier(I[0],ms/150)); chk(f'Drucker mit {ms}/150: auf dem Papier 30 mm',abs(mm(x[2]-x[0])-30)<.15,round(mm(x[2]-x[0]),2))
        B,n,_,inf=mk(58,'Hallo Drucker',30,'voll','Gleis 3'); I,e=render(B,'v%d'%ms,200); r=read(I[0],['QRCode']); chk('volles Blatt dabei nicht abgeschnitten',n==1 and len(r)==int(inf.split('passen ')[1].split()[0]) and min(box(I[0])[:2])>10 and box(I[0])[3]<I[0].height-10,[len(r),inf])
    pg.evaluate("KAL='';go('make');setSym(58)"); pg.locator('#form textarea').first.fill('x'); pg.wait_for_timeout(600); pg.click('#mkact [data-x=print]')
    pg.locator('dialog input').nth(0).fill('12.5'); chk('Kommazahl',not pg.locator('dialog .pri').is_disabled()); chk('kein Überlauf',pg.evaluate('document.documentElement.scrollWidth')<=384); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
