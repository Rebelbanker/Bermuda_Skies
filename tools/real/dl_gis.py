import json, sys, time, requests
BASE1='https://services1.arcgis.com/4TXrdeWh0RyCqPgB/arcgis/rest/services/Bermuda_Vector_Data_AGOL/FeatureServer'
BASE2='https://services1.arcgis.com/4TXrdeWh0RyCqPgB/arcgis/rest/services/Bermuda_MSP/FeatureServer'
jobs=[(BASE1,168,'reefs'),(BASE1,199,'breaker_line'),(BASE1,200,'contours5m'),(BASE1,110,'select_contours'),(BASE1,167,'seagrass1997'),(BASE1,166,'seagrass_pts'),
 (BASE1,217,'reef_type'),(BASE1,186,'wrecks'),(BASE1,169,'mangroves'),(BASE1,211,'dive_sites'),(BASE1,216,'coral_cover'),(BASE1,215,'macroalgae'),(BASE1,214,'turf'),(BASE1,187,'moorings'),
 (BASE2,13,'nav_aids'),(BASE2,16,'shipping_lanes'),(BASE2,17,'ferry_routes'),(BASE2,18,'wrecks_msp'),(BASE2,51,'reef_types_msp'),(BASE1,230,'shelf'),(BASE1,232,'slope'),(BASE1,198,'seamounts_pred')]
def fetch(base,lid,name):
    feats=[]; off=0
    while True:
        for attempt in range(4):
            try:
                r=requests.get(f'{base}/{lid}/query',params={'where':'1=1','outFields':'*','outSR':4326,'f':'geojson','resultOffset':off,'resultRecordCount':1000},timeout=90)
                d=r.json(); break
            except Exception as e:
                d={'error':str(e)}; time.sleep(3)
        if 'features' not in d: print(name,'ERR',str(d)[:200]); break
        feats+=d['features']
        if len(d['features'])<1 and True: break
        if not d.get('exceededTransferLimit') and len(d['features'])<1000: break
        off+=len(d['features'])
    json.dump({'type':'FeatureCollection','features':feats},open(f'{name}.geojson','w'))
    props=set()
    for f in feats[:50]: props|=set((f.get('properties') or {}).keys())
    print(name,lid,len(feats),sorted(props)[:25])
for j in jobs: fetch(*j)
