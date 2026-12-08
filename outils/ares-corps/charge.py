import trimesh, numpy as np, sys
from selection import SEL
D='/tmp/bp/assets/BodyParts3D_data/stl/'
def charger(i):
    m=trimesh.load(D+i+'.stl', force='mesh', process=True)
    return m
if __name__=='__main__':
    tot=0; lo=np.full(3,1e9); hi=-lo
    for i,(n,c) in SEL.items():
        m=charger(i); tot+=len(m.faces); lo=np.minimum(lo,m.bounds[0]); hi=np.maximum(hi,m.bounds[1])
        if n in ('Frontal bone','Right femur','Right gluteus maximus','Body of sternum','Right rectus abdominis'): print(n, len(m.faces), m.bounds.round(1).tolist())
    print('total faces',tot, lo.round(1), hi.round(1))
