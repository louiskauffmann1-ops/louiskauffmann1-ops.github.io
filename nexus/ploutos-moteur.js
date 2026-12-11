/* PLOUTOS : moteur sans affichage. Lecture des relevés (LCL, Revolut, format libre), normalisation,
   doublons, virements internes, règles de classement, actions et calculs. Aucune donnée personnelle ici :
   ce fichier est public. Les données de Louis vivent dans le coffre chiffré.
   Fonctionne dans le navigateur (window.PloutosMoteur) et sous Node pour les tests (module.exports). */
(function (racine) {
"use strict";

const M = {};
const VERSION = 2;  // 2 : provenance multiple, mois de rattachement, réglages (migration sans perte depuis 1)
M.VERSION = VERSION;

/* ---------------------------------------------------------------- Outils */
const sansAccents = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Texte comparable : minuscules, sans accents, ponctuation remplacée par des espaces. */
function normaliser(s) {
  return sansAccents(s).toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}
M.normaliser = normaliser;

function decoderHtml(s) {
  return String(s ?? "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** "1 010,70", "-174.18", "1,010.70", "12" → centimes entiers (ou null). */
function centimes(v) {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v ?? "").replace(/[\s  €]/g, "").replace(/^\+/, "");
  if (!s || !/\d/.test(s)) return null;
  const negatif = /^-|^\(.*\)$|-$/.test(s);
  s = s.replace(/[()-]/g, "");
  const virgule = s.lastIndexOf(","), point = s.lastIndexOf(".");
  if (virgule > -1 && point > -1) s = virgule > point ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (virgule > -1) s = s.replace(",", ".");
  if (!/^\d*\.?\d*$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  return Number.isFinite(n) ? (negatif ? -n : n) : null;
}
M.centimes = centimes;

/** "01/02/2026", "01/02/26", "2026-02-01", "2026-02-01 12:00:00" → "2026-02-01". */
function dateIso(v) {
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const a = m[3].length === 2 ? "20" + m[3] : m[3];
    return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}
M.dateIso = dateIso;

const jours = (iso) => Date.parse(iso + "T00:00:00Z") / 864e5;
M.ecartJours = (a, b) => Math.abs(jours(a) - jours(b));

/** Empreinte stable (FNV-1a sur 2 × 32 bits), pour des identifiants identiques sur tous les appareils. */
function empreinte(texte) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
M.empreinte = empreinte;

/* ---------------------------------------------------------------- Lecture des fichiers */
/** Octets → texte : UTF-8 si possible, sinon Windows-1252 (exports bancaires plus anciens). */
function decoderOctets(octets) {
  let t;
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(octets); }
  catch { t = new TextDecoder("windows-1252").decode(octets); }
  return t.replace(/^﻿/, "");
}
M.decoderOctets = decoderOctets;

function detecterSeparateur(texte) {
  const lignes = texte.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let meilleur = ";", score = -1;
  for (const sep of [";", ",", "\t", "|"]) {
    const n = lignes.map((l) => lireLigneCsv(l, sep).length);
    // Plus de colonnes = séparateur plus probable : un relevé LCL où chaque montant a une virgule décimale
    // se découpe aussi en 2 colonnes régulières sur « , », mais en 4 à 8 sur « ; ».
    const moyenne = n.reduce((t, x) => t + x, 0) / (n.length || 1);
    const s = n.filter((x) => x > 1).length * 10 - new Set(n).size + (moyenne >= 3 ? 5 : 0);
    if (s > score) { score = s; meilleur = sep; }
  }
  return meilleur;
}
function lireLigneCsv(ligne, sep) { return lireCsv(ligne, sep)[0] || []; }
/** CSV avec guillemets, retours à la ligne dans les champs, séparateur au choix. */
function lireCsv(texte, sep) {
  sep = sep || detecterSeparateur(texte);
  const lignes = []; let ligne = [], champ = "", guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false; }
      else champ += c;
    } else if (c === '"' && champ === "") guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[i + 1] === "\n") i++;
      ligne.push(champ); champ = "";
      if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne);
      ligne = [];
    } else champ += c;
  }
  ligne.push(champ);
  if (ligne.some((x) => x.trim() !== "")) lignes.push(ligne);
  return lignes;
}
M.lireCsv = lireCsv;

/* ---------------------------------------------------------------- Commerçant lisible */
const PREFIXES = /^(cb|carte|paiement par carte|prlv sepa|prlv|prelevement|vir inst|vir sepa|vir|virement|virement de|uep|ppg|sumup|sq|zettle|izettle|paypal|sp|pos)\s+/;
function commercant(libelle) {
  let s = decoderHtml(libelle).replace(/\s+\d{2}\/\d{2}(\/\d{2,4})?\s*$/, "");  // date de la carte en fin de libellé
  s = s.replace(/^Virement de\s*:\s*/i, "").replace(/^(CB|PRLV SEPA|PRLV|VIR INST|VIR SEPA|VIREMENT|VIR\.?PERMANENT|VIR)\s+/i, "")
    .replace(/^(UEP|PPG|SUMUP|SQ|ZETTLE)\s*\*\s*/i, "")
    .replace(/^To\s+/, "").replace(/^Paiement envoyé par\s+(M|MME|MLLE)?\.?\s*/i, "").replace(/^Virement de\s*:\s*/i, "")
    .replace(/\s*\*\s*/g, " ").replace(/\s+\d{3,}\S*$/, "").replace(/\s{2,}/g, " ").trim();
  if (!s) s = decoderHtml(libelle).trim();
  // Majuscules partout (libellés LCL) : on passe en casse de titre, plus lisible.
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s'’.-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  return s;
}
M.commercant = commercant;

/* ---------------------------------------------------------------- Profils d'import */
// Un profil reconnaît un fichier (lignes = tableaux de cellules) et le transforme en opérations normalisées :
// { compte, date, dateValeur, montant (centimes), libelle, type, cle } + soldes relevés { compte, date, montant }.
const PROFILS = {};
M.PROFILS = PROFILS;

