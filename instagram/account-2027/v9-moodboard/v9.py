from PIL import Image, ImageDraw, ImageFont, ImageEnhance
import numpy as np
A='/home/user/MediaWow-/instagram/assets/'; S=A+'stijl/'
IM=lambda s:ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Medium.otf',s)
def crop(p,fx=.5,fy=.5,zoom=1.0):
    im=Image.open(p).convert('RGB'); W,H=im.size; r=1080/1350
    cw,ch=(H*r,H) if W/H>r else (W,W/r); cw/=zoom; ch/=zoom
    x=(W-cw)*fx; y=(H-ch)*fy
    return im.crop((int(x),int(y),int(x+cw),int(y+ch))).resize((1080,1350),Image.LANCZOS)
def grade(im,sat=.78):
    im=ImageEnhance.Color(im).enhance(sat); a=np.array(im).astype(np.float32)
    a=a*0.96+8; a+=np.random.normal(0,2.2,a.shape); return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
def txt(im,lines,col=(250,248,244),pos='bl',size=30):
    d=ImageDraw.Draw(im); f=IM(size); lh=size*1.32
    y0=1350-72-lh*len(lines) if pos[0]=='b' else 80
    for i,l in enumerate(lines):
        x=72 if pos[1]=='l' else 1080-72-d.textlength(l,font=f)
        d.text((x,y0+i*lh),l,font=f,fill=col)
    return im
T={}
T['hak']=txt(grade(crop(S+'mb-4-hak.jpg')),['Je website neemt op.','Ook als jij dat niet doet.'],(30,28,26),'tl')
T['stoel']=grade(crop(S+'env-leren-stoel.jpg',.5,.6))
p=grade(crop(S+'env-pumps.jpg',.5,.45),.85); d=ImageDraw.Draw(p)
lg=Image.open(A+'logo-zwart.png').convert('RGBA'); lg=lg.resize((330,int(lg.height*330/lg.width)),Image.LANCZOS)
lg.putalpha(lg.split()[3].point(lambda v:int(v*.82))); lg=lg.rotate(10.5,expand=True,resample=Image.BICUBIC)
p.paste(lg,(470-lg.width//2,430-lg.height//2),lg)
T['pumps']=p
T['mariska']=txt(grade(crop(A+'portrait.png'),.9),['Mariska. Webdesign & branding.'])
T['telefoon']=txt(grade(crop(S+'env-telefoon-muur.jpg',.72,.5)),['Ze belt niet meer.','Ze googelt je.'],(250,248,244),'tl')
mk=grade(crop(A+'mw-mockup-mark-minkman-1-7.jpg',.5,.5),.9)
T['mark']=txt(mk,['Mark Minkman, nieuwe website.'],(40,38,36))
T['tijdschrift']=txt(grade(crop(S+'mb-5-stoel.jpg')),['Niemand leest je hele website.'])
T['kruk']=grade(crop(S+'env-kruk.jpg',.5,.6))
T['clutch']=txt(grade(crop(S+'env-clutch.jpg',.4,.7)),['Minder. Maar beter.'])
for k,v in T.items(): v.save(k+'.jpg',quality=94)
