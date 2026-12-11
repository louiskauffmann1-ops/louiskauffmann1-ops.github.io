/* PLOUTOS : l'interface du module budget dans la console NEXUS.
   Chargé à la demande par index.html (vuePloutos). Utilise les outils de la console (el, s, panneau, jauge, avis…),
   le moteur (ploutos-moteur.js) et le coffre chiffré (ploutos-coffre.js). Tout est calculé dans le navigateur. */
(function () {
"use strict";
const M = window.PloutosMoteur, K = window.PloutosCoffre;
// Polices du système de design, chargées à part : sans réseau, PLOUTOS s'affiche quand même (polices de secours).
if (!document.querySelector("link[data-ploutos-polices]")) {
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap";
  l.setAttribute("data-ploutos-polices", "");
  document.head.append(l);
}

/* ---------------------------------------------------------------- Outils */
const fmtEuro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const fmtEuroRond = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const euros = (c, { signe = false, rond = false } = {}) => (c == null ? "—" : (signe && c > 0 ? "+" : "") + (rond ? fmtEuroRond : fmtEuro).format(c / 100));
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const lienExterne = (href, texte) => el("a", { href, target: "_blank", rel: "noopener noreferrer", class: "pl-lien" }, texte);
const dateCourte = (iso) => iso ? `${Number(iso.slice(8, 10))} ${MOIS_COURTS[Number(iso.slice(5, 7)) - 1]}` : "";
const dateLongue = (iso) => iso ? `${Number(iso.slice(8, 10))} ${MOIS_LONGS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : "";
const aujourdhui = () => jourParis(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const memo = { lire(k, d) { try { const v = localStorage.getItem("ploutos-" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  ecrire(k, v) { try { localStorage.setItem("ploutos-" + k, JSON.stringify(v)); } catch {} } };
const ICONE = (d) => { const g = s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "pl-ic" }); g.innerHTML = d; return g; };
const I = {
  recherche: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', fermer: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  lien: '<path d="M8 12h8M6 8H5a4 4 0 0 0 0 8h1M18 8h1a4 4 0 0 1 0 8h-1"/>', fichier: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  synchro: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>', export: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  apercu: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  operations: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  epargne: '<path d="M12 21c-4.4 0-8-3.1-8-7 0-3.1 2.3-5.7 5.5-6.6"/><path d="M12 21c4.4 0 8-3.1 8-7s-3.6-7-8-7"/><path d="M12 3v4M10 5h4"/>',
  comptes: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>',
  reglages: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  revue: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  prevision: '<path d="M3 17l5-5 4 3 4-6"/><path d="M16 9l5-3" stroke-dasharray="2 2.5"/><path d="M3 21h18"/>',
  budgets: '<path d="M4 7h16v12H4z"/><path d="M4 7l3-4h10l3 4"/><path d="M9 12h6"/>',
  recurrents: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  simulations: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M7 15c3-1 4-6 7-7s4 1 6-2"/><path d="M7 17c3 0 5-3 8-3s3 1 5 0" stroke-dasharray="2 2.5"/>',
  documents: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><rect x="9" y="12" width="6" height="5" rx="1"/><path d="M10.5 12v-1.5a1.5 1.5 0 0 1 3 0V12"/>',
  alerte: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>', fleche: '<path d="m9 6 6 6-6 6"/>',
};
/* Statuts en toutes lettres (contrat C17, C21) : jamais une coche seule. */
const STATUTS = { atteste: ["Attesté", "vert"], calcule: ["Calculé", "miel"], ancien: ["Ancien", "corail"], inconnu: ["À saisir", "corail"] };
const puce = (texte, ton = "", titre) => el("span", { class: "pl-puce " + ton, title: titre || null }, texte);
const puceStatut = (statut, date) => { const [t, ton] = STATUTS[statut] || STATUTS.inconnu; return puce(t + (date ? " · au " + dateCourte(date) : ""), ton,
  { atteste: "Lu dans un relevé ou saisi, sans opération depuis.", calcule: "Dernier solde connu + opérations importées depuis.", ancien: "Dernière information de plus de 3 jours : importe un relevé ou saisis le solde.", inconnu: "Aucun solde de référence : saisis celui affiché par ta banque." }[statut]); };
const initiales = (nom) => { const m = nom.replace(/compte courant/i, "").split(/\s+/).filter(Boolean); return (m.length > 1 ? m[0][0] + m[1][0] : (m[0] || "?").slice(0, 2)).toUpperCase(); };

const P = {
  coffre: null, etat: null, phase: "chargement", erreur: null,
  onglet: memo.lire("onglet", "apercu"), sousReglages: "categories",
  filtres: { du: "", au: "", compte: "", cible: "", ...memo.lire("filtres", {}), periode: "mois", mois: "", q: "", aValider: false, ids: null, titreIds: "", formule: "" },
  selection: new Set(), importsEnCours: null, racine: null, corps: null, liste: null, suggestion: null,
};
const E = () => P.etat;

/* ---------------------------------------------------------------- Ouverture du coffre */
function stockageIdb() {
  let db;
  const ouvrir = () => db || (db = new Promise((ok, ko) => {
    const r = indexedDB.open("ploutos", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("coffre");
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  }));
  const tx = async (mode, f) => { const d = await ouvrir(); return new Promise((ok, ko) => { const t = d.transaction("coffre", mode); const r = f(t.objectStore("coffre")); t.oncomplete = () => ok(r && r.result); t.onerror = () => ko(t.error); }); };
  return {
    lire: (k) => tx("readonly", (st) => st.get(k)).then((v) => v ?? null),
    ecrire: (k, v) => tx("readwrite", (st) => st.put(v, k)),
    effacer: (k) => tx("readwrite", (st) => st.delete(k)),
    toutEffacer: () => tx("readwrite", (st) => st.clear()),
  };
}
function stockageMemoire() { const m = new Map(); return { lire: async (k) => m.get(k) ?? null, ecrire: async (k, v) => { m.set(k, v); }, effacer: async (k) => { m.delete(k); }, toutEffacer: async () => m.clear() }; }
function nomAppareil() {
  let n = memo.lire("appareil", null);
  if (!n) { n = (/Mobi|Android|iPhone/.test(navigator.userAgent) ? "téléphone" : "ordinateur") + "-" + Math.random().toString(36).slice(2, 6); memo.ecrire("appareil", n); }
  return n;
}

async function ouvrir() {
  if (P.ouverture) return P.ouverture;
  P.ouverture = (async () => {
    try {
      const cle = DEMO ? await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) : ((await cleCoffreEnCours) || await lireCle(CLE_COFFRE));
      if (!cle) { P.phase = "cle"; return dessiner(); }
      await demarrer(cle);
    } catch (e) { console.error(e); P.phase = "erreur"; P.erreur = e.message; dessiner(); }
  })();
  return P.ouverture;
}
async function demarrer(cle, ancienne) {
  const distant = DEMO ? null : (donnees && donnees.ploutos && donnees.ploutos.coffre) || null;
  const stockage = DEMO ? stockageMemoire() : stockageIdb();
  P.coffre = new K.Coffre({ cle: ancienne || cle, stockage, distant, appareil: nomAppareil() });
  try { P.etat = await P.coffre.charger(); }
  catch (e) {
    if (e.code === "cle") { P.phase = "ancienne-cle"; P.cleActuelle = cle; P.stockage = stockage; return dessiner(); }
    throw e;
  }
  if (ancienne) { await P.coffre.rechiffrer(cle); P.etat = P.coffre.etat; avis("Coffre rechiffré avec ta nouvelle phrase secrète."); }
  P.phase = "pret";
  P.coffre.surChangement(() => {
    const recus = P.coffre.statut.recus;
    P.etat = P.coffre.etat;
    dessinerStatut();
    if (P.coffre.statut.etat === "conflit-initial") conflitInitial();
    if (recus && !document.querySelector(".pl-voile, .pl-flottant")) { P.coffre.statut.recus = false; dessiner(); }
  });
  dessiner();
  if (distant) P.coffre.synchroniser();
  addEventListener("online", () => P.coffre && P.coffre.synchroniser());
}
async function faire(action, { redessiner = true } = {}) {
  const r = await P.coffre.faire(action);
  P.etat = P.coffre.etat;
  if (redessiner) dessiner();
  return r;
}

/* ---------------------------------------------------------------- Structure */
// Fintech Premium : barre latérale sur ordinateur, pastilles en haut sur téléphone (la barre NEXUS occupe le bas).
// Importer et Paramètres sont des boutons à part.
const ONGLETS = [["apercu", "Vue globale", "apercu"], ["budgets", "Budgets", "budgets"], ["operations", "Opérations", "operations"], ["recurrents", "Récurrents", "recurrents"], ["prevision", "Prévision", "prevision"], ["revue", "Revue", "revue"], ["epargne", "Épargne", "epargne"], ["simulations", "Simulations", "simulations"], ["documents", "Documents", "documents"], ["comptes", "Comptes", "comptes"]];
const TITRES = { apercu: "Vue globale", budgets: "Budgets", operations: "Opérations", recurrents: "Récurrents et abonnements", prevision: "Prévision de trésorerie", revue: "Revue financière", epargne: "Épargne", simulations: "Simulations", documents: "Documents", comptes: "Comptes", importer: "Importer des relevés", reglages: "Paramètres" };
const MOIS_NOMS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function vue() {
  if (!P.racine) {
    P.racine = el("div", { class: "pl" });
    ouvrir();
  }
  dessiner();
  return P.racine;
}
function aller(onglet, filtres) {
  P.onglet = onglet; memo.ecrire("onglet", onglet);
  if (onglet === "apercu" && !filtres && P.filtres.periode !== "mois") { P.filtres.periode = "mois"; P.filtres.aValider = false; }
  if (!filtres || !("ids" in filtres)) Object.assign(P.filtres, { ids: null, titreIds: "", formule: "" });
  if (filtres) { Object.assign(P.filtres, filtres); memo.ecrire("filtres", { compte: P.filtres.compte, cible: P.filtres.cible, du: P.filtres.du, au: P.filtres.au }); }
  P.selection.clear();
  dessiner();
  if (P.racine.getBoundingClientRect().top < 0) scrollTo({ top: 0 });
}
/** « Justifier » un chiffre : la liste des opérations montre exactement celles qui le composent (contrat, section 5). */
function justifier(titre, ids, formule = "") {
  aller("operations", { ids: [...ids], titreIds: titre, formule, q: "", aValider: false });
}
function dessiner() {
  if (!P.racine) return;
  const pret = P.phase === "pret";
  const nVerif = pret ? Object.values(P.etat.operations).filter((o) => o.aValider).length : 0;
  const bouton = (id, nom, icone, extra) => el("button", { type: "button", class: "pl-onglet" + (extra || ""), "aria-current": P.onglet === id ? "page" : null, "aria-label": nom, disabled: !pret, onclick: () => aller(id) },
    ICONE(I[icone]), el("span", null, nom), id === "operations" && nVerif ? el("b", { class: "pl-pastille", title: nVerif + " à vérifier" }, String(nVerif)) : null);
  const cote = el("nav", { class: "pl-cote", "aria-label": "Sections de PLOUTOS" },
    el("div", { class: "pl-marque" }, el("span", { class: "pl-logo", "aria-hidden": "true" }, "P"), el("b", null, "Ploutos")),
    el("div", { class: "pl-nav" }, ONGLETS.map(([id, nom, ic]) => bouton(id, nom, ic)), bouton("reglages", "Paramètres", "reglages", " secondaire")),
    el("button", { type: "button", class: "pl-importer", disabled: !pret, "aria-current": P.onglet === "importer" ? "page" : null, onclick: () => aller("importer") }, ICONE(I.plus), el("span", null, "Importer")),
    el("button", { type: "button", class: "pl-statut", id: "pl-statut" }));
  let corps;
  switch (P.phase) {
    case "chargement": corps = el("div", { class: "pl-vide" }, "Ouverture du coffre…"); break;
    case "cle": corps = vueCle(); break;
    case "ancienne-cle": corps = vueAncienneCle(); break;
    case "erreur": corps = carte("Coffre indisponible", null, el("p", null, P.erreur || "Erreur inconnue."), el("button", { class: "pl-btn", type: "button", onclick: () => location.reload() }, "Recharger")); break;
    default: corps = ({ apercu: vueApercu, budgets: vueBudgets, operations: vueOperations, recurrents: vueRecurrents, prevision: vuePrevision, revue: vueRevue, epargne: vueEpargne, simulations: vueSimulations, documents: vueDocuments, comptes: vueComptes, importer: vueImporter, reglages: vueReglages }[P.onglet] || vueApercu)();
  }
  const recherche = pret ? el("label", { class: "pl-cherche-haut" }, ICONE(I.recherche),
    el("input", { type: "search", placeholder: "Rechercher une opération", "aria-label": "Rechercher une opération", value: P.onglet === "operations" ? P.filtres.q : "",
      onkeydown: (e) => { if (e.key === "Enter") aller("operations", { q: e.target.value, periode: "tout" }); } })) : null;
  const haut = el("header", { class: "pl-haut" }, el("h1", null, TITRES[P.onglet] || "PLOUTOS"), P.onglet !== "operations" ? recherche : null);
  const bandeau = DEMO ? el("div", { class: "pl-bandeau", role: "note" }, "Données fictives · rien n'est enregistré") : null;
  P.corps = el("main", { class: "pl-zone" }, bandeau, haut, el("div", { class: "pl-corps" }, corps));
  P.racine.replaceChildren(cote, P.corps);
  const actif = cote.querySelector('[aria-current="page"]');
  if (actif && innerWidth <= 760) requestAnimationFrame(() => { const a = actif.getBoundingClientRect(), c = cote.getBoundingClientRect(); cote.scrollLeft += a.left - c.left - 12; });
  dessinerStatut();
}
/** Carte de base du système de design (remplace le panneau NEXUS dans PLOUTOS). */
function carte(titre, meta, ...contenu) {
  return el("section", { class: "pl-carte" }, titre ? el("div", { class: "pl-carte-tete" }, el("h2", null, titre), meta || null) : null, ...contenu);
}
function dessinerStatut() {
  const z = P.racine && P.racine.querySelector("#pl-statut");
  if (!z || !P.coffre) return;
  const st = P.coffre.statut, n = P.coffre.attente.length;
  let texte, classe = "";
  if (P.coffre.local) { texte = DEMO ? "Démo, rien n'est gardé" : "Sur cet appareil seulement"; classe = "miel"; }
  else if (st.etat === "synchro") texte = "Synchronisation…";
  else if (st.etat === "hors-ligne") { texte = "Hors ligne" + (n ? " · " + n + " en attente" : ""); classe = "miel"; }
  else if (st.etat === "erreur") { texte = "Synchro en échec"; classe = "corail"; }
  else if (st.etat === "conflit-initial") { texte = "Choix à faire"; classe = "miel"; }
  else texte = n ? n + " en attente d'envoi" : "Coffre synchronisé";
  z.className = "pl-statut " + classe;
  z.replaceChildren(el("i"), el("span", null, texte));
  z.title = st.erreur || (P.coffre.local ? "Les données restent chiffrées sur cet appareil. Ajoute le jeton PLOUTOS_TOKEN pour les retrouver partout (guide, étape 9)." : "Coffre chiffré dans ton dépôt GitHub privé.");
  z.onclick = () => { P.sousReglages = "donnees"; aller("reglages"); };
}

/* ---------------------------------------------------------------- Clé du coffre */
function vueCle() {
  const champ = el("input", { type: "password", autocomplete: "current-password", placeholder: "Phrase secrète NEXUS", "aria-label": "Phrase secrète NEXUS" });
  const msg = el("p", { class: "secondaire" });
  const form = el("form", { class: "pl-cle", onsubmit: async (ev) => {
    ev.preventDefault(); msg.textContent = "Vérification…";
    try {
      if (paquetCourant) await dechiffrer(paquetCourant, await deriver(champ.value, paquetCourant));
    } catch { msg.textContent = "Ce n'est pas la bonne phrase secrète."; return; }
    msg.textContent = "Ouverture du coffre…";
    const cle = await preparerCleCoffre(champ.value);
    champ.value = ""; P.ouverture = null; P.phase = "chargement"; dessiner();
    try { await demarrer(cle); } catch (e) { P.phase = "erreur"; P.erreur = e.message; dessiner(); }
  } }, champ, el("button", { class: "cmd", type: "submit" }, "Ouvrir le coffre"), msg);
  return el("div", { class: "grille" }, el("div", { class: "s6" }, panneau("Coffre PLOUTOS", el("span", { class: "meta" }, "une fois par appareil"), "",
    el("p", null, "Tes données financières sont chiffrées avec ta phrase secrète NEXUS. Retape-la une seule fois sur cet appareil pour créer la clé du coffre."),
    form)));
}
function vueAncienneCle() {
  const champ = el("input", { type: "password", placeholder: "Ancienne phrase secrète", "aria-label": "Ancienne phrase secrète" });
  const msg = el("p", { class: "secondaire" });
  return el("div", { class: "grille" }, el("div", { class: "s6" }, panneau("Coffre chiffré avec une autre phrase", null, "alerte",
    el("p", null, "Ton coffre a été chiffré avec ton ancienne phrase secrète. Tape-la une fois : PLOUTOS rechiffre tout avec la nouvelle."),
    el("form", { class: "pl-cle", onsubmit: async (ev) => {
      ev.preventDefault(); msg.textContent = "Déchiffrement…";
      const ancienne = await K.deriverCle(champ.value);
      try { await demarrer(P.cleActuelle, ancienne); } catch { msg.textContent = "Ce n'est pas l'ancienne phrase secrète."; }
    } }, champ, el("button", { class: "cmd", type: "submit" }, "Rechiffrer le coffre"), msg))));
}
function conflitInitial() {
  if (document.querySelector(".pl-conflit")) return;
  dialogue("Un coffre existe déjà en ligne", el("div", { class: "pl-conflit" },
    el("p", null, "Cet appareil a des données jamais envoyées, et ton dépôt GitHub contient déjà un coffre. Lequel garder ?")), [
    ["Garder le coffre en ligne", async (f) => { f(); await P.coffre.resoudreConflitInitial("en-ligne"); P.etat = P.coffre.etat; dessiner(); }, true],
    ["Le remplacer par cet appareil", async (f) => { f(); await P.coffre.resoudreConflitInitial("cet-appareil"); P.etat = P.coffre.etat; dessiner(); }],
  ]);
}

/* ---------------------------------------------------------------- Filtres */
// La période de référence est UN mois (le mois en cours à l'ouverture), qu'on fait défiler avec ‹ ›.
const moisCourant = () => aujourdhui().slice(0, 7);
const moisChoisi = () => P.filtres.mois || moisCourant();
function decalerMois(m, n) { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); }
function finDuMois(m) { return new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10); }
const nomMois = (m, annee = true) => { const n = MOIS_NOMS[Number(m.slice(5, 7)) - 1]; return n[0].toUpperCase() + n.slice(1) + (annee ? " " + m.slice(0, 4) : ""); };
function bornes() {
  const f = P.filtres;
  if (f.periode === "mois") { const m = moisChoisi(); return { du: m + "-01", au: finDuMois(m) }; }
  return M.periode(f.periode, aujourdhui(), f.du, f.au);
}
/** ‹ Novembre 2026 › : change de mois ; « Revenir à ce mois » quand on s'en éloigne. */
function navigateurMois(auChangement) {
  const f = P.filtres, m = moisChoisi(), courant = m === moisCourant();
  const aller_ = (n) => { f.periode = "mois"; f.mois = decalerMois(m, n); P.selection.clear(); auChangement(); };
  if (f.periode !== "mois") return el("div", { class: "pl-mois" },
    el("button", { type: "button", class: "pl-lien", onclick: () => { f.periode = "mois"; f.mois = ""; auChangement(); } }, "Revenir au mois en cours"));
  return el("div", { class: "pl-mois" },
    el("button", { type: "button", class: "pl-mois-fleche", "aria-label": "Mois précédent", onclick: () => aller_(-1) }, "‹"),
    el("span", { class: "pl-mois-nom", "aria-live": "polite" }, nomMois(m)),
    el("button", { type: "button", class: "pl-mois-fleche", "aria-label": "Mois suivant", disabled: courant, onclick: () => aller_(1) }, "›"),
    !courant ? el("button", { type: "button", class: "pl-lien", onclick: () => { f.periode = "mois"; f.mois = ""; auChangement(); } }, "Revenir à " + nomMois(moisCourant(), false).toLowerCase()) : null);
}
function filtreCible(o) {
  const c = P.filtres.cible;
  if (!c) return true;
  if (c.startsWith("g:")) return o.categorie && M.categorie(E(), o.categorie)?.groupe === c.slice(2);
  if (c === "_aucune") return !o.categorie;
  return o.categorie === c;
}
const rangOps = (etat) => (a, b) => M.dateRattachement(etat, b).localeCompare(M.dateRattachement(etat, a)) || b.dateValeur.localeCompare(a.dateValeur)
  || (b.heure || "").localeCompare(a.heure || "") || b.montant - a.montant;
/** Opérations de la période, rangées par mois de rattachement (date de débit, mois de paie) : mêmes règles que les calculs. */
function opsFiltrees({ recherche = true } = {}) {
  const etat = E(), f = P.filtres;
  const q = recherche && f.q.trim() ? M.compilerRecherche(etat, f.q) : null;
  if (recherche && f.ids) return f.ids.map((id) => etat.operations[id]).filter((o) => o && (!q || q(o))).sort(rangOps(etat));
  const { du, au } = bornes();
  return M.opsPeriode(etat, Object.values(etat.operations), du, au).filter((o) => (!f.compte || o.compte === f.compte) && filtreCible(o)
    && (!recherche || !f.aValider || o.aValider) && (!q || q(o))).sort(rangOps(etat));
}
function nomCible(c) {
  if (!c) return "Toutes les catégories";
  if (c === "_aucune") return "Non classées";
  if (c.startsWith("g:")) return M.groupe(E(), c.slice(2))?.nom || "Groupe";
  return M.categorie(E(), c)?.nom || "Catégorie";
}
const PERIODES = [["mois", "Par mois"], ["annee", "Cette année"], ["tout", "Tout l'historique"], ["perso", "Dates choisies"]];
function barreFiltres({ recherche = false, auChangement }) {
  const f = P.filtres;
  const changer = (k, v) => { f[k] = v; memo.ecrire("filtres", { compte: f.compte, cible: f.cible, du: f.du, au: f.au }); P.selection.clear(); auChangement(); };
  const periode = el("div", { class: "pl-periode-groupe" }, navigateurMois(auChangement),
    el("select", { "aria-label": "Période", class: "pl-periode", onchange: (e) => { f.mois = ""; changer("periode", e.target.value); } },
      PERIODES.map(([v, n]) => el("option", { value: v, selected: f.periode === v }, n))));
  const dates = f.periode === "perso" ? [
    el("input", { type: "date", value: f.du, "aria-label": "Du", onchange: (e) => changer("du", e.target.value) }),
    el("input", { type: "date", value: f.au, "aria-label": "Au", onchange: (e) => changer("au", e.target.value) })] : [];
  const compte = el("select", { "aria-label": "Compte", onchange: (e) => changer("compte", e.target.value) },
    el("option", { value: "" }, "Tous les comptes"), E().config.comptes.map((c) => el("option", { value: c.id, selected: f.compte === c.id }, c.nom)));
  const cible = el("button", { type: "button", class: "pl-choix" + (f.cible ? " actif" : ""), onclick: (e) => selecteur(e.currentTarget, {
    valeur: f.cible, groupes: true, creation: false, choisir: (v) => changer("cible", v) }) }, nomCible(f.cible), el("span", { "aria-hidden": "true" }, " ▾"));
  const effacer = f.cible || f.compte ? el("button", { type: "button", class: "pl-lien", onclick: () => { f.cible = ""; f.compte = ""; changer("q", f.q); } }, "Effacer les filtres") : null;
  const items = [periode, ...dates, compte, cible];
  if (recherche) {
    items.push(el("label", { class: "pl-bascule" }, el("input", { type: "checkbox", checked: f.aValider, onchange: (e) => changer("aValider", e.target.checked) }), "À valider seulement"));
  }
  items.push(effacer);
  return el("div", { class: "pl-filtres" }, items);
}

/* ---------------------------------------------------------------- Vue globale */
const FORMULES = {
  depenses: "Dépenses du mois moins les remboursements reçus, sans les virements entre tes comptes.",
  revenus: "Salaire (mois de paie), aide familiale, intérêts et autres rentrées du mois.",
  resultat: "Revenus moins dépenses du mois.",
  misDeCote: "Versements vers l'épargne moins retraits, plus les intérêts.",
};
/** Patrimoine jour par jour (somme des comptes, dernier solde connu de chacun) pour la courbe du haut. */
function courbePatrimoine(etat, jours = 90) {
  const series = etat.config.comptes.map((c) => M.historiqueSolde(etat, c.id)).filter((x) => x.length);
  if (!series.length) return [];
  const fin = series.map((x) => x.at(-1).date).sort().at(-1);
  const debut = new Date(Date.parse(fin) - (jours - 1) * 864e5).toISOString().slice(0, 10);
  const points = [];
  const idx = series.map(() => 0), vals = series.map(() => null);
  for (let t = Date.parse(debut); t <= Date.parse(fin); t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10);
    series.forEach((x, i) => { while (idx[i] < x.length && x[idx[i]].date <= d) vals[i] = x[idx[i]++].montant; });
    if (vals.some((v) => v != null)) points.push({ date: d, montant: vals.reduce((t2, v) => t2 + (v || 0), 0) });
  }
  return points;
}
function sparkline(points) {
  if (points.length < 2) return null;
  const W = 320, H = 72, min = Math.min(...points.map((p) => p.montant)), max = Math.max(...points.map((p) => p.montant)), e = max - min || 1;
  const xy = points.map((p, i) => [i / (points.length - 1) * W, H - 6 - (p.montant - min) / e * (H - 12)]);
  const ligne = xy.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join(" ");
  const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-spark", role: "img", "aria-label": `Patrimoine sur ${points.length} jours : de ${euros(points[0].montant)} à ${euros(points.at(-1).montant)}` },
    s("defs", null, s("linearGradient", { id: "pl-degrade", x1: 0, x2: 0, y1: 0, y2: 1 }, s("stop", { offset: "0", "stop-color": "var(--pl-vert)", "stop-opacity": ".28" }), s("stop", { offset: "1", "stop-color": "var(--pl-vert)", "stop-opacity": "0" }))),
    s("path", { d: ligne + ` L${W} ${H} L0 ${H} Z`, fill: "url(#pl-degrade)" }),
    s("path", { d: ligne, fill: "none", stroke: "var(--pl-vert)", "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" }));
  return g;
}
function carteCompte(etat, c, sol) {
  const montant = sol && sol.montant != null ? euros(sol.montant) : "—";
  return el("button", { type: "button", class: "pl-compte", onclick: () => aller("comptes") },
    el("span", { class: "pl-avatar", "aria-hidden": "true" }, initiales(c.nom)),
    el("span", { class: "pl-compte-nom" }, c.nom.replace(/ compte courant$/i, "")),
    el("b", { class: "pl-montant" + (sol && sol.montant < 0 ? " negatif" : "") }, montant),
    sol ? puceStatut(sol.statut, sol.date) : puce("Aucun relevé"),
    sol && sol.ecart ? puce("Écart " + euros(sol.ecart, { signe: true }), "corail", "Différence entre le solde saisi ou relevé et le solde calculé à la même date. Rien n'est corrigé en silence.") : null);
}
function vueApercu() {
  const etat = E(), ops = Object.values(etat.operations);
  if (!ops.length) return accueilVide();
  const auj = aujourdhui(), f = P.filtres;
  if (f.periode !== "mois") { f.periode = "mois"; }
  const m = moisChoisi(), nom = nomMois(m, m.slice(0, 4) !== auj.slice(0, 4));
  const r = M.indicateurs(etat, opsFiltrees({ recherche: false }));
  const pat = M.patrimoine(etat, auj);

  // Patrimoine : la somme des comptes suivis, avec le statut du moins bon (C19)
  const hero = el("section", { class: "pl-hero" },
    el("div", { class: "pl-hero-gauche" },
      el("div", { class: "pl-hero-tete" }, el("span", null, "Patrimoine"), puceStatut(pat.statut, pat.date)),
      el("div", { class: "pl-hero-montant" }, pat.complet ? euros(pat.montant) : euros(pat.montant) + " *"),
      el("p", { class: "pl-doux" }, pat.complet ? "Somme de tes comptes suivis. Les virements entre eux s'annulent." : "* Un compte n'a pas encore de solde de référence : saisis-le dans Comptes."),
      sparkline(courbePatrimoine(etat))),
    el("div", { class: "pl-comptes" }, pat.comptes.map((x) => carteCompte(etat, x.compte, x.solde))));

  // Le mois : quatre chiffres, chacun justifiable
  const kpi = (cle, titre, valeur, ids, ton, sous) => el("button", { type: "button", class: "pl-kpi", onclick: () => justifier(`${titre} · ${nom}`, ids, FORMULES[cle]), title: FORMULES[cle] },
    el("span", { class: "pl-kpi-nom" }, titre), el("b", { class: "pl-montant " + (ton || "") }, valeur), sous ? el("span", { class: "pl-kpi-sous" }, sous) : null,
    el("span", { class: "pl-justifier" }, "Justifier ", ICONE(I.fleche)));
  const sousRevenus = [r.salaire.valeur ? "salaire " + euros(r.salaire.valeur, { rond: true }) : null, r.aide.valeur ? "aide " + euros(r.aide.valeur, { rond: true }) : null,
    r.interets.valeur ? "intérêts " + euros(r.interets.valeur) : null, r.autresRevenus.valeur ? "autres " + euros(r.autresRevenus.valeur, { rond: true }) : null].filter(Boolean).join(" · ");
  const kpis = el("div", { class: "pl-kpis" },
    kpi("revenus", "Revenus", euros(r.revenus.valeur), r.revenus.ids, "positif", sousRevenus || null),
    kpi("depenses", "Dépenses", euros(r.depenses.valeur), r.depenses.ids, "", r.remboursements.valeur ? "dont " + euros(r.remboursements.valeur) + " remboursés" : null),
    kpi("resultat", "Résultat", euros(r.resultat.valeur, { signe: true }), r.resultat.ids, r.resultat.valeur >= 0 ? "positif" : "negatif",
      r.tauxEpargne.valeur != null ? Math.round(r.tauxEpargne.valeur * 100) + " % des revenus" : null),
    kpi("misDeCote", "Mis de côté", euros(r.misDeCote.valeur, { signe: true }), r.misDeCote.ids, "lilas", null));

  // Répartition par groupe : barre empilée + lignes
  const groupes = Object.entries(r.parGroupe).filter(([, v]) => v.valeur !== 0).sort((a, b) => b[1].valeur - a[1].valeur);
  const total = groupes.reduce((t, [, v]) => t + Math.max(0, v.valeur), 0) || 1;
  const couleur = (gid) => M.groupe(etat, gid)?.couleur || "var(--pl-doux)";
  const pile = el("div", { class: "pl-pile-barre", role: "img", "aria-label": "Répartition des dépenses par groupe" },
    groupes.filter(([, v]) => v.valeur > 0).map(([gid, v]) => el("i", { style: `width:${(v.valeur / total * 100).toFixed(2)}%;background:${couleur(gid)}`, title: (M.groupe(etat, gid)?.nom || "Non classées") + " : " + euros(v.valeur) })));
  const lignesGroupes = groupes.length ? el("div", { class: "pl-groupes" }, groupes.map(([gid, v]) => el("button", { type: "button", class: "pl-groupe-ligne", onclick: () => justifier(`${M.groupe(etat, gid)?.nom || "Non classées"} · ${nom}`, v.ids, FORMULES.depenses) },
    el("i", { style: "background:" + couleur(gid) }), el("span", null, M.groupe(etat, gid)?.nom || "Pas encore classées"),
    el("span", { class: "pl-doux" }, Math.round(v.valeur / total * 100) + " %"), el("b", { class: "pl-montant" }, euros(v.valeur))))) : el("p", { class: "pl-doux" }, "Aucune dépense ce mois-ci.");

  // Alertes : sur tout l'historique, tant qu'elles ne sont pas traitées
  const tout = M.indicateurs(etat, ops);
  const alertes = [];
  if (tout.aRapprocher.nombre) alertes.push(el("button", { type: "button", class: "pl-alerte miel", onclick: () => justifier("Virements à rapprocher", tout.aRapprocher.ids, "Virements vers ou depuis un compte à toi dont l'autre côté manque. Ils ne comptent ni en dépense ni en revenu tant qu'ils ne sont pas réglés.") },
    ICONE(I.alerte), el("span", null, el("b", null, tout.aRapprocher.nombre + (tout.aRapprocher.nombre > 1 ? " virements à rapprocher" : " virement à rapprocher")), el("span", null, "L'autre côté manque. Exclus des dépenses en attendant.")), ICONE(I.fleche)));
  if (tout.aVerifier.nombre) alertes.push(el("button", { type: "button", class: "pl-alerte", onclick: () => justifier("À vérifier", tout.aVerifier.ids, "Classement incertain, reprise ou doublon possible : confirme ou corrige.") },
    ICONE(I.alerte), el("span", null, el("b", null, tout.aVerifier.nombre + " à vérifier"), el("span", null, "Classement incertain ou doublon possible.")), ICONE(I.fleche)));
  if (tout.horsPerimetre.valeur) alertes.push(el("button", { type: "button", class: "pl-alerte discret", onclick: () => justifier("Vers des comptes non suivis", tout.horsPerimetre.ids, "Argent envoyé vers un compte à toi que PLOUTOS ne suit pas : ni dépense, ni revenu.") },
    ICONE(I.comptes), el("span", null, el("b", null, euros(-tout.horsPerimetre.valeur) + " vers des comptes non suivis"), el("span", null, "Ni dépense ni revenu.")), ICONE(I.fleche)));

  const recentes = ops.sort((a, b) => b.dateValeur.localeCompare(a.dateValeur) || (b.heure || "").localeCompare(a.heure || "")).slice(0, 6);
  return el("div", { class: "pl-pile" },
    hero,
    alertes.length ? el("div", { class: "pl-alertes" }, alertes) : null,
    carteBudgetMois(etat, m),
    el("div", { class: "pl-grille" },
      el("section", { class: "pl-carte pl-mois-carte" },
        el("div", { class: "pl-carte-tete" }, el("h2", null, "Bilan du mois"), navigateurMois(dessiner)),
        kpis, pile, lignesGroupes),
      carte("Dernières opérations", el("button", { type: "button", class: "pl-lien", onclick: () => aller("operations", { periode: "tout", cible: "", compte: "" }) }, "Tout voir"),
        el("div", { class: "pl-recentes" }, recentes.map(ligneCompacte)))),
    carte("Les 12 derniers mois", el("span", { class: "pl-doux" }, "par mois de rattachement · sans les virements internes"), graphiqueMois(M.parMois(etat, ops, 12, auj))));
}
function accueilVide() {
  return el("div", { class: "pl-pile" }, el("section", { class: "pl-carte pl-bienvenue" },
    el("h2", null, "Aucun relevé pour l'instant"),
    el("p", { class: "pl-doux" }, "PLOUTOS ne se connecte pas à ta banque et ne garde aucun identifiant. Tu exportes un relevé CSV ou Excel depuis LCL ou Revolut, et tu le déposes ici."),
    el("ol", { class: "pl-etapes" },
      el("li", null, "Exporte le relevé de chaque compte."),
      el("li", null, "Dépose les fichiers, plusieurs à la fois : les doublons et les virements entre tes comptes sont repérés."),
      el("li", null, "Vérifie le rapport, puis confirme. Rien n'est enregistré avant.")),
    el("button", { type: "button", class: "pl-btn principal", onclick: () => aller("importer") }, ICONE(I.plus), "Importer mes relevés")));
}
function graphiqueMois(mois, { series = [["revenus", "Revenus", "var(--pl-vert)"], ["depenses", "Dépenses", "var(--pl-lilas)"]] } = {}) {
  const max = Math.max(1, ...mois.flatMap((m) => series.map(([k]) => Math.abs(m[k]))));
  const W = 720, H = 200, bas = 170, lg = W / mois.length, n = series.length;
  const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-graph", role: "img", "aria-label": series.map((x) => x[1]).join(" et ") + " des 12 derniers mois" });
  for (let i = 0; i <= 2; i++) g.append(s("line", { x1: 0, x2: W, y1: bas - (bas - 14) * i / 2, y2: bas - (bas - 14) * i / 2, stroke: "var(--pl-ligne)" }));
  mois.forEach((m, i) => {
    const x = i * lg, w = Math.min(16, lg / (n + 1.5));
    const titre = `${MOIS_LONGS[Number(m.mois.slice(5)) - 1]} ${m.mois.slice(0, 4)} : ` + series.map(([k, nomS]) => `${nomS.toLowerCase()} ${euros(m[k])}`).join(", ");
    const grp = s("g", { class: "pl-graph-mois" }, s("title", null, titre));
    series.forEach(([k, , c], j) => {
      const h = (bas - 14) * Math.abs(m[k]) / max;
      grp.append(s("rect", { x: x + lg / 2 - (n * (w + 2)) / 2 + j * (w + 2), y: bas - h, width: w, height: Math.max(h, 0), rx: 4, fill: m[k] < 0 ? "var(--pl-corail)" : c }));
    });
    grp.append(s("text", { x: x + lg / 2, y: H - 10, "text-anchor": "middle" }, MOIS_COURTS[Number(m.mois.slice(5)) - 1]));
    g.append(grp);
  });
  return el("div", null, g, el("div", { class: "pl-legende" }, series.map(([, nomS, c]) => el("span", null, el("i", { style: "background:" + c }), nomS)),
    el("span", { class: "pl-doux" }, "montants arrondis à l'affichage")));
}

/* ---------------------------------------------------------------- Opérations */
function pastilleCategorie(o, { bouton = true } = {}) {
  const c = o.categorie && M.categorie(E(), o.categorie), g = c && M.groupe(E(), c.groupe);
  const contenu = [el("i", { style: "background:" + (g ? g.couleur : "transparent") }), c ? M.nomCategorie(E(), c.id) : "À classer"];
  if (!bouton) return el("span", { class: "pl-cat" + (c ? "" : " vide") }, contenu);
  return el("button", { type: "button", class: "pl-cat" + (c ? "" : " vide"), title: c ? g.nom + " › " + M.nomCategorie(E(), c.id) + " (changer)" : "Choisir une catégorie",
    onclick: (e) => { e.stopPropagation(); choisirCategorie(e.currentTarget, [o.id]); } }, contenu);
}
function choisirCategorie(ancre, ids) {
  const premier = E().operations[ids[0]];
  selecteur(ancre, { valeur: premier && premier.categorie, choisir: async (cat) => {
    if (!cat) return;
    await faire({ type: "categoriser", ids, categorie: cat }, { redessiner: false });
    P.selection.clear();
    rafraichirVue();
    if (ids.length === 1) proposerRegleApres(E().operations[ids[0]], cat);
    else avis(ids.length + " opérations classées en " + M.categorie(E(), cat).nom);
  } });
}
function rafraichirVue() { if (P.onglet === "operations" && P.liste) { P.liste.maj(); majBarreOps(); majOnglets(); } else dessiner(); }
function majOnglets() {
  const n = Object.values(E().operations).filter((o) => o.aValider).length;
  const b = P.racine.querySelector('.pl-onglet:nth-child(2)');
  if (!b) return;
  b.querySelector(".pl-pastille")?.remove();
  if (n) b.append(el("b", { class: "pl-pastille" }, String(n)));
}
function ligneCompacte(o) {
  return el("div", { class: "pl-op compacte", onclick: () => detailOperation(o.id) },
    el("span", { class: "pl-avatar petit", "aria-hidden": "true" }, initiales(o.commercant || "?")),
    el("span", { class: "pl-op-nom" }, el("b", null, o.commercant), el("span", { class: "pl-doux" }, dateCourte(o.dateValeur) + " · " + (M.compte(E(), o.compte)?.nom || ""))),
    el("span", { class: "pl-op-montant" + (o.montant > 0 ? " positif" : "") }, euros(o.montant, { signe: true })));
}
/** Provenance du classement (contrat C22) : toi, règle, règle de base, IA, virement, reprise. */
function provenance(o) {
  if (!o.source || o.source === "aucune") return null;
  if (o.source === "manuel") return ["Toi", "Classée à la main"];
  if (o.source === "virement") return ["Auto", "Virement interne repéré automatiquement"];
  if (o.source === "ia") return ["IA", "Proposée par l'IA"];
  if (o.source === "reprise") return ["Reprise", "Annule une opération du même tiers"];
  if (o.source.startsWith("regle:")) return o.source.startsWith("regle:base-") ? ["Base", "Règle de base"] : ["Règle", "Ta règle"];
  return null;
}
/** Pastilles d'état d'une opération : nature particulière, à vérifier, mois de rattachement décalé. */
function badgesOperation(etat, o) {
  const b = [], n = M.natureOp(etat, o);
  if (n === "interne") b.push(puce(o.lien ? "Interne ↔" : "Interne", "", "Virement entre tes comptes : ni dépense ni revenu"));
  if (n === "rapprocher") b.push(puce("À rapprocher", "miel", "L'autre côté de ce virement manque : exclu des dépenses et revenus"));
  if (n === "hors") b.push(puce("Compte non suivi", "", "Vers un compte à toi que PLOUTOS ne suit pas"));
  if (n === "remboursement") b.push(puce("Remboursement", "vert", "Déduit des dépenses de sa catégorie"));
  if (o.doublonPossible) b.push(puce("Doublon ?", "corail"));
  else if (o.aValider && o.categorie) b.push(puce("À vérifier", "miel", "Classement incertain : vérifie-le puis valide"));
  if (M.decale(etat, o)) b.push(puce("compté en " + nomMois(M.moisDe(etat, o), false).toLowerCase(), "lilas", "Mois de rattachement différent du mois de débit (mois de paie ou choix manuel)"));
  return b;
}
function ligneOperation(o) {
  const etat = E(), compte = M.compte(etat, o.compte);
  const badges = badgesOperation(etat, o);
  const prov = provenance(o);
  if (prov) badges.push(puce(prov[0], prov[0] === "IA" ? "lilas discret" : "discret", prov[1]));
  const coche = el("input", { type: "checkbox", "aria-label": "Sélectionner", checked: P.selection.has(o.id),
    onclick: (e) => e.stopPropagation(), onchange: (e) => { e.target.checked ? P.selection.add(o.id) : P.selection.delete(o.id); majBarreOps(); } });
  return el("div", { class: "pl-op" + (o.aValider ? " a-valider" : "") + (P.selection.has(o.id) ? " choisie" : ""), "data-id": o.id, onclick: () => detailOperation(o.id), role: "row" },
    el("span", { class: "pl-op-coche" }, coche),
    el("span", { class: "pl-op-date", title: o.date !== o.dateValeur ? "Achat le " + dateLongue(o.date) : null }, dateCourte(o.dateValeur)),
    el("span", { class: "pl-op-nom" }, el("span", { class: "pl-op-titre" }, el("b", null, o.commercant), ...badges),
      el("span", { class: "pl-doux" }, (compte ? compte.nom : o.compte) + " · " + o.libelle)),
    pastilleCategorie(o),
    el("span", { class: "pl-op-montant" + (o.montant > 0 ? " positif" : "") }, euros(o.montant, { signe: true })));
}

/** Liste virtuelle : seules les lignes visibles existent dans la page (fluide avec des milliers d'opérations). */
function listeVirtuelle(obtenir) {
  const haut = () => (innerWidth <= 760 ? 74 : 56);
  const zone = el("div", { class: "pl-liste", role: "region", "aria-label": "Opérations", tabindex: "0" });
  const piste = el("div", { class: "pl-piste" });
  zone.append(piste);
  let ops = [], lignes = [], debut = -1, fin = -1;
  // Une ligne d'en-tête par mois (nom, dépenses, rentrées), puis ses opérations.
  function decouper() {
    lignes = []; let m = null, tete = null;
    const etat = E();
    for (const o of ops) {
      const mo = M.moisDe(etat, o);
      if (mo !== m) { m = mo; tete = { entete: m, ops: [] }; lignes.push(tete); }
      tete.ops.push(o);
      lignes.push(o);
    }
    for (const t of lignes) if (t.entete) { const r = M.indicateurs(etat, t.ops); Object.assign(t, { n: t.ops.length, depenses: r.depenses.valeur, revenus: r.revenus.valeur }); delete t.ops; }
  }
  const ligneMois = (x) => el("div", { class: "pl-op-mois", role: "row" }, el("b", null, nomMois(x.entete)),
    el("span", null, x.n + " op.", x.depenses ? [" · dépenses ", el("b", null, euros(x.depenses))] : null, x.revenus ? [" · revenus ", el("b", { class: "positif" }, euros(x.revenus))] : null,
      !x.depenses && !x.revenus ? " · ni dépense ni revenu (virements internes ou à rapprocher)" : null));
  function peindre(force) {
    const h = haut(), vue = zone.clientHeight || 600;
    const d = Math.max(0, Math.floor(zone.scrollTop / h) - 8), f = Math.min(lignes.length, Math.ceil((zone.scrollTop + vue) / h) + 8);
    if (!force && d === debut && f === fin) return;
    debut = d; fin = f;
    piste.style.height = lignes.length * h + "px";
    zone.setAttribute("role", lignes.length ? "table" : "region");
    piste.replaceChildren(...lignes.slice(d, f).map((o, i) => { const r = o.entete ? ligneMois(o) : ligneOperation(o); r.style.top = (d + i) * h + "px"; r.style.height = h + "px"; return r; }));
  }
  zone.addEventListener("scroll", () => requestAnimationFrame(() => peindre(false)), { passive: true });
  addEventListener("resize", () => peindre(true));
  return { zone, maj() { ops = obtenir(); decouper(); peindre(true); if (!ops.length) piste.replaceChildren(el("div", { class: "vide", style: "padding:18px" }, "Aucune opération ne correspond.")); }, ops: () => ops };
}
function vueOperations() {
  const recherche = el("input", { type: "search", class: "pl-recherche", value: P.filtres.q, placeholder: "Rechercher : commerçant, montant (45,90 · >100), date (12/10 · oct), banque, catégorie, « à valider »…",
    "aria-label": "Rechercher dans les opérations", oninput: (e) => { clearTimeout(vueOperations.t); vueOperations.t = setTimeout(() => { P.filtres.q = e.target.value; P.selection.clear(); P.liste.maj(); majBarreOps(); }, 120); } });
  P.liste = listeVirtuelle(() => opsFiltrees());
  P.barreOps = el("div", { class: "pl-resume" });
  const f = P.filtres;
  const justif = f.ids ? el("div", { class: "pl-justif" },
    el("div", null, el("span", { class: "pl-doux" }, "Justification"), el("b", null, f.titreIds), f.formule ? el("span", { class: "pl-doux" }, f.formule) : null),
    el("button", { type: "button", class: "pl-btn", onclick: () => aller("operations") }, "Voir toutes les opérations")) : null;
  const vueEl = el("div", { class: "pl-pile" },
    justif,
    el("div", { class: "pl-cherche" }, ICONE(I.recherche), recherche),
    f.ids ? null : barreFiltres({ recherche: true, auChangement: () => { P.liste.maj(); majBarreOps(); dessinerFiltres(); } }),
    P.barreOps,
    el("div", { class: "pl-entete-liste", "aria-hidden": "true" }, el("span"), el("span", null, "Date"), el("span", null, "Opération"), el("span", null, "Catégorie"), el("span", null, "Montant")),
    P.liste.zone);
  requestAnimationFrame(() => { P.liste.maj(); majBarreOps(); });
  setTimeout(() => { if (P.filtres.q) recherche.focus(); }, 0);
  return vueEl;
  function dessinerFiltres() { const ancien = vueEl.querySelector(".pl-filtres"); if (ancien) ancien.replaceWith(barreFiltres({ recherche: true, auChangement: () => { P.liste.maj(); majBarreOps(); dessinerFiltres(); } })); }
}
function majBarreOps() {
  if (!P.barreOps) return;
  const ops = P.liste.ops(), ind = M.indicateurs(E(), ops), t = { depenses: ind.depenses.valeur, revenus: ind.revenus.valeur };
  const sel = [...P.selection].filter((id) => E().operations[id]);
  const tout = el("input", { type: "checkbox", "aria-label": "Tout sélectionner", checked: sel.length > 0 && sel.length === ops.length,
    onchange: (e) => { P.selection = new Set(e.target.checked ? ops.map((o) => o.id) : []); P.liste.maj(); majBarreOps(); } });
  const enfants = [el("label", { class: "pl-tout" }, tout)];
  if (sel.length) {
    enfants.push(el("b", null, sel.length + " sélectionnée(s)"),
      el("button", { type: "button", class: "cmd", onclick: (e) => choisirCategorie(e.currentTarget, sel) }, "Classer…"),
      el("button", { type: "button", class: "cmd", onclick: async () => { await faire({ type: "valider", ids: sel }, { redessiner: false }); P.selection.clear(); rafraichirVue(); avis(sel.length + " opération(s) validée(s)"); } }, "Valider"),
      el("button", { type: "button", class: "pl-lien", onclick: () => { P.selection.clear(); P.liste.maj(); majBarreOps(); } }, "Annuler"));
  } else {
    enfants.push(el("span", null, el("b", null, String(ops.length)), " opération(s)"),
      el("span", null, "dépenses ", el("b", null, euros(t.depenses))), el("span", null, "revenus ", el("b", { class: "positif" }, euros(t.revenus))),
      ops.length ? el("button", { type: "button", class: "pl-lien", onclick: () => telecharger("ploutos-operations.csv", M.exporterCsv(E(), ops), "text/csv") }, "Exporter en CSV") : null);
    const n = sansRegle().length;
    if (n) enfants.push(el("span", { class: "secondaire", title: "Classe-les à la main : chaque correction crée une règle pour la prochaine fois." }, `${n} sans règle, à classer à la main`));
  }
  P.barreOps.replaceChildren(...enfants);
}

/* ---------------------------------------------------------------- Sélecteur de catégorie */
let flottant = null;
function fermerFlottant() { if (flottant) { flottant.remove(); flottant = null; document.removeEventListener("pointerdown", clicDehors, true); } }
function clicDehors(e) { if (flottant && !flottant.contains(e.target)) fermerFlottant(); }
function selecteur(ancre, { valeur, choisir, creation = true, groupes = false }) {
  fermerFlottant();
  const etat = E();
  const champ = el("input", { type: "search", placeholder: "Rechercher une catégorie…", "aria-label": "Rechercher une catégorie", autocomplete: "off" });
  const liste = el("div", { class: "pl-sel-liste", role: "listbox" });
  const boite = el("div", { class: "pl-flottant pl-selecteur", role: "dialog", "aria-label": "Choisir une catégorie" },
    el("div", { class: "pl-sel-tete" }, ICONE(I.recherche), champ, el("button", { type: "button", class: "pl-x", "aria-label": "Fermer", onclick: fermerFlottant }, ICONE(I.fermer))), liste);
  let items = [], actif = 0;
  const choix = (v) => { fermerFlottant(); ancre.focus && ancre.focus(); choisir(v); };
  function remplir() {
    const q = champ.value.trim();
    items = []; const enfants = [];
    const ajouter = (valeurItem, contenu, classe) => {
      const i = items.length;
      const b = el("div", { class: "pl-sel-item " + (classe || ""), role: "option", id: "pl-sel-" + i, "aria-selected": "false",
        onpointerdown: (e) => e.preventDefault(), onclick: () => (valeurItem === "__creer" ? creer(q) : choix(valeurItem)) }, contenu);
      if (valeurItem === valeur) b.classList.add("courante");
      items.push({ v: valeurItem, b }); enfants.push(b);
    };
    if (groupes && !q) { ajouter("", "Toutes les catégories"); ajouter("_aucune", "Non classées"); }
    if (!q && !groupes) {
      const freq = M.categoriesFrequentes(etat, 5);
      if (freq.length) {
        enfants.push(el("div", { class: "pl-sel-groupe" }, "Les plus utilisées"));
        for (const id of freq) { const c = M.categorie(etat, id), g = M.groupe(etat, c.groupe); ajouter(id, [el("i", { style: "background:" + g.couleur }), M.nomCategorie(etat, id), el("small", null, g.nom)]); }
      }
    }
    for (const { groupe, categories } of M.chercherCategories(etat, q)) {
      if (groupes) ajouter("g:" + groupe.id, [el("i", { style: "background:" + groupe.couleur }), el("b", null, groupe.nom), el("small", null, "tout le groupe")], "titre");
      else enfants.push(el("div", { class: "pl-sel-groupe" }, el("i", { style: "background:" + groupe.couleur }), groupe.nom));
      for (const c of categories) ajouter(c.id, [c.parent ? "↳ " + c.nom : c.nom], "enfant");
    }
    if (creation && q && !etat.config.categories.some((c) => M.normaliser(c.nom) === M.normaliser(q))) ajouter("__creer", ["Créer la catégorie « ", el("b", null, q), " »…"], "creer");
    if (!items.length) enfants.push(el("div", { class: "vide", style: "padding:10px" }, "Aucune catégorie."));
    liste.replaceChildren(...enfants);
    actif = Math.max(0, items.findIndex((x) => x.v === valeur && !q));
    if (q) actif = 0;
    marquer();
  }
  function marquer() {
    items.forEach((x, i) => x.b.setAttribute("aria-selected", i === actif ? "true" : "false"));
    if (items[actif]) { items[actif].b.scrollIntoView({ block: "nearest" }); champ.setAttribute("aria-activedescendant", items[actif].b.id); }
  }
  function creer(nom) {
    fermerFlottant();
    const etat2 = E();
    const actuelle = valeur && M.categorie(etat2, valeur);
    const groupe = el("select", { "aria-label": "Groupe" }, etat2.config.groupes.filter((g) => !g.archive).sort((a, b) => a.ordre - b.ordre)
      .map((g) => el("option", { value: g.id, selected: actuelle && actuelle.groupe === g.id }, g.nom)));
    const champNom = el("input", { type: "text", value: nom, "aria-label": "Nom" });
    dialogue("Nouvelle catégorie", el("div", { class: "pl-form" }, el("label", null, "Nom", champNom), el("label", null, "Dans le groupe", groupe)), [
      ["Créer", async (fermer) => {
        const n = champNom.value.trim(); if (!n) return;
        const id = groupe.value + "-" + M.normaliser(n).replace(/ /g, "-").slice(0, 28) + "-" + uid().slice(-4);
        await faire({ type: "categorie", categorie: { id, groupe: groupe.value, nom: n } }, { redessiner: false });
        fermer(); choisir(id);
      }, true]]);
  }
  champ.addEventListener("input", remplir);
  champ.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { actif = Math.min(items.length - 1, actif + 1); marquer(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { actif = Math.max(0, actif - 1); marquer(); e.preventDefault(); }
    else if (e.key === "Enter") { e.preventDefault(); const it = items[actif]; if (it) it.b.click(); }
    else if (e.key === "Escape") { fermerFlottant(); ancre.focus && ancre.focus(); }
  });
  document.body.append(boite);
  flottant = boite;
  if (innerWidth <= 760) boite.classList.add("plein");
  else {
    const r = ancre.getBoundingClientRect(), largeur = 340, hauteur = Math.min(420, innerHeight - 40);
    const gauche = Math.min(Math.max(12, r.right - largeur), innerWidth - largeur - 12);
    const dessous = innerHeight - r.bottom > hauteur + 12;
    Object.assign(boite.style, { left: gauche + "px", width: largeur + "px", maxHeight: hauteur + "px", top: (dessous ? r.bottom + 6 : Math.max(12, r.top - hauteur - 6)) + "px" });
  }
  remplir();
  champ.focus();
  setTimeout(() => document.addEventListener("pointerdown", clicDehors, true), 0);
}

/* ---------------------------------------------------------------- Dialogues */
function dialogue(titre, contenu, boutons = [], { large = false } = {}) {
  fermerFlottant();
  const voile = el("div", { class: "pl-voile", role: "presentation" });
  const fermer = () => { voile.remove(); document.removeEventListener("keydown", echap); };
  const echap = (e) => { if (e.key === "Escape" && !flottant) fermer(); };
  const boite = el("div", { class: "pl-dialogue panneau" + (large ? " large" : ""), role: "dialog", "aria-modal": "true", "aria-label": titre },
    el("div", { class: "p-titre" }, el("h2", null, titre), el("button", { type: "button", class: "pl-x", "aria-label": "Fermer", onclick: fermer }, ICONE(I.fermer))),
    el("div", { class: "pl-dialogue-corps" }, contenu),
    boutons.length ? el("div", { class: "pl-dialogue-pied" }, boutons.map(([texte, action, principal, danger]) =>
      el("button", { type: "button", class: "cmd" + (principal ? " pl-principal" : "") + (danger ? " pl-danger" : ""), onclick: () => action(fermer) }, texte))) : null);
  voile.append(boite);
  voile.addEventListener("pointerdown", (e) => { if (e.target === voile) fermer(); });
  document.addEventListener("keydown", echap);
  document.body.append(voile);
  const premier = boite.querySelector("input, select, textarea");
  (premier || boite.querySelector(".pl-dialogue-pied .cmd") || boite).focus?.();
  return { fermer, boite };
}
function confirmer(titre, texte, libelle, action, danger = true) {
  dialogue(titre, el("p", null, texte), [["Annuler", (f) => f()], [libelle, async (f) => { f(); await action(); }, !danger, danger]]);
}

/* ---------------------------------------------------------------- Règle après correction */
function proposerRegleApres(op, cat) {
  const etat = E();
  const c = M.categorie(etat, cat);
  avis(`Classée en ${c.nom}`);
  const deja = etat.config.regles.some((r) => r.action.categorie === cat && M.regleCorrespond(op, r));
  if (deja || !op.commercant) return;
  fermerSuggestion();
  // PLOUTOS apprend tout seul : la correction devient une règle, appliquée aux opérations semblables (sauf corrections manuelles).
  const regle = M.proposerRegle(op, cat);
  faire({ type: "regle", regle, appliquer: true }, { redessiner: false }).then((res) => {
    rafraichirVue();
    const autres = res.ids.filter((id) => id !== op.id).length;
    P.suggestion = el("div", { class: "pl-suggestion", role: "status" },
      el("span", null, "Retenu : ", el("b", null, "« " + op.commercant + " »"), " → ", el("b", null, c.nom), ".",
        el("span", { class: "secondaire" }, autres ? ` ${autres} autre(s) opération(s) classée(s) pareil, et les prochaines aussi.` : " Les prochaines seront classées pareil.")),
      el("button", { type: "button", class: "pl-lien", onclick: () => { fermerSuggestion(); editeurRegle(E().config.regles.find((r) => r.id === regle.id) || regle); } }, "Modifier"),
      el("button", { type: "button", class: "pl-lien danger", onclick: async () => { fermerSuggestion(); await faire({ type: "supprimer-regle", idRegle: regle.id }, { redessiner: false }); await faire({ type: "reclasser" }, { redessiner: false }); rafraichirVue(); avis("Règle annulée."); } }, "Annuler"));
    document.body.append(P.suggestion);
    clearTimeout(P.suggestionMinuteur);
    P.suggestionMinuteur = setTimeout(fermerSuggestion, 12000);
  });
}
function fermerSuggestion() { if (P.suggestion) { P.suggestion.remove(); P.suggestion = null; } }

/* ---------------------------------------------------------------- Éditeur de règle */
const CHAMPS = [["commercant", "Commerçant"], ["libelle", "Libellé d'origine"], ["type", "Type d'opération"], ["compte", "Compte"], ["sens", "Sens"], ["montant", "Montant (€)"]];
const OPS_TEXTE = [["contient", "contient"], ["commence", "commence par"], ["egal", "est exactement"], ["mot", "contient le mot"], ["regex", "expression régulière"]];
function editeurRegle(regle, { nouvelle = false } = {}) {
  const etat = E();
  const r = JSON.parse(JSON.stringify(regle));
  const zoneConds = el("div", { class: "pl-conds" });
  const apercu = el("div", { class: "pl-apercu-regle" });
  const appliquer = el("input", { type: "checkbox", checked: true });
  const renommer = el("input", { type: "text", value: r.action.commercant || "", placeholder: "facultatif", "aria-label": "Renommer le commerçant en" });
  let boutonCat;
  const majCat = () => { const c = M.categorie(etat, r.action.categorie); boutonCat.replaceChildren(c ? c.nom : "Choisir…", el("span", { "aria-hidden": "true" }, " ▾")); majApercu(); };
  boutonCat = el("button", { type: "button", class: "pl-choix", onclick: (e) => selecteur(e.currentTarget, { valeur: r.action.categorie, choisir: (v) => { r.action.categorie = v; majCat(); } }) });
  function ligneCond(c, i) {
    const champ = el("select", { "aria-label": "Champ", onchange: (e) => { c.champ = e.target.value; c.op = { compte: "egal", sens: "egal", montant: "entre" }[c.champ] || "contient"; c.valeur = c.champ === "sens" ? "debit" : c.champ === "compte" ? etat.config.comptes[0].id : ""; dessinerConds(); } },
      CHAMPS.map(([v, n]) => el("option", { value: v, selected: c.champ === v }, n)));
    let op, valeur;
    if (c.champ === "compte") {
      op = el("span", { class: "pl-op-fixe" }, "est");
      valeur = el("select", { onchange: (e) => { c.valeur = e.target.value; majApercu(); } }, etat.config.comptes.map((x) => el("option", { value: x.id, selected: c.valeur === x.id }, x.nom)));
    } else if (c.champ === "sens") {
      op = el("span", { class: "pl-op-fixe" }, "est");
      valeur = el("select", { onchange: (e) => { c.valeur = e.target.value; majApercu(); } }, [["debit", "une dépense"], ["credit", "une rentrée d'argent"]].map(([v, n]) => el("option", { value: v, selected: c.valeur === v }, n)));
    } else if (c.champ === "montant") {
      op = el("span", { class: "pl-op-fixe" }, "entre");
      valeur = el("span", { class: "pl-entre" },
        el("input", { type: "number", step: "0.01", min: "0", value: c.valeur ?? "", "aria-label": "Minimum", oninput: (e) => { c.valeur = e.target.value; majApercu(); } }), " et ",
        el("input", { type: "number", step: "0.01", min: "0", value: c.valeur2 ?? "", "aria-label": "Maximum", oninput: (e) => { c.valeur2 = e.target.value; majApercu(); } }));
    } else {
      op = el("select", { "aria-label": "Condition", onchange: (e) => { c.op = e.target.value; majApercu(); } }, OPS_TEXTE.map(([v, n]) => el("option", { value: v, selected: c.op === v }, n)));
      valeur = el("input", { type: "text", value: c.valeur, "aria-label": "Valeur", oninput: (e) => { c.valeur = e.target.value; majApercu(); } });
    }
    return el("div", { class: "pl-cond" }, i ? el("span", { class: "pl-et" }, "ET") : el("span", { class: "pl-et" }, "SI"), champ, op, valeur,
      r.conditions.length > 1 ? el("button", { type: "button", class: "pl-x", "aria-label": "Retirer la condition", onclick: () => { r.conditions.splice(i, 1); dessinerConds(); } }, ICONE(I.fermer)) : el("span"));
  }
  function dessinerConds() {
    zoneConds.replaceChildren(...r.conditions.map(ligneCond),
      el("button", { type: "button", class: "pl-lien", onclick: () => { r.conditions.push({ champ: "libelle", op: "contient", valeur: "" }); dessinerConds(); } }, "+ Ajouter une condition"));
    majApercu();
  }
  function valide() { return r.action.categorie && r.conditions.length && r.conditions.every((c) => c.champ === "montant" ? c.valeur !== "" && c.valeur2 !== "" : String(c.valeur ?? "").trim()); }
  function majApercu() {
    if (!valide()) { apercu.replaceChildren(el("span", { class: "secondaire" }, "Complète la règle pour voir les opérations concernées.")); return; }
    const cibles = M.operationsCibles(etat, r);
    const autres = cibles.filter((o) => o.categorie !== r.action.categorie);
    apercu.replaceChildren(el("div", null, el("b", null, String(cibles.length)), " opération(s) déjà importée(s) correspondent", autres.length !== cibles.length ? ` (dont ${autres.length} à reclasser)` : "", ". Les corrections manuelles ne sont jamais touchées."),
      el("ul", { class: "liste" }, cibles.slice(0, 5).map((o) => el("li", null, el("div", { class: "pl-mini" }, el("span", null, dateCourte(o.dateValeur)), el("span", null, o.commercant), el("span", { class: "secondaire" }, o.libelle), el("span", null, euros(o.montant, { signe: true })))))));
  }
  const contenu = el("div", { class: "pl-form" },
    el("div", { class: "pl-tuile-nom" }, "Conditions"), zoneConds,
    el("label", null, "Alors classer en", boutonCat),
    el("label", null, "Renommer le commerçant en", renommer),
    el("label", { class: "pl-bascule" }, appliquer, "Classer aussi les opérations déjà importées qui correspondent"),
    apercu);
  majCat(); dessinerConds();
  const boutons = [["Annuler", (f) => f()]];
  if (!nouvelle) boutons.push(["Supprimer", (f) => confirmer("Supprimer la règle", "Les opérations déjà classées par cette règle gardent leur catégorie.", "Supprimer", async () => { f(); await faire({ type: "supprimer-regle", idRegle: r.id }); })]);
  boutons.push(["Enregistrer", async (f) => {
    if (!valide()) return avis("Complète les conditions et la catégorie.", true);
    r.action.commercant = renommer.value.trim() || undefined;
    for (const c of r.conditions) if (c.champ === "montant") { c.valeur = String(c.valeur); c.valeur2 = String(c.valeur2); }
    f();
    const res = await faire({ type: "regle", regle: r, appliquer: appliquer.checked });
    avis("Règle enregistrée" + (res.ids.length ? " et appliquée à " + res.ids.length + " opération(s)" : ""));
  }, true]);
  dialogue(nouvelle ? "Nouvelle règle" : "Modifier la règle", contenu, boutons, { large: true });
}

/* ---------------------------------------------------------------- Détail d'une opération */
function detailOperation(id) {
  const etat = E(), o = etat.operations[id];
  if (!o) return;
  const compte = M.compte(etat, o.compte), lie = o.lien && etat.operations[o.lien], proche = o.doublonPossible && etat.operations[o.doublonPossible];
  const imps = M.provenances(o).map((id) => etat.imports.find((i) => i.id === id)).filter(Boolean);
  const nature = M.natureOp(etat, o);
  const reprise = o.reprise && etat.operations[o.reprise];
  const source = o.source === "manuel" ? "Corrigée à la main" : o.source === "virement" ? "Virement interne repéré automatiquement"
    : o.source === "ia" ? "Proposée par l'IA" : o.source === "reprise" ? "Reprise d'une opération du même tiers"
    : o.source && o.source.startsWith("regle:") ? "Règle : " + regleDe(o.source.slice(6)) : "Aucune règle ne correspond";
  const NATURES = { depense: "Dépense", remboursement: "Remboursement (déduit des dépenses)", revenu: "Revenu", interne: "Virement entre tes comptes", rapprocher: "Virement à rapprocher (exclu des totaux)", hors: "Vers un compte non suivi (à part)" };
  const moisAuto = (() => { const x = { ...o, moisForce: null }; return M.moisDe(etat, x); })();
  const choixMois = el("select", { "aria-label": "Mois de rattachement", onchange: async (e) => {
    const v = e.target.value; await faire({ type: "rattacher", ids: [id], mois: v === moisAuto ? null : v }, { redessiner: false }); rafraichirVue(); avis("Compté en " + nomMois(v).toLowerCase()); } },
    [-1, 0, 1].map((k) => decalerMois(o.dateValeur.slice(0, 7), k)).map((mo) => el("option", { value: mo, selected: M.moisDe(etat, o) === mo }, nomMois(mo) + (mo === moisAuto ? " (automatique)" : ""))));
  const note = el("textarea", { rows: 2, placeholder: "Ajouter une note…", "aria-label": "Note" }, o.note || "");
  const histo = etat.journal.filter((j) => j.details && Array.isArray(j.details.ids) && j.details.ids.includes(id)).slice(-8).reverse();
  let d;
  const actions = [];
  if (o.aValider) actions.push(el("button", { type: "button", class: "cmd pl-principal", onclick: async () => { d.fermer(); await faire({ type: "valider", ids: [id] }, { redessiner: false }); rafraichirVue(); } }, "Valider"));
  if (o.lien) actions.push(el("button", { type: "button", class: "cmd", onclick: async () => { d.fermer(); await faire({ type: "delier", idOp: id }, { redessiner: false }); rafraichirVue(); avis("Virement délié : les deux opérations sont reclassées."); } }, "Ce n'est pas un virement interne"));
  else actions.push(el("button", { type: "button", class: "cmd", onclick: () => { d.fermer(); lierA(id); } }, ICONE(I.lien), "Lier à un virement…"));
  const lignes = [
    ["Montant", el("b", { class: o.montant > 0 ? "positif" : "" }, euros(o.montant, { signe: true }))],
    ["Catégorie", pastilleCategorie(o)],
    ["Compte", compte ? compte.nom : o.compte],
    ["Nature", NATURES[nature]],
    ["Débitée le", dateLongue(o.dateValeur) + (o.heure ? " · " + o.heure.slice(0, 5) : "")],
    o.date !== o.dateValeur ? ["Achetée le", dateLongue(o.date)] : null,
    ["Comptée en", choixMois],
    ["Libellé d'origine", el("code", null, o.libelle)],
    ["Type", o.type || "—"],
    ["Classement", source],
    ["Lue dans", imps.length ? imps.map((i) => `${i.fichier || "fichier"} (${dateCourte(i.t.slice(0, 10))})`).join(", ") : "—"],
  ].filter(Boolean);
  const blocs = [el("dl", { class: "pl-dl" }, lignes.flatMap(([k, v]) => [el("dt", null, k), el("dd", null, v)]))];
  if (lie) blocs.push(el("div", { class: "pl-encart" }, el("b", null, "Virement entre tes comptes"), el("span", null, ` lié à ${euros(lie.montant, { signe: true })} sur ${M.compte(etat, lie.compte)?.nom} le ${dateLongue(lie.date)} (« ${lie.libelle} »). Il ne compte ni en dépense ni en revenu.`)));
  else if (nature === "rapprocher") blocs.push(el("div", { class: "pl-encart miel" }, el("b", null, "Virement à rapprocher"),
    el("span", null, " : il ressemble à un virement vers ou depuis un compte à toi, mais l'autre côté manque. Il est exclu des dépenses et revenus en attendant. S'il arrive au prochain import, il sera lié tout seul."),
    el("div", { class: "pl-boutons" },
      el("button", { type: "button", class: "pl-btn", onclick: () => { d.fermer(); lierA(id); } }, ICONE(I.lien), "Lier à l'autre côté…"),
      el("button", { type: "button", class: "pl-btn", onclick: async () => { d.fermer(); await faire({ type: "categoriser", ids: [id], categorie: M.ID_CATEGORIE.nonSuivi }, { redessiner: false }); rafraichirVue(); avis("Compté à part : vers un compte non suivi."); } }, "Compte à moi non suivi"),
      el("button", { type: "button", class: "pl-btn", onclick: (e) => choisirCategorie(e.currentTarget, [id]) }, o.montant < 0 ? "C'est une dépense…" : "C'est une rentrée…"))));
  if (reprise) blocs.push(el("div", { class: "pl-encart" }, el("b", null, "Reprise"), el("span", null, ` : annule ${euros(reprise.montant, { signe: true })} du ${dateLongue(reprise.dateValeur)} (« ${reprise.libelle} »). Les deux s'annulent dans les totaux.`)));
  if (proche) blocs.push(el("div", { class: "pl-encart rouge" }, el("b", null, "Doublon possible"), el("span", null, ` : une opération du même jour et du même montant existe déjà (« ${proche.libelle} »).`),
    el("div", { class: "pl-boutons" },
      el("button", { type: "button", class: "cmd pl-danger", onclick: async () => { d.fermer(); await faire({ type: "supprimer-operations", ids: [id] }, { redessiner: false }); rafraichirVue(); avis("Doublon supprimé."); } }, "C'est un doublon : supprimer"),
      el("button", { type: "button", class: "cmd", onclick: async () => { d.fermer(); await faire({ type: "valider", ids: [id] }, { redessiner: false }); rafraichirVue(); } }, "Ce n'est pas un doublon"))));
  blocs.push(note);
  const tags = el("input", { type: "text", maxlength: 200, value: (o.tags || []).map((t) => "#" + t).join(" "), placeholder: "Tags : #vacances-2026 #cadeau (cherchables dans Opérations)", "aria-label": "Tags" });
  tags.addEventListener("change", async () => { const v = tags.value.split(/[\s,]+/).filter(Boolean); await faire({ type: "tags", ids: [id], tags: v }, { redessiner: false }); tags.value = (E().operations[id].tags || []).map((t) => "#" + t).join(" "); rafraichirVue(); avis(v.length ? "Tags enregistrés" : "Tags retirés"); });
  blocs.push(el("label", { class: "pl-tags-champ" }, "Tags", tags));
  blocs.push(el("div", { class: "pl-boutons" }, actions));
  if (histo.length) blocs.push(el("details", { class: "pl-histo" }, el("summary", null, "Historique (" + histo.length + ")"),
    el("ul", { class: "liste" }, histo.map((j) => el("li", null, el("div", { class: "pl-mini" }, el("span", null, quand(j.t)), el("span", null, j.resume), el("span", { class: "secondaire" }, j.appareil)))))));
  d = dialogue(o.commercant, el("div", { class: "pl-detail" }, blocs));
  note.addEventListener("change", async () => { await faire({ type: "note", idOp: id, note: note.value }, { redessiner: false }); avis("Note enregistrée"); });
}
function regleDe(idRegle) {
  const r = E().config.regles.find((x) => x.id === idRegle) || M.BASES.find((x) => x.id === idRegle);
  return r ? M.decrireRegle(E(), r) + (r.origine === "base" ? " (règle de base)" : "") : "règle supprimée";
}
function lierA(id) {
  const etat = E(), o = etat.operations[id];
  const candidats = Object.values(etat.operations).filter((x) => x.compte !== o.compte && x.montant === -o.montant && M.ecartJours(x.dateValeur, o.dateValeur) <= 10)
    .sort((a, b) => M.ecartJours(a.dateValeur, o.dateValeur) - M.ecartJours(b.dateValeur, o.dateValeur));
  dialogue("Lier à un virement", candidats.length ? el("div", null, el("p", null, `Opérations de ${euros(-o.montant, { signe: true })} sur un autre compte, à 10 jours au plus :`),
    el("ul", { class: "liste" }, candidats.map((x) => el("li", null, el("button", { type: "button", class: "pl-mini bouton", onclick: async (e) => { e.target.closest(".pl-voile").remove(); await faire({ type: "lier", a: id, b: x.id }, { redessiner: false }); rafraichirVue(); avis("Virement interne lié."); } },
      el("span", null, dateCourte(x.date)), el("span", null, M.compte(etat, x.compte)?.nom), el("span", { class: "secondaire" }, x.libelle), el("span", null, euros(x.montant, { signe: true })))))))
    : el("p", null, "Aucune opération de montant opposé sur tes autres comptes. Importe l'autre relevé, ou classe-la en « Compte non suivi » si elle va vers un compte à toi que PLOUTOS ne suit pas."));
}

/* ---------------------------------------------------------------- Comptes */
function saisirSolde(compteId) {
  const c = M.compte(E(), compteId);
  const montant = el("input", { type: "text", inputmode: "decimal", placeholder: "ex. 1 234,56", "aria-label": "Solde" });
  const date = el("input", { type: "date", value: aujourdhui(), "aria-label": "Date" });
  const avec = el("input", { type: "radio", name: "pl-jour", checked: true }), sans = el("input", { type: "radio", name: "pl-jour" });
  dialogue("Solde de référence · " + c.nom, el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Le solde affiché par ta banque. PLOUTOS s'en sert comme point de départ attesté, et te montre l'écart avec son propre calcul."),
    el("label", null, "Solde (€)", montant), el("label", null, "Au", date),
    el("fieldset", { class: "pl-choix-jour" }, el("legend", null, "Ce solde inclut-il déjà les opérations de ce jour-là ?"),
      el("label", { class: "pl-bascule" }, avec, "Oui, elles sont déjà dedans"),
      el("label", { class: "pl-bascule" }, sans, "Non, c'est le solde du matin"))), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const v = M.centimes(montant.value);
      if (v == null || !date.value) return avis("Montant ou date invalide.", true);
      f(); await faire({ type: "solde", compte: compteId, date: date.value, montant: v, inclutJour: avec.checked });
      const ref = E().config.soldes.filter((x) => x.compte === compteId && x.source === "saisie").at(-1);
      avis(ref && ref.ecart ? `Solde enregistré. Écart de ${euros(ref.ecart, { signe: true })} avec le calcul : à expliquer.` : "Solde enregistré.", !!(ref && ref.ecart));
    }, true]]);
}
function vueComptes() {
  const etat = E(), auj = aujourdhui();
  const controles = M.controles(etat);
  const cartes = etat.config.comptes.map((c) => {
    const sol = M.solde(etat, c.id, auj);
    const n = Object.values(etat.operations).filter((o) => o.compte === c.id).length;
    const ctl = controles.filter((x) => x.compte === c.id && x.ecart);
    let justif = null;
    if (sol && sol.reference) {
      const r = sol.reference;
      justif = el("dl", { class: "pl-calcul" },
        el("dt", null, `Référence du ${dateCourte(r.date)} (${r.source === "releve" ? "relevé" : "saisie"}${r.source === "saisie" && r.inclutJour === false ? ", avant les opérations du jour" : ""})`), el("dd", null, euros(r.montant)),
        el("dt", null, `+ ${sol.mouvementsDepuis} opération(s) depuis`), el("dd", null, euros(sol.montant - r.montant, { signe: true })),
        el("dt", null, el("b", null, "= Solde " + (STATUTS[sol.statut] || STATUTS.inconnu)[0].toLowerCase())), el("dd", null, el("b", null, euros(sol.montant))));
    }
    return el("section", { class: "pl-carte pl-compte-carte" },
      el("div", { class: "pl-compte-tete" }, el("span", { class: "pl-avatar", "aria-hidden": "true" }, initiales(c.nom)),
        el("div", null, el("h2", null, c.nom), el("span", { class: "pl-doux" }, (etat.config.banques.find((b) => b.id === c.banque)?.nom || "") + (c.type === "epargne" ? " · épargne" : " · courant"))),
        sol ? puceStatut(sol.statut, sol.date) : puce("Aucun relevé")),
      el("div", { class: "pl-hero-montant petit" + (sol && sol.montant < 0 ? " negatif" : "") }, sol && sol.montant != null ? euros(sol.montant) : "—"),
      justif,
      sol && sol.ecart ? el("div", { class: "pl-encart corail" }, el("b", null, "Écart de " + euros(sol.ecart, { signe: true })), el("span", null, " entre ta dernière référence et le solde que PLOUTOS calculait à cette date. Il manque peut-être un relevé, ou une opération a été mal lue. Rien n'est corrigé en silence.")) : null,
      ctl.map((x) => el("div", { class: "pl-encart corail" }, el("b", null, `Contrôle du ${dateCourte(x.du)} au ${dateCourte(x.au)} : écart de ${euros(x.ecart, { signe: true })}`),
        el("span", null, ` (${euros(x.depart)} + ${euros(x.mouvements, { signe: true })} devrait faire ${euros(x.attendu)}, la référence dit ${euros(x.reel)}).`))),
      el("div", { class: "pl-boutons" },
        sol && sol.ids && sol.ids.length ? el("button", { type: "button", class: "pl-btn", onclick: () => justifier(`Opérations depuis la référence · ${c.nom}`, sol.ids, "Ajoutées au dernier solde de référence pour obtenir le solde calculé.") }, "Justifier le solde") : null,
        el("button", { type: "button", class: "pl-btn", onclick: () => aller("operations", { compte: c.id, periode: "tout", cible: "" }) }, n + " opérations"),
        el("button", { type: "button", class: "pl-btn principal", onclick: () => saisirSolde(c.id) }, "Saisir le solde")));
  });
  const imports = [...etat.imports].sort((a, x) => x.t.localeCompare(a.t));
  const seules = (i) => Object.values(etat.operations).filter((o) => { const p = M.provenances(o); return p.length === 1 && p[0] === i.id; }).length;
  return el("div", { class: "pl-pile" },
    cartePatrimoineNet(etat),
    el("div", { class: "pl-grille trois" }, cartes),
    carteCreditsActifs(etat),
    carteRepartition(etat),
    carte("Imports", el("span", { class: "pl-doux" }, imports.length + " fichier(s)"),
      imports.length ? el("ul", { class: "pl-imports" }, imports.map((i) => el("li", null,
        ICONE(I.fichier),
        el("span", null, el("b", null, i.fichier || "Relevé"), el("span", { class: "pl-doux" },
          `${etat.config.banques.find((b) => b.id === i.banque)?.nom || ""} · importé le ${dateLongue(i.t.slice(0, 10))}${i.periode ? " · du " + dateCourte(i.periode.du) + " au " + dateCourte(i.periode.au) : ""} · ${i.ajoutees} ajoutée(s), ${i.doublons} déjà connue(s)`)),
        i.controle ? puce(i.controle.ok ? "Relevé juste" : "Écart " + euros(i.controle.ecart), i.controle.ok ? "vert" : "corail") : null,
        i.soldeIgnore ? puce("Solde non retenu", "miel", "Le relevé ne tombe pas juste : son solde de clôture n'est pas pris comme référence") : null,
        el("button", { type: "button", class: "pl-lien danger", onclick: () => confirmer("Supprimer cet import",
          `${seules(i)} opération(s) lues seulement dans « ${i.fichier} » seront retirées, ainsi que son solde relevé. Celles que d'autres imports contiennent restent, avec tes corrections. L'action reste dans le journal.`,
          "Supprimer l'import", async () => { await faire({ type: "supprimer-import", importId: i.id }); avis("Import supprimé."); }) }, "Supprimer"))))
        : el("p", { class: "pl-doux" }, "Aucun import pour l'instant."),
      el("button", { type: "button", class: "pl-btn", onclick: () => aller("importer") }, ICONE(I.plus), "Importer un relevé")));
}

