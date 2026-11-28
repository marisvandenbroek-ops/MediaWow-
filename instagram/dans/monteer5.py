import subprocess, numpy as np
from PIL import Image, ImageFilter, ImageEnhance
S='/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/dans/'
W,H,FPS=1080,1920,30
txt=Image.open(S+'tekst2.png').convert('RGBA'); txt=txt.crop(txt.getbbox())
BG=Image.open('achtergrond-hip.jpg').convert('RGB')
beats=[3.85+0.58*k for k in range(13)]
# exact gemeten uit de sjabloon-tekst in haar eigen video: (start, hoogte, middelpunt x, y)
STEPS=[(4.40,170,536,945),(4.93,460,531,922),(5.60,833,523,892)]
def tstate(t):
    cur=None
    for i,(t0,h,cx,cy) in enumerate(STEPS):
        if t>=t0:
            k=min((t-t0)/0.07,1)
            if i==0: cur=(h*k,cx,cy)
            else:
                ph,px,py=STEPS[i-1][1:]
                e=1-(1-k)**2; cur=(ph+(h-ph)*e,px+(cx-px)*e,py+(cy-py)*e)
    return cur
dec=subprocess.Popen(['ffmpeg','-loglevel','error','-c:v','libvpx-vp9','-i',S+'cut.webm','-f','rawvideo','-pix_fmt','rgba','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i','eigen-tekst.mov','-map','0:v','-map','1:a?','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-c:a','aac','-shortest','-movflags','+faststart','dans-reel-hip.mp4'],stdin=subprocess.PIPE)
f=0
while True:
    buf=dec.stdout.read(W*H*4)
    if len(buf)<W*H*4: break
    t=f/FPS; me=Image.frombytes('RGBA',(W,H),buf)
    a=me.getchannel('A').filter(ImageFilter.GaussianBlur(1.2)); rgb=me.convert('RGB')
    bz=1.04+0.02*np.sin(t*0.6); bg=BG.resize((int(W*bz),int(H*bz))); bl=(bg.width-W)//2+int(12*np.sin(t*0.5)); bg=bg.crop((bl,(bg.height-H)//2,bl+W,(bg.height-H)//2+H))
    for bt in beats:
        if 0<=t-bt<0.12: bg=ImageEnhance.Brightness(bg).enhance(1.06)
    MS=1.06; me2=rgb.resize((int(W*MS),int(H*MS))); a2=a.resize(me2.size); ox=(W-me2.width)//2; oy=H-me2.height+40
    bg.paste(me2,(ox,oy),a2); im=bg
    st=tstate(t)
    if st and st[0]>8:
        th=int(st[0]); tw=int(txt.width*th/txt.height); tt=txt.resize((tw,th),Image.BICUBIC)
        cx=int(st[1]*MS+ox); cy=int(st[2]*MS+oy)
        im.paste(tt,(cx-tw//2,cy-th//2),tt)
    z=1.0+0.03*min(t/3.85,1)
    for b in beats:
        if 0<=t-b<0.3: z+=0.12*(1-(t-b)/0.3)**2
    if 3.7<=t<3.95: z+=0.06*np.sin((t-3.7)/0.25*np.pi)
    nw,nh=int(W*z),int(H*z); im=im.resize((nw,nh),Image.BICUBIC); l=(nw-W)//2; tp=(nh-H)//2; im=im.crop((l,tp,l+W,tp+H))
    enc.stdin.write(im.tobytes()); f+=1
enc.stdin.close(); enc.wait(); print('frames',f)
