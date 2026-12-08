/* ARÈS : moteur d'analyse des séances Hevy, sans IA. Tous les calculs musculaires se font ici, à partir du journal
   publié par le tableau de bord (séances, exercices, séries) et des réglages gardés sur l'appareil.

   Conventions (documentées dans la console, section « Méthode ») :
   - Série de travail = type travail (t), échec (x) ou drop set (d). Les échauffements (e) ne comptent jamais.
     Un drop set enregistré dans Hevy compte comme une série.
   - Attribution : muscle principal = 1 série, chaque muscle secondaire = poids configurable (0,5 par défaut).
     Les séries pondérées sont une estimation : elles sont toujours affichées à part des séries directes.
   - Volume de charge (kg × reps) : seulement pour les exercices où la charge est la charge soulevée
     (poids et répétitions, poids du corps lesté). Poids du corps, assisté, durée, distance : pas de tonnage.
     Le tonnage d'une séance n'est jamais la somme des volumes attribués à plusieurs muscles.
   - Classement Bronze à Master : séries pondérées de la période ÷ objectif de la période (objectif hebdomadaire
     applicable à chaque semaine, au prorata des jours exacts). Sans objectif : pas de classement.
   - Intensité : RPE moyen quand Hevy en a ; % du meilleur 1RM estimé (Epley) de l'exercice connu à cette date. */
