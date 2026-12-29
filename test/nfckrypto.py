"""Auf der Seite „NFC schreiben“ verschlüsseln, auf den Chip geben, wieder lesen."""
import os,threading,http.server,subprocess,tempfile,base64
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8133),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
PW='Weiche Nebel Kupfer 7'; G=tempfile.mkdtemp(); os.chmod(G,0o700)
def gpg(a,i): r=subprocess.run(['gpg','--homedir',G,'--batch','--yes','--pinentry-mode','loopback','--passphrase',PW]+a,input=i,capture_output=True); return r.stdout,r.stderr.decode()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':1050}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.V={m:0,pw:''};window.M=[];window.Native={nfcState:()=>'on',nfc(m,b){M.push([m,b])},incoming:()=>'',buzz(){},copy(){},save(){},share:()=>true,advanced:()=>false,setAdvanced(){},pwMode:()=>V.m,setPwMode(m){V.m=m;if(!m)V.pw=''},pwSave(x){if(!V.m)return false;V.pw=x;return true},pwLoad:()=>V.pw}"); pg.goto('http://127.0.0.1:8133/index.html'); pg.wait_for_selector('body[data-ready]')
    B=pg.locator('#nfcbody'); last=lambda: pg.evaluate('M.at(-1)'); texts=lambda x: pg.evaluate("b=>Core.parseNdef(Core.b64dec(b)).map(r=>{const d=Core.describe(r);return d.pgp?Pgp.armor(r.payload):d.text})",x); K=B.get_by_label('Kennwort',exact=True); C=B.get_by_label('Mit Kennwort verschlüsseln')
    vc='BEGIN:VCARD\r\nVERSION:3.0\r\nN:Müller;Jörg;;;\r\nFN:Jörg Müller\r\nTEL;TYPE=CELL:+491701234567\r\nEND:VCARD\r\n'
    def write():
        B.get_by_role('button',name='Auf Chip schreiben').click()
        for _ in range(40):
            if last()[0]=='write' or 'Bitte ein Kennwort' in B.inner_text(): break
            pg.wait_for_timeout(150)
        pg.wait_for_timeout(150)
    def done(): pg.evaluate("onNfc({ev:'tag',mode:'write',written:500,type:'NTAG216',cap:868,uid:'04'})")
    def read(x): pg.evaluate("()=>{nfcMode('read')}"); pg.evaluate("b=>onNfc({ev:'tag',mode:'read',ndef:b,type:'NTAG216',cap:868,uid:'04',techs:'NfcA',formatted:true,ro:false})",x); pg.wait_for_timeout(1600)
    pg.click('.tiles >> text=NFC schreiben'); chk('ohne Eintrag kein Kasten',C.count()==0)
    pg.evaluate("v=>{recs=[{rec:Core.rec.text('Geheimer Text äöü'),title:'Text',sub:''},{rec:Core.rec.mime('text/vcard',Core.utf8(v)),title:'Kontakt',sub:''},{rec:Core.rec.mime('image/png',new Uint8Array([137,80,1,2,255,0,7])),title:'Bild',sub:''}];drawNfc()}",vc)
    write(); chk('ohne Häkchen wie bisher offen',texts(last()[1])[0]=='Geheimer Text äöü'); B.get_by_role('button',name='Abbrechen').click(); chk('Kasten im Standard da',C.is_visible() and not C.is_checked())
    C.check(); chk('Größe wird geschätzt','Verschlüsselt höchstens etwa' in B.inner_text()); write(); chk('ohne Kennwort wird nichts scharf','Bitte ein Kennwort' in B.inner_text() and last()[0]=='idle',last()); K.fill(PW); pg.screenshot(path=O+'nfckrypto.png'); write(); x=last(); t=texts(x[1]); chk('drei verschlüsselte Einträge',x[0]=='write' and len(t)==3 and all(y.startswith('-----BEGIN PGP MESSAGE') for y in t) and 'verschlüsselt geschrieben' in B.inner_text(),t)
    raw=pg.evaluate("b=>Core.latin1(Core.b64dec(b))",x[1]); chk('kein Klartext auf dem Chip',not any(w in raw for w in('Geheim','VCARD:','170123','Kontakt','rg M')))
    out=[gpg(['-d'],y.encode())[0] for y in t]; chk('GnuPG liest die Einträge vom Chip',out==['Geheimer Text äöü'.encode(),vc.encode(),bytes([137,80,1,2,255,0,7])],out)
    done(); chk('geschrieben','Geschrieben und gegengelesen' in B.inner_text()); B.get_by_role('button',name='Nächsten Chip beschreiben').click(); chk('zweiter Chip bekommt dasselbe',last()==x); done()
    read(x[1]); ks=pg.locator('#nfcbody >> css=input[type=password]'); chk('Lesen fragt nach Kennwort',ks.count()==3)
    for i in range(3): ks.nth(0).fill(PW); ks.nth(0).press('Enter'); pg.wait_for_timeout(1500)
    s=B.inner_text(); chk('alles wieder da','Geheimer Text äöü' in s and 'Jörg Müller' in s and 'Inhalt.png' in s,s[:900])
    pg.evaluate("()=>{V.m=2;V.pw='Weiche Nebel Kupfer 7'}"); read(x[1]); s=B.inner_text(); chk('mit Automatik öffnet sich alles','Geheimer Text äöü' in s and 'Jörg Müller' in s and 'Inhalt.png' in s)
    nfcp=pg.evaluate("t=>{toNfc(t)}",t[0]); chk('schon Verschlüsseltes nicht noch einmal',C.count()==0); write(); chk('bleibt gleich',texts(last()[1])==[t[0]]); B.get_by_role('button',name='Abbrechen').click()
    pg.evaluate("()=>{npg={on:false,pw:'',show:false,busy:false};recs=[{rec:Core.rec.uri('https://www.example.com/geheim'),title:'Adresse',sub:''}];drawNfc()}"); C.check(); chk('gemerktes Kennwort eingetragen',K.input_value()==PW and K.get_attribute('type')=='password'); write(); read(last()[1]); chk('Adresse verschlüsselt und zurück','https://www.example.com/geheim' in B.inner_text() and 'example' not in pg.evaluate("b=>Core.latin1(Core.b64dec(b))",pg.evaluate("M.filter(m=>m[0]=='write').at(-1)[1]")))
    pg.evaluate("()=>nfcMode('write')"); B.get_by_role('button',name='Vorschlagen').click(); chk('Vorschlag überschreibt das gemerkte nicht',len(K.input_value())==29 and pg.evaluate('V.pw')==PW); write(); chk('erst beim Schreiben',pg.evaluate('V.pw')!=PW)
    pg.click('nav [data-p=home]'); chk('Seite verlassen: nicht mehr scharf',last()[0]=='read'); pg.click('.tiles >> text=NFC lesen'); pg.evaluate("b=>onNfc({ev:'tag',mode:'read',ndef:b,type:'NTAG216',cap:868,uid:'05',techs:'NfcA',formatted:true,ro:false})",pg.evaluate("Core.b64enc(Core.buildNdef([Core.rec.text('Anderer Chip')]))")); B.get_by_role('button',name='Inhalt auf anderen Chip kopieren').click(); chk('Kopieren schreibt nicht sofort und nicht den alten Inhalt',last()[0]=='idle' and 'Jetzt den Chip' not in B.inner_text() and C.is_visible()); pg.click('nav [data-p=home]'); pg.click('.tiles >> text=NFC schreiben'); chk('Einträge bleiben beim Seitenwechsel','Text' in B.inner_text() and last()[0]=='idle')
    pg.evaluate("()=>{V.m=0;V.pw='';npg={on:false,pw:'',show:false,busy:false};recs=[{rec:Core.rec.text('Test Test'),title:'Text',sub:''}];drawNfc()}"); C.check(); K.fill(PW); write(); n=len(base64.b64decode(last()[1])); chk('„Test Test“ unter 160 Byte',n<160,n); print('       „Test Test“ verschlüsselt auf dem Chip:',n,'Byte')
    read(last()[1]); chk('Textblock für andere Apps','-----BEGIN PGP MESSAGE-----' in pg.locator('#nfcbody details').first.text_content())
    a=pg.evaluate("([t,k])=>Pgp.encrypt({text:t},k)",['Alte Karte',PW]); read(pg.evaluate("t=>Core.b64enc(Core.buildNdef([Core.rec.text(t)]))",a)); K2=pg.locator('#nfcbody >> css=input[type=password]'); K2.fill(PW); K2.press('Enter'); pg.wait_for_timeout(1500); chk('Karten aus Version 0.9 bleiben lesbar','Alte Karte' in B.inner_text())
    a,e=gpg(['--armor','--symmetric'],'Von GnuPG'.encode()); pg.evaluate("t=>toNfc(t)",a.decode()); write(); chk('Block mit Prüfsumme von GnuPG',gpg(['-d'],texts(last()[1])[0].encode())[0]==b'Von GnuPG',e)
    chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
