from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, cv2
A='/home/user/MediaWow-/instagram/assets/'; B=A+'bordeaux/'; FD='/tmp/claude-0/s/591642167453/scratchpad/fonts/'; IF='/usr/share/fonts/opentype/inter/'
OUT='/tmp/claude-0/s/591642167453/scratchpad/id/ten/'
import os; os.makedirs(OUT,exist_ok=True)
W,H=1080,1350
CREAM=(246,240,230); LIME=(232,242,122); BORDC=(92,14,28)
BORD=np.array([40,8,14],np.float32)
SER=lambda s:ImageFont.truetype(FD+'is.ttf',s); ITA=lambda s:ImageFont.truetype(FD+'isi.ttf',s)
BLK=lambda s:ImageFont.truetype(IF+'InterDisplay-Black.otf',s); MED=lambda s:ImageFont.truetype(IF+'Inter-Medium.otf',s); SEMI=lambda s:ImageFont.truetype(IF+'Inter-SemiBold.otf',s)
def fit(im,fx=.5,fy=.5,zoom=1.0):
    r=max(W/im.width,H/im.height)*zoom; im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
    x=int((im.width-W)*fx); y=int((im.height-H)*fy); return im.crop((x,y,x+W,y+H))
def grade(im,bw=False):
    a=np.array(im.convert('L').convert('RGB') if bw else im).astype(np.float32)/255
    lum=a.mean(2,keepdims=True)
    sh=np.array([0.30,0.05,0.09]); a=a*(0.85+0.15*lum)+ (1-lum)**3*sh*0.35   # bordeaux in de schaduwen
    if bw: a=a*np.array([1.0,0.96,0.94])
    return Image.fromarray(np.clip(a*255,0,255).astype(np.uint8))
