import json,numpy as np,sys
sys.path.insert(0,'/home/claude/s2')
from common import toXZ
d=json.load(open('/home/claude/gis/contours5m.geojson'))
X=[];Z=[];L=[]
STEP=12.0
for f in d['features']:
    c=f['properties'].get('CONTOUR')
    if c is None: continue
    g=f['geometry']
    parts=[g['coordinates']] if g['type']=='LineString' else g['coordinates']
    for cs in parts:
        a=np.array([[p[0],p[1]] for p in cs],float)
        if len(a)<2: continue
        x,z=toXZ(a[:,1],a[:,0])
        seg=np.hypot(np.diff(x),np.diff(z)); s=np.concatenate([[0],np.cumsum(seg)])
        n=max(2,int(s[-1]/STEP)+1); t=np.linspace(0,s[-1],n)
        X.append(np.interp(t,s,x).astype(np.float32));Z.append(np.interp(t,s,z).astype(np.float32));L.append(np.full(n,c,np.float32))
X=np.concatenate(X);Z=np.concatenate(Z);L=np.concatenate(L)
np.savez('ctr_pts.npz',x=X,z=Z,l=L)
print(len(X))
