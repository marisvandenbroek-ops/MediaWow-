from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
import numpy as np
K=2; W,H=1080*K,1350*K
A='/home/user/MediaWow-/instagram/assets/'; S=A+'stijl/'; I='/usr/share/fonts/opentype/inter/'; FT='/tmp/claude-0/s/591642167453/scratchpad/fonts/'
def F(n,s): return ImageFont.truetype(n,int(s*K))
DS=lambda s:F(I+'InterDisplay-SemiBold.otf',s); DM=lambda s:F(I+'InterDisplay-Medium.otf',s)
R=lambda s:F(I+'Inter-Regular.otf',s); M=lambda s:F(I+'Inter-Medium.otf',s); SB=lambda s:F(I+'Inter-SemiBold.otf',s)
SER=lambda s:F(FT+'is.ttf',s)
X=lambda v:int(round(v*K))
CREAM=(250,246,240); INK=(28,24,20); MUT=(128,112,96); CAMEL=(168,118,72); TXT=INK
def cover(p,w,h,fx=.5,fy=.5):
    im=Image.open(p).convert('RGB'); iw,ih=im.size; r=w/h
    cw,ch=(ih*r,ih) if iw/ih>r else (iw,iw/r); x=(iw-cw)*fx; y=(ih-ch)*fy
    return im.crop((int(x),int(y),int(x+cw),int(y+ch))).resize((w,h),Image.LANCZOS)
# achtergrond: moodboardkamer, gedempt en donkerder voor leesbaarheid
bg=cover(S+'mb-3-plaid.jpg',W,H,.5,.5); bg=ImageEnhance.Color(bg).enhance(1.08)
a=np.array(bg).astype(np.float32); yy=np.linspace(0,1,H)[:,None,None]
w=np.clip(1-(yy-.18)/.22,0,1)**1.5; a=a*1.12; a=a*(1-w[...]*.82)+np.array([244,238,229])*w*.82
a=a*np.array([1.0,0.985,0.95])
bg=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); im=bg.copy()
def shadow(box,r,blur=40,op=150,off=(0,24)):
    sh=Image.new('L',(W,H),0); ImageDraw.Draw(sh).rounded_rectangle([X(box[0]+off[0]),X(box[1]+off[1]),X(box[2]+off[0]),X(box[3]+off[1])],X(r),fill=op)
    sh=sh.filter(ImageFilter.GaussianBlur(X(blur))); im.paste((0,0,0),(0,0),sh)
def glass(box,r=22,tint=(252,248,242),op=.72):
    shadow(box,r,34,70,(0,18))
    x0,y0,x1,y1=[X(v) for v in box]; reg=bg.crop((x0,y0,x1,y1)).filter(ImageFilter.GaussianBlur(X(18)))
    reg=Image.blend(reg,Image.new('RGB',reg.size,tint),op)
    m=Image.new('L',reg.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,reg.width-1,reg.height-1],X(r),fill=255)
    im.paste(reg,(x0,y0),m); ImageDraw.Draw(im).rounded_rectangle([x0,y0,x1,y1],X(r),outline=(255,255,255,0),width=X(1.2))
    d=ImageDraw.Draw(im); d.rounded_rectangle([x0,y0,x1,y1],X(r),outline=(255,255,255),width=X(1.5))
