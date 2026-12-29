import numpy as np, math, os
os.environ.setdefault('GDAL_HTTP_CAINFO','/root/.ccr/ca-bundle.crt')
os.environ.setdefault('CURL_CA_BUNDLE','/root/.ccr/ca-bundle.crt')
os.environ['AWS_NO_SIGN_REQUEST']='YES'
os.environ['GDAL_DISABLE_READDIR_ON_OPEN']='EMPTY_DIR'
os.environ['CPL_VSIL_CURL_ALLOWED_EXTENSIONS']='.tif'
lat0, lon0 = 32.3640332, -64.6786574
p0 = math.radians(lat0)
mLat = 111132.92 - 559.82*math.cos(2*p0) + 1.175*math.cos(4*p0)
def mLon(lat):
    p=math.radians(lat); return 111412.84*math.cos(p) - 93.5*math.cos(3*p)
def toLatLon(x,z):
    lat = lat0 - np.asarray(z)/mLat
    mlon = 111412.84*np.cos(np.radians(lat)) - 93.5*np.cos(3*np.radians(lat))
    return lat, lon0 + np.asarray(x)/mlon
def toXZ(lat,lon):
    mlon = 111412.84*np.cos(np.radians(lat)) - 93.5*np.cos(3*np.radians(lat))
    return (lon-lon0)*mlon, -(lat-lat0)*mLat