(function (racine) {
"use strict";
const A = {};

A.GROUPES = [
  ["chest", "Pectoraux"], ["shoulders", "Épaules"], ["triceps", "Triceps"], ["biceps", "Biceps"], ["forearms", "Avant-bras"],
  ["lats", "Dorsaux"], ["upper_back", "Haut du dos"], ["traps", "Trapèzes"], ["lower_back", "Lombaires"], ["neck", "Cou"],
  ["abdominals", "Abdominaux"], ["quadriceps", "Quadriceps"], ["hamstrings", "Ischio-jambiers"], ["glutes", "Fessiers"],
  ["calves", "Mollets"], ["adductors", "Adducteurs"], ["abductors", "Abducteurs"],
  ["full_body", "Corps entier"], ["cardio", "Cardio"], ["other", "Autres"],
];
A.NOMS = Object.fromEntries(A.GROUPES);
/** Groupes qui peuvent recevoir un objectif et un classement (pas « corps entier », cardio ni « autres »). */
A.CLASSABLES = A.GROUPES.map(([g]) => g).filter((g) => !["full_body", "cardio", "other"].includes(g));
A.NIVEAUX = [
  ["inactive", "Inactive", "#383C44"], ["bronze", "Bronze", "#B87948"], ["silver", "Silver", "#A7B3C4"],
  ["gold", "Gold", "#DDB32C"], ["diamond", "Diamond", "#38C8EF"], ["master", "Master", "#A855F7"],
];
/** Proposition de départ (séries de travail par semaine), à modifier : ce ne sont pas des recommandations médicales. */
A.OBJECTIFS_PROPOSES = { chest: 10, shoulders: 10, triceps: 8, biceps: 8, forearms: 4, lats: 10, upper_back: 8, traps: 6, lower_back: 4,
  abdominals: 6, quadriceps: 10, hamstrings: 8, glutes: 8, calves: 6, adductors: 4, abductors: 4 };
A.configParDefaut = () => ({ poidsSecondaire: 0.5, seuils: [25, 50, 75, 100], depassement: 150,
  objectifs: [{ depuis: null, muscles: { ...A.OBJECTIFS_PROPOSES }, propose: true }] });
A.config = (brute) => {
  const d = A.configParDefaut(), c = { ...d, ...(brute || {}) };
  if (!Array.isArray(c.objectifs) || !c.objectifs.length) c.objectifs = d.objectifs;
  if (!Array.isArray(c.seuils) || c.seuils.length !== 4) c.seuils = d.seuils;
  return c;
};

const TRAVAIL = new Set(["t", "x", "d"]);
const AVEC_TONNAGE = new Set(["weight_reps", "weighted_bodyweight", "weight_duration", null, undefined]);
const jour = (iso) => Date.parse(iso + "T12:00:00Z");
const plusJours = (iso, n) => new Date(jour(iso) + n * 864e5).toISOString().slice(0, 10);
const lundi = (iso) => plusJours(iso, -((new Date(jour(iso)).getUTCDay() + 6) % 7));
A.lundi = lundi; A.plusJours = plusJours;
const arrondi = (x, n = 1) => Math.round(x * 10 ** n) / 10 ** n;

/** Muscles de chaque exercice : correction manuelle, sinon Hevy, sinon non classifié. */
A.attribution = function (journal, corrections = {}) {
  const out = {}, modeles = (journal && journal.modeles) || {};
  for (const s of (journal && journal.seances) || []) for (const e of s.exercices) {
    if (out[e.m]) continue;
    const c = corrections[e.m], h = modeles[e.m];
    if (c && c.p) out[e.m] = { p: c.p, s: c.s || [], source: "corrige", titre: e.n, type: h ? h.type : null };
    else if (h && h.p && h.p !== "other") out[e.m] = { p: h.p, s: h.s || [], source: "hevy", titre: e.n, type: h.type };
    else if (h) out[e.m] = { p: h.p || null, s: h.s || [], source: "incertain", titre: e.n, type: h.type };
    else out[e.m] = { p: null, s: [], source: "inconnu", titre: e.n, type: null };
  }
  return out;
};

const epley = (kg, reps) => kg * (1 + reps / 30);

/** Meilleur 1RM estimé connu de chaque exercice, séance après séance (pour l'intensité relative à la date). */
function meilleursAvant(journal) {
  const best = {}, parSeance = new Map();
  const seances = [...journal.seances].sort((a, b) => a.date.localeCompare(b.date));
  for (const s of seances) {
    parSeance.set(s, { ...best });
    for (const e of s.exercices) for (const x of e.s) if (TRAVAIL.has(x[0]) && x[1] > 0 && x[2] > 0) best[e.m] = Math.max(best[e.m] || 0, epley(x[1], x[2]));
  }
  return { parSeance, final: best };
}

/** Statistiques par groupe musculaire sur une période [du, au]. */
A.stats = function (journal, attr, cfg, du, au) {
  const out = {}, poids = cfg.poidsSecondaire;
  const g = (k) => out[k] ||= { series: 0, directes: 0, secondaires: 0, reps: 0, volume: 0, seances: new Set(), derniere: null,
    exercices: {}, rpe: [], pct: [], idsSeances: new Set() };
  let nonClassees = 0, incertaines = 0;
  const { parSeance } = meilleursAvant(journal);
  for (const s of journal.seances) {
    if (s.date < du || s.date > au) continue;
    const best = parSeance.get(s) || {};
    for (const e of s.exercices) {
      const travail = e.s.filter((x) => TRAVAIL.has(x[0]));
      if (!travail.length) continue;
      const a = attr[e.m];
      if (!a || !a.p) { nonClassees += travail.length; continue; }
      if (a.source === "incertain") incertaines += travail.length;
      const tonnage = AVEC_TONNAGE.has(a.type);
      const vol = tonnage ? travail.reduce((t, x) => t + (x[1] > 0 && x[2] > 0 ? x[1] * x[2] : 0), 0) : 0;
      const reps = travail.reduce((t, x) => t + (x[2] || 0), 0);
      const p = g(a.p);
      p.series += travail.length; p.directes += travail.length; p.reps += reps; p.volume += vol;
      p.exercices[e.n] = (p.exercices[e.n] || 0) + travail.length;
      for (const x of travail) {
        if (x[3] != null) p.rpe.push(x[3]);
        if (tonnage && best[e.m] && x[1] > 0) p.pct.push(x[1] / best[e.m]);
      }
      for (const m of [a.p, ...a.s]) { const q = g(m); q.seances.add(s.date); q.idsSeances.add(s.id); if (!q.derniere || s.date > q.derniere) q.derniere = s.date; }
      for (const m of a.s) { if (m === a.p) continue; const q = g(m); q.series += travail.length * poids; q.secondaires += travail.length * poids; q.exercices[e.n] = (q.exercices[e.n] || 0) + travail.length * poids; }
    }
  }
  for (const k of Object.keys(out)) {
    const x = out[k];
    out[k] = { series: arrondi(x.series), directes: x.directes, secondaires: arrondi(x.secondaires), reps: x.reps, volume: Math.round(x.volume),
      seances: x.seances.size, derniere: x.derniere, idsSeances: [...x.idsSeances],
      exercices: Object.entries(x.exercices).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, arrondi(v)]),
      rpe: x.rpe.length ? { moyenne: arrondi(x.rpe.reduce((t, v) => t + v, 0) / x.rpe.length), n: x.rpe.length } : null,
      pct1rm: x.pct.length ? { moyenne: Math.round(x.pct.reduce((t, v) => t + v, 0) / x.pct.length * 100), n: x.pct.length } : null };
  }
  return { muscles: out, nonClassees, incertaines };
};

