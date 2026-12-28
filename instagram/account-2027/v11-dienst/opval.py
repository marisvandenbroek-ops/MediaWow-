from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
import numpy as np
K=2; W,H=1080*K,1350*K
A='/home/user/MediaWow-/instagram/assets/'; S=A+'stijl/'; I='/usr/share/fonts/opentype/inter/'; FT='/tmp/claude-0/s/591642167453/scratchpad/fonts/'
def F(n,s): return ImageFont.truetype(n,int(s*K))
DB=lambda s:F(I+'InterDisplay-Bold.otf',s); DS=lambda s:F(I+'InterDisplay-SemiBold.otf',s); DM=lambda s:F(I+'InterDisplay-Medium.otf',s)
R=lambda s:F(I+'Inter-Regular.otf',s); M=lambda s:F(I+'Inter-Medium.otf',s); SB=lambda s:F(I+'Inter-SemiBold.otf',s); SER=lambda s:F(FT+'is.ttf',s)
X=lambda v:int(round(v*K))
CREAM=(248,242,233); INK=(30,24,19); CAMEL=(196,142,92); MUT=(160,140,120)
def cover(p,w,h,fx=.5,fy=.5):
    im=Image.open(p).convert('RGB'); iw,ih=im.size; r=w/h
    cw,ch=(ih*r,ih) if iw/ih>r else (iw,iw/r); x=(iw-cw)*fx; y=(ih-ch)*fy
    return im.crop((int(x),int(y),int(x+cw),int(y+ch))).resize((w,h),Image.LANCZOS)
# warme donkere achtergrond: plaid, diep espresso getint
bg=cover(S+'mb-3-plaid.jpg',W,H); g=np.array(bg.convert('L')).astype(np.float32)/255
esp=np.array([34,25,19],np.float32); cam=np.array([120,82,52],np.float32)
a=esp+(cam-esp)*(g[...,None]**1.6)*0.55
yy,xx=np.mgrid[0:H,0:W]/np.array([H,W])[:,None,None]
vig=1-0.35*((xx-.6)**2+(yy-.5)**2); a*=vig[...,None]; a+=np.random.normal(0,2.5,a.shape)
bg=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); im=bg.copy(); d=ImageDraw.Draw(im)
def T(xy,s,f,c,anchor='la'): ImageDraw.Draw(im).text((X(xy[0]),X(xy[1])),s,font=f,fill=c,anchor=anchor)
T((72,74),'WEBSITE LATEN MAKEN',M(19),CAMEL)
lg=Image.open(A+'logo-wit.png').convert('RGBA'); lw=X(150); lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); im.paste(lg,(W-X(72)-lw,X(64)),lg)
# reuzentijd
T((52,96),'23:14',DB(330),CAMEL)
T((72,470),'Jij sliep.',DS(64),CREAM); T((72,544),'Zij boekte.',DS(64),CREAM)
T((72,638),'Via een site die voor je verkoopt,',R(26),(214,200,184)); T((72,672),'ook als jij er niet bent.',R(26),(214,200,184))
def shadow(box,r,blur,op,off):
    sh=Image.new('L',(W,H),0); ImageDraw.Draw(sh).rounded_rectangle([X(box[0]+off[0]),X(box[1]+off[1]),X(box[2]+off[0]),X(box[3]+off[1])],X(r),fill=op)
    im.paste((0,0,0),(0,0),sh.filter(ImageFilter.GaussianBlur(X(blur))))
