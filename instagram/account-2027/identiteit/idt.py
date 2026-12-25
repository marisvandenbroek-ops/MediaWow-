from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
A='/home/user/MediaWow-/instagram/assets/'; FD='/tmp/claude-0/s/591642167453/scratchpad/fonts/'
IF='/usr/share/fonts/opentype/inter/'
W,H=1080,1350
CREAM=(246,240,230); LIME=(232,242,122); BORD=np.array([46,10,18],np.float32)
SER=lambda s:ImageFont.truetype(FD+'is.ttf',s); ITA=lambda s:ImageFont.truetype(FD+'isi.ttf',s)
BLK=lambda s:ImageFont.truetype(IF+'InterDisplay-Black.otf',s); MED=lambda s:ImageFont.truetype(IF+'Inter-Medium.otf',s); SEMI=lambda s:ImageFont.truetype(IF+'Inter-SemiBold.otf',s)
def fit(im,fx,fy,zoom=1.0):
    r=max(W/im.width,H/im.height)*zoom; im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
    x=int((im.width-W)*fx); y=int((im.height-H)*fy); return im.crop((x,y,x+W,y+H))
def spaced(d,x,y,t,f,fill,sp=6,anchor='l'):
    w=sum(d.textlength(c,font=f)+sp for c in t)-sp
    if anchor=='r': x-=w
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def tile(src,fx,fy,series,ser_lines,punch,sub,out,zoom=1.0,wash_from=.38,bw=False):
    im=fit(Image.open(A+src).convert('RGB'),fx,fy,zoom)
    if bw: im=im.convert('L').convert('RGB')
    a=np.array(im).astype(np.float32)
    g=np.linspace(0,1,H)[:,None,None]
    # bordeaux wash: tint whole image slightly, strong at bottom
    m=np.clip((g-wash_from)/(1-wash_from),0,1)**1.1
    tint=a*0.82+BORD*0.18*(a/255)  # warm all
    a=tint*(1-m*0.93)+BORD*(m*0.93)
    top=np.clip((0.12-g)/0.12,0,1)*0.55; a=a*(1-top)
    im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
    # header
    spaced(d,60,62,'MARISKA',SEMI(24),CREAM+(255,),5)
    lg=Image.open(A+'logo-wit-lime.png'); lw=250; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS)
    im.paste(lg,((W-lw)//2,50),lg)
    spaced(d,W-60,62,series,SEMI(24),CREAM,5,anchor='r')
    # headline
    y=H-110
    subf=MED(40); y-= 54*len(sub)
    ys=y
    y-=30
    pf=BLK(112); y-=118*len(punch)
    sf=SER(124); y-=118*len(ser_lines)
    for l in ser_lines: d.text((58,y),l,font=sf,fill=CREAM); y+=118
    for l in punch: d.text((60,y+6),l,font=pf,fill=LIME); y+=118
    y=ys
    for l in sub: d.text((62,y),l,font=subf,fill=CREAM); y+=54
    spaced(d,W-60,H-82,'SWIPE  —',SEMI(24),CREAM,5,anchor='r')
    im.save(out,quality=92); return im
T=[
 ('foto-bank.jpg',.5,.25,'STELLING',['Je website is','met AI gemaakt.'],['Je klant ziet het.'],['En dat kost je klanten.','Dit doe ik anders.'],'a.jpg',1.0,.36,False),
 ('foto-laptop-zw.jpg',.45,.3,'MIJN VERHAAL',['11 jaar L’Oréal.'],['Nu: MediaWow.'],['Van zij-instromer naar eigen zaak.','Zo ging dat.'],'b.jpg',1.0,.40,True),
 ('foto-kantoor.jpg',.5,.3,'2026 IN 3 LESSEN',['Wat dit jaar','me leerde.'],['Slim is niet lui.'],['Drie lessen als ondernemer.','Nummer 3 had ik eerder moeten weten.'],'c.jpg',1.0,.40,False),
 ('mw-mockup-mark-minkman-1-7.jpg',.5,.85,'ECHT WERK',['Een chef met','een eigen smaak.'],['Een eigen site.'],['Geen template. Geen standaard.','Swipe voor het resultaat.'],'d.jpg',1.25,.5,False),
]
ims=[tile(*t) for t in T]
s=Image.new('RGB',(4*540+30,675),(255,255,255))
for i,im in enumerate(ims): s.paste(im.resize((540,675)),(i*550,0))
s.save('sheet.jpg',quality=85)