PROFILS.lcl = {
  id: "lcl", banque: "lcl", nom: "LCL (CSV de l'espace client)",
  reconnaitre(lignes) {
    if (lignes.length < 2) return 0;
    const ok = lignes.filter((l) => /^\d{2}\/\d{2}\/\d{4}$/.test((l[0] || "").trim()) && centimes(l[1]) != null).length;
    const soldes = lignes.filter((l) => l.length <= 5 && /^\d{4,5}\s?\w+$/.test((l[3] || "").trim())).length;
    return ok / lignes.length > 0.9 ? (soldes ? 1 : 0.7) : 0;
  },
  lire(lignes, options = {}) {
    const compte = options.compte || "lcl-courant";
    const operations = [], soldes = [], avertissements = [];
    let ouverture = null, cloture = null, numero = null;
    for (const l of lignes) {
      const date = dateIso(l[0]), montant = centimes(l[1]);
      if (!date || montant == null) continue;
      if (l.length <= 5 && /^\d{4,5}\s?\w+$/.test((l[3] || "").trim())) {  // ligne de solde : date;solde;;numéro de compte
        numero = l[3].trim();
        if (!ouverture) ouverture = { date, montant }; else cloture = { date, montant };
        continue;
      }
      const type = (l[2] || "").trim();
      const libelle = ((l[4] || "").trim() || (l[5] || "").trim() || type || "Opération").replace(/\s{2,}/g, " ");
      // Carte : la date d'achat est dans le libellé (« CB FRESH 31/12/25 » ou « RETRAIT DU 16/03 »).
      let dateAchat = null;
      const m = libelle.match(/(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\s*$/);
      if (m) {
        let annee = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : date.slice(0, 4);
        if (!m[3] && Number(m[2]) > Number(date.slice(5, 7))) annee = String(Number(annee) - 1);
        const d = `${annee}-${m[2]}-${m[1]}`;
        if (!isNaN(Date.parse(d)) && M.ecartJours(d, date) <= 40) dateAchat = d;
      }
      operations.push({ compte, date: dateAchat || date, dateValeur: date, montant, libelle, type,
        cle: [compte, date, montant, normaliser(libelle)].join("|") });
    }
    if (cloture) soldes.push({ compte, date: cloture.date, montant: cloture.montant });
    let controle = null;
    if (ouverture && cloture) {
      const calcule = ouverture.montant + operations.reduce((t, o) => t + o.montant, 0);
      controle = { ok: calcule === cloture.montant, ecart: cloture.montant - calcule, ouverture, cloture };
      if (!controle.ok) avertissements.push("Le relevé ne tombe pas juste : il manque peut-être des lignes.");
    }
    return { operations, soldes, controle, numero, avertissements, ignorees: {} };
  },
};

const ALIAS_REVOLUT = {
  type: ["type"], produit: ["produit", "product"], debut: ["date de debut", "started date"], fin: ["date de fin", "completed date"],
  description: ["description"], montant: ["montant", "amount"], frais: ["frais", "fee"], devise: ["devise", "currency"],
  etat: ["etat", "state"], solde: ["solde", "balance"],
};
function colonnes(entete, alias) {
  const n = entete.map(normaliser), r = {};
  for (const [cle, noms] of Object.entries(alias)) r[cle] = n.findIndex((x) => noms.includes(x));
  return r;
}
const PRODUITS_REVOLUT = {
  "valeur actuelle": "revolut-courant", current: "revolut-courant", courant: "revolut-courant",
  depot: "revolut-epargne", savings: "revolut-epargne", deposit: "revolut-epargne", epargne: "revolut-epargne",
};
const TERMINE = ["termine", "completed"];

PROFILS.revolut = {
  id: "revolut", banque: "revolut", nom: "Revolut (relevé CSV)",
  reconnaitre(lignes) {
    if (!lignes.length) return 0;
    const c = colonnes(lignes[0], ALIAS_REVOLUT);
    return c.debut > -1 && c.description > -1 && c.montant > -1 && c.etat > -1 ? 1 : 0;
  },
  lire(lignes) {
    const c = colonnes(lignes[0], ALIAS_REVOLUT);
    const operations = [], ignorees = {}, avertissements = [], derniers = {};
    lignes.slice(1).forEach((l, rang) => {
      const etat = normaliser(l[c.etat]);
      if (!TERMINE.includes(etat)) { ignorees[l[c.etat] || "?"] = (ignorees[l[c.etat] || "?"] || 0) + 1; return; }
      const produit = normaliser(l[c.produit] ?? "valeur actuelle");
      const compte = PRODUITS_REVOLUT[produit];
      if (!compte) { avertissements.push(`Produit Revolut inconnu : « ${l[c.produit]} » (ligne ignorée).`); return; }
      if (c.devise > -1 && l[c.devise] && l[c.devise].toUpperCase() !== "EUR") {
        avertissements.push(`Opération en ${l[c.devise]} ignorée : seuls les comptes en euros sont suivis.`); return;
      }
      const debut = (l[c.debut] || "").trim(), fin = (l[c.fin] || "").trim() || debut;
      const montant = centimes(l[c.montant]) - (c.frais > -1 ? centimes(l[c.frais]) || 0 : 0);
      const libelle = decoderHtml(l[c.description]).trim() || l[c.type];
      const op = { compte, date: dateIso(debut), dateValeur: dateIso(fin), heure: debut.slice(11, 19), montant, libelle,
        type: (l[c.type] || "").trim(), cle: [compte, debut, montant, normaliser(libelle)].join("|") };
      if (!op.date) return;
      operations.push(op);
      const solde = c.solde > -1 ? centimes(l[c.solde]) : null;
      // Le dernier solde connu est celui de l'opération terminée le plus tard (à égalité : la dernière du fichier).
      if (solde != null && (!derniers[compte] || fin >= derniers[compte].fin)) derniers[compte] = { fin, montant: solde, rang };
    });
    const soldes = Object.entries(derniers).map(([compte, d]) => ({ compte, date: dateIso(d.fin), montant: d.montant }));
    return { operations, soldes, controle: null, avertissements, ignorees };
  },
};

/** Profil défini par Louis pour un fichier inconnu : colonnes choisies à la main, gardé dans la configuration. */
M.profilLibre = (p) => ({
  id: p.id, banque: p.banque, nom: p.nom, libre: true,
  reconnaitre(lignes) {
    if (!lignes.length || !p.signature) return 0;
    return normaliser(lignes[0].join("|")) === p.signature ? 1 : 0;
  },
  lire(lignes) {
    const operations = [], avertissements = [];
    lignes.slice(p.entete ? 1 : 0).forEach((l) => {
      const date = dateIso(l[p.colDate]);
      let montant = p.colMontant > -1 ? centimes(l[p.colMontant]) : null;
      if (montant == null && p.colDebit > -1) {
        const d = centimes(l[p.colDebit]), cr = centimes(l[p.colCredit]);
        montant = (cr || 0) - Math.abs(d || 0);
        if (d == null && cr == null) montant = null;
      }
      const libelle = String(l[p.colLibelle] ?? "").trim();
      if (!date || montant == null) return;
      operations.push({ compte: p.compte, date, dateValeur: date, montant, libelle, type: "",
        cle: [p.compte, date, montant, normaliser(libelle)].join("|") });
    });
    return { operations, soldes: [], controle: null, avertissements, ignorees: {} };
  },
});

/** Trouve le profil d'un fichier. Renvoie { profil, lignes } ou { profil: null, lignes } si inconnu. */
M.reconnaitre = function (lignes, profilsLibres = []) {
  const candidats = [...Object.values(PROFILS), ...profilsLibres.map(M.profilLibre)];
  let meilleur = null, score = 0;
  for (const p of candidats) { const s = p.reconnaitre(lignes); if (s > score) { score = s; meilleur = p; } }
  return { profil: score >= 0.7 ? meilleur : null, score };
};

/** Lit un fichier déjà découpé en lignes. Résultat prêt à être proposé à Louis avant enregistrement. */
M.lireReleve = function (lignes, { profilsLibres = [], nomFichier = "" } = {}) {
  const { profil } = M.reconnaitre(lignes, profilsLibres);
  if (!profil) return { reconnu: false, lignes };
  const r = profil.lire(lignes);
  for (const o of r.operations) o.commercant = commercant(o.libelle);
  const dates = r.operations.map((o) => o.dateValeur).sort();
  return { reconnu: true, profil: profil.id, banque: profil.banque, nomProfil: profil.nom, nomFichier,
    periode: dates.length ? { du: dates[0], au: dates.at(-1) } : null, ...r };
};

/* ---------------------------------------------------------------- Catégories par défaut */
// Identifiants stables : un renommage ne touche jamais les opérations. Types : depense, revenu, interne.
const G = (id, nom, type, couleur, categories) => ({ id, nom, type, couleur, categories });
const ARBRE = [
  G("logement", "Logement et charges", "depense", "#7cc8ff", ["Loyer", "Électricité", "Gaz", "Eau", "Assurance habitation", "Internet fixe", "Charges diverses", "Équipement du logement"]),
  G("alimentation", "Alimentation", "depense", "#4ff0a6", ["Courses alimentaires", "Boulangerie", "Restaurants", "Fast-food", "Livraison de repas", "Cafés et boissons", "Snacks"]),
  G("transport", "Transport et mobilité", "depense", "#ffb547", ["Carburant", "Transports en commun", "Train", "Avion", "Taxi / VTC", "Stationnement", "Péages", "Entretien du véhicule", "Assurance automobile", "Autres frais de mobilité"]),
  G("abonnements", "Abonnements et services numériques", "depense", "#b48cff", ["Téléphone", "Streaming vidéo", "Streaming musical", "Intelligence artificielle", "Logiciels", "Cloud et stockage", "Jeux et services numériques", "Autres abonnements"]),
  G("shopping", "Shopping et achats personnels", "depense", "#ff8fd1", ["Vêtements", "Chaussures", "Accessoires", "Électronique", "Informatique", "Produits de beauté", "Hygiène", "Achats divers"]),
  G("loisirs", "Loisirs et vie sociale", "depense", "#4fdcff", ["Sorties", "Bars", "Cinéma", "Concerts", "Événements", "Activités sportives", "Jeux vidéo", "Voyages et vacances", "Cadeaux"]),
  G("sante", "Santé et bien-être", "depense", "#8ef0e0", ["Pharmacie", "Consultations médicales", "Mutuelle", "Soins", "Sport et fitness", "Coiffeur", "Bien-être"]),
  G("etudes", "Études et vie professionnelle", "depense", "#ffd36e", ["Fournitures", "Livres", "Matériel informatique", "Formations", "Certifications", "Frais professionnels"]),
  G("finances", "Finances et frais bancaires", "depense", "#ff7a6b", ["Frais bancaires", "Commissions", "Intérêts débiteurs", "Assurances financières", "Impôts et taxes", "Paiements en plusieurs fois", "Autres frais financiers"]),
  G("divers", "Divers", "depense", "#9fb3c4", ["Dépenses exceptionnelles", "Dons", "Remboursements effectués", "Retrait d'espèces", "Paiements entre amis", "Dépenses non classées"]),
  G("revenus", "Revenus", "revenu", "#4ff0a6", ["Salaire", "Primes", "Remboursements reçus", "Aide familiale", "Intérêts d'épargne", "Autres revenus"]),
  G("interne", "Mouvements internes", "interne", "#7f98ab", ["Virement entre mes comptes", "Versement vers l'épargne", "Retrait de l'épargne", "Compte non suivi"]),
];
const slug = (s) => normaliser(s).replace(/ /g, "-").slice(0, 32);
const ID_CATEGORIE = {  // raccourcis lisibles pour les règles de base et les virements internes
  amis: "divers-paiements-entre-amis", especes: "divers-retrait-d-especes", nonclasse: "divers-depenses-non-classees",
  virement: "interne-virement-entre-mes-comptes", versement: "interne-versement-vers-l-epargne", retrait: "interne-retrait-de-l-epargne",
  interets: "revenus-interets-d-epargne", salaire: "revenus-salaire", remboursement: "revenus-remboursements-recus",
  nonSuivi: "interne-compte-non-suivi", aide: "revenus-aide-familiale",
};
M.ID_CATEGORIE = ID_CATEGORIE;

/** Conventions de calcul réglables (décisions D1 à D3 du contrat, valeurs recommandées par défaut). */
M.reglagesParDefaut = () => ({ seuilSalaire: 25 });

M.configParDefaut = function () {
  const groupes = [], categories = [];
  ARBRE.forEach((g, i) => {
    groupes.push({ id: g.id, nom: g.nom, type: g.type, couleur: g.couleur, ordre: i, masque: false, archive: false });
    g.categories.forEach((nom, j) => categories.push({
      id: g.id + "-" + slug(nom), groupe: g.id, nom, ordre: j, archivee: false,
      masquee: nom === "Autres revenus",  // Louis n'a qu'un salaire : catégorie masquée tant qu'elle ne sert pas
    }));
  });
  return {
    version: VERSION,
    banques: [{ id: "lcl", nom: "LCL", profils: ["lcl"] }, { id: "revolut", nom: "Revolut", profils: ["revolut"] }],
    comptes: [
      { id: "lcl-courant", banque: "lcl", nom: "LCL compte courant", type: "courant" },
      { id: "revolut-courant", banque: "revolut", nom: "Revolut compte courant", type: "courant" },
      { id: "revolut-epargne", banque: "revolut", nom: "Revolut épargne", type: "epargne" },
    ],
    groupes, categories, regles: [], basesInactives: [], soldes: [], budgets: [], objectifs: [], profilsLibres: [],
    reglages: M.reglagesParDefaut(),
  };
};

/* ---------------------------------------------------------------- Règles de base (enseignes nationales) */
// [motif (début de mot, sans accents), catégorie, sens facultatif "debit" | "credit", champ facultatif "type"].
// Les motifs les plus longs passent en premier : « uber eats » avant « uber », « boulangerie » avant « boulanger ».
const C = (g, nom) => g + "-" + slug(nom);
const BASE = [
  // Alimentation
  ...["carrefour", "leclerc", "lidl", "aldi", "auchan", "intermarche", "super u", "hyper u", "u express", "monoprix", "franprix",
    "casino", "picard", "netto", "grand frais", "biocoop", "costco", "cora", "match", "spar", "leader price", "naturalia", "g20"]
    .map((m) => [m, C("alimentation", "Courses alimentaires")]),
  ...["boulangerie", "boulang", "marie blachere", "patisserie"].map((m) => [m, C("alimentation", "Boulangerie")]),
  ...["mcdonald", "mc donald", "burger king", "bk ", "kfc", "quick", "subway", "five guys", "o tacos", "tasty crousty", "pizza hut", "dominos", "domino s", "popeyes"]
    .map((m) => [m, C("alimentation", "Fast-food")]),
  ...["uber eats", "deliveroo", "just eat"].map((m) => [m, C("alimentation", "Livraison de repas")]),
  ...["starbucks", "columbus cafe", "cafe", "coffee"].map((m) => [m, C("alimentation", "Cafés et boissons")]),
  ...["restaurant", "brasserie", "bistrot", "pizzeria", "creperie", "sushi", "la table"].map((m) => [m, C("alimentation", "Restaurants")]),
  ...["laduree", "relay", "selecta"].map((m) => [m, C("alimentation", "Snacks")]),
  // Transport
  ...["costco gas", "totalenergies", "esso", "shell", "avia", "station u", "carrefour station"].map((m) => [m, C("transport", "Carburant")]),
  ...["ratp", "cts", "tcl", "tisseo", "solea", "ile de france mobilites", "navigo", "rtm", "tan ", "star "].map((m) => [m, C("transport", "Transports en commun")]),
  ...["sncf", "ouigo", "trainline", "sbb", "db bahn", "tgv", "ter ", "flixbus", "blablacar"].map((m) => [m, C("transport", "Train")]),
  ...["easyjet", "ryanair", "air france", "transavia", "volotea", "vueling", "lufthansa", "wizz"].map((m) => [m, C("transport", "Avion")]),
  ...["uber", "bolt", "heetch", "g7", "taxi"].map((m) => [m, C("transport", "Taxi / VTC")]),
  ...["indigo", "parking", "parcus", "effia", "saemes", "q park", "onepark", "zenpark"].map((m) => [m, C("transport", "Stationnement")]),
  ...["autorout", "sanef", "aprr", "vinci autoroutes", "peage", "ulys", "bip go"].map((m) => [m, C("transport", "Péages")]),
  ...["garage", "norauto", "feu vert", "midas", "speedy", "point s", "controle technique"].map((m) => [m, C("transport", "Entretien du véhicule")]),
  // Abonnements
  ...["free mobile", "sfr", "bouygues telecom", "sosh", "red by sfr", "orange"].map((m) => [m, C("abonnements", "Téléphone")]),
  ...["free telecom", "freebox", "livebox"].map((m) => [m, C("logement", "Internet fixe")]),
  ...["netflix", "disney", "amazon prime", "prime video", "canal", "crunchyroll", "paramount", "apple tv", "molotov"].map((m) => [m, C("abonnements", "Streaming vidéo")]),
  ...["spotify", "deezer", "apple music", "youtube music", "tidal"].map((m) => [m, C("abonnements", "Streaming musical")]),
  ...["openai", "chatgpt", "anthropic", "claude ai", "midjourney", "mistral ai", "perplexity"].map((m) => [m, C("abonnements", "Intelligence artificielle")]),
  ...["microsoft", "adobe", "notion", "canva", "1password", "nordvpn", "github"].map((m) => [m, C("abonnements", "Logiciels")]),
  ...["icloud", "google one", "dropbox", "google storage"].map((m) => [m, C("abonnements", "Cloud et stockage")]),
  ...["nitroserv", "bisecthosting", "discord", "twitch"].map((m) => [m, C("abonnements", "Jeux et services numériques")]),
  ...["apple com bill", "apple", "myheritage", "uber one", "google play"].map((m) => [m, C("abonnements", "Autres abonnements")]),
  // Shopping
  ...["fnac", "darty", "boulanger", "rhinoshield", "apple store", "cdiscount"].map((m) => [m, C("shopping", "Électronique")]),
  ...["ldlc", "materiel net", "topachat", "grosbill"].map((m) => [m, C("shopping", "Informatique")]),
  ...["zara", "h m", "uniqlo", "kiabi", "jules", "celio", "primark", "zalando", "vinted", "shein", "bershka", "pull bear", "lacoste", "nike", "adidas"]
    .map((m) => [m, C("shopping", "Vêtements")]),
  ...["jd sports", "jd ", "courir", "snipes", "foot locker", "sizeer"].map((m) => [m, C("shopping", "Chaussures")]),
  ...["sephora", "nocibe", "yves rocher", "marionnaud", "kiko"].map((m) => [m, C("shopping", "Produits de beauté")]),
  ...["normal"].map((m) => [m, C("shopping", "Hygiène")]),
  ...["amazon", "action", "gifi", "hema", "la foir fouille", "aliexpress", "temu", "ebay", "cultura", "la poste", "deutsche post"].map((m) => [m, C("shopping", "Achats divers")]),
  ...["ikea", "leroy merlin", "castorama", "conforama", "maisons du monde", "but "].map((m) => [m, C("logement", "Équipement du logement")]),
  // Logement
  ...["loyer", "quittance"].map((m) => [m, C("logement", "Loyer"), "debit"]),
  ...["edf", "totalenergies electricite", "ekwateur", "engie"].map((m) => [m, C("logement", "Électricité")]),
  ...["veolia", "suez", "eau de"].map((m) => [m, C("logement", "Eau")]),
  // Loisirs
  ...["kinepolis", "ugc", "pathe", "gaumont", "cinema", "mk2", "cgr"].map((m) => [m, C("loisirs", "Cinéma")]),
  ...["au bureau", "pub ", "bar "].map((m) => [m, C("loisirs", "Bars")]),
  ...["weezevent", "ticketmaster", "see tickets", "shotgun", "dice "].map((m) => [m, C("loisirs", "Événements")]),
  ...["decathlon", "padel", "urban soccer", "climbing", "escalade", "bowling"].map((m) => [m, C("loisirs", "Activités sportives")]),
  ...["steam", "instant gaming", "electronic a", "ea electronic", "playstation", "nintendo", "xbox", "supercell", "rockstar", "epic games", "riot", "blizzard", "g2a", "eneba", "hellcase", "micromania"]
    .map((m) => [m, C("loisirs", "Jeux vidéo")]),
  ...["booking", "airbnb", "hotel", "expedia", "parc asterix", "disneyland", "europa park"].map((m) => [m, C("loisirs", "Voyages et vacances")]),
  // Santé
  ...["pharma", "pharmacie"].map((m) => [m, C("sante", "Pharmacie")]),
  ...["dr ", "docteur", "medecin", "doctolib", "selarl", "dentiste", "kine"].map((m) => [m, C("sante", "Consultations médicales")]),
  ["mutuelle", C("sante", "Mutuelle"), "debit"],
  // Remboursement de soins : déduit des dépenses de santé (contrat, nature « remboursement »), jamais un revenu.
  ["mutuelle", C("sante", "Consultations médicales"), "credit"],
  ["cpam", C("sante", "Consultations médicales"), "credit"],
  ["ameli", C("sante", "Consultations médicales"), "credit"],
  ...["basic fit", "fitness park", "keepcool", "neoness", "on air", "myprotein"].map((m) => [m, C("sante", "Sport et fitness")]),
  ...["coiffure", "coiffeur", "barber", "hair"].map((m) => [m, C("sante", "Coiffeur")]),
  // Études
  ...["barnes noble", "gibert", "decitre", "librairie", "kindle"].map((m) => [m, C("etudes", "Livres")]),
  ...["bureau vallee", "papeterie"].map((m) => [m, C("etudes", "Fournitures")]),
  ...["udemy", "coursera", "openclassrooms"].map((m) => [m, C("etudes", "Formations")]),
  // Finances
  ...["forfait lcl", "cotisation", "frais d abonnement", "frais de tenue"].map((m) => [m, C("finances", "Frais bancaires")]),
  ...["commission", "frais"].map((m) => [m, C("finances", "Commissions")]),
  ["agios", C("finances", "Intérêts débiteurs")],
  ...["predica", "prevoyance"].map((m) => [m, C("finances", "Assurances financières")]),
  ...["dgfip", "impot", "tresor public", "amende", "antai"].map((m) => [m, C("finances", "Impôts et taxes")]),
  ...["sofinco", "cofidis", "oney", "alma", "klarna", "floa", "younited", "scalapay"].map((m) => [m, C("finances", "Paiements en plusieurs fois")]),
  // Divers et revenus
  ...["lydia", "wero", "paylib", "sumeria"].map((m) => [m, ID_CATEGORIE.amis]),
  ...["restos du coeur", "croix rouge", "unicef", "secours populaire", "don "].map((m) => [m, C("divers", "Dons")]),
  ...["retrait", "dab "].map((m) => [m, ID_CATEGORIE.especes, "debit"]),
  ...["salaire", "paie "].map((m) => [m, ID_CATEGORIE.salaire, "credit"]),
  // Selon le type d'opération indiqué par la banque
  ["interets", ID_CATEGORIE.interets, null, "type"],
  ["remboursement des frais", C("finances", "Frais bancaires"), null, "type"],
  ["retrait dab", ID_CATEGORIE.especes, null, "type"],
  ["dab", ID_CATEGORIE.especes, null, "type"],
];
// Revolut : « To Prénom N » (débit) et « Virement de : … » (crédit) sont des virements à des personnes.
const BASE_SPECIALES = [
  { id: "base-revolut-to", conditions: [{ champ: "libelle", op: "regex", valeur: "^to [a-z]" }, { champ: "type", op: "contient", valeur: "virement" }], action: { categorie: ID_CATEGORIE.amis } },
  { id: "base-revolut-de", conditions: [{ champ: "libelle", op: "regex", valeur: "^virement de " }], action: { categorie: ID_CATEGORIE.amis } },
];
M.reglesDeBase = function () {
  const regles = BASE.map(([motif, categorie, sens, champ]) => {
    const conditions = [{ champ: champ || "libelle", op: "mot", valeur: motif }];
    if (sens) conditions.push({ champ: "sens", op: "egal", valeur: sens });
    return { id: "base-" + slug(motif) + (sens ? "-" + sens : "") + (champ ? "-" + champ : ""), origine: "base", conditions, action: { categorie } };
  });
  for (const r of BASE_SPECIALES) regles.push({ ...r, origine: "base" });
  // Les motifs sur le type d'opération d'abord, puis les plus longs : du plus précis au plus général.
  const poids = (r) => (r.conditions[0].champ === "type" ? 1000 : 0) + (r.conditions[0].op === "regex" ? 500 : 0) + String(r.conditions[0].valeur).length + (r.conditions.length > 1 ? 0.5 : 0);
  return regles.sort((a, b) => poids(b) - poids(a));
};

/* ---------------------------------------------------------------- Moteur de règles */
function valeurChamp(op, champ) {
  switch (champ) {
    case "libelle": return normaliser(op.libelle);
    case "commercant": return normaliser(op.commercant);
    case "type": return normaliser(op.type);
    case "compte": return op.compte;
    case "montant": return Math.abs(op.montant);
    case "sens": return op.montant < 0 ? "debit" : "credit";
    default: return "";
  }
}
const cacheRegex = new Map();
function regex(source) {
  if (!cacheRegex.has(source)) { try { cacheRegex.set(source, new RegExp(source, "i")); } catch { cacheRegex.set(source, /$^/); } }
  return cacheRegex.get(source);
}
function condition(op, c) {
  const v = valeurChamp(op, c.champ);
  switch (c.op) {
    case "contient": return String(v).includes(normaliser(c.valeur));
    case "commence": return String(v).startsWith(normaliser(c.valeur));
    case "egal": return c.champ === "compte" || c.champ === "sens" ? v === c.valeur : String(v) === normaliser(c.valeur);
    case "mot": return (" " + v + " ").includes(" " + normaliser(c.valeur) + (String(c.valeur).endsWith(" ") ? " " : ""));
    case "regex": return regex(c.valeur).test(String(v));
    case "entre": return v >= Math.round(Number(c.valeur) * 100) && v <= Math.round(Number(c.valeur2) * 100);
    default: return false;
  }
}
M.regleCorrespond = (op, r) => r.conditions.length > 0 && r.conditions.every((c) => condition(op, c));

/** Règles dans l'ordre d'application : celles de Louis (par priorité), puis les règles de base actives. */
M.reglesActives = function (config) {
  const inactives = new Set(config.basesInactives || []);
  const perso = (config.regles || []).filter((r) => r.active !== false).sort((a, b) => (a.priorite ?? 100) - (b.priorite ?? 100));
  return [...perso, ...BASES.filter((r) => !inactives.has(r.id))];
};
const BASES = M.reglesDeBase();
M.BASES = BASES;

/* ---------------------------------------------------------------- État et classement */
M.etatVide = () => ({ config: M.configParDefaut(), operations: {}, imports: [], journal: [] });

const index = (etat) => {
  if (!etat._index || etat._index.v !== etat._v) {
    etat._index = { v: etat._v, categories: new Map(etat.config.categories.map((c) => [c.id, c])), groupes: new Map(etat.config.groupes.map((g) => [g.id, g])), comptes: new Map(etat.config.comptes.map((c) => [c.id, c])) };
  }
  return etat._index;
};
const toucher = (etat) => { etat._v = (etat._v || 0) + 1; };
M.categorie = (etat, id) => index(etat).categories.get(id) || null;
M.groupe = (etat, id) => index(etat).groupes.get(id) || null;
M.compte = (etat, id) => index(etat).comptes.get(id) || null;
M.natureDe = function (etat, idCategorie) {
  const c = M.categorie(etat, idCategorie);
  const g = c && M.groupe(etat, c.groupe);
  return g ? g.type : null;
};

/** Classe une opération (sauf correction manuelle ou virement interne lié). Renvoie true si elle a changé. */
function classer(etat, op, regles) {
  if (op.source === "manuel" || op.lien) return false;
  const avant = op.categorie + "|" + op.source;
  const r = regles.find((x) => M.regleCorrespond(op, x));
  if (r) {
    op.categorie = r.action.categorie;
    op.source = "regle:" + r.id;
    if (r.action.commercant) op.commercant = r.action.commercant;
    op.aValider = !!op.doublonPossible;
  } else if (!op.source || op.source.startsWith("regle:") || op.source === "aucune") {
    op.categorie = null; op.source = "aucune"; op.aValider = true;
  }
  op.nature = op.categorie ? M.natureDe(etat, op.categorie) : (op.montant < 0 ? "depense" : "revenu");
  if (r && r.action.nature) op.nature = r.action.nature;
  return avant !== op.categorie + "|" + op.source;
}
M.classer = classer;

/* ---------------------------------------------------------------- Virements entre mes comptes */
const TYPES_VIREMENT = /virement|ajout de fonds|transfer|topup|top up|recharge/;
const INDICES_VIREMENT = /revolut|revolk|lcl|bourso|compte d epargne|savings|epargne|recharge sur apple pay|recharge|top up/;
/** Indice dans le libellé seul (pas le type) : sert à repérer un virement interne dont la contrepartie manque. */
const indiceInterne = (op) => INDICES_VIREMENT.test(normaliser(op.libelle));
function ressembleVirement(op) {
  if (/^(dab|retrait dab|atm)$/.test(normaliser(op.type))) return false;
  return TYPES_VIREMENT.test(normaliser(op.type)) || INDICES_VIREMENT.test(normaliser(op.libelle));
}
function categorieInterne(etat, a, b) {
  const ta = M.compte(etat, a.compte)?.type, tb = M.compte(etat, b.compte)?.type;
  if (ta === tb) return ID_CATEGORIE.virement;
  const versEpargne = (ta === "epargne" && a.montant > 0) || (tb === "epargne" && b.montant > 0);
  return versEpargne ? ID_CATEGORIE.versement : ID_CATEGORIE.retrait;
}
/** Lie les paires sortie / entrée de même montant entre deux comptes de Louis, à 4 jours d'écart au plus. */
M.detecterVirements = function (etat, ids) {
  const ops = Object.values(etat.operations);
  const candidates = (ids ? ids.map((id) => etat.operations[id]).filter(Boolean) : ops).filter((o) => !o.lien && o.source !== "manuel");
  const libres = ops.filter((o) => !o.lien && o.source !== "manuel");
  const parMontant = new Map();
  for (const o of libres) { const k = Math.abs(o.montant); if (!parMontant.has(k)) parMontant.set(k, []); parMontant.get(k).push(o); }
  let liees = 0;
  for (const a of candidates.sort((x, y) => x.date.localeCompare(y.date))) {
    if (a.lien || a.montant === 0) continue;
    const b = (parMontant.get(Math.abs(a.montant)) || [])
      .filter((o) => o !== a && !o.lien && o.compte !== a.compte && o.montant === -a.montant && M.ecartJours(o.date, a.date) <= 4
        && ressembleVirement(a) && ressembleVirement(o))
      .sort((x, y) => M.ecartJours(x.date, a.date) - M.ecartJours(y.date, a.date))[0];
    if (!b) continue;
    const cat = categorieInterne(etat, a, b);
    for (const [x, y] of [[a, b], [b, a]]) {
      x.lien = y.id; x.categorie = cat; x.nature = "interne"; x.source = "virement"; x.aValider = false; x.contrepartieAttendue = false;
    }
    liees++;
  }
  return liees;
};

/** Reprise (contrat C15) : une opération non classée qui annule une opération classée du même tiers (même compte,
 *  montant opposé, 10 jours au plus) prend sa catégorie et reste « à vérifier ». Le couple est noté des deux côtés. */
M.detecterReprises = function (etat, ids) {
  const ops = Object.values(etat.operations);
  const cibles = (ids ? ids.map((id) => etat.operations[id]).filter(Boolean) : ops).filter((o) => !o.categorie && !o.lien && o.source !== "manuel");
  let n = 0;
  for (const x of cibles) {
    const tiers = normaliser(x.commercant || x.libelle);
    const y = ops.filter((o) => o !== x && o.compte === x.compte && o.montant === -x.montant && o.categorie && !o.lien && !o.reprise
      && normaliser(o.commercant || o.libelle) === tiers && M.ecartJours(o.dateValeur, x.dateValeur) <= 10)
      .sort((a, b) => M.ecartJours(a.dateValeur, x.dateValeur) - M.ecartJours(b.dateValeur, x.dateValeur))[0];
    if (!y) continue;
    Object.assign(x, { categorie: y.categorie, source: "reprise", reprise: y.id, aValider: true, nature: M.natureDe(etat, y.categorie) });
    y.reprise = x.id; n++;
  }
  return n;
};

M.delier = function (etat, id) {
  const a = etat.operations[id];
  if (!a || !a.lien) return [];
  const b = etat.operations[a.lien], touches = [a];
  if (b) touches.push(b);
  const regles = M.reglesActives(etat.config);
  for (const o of touches) { o.lien = null; o.source = o.source === "manuel" ? "manuel" : null; o.categorie = o.source === "manuel" ? o.categorie : null; classer(etat, o, regles); }
  return touches.map((o) => o.id);
};

/* ---------------------------------------------------------------- Import : doublons et ajout */
/** Prépare les opérations d'un relevé : identifiants stables et repérage des doublons contre le coffre. */
M.preparerImport = function (etat, releve) {
  const existantes = new Map();  // clé → nombre d'occurrences déjà dans le coffre
  for (const o of Object.values(etat.operations)) existantes.set(o.cle, (existantes.get(o.cle) || 0) + 1);
  const vues = new Map(), nouvelles = [], doublons = [];
  for (const o of releve.operations) {
    const n = (vues.get(o.cle) || 0) + 1;
    vues.set(o.cle, n);
    const op = { ...o, id: "op_" + empreinte(o.cle + "#" + n), occurrence: n };
    if (n <= (existantes.get(o.cle) || 0) || etat.operations[op.id]) doublons.push(op); else nouvelles.push(op);
  }
  // Presque-doublon : même compte, même jour, même montant, libellé différent, déjà présent d'un autre import.
  const parJour = new Map();
  for (const o of Object.values(etat.operations)) { const k = o.compte + "|" + o.dateValeur + "|" + o.montant; if (!parJour.has(k)) parJour.set(k, []); parJour.get(k).push(o); }
  for (const op of nouvelles) {
    const proches = (parJour.get(op.compte + "|" + op.dateValeur + "|" + op.montant) || []).filter((x) => x.cle !== op.cle);
    if (proches.length) op.doublonPossible = proches[0].id;
  }
  return { nouvelles, doublons };
};

/** Simulation d'un import pour l'aperçu (n'altère pas l'état). */
M.apercuImport = function (etat, releve) {
  const copie = M.cloner(etat);
  const action = M.actionImport(releve, "apercu");
  const r = M.appliquer(copie, action);
  const ajoutees = (r.ids || []).map((id) => copie.operations[id]);
  return {
    lues: releve.operations.length, nouvelles: ajoutees.length, doublons: r.doublons || 0,
    classees: ajoutees.filter((o) => o.categorie && !o.aValider).length,
    aValider: ajoutees.filter((o) => o.aValider).length,
    internes: ajoutees.filter((o) => M.natureOp(copie, o) === "interne").length,
    aRapprocher: ajoutees.filter((o) => M.natureOp(copie, o) === "rapprocher").length,
    soldeIgnore: !!(releve.controle && releve.controle.ok === false),
    possibles: ajoutees.filter((o) => o.doublonPossible).length,
    comptes: [...new Set(releve.operations.map((o) => o.compte))],
    ecarts: r.ecarts || [], operations: ajoutees,
  };
};

M.actionImport = function (releve, idImport) {
  return {
    type: "import",
    import: { id: idImport, fichier: releve.nomFichier, banque: releve.banque, profil: releve.profil, periode: releve.periode,
      controle: releve.controle ? { ok: releve.controle.ok, ecart: releve.controle.ecart } : null, ignorees: releve.ignorees || {} },
    operations: releve.operations.map(({ compte, date, dateValeur, heure, montant, libelle, type, cle, commercant }) =>
      ({ compte, date, dateValeur, heure, montant, libelle, type, cle, commercant })),
    soldes: releve.soldes || [],
  };
};

/* ---------------------------------------------------------------- Soldes */
const provenances = (o) => (Array.isArray(o.imports) ? [...o.imports] : o.import ? [o.import] : []);
M.provenances = provenances;
const ordreRefs = (a, b) => a.date.localeCompare(b.date) || (a.t || "").localeCompare(b.t || "");
const RANG_STATUT = { atteste: 0, calcule: 1, ancien: 2, inconnu: 3 };

/** Opérations postérieures à une référence (C16). Relevé : fin de journée, sauf opérations du même jour arrivées
 *  par un import plus récent qui ne les contenait pas. Saisie : selon « inclut les opérations du jour ». */
function apresReference(ref, ops) {
  return ops.filter((o) => {
    if (o.dateValeur > ref.date) return true;
    if (o.dateValeur !== ref.date) return false;
    if (ref.source === "saisie") return ref.inclutJour === false;
    return !!ref.import && !provenances(o).includes(ref.import) && (o.importT || "") > (ref.t || "");
  });
}

/** Solde d'un compte (C17) : référence + opérations postérieures. Statut en toutes lettres :
 *  « atteste » (rien depuis la référence), « calcule » (référence + opérations), « ancien » (dernière info > 3 jours). */
M.solde = function (etat, compteId, aujourdhui) {
  const refs = etat.config.soldes.filter((s) => s.compte === compteId).sort(ordreRefs);
  const ref = refs.at(-1);
  const ops = Object.values(etat.operations).filter((o) => o.compte === compteId);
  if (!ref) {
    if (!ops.length) return null;
    return { montant: null, inconnu: true, date: null, statut: "inconnu", ids: ops.map((o) => o.id) };
  }
  const apres = apresReference(ref, ops).sort((a, b) => a.dateValeur.localeCompare(b.dateValeur));
  const montant = ref.montant + apres.reduce((t, o) => t + o.montant, 0);
  const derniere = [ref.date, ...apres.map((o) => o.dateValeur)].sort().at(-1);
  const age = aujourdhui ? Math.max(0, Math.round(jours(aujourdhui) - jours(derniere))) : 0;
  const statut = age > 3 ? "ancien" : apres.length ? "calcule" : "atteste";
  return { montant, statut, verifie: statut === "atteste", date: derniere, dateReference: ref.date, reference: ref, source: ref.source,
    age, ancien: statut === "ancien", mouvementsDepuis: apres.length, ids: apres.map((o) => o.id), ecart: ref.ecart || 0 };
};

/** Patrimoine (C19) : somme des soldes des comptes suivis ; son statut est le moins bon de ses composants. */
M.patrimoine = function (etat, aujourdhui) {
  const comptes = etat.config.comptes.filter((c) => !c.archive).map((c) => ({ compte: c, solde: M.solde(etat, c.id, aujourdhui) })).filter((x) => x.solde);
  const connus = comptes.filter((x) => x.solde.montant != null);
  const statut = comptes.reduce((pire, x) => (RANG_STATUT[x.solde.statut] > RANG_STATUT[pire] ? x.solde.statut : pire), "atteste");
  return { montant: connus.reduce((t, x) => t + x.solde.montant, 0), statut: comptes.length ? statut : "inconnu", comptes,
    complet: connus.length === comptes.length, date: connus.map((x) => x.solde.date).sort()[0] || null };
};

/** Contrôle de cohérence (C20) : entre deux références d'un compte, ancienne + opérations = nouvelle, au centime. */
M.controles = function (etat) {
  const res = [];
  for (const c of etat.config.comptes) {
    const refs = etat.config.soldes.filter((s) => s.compte === c.id).sort(ordreRefs);
    const ops = Object.values(etat.operations).filter((o) => o.compte === c.id);
    for (let i = 1; i < refs.length; i++) {
      const a = refs[i - 1], b = refs[i];
      const dans = ops.filter((o) => (a.inclutJour === false ? o.dateValeur >= a.date : o.dateValeur > a.date)
        && (b.inclutJour === false ? o.dateValeur < b.date : o.dateValeur <= b.date));
      const attendu = a.montant + dans.reduce((t, o) => t + o.montant, 0);
      res.push({ compte: c.id, du: a.date, au: b.date, depart: a.montant, mouvements: attendu - a.montant, attendu, reel: b.montant, ecart: b.montant - attendu, ids: dans.map((o) => o.id) });
    }
  }
  return res;
};

/** Solde jour par jour (pour les courbes), recalé sur chaque solde de référence. */
M.historiqueSolde = function (etat, compteId) {
  const refs = etat.config.soldes.filter((s) => s.compte === compteId).sort((a, b) => a.date.localeCompare(b.date));
  const ops = Object.values(etat.operations).filter((o) => o.compte === compteId).sort((a, b) => a.dateValeur.localeCompare(b.dateValeur));
  if (!refs.length) return [];
  const derniere = refs.at(-1);
  // On part de la dernière référence et on remonte le temps : solde(veille) = solde(jour) − mouvements(jour).
  const parJour = new Map();
  for (const o of ops) parJour.set(o.dateValeur, (parJour.get(o.dateValeur) || 0) + o.montant);
  const datesOps = [...parJour.keys()].sort();
  const points = [];
  let solde = derniere.montant;
  for (const o of ops) if (o.dateValeur > derniere.date) solde += o.montant;
  const fin = datesOps.length && datesOps.at(-1) > derniere.date ? datesOps.at(-1) : derniere.date;
  const debut = datesOps[0] || derniere.date;
  for (let t = jours(fin); t >= jours(debut); t--) {
    const d = new Date(t * 864e5).toISOString().slice(0, 10);
    const ref = refs.find((r) => r.date === d);
    if (ref && d !== fin) solde = ref.montant;  // recalage
    points.push({ date: d, montant: solde });
    solde -= parJour.get(d) || 0;
  }
  return points.reverse();
};

/* ---------------------------------------------------------------- Actions (toute modification passe par ici) */
// Une action est rejouable : la même action appliquée deux fois ne crée rien en double. C'est ce qui permet
// de fusionner proprement les modifications faites sur deux appareils.
M.cloner = (etat) => {
  const { _index, ...reste } = etat;
  return typeof structuredClone === "function" ? structuredClone(reste) : JSON.parse(JSON.stringify(reste));
};
const resumeCategorie = (etat, id) => { const c = M.categorie(etat, id); return c ? c.nom : "non classée"; };

M.appliquer = function (etat, action) {
  const ent = { id: action.id, t: action.t, appareil: action.appareil, type: action.type, resume: "", details: null };
  const regles = () => M.reglesActives(etat.config);
  const out = { ids: [], journal: ent };
  const ops = etat.operations, cfg = etat.config;
  switch (action.type) {
    case "import": {
      if (etat.imports.some((i) => i.id === action.import.id)) { ent.resume = "Import déjà présent"; break; }
      const t = action.t || new Date().toISOString();
      const { nouvelles, doublons } = M.preparerImport(etat, { operations: action.operations });
      const ecarts = [];
      for (const op of nouvelles) {
        Object.assign(op, { import: action.import.id, imports: [action.import.id], importT: t, categorie: null, source: null, nature: null, lien: null, aValider: true, note: "" });
        ops[op.id] = op;
      }
      // Provenance multiple (C10) : une opération déjà connue garde la trace de chaque import qui l'a relue.
      for (const d of doublons) {
        const o = ops[d.id];
        if (o) { o.imports = provenances(o); if (!o.imports.includes(action.import.id)) o.imports.push(action.import.id); }
      }
      const ids = nouvelles.map((o) => o.id);
      M.detecterVirements(etat, ids);
      const rs = regles();
      for (const id of ids) classer(etat, ops[id], rs);
      M.detecterReprises(etat, ids);
      // Import partiel (C12) : un relevé qui ne tombe pas juste n'apporte pas de solde de référence.
      const partiel = action.import.controle && action.import.controle.ok === false;
      for (const s of partiel ? [] : action.soldes || []) {
        const calcule = M.soldeAu(etat, s.compte, s.date, action.import.id);
        const ecart = calcule != null && calcule !== s.montant ? s.montant - calcule : 0;
        cfg.soldes = cfg.soldes.filter((x) => !(x.compte === s.compte && x.date === s.date && x.source === "releve"));
        cfg.soldes.push({ id: "solde_" + empreinte(action.import.id + s.compte), compte: s.compte, date: s.date, montant: s.montant, source: "releve", import: action.import.id, t, inclutJour: true, ecart });
        if (ecart) ecarts.push({ compte: s.compte, date: s.date, ecart });
      }
      etat.imports.push({ ...action.import, t, ajoutees: ids.length, doublons: doublons.length, ecarts, soldeIgnore: !!partiel });
      out.ids = ids; out.doublons = doublons.length; out.ecarts = ecarts;
      ent.resume = `Import ${action.import.fichier || ""} : ${ids.length} opération(s) ajoutée(s), ${doublons.length} déjà connue(s)`;
      ent.details = { import: action.import.id, ajoutees: ids.length, doublons: doublons.length };
      break;
    }
    case "supprimer-import": {
      const imp = etat.imports.find((i) => i.id === action.importId);
      if (!imp) { ent.resume = "Import introuvable"; break; }
      // C10 : seules les opérations qu'aucun autre import ne contient disparaissent ; les autres gardent leurs corrections.
      const ids = [], gardees = [];
      for (const o of Object.values(ops)) {
        const p = provenances(o);
        if (!p.includes(action.importId)) continue;
        const reste = p.filter((x) => x !== action.importId);
        if (reste.length) { o.imports = reste; if (o.import === action.importId) o.import = reste[0]; gardees.push(o.id); }
        else ids.push(o.id);
      }
      const lies = ids.map((id) => ops[id].lien).filter((l) => l && !ids.includes(l));
      for (const id of ids) delete ops[id];
      const rs = regles();
      for (const l of lies) { const o = ops[l]; if (o) { o.lien = null; o.source = null; o.categorie = null; classer(etat, o, rs); } }
      cfg.soldes = cfg.soldes.filter((s) => s.import !== action.importId);
      etat.imports = etat.imports.filter((i) => i.id !== action.importId);
      ent.resume = `Import ${imp.fichier || ""} supprimé : ${ids.length} opération(s) retirée(s)` + (gardees.length ? `, ${gardees.length} gardée(s) car présentes dans un autre import` : "");
      ent.details = { import: action.importId, retirees: ids.length, ids, gardees };
      out.ids = ids;
      break;
    }
    case "classer-ia": {
      // Classement proposé par l'IA pour les opérations qu'aucune règle ne reconnaît. Les réponses sûres deviennent
      // des règles (fournies par l'interface, avec leurs identifiants) pour ne plus jamais redemander à l'IA.
      for (const r of action.regles || []) if (r && r.action?.categorie && !cfg.regles.some((x) => x.id === r.id)) cfg.regles.push({ priorite: 60, active: true, origine: "ia", ...r });
      for (const x of action.resultats || []) {
        const o = ops[x.id];
        if (!o || o.source === "manuel" || o.lien || o.categorie || !M.categorie(etat, x.categorie)) continue;
        o.categorie = x.categorie; o.source = "ia"; o.aValider = !x.sur; o.nature = M.natureDe(etat, x.categorie) || o.nature;
        out.ids.push(o.id);
      }
      ent.resume = `${out.ids.length} opération(s) classée(s) par l'IA` + ((action.regles || []).length ? `, ${action.regles.length} règle(s) créée(s)` : "");
      ent.details = { ids: out.ids };
      break;
    }
    case "categoriser": {
      const avant = {};
      const nature = M.natureDe(etat, action.categorie);
      for (const id of action.ids) {
        const o = ops[id]; if (!o) continue;
        avant[id] = o.categorie;
        if (o.lien && nature !== "interne") M.delier(etat, id);
        o.categorie = action.categorie; o.source = "manuel"; o.aValider = false; o.nature = nature || o.nature;
        o.doublonPossible = null;
        out.ids.push(id);
      }
      ent.resume = `${out.ids.length} opération(s) classée(s) en ${resumeCategorie(etat, action.categorie)}`;
      ent.details = { ids: out.ids, avant, apres: action.categorie };
      break;
    }
    case "valider": {
      for (const id of action.ids) { const o = ops[id]; if (o) { o.aValider = false; o.doublonPossible = null; out.ids.push(id); } }
      ent.resume = `${out.ids.length} opération(s) validée(s)`; ent.details = { ids: out.ids };
      break;
    }
    case "supprimer-operations": {  // doublon confirmé : l'opération est retirée, l'import reste
      for (const id of action.ids) { if (ops[id]) { const l = ops[id].lien; delete ops[id]; out.ids.push(id); if (l && ops[l]) { M.delier(etat, l); } } }
      ent.resume = `${out.ids.length} opération(s) supprimée(s) (doublon)`; ent.details = { ids: out.ids };
      break;
    }
    case "tags": {  // étiquettes libres d'opérations (ex. #vacances-2026) : ne changent ni la catégorie ni les totaux
      const tags = M.nettoyerTags(action.tags);
      for (const id of action.ids || []) { const o = ops[id]; if (!o) continue; o.tags = tags; out.ids.push(id); }
      ent.details = { ids: out.ids, apres: tags };
      ent.resume = tags.length ? "Tags « " + tags.join(", ") + " » sur " + out.ids.length + " opération(s)" : "Tags retirés de " + out.ids.length + " opération(s)";
      break;
    }
    case "fiscal": {  // échéance fiscale saisie (date et montant repris de l'avis ou d'impots.gouv.fr, jamais devinés)
      cfg.fiscal = (cfg.fiscal || []).filter((x) => x.id !== action.echeance.id);
      if (!action.supprimer) cfg.fiscal.push(action.echeance);
      ent.resume = (action.supprimer ? "Échéance fiscale retirée : " : "Échéance fiscale : ") + action.echeance.libelle;
      break;
    }
    case "note": {
      const o = ops[action.idOp]; if (!o) break;
      ent.details = { ids: [o.id], avant: o.note, apres: action.note };
      o.note = action.note; out.ids.push(o.id);
      ent.resume = "Note modifiée";
      break;
    }
    case "lier": {
      const a = ops[action.a], b = ops[action.b];
      if (!a || !b) break;
      M.delier(etat, a.id); M.delier(etat, b.id);
      const cat = categorieInterne(etat, a, b);
      for (const [x, y] of [[a, b], [b, a]]) Object.assign(x, { lien: y.id, categorie: cat, nature: "interne", source: "manuel", aValider: false });
      out.ids = [a.id, b.id]; ent.resume = "Virement interne lié à la main"; ent.details = { ids: out.ids };
      break;
    }
    case "delier": {
      out.ids = M.delier(etat, action.idOp);
      ent.resume = "Virement interne délié"; ent.details = { ids: out.ids };
      break;
    }
    case "solde": {
      // C16 : la saisie dit si le montant inclut déjà les opérations du jour. C18 : l'écart avec le calcul est gardé.
      const inclutJour = action.inclutJour !== false;
      const s = { id: action.id || "solde_" + empreinte(action.compte + action.date + action.montant), compte: action.compte, date: action.date, montant: action.montant, source: "saisie", t: action.t, inclutJour };
      cfg.soldes = cfg.soldes.filter((x) => x.id !== s.id && !(x.compte === s.compte && x.date === s.date && x.source === "saisie"));
      const calcule = M.soldeAu(etat, s.compte, s.date, null, inclutJour);
      s.ecart = calcule != null && calcule !== s.montant ? s.montant - calcule : 0;
      cfg.soldes.push(s);
      ent.resume = `Solde saisi : ${M.compte(etat, action.compte)?.nom || action.compte} au ${action.date}`;
      ent.details = { compte: action.compte, montant: action.montant };
      break;
    }
    case "rattacher": {  // C6 : mois de rattachement choisi à la main (null = règle automatique)
      for (const id of action.ids) { const o = ops[id]; if (!o) continue; o.moisForce = action.mois || null; out.ids.push(id); }
      ent.resume = action.mois ? `${out.ids.length} opération(s) comptée(s) en ${action.mois}` : `${out.ids.length} opération(s) : mois automatique`;
      ent.details = { ids: out.ids, mois: action.mois || null };
      break;
    }
    case "reglages": {
      ent.details = { avant: { ...cfg.reglages }, apres: action.reglages };
      cfg.reglages = { ...M.reglagesParDefaut(), ...cfg.reglages, ...action.reglages };
      ent.resume = "Réglages de calcul modifiés";
      break;
    }
    case "supprimer-solde": {
      cfg.soldes = cfg.soldes.filter((x) => x.id !== action.idSolde);
      ent.resume = "Solde de référence supprimé";
      break;
    }
    case "regle": {  // ajout ou modification
      const i = cfg.regles.findIndex((r) => r.id === action.regle.id);
      ent.details = { avant: i > -1 ? cfg.regles[i] : null, apres: action.regle };
      if (i > -1) cfg.regles[i] = action.regle; else cfg.regles.push({ priorite: 100, active: true, ...action.regle });
      ent.resume = (i > -1 ? "Règle modifiée : " : "Règle créée : ") + M.decrireRegle(etat, action.regle);
      if (action.appliquer) out.ids = M.appliquerRegle(etat, action.regle.id);
      if (out.ids.length) ent.resume += ` (appliquée à ${out.ids.length} opération(s))`;
      break;
    }
    case "supprimer-regle": {
      const r = cfg.regles.find((x) => x.id === action.idRegle);
      cfg.regles = cfg.regles.filter((x) => x.id !== action.idRegle);
      ent.resume = "Règle supprimée" + (r ? " : " + M.decrireRegle(etat, r) : ""); ent.details = { avant: r };
      break;
    }
    case "appliquer-regle": {
      out.ids = M.appliquerRegle(etat, action.idRegle);
      ent.resume = `Règle appliquée à ${out.ids.length} opération(s)`; ent.details = { ids: out.ids };
      break;
    }
    case "base": {  // activer / désactiver une règle de base
      const set = new Set(cfg.basesInactives);
      action.active ? set.delete(action.idRegle) : set.add(action.idRegle);
      cfg.basesInactives = [...set];
      ent.resume = `Règle de base ${action.active ? "réactivée" : "désactivée"}`;
      break;
    }
    case "reclasser": {  // repasser les règles sur tout ce qui n'est pas corrigé à la main
      const rs = regles();
      for (const o of Object.values(ops)) if (classer(etat, o, rs)) out.ids.push(o.id);
      M.detecterReprises(etat);
      ent.resume = `${out.ids.length} opération(s) reclassée(s)`;
      break;
    }
    case "groupe": {
      const i = cfg.groupes.findIndex((g) => g.id === action.groupe.id);
      ent.details = { avant: i > -1 ? cfg.groupes[i] : null, apres: action.groupe };
      if (i > -1) cfg.groupes[i] = { ...cfg.groupes[i], ...action.groupe }; else cfg.groupes.push({ type: "depense", ordre: cfg.groupes.length, masque: false, archive: false, couleur: "#9fb3c4", ...action.groupe });
      ent.resume = (i > -1 ? "Groupe modifié : " : "Groupe créé : ") + (action.groupe.nom || cfg.groupes[i]?.nom);
      toucher(etat);
      for (const o of Object.values(ops)) if (o.categorie && M.categorie(etat, o.categorie)?.groupe === action.groupe.id && o.nature !== "interne") o.nature = M.natureDe(etat, o.categorie);
      break;
    }
    case "categorie": {
      const i = cfg.categories.findIndex((c) => c.id === action.categorie.id);
      ent.details = { avant: i > -1 ? cfg.categories[i] : null, apres: action.categorie };
      if (i > -1) cfg.categories[i] = { ...cfg.categories[i], ...action.categorie };
      else cfg.categories.push({ ordre: cfg.categories.filter((c) => c.groupe === action.categorie.groupe).length, masquee: false, archivee: false, ...action.categorie });
      const c = cfg.categories.find((x) => x.id === action.categorie.id);
      ent.resume = (i > -1 ? "Catégorie modifiée : " : "Catégorie créée : ") + c.nom;
      toucher(etat);
      for (const o of Object.values(ops)) if (o.categorie === c.id && !o.lien) o.nature = M.natureDe(etat, c.id);
      break;
    }
    case "fusionner": {  // une catégorie utilisée ne disparaît pas : ses opérations et règles passent dans une autre
      for (const o of Object.values(ops)) if (o.categorie === action.source) { o.categorie = action.cible; out.ids.push(o.id); }
      for (const r of cfg.regles) if (r.action.categorie === action.source) r.action.categorie = action.cible;
      // Un budget de la catégorie fusionnée passe à la cible, sauf si la cible a déjà le sien (sinon double comptage).
      cfg.budgets = (cfg.budgets || []).filter((b) => !(b.cible === action.source && (b.niveau || "categorie") === "categorie" && cfg.budgets.some((x) => x.cible === action.cible && (x.niveau || "categorie") === "categorie")));
      for (const b of cfg.budgets) if (b.cible === action.source && (b.niveau || "categorie") === "categorie") b.cible = action.cible;
      const c = cfg.categories.find((x) => x.id === action.source);
      if (c) c.archivee = true;
      ent.resume = `Catégorie ${c ? c.nom : ""} fusionnée dans ${resumeCategorie(etat, action.cible)} (${out.ids.length} opérations)`;
      toucher(etat);
      break;
    }
    case "importer-regles": {
      let n = 0;
      for (const r of action.regles || []) {
        if (!r || !Array.isArray(r.conditions) || !r.action?.categorie) continue;
        const i = cfg.regles.findIndex((x) => x.id === r.id);
        if (i > -1) cfg.regles[i] = r; else cfg.regles.push({ priorite: 100, active: true, ...r });
        n++;
      }
      for (const c of action.categories || []) if (c?.id && !cfg.categories.some((x) => x.id === c.id)) cfg.categories.push({ ordre: 99, masquee: false, archivee: false, ...c });
      toucher(etat);
      if (action.appliquer) { const rs = regles(); for (const o of Object.values(ops)) if (classer(etat, o, rs)) out.ids.push(o.id); }
      ent.resume = `${n} règle(s) importée(s)` + (out.ids.length ? `, ${out.ids.length} opération(s) reclassée(s)` : "");
      break;
    }
    case "compte": {
      const i = cfg.comptes.findIndex((c) => c.id === action.compte.id);
      if (i > -1) cfg.comptes[i] = { ...cfg.comptes[i], ...action.compte }; else cfg.comptes.push(action.compte);
      ent.resume = "Compte modifié : " + (action.compte.nom || action.compte.id);
      toucher(etat);
      break;
    }
    case "recurrence": {  // confirmer, marquer abonnement / résilié, ignorer, ou revenir à la détection
      cfg.recurrences = { ...(cfg.recurrences || {}) };
      if (action.statut) cfg.recurrences[action.cle] = { statut: action.statut, t: action.t || null }; else delete cfg.recurrences[action.cle];
      ent.resume = "Récurrence " + (action.statut || "remise en détection") + " : " + action.cle.slice(2);
      break;
    }
    case "objectif": {  // créer ou modifier un objectif d'épargne ; l'historique garde chaque montant affecté
      cfg.objectifs = [...(cfg.objectifs || [])];
      const o = action.objectif, i = cfg.objectifs.findIndex((x) => x.id === o.id);
      const avant = i > -1 ? cfg.objectifs[i] : null;
      const historique = [...((avant && avant.historique) || [])];
      if (!avant || avant.affecte !== o.affecte || avant.cible !== o.cible) historique.push({ t: action.t || new Date().toISOString(), affecte: o.affecte, cible: o.cible });
      const nouvel = { ...(avant || {}), ...o, historique };
      if (i > -1) cfg.objectifs[i] = nouvel; else cfg.objectifs.push(nouvel);
      ent.resume = (avant ? "Objectif modifié : " : "Objectif créé : ") + o.nom;
      break;
    }
    case "programme": {  // dépense ou rentrée programmée (montant et date connus), pour la prévision
      cfg.programmes = (cfg.programmes || []).filter((x) => x.id !== action.programme.id);
      if (!action.supprimer) cfg.programmes.push(action.programme);
      ent.resume = (action.supprimer ? "Flux programmé retiré : " : "Flux programmé : ") + action.programme.libelle;
      break;
    }
    case "simulation": {  // scénario de simulation enregistré : paramètres seulement, aucun effet sur les comptes réels
      cfg.simulations = (cfg.simulations || []).filter((x) => x.id !== action.simulation.id);
      if (!action.supprimer) cfg.simulations.push(action.simulation);
      ent.resume = (action.supprimer ? "Scénario supprimé : " : "Scénario enregistré : ") + action.simulation.nom;
      break;
    }
    case "credit": {  // crédit suivi (contrat saisi, montants en centimes) ; supprimer = retirer une erreur de saisie
      cfg.credits = (cfg.credits || []).filter((x) => x.id !== action.credit.id);
      if (!action.supprimer) cfg.credits.push(action.credit);
      ent.resume = (action.supprimer ? "Crédit retiré : " : "Crédit enregistré : ") + action.credit.nom;
      break;
    }
    case "actif": {  // actif suivi à la main : chaque valorisation datée est gardée (historique)
      cfg.actifs = (cfg.actifs || []).filter((x) => x.id !== action.actif.id);
      if (!action.supprimer) cfg.actifs.push(action.actif);
      ent.resume = (action.supprimer ? "Actif retiré : " : "Actif enregistré : ") + action.actif.nom;
      break;
    }
    case "document": {  // informations d'un document chiffré (le fichier lui-même est à part dans le coffre)
      cfg.documents = (cfg.documents || []).filter((x) => x.id !== action.document.id);
      if (!action.supprimer) cfg.documents.push(action.document);
      ent.resume = (action.supprimer ? "Document retiré : " : "Document enregistré : ") + action.document.nom;
      break;
    }
    case "hypotheses": {
      cfg.hypotheses = { ...M.hypothesesParDefaut(), ...(cfg.hypotheses || {}), ...action.hypotheses };
      ent.resume = "Hypothèses de prévision modifiées";
      break;
    }
    case "budget": {  // créer un budget, ou changer son montant à partir d'un mois (null : arrêté à partir de ce mois)
      cfg.budgets = [...(cfg.budgets || [])];
      const b = action.budget, i = cfg.budgets.findIndex((x) => x.id === b.id), avant = i > -1 ? cfg.budgets[i] : null;
      const historique = ((avant && avant.historique) || []).filter((h) => h.depuis !== action.depuis)
        .concat({ depuis: action.depuis, montant: action.montant == null ? null : action.montant, t: action.t || null }).sort((x, y) => x.depuis.localeCompare(y.depuis));
      const nouvel = { ...(avant || {}), id: b.id, cible: b.cible, niveau: b.niveau || "categorie", historique };
      if (i > -1) cfg.budgets[i] = nouvel; else cfg.budgets.push(nouvel);
      const nom = nouvel.niveau === "groupe" ? (M.groupe(etat, b.cible) || { nom: b.cible }).nom : (M.categorie(etat, b.cible) || { nom: b.cible }).nom;
      ent.resume = (action.montant == null ? "Budget arrêté : " : avant ? "Budget modifié : " : "Budget créé : ") + nom + " à partir de " + action.depuis;
      break;
    }
    case "budget-supprimer": {  // pour une erreur de saisie ; pour arrêter un budget, mettre son montant à null
      cfg.budgets = (cfg.budgets || []).filter((x) => x.id !== action.budgetId);
      ent.resume = "Budget supprimé";
      break;
    }
    case "methode-budget": {
      cfg.methodesBudget = (cfg.methodesBudget || []).filter((x) => x.depuis !== action.depuis)
        .concat({ depuis: action.depuis, methode: action.methode, t: action.t || null }).sort((x, y) => x.depuis.localeCompare(y.depuis));
      ent.resume = "Méthode de budget : " + (M.METHODES_BUDGET[action.methode] || action.methode) + " à partir de " + action.depuis;
      break;
    }
    case "repartition-budget": {  // 50/30/20 personnalisable : pourcentages datés, le passé n'est jamais réécrit
      const x = { depuis: action.depuis, besoins: action.besoins, envies: action.envies, epargne: action.epargne, t: action.t || null };
      if ([x.besoins, x.envies, x.epargne].some((v) => !Number.isFinite(v) || v < 0) || x.besoins + x.envies + x.epargne !== 100) throw new Error("La répartition doit faire 100 %.");
      cfg.repartition = { ...(cfg.repartition || {}), historique: ((cfg.repartition || {}).historique || []).filter((h) => h.depuis !== action.depuis).concat(x).sort((a, b) => a.depuis.localeCompare(b.depuis)) };
      ent.resume = "Répartition " + x.besoins + "/" + x.envies + "/" + x.epargne + " à partir de " + action.depuis;
      break;
    }
    case "repartition-groupe": {  // rôle d'un groupe de dépenses : besoins, envies, ou null (non affecté)
      const roles = { ...((cfg.repartition || {}).groupes || {}) };
      if (action.role) roles[action.groupe] = action.role; else delete roles[action.groupe];
      cfg.repartition = { ...(cfg.repartition || {}), groupes: roles };
      ent.resume = "Groupe " + ((M.groupe(etat, action.groupe) || { nom: action.groupe }).nom) + " : " + ({ besoins: "besoins", envies: "envies" }[action.role] || "non affecté");
      break;
    }
    case "epargne-avant": {  // « Épargne d'abord » : montant mensuel mis de côté en premier, daté
      cfg.epargneAvant = ((cfg.epargneAvant || []).filter((h) => h.depuis !== action.depuis)).concat({ depuis: action.depuis, montant: action.montant, t: action.t || null }).sort((a, b) => a.depuis.localeCompare(b.depuis));
      ent.resume = "Épargne d'abord : " + (action.montant / 100).toFixed(2).replace(".", ",") + " € par mois à partir de " + action.depuis;
      break;
    }
    case "objectif-supprimer": {
      const o = (cfg.objectifs || []).find((x) => x.id === action.objectifId);
      cfg.objectifs = (cfg.objectifs || []).filter((x) => x.id !== action.objectifId);
      ent.resume = "Objectif supprimé : " + (o ? o.nom : action.objectifId);
      break;
    }
    case "profil": {
      cfg.profilsLibres = (cfg.profilsLibres || []).filter((p) => p.id !== action.profil.id).concat(action.profil);
      ent.resume = "Format de fichier enregistré : " + action.profil.nom;
      break;
    }
    default:
      ent.resume = "Action inconnue : " + action.type;
  }
  toucher(etat);
  if (action.id && action.type !== "import-apercu" && !etat.journal.some((j) => j.id === action.id)) etat.journal.push(ent);
  return out;
};

/** Objectifs d'épargne (spec 7.15). Le montant affecté est saisi par l'utilisateur, rattaché ou non à un compte.
 *  Effort mensuel théorique = reste ÷ mois restants (mois entamé compté). Si la somme affectée sur un compte dépasse
 *  son solde, ou si le total affecté dépasse l'épargne suivie, le même capital sert à plusieurs objectifs : c'est signalé. */
M.objectifs = function (etat, auj) {
  const liste = (etat.config.objectifs || []).map((o) => {
    const reste = Math.max(0, o.cible - (o.affecte || 0));
    let mois = null;
    if (o.echeance) {
      const [a, m] = auj.split("-").map(Number), [ea, em, ej] = o.echeance.split("-").map(Number);
      mois = (ea - a) * 12 + (em - m) + (ej >= Number(auj.slice(8, 10)) ? 1 : 0);
    }
    const atteint = (o.affecte || 0) >= o.cible;
    const depasse = !atteint && o.echeance && o.echeance < auj;
    return { ...o, affecte: o.affecte || 0, reste, progression: o.cible > 0 ? Math.min(1, (o.affecte || 0) / o.cible) : 0,
      moisRestants: mois, effortMensuel: !atteint && mois && mois > 0 ? Math.ceil(reste / mois) : null, atteint, depasse };
  });
  const parCompte = {};
  for (const o of liste) if (o.compte) (parCompte[o.compte] ||= []).push(o);
  const alertes = [];
  for (const [compte, os] of Object.entries(parCompte)) {
    const s = M.solde(etat, compte, auj), somme = os.reduce((t, o) => t + o.affecte, 0);
    if (s && s.montant != null && somme > s.montant) alertes.push({ compte, somme, solde: s.montant, exces: somme - s.montant, objectifs: os.map((o) => o.id) });
  }
  const epargne = etat.config.comptes.filter((c) => c.type === "epargne").map((c) => M.solde(etat, c.id, auj)).filter((s) => s && s.montant != null);
  const totalEpargne = epargne.length ? epargne.reduce((t, s) => t + s.montant, 0) : null;
  const totalAffecte = liste.reduce((t, o) => t + o.affecte, 0);
  return { liste, alertes, totalAffecte, totalEpargne, horsCompte: totalEpargne != null && totalAffecte > totalEpargne ? totalAffecte - totalEpargne : 0 };
};

/** Solde calculé à une date, à partir de la référence précédente (pour repérer un écart avec un relevé). */
M.soldeAu = function (etat, compteId, date, sauf, inclutJour = true) {
  const ref = etat.config.soldes.filter((s) => s.compte === compteId && s.date < date && (!sauf || s.import !== sauf)).sort(ordreRefs).at(-1);
  if (!ref) return null;
  const debut = ref.inclutJour === false ? (o) => o.dateValeur >= ref.date : (o) => o.dateValeur > ref.date;
  const fin = inclutJour ? (o) => o.dateValeur <= date : (o) => o.dateValeur < date;
  return ref.montant + Object.values(etat.operations).filter((o) => o.compte === compteId && debut(o) && fin(o)).reduce((t, o) => t + o.montant, 0);
};

/** Applique une règle aux opérations déjà importées (jamais aux corrections manuelles ni aux virements liés). */
M.appliquerRegle = function (etat, idRegle) {
  const r = etat.config.regles.find((x) => x.id === idRegle);
  if (!r) return [];
  const ids = [];
  for (const o of Object.values(etat.operations)) {
    if (o.source === "manuel" || o.lien || !M.regleCorrespond(o, r)) continue;
    o.categorie = r.action.categorie; o.source = "regle:" + r.id; o.aValider = false;
    o.nature = r.action.nature || M.natureDe(etat, r.action.categorie);
    if (r.action.commercant) o.commercant = r.action.commercant;
    ids.push(o.id);
  }
  return ids;
};
/** Opérations qu'une règle toucherait si on l'appliquait maintenant (aperçu). */
M.operationsCibles = (etat, regle) => Object.values(etat.operations).filter((o) => o.source !== "manuel" && !o.lien && M.regleCorrespond(o, regle));

const NOMS_CHAMPS = { libelle: "libellé", commercant: "commerçant", type: "type", compte: "compte", montant: "montant", sens: "sens" };
const NOMS_OPS = { contient: "contient", commence: "commence par", egal: "est", mot: "contient le mot", regex: "correspond à", entre: "entre" };
M.decrireRegle = function (etat, r) {
  const conds = r.conditions.map((c) => {
    if (c.champ === "sens") return c.valeur === "debit" ? "dépense" : "rentrée d'argent";
    if (c.champ === "compte") return "compte " + (M.compte(etat, c.valeur)?.nom || c.valeur);
    if (c.op === "entre") return `montant entre ${c.valeur} et ${c.valeur2} €`;
    return `${NOMS_CHAMPS[c.champ]} ${NOMS_OPS[c.op]} « ${String(c.valeur).trim()} »`;
  }).join(" et ");
  return conds + " → " + resumeCategorie(etat, r.action.categorie);
};

/** Règle proposée après une correction manuelle : « commerçant contient X » (+ sens). */
M.proposerRegle = function (op, categorie) {
  const mot = normaliser(op.commercant).split(" ").filter((m) => m.length > 1 && !/^\d+$/.test(m)).slice(0, 3).join(" ");
  return {
    id: "regle_" + empreinte(mot + categorie + Date.now()),
    nom: "",
    conditions: [{ champ: "commercant", op: "contient", valeur: mot || normaliser(op.libelle).slice(0, 24) },
      { champ: "sens", op: "egal", valeur: op.montant < 0 ? "debit" : "credit" }],
    action: { categorie }, priorite: 50, active: true, origine: "correction", creeeDepuis: op.id,
  };
};

/* ---------------------------------------------------------------- Recherche et filtres */
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
/** Transforme une recherche (« uber >20 oct revolut ») en filtre. Tous les mots doivent correspondre. */
M.compilerRecherche = function (etat, requete) {
  const mots = normaliser(String(requete).replace(/(\d),(\d)/g, "$1.$2").replace(/([<>]=?)\s+/g, "$1"))
    .length ? String(requete).toLowerCase().replace(/(\d),(\d)/g, "$1.$2").split(/\s+/).filter(Boolean) : [];
  const tests = [];
  const cats = etat.config.categories, grps = etat.config.groupes, comptes = etat.config.comptes, banques = etat.config.banques;
  for (let i = 0; i < mots.length; i++) {
    const brut = mots[i], m = normaliser(brut);
    let r;
    if (brut.startsWith("#") && M.nettoyerTags([brut]).length) { const t = M.nettoyerTags([brut])[0]; tests.push((o) => (o.tags || []).includes(t)); }
    else if ((r = brut.match(/^([<>]=?)(\d+(?:\.\d+)?)$/))) {
      const v = Math.round(Number(r[2]) * 100), op = r[1];
      tests.push((o) => { const a = Math.abs(o.montant); return op === ">" ? a > v : op === ">=" ? a >= v : op === "<" ? a < v : a <= v; });
    } else if ((r = brut.match(/^-?(\d+)(?:\.(\d{1,2}))?€?$/)) && (r[2] || Number(r[1]) < 10000) && !/^\d{4}$/.test(brut)) {
      const v = Math.round(Number(r[1] + "." + (r[2] || "0")) * 100);
      const entier = !r[2];
      tests.push((o) => { const a = Math.abs(o.montant); return entier ? Math.floor(a / 100) === v / 100 || normaliser(o.libelle).includes(m) : a === v; });
    } else if ((r = brut.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
      const j = r[1].padStart(2, "0"), mo = r[2].padStart(2, "0"), a = r[3] ? (r[3].length === 2 ? "20" + r[3] : r[3]) : null;
      tests.push((o) => o.dateValeur.slice(5) === `${mo}-${j}` && (!a || o.dateValeur.startsWith(a)));
    } else if (/^\d{4}$/.test(brut)) {
      tests.push((o) => o.dateValeur.startsWith(brut) || normaliser(o.libelle).includes(brut));
    } else if (m.length >= 3 && MOIS.some((x) => x.startsWith(m))) {
      const n = String(MOIS.findIndex((x) => x.startsWith(m)) + 1).padStart(2, "0");
      tests.push((o) => o.dateValeur.slice(5, 7) === n || normaliser(o.commercant).includes(m));
    } else if (m === "a" && normaliser(mots[i + 1] || "") === "valider") { i++; tests.push((o) => o.aValider); }
    else if (m === "valider" || m === "avalider") tests.push((o) => o.aValider);
    else if (m === "non" && normaliser(mots[i + 1] || "").startsWith("class")) { i++; tests.push((o) => !o.categorie); }
    else if (m === "interne" || m === "internes") tests.push((o) => M.natureOp(etat, o) === "interne");
    else if (m === "rapprocher") tests.push((o) => M.natureOp(etat, o) === "rapprocher");
    else if (m) {
      const idsCats = new Set(cats.filter((c) => normaliser(c.nom).includes(m)).map((c) => c.id));
      for (const c of cats) if (c.parent && idsCats.has(c.parent)) idsCats.add(c.id);
      const idsGrps = new Set(grps.filter((g) => normaliser(g.nom).includes(m)).map((g) => g.id));
      const idsComptes = new Set(comptes.filter((c) => normaliser(c.nom).includes(m) || banques.some((b) => b.id === c.banque && normaliser(b.nom).includes(m))).map((c) => c.id));
      tests.push((o) => normaliser(o.libelle).includes(m) || normaliser(o.commercant).includes(m) || normaliser(o.note).includes(m)
        || idsCats.has(o.categorie) || (o.categorie && idsGrps.has(M.categorie(etat, o.categorie)?.groupe)) || idsComptes.has(o.compte));
    }
  }
  return (o) => tests.every((t) => t(o));
};

/** Bornes d'une période nommée. */
M.periode = function (nom, aujourdhui, du, au) {
  const [a, m] = aujourdhui.split("-").map(Number);
  const debutMois = (an, mo) => `${an + Math.floor((mo - 1) / 12)}-${String(((mo - 1) % 12 + 12) % 12 + 1).padStart(2, "0")}-01`;
  const finMois = (an, mo) => { const d = new Date(Date.UTC(an, mo, 0)); return d.toISOString().slice(0, 10); };
  switch (nom) {
    case "mois": return { du: debutMois(a, m), au: finMois(a, m) };
    case "mois-1": { const d = new Date(Date.UTC(a, m - 2, 1)); return { du: d.toISOString().slice(0, 10), au: finMois(d.getUTCFullYear(), d.getUTCMonth() + 1) }; }
    case "3mois": { const d = new Date(Date.UTC(a, m - 3, 1)); return { du: d.toISOString().slice(0, 10), au: finMois(a, m) }; }
    case "annee": return { du: `${a}-01-01`, au: `${a}-12-31` };
    case "perso": return { du: du || "0000-01-01", au: au || "9999-12-31" };
    default: return { du: "0000-01-01", au: "9999-12-31" };
  }
};

/* ---------------------------------------------------------------- Calculs : le seul module qui produit des chiffres */
// Toutes les vues lisent leurs chiffres ici (contrat, section 5). Chaque indicateur renvoie { valeur, ids } :
// la valeur en centimes et la liste exacte des opérations qui la composent, pour « justifier » chaque nombre.

const reglages = (etat) => ({ ...M.reglagesParDefaut(), ...(etat.config.reglages || {}) });
M.reglages = reglages;

/** Date qui range l'opération dans un mois (C5, C6) : date de débit ; un salaire versé à partir du seuil (25 par
 *  défaut) compte pour le mois suivant ; un rattachement choisi à la main l'emporte. Ne touche jamais les soldes. */
M.dateRattachement = function (etat, o) {
  if (o.moisForce) return o.moisForce + "-01";
  const d = o.dateValeur || o.date;
  if (o.categorie === ID_CATEGORIE.salaire && o.montant > 0 && Number(d.slice(8, 10)) >= reglages(etat).seuilSalaire) {
    const [a, m] = d.split("-").map(Number);
    return new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  }
  return d;
};
M.moisDe = (etat, o) => M.dateRattachement(etat, o).slice(0, 7);
/** Le rattachement diffère-t-il du mois de débit ? (pour afficher « compté en novembre ») */
M.decale = (etat, o) => M.moisDe(etat, o) !== (o.dateValeur || o.date).slice(0, 7);

/** Nature d'une opération (contrat, section 3). Exactement une parmi : depense, remboursement, revenu, interne,
 *  rapprocher (virement sans contrepartie), hors (vers un compte à moi non suivi). Calculée, jamais devinée ailleurs. */
M.natureOp = function (etat, o) {
  if (o.lien) return "interne";
  const type = o.categorie ? M.natureDe(etat, o.categorie) : null;
  if (o.categorie === ID_CATEGORIE.nonSuivi) return "hors";
  if (type === "interne") return o.source === "manuel" ? "interne" : "rapprocher";
  if (type === "depense") return o.montant < 0 ? "depense" : "remboursement";
  if (type === "revenu") return "revenu";
  if (o.source !== "manuel" && indiceInterne(o)) return "rapprocher";  // C14
  return o.montant < 0 ? "depense" : "revenu";  // non classée : comptée, et signalée « à vérifier »
};
M.aRapprocher = (etat, o) => M.natureOp(etat, o) === "rapprocher";

const seau = () => ({ valeur: 0, ids: [] });
const verser = (b, o, v) => { b.valeur += v; b.ids.push(o.id); };

/** Indicateurs d'un ensemble d'opérations (déjà filtré sur la période par M.moisDe). Montants en centimes. */
M.indicateurs = function (etat, ops) {
  const r = {
    depenses: seau(), remboursements: seau(), revenus: seau(), salaire: seau(), interets: seau(), aide: seau(), autresRevenus: seau(),
    misDeCote: seau(), internes: seau(), aRapprocher: { ...seau(), nombre: 0 }, horsPerimetre: seau(), aVerifier: { ...seau(), nombre: 0 },
    nonClassees: { ...seau(), nombre: 0 }, parGroupe: {}, parCategorie: {}, revenusParCategorie: {},
  };
  const epargne = new Set(etat.config.comptes.filter((c) => c.type === "epargne").map((c) => c.id));
  for (const o of ops) {
    const n = M.natureOp(etat, o);
    if (epargne.has(o.compte)) verser(r.misDeCote, o, o.montant);
    if (n === "depense" || n === "remboursement") {
      const v = -o.montant;  // une dépense est positive, un remboursement la diminue
      verser(r.depenses, o, v);
      if (n === "remboursement") verser(r.remboursements, o, o.montant);
      const c = o.categorie ? M.categorie(etat, o.categorie) : null;
      const g = c ? c.groupe : "_aucun", k = o.categorie || "_aucune";
      verser(r.parGroupe[g] ||= seau(), o, v);
      verser(r.parCategorie[k] ||= seau(), o, v);
    } else if (n === "revenu") {
      verser(r.revenus, o, o.montant);
      const k = o.categorie || "_aucune";
      verser(r.revenusParCategorie[k] ||= seau(), o, o.montant);
      if (o.categorie === ID_CATEGORIE.salaire) verser(r.salaire, o, o.montant);
      else if (o.categorie === ID_CATEGORIE.interets) verser(r.interets, o, o.montant);
      else if (o.categorie === ID_CATEGORIE.aide) verser(r.aide, o, o.montant);
      else verser(r.autresRevenus, o, o.montant);
    } else if (n === "interne") verser(r.internes, o, o.montant);
    else if (n === "rapprocher") { verser(r.aRapprocher, o, o.montant); r.aRapprocher.nombre++; }
    else if (n === "hors") verser(r.horsPerimetre, o, o.montant);
    if (!o.categorie && !o.lien && n !== "rapprocher") { verser(r.nonClassees, o, o.montant); r.nonClassees.nombre++; }
    if ((o.aValider || o.doublonPossible) && n !== "rapprocher") { verser(r.aVerifier, o, Math.abs(o.montant)); r.aVerifier.nombre++; }
  }
  r.resultat = { valeur: r.revenus.valeur - r.depenses.valeur, ids: [...r.revenus.ids, ...r.depenses.ids] };
  r.tauxEpargne = { valeur: r.revenus.valeur > 0 ? r.resultat.valeur / r.revenus.valeur : null, ids: r.resultat.ids };
  return r;
};

/** Opérations rattachées à une période (bornes incluses, dates ISO). */
M.opsPeriode = (etat, ops, du, au) => ops.filter((o) => { const d = M.dateRattachement(etat, o); return d >= du && d <= au; });

/** Compatibilité : ancien format des totaux, dérivé des indicateurs (mêmes chiffres partout). */
M.totaux = function (etat, ops) {
  const r = M.indicateurs(etat, ops);
  const plat = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.valeur]));
  return { depenses: r.depenses.valeur, revenus: r.revenus.valeur, epargne: r.misDeCote.valeur, parGroupe: plat(r.parGroupe),
    parCategorie: { ...plat(r.parCategorie), ...plat(r.revenusParCategorie) }, nonClassees: r.nonClassees.nombre, salaire: r.salaire.valeur };
};