# telefoon als eigen laag, gekanteld
pw,ph=380,780; L=Image.new('RGBA',(X(pw),X(ph)),(0,0,0,0)); ld=ImageDraw.Draw(L)
ld.rounded_rectangle([0,0,X(pw)-1,X(ph)-1],X(58),fill=(16,14,12,255),outline=(90,80,70,255),width=X(2))
sw,sh_=pw-28,ph-28; scr=Image.new('RGB',(X(sw),X(sh_)),(247,242,235)); sd=ImageDraw.Draw(scr)
def st(xy,s,f,c,anchor='la'): sd.text((X(xy[0]),X(xy[1])),s,font=f,fill=c,anchor=anchor)
st((22,22),'23:14',SB(15),INK)
hero=cover(A+'canva/foto-157.jpg',X(sw),X(320),.5,.45); scr.paste(hero,(0,X(56)))
st((22,72),'jouw salon',SER(26),CREAM)
st((22,398),'Rust. Ritueel.',SER(40),INK); st((22,440),'Resultaat.',SER(40),INK)
sd.rounded_rectangle([X(22),X(500),X(sw-22),X(552)],X(26),fill=INK); st((sw/2,526),'Boek je afspraak',M(17),CREAM,'mm')
for i,(dg,dt) in enumerate([('VR','3'),('ZA','4'),('MA','6'),('DI','7')]):
    bw=(sw-44-30)/4; bx=22+i*(bw+10); sel=i==1
    sd.rounded_rectangle([X(bx),X(576),X(bx+bw),X(642)],X(14),fill=(176,124,78) if sel else (236,229,220))
    st((bx+bw/2,598),dg,M(12),(240,226,210) if sel else (120,110,100),'mm'); st((bx+bw/2,622),dt,SB(19),CREAM if sel else INK,'mm')
st((22,664),'10:30 · Knippen & föhnen',M(15),INK)
m=Image.new('L',scr.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,scr.width-1,scr.height-1],X(46),fill=255); L.paste(scr,(X(14),X(14)),m)
ld.rounded_rectangle([X(pw/2-56),X(26),X(pw/2+56),X(54)],X(14),fill=(10,10,10,255))
ang=-7; Lr=L.rotate(ang,expand=True,resample=Image.BICUBIC)
px,py=X(600),X(300)
sh=Image.new('L',(W,H),0); sh.paste(Lr.split()[3],(px+X(-24),py+X(40))); im.paste((0,0,0),(0,0),sh.filter(ImageFilter.GaussianBlur(X(40))).point(lambda v:int(v*.7)))
im.paste(Lr,(px,py),Lr)
# kaarten crème, solide en strak
def card(box,r=22):
    shadow(box,r,30,150,(0,20)); ImageDraw.Draw(im).rounded_rectangle([X(v) for v in box],X(r),fill=CREAM)
card((72,760,560,880))
d=ImageDraw.Draw(im); d.rounded_rectangle([X(96),X(784),X(146),X(834)],X(12),fill=(176,124,78)); T((121,809),'✓',SB(26),CREAM,'mm')
T((164,780),'Nieuwe afspraak',SB(22),INK); T((536,782),'23:14',R(16),(140,124,108),'ra')
T((164,814),'Za 4 jan · 10:30 · Knippen',R(18),(84,72,60)); T((164,844),'Betaald via de site',R(16),(140,124,108))
card((72,912,560,1110))
T((100,936),'★★★★★   GOOGLE REVIEW',M(15),(176,124,78))
for i,l in enumerate(['“Haar uitleg is altijd','duidelijk, direct en','weloverwogen.”']): T((100,970+i*36),l,DM(28),INK)
T((100,1078),'Rody Roeleveld, klant van MediaWow',R(16),(140,124,108))
# onder
d=ImageDraw.Draw(im); d.line([X(72),X(1210),X(1008),X(1210)],fill=(90,72,58),width=X(1))
T((72,1236),'Zie je eigen website binnen 1 minuut.',M(26),CREAM)
T((72,1274),'Comment PREVIEW',SB(26),CAMEL)
T((1008,1238),'Op maat vanaf',R(18),MUT,'ra'); T((1008,1266),'€2.995',SB(28),CREAM,'ra')
im.resize((1080,1350),Image.LANCZOS).save('opval.jpg',quality=95)