/** Objectif hebdomadaire d'un muscle applicable à une date (historique des objectifs, jamais rétroactif). */
A.objectifAu = function (cfg, muscle, iso) {
  let o = null;
  for (const x of [...cfg.objectifs].sort((a, b) => (a.depuis || "").localeCompare(b.depuis || ""))) if (!x.depuis || x.depuis <= iso) o = x.muscles[muscle] ?? null;
  return o == null || o <= 0 ? null : o;
};
/** Objectif d'une période : somme, semaine par semaine, de l'objectif applicable × jours couverts ÷ 7. */
A.objectifPeriode = function (cfg, muscle, du, au) {
  let total = 0, connu = false;
  for (let l = lundi(du); l <= au; l = plusJours(l, 7)) {
    const d1 = l < du ? du : l, fin = plusJours(l, 6), d2 = fin > au ? au : fin;
    const n = Math.round((jour(d2) - jour(d1)) / 864e5) + 1, o = A.objectifAu(cfg, muscle, l);
    if (o == null) continue;
    connu = true; total += o * n / 7;
  }
  return connu ? arrondi(total) : null;
};
/** Niveau atteint : null sans objectif (pas de classement artificiel). */
A.niveau = function (series, objectif, cfg) {
  if (objectif == null) return null;
  if (!series) return "inactive";
  const pct = series / objectif * 100, [b, s, g, d] = cfg.seuils;
  return pct >= d ? "master" : pct >= g ? "diamond" : pct >= s ? "gold" : pct >= b ? "silver" : "bronze";
};
/** Classement d'une période pour tous les groupes classables. */
A.classement = function (journal, attr, cfg, du, au) {
  const st = A.stats(journal, attr, cfg, du, au);
  const lignes = A.CLASSABLES.map((m) => {
    const x = st.muscles[m] || null, objectif = A.objectifPeriode(cfg, m, du, au), series = x ? x.series : 0;
    const pct = objectif ? Math.round(series / objectif * 100) : null;
    return { muscle: m, nom: A.NOMS[m], series, objectif, pct, niveau: A.niveau(series, objectif, cfg), depasse: pct != null && pct >= cfg.depassement, stats: x };
  });
  return { lignes, nonClassees: st.nonClassees, incertaines: st.incertaines, autres: Object.fromEntries(Object.entries(st.muscles).filter(([k]) => !A.CLASSABLES.includes(k))) };
};
/** Historique semaine par semaine (heatmap) : séries pondérées, volume, séances et niveau par muscle. */
A.historique = function (journal, attr, cfg, semaines, auj) {
  const out = [], fin = lundi(auj), depuis = journal.depuis;
  for (let k = semaines - 1; k >= 0; k--) {
    const l = plusJours(fin, -7 * k), d2 = plusJours(l, 6) > auj ? auj : plusJours(l, 6);
    const lue = !depuis || journal.complet || l >= depuis;
    const st = lue ? A.stats(journal, attr, cfg, l, d2).muscles : null;
    out.push({ lundi: l, lue, partielle: d2 < plusJours(l, 6), muscles: Object.fromEntries(A.CLASSABLES.map((m) => {
      const x = st && st[m], objectif = A.objectifPeriode(cfg, m, l, d2);
      return [m, st ? { series: x ? x.series : 0, volume: x ? x.volume : 0, seances: x ? x.seances : 0, niveau: A.niveau(x ? x.series : 0, objectif, cfg) } : null];
    })) });
  }
  return out;
};
/** Dernière séance : muscles sollicités, exercices, séries et charges. */
A.derniereSeance = function (journal, attr) {
  const s = [...journal.seances].sort((a, b) => (b.debut || b.date).localeCompare(a.debut || a.date))[0];
  if (!s) return null;
  const muscles = new Set();
  const exercices = s.exercices.map((e) => {
    const a = attr[e.m], travail = e.s.filter((x) => TRAVAIL.has(x[0]));
    if (a && a.p && travail.length) [a.p, ...a.s].forEach((m) => muscles.add(m));
    return { nom: e.n, series: travail.length, echauffements: e.s.length - travail.length,
      charges: travail.map((x) => x[1] != null && x[2] != null ? x[1] + " × " + x[2] : x[2] != null ? x[2] + " reps" : x[4] != null ? x[4] + " s" : "—"), muscle: a && a.p };
  });
  return { seance: s, exercices, muscles: [...muscles] };
};
/** Tonnage d'une séance : somme directe des séries (jamais la somme des volumes attribués aux muscles). */
A.tonnage = (s, attr) => Math.round(s.exercices.reduce((t, e) => {
  const a = attr[e.m]; if (a && !AVEC_TONNAGE.has(a.type)) return t;
  return t + e.s.filter((x) => TRAVAIL.has(x[0]) && x[1] > 0 && x[2] > 0).reduce((u, x) => u + x[1] * x[2], 0);
}, 0));

