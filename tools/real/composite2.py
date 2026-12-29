import numpy as np, glob, warnings
warnings.filterwarnings('ignore')
files=sorted(glob.glob('scene_*.npz'))
H,W=5020,5620
REF={'B02':0.020,'B03':0.0080,'B04':0.0006,'B08':0.0002}     # open-ocean water-leaving reflectance, clear Sargasso Sea (approx.)
BANDS=['B02','B03','B04','B08']
data={b:[] for b in BANDS+['SCL']}; offs=[]
blocks=[(slice(250,550),slice(250,550)),(slice(4550,4900),slice(4900,5450))]
for f in files:
    z=np.load(f)
    for b in data: data[b].append(z[b])
    o={}
    for b in BANDS:
        v=np.concatenate([ (z[b][r,c][(z['SCL'][r,c]==6)]).ravel() for r,c in blocks])
        o[b]=REF[b]-(np.median(v).astype(np.float32)-1000)/10000.0 if v.size>1000 else np.nan
    offs.append(o); print(f,{k:round(float(v),4) for k,v in o.items()},flush=True)
comp={b:np.zeros((H,W),np.float32) for b in BANDS}
cnt=np.zeros((H,W),np.uint8)
CH=250
for r0 in range(0,H,CH):
    r1=min(H,r0+CH)
    sc=np.stack([d[r0:r1] for d in data['SCL']])
    ok=~(np.isin(sc,[0,1,3,8,9,10,11]) | (np.stack([d[r0:r1] for d in data['B02']])==0))
    cnt[r0:r1]=ok.sum(0)
    for b in BANDS:
        a=(np.stack([d[r0:r1] for d in data[b]]).astype(np.float32)-1000)/10000.0
        a+=np.array([o[b] for o in offs],np.float32)[:,None,None]
        a[~ok]=np.nan
        comp[b][r0:r1]=np.nanmedian(a,axis=0)
comp['count']=cnt
np.savez('composite2.npz',**comp)
print('done', np.nanpercentile(comp['B02'],[1,50,99]), np.nanpercentile(comp['B03'],[1,50,99]))
