import json,gzip,numpy as np,sys,time
sys.path.insert(0,'/home/claude/s2')
from common import toLatLon
from pyproj import Transformer
from scipy.ndimage import uniform_filter, map_coordinates, distance_transform_edt, binary_dilation
from PIL import Image
t0=time.time()
SIM='/home/claude/sim/'
meta=json.load(open(SIM+'data/bermuda.json')); Bx=meta['bathy']; L=meta['land']
RES=25; W=Bx['w']*4; H=Bx['h']*4
x0,z0=Bx['xmin'],Bx['zmin']
cls=np.frombuffer(gzip.open(SIM+'data/cls.bin.gz').read(),np.uint8).reshape(L['h'],L['w'])
xc=x0+(np.arange(W)+0.5)*RES; zc=z0+(np.arange(H)+0.5)*RES
XX,ZZ=np.meshgrid(xc,zc)
li=np.floor((XX-L['xmin'])/L['res']).astype(int); lj=np.floor((ZZ-L['zmin'])/L['res']).astype(int)
inb=(li>=0)&(lj>=0)&(li<L['w'])&(lj<L['h'])
land=np.zeros((H,W),bool); land[inb]=cls[lj[inb],li[inb]]!=0
lat,lon=toLatLon(XX,ZZ)
tr=Transformer.from_crs(4326,32620,always_xy=True); E,N=tr.transform(lon,lat)
E0,N1=305600,3602100
pc=(E-E0)/10-0.5; pr=(N1-N)/10-0.5
z=np.load('/home/claude/s2/composite2.npz')
co=np.load('co2.npy')
def feats(B2,B3):
    B2=np.maximum(B2,0);B3=np.maximum(B3,0); s2,s3=np.sqrt(B2),np.sqrt(B3)
    return np.stack([np.ones_like(s2),s2,s3,B2,B3,s2*s3],-1)
f=lambda a:uniform_filter(np.nan_to_num(a),3)
B2,B3,B8=f(z['B02']),f(z['B03']),f(z['B08'])
lut=np.load('lut2d.npy'); NB=lut.shape[0]
uu=np.clip(np.sqrt(np.maximum(B2,0))/0.6*NB-0.5,0,NB-1); vv=np.clip(np.sqrt(np.maximum(B3,0))/0.6*NB-0.5,0,NB-1)
cal=np.stack([map_coordinates(lut[...,c],[uu,vv],order=1) for c in range(3)],-1).astype(np.float32)
nirland=B8>=0.10
smp=lambda a:map_coordinates(a,[pr,pc],order=1,mode='nearest')
rgb=np.stack([smp(cal[...,c]) for c in range(3)],-1)
bad=land|(smp(nirland.astype(np.float32))>0.05)
bad=binary_dilation(bad,iterations=2)
idx=distance_transform_edt(bad,return_distances=False,return_indices=True)
rgb=rgb[idx[0],idx[1]]
rgb=np.clip(rgb,0,255).astype(np.uint8)
np.save('stage2_rgb.npy',rgb)
Image.fromarray(rgb).save('wcolor.png')
print(rgb.shape,rgb.reshape(-1,3).mean(0),time.time()-t0)
