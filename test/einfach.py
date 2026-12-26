"""Seite „Erstellen“: einfache Ansicht nur mit QR-Code, fortgeschrittene mit allem; Umlaute müssen immer stimmen."""
import os,threading,http.server
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(ROOT+'/app/src/main/assets'); O=ROOT+'/build/shots/'; os.makedirs(O,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.wasm':'application/wasm'}
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8128),H); threading.Thread(target=srv.serve_forever,daemon=True).start(); bad=0
def chk(n,ok,x=''):
    global bad; bad+=not ok; print('ok    ' if ok else 'FEHLER',n,'' if ok else x)
READ="async()=>{const r=parts[0],q=(await readImg(new ImageData(r.rgba,r.w,r.h),{}))[0];return q&&[q.text,Core.hex(q.bytes),!!q.hasECI]}"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':384,'height':1000}); er=[]; pg.on('pageerror',lambda e:er.append(str(e)))
    pg.add_init_script("window.A=[];window.Native={nfcState:()=>'on',nfc(){},incoming:()=>'',buzz(){},copy(){},advanced:()=>false,setAdvanced(x){A.push(x)}}"); pg.goto('http://127.0.0.1:8128/index.html'); pg.wait_for_selector('body[data-ready]')
    kinds=lambda: pg.evaluate("[...document.querySelector('#kind').options].map(o=>o.value)"); vis=lambda s: pg.locator(s).is_visible()
    pg.click('nav [data-p=make]'); chk('einfach: keine Codeart',not vis('#sym') and pg.inner_text('#mkh')=='QR-Code erstellen'); k=kinds(); chk('einfach: Inhalte',k[:3]==['text','url','contact'] and 'giro' in k and not {'gs1','file','segs'}&set(k),k)
    pg.fill('#form textarea','Grüße aus Köln, 5 €'); pg.wait_for_timeout(900); t=pg.evaluate(READ); chk('einfach: UTF-8 ohne Kennung',t[0]=='Grüße aus Köln, 5 €' and 'c3bcc39f' in t[1].replace(' ','').lower() and not t[2],t); chk('einfach: Ruhezone',pg.evaluate('parts[0].w')>pg.evaluate('parts[0].cols')*2,pg.evaluate('[parts[0].w,parts[0].cols]'))
    chk('einfach: verständliche Meldung','lesbar' in pg.inner_text('#mkinfo') and 'Maske' not in pg.inner_text('#mkinfo'),pg.inner_text('#mkinfo')); chk('einfach: nur Teilen und PNG',pg.locator('#mkact button:visible').all_inner_texts()==['Teilen','PNG']); pg.screenshot(path=O+'einfach.png')
    pg.click('#opts summary'); chk('einfach: zwei Einstellungen',pg.locator('#optform select').count()==2)
    pg.check('#adv'); pg.wait_for_timeout(900); chk('fortgeschritten: Codeart da, Eingabe bleibt',vis('#sym') and pg.input_value('#form textarea')=='Grüße aus Köln, 5 €' and 'Maske' in pg.inner_text('#mkinfo')); chk('fortgeschritten: alle Inhalte',{'gs1','file','segs'}<=set(kinds())); chk('gleicher Code in beiden Ansichten',pg.evaluate(READ)==t); pg.screenshot(path=O+'fortgeschritten.png')
    pg.select_option('#sym','55'); pg.fill('#form textarea','Grüße aus Köln, 5 €'); pg.wait_for_timeout(500); q=pg.evaluate(READ); chk('PDF417: UTF-8 mit Kennung',q and q[0]=='Grüße aus Köln, 5 €' and q[2],q); pg.fill('#form textarea','Nur ASCII'); pg.wait_for_timeout(500); q=pg.evaluate(READ); chk('PDF417: ohne Umlaute keine Kennung',q and q[0]=='Nur ASCII' and not q[2],q)
    pg.uncheck('#adv'); pg.wait_for_timeout(400); chk('zurück: wieder QR-Code',pg.evaluate('+cur.id')==58 and not vis('#sym') and pg.evaluate('A')==[True,False])
    pg.select_option('#kind','giro'); f=pg.locator('#form input'); f.nth(0).fill('Jörg Müller'); f.nth(1).fill('DE89370400440532013000'); f.nth(2).fill('12,50'); pg.wait_for_timeout(600); q=pg.evaluate(READ); chk('GiroCode: Umlaute als UTF-8',q and 'Jörg Müller' in q[0] and 'c3b6' in q[1].replace(' ','').lower() and not q[2],q)
    pg.check('#adv'); pg.select_option('#optform select >> nth=3','auto') if pg.evaluate("[...document.querySelectorAll('#optform select')].indexOf(opt.eci)")==3 else None; pg.wait_for_timeout(600); q=pg.evaluate(READ); chk('GiroCode auch bei „Automatisch“',q and 'c3b6' in q[1].replace(' ','').lower(),q); pg.uncheck('#adv')
    pg.select_option('#kind','text'); pg.fill('#form textarea','Übung '*600); pg.wait_for_timeout(1500); chk('großer Inhalt: aufgeteilt mit Hinweis',pg.evaluate('parts.length')>1 and 'viele andere lesen nur einen' in pg.inner_text('#mkmulti'),pg.evaluate('parts.length')); pg.screenshot(path=O+'einfach_mehrteilig.png')
    pg.fill('#form textarea',''); pg.wait_for_timeout(400); chk('leer: Hinweis weg',not vis('#mkmulti')); chk('keine Skriptfehler',not er,er); b.close()
print('ALLE OK' if not bad else 'FEHLER %d'%bad); raise SystemExit(bad)
