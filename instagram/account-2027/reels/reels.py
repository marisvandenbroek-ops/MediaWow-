from eng import *
name=sys.argv[1]; frames=[int(x) for x in sys.argv[2:]] or range(N)
OUT=S+f'reels3/{name}/'; os.makedirs(OUT,exist_ok=True)
def cover_setup(photo,cut,fx,fy,word,wsize,wx,wy,wfill,bw=False,dark=0):
    bg=Image.open(photo).convert('RGB'); cu=Image.open(cut).convert('RGBA')
    if bw: bg=bg.convert('L').convert('RGB'); l=cu.convert('L'); cu=Image.merge('RGBA',(l,l,l,cu.split()[3]))
    B=fitarr(bg,W,H,fx,fy)*(1-dark); C=fitarr(cu,W,H,fx,fy)
    WL=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(WL); f=SER(wsize)
    x=(W-d.textlength(word,font=f))/2 if wx is None else wx; d.text((x,wy),word,font=f,fill=wfill+(255,))
    return B,C,np.array(WL).astype(np.float32)
def cover_frame(t,B,C,WL,sm):
    z=1+0.05*ease(t/T*1.2)
    fr=zoom(B,z)
    wl=zoom(WL,1+0.03*ease(t/T),dy=60*(1-ease(t/1.4))); wl[...,3]*=ease((t-0.1)/1.2)
    fr=comp(fr,wl)
    c=zoom(C,z*1.012); fr=comp(fr,c)
    return fr*sm
CFG=json.load(open(S+'reels3/cfg.json'))[name]
kind=CFG['kind']
if kind=='cover':
    B,C,WL=cover_setup(CFG['photo'],CFG['cut'],CFG['fx'],CFG['fy'],CFG['word'],CFG['wsize'],CFG.get('wx'),CFG['wy'],tuple(CFG['wfill']),CFG.get('bw',False),CFG.get('dark',0))
    sm=shadem(top=(.18,.45),bottom=(.55,.9))
elif kind=='still':
    B=fitarr(Image.open(CFG['src']).convert('RGB'),W,H,CFG['fx'],CFG['fy'])
    sm=shadem(top=tuple(CFG['top']),bottom=tuple(CFG['bottom']))
lines=[[tuple(p) for p in l] for l in CFG['lines']]
# extras
if name=='ai-nu':
    ph=cv2.cvtColor(cv2.imread(SR+'g_phone.png'),cv2.COLOR_BGR2RGB).astype(np.float32)
    q=np.float32([[369,1559],[704,1449],[1394,1708],[1051,1863]]); s0=np.float32([[0,0],[600,0],[600,1256],[0,1256]])
    Mp=cv2.getPerspectiveTransform(s0,q); mk=cv2.warpPerspective(np.ones((1256,600),np.float32),Mp,(ph.shape[1],ph.shape[0])); mk=cv2.GaussianBlur(cv2.erode(mk,np.ones((7,7))),(5,5),0)[...,None]
    def chat(t):
        ui=Image.new('RGB',(600,1256),(250,248,245)); d=ImageDraw.Draw(ui)
        d.text((40,70),'Nieuwe vraag',font=INT(30,'SemiBold'),fill=(30,30,30))
        if t>1.0:
            d.rounded_rectangle((150,190,560,320),radius=40,fill=(62,15,22)); d.text((185,212),'Welke salon in Rhenen',font=INT(30,'Medium'),fill='white'); d.text((185,258),'raad je aan?',font=INT(30,'Medium'),fill='white')
        if 1.6<t<2.9:
            for i in range(3):
                on=int((t*4))%3==i; d.ellipse((50+i*34,390,72+i*34,412),fill=(60,60,60) if on else (190,190,190))
        if t>=2.9:
            d.text((40,380),'Hier zijn drie salons die vaak',font=INT(29),fill=(40,40,40)); d.text((40,422),'worden aangeraden:',font=INT(29),fill=(40,40,40))
            for k in range(3):
                if t<3.2+0.35*k: break
                y=500+k*170; d.rounded_rectangle((40,y,560,y+140),radius=24,fill=(238,234,228)); d.text((70,y+22),f'{k+1}.',font=INT(32,'Bold'),fill=(30,30,30))
                d.rounded_rectangle((120,y+30,420,y+58),radius=12,fill=(200,194,186)); d.rounded_rectangle((120,y+80,520,y+100),radius=10,fill=(218,212,205))
        if t>4.6:
            d.text((40,1030),'Jij staat er niet bij.',font=INT(30,'SemiBold'),fill=(62,15,22))
        d.rounded_rectangle((40,1110,560,1200),radius=45,outline=(200,196,190),width=3); d.text((80,1135),'Stel nog een vraag',font=INT(28),fill=(150,150,150))
        w=cv2.warpPerspective(np.array(ui).astype(np.float32),Mp,(ph.shape[1],ph.shape[0]),flags=cv2.INTER_AREA)
        img=ph*(1-mk)+(w*0.93+10)*mk
        return fitarr(Image.fromarray(img.astype(np.uint8)),W,H,CFG['fx'],CFG['fy'])
if name=='preview':
    gimg=cv2.cvtColor(cv2.imread(SR+'g_green.png'),cv2.COLOR_BGR2RGB)
    gm=((gimg[...,1].astype(int)>150)&(gimg[...,2]<140)&(gimg[...,0]<140)).astype(np.uint8); gm=cv2.morphologyEx(gm,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
    ys,xs=np.where(gm>0); X0,X1,Y0,Y1=xs.min(),xs.max(),ys.min(),ys.max()
    mm=cv2.GaussianBlur(cv2.dilate(gm,np.ones((5,5),np.uint8)).astype(np.float32),(5,5),0)[...,None]
    log=json.load(open(S+'prev/sl3/log.json'))['frames']; ts=np.array([f[1] for f in log])
    def phone(t):
        ct=10.46+(t/T)*(24.9-10.46); i=int(np.searchsorted(ts,ct)); i=min(i,len(log)-1)
        scr=cv2.cvtColor(cv2.imread(S+'prev/'+log[i][0]),cv2.COLOR_BGR2RGB)
        sw=X1-X0+1; scr=cv2.resize(scr,(sw,int(sw*scr.shape[0]/scr.shape[1])),interpolation=cv2.INTER_AREA)
        cv=np.zeros_like(gimg); hh=min(scr.shape[0],Y1-Y0+1); cv[Y0:Y0+hh,X0:X1+1]=scr[:hh]
        img=gimg*(1-mm)+cv*mm*0.96
        return fitarr(Image.fromarray(img.astype(np.uint8)),W,H,CFG['fx'],CFG['fy'])
for k in frames:
    t=k/FPS
    if kind=='cover': fr=cover_frame(t,B,C,WL,sm)
    else:
        if name=='ai-nu': base=chat(t)
        elif name=='preview': base=phone(t)
        else: base=B
        z=CFG.get('basez',1)+CFG.get('push',0.07)*ease(t/T*1.1)
        fr=zoom(base,z,cy=H*CFG.get('cy',0.5))
        if CFG.get('flicker'): fr=fr*(1+0.025*np.sin(t*9.1)*np.sin(t*3.7))
        fr=fr*sm
    ov=overlay(t,CFG['label'],lines,CFG['size'],CFG['y0'],CFG['sub'],fill=tuple(CFG.get('fill',CREAM)),subfill=tuple(CFG.get('subfill',(228,218,204))),dot=tuple(CFG.get('dot',LIME)))
    fr=comp(fr,ov)
    cv2.imwrite(OUT+f'{k:04d}.jpg',cv2.cvtColor(finish(fr,k),cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,93])
