// Tests des simulateurs PLOUTOS (node --test tests/). Calculs vérifiés à la main ou par des formules connues.
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../nexus/ploutos-simulateur.js");
const M = require("../nexus/ploutos-moteur.js");
const proche = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, a + " ≠ " + b);

test("crédit : mensualité, échéancier soldé, intérêts", () => {
  proche(S.mensualite(200000, 3.5, 240), 1159.92);
  proche(S.mensualite(12000, 0, 24), 500);
  const c = S.credit({ capital: 200000, taux: 3.5, dureeMois: 240, assurance: 20 });
  assert.equal(c.duree, 240);
  assert.equal(c.lignes.at(-1).restant, 0);
  proche(c.lignes[0].interets, 583.33);
  proche(c.totalInterets, 1159.92 * 240 - 200000, 1);
  proche(c.totalAssurance, 4800);
  assert.equal(c.final.nominal, 0);
});

test("remboursement anticipé : durée réduite ou mensualité réduite, indemnités saisies", () => {
  const d = S.anticipe({ capital: 100000, taux: 4, dureeMois: 120, apres: 24, montant: 10000, mode: "duree", indemnites: 3 });
  assert.ok(d.moisGagnes > 0 && d.economie > 0);
  proche(d.indemnites, 300);
  proche(d.gainNet, d.economie - 300);
  assert.equal(d.nouvelleMensualite, d.base.mensualite);
  const m = S.anticipe({ capital: 100000, taux: 4, dureeMois: 120, apres: 24, montant: 10000, mode: "mensualite" });
  assert.equal(m.duree, 120);
  assert.ok(m.nouvelleMensualite < m.base.mensualite);
  assert.ok(d.economie > m.economie, "réduire la durée économise plus d'intérêts");
  assert.match(S.anticipe({ capital: 1000, taux: 4, dureeMois: 12, apres: 12, montant: 10 }).erreur, /avant la fin/);
  // Tout rembourser : plus aucune échéance ensuite.
  const tout = S.anticipe({ capital: 10000, taux: 4, dureeMois: 24, apres: 6, montant: 99999 });
  assert.equal(tout.duree, 6);
});

test("placement : versements, frais, valeur réelle, intérêts composés contre simples", () => {
  const p = S.placement({ capital: 1000, versement: 0, rendement: 12, frais: 0, inflation: 0, annees: 1 });
  proche(p.final.nominal, 1120);
  const f = S.placement({ capital: 1000, rendement: 10, frais: 1, annees: 1 });
  proche(f.final.nominal, 1089);   // (1,10 × 0,99) − 1 = 8,9 %
  assert.ok(f.final.frais > 0);
  const v = S.placement({ capital: 0, versement: 100, rendement: 0, annees: 2 });
  proche(v.final.nominal, 2400);
  const r = S.placement({ capital: 1000, rendement: 0, inflation: 2, annees: 1 });
  proche(r.final.reel, 1000 / 1.02);
  const i = S.interets({ capital: 1000, rendement: 10, annees: 2 });
  proche(i.final.nominal, 1210); proche(i.final.simple, 1200); proche(i.final.interetsSurInterets, 10);
});

test("effort d'épargne, achat, revenus et dépenses", () => {
  const e = S.effort({ cible: 1200, deja: 0, mois: 12, rendement: 0 });
  proche(e.versement, 100);
  assert.ok(S.effort({ cible: 1000, deja: 2000, mois: 12 }).dejaSuffisant);
  proche(S.effort({ cible: 1000, mois: 12, inflation: 10, cibleReelle: true }).cibleNominale, 1100);
  proche(S.achat({ prix: 1000, rendement: 10, annees: 1 }).opportunite, 100);
  const b = S.budget({ revenus: 2000, depenses: 1900, varRevenus: 0, varDepenses: 10, annees: 3 });
  proche(b.points[1].nominal, 1200);
  assert.equal(b.premierDeficit, 2);
});

test("indépendance financière : capital cible, années, euros constants", () => {
  const r = S.independance({ capital: 0, versement: 1000, depenses: 24000, passifs: 0, retrait: 4, rendement: 0, inflation: 0 });
  proche(r.cible, 600000);
  assert.equal(r.annees, 50);
  assert.equal(S.independance({ capital: 700000, depenses: 24000, retrait: 4 }).annees, 0);
  assert.equal(S.independance({ capital: 0, versement: 1, depenses: 24000, retrait: 4, horizon: 10 }).annees, null);
  proche(S.independance({ rendement: 5, frais: 0, inflation: 5 }).rendementReel, 0);
  proche(S.independance({ versement: 500, revenus: 30000 }).tauxEpargne, 0.2);
});

