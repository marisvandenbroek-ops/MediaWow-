import cv2,numpy as np,sys
D='/tmp/claude-0/s/591642167453/scratchpad/reels3/kerst-c/'
r=np.random.default_rng(7); n=70
x=r.uniform(0,1080,n); y0=r.uniform(-200,1920,n); sp=r.uniform(25,70,n); sz=r.uniform(2,7,n); ph=r.uniform(0,6.28,n); dr=r.uniform(-12,12,n)
for k in map(int,sys.argv[1:]):
    t=k/30; im=cv2.imread(D+f'{k:04d}.jpg').astype(np.float32)
    L=np.zeros(im.shape[:2],np.float32)
    for i in range(n):
        yy=(y0[i]+sp[i]*t)%2100-100; xx=x[i]+dr[i]*np.sin(t*0.8+ph[i])
        a=(0.55+0.45*np.sin(t*2.3+ph[i]))*min(1,t/0.8)
        cv2.circle(L,(int(xx),int(yy)),int(sz[i]),float(a),-1,cv2.LINE_AA)
    L=cv2.GaussianBlur(L,(0,0),3)*1.0+cv2.GaussianBlur(L,(0,0),12)*1.4
    gold=np.array([150,215,255],np.float32)
    im=im+L[...,None]*gold*0.9
    cv2.imwrite(D+f's{k:04d}.jpg',np.clip(im,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,93])
