import json, numpy as np, struct
from skimage import measure, filters
from shapely.geometry import Polygon
from PIL import Image
R=json.load(open('rendu2d.json')); W,H=R['W'],R['H']
b=open('ares-corps.bin','rb').read(); n=struct.unpack('<I',b[4:8])[0]; ent=json.loads(b[8:8+n]); P=ent['pieces']
liste=R['liste']; ECH=0.5  # unités SVG = 2 mm
def chemins(mask, tol=0.7, aire_min=12, sigma=0.7):
    m=filters.gaussian(mask.astype(float), sigma) if sigma else mask.astype(float)
    m=np.pad(m,1)
    out=[]
    for c in measure.find_contours(m,0.5):
        c=c-1
        if len(c)<4: continue
        poly=Polygon(c[:,::-1])
        if abs(poly.area)<aire_min: continue
        s=poly.simplify(tol, preserve_topology=False)
        if s.is_empty or s.geom_type!='Polygon': continue
        pts=np.array(s.exterior.coords)[:-1]*ECH
        out.append('M'+'L'.join(f'{x:.1f} {y:.1f}'.replace('.0 ',' ').replace('.0','',0) for x,y in pts)+'Z')
    return ''.join(out)
def fmt(d): return d
noms=[]; nidx={}
res={'largeur':round(W*ECH,1),'hauteur':round(H*ECH,1),'noms':noms,'vues':{}}
for vue in ['face','dos']:
    ids=np.array(R['vues'][vue]['ids'],dtype=np.int32).reshape(H,W)
    typ=np.array(['']+[P[l['i']]['type'] for l in liste])
    T=typ[ids]
    v={'silhouette':chemins(ids>0, tol=0.6),'os':chemins(T=='o'),'neutres':chemins(T=='n'),'muscles':[]}
    for k,l in enumerate(liste):
        pc=P[l['i']]
        if pc['type']!='m': continue
        mask=ids==(k+1)
        if mask.sum()<20: continue
        d=chemins(mask, aire_min=40)
        if not d: continue
        if pc['nom'] not in nidx: nidx[pc['nom']]=len(noms); noms.append(pc['nom'])
        v['muscles'].append([pc['g'], nidx[pc['nom']], 1 if l['gauche'] else 0, d])
    res['vues'][vue]=v
    om=np.array(R['vues'][vue]['ombre'],dtype=np.uint8).reshape(H,W).astype(float)
    a=(ids>0).astype(float)*255
    img=Image.fromarray(np.dstack([om,om,om,a]).astype(np.uint8),'RGBA').resize((round(W*ECH),round(H*ECH)),Image.LANCZOS)
    img.save(f'/tmp/corps/ombre-{vue}.webp',quality=82,method=6)
    print(vue,len(v['muscles']))
js=json.dumps(res,ensure_ascii=False,separators=(',',':'))
open('/tmp/corps/carte.json','w').write(js)
print(len(js))