d=ImageDraw.Draw(im)
def T(xy,s,f,c,anchor='la'): ImageDraw.Draw(im).text((X(xy[0]),X(xy[1])),s,font=f,fill=c,anchor=anchor)
# kop
T((72,74),'WEBSITE LATEN MAKEN',M(19),CAMEL)
lg=Image.open(A+'logo-zwart.png').convert('RGBA'); lw=X(150); lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); im.paste(lg,(W-X(72)-lw,X(64)),lg)
T((68,128),'Ze vond je om 23:12.',DS(70),INK); T((68,212),'Om 23:14 had ze geboekt.',DS(70),INK)
T((72,312),'Een site die voor je verkoopt, ook als jij er niet bent.',R(27),(84,72,60))
# telefoon
px0,py0,pw,ph=600,400,392,800
shadow((px0,py0,px0+pw,py0+ph),58,50,120,(-10,36))
d=ImageDraw.Draw(im); d.rounded_rectangle([X(px0),X(py0),X(px0+pw),X(py0+ph)],X(58),fill=(18,18,18),outline=(70,68,66),width=X(2))
sx0,sy0,sx1,sy1=px0+14,py0+14,px0+pw-14,py0+ph-14
scr=Image.new('RGB',(X(sx1-sx0),X(sy1-sy0)),(246,243,238)); sd=ImageDraw.Draw(scr)
def st(xy,s,f,c,anchor='la'): sd.text((X(xy[0]),X(xy[1])),s,font=f,fill=c,anchor=anchor)
sw=sx1-sx0
st((22,22),'9:41',SB(15),INK); 
hero=cover(A+'canva/foto-157.jpg',X(sw),X(330),.5,.45); hero=ImageEnhance.Color(hero).enhance(.95); scr.paste(hero,(0,X(56)))
st((22,72),'jouw salon',SER(26),CREAM); sd.line([X(sw-46),X(84),X(sw-24),X(84)],fill=CREAM,width=X(2)); sd.line([X(sw-46),X(92),X(sw-24),X(92)],fill=CREAM,width=X(2))
st((22,410),'Rust. Ritueel.',SER(42),INK); st((22,454),'Resultaat.',SER(42),INK)
st((22,512),'Behandelingen in Rhenen, met aandacht.',R(15),(110,106,100))
sd.rounded_rectangle([X(22),X(548),X(sw-22),X(600)],X(26),fill=INK); st((sw/2,574),'Boek je afspraak',M(17),CREAM,'mm')
# mini boekingsrij
for i,(dg,dt) in enumerate([('VR','3'),('ZA','4'),('MA','6'),('DI','7')]):
    bx=22+i*((sw-44-30)/4+10); bw=(sw-44-30)/4
    sel=i==1; sd.rounded_rectangle([X(bx),X(624),X(bx+bw),X(690)],X(14),fill=CAMEL if sel else (236,229,220))
    st((bx+bw/2,646),dg,M(12),(200,196,190) if sel else (120,116,110),'mm'); st((bx+bw/2,670),dt,SB(19),CREAM if sel else INK,'mm')
st((22,710),'10:30 · Knippen & föhnen',M(15),INK)
sd.rounded_rectangle([X(sw/2-60),X(sy1-sy0-22),X(sw/2+60),X(sy1-sy0-17)],X(3),fill=INK)
m=Image.new('L',scr.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,scr.width-1,scr.height-1],X(46),fill=255); im.paste(scr,(X(sx0),X(sy0)),m)
d=ImageDraw.Draw(im); d.rounded_rectangle([X(px0+pw/2-58),X(py0+26),X(px0+pw/2+58),X(py0+56)],X(15),fill=(10,10,10))
# kaart 1: gevonden in Google
glass((72,450,552,600))
T((100,474),'GOOGLE  ·  23:12',M(15),MUT)
d=ImageDraw.Draw(im); d.rounded_rectangle([X(100),X(504),X(524),X(546)],X(21),fill=(255,255,255),outline=(226,218,208),width=X(1))
T((124,514),'salon rhenen open zaterdag',R(19),(60,58,56))
T((100,560),'jouwsalon.nl  ·  Boek direct online',M(18),INK)
# kaart 2: melding, half over de telefoon
glass((430,700,900,830),24,(252,248,242),.82)
d=ImageDraw.Draw(im); d.rounded_rectangle([X(456),X(726),X(506),X(776)],X(12),fill=CAMEL); T((481,751),'✓',SB(26),CREAM,'mm')
T((524,722),'Nieuwe afspraak',SB(22),INK); T((876,724),'23:14',R(16),MUT,'ra')
T((524,756),'Za 4 jan · 10:30 · Knippen & föhnen',R(18),(70,62,54)); T((524,786),'Betaald via de site',R(16),MUT)
# kaart 3: echte review
glass((72,890,540,1100))
T((100,916),'★★★★★   GOOGLE REVIEW',M(15),CAMEL)
for i,l in enumerate(['“Haar uitleg is altijd','duidelijk, direct en','weloverwogen.”']): T((100,950+i*36),l,DM(28),INK)
T((100,1062),'Rody Roeleveld, klant van MediaWow',R(16),MUT)
# onderkant
glass((48,1236,1032,1330),26,(252,248,242),.86)
T((80,1250),'Zie je eigen website binnen 1 minuut.',M(24),INK)
T((80,1286),'Comment PREVIEW',SB(24),CAMEL)
T((1000,1252),'Op maat vanaf',R(18),(84,72,60),'ra'); T((1000,1280),'€2.995',SB(26),INK,'ra')
im.resize((1080,1350),Image.LANCZOS).save('tof-warm.jpg',quality=95)
