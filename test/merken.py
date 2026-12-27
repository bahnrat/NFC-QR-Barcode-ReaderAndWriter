"""Kennwort merken und automatisch einsetzen. Der Schlüsselspeicher von Android ist hier nur nachgebildet."""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8132),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
PW='Weiche Nebel Kupfer 7'; PW2='Laterne Dachs Tasse 9'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':384,'height':1000}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.V={m:0,pw:'',kaputt:false};window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){},save(){},share:()=>true,advanced:()=>false,setAdvanced(){},pwMode:()=>V.m,setPwMode(m){V.m=m;if(!m)V.pw=''},pwSave(x){if(!V.m||V.kaputt)return false;V.pw=x;return true},pwLoad:()=>V.pw}"); pg.goto('http://127.0.0.1:8132/index.html'); pg.wait_for_selector('body[data-ready]')
    enc=lambda t,k: pg.evaluate("([t,k])=>Pgp.encrypt({text:t},k)",[t,k]); V=lambda: pg.evaluate('[V.m,V.pw]'); R=pg.locator('#scanres')
    def show(x): pg.evaluate("t=>{go('scan');stopCam();shown=true;$('#scanres').replaceChildren(resultCard({bytes:Core.utf8(t),text:t,format:'QRCode',symbologyIdentifier:']Q1',ecLevel:'M'}))}",x); pg.wait_for_timeout(1600)
    M='Zuletzt eingegebenes Kennwort merken'; A='Automatisch entschlüsseln'
    a,c=enc('Geheim eins',PW),enc('Geheim zwei',PW2)
    show(a); chk('ab Werk aus',not R.get_by_label(M).is_checked() and not R.get_by_label(A).is_visible() and R.get_by_label('Kennwort',exact=True).input_value()=='')
    R.get_by_label('Kennwort',exact=True).fill(PW); R.get_by_role('button',name='Entschlüsseln',exact=True).click(); pg.wait_for_timeout(1500); chk('ausgeschaltet: nichts gemerkt','Geheim eins' in R.inner_text() and V()==[0,''])
    show(a); R.get_by_label(M).check(); chk('Unterfunktion erscheint',R.get_by_label(A).is_visible() and V()[0]==1); pg.screenshot(path=O+'merken.png'); R.get_by_label('Kennwort',exact=True).fill('falsches Wort'); R.get_by_role('button',name='Entschlüsseln',exact=True).click(); pg.wait_for_timeout(1500); chk('falsches Kennwort wird nicht gemerkt',V()[1]=='')
    R.get_by_label('Kennwort',exact=True).fill(PW); R.get_by_role('button',name='Entschlüsseln',exact=True).click(); pg.wait_for_timeout(1500); chk('richtiges wird gemerkt',V()==[1,PW])
    show(a); chk('merken: eingetragen, aber nicht geöffnet',R.get_by_label('Kennwort',exact=True).input_value()==PW and R.get_by_label('Kennwort',exact=True).get_attribute('type')=='password' and 'Geheim' not in R.inner_text()); R.get_by_label(A).check(); chk('Automatik an',V()[0]==2)
    show(a); chk('öffnet sich von selbst','Geheim eins' in R.inner_text() and 'gemerkten Kennwort entschlüsselt' in R.inner_text(),R.inner_text())
    show(c); chk('anderes Kennwort: fragt nach','gemerkte Kennwort passt nicht' in R.inner_text() and R.get_by_label('Kennwort',exact=True).input_value()=='' and V()[1]==PW,R.inner_text()); R.get_by_label('Kennwort',exact=True).fill(PW2); R.get_by_role('button',name='Entschlüsseln',exact=True).click(); pg.wait_for_timeout(1500); chk('das zuletzt eingegebene zählt','Geheim zwei' in R.inner_text() and V()==[2,PW2])
    pg.click('nav [data-p=make]'); pg.fill('#form textarea','Neu geheim'); pg.check('#pg-on'); pg.wait_for_timeout(1800); chk('Erstellen: Kennwort schon eingetragen',pg.input_value('#pg-pw')==PW2 and pg.get_attribute('#pg-pw','type')=='password' and pg.evaluate("async()=>{const d=await Pgp.decrypt(pgc.out,V.pw);return Core.decodeText(d.bytes)}")=='Neu geheim'); pg.screenshot(path=O+'merken2.png')
    pg.fill('#pg-pw',PW); pg.click('#form textarea'); chk('Erstellen: neues Kennwort gemerkt',V()[1]==PW); pg.click('#pg-sug'); pg.wait_for_timeout(300); chk('Vorschlag allein überschreibt nichts',V()[1]==PW)
    pg.locator('#pg-mem').get_by_label(M).uncheck(); chk('Ausschalten löscht',V()==[0,''] and not pg.locator('#pg-mem').get_by_label(A).is_visible()); pg.evaluate('V.kaputt=true'); pg.locator('#pg-mem').get_by_label(M).click(); chk('Speichern nicht möglich: bleibt aus',V()[0]==0 and not pg.locator('#pg-mem').get_by_label(M).is_checked()); show(a); chk('danach wieder mit Nachfrage','Geheim' not in R.inner_text()); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
