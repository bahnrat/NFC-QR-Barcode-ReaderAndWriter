import os; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import os,base64,subprocess,threading,http.server,io
from PIL import Image,ImageFilter
from playwright.sync_api import sync_playwright
os.chdir(ROOT+'/app/src/main/assets')
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8124),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
U='http://127.0.0.1:8124/index.html'
vcf=open('/tmp/g.vcf',newline='').read()
def film(imgs,out,secs):
    d='/tmp/cam_'+out; os.makedirs(d,exist_ok=True); n=0
    for im in imgs:
        s=im.convert('RGB').resize((820,int(820*im.height/im.width)),Image.LANCZOS)
        f=Image.new('RGB',(1280,1080),(120,112,100)); f.paste(s,((1280-820)//2,(1080-s.height)//2)); f=f.rotate(4,Image.BICUBIC,fillcolor=(120,112,100)).filter(ImageFilter.GaussianBlur(1.1))
        f.save(f'{d}/{n:03d}.png'); n+=1
    subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate',str(1/secs),'-i',d+'/%03d.png','-r','10','-pix_fmt','yuvj420p','-q:v','4',f'/tmp/{out}.mjpeg'],check=True)
with sync_playwright() as p:
    X='/usr/bin/google-chrome'; b=p.chromium.launch(executable_path=X); pg=b.new_page(locale='de-DE'); pg.goto(U); pg.wait_for_selector('body[data-ready]')
    g=lambda js:pg.evaluate("async(a)=>{"+js+"}",vcf)
    I=lambda s:Image.open(io.BytesIO(base64.b64decode(s)))
    sa=[I(x) for x in g("setSym(58,'vcf',{name:'a',bytes:Core.utf8(a)});const o=[];for(const q of parts)o.push(raster(q,3).toDataURL().split(',')[1]);return o")]
    ean=[I(g("setSym(13);return raster(parts[0],3).toDataURL().split(',')[1]"))]; b.close()
    film(sa,'sa',1.2); film(ean*2,'ean',2)
    for n in ('sa','ean'):
        b=p.chromium.launch(executable_path=X,args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',f'--use-file-for-fake-video-capture=/tmp/{n}.mjpeg']); pg=b.new_page(locale='de-DE',viewport={'width':384,'height':832}); pg.goto(U)
        pg.wait_for_timeout(4000)
        if n=='sa': print('unterwegs:',pg.inner_text('#parts')); pg.screenshot(path=ROOT+'/build/shots/live.png')
        try: pg.wait_for_selector('.res',timeout=40000); print(n,pg.inner_text('.res')[:90].replace('\n',' | '),'| Teile',len(sa))
        except Exception as e: print(n,'NICHT GELESEN',pg.inner_text('#parts'),pg.inner_text('#cammsg'))
        b.close()
