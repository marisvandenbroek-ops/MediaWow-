from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
S='/tmp/claude-0/s/591642167453/scratchpad/'; A='/home/user/MediaWow-/instagram/assets/'
FD=S+'fonts/'
W,H=1080,1440
INK=(15,15,14); PAPER=(237,234,228); BORD=(62,15,22); LIME=(232,242,122); CREAM=(244,238,228)
def F(n,s): return ImageFont.truetype(FD+n,s)
SER=lambda s:F('is.ttf',s); ITA=lambda s:F('isi.ttf',s); MONO=lambda s:F('jbm.ttf',s)
def cover(path,fx=.5,fy=.5,w=W,h=H):
    im=Image.open(path).convert('RGB'); r=max(w/im.width,h/im.height)
    im=im.resize((int(im.width*r+1),int(im.height*r+1)),Image.LANCZOS)
    x=int((im.width-w)*fx); y=int((im.height-h)*fy); return im.crop((x,y,x+w,y+h))
def grad(im,top=.45,strength=.85):
    a=np.array(im).astype(np.float32); g=np.linspace(0,1,H)[:,None,None]
    m=np.clip((g-top)/(1-top),0,1)**1.3*strength; a=a*(1-m)
    return Image.fromarray(a.astype(np.uint8))
def lines(d,x,y,parts_lines,size,fill,lh=1.02):
    for parts in parts_lines:
        xx=x
        for t,it in parts:
            f=ITA(size) if it else SER(size); d.text((xx,y),t,font=f,fill=fill); xx+=d.textlength(t,font=f)
        y+=int(size*lh)
    return y
def label(d,x,y,t,fill,dot=LIME):
    d.ellipse((x,y+9,x+14,y+23),fill=dot); sp=4; xx=x+30
    for c in t: d.text((xx,y),c,font=MONO(26),fill=fill); xx+=d.textlength(c,font=MONO(26))+sp
def foot(d,fill,t='MEDIAWOW'):
    xx=96
    for c in t: d.text((xx,H-150),c,font=MONO(22),fill=fill); xx+=d.textlength(c,font=MONO(22))+6
def tile_photo(path,fx,fy,lab,txt,size=118,bw=False,top=.40):
    im=cover(path,fx,fy)
    if bw: im=im.convert('L').convert('RGB')
    im=grad(im,top); d=ImageDraw.Draw(im)
    label(d,96,150,lab,CREAM)
    n=len(txt); lines(d,96,H-210-n*int(size*1.02),txt,size,CREAM); foot(d,(200,192,180))
    return im
def tile_solid(bg,fg,lab,txt,size=132,sub=None,dot=LIME,y0=None):
    im=Image.new('RGB',(W,H),bg); d=ImageDraw.Draw(im)
    label(d,96,150,lab,fg,dot)
    n=len(txt); y=y0 or (H//2-n*int(size*1.02)//2-40)
    y=lines(d,96,y,txt,size,fg)
    if sub:
        d.line((100,y+40,170,y+40),fill=fg,width=2); xx=100
        for c in sub: d.text((xx,y+72),c,font=MONO(28),fill=fg); xx+=d.textlength(c,font=MONO(28))+5
    foot(d,fg); return im
def tile_mock(path,lab,txt,size=104,bg=PAPER):
    im=Image.new('RGB',(W,H),bg); m=cover(path,.5,.62,W,840); im.paste(m,(0,H-840)); d=ImageDraw.Draw(im)
    label(d,96,150,lab,INK,BORD); lines(d,96,250,txt,size,INK); return im
T={}
T[1]=tile_photo(A+'foto-laptop-zw.jpg',.5,.25,'MIJN VERHAAL',[[('2020: L’Oréal.',0)],[('2026: ',0),('mijn eigen',1)],[('studio.',1)]],bw=True)
T[2]=tile_solid(PAPER,INK,'AI · NU',[[('Je klant',0)],[('googelt niet meer.',0)],[('Ze vraagt het',0)],[('aan AI.',1)]],size=116,sub='STAAT JOUW ZAAK ERBIJ?',dot=BORD)
T[3]=tile_solid(BORD,CREAM,'GRATIS',[[('Upload je logo.',0)],[('Zie je eigen',0)],[('website.',1)]],size=124,sub='COMMENT PREVIEW')
T[4]=tile_mock(A+'mw-mockup-mark-minkman-1-7.jpg','ECHT WERK · MARK MINKMAN',[[('Een chef met',0)],[('een ',0),('eigen',1),(' smaak.',0)]])
T[5]=tile_photo(A+'canva/foto-060.jpg',.5,.5,'AI · ACHTER DE SCHERMEN',[[('Mijn collega',0)],[('slaapt ',0),('nooit.',1)]])
T[6]=tile_photo(A+'foto-bank.jpg',.5,.3,'STELLING',[[('Je website',0)],[('is met AI gemaakt.',0)],[('Je klant ',0),('ziet',1),(' het.',0)]],size=100,top=.38)
T[7]=tile_photo(A+'foto-kantoor.jpg',.5,.2,'JAAROVERZICHT',[[('Wat 2026 me',0)],[('leerde als',0)],[('ondernemer.',1)]])
T[8]=tile_solid(INK,CREAM,'HORECA · VANAF 2027',[[('Stop met',0)],[('dat pdf-menu',0)],[('op je ',0),('website.',1)]],size=124)
lil=Image.open('/home/user/MediaWow-/instagram/reels/lilou-scroll-reel-cover.jpg').convert('RGB')
lil=lil.resize((W,int(lil.height*W/lil.width))); y=(lil.height-H)//2; T[9]=lil.crop((0,y,W,y+H))
for k,v in T.items(): v.save(S+f'acc/t{k}.jpg',quality=92)
