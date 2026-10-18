"""Bake the real Bermuda navigation aids, wrecks, moorings and ferry routes into data/navaids.json.
Sources: Bermuda Government / Bermuda Dept of Marine & Ports ArcGIS layers (see tools/real/README.md)."""
import json,re,gzip,sys,numpy as np
sys.path.insert(0,'/home/claude/s2')
from common import toXZ
GIS='/home/claude/gis/'; SIM='/home/claude/sim/data/'
meta=json.load(open(SIM+'bermuda.json')); L=meta['land']
cls=np.frombuffer(gzip.open(SIM+'cls.bin.gz').read(),np.uint8).reshape(L['h'],L['w'])
def is_land(x,z):
    i=int((x-L['xmin'])//L['res']); j=int((z-L['zmin'])//L['res'])
    return 0<=i<L['w'] and 0<=j<L['h'] and cls[j,i]!=0
def xz(c):
    x,z=toXZ(np.array([c[1]]),np.array([c[0]])); return round(float(x[0]),1),round(float(z[0]),1)
COL={'red':'R','green':'G','white':'W','yellow':'Y','black':'K','orange':'O'}
def colors(*ss):
    out=[]
    for s in ss:
        for w in re.findall(r'[A-Za-z]+',s or ''):
            c=COL.get(w.lower())
            if c and c not in out: out.append(c)
    return out
def light(s,lc):
    if not s or not s.strip(): return None
    t=s.strip(); u=t.lower()
    if 'unlit' in u: return None
    m=re.search(r'\b([WRGY])\b',t); col=m.group(1) if m else {'green':'G','red':'R','white':'W','yellow':'Y'}.get((lc or '').strip().lower(),'W')
    g=re.search(r'\((\d)\)',t); n=int(g.group(1)) if g else 1
    p=re.search(r'every\s+([\d.]+)',u); per=float(p.group(1)) if p else None
    kind=0
    if u.startswith('iso'): kind=1
    elif u.startswith('oc'): kind=2
    elif u.startswith('vq') or u.startswith('q') or 'quick' in u: kind=3; per=per or 1.0
    elif 'revolving' in u or 'rotating' in u: kind=4
    if per is None: per=5.0
    return [col,n,per,kind]
aids=[]
for f in json.load(open(GIS+'nav_aids.geojson'))['features']:
    p=f['properties']; x,z=xz(f['geometry']['coordinates'])
    mt=(p['MarkType'] or '').strip(); st=(p['MarkSubtyp'] or '').strip(); d=(p['Descriptio'] or '')
    if mt=='Lighthouse': continue                                # both are already landmarks (data/bermuda.json)
    cols=colors(p['MarkColor'],p['MarkColor2']) or colors(d)
    hz='(vert)' not in (p['MarkColor'] or '')
    top=(p['Topmark'] or '').strip(); top=None if top in ('','None') else top
    card=(p['CardinalMa'] or '').strip(); card={'East cardinal mark':'E','West cardinal mark':'W','South cardinal mark':'S','North cardinal mark':'N'}.get(card)
    h=re.search(r'\(([\d.]+)\s*m\)',d); h=float(h.group(1)) if h else None
    if mt=='Buoy':
        if 'conical' in st.lower(): kind='cone'
        elif 'can' in st.lower(): kind='can'
        elif 'pillar' in st.lower(): kind='pillar'
        elif 'mooring' in st.lower(): kind='mooring'
        else: kind='can'
    elif mt=='Tower': kind='tower'
    else: kind='stake' if (p['Name'] or '').lower().startswith('stake') or top else 'beacon'
    if card: cols=['K','Y']
    a={'x':x,'z':z,'k':kind,'n':p['Name'],'c':cols or ['W'],'hz':hz}
    if top: a['top']={'Direction Arrow':'arrow','Cone Up':'cone','Square':'square','Cross':'cross'}.get(top,'arrow')
    if card: a['card']=card
    if h: a['h']=h
    lt=light(p['LightChara'],p['Light_Colo']) if (p['Light'] or '').strip()!='No' else None
    if lt: a['l']=lt
    aids.append(a)
wrecks=[]
for f in json.load(open(GIS+'wrecks.geojson'))['features']:
    x,z=xz(f['geometry']['coordinates']); wrecks.append({'x':x,'z':z,'n':f['properties']['Name']})
moor=[]
for f in json.load(open(GIS+'moorings.geojson'))['features']:
    x,z=xz(f['geometry']['coordinates']); x,z=int(round(x)),int(round(z))
    if not is_land(x,z) and not is_land(x+3,z) and not is_land(x-3,z) and not is_land(x,z+3) and not is_land(x,z-3): moor.extend([x,z])
ferry=[]
for f in json.load(open(GIS+'ferry_routes.geojson'))['features']:
    g=f['geometry']; parts=[g['coordinates']] if g['type']=='LineString' else g['coordinates']
    for cs in parts:
        a=np.array([[q[0],q[1]] for q in cs]); X,Z=toXZ(a[:,1],a[:,0])
        pts=[]; 
        for u,v in zip(X,Z):
            if not pts or np.hypot(u-pts[-1][0],v-pts[-1][1])>40: pts.append((float(u),float(v)))
        if len(pts)>=2 and sum(np.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1))>800:
            ferry.append({'n':f['properties']['Name'],'route':f['properties']['Route'],'p':[round(c) for pt in pts for c in pt]})
out={'aids':aids,'wrecks':wrecks,'moorings':moor,'ferries':ferry}
json.dump(out,open(SIM+'navaids.json','w'),separators=(',',':'))
import collections
print(len(aids),collections.Counter(a['k'] for a in aids),'lit',sum('l' in a for a in aids),'wrecks',len(wrecks),'moorings',len(moor)//2,'ferries',[(f['n'],len(f['p'])//2) for f in ferry])
import os; print(os.path.getsize(SIM+'navaids.json')//1024,'kB')