/** Dépenses et revenus mois par mois, par mois de rattachement, avec les mêmes formules que M.indicateurs. */
M.parMois = function (etat, ops, nbMois, aujourdhui) {
  const fin = aujourdhui.slice(0, 7);
  const [a, m] = fin.split("-").map(Number);
  const mois = [];
  for (let i = nbMois - 1; i >= 0; i--) { const d = new Date(Date.UTC(a, m - 1 - i, 1)); mois.push(d.toISOString().slice(0, 7)); }
  const groupes = new Map(mois.map((mo) => [mo, []]));
  for (const o of ops) groupes.get(M.moisDe(etat, o))?.push(o);
  return mois.map((mo) => {
    const r = M.indicateurs(etat, groupes.get(mo));
    return { mois: mo, depenses: r.depenses.valeur, revenus: r.revenus.valeur, resultat: r.resultat.valeur, misDeCote: r.misDeCote.valeur };
  });
};

/** Catégories les plus utilisées (pour le haut du sélecteur). */
M.categoriesFrequentes = function (etat, n = 5) {
  const compte = {};
  for (const o of Object.values(etat.operations)) if (o.categorie && o.source === "manuel") compte[o.categorie] = (compte[o.categorie] || 0) + 3;
  for (const o of Object.values(etat.operations)) if (o.categorie) compte[o.categorie] = (compte[o.categorie] || 0) + 1;
  return Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([id]) => id)
    .filter((id) => { const c = M.categorie(etat, id); return c && !c.masquee && !c.archivee; }).slice(0, n);
};

