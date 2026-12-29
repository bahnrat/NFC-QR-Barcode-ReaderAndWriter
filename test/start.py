"""Startseite, Expertenmodus und Zurück-Taste."""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8130),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':760}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.M=[];window.A=[];window.C=0;navigator.mediaDevices.getUserMedia=()=>{C++;return Promise.reject(new DOMException('x','NotAllowedError'))};window.Native={nfcState:()=>'on',nfc(m){M.push(m)},incoming:()=>'',buzz(){},copy(){},advanced:()=>false,setAdvanced(x){A.push(x)}}"); pg.goto('http://127.0.0.1:8130/index.html'); pg.wait_for_selector('body[data-ready]')
    page=lambda: pg.evaluate("document.querySelector('nav .on').dataset.p"); vis=lambda s: pg.locator(s).is_visible(); back=lambda: pg.evaluate('onBack()'); seg=lambda: pg.inner_text('.seg .on')
    chk('startet auf der Startseite',page()=='home' and vis('#p-home') and pg.locator('.tiles button').count()==4); chk('Kamera bleibt aus',pg.evaluate('C')==0); chk('NFC-Leser an',pg.evaluate('M.at(-1)')=='read'); pg.screenshot(path=O+'start.png')
    pg.click('.tiles >> text=Scannen'); pg.wait_for_timeout(200); chk('Scannen startet die Kamera',page()=='scan' and pg.evaluate('C')==1); chk('Zurück führt zur Startseite',back() and page()=='home'); chk('Zurück auf der Startseite beendet',back() is False)
    pg.click('.tiles >> text=Code erstellen'); chk('Erstellen: Standard',page()=='make' and not vis('#sym') and vis('#pgw')); pg.fill('#form textarea','Bleibt stehen'); pg.wait_for_timeout(300); back()
    pg.click('.tiles >> text=NFC schreiben'); chk('NFC schreiben',page()=='nfc' and seg()=='Schreiben'); chk('Sperren im Standard ausgeblendet',not vis('#b-lock')); pg.screenshot(path=O+'start_nfc.png'); back(); pg.click('.tiles >> text=NFC lesen'); chk('NFC lesen',seg()=='Lesen' and pg.evaluate('M.at(-1)')=='read'); back()
    pg.click('text=Expertenmodus'); chk('Expertenmodus gemerkt',pg.evaluate('A')==[True]); pg.click('nav [data-p=make]'); chk('Experte: Codearten, Eingabe noch da',vis('#sym') and pg.input_value('#form textarea')=='Bleibt stehen'); pg.click('nav [data-p=nfc]'); chk('Experte: Sperren da',vis('#b-lock')); pg.click('#b-lock'); pg.click('nav [data-p=home]'); pg.click('text=Expertenmodus'); pg.click('nav [data-p=nfc]'); chk('zurück im Standard: nicht mehr im Sperren',seg()=='Lesen' and not vis('#b-lock') and pg.evaluate('M.includes("lock")')==False)
    pg.click('nav [data-p=home]'); pg.evaluate("onNfc({ev:'tag',mode:'read',uid:'04',techs:'NfcA',type:'NTAG216',formatted:true,ro:false,cap:868,ndef:Core.b64enc(Core.buildNdef([Core.rec.text('Hallo Chip')]))})"); chk('Karte auf der Startseite aufgelegt',page()=='nfc' and 'Hallo Chip' in pg.inner_text('#nfcbody'))
    pg.click('nav [data-p=home]'); pg.set_viewport_size({'width':320,'height':640}); chk('schmaler Bildschirm',pg.evaluate("document.documentElement.scrollWidth<=320&&[...document.querySelectorAll('nav button,.tiles button')].every(e=>e.scrollWidth<=e.clientWidth+1)")); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
