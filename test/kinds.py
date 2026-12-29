import os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import os,threading,http.server
from playwright.sync_api import sync_playwright
os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8127),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE'); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); pg.goto('http://127.0.0.1:8127/index.html'); pg.wait_for_selector('body[data-ready]')
    pg.evaluate('setAdv(true)')
    for n,k,ms in pg.evaluate("()=>SYMS.flatMap(([g,l])=>l.map(s=>{const t=performance.now();setSym(s.id);return [s.n,[...document.querySelector('#kind').options].map(o=>o.value),Math.round(performance.now()-t)]}))"):
        if len(k)>1 or k==['gs1']: print(n,ms,'ms:',' '.join(k))
    pg.evaluate("setSym(58,'vcf')"); pg.evaluate("setSym(57)"); print('Wechsel QR/VCF -> MaxiCode:',pg.input_value('#kind'),er); b.close()