/** Recherche dans les catégories (sans accents, aussi par nom de groupe). */
M.chercherCategories = function (etat, texte, { inclureMasquees = false } = {}) {
  const q = normaliser(texte);
  const res = [];
  const groupes = [...etat.config.groupes].filter((g) => !g.archive && (inclureMasquees || !g.masque)).sort((a, b) => a.ordre - b.ordre);
  for (const g of groupes) {
    const cats = etat.config.categories.filter((c) => c.groupe === g.id && !c.archivee && (inclureMasquees || !c.masquee)).sort((a, b) => a.ordre - b.ordre);
    const groupeOk = q && normaliser(g.nom).includes(q);
    const trouvees = q ? cats.filter((c) => groupeOk || normaliser(c.nom).includes(q) || normaliser(c.nom).split(" ").some((m) => m.startsWith(q))) : cats;
    if (trouvees.length) res.push({ groupe: g, categories: trouvees });
  }
  return res;
};

/* ---------------------------------------------------------------- Stockage : découpage en fichiers */
/** Découpe l'état en fichiers du coffre : config, imports, journal, opérations par année. */
M.versFichiers = function (etat) {
  const fichiers = {
    "config.json": { version: VERSION, config: etat.config },
    "imports.json": { version: VERSION, imports: etat.imports },
    "journal.json": { version: VERSION, journal: etat.journal.slice(-5000) },
  };
  const parAn = {};
  for (const o of Object.values(etat.operations)) (parAn[o.date.slice(0, 4)] ||= []).push(o);
  for (const [an, ops] of Object.entries(parAn)) fichiers[`operations-${an}.json`] = { version: VERSION, operations: ops.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)) };
  return fichiers;
};
M.depuisFichiers = function (fichiers) {
  const etat = M.etatVide();
  if (fichiers["config.json"]) etat.config = { ...M.configParDefaut(), ...fichiers["config.json"].config };
  if (fichiers["imports.json"]) etat.imports = fichiers["imports.json"].imports || [];
  if (fichiers["journal.json"]) etat.journal = fichiers["journal.json"].journal || [];
  for (const [nom, f] of Object.entries(fichiers)) if (/^operations-\d{4}\.json$/.test(nom)) for (const o of f.operations || []) etat.operations[o.id] = o;
  if (fichiers["config.json"] && (fichiers["config.json"].version || 1) < VERSION) M.migrer(etat);
  toucher(etat);
  return etat;
};

