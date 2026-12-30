"""Englische Oberfläche: nichts Deutsches übrig, nichts läuft über; Umschalten; Meldungen aus dem Java-Teil"""
import os,re,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8144),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
DE=re.compile(r'[äöüßÄÖÜ„]|\b(und|oder|nicht|eine?r?|der|die|das|mit|auf|von|für|ist|sind|Kennwort|Inhalt|Datei|lesen|Karte|Fehler\w*|Breite|Zeilen|Stufe|Muster|Automatisch|Ohne|ohne)\b')
VC='BEGIN:VCARD\nVERSION:3.0\nN:Miller;Eve\nFN:Eve Miller\nTEL;TYPE=CELL:1\nTEL;TYPE=WORK,FAX:2\nADR;TYPE=HOME:;;Way 1;Town;;1;UK\nEND:VCARD\n'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='en-US',viewport={'width':384,'height':900}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.Native={lang:()=>sessionStorage.l||'',setLang(v){sessionStorage.l=v},nfcState:()=>'on',nfc(){},nfcLog:()=>'',incoming:()=>'',buzz(){},copy(){},save(...a){window.gesp=a},share(){return true},addContact(n,j){window.kon=JSON.parse(j);return true},advanced:()=>true,setAdvanced(){},pwMode:()=>0,setPwMode(){},pwSave(){return true},pwLoad:()=>'',pwClear(){},pwShow:()=>false,setPwShow(){},boxLoad:()=>sessionStorage.box||'',boxSave(s){sessionStorage.box=s;return true}}")
    pg.goto('http://127.0.0.1:8144/index.html'); pg.wait_for_selector('body[data-ready]',timeout=20000); seen={}
    def look(w,sel='body'):
        t=pg.evaluate("s=>{const e=document.querySelector(s);return e.innerText+'\\n'+[...e.querySelectorAll('option')].map(o=>o.textContent).join('\\n')+'\\n'+[...e.querySelectorAll('[aria-label]')].map(o=>o.getAttribute('aria-label')).join('\\n')}",sel)
        for l in t.split('\n'):
            if DE.search(l) and not re.search(r'Baden-W|ÖBB|Robin Stuart|Théophile',l): seen.setdefault(l.strip(),w)
        if pg.evaluate('document.documentElement.scrollWidth')>384: seen.setdefault('ÜBERLAUF '+w,w)
    look('home'); pg.screenshot(path=O+'en_start.png'); chk('englisch, weil das Handy englisch ist','Scan' in pg.inner_text('nav') and pg.evaluate("document.documentElement.lang")=='en')
    pg.click('nav [data-p=make]')
    for k in pg.evaluate("[...document.querySelectorAll('#kind option')].map(o=>o.value)"): pg.select_option('#kind',k); pg.wait_for_timeout(60); look('kind '+k)
    pg.evaluate("$('#opts').open=true")
    for s in pg.evaluate("[...document.querySelectorAll('#sym option')].map(o=>o.value)"): pg.select_option('#sym',s); pg.wait_for_timeout(15); look('sym '+s)
    pg.select_option('#sym','58'); pg.select_option('#kind','contact'); pg.fill('#form input >> nth=0','Eve'); pg.wait_for_timeout(600); look('contact'); pg.screenshot(path=O+'en_make.png')
    pg.select_option('#kind','text'); pg.fill('#form textarea','x'*6000); pg.wait_for_timeout(1500); look('viele Codes'); pg.click('#mkact [data-x=share]'); look('Teilen'); pg.click('.fmt [data-f=pdf]'); look('PDF teilen'); pg.evaluate('closeDlg()'); pg.click('#mkact [data-x=print]'); look('Drucken'); pg.evaluate("document.querySelector('.cal').open=true"); look('Maß'); pg.get_by_label('Measured length in mm').fill('145'); look('Maß 145'); pg.get_by_label('Measured length in mm').fill('9'); look('Maß 9'); pg.get_by_label('Measured length in mm').fill(''); pg.evaluate('Druck.ruler()'); pg.locator('dialog input').nth(0).fill('20'); look('Drucken fein'); pg.locator('dialog input').nth(1).fill('400'); look('Drucken viele'); pg.locator('dialog input').nth(0).fill('1'); look('Drucken Fehler'); pg.evaluate('closeDlg()')
    pg.evaluate("v=>{nmode='read';go('nfc');nres={type:Lang.msg('Typ 2 (Ultralight oder NTAG)'),uid:'1',cap:868,formatted:true,ro:true,pw:true,techs:'Ndef',bytes:new Uint8Array(9),recs:[Core.rec.mime('text/vcard',Core.utf8(v)),Core.rec.text('Second'),Core.rec.uri('https://a.de')]};drawNfc()}",VC); look('chip'); pg.screenshot(path=O+'en_chip.png',full_page=True)
    pg.locator('#nfcbody').get_by_role('button',name='Add to contacts').click(); K={(x.get('data1'),x.get('data2'),x.get('data3')) for x in pg.evaluate('kon')}; chk('Kontaktarten für Android stimmen auch auf Englisch',('1','2',None) in K and ('2','4',None) in K,K)
    pg.locator('#nfcbody').get_by_role('button',name='To NFC database').click(); look('dlg'); pg.locator('dialog').get_by_role('button',name='Save').click(); pg.wait_for_timeout(300)
    pg.click('.seg [data-m=write]'); pg.wait_for_timeout(100); look('write'); pg.get_by_role('button',name='Add entry').click(); look('add'); pg.evaluate('closeDlg()'); pg.click('.seg [data-m=lock]'); look('lock'); pg.click('.seg [data-m=write]'); pg.click('.dbb'); look('box'); pg.screenshot(path=O+'en_box.png'); pg.locator('#p-box .item button').first.click(); look('box item'); pg.evaluate("Box.back()"); pg.get_by_label('Protect with a password').check(); look('protect'); pg.evaluate('closeDlg()')
    for e in ("{ev:'result',mode:'write',err:'x'}",): pass
    M=pg.evaluate("""['Der Inhalt ist zu groß: 900 Byte, auf den Chip passen 868 Byte.','Verbindung zum Chip verloren. Handy ruhig aufgelegt lassen und erneut anlegen.','Dieser Chip ist gesperrt. Er lässt sich lesen, aber nicht beschreiben, weil er schreibgeschützt oder mit einem Kennwort gesichert ist. Der bisherige Inhalt ist unverändert.','Sektor 7 lässt sich nicht lesen.','Tag was lost.'].map(Lang.msg)"""); chk('Java-Meldungen',M[0]=='The content is too large: 900 bytes, the tag holds 868 bytes.' and M[3]=='Sector 7 cannot be read.' and M[4]=='Tag was lost.' and not any(DE.search(x) for x in M),M)
    J=' '.join(open(ROOT+'/app/src/main/java/io/github/bahnrat/nfcqrbarcode/'+f,encoding='utf-8').read() for f in ('Nfc.java','TagIo.java','Classic.java')); miss=[]
    for m in re.findall(r'Exception\("([^"]+)"\)',J):
        r=pg.evaluate('Lang.msg',m) if False else pg.evaluate('m=>Lang.msg(m)',m)
        if DE.search(r): miss.append(m)
    chk('jede feste Java-Meldung übersetzt',not miss,miss)
    pg.click('nav [data-p=info]'); look('info'); pg.screenshot(path=O+'en_info.png',full_page=True); pg.get_by_role('button',name='Privacy policy').click(); pg.wait_for_timeout(300); look('privacy'); chk('Datenschutz auf Englisch','no internet access' in pg.inner_text('dialog')); pg.screenshot(path=O+'en_privacy.png'); pg.evaluate('closeDlg()'); pg.get_by_role('button',name='Legal notice').click(); pg.wait_for_timeout(300); chk('Impressum auf Englisch','Provider' in pg.inner_text('dialog')); pg.evaluate('closeDlg()')
    chk('nichts Deutsches übrig, nichts läuft über',not seen,'\n'+'\n'.join(f'   {w}: {l[:140]}' for l,w in list(seen.items())[:60])); chk('kein Text ohne Übersetzung',not pg.evaluate('[...Lang.miss]'),pg.evaluate('[...Lang.miss]'))
    pg.locator('#p-info select').select_option('de'); pg.wait_for_selector('body[data-ready]'); pg.wait_for_timeout(600); chk('auf Deutsch umgestellt','Scannen' in pg.inner_text('nav')); pg.click('nav [data-p=info]'); chk('Auswahl bleibt',pg.locator('#p-info select').input_value()=='de'); pg.get_by_role('button',name='Datenschutzerklärung').click(); pg.wait_for_timeout(300); chk('Datenschutz auf Deutsch','keinen Internetzugriff' in pg.inner_text('dialog')); pg.evaluate('closeDlg()')
    pg.locator('#p-info select').select_option(''); pg.wait_for_timeout(1200); chk('wieder wie das Handy','Scan' in pg.inner_text('nav') and 'Scannen' not in pg.inner_text('nav')); chk('keine Skriptfehler',not er,er)
    q=b.new_page(locale='fr-FR'); q.goto('http://127.0.0.1:8144/index.html'); q.wait_for_timeout(800); chk('andere Sprachen: Englisch','Home' in q.inner_text('nav')); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
