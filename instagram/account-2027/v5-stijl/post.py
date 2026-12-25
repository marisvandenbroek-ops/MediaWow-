from PIL import Image, ImageDraw, ImageFont, ImageOps
import numpy as np
A='/home/user/MediaWow-/instagram/assets/'; FD='/tmp/claude-0/s/591642167453/scratchpad/fonts/'
W,H=1080,1350
P=lambda w,s:ImageFont.truetype(FD+f'pop{w}.ttf',s)
WHITE=(250,247,242)
def spaced(d,x,y,t,f,fill,sp=4,anchor='l'):
    w=sum(d.textlength(c,font=f)+sp for c in t)-sp
    if anchor=='r': x-=w
    if anchor=='c': x-=w/2
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def post(out,src,box,wash,accent,head,punch,sub,series,dark_from=.50):
    im=Image.open(src).convert('RGB').crop(box).resize((W,H),Image.LANCZOS)
    a=np.array(im).astype(np.float32); g=np.linspace(0,1,H)[:,None,None]
    wc=np.array(wash,np.float32)
    a=a*0.9+wc*0.1                                   # hele beeld iets in de kleur
    m=np.clip((g-dark_from)/(0.78-dark_from),0,1)**1.3; a=a*(1-m)+wc*m
    t=np.clip((0.14-g)/0.14,0,1)*0.55; a=a*(1-t)+wc*t
    a+=np.random.default_rng(1).normal(0,3,(H,W,1))
    im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
    spaced(d,64,62,'MARISKA',P(600,22),WHITE,4)
    lg=Image.open(A+'logo-wit.png').convert('RGBA'); lw=220; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); im.paste(lg,((W-lw)//2,50),lg)
    spaced(d,W-64,62,series,P(600,22),WHITE,4,'r')
    f=P(700,104); lh=102; y=H-130-len(sub)*58-30-lh*(len(head)+len(punch))
    for l in head: d.text((62,y),l,font=f,fill=WHITE); y+=lh
    for l in punch: d.text((62,y),l,font=f,fill=accent); y+=lh
    y+=34
    for l in sub: d.text((64,y),l,font=P(500,44),fill=WHITE); y+=58
    spaced(d,W-130,H-92,'SWIPE',P(600,22),WHITE,4,'r'); d.line((W-112,H-78,W-64,H-78),fill=WHITE,width=2)
    im.save(out,quality=94); return im
box=(170,140,920,1078)   # bovenlijf Mariska uit kantoorfoto (4:5)
head=['2027 wordt','jouw jaar.']; punch=['Ook online.']; sub=['Ik ben terug van vakantie.','En ik heb iets voor je meegenomen.']
a=post('a.jpg',A+'foto-kantoor.jpg',box,(30,22,18),(232,212,178),head,punch,sub,'NIEUW JAAR')
b=post('b.jpg',A+'foto-kantoor.jpg',box,(20,20,20),(255,255,255),head,punch,sub,'NIEUW JAAR')
s=Image.new('RGB',(2*540+20,675),'white'); s.paste(a.resize((540,675)),(0,0)); s.paste(b.resize((540,675)),(560,0)); s.save('sheet.jpg',quality=88)