def spaced(d,x,y,t,f,fill,sp=5,anchor='l'):
    w=sum(d.textlength(c,font=f)+sp for c in t)-sp
    if anchor=='r': x-=w
    if anchor=='c': x-=w/2
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def tile(name,im,rubric,serif,punch,sub=None,wash=.52,light=False,big=None,grain=True):
    a=np.array(im).astype(np.float32); g=np.linspace(0,1,H)[:,None,None]
    if not light:
        m=np.clip((g-wash)/(1-wash),0,1)**1.2*0.92; a=a*(1-m)+BORD*m
        t=np.clip((0.16-g)/0.16,0,1)**1.5*0.5; a=a*(1-t)+BORD*t
    im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)).convert('RGBA'); d=ImageDraw.Draw(im)
    txt=BORDC if light else CREAM; pun=BORDC if light else LIME
    if big:
        w,x,y,s,col=big; f=SER(s); d.text((x,y),w,font=f,fill=col)
    lg=Image.open(A+('logo-zwart.png' if light else 'logo-wit-lime.png')).convert('RGBA'); lw=230; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS)
    if light:
        la=np.array(lg); la[...,:3]=BORDC; lg=Image.fromarray(la)
    im.alpha_composite(lg,((W-lw)//2,58))
    d.ellipse((66,148,78,160),fill=pun); spaced(d,92,140,rubric,SEMI(23),txt,5)
    # tekst onderaan, van onder naar boven opgebouwd
    sf=SER(112); pf=BLK(100); lh=108
    y=H-96
    if sub: y-=50*len(sub)+22
    y-= lh*len(punch)+lh*len(serif)
    for l in serif: d.text((64,y),l,font=sf,fill=txt); y+=lh
    for l in punch: d.text((66,y+8),l,font=pf,fill=pun); y+=lh
    if sub:
        y+=30
        for l in sub: d.text((68,y),l,font=MED(38),fill=txt); y+=50
    im=im.convert('RGB')
    if grain:
        n=np.random.default_rng(len(name)).normal(0,4,(H,W,1)); im=Image.fromarray(np.clip(np.array(im)+n,0,255).astype(np.uint8))
    im.save(OUT+name+'.jpg',quality=93); return im
# ---- chat-UI op telefoon in tas
def phone_chat():
    src=cv2.imread(B+'tas-telefoon.jpg'); g=cv2.cvtColor(src,cv2.COLOR_BGR2GRAY)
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
O=lambda f:Image.open(f).convert('RGB')
T={}
T['01-martini']=tile('01-martini',grade(fit(O(B+'martini-gordijn.jpg'),.7,.35)),'NIEUW JAAR',['Proost.','We zijn terug.'],['2027 wordt wow.'],['Nieuwe plannen. Nieuwe websites.','En iets wat je nog niet kent ↓'])
T['02-verhaal']=tile('02-verhaal',grade(fit(O(A+'foto-laptop-zw.jpg'),.45,.25),bw=True),'MIJN VERHAAL',['11 jaar L’Oréal.'],['Nu: MediaWow.'],['Van zij-instromer naar eigen zaak.','Zo ging dat.'],wash=.42)
T['03-ai']=tile('03-ai',grade(fit(phone_chat(),.5,.35)),'AI · NU',['Je klant googelt','niet meer.'],['Ze vraagt het AI.'],['Staat jouw zaak erbij? Doe de test ↓'],wash=.55)
T['04-krant']=tile('04-krant',grade(fit(O(B+'krant-stoel.jpg'),.5,.42)),'STELLING',['Niemand leest','je website.'],['Ze scannen 3 sec.'],['Dit moeten ze in die 3 seconden zien ↓'],wash=.56)
T['05-mark']=tile('05-mark',grade(fit(O(A+'mw-mockup-mark-minkman-1-7.jpg'),.5,.85,1.25)),'ECHT WERK · MARK MINKMAN',['Een chef met','een eigen smaak.'],['Een eigen site.'],['Geen template. Swipe voor het resultaat ↓'],wash=.50)
T['06-bed']=tile('06-bed',grade(fit(O(B+'laptop-bed.jpg'),.5,.3)),'ACHTER DE SCHERMEN',['Mijn collega'],['slaapt nooit.'],['Hoe? Dat blijft mijn geheim.'],wash=.56)
T['07-kantoor']=tile('07-kantoor',grade(fit(O(A+'foto-kantoor.jpg'),.5,.2)),'2026 IN 3 LESSEN',['Wat dit jaar','me leerde.'],['Slim is niet lui.'],['Nummer 3 had ik eerder moeten weten.'],wash=.50)
def keyhole():
    im=fit(O(B+'sleutelgat.jpg'),.5,.15).convert('RGBA'); d=ImageDraw.Draw(im); cx,cy=541,555
    lg=Image.open(A+'logo-zwart.png').convert('RGBA'); lw=230; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); la=np.array(lg); la[...,:3]=BORDC; im.alpha_composite(Image.fromarray(la),((W-lw)//2,40))
    d.ellipse((66,148,78,160),fill=BORDC); spaced(d,92,140,'GRATIS',SEMI(23),BORDC,5)
    def c(t,f,y,fill): d.text((cx-d.textlength(t,font=f)/2,y),t,font=f,fill=fill)
    c('Benieuwd hoe',SER(84),cy-205,CREAM); c('jouw website',SER(84),cy-122,CREAM); c('eruitziet?',SER(84),cy-39,CREAM)
    c('Kijk binnen.',BLK(96),cy+62,LIME)
    t='COMMENT PREVIEW'; f=SEMI(30); w=sum(d.textlength(ch,font=f)+6 for ch in t)-6; spaced(d,cx-w/2,1200,t,f,CREAM,6)
    im=im.convert('RGB'); n=np.random.default_rng(3).normal(0,4,(H,W,1)); im=Image.fromarray(np.clip(np.array(im)+n,0,255).astype(np.uint8)); im.save(OUT+'08-sleutelgat.jpg',quality=93); return im
T['08-sleutelgat']=keyhole()
T['09-disco']=tile('09-disco',grade(fit(O(B+'disco.jpg'),.5,.3)),'STELLING',['Je website mag','best opvallen.'],['Saai verkoopt niet.'],['Wanneer is jouw site voor het laatst gezien?'],wash=.55)
order=['09-disco','08-sleutelgat','07-kantoor','06-bed','05-mark','04-krant','03-ai','02-verhaal','01-martini']
tw=360; th=480; g=Image.new('RGB',(3*tw+6,3*th+6),'white')
for k,n in enumerate(order):
    im=T[n]; c=im.crop(((W-1012)//2,0,(W-1012)//2+1012,H)).resize((tw,th),Image.LANCZOS); g.paste(c,((k%3)*(tw+3),(k//3)*(th+3)))
g.save(OUT+'grid.jpg',quality=90)
