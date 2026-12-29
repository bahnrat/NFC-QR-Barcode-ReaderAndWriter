"""Animiertes GIF als Datei öffnen: alle Teile müssen zusammenkommen."""
import os,base64,threading,http.server,tempfile
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8131),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0; D=tempfile.mkdtemp()
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.S=[];window.I='';window.Native={nfcState:()=>'on',nfc(){},incoming(){const x=I;I='';return x},buzz(){},copy(){},save(n,m,b){S.push([n,m,b])},advanced:()=>false,setAdvanced(){}}"); pg.goto('http://127.0.0.1:8131/index.html'); pg.wait_for_selector('body[data-ready]')
    R=pg.locator('#scanres')
    def make(name,text,n,fg='#000000',drop=0,k=2):
        g=pg.evaluate("([t,n,fg,drop,k])=>{const p=Core.splitQR({id:58,mode:0,out:0x800,wsx:0,wsy:0,fg,bg:'#FFFFFF'},Core.utf8(t),0,n);return [p.length,Core.b64enc(Core.gif(p.slice(drop),k,110,fg,'#FFFFFF'))]}",[text,n,fg,drop,k]); f=f'{D}/{name}'; open(f,'wb').write(base64.b64decode(g[1])); return f,g[0]
    def read(f):
        pg.evaluate("()=>{if(!$('#b-scan').hidden)$('#b-scan').click()}"); pg.click('nav [data-p=scan]')
        with pg.expect_file_chooser() as fc: pg.click('#b-img')
        fc.value.set_files(f)
        for _ in range(100):
            pg.wait_for_timeout(200)
            if R.inner_text() or not pg.evaluate("$('#parts').hidden") or 'Kein Code' in pg.inner_text('#toast'): break
        pg.wait_for_timeout(300); return R.inner_text()
    def saved(): R.get_by_role('button',name='Speichern').click(); return base64.b64decode(pg.evaluate('S.at(-1)[2]')).decode()
    T='Das ist das Haus\nvom Nikolaus.\nUnd nebenan\nvom Weihnachtsmann. äöü 🙂'
    f,n=make('nikolaus.gif',T,4); t=read(f); chk('4 Teile aus der Datei',saved()==T and 'Besteht aus' in R.inner_html() and '4 Codes, Prüfsumme stimmt' in R.inner_html(),t)
    L=''.join(f'Zeile {i} mit Übung und etwas mehr Text.\n' for i in range(420)); f,n=make('gross.gif',L,16); read(f); chk(f'{n} Teile, {len(L.encode())} Byte',n==16 and saved()==L)
    f,_=make('rot.gif',T,3,'#B3261E'); read(f); chk('farbiges GIF',saved()==T)
    f,_=make('lang.gif',T,4,drop=1); t=read(f); chk('fehlender Teil wird genannt',t=='' and '3 von 4' in pg.inner_text('#parts') and 'Teil 1' in pg.inner_text('#parts'),t+pg.inner_text('#parts'))
    png=pg.evaluate("async()=>{const r=Core.encode({id:58,segs:[{bytes:Core.utf8('Einzelbild')}],mode:0,out:0x800});return Core.b64enc(await png(raster(r,4)))}"); open(D+'/e.png','wb').write(base64.b64decode(png)); chk('einzelnes Bild wie bisher','Einzelbild' in read(D+'/e.png'))
    f,_=make('eins.gif','Nur ein Bild',2); g=open(f,'rb').read(); f,_=make('t.gif',T,5); d=base64.b64encode(open(f,'rb').read()).decode(); pg.click('nav [data-p=home]'); pg.evaluate("()=>{if(!$('#b-scan').hidden)$('#b-scan').click();go('home')}"); pg.evaluate("d=>{I=JSON.stringify({mime:'image/gif',data:d});onIncoming()}",d); pg.wait_for_timeout(2500); chk('aus einer anderen App geteilt',saved()==T)
    pg.evaluate("()=>{window.ImageDecoder0=ImageDecoder;delete window.ImageDecoder}"); f,_=make('alt.gif',T,4); t=read(f); chk('älteres Gerät: wenigstens Teil 1, kein Absturz','1 von 4' in pg.inner_text('#parts'),t); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