/** Migration 1 → 2, sans aucune suppression : catégories par défaut manquantes ajoutées, provenance initialisée,
 *  réglages par défaut, règles rejouées sur les opérations non corrigées à la main. Le coffre garde une copie
 *  de la version 1 (PloutosCoffre) avant le premier envoi. Idempotente. */
M.migrer = function (etat) {
  const cfg = etat.config, def = M.configParDefaut();
  for (const g of def.groupes) if (!cfg.groupes.some((x) => x.id === g.id)) cfg.groupes.push({ ...g, ordre: cfg.groupes.length });
  for (const c of def.categories) if (!cfg.categories.some((x) => x.id === c.id)) cfg.categories.push(c);
  cfg.reglages = { ...M.reglagesParDefaut(), ...(cfg.reglages || {}) };
  for (const o of Object.values(etat.operations)) o.imports = provenances(o);
  toucher(etat);
  const rs = M.reglesActives(cfg);
  for (const o of Object.values(etat.operations)) classer(etat, o, rs);
  M.detecterReprises(etat);
  cfg.version = VERSION;
  toucher(etat);
  return etat;
};

/** Export lisible dans Excel : une ligne par opération, séparateur point-virgule, virgule décimale. */
M.exporterCsv = function (etat, ops) {
  const q = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  const lignes = [["Date", "Date de valeur", "Compte", "Commerçant", "Libellé d'origine", "Montant", "Nature", "Groupe", "Catégorie", "Classement", "Note"].map(q).join(";")];
  for (const o of ops) {
    const c = M.categorie(etat, o.categorie), g = c && M.groupe(etat, c.groupe);
    lignes.push([o.date, o.dateValeur, M.compte(etat, o.compte)?.nom || o.compte, o.commercant, o.libelle, (o.montant / 100).toFixed(2).replace(".", ","),
      o.nature, g?.nom || "", c?.nom || "", o.source, o.note].map(q).join(";"));
  }
  return "﻿" + lignes.join("\r\n");
};

