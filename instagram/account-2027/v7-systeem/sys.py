from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, sys
S=2; W,H=1080*S,1350*S
F='/tmp/claude-0/s/591642167453/scratchpad/fonts/'; I='/usr/share/fonts/opentype/inter/'
A='/home/user/MediaWow-/instagram/assets/'
def f(n,s): return ImageFont.truetype(n,int(s*S))
P6=lambda s:f(F+'pop600.ttf',s); P5=lambda s:f(F+'pop500.ttf',s)
IN=lambda s:f(I+'Inter-Regular.otf',s); IM=lambda s:f(I+'Inter-Medium.otf',s)
BG=(14,12,11); SAND=(217,196,163); CREAM=(246,240,230); CARD=(26,23,20); LINE=(66,58,50); MUT=(170,158,142)
# achtergrond: zwart met warme zandgloed
y,x=np.mgrid[0:H,0:W].astype(np.float32)
g=np.exp(-(((x-W*.95)/(W*.75))**2+((y-H*.05)/(H*.45))**2))*0.55+np.exp(-(((x-W*.0)/(W*.6))**2+((y-H*.55)/(H*.35))**2))*0.18
bg=np.array(BG,np.float32)[None,None]*(1-g[...,None])+np.array((120,96,68),np.float32)[None,None]*g[...,None]
bg+=np.random.normal(0,3.5,bg.shape)
im=Image.fromarray(np.clip(bg,0,255).astype(np.uint8)); d=ImageDraw.Draw(im)
def X(v): return int(v*S)
def rr(b,r,fill=None,outline=None,w=1.5): d.rounded_rectangle([X(b[0]),X(b[1]),X(b[2]),X(b[3])],X(r),fill=fill,outline=outline,width=X(w))
def t(xy,s,fn,c): d.text((X(xy[0]),X(xy[1])),s,font=fn,fill=c)
def tw(s,fn): return d.textlength(s,font=fn)/S
C=dict(label='Website laten maken', h1='Van volgers', h2='naar boekingen.',
 sub=['Ik ontwerp en bouw een site waarop je klant','meteen ziet wie je bent en direct boekt.'],
 cards=[('Website','Gedateerd'),('Telefoon','Onleesbaar'),('Boeken','Via DM'),('Google','Onvindbaar')],
 p1='Meteen duidelijk wat je doet', panel='Jouw website', badge='Live', url='jouwzaak.nl',
 p2='Perfect op elke telefoon', rk='Nieuwe boeking', r1='Er staat iemand', r2='in je agenda.', p3='Zelf aan te passen')
# label + logo
d.ellipse([X(62),X(84),X(74),X(96)],fill=SAND); t((86,74),C['label'],IM(25),(225,215,200))
lg=Image.open(A+'logo-wit.png').convert('RGBA'); lw=X(190); lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS)
lg.putalpha(lg.split()[3].point(lambda v:int(v*.85))); im.paste(lg,(W-X(62)-lw,X(72)),lg)
# kop
t((58,128),C['h1'],P6(94),CREAM); t((58,232),C['h2'],P6(94),SAND)
for i,s in enumerate(C['sub']): t((62,368+i*40),s,IN(29),(214,205,192))
# vier probleemkaartjes
cw=226; gap=16; x0=58
for i,(k,v) in enumerate(C['cards']):
    xx=x0+i*(cw+gap); yy=470+(i%2)*4-2; rr((xx,yy,xx+cw,yy+92),18,fill=CARD,outline=LINE)
    t((xx+20,yy+16),k,IN(20),MUT); t((xx+20,yy+44),v,IM(27),CREAM)
    cx=xx+cw/2+(-30 if i<2 else 30)
    for j in range(7): d.ellipse([X(cx-2),X(yy+102+j*9),X(cx+2),X(yy+106+j*9)],fill=(120,108,94))
# paneel
px0,py0,px1,py1=58,620,1022,1086
rr((px0,py0,px1,py1),26,fill=(20,18,16),outline=LINE)
d.ellipse([X(84),X(651),X(94),X(661)],fill=SAND); t((106,640),C['panel'],IM(24),CREAM)
bw=tw(C['badge'],IM(21))+36; rr((px1-26-bw,638,px1-26,672),17,outline=SAND,w=1.5); t((px1-26-bw+18,642),C['badge'],IM(21),SAND)
d.line([X(px0),X(690),X(px1),X(690)],fill=LINE,width=X(1.5))
rr((84,706,360,740),17,fill=(34,30,26)); t((102,710),C['url'],IN(20),(200,190,176))
# echt werk in het paneel
mk=Image.open(A+'mw-mockup-mark-minkman-1-7.jpg').convert('RGB').crop((492,612,1508,1166))
bx=(84,756,996,1060); mk=mk.resize((X(bx[2]-bx[0]),X(bx[3]-bx[1])),Image.LANCZOS)
m=Image.new('L',mk.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,mk.size[0]-1,mk.size[1]-1],X(16),fill=255)
im.paste(mk,(X(bx[0]),X(bx[1])),m); d=ImageDraw.Draw(im)
def pill(cx,cy,n,s):
    fn=IM(27); w=tw(s,fn)+96; x=cx-w/2 if cx else 0
    rr((x,cy-29,x+w,cy+29),29,fill=SAND)
    d.ellipse([X(x+10),X(cy-21),X(x+52),X(cy+21)],fill=BG); t((x+24,cy-16),str(n),IM(23),SAND); t((x+66,cy-18),s,fn,BG)
pill(540,620,1,C['p1'])
# Mariska als vaste figuur
fig=Image.open('/tmp/claude-0/s/591642167453/scratchpad/acc2/src/'+sys.argv[2]).convert('RGBA'); fig=fig.crop(fig.getbbox())
fh=X(400); fig=fig.resize((int(fig.width*fh/fig.height),fh),Image.LANCZOS)
sh=Image.new('L',(fig.width+X(80),X(40)),0); ImageDraw.Draw(sh).ellipse([X(20),X(5),sh.width-X(20),X(35)],fill=150); sh=sh.filter(ImageFilter.GaussianBlur(X(10)))
im.paste((0,0,0),(X(40),H-X(55)),sh); im.paste(fig,(X(70),H-X(40)-fh),fig); d=ImageDraw.Draw(im)
pill(None,0,0,'') if False else None
# pil 2 en reactiekaart
def pill_at(x,cy,n,s):
    fn=IM(27); w=tw(s,fn)+96; rr((x,cy-29,x+w,cy+29),29,fill=SAND)
    d.ellipse([X(x+10),X(cy-21),X(x+52),X(cy+21)],fill=BG); t((x+24,cy-16),str(n),IM(23),SAND); t((x+66,cy-18),s,fn,BG)
pill_at(470,1086,2,C['p2'])
rr((552,1134,1040,1272),22,fill=(24,21,19),outline=LINE); rr((540,1124,1028,1262),22,fill=CARD,outline=(90,80,68))
t((570,1140),C['rk'],IN(21),MUT); t((570,1168),C['r1'],P5(31),CREAM); t((570,1204),C['r2'],P5(31),CREAM)
pill_at(576,1290,3,C['p3'])
im=im.resize((1080,1350),Image.LANCZOS); im.save(sys.argv[1],quality=95)
