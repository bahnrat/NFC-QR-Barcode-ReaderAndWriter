import json,os
from PIL import Image
B=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/build/'; ok=True
for n in ('klein','mittel','gross'):
    j=json.load(open(B+n+'.json')); g=Image.open(B+n+'.gif'); good=g.n_frames==j['n'] and g.size==(j['w'],j['w']) and g.info.get('loop')==0
    for i,f in enumerate(j['frames']):
        g.seek(i); m=g.convert('L'); W=j['w']//j['k']; s=Image.new('1',(W,W)); s.putdata([0 if c=='1' else 255 for c in f]); good&= m.convert('1').tobytes()==s.resize(g.size,Image.NEAREST).tobytes() and g.info['duration']==1100
    print(n,'ok' if good else 'FEHLER',g.n_frames,g.size); ok&=good
raise SystemExit(0 if ok else 1)
