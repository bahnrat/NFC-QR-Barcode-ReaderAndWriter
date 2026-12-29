import os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import asyncio,sys,os,base64,json,http.server,threading,functools
from playwright.sync_api import sync_playwright
os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8123),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
MOCK="""window.calls=[];window.Native={advanced:()=>true,nfcState:()=>'on',nfc:(m,b)=>calls.push([m,b]),incoming:()=>'',buzz(){},copy(t){calls.push(['copy',t])},share(n,m,b,v){calls.push(['share',n,m,b]);return true},save(n,m,b){calls.push(['save',n,m,b])},openUri(u){calls.push(['open',u]);return true},nfcSettings(){},appSettings(){}};"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
    for scheme in ('light','dark'):
        c=b.new_context(locale='de-DE',viewport={'width':384,'height':832},device_scale_factor=2,color_scheme=scheme); pg=c.new_page(); errs=[]
        pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(MOCK); pg.goto('http://127.0.0.1:8123/index.html'); pg.wait_for_selector('body[data-ready]',timeout=20000); pg.wait_for_timeout(800)
        pg.screenshot(path=O+scheme+'-1scan.png')
        pg.click('nav [data-p=make]'); pg.fill('#form textarea','Grüße aus Göttingen 🙂'); pg.wait_for_timeout(400); pg.screenshot(path=O+scheme+'-2make.png')
        if scheme=='light':
            r=pg.evaluate("""()=>{const out=[];for(const [g,l] of SYMS)for(const s of l){setSym(s.id);if(!cur.ex&&!cur.data){const t=document.querySelector('#form textarea,#form input');if(t)t.value='NFC QR Barcode 123';make()}out.push([s.id,s.n,document.querySelector('#mkmsg').textContent,parts.length,parts[0]&&parts[0].warn])}return out}""")
            print('Codearten',len(r),'Fehler:',[x for x in r if not x[3]]); print('Hinweise:',[x for x in r if x[4]])
            pg.evaluate("setSym(58,'text')")
            # große VCF
            vcf='BEGIN:VCARD\r\nVERSION:3.0\r\nN:Muster;Jörg;;;\r\nFN:Jörg Muster\r\nTEL;TYPE=CELL:+4915112345\r\nPHOTO;ENCODING=b;TYPE=JPEG:'+'\r\n '.join(['QUJD'*18]*110)+'\r\nEND:VCARD\r\n'
            open('/tmp/g.vcf','w',newline='').write(vcf)
            pg.select_option('#kind','vcf')
            with pg.expect_file_chooser() as f: pg.click('#form button')
            f.value.set_files('/tmp/g.vcf'); pg.wait_for_timeout(1500); pg.locator('#paper').scroll_into_view_if_needed(); pg.screenshot(path=O+'3vcf.png'); print('VCF Teile',pg.inner_text('#pg-t'),pg.inner_text('#mkinfo'))
            # Blatt speichern und als Bild wieder einlesen
            pg.click("#b-sheet"); [pg.wait_for_timeout(250) for _ in range(80) if not pg.evaluate("calls.some(c=>c[0]=='save')")]; s=pg.evaluate("calls.filter(c=>c[0]=='save').pop()"); open('/tmp/blatt.png','wb').write(base64.b64decode(s[3]))
            for x in ('svg','eps','png','share'):
                pg.click(f'#mkact [data-x={x}]'); pg.wait_for_timeout(400); s=pg.evaluate("calls.filter(c=>c[0]!='nfc').pop()"); d=base64.b64decode(s[3]); print(x,s[1],len(d),d[:12])
            pg.locator('#opts summary').click(); pg.wait_for_timeout(200); pg.locator('#opts').scroll_into_view_if_needed(); pg.evaluate("document.querySelector('main').scrollTop=1200"); pg.screenshot(path=O+'4opts.png')
            pg.click('nav [data-p=scan]')
            with pg.expect_file_chooser() as f: pg.click('#b-img')
            f.value.set_files('/tmp/blatt.png'); pg.wait_for_timeout(3000); print('Zurückgelesen:',pg.inner_text('#scanres')[:200].replace('\n',' | ')); pg.evaluate("document.querySelector('.res details').open=true"); pg.screenshot(path=O+'5res.png')
            same=pg.evaluate("()=>{document.querySelectorAll('.res button').forEach(b=>b.textContent=='Speichern'&&b.click());return atob(calls.filter(c=>c[0]=='save').pop()[3])}"); print('VCF identisch:',same.encode('latin1')==vcf.encode())
            # NFC
            pg.click('.res >> text=Auf NFC'); pg.wait_for_timeout(300); pg.screenshot(path=O+'6nfcw.png'); pg.click('text=Auf Chip schreiben'); pg.wait_for_timeout(200)
            w=pg.evaluate("calls.filter(c=>c[0]=='write').pop()[1]"); print('NDEF',len(base64.b64decode(w)))
            pg.evaluate("onNfc({ev:'begin',mode:'write'});onNfc({ev:'prog',done:4096,total:8200})"); pg.screenshot(path=O+'7nfcp.png')
            pg.evaluate("w=>{onNfc({ev:'tag',mode:'write',written:8200,type:'Typ 5 (ISO 15693)',cap:8180})}",w); pg.wait_for_timeout(100); print(pg.inner_text('#nfcbody')[:120])
            pg.click('.seg [data-m=read]'); pg.evaluate("w=>onNfc({ev:'tag',mode:'read',ndef:w,type:'Typ 5 (ISO 15693)',cap:8180,uid:'E0:02:26:00:11:22:33:44',techs:'NfcV, Ndef',formatted:true,ro:false,raw:true})",w); pg.wait_for_timeout(200); pg.screenshot(path=O+'8nfcr.png')
            pg.evaluate("onNfc({ev:'tag',mode:'read',ndef:'',type:'NTAG216',cap:868,uid:'04:00',techs:'NfcA',formatted:true,ro:false})"); print('leer:',pg.inner_text('#nfcbody').split('\n')[-9:])
            pg.evaluate("nres=null;nfcMode('write');recs=[];drawNfc()"); pg.click('text=Eintrag hinzufügen'); pg.select_option('dialog select','wifi'); pg.wait_for_timeout(200); pg.screenshot(path=O+'9add.png')
            pg.evaluate("dlg.close()"); print('ueberlauf',pg.evaluate("document.documentElement.scrollWidth"))
        print(scheme,'Konsole:',errs)
    b.close()
