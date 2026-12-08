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

test("import MyFitnessPal : CSV par repas, détection des colonnes, somme par jour, jour vide jamais à zéro", () => {
  const csv = "﻿Date,Meal,Calories,Fat (g),Saturated Fat,Carbohydrates (g),Protein (g),Note\n" +
    "2026-12-01,Breakfast,500,20,5,60,30,\n2026-12-01,Lunch,\"1,200\",40,10,120,60,\"a, b\"\n2026-12-03,Dinner,800,30,8,70,50,\n";
  const tab = A.lireTabulaire(csv);
  const map = A.detecter(tab.entetes, A.CHAMPS_NUTRITION);
  assert.deepEqual(map, { date: 0, cal: 2, prot: 6, gluc: 5, lip: 3 });
  const r = A.agreger(tab, map, A.CHAMPS_NUTRITION, "somme");
  assert.deepEqual(r.jours["2026-12-01"], { cal: 1700, prot: 90, gluc: 180, lip: 60 });
  assert.equal(r.jours["2026-12-02"], undefined, "pas de ligne = pas de données, pas zéro");
  const m = A.moyennes(r.jours, ["cal"], "2026-12-01", "2026-12-07");
  assert.deepEqual([m.cal.moyenne, m.cal.n, m.joursRenseignes, m.joursPeriode], [1250, 2, 2, 7]);
  // Format français : point-virgule, virgule décimale, date JJ/MM/AAAA.
  const fr = A.lireTabulaire("Jour;Calories;Protéines;Glucides;Lipides\n01/12/2026;1 850,5;120;200;70\n");
  const r2 = A.agreger(fr, A.detecter(fr.entetes, A.CHAMPS_NUTRITION), A.CHAMPS_NUTRITION, "somme");
  assert.deepEqual(r2.jours["2026-12-01"], { cal: 1850.5, prot: 120, gluc: 200, lip: 70 });
});

test("import Garmin : JSON, phases de sommeil additionnées, valeurs vides ignorées ; fusion et retrait d'import", () => {
  const json = JSON.stringify([{ calendarDate: "2026-12-01", deepSleepSeconds: 3600, lightSleepSeconds: 14400, remSleepSeconds: 7200, restingHeartRate: 52 },
    { calendarDate: "2026-12-02", deepSleepSeconds: null, lightSleepSeconds: null, remSleepSeconds: null, restingHeartRate: 54 }]);
  const tab = A.lireTabulaire(json);
  const map = A.detecter(tab.entetes, A.CHAMPS_RECUP);
  assert.equal(map.sommeil, undefined);
  const r = A.agreger(tab, map, A.CHAMPS_RECUP, "dernier", { phases: A.phasesSommeil(tab.entetes) });
  assert.deepEqual(r.jours["2026-12-01"], { sommeil: 420, fcRepos: 52 });
  assert.deepEqual(r.jours["2026-12-02"], { fcRepos: 54 });
  assert.equal(A.duree("7:30"), 450); assert.equal(A.duree("7h 15min"), 435); assert.equal(A.duree("27000"), 450); assert.equal(A.duree("7,5"), 450);
  let b = A.fusionnerImport(null, r, { id: "i1", fichier: "a.json" });
  b = A.fusionnerImport(b, { jours: { "2026-12-02": { fcRepos: 50 } }, du: "2026-12-02", au: "2026-12-02", n: 1 }, { id: "i2" });
  assert.equal(b.jours["2026-12-02"].fcRepos, 50); assert.equal(b.jours["2026-12-02"].src, "i2");
  b = A.retirerImport(b, "i1");
  assert.deepEqual(Object.keys(b.jours), ["2026-12-02"]);
});

test("moyenne mobile, périodes, objectif daté, écart-type", () => {
  const mm = A.moyenneMobile([{ date: "2026-12-01", valeur: 80 }, { date: "2026-12-03", valeur: 79 }, { date: "2026-12-10", valeur: 78 }], 7);
  assert.deepEqual(mm.map((x) => [x.moyenne, x.n]), [[80, 1], [79.5, 2], [78, 1]]);
  const p = A.parPeriode({ "2026-12-01": { cal: 2000 }, "2026-12-08": { cal: 1800 } }, ["cal"], "semaine", 2, "2026-12-09");
  assert.equal(p[0].du, "2026-11-30"); assert.equal(p[0].cal.moyenne, 2000); assert.equal(p[1].partielle, true);
  const h = [{ depuis: null, cal: 2500 }, { depuis: "2026-12-05", cal: 2200 }];
  assert.equal(A.objectifDate(h, "2026-12-01").cal, 2500); assert.equal(A.objectifDate(h, "2026-12-06").cal, 2200);
  assert.equal(A.ecartType([420, 480]), 42.4);
});

test("Pearson et lecture prudente (jamais de causalité, rien sous 8 paires)", () => {
  assert.deepEqual(A.pearson([[1, 2], [2, 4], [3, 6]]), { r: 1, n: 3 });
  assert.equal(A.lectureCorrelation({ r: 1, n: 3 }), "trop peu de données pour conclure");
  assert.equal(A.pearson([[1, 1], [1, 2], [1, 3]]).r, null, "sans variation");
  const p = Array.from({ length: 10 }, (_, i) => [i, 10 - i]);
  assert.match(A.lectureCorrelation(A.pearson(p)), /^lien fort : les deux vont plutôt en sens inverse/);
});

test("records par séance : première apparition non comptée, échauffements exclus", () => {
  const attr = A.attribution(journal);
  const r = A.recordsParSeance(journal, attr);
  assert.equal(r.w3.n, 0, "première séance du développé couché");
  assert.equal(r.w1.n, 0, "80 × 5 = 93,3 < 90 × 3 = 99 : pas un record");
  assert.equal(r.w2.n, 1, "100 × 1 = 103,3 > 99");
  assert.equal(r.w2.exercices[0].nom, "Développé couché");
});

test("planning : prévu, réalisé, déplacé, manqué, en plus ; versions jamais rétroactives", () => {
  const plan = { versions: [{ depuis: null, jours: [1, 3, 5] }, { depuis: "2026-12-07", jours: [2, 4] }], ponctuels: [{ date: "2026-12-06" }], annules: ["2026-12-04"] };
  const s = { "2026-11-30": 1, "2026-12-03": 1, "2026-12-06": 2, "2026-12-08": 1 };
  const r = A.associer(plan, s, "2026-11-30", "2026-12-13", "2026-12-09");
  const st = Object.fromEntries(r.filter((x) => x.statut !== "en_plus").map((x) => [x.date, x.statut]));
  assert.deepEqual(st, { "2026-11-30": "realise", "2026-12-02": "deplace", "2026-12-06": "realise", "2026-12-08": "realise", "2026-12-10": "a_venir" });
  assert.equal(r.find((x) => x.date === "2026-12-02").fait, "2026-12-03");
  assert.deepEqual(r.filter((x) => x.statut === "en_plus").map((x) => x.date), ["2026-12-06"], "2e séance du 6");
});
