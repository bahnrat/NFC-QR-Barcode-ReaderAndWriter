# GIF in der App erzeugen und als Kamerabild wieder einlesen (braucht ffmpeg)
import os,base64,subprocess,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); S=ROOT+'/build/'; os.makedirs(S+'shots',exist_ok=True); os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8133),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
M="window.calls=[];window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){},save(n,m,d){calls.push([n,m,d])},openUri(){return true}}"
vcf='BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Jörg Muster\r\nNOTE:'+''.join(f'Zeile {i} äöü. ' for i in range(330))+'\r\nEND:VCARD\r\n'
X='/usr/bin/google-chrome'; U='http://127.0.0.1:8133/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=X); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':832},device_scale_factor=2); er=[]; pg.on('pageerror',lambda e:er.append(str(e))); pg.add_init_script(M); pg.goto(U); pg.wait_for_selector('body[data-ready]'); pg.click('nav [data-p=make]')
    print('ohne Aufteilung sichtbar:',pg.locator('#b-gif').is_visible())
    pg.evaluate("v=>setSym(58,'vcf',{name:'a.vcf',bytes:Core.utf8(v)})",vcf); pg.locator('#opts summary').click(); pg.locator('#opts select').nth(0); pg.evaluate("()=>{opt.split.value='5';opt.tempo.value='80';make()}")
    print(pg.inner_text('#pg-t')); pg.click('#pg-play'); pg.wait_for_timeout(1000); print('Abspielen:',pg.inner_text('#pg-t')); pg.click('#b-gif'); pg.wait_for_timeout(1500)
    pg.locator('#pager').scroll_into_view_if_needed(); pg.evaluate("document.querySelector('main').scrollTop+=250"); pg.screenshot(path=S+'shots/gif.png')
    n,m,d=pg.evaluate("calls.pop()"); g=base64.b64decode(d); open(S+'a.gif','wb').write(g); print(n,m,len(g),er); b.close()
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',S+'a.gif','-vf','fps=10,scale=860:860,pad=1280:1080:210:110:color=gray,gblur=sigma=0.8','-pix_fmt','yuvj420p','-q:v','4',S+'a.mjpeg'],check=True)
    b=p.chromium.launch(executable_path=X,args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+S+'a.mjpeg']); pg=b.new_page(locale='de-DE'); pg.add_init_script(M); pg.goto(U); pg.wait_for_selector('.res',timeout=45000)
    pg.locator('.res button',has_text='Speichern').click(); print('identisch:',base64.b64decode(pg.evaluate("calls.pop()[2]"))==vcf.encode(),'|',pg.inner_text('.res')[:40].replace('\n',' ')); b.close()
