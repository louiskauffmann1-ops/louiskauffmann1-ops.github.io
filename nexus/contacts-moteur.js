/* HERMÈS : moteur des contacts (spec 5.13), sans IA et sans réseau.
   Un contact = une adresse mail vue dans les données (mails reçus, fils envoyés, invités d'agenda) ou une fiche
   enregistrée sur l'appareil (nexus-contacts). Rien n'est fusionné ni classé perso / pro automatiquement :
   les doublons sont seulement proposés, et la fusion garde de quoi être annulée. */
(function (racine) {
"use strict";
const sansAccent = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const adr = (a) => (a || "").trim().toLowerCase();
const estAdresse = (t) => /@/.test(t || "");
// Messageries grand public : le domaine ne dit rien de l'entreprise.
const DOMAINES_PUBLICS = new Set(["gmail.com", "googlemail.com", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr", "yahoo.com", "yahoo.fr",
  "icloud.com", "me.com", "mac.com", "orange.fr", "wanadoo.fr", "free.fr", "sfr.fr", "laposte.net", "proton.me", "protonmail.com", "gmx.fr", "gmx.com", "aol.com", "bbox.fr", "neuf.fr"]);
const domaine = (a) => (a.split("@")[1] || "").toLowerCase();
/** Indice d'entreprise tiré du domaine de l'adresse (jamais pour une messagerie grand public). */
function indiceDomaine(adresses) {
  for (const a of adresses) { const d = domaine(a); if (d && !DOMAINES_PUBLICS.has(d) && !/noreply|no-reply|notification/.test(a)) return d; }
  return null;
}
function nomAffiche(nom, a) {
  if (nom && !estAdresse(nom)) return nom.replace(/^["']|["']$/g, "").trim();
  return (a || nom || "").split("@")[0];
}
const vide = () => ({ fiches: [], pasDoublons: [], ignorees: [] });
function normaliser(store) {
  const s = Object.assign(vide(), store || {});
  s.fiches = (s.fiches || []).map((f) => ({ ...f, adresses: [...new Set((f.adresses || []).map(adr).filter(Boolean))] }));
  return s;
}
/** Construit l'annuaire. sources : { mails, envoyes, evenements, projets, engagements, decisions, maintenant }. */
function annuaire(sources, store) {
  const s = normaliser(store), src = sources || {}, maintenant = src.maintenant || new Date().toISOString();
  const parAdresse = new Map(), contacts = [];
  for (const f of s.fiches) {
    const c = { id: f.id, fiche: true, nom: f.nom || nomAffiche(null, f.adresses[0]), adresses: f.adresses, entreprise: f.entreprise || "", fonction: f.fonction || "",
      espace: f.espace || "", notes: f.notes || "", fusion: f.fusion || null, vus: [] };
    contacts.push(c); for (const a of c.adresses) parAdresse.set(a, c);
  }
  const ignorees = new Set((s.ignorees || []).map(adr));
  const vu = (a, nom, quand) => {
    a = adr(a); if (!a || !estAdresse(a) || ignorees.has(a)) return null;
    let c = parAdresse.get(a);
    if (!c) { c = { id: "d:" + a, fiche: false, nom: nomAffiche(nom, a), adresses: [a], entreprise: "", fonction: "", espace: "", notes: "", fusion: null, vus: [] }; contacts.push(c); parAdresse.set(a, c); }
    if (!c.fiche && nom && !estAdresse(nom) && (!c.vuLe || (quand || "") > c.vuLe)) { c.nom = nomAffiche(nom, a); c.vuLe = quand || c.vuLe; }
    return c;
  };
  const echange = (c, x) => { if (c) c.vus.push(x); };
  for (const m of src.mails || []) echange(vu(m.adresse, m.de, m.date), { genre: "reçu", quand: m.date, titre: m.objet, lien: m.lien || null, source: "Gmail, boîte de réception (3 jours)" });
  for (const f of src.envoyes || []) echange(vu(f.a_adresse, f.a, f.envoye), { genre: "envoyé", quand: f.envoye, titre: f.objet, lien: f.lien || null, source: "Gmail, messages envoyés (30 jours)" });
  const rdvVus = new Set();
  for (const e of src.evenements || []) for (const p of e.participants || []) {
    const c = vu(p.adresse, p.nom, e.debut), k = (c && c.id) + "|" + (e.debut || e.date) + "|" + e.titre;
    if (!c || rdvVus.has(k)) continue; rdvVus.add(k);
    echange(c, { genre: "rendez-vous", quand: e.debut || e.date, titre: e.titre, lien: null, source: "Google Agenda (invités)", aVenir: (e.debut || e.date) > maintenant });
  }
  for (const c of contacts) {
    const noms = [sansAccent(c.nom)].filter((n) => n.length >= 4), cite = (t) => { const x = sansAccent(t); return noms.some((n) => x.includes(n)) || c.adresses.some((a) => x.includes(a)); };
    c.echanges = c.vus.filter((x) => x.genre !== "rendez-vous").sort((a, b) => (b.quand || "").localeCompare(a.quand || ""));
    c.rendezVous = c.vus.filter((x) => x.genre === "rendez-vous").sort((a, b) => (b.quand || "").localeCompare(a.quand || ""));
    c.projets = (src.projets || []).filter((p) => p.contacts && cite(p.contacts));
    c.engagements = (src.engagements || []).filter((x) => (x.adresse && c.adresses.includes(adr(x.adresse))) || (x.personne && noms.includes(sansAccent(x.personne))));
    c.decisions = (src.decisions || []).filter((x) => x.participants && cite(x.participants));
    const passes = c.vus.filter((x) => x.quand && x.quand <= maintenant).sort((a, b) => b.quand.localeCompare(a.quand));
    c.derniere = passes[0] || null;
    c.indice = c.entreprise ? null : indiceDomaine(c.adresses);
    delete c.vus; delete c.vuLe;
  }
  return contacts.sort((a, b) => ((b.derniere && b.derniere.quand) || "").localeCompare((a.derniere && a.derniere.quand) || "") || a.nom.localeCompare(b.nom, "fr"));
}
const clePaire = (a, b) => [a, b].sort().join("|");
/** Doublons possibles (jamais fusionnés d'office) : même nom, ou même identifiant avant @ sur deux domaines. */
function doublons(contacts, store) {
  const s = normaliser(store), refus = new Set(s.pasDoublons || []), out = [];
  for (let i = 0; i < contacts.length; i++) for (let j = i + 1; j < contacts.length; j++) {
    const a = contacts[i], b = contacts[j]; if (refus.has(clePaire(a.id, b.id))) continue;
    const na = sansAccent(a.nom), nb = sansAccent(b.nom);
    let raison = null;
    if (na.length >= 5 && na === nb && /\s/.test(na)) raison = "même nom";
    else if (a.adresses.some((x) => b.adresses.some((y) => x !== y && x.split("@")[0] === y.split("@")[0] && x.split("@")[0].length >= 6 && /[._-]/.test(x.split("@")[0])))) raison = "même identifiant avant @";
    if (!raison) continue;
    out.push({ a, b, raison, bloque: a.espace && b.espace && a.espace !== b.espace ? "Espaces différents (" + a.espace + " et " + b.espace + ") : pas de fusion, change d'abord l'espace d'une fiche." : null });
  }
  return out;
}
const instantane = (c) => c.fiche ? { id: c.id, nom: c.nom, adresses: c.adresses, entreprise: c.entreprise, fonction: c.fonction, espace: c.espace, notes: c.notes, fusion: c.fusion || null }
  : { detecte: true, nom: c.nom, adresses: c.adresses };
/** Fusionne b dans a (a garde son nom). Refuse deux espaces différents. Retourne le nouveau store. */
function fusionner(store, a, b, maintenant = new Date().toISOString()) {
  if (a.espace && b.espace && a.espace !== b.espace) throw new Error("Espaces différents : pas de fusion.");
  const s = normaliser(store), id = a.fiche ? a.id : "c" + Date.parse(maintenant).toString(36) + Math.random().toString(36).slice(2, 6);
  const f = { id, nom: a.nom, adresses: [...new Set([...a.adresses, ...b.adresses])], entreprise: a.entreprise || b.entreprise || "", fonction: a.fonction || b.fonction || "",
    espace: a.espace || b.espace || "", notes: [a.notes, b.notes].filter(Boolean).join("\n\n"), cree: (s.fiches.find((x) => x.id === a.id) || {}).cree || maintenant,
    fusion: { t: maintenant, avant: [instantane(a), instantane(b)] } };
  s.fiches = [...s.fiches.filter((x) => x.id !== a.id && x.id !== b.id), f];
  return s;
}
/** Annule la dernière fusion d'une fiche : les fiches d'avant reviennent, les contacts détectés redeviennent détectés. */
function separer(store, id) {
  const s = normaliser(store), f = s.fiches.find((x) => x.id === id);
  if (!f || !f.fusion) return s;
  s.fiches = [...s.fiches.filter((x) => x.id !== id), ...f.fusion.avant.filter((x) => !x.detecte)];
  return s;
}
/** Enregistre (ou met à jour) une fiche à partir d'un contact, avec les champs modifiés. */
function enregistrer(store, c, champs, maintenant = new Date().toISOString()) {
  const s = normaliser(store), id = c.fiche ? c.id : "c" + Date.parse(maintenant).toString(36) + Math.random().toString(36).slice(2, 6);
  const avant = s.fiches.find((x) => x.id === id) || { id, adresses: c.adresses, cree: maintenant, nom: c.nom };
  const f = { ...avant, ...champs, maj: maintenant };
  if (champs.adresses) f.adresses = [...new Set(champs.adresses.map(adr).filter(estAdresse))];
  if (!["perso", "pro", ""].includes(f.espace || "")) f.espace = "";
  s.fiches = [...s.fiches.filter((x) => x.id !== id), f];
  return { store: s, id };
}
const api = { annuaire, doublons, fusionner, separer, enregistrer, indiceDomaine, clePaire, normaliser, sansAccent };
if (typeof module !== "undefined" && module.exports) module.exports = api; else racine.NexusContacts = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
