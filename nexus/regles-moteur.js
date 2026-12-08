/* NEXUS : moteur de règles et d'automatisations (spec 11.8). Déterministe, sans IA.
   Une règle = un déclencheur (un type de fait lu dans les modules), des conditions (filtres sur les champs du fait),
   une action, un délai, un interrupteur. Les faits sont construits par la console à chaque rendu ; le moteur
   ne lit et n'écrit rien d'autre.

   Garde-fous :
   - Pas de boucle : une action ne produit jamais de fait. « Signal » et « suggestion » ne font qu'afficher ;
     une suggestion n'est appliquée que par un clic de l'utilisateur, noté « appliqué par toi » dans l'historique.
   - Pas de doublon : un même fait (déclencheur + clé) ne sort qu'une fois, même si plusieurs règles le visent ;
     un fait écarté ne revient pas tant que sa clé ne change pas.
   - Tout passe dans l'historique : déclenché, écarté, reporté, appliqué.
   Testé par tests/regles-moteur.test.js. */
(function (racine) {
"use strict";
const R = {};

/** Déclencheurs : un type de fait, ses champs filtrables, et les actions permises. */
R.DECLENCHEURS = {
  "tache-echeance": { nom: "Tâche avec échéance", module: "HERMÈS", champs: { titre: ["Titre", "texte"], jours: ["Jours avant l'échéance (négatif = en retard)", "nombre"], importante: ["Importante", "oui-non"], espace: ["Espace", "texte"] }, actions: ["signal"] },
  "finance-echeance": { nom: "Échéance financière", module: "PLOUTOS", champs: { titre: ["Libellé", "texte"], jours: ["Jours avant la date", "nombre"], nature: ["Nature (confirmée, calculée, estimée, rappel)", "texte"] }, actions: ["signal"] },
  "seance-importee": { nom: "Séance importée de Hevy", module: "ARÈS", champs: { titre: ["Titre", "texte"], age: ["Jours depuis la séance", "nombre"], minutes: ["Durée (min)", "nombre"] }, actions: ["signal"] },
  "donnee-obsolete": { nom: "Fraîcheur d'une intégration", module: "NEXUS", champs: { nom: ["Intégration", "texte"], heures: ["Heures depuis la dernière synchro", "nombre"], etat: ["État (ok, alerte, panne, inconnu)", "texte"] }, actions: ["signal"] },
  "mail-sans-reponse": { nom: "Mail envoyé sans réponse", module: "HERMÈS", champs: { a: ["Destinataire", "texte"], objet: ["Objet", "texte"], jours: ["Jours depuis l'envoi", "nombre"] }, actions: ["signal"] },
  "evenement-agenda": { nom: "Événement de l'agenda", module: "CHRONOS", champs: { titre: ["Titre", "texte"], jours: ["Jours avant l'événement", "nombre"], participants: ["Nombre d'invités", "nombre"] }, actions: ["signal"] },
  "publication-eco": { nom: "Publication économique", module: "PHÉMÈ", champs: { titre: ["Intitulé", "texte"], jours: ["Jours avant la publication", "nombre"], principal: ["Principale", "oui-non"] }, actions: ["signal"] },
  "position-ploutos": { nom: "Position PLOUTOS hors veille", module: "PLOUTOS", champs: { nom: ["Nom", "texte"], type: ["Type (action, etf…)", "texte"] }, actions: ["suggestion", "signal"] },
};
R.ACTIONS = { signal: "Signal dans Attention", suggestion: "Suggestion dans Attention (appliquée seulement si tu cliques)" };
R.OPERATEURS = {
  "contient": ["contient", (a, b) => norm(a).includes(norm(b))],
  "sans": ["ne contient pas", (a, b) => !norm(a).includes(norm(b))],
  "=": ["est", (a, b) => typeof a === "number" ? a === Number(b) : norm(a) === norm(b)],
  "!=": ["n'est pas", (a, b) => typeof a === "number" ? a !== Number(b) : norm(a) !== norm(b)],
  "<=": ["≤", (a, b) => typeof a === "number" && a <= Number(b)],
  ">=": ["≥", (a, b) => typeof a === "number" && a >= Number(b)],
};
R.OPERATEURS_PAR_TYPE = { texte: ["contient", "sans", "=", "!="], nombre: ["<=", ">=", "=", "!="], "oui-non": ["="] };
const norm = (x) => String(x == null ? "" : x === true ? "oui" : x === false ? "non" : x).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Règles d'exemple de la spec. Seule la première est active au départ. */
R.DEFAUT = [
  { id: "r-taches", nom: "Tâche qui arrive à échéance", declencheur: "tache-echeance", conditions: [{ champ: "jours", op: "<=", valeur: "1" }], action: "signal", delaiHeures: 0, actif: true },
  { id: "r-finance", nom: "Échéance financière proche", declencheur: "finance-echeance", conditions: [{ champ: "jours", op: "<=", valeur: "3" }, { champ: "jours", op: ">=", valeur: "0" }], action: "signal", delaiHeures: 0, actif: false },
  { id: "r-seance", nom: "Séance importée aujourd'hui", declencheur: "seance-importee", conditions: [{ champ: "age", op: "<=", valeur: "0" }], action: "signal", delaiHeures: 0, actif: false },
  { id: "r-obsolete", nom: "Intégration en retard", declencheur: "donnee-obsolete", conditions: [{ champ: "heures", op: ">=", valeur: "24" }, { champ: "etat", op: "!=", valeur: "inconnu" }], action: "signal", delaiHeures: 0, actif: false },
  { id: "r-veille", nom: "Nouvelle position à suivre dans PHÉMÈ", declencheur: "position-ploutos", conditions: [], action: "suggestion", delaiHeures: 0, actif: false },
];

/** Règle valide : déclencheur connu, action permise, conditions sur des champs existants. Renvoie la liste des problèmes. */
R.verifier = function (r) {
  const p = [], dec = R.DECLENCHEURS[r && r.declencheur];
  if (!r || !String(r.nom || "").trim()) p.push("nom manquant");
  if (!dec) { p.push("déclencheur inconnu"); return p; }
  if (!dec.actions.includes(r.action)) p.push("action non permise pour ce déclencheur");
  for (const c of r.conditions || []) {
    const ch = dec.champs[c.champ];
    if (!ch) { p.push("champ inconnu : " + c.champ); continue; }
    if (!R.OPERATEURS_PAR_TYPE[ch[1]].includes(c.op)) p.push("opérateur non permis sur « " + ch[0] + " »");
    if (ch[1] === "nombre" && !Number.isFinite(Number(c.valeur)) ) p.push("« " + ch[0] + " » attend un nombre");
    if (String(c.valeur == null ? "" : c.valeur).trim() === "") p.push("valeur vide pour « " + ch[0] + " »");
  }
  if (r.delaiHeures != null && !(Number(r.delaiHeures) >= 0)) p.push("délai négatif");
  return p;
};
/** Un fait respecte toutes les conditions (aucune condition = toujours). */
R.correspond = function (r, fait) {
  return (r.conditions || []).every((c) => { const op = R.OPERATEURS[c.op]; return op ? op[1](fait.champs[c.champ], c.valeur) : false; });
};
/** Description lisible : « Quand … et … → … ». */
R.decrire = function (r) {
  const dec = R.DECLENCHEURS[r.declencheur];
  if (!dec) return "Déclencheur inconnu";
  const conds = (r.conditions || []).map((c) => (dec.champs[c.champ] || [c.champ])[0].toLowerCase() + " " + (R.OPERATEURS[c.op] || [c.op])[0] + " " + c.valeur);
  return "Quand : " + dec.nom.replace(/^./, (c) => c.toLowerCase()) + (conds.length ? ", si " + conds.join(" et ") : "") + (r.delaiHeures > 0 ? ", depuis au moins " + r.delaiHeures + " h" : "") + " → " + R.ACTIONS[r.action].split(" (")[0].replace(/^./, (c) => c.toLowerCase()) + ".";
};

/**
 * Évalue les règles actives sur les faits.
 * faits : { [declencheur]: [{ cle, texte, origine, champs }] } ; etat : { [regle|cle]: { premier, etat, jusqua } } (gardé par la console).
 * Renvoie { sorties: [{ regle, declencheur, cle, texte, origine, type }], etat (mis à jour, sans muter l'entrée), journal: [entrées nouvelles] }.
 */
R.evaluer = function (regles, faits, etat, maintenant) {
  const t = new Date(maintenant).getTime(), iso = new Date(t).toISOString();
  const nouvelEtat = { ...(etat || {}) }, journal = [], sorties = [], dejaSortis = new Set(), vusMaintenant = new Set();
  for (const r of regles || []) {
    if (!r.actif || R.verifier(r).length) continue;
    for (const f of (faits && faits[r.declencheur]) || []) {
      if (!R.correspond(r, f)) continue;
      const k = r.id + "|" + f.cle;
      vusMaintenant.add(k);
      const e = nouvelEtat[k] = { ...(nouvelEtat[k] || { premier: iso, etat: "attente" }) };
      if (e.etat === "ecarte" || e.etat === "applique") continue;
      if (e.etat === "reporte" && e.jusqua && Date.parse(e.jusqua) > t) continue;
      if ((r.delaiHeures || 0) > 0 && t - Date.parse(e.premier) < r.delaiHeures * 36e5) continue;
      const unique = r.declencheur + "|" + f.cle;
      if (dejaSortis.has(unique)) continue;  // deux règles sur le même fait : une seule sortie
      dejaSortis.add(unique);
      if (e.etat !== "montre") journal.push({ t: iso, regle: r.id, nom: r.nom, cle: f.cle, texte: f.texte, quoi: r.action === "suggestion" ? "proposé" : "signalé" });
      e.etat = "montre";
      sorties.push({ regle: r.id, nom: r.nom, declencheur: r.declencheur, cle: f.cle, texte: f.texte, origine: f.origine, type: r.action, champs: f.champs });
    }
  }
  // Un fait qui ne correspond plus (tâche close, date passée…) est oublié, sauf s'il a été écarté ou appliqué.
  for (const k of Object.keys(nouvelEtat)) if (!vusMaintenant.has(k) && !["ecarte", "applique"].includes(nouvelEtat[k].etat)) delete nouvelEtat[k];
  return { sorties, etat: nouvelEtat, journal };
};
/** Marque une sortie : « ecarte », « reporte » (jusqu'à une date) ou « applique » (par l'utilisateur). */
R.marquer = function (etat, regle, cle, quoi, maintenant, jusqua) {
  const k = regle + "|" + cle, e = { ...((etat || {})[k] || { premier: new Date(maintenant).toISOString() }) };
  e.etat = quoi; if (quoi === "reporte") e.jusqua = jusqua; else delete e.jusqua;
  return { ...(etat || {}), [k]: e };
};
/** Garde l'état compact : on oublie les écartés et appliqués de plus de 90 jours. */
R.nettoyer = function (etat, maintenant) {
  const limite = new Date(maintenant).getTime() - 90 * 864e5, res = {};
  for (const [k, e] of Object.entries(etat || {})) if (!(["ecarte", "applique"].includes(e.etat) && Date.parse(e.premier) < limite)) res[k] = e;
  return res;
};

if (typeof module !== "undefined" && module.exports) module.exports = R;
else racine.NexusRegles = R;
})(typeof window !== "undefined" ? window : globalThis);
