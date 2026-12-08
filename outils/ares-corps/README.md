# Modèle anatomique d'ARÈS

Génère `nexus/ares-corps.bin` (3D), `nexus/ares-carte.js` (2D) et `nexus/ares-ombre-*.webp` à partir de
BodyParts3D (CC BY-SA 2.1 JP, voir `nexus/vendor/ares-corps-LICENCE.txt`).

1. Récupérer les STL : `git clone --filter=blob:none --no-checkout https://github.com/Kevin-Mattheus-Moerman/BodyParts3D /tmp/bp`
   puis `git checkout HEAD -- assets/BodyParts3D_data/FMA.csv` et les STL listés par `selection.py` (fichier `/tmp/corps/sel.txt`).
   `/tmp/bp_labels.txt` = « FMAxxxx libellé » pour chaque STL (voir FMA.csv).
2. `pip install trimesh fast-simplification scikit-image shapely pillow numpy`
3. `python3 construire.py` : choix des pièces, simplification, en-tête JSON (noms français, groupe Hevy), binaire quantifié.
4. Servir le dépôt (`python3 -m http.server 8765`), puis `node rendu2d.js` (Playwright) : rend face et dos en projection orthographique.
5. `python3 tracer.py` : contours visibles de chaque muscle → `carte.json`, ombrages → webp. Copier dans `nexus/ares-carte.js`.

Format de `ares-corps.bin` : « ARES », longueur de l'en-tête (uint32 LE), en-tête JSON (pièces : nom, type m/n/o, groupe,
nombre de sommets et de faces), positions int16 quantifiées sur la boîte englobante, indices uint16 par pièce.