/* ---------------------------------------------------------------- Patrimoine net (spec 7.9)
   Patrimoine net = comptes + actifs valorisés − capital restant dû des crédits, à une date.
   Une somme à laquelle il manque un compte, un actif ou un crédit n'est jamais appelée « patrimoine net » :
   elle est dite partielle, avec la liste de ce qui manque. */
const MOIS_COURTS_PN = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const finDeMois = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);
const moisAvant = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 - n, 1)); return d.toISOString().slice(0, 7); };
function patrimoineNet(etat, date, histo = new Map()) {
  const auj = aujourdhui(), courant = date >= auj, manques = [], dates = [];
  const r = { liquidites: 0, epargne: 0, investissements: 0, autres: 0, dettes: 0 }, n = {}, manque = {};
  const ajouter = (k, m) => { r[k] += m; n[k] = (n[k] || 0) + 1; }, rater = (k, texte) => { manques.push(texte); manque[k] = true; };
  for (const c of etat.config.comptes.filter((x) => !x.archive)) {
    let m = null, dv = null;
    if (courant) { const so = M.solde(etat, c.id, auj); if (so && so.montant != null) { m = so.montant; dv = so.date; } }
    else {
      if (!histo.has(c.id)) histo.set(c.id, M.historiqueSolde(etat, c.id));
      const h = histo.get(c.id), p = h.length && h[0].date <= date ? h.filter((x) => x.date <= date).at(-1) : null;
      if (p) { m = p.montant; dv = p.date; }
    }
    const k = c.type === "epargne" ? "epargne" : "liquidites";
    if (m == null) { rater(k, "solde de " + c.nom); continue; }
    ajouter(k, m); dates.push(dv);
  }
  for (const a of etat.config.actifs || []) {
    const v = (a.valeurs || []).filter((x) => x.date <= date).sort((x, y) => x.date.localeCompare(y.date)).at(-1);
    const k = a.type === "actions" || a.type === "etf" ? "investissements" : a.type === "livret" ? "epargne" : "autres";
    if (!v) { rater(k, "valeur de " + a.nom); continue; }
    ajouter(k, v.montant); dates.push(v.date);
  }
  const ym = date.slice(0, 7);
  for (const c of etat.config.credits || []) {
    const su = suiviCredit(c);
    if (su.erreur) { rater("dettes", "capital restant de " + c.nom); continue; }
    if (ym < moisAvant(c.debut, 1)) continue;  // pas encore emprunté à cette date
    const l = su.lignes.filter((x) => x.mois <= ym).at(-1);
    ajouter("dettes", Math.round((l ? l.restant : c.capital / 100) * 100));
  }
  const actifs = r.liquidites + r.epargne + r.investissements + r.autres;
  return { ...r, nombre: n, manque, actifs, net: actifs - r.dettes, complet: !manques.length, manques, plusAncienne: dates.sort()[0] || null, date };
}
function cartePatrimoineNet(etat) {
  const auj = aujourdhui(), now = patrimoineNet(etat, auj), histo = new Map();
  const points = [];
  for (let i = 11; i >= 1; i--) { const ym = moisAvant(auj.slice(0, 7), i); points.push(patrimoineNet(etat, finDeMois(ym), histo)); }
  points.push(now);
  const vus = points.filter((p) => p.actifs || p.dettes);
  const W = 560, H = 140, vals = vus.map((p) => p.net), min = Math.min(0, ...vals), max = Math.max(0, ...vals), e = max - min || 1;
  const x = (i) => 24 + i / Math.max(1, points.length - 1) * (W - 48), y = (v) => H - 22 - (v - min) / e * (H - 40);
  const graphe = vus.length >= 2 ? s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-pn-graphe", role: "img", "aria-label": "Patrimoine net en fin de mois sur 12 mois. " + points.map((p) => moisLong(p.date.slice(0, 7)) + " : " + (p.actifs || p.dettes ? euros(p.net) + (p.complet ? "" : " (partiel)") : "non disponible")).join(", ") },
    s("line", { x1: 24, x2: W - 24, y1: y(0), y2: y(0), class: "pl-pn-zero" }),
    s("path", { d: points.map((p, i) => [p, i]).filter(([p]) => p.actifs || p.dettes).map(([p, i], k) => (k ? "L" : "M") + x(i).toFixed(1) + " " + y(p.net).toFixed(1)).join(" "), class: "pl-pn-ligne" }),
    ...points.map((p, i) => p.actifs || p.dettes ? s("circle", { cx: x(i), cy: y(p.net), r: 4, class: "pl-pn-point" + (p.complet ? "" : " partiel") }, s("title", null, moisLong(p.date.slice(0, 7)) + " : " + euros(p.net) + (p.complet ? "" : " (partiel : il manque " + p.manques.join(", ") + ")"))) : null),
    ...points.map((p, i) => i % 2 === (points.length - 1) % 2 ? s("text", { x: x(i), y: H - 4, "text-anchor": "middle", class: "pl-pn-mois" }, MOIS_COURTS_PN[+p.date.slice(5, 7) - 1]) : null)) : null;
  // Une catégorie sans aucune valeur connue n'affiche jamais 0 : « non disponible » s'il manque une valeur, « aucun » si rien n'est suivi.
  const ligne = (nom, k, aide, signe = 1) => [el("dt", null, nom), el("dd", { title: aide || "" },
    !now.nombre[k] ? el("span", { class: "pl-doux" }, now.manque[k] ? "non disponible" : "aucun suivi") : euros(signe * now[k]) + (now.manque[k] ? " (partiel)" : ""))];
  return carte(now.complet ? "Patrimoine net" : "Patrimoine (partiel)",
    puce(now.complet ? "Complet" : "Partiel", now.complet ? "vert" : "miel", now.complet ? "Tous les comptes, actifs et crédits suivis ont une valeur." : "Il manque : " + now.manques.join(", ") + ". Ce n'est donc pas un patrimoine net."),
    el("div", { class: "pl-pn" },
      el("div", { class: "pl-pn-total" }, now.plusAncienne ? el("b", { class: "pl-montant" }, euros(now.net)) : el("b", { class: "pl-montant pl-doux" }, "non disponible"),
        el("span", { class: "pl-doux" }, now.plusAncienne ? "valeur la plus ancienne : " + dateCourte(now.plusAncienne) : "aucune valeur connue"),
        now.complet ? null : el("span", { class: "pl-encart miel" }, "Partiel : il manque " + now.manques.join(", ") + ".")),
      el("dl", { class: "pl-calcul" },
        ...ligne("Comptes courants", "liquidites", "Soldes des comptes courants suivis"),
        ...ligne("Épargne", "epargne", "Comptes d'épargne et livrets"),
        ...ligne("Investissements", "investissements", "Actions et ETF, dernière valeur saisie"),
        ...ligne("Autres actifs", "autres", "Assurance vie, immobilier, autres"),
        ...ligne("− Capital restant dû", "dettes", "Calculé d'après les contrats de crédit saisis", -1),
        el("dt", null, el("b", null, now.complet ? "= Patrimoine net" : "= Total partiel")), el("dd", null, el("b", null, now.plusAncienne ? euros(now.net) : "non disponible")))),
    graphe ? el("div", null, graphe, el("p", { class: "pl-doux" }, "Fin de chaque mois, 12 mois. Point creux = valeur partielle (survole-le pour savoir ce qui manque). Les comptes sont repris de leur historique recalé sur les relevés, les actifs à leur dernière valeur connue à cette date.")) : el("p", { class: "pl-doux" }, "Historique non disponible : il faut au moins deux fins de mois avec des valeurs."));
}