/* ---------------------------------------------------------------- Récurrences (spec 7.12, 7.13, 7.19)
   Détection statistique, sans IA : même tiers (commerçant normalisé), même sens, au moins 3 occurrences sur 13 mois,
   intervalles réguliers. Chaque résultat dit pourquoi il a été retenu ; Louis confirme, corrige ou ignore. */
const FREQUENCES = [["hebdomadaire", 7, 2, 52], ["mensuelle", 30.4, 5, 12], ["bimestrielle", 61, 7, 6], ["trimestrielle", 91.3, 10, 4], ["semestrielle", 182.6, 15, 2], ["annuelle", 365.2, 20, 1]];
const mediane = (xs) => { const t = [...xs].sort((a, b) => a - b), m = t.length >> 1; return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
M.cleRecurrence = (o) => (o.montant < 0 ? "d:" : "c:") + normaliser(o.commercant || o.libelle);
M.recurrentes = function (etat, aujourdhui) {
  const auj = aujourdhui || new Date().toISOString().slice(0, 10);
  const borne = new Date(Date.parse(auj + "T00:00:00Z") - 396 * 864e5).toISOString().slice(0, 10);
  const choix = etat.config.recurrences || {};
  const groupes = new Map();
  for (const o of Object.values(etat.operations)) {
    const nature = M.natureOp(etat, o);
    if (o.dateValeur < borne || !["depense", "revenu"].includes(nature) || !(o.commercant || o.libelle)) continue;
    const k = M.cleRecurrence(o);
    (groupes.get(k) || groupes.set(k, []).get(k)).push(o);
  }
  const res = [];
  for (const [cle, ops0] of groupes) {
    const ops = ops0.sort((a, b) => a.dateValeur.localeCompare(b.dateValeur));
    if (ops.length < 3) continue;
    const ecarts = ops.slice(1).map((o, i) => jours(o.dateValeur) - jours(ops[i].dateValeur)).filter((e) => e > 0);
    if (ecarts.length < 2) continue;
    const med = mediane(ecarts);
    const freq = FREQUENCES.find(([, j, tol]) => Math.abs(med - j) <= tol);
    if (!freq) continue;
    const reguliers = ecarts.filter((e) => Math.abs(e - freq[1]) <= freq[2]).length / ecarts.length;
    if (reguliers < 0.6) continue;
    const montants = ops.map((o) => Math.abs(o.montant)), moyen = montants.reduce((t, x) => t + x, 0) / montants.length;
    const ecartType = Math.sqrt(montants.reduce((t, x) => t + (x - moyen) ** 2, 0) / montants.length), cv = moyen ? ecartType / moyen : 0;
    const derniere = ops[ops.length - 1], premiere = ops[0];
    const prochaine = new Date(Date.parse(derniere.dateValeur + "T00:00:00Z") + Math.round(freq[1]) * 864e5).toISOString().slice(0, 10);
    const enRetard = jours(auj) - jours(derniere.dateValeur) > freq[1] + 2 * freq[2];
    const confiance = reguliers >= 0.85 && ops.length >= 4 && cv < 0.15 ? "forte" : "moyenne";
    const cats = {};
    for (const o of ops) if (o.categorie) cats[o.categorie] = (cats[o.categorie] || 0) + 1;
    const categorie = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    const statut = choix[cle] && choix[cle].statut || null;
    // Variation : dernier montant face à la médiane des précédents ; « hausse » seulement si le prix était stable avant.
    const cvDe = (xs) => { const m = xs.reduce((t, x) => t + x, 0) / xs.length; return m ? Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / xs.length) / m : 0; };
    const dernierM = Math.abs(derniere.montant), anciens = montants.slice(0, -1).filter((x) => Math.abs(x - dernierM) > 0.02 * dernierM);
    const medAvant = anciens.length ? mediane(anciens) : dernierM;
    const variation = dernierM - medAvant;
    const stableRecent = cvDe(montants.slice(-2)) < 0.02 && cv < 0.25;  // prix identique aux 2 dernières fois (après une hausse aussi)
    res.push({
      cle, tiers: derniere.commercant || derniere.libelle, sens: derniere.montant < 0 ? "debit" : "credit",
      frequence: freq[0], intervalle: Math.round(med), occurrences: ops.length, ids: ops.map((o) => o.id),
      montantMoyen: Math.round(moyen), dernierMontant: Math.abs(derniere.montant), premierMontant: Math.abs(premiere.montant),
      variation, hausse: variation > 0 && anciens.length >= 2 && cvDe(anciens.slice(-6)) < 0.05,
      derniere: derniere.dateValeur, premiere: premiere.dateValeur, prochaine, prochaineEstimee: true, enRetard,
      coutAnnuel: Math.round(moyen * freq[3]), categorie: categorie ? categorie[0] : null,
      confiance, statut,
      abonnement: statut === "abonnement" || statut === "resiliee" || (statut == null && derniere.montant < 0 && stableRecent && ["mensuelle", "annuelle", "trimestrielle"].includes(freq[0])),
      justification: ops.length + " opérations du " + premiere.dateValeur + " au " + derniere.dateValeur + ", intervalle médian " + Math.round(med) + " j (" + Math.round(reguliers * 100) + " % des intervalles réguliers), montant " + (cv < 0.05 ? "stable" : "variable (écart type " + Math.round(cv * 100) + " % de la moyenne)") + ".",
    });
  }
  // Un abonnement se compte à son prix actuel (dernier montant), le reste à la moyenne.
  for (const r of res) if (r.abonnement) { r.montantRetenu = r.dernierMontant; r.coutAnnuel = Math.round(r.dernierMontant * FREQUENCES.find((f) => f[0] === r.frequence)[3]); } else r.montantRetenu = r.montantMoyen;
  return res.filter((r) => r.statut !== "ignoree").sort((a, b) => b.coutAnnuel - a.coutAnnuel);
};
/** Échéances à venir (estimées) des récurrences, hors abonnements résiliés et récurrences en retard. */
M.echeances = function (etat, aujourdhui, horizon = 45) {
  const auj = aujourdhui || new Date().toISOString().slice(0, 10);
  const fin = new Date(Date.parse(auj + "T00:00:00Z") + horizon * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const r of M.recurrentes(etat, auj)) {
    if (r.statut === "resiliee" || r.enRetard) continue;
    let d = r.prochaine;
    const pas = Math.round(FREQUENCES.find((f) => f[0] === r.frequence)[1]);
    while (d < auj) d = new Date(Date.parse(d + "T00:00:00Z") + pas * 864e5).toISOString().slice(0, 10);
    for (; d <= fin; d = new Date(Date.parse(d + "T00:00:00Z") + pas * 864e5).toISOString().slice(0, 10))
      out.push({ date: d, tiers: r.tiers, montant: (r.sens === "debit" ? -1 : 1) * r.montantRetenu, frequence: r.frequence, abonnement: r.abonnement, estimee: true, cle: r.cle });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
};

/** Prévision de trésorerie (spec 7.11) sur les comptes courants, à 30, 60 et 90 jours.
 *  Quatre natures de flux, jamais mélangées : confirmé (dépense ou rentrée programmée à la main), attendu (récurrence
 *  confirmée, abonnement ou confiance forte), estimé (autre récurrence détectée), hypothèse (réglages : dépenses
 *  courantes moyennes, épargne prévue des objectifs). Le point de départ est la somme des soldes connus des comptes courants. */
const plusJours = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
M.hypothesesParDefaut = () => ({ depensesCourantes: "moyenne", montantMensuel: null, epargneObjectifs: false });
M.prevision = function (etat, auj, horizon = 90) {
  const cfg = etat.config, hyp = { ...M.hypothesesParDefaut(), ...(cfg.hypotheses || {}) };
  const courants = cfg.comptes.filter((c) => c.type !== "epargne" && !c.archive);
  const soldes = courants.map((c) => ({ compte: c, solde: M.solde(etat, c.id, auj) }));
  const connus = soldes.filter((x) => x.solde && x.solde.montant != null);
  const depart = connus.length ? connus.reduce((t, x) => t + x.solde.montant, 0) : null;
  const fin = plusJours(auj, horizon), flux = [];
  for (const p of cfg.programmes || []) if (p.date > auj && p.date <= fin) flux.push({ date: p.date, libelle: p.libelle, montant: p.montant, nature: "confirme", id: p.id });
  const recs = M.recurrentes(etat, auj), parCle = Object.fromEntries(recs.map((r) => [r.cle, r]));
  for (const e of M.echeances(etat, auj, horizon)) {
    if (e.date <= auj) continue;
    const r = parCle[e.cle], sur = r && (r.statut === "confirmee" || r.abonnement || r.confiance === "forte");
    flux.push({ date: e.date, libelle: e.tiers, montant: e.montant, nature: sur ? "attendu" : "estime", cle: e.cle });
  }
  // Hypothèse : dépenses courantes (hors récurrences détectées), moyenne des 90 derniers jours ou montant choisi.
  let parJour = 0, baseHypothese = null;
  if (hyp.depensesCourantes === "moyenne") {
    const cles = new Set(recs.filter((r) => r.statut !== "ignoree").map((r) => r.cle)), du = plusJours(auj, -90);
    const ops = Object.values(etat.operations).filter((o) => o.dateValeur >= du && o.dateValeur < auj && M.natureOp(etat, o) === "depense" && !cles.has(M.cleRecurrence(o)));
    const total = ops.reduce((t, o) => t - o.montant, 0);
    parJour = ops.length ? total / 90 : 0;
    baseHypothese = { type: "moyenne", total, jours: 90, nombre: ops.length, ids: ops.map((o) => o.id) };
  } else if (hyp.depensesCourantes === "montant" && hyp.montantMensuel != null) {
    parJour = hyp.montantMensuel * 12 / 365;
    baseHypothese = { type: "montant", mensuel: hyp.montantMensuel };
  }
  if (parJour > 0) for (let k = 7; k <= horizon; k += 7) flux.push({ date: plusJours(auj, k), libelle: "Dépenses courantes de la semaine", montant: -Math.round(parJour * 7), nature: "hypothese" });
  if (hyp.epargneObjectifs) for (const o of M.objectifs(etat, auj).liste) if (o.effortMensuel) {
    const [a, m] = auj.split("-").map(Number);
    for (let i = 1; i <= 3; i++) { const d = new Date(Date.UTC(a, m - 1 + i, 1)).toISOString().slice(0, 10); if (d <= fin && (!o.echeance || d <= o.echeance)) flux.push({ date: d, libelle: "Épargne prévue · " + o.nom, montant: -o.effortMensuel, nature: "hypothese" }); }
  }
  flux.sort((a, b) => a.date.localeCompare(b.date) || a.montant - b.montant);
  const courbe = [];
  let solde = depart, i = 0, min = null;
  for (let k = 0; k <= horizon; k++) {
    const d = plusJours(auj, k);
    while (i < flux.length && flux[i].date <= d) { if (solde != null) solde += flux[i].montant; i++; }
    courbe.push({ date: d, montant: solde });
    if (solde != null && (!min || solde < min.montant)) min = { date: d, montant: solde };
  }
  const somme = (nature, j) => flux.filter((f) => f.nature === nature && f.date <= plusJours(auj, j)).reduce((t, f) => t + f.montant, 0);
  const paliers = [30, 60, 90].filter((j) => j <= horizon).map((j) => ({ jours: j, date: plusJours(auj, j), solde: courbe[j].montant,
    confirme: somme("confirme", j), attendu: somme("attendu", j), estime: somme("estime", j), hypothese: somme("hypothese", j) }));
  return { depart, comptes: soldes, complet: connus.length === courants.length, flux, courbe, paliers, minimum: min, hypotheses: hyp, baseHypothese,
    statut: soldes.reduce((pire, x) => (x.solde && RANG_STATUT[x.solde.statut] > RANG_STATUT[pire] ? x.solde.statut : pire), "atteste") };
};

/** Revue financière (spec 7.20) : une période (semaine, mois, trimestre, année) comparée à la précédente de même durée.
 *  Tous les chiffres viennent de M.indicateurs (mêmes formules partout) ; les anomalies sont des faits vérifiables. */
/** Budgets (spec 7.6, 7.7). Un budget vise une catégorie ou un groupe de dépenses. Son montant mensuel a un historique :
 *  un changement vaut à partir d'un mois, le passé n'est jamais réécrit ; un montant null arrête le budget à partir de ce mois.
 *  Méthodes : « categories » (budget classique, chaque mois repart de son montant) et « enveloppes » (ce qui n'est pas
 *  consommé un mois passe au mois suivant, un dépassement ne se reporte pas). L'historique des méthodes est gardé.
 *  Une catégorie qui a son propre budget sort du budget de son groupe : une dépense n'est jamais comptée deux fois. */
const moisPlus = (m, n) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
M.METHODES_BUDGET = { categories: "Par catégorie", enveloppes: "Enveloppes", "503020": "50/30/20", zero: "Base zéro", epargne: "Épargne d'abord" };
M.ORDRE_METHODES = ["categories", "enveloppes", "503020", "zero", "epargne"];  // « 503020 » serait sinon listé en premier
const parDepuis = (a, b) => a.depuis.localeCompare(b.depuis);
M.methodeBudget = function (etat, mois) {
  let m = "categories";
  for (const x of [...(etat.config.methodesBudget || [])].sort(parDepuis)) if (x.depuis <= mois) m = x.methode;
  return m;
};
M.montantBudget = function (b, mois) {
  let v = null;
  for (const h of [...(b.historique || [])].sort(parDepuis)) if (h.depuis <= mois) v = h.montant;
  return v;
};
M.budgetMois = function (etat, mois) {
  const ops = Object.values(etat.operations), budgets = etat.config.budgets || [];
  const cache = {};
  const ind = (m) => cache[m] ||= M.indicateurs(etat, ops.filter((o) => M.moisDe(etat, o) === m));
  const actifs = (m) => budgets.filter((b) => M.montantBudget(b, m) != null);
  const propres = (m) => new Set(actifs(m).filter((b) => b.niveau !== "groupe").map((b) => b.cible));
  const consomme = (b, m) => {
    const r = ind(m);
    const p = propres(m), out = { valeur: 0, ids: [] };
    if (b.niveau !== "groupe") {
      // Une catégorie compte aussi ses sous-catégories, sauf celles qui ont leur propre budget.
      for (const [k, x] of Object.entries(r.parCategorie)) {
        const c = M.categorie(etat, k);
        if (k === b.cible || (c && c.parent === b.cible && !p.has(k))) { out.valeur += x.valeur; out.ids.push(...x.ids); }
      }
      return out;
    }
    for (const [k, x] of Object.entries(r.parCategorie)) {
      const c = M.categorie(etat, k);
      if (c && c.groupe === b.cible && !p.has(k) && !(c.parent && p.has(c.parent))) { out.valeur += x.valeur; out.ids.push(...x.ids); }
    }
    return out;
  };
  const premiere = ops.reduce((x, o) => { const m = M.moisDe(etat, o); return m < x ? m : x; }, "9999-12");
  const methode = M.methodeBudget(etat, mois);
  const nomDe = (b) => b.niveau === "groupe" ? (M.groupe(etat, b.cible) || { nom: b.cible }).nom : (M.categorie(etat, b.cible) || { nom: b.cible }).nom;
  const lignes = actifs(mois).map((b) => {
    const montant = M.montantBudget(b, mois);
    let report = 0;
    if (methode === "enveloppes") {
      const debut = [...(b.historique || [])].sort(parDepuis)[0].depuis;
      let m = debut > premiere ? debut : premiere, garde = 0;
      while (m < mois && garde++ < 120) {
        const v = M.montantBudget(b, m);
        report = M.methodeBudget(etat, m) === "enveloppes" && v != null ? Math.max(0, report + v - consomme(b, m).valeur) : 0;
        m = moisPlus(m, 1);
      }
    }
    const c = consomme(b, mois), disponible = montant + report;
    return { id: b.id, cible: b.cible, niveau: b.niveau || "categorie", nom: nomDe(b), montant, report, disponible,
      depense: c.valeur, ids: c.ids, reste: disponible - c.valeur, depasse: c.valeur > disponible };
  }).sort((a, b) => b.disponible - a.disponible);
  const r = ind(mois), dansBudget = new Set(lignes.flatMap((l) => l.ids));
  const total = { budget: lignes.reduce((t, l) => t + l.disponible, 0), depense: lignes.reduce((t, l) => t + l.depense, 0) };
  total.reste = total.budget - total.depense;
  return { mois, methode, lignes, total, depensesMois: { valeur: r.depenses.valeur, ids: r.depenses.ids },
    horsBudget: { valeur: r.depenses.valeur - total.depense, ids: r.depenses.ids.filter((id) => !dansBudget.has(id)) },
    couvert: !ops.length || mois < premiere ? "aucun" : mois === premiere ? "partiel" : "complet", premiere: ops.length ? premiere : null };
};

/** Méthodes fondées sur les revenus du mois (spec 7.7). Revenus = M.indicateurs (salaire rattaché selon la règle du 25,
 *  aides, remboursements exclus). Sans revenu importé ce mois-là, rien n'est calculé : « non disponible », jamais 0.
 *  - 50/30/20 : besoins / envies / épargne en % des revenus ; les groupes de dépenses sont affectés à la main ;
 *    l'épargne réelle = versements vers les comptes d'épargne suivis.
 *  - Base zéro : revenus − (budgets du mois + épargne d'abord) = reste à affecter, qui doit tomber à 0.
 *  - Épargne d'abord : montant mis de côté en premier ; reste à dépenser = revenus − ce montant − dépenses. */
const valeurDatee = (hist, mois) => { let v = null; for (const h of [...(hist || [])].sort(parDepuis)) if (h.depuis <= mois) v = h; return v; };
M.REPARTITION_DEFAUT = { besoins: 50, envies: 30, epargne: 20 };
M.methodeRevenus = function (etat, mois) {
  const ops = Object.values(etat.operations), r = M.indicateurs(etat, ops.filter((o) => M.moisDe(etat, o) === mois));
  const b = M.budgetMois(etat, mois), rep = valeurDatee((etat.config.repartition || {}).historique, mois) || { ...M.REPARTITION_DEFAUT, depuis: null };
  const roles = (etat.config.repartition || {}).groupes || {}, eav = valeurDatee(etat.config.epargneAvant, mois);
  const revenus = r.revenus.valeur > 0 ? { valeur: r.revenus.valeur, ids: r.revenus.ids } : null;
  const seaux = { besoins: { valeur: 0, ids: [] }, envies: { valeur: 0, ids: [] }, nonAffecte: { valeur: 0, ids: [], groupes: [] } };
  for (const [g, x] of Object.entries(r.parGroupe)) {
    const role = roles[g], s2 = role === "besoins" || role === "envies" ? seaux[role] : seaux.nonAffecte;
    s2.valeur += x.valeur; s2.ids.push(...x.ids); if (s2 === seaux.nonAffecte && x.valeur) s2.groupes.push((M.groupe(etat, g) || { nom: g }).nom);
  }
  const epargneReelle = { valeur: r.misDeCote.valeur, ids: r.misDeCote.ids };
  const cible = (pct) => revenus ? Math.round(revenus.valeur * pct / 100) : null;
  const planifie = b.lignes.reduce((t, l) => t + l.montant, 0) + (eav && eav.montant ? eav.montant : 0);
  return {
    mois, revenus, couvert: b.couvert, repartition: rep, epargneAvant: eav ? eav.montant : null,
    regle: { besoins: { ...seaux.besoins, cible: cible(rep.besoins), pct: rep.besoins }, envies: { ...seaux.envies, cible: cible(rep.envies), pct: rep.envies },
      epargne: { ...epargneReelle, cible: cible(rep.epargne), pct: rep.epargne }, nonAffecte: seaux.nonAffecte },
    zero: { planifie, budgets: b.lignes.reduce((t, l) => t + l.montant, 0), aAffecter: revenus ? revenus.valeur - planifie : null },
    avant: { prevu: eav ? eav.montant : null, reel: epargneReelle, resteADepenser: revenus && eav ? revenus.valeur - eav.montant - r.depenses.valeur : null, depenses: r.depenses.valeur },
  };
};

M.bornesRevue = function (type, auj, decalage = 0) {
  const [a, m] = auj.split("-").map(Number), fin = (an, mo) => new Date(Date.UTC(an, mo, 0)).toISOString().slice(0, 10);
  if (type === "semaine") {
    const j = (new Date(auj + "T12:00:00Z").getUTCDay() + 6) % 7, lundi = plusJours(auj, -j + 7 * decalage);
    return { type, du: lundi, au: plusJours(lundi, 6) };
  }
  const pas = type === "mois" ? 1 : type === "trimestre" ? 3 : 12;
  const debutMois = type === "mois" ? m : type === "trimestre" ? Math.floor((m - 1) / 3) * 3 + 1 : 1;
  const d = new Date(Date.UTC(a, debutMois - 1 + pas * decalage, 1));
  return { type, du: d.toISOString().slice(0, 10), au: fin(d.getUTCFullYear(), d.getUTCMonth() + pas) };
};
M.revue = function (etat, type, auj, decalage = 0) {
  const ops = Object.values(etat.operations);
  const p = M.bornesRevue(type, auj, decalage), prec = M.bornesRevue(type, auj, decalage - 1);
  const r = M.indicateurs(etat, M.opsPeriode(etat, ops, p.du, p.au)), rp = M.indicateurs(etat, M.opsPeriode(etat, ops, prec.du, prec.au));
  const premiere = ops.reduce((x, o) => (o.dateValeur < x ? o.dateValeur : x), "9999-12-31");
  const groupes = [...new Set([...Object.keys(r.parGroupe), ...Object.keys(rp.parGroupe)])].map((g) => ({ groupe: g,
    valeur: (r.parGroupe[g] || { valeur: 0 }).valeur, precedent: (rp.parGroupe[g] || { valeur: 0 }).valeur, ids: (r.parGroupe[g] || { ids: [] }).ids }))
    .map((x) => ({ ...x, ecart: x.valeur - x.precedent })).sort((a, b) => b.valeur - a.valeur);
  // Charges récurrentes de la période : opérations des récurrences détectées (non ignorées).
  const recs = M.recurrentes(etat, p.au < auj ? p.au : auj).filter((x) => x.statut !== "ignoree" && x.sens === "debit");
  const cles = new Set(recs.map((x) => x.cle)), abos = new Set(recs.filter((x) => x.abonnement).map((x) => x.cle));
  const dansP = M.opsPeriode(etat, ops, p.du, p.au).filter((o) => o.montant < 0 && cles.has(M.cleRecurrence(o)));
  const charges = { total: -dansP.reduce((t2, o) => t2 + o.montant, 0), abonnements: -dansP.filter((o) => abos.has(M.cleRecurrence(o))).reduce((t2, o) => t2 + o.montant, 0), ids: dansP.map((o) => o.id),
    hausses: recs.filter((x) => x.hausse).map((x) => ({ tiers: x.tiers, variation: x.variation })) };
  // Anomalies à vérifier : faits, pas des jugements.
  const anomalies = [];
  if (r.aVerifier.nombre) anomalies.push({ type: "verifier", texte: r.aVerifier.nombre + " opération(s) à valider ou doublon(s) possible(s)", ids: r.aVerifier.ids });
  if (r.nonClassees.nombre) anomalies.push({ type: "classer", texte: r.nonClassees.nombre + " opération(s) non classée(s)", ids: r.nonClassees.ids });
  if (r.aRapprocher.nombre) anomalies.push({ type: "rapprocher", texte: r.aRapprocher.nombre + " virement(s) à rapprocher", ids: r.aRapprocher.ids });
  for (const c of M.controles(etat)) if (c.ecart && c.au >= p.du && c.au <= p.au) anomalies.push({ type: "ecart", texte: "Écart de solde de " + (c.ecart / 100).toFixed(2).replace(".", ",") + " € sur " + (M.compte(etat, c.compte) || { nom: c.compte }).nom + " au " + c.au, ids: c.ids });
  for (const h of charges.hausses) anomalies.push({ type: "hausse", texte: "Hausse de prix : " + h.tiers + " (+" + (h.variation / 100).toFixed(2).replace(".", ",") + " €)", ids: [] });
  // Dépenses inhabituelles : une opération plus de 3 fois la moyenne de sa catégorie sur les 12 mois précédents, au moins 100 €.
  const avant = M.opsPeriode(etat, ops, plusJours(p.du, -365), plusJours(p.du, -1)).filter((o) => M.natureOp(etat, o) === "depense");
  const moy = {};
  for (const o of avant) { const k = o.categorie || "_"; (moy[k] ||= { t: 0, n: 0 }); moy[k].t -= o.montant; moy[k].n++; }
  for (const o of M.opsPeriode(etat, ops, p.du, p.au)) {
    if (M.natureOp(etat, o) !== "depense" || -o.montant < 10000) continue;
    const m2 = moy[o.categorie || "_"];
    if (m2 && m2.n >= 3 && -o.montant > 3 * m2.t / m2.n) anomalies.push({ type: "inhabituel", texte: "Dépense inhabituelle : " + (o.commercant || o.libelle) + " " + (-o.montant / 100).toFixed(2).replace(".", ",") + " € (moyenne de la catégorie " + (m2.t / m2.n / 100).toFixed(2).replace(".", ",") + " €)", ids: [o.id] });
  }
  // Solde au matin d'une date (opérations de ce jour exclues), à partir de la dernière référence antérieure.
  const pat = (date) => { const x = etat.config.comptes.filter((c) => !c.archive).map((c) => M.soldeAu(etat, c.id, date, null, false)), k = x.filter((v) => v != null);
    return k.length ? { montant: k.reduce((t2, v) => t2 + v, 0), complet: k.length === x.length } : null; };
  return { periode: p, precedente: prec, couvert: premiere <= p.du ? "complet" : premiere <= p.au ? "partiel" : "aucun", premiere,
    r, rp, groupes, charges, anomalies, objectifs: M.objectifs(etat, auj), patrimoine: { debut: pat(p.du), fin: pat(plusJours(p.au < auj ? p.au : auj, 1)) },
    epargneSuivie: (() => { const ep = new Set(etat.config.comptes.filter((c) => c.type === "epargne").map((c) => c.id)); return ops.some((o) => ep.has(o.compte)) || etat.config.soldes.some((x) => ep.has(x.compte)); })() };
};


/* ---------------------------------------------------------------- Placements saisis à la main (spec 7.14)
   Mouvements d'un actif, en centimes : achat / vente (quantité, montant hors frais, frais), dividende, frais,
   versement / retrait (contrats sans quantité, ex. assurance vie). Prix de revient unitaire = coût moyen pondéré,
   frais d'achat compris. Plus-value latente = dernière valeur saisie − coût des parts détenues, seulement si cette
   valeur est postérieure au dernier mouvement (sinon non disponible). Aucune valeur n'est inventée. */
/** Tags : minuscules, sans accents ni espaces (tirets), 24 caractères, 8 au plus, sans doublon. */
M.nettoyerTags = function (tags) {
  const out = [];
  for (const t of tags || []) {
    const n = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^#+/, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
    if (n && !out.includes(n)) out.push(n);
  }
  return out.slice(0, 8);
};
/** Nom affiché d'une catégorie : « Parent › Sous-catégorie » pour une sous-catégorie. */
M.nomCategorie = function (etat, id) {
  const c = M.categorie(etat, id);
  if (!c) return "";
  const p = c.parent && M.categorie(etat, c.parent);
  return p ? p.nom + " › " + c.nom : c.nom;
};
/* Salaire attendu (frise CHRONOS) : la paie arrive entre le seuil (25 par défaut) d'un mois et le 5 du suivant.
   Fenêtre attendue seulement si un salaire a été reçu dans au moins 2 des 3 fenêtres précédentes, et aucun encore
   dans celle-ci. Le montant affiché est le dernier reçu, pas une prévision. */
M.salaireAttendu = function (etat, auj, horizon = 45) {
  const seuil = reglages(etat).seuilSalaire, sal = Object.values(etat.operations).filter((o) => o.categorie === ID_CATEGORIE.salaire && o.montant > 0);
  if (!sal.length) return [];
  const ym = (a, m) => { const d = new Date(Date.UTC(a, m - 1, 1)); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };
  const fen = (a, m) => { const [a2, m2] = ym(a, m + 1); return { du: `${a}-${String(m).padStart(2, "0")}-${String(seuil).padStart(2, "0")}`, au: `${a2}-${String(m2).padStart(2, "0")}-05` }; };
  const recu = (f) => sal.filter((o) => o.dateValeur >= f.du && o.dateValeur <= f.au);
  const fin = new Date(Date.parse(auj + "T12:00:00Z") + horizon * 864e5).toISOString().slice(0, 10);
  const [a0, m0] = [Number(auj.slice(0, 4)), Number(auj.slice(5, 7))];
  const out = [];
  for (let k = -1; k <= 2; k++) {
    const [a, m] = ym(a0, m0 + k), f = fen(a, m);
    if (f.au < auj || f.du > fin || recu(f).length) continue;
    const avant = [1, 2, 3].map((j) => { const [aa, mm] = ym(a, m - j); return recu(fen(aa, mm)); });
    if (avant.filter((x) => x.length).length < 2) continue;
    const dernier = avant.find((x) => x.length).sort((x, y) => y.dateValeur.localeCompare(x.dateValeur))[0];
    out.push({ du: f.du, au: f.au, dernier: { montant: dernier.montant, date: dernier.dateValeur } });
  }
  return out;
};
M.TYPES_MOUVEMENT = ["achat", "vente", "dividende", "frais", "versement", "retrait"];
M.performanceActif = function (a) {
  const mvts = (a.mouvements || []).slice().sort((x, y) => x.date.localeCompare(y.date) || (x.id || "").localeCompare(y.id || ""));
  if (!mvts.length) return null;
  let qte = 0, cout = 0, realise = 0, dividendes = 0, frais = 0, apports = 0, retraits = 0;
  const alertes = [];
  for (const m of mvts) {
    const f = m.frais || 0;
    if (m.type === "achat") { qte += m.quantite || 0; cout += m.montant + f; frais += f; apports += m.montant + f; }
    else if (m.type === "vente") {
      const q = m.quantite || 0;
      if (q > qte + 1e-9) { alertes.push("Vente du " + m.date + " : plus de parts vendues que détenues."); continue; }
      const coutVendu = qte ? Math.round(cout * q / qte) : 0;
      realise += m.montant - f - coutVendu; cout -= coutVendu; qte -= q; frais += f; retraits += m.montant - f;
    }
    else if (m.type === "dividende") dividendes += m.montant;
    else if (m.type === "frais") frais += m.montant;
    else if (m.type === "versement") { cout += m.montant; apports += m.montant; }
    else if (m.type === "retrait") { cout = Math.max(0, cout - m.montant); retraits += m.montant; }
  }
  const valeurs = (a.valeurs || []).slice().sort((x, y) => x.date.localeCompare(y.date));
  const v = valeurs.at(-1) || null, dernier = mvts.at(-1).date;
  const valeurUtilisable = v && v.date >= dernier;
  if (v && !valeurUtilisable) alertes.push("Dernière valeur (" + v.date + ") antérieure au dernier mouvement (" + dernier + ") : plus-value latente non disponible.");
  const latent = valeurUtilisable ? v.montant - cout : null;
  const fraisHorsCout = mvts.filter((m) => m.type === "frais").reduce((t, m) => t + m.montant, 0);
  return {
    quantite: Math.round(qte * 1e6) / 1e6, cout, pru: qte > 0 ? Math.round(cout / qte) : null, realise, dividendes, frais, apports, retraits,
    valeur: valeurUtilisable ? v.montant : null, valeurDate: v ? v.date : null, latent, latentPct: latent != null && cout > 0 ? latent / cout * 100 : null,
    total: latent != null ? latent + realise + dividendes - fraisHorsCout : null, dernierMouvement: dernier, alertes,
  };
};
/** Répartition des actifs suivis par type, à leur dernière valeur connue à cette date. Partielle si un actif n'a pas de valeur. */
M.allocation = function (actifs, date) {
  const parType = {}, manques = [];
  let total = 0;
  for (const a of actifs || []) {
    const v = (a.valeurs || []).filter((x) => x.date <= date).sort((x, y) => x.date.localeCompare(y.date)).at(-1);
    if (!v) { manques.push(a.nom); continue; }
    parType[a.type] = (parType[a.type] || 0) + v.montant; total += v.montant;
  }
  const parts = Object.entries(parType).map(([type, montant]) => ({ type, montant, pct: total ? montant / total * 100 : 0 })).sort((x, y) => y.montant - x.montant);
  return { total, parts, manques, complet: !manques.length };
};

if (typeof module !== "undefined" && module.exports) module.exports = M;
else racine.PloutosMoteur = M;
})(typeof globalThis !== "undefined" ? globalThis : this);
