/* ARÈS : anatomie dessinée à la main (spec 9.6, 9.7), partagée par la carte 2D et le modèle 3D.
   Repère 2D : figure de 200 × 440, axe central x = 100, côté droit de l'image décrit (x ≥ 100), l'autre côté en miroir.
   Le corps est un ensemble de « régions » (tronc, bras, jambe) dont la section horizontale est une ellipse :
   centre cx(y), demi-largeur w(y), profondeur k·w. Les muscles sont des contours posés sur ces régions ;
   en 3D, ils sont enroulés sur l'ellipse et bombés selon la distance au bord. Aucun modèle tiers : pas de licence. */
(function (racine) {
"use strict";
const interp = (table) => (y) => {
  if (y <= table[0][0]) return table[0].slice(1);
  for (let i = 1; i < table.length; i++) if (y <= table[i][0]) {
    const [y0, ...a] = table[i - 1], [y1, ...b] = table[i], t = (y - y0) / (y1 - y0), s = t * t * (3 - 2 * t);
    return a.map((v, j) => v + (b[j] - v) * s);
  }
  return table[table.length - 1].slice(1);
};
// [y, cx, demi-largeur]
const REGIONS = {
  tete: { k: 1.05, y0: 6, y1: 62, f: interp([[6, 100, 4], [12, 100, 14], [24, 100, 19], [40, 100, 19.5], [52, 100, 16], [60, 100, 10], [62, 100, 8]]) },
  tronc: { k: 0.58, y0: 56, y1: 300, f: interp([[56, 100, 11], [66, 100, 13], [76, 100, 26], [86, 100, 42], [96, 100, 49], [112, 100, 50], [136, 100, 48], [166, 100, 43], [206, 100, 37], [232, 100, 41], [252, 100, 46], [272, 100, 47], [292, 100, 43], [300, 100, 36]]) },
  bras: { k: 0.92, y0: 86, y1: 304, f: interp([[86, 146, 8], [94, 152, 16], [106, 157, 17.5], [124, 162, 15.5], [146, 165, 13.5], [176, 168, 11.5], [196, 171, 10.5], [208, 173, 12.5], [226, 176, 12], [250, 180, 9], [262, 182, 7.5], [272, 183, 9], [292, 184, 8.5], [304, 184, 4]]) },
  jambe: { k: 0.95, y0: 252, y1: 424, f: interp([[252, 123, 24], [270, 124, 25], [298, 124, 22], [322, 123, 18.5], [338, 121, 14.5], [348, 120, 15], [362, 120, 16.5], [380, 120, 14], [400, 119, 10], [414, 118, 7.5], [424, 118, 7]]) },
  pied: { k: 1.6, y0: 418, y1: 436, f: interp([[418, 118, 7], [426, 119, 9], [432, 120, 9.5], [436, 120, 6]]) },
};
// Muscles : [groupe Hevy, vue, région, épaisseur (px), angle des fibres (°), points du contour (côté x ≥ 100)]
const M = (g, vue, region, H, fibre, pts, nom) => ({ g, vue, region, H, fibre, pts, nom });
const MUSCLES = [
  // ---- Face ----
  M("neck", "face", "tronc", 2.5, 70, [[102, 60], [107, 60], [113, 72], [117, 84], [112, 88], [106, 76]], "Sterno-cléido-mastoïdien"),
  M("traps", "face", "tronc", 2.5, 20, [[110, 70], [118, 77], [132, 84], [142, 89], [128, 91], [115, 86], [109, 78]], "Trapèze (partie haute)"),
  M("shoulders", "face", "bras", 5.5, 75, [[140, 93], [149, 87], [159, 90], [163, 104], [162, 120], [157, 130], [151, 118], [144, 105]], "Deltoïde antérieur"),
  M("shoulders", "face", "bras", 5.5, 90, [[162, 90], [169, 96], [175, 108], [176, 124], [171, 136], [165, 131], [165, 114], [164, 100]], "Deltoïde latéral"),
  M("chest", "face", "tronc", 6, 5, [[102, 96], [114, 91], [130, 92], [143, 97], [150, 107], [148, 117], [139, 128], [124, 137], [110, 140], [102, 135]], "Grand pectoral"),
  M("biceps", "face", "bras", 5, 90, [[156, 134], [163, 131], [170, 137], [174, 152], [175, 170], [171, 188], [165, 195], [159, 186], [155, 166], [154, 148]], "Biceps"),
  M("forearms", "face", "bras", 4, 80, [[163, 201], [172, 197], [180, 204], [186, 222], [188, 242], [186, 258], [180, 262], [174, 252], [168, 232], [163, 214]], "Avant-bras"),
  M("abdominals", "face", "tronc", 3, 90, [[102, 146], [118, 144], [121, 152], [120, 166], [102, 168]], "Grand droit (1)"),
  M("abdominals", "face", "tronc", 3, 90, [[102, 172], [119, 170], [121, 180], [120, 192], [102, 194]], "Grand droit (2)"),
  M("abdominals", "face", "tronc", 3, 90, [[102, 198], [119, 196], [120, 207], [119, 218], [102, 220]], "Grand droit (3)"),
  M("abdominals", "face", "tronc", 3, 90, [[102, 224], [118, 222], [117, 238], [111, 252], [102, 258]], "Grand droit (4)"),
  M("abdominals", "face", "tronc", 3.5, 60, [[125, 146], [137, 140], [143, 152], [143, 178], [139, 204], [134, 224], [126, 238], [123, 212], [124, 178]], "Oblique externe"),
  M("abductors", "face", "jambe", 3, 80, [[139, 247], [146, 251], [149, 262], [147, 282], [142, 290], [139, 270]], "Tenseur du fascia lata"),
  M("quadriceps", "face", "jambe", 6, 100, [[136, 266], [143, 272], [147, 290], [146, 310], [141, 326], [134, 334], [131, 316], [132, 290]], "Vaste latéral"),
  M("quadriceps", "face", "jambe", 7, 92, [[121, 262], [130, 258], [135, 270], [132, 296], [129, 322], [124, 330], [119, 312], [117, 286]], "Droit fémoral"),
  M("quadriceps", "face", "jambe", 6, 70, [[114, 304], [118, 300], [124, 318], [128, 336], [121, 342], [113, 332], [111, 318]], "Vaste médial"),
  M("adductors", "face", "jambe", 4, 70, [[101, 264], [110, 262], [115, 272], [114, 290], [110, 306], [104, 298], [101, 284]], "Adducteurs"),
  M("calves", "face", "jambe", 4, 90, [[106, 352], [113, 348], [117, 360], [117, 380], [113, 396], [108, 388], [105, 370]], "Gastrocnémien (chef médial)"),
  // ---- Dos ----
  M("traps", "dos", "tronc", 4, 30, [[100, 64], [107, 66], [114, 76], [128, 85], [144, 92], [132, 98], [118, 104], [110, 120], [104, 146], [100, 162]], "Trapèze"),
  M("shoulders", "dos", "bras", 5, 80, [[144, 93], [154, 89], [165, 96], [172, 110], [172, 126], [166, 134], [157, 124], [149, 106]], "Deltoïde postérieur"),
  M("upper_back", "dos", "tronc", 3.5, 10, [[113, 108], [126, 101], [140, 104], [146, 114], [141, 126], [128, 131], [114, 130], [111, 120]], "Infra-épineux et grand rond"),
  M("lats", "dos", "tronc", 5, 45, [[106, 150], [114, 138], [130, 135], [145, 130], [148, 146], [144, 170], [134, 194], [120, 212], [108, 222], [104, 196]], "Grand dorsal"),
  M("lower_back", "dos", "tronc", 4, 90, [[101, 172], [107, 170], [111, 188], [114, 212], [114, 236], [108, 246], [101, 244]], "Érecteurs du rachis"),
  M("triceps", "dos", "bras", 5, 90, [[160, 132], [167, 136], [174, 148], [176, 166], [173, 184], [167, 190], [164, 170], [161, 150]], "Triceps (chef latéral)"),
  M("triceps", "dos", "bras", 5, 90, [[153, 134], [159, 132], [161, 152], [163, 174], [166, 194], [161, 198], [155, 186], [152, 160]], "Triceps (chef long)"),
  M("forearms", "dos", "bras", 4, 80, [[163, 203], [172, 198], [181, 206], [186, 224], [187, 246], [184, 260], [178, 262], [172, 250], [167, 230], [163, 214]], "Avant-bras (extenseurs)"),
  M("abductors", "dos", "tronc", 3, 30, [[127, 236], [139, 232], [146, 242], [145, 254], [133, 250]], "Moyen fessier"),
  M("glutes", "dos", "tronc", 7, 30, [[102, 252], [114, 244], [130, 248], [144, 256], [147, 272], [142, 288], [128, 296], [112, 296], [102, 290]], "Grand fessier"),
  M("hamstrings", "dos", "jambe", 6, 95, [[124, 300], [136, 298], [145, 308], [145, 326], [140, 342], [133, 344], [128, 326]], "Biceps fémoral"),
  M("hamstrings", "dos", "jambe", 5.5, 88, [[107, 302], [119, 300], [124, 312], [124, 330], [119, 344], [112, 342], [107, 326]], "Semi-tendineux et semi-membraneux"),
  M("adductors", "dos", "jambe", 3, 80, [[101, 296], [105, 298], [106, 312], [104, 324], [101, 316]], "Grand adducteur"),
  M("calves", "dos", "jambe", 6, 92, [[122, 350], [130, 350], [137, 358], [138, 374], [133, 390], [125, 396], [121, 380]], "Gastrocnémien (chef latéral)"),
  M("calves", "dos", "jambe", 6, 88, [[106, 354], [113, 348], [120, 352], [120, 380], [117, 398], [111, 394], [105, 374]], "Gastrocnémien (chef médial)"),
  M("calves", "dos", "jambe", 3, 90, [[113, 400], [124, 400], [130, 394], [128, 410], [122, 414], [116, 412]], "Soléaire"),
];
// Parties neutres visibles (pas de groupe Hevy) : genou, tibial, mains.
const NEUTRES = [
  { vue: "face", region: "jambe", H: 2, pts: [[116, 340], [126, 340], [129, 348], [124, 354], [115, 352]] },
  { vue: "face", region: "jambe", H: 2.5, pts: [[122, 356], [130, 352], [134, 362], [131, 384], [126, 404], [122, 392], [121, 372]] },
  { vue: "dos", region: "jambe", H: 1.2, pts: [[117, 414], [123, 414], [122, 422], [118, 422]] },
];
// Contour lissé (Catmull-Rom fermé) : points denses, pour le tracé SVG et le maillage 3D.
function lisser(pts, pas = 6) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < pas; j++) {
      const t = j / pas, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  return out;
}
function cheminSvg(pts, miroir) {
  const n = pts.length, X = (x) => miroir ? 200 - x : x, f = (v) => Math.round(v * 10) / 10;
  let d = "M" + f(X(pts[0][0])) + " " + f(pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += "C" + f(X(c1[0])) + " " + f(c1[1]) + " " + f(X(c2[0])) + " " + f(c2[1]) + " " + f(X(p2[0])) + " " + f(p2[1]);
  }
  return d + "Z";
}
/** Silhouette d'une région (contour gauche + droit), pour le fond 2D. */
function silhouetteRegion(nom, miroir) {
  const r = REGIONS[nom], g = [], dr = [];
  for (let y = r.y0; y <= r.y1; y += 2) { const [cx, w] = r.f(y); dr.push([cx + w, y]); g.push([cx - w, y]); }
  const pts = [...dr, ...g.reverse()], X = (x) => miroir ? 200 - x : x;
  return "M" + pts.map(([x, y]) => (Math.round(X(x) * 10) / 10) + " " + y).join("L") + "Z";
}
/** Position 3D d'un point 2D posé sur une région, à la hauteur h (px) au-dessus de la surface.
    Retour en unités du modèle (1 = 440 px ≈ 1,8 m), y vers le haut, z vers l'avant. */
const ECHELLE = 1.8 / 440;
function enrouler(region, x, y, h, dos, gauche) {
  const r = REGIONS[region], [cx, w] = r.f(y), u = Math.max(-0.985, Math.min(0.985, (x - cx) / w)), c = Math.sqrt(1 - u * u);
  let X = cx + (w + h) * u - 100, Z = (r.k * w + h) * c;
  if (dos) { X = -X; Z = -Z; }
  if (gauche) X = -X;
  return [X * ECHELLE, (440 - y) * ECHELLE, Z * ECHELLE];
}
function distanceBord(p, bord) {
  let m = Infinity;
  for (let i = 0; i < bord.length; i++) {
    const a = bord[i], b = bord[(i + 1) % bord.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return m;
}
const api = { REGIONS, MUSCLES, NEUTRES, lisser, cheminSvg, silhouetteRegion, enrouler, distanceBord, ECHELLE };
if (typeof module !== "undefined" && module.exports) module.exports = api; else racine.AresAnatomie = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
