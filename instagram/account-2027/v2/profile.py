from PIL import Image, ImageDraw, ImageFont
S='/tmp/claude-0/s/591642167453/scratchpad/'; A='/home/user/MediaWow-/instagram/assets/'
W=1170; INT='/usr/share/fonts/opentype/inter/'
f=lambda n,s: ImageFont.truetype(INT+n,s)
tw=(W-6)//3; th=int(tw*4/3)
Hh=900; im=Image.new('RGB',(W,Hh+3*th+6),'white'); d=ImageDraw.Draw(im)
d.text((40,40),'mediawow',font=f('Inter-Bold.otf',46),fill='black')
p=Image.open(A+'portrait.png').convert('RGB'); s=min(p.size); p=p.crop((0,40,s,40+s)).resize((230,230))
m=Image.new('L',(230,230),0); ImageDraw.Draw(m).ellipse((0,0,229,229),fill=255); im.paste(p,(40,140),m)
for i,(n,l) in enumerate([('2.226','volgers'),('Werk','highlight'),('5,0','Google')]):
    pass
x=330
for n,l in [('2.226','volgers'),('5,0 ★','13 reviews')]:
    d.text((x,190),n,font=f('Inter-Bold.otf',40),fill='black'); d.text((x,245),l,font=f('Inter-Regular.otf',32),fill='black'); x+=330
y=400
d.text((40,y),'Mariska | Webdesign & Branding',font=f('Inter-SemiBold.otf',34),fill='black'); y+=50
for t in ['Websites met wow voor vrouwen die ondernemen','Salons · horeca · coaches · Rhenen','Zie je eigen website binnen 1 minuut ↓']:
    d.text((40,y),t,font=f('Inter-Regular.otf',33),fill='black'); y+=46
d.text((40,y),'mediawow.nl/website-tool',font=f('Inter-SemiBold.otf',33),fill=(0,55,107)); y+=80
hl=[('Werk',(62,15,22)),('Reviews',(237,234,228)),('Werkwijze',(15,15,14)),('Prijzen',(237,234,228)),('Over mij',(62,15,22))]
x=40
for n,c in hl:
    d.ellipse((x,y,x+150,y+150),outline=(210,210,210),width=3); d.ellipse((x+10,y+10,x+140,y+140),fill=c)
    tw_=d.textlength(n,font=f('Inter-Regular.otf',28)); d.text((x+75-tw_/2,y+165),n,font=f('Inter-Regular.otf',28),fill='black'); x+=220
for k in range(9):
    t=Image.open(S+f'acc2/t{k+1}.jpg').resize((tw,th)); im.paste(t,((k%3)*(tw+3),Hh+(k//3)*(th+3)))
im.save(S+'acc2/feed-nieuw-v2.jpg',quality=88)
