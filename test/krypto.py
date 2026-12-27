"""Verschlüsselte Codes: Oberfläche, Gegenprobe mit GnuPG in beide Richtungen, falsches Kennwort, Veränderung, mehrere Codes, Dateien, NFC."""
import os,subprocess,threading,http.server,tempfile
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8129),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
G=tempfile.mkdtemp(); os.chmod(G,0o700)
def gpg(a,inp): r=subprocess.run(['gpg','--homedir',G,'--batch','--yes','--pinentry-mode','loopback']+a,input=inp,capture_output=True); return r.stdout,r.stderr.decode()
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
PW='Bahnhof-Übung 42 grün'; READ="async()=>{let l;const c=new Core.Collector();for(const r of parts){const q=(await readImg(new ImageData(r.rgba,r.w,r.h),{}))[0];if(parts.length<2)return q.text;l=c.add(q)}return l.done&&Core.decodeText(l.bytes)}"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':384,'height':1300}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.M=[];window.S=[];window.Native={nfcState:()=>'on',nfc(m,b){M.push([m,b])},incoming:()=>'',buzz(){},copy(t,s){S.push(['copy',t,s])},save(n,m,b){S.push(['save',n,m,b])},share(){return true},advanced:()=>true,setAdvanced(){}}"); pg.goto('http://127.0.0.1:8129/index.html'); pg.wait_for_selector('body[data-ready]')
    def ready():
        for _ in range(75):
            if pg.evaluate('parts.length')>0: return
            pg.wait_for_timeout(200)
        raise SystemExit('kein Code: '+pg.inner_text('#mkmsg'))
    msg=lambda: pg.inner_text('#mkmsg')
    pg.click('nav [data-p=make]'); T='Geheim: Grüße aus Köln, 5 € 🙂\nZweite Zeile'; pg.fill('#form textarea',T); pg.check('#pg-on'); pg.wait_for_timeout(300); chk('ohne Kennwort kein Code','Kennwort eingeben' in msg() and pg.evaluate('parts.length')==0)
    pg.fill('#pg-pw','kurz'); pg.wait_for_timeout(400); chk('schwaches Kennwort: Warnung','Kurz' in pg.inner_text('#pg-hint')); pg.fill('#pg-pw',PW); pg.wait_for_timeout(300); ready(); t=pg.evaluate(READ)
    chk('Code enthält nur Verschlüsseltes',t.startswith('-----BEGIN PGP MESSAGE-----') and 'Geheim' not in t); print('       Größe:',len(T.encode()),'->',len(t),'Byte'); pg.screenshot(path=O+'krypto1.png')
    out,e=gpg(['--passphrase',PW,'-d'],t.encode()); chk('GnuPG entschlüsselt unseren Code',out.decode()==T,e); i=gpg(['--list-packets','--passphrase',PW],t.encode())[0].decode(); chk('AES-256 mit Prüfsumme','cipher 9' in i and 'mdc_method' in i,i)
    c0=pg.evaluate("pgc.out"); pg.locator('#cols button').nth(1).click(); pg.wait_for_timeout(500); chk('Farbe ändert die Nachricht nicht',pg.evaluate("pgc.out")==c0 and pg.evaluate(READ)==t)
    def show(x): pg.evaluate("t=>{go('scan');stopCam();shown=true;$('#scanres').replaceChildren(resultCard({bytes:Core.utf8(t),text:t,format:'QRCode',symbologyIdentifier:']Q1',ecLevel:'M'}))}",x); pg.wait_for_timeout(500)
    R=pg.locator('#scanres'); show(t); chk('Lesen: fragt nach Kennwort','Verschlüsselte Nachricht' in R.inner_text() and R.get_by_label('Kennwort').is_visible() and 'Geheim' not in R.inner_text()); pg.screenshot(path=O+'krypto2.png')
    R.get_by_label('Kennwort').fill('falsch'); R.get_by_role('button',name='Entschlüsseln').click(); pg.wait_for_timeout(1500); chk('falsches Kennwort abgewiesen','stimmt nicht' in R.inner_text() and 'Geheim' not in R.inner_text(),R.inner_text())
    R.get_by_label('Kennwort').fill(PW); R.get_by_role('button',name='Entschlüsseln').click(); pg.wait_for_timeout(1500); chk('richtiges Kennwort: Inhalt da',T in R.inner_text(),R.inner_text()); R.get_by_role('button',name='Kopieren').click(); chk('Kopieren als geheim markiert',pg.evaluate("S.at(-1)")==['copy',T,True]); pg.screenshot(path=O+'krypto3.png')
    a,e=gpg(['--passphrase',PW,'--armor','--textmode','--symmetric','--compress-algo','zip'],T.encode()); show(a.decode()); R.get_by_label('Kennwort').fill(PW); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1500); chk('GnuPG im Textmodus',T in R.inner_text(),e+R.inner_text())
    a,e=gpg(['--passphrase',PW,'--armor','--symmetric','--cipher-algo','AES256'],T.encode()); show(a.decode()); R.get_by_label('Kennwort').fill(PW); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1500); chk('Nachricht von GnuPG wird gelesen',T in R.inner_text(),e+R.inner_text())
    l=t.split('\n'); k=next(i for i,z in enumerate(l) if z=='')+2; l[k]=('B' if l[k][5]=='A' else 'A').join([l[k][:5],l[k][6:]]); show('\n'.join(l)); F=R.get_by_label('Kennwort'); 
    if F.count(): F.fill(PW); F.press('Enter'); pg.wait_for_timeout(1500)
    chk('veränderte Nachricht abgewiesen','Geheim' not in R.inner_text() and ('verändert' in R.inner_text() or 'beschädigt' in R.inner_text()),R.inner_text())
    gpg(['--passphrase','','--quick-gen-key','test@beispiel.de','default','default','never'],b''); a,e=gpg(['--armor','--trust-model','always','-r','test@beispiel.de','-e'],T.encode()); show(a.decode()); chk('Nachricht für PGP-Schlüssel wird erklärt','PGPony' in R.inner_text() and R.get_by_label('Kennwort').count()==0,R.inner_text()+e)
    v='BEGIN:VCARD\r\nVERSION:3.0\r\nN:Müller;Jörg;;;\r\nFN:Jörg Müller\r\n'+''.join(f'TEL;TYPE=CELL:+49170{i:07d}\r\nNOTE:Eintrag {i} {os.urandom(30).hex()}\r\n' for i in range(90))+'END:VCARD\r\n'
    pg.evaluate("v=>{toMake(v)}",v); pg.wait_for_timeout(1500); ready(); big=pg.evaluate(READ); n=pg.evaluate('parts.length'); chk(f'großer Kontakt auf {n} Codes',n>1 and big.startswith('-----BEGIN')); out,e=gpg(['--passphrase',PW,'-d'],big.encode()); chk('GnuPG: Kontakt Byte für Byte gleich',out==v.encode(),e)
    show(big); R.get_by_label('Kennwort').fill(PW); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1500); chk('Kontakt entschlüsselt und übernehmbar','Jörg Müller' in R.inner_text() and R.get_by_role('button',name='In Kontakte übernehmen').is_visible(),R.inner_text()[:300])
    pg.click('nav [data-p=make]'); pg.click('#b-nfc'); pg.wait_for_timeout(300); pg.click('text=Auf Chip schreiben'); w=pg.evaluate("M.at(-1)"); chk('auf NFC geschrieben wird nur Verschlüsseltes',w[0]=='write' and 'PGP MESSAGE' in pg.evaluate("b=>Core.describe(Core.parseNdef(Core.b64dec(b))[0]).text",w[1]))
    pg.click('.seg [data-m=read]'); pg.evaluate("b=>onNfc({ev:'tag',mode:'read',ndef:b,type:'Typ 4',cap:7676,uid:'08',techs:'IsoDep',formatted:true,ro:false})",w[1]); pg.wait_for_timeout(600); K=pg.locator('#nfcbody'); K.get_by_label('Kennwort').fill(PW); K.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1500); chk('vom Chip gelesen und entschlüsselt','Jörg Müller' in K.inner_text(),K.inner_text()[:300])
    d=os.urandom(700); f=G+'/Bild ä.bin'; open(f,'wb').write(d); pg.click('nav [data-p=make]'); pg.select_option('#kind','file')
    with pg.expect_file_chooser() as fc: pg.click('#form button')
    fc.value.set_files(f); pg.wait_for_timeout(1500); ready(); t=pg.evaluate(READ); out,e=gpg(['--passphrase',PW,'-d'],t.encode()); chk('Datei: GnuPG liefert sie gleich',out==d,e); show(t); R.get_by_label('Kennwort').fill(PW); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1500); R.get_by_role('button',name='Speichern').first.click(); s=pg.evaluate("S.at(-1)"); import base64; chk('Datei mit Namen zurück',s[1]=='Bild ä.bin' and base64.b64decode(s[3])==d,s[:3])
    pg.click('nav [data-p=make]'); pg.click('#pg-sug'); x=pg.evaluate("Array.from({length:300},()=>Pgp.suggest())"); chk('Vorschlag: lang, sichtbar, nie gleich',len(set(x))==300 and all(len(y)==29 for y in x) and pg.get_attribute('#pg-pw','type')=='text' and pg.evaluate("Pgp.weak($('#pg-pw').value)")=='')
    W=lambda x: pg.evaluate("x=>Pgp.weak(x)",x); chk('Bahnhof12345 gewarnt',W('Bahnhof12345')!='' and W('Sommerurlaub2026!')!=''); chk('gute Kennwörter ohne Warnung',W('Laterne Kupfer Dachs Weiche')=='' and W(PW)=='' and all(W(y)=='' for y in x),[y for y in x if W(y)][:3])
    s0=pg.input_value('#pg-pw'); pg.wait_for_timeout(600); ready(); t=pg.evaluate(READ)
    for nm,v in (('klein',s0.lower()),('ohne Bindestriche',s0.replace('-','')),('klein mit Leerzeichen',' '+s0.lower().replace('-',' ')+' ')):
        show(t); R.get_by_label('Kennwort').fill(v); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(1800); chk('Vorschlag '+nm+' getippt','Entschlüsselt' in R.inner_text(),R.inner_text()[:200])
    show(t); R.get_by_label('Kennwort').fill(s0[:-1].lower()+('a' if s0[-1]!='A' else 'b')); R.get_by_label('Kennwort').press('Enter'); pg.wait_for_timeout(2000); chk('ein falsches Zeichen: abgewiesen','stimmt nicht' in R.inner_text()); chk('eigene Kennwörter bleiben streng',pg.evaluate("Pgp.tidy('Laterne Kupfer')+Pgp.tidy('bahnhof-übung')")=='')
    pg.click('nav [data-p=make]'); pg.uncheck('#pg-on'); pg.wait_for_timeout(300); chk('aus: Kennwort gelöscht',pg.input_value('#pg-pw')=='' and not pg.is_visible('#b-nfc')); pg.uncheck('#adv'); chk('einfache Ansicht ohne Verschlüsselung',not pg.is_visible('#pgw')); chk('keine Skriptfehler',not er,er); b.close()
subprocess.run(['gpgconf','--homedir',G,'--kill','all'])
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
