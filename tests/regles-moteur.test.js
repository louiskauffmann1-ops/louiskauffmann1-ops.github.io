// Tests du moteur de règles NEXUS (node --test tests/). Faits fictifs.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../nexus/regles-moteur.js");
const T0 = "2026-12-08T09:00:00Z";
const tache = (cle, jours, titre = "Tâche fictive " + cle) => ({ cle, texte: titre, origine: "HERMÈS", champs: { titre, jours, importante: false, espace: "" } });
const regle = (x) => ({ id: "r1", nom: "Règle fictive", declencheur: "tache-echeance", conditions: [{ champ: "jours", op: "<=", valeur: "1" }], action: "signal", delaiHeures: 0, actif: true, ...x });

test("verifier : déclencheur, action, champs, opérateurs, nombres", () => {
  assert.deepEqual(R.verifier(regle()), []);
  assert.ok(R.verifier(regle({ declencheur: "inconnu" })).includes("déclencheur inconnu"));
  assert.ok(R.verifier(regle({ action: "suggestion" })).includes("action non permise pour ce déclencheur"));
  assert.ok(R.verifier(regle({ conditions: [{ champ: "jours", op: "contient", valeur: "1" }] }))[0].startsWith("opérateur non permis"));
  assert.ok(R.verifier(regle({ conditions: [{ champ: "jours", op: "<=", valeur: "abc" }] }))[0].includes("attend un nombre"));
  for (const r of R.DEFAUT) assert.deepEqual(R.verifier(r), [], r.id);
});

test("correspond : texte sans accents ni casse, nombres, oui-non", () => {
  const f = { champs: { titre: "Déclaration d'impôts", jours: 0, importante: true } };
  assert.ok(R.correspond(regle({ conditions: [{ champ: "titre", op: "contient", valeur: "IMPOT" }] }), f));
  assert.ok(!R.correspond(regle({ conditions: [{ champ: "titre", op: "sans", valeur: "impôt" }] }), f));
  assert.ok(R.correspond(regle({ conditions: [{ champ: "importante", op: "=", valeur: "oui" }, { champ: "jours", op: ">=", valeur: "0" }] }), f));
  assert.ok(!R.correspond(regle({ conditions: [{ champ: "jours", op: ">=", valeur: "1" }] }), f));
  assert.ok(R.correspond(regle({ conditions: [] }), f));
});

test("evaluer : règle inactive ignorée, sortie une fois, journal seulement au premier passage", () => {
  const faits = { "tache-echeance": [tache("a", 0), tache("b", 5)] };
  assert.equal(R.evaluer([regle({ actif: false })], faits, {}, T0).sorties.length, 0);
  const r1 = R.evaluer([regle()], faits, {}, T0);
  assert.deepEqual(r1.sorties.map((s) => s.cle), ["a"]);
  assert.equal(r1.journal.length, 1); assert.equal(r1.journal[0].quoi, "signalé");
  const r2 = R.evaluer([regle()], faits, r1.etat, "2026-12-08T10:00:00Z");
  assert.equal(r2.sorties.length, 1); assert.equal(r2.journal.length, 0);
});

test("evaluer : pas de doublon quand deux règles visent le même fait", () => {
  const r = R.evaluer([regle(), regle({ id: "r2", conditions: [] })], { "tache-echeance": [tache("a", 0)] }, {}, T0);
  assert.equal(r.sorties.length, 1); assert.equal(r.sorties[0].regle, "r1");
});

test("evaluer : écarté ne revient pas, reporté revient après la date, oublié quand le fait disparaît", () => {
  const faits = { "tache-echeance": [tache("a", 0)] };
  let e = R.evaluer([regle()], faits, {}, T0).etat;
  const ecarte = R.marquer(e, "r1", "a", "ecarte", T0);
  assert.equal(R.evaluer([regle()], faits, ecarte, T0).sorties.length, 0);
  const reporte = R.marquer(e, "r1", "a", "reporte", T0, "2026-12-09T09:00:00Z");
  assert.equal(R.evaluer([regle()], faits, reporte, "2026-12-08T20:00:00Z").sorties.length, 0);
  assert.equal(R.evaluer([regle()], faits, reporte, "2026-12-09T10:00:00Z").sorties.length, 1);
  // La tâche est close : l'état « montré » est oublié, l'écart est gardé.
  assert.deepEqual(Object.keys(R.evaluer([regle()], {}, e, T0).etat), []);
  assert.deepEqual(Object.keys(R.evaluer([regle()], {}, ecarte, T0).etat), ["r1|a"]);
});

test("evaluer : délai, la sortie n'arrive qu'après N heures de présence du fait", () => {
  const faits = { "tache-echeance": [tache("a", 0)] }, r = regle({ delaiHeures: 4 });
  const a = R.evaluer([r], faits, {}, T0);
  assert.equal(a.sorties.length, 0);
  assert.equal(R.evaluer([r], faits, a.etat, "2026-12-08T12:00:00Z").sorties.length, 0);
  assert.equal(R.evaluer([r], faits, a.etat, "2026-12-08T13:00:00Z").sorties.length, 1);
});

test("evaluer : une suggestion appliquée ne revient pas ; le moteur ne modifie pas l'état reçu", () => {
  const r = { id: "rv", nom: "Veille", declencheur: "position-ploutos", conditions: [], action: "suggestion", actif: true };
  const faits = { "position-ploutos": [{ cle: "x1", texte: "ETF fictif", origine: "PLOUTOS", champs: { nom: "ETF fictif", type: "etf" } }] };
  const a = R.evaluer([r], faits, {}, T0);
  assert.equal(a.sorties[0].type, "suggestion"); assert.equal(a.journal[0].quoi, "proposé");
  const gele = Object.freeze({ ...a.etat });
  const b = R.marquer(gele, "rv", "x1", "applique", T0);
  assert.equal(gele["rv|x1"].etat, "montre");
  assert.equal(R.evaluer([r], faits, b, T0).sorties.length, 0);
});

test("nettoyer : oublie les écarts de plus de 90 jours", () => {
  const e = { "r|a": { premier: "2026-08-01T00:00:00Z", etat: "ecarte" }, "r|b": { premier: "2026-12-01T00:00:00Z", etat: "ecarte" } };
  assert.deepEqual(Object.keys(R.nettoyer(e, T0)), ["r|b"]);
});

test("decrire : phrase lisible", () => {
  assert.equal(R.decrire(regle()), "Quand : tâche avec échéance, si jours avant l'échéance (négatif = en retard) ≤ 1 → signal dans Attention.");
});