/* ---------------------------------------------------------------- Crédits et actifs suivis (spec 7.5, 7.14) */
const TYPES_ACTIF = [["livret", "Livret"], ["actions", "Actions"], ["etf", "ETF"], ["assurance-vie", "Assurance vie"], ["immobilier", "Immobilier"], ["autre", "Autre"]];
const VALORISATIONS = { releve: ["Relevé", "vert", "Valeur lue sur un relevé ou une attestation"], cours: ["Cours × quantité", "lilas", "Quantité détenue × cours saisi à cette date"], estimation: ["Estimation", "miel", "Valeur estimée par toi, sans document"] };
const moisLong = (ym) => ym ? MOIS_LONGS[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4) : "";
const suiviCredit = (c) => SIM() ? SIM().creditSuivi({ ...c, capital: c.capital / 100, assurance: (c.assurance || 0) / 100, remboursements: (c.remboursements || []).map((r) => ({ ...r, montant: r.montant / 100 })) }, moisCourant()) : { erreur: "Module de calcul indisponible." };
const derniereValeur = (a) => (a.valeurs || []).slice().sort((x, y) => x.date.localeCompare(y.date)).at(-1) || null;
function formCredit(c) {
  const v = (x) => (x == null ? "" : String(x / 100).replace(".", ","));
  const nom = el("input", { type: "text", maxlength: 60, value: c ? c.nom : "", placeholder: "ex. Prêt étudiant" });
  const capital = el("input", { type: "text", inputmode: "decimal", value: c ? v(c.capital) : "" });
  const taux = el("input", { type: "text", inputmode: "decimal", value: c ? String(c.taux).replace(".", ",") : "" });
  const duree = el("input", { type: "text", inputmode: "numeric", value: c ? String(c.dureeMois) : "" });
  const debut = el("input", { type: "month", value: c ? c.debut : "" });
  const assurance = el("input", { type: "text", inputmode: "decimal", value: c ? v(c.assurance || 0) : "0" });
  const jour = el("input", { type: "text", inputmode: "numeric", value: c && c.jour ? String(c.jour) : "", placeholder: "facultatif, ex. 5" });
  dialogue(c ? "Modifier le crédit" : "Ajouter un crédit", el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Les informations de ton contrat de prêt. Le capital restant est ensuite calculé échéance par échéance : compare-le au tableau d'amortissement de ta banque."),
    el("label", null, "Nom", nom), el("label", null, "Capital emprunté (€)", capital), el("label", null, "Taux nominal annuel (%)", taux),
    el("label", null, "Durée (mois)", duree), el("label", null, "Première échéance", debut), el("label", null, "Assurance par mois (€)", assurance), el("label", null, "Jour du prélèvement (pour le calendrier)", jour)), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const j = jour.value.trim() ? Number(jour.value) : null;
      if (j != null && !(Number.isInteger(j) && j >= 1 && j <= 31)) return avis("Jour du prélèvement : entre 1 et 31.", true);
      const cap = M.centimes(capital.value), ass = M.centimes(assurance.value || "0"), tx = Number(String(taux.value).replace(",", ".")), du = Number(duree.value);
      if (!nom.value.trim() || cap == null || cap <= 0 || !Number.isFinite(tx) || tx < 0 || !Number.isInteger(du) || du <= 0 || du > 600 || !/^\d{4}-\d{2}$/.test(debut.value) || ass == null || ass < 0)
        return avis("Vérifie le nom, le capital, le taux, la durée (en mois) et la première échéance.", true);
      f(); await faire({ type: "credit", credit: { ...(c || {}), id: c ? c.id : "c" + uid(), nom: nom.value.trim(), capital: cap, taux: tx, dureeMois: du, debut: debut.value, assurance: ass, jour: j, remboursements: c ? c.remboursements || [] : [] } });
      avis("Crédit enregistré.");
    }, true]]);
}
function formRemboursement(c) {
  const mois = el("input", { type: "month", value: moisCourant() });
  const montant = el("input", { type: "text", inputmode: "decimal", placeholder: "ex. 5 000" });
  const mode = el("select", null, el("option", { value: "duree" }, "Durée réduite, même mensualité"), el("option", { value: "mensualite" }, "Mensualité réduite, même durée"));
  dialogue("Remboursement anticipé effectué · " + c.nom, el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Un remboursement déjà fait, tel que ta banque l'a enregistré. Pour en tester un, utilise le simulateur."),
    el("label", null, "Mois", mois), el("label", null, "Montant (€)", montant), el("label", null, "Effet", mode)), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const v = M.centimes(montant.value);
      if (v == null || v <= 0 || !/^\d{4}-\d{2}$/.test(mois.value) || mois.value < c.debut) return avis("Mois ou montant invalide.", true);
      f(); await faire({ type: "credit", credit: { ...c, remboursements: [...(c.remboursements || []), { id: "r" + uid(), mois: mois.value, montant: v, mode: mode.value }] } });
      avis("Remboursement enregistré.");
    }, true]]);
}
function formActif(a) {
  const nom = el("input", { type: "text", maxlength: 60, value: a ? a.nom : "", placeholder: "ex. PEA, Livret A, ETF Monde" });
  const type = el("select", null, TYPES_ACTIF.map(([v, n]) => el("option", { value: v, selected: a && a.type === v }, n)));
  const valo = el("select", null, Object.entries(VALORISATIONS).map(([v, [n]]) => el("option", { value: v }, n)));
  const date = el("input", { type: "date", value: aujourdhui() });
  const montant = el("input", { type: "text", inputmode: "decimal", placeholder: "Valeur totale (€)" });
  const quantite = el("input", { type: "text", inputmode: "decimal", placeholder: "Quantité" });
  const cours = el("input", { type: "text", inputmode: "decimal", placeholder: "Cours (€)" });
  const ligneCours = el("div", { class: "pl-actif-cours", hidden: true }, el("label", null, "Quantité", quantite), el("label", null, "Cours unitaire (€)", cours));
  const ligneMontant = el("label", null, "Valeur (€)", montant);
  valo.onchange = () => { ligneCours.hidden = valo.value !== "cours"; ligneMontant.hidden = valo.value === "cours"; };
  if (a) { const d = derniereValeur(a); if (d) { valo.value = d.methode; valo.onchange(); } }
  dialogue(a ? "Nouvelle valeur · " + a.nom : "Ajouter un actif", el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Un actif non relié à un relevé importé. Chaque valeur est datée et garde sa méthode : elle n'est jamais mise à jour toute seule."),
    a ? null : el("label", null, "Nom", nom), a ? null : el("label", null, "Type", type),
    el("label", null, "Méthode de valorisation", valo), el("label", null, "Date", date), ligneMontant, ligneCours), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      let v = M.centimes(montant.value), q = null, c = null;
      if (valo.value === "cours") { q = Number(String(quantite.value).replace(",", ".")); c = M.centimes(cours.value); v = Number.isFinite(q) && c != null ? Math.round(q * c) : null; }
      if ((!a && !nom.value.trim()) || v == null || v < 0 || !date.value) return avis("Nom, date ou valeur invalide.", true);
      const valeur = { date: date.value, montant: v, methode: valo.value, ...(q != null ? { quantite: q, cours: c } : {}) };
      const base = a || { id: "a" + uid(), nom: nom.value.trim(), type: type.value, valeurs: [] };
      f(); await faire({ type: "actif", actif: { ...base, valeurs: [...(base.valeurs || []).filter((x) => x.date !== valeur.date), valeur] } });
      avis("Valeur enregistrée.");
    }, true]]);
}
const NOMS_MOUVEMENT = { achat: "Achat", vente: "Vente", dividende: "Dividende", frais: "Frais", versement: "Versement", retrait: "Retrait" };
function formMouvement(a) {
  const avecParts = a.type === "actions" || a.type === "etf";
  const types = avecParts ? ["achat", "vente", "dividende", "frais"] : ["versement", "retrait", "dividende", "frais"];
  const type = el("select", null, types.map((t) => el("option", { value: t }, NOMS_MOUVEMENT[t])));
  const date = el("input", { type: "date", value: aujourdhui() });
  const quantite = el("input", { type: "text", inputmode: "decimal", placeholder: "ex. 3,5" });
  const montant = el("input", { type: "text", inputmode: "decimal", placeholder: "Montant (€)" });
  const frais = el("input", { type: "text", inputmode: "decimal", value: "0" });
  const lQte = el("label", null, "Quantité", quantite), lFrais = el("label", null, "Frais de l'opération (€)", frais);
  const lMontant = el("label", null, "Montant (€)", montant);
  const maj = () => { const t = type.value; lQte.hidden = !(t === "achat" || t === "vente"); lFrais.hidden = !(t === "achat" || t === "vente");
    lMontant.firstChild.textContent = t === "achat" ? "Montant payé hors frais (€)" : t === "vente" ? "Montant reçu avant frais (€)" : "Montant (€)"; };
  type.onchange = maj; maj();
  dialogue("Mouvement · " + a.nom, el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Un mouvement réellement passé, tel qu'il figure sur l'avis d'opéré ou le relevé. Il sert au prix de revient, aux plus-values et aux dividendes ; il ne change pas la valeur de l'actif (saisis-la avec « Nouvelle valeur »)."),
    el("label", null, "Type", type), el("label", null, "Date", date), lQte, lMontant, lFrais), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const t = type.value, m = M.centimes(montant.value), fr = M.centimes(frais.value || "0"), q = Number(String(quantite.value).replace(",", "."));
      const parts = t === "achat" || t === "vente";
      if (m == null || m <= 0 || !date.value || (parts && (!Number.isFinite(q) || q <= 0)) || (parts && (fr == null || fr < 0))) return avis("Vérifie la date, le montant" + (parts ? ", la quantité et les frais." : "."), true);
      const mv = { id: "m" + uid(), date: date.value, type: t, montant: m, ...(parts ? { quantite: q, frais: fr } : {}) };
      const test = M.performanceActif({ ...a, mouvements: [...(a.mouvements || []), mv] });
      if (test && test.alertes.some((x) => /plus de parts vendues/.test(x))) return avis("Cette vente dépasse les parts détenues à cette date.", true);
      f(); await faire({ type: "actif", actif: { ...a, mouvements: [...(a.mouvements || []), mv] } });
      avis("Mouvement enregistré.");
    }, true]]);
}
function blocPerformance(a) {
  const p = M.performanceActif(a);
  if (!p) return null;
  const ligne = (n, v, aide) => [el("dt", { title: aide || null }, n), el("dd", null, v)];
  const signe = (c) => c == null ? el("span", { class: "pl-doux" }, "non disponible") : el("b", { class: "pl-montant" + (c < 0 ? " negatif" : "") }, euros(c, { signe: true }));
  return el("details", { class: "pl-sim-detail pl-perf" },
    el("summary", null, "Performance · " + (p.latent == null ? "plus-value latente non disponible" : "latente " + euros(p.latent, { signe: true }) + (p.latentPct != null ? " (" + (p.latentPct >= 0 ? "+" : "") + p.latentPct.toFixed(1).replace(".", ",") + " %)" : ""))),
    el("dl", { class: "pl-credit-chiffres" },
      p.pru != null ? ligne("Parts détenues", String(p.quantite).replace(".", ",")) : null,
      ligne("Coût des parts détenues", euros(p.cout), "Prix de revient : achats et frais d'achat, moins le coût moyen des parts vendues (ou versements moins retraits)"),
      p.pru != null ? ligne("Prix de revient unitaire", euros(p.pru), "Coût moyen pondéré, frais d'achat compris") : null,
      ligne("Valeur retenue", p.valeur != null ? euros(p.valeur) + " au " + dateCourte(p.valeurDate) + " " + p.valeurDate.slice(0, 4) : el("span", { class: "pl-doux" }, "non disponible")),
      ligne("Plus-value latente", signe(p.latent), "Valeur retenue − coût des parts détenues"),
      ligne("Plus-value réalisée", signe(p.realise), "Ventes nettes de frais − coût moyen des parts vendues"),
      ligne("Dividendes reçus", euros(p.dividendes)),
      ligne("Frais payés", euros(p.frais), "Frais d'achat et de vente, et frais saisis à part"),
      ligne("Résultat total", signe(p.total), "Latente + réalisée + dividendes − frais saisis à part (les frais d'achat sont déjà dans le coût)")),
    p.alertes.map((x) => el("p", { class: "pl-encart miel" }, x)),
    el("div", { class: "pl-sim-table" }, el("table", null,
      el("thead", null, el("tr", null, ["Date", "Type", "Quantité", "Montant", "Frais", ""].map((h) => el("th", null, h)))),
      el("tbody", null, (a.mouvements || []).slice().sort((x, y) => y.date.localeCompare(x.date)).map((m) => el("tr", null,
        el("td", null, dateCourte(m.date) + " " + m.date.slice(0, 4)), el("td", null, NOMS_MOUVEMENT[m.type] || m.type),
        el("td", null, m.quantite != null ? String(m.quantite).replace(".", ",") : "—"), el("td", null, euros(m.montant)), el("td", null, m.frais != null ? euros(m.frais) : "—"),
        el("td", null, el("button", { type: "button", class: "pl-lien danger", "aria-label": "Retirer le mouvement du " + m.date, onclick: async () => {
          await faire({ type: "actif", actif: { ...a, mouvements: (a.mouvements || []).filter((x) => x.id !== m.id) } }); avis("Mouvement retiré.");
        } }, "Retirer"))))))),
    el("p", { class: "pl-doux" }, "Calculé à partir de tes mouvements saisis et de la dernière valeur saisie. Ce n'est pas un relevé de ton courtier : compare avec lui."));
}
function carteRepartition(etat) {
  const actifs = etat.config.actifs || [];
  if (!actifs.length) return null;
  const r = M.allocation(actifs, aujourdhui());
  const nomType = (t) => (TYPES_ACTIF.find(([v]) => v === t) || [0, t])[1];
  return carte("Répartition des placements", r.complet ? puce("Complète", "vert") : puce("Partielle", "miel", "Sans valeur : " + r.manques.join(", ")),
    r.parts.length ? el("div", { class: "pl-repartition" }, r.parts.map((x) => el("div", { class: "pl-rep-ligne" },
      el("span", { class: "pl-rep-nom" }, nomType(x.type)),
      el("span", { class: "pl-rep-barre", role: "img", "aria-label": nomType(x.type) + " : " + x.pct.toFixed(1).replace(".", ",") + " %" }, el("span", { style: "width:" + x.pct.toFixed(1) + "%" })),
      el("span", { class: "pl-rep-val" }, x.pct.toFixed(1).replace(".", ",") + " % · " + euros(x.montant, { rond: true }))))) : el("p", { class: "pl-doux" }, "Répartition non disponible : aucun actif n'a de valeur saisie."),
    r.manques.length ? el("p", { class: "pl-doux" }, "Sans valeur, donc absents de la répartition : " + r.manques.join(", ") + ".") : null,
    el("p", { class: "pl-doux" }, "Par type d'actif, à la dernière valeur saisie de chacun. Les comptes importés n'y sont pas : ils sont dans le patrimoine net."));
}
function simulerAnticipe(c, s) {
  P.sim = { type: "anticipe", brut: { capital: String(c.capital / 100).replace(".", ","), taux: String(c.taux).replace(".", ","), dureeMois: String(c.dureeMois), assurance: String((c.assurance || 0) / 100).replace(".", ","), apres: String(Math.min(s.echeancesPayees, Math.max(0, s.lignes.length - 1))) },
    id: null, nom: "", compare: new Set(), source: "Pré-rempli avec le contrat « " + c.nom + " ». Les remboursements déjà effectués ne sont pas repris : c'est une hypothèse." };
  memo.ecrire("sim-type", "anticipe");
  aller("simulations");
}
/* Actif → veille PHÉMÈ (spec 8.12, 11.8) : une règle est proposée avec le nom de l'actif, désactivée, à vérifier
   et tester dans PHÉMÈ (un nom proche peut désigner un autre instrument). Aucun montant ne quitte PLOUTOS. */
