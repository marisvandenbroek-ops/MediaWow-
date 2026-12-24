import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
S='/tmp/claude-0/s/591642167453/scratchpad/'; A='/home/user/MediaWow-/instagram/assets/'; SR=S+'acc2/src/'
W,H=1080,1440; FD=S+'fonts/'
CREAM=(246,240,230); INK=(18,16,15); BORD=(62,15,22); LIME=(232,242,122)
SER=lambda s:ImageFont.truetype(FD+'is.ttf',s); ITA=lambda s:ImageFont.truetype(FD+'isi.ttf',s); MONO=lambda s:ImageFont.truetype(FD+'jbm.ttf',s)
INT=lambda s,w='Regular':ImageFont.truetype(f'/usr/share/fonts/opentype/inter/Inter-{w}.otf',s)
def fit(im,fx=.5,fy=.5,w=W,h=H):
    r=max(w/im.width,h/im.height); im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
    x=int((im.width-w)*fx); y=int((im.height-h)*fy); return im.crop((x,y,x+w,y+h))
def shade(im,top=None,bottom=None):
    a=np.array(im.convert('RGB')).astype(np.float32); g=np.linspace(0,1,H)[:,None,None]; m=np.zeros_like(g)
    if bottom: m=np.maximum(m,np.clip((g-bottom[0])/(1-bottom[0]),0,1)**1.4*bottom[1])
    if top: m=np.maximum(m,np.clip((top[0]-g)/top[0],0,1)**1.4*top[1])
    return Image.fromarray((a*(1-m)).astype(np.uint8))
def grain(im,s=5):
    a=np.array(im).astype(np.float32)+np.random.default_rng(3).normal(0,s,(H,W,1)); return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def spaced(d,x,y,t,f,fill,sp=5):
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def label(d,t,fill,dot=LIME,y=96):
    d.ellipse((84,y+8,98,y+22),fill=dot); spaced(d,114,y,t,MONO(25),fill)
def hook(d,y,lines,size,fill,lh=1.0):
    for parts in lines:
        x=84
        for t,it in parts:
            f=ITA(size) if it else SER(size); d.text((x,y),t,font=f,fill=fill); x+=d.textlength(t,font=f)
        y+=int(size*lh)
    return y
def sub(d,y,t,fill):
    d.line((88,y,150,y),fill=fill,width=2); spaced(d,88,y+24,t,MONO(25),fill)
def mark(d,fill): spaced(d,W-84-d.textlength('MEDIAWOW',font=MONO(22))-7*8,H-110,'MEDIAWOW',MONO(22),fill,7)
def cover_tile(photo,cut,fx,fy,big,bigsize,bigy,bigfill,lab,lines,size,subt,bw=False,dark=.0,bigx=None):
    bg=fit(Image.open(photo).convert('RGB'),fx,fy); cu=fit(Image.open(cut).convert('RGBA'),fx,fy)
    if bw: bg=bg.convert('L').convert('RGB')
    if dark: bg=Image.fromarray((np.array(bg)*(1-dark)).astype(np.uint8))
    d=ImageDraw.Draw(bg)
    f=SER(bigsize); tw=d.textlength(big,font=f); d.text(((W-tw)/2 if bigx is None else bigx,bigy),big,font=f,fill=bigfill)
    if bw: cu=Image.merge('RGBA',(*[cu.convert('L')]*3,cu.split()[3]))
    bg.paste(cu,(0,0),cu)
    bg=shade(bg,bottom=(.52,.88),top=(.16,.35)); d=ImageDraw.Draw(bg)
    label(d,lab,CREAM); n=len(lines); y=hook(d,H-250-n*size,lines,size,CREAM); sub(d,y+26,subt,(225,215,200)); mark(d,(200,190,175))
    return grain(bg,4)
def still(src,fx,fy,lab,lines,size,subt,top=.42,s=.75,dot=LIME,ytext=230):
    im=fit(Image.open(src).convert('RGB'),fx,fy); im=shade(im,top=(top,s),bottom=(.7 if ytext>900 else .85,.85 if ytext>900 else .5)); d=ImageDraw.Draw(im)
    label(d,lab,CREAM,dot); y=hook(d,ytext,lines,size,CREAM); sub(d,y+26,subt,(225,215,200)); mark(d,(200,190,175)); return grain(im,3)
T={}
T[1]=cover_tile(A+'foto-laptop-zw.jpg',SR+'cut_bw.png',.5,.3,'NU.',600,10,(236,232,224),'MIJN VERHAAL',[[('2020: L’Oréal.',0)],[('2026: ',0),('mijn eigen bedrijf.',1)]],96,'VAN ZIJ-INSTROMER NAAR EIGEN ZAAK',bw=True,bigx=330)
# T2 phone with AI chat
ph=cv2.imread(SR+'g_phone.png')
ui=Image.new('RGB',(600,1256),(250,248,245)); d=ImageDraw.Draw(ui)
d.text((40,70),'Nieuwe vraag',font=INT(30,'SemiBold'),fill=(30,30,30))
b='Welke salon in Rhenen'; b2='raad je aan?'
d.rounded_rectangle((150,190,560,320),radius=40,fill=(62,15,22)); d.text((185,212),b,font=INT(30,'Medium'),fill='white'); d.text((185,258),b2,font=INT(30,'Medium'),fill='white')
d.text((40,380),'Hier zijn drie salons die vaak',font=INT(29),fill=(40,40,40)); d.text((40,422),'worden aangeraden:',font=INT(29),fill=(40,40,40))
for k in range(3):
    y=500+k*170; d.rounded_rectangle((40,y,560,y+140),radius=24,fill=(238,234,228)); d.text((70,y+22),f'{k+1}.',font=INT(32,'Bold'),fill=(30,30,30))
    d.rounded_rectangle((120,y+30,420,y+58),radius=12,fill=(200,194,186)); d.rounded_rectangle((120,y+80,520,y+100),radius=10,fill=(218,212,205))
