"""Knöpfe sinken beim Berühren sichtbar ein, auch bei sehr kurzem Tippen"""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8143),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':800},has_touch=True); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.goto('http://127.0.0.1:8143/index.html'); pg.wait_for_selector('body[data-ready]'); pg.evaluate("toNfc('Hallo')")
    pg.evaluate("()=>{window.L=[];const x=[...document.querySelectorAll('#nfcbody button')].find(e=>e.textContent==='Eintrag hinzufügen');window.X=x;new MutationObserver(()=>L.push([x.classList.contains('down'),performance.now()])).observe(x,{attributes:true})}")
    pg.get_by_role('button',name='Eintrag hinzufügen').tap(); pg.wait_for_timeout(500); L=pg.evaluate('L'); chk('sinkt ein und kommt zurück',[x[0] for x in L]==[True,False],L); chk('mindestens 150 ms zu sehen',L[-1][1]-L[0][1]>=150,L); chk('Funktion trotzdem ausgelöst',pg.evaluate('dlg.open'))
    pg.evaluate("closeDlg()"); pg.evaluate("()=>{X.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));X.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}))}"); pg.wait_for_timeout(50); chk('beim Wischen sofort wieder oben',not pg.evaluate("X.classList.contains('down')"))
    pg.locator('nav [data-p=home]').tap(); pg.wait_for_timeout(400); chk('nirgends hängen geblieben',pg.locator('.down').count()==0); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
