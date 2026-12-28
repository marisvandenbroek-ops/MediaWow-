from PIL import Image, ImageDraw, ImageFont, ImageEnhance
import numpy as np, sys
sys.path.insert(0,'/tmp/claude-0/s/591642167453/scratchpad/v9')
A='/home/user/MediaWow-/instagram/assets/'; S=A+'stijl/'; I='/usr/share/fonts/opentype/inter/'
def F(w,s): return ImageFont.truetype(I+{'r':'Inter-Regular.otf','m':'Inter-Medium.otf','s':'Inter-SemiBold.otf','b':'Inter-Bold.otf'}[w],s)
def crop(p,fx=.5,fy=.5,W=1080,H=1350):
    im=Image.open(p).convert('RGB'); w,h=im.size; r=W/H
    cw,ch=(h*r,h) if w/h>r else (w,w/r); x=(w-cw)*fx; y=(h-ch)*fy
    return im.crop((int(x),int(y),int(x+cw),int(y+ch))).resize((W,H),Image.LANCZOS)
def grade(im,sat=.78):
    im=ImageEnhance.Color(im).enhance(sat); a=np.array(im).astype(np.float32)*0.96+8
    a+=np.random.normal(0,2,a.shape); return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
PAPER=(236,233,228); INK=(24,23,22); GREY=(120,116,110); RULE=(200,196,190)
def foot(d,n,col=GREY):
    d.text((72,1290),'MEDIAWOW',font=F('m',18),fill=col)
    d.text((1008,1290),f'{n}/4',font=F('m',18),fill=col,anchor='ra')
# 1 cover
s=grade(crop(S+'env-telefoon-muur.jpg',.72,.5)); d=ImageDraw.Draw(s)
d.text((72,90),'Ze belt niet meer.',font=F('s',72),fill=INK); d.text((72,176),'Ze googelt je.',font=F('s',72),fill=INK)
d.text((72,1196),'Zo zorg je dat ze dan bij jou uitkomt  →',font=F('m',26),fill=INK); foot(d,1,(60,58,56)); s.save('1.jpg',quality=94)
# 2 probleem
s=Image.new('RGB',(1080,1350),PAPER); d=ImageDraw.Draw(s)
d.text((72,90),'WEBSITE LATEN MAKEN',font=F('m',20),fill=GREY)
for i,l in enumerate(['Hier haakt je','klant op af.']): d.text((72,150+i*84),l,font=F('s',74),fill=INK)
items=[('Je site oogt gedateerd','Ze twijfelt of je nog bestaat.'),('Onleesbaar op de telefoon','En daar kijkt ze juist op.'),('Boeken gaat via DM','Te veel moeite. Ze klikt weg.'),('Niet te vinden','Niet op Google, niet in ChatGPT.')]
y=470
for k,v in items:
    d.line([72,y,1008,y],fill=RULE,width=2); d.text((72,y+34),k,font=F('s',38),fill=INK); d.text((72,y+86),v,font=F('r',28),fill=GREY); y+=180
d.line([72,y,1008,y],fill=RULE,width=2); foot(d,2); s.save('2.jpg',quality=94)
# 3 oplossing: echt werk + wat ik doe
s=Image.new('RGB',(1080,1350),PAPER); d=ImageDraw.Draw(s)
mk=grade(crop(A+'mw-mockup-mark-minkman-1-7.jpg',.5,.42,1080,640),.9); s.paste(mk,(0,0)); d=ImageDraw.Draw(s)
d.text((72,592),'MARK MINKMAN  ·  ECHT WERK',font=F('m',18),fill=(90,88,84))
d.text((72,700),'Wat ik voor je maak.',font=F('s',62),fill=INK)
rows=[('01','Jouw stijl, meteen herkenbaar.'),('02','Eén duidelijke knop: boeken of bellen.'),('03','Perfect op elke telefoon.'),('04','Gevonden op Google én door AI.')]
y=820
for n,t in rows:
    d.line([72,y,1008,y],fill=RULE,width=2); d.text((72,y+28),n,font=F('m',26),fill=GREY); d.text((140,y+22),t,font=F('m',34),fill=INK); y+=96
d.line([72,y,1008,y],fill=RULE,width=2); foot(d,3); s.save('3.jpg',quality=94)
# 4 resultaat + actie
s=grade(crop(S+'env-kruk.jpg',.5,.65)); d=ImageDraw.Draw(s); W=(242,239,234)
for i,l in enumerate(['Ze weet wie je bent','voordat ze belt.']): d.text((72,96+i*80),l,font=F('s',66),fill=W)
d.text((72,1080),'Benieuwd hoe jouw site eruit kan zien?',font=F('m',30),fill=W)
d.rounded_rectangle([72,1140,560,1212],36,outline=W,width=2); d.text((316,1176),'Comment PREVIEW',font=F('s',30),fill=W,anchor='mm')
foot(d,4,(170,166,160)); s.save('4.jpg',quality=94)
from PIL import Image as Im
g=Im.new('RGB',(4*540+30,675),'white')
for i in range(4): g.paste(Im.open(f'{i+1}.jpg').resize((540,675)),(i*550,0))
g.save('overzicht.jpg',quality=90)