const dansVeille = (a) => { try { return JSON.parse(localStorage.getItem("nexus-veille") || "[]").some((r) => r.actif === a.id); } catch { return false; } };
function proposerVeille(a) {
  if (dansVeille(a)) return avis("Une règle de veille existe déjà pour cet actif : ouvre PHÉMÈ, onglet Veille.");
  const mots = el("input", { type: "text", maxlength: 120, value: a.nom, "aria-label": "Mots-clés de la règle" });
  dialogue("Suivre l'actualité · " + a.nom, el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Une règle de veille est créée dans PHÉMÈ, désactivée : teste-la puis active-la. Choisis des mots précis (nom exact, code ISIN, ticker) pour éviter un instrument au nom voisin. Seuls ces mots sont utilisés, jamais les montants."),
    el("label", null, "Mots-clés (séparés par des virgules)", mots)), [
    ["Annuler", (f) => f()],
    ["Créer la règle", (f) => {
      if (!mots.value.trim()) return avis("Ajoute au moins un mot-clé.", true);
      const l = JSON.parse(localStorage.getItem("nexus-veille") || "[]");
      l.push({ id: "v" + Date.now().toString(36), sujet: a.nom, mots: mots.value, exclus: "", dossier: "Patrimoine", source: "Tout", langue: "toutes", active: false, actif: a.id });
      localStorage.setItem("nexus-veille", JSON.stringify(l));
      f(); avis("Règle créée, désactivée, dans le dossier Patrimoine de la veille PHÉMÈ."); dessiner();
    }, true]]);
}
function carteCreditsActifs(etat) {
  const credits = etat.config.credits || [], actifs = etat.config.actifs || [];
  const lignesCredits = credits.map((c) => {
    const s = suiviCredit(c);
    if (s.erreur) return el("li", null, el("b", null, c.nom), el("span", { class: "pl-encart corail" }, s.erreur));
    const conf = el("span", { hidden: true }, "Retirer ce crédit ? ", el("button", { type: "button", class: "pl-lien danger", onclick: async () => { await faire({ type: "credit", credit: { id: c.id, nom: c.nom }, supprimer: true }); avis("Crédit retiré."); } }, "Oui"),
      el("button", { type: "button", class: "pl-lien", onclick: (e) => { e.target.parentNode.hidden = true; } }, "Non"));
    return el("li", { class: "pl-credit" },
      el("div", { class: "pl-credit-tete" }, el("b", null, c.nom), puce(s.termine ? "Remboursé" : "Calculé d'après le contrat", s.termine ? "vert" : "miel", "Échéances calculées à partir du capital, du taux et de la durée saisis, et des remboursements anticipés enregistrés. Ce n'est pas un relevé de la banque.")),
      el("dl", { class: "pl-credit-chiffres" },
        el("dt", null, "Capital emprunté"), el("dd", null, euros(c.capital)),
        el("dt", null, "Capital restant (estimé)"), el("dd", null, el("b", null, euros(Math.round(s.restant * 100)))),
        el("dt", null, "Taux nominal"), el("dd", null, String(c.taux).replace(".", ",") + " %"),
        el("dt", null, "Mensualité"), el("dd", null, euros(Math.round(s.mensualite * 100)) + (c.assurance ? " + " + euros(c.assurance) + " d'assurance" : "")),
        el("dt", null, "Fin prévue"), el("dd", null, moisLong(s.fin) + " · " + s.echeancesRestantes + " échéance" + (s.echeancesRestantes > 1 ? "s" : "") + " restante" + (s.echeancesRestantes > 1 ? "s" : "")),
        el("dt", null, "Intérêts payés / restants"), el("dd", null, euros(Math.round(s.interetsPayes * 100)) + " / " + euros(Math.round(s.interetsRestants * 100))),
        s.rembourseAnticipe ? el("dt", null, "Remboursé par anticipation") : null, s.rembourseAnticipe ? el("dd", null, euros(Math.round(s.rembourseAnticipe * 100)) + " (" + (c.remboursements || []).length + " fois, saisi)") : null),
      el("details", { class: "pl-sim-detail" }, el("summary", null, "Échéancier"), el("div", { class: "pl-sim-table" }, el("table", null,
        el("thead", null, el("tr", null, ["Mois", "Échéance", "Intérêts", "Capital", "Restant dû"].map((h) => el("th", null, h)))),
        el("tbody", null, s.lignes.map((l, i) => el("tr", { class: i < s.echeancesPayees ? "pl-passe" : null }, el("td", null, l.mois.slice(5, 7) + "/" + l.mois.slice(0, 4)),
          [l.mensualite, l.interets, l.capital, l.restant].map((x) => el("td", null, euros(Math.round(x * 100)))))))))),
      el("div", { class: "pl-sim-btns" },
        s.termine ? null : el("button", { type: "button", class: "pl-lien", onclick: () => simulerAnticipe(c, s) }, "Simuler un remboursement anticipé"),
        s.termine ? null : el("button", { type: "button", class: "pl-lien", onclick: () => formRemboursement(c) }, "Noter un remboursement effectué"),
        el("button", { type: "button", class: "pl-lien", onclick: () => formCredit(c) }, "Modifier"),
        el("button", { type: "button", class: "pl-lien danger", onclick: () => { conf.hidden = false; } }, "Retirer"), conf));
  });
  const lignesActifs = actifs.map((a) => {
    const d = derniereValeur(a), [mn, ton, aide] = d ? VALORISATIONS[d.methode] || VALORISATIONS.estimation : [];
    const conf = el("span", { hidden: true }, "Retirer cet actif et son historique ? ", el("button", { type: "button", class: "pl-lien danger", onclick: async () => { await faire({ type: "actif", actif: { id: a.id, nom: a.nom }, supprimer: true }); avis("Actif retiré."); } }, "Oui"),
      el("button", { type: "button", class: "pl-lien", onclick: (e) => { e.target.parentNode.hidden = true; } }, "Non"));
    return el("li", null,
      el("span", { class: "pl-sim-nom" }, el("b", null, a.nom), el("span", { class: "pl-doux" }, " · " + ((TYPES_ACTIF.find(([v]) => v === a.type) || [])[1] || a.type))),
      d ? el("span", null, el("b", { class: "pl-montant" }, euros(d.montant)), " ", puce(mn, ton, aide), el("span", { class: "pl-doux" }, " au " + dateCourte(d.date) + " " + d.date.slice(0, 4) + (d.quantite != null ? " · " + String(d.quantite).replace(".", ",") + " × " + euros(d.cours) : "")))
        : el("span", { class: "pl-doux" }, "non disponible"),
      (a.valeurs || []).length > 1 ? el("span", { class: "pl-doux" }, (a.valeurs.length) + " valeurs datées") : null,
      blocPerformance(a),
      el("span", { class: "pl-sim-btns" }, el("button", { type: "button", class: "pl-lien", onclick: () => formActif(a) }, "Nouvelle valeur"),
        a.type !== "immobilier" ? el("button", { type: "button", class: "pl-lien", onclick: () => formMouvement(a) }, "Ajouter un mouvement") : null,
        a.type === "actions" || a.type === "etf" ? el("button", { type: "button", class: "pl-lien", onclick: () => proposerVeille(a) }, dansVeille(a) ? "Dans la veille PHÉMÈ" : "Suivre l'actualité") : null,
        el("button", { type: "button", class: "pl-lien danger", onclick: () => { conf.hidden = false; } }, "Retirer"), conf));
  });
  return el("div", { class: "pl-grille deux pl-suivis" },
    carte("Crédits suivis", el("button", { type: "button", class: "pl-btn", onclick: () => formCredit(null) }, ICONE(I.plus), "Ajouter"),
      credits.length ? el("ul", { class: "pl-sim-liste" }, lignesCredits) : el("p", { class: "pl-doux" }, "Aucun crédit suivi. Ajoute un prêt avec les informations de ton contrat pour suivre le capital restant, les intérêts et l'échéancier.")),
    carte("Autres actifs", el("button", { type: "button", class: "pl-btn", onclick: () => formActif(null) }, ICONE(I.plus), "Ajouter"),
      actifs.length ? el("ul", { class: "pl-sim-liste" }, lignesActifs) : el("p", { class: "pl-doux" }, "Aucun actif saisi. Ajoute ici ce qui n'arrive pas par un relevé importé (PEA, ETF, assurance vie, livret…), avec sa méthode de valorisation.")));
}

/* ---------------------------------------------------------------- Épargne */
function vueEpargne() {
  const etat = E(), auj = aujourdhui();
  const comptes = etat.config.comptes.filter((c) => c.type === "epargne");
  const ids = new Set(comptes.map((c) => c.id));
  const ops = Object.values(etat.operations);
  const opsEp = ops.filter((o) => ids.has(o.compte));
  const mois = M.parMois(etat, ops, 12, auj);
  const annee = M.indicateurs(etat, M.opsPeriode(etat, ops, auj.slice(0, 4) + "-01-01", auj.slice(0, 4) + "-12-31"));
  const soldes = comptes.map((c) => ({ c, s: M.solde(etat, c.id, auj) }));
  const total = soldes.reduce((t, x) => t + (x.s && x.s.montant || 0), 0);
  const connus = soldes.filter((x) => x.s && x.s.montant != null).length, suivie = opsEp.length > 0;
  if (!comptes.length) return el("div", { class: "pl-pile" }, carte("Épargne", null, el("p", { class: "pl-doux" }, "Aucun compte d'épargne suivi.")), carteObjectifs(etat, auj));
  return el("div", { class: "pl-pile" },
    el("section", { class: "pl-hero" }, el("div", { class: "pl-hero-gauche" },
      el("div", { class: "pl-hero-tete" }, el("span", null, "Épargne"), soldes[0] && soldes[0].s ? puceStatut(soldes[0].s.statut, soldes[0].s.date) : null),
      el("div", { class: "pl-hero-montant" + (connus ? "" : " pl-doux") }, connus ? euros(total) : "non disponible"),
      el("p", { class: "pl-doux" }, comptes.map((c) => c.nom).join(", ") + (!connus ? " · aucun solde connu : importe un relevé ou saisis un solde" : connus < comptes.length ? " · total partiel : un compte sans solde n'est pas compté" : ""))),
      el("div", { class: "pl-kpis deux" },
        el("button", { type: "button", class: "pl-kpi", onclick: () => justifier("Mis de côté · " + auj.slice(0, 4), annee.misDeCote.ids, FORMULES.misDeCote) },
          el("span", { class: "pl-kpi-nom" }, "Mis de côté en " + auj.slice(0, 4)), el("b", { class: "pl-montant lilas" }, suivie ? euros(annee.misDeCote.valeur, { signe: true }) : "non disponible"), el("span", { class: "pl-justifier" }, "Justifier ", ICONE(I.fleche))),
        el("button", { type: "button", class: "pl-kpi", onclick: () => justifier("Intérêts · " + auj.slice(0, 4), annee.interets.ids, "Intérêts versés sur l'épargne, comptés en revenus.") },
          el("span", { class: "pl-kpi-nom" }, "Intérêts " + auj.slice(0, 4)), el("b", { class: "pl-montant positif" }, suivie ? euros(annee.interets.valeur) : "non disponible"), el("span", { class: "pl-justifier" }, "Justifier ", ICONE(I.fleche))))),
    carte("Mis de côté, mois par mois", el("span", { class: "pl-doux" }, "versements − retraits + intérêts"), graphiqueMois(mois, { series: [["misDeCote", "Mis de côté", "var(--pl-lilas)"]] })),
    carte("Mouvements de l'épargne", el("button", { type: "button", class: "pl-lien", onclick: () => aller("operations", { compte: comptes[0].id, periode: "tout", cible: "" }) }, "Tout voir"),
      el("div", { class: "pl-recentes" }, opsEp.sort((a, b) => b.dateValeur.localeCompare(a.dateValeur)).slice(0, 8).map(ligneCompacte))),
    carteObjectifs(etat, auj));
}