/* ---------- Imports tabulaires (MyFitnessPal, Garmin) : lecture, détection des colonnes, agrégation par jour ----------
   Aucun format n'est supposé figé : les colonnes sont devinées par leur nom, puis confirmées ou corrigées à la main. */
const sansAcc = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cle = (t) => sansAcc(t).replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
A.lireCSV = function (texte) {
  texte = String(texte).replace(/^﻿/, "");
  const premiere = texte.split(/\r?\n/)[0] || "";
  const sep = [";", "\t", ","].map((c) => [c, premiere.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const lignes = []; let ligne = [], champ = "", guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) { if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false; } else champ += c; continue; }
    if (c === '"') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && texte[i + 1] === "\n") i++; ligne.push(champ); champ = ""; if (ligne.some((x) => x !== "")) lignes.push(ligne); ligne = []; }
    else champ += c;
  }
  ligne.push(champ); if (ligne.some((x) => x !== "")) lignes.push(ligne);
  return { entetes: (lignes.shift() || []).map((x) => x.trim()), lignes };
};
/** CSV ou JSON (tableau d'objets, éventuellement dans une propriété). Les objets imbriqués sont aplatis (a.b). */
A.lireTabulaire = function (texte) {
  const t = String(texte).replace(/^﻿/, "").trim();
  if (t[0] !== "[" && t[0] !== "{") return A.lireCSV(t);
  let v = JSON.parse(t);
  if (!Array.isArray(v)) v = Object.values(v).find(Array.isArray) || [v];
  const plat = (o, pre = "", out = {}) => { for (const [k, x] of Object.entries(o || {})) { if (x && typeof x === "object" && !Array.isArray(x)) plat(x, pre + k + ".", out); else if (!Array.isArray(x)) out[pre + k] = x; } return out; };
  const objets = v.filter((x) => x && typeof x === "object").map((x) => plat(x));
  const entetes = [...new Set(objets.flatMap(Object.keys))];
  return { entetes, lignes: objets.map((o) => entetes.map((k) => o[k] == null ? "" : String(o[k]))) };
};
A.nombre = function (v) {
  if (v == null) return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  let t = String(v).replace(/[\s  ]/g, "");
  if (!t || t === "-" || t === "--") return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  t = t.replace(",", ".").replace(/[^0-9.\-]/g, "");
  const n = parseFloat(t); return isFinite(n) ? n : null;
};
/** Date du jour : AAAA-MM-JJ, JJ/MM/AAAA (format français), horodatage en ms ou ISO complet. */
A.dateIso = function (v) {
  if (v == null || v === "") return null;
  const t = String(v).trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/); if (m) return m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  if (/^\d{12,13}$/.test(t)) return new Date(+t).toISOString().slice(0, 10);
  return null;
};
/** Durée en minutes : « 7:30 », « 7h 30min », secondes (> 1 440), heures (≤ 24) ou minutes. */
A.duree = function (v, unite = "auto") {
  if (v == null || v === "") return null;
  const t = String(v).trim();
  let m = t.match(/^(\d+):(\d{2})(?::\d{2})?$/); if (m) return +m[1] * 60 + +m[2];
  m = t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/i); if (m && (m[1] || m[2])) return (+m[1] || 0) * 60 + (+m[2] || 0);
  const n = A.nombre(t); if (n == null) return null;
  const u = unite !== "auto" ? unite : n > 1440 ? "s" : n <= 24 ? "h" : "min";
  return Math.round(u === "s" ? n / 60 : u === "h" ? n * 60 : n);
};
A.CHAMPS_NUTRITION = [
  ["date", "Date", ["date", "jour", "day", "calendardate"]],
  ["cal", "Calories (kcal)", ["calories", "kcal", "energie", "energy", "calories kcal"]],
  ["prot", "Protéines (g)", ["protein", "proteins", "proteines", "proteine"]],
  ["gluc", "Glucides (g)", ["carbohydrates", "carbs", "glucides", "carbohydrate"]],
  ["lip", "Lipides (g)", ["fat", "total fat", "lipides", "graisses", "matieres grasses"]],
  ["eau", "Eau (ml)", ["water", "eau", "hydratation", "hydration"]],
];
A.CHAMPS_RECUP = [
  ["date", "Date", ["calendardate", "date", "jour", "day"]],
  ["sommeil", "Sommeil (durée)", ["sleep duration", "total sleep", "duree du sommeil", "sommeil", "sleeptimeseconds", "duration", "sleep time"]],
  ["fcRepos", "FC au repos (bpm)", ["restingheartrate", "resting heart rate", "fc au repos", "frequence cardiaque au repos", "resting hr"]],
  ["vfc", "VFC (ms)", ["hrv", "lastnightavg", "vfc", "hrv status", "overnight hrv", "weeklyavg"]],
  ["pas", "Pas", ["totalsteps", "steps", "pas", "nombre de pas", "actual"]],
];
A.detecter = function (entetes, champs) {
  const k = entetes.map(cle), out = {};
  for (const [c, , alias] of champs) {
    let i = k.findIndex((x) => alias.includes(x));
    if (i < 0) i = k.findIndex((x) => alias.some((a) => x === a.replace(/ /g, "") || x.split(" ").pop() === a));
    if (i < 0 && c !== "lip") i = k.findIndex((x) => alias.some((a) => a.length > 3 && x.startsWith(a)));
    if (i >= 0 && !Object.values(out).includes(i)) out[c] = i;
  }
  return out;
};
/** Garmin découpe parfois le sommeil en phases (deep/light/rem en secondes) : somme = calcul ARÈS, signalé comme tel. */
A.phasesSommeil = function (entetes) {
  const k = entetes.map((x) => sansAcc(x).replace(/[^a-z]/g, ""));
  const idx = ["deepsleepseconds", "lightsleepseconds", "remsleepseconds"].map((n) => k.findIndex((x) => x.endsWith(n)));
  return idx.every((i) => i >= 0) ? idx : null;
};
/** Agrège par jour. mode « somme » (repas MyFitnessPal) ou « dernier » (une valeur par jour). Une cellule vide n'est jamais un zéro. */
A.agreger = function (tab, mapping, champs, mode, options = {}) {
  const jours = {}; let ignorees = 0;
  for (const l of tab.lignes) {
    const d = A.dateIso(l[mapping.date]);
    if (!d) { ignorees++; continue; }
    const j = jours[d] ||= {};
    for (const [c] of champs) {
      if (c === "date") continue;
      let v;
      if (c === "sommeil" && mapping.sommeil == null && options.phases) { const p = options.phases.map((i) => A.nombre(l[i])); v = p.every((x) => x == null) ? null : Math.round(p.reduce((t, x) => t + (x || 0), 0) / 60); }
      else if (mapping[c] == null) continue;
      else v = c === "sommeil" ? A.duree(l[mapping[c]], options.uniteSommeil) : A.nombre(l[mapping[c]]);
      if (v == null) continue;
      j[c] = mode === "somme" && j[c] != null ? arrondi(j[c] + v) : v;
    }
    if (!Object.keys(j).length) delete jours[d];
  }
  const dates = Object.keys(jours).sort();
  return { jours, ignorees, du: dates[0] || null, au: dates[dates.length - 1] || null, n: dates.length };
};
/** Fusionne un import : les jours qu'il couvre remplacent les anciens (provenance gardée par jour). */
A.fusionnerImport = function (base, res, meta) {
  const b = { imports: [...(base && base.imports || [])], jours: { ...(base && base.jours || {}) }, objectifs: base && base.objectifs || [] };
  for (const [d, v] of Object.entries(res.jours)) b.jours[d] = { ...v, src: meta.id };
  b.imports.push({ ...meta, du: res.du, au: res.au, jours: res.n });
  return b;
};
A.retirerImport = function (base, id) {
  const jours = Object.fromEntries(Object.entries(base.jours).filter(([, v]) => v.src !== id));
  return { ...base, imports: base.imports.filter((x) => x.id !== id), jours };
};
/** Moyennes sur les seuls jours renseignés, avec le nombre de jours (jamais de jour vide compté à zéro). */
A.moyennes = function (jours, champs, du, au) {
  const out = {}, liste = Object.entries(jours || {}).filter(([d]) => d >= du && d <= au);
  for (const c of champs) { const v = liste.map(([, x]) => x[c]).filter((x) => x != null); out[c] = v.length ? { moyenne: arrondi(v.reduce((t, x) => t + x, 0) / v.length), n: v.length, min: Math.min(...v), max: Math.max(...v) } : null; }
  out.joursRenseignes = liste.length;
  out.joursPeriode = Math.round((jour(au) - jour(du)) / 864e5) + 1;
  return out;
};
/** Découpe en semaines (lundi) ou mois, les plus récents en dernier. */
A.parPeriode = function (jours, champs, type, nombre, auj) {
  const out = [];
  for (let i = nombre - 1; i >= 0; i--) {
    let du, au;
    if (type === "semaine") { du = plusJours(lundi(auj), -7 * i); au = plusJours(du, 6); }
    else { const [a, m] = auj.split("-").map(Number), x = new Date(Date.UTC(a, m - 1 - i, 1)); du = x.toISOString().slice(0, 10); au = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).toISOString().slice(0, 10); }
    out.push({ du, au: au > auj ? auj : au, partielle: au > auj, ...A.moyennes(jours, champs, du, au > auj ? auj : au) });
  }
  return out;
};
/** Objectif applicable à une date (historique « à partir du », jamais rétroactif). */
A.objectifDate = (historique, iso) => { let o = null; for (const x of historique || []) if (!x.depuis || x.depuis <= iso) o = x; return o; };
/** Moyenne mobile des mesures (ex. poids) sur n jours glissants, calculée seulement sur les mesures présentes. */
A.moyenneMobile = function (mesures, n = 7) {
  const tri = [...mesures].sort((a, b) => a.date.localeCompare(b.date));
  return tri.map((m) => { const f = tri.filter((x) => x.date <= m.date && x.date > plusJours(m.date, -n)); return { date: m.date, valeur: m.valeur, moyenne: arrondi(f.reduce((t, x) => t + x.valeur, 0) / f.length, 2), n: f.length }; });
};
/** Écart-type (régularité) : calcul ARÈS. */
A.ecartType = (v) => { if (v.length < 2) return null; const m = v.reduce((t, x) => t + x, 0) / v.length; return arrondi(Math.sqrt(v.reduce((t, x) => t + (x - m) ** 2, 0) / (v.length - 1))); };

