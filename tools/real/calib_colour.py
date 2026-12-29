import numpy as np, math, sys
sys.path.insert(0,'/home/claude/s2')
from pyproj import Transformer
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
E0,E1,N0,N1 = 305600, 361800, 3551900, 3602100
z=np.load('/home/claude/s2/composite2.npz')
f=5
def down(a):
    H,W=a.shape; a=a[:H//f*f,:W//f*f].reshape(H//f,f,W//f,f); return np.nanmean(a,axis=(1,3))
B={k:down(z[k]) for k in ['B02','B03','B04','B08']}
h,w=B['B02'].shape
cols=E0+(np.arange(w)+0.5)*10*f; rows=N1-(np.arange(h)+0.5)*10*f
EE,NN=np.meshgrid(cols,rows)
t=Transformer.from_crs(32620,4326,always_xy=True)
lon,lat=t.transform(EE,NN)
x0,y0,zz=map(int,open('/home/claude/eox/mosaic_z13.txt').read().split())
n=2**zz
px=((lon+180)/360*n-x0)*256
py=((1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n-y0)*256
im=np.asarray(Image.open('/home/claude/eox/mosaic_z13.png').convert('RGB')).astype(np.float32)
from scipy.ndimage import map_coordinates
E=np.stack([map_coordinates(im[...,c],[py,px],order=1,mode='nearest') for c in range(3)],-1)
np.savez('calib2.npz',E=E,**B,lat=lat,lon=lon)
print(h,w,E.shape, np.isnan(B['B03']).mean())