/* Objectifs d'épargne (spec 7.15) : cible, échéance, montant affecté, progression, reste, effort mensuel, historique. */
function carteObjectifs(etat, auj) {
  const ob = M.objectifs(etat, auj);
  const comptes = etat.config.comptes;
  const nomCompte = (id) => (comptes.find((c) => c.id === id) || {}).nom || "Sans compte";
  const lignes = ob.liste.map((o) => {
    const alerte = ob.alertes.find((a) => a.objectifs.includes(o.id));
    return el("li", { class: "pl-obj" + (o.atteint ? " atteint" : ""), "data-objectif": o.id },
      el("div", { class: "pl-obj-tete" }, el("b", null, o.nom),
        el("span", { class: "pl-montant" }, euros(o.affecte), el("small", null, " / " + euros(o.cible)))),
      el("div", { class: "pl-obj-barre", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(o.progression * 100)), "aria-label": "Progression de " + o.nom },
        el("span", { style: "width:" + (o.progression * 100).toFixed(1) + "%" })),
      el("div", { class: "pl-obj-infos" },
        el("span", null, Math.round(o.progression * 100) + " %"),
        o.atteint ? puce("Atteint", "vert") : el("span", null, "reste " + euros(o.reste)),
        o.echeance ? el("span", null, "échéance " + dateCourte(o.echeance)) : el("span", null, "sans échéance"),
        o.effortMensuel ? el("span", null, "effort théorique " + euros(o.effortMensuel) + " / mois sur " + o.moisRestants + " mois") : null,
        o.depasse ? puce("Échéance passée", "corail") : null,
        el("span", null, o.compte ? "sur " + nomCompte(o.compte) : "non rattaché à un compte"),
        alerte ? puce("Capital affecté deux fois", "corail", "La somme affectée sur ce compte dépasse son solde de " + euros(alerte.exces)) : null),
      (o.historique || []).length > 1 ? el("details", { class: "pl-obj-hist" }, el("summary", null, "Historique (" + o.historique.length + ")"),
        el("ul", null, [...o.historique].reverse().map((h) => el("li", null, dateCourte(h.t.slice(0, 10)) + " : " + euros(h.affecte) + " affectés sur " + euros(h.cible))))) : null,
      el("div", { class: "pl-boutons" },
        el("button", { type: "button", class: "pl-lien", onclick: () => editerObjectif(o) }, "Modifier"),
        el("button", { type: "button", class: "pl-lien danger", onclick: () => confirmer("Supprimer l'objectif", "« " + o.nom + " » sera retiré. Aucune opération ni solde n'est touché. L'action reste dans le journal.", "Supprimer",
          async () => { await faire({ type: "objectif-supprimer", objectifId: o.id }); avis("Objectif supprimé."); }) }, "Supprimer")));
  });
  return carte("Objectifs d'épargne", el("button", { type: "button", class: "pl-btn", onclick: () => editerObjectif(null) }, ICONE(I.plus), "Nouvel objectif"),
    ob.liste.length ? el("ul", { class: "pl-objs" }, lignes) : el("p", { class: "pl-doux" }, "Aucun objectif. Crée-en un : montant cible, échéance, et ce que tu y as déjà mis de côté."),
    ob.liste.length ? el("p", { class: "pl-doux" }, "Total affecté : " + euros(ob.totalAffecte) + (ob.totalEpargne != null ? " · épargne suivie : " + euros(ob.totalEpargne) : " · épargne suivie : non disponible (aucun solde)")) : null,
    ob.horsCompte ? el("div", { class: "pl-encart corail" }, el("b", null, "Les objectifs dépassent l'épargne de " + euros(ob.horsCompte) + "."), el("span", null, " Le même argent est compté dans plusieurs objectifs, ou une partie est ailleurs (non suivie). Rien n'est corrigé automatiquement.")) : null,
    ob.alertes.map((a) => el("div", { class: "pl-encart corail" }, el("b", null, nomCompte(a.compte) + " : " + euros(a.somme) + " affectés pour un solde de " + euros(a.solde) + "."),
      el("span", null, " " + euros(a.exces) + " sont affectés à plusieurs objectifs en même temps."))),
    el("p", { class: "pl-doux pl-note" }, "Effort mensuel théorique = reste ÷ mois restants jusqu'à l'échéance (mois en cours compris). Le montant affecté est celui que tu indiques."));
}
function editerObjectif(o) {
  const etat = E();
  const nom = el("input", { type: "text", maxlength: 60, value: o ? o.nom : "", placeholder: "ex. Voyage, fonds d'urgence", "aria-label": "Nom" });
  const cible = el("input", { type: "text", inputmode: "decimal", value: o ? String(o.cible / 100).replace(".", ",") : "", placeholder: "ex. 3 000", "aria-label": "Montant cible" });
  const affecte = el("input", { type: "text", inputmode: "decimal", value: o ? String(o.affecte / 100).replace(".", ",") : "0", "aria-label": "Montant affecté" });
  const echeance = el("input", { type: "date", value: o && o.echeance || "", "aria-label": "Échéance" });
  const compte = el("select", { "aria-label": "Compte" }, el("option", { value: "" }, "Aucun"),
    etat.config.comptes.map((c) => el("option", { value: c.id, selected: o ? o.compte === c.id : c.type === "epargne" && !etat.config.comptes.some((x) => x.type === "epargne" && x.id < c.id) }, c.nom)));
  dialogue(o ? "Modifier l'objectif" : "Nouvel objectif d'épargne", el("div", { class: "pl-form" },
    el("label", null, "Nom", nom), el("label", null, "Montant cible (€)", cible), el("label", null, "Déjà affecté (€)", affecte),
    el("label", null, "Échéance (facultative)", echeance), el("label", null, "Argent placé sur", compte),
    el("p", { class: "pl-doux" }, "Si plusieurs objectifs utilisent le même compte, PLOUTOS signale quand leur total dépasse le solde.")), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const c = M.centimes(cible.value), a = M.centimes(affecte.value || "0");
      if (!nom.value.trim() || c == null || c <= 0 || a == null || a < 0) return avis("Nom, montant cible ou montant affecté invalide.", true);
      f(); await faire({ type: "objectif", objectif: { id: o ? o.id : "o" + Date.now().toString(36), nom: nom.value.trim(), cible: c, affecte: a, echeance: echeance.value || null, compte: compte.value || null } });
      avis(o ? "Objectif modifié." : "Objectif créé.");
    }, true]]);
}

/* ---------------------------------------------------------------- Budgets (spec 7.6, 7.7)
   Montants mensuels par catégorie ou par groupe, avec historique ; méthode « par catégorie » ou « enveloppes » (report du
   non-consommé). Aucune IA : la seule aide est la moyenne réelle des 3 mois précédents, affichée comme telle. */
const nomMethode = (m) => M.METHODES_BUDGET[m] || m;
function moyenne3(etat, cible, niveau, mois) {
  const ops = Object.values(etat.operations), vals = [];
  for (let i = 1; i <= 3; i++) {
    const m = decalerMois(mois, -i), dans = ops.filter((o) => M.moisDe(etat, o) === m);
    if (!dans.length) continue;
    const r = M.indicateurs(etat, dans), x = niveau === "groupe" ? r.parGroupe[cible] : r.parCategorie[cible];
    vals.push(x ? x.valeur : 0);
  }
  return vals.length ? { valeur: Math.round(vals.reduce((t, v) => t + v, 0) / vals.length), mois: vals.length } : null;
}
function ligneBudget(l, mois, { compact = false } = {}) {
  const part = l.disponible > 0 ? Math.min(1, l.depense / l.disponible) : l.depense > 0 ? 1 : 0;
  return el("li", { class: "pl-bud" + (l.depasse ? " depasse" : "") },
    el("div", { class: "pl-bud-tete" },
      el("b", null, l.nom), l.niveau === "groupe" ? puce("Groupe", "", "Toutes les catégories du groupe qui n'ont pas leur propre budget") : null,
      el("span", { class: "pl-bud-chiffres" }, el("span", { class: "pl-montant" }, euros(l.depense)), el("span", { class: "pl-doux" }, " / " + euros(l.disponible)))),
    el("div", { class: "pl-obj-barre", role: "img", "aria-label": euros(l.depense) + " dépensés sur " + euros(l.disponible) }, el("span", { style: "width:" + (part * 100).toFixed(1) + "%" })),
    el("div", { class: "pl-bud-pied" },
      el("span", { class: l.depasse ? "negatif" : "pl-doux" }, l.depasse ? "Dépassé de " + euros(-l.reste) : "Reste " + euros(l.reste)),
      l.report ? el("span", { class: "pl-doux" }, "dont " + euros(l.report) + " reportés") : null,
      compact ? null : el("span", { class: "pl-bud-actions" },
        el("button", { type: "button", class: "pl-lien", onclick: () => justifier(l.nom + " · " + nomMois(mois), l.ids, "Dépenses de la période rattachées à ce budget.") }, "Justifier"),
        el("button", { type: "button", class: "pl-lien", onclick: () => editerBudget(l, mois) }, "Modifier"))));
}
function vueBudgets() {
  const etat = E();
  if (P.filtres.periode !== "mois") P.filtres.periode = "mois";
  const m = moisChoisi(), b = M.budgetMois(etat, m), aucun = !(etat.config.budgets || []).length;
  const methodes = [...(etat.config.methodesBudget || [])];
  const kpi = (titre, valeur, ton, sous, ids) => el(ids ? "button" : "div", { type: ids ? "button" : null, class: "pl-kpi", onclick: ids ? () => justifier(titre + " · " + nomMois(m), ids, "") : null },
    el("span", { class: "pl-kpi-nom" }, titre), el("b", { class: "pl-montant " + (ton || "") }, valeur), sous ? el("span", { class: "pl-kpi-sous" }, sous) : null,
    ids ? el("span", { class: "pl-justifier" }, "Justifier ", ICONE(I.fleche)) : null);
  return el("div", { class: "pl-pile" },
    el("div", { class: "pl-revue-barre" },
      navigateurMois(dessiner),
      el("div", { class: "pl-segments", role: "tablist", "aria-label": "Méthode de budget" }, M.ORDRE_METHODES.map((v) =>
        el("button", { type: "button", role: "tab", class: "pl-segment", "aria-selected": b.methode === v ? "true" : "false",
          onclick: async () => { if (v === b.methode) return; await faire({ type: "methode-budget", methode: v, depuis: m }); avis(nomMethode(v) + " à partir de " + nomMois(m).toLowerCase() + "."); } }, nomMethode(v))))),
    el("p", { class: "pl-doux pl-note" }, NOTES_METHODE[b.methode] || NOTES_METHODE.categories,
      methodes.length ? " Historique : " + methodes.map((x) => nomMethode(x.methode) + " depuis " + nomMois(x.depuis).toLowerCase()).join(", ") + "." : ""),
    ["503020", "zero", "epargne"].includes(b.methode) ? carteMethodeRevenus(etat, m, b.methode) : null,
    b.couvert !== "complet" && !aucun ? el("div", { class: "pl-encart miel" }, el("b", null, b.couvert === "aucun" ? "Aucun relevé sur ce mois." : "Mois couvert en partie."),
      el("span", null, " Les dépenses ne portent que sur ce qui a été importé.")) : null,
    aucun ? carte("Aucun budget pour l'instant", null,
      el("p", { class: "pl-doux" }, "Fixe un montant mensuel pour une catégorie (ex. Courses alimentaires) ou pour un groupe entier (ex. Loisirs). PLOUTOS affiche ce qui est dépensé, ce qui reste et les dépassements. Pour t'aider, la moyenne réelle des 3 mois précédents est proposée."),
      el("button", { type: "button", class: "cmd pl-principal", onclick: () => editerBudget(null, m) }, ICONE(I.plus), "Créer un budget"))
      : el("div", { class: "pl-pile" },
        el("div", { class: "pl-kpis" },
          kpi("Budget du mois", b.lignes.length ? euros(b.total.budget) : "aucun", "", b.lignes.some((l) => l.report) ? "dont " + euros(b.lignes.reduce((t, l) => t + l.report, 0)) + " reportés" : null),
          kpi("Consommé", euros(b.total.depense), "", b.total.budget > 0 ? Math.round(b.total.depense / b.total.budget * 100) + " % du budget" : null, b.lignes.flatMap((l) => l.ids)),
          kpi(b.total.reste < 0 ? "Dépassement" : "Restant", euros(Math.abs(b.total.reste)), b.total.reste < 0 ? "negatif" : "positif", b.lignes.filter((l) => l.depasse).length ? b.lignes.filter((l) => l.depasse).length + " budget(s) dépassé(s)" : null),
          kpi("Hors budget", euros(b.horsBudget.valeur), "", "dépenses sans budget ce mois", b.horsBudget.ids)),
        carte("Budgets de " + nomMois(m).toLowerCase(), el("button", { type: "button", class: "pl-lien", onclick: () => editerBudget(null, m) }, "+ Budget"),
          b.lignes.length ? el("ul", { class: "pl-buds" }, b.lignes.map((l) => ligneBudget(l, m))) : el("p", { class: "pl-doux" }, "Aucun budget actif ce mois-ci."),
          el("p", { class: "pl-doux pl-note" }, "Solde bancaire ≠ budget : le solde des comptes est dans Vue globale ; ici, seulement les dépenses du mois (date de débit, virements internes exclus) face aux montants prévus."))));
}
const NOTES_METHODE = {
  categories: "Par catégorie : chaque mois repart du montant prévu, le reste n'est pas reporté.",
  enveloppes: "Enveloppes : ce qui n'est pas dépensé un mois passe au mois suivant. Un dépassement ne se reporte pas.",
  "503020": "50/30/20 : les revenus du mois partagés entre besoins, envies et épargne, avec tes propres pourcentages. Tu choisis quels groupes sont des besoins ou des envies.",
  zero: "Base zéro : chaque euro de revenu reçoit un rôle (budgets et épargne d'abord) jusqu'à ce qu'il ne reste rien à affecter.",
  epargne: "Épargne d'abord : un montant mis de côté en premier, le reste est ce qui peut être dépensé.",
};
/* Méthodes fondées sur les revenus du mois (spec 7.7), calculées par M.methodeRevenus. Sans revenu importé : non disponible. */
function carteMethodeRevenus(etat, m, methode) {
  const x = M.methodeRevenus(etat, m), rv = x.revenus;
  const reglages = el("button", { type: "button", class: "pl-lien", onclick: () => reglerMethode(m, methode) }, "Régler");
  if (!rv) return carte(nomMethode(methode) + " · " + nomMois(m).toLowerCase(), reglages,
    el("p", { class: "pl-doux" }, "Non disponible : aucun revenu importé sur ce mois. Rien n'est calculé à partir d'un revenu à zéro."));
  const ligne = (nom, reel, cible, ids, sens) => {
    const part = cible > 0 ? Math.min(1, reel / cible) : 0, ecart = reel - cible, mauvais = sens === "max" ? ecart > 0 : ecart < 0;
    return el("li", { class: "pl-bud" + (mauvais ? " depasse" : "") },
      el("div", { class: "pl-bud-tete" }, el("b", null, nom), el("span", { class: "pl-bud-chiffres" }, el("span", { class: "pl-montant" }, euros(reel)), el("span", { class: "pl-doux" }, " / " + euros(cible)))),
      el("div", { class: "pl-obj-barre", role: "img", "aria-label": nom + " : " + euros(reel) + " sur " + euros(cible) }, el("span", { style: "width:" + (part * 100).toFixed(1) + "%" })),
      el("div", { class: "pl-bud-pied" }, el("span", { class: mauvais ? "negatif" : "pl-doux" }, ecart === 0 ? "Pile sur la cible" : (ecart > 0 ? "Au-dessus de " : "En dessous de ") + euros(Math.abs(ecart))),
        ids && ids.length ? el("span", { class: "pl-bud-actions" }, el("button", { type: "button", class: "pl-lien", onclick: () => justifier(nom + " · " + nomMois(m), ids, "") }, "Justifier")) : null));
  };
  const titre = el("p", { class: "pl-doux" }, "Revenus du mois : ", el("b", { class: "pl-montant" }, euros(rv.valeur)), " ",
    el("button", { type: "button", class: "pl-lien", onclick: () => justifier("Revenus · " + nomMois(m), rv.ids, "Revenus rattachés à ce mois (salaire selon la règle du 25).") }, "Justifier"),
    x.couvert !== "complet" ? " · mois couvert en partie" : "");
  if (methode === "503020") {
    const r = x.regle, rep = x.repartition;
    return carte("50/30/20 · " + nomMois(m).toLowerCase(), reglages, titre,
      el("ul", { class: "pl-buds" }, ligne("Besoins (" + rep.besoins + " %)", r.besoins.valeur, r.besoins.cible, r.besoins.ids, "max"), ligne("Envies (" + rep.envies + " %)", r.envies.valeur, r.envies.cible, r.envies.ids, "max"),
        ligne("Épargne (" + rep.epargne + " %)", r.epargne.valeur, r.epargne.cible, r.epargne.ids, "min")),
      r.nonAffecte.valeur ? el("div", { class: "pl-encart miel" }, el("b", null, euros(r.nonAffecte.valeur) + " de dépenses non affectées."),
        el("span", null, " Groupes sans rôle : " + r.nonAffecte.groupes.join(", ") + ". Choisis « besoins » ou « envies » dans Régler. "),
        el("button", { type: "button", class: "pl-lien", onclick: () => justifier("Non affecté · " + nomMois(m), r.nonAffecte.ids, "") }, "Justifier")) : null,
      el("p", { class: "pl-doux pl-note" }, "Épargne réelle = versements nets vers les comptes d'épargne suivis." + (rep.depuis ? " Répartition en vigueur depuis " + nomMois(rep.depuis).toLowerCase() + "." : " Répartition par défaut 50/30/20, modifiable.")));
  }
  if (methode === "zero") {
    const z = x.zero, ok = z.aAffecter === 0;
    return carte("Base zéro · " + nomMois(m).toLowerCase(), reglages, titre,
      el("dl", { class: "pl-calcul" },
        el("dt", null, "Budgets du mois"), el("dd", null, euros(z.budgets)),
        el("dt", null, "Épargne d'abord"), el("dd", null, x.epargneAvant != null ? euros(x.epargneAvant) : "aucune"),
        el("dt", null, z.aAffecter < 0 ? "Affecté en trop" : "Reste à affecter"), el("dd", { class: ok ? "positif" : "negatif" }, euros(Math.abs(z.aAffecter)))),
      el("p", { class: "pl-doux pl-note" }, ok ? "Chaque euro a un rôle." : z.aAffecter > 0 ? "Ajoute un budget ou de l'épargne pour donner un rôle à ce montant." : "Les budgets dépassent les revenus du mois : réduis-en un."));
  }
  const a = x.avant;
  return carte("Épargne d'abord · " + nomMois(m).toLowerCase(), reglages, titre,
    a.prevu == null ? el("p", { class: "pl-doux" }, "Aucun montant d'épargne d'abord défini : règle-le pour voir ce qui reste à dépenser.")
      : el("div", { class: "pl-pile" }, el("ul", { class: "pl-buds" }, ligne("Mis de côté", a.reel.valeur, a.prevu, a.reel.ids, "min")),
        el("dl", { class: "pl-calcul" }, el("dt", null, "Revenus − épargne d'abord − dépenses"), el("dd", { class: a.resteADepenser < 0 ? "negatif" : "" }, euros(a.resteADepenser)))),
    el("p", { class: "pl-doux pl-note" }, "Mis de côté = versements nets vers les comptes d'épargne suivis ce mois-ci."));
}
function reglerMethode(mois, methode) {
  const etat = E(), x = M.methodeRevenus(etat, mois), rep = x.repartition, roles = (etat.config.repartition || {}).groupes || {};
  const pct = (v, nom) => el("input", { type: "number", min: 0, max: 100, step: 1, value: v, "aria-label": nom + " (%)" });
  const besoins = pct(rep.besoins, "Besoins"), envies = pct(rep.envies, "Envies"), epargne = pct(rep.epargne, "Épargne");
  const depuis = el("input", { type: "month", value: mois, "aria-label": "À partir de" });
  const groupes = etat.config.groupes.filter((g) => g.type === "depense" && !g.archive).map((g) => {
    const s2 = el("select", { "aria-label": "Rôle du groupe " + g.nom, "data-groupe": g.id }, [["", "Non affecté"], ["besoins", "Besoins"], ["envies", "Envies"]].map(([v, t]) => el("option", { value: v, selected: (roles[g.id] || "") === v }, t)));
    return el("label", null, g.nom, s2);
  });
  const montant = el("input", { type: "text", inputmode: "decimal", value: x.epargneAvant != null ? String(x.epargneAvant / 100).replace(".", ",") : "", placeholder: "ex. 300", "aria-label": "Épargne d'abord par mois" });
  dialogue("Régler · " + nomMethode(methode), el("div", { class: "pl-form" },
    el("h4", null, "Répartition 50/30/20 (en %)"), el("div", { class: "pl-ligne" }, el("label", null, "Besoins", besoins), el("label", null, "Envies", envies), el("label", null, "Épargne", epargne)),
    el("h4", null, "Rôle des groupes de dépenses"), el("div", { class: "pl-grille-champs" }, groupes),
    el("h4", null, "Épargne d'abord (€ par mois)"), montant,
    el("label", null, "Valable à partir de", depuis), el("p", { class: "pl-doux" }, "Les mois précédents gardent leurs réglages.")), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const d = depuis.value, p = [besoins, envies, epargne].map((i) => Number(i.value));
      if (!/^\d{4}-\d{2}$/.test(d)) return avis("Mois de départ invalide.", true);
      if (p.some((v) => !Number.isInteger(v) || v < 0) || p[0] + p[1] + p[2] !== 100) return avis("La répartition doit faire 100 % (actuellement " + (p[0] + p[1] + p[2]) + " %).", true);
      const c = montant.value.trim() ? M.centimes(montant.value) : null;
      if (montant.value.trim() && (c == null || c < 0)) return avis("Montant d'épargne invalide.", true);
      const choix = [...document.querySelectorAll(".pl-dialogue [data-groupe]")].map((s2) => [s2.dataset.groupe, s2.value]);
      f();
      if (p[0] !== rep.besoins || p[1] !== rep.envies || p[2] !== rep.epargne) await faire({ type: "repartition-budget", besoins: p[0], envies: p[1], epargne: p[2], depuis: d }, { redessiner: false });
      for (const [g, v] of choix) if ((roles[g] || "") !== v) await faire({ type: "repartition-groupe", groupe: g, role: v || null }, { redessiner: false });
      if (c != null && c !== x.epargneAvant) await faire({ type: "epargne-avant", montant: c, depuis: d }, { redessiner: false });
      dessiner();
      avis("Réglages enregistrés à partir de " + nomMois(d).toLowerCase() + ".");
    }, true]], { large: true });
}
function editerBudget(l, mois) {
  const etat = E();
  const groupes = etat.config.groupes.filter((g) => g.type === "depense" && !g.archive);
  const cible = el("select", { "aria-label": "Catégorie ou groupe", disabled: !!l },
    groupes.map((g) => el("optgroup", { label: g.nom },
      el("option", { value: "g:" + g.id, selected: l && l.niveau === "groupe" && l.cible === g.id }, "Tout le groupe " + g.nom),
      etat.config.categories.filter((c) => c.groupe === g.id && !c.archivee && !c.masquee).map((c) => el("option", { value: c.id, selected: l && l.niveau !== "groupe" && l.cible === c.id }, c.nom)))));
  const montant = el("input", { type: "text", inputmode: "decimal", value: l ? String(l.montant / 100).replace(".", ",") : "", placeholder: "ex. 250", "aria-label": "Montant mensuel" });
  const depuis = el("input", { type: "month", value: mois, "aria-label": "À partir de" });
  const aide = el("p", { class: "pl-doux" });
  const lire = () => { const v = cible.value; return v.startsWith("g:") ? { cible: v.slice(2), niveau: "groupe" } : { cible: v, niveau: "categorie" }; };
  const majAide = () => { const x = lire(), moy = moyenne3(etat, x.cible, x.niveau, depuis.value || mois);
    aide.textContent = moy ? "Moyenne réelle des " + moy.mois + " mois précédents : " + euros(moy.valeur) + " par mois." : "Pas de relevé sur les 3 mois précédents : pas de moyenne."; };
  cible.addEventListener("change", majAide); depuis.addEventListener("change", majAide); majAide();
  const enregistrer = async (f, arreter) => {
    const x = lire(), c = arreter ? null : M.centimes(montant.value), d = depuis.value;
    if (!/^\d{4}-\d{2}$/.test(d)) return avis("Mois de départ invalide.", true);
    if (!arreter && (c == null || c <= 0)) return avis("Montant invalide.", true);
    const existant = !l && (etat.config.budgets || []).find((b) => b.cible === x.cible && (b.niveau || "categorie") === x.niveau);
    f(); await faire({ type: "budget", budget: { id: l ? l.id : existant ? existant.id : "b" + uid(), cible: x.cible, niveau: x.niveau }, montant: c, depuis: d });
    avis(arreter ? "Budget arrêté à partir de " + nomMois(d).toLowerCase() + "." : "Budget enregistré à partir de " + nomMois(d).toLowerCase() + ".");
  };
  dialogue(l ? "Modifier le budget · " + l.nom : "Nouveau budget", el("div", { class: "pl-form" },
    el("label", null, "Catégorie ou groupe", cible), el("label", null, "Montant mensuel (€)", montant), aide,
    el("label", null, "À partir de", depuis),
    el("p", { class: "pl-doux" }, "Les mois précédents gardent leur ancien montant.")), [
    ["Annuler", (f) => f()],
    ...(l ? [["Arrêter à partir de ce mois", (f) => enregistrer(f, true), false, true]] : []),
    ["Enregistrer", (f) => enregistrer(f, false), true]]);
}
function carteBudgetMois(etat, m) {
  const b = M.budgetMois(etat, m);
  if (!b.lignes.length) return null;
  const tri = [...b.lignes].sort((x, y) => (y.depasse - x.depasse) || (y.depense / (y.disponible || 1)) - (x.depense / (x.disponible || 1))).slice(0, 4);
  return carte("Budget de " + nomMois(m, false).toLowerCase(), el("button", { type: "button", class: "pl-lien", onclick: () => aller("budgets") }, "Détail"),
    el("dl", { class: "pl-calcul" },
      el("dt", null, "Consommé"), el("dd", null, euros(b.total.depense) + " / " + euros(b.total.budget)),
      el("dt", null, b.total.reste < 0 ? "Dépassement" : "Restant"), el("dd", { class: b.total.reste < 0 ? "negatif" : "" }, euros(Math.abs(b.total.reste))),
      el("dt", null, "Hors budget"), el("dd", null, euros(b.horsBudget.valeur))),
    el("ul", { class: "pl-buds" }, tri.map((l) => ligneBudget(l, m, { compact: true }))));
}

/* ---------------------------------------------------------------- Récurrents et abonnements (spec 7.12, 7.13, 7.19)
   Détection statistique (moteur M.recurrentes), sans IA. Les dates à venir sont estimées et le disent. */
const FREQ_COURTE = { hebdomadaire: "/ sem.", mensuelle: "/ mois", bimestrielle: "/ 2 mois", trimestrielle: "/ trim.", semestrielle: "/ 6 mois", annuelle: "/ an" };
function vueRecurrents() {
  const etat = E(), auj = aujourdhui();
  const rs = M.recurrentes(etat, auj);
  const abos = rs.filter((r) => r.abonnement), autres = rs.filter((r) => !r.abonnement);
  const actifs = abos.filter((r) => r.statut !== "resiliee" && !r.enRetard);
  const coutAbos = actifs.reduce((t, r) => t + r.coutAnnuel, 0);
  const depRec = rs.filter((r) => r.sens === "debit" && r.statut !== "resiliee" && !r.enRetard).reduce((t, r) => t + r.coutAnnuel, 0);
  const choisir = async (r, statut) => { await faire({ type: "recurrence", cle: r.cle, statut }); avis(statut ? "Noté : " + r.tiers : "Remis en détection : " + r.tiers); };
  const ligne = (r) => el("li", { class: "pl-rec" + (r.statut === "resiliee" ? " resiliee" : "") },
    el("div", { class: "pl-rec-tete" },
      el("b", null, r.tiers),
      el("span", { class: "pl-montant" + (r.sens === "credit" ? " positif" : "") }, (r.sens === "credit" ? "+" : "") + euros(r.montantRetenu), el("small", null, (r.abonnement ? " " : " en moyenne ") + FREQ_COURTE[r.frequence]))),
    el("div", { class: "pl-rec-infos" },
      puce(r.confiance === "forte" ? "Confiance forte" : "Confiance moyenne", r.confiance === "forte" ? "vert" : "miel", r.justification),
      r.statut === "confirmee" || r.statut === "abonnement" ? puce("Confirmé", "vert") : r.statut === "resiliee" ? puce("Résiliation déclarée", "corail") : puce("Détecté", ""),
      r.hausse ? puce("Hausse : +" + euros(r.variation), "corail", "Dernier montant comparé au précédent") : null,
      r.enRetard ? puce("Pas vu depuis " + r.derniere, "miel", "La dernière occurrence attendue n'est pas arrivée") : null,
      el("span", { class: "pl-doux" }, "dernière " + r.derniere + " · prochaine estimée " + r.prochaine + " · " + euros(r.coutAnnuel) + " par an · " + r.occurrences + " fois" + (r.categorie && M.categorie(etat, r.categorie) ? " · " + M.categorie(etat, r.categorie).nom : ""))),
    el("p", { class: "pl-doux pl-rec-pourquoi" }, "Pourquoi : " + r.justification),
    el("div", { class: "pl-rec-actions" },
      el("button", { type: "button", class: "pl-lien", onclick: () => justifier(r.tiers + " · récurrence", r.ids, r.justification) }, "Voir les opérations"),
      r.statut !== "confirmee" && !r.abonnement ? el("button", { type: "button", class: "pl-lien", onclick: () => choisir(r, "confirmee") }, "Confirmer") : null,
      r.sens === "debit" && !r.abonnement ? el("button", { type: "button", class: "pl-lien", onclick: () => choisir(r, "abonnement") }, "C'est un abonnement") : null,
      r.abonnement && r.statut !== "resiliee" ? el("button", { type: "button", class: "pl-lien", onclick: () => choisir(r, "resiliee") }, "J'ai résilié") : null,
      r.statut ? el("button", { type: "button", class: "pl-lien", onclick: () => choisir(r, null) }, "Annuler mon choix") : null,
      el("button", { type: "button", class: "pl-lien danger", onclick: () => choisir(r, "ignoree") }, "Pas une récurrence")));
  const ech = M.echeances(etat, auj, 45);
  return el("div", { class: "pl-pile" },
    el("section", { class: "pl-hero" }, el("div", { class: "pl-hero-gauche" },
      el("div", { class: "pl-hero-tete" }, el("span", null, "Abonnements actifs, coût annuel"), puce("Estimé", "miel", "Prix actuel × nombre d'échéances par an")),
      el("div", { class: "pl-hero-montant" }, euros(coutAbos, { rond: true })),
      el("p", { class: "pl-doux" }, actifs.length + " abonnement" + (actifs.length > 1 ? "s" : "") + " · toutes dépenses récurrentes : " + euros(depRec, { rond: true }) + " par an"))),
    carte("Calendrier financier · 45 jours", puce("Dates estimées", "miel", "Calculées à partir de l'intervalle habituel ; une date confirmée viendra d'un relevé"),
      ech.length ? el("ul", { class: "pl-ech" }, ech.map((x) => el("li", null, el("span", { class: "pl-ech-date" }, x.date.slice(8, 10) + "/" + x.date.slice(5, 7)),
        el("span", null, x.tiers, x.abonnement ? el("small", null, " · abonnement") : null), el("b", { class: "pl-montant" + (x.montant > 0 ? " positif" : "") }, (x.montant > 0 ? "+" : "") + euros(x.montant)))))
        : el("p", { class: "pl-doux" }, "Aucune échéance récurrente prévue.")),
    carte("Abonnements", el("span", { class: "pl-doux" }, abos.length + " suivis"), abos.length ? el("ul", { class: "pl-recs" }, abos.map(ligne)) : el("p", { class: "pl-doux" }, "Aucun abonnement détecté. Marque une dépense récurrente comme abonnement ci-dessous.")),
    carte("Autres dépenses et revenus récurrents", el("span", { class: "pl-doux" }, autres.length + " détectés"), autres.length ? el("ul", { class: "pl-recs" }, autres.map(ligne)) : el("p", { class: "pl-doux" }, "Rien de régulier sur les 13 derniers mois.")),
    el("p", { class: "pl-doux pl-note" }, "Règle de détection : même tiers, au moins 3 opérations sur 13 mois, intervalle médian proche d'une semaine, d'un mois, d'un trimestre, d'un semestre ou d'un an, et au moins 60 % des intervalles réguliers. Aucun abonnement n'est résilié par PLOUTOS."));
}