/* ---------- Rapports, analyses croisées, planning ---------- */
/** Coefficient de Pearson sur des paires [x, y] ; null sous 3 paires ou sans variation. */
A.pearson = function (paires) {
  const p = paires.filter(([x, y]) => x != null && y != null && isFinite(x) && isFinite(y)), n = p.length;
  if (n < 3) return { r: null, n };
  const mx = p.reduce((t, [x]) => t + x, 0) / n, my = p.reduce((t, [, y]) => t + y, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of p) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return { r: sxx && syy ? arrondi(sxy / Math.sqrt(sxx * syy), 2) : null, n };
};
/** Lecture prudente d'un coefficient : jamais de causalité, et rien sous 8 paires. */
A.lectureCorrelation = function ({ r, n }) {
  if (r == null || n < 8) return "trop peu de données pour conclure";
  const a = Math.abs(r), sens = r > 0 ? "vont plutôt dans le même sens" : "vont plutôt en sens inverse";
  return a < 0.2 ? "pas de lien visible" : (a < 0.4 ? "lien faible : " : a < 0.7 ? "lien modéré : " : "lien fort : ") + "les deux " + sens;
};
/** Records par séance : exercices dont le meilleur 1RM estimé (Epley, séries de travail chargées) dépasse tous les précédents.
    La première fois qu'un exercice apparaît n'est pas un record. */
