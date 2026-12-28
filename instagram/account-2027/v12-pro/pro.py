from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
A='/home/user/MediaWow-/instagram/assets/'; I='/usr/share/fonts/opentype/inter/'
W,H=2160,2700
src=Image.open(A+'mw-mockup-mark-minkman-1-7.jpg').convert('RGB')
a=np.array(src).astype(np.float32)
top=a[:40].mean(axis=(0,1)); bot=a[-40:].mean(axis=(0,1))
# canvas: verloop van bovenkleur naar onderkleur
yy=np.linspace(0,1,H)[:,None,None]
c=np.broadcast_to(top*(1-yy)+bot*yy,(H,W,3)).copy()
im=Image.fromarray(c.astype(np.uint8))
s=2160; m=src.resize((s,s),Image.LANCZOS)
oy=430
mask=Image.new('L',(s,s),255); md=ImageDraw.Draw(mask)
f=180
for i in range(f):
    v=int(255*(i/f)**1.4); md.rectangle([0,i,s,i],fill=v); md.rectangle([0,s-1-i,s,s-1-i],fill=v)
im.paste(m,(0,oy),mask)
d=ImageDraw.Draw(im)
F=lambda n,z:ImageFont.truetype(I+n,z)
INK=(26,24,22); MUT=(120,112,102)
lg=Image.open(A+'logo-zwart.png').convert('RGBA'); lw=300; lg=lg.resize((lw,int(lg.height*lw/lg.width)),Image.LANCZOS); im.paste(lg,(W-144-lw,140),lg)
d.text((144,152),'WEBSITE LATEN MAKEN',font=F('Inter-Medium.otf',36),fill=MUT)
d.text((144,280),'Een website waar je',font=F('InterDisplay-SemiBold.otf',128),fill=INK)
d.text((144,420),'trots op bent.',font=F('InterDisplay-SemiBold.otf',128),fill=INK)
d.text((W//2,2205),'Website voor Mark Minkman, culinair concept',font=F('Inter-Regular.otf',30),fill=MUT,anchor='mm')
# onder
y=2330
d.text((144,y),'“Een geweldige website gebouwd.',font=F('InterDisplay-Medium.otf',52),fill=INK)
d.text((144,y+70),'Een must have voor m’n business.”',font=F('InterDisplay-Medium.otf',52),fill=INK)
d.text((144,y+168),'Google review, Danielle Lek',font=F('Inter-Regular.otf',32),fill=MUT)
d.text((W-144,y+10),'Comment PREVIEW',font=F('Inter-SemiBold.otf',40),fill=INK,anchor='ra')
d.text((W-144,y+70),'en zie je eigen site',font=F('Inter-Regular.otf',32),fill=MUT,anchor='ra')
d.text((W-144,y+168),'Op maat vanaf €2.995',font=F('Inter-Regular.otf',32),fill=MUT,anchor='ra')
im.resize((1080,1350),Image.LANCZOS).save('pro.jpg',quality=95)
