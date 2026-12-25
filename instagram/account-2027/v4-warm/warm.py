from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
import numpy as np, os
A='/home/user/MediaWow-/instagram/assets/'; C=A+'canva/'; IF='/usr/share/fonts/opentype/inter/'; S='/tmp/claude-0/s/591642167453/scratchpad/'
OUT=S+'warm/out/'; os.makedirs(OUT,exist_ok=True)
W,H=1080,1350
SAND=(236,228,215); CREAM=(246,241,233); INK=(17,16,15); GREY=(70,64,58)
BLK=lambda s:ImageFont.truetype(IF+'InterDisplay-Black.otf',s); BLD=lambda s:ImageFont.truetype(IF+'InterDisplay-Bold.otf',s)
MED=lambda s:ImageFont.truetype(IF+'Inter-Medium.otf',s); SEMI=lambda s:ImageFont.truetype(IF+'Inter-SemiBold.otf',s)
def fit(im,w,h,fx=.5,fy=.5):
    r=max(w/im.width,h/im.height); im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
    x=int((im.width-w)*fx); y=int((im.height-h)*fy); return im.crop((x,y,x+w,y+h))
def warmgrade(im,bw=False):
    if bw: im=ImageOps.colorize(im.convert('L'),(22,19,16),(250,243,232))
    a=np.array(im.convert('RGB')).astype(np.float32)/255
    a=a*np.array([1.03,1.0,0.95]); a=0.03+a*0.95   # warm, zachte zwarten
    return Image.fromarray(np.clip(a*255,0,255).astype(np.uint8))
def spaced(d,x,y,t,f,fill,sp=5,anchor='l'):
    w=sum(d.textlength(c,font=f)+sp for c in t)-sp
    if anchor=='r': x-=w
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def header(im,series,dark=False):
    d=ImageDraw.Draw(im); col=CREAM if dark else INK
    lg=Image.open(A+('logo-wit.png' if dark else 'logo-zwart.png')).convert('RGBA'); lw=210; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS)
    im.paste(lg,(64,62),lg); spaced(d,W-64,74,series,SEMI(22),col,5,'r')
def wrap(d,lines,f,maxw):
    out=[]
    for l in lines:
        cur=''
        for w in l.split(' '):
            t=(cur+' '+w).strip()
            if d.textlength(t,font=f)<=maxw or not cur: cur=t
            else: out.append(cur); cur=w
        out.append(cur)
    return out
def headline(d,x,y,lines,size,pill=None,maxw=940,color=INK):
    f=BLK(size); lh=int(size*1.04)
    for l in wrap(d,lines,f,maxw): d.text((x,y),l,font=f,fill=color); y+=lh
    if pill:
        y+=8
        for l in wrap(d,pill,f,maxw-30):
            tw=d.textlength(l,font=f); d.rounded_rectangle((x-14,y+int(size*.12),x+tw+18,y+int(size*1.16)),radius=14,fill=INK); d.text((x+2,y),l,font=f,fill=CREAM); y+=int(size*1.2)
    return y
def sub(d,x,y,lines,color=GREY):
    for l in lines: d.text((x,y),l,font=MED(36),fill=color); y+=50
    return y
def grain(im,k=3):
    n=np.random.default_rng(k).normal(0,3.2,(H,W,1)); return Image.fromarray(np.clip(np.array(im).astype(np.float32)+n,0,255).astype(np.uint8))
# A: foto boven, zandvlak onder
def A_photo(name,src,fx,fy,series,lines,pill,subl,bw=False,ph=800,size=96):
    im=Image.new('RGB',(W,H),SAND); p=warmgrade(fit(Image.open(src).convert('RGB'),W,ph,fx,fy),bw); im.paste(p,(0,0))
    g=np.linspace(0,1,ph)[:,None,None]; a=np.array(im.crop((0,0,W,ph))).astype(np.float32); t=np.clip((0.22-g)/0.22,0,1)*0.45; im.paste(Image.fromarray((a*(1-t)).astype(np.uint8)),(0,0))
    header(im,series,dark=True); d=ImageDraw.Draw(im)
    y=headline(d,64,ph+52,lines,size,pill); sub(d,66,y+26,subl)
    grain(im,len(name)).save(OUT+name+'.jpg',quality=93)
