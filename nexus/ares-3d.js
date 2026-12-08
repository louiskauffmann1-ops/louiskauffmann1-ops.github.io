/* ARÈS : modèle musculaire 3D (spec 9.6), construit à partir de l'anatomie 2D (ares-anatomie.js).
   Corps : sections elliptiques par région (tronc, bras, jambes, tête, pieds), surface lisse.
   Muscles : chaque contour 2D est maillé, enroulé sur sa région et bombé selon la distance au bord,
   donc la 3D et la 2D montrent exactement les mêmes muscles. Aucun modèle tiers (pas de licence à vérifier) ;
   three.js (MIT) dans vendor/. Une seule toile WebGL, réutilisée à chaque redessin.
   Styles : « technologique » (facettes, liserés) et « réaliste » (surfaces lisses, fibres, teinte chair). */
(function () {
"use strict";
let vue = null;
const disponible = () => {
  if (!window.TroisD || !window.AresAnatomie) return false;
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
};
function creer() {
  const T = window.TroisD, canvas = document.createElement("canvas");
  canvas.className = "ax-3d-canvas"; canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Modèle musculaire 3D : glisser pour tourner, molette ou pincement pour zoomer, clic pour choisir un muscle");
  const rendu = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendu.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); rendu.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.05, 20), corps = new T.Group();
  scene.add(corps, new T.HemisphereLight(0xe8eef6, 0x16181c, 0.9));
  const cle = new T.DirectionalLight(0xffffff, 2.1); cle.position.set(1.6, 2.6, 2.4); scene.add(cle);
  const contre = new T.DirectionalLight(0x8fb2ff, 1.1); contre.position.set(-2.2, 1.4, -2.2); scene.add(contre);
  const bas = new T.DirectionalLight(0xffd9c2, 0.35); bas.position.set(0, -2, 1.5); scene.add(bas);
  const controles = new T.OrbitControls(camera, canvas);
  controles.enablePan = false; controles.minDistance = 0.9; controles.maxDistance = 5.5; controles.rotateSpeed = 0.8;
  const initial = () => { camera.position.set(0, 1.0, 3.3); controles.target.set(0, 0.93, 0); controles.update(); };
  initial();
  vue = { T, canvas, rendu, scene, camera, corps, controles, initial, style: null, meshes: [], etat: {} };
  controles.addEventListener("change", dessiner);
  let depart = null;
  canvas.addEventListener("pointerdown", (e) => { depart = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!depart || Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 5) return;
    const m = viser(e.clientX, e.clientY); if (m && vue.etat.choisir) vue.etat.choisir(m);
  });
  canvas.addEventListener("pointermove", (e) => { if (e.buttons) return; const m = viser(e.clientX, e.clientY); canvas.style.cursor = m ? "pointer" : "grab"; canvas.title = m ? (vue.etat.titres[m] || m) : ""; });
  new ResizeObserver(() => taille()).observe(canvas);
  return vue;
}
function viser(x, y) {
  const r = vue.canvas.getBoundingClientRect(), p = new vue.T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1);
  const ray = new vue.T.Raycaster(); ray.setFromCamera(p, vue.camera);
  const h = ray.intersectObjects(vue.corps.children.filter((m) => m.isMesh && m.material.opacity > 0.3), false)[0];
  return h && h.object.userData.muscle || null;
}
/* ---------- Géométrie ---------- */
// Corps lisse : anneaux elliptiques le long de chaque région.
function regionGeo(nom, gauche) {
  const T = vue.T, A = window.AresAnatomie, r = A.REGIONS[nom], N = 40, E = A.ECHELLE, pos = [], idx = [];
  const ys = []; for (let y = r.y0; y <= r.y1; y += 2) ys.push(y);
  for (const y of ys) { const [cx, w] = r.f(y); for (let j = 0; j < N; j++) { const t = j / N * Math.PI * 2; let X = cx - 100 + w * Math.sin(t); if (gauche) X = -X; pos.push(X * E, (440 - y) * E, r.k * w * Math.cos(t) * E); } }
  for (let i = 0; i < ys.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + (j + 1) % N, c = a + N, d = b + N;
    idx.push(a, b, c, b, d, c);
  }
  for (const k of [0, ys.length - 1]) {
    const [cx] = r.f(ys[k]), centre = pos.length / 3; pos.push(((gauche ? -1 : 1) * (cx - 100)) * E, (440 - ys[k]) * E, 0);
    for (let j = 0; j < N; j++) { const a = k * N + j, b = k * N + (j + 1) % N; k === 0 ? idx.push(centre, b, a) : idx.push(centre, a, b); }
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return orienterVersExterieur(g, idx);
}
// Les normales doivent sortir du corps ; sinon on inverse les triangles.
function orienterVersExterieur(g, idx, axeX = 0) {
  g.computeVertexNormals();
  const n = g.attributes.normal, p = g.attributes.position; let s = 0;
  for (let i = 0; i < n.count; i += 5) s += n.getX(i) * (p.getX(i) - axeX) * 0.3 + n.getZ(i) * p.getZ(i);
  if (s < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
// Muscle : contour lissé → triangulation → subdivision → bombé → enroulé sur la région.
function muscleGeo(m, gauche, finesse) {
  const T = vue.T, A = window.AresAnatomie, bord = A.lisser(m.pts, 8);
  const forme = new T.Shape(bord.map(([x, y]) => new T.Vector2(x, y)));
  let tri = Array.from(new T.ShapeGeometry(forme).toNonIndexed().attributes.position.array);
  for (let tour = 0; tour < 10; tour++) {
    const out = []; let coupe = false;
    for (let i = 0; i < tri.length; i += 9) {
      const p = [[tri[i], tri[i + 1]], [tri[i + 3], tri[i + 4]], [tri[i + 6], tri[i + 7]]];
      const l = [0, 1, 2].map((k) => Math.hypot(p[k][0] - p[(k + 1) % 3][0], p[k][1] - p[(k + 1) % 3][1])), k = l.indexOf(Math.max(...l));
      if (l[k] > finesse) { coupe = true; const a = p[k], b = p[(k + 1) % 3], c = p[(k + 2) % 3], mi = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        out.push(a[0], a[1], 0, mi[0], mi[1], 0, c[0], c[1], 0, mi[0], mi[1], 0, b[0], b[1], 0, c[0], c[1], 0); }
      else for (let j = 0; j < 9; j++) out.push(tri[i + j]);
    }
    tri = out; if (!coupe) break;
  }
  const cles = new Map(), pts2 = [], idx = [];
  for (let i = 0; i < tri.length; i += 3) { const k = Math.round(tri[i] * 50) + "," + Math.round(tri[i + 1] * 50);
    if (!cles.has(k)) { cles.set(k, pts2.length); pts2.push([tri[i], tri[i + 1]]); } idx.push(cles.get(k)); }
  const d = pts2.map((p) => A.distanceBord(p, bord)), dmax = Math.max(...d), D = Math.min(9, dmax * 0.95) || 1;
  const dos = m.vue === "dos", pos = [], uv = [], a = m.fibre * Math.PI / 180;
  pts2.forEach(([x, y], i) => {
    const t = Math.min(1, d[i] / D), h = 0.35 + m.H * Math.sqrt(t) * (1 - 0.15 * t);
    pos.push(...A.enrouler(m.region, x, y, h, dos, gauche));
    uv.push((x * Math.cos(a) + y * Math.sin(a)) / 10, (-x * Math.sin(a) + y * Math.cos(a)) / 60);
  });
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const r = A.REGIONS[m.region], axe = (r.f(m.pts[0][1])[0] - 100) * A.ECHELLE * (dos !== gauche ? -1 : 1);
  orienterVersExterieur(g, idx, axe);
  const liseré = bord.map(([x, y]) => new T.Vector3(...A.enrouler(m.region, x, y, 0.45, dos, gauche)));
  return { g, liseré };
}
let texFibres = null;
function fibres() {
  if (texFibres) return texFibres;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 2) { const v = 200 + ((i * 37) % 50); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1 + (i % 3 === 0), 128); }
  texFibres = new vue.T.CanvasTexture(c); texFibres.wrapS = texFibres.wrapT = vue.T.RepeatWrapping; texFibres.colorSpace = vue.T.SRGBColorSpace;
  return texFibres;
}
function construire(style) {
  const T = vue.T, A = window.AresAnatomie, c = vue.corps, tech = style !== "realiste";
  for (const o of c.children) o.geometry && o.geometry.dispose();
  c.clear(); vue.meshes = [];
  const peau = new T.MeshStandardMaterial({ color: tech ? 0x15181d : 0x3a2624, roughness: tech ? 0.7 : 0.75, metalness: tech ? 0.35 : 0, transparent: true });
  for (const [nom, deux] of [["tronc", false], ["tete", false], ["bras", true], ["jambe", true], ["pied", true]])
    for (const g of deux ? [false, true] : [false]) { const m = new T.Mesh(regionGeo(nom, g), peau); m.userData.base = true; c.add(m); }
  const finesse = 2.4;
  const neutre = new T.MeshStandardMaterial({ color: tech ? 0x23272e : 0x4a302d, roughness: 0.6, metalness: tech ? 0.3 : 0, flatShading: tech, transparent: true });
  for (const n of A.NEUTRES) for (const g of [false, true]) { const m = new T.Mesh(muscleGeo({ ...n, fibre: 90 }, g, finesse).g, neutre); m.userData.base = true; c.add(m); }
  for (const mu of A.MUSCLES) for (const g of [false, true]) {
    const { g: geo, liseré } = muscleGeo(mu, g, finesse);
    const mat = new T.MeshStandardMaterial({ color: 0x3a3f48, roughness: tech ? 0.42 : 0.55, metalness: tech ? 0.35 : 0.02, flatShading: false, transparent: true, map: tech ? null : fibres() });
    const m = new T.Mesh(geo, mat); m.userData.muscle = mu.g; m.userData.piece = mu.nom; m.userData.droite = !g;
    if (tech) m.add(new T.LineLoop(new T.BufferGeometry().setFromPoints(liseré), new T.LineBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0.9 })));
    c.add(m); vue.meshes.push(m);
  }
  vue.style = style;
}
function colorer() {
  const T = vue.T, e = vue.etat, tech = vue.style !== "realiste", iso = e.isole && e.choisi;
  for (const m of vue.meshes) {
    const g = m.userData.muscle, c = e.couleurs[g], cache = iso && g !== e.choisi;
    m.material.color = new T.Color(c ? colorCss(c) : tech ? "#353a43" : "#7c3a33");
    m.material.emissive = new T.Color(e.choisi === g ? (tech ? 0x2a2f38 : 0x2a1512) : 0x000000);
    m.material.opacity = cache ? 0.06 : 1; m.material.depthWrite = !cache;
    for (const l of m.children) l.material.opacity = cache ? 0.04 : 0.9;
  }
  for (const m of vue.corps.children) if (m.userData.base) m.material.opacity = iso ? 0.12 : 1;
}
// color-mix() (échelle neutre) n'est pas compris par THREE.Color : le navigateur calcule la couleur.
function colorCss(c) {
  if (/^#|^rgb/.test(c)) return c;
  const s = document.createElement("span"); s.style.color = c; document.body.append(s);
  const v = getComputedStyle(s).color; s.remove();
  const m = v.match(/[\d.]+/g); if (!m) return "#888";
  if (/^color\(srgb/.test(v)) return "rgb(" + m.slice(0, 3).map((x) => Math.round(+x * 255)).join(",") + ")";
  return "rgb(" + m.slice(0, 3).map((x) => Math.round(+x)).join(",") + ")";
}
function taille() {
  if (!vue) return; const r = vue.canvas.getBoundingClientRect(); if (!r.width) return;
  vue.rendu.setSize(r.width, r.height, false); vue.camera.aspect = r.width / r.height; vue.camera.updateProjectionMatrix(); dessiner();
}
function dessiner() { if (vue) vue.rendu.render(vue.scene, vue.camera); }
/** Monte (ou réutilise) la vue 3D dans un conteneur. o : { couleurs, titres, choisi, choisir, style, isole }. */
function monter(conteneur, o) {
  if (!vue) creer();
  if (vue.style !== o.style) construire(o.style);
  vue.etat = o; colorer();
  conteneur.append(vue.canvas);
  requestAnimationFrame(taille);
  return vue.canvas;
}
function reinitialiser() { if (vue) { vue.initial(); dessiner(); } }
/** Vue de face, de dos ou de profil. */
function orienter(cote) {
  if (!vue) return; const d = 3.3, a = { face: 0, dos: Math.PI, profil: Math.PI / 2 }[cote] ?? 0;
  vue.camera.position.set(Math.sin(a) * d, 1.0, Math.cos(a) * d); vue.controles.target.set(0, 0.92, 0); vue.controles.update(); dessiner();
}
/** Position à l'écran du centre d'un muscle (côté droit), pour l'accessibilité et les tests. */
function position(muscle) {
  if (!vue) return null; const m = vue.meshes.find((x) => x.userData.muscle === muscle && x.userData.droite); if (!m) return null;
  m.geometry.computeBoundingBox(); const c = new vue.T.Vector3(); m.geometry.boundingBox.getCenter(c);
  const v = c.project(vue.camera), r = vue.canvas.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}
window.AresTroisD = { disponible, monter, reinitialiser, orienter, position };
})();