A.recordsParSeance = function (journal, attr) {
  const best = {}, out = {};
  for (const s of [...journal.seances].sort((a, b) => (a.debut || a.date).localeCompare(b.debut || b.date))) {
    let n = 0; const ex = [];
    for (const e of s.exercices) {
      const a = attr && attr[e.m]; if (a && !AVEC_TONNAGE.has(a.type)) continue;
      const m = Math.max(0, ...e.s.filter((x) => TRAVAIL.has(x[0]) && x[1] > 0 && x[2] > 0).map((x) => epley(x[1], x[2])));
      if (!m) continue;
      const cle = e.m + "|" + e.n;
      if (best[cle] != null && m > best[cle] + 1e-9) { n++; ex.push({ nom: e.n, avant: arrondi(best[cle]), apres: arrondi(m) }); }
      if (best[cle] == null || m > best[cle]) best[cle] = m;
    }
    out[s.id] = { date: s.date, n, exercices: ex };
  }
  return out;
};
/** Séances prévues d'un jour : jours de la semaine (version applicable) + séances ponctuelles − annulations. */
A.prevuLe = function (plan, iso) {
  if (!plan) return false;
  if ((plan.annules || []).includes(iso)) return false;
  if ((plan.ponctuels || []).some((x) => x.date === iso)) return true;
  const v = A.objectifDate(plan.versions, iso), j = (new Date(jour(iso)).getUTCDay() + 6) % 7 + 1;
  return !!(v && v.jours && v.jours.includes(j));
};
/** Associe prévu et réalisé, semaine par semaine : réalisé le jour même, déplacé (fait un autre jour non prévu de la même semaine),
    non réalisé (jour passé), à venir. Les séances non prévues restent « en plus ». Une séance n'est comptée qu'une fois. */
