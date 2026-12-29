import json,gzip,numpy as np
from scipy.ndimage import gaussian_filter
SIM='/home/claude/sim/data/'
c=np.load('stage1_cover.npz'); d=np.load('stage1_depth.npy'); e=np.load('stage1_e.npy'); rgb=np.load('stage2_rgb.npy')
H,W=d.shape
def sstep(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
land=c['land']
reef=np.maximum.reduce([c['lag']*0.95,c['boil'],c['rim']*(0.9-0.45*sstep(300,1100,e)),c['terr']*0.55])
reef=np.clip(reef,0,1)
grass=np.clip(c['grass97']*1.0,0,1)*(1-reef)
grass[land]=0; reef[land]=0
rimcov=np.clip(c['rim'],0,1)*(~land)
ben=np.zeros((H,W,4),np.uint8)
ben[...,0]=np.round(reef*255); ben[...,1]=np.round(grass*255); ben[...,2]=np.round(rimcov*255); ben[...,3]=np.round(np.clip(e/1500,0,1)*255)
dm=np.clip(np.round(np.maximum(d,0.25)*10),0,65535).astype('<u2')
def w(name,arr):
    with gzip.GzipFile(SIM+name+'.bin.gz','wb',mtime=0,compresslevel=9) as f: f.write(arr.tobytes())
w('sbDepth',dm); w('sbBenthic',ben); w('wcolor',rgb)
m=json.load(open(SIM+'bermuda.json'))
m['real']={'res':50,'w':W,'h':H,'colorRes':25,'colorW':rgb.shape[1],'colorH':rgb.shape[0],'xmin':m['bathy']['xmin'],'zmin':m['bathy']['zmin'],
 'depthUnit':0.1,'benthic':['reef','seagrass','rimReef','rimEdge/1500m']}
json.dump(m,open(SIM+'bermuda.json','w'),separators=(',',':'))
import os
for n in ['sbDepth','sbBenthic','wcolor']: print(n,os.path.getsize(SIM+n+'.bin.gz')//1024,'kB')
