import json, struct, numpy as np, trimesh, fast_simplification as fs
from selection import SEL
from charge import charger
FR={'pectoralis major':'Grand pectoral','deltoid':'Deltoïde','biceps brachii':'Biceps brachial','brachialis':'Brachial','triceps brachii':'Triceps brachial','anconeus':'Anconé',
'brachioradialis':'Brachio-radial','flexor carpi radialis':'Fléchisseur radial du carpe','flexor carpi ulnaris':'Fléchisseur ulnaire du carpe','extensor carpi radialis longus':'Long extenseur radial du carpe','extensor carpi radialis brevis':'Court extenseur radial du carpe','extensor carpi ulnaris':'Extenseur ulnaire du carpe','palmaris longus':'Long palmaire','flexor digitorum superficialis':'Fléchisseur superficiel des doigts','extensor digitorum':'Extenseur des doigts','extensor digiti minimi':'Extenseur du petit doigt','pronator teres':'Rond pronateur','abductor pollicis longus':'Long abducteur du pouce','extensor pollicis longus':'Long extenseur du pouce','extensor pollicis brevis':'Court extenseur du pouce',
'rectus abdominis':'Grand droit','external oblique':'Oblique externe','internal oblique':'Oblique interne','pyramidalis':'Pyramidal',
'trapezius':'Trapèze','latissimus dorsi':'Grand dorsal','infraspinatus':'Infra-épineux','supraspinatus':'Supra-épineux','teres major':'Grand rond','teres minor':'Petit rond','rhomboid major':'Grand rhomboïde','rhomboid minor':'Petit rhomboïde',
'iliocostalis':'Ilio-costal','longissimus thoracis':'Longissimus','spinalis thoracis':'Épineux','multifidus':'Multifide','quadratus lumborum':'Carré des lombes',
'gluteus maximus':'Grand fessier','gluteus medius':'Moyen fessier','gluteus minimus':'Petit fessier','tensor fasciae latae':'Tenseur du fascia lata',
'adductor longus':'Long adducteur','adductor brevis':'Court adducteur','adductor magnus':'Grand adducteur','gracilis':'Gracile','pectineus':'Pectiné',
'rectus femoris':'Droit fémoral','vastus lateralis':'Vaste latéral','vastus medialis':'Vaste médial','vastus intermedius':'Vaste intermédiaire',
'biceps femoris':'Biceps fémoral','semitendinosus':'Semi-tendineux','semimembranosus':'Semi-membraneux',
'gastrocnemius':'Gastrocnémien','soleus':'Soléaire','plantaris':'Plantaire grêle',
'sternocleidomastoid':'Sterno-cléido-mastoïdien','splenius':'Splénius','levator scapulae':'Élévateur de la scapula','scalenus':'Scalène'}
TETES={'clavicular part':'faisceau claviculaire','sternocostal part':'faisceau sterno-costal','abdominal part':'faisceau abdominal','acromial part':'faisceau moyen','spinal part':'faisceau postérieur',
'ascending part':'partie inférieure','transverse part':'partie moyenne','descending part':'partie supérieure','long head':'chef long','short head':'chef court','lateral head':'chef latéral','medial head':'chef médial',
'humeral head':'chef huméral','ulnar head':'chef ulnaire','radial head':'chef radial','humeroulnar head':'chef huméro-ulnaire'}
def nomfr(n):
    l=n.lower(); base=next((v for k,v in sorted(FR.items(),key=lambda x:-len(x[0])) if k in l),n)
    if base=='Deltoïde': base={'clavicular part':'Deltoïde antérieur','acromial part':'Deltoïde latéral','spinal part':'Deltoïde postérieur'}[next(k for k in ['clavicular part','acromial part','spinal part'] if k in l)]; return base
    t=next((v for k,v in TETES.items() if k in l),None)
    return base+(' ('+t+')' if t else '') + (' cervical' if 'cervicis' in l else ' (tête)' if 'capitis' in l else '')
def budget(m,typ):
    a=m.area  # mm²
    k={'m':0.04,'n':0.02,'o':0.013}[typ]
    return int(max(48,min(9000,a*k)))
pieces=[]; P=[]; I=[]
for i,(n,(typ,g)) in sorted(SEL.items(), key=lambda x:(x[1][1][0],str(x[1][1][1]),x[1][0])):
    m=charger(i)
    cible=budget(m,typ)
    v,f=m.vertices.astype(np.float32), m.faces.astype(np.int32)
    if len(f)>cible:
        v,f=fs.simplify(v,f,1-cible/len(f))
    mm=trimesh.Trimesh(v,f,process=True); mm.remove_unreferenced_vertices()
    mid='right' not in n.lower()
    pieces.append(dict(id=i,nom=nomfr(n) if typ=='m' else n,en=n,type=typ,g=g,milieu=mid,v=len(mm.vertices),f=len(mm.faces)))
    P.append(np.asarray(mm.vertices)); I.append(np.asarray(mm.faces))
allp=np.vstack(P); lo=allp.min(0); hi=allp.max(0)
q=lambda p: np.round((p-lo)/(hi-lo)*65535-32768).astype(np.int16)
tf=sum(len(x) for x in I); tv=len(allp)
print('pieces',len(pieces),'faces',tf,'verts',tv)
assert max(len(p) for p in P)<65536
entete=dict(version=1,source='BodyParts3D, © The Database Center for Life Science, licence CC BY-SA 2.1 Japon',
  derive='Muscles et os sélectionnés, simplifiés et regroupés pour ARÈS (NEXUS), même licence CC BY-SA',
  unite='mm',repere='x vers la gauche du sujet (côté droit du sujet en x<0), y vers l’arrière, z vers le haut',
  min=lo.round(3).tolist(),max=hi.round(3).tolist(),pieces=pieces)
js=json.dumps(entete,ensure_ascii=False,separators=(',',':')).encode()
js+=b' '*((-len(js))%4)
with open('/tmp/corps/ares-corps.bin','wb') as o:
    o.write(b'ARES'); o.write(struct.pack('<I',len(js))); o.write(js)
    for p in P: o.write(q(p).tobytes())
    if tv%2: o.write(b'\0\0')
    for f in I: o.write(f.astype(np.uint16).tobytes())
import os; print(os.path.getsize('/tmp/corps/ares-corps.bin'))