/* ---------------------------------------------------------------- Revue financière (spec 7.20) */
const TYPES_REVUE = [["semaine", "Semaine"], ["mois", "Mois"], ["trimestre", "Trimestre"], ["annee", "Année"]];
function nomPeriodeRevue(p) {
  if (p.type === "semaine") return "Semaine du " + dateCourte(p.du) + " au " + dateCourte(p.au);
  if (p.type === "mois") return nomMois(p.du.slice(0, 7));
  if (p.type === "trimestre") return (Math.floor(Number(p.du.slice(5, 7)) / 3) + 1) + "e trimestre " + p.du.slice(0, 4);
  return "Année " + p.du.slice(0, 4);
}
function vueRevue() {
  const etat = E(), auj = aujourdhui();
  if (!Object.keys(etat.operations).length) return accueilVide();
  P.revue ||= { type: "mois", decalage: 0 };
  const rv = M.revue(etat, P.revue.type, auj, P.revue.decalage), r = rv.r, rp = rv.rp;
  const changer = (x) => { Object.assign(P.revue, x); dessiner(); };
  const ecart = (a, b, inverse) => { const e = a - b; if (!b && !a) return null; return el("span", { class: "pl-revue-ecart " + (e === 0 ? "" : (e > 0) !== !!inverse ? "positif" : "negatif") }, (e > 0 ? "+" : e < 0 ? "−" : "") + euros(Math.abs(e)) + " vs précédente"); };
  const ligne = (titre, cle, valeur, prec, ids, inverse, sous) => el("button", { type: "button", class: "pl-kpi", onclick: () => justifier(titre + " · " + nomPeriodeRevue(rv.periode), ids, FORMULES[cle] || "") },
    el("span", { class: "pl-kpi-nom" }, titre), el("b", { class: "pl-montant" }, euros(valeur, { signe: cle === "resultat" })), ecart(valeur, prec, inverse), sous ? el("span", { class: "pl-kpi-sous" }, sous) : null,
    el("span", { class: "pl-justifier" }, "Justifier ", ICONE(I.fleche)));
  const nomG = (g) => M.groupe(etat, g)?.nom || "Pas encore classées";
  const pat = rv.patrimoine;
  return el("div", { class: "pl-pile" },
    el("div", { class: "pl-revue-barre" },
      el("div", { class: "pl-segments", role: "tablist", "aria-label": "Type de revue" }, TYPES_REVUE.map(([v, n]) => el("button", { type: "button", role: "tab", class: "pl-segment", "aria-selected": P.revue.type === v ? "true" : "false", onclick: () => changer({ type: v, decalage: 0 }) }, n))),
      el("div", { class: "pl-revue-nav" },
        el("button", { type: "button", class: "pl-btn", "aria-label": "Période précédente", onclick: () => changer({ decalage: P.revue.decalage - 1 }) }, "‹"),
        el("b", null, nomPeriodeRevue(rv.periode)),
        el("button", { type: "button", class: "pl-btn", "aria-label": "Période suivante", disabled: P.revue.decalage >= 0, onclick: () => changer({ decalage: P.revue.decalage + 1 }) }, "›"))),
    rv.couvert !== "complet" ? el("div", { class: "pl-encart miel" }, el("b", null, rv.couvert === "aucun" ? "Aucun relevé sur cette période." : "Période couverte en partie."),
      el("span", null, " Les relevés commencent le " + dateCourte(rv.premiere) + " " + rv.premiere.slice(0, 4) + ". Les chiffres ne portent que sur ce qui a été importé.")) : null,
    P.revue.type === "mois" && Number(auj.slice(8, 10)) <= 7 && P.revue.decalage === -1 ? el("p", { class: "pl-doux pl-note" }, "Revue du 5 : le mois précédent, une fois le salaire et les prélèvements de début de mois passés.") : null,
    el("div", { class: "pl-kpis" },
      ligne("Revenus", "revenus", r.revenus.valeur, rp.revenus.valeur, r.revenus.ids, false, r.salaire.valeur ? "dont salaire " + euros(r.salaire.valeur, { rond: true }) : null),
      ligne("Dépenses", "depenses", r.depenses.valeur, rp.depenses.valeur, r.depenses.ids, true),
      ligne("Résultat", "resultat", r.resultat.valeur, rp.resultat.valeur, r.resultat.ids, false, r.tauxEpargne.valeur != null ? Math.round(r.tauxEpargne.valeur * 100) + " % des revenus" : null),
      rv.epargneSuivie ? ligne("Mis de côté", "misDeCote", r.misDeCote.valeur, rp.misDeCote.valeur, r.misDeCote.ids, false)
        : el("div", { class: "pl-kpi" }, el("span", { class: "pl-kpi-nom" }, "Mis de côté"), el("b", { class: "pl-montant pl-doux" }, "non disponible"), el("span", { class: "pl-kpi-sous" }, "aucun relevé de compte d'épargne"))),
    carte("Dépenses par groupe", el("span", { class: "pl-doux" }, "comparées à " + nomPeriodeRevue(rv.precedente).toLowerCase()),
      rv.groupes.length ? el("div", { class: "pl-revue-table", role: "table" },
        el("div", { class: "pl-revue-l pl-revue-t", role: "row" }, ["Groupe", "Période", "Précédente", "Écart"].map((x) => el("span", { role: "columnheader" }, x))),
        rv.groupes.filter((g) => g.valeur || g.precedent).map((g) => el("button", { type: "button", class: "pl-revue-l", role: "row", onclick: () => justifier(nomG(g.groupe) + " · " + nomPeriodeRevue(rv.periode), g.ids, "Dépenses du groupe sur la période.") },
          el("span", { role: "cell" }, nomG(g.groupe)), el("span", { role: "cell" }, euros(g.valeur)), el("span", { role: "cell", class: "pl-doux" }, euros(g.precedent)),
          el("span", { role: "cell", class: g.ecart > 0 ? "negatif" : g.ecart < 0 ? "positif" : "" }, (g.ecart > 0 ? "+" : g.ecart < 0 ? "−" : "") + euros(Math.abs(g.ecart))))))
        : el("p", { class: "pl-doux" }, "Aucune dépense sur ces deux périodes.")),
    el("div", { class: "pl-grille deux" },
      carte("Patrimoine", null,
        pat.debut && pat.fin ? el("dl", { class: "pl-calcul" }, el("dt", null, "Au début (" + dateCourte(rv.periode.du) + " au matin)"), el("dd", null, euros(pat.debut.montant) + (pat.debut.complet ? "" : " *")),
          el("dt", null, "À la fin" + (rv.periode.au >= auj ? " (aujourd'hui)" : "")), el("dd", null, euros(pat.fin.montant) + (pat.fin.complet ? "" : " *")),
          el("dt", null, el("b", null, "Variation")), el("dd", null, el("b", null, euros(pat.fin.montant - pat.debut.montant, { signe: true }))))
          : el("p", { class: "pl-doux" }, "Non disponible : il faut un solde de référence avant le début de la période."),
        pat.debut && pat.fin && (!pat.debut.complet || !pat.fin.complet) ? el("p", { class: "pl-doux" }, "* Un compte n'a pas de solde de référence à cette date : il n'est pas compté.") : null),
      carte("Charges récurrentes", el("button", { type: "button", class: "pl-lien", onclick: () => aller("recurrents") }, "Détail"),
        el("dl", { class: "pl-calcul" }, el("dt", null, "Prélèvements récurrents de la période"), el("dd", null, euros(rv.charges.total)),
          el("dt", null, "dont abonnements"), el("dd", null, euros(rv.charges.abonnements))),
        el("p", { class: "pl-doux" }, "Crédits : aucun suivi spécifique ; un remboursement de prêt apparaît ici s'il est détecté comme récurrent. Investissements : non suivis."))),
    carte("Objectifs d'épargne", el("button", { type: "button", class: "pl-lien", onclick: () => aller("epargne") }, "Gérer"),
      rv.objectifs.liste.length ? el("ul", { class: "pl-revue-obj" }, rv.objectifs.liste.map((o) => el("li", null, el("b", null, o.nom), " · " + euros(o.affecte) + " / " + euros(o.cible) + (o.atteint ? " · atteint" : o.effortMensuel ? " · effort " + euros(o.effortMensuel) + " / mois" : ""))))
        : el("p", { class: "pl-doux" }, "Aucun objectif."),
      (() => { if (P.revue.type !== "mois") return el("p", { class: "pl-doux" }, "Budgets : mensuels, voir la revue du mois.");
        const bm = M.budgetMois(etat, rv.periode.du.slice(0, 7));
        return bm.lignes.length ? el("p", { class: "pl-doux" }, "Budgets : " + euros(bm.total.depense) + " dépensés sur " + euros(bm.total.budget) + (bm.lignes.some((l) => l.depasse) ? " · dépassés : " + bm.lignes.filter((l) => l.depasse).map((l) => l.nom + " (+" + euros(-l.reste) + ")").join(", ") : " · aucun dépassement") + " · hors budget " + euros(bm.horsBudget.valeur) + ".")
          : el("p", { class: "pl-doux" }, "Budgets : aucun budget défini pour ce mois (onglet Budgets)."); })()),
    carte("Anomalies à vérifier", el("span", { class: "pl-doux" }, rv.anomalies.length + " point" + (rv.anomalies.length > 1 ? "s" : "")),
      rv.anomalies.length ? el("ul", { class: "pl-revue-anom" }, rv.anomalies.map((a) => el("li", null,
        a.ids.length ? el("button", { type: "button", class: "pl-lien", onclick: () => justifier(a.texte, a.ids, "") }, a.texte) : el("span", null, a.texte))))
        : el("p", { class: "pl-doux" }, "Rien à signaler sur cette période."),
      el("p", { class: "pl-doux pl-note" }, "Dépense inhabituelle : une opération d'au moins 100 € qui dépasse 3 fois la moyenne de sa catégorie sur les 12 mois précédents (au moins 3 opérations connues).")));
}

/* ---------------------------------------------------------------- Prévision de trésorerie (spec 7.11) */
const NATURES_FLUX = { confirme: ["Confirmé", "vert", "Montant et date saisis par toi"], attendu: ["Attendu", "lilas", "Récurrence confirmée, abonnement ou confiance forte : date estimée"],
  estime: ["Estimé", "miel", "Récurrence détectée avec une confiance moyenne : montant et date estimés"], hypothese: ["Hypothèse", "", "Calculé selon tes hypothèses, pas une opération attendue"] };
function courbePrevision(courbe) {
  const pts = courbe.filter((p) => p.montant != null);
  if (pts.length < 2) return null;
  const W = 720, H = 180, G = 8, vals = pts.map((p) => p.montant), min = Math.min(0, ...vals), max = Math.max(0, ...vals), e = max - min || 1;
  const X = (i) => G + i / (pts.length - 1) * (W - 2 * G), Y = (v) => H - G - (v - min) / e * (H - 2 * G);
  const ligne = pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p.montant).toFixed(1)).join(" ");
  const bas = pts.reduce((m, p, i) => (p.montant < pts[m].montant ? i : m), 0);
  return s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-prev-courbe", role: "img",
    "aria-label": `Solde prévu des comptes courants : de ${euros(pts[0].montant)} aujourd'hui à ${euros(pts.at(-1).montant)} le ${dateCourte(pts.at(-1).date)}, au plus bas ${euros(pts[bas].montant)} le ${dateCourte(pts[bas].date)}` },
    s("line", { x1: G, x2: W - G, y1: Y(0), y2: Y(0), stroke: "var(--pl-corail)", "stroke-dasharray": "4 4", "stroke-width": 1, opacity: min < 0 ? 1 : .35 }),
    [30, 60].filter((j) => j < pts.length).map((j) => s("line", { x1: X(j), x2: X(j), y1: G, y2: H - G, stroke: "var(--pl-ligne)", "stroke-width": 1 })),
    s("path", { d: ligne, fill: "none", stroke: "var(--pl-vert)", "stroke-width": 2, "stroke-linejoin": "round" }),
    s("circle", { cx: X(bas), cy: Y(pts[bas].montant), r: 4, fill: pts[bas].montant < 0 ? "var(--pl-corail)" : "var(--pl-miel)" }));
}
/* Échéances fiscales (spec 7.19) : saisies à la main, avec la date de l'avis ou du calendrier d'impots.gouv.fr
   (elles changent chaque année et selon le département). Rien n'est deviné ; elles vont dans la frise CHRONOS. */
const NATURES_FISCAL = [["declaration", "Déclaration de revenus"], ["solde-ir", "Solde de l'impôt sur le revenu"], ["taxe-fonciere", "Taxe foncière"], ["taxe-habitation", "Taxe d'habitation (résidence secondaire)"], ["ifi", "IFI"], ["autre", "Autre"]];
function formFiscal(x) {
  const nature = el("select", null, NATURES_FISCAL.map(([v, n]) => el("option", { value: v, selected: x && x.nature === v }, n)));
  const libelle = el("input", { type: "text", maxlength: 80, value: x ? x.libelle : "", placeholder: "ex. Déclaration en ligne 2027 (zone 3)" });
  const date = el("input", { type: "date", value: x ? x.date : "" });
  const montant = el("input", { type: "text", inputmode: "decimal", value: x && x.montant != null ? String(x.montant / 100).replace(".", ",") : "", placeholder: "facultatif" });
  const source = el("select", null, el("option", { value: "avis", selected: x && x.source === "avis" }, "Lue sur mon avis ou mon espace impots.gouv.fr"), el("option", { value: "calendrier", selected: x && x.source === "calendrier" }, "Lue sur le calendrier fiscal officiel"), el("option", { value: "estimee", selected: x && x.source === "estimee" }, "Date que je pense, à vérifier"));
  dialogue(x ? "Modifier l'échéance" : "Ajouter une échéance fiscale", el("div", { class: "pl-form" },
    el("p", { class: "pl-doux" }, "Les dates limites changent chaque année et, pour la déclaration en ligne, selon ton département : reprends-les de ton avis ou du calendrier fiscal sur impots.gouv.fr."),
    el("label", null, "Nature", nature), el("label", null, "Libellé", libelle), el("label", null, "Date limite", date), el("label", null, "Montant (€)", montant), el("label", null, "D'où vient la date", source)), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const m = montant.value.trim() ? M.centimes(montant.value) : null;
      if (!date.value || (montant.value.trim() && (m == null || m < 0))) return avis("Date ou montant invalide.", true);
      const nom = libelle.value.trim() || NATURES_FISCAL.find(([v]) => v === nature.value)[1];
      f(); await faire({ type: "fiscal", echeance: { ...(x || {}), id: x ? x.id : "f" + uid(), nature: nature.value, libelle: nom, date: date.value, montant: m, source: source.value, fait: x ? !!x.fait : false } });
      avis("Échéance enregistrée : elle apparaît dans la frise CHRONOS.");
    }, true]]);
}
function carteFiscal(etat) {
  const auj = aujourdhui(), liste = (etat.config.fiscal || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const SOURCES = { avis: ["Avis", "vert"], calendrier: ["Calendrier officiel", "vert"], estimee: ["À vérifier", "miel"] };
  return carte("Échéances fiscales", el("button", { type: "button", class: "pl-btn", onclick: () => formFiscal(null) }, ICONE(I.plus), "Ajouter"),
    liste.length ? el("ul", { class: "pl-ech" }, liste.map((x) => el("li", { class: x.fait ? "pl-passe" : null },
      el("span", { class: "pl-ech-date" }, x.date.slice(8, 10) + "/" + x.date.slice(5, 7) + "/" + x.date.slice(2, 4)),
      el("span", null, x.libelle, " ", puce(...(SOURCES[x.source] || SOURCES.estimee)),
        x.fait ? puce("Fait", "vert") : x.date < auj ? puce("Date passée", "corail") : el("span", { class: "pl-doux" }, " dans " + Math.round((Date.parse(x.date) - Date.parse(auj)) / 864e5) + " j"),
        el("button", { type: "button", class: "pl-lien", onclick: async () => { await faire({ type: "fiscal", echeance: { ...x, fait: !x.fait } }); } }, x.fait ? "Pas encore fait" : "C'est fait"),
        el("button", { type: "button", class: "pl-lien", onclick: () => formFiscal(x) }, "Modifier"),
        el("button", { type: "button", class: "pl-lien danger", onclick: async () => { await faire({ type: "fiscal", echeance: { id: x.id, libelle: x.libelle }, supprimer: true }); avis("Échéance retirée."); } }, "Retirer")),
      el("b", { class: "pl-montant" }, x.montant != null ? euros(x.montant) : el("span", { class: "pl-doux" }, "montant non saisi")))))
      : el("p", { class: "pl-doux" }, "Aucune échéance saisie. Ajoute la date limite de déclaration, le solde de l'impôt ou la taxe foncière, depuis ton avis ou le calendrier d'impots.gouv.fr."),
    el("p", { class: "pl-doux" }, lienExterne("https://www.impots.gouv.fr/particulier/calendrier-fiscal", "Calendrier fiscal sur impots.gouv.fr ↗"), " · les montants saisis ne sont pas ajoutés tout seuls à la prévision : programme-les ci-dessus si tu veux les y voir."));
}
function vuePrevision() {
  const etat = E(), auj = aujourdhui();
  const pv = M.prevision(etat, auj, 90);
  const hyp = pv.hypotheses;
  const nomsComptes = pv.comptes.map((x) => x.compte.nom + " " + (x.solde && x.solde.montant != null ? euros(x.solde.montant) : "non disponible")).join(" · ");
  if (pv.depart == null) return el("div", { class: "pl-pile" }, carte("Prévision de trésorerie", null,
    el("p", { class: "pl-doux" }, "Non disponible : aucun solde connu sur les comptes courants. Importe un relevé ou saisis un solde dans Comptes."),
    el("button", { type: "button", class: "pl-btn", onclick: () => aller("comptes") }, "Aller aux comptes")), carteFiscal(etat));
  const changerHyp = async (h) => { await faire({ type: "hypotheses", hypotheses: h }); avis("Hypothèses mises à jour."); };
  const libelle = el("input", { type: "text", maxlength: 60, placeholder: "ex. Loyer de janvier, prime", "aria-label": "Libellé" });
  const date = el("input", { type: "date", min: auj, "aria-label": "Date" });
  const montant = el("input", { type: "text", inputmode: "decimal", placeholder: "Montant", "aria-label": "Montant (€)" });
  const sens = el("select", { "aria-label": "Sens" }, el("option", { value: "-1" }, "Dépense"), el("option", { value: "1" }, "Rentrée"));
  const ajouter = async (e) => {
    e.preventDefault();
    const v = M.centimes(montant.value);
    if (!libelle.value.trim() || !date.value || v == null || v <= 0) return avis("Libellé, date ou montant invalide.", true);
    await faire({ type: "programme", programme: { id: "p" + Date.now().toString(36), libelle: libelle.value.trim(), date: date.value, montant: Number(sens.value) * v } });
    avis("Flux programmé ajouté.");
  };
  const montantMensuel = el("input", { type: "text", inputmode: "decimal", value: hyp.montantMensuel != null ? String(hyp.montantMensuel / 100).replace(".", ",") : "", placeholder: "ex. 600", "aria-label": "Dépenses courantes par mois (€)" });
  const b = pv.baseHypothese;
  return el("div", { class: "pl-pile" },
    el("section", { class: "pl-hero" }, el("div", { class: "pl-hero-gauche" },
      el("div", { class: "pl-hero-tete" }, el("span", null, "Comptes courants aujourd'hui"), puceStatut(pv.statut)),
      el("div", { class: "pl-hero-montant" + (pv.depart < 0 ? " negatif" : "") }, euros(pv.depart)),
      el("p", { class: "pl-doux" }, nomsComptes + (pv.complet ? "" : " · un compte sans solde n'est pas compté"))),
      el("div", { class: "pl-kpis trois" }, pv.paliers.map((p) => el("div", { class: "pl-kpi" },
        el("span", { class: "pl-kpi-nom" }, "Dans " + p.jours + " jours · " + dateCourte(p.date)),
        el("b", { class: "pl-montant" + (p.solde < 0 ? " negatif" : "") }, euros(p.solde)),
        el("span", { class: "pl-doux pl-prev-detail" }, ["confirme", "attendu", "estime", "hypothese"].filter((k) => p[k]).map((k) => NATURES_FLUX[k][0].toLowerCase() + " " + euros(p[k], { signe: true })).join(" · ") || "aucun flux prévu"))))),
    carte("Solde prévu, jour par jour", el("span", { class: "pl-doux" }, pv.minimum ? "au plus bas " + euros(pv.minimum.montant) + " le " + dateCourte(pv.minimum.date) : ""),
      courbePrevision(pv.courbe),
      pv.minimum && pv.minimum.montant < 0 ? el("div", { class: "pl-encart corail" }, el("b", null, "Découvert prévu le " + dateCourte(pv.minimum.date) + "."), el("span", null, " Selon ces flux et hypothèses, le solde passerait sous zéro.")) : null,
      el("div", { class: "pl-prev-legende" }, Object.entries(NATURES_FLUX).map(([k, [n, ton, aide]]) => el("span", null, puce(n, ton, aide), " ", aide)))),
    carte("Flux à venir · 90 jours", el("span", { class: "pl-doux" }, pv.flux.filter((f) => f.nature !== "hypothese").length + " opérations prévues"),
      pv.flux.filter((f) => f.nature !== "hypothese").length ? el("ul", { class: "pl-ech" }, pv.flux.filter((f) => f.nature !== "hypothese").map((f) => el("li", null,
        el("span", { class: "pl-ech-date" }, f.date.slice(8, 10) + "/" + f.date.slice(5, 7)),
        el("span", null, f.libelle, " ", puce(NATURES_FLUX[f.nature][0], NATURES_FLUX[f.nature][1], NATURES_FLUX[f.nature][2]),
          f.nature === "confirme" ? el("button", { type: "button", class: "pl-lien danger", "aria-label": "Retirer " + f.libelle, onclick: async () => { await faire({ type: "programme", programme: { id: f.id, libelle: f.libelle }, supprimer: true }); avis("Flux retiré."); } }, "Retirer") : null),
        el("b", { class: "pl-montant" + (f.montant > 0 ? " positif" : "") }, (f.montant > 0 ? "+" : "") + euros(f.montant)))))
        : el("p", { class: "pl-doux" }, "Aucun flux connu ou détecté dans les 90 jours."),
      el("form", { class: "pl-prev-form", onsubmit: ajouter }, el("span", { class: "pl-doux" }, "Programmer un flux connu :"), libelle, date, sens, montant, el("button", { type: "submit", class: "pl-btn" }, ICONE(I.plus), "Ajouter"))),
    carteFiscal(etat),
    carte("Hypothèses", puce("Configurables", ""),
      el("fieldset", { class: "pl-prev-hyp" }, el("legend", null, "Dépenses courantes (hors récurrences)"),
        el("label", { class: "pl-bascule" }, el("input", { type: "radio", name: "pl-dc", checked: hyp.depensesCourantes === "moyenne", onchange: () => changerHyp({ depensesCourantes: "moyenne" }) }),
          "Moyenne des 90 derniers jours" + (b && b.type === "moyenne" ? " : " + euros(Math.round(b.total / 90 * 30)) + " par mois (" + b.nombre + " dépenses)" : "")),
        b && b.type === "moyenne" && b.ids.length ? el("button", { type: "button", class: "pl-lien", onclick: () => justifier("Dépenses courantes · 90 jours", b.ids, "Dépenses des 90 derniers jours, hors récurrences détectées. Moyenne = total ÷ 90 × 7, retirée chaque semaine.") }, "Justifier") : null,
        el("label", { class: "pl-bascule" }, el("input", { type: "radio", name: "pl-dc", checked: hyp.depensesCourantes === "montant", onchange: () => montantMensuel.focus() }), "Montant fixe par mois ", montantMensuel,
          el("button", { type: "button", class: "pl-lien", onclick: () => { const v = M.centimes(montantMensuel.value); if (v == null || v < 0) return avis("Montant invalide.", true); changerHyp({ depensesCourantes: "montant", montantMensuel: v }); } }, "Appliquer")),
        el("label", { class: "pl-bascule" }, el("input", { type: "radio", name: "pl-dc", checked: hyp.depensesCourantes === "aucune", onchange: () => changerHyp({ depensesCourantes: "aucune" }) }), "Ne pas en tenir compte")),
      el("label", { class: "pl-bascule" }, el("input", { type: "checkbox", checked: !!hyp.epargneObjectifs, onchange: (e) => changerHyp({ epargneObjectifs: e.target.checked }) }),
        "Retirer chaque mois l'effort d'épargne des objectifs (le 1er du mois)")),
    el("p", { class: "pl-doux pl-note" }, "Départ = somme des soldes connus des comptes courants. Les dates des récurrences sont estimées à partir de leur intervalle habituel. Les crédits apparaissent ici dès qu'ils sont détectés comme récurrents. Aucune donnée n'est inventée : sans solde, la prévision est indisponible."));
}

/* ---------------------------------------------------------------- Simulations (spec 7.17) */
// Calculs dans ploutos-simulateur.js. Une simulation ne lit ni ne modifie les comptes ; seuls les paramètres
// d'un scénario enregistré vont dans le coffre (config.simulations).
const SIM = () => window.PloutosSimulateur;
const eurosSim = (v, opts) => (v == null ? "non atteint" : euros(Math.round(v * 100), { rond: Math.abs(v) >= 10000, ...opts }));
const valeurCle = (c) => (c.unite === "€" ? eurosSim(c.v) : c.v == null ? (c.unite === "ans" ? "au-delà de l'horizon" : "non disponible") : String(c.v).replace(".", ",") + " " + c.unite);
function courbeSim(r) {
  const c = r.central, pts = c.points || [];
  if (pts.length < 2) return null;
  const series = [];
  if (r.defavorable && !r.defavorable.erreur) series.push({ nom: "Défavorable", v: r.defavorable.points.map((p) => p.nominal), coul: "var(--pl-corail)", tiret: "3 4" });
  if (r.favorable && !r.favorable.erreur) series.push({ nom: "Favorable", v: r.favorable.points.map((p) => p.nominal), coul: "var(--pl-vert)", tiret: "3 4" });
  if (r.type === "anticipe") series.push({ nom: "Sans remboursement anticipé", v: pts.map((p) => p.base), coul: "var(--pl-doux)", tiret: "5 4" });
  if (r.type === "independance") series.push({ nom: "Capital cible", v: pts.map((p) => p.cible), coul: "var(--pl-miel)", tiret: "6 4" });
  if (r.type === "interets") series.push({ nom: "Intérêts simples", v: pts.map((p) => p.simple), coul: "var(--pl-doux)", tiret: "5 4" });
  const reelOk = pts.every((p) => p.reel != null) && r.type !== "independance";
  if (reelOk) series.push({ nom: "En euros d'aujourd'hui", v: pts.map((p) => p.reel), coul: "var(--pl-lilas)", tiret: "" });
  series.push({ nom: r.type === "independance" ? "Capital (euros d'aujourd'hui)" : r.type === "credit" || r.type === "anticipe" ? "Capital restant dû" : r.type === "budget" ? "Épargne cumulée" : "Valeur nominale",
    v: pts.map((p) => (r.type === "independance" ? p.reel : p.nominal)), coul: "var(--pl-neige)", tiret: "", fort: true });
  const tous = series.flatMap((x) => x.v).filter((v) => v != null && Number.isFinite(v));
  const W = 720, H = 200, G = 10, n = Math.max(...series.map((x) => x.v.length)), min = Math.min(0, ...tous), max = Math.max(0, ...tous), e = max - min || 1;
  const X = (i) => G + i / (n - 1) * (W - 2 * G), Y = (v) => H - G - (v - min) / e * (H - 2 * G);
  const fin = pts.at(-1);
  return el("figure", { class: "pl-sim-fig" },
    s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pl-sim-courbe", role: "img", "aria-label": `Projection sur ${fin.annee} ans : ${series.at(-1).nom.toLowerCase()} de ${eurosSim(series.at(-1).v[0])} à ${eurosSim(series.at(-1).v.at(-1))}` },
      s("line", { x1: G, x2: W - G, y1: Y(0), y2: Y(0), stroke: "var(--pl-ligne)", "stroke-width": 1 }),
      series.map((x) => s("path", { d: x.v.map((v, i) => (v == null ? "" : (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1))).join(" "), fill: "none", stroke: x.coul,
        "stroke-width": x.fort ? 2.2 : 1.4, "stroke-dasharray": x.tiret || null, "stroke-linejoin": "round" }))),
    el("figcaption", { class: "pl-sim-legende" }, series.slice().reverse().map((x) => el("span", null, el("i", { style: `border-color:${x.coul};border-style:${x.tiret ? "dashed" : "solid"}` }), x.nom)),
      el("span", { class: "pl-doux" }, "Année 0 à " + fin.annee)));
}
function tableauSim(r) {
  const t = r.type, pts = r.central.points || [];
  const cols = { credit: [["nominal", "Restant dû"], ["reel", "En euros d'aujourd'hui"]], anticipe: [["nominal", "Restant dû"], ["base", "Sans anticipation"]],
    budget: [["revenus", "Revenus / mois"], ["depenses", "Dépenses / mois"], ["epargne", "Épargne / mois"], ["nominal", "Cumul"], ["reel", "Cumul, euros d'aujourd'hui"]],
    interets: [["nominal", "Composés"], ["simple", "Simples"], ["reel", "Euros d'aujourd'hui"]],
    independance: [["reel", "Capital, euros d'aujourd'hui"], ["nominal", "Capital nominal"], ["cible", "Cible"]] }[t]
    || [["verse", "Versé"], ["nominal", "Valeur"], ["reel", "Euros d'aujourd'hui"], ["interets", "Intérêts"], ["frais", "Frais"]];
  return el("details", { class: "pl-sim-detail" }, el("summary", null, "Tableau année par année"),
    el("div", { class: "pl-sim-table" }, el("table", null,
      el("thead", null, el("tr", null, el("th", null, "Année"), cols.map(([, n]) => el("th", null, n)))),
      el("tbody", null, pts.map((p) => el("tr", null, el("td", null, String(p.annee)), cols.map(([k]) => el("td", null, p[k] == null ? "—" : eurosSim(p[k])))))))));
}
function resultatSim(r) {
  if (r.erreur) return el("div", { class: "pl-encart corail", role: "alert" }, el("b", null, "Calcul impossible. "), el("span", null, r.erreur));
  const c = r.central, cles = SIM().cles(r);
  const scen = r.favorable ? el("div", { class: "pl-kpis trois pl-sim-scen" }, [["Défavorable", r.defavorable, "corail"], ["Central", c, ""], ["Favorable", r.favorable, "vert"]].map(([nom, x, ton]) => {
    const k = SIM().cles({ ...r, central: x })[{ independance: 2, achat: 2 }[r.type] || 0];
    return el("div", { class: "pl-kpi" }, el("span", { class: "pl-kpi-nom" }, puce(nom, ton), " ", k ? k.nom.toLowerCase() : ""), el("b", { class: "pl-montant" }, k ? valeurCle(k) : "—"),
      el("span", { class: "pl-kpi-sous" }, nom === "Central" ? r.ecart.champ + " saisi" : r.ecart.champ + " " + (nom === "Favorable" ? "+" : "−") + String(r.ecart.points).replace(".", ",") + " point" + (r.ecart.points > 1 ? "s" : "")));
  })) : null;
  const notes = [];
  if (r.type === "anticipe") notes.push("Indemnités calculées sur le pourcentage saisi. Vérifie le montant prévu par ton contrat de prêt.");
  if (r.type === "independance") notes.push("Projection en euros d'aujourd'hui : versements supposés indexés sur l'inflation, rendement réel net de frais de " + String(c.rendementReel).replace(".", ",") + " % par an. Ce n'est pas une garantie : rendements, inflation et retraits réels varient.");
  if (r.type === "independance" && c.tauxEpargne != null) notes.push("Taux d'épargne : " + Math.round(c.tauxEpargne * 100) + " % (versements annuels ÷ revenus annuels saisis).");
  if (r.type === "budget" && c.premierDeficit != null) notes.push("Les dépenses dépassent les revenus à partir de l'année " + c.premierDeficit + ".");
  if (r.type === "effort" && c.dejaSuffisant) notes.push("Le montant déjà épargné suffit avec ce rendement : aucun versement nécessaire.");
  return el("div", { class: "pl-pile pl-sim-res" },
    el("div", { class: "pl-kpis" }, cles.map((k) => el("div", { class: "pl-kpi" }, el("span", { class: "pl-kpi-nom" }, k.nom), el("b", { class: "pl-montant" }, valeurCle(k))))),
    scen, courbeSim(r),
    notes.map((n) => el("p", { class: "pl-doux pl-note" }, n)),
    r.central.points ? tableauSim(r) : null);
}
/** Pré-remplit le capital avec ce qui est connu : soldes des comptes d'épargne et dernière valeur des actifs suivis.
 *  Les comptes courants et les crédits ne sont pas comptés. La provenance est affichée ; rien n'est inventé. */
