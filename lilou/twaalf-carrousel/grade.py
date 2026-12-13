import sys
import numpy as np
from PIL import Image, ImageFilter
def grade(im, blur_top=0.0, blur_r=10):
    im=im.convert('RGB')
    if blur_top>0:
        b=im.filter(ImageFilter.GaussianBlur(blur_r))
        h=im.height;m=np.zeros((h,im.width),np.float32)
        y=np.arange(h)/h; v=np.clip((blur_top-y)/blur_top,0,1)**1.3
        m[:]=v[:,None]; im=Image.composite(b,im,Image.fromarray((m*255).astype('uint8')))
    a=np.asarray(im).astype(np.float32)/255
    # witbalans: wit linnen naar neutraal-warm wit
    bright=a.mean(2)>np.percentile(a.mean(2),85)
    ref=a[bright].mean(0); tgt=np.array([.965,.955,.945])
    a=a*(tgt/ref)
    # zachte contrastcurve, schaduwen iets diep, hooglichten zacht
    a=np.clip(a,0,1); a=a+0.06*np.sin(np.pi*a)*(a-0.5)*-1  # lichte compressie
    a=np.clip(a,0,1)**1.04
    g=a.mean(2,keepdims=True); a=g+(a-g)*0.9   # iets minder verzadiging
    # subtiele vignet
    h,w,_=a.shape; yy,xx=np.mgrid[0:h,0:w]; r=np.sqrt(((xx-w/2)/(w/2))**2+((yy-h/2)/(h/2))**2)
    a=a*(1-0.10*np.clip(r-0.55,0,1)[...,None])
    return Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
CROPS={ # naam: (bron, box, blur_top, uitvoer)
 'zaal':('zaal.jpg',(0,0,1920,2400),0,(1080,1350)),
 'paling':('schuin-b.jpg',(120,470,800,1320),0.4,(1080,1350)),
 'tartaar':('hoog.jpg',(1140,430,1920,1405),0.35,(1080,1350)),
 'cappuccino':('schuin-b.jpg',(745,700,1265,1350),0.35,(1080,1350)),
 'cesar':('schuin-b.jpg',(30,1130,910,2230),0.25,(1080,1350)),
 'boven':('boven.jpg',(120,400,1840,1992),0,(1080,1000)),
}
for n,(src,box,bt,sz) in CROPS.items():
    im=Image.open('bron/'+src).crop(box)
    im=grade(im,bt).resize(sz,Image.LANCZOS)
    im=im.filter(ImageFilter.UnsharpMask(1.2,60,2))
    im.save(f'werk/{n}.jpg',quality=94)
