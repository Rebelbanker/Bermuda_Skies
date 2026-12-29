# Fit the reflectance -> display-colour transfer function (60x60 table over sqrt(B02), sqrt(B03)) for open water,
# using the EOX s2cloudless-2020 true-colour mosaic ONLY as a reference for what "true colour" looks like.
# Run calib_colour.py first (it writes calib2.npz). Output: lut2d.npy (used by s3_colour_map.py).
import numpy as np
from scipy.stats import binned_statistic_2d
from scipy.ndimage import gaussian_filter, distance_transform_edt
z=np.load('calib2.npz'); E=z['E']; B2,B3,B8=z['B02'],z['B03'],z['B08']
water=(B8<0.10)&(B2<0.35)
u=np.sqrt(np.maximum(B2,0))[water]; v=np.sqrt(np.maximum(B3,0))[water]
NB=60; ue=np.linspace(0,0.6,NB+1)
lut=np.zeros((NB,NB,3)); cnt=binned_statistic_2d(u,v,u,'count',bins=[ue,ue]).statistic
for c in range(3):
    m=binned_statistic_2d(u,v,E[...,c][water],'median',bins=[ue,ue]).statistic
    m[cnt<15]=np.nan
    idx=distance_transform_edt(np.isnan(m),return_distances=False,return_indices=True)
    lut[...,c]=gaussian_filter(m[idx[0],idx[1]],1.0)
np.save('lut2d.npy',lut)