d.rounded_rectangle((40,1110,560,1200),radius=45,outline=(200,196,190),width=3); d.text((80,1135),'Stel nog een vraag',font=INT(28),fill=(150,150,150))
ui=cv2.cvtColor(np.array(ui),cv2.COLOR_RGB2BGR)
q=np.float32([[369,1559],[704,1449],[1394,1708],[1051,1863]]); s0=np.float32([[0,0],[600,0],[600,1256],[0,1256]])
M=cv2.getPerspectiveTransform(s0,q); wu=cv2.warpPerspective(ui,M,(ph.shape[1],ph.shape[0]),flags=cv2.INTER_AREA)
mk=cv2.warpPerspective(np.ones((1256,600),np.float32),M,(ph.shape[1],ph.shape[0])); mk=cv2.erode(mk,np.ones((7,7)))[...,None]; mk=cv2.GaussianBlur(mk,(5,5),0)[...,None] if mk.ndim==2 else cv2.GaussianBlur(mk,(5,5),0)
if mk.ndim==2: mk=mk[...,None]
ph=(ph*(1-mk)+(wu*0.93+10)*mk).astype(np.uint8)
cv2.imwrite(SR+'phone_ui.png',ph)
T[2]=still(SR+'phone_ui.png',.5,.5,'AI · NU',[[('Je klant googelt',0)],[('niet meer.',0)],[('Ze vraagt het ',0),('aan AI.',1)]],98,'STAAT JOUW ZAAK ERBIJ?',top=.5,s=.8)
# T3 green phone with real preview tool
g=cv2.imread(SR+'g_green.png'); gm=((g[...,1].astype(int)>150)&(g[...,2]<140)&(g[...,0]<140)).astype(np.uint8)
gm=cv2.morphologyEx(gm,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8)); ys,xs=np.where(gm>0); x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max()
scr=cv2.imread(S+'prev/s14_klaar.png'); scr=cv2.resize(scr,(x1-x0+1,int((x1-x0+1)*scr.shape[0]/scr.shape[1])),interpolation=cv2.INTER_CUBIC)
canvas=np.zeros_like(g); hh=min(scr.shape[0],y1-y0+1); canvas[y0:y0+hh,x0:x1+1]=scr[:hh]
mm=cv2.GaussianBlur(cv2.dilate(gm,np.ones((5,5),np.uint8)).astype(np.float32),(5,5),0)[...,None]
g=(g*(1-mm)+canvas*mm*0.95).astype(np.uint8); cv2.imwrite(SR+'green_ui.png',g)
T[3]=still(SR+'green_ui.png',.5,.5,'GRATIS',[[('Zie je eigen ',0),('website.',1)]],92,'COMMENT PREVIEW',top=.12,s=.6,ytext=1170)
# T4 MM full bleed
mmk=fit(Image.open(A+'mw-mockup-mark-minkman-1-7.jpg').convert('RGB'),.5,.7); d=ImageDraw.Draw(mmk)
label(d,'ECHT WERK · MARK MINKMAN',INK,BORD); y=hook(d,190,[[('Een chef met',0)],[('een ',0),('eigen',1),(' smaak.',0)]],96,INK); mark(d,(90,80,70)); T[4]=grain(mmk,3)
T[5]=cover_tile(A+'foto-bank.jpg',SR+'cut_bank.png',.5,.25,'AI?',780,-20,(62,15,22),'STELLING',[[('Je website is met AI gemaakt.',0)],[('Je klant ',0),('ziet',1),(' het.',0)]],80,'EN DAT KOST JE KLANTEN')
T[6]=still(SR+'g_bed.png',.5,.5,'AI · ACHTER DE SCHERMEN',[[('Mijn collega',0)],[('slaapt ',0),('nooit.',1)]],120,'HOE? DAT BLIJFT MIJN GEHEIM',top=.45,s=.6)
T[7]=cover_tile(A+'foto-kantoor.jpg',SR+'cut_kantoor.png',.5,.12,'2026',400,150,(236,228,214),'JAAROVERZICHT',[[('Wat dit jaar',0)],[('me ',0),('leerde.',1)]],108,'DRIE LESSEN ALS ONDERNEMER',dark=.1)
T[8]=still(SR+'g_menu.png',.5,.5,'HORECA · VANAF 2027',[[('Stop met dat',0)],[('pdf-menu.',1)]],128,'JE GASTEN HAKEN AF OP HUN TELEFOON',top=.45,s=.75)
lil=Image.open('/home/user/MediaWow-/instagram/reels/lilou-scroll-reel-cover.jpg').convert('RGB'); T[9]=fit(lil,.5,.5)
for k,v in T.items(): v.save(S+f'acc2/t{k}.jpg',quality=93)
c=Image.new('RGB',(3*360+6,3*480+6),'white')
for k in range(9): c.paste(T[k+1].resize((360,480)),((k%3)*363,(k//3)*483))
c.save(S+'acc2/grid.jpg',quality=88)
