"""Ablage: aufheben, wiederverwenden, bearbeiten, Kennwort. Der Schlüsselspeicher von Android ist hier nur nachgebildet."""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8142),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
VC='BEGIN:VCARD\nVERSION:4.0\nN:Muster;Erika\nFN:Erika Muster\nADR;TYPE=Büro:;;Weg 1\\n88000 Ort\nURL:https://a.de\nEND:VCARD\n'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':384,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.ok=true;window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){},save(...a){window.gesp=a},share:()=>true,advanced:()=>false,setAdvanced(){},pwMode:()=>0,pwShow:()=>false,boxLoad:()=>sessionStorage.box||'',boxSave(s){if(ok)sessionStorage.box=s;return ok}}")
    def start(): pg.goto('http://127.0.0.1:8142/index.html'); pg.wait_for_selector('body[data-ready]',timeout=20000)
    P=pg.locator('#p-box'); D=pg.locator('dialog'); raw=lambda: pg.evaluate("sessionStorage.box||''"); btn=lambda l,n: l.get_by_role('button',name=n,exact=True).click(); w=lambda t=250: pg.wait_for_timeout(t)
    box=lambda: (pg.click('nav [data-p=home]'),pg.click('.tiles >> text=Ablage'),w())
    start(); pg.screenshot(path=O+'ablage_start.png'); box(); chk('leer mit Erklärung','Noch leer' in P.inner_text() and raw()==''); chk('Start bleibt markiert',pg.locator('nav button.on').inner_text()=='Start')
    pg.evaluate("v=>{nmode='read';go('nfc');nres={type:'NTAG216',uid:'1',cap:868,formatted:true,techs:'Ndef',bytes:new Uint8Array(9),recs:[Core.rec.mime('text/vcard',Core.utf8(v)),Core.rec.text('Zweiter')]};drawNfc()}",VC)
    chk('Lesen allein speichert nichts',raw()==''); btn(pg.locator('#nfcbody'),'In Ablage'); chk('Name vorgeschlagen',D.get_by_label('Name').input_value()=='Erika Muster'); D.get_by_label('Name').fill('Notfall kurz'); btn(D,'Speichern'); w(); chk('gespeichert','Notfall kurz' in raw())
    pg.evaluate("()=>{go('scan');stopCam();shown=true;$('#scanres').replaceChildren(resultCard({bytes:Core.utf8('https://b.de/x'),text:'https://b.de/x',format:'QRCode',symbologyIdentifier:']Q1',ecLevel:'M'}))}"); btn(pg.locator('#scanres'),'In Ablage'); btn(D,'Speichern'); w()
    start(); box(); chk('nach Neustart beide da',P.locator('.item').count()==2 and '2 Einträge' in P.inner_text() and 'https://b.de/x' in P.inner_text(),P.inner_text()); pg.screenshot(path=O+'ablage_liste.png')
    P.get_by_role('button',name='Notfall kurz öffnen').click(); w(); chk('Inhalt zu sehen','88000 Ort' in P.inner_text() and 'Zweiter' in P.inner_text()); pg.screenshot(path=O+'ablage_eintrag.png',full_page=True)
    btn(P,'Bearbeiten'); chk('Bearbeiten führt zurück in die Ablage',D.get_by_role('button',name='Übernehmen').count()==1 and D.get_by_role('button',name='Als QR-Code').count()==0); D.locator('[data-g=urls] input[type=url]').fill('a.de'); btn(D,'Übernehmen'); w()
    chk('Änderung gespeichert, zweiter Eintrag noch da','URL:a.de' in pg.evaluate("Core.decodeText(Core.parseNdef(Core.b64dec(JSON.parse(sessionStorage.box).items[1].nd))[0].payload)") and 'Zweiter' in P.inner_text())
    btn(P,'Umbenennen'); D.get_by_label('Name').fill('Notfall neu'); btn(D,'Speichern'); w(); chk('umbenannt','Notfall neu' in P.inner_text() and 'Notfall neu' in raw())
    btn(P,'Auf Chip schreiben'); chk('Schreibliste gefüllt',pg.evaluate("page==='nfc'&&nmode==='write'&&recs.length===2&&Core.decodeText(recs[0].rec.payload)")==VC.replace('https://a.de','a.de')); chk('dort auch „In Ablage“',pg.locator('#nfcbody').get_by_role('button',name='In Ablage').count()==1)
    box(); P.get_by_role('button',name='https://b.de/x öffnen').click(); btn(P,'Auf Chip schreiben'); chk('Text aus QR-Code wird Adresse',pg.evaluate("recs.length===1&&recs[0].title")=='Internetadresse',pg.evaluate("recs[0].title"))
    box(); P.locator('.item button').first.click(); chk('Zurück: erst Liste, dann Start',pg.evaluate("onBack()&&page==='box'") and P.locator('.item').count()==2 and pg.evaluate("onBack()&&page==='home'"))
    # Kennwort
    box(); P.get_by_label('Mit Kennwort schützen').check(); D.get_by_label('Kennwort',exact=True).fill('kurz'); btn(D,'Schützen'); chk('zu kurz abgelehnt','8 Zeichen' in D.inner_text()); D.get_by_label('Kennwort',exact=True).fill('Laterne Dachs'); D.get_by_label('Noch einmal').fill('anders ganz'); btn(D,'Schützen'); chk('Vertipper bemerkt','verschieden' in D.inner_text())
    D.get_by_label('Noch einmal').fill('Laterne Dachs'); btn(D,'Schützen'); w(2500); chk('jetzt verschlüsselt',raw().startswith('PGP:') and P.get_by_label('Mit Kennwort schützen').is_checked()); start(); box(); chk('nach Neustart zu','geschützt' in P.inner_text() and P.locator('.item').count()==0 and 'Notfall' not in P.inner_text())
    pg.evaluate("()=>{go('scan');stopCam();shown=true;$('#scanres').replaceChildren(resultCard({bytes:Core.utf8('Drittes'),text:'Drittes',format:'QRCode',symbologyIdentifier:']Q1',ecLevel:'M'}))}"); btn(pg.locator('#scanres'),'In Ablage'); D.get_by_label('Kennwort der Ablage').fill('falsch falsch'); btn(D,'Öffnen'); w(2500); chk('falsches Kennwort','stimmt nicht' in D.inner_text())
    D.get_by_label('Kennwort der Ablage').fill('Laterne Dachs'); btn(D,'Öffnen'); w(2500); btn(D,'Speichern'); w(2500); box(); chk('Ablegen bei geschützter Ablage',P.locator('.item').count()==3 and raw().startswith('PGP:'))
    pg.evaluate("()=>{const t=Date.now;Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));Date.now=()=>t()+61000;Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'));Date.now=t}"); chk('schließt sich nach einer Minute im Hintergrund',P.locator('.item').count()==0 and 'geschützt' in P.inner_text())
    btn(P,'Öffnen'); D.get_by_label('Kennwort der Ablage').fill('Laterne Dachs'); btn(D,'Öffnen'); w(2500); btn(P,'Jetzt abschließen'); chk('von Hand abschließen',P.locator('.item').count()==0); btn(P,'Öffnen'); D.get_by_label('Kennwort der Ablage').fill('Laterne Dachs'); btn(D,'Öffnen'); w(2500); P.get_by_label('Mit Kennwort schützen').uncheck(); w(600); chk('Schutz wieder aus',raw().startswith('{') and P.locator('.item').count()==3)
    # Sichern und wiederherstellen
    P.locator('.item button').first.click(); chk('Dateiname aus dem Eintrag',pg.evaluate("Box.fname()")=='Drittes'); btn(P,'Umbenennen'); D.get_by_label('Name').fill('a/b: "c"?'); btn(D,'Speichern'); w(); btn(P,'Speichern'); w(); chk('ohne verbotene Zeichen',pg.evaluate('gesp[0]')=='a_b_ _c__.txt',pg.evaluate('gesp[0]')); btn(P,'Zurück zur Liste'); chk('sonst „Inhalt“',pg.evaluate("Box.fname()")=='Inhalt')
    vor=pg.evaluate("JSON.parse(sessionStorage.box).items.map(x=>[x.n,x.x||x.nd,x.t])"); btn(P,'Ablage sichern'); D.get_by_label('Kennwort',exact=True).fill('Sicher Kupfer'); D.get_by_label('Noch einmal').fill('Sicher Kupfer'); btn(D,'Sichern'); w(2500)
    nm,dat=pg.evaluate("[gesp[0],atob(gesp[2])]"); chk('Sicherung verschlüsselt, mit Datum',nm.startswith('Ablage 20') and nm.endswith('.pgp') and dat.startswith('-----BEGIN PGP MESSAGE-----') and 'Notfall' not in dat,nm); open('/tmp/sich.pgp','w').write(dat); open('/tmp/fremd.txt','w').write('nur Text')
    open('/tmp/fremd.pgp','w').write(pg.evaluate("Pgp.encrypt({text:'geheim'},'Sicher Kupfer')")); open('/tmp/boese.pgp','w').write(pg.evaluate("""Pgp.encrypt({text:JSON.stringify({items:[{n:'gut <b>x</b>',x:'ok'},{n:5,x:'a'},null,{n:'kaputt',nd:'!!'},{n:'leer'}]})},'Sicher Kupfer')"""))
    def back(d,k=None):
        with pg.expect_file_chooser() as c: btn(P,'Wiederherstellen')
        c.value.set_files(d); w()
        if k: D.get_by_label('Kennwort der Sicherung').fill(k); btn(D,'Wiederherstellen'); w(2500)
    back('/tmp/sich.pgp','Sicher Kupfer'); chk('schon Vorhandenes nicht doppelt',P.locator('.item').count()==3 and '3 schon vorhanden' in pg.inner_text('#toast'),pg.inner_text('#toast')); btn(P,'Alles löschen'); btn(D,'Alles löschen'); w()
    back('/tmp/sich.pgp','falsch falsch'); chk('falsches Kennwort','stimmt nicht' in D.inner_text()); btn(D,'Abbrechen'); back('/tmp/sich.pgp','Sicher Kupfer'); chk('alles wieder da',sorted(pg.evaluate("JSON.parse(sessionStorage.box).items.map(x=>[x.n,x.x||x.nd,x.t])"))==sorted(vor))
    P.get_by_label('Mit Kennwort schützen').check(); D.get_by_label('Kennwort',exact=True).fill('Laterne Dachs'); D.get_by_label('Noch einmal').fill('Laterne Dachs'); btn(D,'Schützen'); w(2500)
    with pg.expect_file_chooser() as c: btn(P,'Wiederherstellen')
    pg.evaluate("()=>{const t=Date.now;Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));Date.now=()=>t()+61000;Object.defineProperty(document,'hidden',{value:false,configurable:true});document.dispatchEvent(new Event('visibilitychange'));Date.now=t}")
    c.value.set_files('/tmp/sich.pgp'); w(); chk('Ablage inzwischen zu: fragt erst nach ihrem Kennwort','Kennwort der Ablage' in D.inner_text(),D.inner_text()); D.get_by_label('Kennwort der Ablage').fill('Laterne Dachs'); btn(D,'Öffnen'); w(2500); D.get_by_label('Kennwort der Sicherung').fill('Sicher Kupfer'); btn(D,'Wiederherstellen'); w(3500); chk('danach geht es weiter',P.locator('.item').count()==3 and 'schon vorhanden' in pg.inner_text('#toast') or raw().startswith('PGP:')); P.get_by_label('Mit Kennwort schützen').uncheck(); w(600)
    back('/tmp/fremd.txt'); chk('fremde Datei abgelehnt','keine Sicherung' in D.inner_text()); btn(D,'Schließen'); back('/tmp/fremd.pgp','Sicher Kupfer'); chk('fremde PGP-Datei abgelehnt','keine Sicherung' in D.inner_text()); btn(D,'Abbrechen')
    back('/tmp/boese.pgp','Sicher Kupfer'); chk('nur gültige Einträge übernommen',P.locator('.item').count()==4 and '4 unlesbar' in pg.inner_text('#toast') and P.locator('.item b').count()==0,pg.inner_text('#toast')); P.get_by_role('button',name='gut <b>x</b> öffnen').click(); btn(P,'Löschen'); btn(D,'Löschen'); w(); pg.screenshot(path=O+'ablage_sichern.png')
    # Fehlerfälle
    pg.evaluate('ok=false'); P.locator('.item button').first.click(); btn(P,'Löschen'); btn(D,'Löschen'); w(); chk('Speichern scheitert: nichts verloren',pg.evaluate('JSON.parse(sessionStorage.box).items.length')==3 and 'nicht geklappt' in pg.inner_text('#toast')); pg.evaluate('ok=true'); btn(P,'Löschen'); btn(D,'Löschen'); w(); chk('einzeln löschen',P.locator('.item').count()==2)
    btn(P,'Alles löschen'); btn(D,'Alles löschen'); w(); chk('alles löschen',raw()=='' and 'Noch leer' in P.inner_text()); pg.evaluate("sessionStorage.box='!'"); start(); box(); chk('unlesbare Ablage: Hinweis, bleibt unangetastet','nicht öffnen' in P.inner_text() and raw()=='!')
    pg.set_viewport_size({'width':320,'height':640}); chk('schmaler Bildschirm',pg.evaluate('document.documentElement.scrollWidth')<=320); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
