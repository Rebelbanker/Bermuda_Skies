import json,gzip,numpy as np,sys,time
sys.path.insert(0,'/home/claude/s2')
from common import toXZ,toLatLon
from pyproj import Transformer
from PIL import Image, ImageDraw
import scipy.sparse as sp, pyamg
from scipy.ndimage import uniform_filter, map_coordinates, gaussian_filter
t0=time.time()
SIM='/home/claude/sim/'
meta=json.load(open(SIM+'data/bermuda.json'))
Bx=meta['bathy']; L=meta['land']
RES=50; W=Bx['w']*2; H=Bx['h']*2
x0,z0=Bx['xmin'],Bx['zmin']
cls=np.frombuffer(gzip.open(SIM+'data/cls.bin.gz').read(),np.uint8).reshape(L['h'],L['w'])
xc=x0+(np.arange(W)+0.5)*RES; zc=z0+(np.arange(H)+0.5)*RES
XX,ZZ=np.meshgrid(xc,zc)
li=np.floor((XX-L['xmin'])/L['res']).astype(int); lj=np.floor((ZZ-L['zmin'])/L['res']).astype(int)
inb=(li>=0)&(lj>=0)&(li<L['w'])&(lj<L['h'])
land=np.zeros((H,W),bool); land[inb]=cls[lj[inb],li[inb]]!=0
print('land cells',land.sum(),time.time()-t0)
# ---- UTM mapping of the 50 m cell centres
lat,lon=toLatLon(XX,ZZ)
tr=Transformer.from_crs(4326,32620,always_xy=True)
E,N=tr.transform(lon,lat)
E0,E1,N0,N1=305600,361800,3551900,3602100
pc=(E-E0)/10-0.5; pr=(N1-N)/10-0.5          # pixel coords in the 10 m grid
# ---- reef + seagrass polygon rasters at 10 m
GW,GH=(E1-E0)//10,(N1-N0)//10
def raster(polys):
    im=Image.new('L',(GW,GH),0); d=ImageDraw.Draw(im)
    for rings in polys:
        for k,ring in enumerate(rings):
            a=np.array([[p[0],p[1]] for p in ring],float)
            e,n=tr.transform(a[:,0],a[:,1])
            pts=list(zip(((e-E0)/10).tolist(),((N1-n)/10).tolist()))
            if len(pts)>=3: d.polygon(pts,fill=255 if k==0 else 0)
    return np.asarray(im)
def polys_of(fs):
    out=[]
    for f in fs:
        g=f['geometry']
        if g['type']=='Polygon': out.append(g['coordinates'])
        elif g['type']=='MultiPolygon': out.extend(g['coordinates'])
    return out
reefs=json.load(open('/home/claude/gis/reefs.geojson'))['features']
classes={'lag':'Lagoonal','boil':'Algal-vermetid (Boiler reef)','terr':'Main Terrace Reef','rim':'Rim Reef','fore':'Fore Reef'}
cov={}
def to50(a10):
    f=uniform_filter(a10.astype(np.float32)/255,5)
    return map_coordinates(f,[pr,pc],order=1,mode='nearest')
for k,name in classes.items():
    cov[k]=to50(raster(polys_of([f for f in reefs if f['properties']['Type']==name])))
    print(k,(cov[k]>0.5).sum(),time.time()-t0)
sg=json.load(open('/home/claude/gis/seagrass1997.geojson'))['features']
cov['grass97']=to50(raster(polys_of(sg)))
# seagrass survey points (presence)
pts=json.load(open('/home/claude/gis/seagrass_pts.geojson'))['features']
print('grass97',(cov['grass97']>0.5).sum(), 'pts',len(pts), pts[0]['properties'])
np.savez('stage1_cover.npz',land=land,**cov)
# ---- depth by Laplace interpolation of the 5 m contours
from scipy.ndimage import distance_transform_edt as edt
c=np.load('ctr_pts.npz'); cx,cz,cl=c['x'],c['z'],c['l']
ci=np.floor((cx-x0)/RES).astype(int); cj=np.floor((cz-z0)/RES).astype(int)
ok=(ci>=0)&(cj>=0)&(ci<W)&(cj<H)&(cl<=-5)
k=cj[ok]*W+ci[ok]
sum_=np.bincount(k,weights=-cl[ok],minlength=W*H); cnt=np.bincount(k,minlength=W*H)
fixed0=(cnt>0)&~land.ravel()
cval=np.zeros(W*H); cval[fixed0]=sum_[fixed0]/cnt[fixed0]
lf=land.ravel()
idx=np.arange(W*H).reshape(H,W); Ik=idx.ravel()
data=[];ri=[];ci2=[]; diag=np.zeros(W*H)
for dj,di in [(0,1),(0,-1),(1,0),(-1,0)]:
    jj=np.clip(np.arange(H)[:,None]+dj,0,H-1)+0*np.arange(W)[None,:]
    ii=np.clip(np.arange(W)[None,:]+di,0,W-1)+0*np.arange(H)[:,None]
    nbr=idx[jj,ii].ravel(); m=(nbr!=Ik); diag+=m
    ri.append(Ik[m]);ci2.append(nbr[m]);data.append(-np.ones(m.sum()))
ri.append(Ik);ci2.append(Ik);data.append(diag)
A=sp.csr_matrix((np.concatenate(data),(np.concatenate(ri),np.concatenate(ci2))),shape=(W*H,W*H))
def solve(dir_,val):
    u=np.where(~dir_)[0]; d=np.where(dir_)[0]
    Auu=A[u][:,u].tocsr(); rhs=-(A[u][:,d].tocsr())@val[d]
    ml=pyamg.ruge_stuben_solver(Auu); out=val.copy(); out[u]=ml.solve(rhs,tol=1e-7,maxiter=300); return out
boil=cov['boil'].ravel()>0.5
val=cval.copy(); val[lf]=0; val[boil&~lf]=1.0
dir1=fixed0|lf|(boil&~lf)
d1=solve(dir1,val).reshape(H,W)
# distance (m) in from the platform's outer edge: the seaward terrace band / deep water
ocean=~land&((cov['terr']>0.5)|(d1>30))
e=edt(~ocean)*RES
rim=(cov['rim']>0.5)&~land
rng=np.random.default_rng(3)
n=gaussian_filter(rng.random((H,W)),2.0); n=(n-n.mean())/n.std()
def sstep(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
rimD=1.2+3.4*sstep(250,1500,e)+0.35*n
val=cval.copy(); val[lf]=0
val[(boil&~lf).ravel()]=1.0
rimr=rim.ravel()
val[rimr]=rimD.ravel()[rimr]
dir2=fixed0|lf|(boil&~lf)|rimr
# keep contour data where it is shallower than the pinned crest (rim reef only pins where no contour is shallower)
depth=solve(dir2,val).reshape(H,W).astype(np.float32)
depth[land]=0.3
print('depth',depth.min(),depth.max(),time.time()-t0)
np.save('stage1_depth.npy',depth); np.save('stage1_e.npy',e.astype(np.float32))
