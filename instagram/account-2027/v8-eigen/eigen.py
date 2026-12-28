from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
S=2; W,H=1080*S,1350*S
F='/tmp/claude-0/s/591642167453/scratchpad/fonts/'; I='/usr/share/fonts/opentype/inter/'; A='/home/user/MediaWow-/instagram/assets/'
def f(n,s): return ImageFont.truetype(n,int(s*S))
SER=lambda s:f(F+'is.ttf',s); SIT=lambda s:f(F+'isi.ttf',s); MONO=lambda s:f(F+'jbm.ttf',s)
IN=lambda s:f(I+'Inter-Regular.otf',s); IM=lambda s:f(I+'Inter-Medium.otf',s)
BG=(15,13,12); SAND=(214,192,158); CREAM=(244,238,228); MUT=(150,140,128); LINE=(60,54,48)
y,x=np.mgrid[0:H,0:W].astype(np.float32)
g=np.exp(-(((x-W*.5)/(W*.7))**2+((y-H*.0)/(H*.35))**2))*0.35
bg=np.array(BG,np.float32)*(1-g[...,None])+np.array((110,90,66),np.float32)*g[...,None]+np.random.normal(0,3,(H,W,3))
im=Image.fromarray(np.clip(bg,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
X=lambda v:int(v*S)
def t(xy,s,fn,c,anchor='la'): d.text((X(xy[0]),X(xy[1])),s,font=fn,fill=c,anchor=anchor)
def tw(s,fn): return d.textlength(s,font=fn)/S
# kop
t((60,70),'DOSSIER 01  ·  WEBSITE',MONO(19),SAND)
lg=Image.open(A+'logo-wit.png').convert('RGBA'); lw=X(170); lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); im.paste(lg,(W-X(60)-lw,X(62)),lg)
d.line([X(60),X(110),X(1020),X(110)],fill=LINE,width=X(1.5))
a='Mooi is niet'; t((56,128),a,SER(118),CREAM)
b1='genoeg. '; t((56,240),b1,SER(118),CREAM); t((56+tw(b1,SER(118)),240),'Hij moet',SIT(118),SAND)
t((56,352),'verkopen.',SIT(118),SAND)
# voor / na
def card(box,label,lab_c):
    d.rounded_rectangle([X(box[0]),X(box[1]),X(box[2]),X(box[3])],X(14),outline=LINE,width=X(1.5))
    t((box[0],box[1]-30),label,MONO(18),lab_c)
vb=(60,560,420,980); nb=(450,560,1020,980)
# VOOR: gedateerde site, eigen tekening
old=Image.new('RGB',(X(360),X(420)),(214,214,210)); od=ImageDraw.Draw(old)
od.rectangle([0,0,old.width,X(46)],fill=(60,80,120)); od.text((X(14),X(12)),'Home | Over ons | Diensten | Contact',font=f('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',12),fill=(230,230,230))
od.text((X(20),X(70)),'Welkom op onze',font=f('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',24),fill=(40,40,40))
od.text((X(20),X(100)),'website!',font=f('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',24),fill=(40,40,40))
od.rectangle([X(20),X(150),X(340),X(260)],fill=(180,180,176))
for i in range(6): od.rectangle([X(20),X(280+i*18),X(340-(i%3)*60),X(288+i*18)],fill=(165,165,160))
old=old.filter(ImageFilter.GaussianBlur(X(.6))); old=Image.blend(old,Image.new('RGB',old.size,(120,118,114)),.35)
m=Image.new('L',old.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,old.width-1,old.height-1],X(14),fill=255); im.paste(old,(X(vb[0]),X(vb[1])),m)
mk=Image.open(A+'mw-mockup-mark-minkman-1-7.jpg').convert('RGB').crop((492,612,1508,1166))
nw,nh=X(nb[2]-nb[0]),X(nb[3]-nb[1]); r=max(nw/mk.width,nh/mk.height); mk=mk.resize((int(mk.width*r),int(mk.height*r)),Image.LANCZOS)
ox=mk.width-nw; mk=mk.crop((ox,0,ox+nw,nh))
m=Image.new('L',mk.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,nw-1,nh-1],X(14),fill=255); im.paste(mk,(X(nb[0]),X(nb[1])),m)
d=ImageDraw.Draw(im)
t((vb[0],vb[1]-32),'VOOR',MONO(18),MUT); t((nb[0],nb[1]-32),'NA  ·  ECHT WERK',MONO(18),SAND)
# drie punten
rows=[('01','Je klant ziet in 3 seconden wie je bent.'),('02','Boeken zonder appjes heen en weer.'),('03','Gevonden op Google én door AI.')]
for i,(n,s) in enumerate(rows):
    yy=1020+i*64; d.line([X(60),X(yy),X(1020),X(yy)],fill=LINE,width=X(1.2))
    t((60,yy+16),n,MONO(20),SAND); t((120,yy+10),s,IN(28),CREAM)
d.line([X(60),X(1212),X(1020),X(1212)],fill=LINE,width=X(1.2))
# handtekening
pr=Image.open(A+'portrait.png').convert('RGB'); c=pr.crop((180,170,460,450)).resize((X(84),X(84)),Image.LANCZOS)
m=Image.new('L',c.size,0); ImageDraw.Draw(m).ellipse([0,0,c.width-1,c.height-1],fill=255); im.paste(c,(X(60),X(1238)),m)
t((162,1246),'Mariska',SIT(40),CREAM); t((164,1294),'WEBDESIGN & BRANDING · RHENEN',MONO(15),MUT)
t((1020,1262),'Gratis preview?',SER(30),CREAM,'ra'); t((1020,1300),'COMMENT ‘PREVIEW’',MONO(16),SAND,'ra')
im.resize((1080,1350),Image.LANCZOS).save('eigen.jpg',quality=95)
