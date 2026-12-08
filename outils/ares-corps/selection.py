import re
lab={}
for l in open('/tmp/bp_labels.txt'):
    i,n=l.strip().split(' ',1); lab[i]=n
G={ # regex -> groupe Hevy
 r'pectoralis major':'chest', r'deltoid':'shoulders', r'biceps brachii|brachialis$':'biceps',
 r'triceps brachii|anconeus':'triceps',
 r'brachioradialis|flexor carpi|extensor carpi|palmaris longus|flexor digitorum superficialis|extensor digitorum$|extensor digiti minimi|pronator teres|abductor pollicis longus|extensor pollicis':'forearms',
 r'rectus abdominis|external oblique|internal oblique|pyramidalis':'abdominals',
 r'trapezius':'traps', r'latissimus':'lats',
 r'infraspinatus|teres m|rhomboid|supraspinatus':'upper_back',
 r'iliocostalis|longissimus thoracis|spinalis thoracis|multifidus|quadratus lumborum':'lower_back',
 r'gluteus maximus':'glutes', r'gluteus medius|gluteus minimus|tensor fasciae':'abductors',
 r'adductor (longus|brevis|magnus)|gracilis|pectineus':'adductors',
 r'rectus femoris|vastus':'quadriceps',
 r'biceps femoris|semitendinosus|semimembranosus':'hamstrings',
 r'gastrocnemius|soleus|plantaris':'calves',
 r'sternocleidomastoid|splenius|levator scapulae|scalenus':'neck',
}
NEUTRE_M=r'serratus anterior|sartorius|tibialis anterior|extensor digitorum longus|extensor hallucis longus|fibularis|flexor digitorum longus|flexor hallucis longus|frontalis|occipitalis|temporalis|masseter|zygomaticus|temporoparietalis|nasalis|sternohyoid|omohyoid|thyrohyoid|mylohyoid|abductor pollicis brevis|opponens|abductor digiti minimi|flexor digiti minimi|flexor pollicis|adductor pollicis|first dorsal interosseous|dorsal interosse|lumbrical|calcaneal tendon|extensor digitorum brevis|extensor hallucis brevis|abductor hallucis|platysma|pectoralis minor|subscapularis|coracobrachialis|supinator|flexor digitorum profundus'
OS=r'bone|skull|mandible|maxilla|rib$|sternum|clavicle|scapula|humerus|radius|ulna|femur|patella|tibia$|fibula$|talus|calcaneus|phalanx|metacarpal|metatarsal|cuneiform|cuboid|navicular|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|sacrum|coccyx|vertebra|atlas$|axis$|hip bone|eyeball|manubrium|xiphoid'
EXCL=r'nerve|artery|vein|ligament|lobe|gyrus|cartilage|nucleus|tract|tooth|\bduct\b|inferior nasal concha|palatine|lacrimal|sphenoid|ethmoid|vomer|hyoid bone|disk|sesamoid|ear$|ossicle|incus|malleus|stapes'
def classer(n):
    l=n.lower()
    if ' left' in ' '+l or 'left ' in l: return None
    if re.search(EXCL,l): return None
    for k,g in G.items():
        if re.search(k,l): return ('m',g)
    if re.search(NEUTRE_M,l): return ('n',None)
    if re.search(OS,l): return ('o',None)
    return None
SEL={i:(n,classer(n)) for i,n in lab.items() if classer(n)}
if __name__=='__main__':
    from collections import Counter
    print(len(SEL), Counter((c[0],c[1]) for n,c in SEL.values()))
    open('/tmp/corps/sel.txt','w').write('\n'.join(f'assets/BodyParts3D_data/stl/{i}.stl' for i in SEL))
