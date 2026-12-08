// Moteur ARÈS : séries par muscle, pondération des secondaires, objectifs historiques, classement Bronze à Master.
const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../nexus/ares-moteur.js");

const S = (id, date, exos) => ({ id, titre: "S", date, debut: date + "T17:00:00Z", minutes: 60, exercices: exos.map(([m, n, series]) => ({ m, n, s: series })) });
const t = (kg, reps, rpe = null) => ["t", kg, reps, rpe, null, null];
const journal = {
  depuis: "2026-11-02", complet: false,
  modeles: { DC: { p: "chest", s: ["triceps", "shoulders"], type: "weight_reps" }, TR: { p: "lats", s: ["biceps"], type: "bodyweight_reps" },
    AS: { p: "lats", s: [], type: "assisted_bodyweight" }, MY: { p: "other", s: [], type: "weight_reps" } },
  seances: [
    S("w1", "2026-11-30", [["DC", "Développé couché", [["e", 40, 10, null, null, null], t(80, 5, 8), t(80, 5, 9), ["d", 60, 8, null, null, null]]], ["TR", "Tractions", [t(0, 10), t(0, 8)]]]),
    S("w2", "2026-12-02", [["DC", "Développé couché", [t(100, 1)]], ["AS", "Tractions assistées", [t(20, 10)]], ["MY", "Machine inconnue", [t(50, 10)]], ["ZZ", "Exercice perso", [t(10, 10)]]]),
    S("w3", "2026-11-23", [["DC", "Développé couché", [t(90, 3)]]]),
  ],
};
const cfg = A.config({ objectifs: [{ depuis: null, muscles: { chest: 8, lats: 4, triceps: 4 } }, { depuis: "2026-11-30", muscles: { chest: 4, lats: 4, triceps: 4 } }] });

test("séries de travail, drop set compté, échauffement exclu, secondaires pondérés à part", () => {
  const attr = A.attribution(journal);
  const st = A.stats(journal, attr, cfg, "2026-11-30", "2026-12-06").muscles;
  assert.equal(st.chest.directes, 4, "3 séries + 1 drop set ; échauffement exclu");
  assert.equal(st.triceps.series, 2); assert.equal(st.triceps.directes, 0); assert.equal(st.triceps.secondaires, 2);
  assert.equal(st.lats.series, 3, "2 tractions + 1 assistée");
  assert.equal(st.biceps.series, 1);
  assert.equal(st.chest.volume, 80 * 5 * 2 + 60 * 8 + 100, "tonnage seulement sur la charge soulevée");
  assert.equal(st.lats.volume, 0, "poids du corps et assisté : pas de tonnage");
  assert.deepEqual(st.chest.rpe, { moyenne: 8.5, n: 2 });
  assert.equal(st.chest.seances, 2); assert.equal(st.chest.derniere, "2026-12-02");
  assert.ok(st.chest.pct1rm.n > 0);
});

test("non classé et incertain : jamais évalués artificiellement ; correction manuelle prioritaire", () => {
  let attr = A.attribution(journal);
  assert.equal(attr.ZZ.source, "inconnu"); assert.equal(attr.MY.source, "incertain");
  let st = A.stats(journal, attr, cfg, "2026-11-30", "2026-12-06");
  assert.equal(st.nonClassees, 1, "exercice sans modèle connu");
  assert.equal(st.incertaines, 1);
  attr = A.attribution(journal, { ZZ: { p: "biceps", s: [] } });
  assert.equal(attr.ZZ.source, "corrige");
  st = A.stats(journal, attr, cfg, "2026-11-30", "2026-12-06");
  assert.equal(st.nonClassees, 0); assert.equal(st.muscles.biceps.series, 2);
});

test("objectifs historiques au prorata des jours exacts, jamais ×4", () => {
  assert.equal(A.objectifAu(cfg, "chest", "2026-11-23"), 8);
  assert.equal(A.objectifAu(cfg, "chest", "2026-11-30"), 4);
  // Semaine du 23 (8) + semaine du 30 (4) = 12 ; du 26 au 30 : 4 jours × 8/7 + 1 jour × 4/7 = 5,1.
  assert.equal(A.objectifPeriode(cfg, "chest", "2026-11-23", "2026-12-06"), 12);
  assert.equal(A.objectifPeriode(cfg, "chest", "2026-11-26", "2026-11-30"), 5.1);
  assert.equal(A.objectifPeriode(cfg, "glutes", "2026-11-23", "2026-12-06"), null, "pas d'objectif : pas de classement");
});

test("niveaux selon les seuils configurables, indicateur de dépassement séparé", () => {
  assert.equal(A.niveau(0, 10, cfg), "inactive");
  assert.equal(A.niveau(2, 10, cfg), "bronze");
  assert.equal(A.niveau(2.5, 10, cfg), "silver");
  assert.equal(A.niveau(5, 10, cfg), "gold");
  assert.equal(A.niveau(7.5, 10, cfg), "diamond");
  assert.equal(A.niveau(10, 10, cfg), "master");
  assert.equal(A.niveau(3, null, cfg), null);
  const c2 = A.config({ ...cfg, seuils: [10, 20, 30, 40] });
  assert.equal(A.niveau(3, 10, c2), "diamond");
  assert.equal(A.niveau(2.5, 10, c2), "gold");
  const cl = A.classement(journal, A.attribution(journal), cfg, "2026-11-30", "2026-12-06");
  const chest = cl.lignes.find((x) => x.muscle === "chest");
  assert.equal(chest.pct, 100); assert.equal(chest.niveau, "master"); assert.equal(chest.depasse, false);
  const c3 = A.config({ ...cfg, depassement: 90 });
  assert.equal(A.classement(journal, A.attribution(journal), c3, "2026-11-30", "2026-12-06").lignes.find((x) => x.muscle === "chest").depasse, true);
  assert.equal(cl.lignes.find((x) => x.muscle === "glutes").niveau, null);
});

test("historique : semaines non lues signalées, pas de zéro inventé ; dernière séance ; tonnage d'une séance", () => {
  const attr = A.attribution(journal);
  const h = A.historique(journal, attr, cfg, 6, "2026-12-03");
  assert.equal(h.length, 6);
  assert.equal(h[0].lue, false, "avant le début de l'historique lu");
  assert.equal(h[0].muscles.chest, null);
  const derniere = h[5];
  assert.equal(derniere.lundi, "2026-11-30"); assert.equal(derniere.partielle, true);
  assert.equal(derniere.muscles.chest.series, 4);
  const ds = A.derniereSeance(journal, attr);
  assert.equal(ds.seance.id, "w2");
  assert.ok(ds.muscles.includes("chest") && ds.muscles.includes("lats"));
  assert.equal(A.tonnage(journal.seances[0], attr), 80 * 5 * 2 + 60 * 8);
});
