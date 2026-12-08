/* ARÈS : modèle anatomique 3D (spec 9.6).
   Géométrie réelle : muscles et os issus de BodyParts3D (© The Database Center for Life Science,
   licence CC BY-SA 2.1 Japon), sélectionnés, simplifiés et regroupés par groupe Hevy dans ares-corps.bin
   (même licence, voir vendor/ares-corps-LICENCE.txt). Le fichier ne décrit que le côté droit et l'axe médian ;
   le côté gauche est obtenu par symétrie. three.js (MIT) dans vendor/. Une seule toile WebGL, réutilisée.
   Styles : « technologique » (graphite, muscles métalliques) et « réaliste » (os ivoire, muscles chair). */
(function () {
"use strict";
let vue = null, modele = null, chargement = null;
const disponible = () => {
  if (!window.TroisD) return false;
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; }
};
/* ---------- Lecture de ares-corps.bin ----------
   « ARES », longueur de l'en-tête (uint32), en-tête JSON, puis positions int16 quantifiées (x, y, z),
   puis indices uint16 par pièce. Repère source en mm : x vers la gauche du sujet, y vers l'arrière, z vers le haut. */
function lire(buf) {
  const dv = new DataView(buf);
  if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== "ARES") throw new Error("ares-corps.bin illisible");
  const n = dv.getUint32(4, true), entete = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const nv = entete.pieces.reduce((s, p) => s + p.v, 0), nf = entete.pieces.reduce((s, p) => s + p.f, 0);
  let off = 8 + n;
  const q = new Int16Array(buf, off, nv * 3); off += nv * 6 + (nv % 2 ? 2 : 0);
  const ind = new Uint16Array(buf, off, nf * 3);
  const lo = entete.min, hi = entete.max, cy = (lo[1] + hi[1]) / 2;
  let v0 = 0, f0 = 0;
  const pieces = entete.pieces.map((p) => {
    const pos = new Float32Array(p.v * 3);
    for (let i = 0; i < p.v; i++) {
      const k = (v0 + i) * 3, x = lo[0] + (q[k] + 32768) / 65535 * (hi[0] - lo[0]), y = lo[1] + (q[k + 1] + 32768) / 65535 * (hi[1] - lo[1]), z = lo[2] + (q[k + 2] + 32768) / 65535 * (hi[2] - lo[2]);
      // Vers three.js (m) : x à droite de l'écran vu de face, y vers le haut, z vers l'avant.
      pos[i * 3] = x / 1000; pos[i * 3 + 1] = z / 1000; pos[i * 3 + 2] = -(y - cy) / 1000;
    }
    const idx = ind.slice(f0 * 3, (f0 + p.f) * 3);
    v0 += p.v; f0 += p.f;
    return { ...p, pos, idx };
  });
  return { entete, pieces };
}
/** Télécharge le modèle une fois (≈ 1 Mo). */
function charger(url) {
  return chargement ||= fetch(url).then((r) => { if (!r.ok) throw new Error("ares-corps.bin : " + r.status); return r.arrayBuffer(); })
    .then((b) => { modele = lire(b); return modele; }, (e) => { chargement = null; throw e; });
}
/* ---------- Scène ---------- */
function creer() {
  const T = window.TroisD, canvas = document.createElement("canvas");
  canvas.className = "ax-3d-canvas"; canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Modèle anatomique 3D : glisser pour tourner, molette ou pincement pour zoomer, clic pour choisir un muscle");
  const rendu = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  rendu.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); rendu.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(28, 1, 0.05, 20), corps = new T.Group();
  const ciel = new T.HemisphereLight(0xe8eef6, 0x16181c, 0.85);
  const cle = new T.DirectionalLight(0xffffff, 2.2), contre = new T.DirectionalLight(0x9fbfff, 1.4), bas = new T.DirectionalLight(0xffe2cc, 0.35);
  // Les lumières suivent la caméra : le modèle reste lisible sous tous les angles.
  camera.add(cle, contre, bas); cle.position.set(1.4, 1.8, 1); contre.position.set(-2, 0.6, -1.6); bas.position.set(0, -2, 0.6);
  scene.add(corps, ciel, camera);
  const controles = new T.OrbitControls(camera, canvas);
  controles.enablePan = false; controles.minDistance = 0.6; controles.maxDistance = 5.5; controles.rotateSpeed = 0.8;
  const initial = () => { camera.position.set(0, 0.9, 3.4); controles.target.set(0, 0.83, 0); controles.update(); };
  initial();
  vue = { T, canvas, rendu, scene, camera, corps, controles, initial, style: null, meshes: [], fonds: [], etat: {} };
  controles.addEventListener("change", dessiner);
  let depart = null;
  canvas.addEventListener("pointerdown", (e) => { depart = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", (e) => {
    if (!depart || Math.hypot(e.clientX - depart[0], e.clientY - depart[1]) > 5) return;
    const h = viser(e.clientX, e.clientY); if (h && vue.etat.choisir) vue.etat.choisir(h.userData.muscle);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons) return; const h = viser(e.clientX, e.clientY);
    canvas.style.cursor = h ? "pointer" : "grab"; canvas.title = h ? (vue.etat.titres[h.userData.muscle] || h.userData.muscle) + " · " + h.userData.piece : "";
  });
  new ResizeObserver(() => taille()).observe(canvas);
  return vue;
}
// Premier objet touché : les os et muscles neutres masquent ce qui est derrière eux.
function viser(x, y) {
  const r = vue.canvas.getBoundingClientRect(), p = new vue.T.Vector2((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1);
  const ray = new vue.T.Raycaster(); ray.setFromCamera(p, vue.camera);
  const h = ray.intersectObjects(vue.corps.children.filter((m) => m.visible && m.material.opacity > 0.3), false)[0];
  return h && h.object.userData.muscle ? h.object : null;
}
function geometrie(listes) {
  const T = vue.T; let nv = 0, nf = 0;
  for (const [p] of listes) { nv += p.v; nf += p.f; }
  const pos = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(nf * 3) : new Uint16Array(nf * 3);
  let v = 0, f = 0;
  for (const [p, gauche] of listes) {
    for (let i = 0; i < p.v * 3; i += 3) { pos[v * 3 + i] = gauche ? -p.pos[i] : p.pos[i]; pos[v * 3 + i + 1] = p.pos[i + 1]; pos[v * 3 + i + 2] = p.pos[i + 2]; }
    // Symétrie : on inverse l'ordre des sommets pour garder les faces tournées vers l'extérieur.
    for (let i = 0; i < p.f * 3; i += 3) { idx[f * 3 + i] = v + p.idx[i]; idx[f * 3 + i + 1] = v + p.idx[gauche ? i + 2 : i + 1]; idx[f * 3 + i + 2] = v + p.idx[gauche ? i + 1 : i + 2]; }
    v += p.v; f += p.f;
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setIndex(new T.BufferAttribute(idx, 1));
  g.computeVertexNormals(); return g;
}
const cotes = (p) => p.milieu ? [false] : [false, true];
function construire(style) {
  const T = vue.T, c = vue.corps, tech = style !== "realiste";
  for (const o of c.children) { o.geometry.dispose(); o.material.dispose(); }
  c.clear(); vue.meshes = []; vue.fonds = [];
  const os = new T.MeshStandardMaterial({ color: tech ? 0x1d2026 : 0xd8cbb4, roughness: tech ? 0.38 : 0.62, metalness: tech ? 0.6 : 0, transparent: true });
  const neutre = new T.MeshStandardMaterial({ color: tech ? 0x2b3038 : 0x7d3a32, roughness: tech ? 0.45 : 0.58, metalness: tech ? 0.45 : 0.02, transparent: true });
  for (const [type, mat] of [["o", os], ["n", neutre]]) {
    const m = new T.Mesh(geometrie(modele.pieces.filter((p) => p.type === type).flatMap((p) => cotes(p).map((g) => [p, g]))), mat);
    c.add(m); vue.fonds.push(m);
  }
  for (const p of modele.pieces.filter((x) => x.type === "m")) for (const g of cotes(p)) {
    const mat = new T.MeshStandardMaterial({ color: 0x3a3f48, roughness: tech ? 0.34 : 0.5, metalness: tech ? 0.42 : 0.03, transparent: true });
    const m = new T.Mesh(geometrie([[p, g]]), mat);
    m.userData = { muscle: p.g, piece: p.nom, droite: !g };
    c.add(m); vue.meshes.push(m);
  }
  vue.style = style;
}
function colorer() {
  const T = vue.T, e = vue.etat, tech = vue.style !== "realiste", iso = e.isole && e.choisi;
  for (const m of vue.meshes) {
    const g = m.userData.muscle, c = e.couleurs[g], cache = iso && g !== e.choisi;
    m.material.color = new T.Color(c ? colorCss(c) : tech ? "#3b414b" : "#9a4237");
    m.material.emissive = new T.Color(e.choisi === g ? (tech ? 0x30363f : 0x3a1a15) : 0x000000);
    m.material.opacity = cache ? 0.05 : 1; m.material.depthWrite = !cache;
  }
  for (const m of vue.fonds) { m.material.opacity = iso ? 0.1 : 1; m.material.depthWrite = !iso; }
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
/** Monte (ou réutilise) la vue 3D dans un conteneur, une fois le modèle chargé (charger()).
    o : { couleurs, titres, choisi, choisir, style, isole }. */
function monter(conteneur, o) {
  if (!modele) throw new Error("modèle non chargé");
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
  if (!vue) return; const d = 3.4, a = { face: 0, dos: Math.PI, profil: Math.PI / 2 }[cote] ?? 0;
  vue.camera.position.set(Math.sin(a) * d, 0.9, Math.cos(a) * d); vue.controles.target.set(0, 0.83, 0); vue.controles.update(); dessiner();
}
/** Position à l'écran d'un point visible d'un muscle (côté droit), pour l'accessibilité et les tests. */
function position(muscle) {
  if (!vue) return null;
  const r = vue.canvas.getBoundingClientRect(), v = new vue.T.Vector3();
  for (const m of vue.meshes.filter((x) => x.userData.muscle === muscle && x.userData.droite)) {
    const p = m.geometry.attributes.position, pas = Math.max(1, Math.floor(p.count / 60));
    for (let i = 0; i < p.count; i += pas) {
      v.fromBufferAttribute(p, i).project(vue.camera);
      const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height, h = viser(x, y);
      if (h && h.userData.muscle === muscle) return { x, y };
    }
  }
  return null;
}
const source = () => modele && modele.entete.source;
window.AresTroisD = { disponible, charger, monter, reinitialiser, orienter, position, source, modele: () => modele };
})();
