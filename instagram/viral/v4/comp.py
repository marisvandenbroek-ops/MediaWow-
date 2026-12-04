import subprocess, numpy as np, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops
random.seed(3); np.random.seed(3)
W,H,FPS=1080,1920,30
OUT=sys.argv[1] if len(sys.argv)>1 else '/home/user/MediaWow-/instagram/viral/blast-reel-v4.mp4'
def T(k):
    im=Image.open(f't_{k}.png').convert('RGBA'); return im.crop(im.getbbox())
tx={k:T(k) for k in ['h1','h2','h3','kick','end1','end2','note']}
S=['brasa','blond','huid','moed']
L={k:T('L'+k) for k in S}; WL={k:T('W'+k) for k in S}
ACC={'brasa':(243,239,230),'blond':(21,20,19),'huid':(239,233,225),'moed':(238,240,230)}
logo=Image.open('/home/user/MediaWow-/instagram/assets/logo-wit.png').convert('RGBA'); logo=logo.resize((240,int(240*logo.height/logo.width)),Image.LANCZOS)
DARK=(18,15,14)
eo=lambda x:1-(1-min(max(x,0),1))**3
def mob(k,i):
    im=Image.open(f'{k}/f{min(max(i,0),95):03d}.jpg').convert('RGB'); return im.resize((W,int(im.height*W/im.width)),Image.LANCZOS).crop((0,0,W,H))
