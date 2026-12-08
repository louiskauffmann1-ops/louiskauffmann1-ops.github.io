/* PLOUTOS : simulateurs financiers (spec 7.17, avec 7.14 et 7.16 pour les crédits et l'indépendance financière).
   Calculs purs, sans accès aux comptes : une simulation ne modifie jamais les données réelles.
   Montants en euros (nombres décimaux), taux en pourcentage annuel. Chaque résultat est une projection
   selon les hypothèses saisies, jamais une garantie. Testé par tests/ploutos-simulateur.test.js. */
(function (racine) {
"use strict";
const S = {};
const nombre = (v) => (v === "" || v == null ? NaN : Number(String(v).replace(/\s/g, "").replace(",", ".")));
const arrondi = (v) => Math.round(v * 100) / 100;
/** Taux mensuel équivalent à un taux annuel (capitalisation mensuelle, taux actuariel). */
const mensuelActuariel = (annuelPct) => Math.pow(1 + annuelPct / 100, 1 / 12) - 1;
/** Rendement net de frais annuels (en %) : (1 + rendement) × (1 − frais) − 1. */
const netDeFrais = (rendementPct, fraisPct) => ((1 + rendementPct / 100) * (1 - (fraisPct || 0) / 100) - 1) * 100;
/** Valeur réelle (en euros d'aujourd'hui) d'un montant nominal dans n années. */
const reel = (nominal, inflationPct, annees) => nominal / Math.pow(1 + (inflationPct || 0) / 100, annees);
S.netDeFrais = netDeFrais;
S.reel = reel;

/* ---------------------------------------------------------------- Placement (investissement, patrimoine) */
/** Capital de départ + versement mensuel (en fin de mois, qui peut croître chaque année), rendement net de frais,
 *  capitalisation mensuelle. Points annuels : versé, valeur nominale, valeur réelle, intérêts, frais. */
S.placement = function ({ capital = 0, versement = 0, croissance = 0, rendement = 0, frais = 0, inflation = 0, annees = 10 }) {
  const rb = mensuelActuariel(rendement), rn = mensuelActuariel(netDeFrais(rendement, frais));
  let solde = capital, verse = capital, fraisPayes = 0, v = versement;
  const points = [{ annee: 0, verse, nominal: solde, reel: solde, interets: 0, frais: 0 }];
  for (let a = 1; a <= annees; a++) {
    for (let m = 0; m < 12; m++) {
      fraisPayes += solde * (rb - rn);
      solde = solde * (1 + rn) + v;
      verse += v;
    }
    points.push({ annee: a, verse: arrondi(verse), nominal: arrondi(solde), reel: arrondi(reel(solde, inflation, a)), interets: arrondi(solde - verse), frais: arrondi(fraisPayes) });
    v *= 1 + (croissance || 0) / 100;
  }
  return { points, final: points.at(-1) };
};

/* ---------------------------------------------------------------- Intérêts composés */
/** Un capital seul : intérêts simples (toujours calculés sur le capital de départ) contre intérêts composés. */
S.interets = function ({ capital = 0, rendement = 0, annees = 10, capitalisation = "annuelle", inflation = 0 }) {
  const points = [];
  for (let a = 0; a <= annees; a++) {
    const compose = capitalisation === "mensuelle" ? capital * Math.pow(1 + rendement / 100 / 12, 12 * a) : capital * Math.pow(1 + rendement / 100, a);
    const simple = capital * (1 + rendement / 100 * a);
    points.push({ annee: a, verse: capital, nominal: arrondi(compose), reel: arrondi(reel(compose, inflation, a)), simple: arrondi(simple), interetsSurInterets: arrondi(compose - simple), interets: arrondi(compose - capital) });
  }
  return { points, final: points.at(-1) };
};

/* ---------------------------------------------------------------- Achat */
/** Coût d'un achat comparé au même montant placé : ce que la somme serait devenue (coût d'opportunité). */
S.achat = function ({ prix = 0, rendement = 0, frais = 0, inflation = 0, annees = 10 }) {
  const r = S.placement({ capital: prix, rendement, frais, inflation, annees });
  return { ...r, opportunite: arrondi(r.final.nominal - prix), opportuniteReelle: arrondi(r.final.reel - reel(prix, inflation, annees)) };
};

/* ---------------------------------------------------------------- Crédit (7.14) */
/** Mensualité constante d'un prêt amortissable : C × t / (1 − (1 + t)^−n), t = taux annuel / 12 (taux proportionnel). */
S.mensualite = function (capital, tauxPct, dureeMois) {
  const t = tauxPct / 100 / 12;
  return t === 0 ? capital / dureeMois : capital * t / (1 - Math.pow(1 + t, -dureeMois));
};
/** Échéancier d'un prêt. Une mensualité imposée (remboursement anticipé à mensualité constante) raccourcit la durée. */
S.echeancier = function ({ capital, taux, dureeMois, mensualite, assurance = 0, depuis = 0 }) {
  const t = taux / 100 / 12, m = mensualite != null ? mensualite : S.mensualite(capital, taux, dureeMois);
  const lignes = [];
  let reste = capital;
  for (let i = 1; reste > 0.005 && i <= 1200; i++) {
    const interets = reste * t;
    let amorti = m - interets;
    if (amorti <= 0) return { erreur: "La mensualité ne couvre pas les intérêts : le prêt ne se rembourse jamais." };
    if (amorti > reste) amorti = reste;
    reste -= amorti;
    lignes.push({ mois: depuis + i, mensualite: arrondi(amorti + interets), interets: arrondi(interets), capital: arrondi(amorti), assurance: arrondi(assurance), restant: arrondi(Math.max(0, reste)) });
  }
  const totalInterets = lignes.reduce((s, l) => s + l.interets, 0);
  return { mensualite: arrondi(m), lignes, duree: lignes.length, totalInterets: arrondi(totalInterets), totalAssurance: arrondi(assurance * lignes.length), cout: arrondi(totalInterets + assurance * lignes.length) };
};
/** Capital restant dû à la fin de l'année a (0 une fois le prêt soldé). */
const restantFin = (lignes, a) => (a * 12 > lignes.length ? 0 : lignes[a * 12 - 1].restant);
S.credit = function ({ capital = 0, taux = 0, dureeMois = 240, assurance = 0, inflation = 0 }) {
  if (!(capital > 0) || !(dureeMois > 0)) return { erreur: "Capital et durée doivent être positifs." };
  const e = S.echeancier({ capital, taux, dureeMois, assurance });
  if (e.erreur) return e;
  // Points annuels pour la courbe : capital restant dû en fin d'année.
  const points = [{ annee: 0, nominal: capital, reel: capital }];
  for (let a = 1; a * 12 < e.duree + 12; a++) points.push({ annee: a, nominal: restantFin(e.lignes, a), reel: arrondi(reel(restantFin(e.lignes, a), inflation, a)) });
  return { ...e, points, final: points.at(-1) };
};
/** Remboursement anticipé simulé après `apres` échéances : durée réduite (mensualité gardée) ou mensualité réduite (durée gardée).
 *  Les indemnités sont celles que tu saisis (pourcentage du montant remboursé) : vérifie ton contrat. */
S.anticipe = function ({ capital = 0, taux = 0, dureeMois = 240, assurance = 0, apres = 60, montant = 0, mode = "duree", indemnites = 0 }) {
  const base = S.credit({ capital, taux, dureeMois, assurance });
  if (base.erreur) return base;
  if (!(apres >= 0) || apres >= base.duree) return { erreur: "Le remboursement doit avoir lieu avant la fin du prêt (" + base.duree + " échéances)." };
  const resteAvant = apres ? base.lignes[apres - 1].restant : capital;
  if (!(montant > 0)) return { erreur: "Saisis le montant remboursé par anticipation." };
  const paye = Math.min(montant, resteAvant), reste = resteAvant - paye;
  const fraisAnticipe = arrondi(paye * (indemnites || 0) / 100);
  const avant = base.lignes.slice(0, apres);
  const interetsAvant = avant.reduce((s, l) => s + l.interets, 0);
  let apresR = { lignes: [], totalInterets: 0, mensualite: 0, duree: 0 };
  if (reste > 0.005) {
    apresR = mode === "mensualite"
      ? S.echeancier({ capital: reste, taux, dureeMois: base.duree - apres, assurance, depuis: apres })
      : S.echeancier({ capital: reste, taux, mensualite: base.mensualite, assurance, depuis: apres });
    if (apresR.erreur) return apresR;
  }
  const lignes = [...avant, ...apresR.lignes];
  const totalInterets = arrondi(interetsAvant + apresR.totalInterets);
  const economie = arrondi(base.totalInterets - totalInterets + assurance * (base.duree - lignes.length));
  const points = [{ annee: 0, nominal: capital, reel: null, base: capital }];
  for (let a = 1; a * 12 < base.duree + 12; a++) points.push({ annee: a, nominal: restantFin(lignes, a), reel: null, base: restantFin(base.lignes, a) });
  return { base, lignes, duree: lignes.length, moisGagnes: base.duree - lignes.length, nouvelleMensualite: apresR.mensualite || 0,
    totalInterets, economie, indemnites: fraisAnticipe, gainNet: arrondi(economie - fraisAnticipe), rembourse: arrondi(paye), points, final: points.at(-1) };
};

/* ---------------------------------------------------------------- Crédits suivis (7.14) */
const moisEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
const moisPlus = (ym, n) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
S.moisPlus = moisPlus;
/** Échéancier d'un crédit réel d'après son contrat (capital, taux, durée, première échéance) et les remboursements
 *  anticipés effectués (saisis : mois, montant, durée ou mensualité réduite). Les échéances passées sont calculées,
 *  pas lues dans un relevé : le capital restant est une estimation à comparer au tableau d'amortissement de la banque. */
S.creditSuivi = function (cr, moisCourant) {
  const { capital, taux, dureeMois, assurance = 0, debut } = cr;
  if (!(capital > 0) || !(dureeMois > 0) || !/^\d{4}-\d{2}$/.test(debut || "")) return { erreur: "Contrat incomplet : capital, durée et première échéance sont nécessaires." };
  const t = taux / 100 / 12;
  const remb = (cr.remboursements || []).filter((r) => r.montant > 0 && /^\d{4}-\d{2}$/.test(r.mois || "")).sort((a, b) => a.mois.localeCompare(b.mois));
  let reste = capital, m = S.mensualite(capital, taux, dureeMois);
  const lignes = [];
  for (let i = 0; reste > 0.005 && i < 1200; i++) {
    const mois = moisPlus(debut, i);
    for (const r of remb) if (r.mois === mois) {
      reste = Math.max(0, reste - r.montant);
      if (r.mode === "mensualite" && reste > 0) m = S.mensualite(reste, taux, Math.max(1, dureeMois - i));
    }
    if (reste <= 0.005) break;
    const interets = reste * t;
    let amorti = Math.min(m - interets, reste);
    if (amorti <= 0) return { erreur: "La mensualité ne couvre pas les intérêts." };
    reste -= amorti;
    lignes.push({ mois, mensualite: arrondi(amorti + interets), interets: arrondi(interets), capital: arrondi(amorti), restant: arrondi(Math.max(0, reste)) });
  }
  const ecoules = Math.max(0, Math.min(lignes.length, moisEntre(debut, moisCourant) + 1));
  const passees = lignes.slice(0, ecoules), futures = lignes.slice(ecoules);
  const somme = (ls, k) => arrondi(ls.reduce((s, l) => s + l[k], 0));
  return { lignes, mensualite: arrondi((futures[0] || lignes.at(-1) || { mensualite: 0 }).mensualite), assurance,
    restant: ecoules ? passees.at(-1).restant : capital, fin: lignes.length ? lignes.at(-1).mois : debut, echeancesRestantes: futures.length, echeancesPayees: ecoules,
    interetsPayes: somme(passees, "interets"), interetsRestants: somme(futures, "interets"), totalInterets: somme(lignes, "interets"),
    rembourseAnticipe: arrondi(remb.reduce((s, r) => s + r.montant, 0)), termine: !futures.length };
};

/* ---------------------------------------------------------------- Revenus et dépenses */
/** Variation des revenus et des dépenses mensuels, année par année : épargne mensuelle et cumul (sans rendement). */
S.budget = function ({ revenus = 0, depenses = 0, varRevenus = 0, varDepenses = 0, inflation = 0, annees = 10 }) {
  const points = [{ annee: 0, revenus, depenses, epargne: arrondi(revenus - depenses), nominal: 0, reel: 0 }];
  let r = revenus, d = depenses, cumul = 0;
  for (let a = 1; a <= annees; a++) {
    cumul += 12 * (r - d);
    points.push({ annee: a, revenus: arrondi(r), depenses: arrondi(d), epargne: arrondi(r - d), nominal: arrondi(cumul), reel: arrondi(reel(cumul, inflation, a)) });
    r *= 1 + varRevenus / 100; d *= 1 + varDepenses / 100;
  }
  const negatif = points.find((p) => p.epargne < 0);
  return { points, final: points.at(-1), premierDeficit: negatif ? negatif.annee : null };
};

/* ---------------------------------------------------------------- Effort d'épargne */
/** Versement mensuel nécessaire pour atteindre une cible : déjà épargné × (1 + r)^n + v × ((1 + r)^n − 1) / r = cible.
 *  Une cible « en euros d'aujourd'hui » est d'abord revalorisée de l'inflation. */
S.effort = function ({ cible = 0, deja = 0, mois = 60, rendement = 0, frais = 0, inflation = 0, cibleReelle = false }) {
  if (!(mois > 0)) return { erreur: "La durée doit être positive." };
  const r = mensuelActuariel(netDeFrais(rendement, frais)), f = Math.pow(1 + r, mois);
  const cibleNominale = cibleReelle ? cible * Math.pow(1 + inflation / 100, mois / 12) : cible;
  const manque = cibleNominale - deja * f;
  const v = manque <= 0 ? 0 : r === 0 ? manque / mois : manque * r / (f - 1);
  const pl = S.placement({ capital: deja, versement: v, rendement, frais, inflation, annees: Math.ceil(mois / 12) });
  return { versement: arrondi(v), cibleNominale: arrondi(cibleNominale), dejaSuffisant: manque <= 0, totalVerse: arrondi(v * mois), points: pl.points, final: pl.final };
};

/* ---------------------------------------------------------------- Indépendance financière (7.16) */
/** Capital cible = (dépenses annuelles − revenus passifs) ÷ taux de retrait, en euros d'aujourd'hui.
 *  Projection en euros constants : rendement réel net de frais, versements supposés indexés sur l'inflation. */
S.independance = function ({ capital = 0, versement = 0, depenses = 0, passifs = 0, retrait = 4, rendement = 0, frais = 0, inflation = 0, revenus = 0, horizon = 60 }) {
  if (!(retrait > 0)) return { erreur: "Le taux de retrait doit être positif." };
  const cible = Math.max(0, depenses - passifs) / (retrait / 100);
  const reelNet = ((1 + netDeFrais(rendement, frais) / 100) / (1 + inflation / 100) - 1) * 100;
  const r = mensuelActuariel(reelNet);
  let solde = capital, atteinte = capital >= cible ? 0 : null;
  const points = [{ annee: 0, nominal: capital, reel: capital, cible }];
  for (let a = 1; a <= horizon; a++) {
    for (let m = 0; m < 12; m++) solde = solde * (1 + r) + versement;
    points.push({ annee: a, nominal: arrondi(solde * Math.pow(1 + inflation / 100, a)), reel: arrondi(solde), cible });
    if (atteinte == null && solde >= cible) atteinte = a;
    if (atteinte != null && a >= atteinte + 5 && a >= 10) break;
  }
  return { cible: arrondi(cible), progression: cible ? Math.min(1, capital / cible) : 1, annees: atteinte, rendementReel: arrondi(reelNet),
    tauxEpargne: revenus > 0 ? versement * 12 / revenus : null, points, final: points.at(-1) };
};

/* ---------------------------------------------------------------- Catalogue (formulaires génériques) */
// Champs : k, nom, unite, defaut. Les écarts favorable / défavorable s'appliquent au champ `varie` (en points).
const ECART = { k: "ecart", nom: "Écart des scénarios", unite: "points", defaut: 2 };
const INFL = { k: "inflation", nom: "Inflation", unite: "%/an", defaut: 2 };
S.TYPES = {
  investissement: { nom: "Investissement", varie: "rendement", calcul: S.placement, champs: [
    { k: "capital", nom: "Capital de départ", unite: "€", defaut: 1000 }, { k: "versement", nom: "Versement mensuel", unite: "€/mois", defaut: 200 },
    { k: "rendement", nom: "Rendement brut", unite: "%/an", defaut: 5 }, { k: "frais", nom: "Frais", unite: "%/an", defaut: 0.5 }, INFL,
    { k: "annees", nom: "Durée", unite: "ans", defaut: 15 }, ECART] },
  interets: { nom: "Intérêts composés", varie: "rendement", calcul: S.interets, champs: [
    { k: "capital", nom: "Capital", unite: "€", defaut: 10000 }, { k: "rendement", nom: "Taux", unite: "%/an", defaut: 4 },
    { k: "capitalisation", nom: "Capitalisation", unite: "choix", choix: [["annuelle", "Annuelle"], ["mensuelle", "Mensuelle"]], defaut: "annuelle" }, INFL,
    { k: "annees", nom: "Durée", unite: "ans", defaut: 20 }, ECART] },
  achat: { nom: "Achat", varie: "rendement", calcul: S.achat, champs: [
    { k: "prix", nom: "Prix de l'achat", unite: "€", defaut: 1500 }, { k: "rendement", nom: "Rendement si placé", unite: "%/an", defaut: 5 },
    { k: "frais", nom: "Frais du placement", unite: "%/an", defaut: 0.5 }, INFL, { k: "annees", nom: "Horizon", unite: "ans", defaut: 10 }, ECART] },
  credit: { nom: "Crédit", calcul: S.credit, champs: [
    { k: "capital", nom: "Capital emprunté", unite: "€", defaut: 200000 }, { k: "taux", nom: "Taux nominal", unite: "%/an", defaut: 3.5 },
    { k: "dureeMois", nom: "Durée", unite: "mois", defaut: 240 }, { k: "assurance", nom: "Assurance", unite: "€/mois", defaut: 0 }, INFL] },
  anticipe: { nom: "Remboursement anticipé", calcul: S.anticipe, champs: [
    { k: "capital", nom: "Capital emprunté", unite: "€", defaut: 200000 }, { k: "taux", nom: "Taux nominal", unite: "%/an", defaut: 3.5 },
    { k: "dureeMois", nom: "Durée initiale", unite: "mois", defaut: 240 }, { k: "assurance", nom: "Assurance", unite: "€/mois", defaut: 0 },
    { k: "apres", nom: "Après combien d'échéances", unite: "mois", defaut: 60 }, { k: "montant", nom: "Montant remboursé", unite: "€", defaut: 20000 },
    { k: "mode", nom: "Ensuite", unite: "choix", choix: [["duree", "Réduire la durée"], ["mensualite", "Réduire la mensualité"]], defaut: "duree" },
    { k: "indemnites", nom: "Indemnités (selon ton contrat)", unite: "%", defaut: 0 }] },
  budget: { nom: "Revenus et dépenses", varie: "varRevenus", calcul: S.budget, champs: [
    { k: "revenus", nom: "Revenus mensuels", unite: "€/mois", defaut: 2500 }, { k: "depenses", nom: "Dépenses mensuelles", unite: "€/mois", defaut: 2000 },
    { k: "varRevenus", nom: "Variation des revenus", unite: "%/an", defaut: 2 }, { k: "varDepenses", nom: "Variation des dépenses", unite: "%/an", defaut: 2 }, INFL,
    { k: "annees", nom: "Durée", unite: "ans", defaut: 10 }, { ...ECART, defaut: 1 }] },
  effort: { nom: "Effort d'épargne", varie: "rendement", calcul: S.effort, champs: [
    { k: "cible", nom: "Montant cible", unite: "€", defaut: 20000 }, { k: "cibleReelle", nom: "Cible exprimée", unite: "choix", choix: [["non", "En euros de l'échéance"], ["oui", "En euros d'aujourd'hui"]], defaut: "non" },
    { k: "deja", nom: "Déjà épargné", unite: "€", defaut: 2000 }, { k: "mois", nom: "Échéance", unite: "mois", defaut: 48 },
    { k: "rendement", nom: "Rendement", unite: "%/an", defaut: 3 }, { k: "frais", nom: "Frais", unite: "%/an", defaut: 0 }, INFL, { ...ECART, defaut: 1 }] },
  patrimoine: { nom: "Évolution du patrimoine", varie: "rendement", calcul: S.placement, champs: [
    { k: "capital", nom: "Patrimoine de départ", unite: "€", defaut: 10000 }, { k: "versement", nom: "Épargne mensuelle", unite: "€/mois", defaut: 400 },
    { k: "croissance", nom: "Hausse de l'épargne", unite: "%/an", defaut: 2 }, { k: "rendement", nom: "Rendement brut", unite: "%/an", defaut: 4 },
    { k: "frais", nom: "Frais", unite: "%/an", defaut: 0.5 }, INFL, { k: "annees", nom: "Durée", unite: "ans", defaut: 20 }, ECART] },
  independance: { nom: "Indépendance financière", varie: "rendement", calcul: S.independance, champs: [
    { k: "capital", nom: "Capital investi", unite: "€", defaut: 20000 }, { k: "versement", nom: "Versement mensuel", unite: "€/mois", defaut: 500 },
    { k: "depenses", nom: "Dépenses annuelles visées", unite: "€", defaut: 30000 }, { k: "passifs", nom: "Revenus passifs connus", unite: "€/an", defaut: 0 },
    { k: "retrait", nom: "Taux de retrait", unite: "%/an", defaut: 4 }, { k: "rendement", nom: "Rendement brut", unite: "%/an", defaut: 5 },
    { k: "frais", nom: "Frais", unite: "%/an", defaut: 0.5 }, INFL, { k: "revenus", nom: "Revenus annuels (pour le taux d'épargne)", unite: "€/an", defaut: 0 }, ECART] },
};
S.ORDRE = ["investissement", "interets", "achat", "credit", "anticipe", "budget", "effort", "patrimoine", "independance"];

/** Paramètres lus et vérifiés (nombres, choix). Renvoie { params } ou { erreur }. */
S.lire = function (type, brut) {
  const def = S.TYPES[type];
  if (!def) return { erreur: "Simulateur inconnu." };
  const params = {};
  for (const c of def.champs) {
    const v = brut && brut[c.k] != null && brut[c.k] !== "" ? brut[c.k] : c.defaut;
    if (c.unite === "choix") { params[c.k] = c.choix.some(([x]) => x === v) ? v : c.defaut; continue; }
    const n = nombre(v);
    if (!Number.isFinite(n)) return { erreur: c.nom + " : nombre attendu." };
    if (n < 0 && !/^var/.test(c.k)) return { erreur: c.nom + " : valeur négative." };
    if ((c.unite === "ans" && n > 80) || (c.unite === "mois" && n > 960)) return { erreur: c.nom + " : durée trop longue." };
    if ((c.unite === "ans" || c.unite === "mois") && !Number.isInteger(n)) return { erreur: c.nom + " : nombre entier attendu." };
    params[c.k] = n;
  }
  if ("cibleReelle" in params) params.cibleReelle = params.cibleReelle === "oui";
  return { params };
};
/** Calcule un simulateur : scénario central, et favorable / défavorable en décalant le champ `varie` de ± écart. */
S.calculer = function (type, brut) {
  const l = S.lire(type, brut);
  if (l.erreur) return l;
  const def = S.TYPES[type], p = l.params;
  const central = def.calcul(p);
  if (central.erreur) return { erreur: central.erreur, params: p };
  const res = { type, params: p, central };
  if (def.varie && p.ecart > 0) {
    // Pour un rendement, « favorable » = plus haut ; pour l'effort d'épargne, le versement nécessaire baisse quand le rendement monte.
    res.favorable = def.calcul({ ...p, [def.varie]: p[def.varie] + p.ecart });
    res.defavorable = def.calcul({ ...p, [def.varie]: p[def.varie] - p.ecart });
    res.ecart = { champ: (def.champs.find((c) => c.k === def.varie) || {}).nom, points: p.ecart };
  }
  return res;
};
/** Chiffres clés d'un résultat (pour la comparaison des scénarios enregistrés). Valeurs en euros, ou texte. */
S.cles = function (r) {
  if (!r || r.erreur) return [];
  const c = r.central, t = r.type;
  const e = (nom, v, unite = "€") => ({ nom, v, unite });
  switch (t) {
    case "investissement": case "patrimoine": return [e("Valeur finale", c.final.nominal), e("En euros d'aujourd'hui", c.final.reel), e("Total versé", c.final.verse), e("Intérêts", c.final.interets), e("Frais payés", c.final.frais)];
    case "interets": return [e("Valeur finale", c.final.nominal), e("En euros d'aujourd'hui", c.final.reel), e("Intérêts simples seuls", c.final.simple), e("Intérêts sur intérêts", c.final.interetsSurInterets)];
    case "achat": return [e("Prix", r.params.prix), e("Valeur si placé", c.final.nominal), e("Coût d'opportunité", c.opportunite), e("En euros d'aujourd'hui", c.opportuniteReelle)];
    case "credit": return [e("Mensualité (hors assurance)", c.mensualite), e("Total des intérêts", c.totalInterets), e("Coût total du crédit", c.cout), e("Durée", c.duree, "mois")];
    case "anticipe": return [e("Intérêts économisés", c.economie), e("Indemnités", c.indemnites), e("Gain net", c.gainNet), e("Mois gagnés", c.moisGagnes, "mois"), e("Nouvelle mensualité", c.nouvelleMensualite || c.base.mensualite)];
    case "budget": return [e("Épargne mensuelle à la fin", c.final.epargne), e("Épargne cumulée", c.final.nominal), e("En euros d'aujourd'hui", c.final.reel)];
    case "effort": return [e("Versement mensuel nécessaire", c.versement), e("Cible à l'échéance", c.cibleNominale), e("Total à verser", c.totalVerse)];
    case "independance": return [e("Capital cible", c.cible), e("Progression", Math.round(c.progression * 100), "%"), e("Atteinte", c.annees, "ans"), e("Rendement réel net", c.rendementReel, "%/an")];
    default: return [];
  }
};

if (typeof module !== "undefined" && module.exports) module.exports = S;
else racine.PloutosSimulateur = S;
})(typeof globalThis !== "undefined" ? globalThis : this);
