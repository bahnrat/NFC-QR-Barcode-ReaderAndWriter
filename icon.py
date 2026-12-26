from PIL import Image,ImageDraw
S=1728; k=S/108
def draw(full):
    im=Image.new('RGBA',(S,S),(0x12,0x30,0x3B,255) if full else (0,0,0,0)); d=ImageDraw.Draw(im)
    R=lambda x,y,w,h,c,r=0: d.rounded_rectangle([x*k,y*k,(x+w)*k,(y+h)*k],r*k,fill=c)
    W=(255,255,255,255); Y=(0xF2,0xB7,0x05,255)
    # Matrix-Block links, Funkbögen rechts, Strichcode unten
    for x,y in [(0,0),(1,0),(2,0),(0,1),(2,1),(0,2),(1,2),(2,2)]: R(30+x*7,30+y*7,7.05,7.05,W)
    R(37,37,7,7,Y)
    x=30
    for w,c in [(3,1),(2,0),(6,1),(2,0),(2,1),(3,0),(7,1),(2,0),(3,1),(3,0),(2,1),(2,0),(6,1),(2,0),(3,1)]:
        if c: R(x,58,w,20,W)
        x+=w
    for r in (6,13,20): d.arc([(58-r)*k,(51-r)*k,(58+r)*k,(51+r)*k],-90,0,fill=Y,width=int(4*k))
    return im
draw(False).resize((432,432),Image.LANCZOS).save('app/src/main/res/mipmap-xxxhdpi/fg.png')
b=draw(True).resize((432,432),Image.LANCZOS); b.save('build/icon.png')