desk={k:Image.open(f'{k}/desk.jpg').convert('RGB') for k in S}
grain=[Image.fromarray((np.random.rand(H//2,W//2)*255).astype(np.uint8)).resize((W,H)) for _ in range(6)]
def fin(c,f,shake=0,rgb=0):
    c=c.convert('RGB')
    if shake: c=ImageChops.offset(c,random.randint(-shake,shake),random.randint(-shake,shake))
    if rgb:
        r,g,b=c.split(); c=Image.merge('RGB',(ImageChops.offset(r,rgb,0),g,ImageChops.offset(b,-rgb,0)))
    g=grain[f%6]; return Image.blend(c,Image.merge('RGB',(g,g,g)),0.045)
def put(c,t,cx,cy,s=1.0,a=1.0):
    if s!=1.0: t=t.resize((max(1,int(t.width*s)),max(1,int(t.height*s))),Image.LANCZOS)
    if a<1: t=t.copy(); t.putalpha(t.getchannel('A').point(lambda v:int(v*a)))
    c.alpha_composite(t,(int(cx-t.width/2),int(cy-t.height/2)))
def browser(k,w=980):
    d=desk[k]; h=int(w*d.height/d.width); bar=44
    card=Image.new('RGBA',(w,h+bar),(0,0,0,0)); m=Image.new('L',card.size,0); ImageDraw.Draw(m).rounded_rectangle((0,0,w-1,h+bar-1),18,fill=255)
    base=Image.new('RGBA',card.size,(250,250,248,255)); dr=ImageDraw.Draw(base)
    for j,col in enumerate([(236,106,94),(244,191,79),(97,197,84)]): dr.ellipse((22+j*26,15,36+j*26,29),fill=col)
    dr.rounded_rectangle((w//2-200,10,w//2+200,34),12,fill=(232,232,228))
    base.paste(d.resize((w,h),Image.LANCZOS),(0,bar)); card.paste(base,(0,0),m)
    sh=Image.new('RGBA',(w+160,h+bar+160),(0,0,0,0)); ImageDraw.Draw(sh).rounded_rectangle((80,100,w+80,h+bar+80),24,fill=(0,0,0,110)); sh=sh.filter(ImageFilter.GaussianBlur(34))
    return card,sh
BR={k:browser(k) for k in S}
grad=Image.new('L',(1,H)); grad.putdata([int(min(1,max(0,(y-H*0.6)/(H*0.2)))**1.2*248) for y in range(H)]); grad=grad.resize((W,H))
SHADE=Image.new('RGBA',(W,H),(0,0,0,255)); SHADE.putalpha(grad)
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','23','-preset','slow','-movflags','+faststart',OUT],stdin=subprocess.PIPE)
f=0
def out(c,**kw):
    global f; enc.stdin.write(fin(c,f,**kw).tobytes()); f+=1
# HOOK 2.0s
for i in range(60):
    t=i/FPS; c=Image.new('RGBA',(W,H),DARK+(255,))
    if t>=1.0:
        d=desk[S[(i//4)%4]].resize((int(W*1.9),int(W*1.9*900/1440)),Image.LANCZOS); d=d.crop(((d.width-W)//2,0,(d.width-W)//2+W,d.height))
        bg=Image.new('RGB',(W,H),DARK); bg.paste(d,(0,(H-d.height)//2)); bg=ImageEnhance.Brightness(bg).enhance(0.38)
        c=bg.convert('RGBA')
    put(c,tx['kick'],W//2,300,1,eo(t/0.3))
    if t<0.5: k=eo(t/0.12); put(c,tx['h1'],W//2,H//2,1.25-0.25*k,k)
    elif t<1.0: k=eo((t-0.5)/0.12); put(c,tx['h2'],W//2,H//2,1.25-0.25*k,k)
    else: k=eo((t-1.0)/0.12); put(c,tx['h3'],W//2,H//2,1.3-0.3*k,k)
    sh=12 if (i%15)<3 else 0
    out(c,shake=sh,rgb=14 if i in (30,31) else 0)
# SITES 4 x 2.8s
for k in S:
    card,sh=BR[k]; acc=ACC[k]
    for i in range(84):
        t=i/FPS
        if i<22:
            c=Image.new('RGBA',(W,H),acc+(255,))
            e=eo(t/0.45); s=1.08-0.08*e+0.02*t
            cc=card.resize((int(card.width*s),int(card.height*s)),Image.LANCZOS); ss=sh.resize((int(sh.width*s),int(sh.height*s)))
            y=1180+int(260*(1-e))
            c.alpha_composite(ss,((W-ss.width)//2,y-ss.height//2)); c.alpha_composite(cc,((W-cc.width)//2,y-cc.height//2))
            kl=eo(t/0.25); put(c,L[k],W//2,520+int(30*(1-kl)),1.0,kl)
            out(c,shake=10 if i<2 else 0)
        else:
            j=i-22; idx=int(j*95/61)
            z=1.10-0.10*eo(j/8)
            im=mob(k,idx)
            if z>1: im=im.resize((int(W*z),int(H*z)),Image.LANCZOS); im=im.crop(((im.width-W)//2,0,(im.width-W)//2+W,H))
            c=im.convert('RGBA'); c.alpha_composite(SHADE)
            if j<3: c=Image.blend(c,Image.new('RGBA',(W,H),(255,255,255,255)),0.6-0.2*j)
            kl=eo((j-4)/8); put(c,WL[k],W//2,H-260+int(40*(1-kl)),0.82,kl)
            out(c,rgb=18 if j<2 else 0)
# FINALE 3.6s
PW,PHh=236,512
mk=Image.new('L',(PW,PHh),0); ImageDraw.Draw(mk).rounded_rectangle((0,0,PW-1,PHh-1),30,fill=255)
for i in range(108):
    t=i/FPS; c=Image.new('RGBA',(W,H),DARK+(255,))
    for n,k in enumerate(S):
        e=eo((t-n*0.07)/0.5)
        im=Image.open(f'{k}/f{min(95,int(i*0.9)):03d}.jpg').convert('RGB').resize((PW,PHh),Image.LANCZOS)
        ph=Image.new('RGBA',(PW+16,PHh+16),(0,0,0,0)); ImageDraw.Draw(ph).rounded_rectangle((0,0,PW+15,PHh+15),36,fill=(40,36,34,255)); ph.paste(im,(8,8),mk)
        x=40+n*(PW+20)+8; y=1080+(40 if n%2 else 0)+int(500*(1-e))
        c.alpha_composite(ph,(x,y-PHh//2))
    k=eo((t-0.3)/0.3); put(c,tx['end1'],W//2,470,1.15-0.15*k if t>0.3 else 1.15,k)
    if t>1.0: put(c,tx['end2'],W//2,1530,1,eo((t-1.0)/0.3))
    if t>1.3: a=eo((t-1.3)/0.4); put(c,logo,W//2,1690,1,a); put(c,tx['note'],W//2,1840,1,a)
    out(c,shake=10 if 9<=i<12 else 0)
enc.stdin.close(); enc.wait(); print('frames',f,f/FPS)
