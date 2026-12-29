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
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':1000}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.V={m:0,pw:'',kaputt:false};window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){},save(){},share:()=>true,advanced:()=>false,setAdvanced(){},pwMode:()=>V.m,setPwMode(m){V.m=m;if(!m)V.pw=''},pwSave(x){if(!V.m||V.kaputt)return false;V.pw=x;return true},pwLoad:()=>V.pw,pwShow:()=>!!V.klar,setPwShow(x){V.klar=x}}"); pg.goto('http://127.0.0.1:8132/index.html'); pg.wait_for_selector('body[data-ready]')
    enc=lambda t,k: pg.evaluate("([t,k])=>Pgp.encrypt({text:t},k)",[t,k]); V=lambda: pg.evaluate('[V.m,V.pw]'); R=pg.locator('#scanres')
    def show(x): pg.evaluate("t=>{go('scan');stopCam();shown=true;$('#scanres').replaceChildren(resultCard({bytes:Core.utf8(t),text:t,format:'QRCode',symbologyIdentifier:']Q1',ecLevel:'M'}))}",x); pg.wait_for_timeout(1600)
    M='Zuletzt eingegebenes Kennwort merken'; A='Automatisch entschlüsseln'
    a,c=enc('Geheim eins',PW),enc('Geheim zwei',PW2)
    home=lambda: pg.click('nav [data-p=home]'); on=lambda i: pg.locator(i).is_checked(); K=R.get_by_label('Kennwort',exact=True)
    def opn(x): K.fill(x); R.get_by_role('button',name='Entschlüsseln',exact=True).click(); pg.wait_for_timeout(1500)
    chk('Startseite: beides da, ab Werk aus',pg.is_visible('#mem-on') and not on('#mem-on') and not pg.is_visible('#mem-auto'))
    show(a); chk('beim Lesen keine Häkchen mehr',R.locator('input[type=checkbox]').count()==0 and K.input_value()==''); opn(PW); chk('ausgeschaltet: nichts gemerkt','Geheim eins' in R.inner_text() and V()==[0,''])
    home(); pg.check('#mem-on'); chk('Unterfunktion erscheint',pg.is_visible('#mem-auto') and V()[0]==1 and 'Noch keines' in pg.inner_text('#mem-t')); show(a); opn('falsches Wort'); chk('falsches Kennwort wird nicht gemerkt',V()[1]==''); opn(PW); chk('richtiges wird gemerkt',V()==[1,PW]); home(); chk('Startseite nennt den Stand','ist ein Kennwort gemerkt' in pg.inner_text('#mem-t') and PW not in pg.content())
    show(a); chk('merken: eingetragen, aber nicht geöffnet',K.input_value()==PW and K.get_attribute('type')=='password' and 'Geheim' not in R.inner_text() and 'eingetragen' in R.inner_text()); home(); pg.check('#mem-auto'); chk('Automatik an',V()[0]==2); pg.screenshot(path=O+'merken.png')
    show(a); chk('öffnet sich von selbst','Geheim eins' in R.inner_text() and 'gemerkten Kennwort entschlüsselt' in R.inner_text(),R.inner_text())
    show(c); chk('anderes Kennwort: fragt nach','gemerkte Kennwort passt nicht' in R.inner_text() and K.input_value()=='' and V()[1]==PW,R.inner_text()); opn(PW2); chk('das zuletzt eingegebene zählt','Geheim zwei' in R.inner_text() and V()==[2,PW2])
    pg.click('nav [data-p=make]'); pg.fill('#form textarea','Neu geheim'); pg.check('#pg-on'); pg.wait_for_timeout(1800); chk('Erstellen: Kennwort schon eingetragen',pg.input_value('#pg-pw')==PW2 and pg.get_attribute('#pg-pw','type')=='password' and pg.evaluate("async()=>{const d=await Pgp.decrypt(pgc.out,V.pw);return Core.decodeText(d.bytes)}")=='Neu geheim')
    pg.fill('#pg-pw',PW); pg.click('#form textarea'); chk('Erstellen: neues Kennwort gemerkt',V()[1]==PW); pg.click('#pg-sug'); pg.wait_for_timeout(300); chk('Vorschlag allein überschreibt nichts',V()[1]==PW)
    home(); pg.uncheck('#mem-on'); chk('Ausschalten löscht',V()==[0,''] and not pg.is_visible('#mem-auto')); show(a); chk('danach wieder mit Nachfrage','Geheim' not in R.inner_text() and K.input_value()=='')
    home(); pg.check('#mem-on'); pg.evaluate('V.kaputt=true'); show(a); opn(PW); chk('Speichern nicht möglich: Hinweis, schaltet sich aus','Geheim eins' in R.inner_text() and V()[0]==0 and 'nicht sicher speichern' in pg.inner_text('#toast')); home(); chk('Startseite zeigt es',not on('#mem-on'))
    pg.evaluate("()=>{V={m:0,pw:'',klar:false};if($('#pg-on').checked)$('#pg-on').click()}"); show(a); chk('Klartext aus: verdeckt',K.get_attribute('type')=='password' and R.get_by_role('button',name='Anzeigen').is_visible()); home(); chk('Schalter sichtbar, ab Werk aus',pg.is_visible('#mem-show') and not on('#mem-show')); pg.check('#mem-show'); pg.screenshot(path=O+'klartext.png')
    show(a); chk('Lesen: Klartext',K.get_attribute('type')=='text' and R.get_by_role('button',name='Verbergen').is_visible()); R.get_by_role('button',name='Verbergen').click(); chk('einzeln verbergen geht weiter',K.get_attribute('type')=='password'); opn(PW); chk('entschlüsselt','Geheim eins' in R.inner_text())
    pg.click('nav [data-p=make]'); pg.check('#pg-on'); chk('Erstellen: Klartext',pg.get_attribute('#pg-pw','type')=='text' and pg.inner_text('#pg-show')=='Verbergen'); pg.evaluate("toNfc('x')"); pg.get_by_label('Mit Kennwort verschlüsseln').last.check(); chk('NFC: Klartext',pg.locator('#nfcbody').get_by_label('Kennwort',exact=True).get_attribute('type')=='text')
    home(); pg.uncheck('#mem-show'); pg.click('nav [data-p=make]'); chk('ausgeschaltet: überall wieder verdeckt',pg.get_attribute('#pg-pw','type')=='password'); pg.click('nav [data-p=nfc]'); chk('auch bei NFC',pg.locator('#nfcbody').get_by_label('Kennwort',exact=True).get_attribute('type')=='password')
    chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