test("catalogue : lecture des champs, scénarios favorable / défavorable, erreurs", () => {
  for (const t of S.ORDRE) { const r = S.calculer(t, {}); assert.ok(!r.erreur, t + " : " + r.erreur); assert.ok(S.cles(r).length, t); }
  const r = S.calculer("investissement", { rendement: "5", ecart: "2" });
  assert.ok(r.favorable.final.nominal > r.central.final.nominal && r.central.final.nominal > r.defavorable.final.nominal);
  assert.equal(S.calculer("investissement", { ecart: 0 }).favorable, undefined);
  assert.match(S.calculer("credit", { taux: "abc" }).erreur, /nombre attendu/);
  assert.match(S.calculer("credit", { capital: -5 }).erreur, /négative/);
  assert.match(S.calculer("investissement", { annees: 200 }).erreur, /trop longue/);
  assert.equal(S.lire("budget", { varRevenus: "-3" }).params.varRevenus, -3);
  assert.equal(S.lire("effort", { cibleReelle: "oui" }).params.cibleReelle, true);
  assert.equal(S.lire("credit", { capital: "1 500,5" }).params.capital, 1500.5);
});

test("scénarios enregistrés : action rejouable, jamais d'effet sur les comptes", () => {
  const etat = M.etatVide ? M.etatVide() : null;
  if (!etat) return;
  const avant = JSON.stringify({ ops: etat.operations, soldes: etat.config.soldes });
  const sim = { id: "s1", nom: "Prêt fictif", type: "credit", params: { capital: 1000 }, t: "2026-12-08T10:00:00Z" };
  M.appliquer(etat, { id: "a1", type: "simulation", simulation: sim });
  M.appliquer(etat, { id: "a1", type: "simulation", simulation: sim });
  assert.equal(etat.config.simulations.length, 1);
  M.appliquer(etat, { id: "a2", type: "simulation", simulation: { id: "s1", nom: "Prêt fictif" }, supprimer: true });
  assert.equal(etat.config.simulations.length, 0);
  assert.equal(JSON.stringify({ ops: etat.operations, soldes: etat.config.soldes }), avant);
});

test("crédit suivi : capital restant au mois courant, remboursement anticipé effectué, contrat incomplet", () => {
  const c = S.creditSuivi({ capital: 200000, taux: 3.5, dureeMois: 240, debut: "2024-01" }, "2026-12");
  assert.equal(c.echeancesPayees, 36);
  assert.equal(c.echeancesRestantes, 204);
  assert.equal(c.fin, "2043-12");
  proche(c.mensualite, 1159.92);
  proche(c.interetsPayes + c.interetsRestants, c.totalInterets, 0.05);
  const pasCommence = S.creditSuivi({ capital: 1000, taux: 0, dureeMois: 10, debut: "2027-03" }, "2026-12");
  assert.equal(pasCommence.restant, 1000);
  assert.equal(pasCommence.echeancesPayees, 0);
  const fini = S.creditSuivi({ capital: 1000, taux: 0, dureeMois: 10, debut: "2020-01" }, "2026-12");
  assert.ok(fini.termine); assert.equal(fini.restant, 0);
  const d = S.creditSuivi({ capital: 200000, taux: 3.5, dureeMois: 240, debut: "2024-01", remboursements: [{ mois: "2025-06", montant: 20000, mode: "duree" }] }, "2026-12");
  assert.ok(d.lignes.length < 240 && d.totalInterets < c.totalInterets);
  proche(d.mensualite, 1159.92);
  const m = S.creditSuivi({ capital: 200000, taux: 3.5, dureeMois: 240, debut: "2024-01", remboursements: [{ mois: "2025-06", montant: 20000, mode: "mensualite" }] }, "2026-12");
  assert.equal(m.lignes.length, 240);
  assert.ok(m.mensualite < 1159.92);
  assert.match(S.creditSuivi({ capital: 1000, taux: 1, dureeMois: 12 }, "2026-12").erreur, /incomplet/);
});

test("crédits et actifs : actions rejouables dans le coffre", () => {
  const etat = M.etatVide();
  const cr = { id: "c1", nom: "Prêt fictif", capital: 1000000, taux: 2, dureeMois: 60, debut: "2025-01", assurance: 0, remboursements: [] };
  M.appliquer(etat, { id: "a1", type: "credit", credit: cr });
  M.appliquer(etat, { id: "a1", type: "credit", credit: cr });
  assert.equal(etat.config.credits.length, 1);
  M.appliquer(etat, { id: "a2", type: "actif", actif: { id: "x1", nom: "ETF fictif", type: "etf", valeurs: [{ date: "2026-12-01", montant: 150000, methode: "cours", quantite: 10, cours: 15000 }] } });
  assert.equal(etat.config.actifs[0].valeurs[0].methode, "cours");
  M.appliquer(etat, { id: "a3", type: "credit", credit: { id: "c1", nom: "Prêt fictif" }, supprimer: true });
  assert.equal(etat.config.credits.length, 0);
});
