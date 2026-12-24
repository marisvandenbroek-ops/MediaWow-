import cv2, numpy as np, json, sys, os
from PIL import Image, ImageDraw, ImageFont
S='/tmp/claude-0/s/591642167453/scratchpad/'; A='/home/user/MediaWow-/instagram/assets/'; SR=S+'acc2/src/'
W,H=1080,1920; FPS=30; T=7.0; N=int(T*FPS); FD=S+'fonts/'
CREAM=(246,240,230); INK=(18,16,15); BORD=(62,15,22); LIME=(232,242,122)
SER=lambda s:ImageFont.truetype(FD+'is.ttf',s); ITA=lambda s:ImageFont.truetype(FD+'isi.ttf',s); MONO=lambda s:ImageFont.truetype(FD+'jbm.ttf',s)
INT=lambda s,w='Regular':ImageFont.truetype(f'/usr/share/fonts/opentype/inter/Inter-{w}.otf',s)
def ease(x): x=min(max(x,0),1); return 1-(1-x)**3
def fitarr(im,w,h,fx=.5,fy=.5):
    r=max(w/im.width,h/im.height); im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS)
    x=int((im.width-w)*fx); y=int((im.height-h)*fy); return np.array(im.crop((x,y,x+w,y+h))).astype(np.float32)
def zoom(a,z,cx=W/2,cy=H*0.45,dx=0,dy=0):
    M=np.float32([[z,0,(1-z)*cx+dx],[0,z,(1-z)*cy+dy]]); return cv2.warpAffine(a,M,(W,H),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
g=np.linspace(0,1,H)[:,None,None]
def shadem(top=None,bottom=None):
    m=np.zeros((H,1,1),np.float32)
    if bottom: m=np.maximum(m,np.clip((g-bottom[0])/(1-bottom[0]),0,1)**1.4*bottom[1])
    if top: m=np.maximum(m,np.clip((top[0]-g)/top[0],0,1)**1.4*top[1])
    return 1-m
def spaced(d,x,y,t,f,fill,sp=5):
    for c in t: d.text((x,y),c,font=f,fill=fill); x+=d.textlength(c,font=f)+sp
def overlay(t,lab,lines,size,y0,subt,fill=CREAM,subfill=(228,218,204),dot=LIME,t0=.35):
    L=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(L)
    a=int(255*ease(t/0.6)); d.ellipse((84,228,98,242),fill=dot+(a,)); spaced(d,114,220,lab,MONO(27),fill+(a,))
    y=y0
    for i,parts in enumerate(lines):
        p=ease((t-t0-0.28*i)/0.7); x=84; rise=int(30*(1-p))
        for tx,it in parts:
            f=ITA(size) if it else SER(size); d.text((x,y+rise),tx,font=f,fill=fill+(int(255*p),)); x+=d.textlength(tx,font=f)
        y+=int(size*1.0)
    p=ease((t-t0-0.28*len(lines)-0.2)/0.6)
    d.line((88,y+30,88+int(62*p),y+30),fill=subfill+(int(255*p),),width=2); spaced(d,88,y+56,subt,MONO(27),subfill+(int(255*p),))
    spaced(d,W-84-d.textlength('MEDIAWOW',font=MONO(22))-56,1590,'MEDIAWOW',MONO(22),(205,195,180,int(200*ease(t/1))),7)
    return np.array(L).astype(np.float32)
def comp(base,ov):
    a=ov[...,3:4]/255; return base*(1-a)+ov[...,:3]*a
def finish(fr,k):
    fr=fr+np.random.default_rng(k).normal(0,3.5,(H,W,1)); return np.clip(fr,0,255).astype(np.uint8)
