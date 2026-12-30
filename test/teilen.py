"""Teilen: Standard sofort PNG, Expertenmodus mit Auswahl des Formats"""
import os,threading,http.server,base64
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8146),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def seite(adv):
        pg=b.new_page(locale='de-DE',viewport={'width':384,'height':900}); pg.on('pageerror',lambda e:er.append(str(e)))
        pg.add_init_script("window.S=[];window.CB='';window.G=[];window.Native={lang:()=>'',nfcState:()=>'on',nfc(){},nfcLog:()=>'',incoming:()=>'',buzz(){},copy(){},save(...a){G.push(a)},share(...a){S.push(a);return true},advanced:()=>%s,setAdvanced(){},pwMode:()=>0,pwLoad:()=>'',pwShow:()=>false,boxLoad:()=>'',boxSave(){return true},print(){return true},paste:()=>CB}"%('true' if adv else 'false'))
        pg.goto('http://127.0.0.1:8146/index.html'); pg.wait_for_selector('body[data-ready]'); pg.click('nav [data-p=make]'); return pg
    er=[]
    def hol(pg,v='S'):
        for _ in range(80):
            if pg.evaluate(v+'.length'): r=pg.evaluate(v+'.pop()'); return r[0],r[1],base64.b64decode(r[2])
            pg.wait_for_timeout(100)
        return '','',b''
    pg=seite(False); pg.locator('#form textarea').first.fill('Hallo'); pg.wait_for_timeout(600); pg.click('#mkact [data-x=share]'); r=hol(pg); chk('Standard: sofort PNG',r[0].endswith('.png') and r[1]=='image/png' and r[2][:4]==b'\x89PNG' and not pg.evaluate('dlg.open'),r[:2])
    pg.locator('#form textarea').first.fill('Mehrteilig '*500); pg.wait_for_timeout(1500); pg.click('#mkact [data-x=share]'); chk('Standard mehrteilig: Blatt, GIF, ein Teil',[x.split('\n')[0] for x in pg.locator('.fmt button').all_inner_texts()]==['Alle auf ein Blatt','Animation (GIF)','Nur diesen Teil (PNG)'],pg.locator('.fmt button').all_inner_texts()); pg.screenshot(path=O+'teilen_standard.png'); pg.click('.fmt [data-f=gif]'); r=hol(pg); chk('Standard: GIF geteilt',r[1]=='image/gif' and r[2][:4]==b'GIF8',r[:2])
    T=pg.locator('#form textarea').first; B=pg.get_by_role('button',name='Aus Zwischenablage einfügen'); T.fill(''); pg.evaluate("CB='Zeile 1\\nÄöü €'"); B.click(); chk('eingefügt',T.input_value()=='Zeile 1\nÄöü €',T.input_value()); pg.wait_for_timeout(600); chk('Code entsteht sofort',pg.locator('#cv').is_visible())
    T.evaluate("e=>e.setSelectionRange(5,7)"); pg.evaluate("CB='zwei'"); B.click(); chk('an der Schreibmarke, Markiertes ersetzt',T.input_value()=='Zeilezwei\nÄöü €',T.input_value()); pg.screenshot(path=O+'einfuegen.png')
    v=T.input_value(); pg.evaluate("CB=''"); B.click(); chk('leere Zwischenablage: Meldung, Text bleibt',T.input_value()==v and 'kein Text' in pg.inner_text('#toast'))
    pg.select_option('#kind','url'); U=pg.locator('#form input').first; U.fill('https://alt.de'); pg.evaluate("CB=' https://neu.de\\n'"); B.click(); chk('Adresse wird ersetzt',U.input_value()=='https://neu.de',U.input_value()); pg.close()
    pg=seite(True); pg.locator('#form textarea').first.fill('Hallo'); pg.wait_for_timeout(600); K={'png':(b'\x89PNG','image/png'),'svg':(b'<?xml','image/svg+xml'),'eps':(b'%!PS','application/postscript')}
    pg.click('#mkact [data-x=share]'); chk('Expertenmodus: vier Formate',pg.locator('.fmt button').count()==4); chk('kein Fremdtext im Fenster',pg.inner_text('dialog').startswith('Teilen als\n') and 'null' not in pg.inner_text('dialog'),pg.inner_text('dialog')); pg.screenshot(path=O+'teilen.png'); pg.evaluate('closeDlg()')
    for f,(m,t) in K.items():
        pg.click('#mkact [data-x=share]'); pg.click(f'.fmt [data-f={f}]'); r=hol(pg); chk('geteilt: '+f,r[0].endswith('.'+f) and r[1]==t and r[2].startswith(m),(r[0],r[1],r[2][:20])); pg.click(f'#mkact [data-x={f}]'); g=hol(pg,'G'); chk('gespeichert: '+f+' wie bisher',g[0]==r[0] and g[2][:200]==r[2][:200],g[:2])
    pg.click('#mkact [data-x=share]'); pg.click('.fmt [data-f=pdf]'); chk('PDF fragt nach der Größe','Als PDF teilen' in pg.inner_text('dialog')); pg.locator('dialog .pri').click(); r=hol(pg); chk('geteilt: pdf',r[0].endswith('.pdf') and r[1]=='application/pdf' and r[2].startswith(b'%PDF'),r[:2])
    pg.locator('#form textarea').first.fill('Mehrteilig '*500); pg.wait_for_timeout(1500); pg.click('#pg-n'); pg.click('#mkact [data-x=share]'); chk('mehrteilig: sechs Formate',pg.locator('.fmt button').count()==6); chk('Hinweis auf den Teil','Teil 2' in pg.inner_text('dialog .hint')); pg.screenshot(path=O+'teilen_mehr.png'); chk('kein Überlauf',pg.evaluate('document.documentElement.scrollWidth')<=384); pg.evaluate('closeDlg()')
    for f,m,n in (('svg',b'<?xml','Teil 2.svg'),('sheet',b'\x89PNG','Blatt.png'),('gif',b'GIF8','Animation.gif')): pg.click('#mkact [data-x=share]'); pg.click(f'.fmt [data-f={f}]'); r=hol(pg); chk('geteilt mehrteilig: '+f,r[0].endswith(n) and r[2].startswith(m),(r[0],r[2][:9]))
    chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
