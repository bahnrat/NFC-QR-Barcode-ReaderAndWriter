# Kontakt von Hand anlegen, als QR-Code und für NFC
import os,base64,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S=ROOT+'/build/shots/'; os.makedirs(S,exist_ok=True); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8132),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':832},device_scale_factor=2); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.calls=[];window.Native={nfcState:()=>'on',nfc(m,d){calls.push([m,d])},incoming:()=>'',buzz(){},copy(){},save(n,m,d){calls.push(['save',n,d])},openUri(){return true}}"); pg.goto('http://127.0.0.1:8132/index.html'); pg.wait_for_selector('body[data-ready]')
    pg.click('nav [data-p=make]'); pg.select_option('#kind','contact'); f=pg.locator('#form')
    f.get_by_label('Vorname').fill('Jörg'); f.get_by_label('Nachname').fill('Muster'); f.get_by_label('Firma').fill('Musterfirma')
    pg.locator('[data-g=tels] input[type=tel]').fill('+49 170 1'); pg.locator('[data-g=mails] input[type=email]').fill('joerg@beispiel.de')
    for g in ('Anschrift','Anschrift','Anschrift','Telefonnummer','Webadresse'): f.get_by_role('button',name='+ '+g).click()
    for i,(st,o) in enumerate((('Weg 1','Ulm'),('Weg 2','Berlin'),('Weg 3','Kiel'))):
        a=pg.locator('[data-g=adrs]').nth(i); a.get_by_label('Straße').fill(st); a.get_by_label('Ort').fill(o)
    a=pg.locator('[data-g=adrs]').nth(2); print('Art 3:',a.locator('select').input_value()); a.get_by_role('textbox',name='Eigener Name').fill('Ferienhaus'); pg.wait_for_timeout(400)
    a.scroll_into_view_if_needed(); pg.screenshot(path=S+'k1.png'); print(pg.inner_text('#form .meta'),'|',pg.inner_text('#mkinfo'),'| hidden:',pg.locator('[data-g=adrs]').nth(0).get_by_role('textbox',name='Eigener Name').is_visible())
    pg.evaluate("document.querySelector('main').scrollTop=0"); pg.screenshot(path=S+'k0.png')
    f.get_by_role('button',name='Als VCF speichern').click(); s=pg.evaluate("calls.filter(c=>c[0]=='save').pop()"); print(s[1]); print(base64.b64decode(s[2]).decode())
    pg.click('nav [data-p=nfc]'); pg.click('.seg [data-m=write]'); pg.click('text=Eintrag hinzufügen'); d=pg.locator('dialog'); print('Übernommen:',d.get_by_label('Vorname').input_value(), d.locator('[data-g=adrs]').count()); pg.screenshot(path=S+'k2.png')
    d.get_by_role('button',name='Hinzufügen',exact=True).click(); print(pg.inner_text('#nfcbody').split('\n')[1:4])
    pg.click('text=Eintrag hinzufügen'); d.get_by_role('button',name='Leeren').click(); d.get_by_role('button',name='Wirklich').click(); print('geleert:',repr(d.get_by_label('Vorname').input_value()),d.locator('.grp').count(),'Breite',pg.evaluate("document.documentElement.scrollWidth"),er); b.close()
