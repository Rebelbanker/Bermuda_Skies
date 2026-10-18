import sys, time, numpy as np, rasterio
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
from common import *
E0,E1,N0,N1 = 305600, 361800, 3551900, 3602100      # 10 m grid
cols=(E1-E0)//10; rows=(N1-N0)//10
BASE='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/20/S/%s/%s/%d/%s/%s.tif'
def read_band(tile,date_id,y,m,band,resample_nearest=False):
    url=BASE%(tile,y,m,date_id,band)
    out=np.zeros((rows,cols),np.uint16)
    with rasterio.open(url) as ds:
        b=ds.bounds
        e0,e1=max(E0,b.left),min(E1,b.right); n0,n1=max(N0,b.bottom),min(N1,b.top)
        if e1<=e0 or n1<=n0: return out, np.zeros((rows,cols),bool)
        w=from_bounds(e0,n0,e1,n1,ds.transform)
        c0=int(round((e0-E0)/10)); r0=int(round((N1-n1)/10)); wc=int(round((e1-e0)/10)); wr=int(round((n1-n0)/10))
        a=ds.read(1,window=w,out_shape=(wr,wc),resampling=rasterio.enums.Resampling.nearest)
        out[r0:r0+wr,c0:c0+wc]=a
        have=np.zeros((rows,cols),bool); have[r0:r0+wr,c0:c0+wc]=True
    return out,have
def fetch_date(date):   # e.g. 20260913 -> ids need satellite prefix; passed as id string
    sid, y, m = date
    res={}
    for band in ['B02','B03','B04','B08','SCL']:
        mosaic=np.zeros((rows,cols),np.uint16); filled=np.zeros((rows,cols),bool)
        for tile in ['LA','LB']:
            d=sid.replace('TILE',('20S'+tile))
            try:
                a,h=read_band(tile,d,y,m,band)
            except Exception as ex:
                print('fail',d,band,ex); continue
            take=h & ~filled
            mosaic[take]=a[take]; filled|=h
        res[band]=mosaic
    np.savez(f'/home/claude/s2/scene_{sid.split("_")[2]}.npz',**res)
    print('done',sid,flush=True)
ids=['S2B_TILE_20220331_0_L2A','S2A_TILE_20220823_0_L2A','S2B_TILE_20230813_0_L2A','S2A_TILE_20230818_0_L2A','S2B_TILE_20230823_0_L2A','S2A_TILE_20240315_0_L2A','S2B_TILE_20250315_0_L2A','S2C_TILE_20250320_0_L2A','S2C_TILE_20260921_0_L2A','S2A_TILE_20240414_0_L2A']
scenes=[(i,int(i.split('_')[2][:4]),int(i.split('_')[2][4:6])) for i in ids]
if __name__=='__main__':
    t0=time.time()
    with ThreadPoolExecutor(2) as ex: list(ex.map(fetch_date,scenes))
    print('total',time.time()-t0)
