# Gelesenen Kontakt bearbeiten: vom Chip, aus der Schreibliste, als QR-Code
import os,base64,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S=ROOT+'/build/shots/'; os.makedirs(S,exist_ok=True); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8141),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; print('ok    ' if ok else 'FEHLER',n,'' if ok else x); bad+=not ok
VC='BEGIN:VCARD\r\nVERSION:3.0\r\nN:Muster;Erika;;;\r\nFN:Erika Muster\r\nNICKNAME:Rika\r\nTEL;TYPE=CELL:+49 170 1\r\nADR;TYPE=HOME:;;Seeweg 3;Ulm;;88000;Deutschland\r\nURL:https://a.de\r\nURL:https://b.de\r\nURL:https://c.de\r\nEND:VCARD\r\n'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':384,'height':832},device_scale_factor=2); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.calls=[];window.Native={nfcState:()=>'on',nfc(m,d){calls.push([m,d])},incoming:()=>'',buzz(){},copy(){},openUri(){return true}}")
    pg.goto('http://127.0.0.1:8141/index.html'); pg.wait_for_selector('body[data-ready]',timeout=20000)
    pg.evaluate("""v=>{recs=[{rec:Core.rec.mime('text/vcard',Core.utf8(v)),title:'Kontakt',sub:''},{rec:Core.rec.text('Zweiter'),title:'Text',sub:'Zweiter'}]; nmode='write'; go('nfc'); drawNfc();}""",VC)
    B=pg.locator('#nfcbody'); d=pg.locator('dialog'); vor=pg.evaluate('ndef().length')
    chk('nur der Kontakt ist bearbeitbar',B.get_by_role('button',name='bearbeiten').count()==1)
    B.get_by_role('button',name='bearbeiten').click(); u=d.locator('[data-g=urls] input[type=url]'); chk('Werte stehen in der Maske',u.count()==3 and d.get_by_label('Vorname').input_value()=='Erika' and d.get_by_label('PLZ').input_value()=='88000')
    chk('Unbekanntes wird genannt','Bleibt unverändert dabei: Spitzname' in d.inner_text(),d.inner_text()[-300:])
    for i,w in enumerate('abc'): u.nth(i).fill(w+'.de')
    d.get_by_text('Bleibt unverändert').scroll_into_view_if_needed(); pg.screenshot(path=S+'bearbeiten.png'); d.get_by_role('button',name='Übernehmen').click()
    chk('24 Byte gespart',vor-pg.evaluate('ndef().length')==24,pg.evaluate('ndef().length')); t=pg.evaluate("Core.decodeText(recs[0].rec.payload)")
    chk('Rest erhalten',all(x in t for x in ('URL:a.de','NICKNAME:Rika','88000','+49 170 1')) and pg.evaluate('recs.length')==2,t)
    B.get_by_role('button',name='bearbeiten').click(); d.get_by_label('Vorname').fill('Falsch'); d.get_by_role('button',name='Abbrechen').click(); chk('Abbrechen ändert nichts','Falsch' not in pg.evaluate("Core.decodeText(recs[0].rec.payload)") and pg.evaluate('vcState===null'))
    pg.evaluate("v=>{const i=Core.classify(v),x=actions(v,Core.utf8(v),i,true); x.id='akt'; document.querySelector('#nfcbody').prepend(x)}",VC)
    pg.locator('#akt').get_by_role('button',name='Bearbeiten').click(); pg.screenshot(path=S+'bearbeiten2.png'); d.get_by_label('Vorname').fill('Berta'); d.get_by_role('button',name='Als QR-Code').click(); pg.wait_for_timeout(700)
    chk('als QR-Code: Maske übernommen',pg.locator('#form').get_by_label('Vorname').input_value()=='Berta' and 'Spitzname' in pg.locator('#form').inner_text() and pg.input_value('#kind')=='contact')
    pg.evaluate("v=>{const i=Core.classify(v),x=actions(v,Core.utf8(v),i,true); x.id='akt2'; document.querySelector('#form').prepend(x)}",VC)
    pg.locator('#akt2').get_by_role('button',name='Bearbeiten').click(); d.get_by_label('Vorname').fill('Carla'); d.get_by_role('button',name='Auf NFC-Chip').click(); chk('auf NFC: landet in der Schreibliste',pg.evaluate("recs.length==1&&Core.decodeText(recs[0].rec.payload).includes('Carla')") and B.is_visible())
    chk('keine Skriptfehler',not er,er); chk('nichts läuft über',pg.evaluate('document.documentElement.scrollWidth')<=384)
print('ALLE OK' if not bad else f'{bad} FEHLER')