function partirDeMesDonnees(st) {
  const etat = E(), auj = aujourdhui(), parts = [];
  let total = 0, manque = 0;
  for (const c of etat.config.comptes.filter((x) => x.type === "epargne" && !x.archive)) {
    const s = M.solde(etat, c.id, auj);
    if (s && s.montant != null) { total += s.montant; parts.push(c.nom + " " + euros(s.montant)); } else manque++;
  }
  for (const a of etat.config.actifs || []) { const d = derniereValeur(a); if (d) { total += d.montant; parts.push(a.nom + " " + euros(d.montant) + " (" + VALORISATIONS[d.methode][0].toLowerCase() + ")"); } else manque++; }
  if (!parts.length) return avis("Non disponible : aucun solde d'épargne ni actif suivi avec une valeur.", true);
  st.brut = { ...st.brut, capital: String(total / 100).replace(".", ",") };
  st.source = "Capital pré-rempli : " + parts.join(" + ") + " = " + euros(total) + (manque ? ". " + manque + " élément(s) sans valeur connue non compté(s)." : ".") + " Comptes courants et crédits non comptés.";
  dessiner();
}
/** Dernière inflation publiée (PHÉMÈ, Eurostat / BCE), comme simple repère pour l'hypothèse d'inflation : jamais appliquée seule. */
function repereInflation() {
  const m = typeof donnees !== "undefined" && donnees && donnees.macro;
  const i = m && (m.indicateurs || []).find((x) => (x.id === "hicp_fr" || x.id === "hicp_ea") && !x.erreur && x.valeur != null);
  if (!i) return null;
  const p = /^(\d{4})-(\d{2})$/.exec(i.periode || "");
  return { valeur: i.valeur, texte: "inflation " + (i.zone || "") + " " + String(i.valeur).replace(".", ",") + " % sur un an (" + (p ? MOIS_COURTS[+p[2] - 1] + " " + p[1] : i.periode) + ", " + i.source + ")" };
}
function vueSimulations() {
  const S = SIM();
  if (!S) return carte("Simulations", null, el("p", { class: "pl-doux" }, "Non disponible : le module de simulation n'a pas pu être chargé."));
  const st = P.sim ||= { type: memo.lire("sim-type", "investissement"), brut: {}, id: null, nom: "", compare: new Set() };
  if (!S.TYPES[st.type]) st.type = "investissement";
  const def = S.TYPES[st.type], sims = (E().config.simulations || []);
  const zone = el("div", { class: "pl-sim-zone", "aria-live": "polite" });
  const recalculer = () => zone.replaceChildren(resultatSim(S.calculer(st.type, st.brut)));
  const choisir = (type) => { st.type = type; st.brut = {}; st.id = null; st.nom = ""; st.source = null; memo.ecrire("sim-type", type); dessiner(); };
  const champs = el("div", { class: "pl-sim-champs" }, def.champs.map((c) => {
    const val = st.brut[c.k] != null ? st.brut[c.k] : c.unite === "choix" ? c.defaut : String(c.defaut).replace(".", ",");
    const entree = c.unite === "choix"
      ? el("select", { onchange: (e) => { st.brut[c.k] = e.target.value; recalculer(); } }, c.choix.map(([v, n]) => el("option", { value: v, selected: v === val }, n)))
      : el("input", { type: "text", inputmode: "decimal", value: val, oninput: (e) => { st.brut[c.k] = e.target.value; recalculer(); } });
    const repere = c.k === "inflation" ? repereInflation() : null;
    return el("label", { class: "pl-sim-champ" }, el("span", null, c.nom), el("span", { class: "pl-sim-entree" }, entree, c.unite !== "choix" ? el("em", null, c.unite) : null),
      repere ? el("small", { class: "pl-sim-repere" }, "Repère : " + repere.texte + " ", el("button", { type: "button", class: "pl-lien", onclick: (e) => { e.preventDefault(); st.brut.inflation = String(repere.valeur).replace(".", ","); dessiner(); } }, "Utiliser")) : null);
  }));
  const nom = el("input", { type: "text", maxlength: 60, value: st.nom, placeholder: "Nom du scénario", "aria-label": "Nom du scénario", oninput: (e) => { st.nom = e.target.value; } });
  const enregistrer = async (nouveau) => {
    const l = S.lire(st.type, st.brut);
    if (l.erreur) return avis(l.erreur, true);
    if (!st.nom.trim()) { nom.focus(); return avis("Donne un nom au scénario.", true); }
    const id = !nouveau && st.id ? st.id : "s" + uid();
    if (nouveau && sims.some((x) => x.nom === st.nom.trim())) st.nom = st.nom.trim() + " (copie)";
    const brut = {};
    for (const c of def.champs) brut[c.k] = st.brut[c.k] != null ? st.brut[c.k] : c.unite === "choix" ? c.defaut : String(c.defaut);
    st.id = id;
    await faire({ type: "simulation", simulation: { id, nom: st.nom.trim(), type: st.type, params: brut, t: new Date().toISOString() } });
    avis("Scénario enregistré. Tes comptes ne changent pas.");
  };
  const ouvrirSim = (x) => { st.type = x.type; st.brut = { ...x.params }; st.id = x.id; st.nom = x.nom; st.source = null; memo.ecrire("sim-type", x.type); dessiner(); };
  const comparables = sims.filter((x) => st.compare.has(x.id));
  const typesCompares = new Set(comparables.map((x) => x.type));
  let comparaison = null;
  if (comparables.length >= 2) {
    if (typesCompares.size > 1) comparaison = el("p", { class: "pl-doux" }, "Compare des scénarios du même simulateur.");
    else {
      const res = comparables.map((x) => ({ x, r: S.calculer(x.type, x.params) }));
      const cles = SIM().cles(res.find((y) => !y.r.erreur)?.r) || [];
      const champsDef = S.TYPES[comparables[0].type].champs;
      const differents = champsDef.filter((c) => new Set(comparables.map((x) => String(x.params[c.k]))).size > 1);
      comparaison = el("div", { class: "pl-sim-table" }, el("table", { class: "pl-sim-compare" },
        el("thead", null, el("tr", null, el("th", null, ""), res.map(({ x }) => el("th", null, x.nom)))),
        el("tbody", null,
          differents.map((c) => el("tr", { class: "pl-sim-hyp" }, el("td", null, c.nom), res.map(({ x }) => el("td", null, c.unite === "choix" ? ((c.choix.find(([v]) => v === x.params[c.k]) || [])[1] || x.params[c.k]) : String(x.params[c.k]).replace(".", ",") + " " + c.unite)))),
          cles.map((k, i) => differents.some((c) => c.nom === k.nom) ? null : el("tr", null, el("td", null, k.nom), res.map(({ r }) => el("td", null, r.erreur ? "erreur" : valeurCle(SIM().cles(r)[i]))))))));
    }
  }
  const view = el("div", { class: "pl-pile" },
    carte("Simulateurs", puce("Hypothèses, pas des garanties", "miel"),
      el("div", { class: "pl-segments pl-sim-types", role: "tablist", "aria-label": "Simulateur" }, S.ORDRE.map((t) =>
        el("button", { type: "button", role: "tab", class: "pl-segment", "aria-selected": t === st.type ? "true" : "false", onclick: () => choisir(t) }, S.TYPES[t].nom))),
      st.source ? el("p", { class: "pl-encart miel" }, st.source) : null,
      st.id ? el("p", { class: "pl-doux" }, "Scénario ouvert : ", el("b", null, st.nom), ". Modifie les hypothèses puis enregistre, ou enregistre une copie.") : null,
      st.type === "independance" || st.type === "patrimoine" ? el("button", { type: "button", class: "pl-lien", onclick: () => partirDeMesDonnees(st) }, "Partir de mes données (épargne et actifs suivis)") : null,
      champs,
      el("div", { class: "pl-sim-actions" }, nom,
        el("button", { type: "button", class: "pl-btn principal", onclick: () => enregistrer(false) }, ICONE(I.plus), st.id ? "Enregistrer les modifications" : "Enregistrer le scénario"),
        st.id ? el("button", { type: "button", class: "pl-btn", onclick: () => enregistrer(true) }, "Enregistrer une copie") : null,
        st.id || Object.keys(st.brut).length ? el("button", { type: "button", class: "pl-lien", onclick: () => choisir(st.type) }, "Repartir des valeurs par défaut") : null),
      zone),
    carte("Scénarios enregistrés", el("span", { class: "pl-doux" }, sims.length ? sims.length + " scénario" + (sims.length > 1 ? "s" : "") : ""),
      sims.length ? el("ul", { class: "pl-sim-liste" }, sims.slice().sort((a, b) => (b.t || "").localeCompare(a.t || "")).map((x) => {
        const r = S.calculer(x.type, x.params), k = SIM().cles(r)[0];
        const confirmer = el("span", { class: "pl-sim-confirme", hidden: true }, "Supprimer ce scénario ? ",
          el("button", { type: "button", class: "pl-lien danger", onclick: async () => { st.compare.delete(x.id); if (st.id === x.id) st.id = null; await faire({ type: "simulation", simulation: { id: x.id, nom: x.nom }, supprimer: true }); avis("Scénario supprimé."); } }, "Oui, supprimer"),
          el("button", { type: "button", class: "pl-lien", onclick: (e) => { e.target.parentNode.hidden = true; } }, "Non"));
        return el("li", null,
          el("label", { class: "pl-bascule" }, el("input", { type: "checkbox", checked: st.compare.has(x.id), "aria-label": "Comparer " + x.nom, onchange: (e) => { e.target.checked ? st.compare.add(x.id) : st.compare.delete(x.id); dessiner(); } })),
          el("span", { class: "pl-sim-nom" }, el("b", null, x.nom), el("span", { class: "pl-doux" }, " · " + (S.TYPES[x.type] || { nom: x.type }).nom)),
          el("span", { class: "pl-doux" }, r.erreur ? "paramètres invalides" : k ? k.nom + " : " + valeurCle(k) : ""),
          el("span", { class: "pl-sim-btns" }, el("button", { type: "button", class: "pl-lien", onclick: () => ouvrirSim(x) }, "Ouvrir"),
            el("button", { type: "button", class: "pl-lien danger", onclick: () => { confirmer.hidden = false; } }, "Supprimer"), confirmer));
      })) : el("p", { class: "pl-doux" }, "Aucun scénario enregistré. Donne un nom à une simulation et enregistre-la pour la retrouver et la comparer."),
      sims.length > 1 ? el("p", { class: "pl-doux" }, comparables.length < 2 ? "Coche au moins deux scénarios du même simulateur pour les comparer." : "") : null,
      comparaison),
    el("p", { class: "pl-doux pl-note" }, "Les simulations ne lisent ni ne modifient tes comptes : seuls le nom et les hypothèses d'un scénario enregistré sont gardés dans le coffre chiffré. Valeur réelle = valeur nominale ramenée en euros d'aujourd'hui avec l'inflation saisie. Les frais réduisent le rendement chaque année : (1 + rendement) × (1 − frais) − 1. Crédit : taux proportionnel (taux annuel ÷ 12), mensualités constantes."));
  recalculer();
  return view;
}

/* ---------------------------------------------------------------- Documents (spec 7.18) */
// Chaque fichier est chiffré avec la clé du coffre avant d'être gardé (appareil, et dépôt privé s'il est relié).
// Aucun calcul fiscal ici : les documents sont rangés, reliés et rappelés, pas interprétés.
const CATEGORIES_DOC = [["releve", "Relevé"], ["justificatif", "Justificatif"], ["credit", "Contrat de crédit"], ["fiscal", "Document fiscal"], ["investissement", "Investissement"], ["facture", "Facture"], ["autre", "Autre"]];
const TAILLE_MAX_DOC = 5 * 1024 * 1024;
const tailleLisible = (o) => (o >= 1048576 ? (o / 1048576).toFixed(1).replace(".", ",") + " Mo" : Math.max(1, Math.round(o / 1024)) + " Ko");
function libelleLien(etat, l) {
  if (!l) return null;
  if (l.type === "credit") { const c = (etat.config.credits || []).find((x) => x.id === l.id); return c ? "Crédit · " + c.nom : "Crédit retiré"; }
  if (l.type === "actif") { const a = (etat.config.actifs || []).find((x) => x.id === l.id); return a ? "Actif · " + a.nom : "Actif retiré"; }
  if (l.type === "operation") { const o = etat.operations[l.id]; return o ? "Opération · " + (o.commercant || o.libelle) + " " + euros(o.montant) + " du " + dateCourte(o.date) : "Opération introuvable"; }
  if (l.type === "programme") { const p = (etat.config.programmes || []).find((x) => x.id === l.id); return p ? "Échéance · " + p.libelle + " le " + dateCourte(p.date) : "Échéance retirée"; }
  return null;
}
async function ouvrirDocument(doc, telecharger) {
  try {
    const octets = await P.coffre.lireDocument(doc.id);
    if (!octets) return avis("Fichier introuvable sur cet appareil et dans le dépôt.", true);
    const url = URL.createObjectURL(new Blob([octets], { type: doc.mime || "application/octet-stream" }));
    const a = el("a", { href: url, target: "_blank", rel: "noopener", download: telecharger ? doc.fichier || doc.nom : null });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { avis("Impossible d'ouvrir le document : " + e.message, true); }
}
function formDocument(doc) {
  const etat = E();
  const fichier = doc ? null : el("input", { type: "file", "aria-label": "Fichier", accept: ".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.xlsx,.xls,.doc,.docx" });
  const nom = el("input", { type: "text", maxlength: 80, value: doc ? doc.nom : "", placeholder: "ex. Avis d'imposition 2026" });
  const cat = el("select", null, CATEGORIES_DOC.map(([v, n]) => el("option", { value: v, selected: doc && doc.categorie === v }, n)));
  const date = el("input", { type: "date", value: doc ? doc.date || "" : "" });
  const options = [el("option", { value: "" }, "Aucun lien")];
  for (const c of etat.config.credits || []) options.push(el("option", { value: "credit:" + c.id }, "Crédit · " + c.nom));
  for (const a of etat.config.actifs || []) options.push(el("option", { value: "actif:" + a.id }, "Actif · " + a.nom));
  for (const p of (etat.config.programmes || []).filter((x) => x.date >= aujourdhui())) options.push(el("option", { value: "programme:" + p.id }, "Échéance · " + p.libelle + " (" + dateCourte(p.date) + ")"));
  const lien = el("select", null, options);
  const opsListe = el("select", { "aria-label": "Opération liée" }, el("option", { value: "" }, "Choisis d'abord une date"));
  const majOps = () => {
    const d = date.value, ops = d ? Object.values(etat.operations).filter((o) => Math.abs((new Date(o.date) - new Date(d)) / 864e5) <= 15).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 60) : [];
    opsListe.replaceChildren(el("option", { value: "" }, d ? (ops.length ? "Aucune opération" : "Aucune opération à ± 15 jours") : "Choisis d'abord une date"),
      ...ops.map((o) => el("option", { value: o.id, selected: doc && doc.liens && doc.liens.some((l) => l.type === "operation" && l.id === o.id) }, dateCourte(o.date) + " · " + (o.commercant || o.libelle).slice(0, 40) + " · " + euros(o.montant))));
  };
  date.onchange = majOps; majOps();
  if (doc && doc.liens) { const l = doc.liens.find((x) => x.type !== "operation"); if (l) lien.value = l.type + ":" + l.id; }
  const rappelDate = el("input", { type: "date", value: doc && doc.rappel ? doc.rappel.date : "" });
  const rappelTexte = el("input", { type: "text", maxlength: 80, value: doc && doc.rappel ? doc.rappel.texte : "", placeholder: "ex. Déclarer les revenus" });
  if (fichier) fichier.onchange = () => { const f = fichier.files[0]; if (f && !nom.value) nom.value = f.name.replace(/\.[^.]+$/, ""); };
  dialogue(doc ? "Modifier le document" : "Ajouter un document", el("div", { class: "pl-form" },
    doc ? null : el("p", { class: "pl-doux" }, "Le fichier est chiffré sur cet appareil avant d'être gardé. 5 Mo au plus."),
    fichier ? el("label", null, "Fichier", fichier) : null,
    el("label", null, "Nom", nom), el("label", null, "Catégorie", cat), el("label", null, "Date du document", date),
    el("label", null, "Relié à", lien), el("label", null, "Opération liée (± 15 jours)", opsListe),
    el("label", null, "Rappel le", rappelDate), el("label", null, "Texte du rappel", rappelTexte)), [
    ["Annuler", (f) => f()],
    ["Enregistrer", async (f) => {
      const fi = fichier && fichier.files[0];
      if (!doc && !fi) return avis("Choisis un fichier.", true);
      if (fi && fi.size > TAILLE_MAX_DOC) return avis("Fichier trop lourd : 5 Mo au plus.", true);
      if (!nom.value.trim()) return avis("Donne un nom au document.", true);
      if (rappelDate.value && !rappelTexte.value.trim()) return avis("Écris le texte du rappel.", true);
      const liens = [];
      if (lien.value) { const [type, id] = lien.value.split(":"); liens.push({ type, id }); }
      if (opsListe.value) liens.push({ type: "operation", id: opsListe.value });
      const id = doc ? doc.id : "d" + uid().replace(/[^a-z0-9]/gi, "");
      f();
      try {
        if (fi) await P.coffre.deposerDocument(id, new Uint8Array(await fi.arrayBuffer()));
      } catch (e) { return avis("Document non enregistré : " + e.message, true); }
      await faire({ type: "document", document: { ...(doc || {}), id, nom: nom.value.trim(), categorie: cat.value, date: date.value || null, liens,
        rappel: rappelDate.value ? { date: rappelDate.value, texte: rappelTexte.value.trim() } : null,
        ...(fi ? { fichier: fi.name, mime: fi.type || "application/octet-stream", taille: fi.size, ajoute: new Date().toISOString() } : {}) } });
      avis(doc ? "Document modifié." : "Document chiffré et enregistré.");
    }, true]]);
}
function vueDocuments() {
  const etat = E(), auj = aujourdhui(), docs = (etat.config.documents || []).slice().sort((a, b) => (b.date || b.ajoute || "").localeCompare(a.date || a.ajoute || ""));
  const filtre = P.filtreDocs || "";
  const visibles = filtre ? docs.filter((d) => d.categorie === filtre) : docs;
  const rappels = docs.filter((d) => d.rappel && d.rappel.date).sort((a, b) => a.rappel.date.localeCompare(b.rappel.date));
  const nomCat = Object.fromEntries(CATEGORIES_DOC);
  return el("div", { class: "pl-pile" },
    carte("Documents", el("button", { type: "button", class: "pl-btn principal", onclick: () => formDocument(null) }, ICONE(I.plus), "Ajouter"),
      el("div", { class: "pl-segments pl-sim-types", role: "tablist", "aria-label": "Catégorie" }, [["", "Tous"], ...CATEGORIES_DOC].map(([v, n]) =>
        el("button", { type: "button", role: "tab", class: "pl-segment", "aria-selected": filtre === v ? "true" : "false", onclick: () => { P.filtreDocs = v; dessiner(); } }, n + (v ? "" : " (" + docs.length + ")")))),
      visibles.length ? el("ul", { class: "pl-sim-liste pl-docs" }, visibles.map((d) => {
        const conf = el("span", { hidden: true }, "Retirer ce document ? ", el("button", { type: "button", class: "pl-lien danger", onclick: async () => {
          try { await P.coffre.supprimerDocument(d.id); } catch (e) { return avis("Fichier non retiré : " + e.message, true); }
          await faire({ type: "document", document: { id: d.id, nom: d.nom }, supprimer: true }); avis("Document retiré."); } }, "Oui"),
          el("button", { type: "button", class: "pl-lien", onclick: (e) => { e.target.parentNode.hidden = true; } }, "Non"));
        return el("li", null,
          el("span", { class: "pl-sim-nom" }, el("b", null, d.nom), el("span", { class: "pl-doux" }, " · " + (nomCat[d.categorie] || d.categorie) + (d.date ? " · " + dateLongue(d.date) : "") + (d.taille ? " · " + tailleLisible(d.taille) : "")),
            (d.liens || []).map((l) => el("span", { class: "pl-doc-lien" }, libelleLien(etat, l))),
            d.rappel ? el("span", { class: "pl-doc-lien" }, puce(d.rappel.date < auj ? "Rappel passé" : "Rappel", d.rappel.date < auj ? "corail" : "miel"), " " + dateLongue(d.rappel.date) + " · " + d.rappel.texte) : null),
          el("span", { class: "pl-sim-btns" },
            el("button", { type: "button", class: "pl-lien", onclick: () => ouvrirDocument(d, false) }, "Ouvrir"),
            el("button", { type: "button", class: "pl-lien", onclick: () => ouvrirDocument(d, true) }, "Télécharger"),
            el("button", { type: "button", class: "pl-lien", onclick: () => formDocument(d) }, "Modifier"),
            el("button", { type: "button", class: "pl-lien danger", onclick: () => { conf.hidden = false; } }, "Retirer"), conf));
      })) : el("p", { class: "pl-doux" }, filtre ? "Aucun document dans cette catégorie." : "Aucun document. Ajoute relevés, justificatifs, contrats, documents fiscaux ou factures : ils sont chiffrés avant d'être gardés.")),
    rappels.length ? carte("Rappels", null, el("ul", { class: "pl-ech" }, rappels.map((d) => el("li", null,
      el("span", { class: "pl-ech-date" }, d.rappel.date.slice(8, 10) + "/" + d.rappel.date.slice(5, 7)),
      el("span", null, d.rappel.texte, el("span", { class: "pl-doux" }, " · " + d.nom)),
      d.rappel.date < auj ? puce("Passé", "corail") : puce("À venir", "miel"))))) : null,
    el("p", { class: "pl-doux pl-note" }, "Fichiers chiffrés avec la clé du coffre (AES-256-GCM) sur cet appareil" + (P.coffre && !P.coffre.local ? " et dans ton dépôt privé (dossier documents)" : "") + ". PLOUTOS ne lit pas leur contenu et ne fait aucun calcul fiscal : les règles fiscales changent et dépendent de ta situation. Les rappels apparaissent aussi dans la frise de CHRONOS."));
}

