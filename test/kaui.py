import os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import os,json,threading,http.server
from playwright.sync_api import sync_playwright
ka=json.load(open(ROOT+'/build/ka.json')); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8126),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':1250},device_scale_factor=2); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){}}"); pg.goto('http://127.0.0.1:8126/index.html'); pg.wait_for_selector('body[data-ready]'); pg.click('nav [data-p=nfc]')
    pg.evaluate("ka=>onNfc({ev:'tag',mode:'read',ka,type:'eTicket-Chipkarte (VDV-KA)',uid:'04:11:22',techs:'IsoDep, NfcA',formatted:false})",ka); pg.wait_for_timeout(300); pg.screenshot(path=ROOT+'/build/shots/ka.png'); print('UI',er,'NDEF' in pg.inner_text('#nfcbody')); b.close()