# B: tekstpost, persoonlijk briefje
def B_text(name,series,lines,pill,subl,size=118,sig=True):
    im=Image.new('RGB',(W,H),SAND); header(im,series); d=ImageDraw.Draw(im)
    y=headline(d,64,300,lines,size,pill); sub(d,66,y+34,subl)
    if sig:
        pr=fit(Image.open(A+'portrait.png').convert('RGB'),150,150,.5,.25); pr=warmgrade(pr); m=Image.new('L',(150,150),0); ImageDraw.Draw(m).ellipse((0,0,149,149),fill=255)
        im.paste(pr,(64,H-230),m); d.text((240,H-205),'Mariska',font=BLK(40),fill=INK); d.text((240,H-155),'Webdesign & branding · Rhenen',font=MED(30),fill=GREY)
    grain(im,len(name)).save(OUT+name+'.jpg',quality=93)
# C: werk op zand
def C_work(name,series,lines,pill,subl,shot,shotbox,radius=0,size=92,phone=False):
    im=Image.new('RGB',(W,H),SAND); header(im,series); d=ImageDraw.Draw(im)
    y=headline(d,64,190,lines,size,pill); sub(d,66,y+22,subl)
    x0,y0,w,h=shotbox; s=fit(Image.open(shot).convert('RGB'),w,h,.5,0)
    sh=Image.new('L',(W,H),0); ImageDraw.Draw(sh).rounded_rectangle((x0+10,y0+30,x0+w+10,y0+h+30),radius=radius+10,fill=120); sh=sh.filter(ImageFilter.GaussianBlur(30))
    im=Image.composite(Image.new('RGB',(W,H),(120,105,90)),im,sh)
    m=Image.new('L',(w,h),0); ImageDraw.Draw(m).rounded_rectangle((0,0,w-1,h-1),radius=radius,fill=255)
    if phone:
        fr=Image.new('RGB',(w+28,h+28),INK); fm=Image.new('L',(w+28,h+28),0); ImageDraw.Draw(fm).rounded_rectangle((0,0,w+27,h+27),radius=radius+14,fill=255); im.paste(fr,(x0-14,y0-14),fm)
    im.paste(s,(x0,y0),m)
    grain(im,len(name)).save(OUT+name+'.jpg',quality=93)

A_photo('02-loreal',A+'foto-laptop-zw.jpg',.45,.22,'MIJN VERHAAL',['11 jaar L’Oréal.'],['Nu: MediaWow.'],['Van zij-instromer naar webdesigner. Zo ging dat.'],bw=True)
A_photo('03-ai',C+'foto-094.jpg',.5,.5,'AI · NU',['Je klant googelt','niet meer.'],['Ze vraagt het AI.'],['Staat jouw zaak erbij? Doe de test ↓'],size=84)
A_photo('06-collega',C+'foto-157.jpg',.5,.45,'ACHTER DE SCHERMEN',['Mijn collega'],['slaapt nooit.'],['Hoe? Dat blijft mijn geheimpje.'])
A_photo('07-lessen',A+'foto-kantoor.jpg',.5,.18,'2026 IN 3 LESSEN',['Wat 2026','me leerde.'],['Slim is niet lui.'],['Nummer 3 had ik eerder moeten weten.'])
B_text('01-terug','NIEUW JAAR',['Ik ben terug.','Uitgerust,','vol plannen.'],['En één ervan','is voor jou.'],['Swipe ↓'])
B_text('04-scannen','STELLING',['Niemand leest','je website.'],['Ze scannen','3 seconden.'],['Dit moeten ze in die 3 seconden zien ↓'],size=124)
B_text('09-dochter','MIJN DOCHTER',['“Mama, wat doe','jij eigenlijk?”'],['“Ik maak internet','mooi, schat.”'],['Ze vond het een prima antwoord.','Jij ook?'],size=104)
C_work('05-mark','ECHT WERK · MARK MINKMAN',['Een chef met','een eigen smaak.'],['Dus een eigen site.'],[],S+'warm/mm.jpg',(64,600,952,640),radius=22,size=88)
C_work('08-preview','GRATIS',['Zie je eigen website.'],['Comment PREVIEW.'],['Binnen 1 minuut. Geen verkooppraatje.'],S+'prev/s14_klaar.png',(330,560,420,720),radius=40,size=84,phone=True)
order=['09-dochter','08-preview','07-lessen','06-collega','05-mark','04-scannen','03-ai','02-loreal','01-terug']
tw=360; th=480; g=Image.new('RGB',(3*tw+6,3*th+6),'white')
for k,n in enumerate(order):
    c=Image.open(OUT+n+'.jpg').crop((34,0,1046,1350)).resize((tw,th),Image.LANCZOS); g.paste(c,((k%3)*(tw+3),(k//3)*(th+3)))
g.save(OUT+'grid.jpg',quality=90)