/* ---------------------------------------------------------------- Importer */
let xlsxPromesse = null;
function chargerXlsx() {
  return xlsxPromesse ||= new Promise((ok, ko) => {
    const sc = el("script", { src: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js" });
    sc.onload = ok; sc.onerror = () => { xlsxPromesse = null; ko(new Error("Impossible de charger le lecteur Excel. Vérifie ta connexion ou exporte en CSV.")); };
    document.head.append(sc);
  });
}
async function lireFichier(f) {
  let lignes;
  if (/\.xlsx?$/i.test(f.name)) {
    await chargerXlsx();
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    lignes = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: "dd/mm/yyyy", defval: "" }).map((r) => r.map((x) => String(x ?? ""))).filter((r) => r.some((x) => x.trim()));
  } else lignes = M.lireCsv(M.decoderOctets(new Uint8Array(await f.arrayBuffer())));
  return M.lireReleve(lignes, { profilsLibres: E().config.profilsLibres || [], nomFichier: f.name });
}
async function recevoirFichiers(fichiers) {
  P.importsEnCours = [];
  for (const f of fichiers) {
    try { P.importsEnCours.push({ fichier: f, releve: await lireFichier(f) }); }
    catch (e) { P.importsEnCours.push({ fichier: f, erreur: e.message }); }
  }
  calculerApercus();
  dessiner();
}
function calculerApercus() {
  let sim = M.cloner(E());
  for (const it of P.importsEnCours) {
    if (!it.releve || !it.releve.reconnu) continue;
    it.apercu = M.apercuImport(sim, it.releve);
    M.appliquer(sim, { ...M.actionImport(it.releve, "sim-" + it.fichier.name), id: null });
  }
}
function vueImporter() {
  const entree = el("input", { type: "file", accept: ".csv,.txt,.xlsx,.xls", multiple: true, hidden: true, onchange: (e) => recevoirFichiers([...e.target.files]) });
  const zone = el("label", { class: "pl-depot", tabindex: "0",
    ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add("survol"); }, ondragleave: (e) => e.currentTarget.classList.remove("survol"),
    ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove("survol"); recevoirFichiers([...e.dataTransfer.files]); },
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); entree.click(); } } },
    entree, ICONE(I.export), el("b", null, "Dépose tes relevés ici"), el("span", { class: "secondaire" }, "ou touche pour choisir · CSV ou Excel · LCL, Revolut (courant et épargne) · plusieurs fichiers à la fois"));
  const blocs = [el("div", { class: "s12" }, panneau("Importer des relevés", el("span", { class: "meta" }, "rien n'est enregistré avant ta confirmation"), "", zone))];
  if (P.importsEnCours) {
    for (const it of P.importsEnCours) blocs.push(el("div", { class: "s6" }, carteImport(it)));
    const prets = P.importsEnCours.filter((i) => i.apercu);
    if (prets.length) blocs.push(el("div", { class: "s12 pl-boutons" },
      el("button", { type: "button", class: "cmd pl-principal", onclick: enregistrerImports }, prets.length > 1 ? `Enregistrer les ${prets.length} relevés` : "Enregistrer ce relevé"),
      el("button", { type: "button", class: "cmd", onclick: () => { P.importsEnCours = null; dessiner(); } }, "Annuler")));
  }
  blocs.push(el("div", { class: "s12" }, panneau("Où trouver tes relevés", null, "", el("ul", { class: "pl-aide" },
    el("li", null, el("b", null, "LCL : "), "site lcl.fr › Mes comptes › compte courant › Télécharger les opérations › format CSV (ou Excel), période au choix."),
    el("li", null, el("b", null, "Revolut : "), "appli › compte › … › Relevé › Excel ou CSV, période au choix. Le même fichier contient le compte courant et l'épargne."),
    el("li", null, "Tu peux réimporter une période qui chevauche la précédente : les opérations déjà connues sont ignorées.")))));
  return el("div", { class: "grille" }, blocs);
}
function carteImport(it) {
  if (it.erreur) return panneau(it.fichier.name, null, "alerte", el("p", null, it.erreur));
  const r = it.releve;
  if (!r.reconnu) return formulaireFormat(it);
  const a = it.apercu, etat = E();
  const ign = Object.entries(r.ignorees || {});
  return panneau(it.fichier.name, el("span", { class: "meta" }, r.nomProfil), "",
    el("dl", { class: "pl-dl" },
      el("dt", null, "Comptes"), el("dd", null, a.comptes.map((c) => M.compte(etat, c)?.nom || c).join(", ")),
      el("dt", null, "Période"), el("dd", null, r.periode ? `du ${dateLongue(r.periode.du)} au ${dateLongue(r.periode.au)}` : "—"),
      el("dt", null, "Opérations lues"), el("dd", null, String(a.lues)),
      el("dt", null, "Nouvelles"), el("dd", null, el("b", null, String(a.nouvelles))),
      el("dt", null, "Déjà connues"), el("dd", null, String(a.doublons) + (a.possibles ? ` · ${a.possibles} doublon(s) possible(s) à vérifier` : "")),
      el("dt", null, "Classées"), el("dd", null, String(a.classees)),
      el("dt", null, "À vérifier"), el("dd", null, el("b", { class: a.aValider ? "ambre" : "" }, String(a.aValider))),
      el("dt", null, "Virements internes"), el("dd", null, String(a.internes)),
      a.aRapprocher ? [el("dt", null, "À rapprocher"), el("dd", null, el("b", { class: "ambre" }, String(a.aRapprocher)), " (l'autre côté manque : exclus des totaux)")] : null,
      el("dt", null, "Solde lu"), el("dd", null, (r.soldes || []).map((s0) => `${M.compte(etat, s0.compte)?.nom} : ${euros(s0.montant)} au ${dateCourte(s0.date)}`).join(" · ") || "aucun (tu pourras le saisir)"),
      r.controle ? [el("dt", null, "Contrôle"), el("dd", { class: r.controle.ok ? "positif" : "ambre" }, r.controle.ok ? "Le relevé tombe juste (solde de départ + opérations = solde final)." : "Écart de " + euros(r.controle.ecart) + " : des lignes manquent peut-être. Les opérations seront importées, mais pas ce solde de clôture.")] : null,
      ign.length ? [el("dt", null, "Ignorées"), el("dd", null, ign.map(([k, n]) => `${n} ${k.toLowerCase()}`).join(", ") + " (seules les opérations terminées comptent)")] : null),
    ...(a.ecarts || []).map((e) => el("div", { class: "pl-encart rouge" }, `Écart de ${euros(e.ecart)} entre le solde calculé et le relevé pour ${M.compte(etat, e.compte)?.nom} au ${dateCourte(e.date)} : une période manque peut-être entre deux imports.`)),
    ...(r.avertissements || []).map((t) => el("div", { class: "pl-encart" }, t)));
}
function formulaireFormat(it) {
  const lignes = it.releve.lignes.slice(0, 6), nb = Math.max(...lignes.map((l) => l.length));
  const cols = [...Array(nb).keys()];
  const sel = (lib, def, vide) => el("label", null, lib, el("select", null, vide ? el("option", { value: "-1" }, "—") : null,
    cols.map((i) => el("option", { value: i, selected: i === def }, `Colonne ${i + 1} (${String(lignes[0][i] ?? "").slice(0, 18)})`))));
  const entete = el("input", { type: "checkbox", checked: true });
  const cDate = sel("Date", 0), cMontant = sel("Montant", 1, true), cDebit = sel("Ou débit", -1, true), cCredit = sel("et crédit", -1, true), cLib = sel("Libellé", 2);
  const compte = el("select", null, E().config.comptes.map((c) => el("option", { value: c.id }, c.nom)));
  const nom = el("input", { type: "text", value: "Format " + it.fichier.name.replace(/\.\w+$/, "") });
  return panneau(it.fichier.name, el("span", { class: "meta" }, "format inconnu"), "",
    el("p", null, "PLOUTOS ne reconnaît pas ce fichier. Indique les colonnes une fois : le format sera retenu pour les prochains imports."),
    el("div", { class: "pl-tableau" }, el("table", null, lignes.map((l) => el("tr", null, cols.map((i) => el("td", null, l[i] ?? "")))))),
    el("div", { class: "pl-form deux" }, el("label", { class: "pl-bascule" }, entete, "La première ligne contient les titres"), cDate, cMontant, cDebit, cCredit, cLib,
      el("label", null, "Compte", compte), el("label", null, "Nom du format", nom)),
    el("button", { type: "button", class: "cmd pl-principal", onclick: async () => {
      const v = (lab) => Number(lab.querySelector("select").value);
      const c = M.compte(E(), compte.value);
      const profil = { id: "libre_" + uid(), nom: nom.value.trim() || "Format libre", banque: c.banque, compte: c.id, entete: entete.checked,
        colDate: v(cDate), colMontant: v(cMontant), colDebit: v(cDebit), colCredit: v(cCredit), colLibelle: v(cLib),
        signature: entete.checked ? M.normaliser(it.releve.lignes[0].join("|")) : null };
      if (profil.colMontant < 0 && (profil.colDebit < 0 || profil.colCredit < 0)) return avis("Choisis la colonne du montant, ou celles du débit et du crédit.", true);
      await faire({ type: "profil", profil }, { redessiner: false });
      it.releve = M.lireReleve(it.releve.lignes, { profilsLibres: [profil], nomFichier: it.fichier.name });
      if (!it.releve.reconnu) { const p = M.profilLibre(profil); const r = p.lire(it.releve.lignes); it.releve = { reconnu: true, profil: profil.id, banque: c.banque, nomProfil: profil.nom, nomFichier: it.fichier.name, periode: null, ...r }; for (const o of it.releve.operations) o.commercant = M.commercant(o.libelle); }
      calculerApercus(); dessiner();
    } }, "Lire le fichier avec ce format"));
}
async function enregistrerImports() {
  const prets = P.importsEnCours.filter((i) => i.apercu);
  let ajoutees = 0, aValider = 0;
  for (const it of prets) {
    const r = await faire({ ...M.actionImport(it.releve, "imp_" + uid()) }, { redessiner: false });
    ajoutees += r.ids.length;
    aValider += r.ids.filter((id) => E().operations[id]?.aValider).length;
  }
  P.importsEnCours = null;
  avis(`${ajoutees} opération(s) ajoutée(s)` + (aValider ? `, ${aValider} à vérifier` : ""));
  if (aValider) { aller("operations", { periode: "tout", cible: "", compte: "" }); P.filtres.aValider = true; dessiner(); }
  else aller("apercu");
}

/* ---------------------------------------------------------------- Réglages */
function vueReglages() {
  const sous = [["categories", "Catégories"], ["regles", "Règles"], ["calculs", "Calculs"], ["donnees", "Données et coffre"]];
  const corps = { categories: reglagesCategories, regles: reglagesRegles, calculs: reglagesCalculs, donnees: reglagesDonnees }[P.sousReglages]();
  return el("div", { class: "pl-pile" },
    el("div", { class: "pl-segments", role: "tablist" }, sous.map(([id, n]) => el("button", { type: "button", role: "tab", class: "pl-segment", "aria-selected": P.sousReglages === id ? "true" : "false", onclick: () => { P.sousReglages = id; dessiner(); } }, n))),
    corps);
}
/** Conventions de calcul (décisions D1 à D3), en clair et réglables. */
function reglagesCalculs() {
  const etat = E(), rg = M.reglages(etat);
  const seuil = el("input", { type: "number", min: "1", max: "31", value: rg.seuilSalaire, "aria-label": "Jour à partir duquel le salaire compte pour le mois suivant", class: "pl-petit-champ" });
  const decales = Object.values(etat.operations).filter((o) => M.decale(etat, o)).length;
  return el("div", { class: "pl-pile" },
    carte("Mois d'une opération", null,
      el("p", null, "Une opération compte dans le mois où elle est ", el("b", null, "débitée"), " (date de valeur LCL, date de fin Revolut). La date d'achat reste affichée. C'est la seule convention qui tombe juste avec les soldes.")),
    carte("Mois de paie", el("span", { class: "pl-doux" }, decales + " opération(s) décalée(s)"),
      el("label", { class: "pl-ligne-reglage" }, "Un salaire versé à partir du", seuil, "compte pour le mois suivant."),
      el("p", { class: "pl-doux" }, "Ne touche que les totaux du mois, jamais les soldes. Chaque opération peut aussi être déplacée à la main depuis son détail (« Comptée en »)."),
      el("button", { type: "button", class: "pl-btn principal", onclick: async () => {
        const v = Math.round(Number(seuil.value));
        if (!(v >= 1 && v <= 31)) return avis("Choisis un jour entre 1 et 31.", true);
        await faire({ type: "reglages", reglages: { seuilSalaire: v } }); avis("Réglage enregistré.");
      } }, "Enregistrer")),
    carte("Ce qui compte où", null, el("ul", { class: "pl-aide" },
      el("li", null, el("b", null, "Dépenses : "), "dépenses moins remboursements (mutuelle, retour d'achat), dans la catégorie remboursée."),
      el("li", null, el("b", null, "Revenus : "), "salaire, aide familiale (montrée à part), intérêts, autres rentrées."),
      el("li", null, el("b", null, "Ni l'un ni l'autre : "), "virements entre tes comptes, virements à rapprocher, envois vers un compte à toi non suivi."),
      el("li", null, el("b", null, "Mis de côté : "), "versements vers l'épargne moins retraits, plus intérêts."))));
}
function demanderTexte(titre, libelle, valeur, valider) {
  const champ = el("input", { type: "text", value: valeur || "", "aria-label": libelle });
  dialogue(titre, el("div", { class: "pl-form" }, el("label", null, libelle, champ)), [["Annuler", (f) => f()], ["Enregistrer", async (f) => { const v = champ.value.trim(); if (!v) return; f(); await valider(v); }, true]]);
  champ.select();
}
function reglagesCategories() {
  const etat = E();
  const usage = {};
  for (const o of Object.values(etat.operations)) if (o.categorie) usage[o.categorie] = (usage[o.categorie] || 0) + 1;
  const groupes = [...etat.config.groupes].filter((g) => !g.archive).sort((a, b) => a.ordre - b.ordre);
  const TYPES = { depense: "dépenses", revenu: "revenus", interne: "mouvements internes" };
  return el("div", { class: "grille" }, groupes.map((g) => {
    const toutes = etat.config.categories.filter((c) => c.groupe === g.id && !c.archivee).sort((a, b) => a.ordre - b.ordre);
    const cats = toutes.filter((c) => !c.parent || !toutes.some((p) => p.id === c.parent)).flatMap((c) => [c, ...toutes.filter((x) => x.parent === c.id)]);
    return el("div", { class: "s6" }, el("section", { class: "panneau pl-groupe" + (g.masque ? " masque" : ""), style: `--m:${g.couleur}` },
      el("div", { class: "p-titre" }, el("h2", null, g.nom), el("span", { class: "meta" }, TYPES[g.type] + (g.masque ? " · masqué" : ""))),
      el("ul", { class: "liste" }, cats.map((c) => el("li", null, el("div", { class: "pl-cat-ligne" + (c.masquee ? " masquee" : "") },
        el("span", null, c.parent ? "↳ " : null, c.nom, c.masquee ? el("small", null, " (masquée)") : null),
        el("span", { class: "secondaire" }, (usage[c.id] || 0) + " op."),
        el("span", { class: "pl-boutons" },
          el("button", { type: "button", class: "pl-lien", onclick: () => demanderTexte("Renommer la catégorie", "Nouveau nom", c.nom, (v) => faire({ type: "categorie", categorie: { id: c.id, nom: v } })) }, "Renommer"),
          c.parent ? null : el("button", { type: "button", class: "pl-lien", onclick: () => demanderTexte("Nouvelle sous-catégorie · " + c.nom, "Nom", "", (v) => faire({ type: "categorie", categorie: { id: c.id + "-" + M.normaliser(v).replace(/ /g, "-").slice(0, 20) + "-" + uid().slice(-4), groupe: g.id, parent: c.id, nom: v } })) }, "+ Sous-catégorie"),
          el("button", { type: "button", class: "pl-lien", onclick: () => faire({ type: "categorie", categorie: { id: c.id, masquee: !c.masquee } }) }, c.masquee ? "Afficher" : "Masquer"),
          usage[c.id] ? el("button", { type: "button", class: "pl-lien", onclick: (e) => selecteur(e.currentTarget, { creation: false, choisir: (cible) => cible && cible !== c.id && confirmer("Fusionner",
            `Les ${usage[c.id]} opération(s) et les règles de « ${c.nom} » passent dans « ${M.categorie(etat, cible).nom} ». « ${c.nom} » est archivée.`, "Fusionner", () => faire({ type: "fusionner", source: c.id, cible }), false) }) }, "Fusionner…")
            : el("button", { type: "button", class: "pl-lien", onclick: () => faire({ type: "categorie", categorie: { id: c.id, archivee: true } }) }, "Archiver")))))),
      el("div", { class: "pl-boutons" },
        el("button", { type: "button", class: "pl-lien", onclick: () => demanderTexte("Nouvelle catégorie · " + g.nom, "Nom", "", (v) => faire({ type: "categorie", categorie: { id: g.id + "-" + M.normaliser(v).replace(/ /g, "-").slice(0, 28) + "-" + uid().slice(-4), groupe: g.id, nom: v } })) }, "+ Catégorie"),
        el("button", { type: "button", class: "pl-lien", onclick: () => demanderTexte("Renommer le groupe", "Nouveau nom", g.nom, (v) => faire({ type: "groupe", groupe: { id: g.id, nom: v } })) }, "Renommer le groupe"),
        el("button", { type: "button", class: "pl-lien", onclick: () => faire({ type: "groupe", groupe: { id: g.id, masque: !g.masque } }) }, g.masque ? "Afficher le groupe" : "Masquer le groupe"))));
  }), el("div", { class: "s12" }, el("button", { type: "button", class: "cmd", onclick: () => {
    const nom = el("input", { type: "text", "aria-label": "Nom du groupe" });
    const type = el("select", null, el("option", { value: "depense" }, "Dépenses"), el("option", { value: "revenu" }, "Revenus"));
    dialogue("Nouveau groupe", el("div", { class: "pl-form" }, el("label", null, "Nom", nom), el("label", null, "Type", type)), [["Annuler", (f) => f()], ["Créer", async (f) => {
      if (!nom.value.trim()) return; f(); await faire({ type: "groupe", groupe: { id: "g-" + M.normaliser(nom.value).replace(/ /g, "-").slice(0, 24) + "-" + uid().slice(-4), nom: nom.value.trim(), type: type.value } });
    }, true]]);
  } }, ICONE(I.plus), "Nouveau groupe")));
}
function reglagesRegles() {
  const etat = E();
  const usage = {};
  for (const o of Object.values(etat.operations)) if (o.source && o.source.startsWith("regle:")) usage[o.source.slice(6)] = (usage[o.source.slice(6)] || 0) + 1;
  const perso = [...etat.config.regles].sort((a, b) => (a.priorite ?? 100) - (b.priorite ?? 100));
  const inactives = new Set(etat.config.basesInactives);
  const filtreBase = el("input", { type: "search", placeholder: "Chercher une enseigne…", "aria-label": "Chercher une règle de base" });
  const listeBase = el("ul", { class: "liste pl-bases" });
  const peindreBases = () => {
    const q = M.normaliser(filtreBase.value);
    listeBase.replaceChildren(...M.BASES.filter((r) => !q || M.normaliser(M.decrireRegle(etat, r)).includes(q)).slice(0, 80).map((r) => el("li", null, el("label", { class: "pl-regle-base" },
      el("input", { type: "checkbox", checked: !inactives.has(r.id), onchange: (e) => faire({ type: "base", idRegle: r.id, active: e.target.checked }, { redessiner: false }) }),
      el("span", null, M.decrireRegle(etat, r)), el("span", { class: "secondaire" }, (usage[r.id] || 0) + " op.")))));
  };
  filtreBase.addEventListener("input", peindreBases);
  peindreBases();
  return el("div", { class: "grille" },
    el("div", { class: "s12" }, panneau("Tes règles", el("span", { class: "compte" }, String(perso.length)), "",
      el("p", { class: "secondaire" }, "Appliquées avant les règles de base, dans cet ordre. Une correction manuelle n'est jamais écrasée."),
      perso.length ? el("ul", { class: "liste" }, perso.map((r) => el("li", null, el("div", { class: "pl-regle" + (r.active === false ? " inactive" : "") },
        el("input", { type: "checkbox", checked: r.active !== false, "aria-label": "Règle active", onchange: (e) => faire({ type: "regle", regle: { ...r, active: e.target.checked } }, { redessiner: false }) }),
        el("span", null, M.decrireRegle(etat, r)),
        el("span", { class: "secondaire" }, (usage[r.id] || 0) + " op."),
        el("span", { class: "pl-boutons" },
          el("button", { type: "button", class: "pl-lien", onclick: async () => { const res = await faire({ type: "appliquer-regle", idRegle: r.id }); avis("Appliquée à " + res.ids.length + " opération(s)"); } }, "Appliquer"),
          el("button", { type: "button", class: "pl-lien", onclick: () => editeurRegle(r) }, "Modifier"))))))
        : el("div", { class: "vide" }, "Aucune règle personnelle. Corrige une catégorie dans Opérations : PLOUTOS te proposera d'en créer une."),
      el("div", { class: "pl-boutons" },
        el("button", { type: "button", class: "cmd", onclick: () => editeurRegle({ id: "regle_" + uid(), conditions: [{ champ: "commercant", op: "contient", valeur: "" }], action: { categorie: null }, priorite: 50, active: true, origine: "manuelle" }, { nouvelle: true }) }, ICONE(I.plus), "Nouvelle règle"),
        el("button", { type: "button", class: "cmd", onclick: () => confirmer("Repasser toutes les règles", "Les opérations classées par une règle ou non classées sont reclassées avec les règles actuelles. Tes corrections manuelles et les virements internes ne bougent pas.", "Reclasser",
          async () => { const r = await faire({ type: "reclasser" }); avis(r.ids.length + " opération(s) reclassée(s)"); }, false) }, "Repasser les règles sur tout")))),
    el("div", { class: "s12" }, panneau("Règles de base", el("span", { class: "meta" }, (M.BASES.length - inactives.size) + " actives sur " + M.BASES.length), "",
      el("p", { class: "secondaire" }, "Enseignes nationales courantes. Décoche celles qui ne te conviennent pas."), filtreBase, listeBase)));
}
function telecharger(nom, contenu, type) {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  const a = el("a", { href: url, download: nom });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function reglagesDonnees() {
  const etat = E(), c = P.coffre, st = c.statut;
  const entreeRegles = el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text());
      const res = await faire({ type: "importer-regles", regles: j.regles || [], categories: j.categories || [], appliquer: true });
      avis(`${(j.regles || []).length} règle(s) importée(s), ${res.ids.length} opération(s) reclassée(s)`);
    } catch { avis("Fichier de règles illisible.", true); }
  } });
  const journal = [...etat.journal].reverse().slice(0, 150);
  return el("div", { class: "grille" },
    el("div", { class: "s6" }, panneau("Coffre", el("span", { class: "meta" }, c.local ? "sur cet appareil" : "synchronisé"), "",
      el("dl", { class: "pl-dl" },
        el("dt", null, "Stockage"), el("dd", null, c.local ? "Chiffré sur cet appareil seulement" : "Chiffré dans ton dépôt GitHub privé " + donnees.ploutos.coffre.depot),
        el("dt", null, "Cet appareil"), el("dd", null, nomAppareil()),
        el("dt", null, "Dernière synchro"), el("dd", null, st.derniere ? quand(st.derniere) : "—"),
        el("dt", null, "En attente d'envoi"), el("dd", null, String(c.attente.length)),
        el("dt", null, "Opérations"), el("dd", null, String(Object.keys(etat.operations).length)),
        st.erreur ? [el("dt", null, "Problème"), el("dd", { class: "ambre" }, st.erreur)] : null),
      c.local && !DEMO ? el("div", { class: "pl-encart" }, "Pour retrouver PLOUTOS sur ton téléphone et ton ordinateur, ajoute le jeton PLOUTOS_TOKEN (guide, étape 9). Ce que tu as importé ici sera envoyé à la première synchronisation.") : null,
      el("div", { class: "pl-boutons" },
        !c.local ? el("button", { type: "button", class: "cmd", onclick: async () => { await c.synchroniser(); dessiner(); avis(c.statut.erreur || "Coffre synchronisé.", !!c.statut.erreur); } }, ICONE(I.synchro), "Synchroniser") : null,
        !DEMO ? el("button", { type: "button", class: "cmd pl-danger", onclick: () => confirmer("Effacer le coffre de cet appareil",
          c.local ? "Attention : sans jeton, cet appareil est le seul endroit où ton coffre existe. Exporte d'abord une sauvegarde." : "La copie locale est effacée. Ton coffre en ligne reste intact et sera rechargé.",
          "Effacer", async () => { await stockageIdb().toutEffacer(); location.reload(); }) }, "Effacer de cet appareil") : null))),
    el("div", { class: "s6" }, panneau("Exporter et importer", null, "",
      el("div", { class: "pl-boutons colonne" },
        el("button", { type: "button", class: "cmd", onclick: () => telecharger(`ploutos-sauvegarde-${aujourdhui()}.json`, JSON.stringify(c.exporter(), null, 1), "application/json") }, ICONE(I.export), "Sauvegarde complète (JSON)"),
        el("button", { type: "button", class: "cmd", onclick: () => telecharger(`ploutos-operations-${aujourdhui()}.csv`, M.exporterCsv(etat, Object.values(etat.operations).sort((a, b) => a.date.localeCompare(b.date))), "text/csv") }, ICONE(I.export), "Toutes les opérations (CSV pour Excel)"),
        el("button", { type: "button", class: "cmd", onclick: () => telecharger(`ploutos-regles-${aujourdhui()}.json`, JSON.stringify({ regles: etat.config.regles }, null, 1), "application/json") }, ICONE(I.export), "Mes règles (JSON)"),
        el("label", { class: "cmd" }, entreeRegles, ICONE(I.fichier), "Importer des règles (JSON)")),
      el("p", { class: "secondaire" }, "Les fichiers exportés sont en clair : range-les dans un endroit sûr."))),
    el("div", { class: "s12" }, panneau("Journal des modifications", el("span", { class: "compte" }, String(etat.journal.length)), "",
      journal.length ? el("ul", { class: "liste" }, journal.map((j) => el("li", null, el("div", { class: "pl-mini" }, el("span", null, quand(j.t)), el("span", null, j.resume), el("span", { class: "secondaire" }, j.appareil || "")))))
        : el("div", { class: "vide" }, "Rien pour l'instant."))));
}

/* ---------------------------------------------------------------- Opérations sans règle
   Décembre 2026 : plus d'IA dans PLOUTOS (cahier des charges NOIR TECH, choix de Louis). Les opérations qu'aucune
   règle ne reconnaît restent « à classer » ; chaque correction manuelle crée une règle. Les classements faits par
   l'IA avant ce changement restent tels quels et gardent leur provenance « IA » dans l'historique. */
const sansRegle = () => Object.values(E().operations).filter((o) => !o.categorie && !o.lien && o.source !== "manuel");

/* ---------------------------------------------------------------- Résumé pour l'accueil NEXUS */
function resume() {
  if (P.phase !== "pret" || !P.etat || !Object.keys(P.etat.operations).length) return null;
  const { du, au } = M.periode("mois", aujourdhui());
  const r = M.indicateurs(P.etat, M.opsPeriode(P.etat, Object.values(P.etat.operations), du, au));
  return { depenses: r.depenses.valeur, revenus: r.revenus.valeur, aValider: Object.values(P.etat.operations).filter((o) => o.aValider).length };
}

/** Échéances estimées pour CHRONOS (frise), seulement si le coffre est ouvert sur cet appareil. */
function echeances(horizon = 45) {
  if (P.phase !== "pret" || !P.etat) return null;
  return M.echeances(P.etat, aujourdhui(), horizon);
}
/** Calendrier financier (spec 7.19) pour la frise CHRONOS : flux programmés (confirmés), mensualités des crédits suivis
 *  dont le jour de prélèvement est saisi (calculées d'après le contrat), rappels des documents. Les récurrences estimées
 *  restent dans echeances(). Rien sans coffre ouvert. */
function calendrier(horizon = 45) {
  if (P.phase !== "pret" || !P.etat) return null;
  const auj = aujourdhui(), fin = new Date(Date.parse(auj + "T12:00:00Z") + horizon * 864e5).toISOString().slice(0, 10), cfg = P.etat.config, res = [];
  for (const p of cfg.programmes || []) if (p.date >= auj && p.date <= fin) res.push({ date: p.date, titre: p.libelle, sous: (p.montant > 0 ? "Rentrée " : "Dépense ") + euros(Math.abs(p.montant)) + " · date confirmée", nature: "confirme" });
  for (const c of cfg.credits || []) {
    if (!c.jour) continue;
    const s = suiviCredit(c);
    if (s.erreur) continue;
    for (const l of s.lignes) {
      const dernier = new Date(Date.UTC(+l.mois.slice(0, 4), +l.mois.slice(5, 7), 0)).getUTCDate();
      const date = l.mois + "-" + String(Math.min(c.jour, dernier)).padStart(2, "0");
      if (date >= auj && date <= fin) res.push({ date, titre: "Mensualité · " + c.nom, sous: euros(Math.round(l.mensualite * 100) + (c.assurance || 0)) + " · calculée d'après le contrat", nature: "calcule" });
    }
  }
  for (const d of cfg.documents || []) if (d.rappel && d.rappel.date >= plusJoursIso(auj, -7) && d.rappel.date <= fin) res.push({ date: d.rappel.date, titre: d.rappel.texte, sous: "Rappel · " + d.nom, nature: "rappel" });
  for (const x of cfg.fiscal || []) if (!x.fait && x.date >= plusJoursIso(auj, -7) && x.date <= fin)
    res.push({ date: x.date, titre: "Impôts · " + x.libelle, sous: (x.montant != null ? euros(x.montant) + " · " : "") + (x.source === "estimee" ? "date à vérifier" : "date limite saisie"), nature: x.source === "estimee" ? "estime" : "confirme" });
  for (const x of M.salaireAttendu(P.etat, auj, horizon))
    res.push({ date: x.du < auj ? auj : x.du, titre: "Salaire attendu", sous: "Entre le " + dateCourte(x.du) + " et le " + dateCourte(x.au) + " · dernier reçu " + euros(x.dernier.montant) + " le " + dateCourte(x.dernier.date) + " · estimé d'après tes relevés", nature: "estime" });
  return res.sort((a, b) => a.date.localeCompare(b.date));
}
const plusJoursIso = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** Chiffres vérifiés d'une période pour les bilans NEXUS (mêmes formules que M.indicateurs), si le coffre est ouvert. */
function bilan(du, au) {
  if (P.phase !== "pret" || !P.etat) return null;
  const ops = Object.values(P.etat.operations);
  if (!ops.length) return null;
  const premiere = ops.reduce((m, o) => (o.dateValeur < m ? o.dateValeur : m), "9999");
  const r = M.indicateurs(P.etat, M.opsPeriode(P.etat, ops, du, au));
  const epargne = new Set(P.etat.config.comptes.filter((c) => c.type === "epargne").map((c) => c.id));
  const epargneSuivie = ops.some((o) => epargne.has(o.compte)) || (P.etat.config.soldes || []).some((x) => epargne.has(x.compte));
  return { depenses: r.depenses.valeur, revenus: r.revenus.valeur, salaire: r.salaire.valeur, misDeCote: epargneSuivie ? r.misDeCote.valeur : null, resultat: r.resultat.valeur,
    nombre: r.depenses.ids.length + r.revenus.ids.length, aVerifier: r.aVerifier.nombre, depuis: premiere };
}
/** Ouvre les opérations de la période dans PLOUTOS. */
function voirPeriode(du, au) { aller("operations", { periode: "perso", du, au, compte: "", cible: "" }); }
/** Actions et ETF suivis (nom, type, déjà en veille), sans montant, pour les règles NEXUS. Null si le coffre est fermé. */
function positions() {
  if (P.phase !== "pret" || !P.etat) return null;
  return (P.etat.config.actifs || []).filter((a) => a.type === "actions" || a.type === "etf").map((a) => ({ id: a.id, nom: a.nom, type: a.type, veille: dansVeille(a) }));
}
/** Ouvre la proposition de veille d'un actif (rien n'est créé sans validation dans la fenêtre). */
function suivreActif(id) {
  const a = P.etat && (P.etat.config.actifs || []).find((x) => x.id === id);
  if (!a) return avis("Cet actif n'existe plus.", true);
  aller("comptes"); proposerVeille(a);
}
window.Ploutos = { patrimoineNet: (d) => (P.phase === "pret" && P.etat ? patrimoineNet(P.etat, d || aujourdhui()) : null), vue, ouvrir, resume, echeances, calendrier, bilan, voirPeriode, positions, suivreActif, _etat: () => P };
})();
