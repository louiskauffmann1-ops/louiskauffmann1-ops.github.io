// Génère nexus/pheme-monde.json (carte du monde de PHÉMÈ) depuis world-atlas (Natural Earth 1:110m, domaine public ;
// paquet world-atlas sous licence ISC). Usage : node generer.js <dossier node_modules> <sortie>
const path = require("path"), fs = require("fs");
const nm = process.argv[2], sortie = process.argv[3];
const topo = require(path.join(nm, "world-atlas/countries-110m.json"));
const { feature } = require(path.join(nm, "topojson-client"));
const pays = feature(topo, topo.objects.countries).features;
const W = 1000, LAT_MAX = 84, LAT_MIN = -58, H = Math.round(W * (LAT_MAX - LAT_MIN) / 360);
const X = (lon) => (lon + 180) / 360 * W, Y = (lat) => (LAT_MAX - lat) / (LAT_MAX - LAT_MIN) * H;
const r = (v) => Math.round(v * 10) / 10;
const sortie2 = [];
for (const f of pays) {
  if (!f.geometry || f.properties.name === "Antarctica") continue;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = "", aire = 0, cx = 0, cy = 0;
  for (const poly of polys) for (const [k, anneau] of poly.entries()) {
    let prec = null, seg = "";
    for (const [lon, lat] of anneau) {
      const p = [r(X(lon)), r(Y(Math.max(LAT_MIN, Math.min(LAT_MAX, lat))))];
      if (prec && Math.abs(p[0] - prec[0]) > W / 2) { seg += "Z"; seg += "M" + p[0] + " " + p[1]; prec = p; continue; }  // antiméridien
      if (prec && p[0] === prec[0] && p[1] === prec[1]) continue;
      seg += (prec ? "L" : "M") + p[0] + " " + p[1]; prec = p;
    }
    d += seg + "Z";
    if (k === 0) {  // centre approximatif : barycentre du plus grand anneau extérieur
      let a = 0, sx = 0, sy = 0; const pts = anneau.map(([lon, lat]) => [X(lon), Y(lat)]);
      for (let i = 0; i < pts.length - 1; i++) { const c = pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]; a += c; sx += (pts[i][0] + pts[i + 1][0]) * c; sy += (pts[i][1] + pts[i + 1][1]) * c; }
      if (Math.abs(a) > Math.abs(aire)) { aire = a; cx = sx / (3 * a); cy = sy / (3 * a); }
    }
  }
  sortie2.push({ id: f.id || "", nom: f.properties.name, d, c: [r(cx), r(cy)] });
}
fs.writeFileSync(sortie, JSON.stringify({ source: "Natural Earth 1:110m (domaine public), via world-atlas (ISC)", largeur: W, hauteur: H, pays: sortie2 }));
console.log(sortie2.length, "pays,", fs.statSync(sortie).size, "octets");
