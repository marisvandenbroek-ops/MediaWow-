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

import os
def phone_chat():
    src=cv2.imread(A+'bordeaux/tas-telefoon.jpg'); g=cv2.cvtColor(src,cv2.COLOR_BGR2GRAY)
    m=(g>200).astype(np.uint8); n,l,st,c=cv2.connectedComponentsWithStats(m); i=1+np.argmax(st[1:,4]); mk=(l==i).astype(np.uint8)
    cs,_=cv2.findContours(mk,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE); mk=np.zeros_like(mk); cv2.drawContours(mk,[cv2.convexHull(max(cs,key=cv2.contourArea))],-1,1,-1); mk=cv2.GaussianBlur(cv2.erode(mk,np.ones((5,5),np.uint8)).astype(np.float32),(5,5),0)[...,None]
    ui=Image.new('RGB',(600,1300),(250,247,243)); d=ImageDraw.Draw(ui); I=lambda s,w='Regular':ImageFont.truetype(IF+f'Inter-{w}.otf',s)
    d.text((40,90),'Nieuwe vraag',font=I(30,'SemiBold'),fill=(40,40,40))
    d.rounded_rectangle((120,190,560,330),radius=40,fill=BORDC); d.text((155,215),'Welke salon in Rhenen',font=I(31,'Medium'),fill='white'); d.text((155,262),'raad je aan?',font=I(31,'Medium'),fill='white')
    d.text((40,390),'Drie salons die vaak worden',font=I(29),fill=(50,50,50)); d.text((40,432),'aangeraden:',font=I(29),fill=(50,50,50))
    for k in range(3):
        y=510+k*165; d.rounded_rectangle((40,y,560,y+135),radius=24,fill=(238,233,227)); d.text((68,y+40),f'{k+1}.',font=I(34,'Bold'),fill=(40,40,40))
        d.rounded_rectangle((125,y+34,410,y+62),radius=12,fill=(200,193,185)); d.rounded_rectangle((125,y+82,510,y+100),radius=9,fill=(216,210,203))
    d.text((40,1030),'Jouw salon staat er niet bij.',font=I(30,'SemiBold'),fill=BORDC)
    q=np.float32([[580,511],[883,341],[1297,1059],[994,1229]]); s0=np.float32([[0,0],[600,0],[600,1300],[0,1300]])
    w=cv2.warpPerspective(cv2.cvtColor(np.array(ui),cv2.COLOR_RGB2BGR).astype(np.float32),cv2.getPerspectiveTransform(s0,q),(src.shape[1],src.shape[0]),flags=cv2.INTER_AREA)
    out=src*(1-mk)+(w*0.94+6)*mk
    return Image.fromarray(cv2.cvtColor(np.clip(out,0,255).astype(np.uint8),cv2.COLOR_BGR2RGB))

B=A+'bordeaux/'; BORDC=(92,14,28); IF='/usr/share/fonts/opentype/inter/'
OUT=S+'v6/'
def unred(path,out,sat=.28,val=.92):
    im=cv2.imread(path); h=cv2.cvtColor(im,cv2.COLOR_BGR2HSV).astype(np.float32)
    red=(((h[...,0]<10)|(h[...,0]>168))&(h[...,1]>130)).astype(np.float32); red=cv2.GaussianBlur(red,(0,0),3)
    h[...,1]*=1-red*(1-sat); h[...,2]*=1-red*(1-val)
    o=cv2.cvtColor(np.clip(h,0,255).astype(np.uint8),cv2.COLOR_HSV2BGR).astype(np.float32)
    o=o*np.array([0.93,0.97,1.03])  # warm bruin i.p.v. grijs
    cv2.imwrite(out,np.clip(o,0,255).astype(np.uint8)); return out
T={}
T['verhaal']=still(A+'canva/foto-157.jpg',.5,.5,'MIJN VERHAAL',[[('2020: L’Oréal.',0)],[('2026: ',0),('mijn eigen bedrijf.',1)]],92,'VAN ZIJ-INSTROMER NAAR EIGEN ZAAK',top=.1,s=.4,ytext=1060)
pr=Image.open(A+'portrait.png').convert('RGB').resize((1152,1440),Image.LANCZOS).filter(ImageFilter.UnsharpMask(2,60,2)); pa=np.array(pr).astype(np.float32); gg=np.linspace(0,1,pa.shape[0])[:,None,None]; pa*=1-np.clip((gg-.62)/.2,0,1)*0.62; Image.fromarray(pa.astype(np.uint8)).save(OUT+'portrait_up.jpg',quality=95)
T['jaar']=still(OUT+'portrait_up.jpg',.5,.5,'JAAROVERZICHT',[[('Wat dit jaar',0)],[('me ',0),('leerde.',1)]],112,'DRIE LESSEN ALS ONDERNEMER',top=.1,s=.4,ytext=1080)
pimg=phone_chat(); pimg.save(OUT+'tas_chat.png'); unred(OUT+'tas_chat.png',OUT+'tas_chat_n.png')
T['ai']=still(OUT+'tas_chat_n.png',.5,.35,'AI · NU',[[('Je klant googelt',0)],[('niet meer.',0)],[('Ze vraagt het',0)],[('aan ',0),('AI.',1)]],82,'STAAT JOUW ZAAK ERBIJ?',top=.42,s=.75,ytext=200)
T['krant']=still(B+'krant-stoel.jpg',.5,.5,'STELLING',[[('Niemand leest',0)],[('je ',0),('website.',1)]],112,'ZE SCANNEN 3 SECONDEN',top=.40,s=.55,ytext=200)
T['collega']=still(A+'canva/foto-015.jpg',.5,.6,'ACHTER DE SCHERMEN',[[('Mijn collega',0)],[('slaapt ',0),('nooit.',1)]],120,'HOE? DAT BLIJFT MIJN GEHEIM',top=.42,s=.7,ytext=200)
T['martini']=still(unred(B+'martini-gordijn.jpg',OUT+'martini_n.jpg'),.6,.4,'NIEUW JAAR',[[('Proost op',0)],[('2027.',1)]],132,'WE ZIJN TERUG',top=.12,s=.5,ytext=1060)
T['preview']=still(unred(SR+'green_ui.png',OUT+'green_n.png',sat=.22,val=.8),.5,.5,'GRATIS',[[('Zie je eigen ',0),('website.',1)]],92,'COMMENT PREVIEW',top=.12,s=.6,ytext=1170)
mmk=fit(Image.open(A+'mw-mockup-mark-minkman-1-7.jpg').convert('RGB'),.5,.7); d=ImageDraw.Draw(mmk)
label(d,'ECHT WERK · MARK MINKMAN',INK,BORD); y=hook(d,190,[[('Een chef met',0)],[('een ',0),('eigen',1),(' smaak.',0)]],96,INK); mark(d,(90,80,70)); T['mark']=grain(mmk,3)
T['kerst']=fit(Image.open('/home/user/MediaWow-/instagram/account-2027/reels/kerst-2026-cover.jpg').convert('RGB'),.5,.45)
for k,v in T.items(): v.save(OUT+k+'.jpg',quality=93)
order=['preview','jaar','collega','mark','krant','ai','verhaal','martini','kerst']
c=Image.new('RGB',(3*360+6,3*480+6),'white')
for i,k in enumerate(order): c.paste(T[k].resize((360,480)),((i%3)*363,(i//3)*483))
c.save(OUT+'grid.jpg',quality=88)