A.associer = function (plan, seancesParJour, du, au, auj) {
  const jours = []; for (let x = du; x <= au; x = plusJours(x, 1)) jours.push(x);
  const out = [], semaines = {};
  for (const x of jours) (semaines[lundi(x)] ||= []).push(x);
  for (const l of Object.keys(semaines).sort()) {
    const js = semaines[l], prevus = js.filter((x) => A.prevuLe(plan, x));
    const libres = []; for (const x of js) { const n = seancesParJour[x] || 0, utilisees = prevus.includes(x) && n ? 1 : 0; for (let k = utilisees; k < n; k++) libres.push(x); }
    for (const x of prevus) {
      if (seancesParJour[x]) out.push({ date: x, statut: "realise" });
      else if (x > auj || (x === auj)) out.push({ date: x, statut: "a_venir" });
      else { const i = libres.findIndex((y) => !prevus.includes(y) || y !== x); if (i >= 0) { out.push({ date: x, statut: "deplace", fait: libres[i] }); libres.splice(i, 1); } else out.push({ date: x, statut: "manque" }); }
    }
    for (const x of libres) out.push({ date: x, statut: "en_plus" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
};

if (typeof module !== "undefined" && module.exports) module.exports = A;
else racine.AresMoteur = A;
})(typeof globalThis !== "undefined" ? globalThis : this);
