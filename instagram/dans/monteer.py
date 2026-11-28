import subprocess, numpy as np, sys
from PIL import Image
S='/tmp/claude-0/-home-user-MediaWow-/84c7f53b-78d8-53af-9f4f-8d832a62c41e/scratchpad/dans/'
SRC='dans-zonder-tekst.mp4'; ORIG='/root/.claude/uploads/84c7f53b-78d8-53af-9f4f-8d832a62c41e/59ade8a8-76C99739-66CC-4726-84A7-B4BF87A8783C.mov'
W,H,FPS=1080,1920,30
txt=Image.open(S+'tekst.png').convert('RGBA'); txt=txt.crop(txt.getbbox())
beats=[3.85+0.58*k for k in range(13)]
dec=subprocess.Popen(['ffmpeg','-loglevel','error','-i',SRC,'-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',ORIG,'-map','0:v','-map','1:a?','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-c:a','aac','-shortest','-movflags','+faststart','dans-reel.mp4'],stdin=subprocess.PIPE)
f=0
while True:
    buf=dec.stdout.read(W*H*3)
    if len(buf)<W*H*3: break
    t=f/FPS; im=Image.frombytes('RGB',(W,H),buf)
    z=1.0+0.03*min(t/3.85,1)            # rustige push-in in de intro
    for b in beats:                       # zoom-punch op elke beat
        if 0<=t-b<0.3: z+=0.09*(1-(t-b)/0.3)**2
    if 3.7<=t<3.95: z+=0.06*np.sin((t-3.7)/0.25*np.pi)  # drop-accent
    if z>1.0001:
        nw,nh=int(W*z),int(H*z); im=im.resize((nw,nh),Image.BICUBIC)
        dx=0
        if 3.85<=t<3.95: dx=int(18*np.sin((t-3.85)*80))  # kleine shake op de drop
        l=(nw-W)//2+dx; tp=(nh-H)//2; im=im.crop((l,tp,l+W,tp+H))
    a=min(max((t-5.0)/0.25,0),1)
    if a>0:
        s=0.85+0.15*(1-(1-a)**3)+ (0.04*np.sin((t-5.0)*np.pi/0.58)**8 if t>5.25 else 0)
        tw,th=int(txt.width*s),int(txt.height*s); tt=txt.resize((tw,th),Image.BICUBIC)
        if a<1: tt.putalpha(tt.getchannel('A').point(lambda v:int(v*a)))
        im.paste(tt,((W-tw)//2,560-th//2),tt)
    enc.stdin.write(im.tobytes()); f+=1
enc.stdin.close(); enc.wait(); print('frames',f)
