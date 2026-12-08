/* ARÈS : modèle musculaire 3D fait maison (spec 9.6). Aucun modèle anatomique tiers : chaque muscle est une forme
   simple (ellipsoïde) placée à la main, donc aucune licence de modèle à vérifier. three.js (MIT) dans vendor/.
   Deux styles : « technologique » (facettes et arêtes, muscles segmentés) et « réaliste » (surfaces lisses, teinte chair).
   Un seul rendu WebGL est créé puis réutilisé à chaque redessin (pas de fuite de contexte).
   Granularité : les sous-parties (deltoïdes antérieur, latéral, postérieur ; obliques ; rhomboïdes) sont dessinées,
   mais rattachées aux groupes Hevy, seuls justifiés par les données. */
(function () {
"use strict";
// [groupe, nom de la pièce, x, y, z, rx, ry, rz, symétrique]
const PIECES = [
  ["chest", "Pectoral", 0.085, 1.37, 0.085, 0.085, 0.07, 0.045, true],
  ["shoulders", "Deltoïde antérieur", 0.195, 1.43, 0.04, 0.045, 0.07, 0.04, true],
  ["shoulders", "Deltoïde latéral", 0.225, 1.43, 0, 0.04, 0.075, 0.045, true],
  ["shoulders", "Deltoïde postérieur", 0.195, 1.43, -0.045, 0.045, 0.07, 0.04, true],
  ["traps", "Trapèze", 0.065, 1.5, -0.04, 0.085, 0.06, 0.04, true],
  ["upper_back", "Rhomboïde", 0.06, 1.36, -0.08, 0.055, 0.075, 0.03, true],
  ["lats", "Grand dorsal", 0.12, 1.22, -0.06, 0.07, 0.14, 0.045, true],
  ["lower_back", "Lombaire", 0.035, 1.06, -0.075, 0.035, 0.08, 0.03, true],
  ["abdominals", "Grand droit (haut)", 0.033, 1.235, 0.085, 0.03, 0.033, 0.022, true],
  ["abdominals", "Grand droit (milieu)", 0.033, 1.16, 0.088, 0.03, 0.033, 0.022, true],
  ["abdominals", "Grand droit (bas)", 0.033, 1.085, 0.085, 0.03, 0.035, 0.022, true],
  ["abdominals", "Oblique", 0.11, 1.13, 0.045, 0.035, 0.085, 0.05, true],
  ["biceps", "Biceps", 0.255, 1.27, 0.03, 0.038, 0.095, 0.036, true],
  ["triceps", "Triceps", 0.258, 1.27, -0.03, 0.042, 0.105, 0.04, true],
  ["forearms", "Avant-bras", 0.275, 1.03, 0.005, 0.036, 0.115, 0.036, true],
  ["glutes", "Fessier", 0.075, 0.95, -0.065, 0.08, 0.075, 0.055, true],
  ["abductors", "Abducteur", 0.14, 0.9, 0, 0.03, 0.065, 0.045, true],
  ["quadriceps", "Quadriceps", 0.095, 0.71, 0.035, 0.062, 0.17, 0.055, true],
  ["hamstrings", "Ischio-jambier", 0.095, 0.71, -0.035, 0.058, 0.16, 0.05, true],
  ["adductors", "Adducteur", 0.045, 0.76, 0, 0.032, 0.11, 0.04, true],
  ["calves", "Mollet", 0.097, 0.34, -0.035, 0.05, 0.11, 0.052, true],
  ["neck", "Cou", 0, 1.57, 0, 0.045, 0.05, 0.045, false],
];
// Structure neutre (ni muscle classé ni sélection) : tête, bassin, tibias, mains, pieds, genoux, tronc.
const NEUTRES = [
  [0, 1.69, 0, 0.085, 0.1, 0.09, false], [0, 1.2, 0, 0.14, 0.3, 0.075, false], [0, 0.97, 0, 0.14, 0.07, 0.08, false],
  [0.1, 0.3, 0.025, 0.03, 0.17, 0.03, true], [0.1, 0.1, 0.045, 0.035, 0.03, 0.08, true], [0.285, 0.85, 0.005, 0.03, 0.05, 0.022, true],
  [0.095, 0.5, 0.02, 0.042, 0.045, 0.042, true], [0.255, 1.15, 0, 0.032, 0.04, 0.032, true], [0.24, 1.38, 0, 0.035, 0.06, 0.035, true],
];
let vue = null;
const disponible = () => {
  if (!window.TroisD) return false;
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
};
function creer() {
  const T = window.TroisD, canvas = document.createElement("canvas");
  canvas.className = "ax-3d-canvas"; canvas.setAttribute("aria-label", "Modèle musculaire 3D : glisser pour tourner, molette ou pincement pour zoomer, clic pour choisir un muscle");
  canvas.tabIndex = 0;
  const rendu = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendu.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); rendu.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.05, 20), corps = new T.Group();
  scene.add(corps, new T.HemisphereLight(0xdfe6f0, 0x1a1c20, 1.1));
  const lum = new T.DirectionalLight(0xffffff, 1.6); lum.position.set(1.5, 2.5, 2.5); scene.add(lum);
  const contre = new T.DirectionalLight(0x9fb4d0, 0.7); contre.position.set(-2, 1, -2.5); scene.add(contre);
  const controles = new T.OrbitControls(camera, canvas);
  controles.enablePan = false; controles.minDistance = 0.8; controles.maxDistance = 5; controles.target.set(0, 0.95, 0);
  const initial = () => { camera.position.set(0, 1.05, 3.4); controles.target.set(0, 0.95, 0); controles.update(); };
  initial();
  vue = { T, canvas, rendu, scene, camera, corps, controles, initial, style: null, meshes: [], etat: {} };
  controles.addEventListener("change", dessiner);
  // Clic (sans glisser) = sélection d'un muscle.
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
  const vis = vue.meshes.filter((m) => m.visible && m.material.opacity > 0.3);
  const h = ray.intersectObjects(vis, false)[0];
  return h && h.object.userData.muscle || null;
}
function construire(style) {
  const T = vue.T, c = vue.corps; c.clear(); vue.meshes = [];
  const tech = style !== "realiste", seg = tech ? [9, 7] : [32, 24];
  const forme = (x, y, z, rx, ry, rz, mat, muscle) => {
    const m = new T.Mesh(new T.SphereGeometry(1, seg[0], seg[1]), mat.clone());
    m.position.set(x, y, z); m.scale.set(rx, ry, rz); m.userData.muscle = muscle;
    if (tech && muscle) m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry, 20), new T.LineBasicMaterial({ color: 0x0b0d10, transparent: true, opacity: 0.55 })));
    c.add(m); return m;
  };
  const neutre = new T.MeshStandardMaterial({ color: tech ? 0x22262d : 0x6e5650, roughness: tech ? 0.85 : 0.6, metalness: tech ? 0.15 : 0, flatShading: tech, transparent: true });
  const muscle = new T.MeshStandardMaterial({ color: 0x3a3f48, roughness: tech ? 0.55 : 0.45, metalness: tech ? 0.25 : 0.05, flatShading: tech, transparent: true });
  for (const [x, y, z, rx, ry, rz, sym] of NEUTRES) for (const s of sym ? [1, -1] : [1]) forme(s * x, y, z, rx, ry, rz, neutre, null);
  for (const [g, nom, x, y, z, rx, ry, rz, sym] of PIECES) for (const s of sym ? [1, -1] : [1]) { const m = forme(s * x, y, z, rx, ry, rz, muscle, g); m.userData.piece = nom; vue.meshes.push(m); }
  vue.style = style;
}
function colorer() {
  const T = vue.T, e = vue.etat, tech = vue.style !== "realiste";
  for (const m of vue.meshes) {
    const g = m.userData.muscle, c = e.couleurs[g], isole = e.isole && e.choisi && g !== e.choisi;
    m.material.color = new T.Color(c ? colorCss(c) : tech ? "#3a3f48" : "#8a4a44");
    m.material.emissive = new T.Color(e.choisi === g ? 0x3a3a3a : 0x000000);
    m.material.opacity = isole ? 0.07 : 1; m.material.depthWrite = !isole;
    for (const l of m.children) l.material.opacity = isole ? 0.03 : 0.55;
  }
  for (const m of vue.corps.children) if (!m.userData.muscle) m.material.opacity = e.isole && e.choisi ? 0.05 : 1;
}
// color-mix() (échelle neutre) n'est pas compris par THREE.Color : on laisse le navigateur calculer la couleur.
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
/** Position à l'écran du centre d'un muscle (côté droit), pour l'accessibilité et les tests. */
function position(muscle) {
  if (!vue) return null; const m = vue.meshes.find((x) => x.userData.muscle === muscle && x.position.x >= 0); if (!m) return null;
  const v = m.position.clone().project(vue.camera), r = vue.canvas.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}
window.AresTroisD = { disponible, monter, reinitialiser, position, pieces: () => PIECES.map(([g, n]) => [g, n]) };
})();
