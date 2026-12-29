"""Karte auf jeder Seite anlegen: Der Leser muss immer an sein, beim Scannen wechselt die App zu NFC."""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8127),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.M=[];window.Native={nfcState:()=>'on',nfc(m){M.push(m)},incoming:()=>'',buzz(){},copy(){},nfcLog:()=>'NFC QR Barcode 1.9.1, Android 16\\n    0.10 s  App vorn\\n    0.42 s  Karte gefunden, Betriebsart read: IsoDep NfcA MifareClassic SAK 28 ATQA 0400'}"); pg.goto('http://127.0.0.1:8127/index.html'); pg.wait_for_selector('body[data-ready]')
    last=lambda: pg.evaluate('M[M.length-1]'); page=lambda: pg.evaluate("document.querySelector('nav .on').dataset.p")
    badge="{mode:'read',uid:'11:22:33:44',techs:'NfcA, MifareClassic',type:'MIFARE Classic',formatted:false,ndef:''}"
    vc="{mode:'read',uid:'08:22:33:44',techs:'IsoDep, NfcA',type:'Typ 4',formatted:true,ro:false,cap:7676,ndef:Core.b64enc(Core.buildNdef([{tnf:2,type:new TextEncoder().encode('text/vcard'),payload:new TextEncoder().encode('BEGIN:VCARD\\r\\nVERSION:3.0\\r\\nFN:Erika Muster\\r\\nEND:VCARD\\r\\n')}]))}"
    chk('Start: Leser an',last()=='read')
    n=pg.evaluate('M.length'); pg.evaluate(f"onNfc({{...{vc},ev:'begin'}})"); chk('Scannen: wechselt zu NFC',page()=='nfc'); chk('ohne den Leser zu stören',pg.evaluate('M.length')==n)
    pg.evaluate(f"onNfc({{...{vc},ev:'tag'}})"); chk('DESFire-Kontakt sichtbar','Erika Muster' in pg.inner_text('#nfcbody'))
    pg.click('nav [data-p=info]'); chk('Info: Leser an',last()=='read'); pg.evaluate(f"onNfc({{...{badge},ev:'tag'}})"); t=pg.inner_text('#nfcbody'); chk('Firmenausweis: Auskunft, kein Fehler',page()=='nfc' and 'keine NDEF-Daten' in t and 'verloren' not in t)
    pg.click('nav [data-p=info]'); pg.click('text=NFC-Protokoll'); pg.wait_for_timeout(200); os.makedirs(ROOT+'/build/shots',exist_ok=True); pg.screenshot(path=ROOT+'/build/shots/protokoll.png'); chk('Protokoll sichtbar','Karte gefunden' in pg.inner_text('#dlg')); pg.click('#dlg >> text=Schließen')
    pg.click('nav [data-p=nfc]'); pg.evaluate(f"onNfc({{...{vc},ev:'retry',err:'Verbindung zum Chip verloren.'}})"); t=pg.inner_text('#nfcbody'); chk('Abriss: Hinweis, kein Fehler','setzt neu an' in t and 'verloren' not in t)
    pg.evaluate(f"onNfc({{...{vc},ev:'begin'}});onNfc({{...{vc},ev:'tag'}})"); pg.wait_for_timeout(3300); t=pg.inner_text('#nfcbody'); chk('danach Ergebnis ohne Fehler','Erika Muster' in t and 'verloren' not in t and 'setzt neu' not in t)
    pg.evaluate(f"onNfc({{...{vc},ev:'retry',err:'Verbindung zum Chip verloren.'}})"); pg.wait_for_timeout(3300); chk('Karte weg: Fehler erscheint','verloren' in pg.inner_text('#nfcbody'))
    pg.click('nav [data-p=make]'); chk('Erstellen: Leser an, ohne zu lesen',last()=='idle'); pg.evaluate(f"onNfc({{...{badge},ev:'tag'}})"); chk('Erstellen: Eingaben bleiben stehen',page()=='make')
    pg.click('nav [data-p=nfc]'); pg.click('.seg [data-m=read]'); pg.evaluate(f"onNfc({{...{vc},uid:'04:AA',type:'Typ 2',unsure:true,ev:'tag'}})"); t=pg.inner_text('#nfcbody'); chk('übergeben: zuerst nicht erkennbar','nicht erkennbar' in t)
    pg.evaluate("onNfc({ev:'more',mode:'read',uid:'04:AA',type:'NTAG216',cap:868,ro:true,pw:true,unsure:false})"); t=pg.inner_text('#nfcbody'); chk('dann ergänzt, Inhalt bleibt','ja, mit Kennwort' in t and 'NTAG216' in t and 'Erika Muster' in t); pg.evaluate("onNfc({ev:'more',mode:'read',uid:'04:BB',type:'X',ro:false})"); chk('fremde Angaben ignoriert','NTAG216' in pg.inner_text('#nfcbody'))
    pg.evaluate("toNfc('Hallo')"); pg.click('text=Auf Chip schreiben'); chk('Schreiben scharf',last()=='write'); n=pg.evaluate('M.length')
    pg.evaluate("onNfc({ev:'begin',mode:'write'});onNfc({ev:'tag',mode:'write',locked:true,uid:'04',err:'Dieser Chip ist gesperrt. Test.'})"); t=pg.inner_text('#nfcbody'); chk('gesperrt: Meldung, nicht mehr scharf','ist gesperrt' in t and 'Jetzt den Chip anlegen' not in t and last()=='idle' and pg.get_by_role('button',name='Auf Chip schreiben').is_enabled())
    pg.wait_for_timeout(3300); chk('Meldung bleibt stehen, kein neuer Versuch','ist gesperrt' in pg.inner_text('#nfcbody') and pg.evaluate('M.slice(%d)'%n)==['idle'],pg.evaluate('M.slice(%d)'%n)); os.makedirs(ROOT+'/build/shots',exist_ok=True); pg.screenshot(path=ROOT+'/build/shots/gesperrt.png')
    pg.click('nav [data-p=scan]'); chk('nie ausgeschaltet','off' not in pg.evaluate('M')); chk('keine Skriptfehler',not er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
