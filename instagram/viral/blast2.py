import subprocess, numpy as np, random
from PIL import Image, ImageDraw, ImageOps, ImageChops, ImageEnhance
random.seed(7); np.random.seed(7)
W,H,FPS=1080,1920,30
V='/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/viral/'
def T(k):
    im=Image.open(f'w_{k}.png').convert('RGBA'); return im.crop(im.getbbox())
w={k:T(k) for k in ['iedereen','heeft','dezelfde','website','behalve','deze','geen','template','mw','vraag']+[f'l{i}' for i in range(7)]}
sites=['brasa','atelier-blond','studio-moed','huid','lilou','minkman']
LAB=['l0','l1','l2','l4','l6','l5']
CONCEPT={'brasa','atelier-blond','studio-moed','huid'}
def site(s,i,bw=False):
    im=Image.open(f'{V}{s}/f{min(i,59 if s in CONCEPT else 47):03d}.jpg').convert('RGB')
    im=im.resize((W,int(im.height*W/im.width)),Image.LANCZOS); im=im.crop((0,0,W,H))
    if bw: im=ImageEnhance.Contrast(ImageOps.grayscale(im).convert('RGB')).enhance(1.4)
    return im
def template(seed):  # generieke template-site als wireframe
    r=random.Random(seed); g=r.randint(200,225)
    im=Image.new('RGB',(W,H),(g,g,g)); d=ImageDraw.Draw(im)
    d.rectangle((0,0,W,140),fill=(g-30,)*3); d.rectangle((60,50,300,90),fill=(g-60,)*3)
    d.rectangle((60,220,W-60,900),fill=(g-45,)*3)
    d.rectangle((120,560,W-120,640),fill=(g-80,)*3); d.rectangle((340,720,W-340,800),fill=(90,110,200))
    for i in range(3): d.rectangle((60+i*330,980,360+i*330,1400),fill=(g-35,)*3)
    d.rectangle((60,1500,W-60,1700),fill=(g-25,)*3)
    return im
grain=[Image.fromarray((np.random.rand(H//2,W//2)*255).astype(np.uint8)).resize((W,H)) for _ in range(6)]
def finish(c,f,shake=0,rgb=0):
    c=c.convert('RGB')
    if shake:
        dx,dy=random.randint(-shake,shake),random.randint(-shake,shake); c=ImageChops.offset(c,dx,dy)
    if rgb:
        r,g,b=c.split(); c=Image.merge('RGB',(ImageChops.offset(r,rgb,0),g,ImageChops.offset(b,-rgb,0)))
    gr=grain[f%6]; c=Image.blend(c,Image.merge('RGB',(gr,gr,gr)),0.06)
    return c
def slam(c,t,k,cx=W//2,cy=H//2,maxw=880):
    img=w[k]; s=min(1,maxw/img.width); s*=1.35-0.35*min(k_:=t/0.12,1) if t<0.12 else 1
    im=img.resize((int(img.width*s),int(img.height*s)),Image.LANCZOS)
    c.alpha_composite(im,(int(cx-im.width/2),int(cy-im.height/2)))
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','21','-movflags','+faststart','/home/user/MediaWow-/instagram/viral/blast-reel-v2.mp4'],stdin=subprocess.PIPE)
out=lambda im: enc.stdin.write(im.tobytes())
f=0
# A: IEDEREEN HEEFT DEZELFDE WEBSITE.
seq=[('iedereen',12,None),('heeft',12,None),('dezelfde',18,'tpl'),('website',24,'tpl')]
for k,n,bg in seq:
    for i in range(n):
        t=i/FPS
        c=(template(f//2) if bg else Image.new('RGB',(W,H),(0,0,0))).convert('RGBA')
        if bg: c=Image.blend(c,Image.new('RGBA',(W,H),(0,0,0,255)),0.45)
        slam(c,t,k)
        out(finish(c,f,shake=14 if i<4 else 0)); f+=1
# B: glitch overgang
for i in range(8):
    c=site(sites[i%6],10,bw=True).convert('RGBA')
    out(finish(c,f,shake=30,rgb=40-i*4)); f+=1
# C: BEHALVE / DEZE.
for i in range(14):
    c=Image.new('RGBA',(W,H),(0,0,0,255)); slam(c,i/FPS,'behalve'); out(finish(c,f,shake=10 if i<4 else 0)); f+=1
for i in range(22):
    c=site('brasa',40).convert('RGBA'); c=Image.blend(c,Image.new('RGBA',(W,H),(0,0,0,255)),0.55)
    slam(c,i/FPS,'deze'); out(finish(c,f,shake=18 if i<5 else 0,rgb=12 if i<3 else 0)); f+=1
# D: 6 sites full-bleed, kleur, met label-slam
for si,s in enumerate(sites):
    for i in range(30):
        z=1.12-0.12*min(i/6,1)
        im=site(s,int(i*2) if s in CONCEPT else int(i*0.9)); im=im.resize((int(W*z),int(H*z)),Image.LANCZOS); l=(im.width-W)//2; im=im.crop((l,(im.height-H)//2,l+W,(im.height-H)//2+H))
        c=im.convert('RGBA')
        band=Image.new('RGBA',(W,330),(0,0,0,170)); c.alpha_composite(band,(0,H-420))
        img=w[LAB[si]]; s2=min(1,980/img.width)*(1.3-0.3*min(i/4,1)); lab=img.resize((int(img.width*s2),int(img.height*s2)),Image.LANCZOS)
        c.alpha_composite(lab,(60,H-400+ (260-lab.height)//2))
        ImageDraw.Draw(c).rectangle((60,H-120,60+int(300*min(i/8,1)),H-104),fill=(232,242,122,255))
        out(finish(c,f,shake=12 if i<3 else 0,rgb=30 if i<2 else 0)); f+=1
# E: GEEN TEMPLATE. / MEDIAWOW
for i in range(100):
    t=i/FPS; c=Image.new('RGBA',(W,H),(0,0,0,255))
    slam(c,t,'geen',cy=700)
    if t>0.3: slam(c,t-0.3,'template',cy=980)
    if t>0.9: slam(c,t-0.9,'mw',cy=1300,maxw=760)
    if t>1.5:
        q=w['vraag']; c.alpha_composite(q,((W-q.width)//2,1520))
    out(finish(c,f,shake=12 if (i<4 or 9<=i<13 or 27<=i<31) else 0)); f+=1
enc.stdin.close(); enc.wait(); print('frames',f, f/FPS,'s')
