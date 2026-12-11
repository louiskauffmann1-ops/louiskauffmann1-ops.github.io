"use strict";
const $ = (id) => document.getElementById(id);
const FUSEAU = "Europe/Paris";
const DEMO = window.NEXUS_DEMO || null;
const CALME = matchMedia("(prefers-reduced-motion: reduce)").matches;
let cle = null, donnees = null, briefingTape = false;

/* ---------- Clé gardée sur l'appareil (non exportable, dans IndexedDB) ---------- */
function base() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open("nexus", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("cles");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function lireCle(sel) {
  try {
    const db = await base();
    return await new Promise((ok) => {
      const r = db.transaction("cles").objectStore("cles").get(sel);
      r.onsuccess = () => ok(r.result || null);
      r.onerror = () => ok(null);
    });
  } catch { return null; }
}
async function garderCle(sel, k) {
  try {
    const db = await base();
    const t = db.transaction("cles", "readwrite");
    t.objectStore("cles").clear();
    t.objectStore("cles").put(k, sel);
  } catch { /* pas de stockage : il faudra retaper le mot de passe */ }
}
async function oublierCle() {
  try { const db = await base(); db.transaction("cles", "readwrite").objectStore("cles").clear(); } catch {}
}

/* ---------- Déchiffrement (AES-256-GCM, clé PBKDF2-SHA256) ---------- */
const octets = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
async function deriver(motDePasse, paquet) {
  const brut = await crypto.subtle.importKey("raw", new TextEncoder().encode(motDePasse), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: octets(paquet.sel), iterations: paquet.iterations },
    brut, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}
async function dechiffrer(paquet, k) {
  const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: octets(paquet.iv) }, k, octets(paquet.donnees));
  return JSON.parse(new TextDecoder().decode(clair));
}
async function telecharger() {
  const r = await fetch("donnees.json?" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("Données introuvables (" + r.status + ").");
  return r.json();
}

/* ---------- Outils ---------- */
const fmtHeure = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" });
const fmtJour = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, weekday: "short", day: "numeric", month: "short" });
const fmtJourLong = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long" });
const fmtMois = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, month: "long" });
const jourParis = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU }).format(d);
function heureParis(d) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const v = (t) => Number(p.find((x) => x.type === t).value);
  return v("hour") + v("minute") / 60;
}
function joursEntre(isoJour) {
  const a = new Date(jourParis(new Date()) + "T00:00:00Z"), b = new Date(isoJour + "T00:00:00Z");
  return Math.round((b - a) / 864e5);
}
function quand(iso) {
  if (!iso) return "";
  const d = new Date(iso), maintenant = new Date();
  if (jourParis(d) === jourParis(maintenant)) return fmtHeure.format(d);
  if (jourParis(d) === jourParis(new Date(maintenant - 864e5))) return "hier " + fmtHeure.format(d);
  return fmtJour.format(d);
}
function ilYa(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 6e4);
  if (min < 60) return "il y a " + Math.max(min, 1) + " min";
  if (min < 24 * 60) return "il y a " + Math.round(min / 60) + " h";
  return fmtJour.format(new Date(iso));
}
function el(tag, attrs, ...enfants) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const NS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...enfants) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) { if (typeof v === "function") e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const c of enfants.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
function point(cx, cy, r, deg) { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
function arc(cx, cy, r, d0, d1) {
  const [x0, y0] = point(cx, cy, r, d0), [x1, y1] = point(cx, cy, r, d1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
const couleur = (nom) => getComputedStyle(document.documentElement).getPropertyValue("--" + nom).trim();
const lien = (href, attrs, ...enfants) => el("a", { href, target: "_blank", rel: "noopener", ...attrs }, ...enfants);
function panneau(titre, meta, classe, ...corps) {
  return el("section", { class: "panneau " + (classe || "") }, el("div", { class: "p-titre" }, el("h2", null, titre), meta), ...corps);
}
function liste(elements, vide, construire) {
  if (!elements || !elements.length) return el("div", { class: "vide" }, vide);
  return el("ul", { class: "liste" }, elements.map((x) => el("li", null, construire(x))));
}

/* Jauge circulaire : 60 graduations, arc de progression, valeur au centre. */
function jauge({ valeur, max, texte, unite, lib, teinte }) {
  const ratio = Math.max(0, Math.min(1, max ? valeur / max : 0));
  const c = teinte || "var(--m)";
  const g = s("svg", { viewBox: "0 0 120 120", role: "img", "aria-label": `${lib} : ${texte ?? valeur} ${unite || ""}` });
  for (let i = 0; i < 60; i++) {
    const [x0, y0] = point(60, 60, 56, i * 6), [x1, y1] = point(60, 60, i % 5 ? 52 : 49, i * 6);
    g.append(s("line", { x1: x0, y1: y0, x2: x1, y2: y1, stroke: i / 60 < ratio ? c : "rgba(127,152,171,.28)", "stroke-width": i % 5 ? 1 : 1.6 }));
  }
  g.append(s("circle", { cx: 60, cy: 60, r: 43, fill: "none", stroke: "rgba(127,152,171,.14)", "stroke-width": 4 }));
  if (ratio > 0) g.append(s("path", { d: arc(60, 60, 43, 0, Math.max(ratio * 359.9, 2)), fill: "none", stroke: c, "stroke-width": 4, style: "filter:drop-shadow(0 0 4px " + c + ")" }));
  g.append(s("text", { x: 60, y: 63, "text-anchor": "middle", "font-size": 22, "font-weight": 700 }, String(texte ?? valeur)));
  if (unite) g.append(s("text", { x: 60, y: 80, "text-anchor": "middle", "font-size": 7, "letter-spacing": 1.2, style: "fill:var(--doux)" }, unite));
  return el("div", { class: "jauge" }, g, el("div", { class: "lib" }, lib));
}

/* ---------- Réacteur (canvas), dans la couleur du module en cours ---------- */
const reacteurs = new Set();
function reacteur(canvas, options = {}) {
  reacteurs.add({ canvas, ctx: canvas.getContext("2d"), options });
  if (CALME) requestAnimationFrame(boucle);  // sans animation, on dessine une fois chaque nouveau réacteur
}
function dessinerReacteur({ canvas, ctx, options }, t) {
  if (!canvas.isConnected) return false;
  const r = canvas.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  if (!r.width) return true;
  if (canvas.width !== Math.round(r.width * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.width * dpr); }
  const w = canvas.width, c = w / 2;
  const teinte = (typeof options.teinte === "function" ? options.teinte() : options.teinte) || couleur("nexus");
  const rot = (v) => (CALME ? 0 : t * v);
  ctx.clearRect(0, 0, w, w);
  ctx.strokeStyle = teinte; ctx.lineCap = "butt";
  ctx.globalAlpha = .45; ctx.lineWidth = Math.max(1, w * .003);
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2 + rot(.00004), long = i % 10 === 0 ? .045 : .02;
    ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * w * .49, c + Math.sin(a) * w * .49);
    ctx.lineTo(c + Math.cos(a) * w * (.49 - long), c + Math.sin(a) * w * (.49 - long)); ctx.stroke();
  }
  const anneaux = [
    [0.42, 0.00022, 0.014, 3, 0.75, 0.7], [0.38, -0.0004, 0.006, 40, 0.4, 0.5],
    [0.34, 0.0006, 0.026, 6, 0.95, 0.55], [0.285, -0.00025, 0.004, 90, 0.5, 0.45], [0.25, 0.0009, 0.01, 2, 0.8, 0.35],
  ];
  for (const [rayon, vitesse, ep, segments, alpha, remplissage] of anneaux) {
    ctx.globalAlpha = alpha; ctx.lineWidth = w * ep;
    const pas = (Math.PI * 2) / segments, angle = rot(vitesse);
    for (let i = 0; i < segments; i++) {
      ctx.beginPath(); ctx.arc(c, c, w * rayon, angle + i * pas, angle + i * pas + pas * remplissage); ctx.stroke();
    }
  }
  if (options.progression) {
    ctx.globalAlpha = 1; ctx.lineWidth = w * .008; ctx.shadowBlur = w * .03; ctx.shadowColor = teinte;
    ctx.beginPath(); ctx.arc(c, c, w * .455, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * options.progression()); ctx.stroke();
    ctx.shadowBlur = 0;
  }
  const activite = options.activite ? options.activite() : 0;  // Jarvis qui écoute ou parle : le cœur bat plus fort
  const pouls = CALME ? 1 : activite ? 1 - .35 * activite + .35 * activite * Math.sin(t / (activite > .8 ? 150 : 260)) : 0.85 + 0.15 * Math.sin(t / 700);
  const g = ctx.createRadialGradient(c, c, 0, c, c, w * .24);
  g.addColorStop(0, "rgba(255,255,255,.22)"); g.addColorStop(.25, teinte + "55"); g.addColorStop(1, "transparent");
  ctx.globalAlpha = pouls; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, w * .24, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  return true;
}
function boucle(t) {
  for (const e of reacteurs) if (!dessinerReacteur(e, t)) reacteurs.delete(e);
  if (!CALME) requestAnimationFrame(boucle);
}

/* Ondes en fond pour les modules sans données */
function brouillage(canvas) {
  const ctx = canvas.getContext("2d");
  const r = canvas.getBoundingClientRect(), w = canvas.width = r.width, h = canvas.height = r.height;
  ctx.strokeStyle = couleur(courant); ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    ctx.globalAlpha = .25 + i * .1; ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = h * (.25 + i * .1) + Math.sin(x / (30 + i * 9) + i) * 14 + Math.sin(x / 11 + i * 3) * 4;
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}

/* ---------- Modules ---------- */
// Ajouter un module = une entrée ici, une couleur dans :root et une fonction de rendu.
const ICONES = {
  nexus: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  hermes: '<path d="M3 6h18v12H3z"/><path d="m3 7 9 6 9-6"/>',
  chronos: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ploutos: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  pheme: '<path d="M4 5h13v14H4z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 13h7M7 16h4"/>',
  ares: '<path d="M6 8v8M18 8v8M3 10.5v3M21 10.5v3M6 12h12"/>',
};
const MODULES = [
  { id: "nexus", nom: "NEXUS", epithete: "chef d'orchestre", rendu: vueNexus },
  { id: "hermes", nom: "HERMÈS", epithete: "messager · mails et tâches", rendu: vueHermes },
  { id: "chronos", nom: "CHRONOS", epithete: "maître du temps · agenda", rendu: vueChronos },
  { id: "ploutos", nom: "PLOUTOS", epithete: "gardien des richesses · budget", rendu: vuePloutos },
  { id: "pheme", nom: "PHÉMÈ", epithete: "voix du monde · actualité", rendu: vuePheme },
  { id: "ares", nom: "ARÈS", epithete: "force · entraînement", rendu: vueAres },
];
let courant = "nexus";

/* Sous-titre de chaque module dans la barre latérale (ordinateur) : l'essentiel en quelques mots. */
function resumeModule(id, d) {
  const pluriel = (n, mot) => n + " " + mot + (n > 1 ? "s" : "");
  if (id === "nexus") return "Vue d'ensemble";
  if (id === "hermes") return pluriel(d.hermes.taches.length, "tâche") + " · " + d.hermes.non_lus + " non lus";
  if (id === "chronos") return d.chronos.aujourdhui.length ? pluriel(d.chronos.aujourdhui.length, "événement") + " aujourd'hui" : "Journée libre";
  if (id === "ploutos") { const j = joursEntre(d.ploutos.point_budget_date); return j ? "Point budget J-" + j : "Point budget aujourd'hui"; }
  if (id === "pheme") return pluriel(articles(d).length, "article");
  if (id === "ares") return d.ares && !d.ares.erreur ? d.ares.semaine.seances + "/" + d.ares.objectif + " séances cette semaine" : "Non connecté";
  return "";
}
function construireRail() {
  const rail = $("rail-modules");
  rail.replaceChildren();
  MODULES.forEach((m, i) => {
    const anneau = el("span", { class: "anneau" });
    anneau.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[m.id]}</svg>`;
    const badge = m.id === "hermes" ? donnees.hermes.taches.filter((t) => t.retard).length : 0;
    if (badge) anneau.append(el("span", { class: "badge", title: badge + " tâche(s) en retard" }, String(badge)));
    rail.append(el("button", {
      class: "onglet" + (m.id === "ares" && !(donnees.ares && !donnees.ares.erreur) ? " bientot" : ""), type: "button", style: `--c:var(--${m.id})`,
      "aria-current": m.id === courant ? "page" : null, title: m.nom + " (touche " + (i + 1) + ")",
      onclick: () => aller(m.id),
    }, anneau, el("span", { class: "libelle" }, el("span", { class: "nom" }, m.nom), el("span", { class: "sous" }, resumeModule(m.id, donnees))),
      el("kbd", { "aria-hidden": "true" }, String(i + 1))));
  });
}
function aller(id, depuisAdresse) {
  if (!MODULES.some((m) => m.id === id)) id = "nexus";
  if (id !== courant) { selection.index = -1; studioOuvert = false; }
  courant = id;
  document.documentElement.style.setProperty("--m", `var(--${id})`);
  if (!depuisAdresse) { try { history.replaceState(null, "", "#" + id); } catch {} }
  rendre();
  scrollTo({ top: 0 });
}
/* Espaces personnel et professionnel (§3.3). L'espace d'un élément vient de son origine et ne change jamais tout seul :
   - Gmail et Google Agenda (compte « principal », le seul connecté) : personnel ;
   - tâches ajoutées à la main, projets, engagements, contacts : espace choisi à la main (non classé par défaut).
   La vue Perso ou Pro n'affiche que ce qui appartient à cet espace ; « Tout » consolide sans rien déplacer ni recopier. */
const ESPACE_GOOGLE = "perso";
const NOMS_ESPACE = { tout: "Tout", perso: "Perso", pro: "Pro" };
const espaceActif = () => { const v = lirePref("nexus-espace", "tout"); return NOMS_ESPACE[v] ? v : "tout"; };
const espacesTaches = () => lireJson("nexus-espaces-taches", {});
const espaceTache = (t) => t.manuelle ? espacesTaches()[t.id] || "" : ESPACE_GOOGLE;
const dansEspace = (esp) => { const a = espaceActif(); return a === "tout" || esp === a; };
let masquesEspace = 0;
/** Copie des données limitée à l'espace actif ; rien n'est modifié dans les données d'origine. */
function donneesEspace(d) {
  masquesEspace = 0;
  const a = espaceActif(); if (a === "tout") return d;
  const google = a === ESPACE_GOOGLE, h = d.hermes, c = d.chronos;
  const taches = h.taches.filter((t) => { const e = espaceTache(t); if (!e) masquesEspace++; return e === a; });
  const vide = (x) => x && !x.erreur ? { ...x, evenements: google ? x.evenements : [] } : x;
  return { ...d, briefing: google ? d.briefing : null,
    // Le bilan des tâches mêle toutes les origines : il n'est montré que dans « Tout ».
    hermes: { ...h, taches, bilan: null, mails: google ? h.mails : [], non_lus: google ? h.non_lus : 0, envoyes: google ? h.envoyes : { fils: [] } },
    chronos: { ...c, aujourdhui: google ? c.aujourdhui : [], bientot: google ? c.bientot : [], conflits: google ? c.conflits : [], heures_occupees: google ? c.heures_occupees : 0, semaine: vide(c.semaine) } };
}
function bandeauEspace(id) {
  const a = espaceActif(); if (a === "tout" || !["nexus", "hermes", "chronos"].includes(id)) return null;
  return el("div", { class: "esp-bandeau", role: "status" }, el("b", null, "Espace " + NOMS_ESPACE[a]),
    a === ESPACE_GOOGLE ? " : Gmail et Google Agenda (compte personnel), et ce que tu as classé Perso." : " : seulement ce que tu as classé Pro. Gmail et Google Agenda (compte personnel) sont masqués.",
    masquesEspace ? " " + masquesEspace + " tâche" + (masquesEspace > 1 ? "s" : "") + " non classée" + (masquesEspace > 1 ? "s" : "") + " masquée" + (masquesEspace > 1 ? "s" : "") + "." : "",
    " ", el("button", { type: "button", class: "nt-lien", onclick: () => changerEspace("tout") }, "Tout afficher"));
}
function changerEspace(v) { garderPref("nexus-espace", v); const s2 = $("choix-espace"); if (s2) s2.value = v; rendre(); avis("Espace : " + NOMS_ESPACE[v] + "."); }
const BADGE_ESPACE = { "": "non classé", perso: "perso", pro: "pro" };
function badgeEspace(actuel, changer, libelle) {
  const suivant = { "": "perso", perso: "pro", pro: "" }[actuel || ""];
  return el("button", { type: "button", class: "esp-badge " + (actuel || "nonclasse"), title: "Espace : " + BADGE_ESPACE[actuel || ""] + " (cliquer pour changer)",
    "aria-label": "Espace de " + libelle + " : " + BADGE_ESPACE[actuel || ""] + ". Passer à " + BADGE_ESPACE[suivant], onclick: (e) => { e.preventDefault(); e.stopPropagation(); changer(suivant); } }, BADGE_ESPACE[actuel || ""]);
}
function choixEspaceSelect() {
  return el("select", { id: "choix-espace", class: "esp-choix", "aria-label": "Espace affiché", onchange: (e) => changerEspace(e.target.value) },
    Object.entries(NOMS_ESPACE).map(([v, n]) => el("option", { value: v, selected: espaceActif() === v }, n === "Tout" ? "Tout (perso + pro)" : n)));
}
function rendre() {
  if (!donnees) return;
  if (!$("choix-espace") && $("ouvrir-palette")) $("ouvrir-palette").before(choixEspaceSelect());
  construireRail();
  etat();
  majSante();
  majBoutonNotifs();
  if (typeof majConnexion === "function" && !navigator.onLine) majConnexion();
  majPastilleEtTitre();
  const m = MODULES.find((x) => x.id === courant);
  const vue = el("div", { class: "vue" });
  if (m.id !== "nexus") vue.append(el("div", { class: "tete-module" },
    el("h1", null, m.nom), el("span", { class: "epithete" }, m.epithete),
    el("span", { class: "code" }, "MODULE " + String(MODULES.indexOf(m)).padStart(2, "0") + " / " + String(MODULES.length - 1).padStart(2, "0"), el("br"), "SYNCHRO " + quand(donnees.maj))));
  const dEsp = donneesEspace(donnees), bandeau = bandeauEspace(m.id);
  if (bandeau) vue.append(bandeau);
  vue.append(m.rendu(dEsp));
  $("vue").replaceChildren(vue);
  vue.querySelectorAll("canvas[data-brouillage]").forEach(brouillage);
  if (selection.index >= 0) choisirLigne(selection.index, false);
}
/* Pastille sur l'icône de l'appli (iPhone, PC) et titre de l'onglet : tâches du jour ou en retard,
   prochain rendez-vous de la journée. */
function aFaireAujourdhui() {
  const auj = jourParis(new Date());
  return donnees ? donnees.hermes.taches.filter((t) => t.retard || t.echeance === auj || (t.echeance && joursEntre(t.echeance) < 0)).length : 0;
}
function majPastilleEtTitre() {
  if (!donnees) return;
  const n = aFaireAujourdhui();
  try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch {}
  const p = prochainEvenement(donnees);
  const ajd = p && jourParis(p.t) === jourParis(new Date());
  document.title = (n ? "(" + n + ") " : "") + "NEXUS" + (ajd ? " · " + fmtHeure.format(p.t) + " " + p.titre : "");
}
function etat() {
  const f = fraicheur();
  const texte = majEnCours.depuis ? "MISE À JOUR…" : "SYNCHRO " + quand(donnees.maj);
  const puces = [
    el("span", { class: "puce-etat" + (f.etat !== "ok" ? " vieux" : ""), id: "puce-synchro", title: majEnCours.depuis ? "Nouvelles données demandées, arrivée dans 1 à 3 minutes" : f.detail }, el("i"), texte),
    ...["hermes", "chronos", "pheme"].map((id) => el("span", { class: "puce-etat optionnel" }, el("i"), MODULES.find((m) => m.id === id).nom)),
  ];
  if (DEMO) puces.unshift(el("span", { class: "puce-etat", style: "color:var(--ambre);border-color:var(--ambre)" }, "DÉMO · DONNÉES FICTIVES"));
  $("puces-etat").replaceChildren(...puces);
}

/* --- NEXUS : la vue d'ensemble --- */
function prochainEvenement(d) {
  return [...d.chronos.aujourdhui, ...d.chronos.bientot].filter((e) => !e.journee_entiere && e.debut)
    .map((e) => ({ ...e, t: new Date(e.debut) })).filter((e) => e.t > new Date()).sort((a, b) => a.t - b.t)[0];
}
function rebours(cible) {
  const min = Math.max(0, Math.round((cible - new Date()) / 6e4));
  if (min < 60) return [String(min), "MIN"];
  if (min < 48 * 60) return [Math.floor(min / 60) + "h" + String(min % 60).padStart(2, "0"), ""];
  return [String(Math.round(min / 1440)), "JOURS"];
}
function salutation() {
  const h = heureParis(new Date());
  return h < 5 ? "Bonne nuit" : h < 18 ? "Bonjour" : "Bonsoir";
}
/* Accueil NOIR TECH : salut, résumé du briefing, horloge, bandeau Attention s'il le faut, puis six cartes
   (agenda, tâches + mails, budget, système, actualités, entraînement). Pas de score global, pas de zéro
   inventé : une donnée absente est dite « non disponible » avec sa raison. */
const ICONES_CARTE = {
  meteo: '<circle cx="9" cy="9" r="3.2"/><path d="M9 2.5v1.6M3.9 4.4 5 5.5M2.5 9h1.6M14.1 4.4 13 5.5"/><path d="M8 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 20Z"/>',
  systeme: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  taches: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  alerte: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.01"/>',
  fleche: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  grille: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
};
function icone(nom, classe = "icone") {
  const x = el("span", { class: classe, "aria-hidden": "true", style: "display:inline-grid" });
  x.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONES_CARTE[nom] || ICONES[nom]}</svg>`;
  return x;
}
function carte(module, ic, titre, ...corps) {
  return el("section", { class: "nt-carte", style: `--m:var(--nt-${module})`, "aria-label": titre },
    el("div", { class: "nt-carte-tete" }, icone(ic), el("h2", null, titre), el("span", { class: "module" }, MODULES.find((m) => m.id === module).nom)), ...corps);
}
// Pied de carte : lien vers le module et provenance de la donnée (source · heure du dernier passage).
function piedCarte(texte, aller_a, source, etatSource = fraicheur().etat === "ok" ? "ok" : "alerte") {
  return el("div", { class: "nt-carte-pied" },
    el("button", { class: "nt-lien nx-lien", type: "button", onclick: typeof aller_a === "function" ? aller_a : () => aller(aller_a) }, texte, icone("fleche", "")),
    source ? el("span", { class: "nt-etat " + etatSource, title: "Source et heure de la donnée" }, el("span", { class: "signe" }, etatSource === "ok" ? "●" : etatSource === "panne" ? "✕" : "◐"), source) : null);
}
function piedInfo(texte, source, etat) {
  return el("div", { class: "nt-carte-pied" }, el("span", { class: "nx-pied-info" }, texte),
    el("span", { class: "nt-etat " + etat, title: "Source et heure de la donnée" }, el("span", { class: "signe" }, etat === "ok" ? "●" : etat === "panne" ? "✕" : "◐"), source));
}
function anneau(valeur, max, teinte) {
  const r = 46, c = 2 * Math.PI * r, part = Math.max(0, Math.min(1, max ? valeur / max : 0));
  return s("svg", { viewBox: "0 0 112 112", "aria-hidden": "true" },
    s("circle", { cx: 56, cy: 56, r, fill: "none", stroke: "var(--nt-bord)", "stroke-width": 7 }),
    s("circle", { cx: 56, cy: 56, r, fill: "none", stroke: teinte, "stroke-width": 7, "stroke-linecap": "round", "stroke-dasharray": `${(c * part).toFixed(1)} ${c.toFixed(1)}`, transform: "rotate(-90 56 56)" }),
    s("text", { x: 56, y: 58, "text-anchor": "middle", fill: "var(--nt-texte)", style: "font:600 24px var(--nt-mono)" }, valeur + "/" + max),
    s("text", { x: 56, y: 76, "text-anchor": "middle", fill: "var(--nt-texte-3)", style: "font:400 11px var(--nt-police)" }, "séances"));
}
function vueNexus(d) {
  const b = d.briefing;
  const duJour = b && b.date === jourParis(new Date());
  const h = d.hermes, c = d.chronos;
  const retards = h.taches.filter((t) => t.retard).length;
  const prochain = prochainEvenement(d);

  const resume = duJour ? b.en_bref : [c.aujourdhui.length ? c.aujourdhui.length + " rendez-vous aujourd'hui" : "Une journée libre, rien au calendrier",
    retards ? retards + (retards > 1 ? " tâches en retard" : " tâche en retard") : h.taches.length ? h.taches.length + " tâche" + (h.taches.length > 1 ? "s" : "") + " ouverte" + (h.taches.length > 1 ? "s" : "") : "aucune tâche ouverte"].join(", ") + ".";
  const tete = el("div", { class: "nx-tete" },
    el("div", null,
      el("div", { class: "jour-j" }, fmtJourLong.format(new Date()).replace(/^./, (x) => x.toUpperCase())),
      el("h1", null, salutation() + ", " + d.prenom + "."),
      el("p", { class: "resume" }, resume)),
    el("div", { class: "nx-horloge" }, el("div", { class: "h", id: "horloge" }, fmtHeure.format(new Date())), el("div", { class: "l" }, "Paris · " + fmtJour.format(new Date()))));
  const mode = modeEffectif();
  const choixMode = modeFocus ? null : el("div", { class: "nx-modes" },
    segment(MODES_ACCUEIL.map((m) => [m.id, m.nom]), lirePref("nexus-mode", "auto"), choisirMode, "Mode de l'accueil"),
    el("span", { class: "nx-mode-note" }, lirePref("nexus-mode", "auto") === "auto" ? "Auto : " + MODES_ACCUEIL.find((m) => m.id === mode).nom.toLowerCase() + " d'après l'heure" : MODES_ACCUEIL.find((m) => m.id === mode).aide),
    el("button", { class: "nt-lien nx-bilans-btn", type: "button", onclick: ouvrirBilans }, "Bilans"),
    el("button", { class: "nt-lien nx-bilans-btn", type: "button", onclick: ouvrirRegles }, "Règles"),
    el("button", { class: "nt-lien nx-perso-btn", type: "button", "aria-expanded": String(studioOuvert), "aria-controls": "studio", onclick: basculerStudio },
      studioOuvert ? "Terminer" : "Personnaliser", dispositionPerso(mode) ? el("span", { class: "nx-perso-marque" }, " · personnalisé") : null));

  // Bandeau Attention : données en retard, pannes, conflits d'agenda, points du briefing.
  const f = fraicheur(), sante = bilanSante(), pannes = sante.points.filter((p) => p.etat === "panne" && p.nom !== "Fraîcheur des données");
  // Centre d'attention : chaque point dit sa catégorie, son origine, sa date et ce qu'on peut faire.
  const signal = (cat, origine, texte, detail, action) => el("li", { class: "nx-signal" },
    el("span", { class: "nx-cat" }, cat),
    el("span", { class: "nx-sig-corps" }, el("span", null, texte), el("small", null, [origine, detail].filter(Boolean).join(" · "))),
    action || null);
  const signaux = [
    ...(f.etat !== "ok" ? [signal("Données", "GitHub Actions, dernier passage " + quand(d.maj), "Les mises à jour planifiées sont en retard.",
      majEnCours.depuis ? "une mise à jour arrive dans 1 à 3 minutes" : d.actions ? "Synchroniser en demande une tout de suite" : "ajoute le jeton NEXUS_ACTIONS_TOKEN pour en demander une")] : []),
    ...pannes.map((p) => signal("Système", "Santé · " + p.nom, p.detail, p.date ? quand(p.date) : "",
      el("button", { class: "nt-lien nx-sig-action", type: "button", onclick: ouvrirSante }, "Détail · H"))),
    ...(c.conflits || []).map((x) => signal("Agenda", "Google Agenda " + sync(d), "Conflit : " + x, "",
      el("button", { class: "nt-lien nx-sig-action", type: "button", onclick: () => aller("chronos") }, "Voir"))),
    ...relancesDues(d).slice(0, 2).map((x) => signal("Relance", "HERMÈS · En attente de", "Relancer " + x.f.a + " : " + x.f.objet, "sans réponse depuis le " + fmtJour.format(new Date(x.f.envoye)),
      el("button", { class: "nt-lien nx-sig-action", type: "button", onclick: () => { aller("hermes"); setTimeout(() => montrer("en-attente")?.scrollIntoView({ block: "start" }), 60); } }, "Voir"))),
    ...sortiesRegles(d).map((x) => signal(x.type === "suggestion" ? "Suggestion" : "Règle", x.origine, x.texte, "règle « " + x.nom + " »", actionsSortie(x))),
    ...(duJour ? b.attention : []).map((x) => signal("Briefing", "Briefing du matin · préparé par l'IA", x, "")),
  ];
  if (signaux.length > 6) signaux.splice(5, signaux.length, el("li", { class: "nx-signal" }, el("span", { class: "nx-cat" }, "+" + (signaux.length - 5)),
    el("span", { class: "nx-sig-corps" }, el("span", null, "Autres points non affichés"), el("small", null, "signaux des règles, briefing")),
    el("button", { class: "nt-lien nx-sig-action", type: "button", onclick: ouvrirRegles }, "Règles")));
  const grave = f.etat === "panne" || pannes.length;
  const attention = signaux.length ? el("div", { class: "nt-attention nx-attention" + (grave ? "" : " alerte"), role: "status" },
    el("span", { class: "titre" }, icone("alerte", ""), "Attention"),
    el("ul", { class: "texte" }, signaux),
    f.etat !== "ok" && d.actions && !DEMO ? el("button", { class: "nt-btn", type: "button", onclick: () => recharger().then(() => demanderPassage(true)) }, "Synchroniser")
      : pannes.length ? el("button", { class: "nt-btn", type: "button", onclick: ouvrirSante }, "Voir") : null) : null;

  const agenda = carte("chronos", "chronos", "Agenda du jour",
    c.aujourdhui.length ? liste(c.aujourdhui, "", ligneEvenement)
      : el("div", { class: "nt-vide" }, "Rien aujourd'hui.", el("span", { class: "sous" }, prochain ? "Prochain : " + prochain.titre + ", " + prochain.jour.toLowerCase() + " " + prochain.horaire : "Rien de prévu dans les 7 jours.")),
    piedCarte("Voir la semaine", "chronos", "Google Agenda " + sync(d)));
  const taches = carte("hermes", "taches", "Tâches à traiter",
    formNouvelleTache(),
    h.taches.length ? liste(h.taches.slice(0, modeFocus ? 8 : 4), "", ligneTache) : el("div", { class: "nt-vide" }, "Aucune tâche ouverte.", el("span", { class: "sous" }, "N pour en ajouter une.")),
    piedCarte(h.taches.length > 4 ? "Les " + h.taches.length + " tâches" : "Toutes les tâches", "hermes", "Gmail " + sync(d)));
  const mails = carte("hermes", "hermes", "Derniers mails",
    h.mails.length ? liste(h.mails.slice(0, 3), "", (m) => ligneMail(m, false)) : el("div", { class: "nt-vide" }, "Boîte de réception vide sur 7 jours."),
    piedCarte(h.non_lus ? "Ouvrir la boîte · " + h.non_lus + " non lus" : "Ouvrir la boîte", "hermes", "Gmail " + sync(d)));

  if (modeFocus) {
    return el("div", null,
      el("div", { class: "bandeau-focus" }, el("b", null, "MODE FOCUS"), "Seulement les priorités du jour.", el("button", { class: "cmd", type: "button", onclick: basculerFocus }, "Quitter · F")),
      tete, attention, el("div", { class: "nx-grille", style: "grid-template-columns:repeat(2,minmax(0,1fr))" }, taches, agenda));
  }

  const invitation = !notifsActives() && lirePref("nexus-notifs-plus-tard", "0") !== jourParis(new Date()) && d.notifications
    ? el("div", { class: "bandeau-focus invitation" }, el("b", null, "NOTIFICATIONS"), "Reçois les rappels (tâches, rendez-vous, budget) sur cet appareil.",
      el("button", { class: "cmd", type: "button", onclick: activerNotifs }, "Activer"),
      el("button", { class: "cmd", type: "button", onclick: () => { garderPref("nexus-notifs-plus-tard", jourParis(new Date())); rendre(); } }, "Plus tard"))
    : null;

  // Disposition personnalisée (Widget Studio) : si elle existe pour ce mode, elle remplace la disposition par défaut.
  const ctx = { d, duJour, sante, agenda, taches, mails, prochain };
  const perso = dispositionPerso(mode);
  const studio = studioOuvert ? panneauStudio(mode) : null;
  if (perso) return el("div", { class: "nx-mode-" + mode }, invitation, tete, choixMode, studio, attention,
    el("div", { class: "nx-grille nx-perso" }, perso.map((w) => {
      const def = WIDGETS.find((x) => x.id === w.id); if (!def) return null;
      const n = def.faire(ctx); if (!n) return null;
      return el("div", { class: "nx-widget" + (w.taille === "etendu" ? " etendu" : ""), "data-widget": w.id }, n);
    })));
  if (mode === "matin") return el("div", { class: "nx-mode-matin" }, invitation, tete, choixMode, studio, attention,
    el("div", { class: "nx-grille" }, agenda, el("div", { class: "nx-colonne" }, cartePriorites(d, duJour), carteMailsImportants(d, duJour)), carteMeteo(), carteActualites(d), carteSysteme(sante)));
  if (mode === "soir") return el("div", { class: "nx-mode-soir" }, invitation, tete, choixMode, studio, attention,
    el("div", { class: "nx-grille" }, carteBilanJour(d), carteDemain(d), taches, carteEntrainement(d), carteBudget(d), carteSysteme(sante)));
  return el("div", null, invitation, tete, choixMode, studio, attention,
    el("div", { class: "nx-grille" }, agenda, el("div", { class: "nx-colonne" }, taches, mails), carteBudget(d), carteSysteme(sante), carteActualites(d), carteEntrainement(d),
      reboursEpingles().length ? carteRebours(true) : null));
}
/* Widget Studio : bibliothèque de cartes pour l'accueil. Chaque mode a sa propre disposition (ordre, cartes visibles,
   taille standard ou étendue), gardée sur cet appareil. Sans disposition enregistrée, l'accueil garde sa mise en page par défaut. */
const WIDGETS = [
  { id: "agenda", nom: "Agenda du jour", module: "CHRONOS", faire: (c) => c.agenda },
  { id: "meteo", nom: "Météo", module: "NEXUS", faire: () => carteMeteo() },
  { id: "prochain", nom: "Prochain rendez-vous", module: "CHRONOS", faire: (c) => carteProchain(c.d, c.prochain) },
  { id: "taches", nom: "Tâches à traiter", module: "HERMÈS", faire: (c) => c.taches },
  { id: "priorites", nom: "Priorités du jour", module: "HERMÈS", faire: (c) => cartePriorites(c.d, c.duJour) },
  { id: "mails", nom: "Derniers mails", module: "HERMÈS", faire: (c) => c.mails },
  { id: "mails-importants", nom: "Mails importants", module: "HERMÈS", faire: (c) => carteMailsImportants(c.d, c.duJour) },
  { id: "budget", nom: "Budget", module: "PLOUTOS", faire: (c) => carteBudget(c.d) },
  { id: "actualites", nom: "Actualités", module: "PHÉMÈ", faire: (c) => carteActualites(c.d) },
  { id: "pheme-themes", nom: "Titres par thème", module: "PHÉMÈ", faire: (c) => carteThemesPheme(c.d) },
  { id: "pheme-veille", nom: "Veille", module: "PHÉMÈ", faire: (c) => carteVeilleAccueil(c.d) },
  { id: "pheme-agenda", nom: "Publications économiques", module: "PHÉMÈ", faire: (c) => carteAgendaEco(c.d) },
  { id: "pheme-macro", nom: "Indicateurs macro", module: "PHÉMÈ", faire: (c) => carteMacroAccueil(c.d) },
  { id: "entrainement", nom: "Entraînement", module: "ARÈS", faire: (c) => carteEntrainement(c.d) },
  { id: "rebours", nom: "Comptes à rebours", module: "CHRONOS", faire: () => carteRebours(true) },
  { id: "routines", nom: "Routines du jour", module: "CHRONOS", faire: () => lireRoutines().length ? el("div", { id: "routines" }, carteRoutines(true)) : null },
  { id: "focus", nom: "Sessions focus", module: "CHRONOS", faire: (c) => el("div", { id: "focus-sessions" }, carteFocus(c.d)) },
  { id: "bilan", nom: "Bilan du jour", module: "NEXUS", faire: (c) => carteBilanJour(c.d) },
  { id: "demain", nom: "Demain", module: "NEXUS", faire: (c) => carteDemain(c.d) },
  { id: "systeme", nom: "État du système", module: "NEXUS", faire: (c) => carteSysteme(c.sante) },
];
// Disposition par défaut de chaque mode, dans le même ordre que la mise en page d'origine.
const DISPOSITION_DEFAUT = {
  matin: ["agenda", "priorites", "mails-importants", "meteo", "actualites", "systeme"],
  journee: ["agenda", "taches", "mails", "budget", "systeme", "actualites", "entrainement", "rebours"],
  soir: ["bilan", "demain", "taches", "entrainement", "budget", "systeme"],
};
let studioOuvert = false;
function dispositionPerso(mode) {
  const x = lireJson("nexus-accueil", {})[mode];
  return Array.isArray(x) && x.length ? x.filter((w) => w && WIDGETS.some((d) => d.id === w.id)) : null;
}
function garderDisposition(mode, liste) {
  const tout = lireJson("nexus-accueil", {});
  if (liste) tout[mode] = liste; else delete tout[mode];
  garderJson("nexus-accueil", tout);
}
function basculerStudio() { studioOuvert = !studioOuvert; rendre(); if (studioOuvert) setTimeout(() => $("studio")?.focus(), 0); }
function panneauStudio(mode) {
  const vis = dispositionPerso(mode) || DISPOSITION_DEFAUT[mode].map((id) => ({ id, taille: "standard" }));
  const cachees = WIDGETS.filter((w) => !vis.some((v) => v.id === w.id));
  const changer = (liste, msg) => { garderDisposition(mode, liste); rendre(); if (msg) avis(msg); };
  const deplacer = (i, sens) => {
    const l = vis.slice(), j = i + sens; if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]]; changer(l, WIDGETS.find((w) => w.id === l[j].id).nom + " déplacé en position " + (j + 1) + ".");
    setTimeout(() => document.querySelector(`#studio [data-w="${l[j].id}"] [data-sens="${sens}"]`)?.focus(), 0);
  };
  const nomMode = MODES_ACCUEIL.find((m) => m.id === mode).nom.toLowerCase();
  return el("section", { class: "nt-carte nx-studio", id: "studio", tabindex: "-1", "aria-label": "Personnaliser l'accueil", style: "--m:var(--nt-nexus)" },
    el("div", { class: "nt-carte-tete" }, icone("grille"), el("h2", null, "Personnaliser l'accueil · mode " + nomMode), el("span", { class: "module" }, "Gardé sur cet appareil")),
    el("p", { class: "nx-studio-aide" }, "Choisis les cartes, leur ordre et leur taille. Chaque mode a sa propre disposition."),
    el("ol", { class: "nx-studio-liste" }, vis.map((w, i) => {
      const def = WIDGETS.find((x) => x.id === w.id);
      return el("li", { "data-w": w.id },
        el("span", { class: "nx-studio-rang", "aria-hidden": "true" }, String(i + 1)),
        el("span", { class: "nx-studio-nom" }, def.nom, el("small", null, def.module)),
        segment([["standard", "Standard"], ["etendu", "Étendu"]], w.taille || "standard",
          (v) => changer(vis.map((x) => x.id === w.id ? { ...x, taille: v } : x)), "Taille de " + def.nom),
        el("button", { class: "nt-lien nx-studio-b", type: "button", "data-sens": "-1", disabled: i === 0, "aria-label": "Monter " + def.nom, onclick: () => deplacer(i, -1) }, "↑"),
        el("button", { class: "nt-lien nx-studio-b", type: "button", "data-sens": "1", disabled: i === vis.length - 1, "aria-label": "Descendre " + def.nom, onclick: () => deplacer(i, 1) }, "↓"),
        el("button", { class: "nt-lien nx-studio-b", type: "button", "aria-label": "Retirer " + def.nom, disabled: vis.length === 1, onclick: () => changer(vis.filter((x) => x.id !== w.id), def.nom + " retiré de l'accueil.") }, "Retirer"));
    })),
    cachees.length ? el("div", { class: "nx-studio-ajout" }, el("span", { class: "nx-studio-sous" }, "Ajouter une carte"),
      el("div", { class: "nx-studio-puces" }, cachees.map((w) => el("button", { class: "nt-lien nx-studio-puce", type: "button",
        onclick: () => changer([...vis, { id: w.id, taille: "standard" }], w.nom + " ajouté à l'accueil.") }, "+ " + w.nom)))) : null,
    el("div", { class: "nx-studio-pied" },
      el("button", { class: "nt-lien", type: "button", disabled: !dispositionPerso(mode), onclick: () => changer(null, "Disposition par défaut rétablie.") }, "Rétablir la disposition par défaut"),
      el("button", { class: "nt-btn", type: "button", onclick: basculerStudio }, "Terminer")));
}
/* Météo (Open-Meteo, service public gratuit et sans clé). La ville est choisie sur cet appareil ; seules ses coordonnées,
   arrondies à 1 km environ, partent vers Open-Meteo. Le résultat est gardé 30 min et affiché avec son heure. */
const METEO_CODES = { 0: "Ciel dégagé", 1: "Plutôt dégagé", 2: "Partiellement nuageux", 3: "Couvert", 45: "Brouillard", 48: "Brouillard givrant",
  51: "Bruine légère", 53: "Bruine", 55: "Bruine dense", 56: "Bruine verglaçante", 57: "Bruine verglaçante", 61: "Pluie faible", 63: "Pluie",
  65: "Pluie forte", 66: "Pluie verglaçante", 67: "Pluie verglaçante", 71: "Neige faible", 73: "Neige", 75: "Neige forte", 77: "Grains de neige",
  80: "Averses faibles", 81: "Averses", 82: "Averses violentes", 85: "Averses de neige", 86: "Fortes averses de neige", 95: "Orage",
  96: "Orage avec grêle", 99: "Orage avec forte grêle" };
let meteoEtat = { charge: false, erreur: null, resultats: null, recherche: false };
const meteoTexte = (c) => METEO_CODES[c] || "Conditions non disponibles";
const meteoNombre = (v, unite) => typeof v === "number" && isFinite(v) ? Math.round(v).toLocaleString("fr-FR") + unite : "non disponible";
function meteoAJour() {
  const lieu = lireJson("nexus-meteo", null), c = lireJson("nexus-meteo-cache", null);
  return lieu && c && c.lat === lieu.lat && c.lon === lieu.lon ? c : null;
}
async function chargerMeteo(force) {
  const lieu = lireJson("nexus-meteo", null); if (!lieu || meteoEtat.charge) return;
  const c = meteoAJour();
  if (!force && c && Date.now() - c.t < 30 * 6e4) return;
  if (!navigator.onLine) { meteoEtat.erreur = "Hors connexion"; return; }
  meteoEtat = { ...meteoEtat, charge: true, erreur: null };
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lieu.lat + "&longitude=" + lieu.lon
      + "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
      + "&timezone=Europe%2FParis&forecast_days=3");
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (!j.current || !j.daily) throw new Error("réponse incomplète");
    garderJson("nexus-meteo-cache", { t: Date.now(), lat: lieu.lat, lon: lieu.lon, current: j.current, daily: j.daily });
    meteoEtat = { ...meteoEtat, charge: false };
  } catch { meteoEtat = { ...meteoEtat, charge: false, erreur: "Open-Meteo injoignable" }; }
  redessinerMeteo();
}
async function chercherVille(nom) {
  nom = (nom || "").trim(); if (nom.length < 2) return;
  meteoEtat = { ...meteoEtat, resultats: null, erreur: null, charge: true };
  redessinerMeteo();
  try {
    const r = await fetch("https://geocoding-api.open-meteo.com/v1/search?count=5&language=fr&format=json&name=" + encodeURIComponent(nom));
    if (!r.ok) throw new Error("HTTP " + r.status);
    meteoEtat = { ...meteoEtat, charge: false, resultats: ((await r.json()).results || []).slice(0, 5) };
  } catch { meteoEtat = { ...meteoEtat, charge: false, erreur: "Recherche impossible (Open-Meteo injoignable)" }; }
  redessinerMeteo();
  setTimeout(() => document.querySelector("[data-meteo] .mt-resultats button, [data-meteo] input")?.focus(), 0);
}
function choisirVille(v) {
  const arr = (x) => Math.round(x * 100) / 100;
  garderJson("nexus-meteo", { nom: [v.name, v.admin1, v.country].filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).join(", "), lat: arr(v.latitude), lon: arr(v.longitude) });
  meteoEtat = { charge: false, erreur: null, resultats: null, recherche: false };
  avis("Météo : " + v.name + " choisie.");
  redessinerMeteo(); chargerMeteo(true);
}
function redessinerMeteo() {
  document.querySelectorAll("[data-meteo]").forEach((n) => n.replaceWith(carteMeteo()));
}
function carteMeteo() {
  const lieu = lireJson("nexus-meteo", null), c = meteoAJour();
  if (lieu && (!c || Date.now() - c.t >= 30 * 6e4) && !meteoEtat.erreur) setTimeout(() => chargerMeteo(), 0);
  let corps;
  if (!lieu || meteoEtat.recherche) {
    const champ = el("input", { type: "search", class: "mt-champ", placeholder: "Ville (ex. Lyon)", "aria-label": "Ville pour la météo", autocomplete: "off" });
    corps = el("div", { class: "mt-choix" },
      el("form", { class: "mt-form", onsubmit: (e) => { e.preventDefault(); chercherVille(champ.value); } }, champ,
        el("button", { class: "nt-btn", type: "submit" }, "Chercher")),
      meteoEtat.charge ? el("div", { class: "nt-vide" }, "Recherche…") : null,
      meteoEtat.resultats ? (meteoEtat.resultats.length
        ? el("ul", { class: "mt-resultats" }, meteoEtat.resultats.map((v) => el("li", null, el("button", { class: "nt-lien", type: "button", onclick: () => choisirVille(v) },
          v.name, el("small", null, [v.admin1, v.country].filter(Boolean).join(", ")))))) 
        : el("div", { class: "nt-vide" }, "Aucune ville trouvée.")) : null,
      meteoEtat.erreur ? el("div", { class: "nt-vide" }, meteoEtat.erreur) : null,
      el("p", { class: "mt-note" }, "Seules les coordonnées de la ville choisie sont envoyées à Open-Meteo. Rien n'est envoyé sans ce choix."),
      lieu ? el("button", { class: "nt-lien", type: "button", onclick: () => { meteoEtat = { ...meteoEtat, recherche: false, resultats: null }; redessinerMeteo(); } }, "Annuler") : null);
  } else if (!c) {
    corps = el("div", { class: "nt-vide" }, meteoEtat.erreur ? "Météo non disponible : " + meteoEtat.erreur.toLowerCase() + "." : "Chargement de la météo…");
  } else {
    const cur = c.current || {}, dl = c.daily || {};
    const nomJour = (iso, i) => i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : fmtJour.format(new Date(iso + "T12:00:00"));
    corps = el("div", { class: "mt-corps" },
      el("div", { class: "mt-maintenant" },
        el("div", { class: "mt-temp" }, meteoNombre(cur.temperature_2m, "\u202f°C")),
        el("div", null, el("div", { class: "mt-ciel" }, meteoTexte(cur.weather_code)),
          el("div", { class: "mt-detail" }, "Ressenti " + meteoNombre(cur.apparent_temperature, " °C") + " · vent " + meteoNombre(cur.wind_speed_10m, " km/h")))),
      el("ul", { class: "mt-jours" }, (dl.time || []).slice(0, 3).map((t, i) => el("li", null,
        el("span", { class: "j" }, nomJour(t, i)),
        el("span", { class: "c" }, meteoTexte(dl.weather_code?.[i])),
        el("span", { class: "t" }, meteoNombre(dl.temperature_2m_min?.[i], "°") + " / " + meteoNombre(dl.temperature_2m_max?.[i], "°")),
        el("span", { class: "p", title: "Probabilité de précipitations" }, typeof dl.precipitation_probability_max?.[i] === "number" ? "pluie " + dl.precipitation_probability_max[i] + " %" : "pluie non disponible")))));
  }
  const age = c ? Math.round((Date.now() - c.t) / 6e4) : null;
  const etat = !c ? (meteoEtat.erreur ? "panne" : "alerte") : age <= 60 && !meteoEtat.erreur ? "ok" : "alerte";
  const source = "Open-Meteo" + (c ? " · " + (age < 1 ? "à l'instant" : ilYa(new Date(c.t).toISOString())) : "") + (c && meteoEtat.erreur ? " · " + meteoEtat.erreur.toLowerCase() : "");
  const n = carte("nexus", "meteo", lieu && !meteoEtat.recherche ? "Météo · " + lieu.nom.split(",")[0] : "Météo", corps,
    lieu && !meteoEtat.recherche ? el("div", { class: "nt-carte-pied" },
      el("span", { class: "mt-actions" },
        el("button", { class: "nt-lien", type: "button", onclick: () => { meteoEtat = { ...meteoEtat, recherche: true, erreur: null }; redessinerMeteo(); setTimeout(() => document.querySelector("[data-meteo] input")?.focus(), 0); } }, "Changer de ville"),
        el("button", { class: "nt-lien", type: "button", disabled: meteoEtat.charge, onclick: () => { meteoEtat.erreur = null; chargerMeteo(true); } }, "Actualiser")),
      el("span", { class: "nt-etat " + etat, title: "Source et heure de la donnée" }, el("span", { class: "signe" }, etat === "ok" ? "●" : etat === "panne" ? "✕" : "◐"), source)) : null);
  n.setAttribute("data-meteo", "");
  return n;
}
function carteProchain(d, p) {
  return carte("chronos", "chronos", "Prochain rendez-vous",
    p ? el("div", { class: "nx-prochain" }, el("div", { class: "t" }, p.titre), el("div", { class: "q" }, p.jour + " · " + p.horaire + (p.lieu ? " · " + p.lieu : "")),
      el("div", { class: "r" }, "dans " + rebours(p.t).join(" ").trim().toLowerCase()))
      : el("div", { class: "nt-vide" }, "Rien de prévu dans les 7 jours."),
    piedCarte("Ouvrir CHRONOS", "chronos", "Google Agenda " + sync(d)));
}
/* Modes de l'accueil : même données, ordre et cartes adaptés au moment de la journée. Auto suit l'heure de Paris. */
const MODES_ACCUEIL = [
  { id: "auto", nom: "Auto", aide: "" },
  { id: "matin", nom: "Matin", aide: "Préparer la journée : agenda, priorités, mails importants." },
  { id: "journee", nom: "Journée", aide: "Vue complète de tous les modules." },
  { id: "soir", nom: "Soir", aide: "Faire le point : ce qui est bouclé, ce qui reste, demain." },
];
function modeEffectif() {
  const m = lirePref("nexus-mode", "auto");
  if (m !== "auto" && MODES_ACCUEIL.some((x) => x.id === m)) return m;
  const h = heureParis(new Date());
  return h >= 5 && h < 11 ? "matin" : h >= 18 ? "soir" : "journee";
}
function basculerTexte() {
  const grand = !document.documentElement.classList.contains("texte-grand");
  document.documentElement.classList.toggle("texte-grand", grand); garderPref("nexus-texte", grand ? "grand" : "normal");
  avis(grand ? "Texte plus grand." : "Texte de taille normale.");
}
function choisirMode(m) { garderPref("nexus-mode", m); rendre(); avis("Accueil : mode " + MODES_ACCUEIL.find((x) => x.id === m).nom.toLowerCase() + "."); }
function cartePriorites(d, duJour) {
  const p = duJour ? d.briefing.priorites || [] : [];
  return carte("hermes", "taches", "Priorités du jour",
    p.length ? el("ol", { class: "nx-priorites" }, p.map((x) => el("li", null, x)))
      : el("div", { class: "nt-indispo" }, duJour ? "Le briefing n'a retenu aucune priorité aujourd'hui." : "Le briefing du jour n'est pas encore prêt."),
    piedCarte("Toutes les tâches", "hermes", duJour ? "Briefing · préparé par l'IA" : "", duJour ? "ok" : "inconnu"));
}
function carteMailsImportants(d, duJour) {
  const ms = duJour ? (d.briefing.mails || []).filter((m) => m.genre === "action") : [];
  return carte("hermes", "hermes", "Mails à traiter",
    ms.length ? el("ul", { class: "nt-liste" }, ms.slice(0, 4).map((m) => el("li", null, el("span", { class: "nt-etat alerte", style: "margin-top:2px" }, el("span", { class: "signe" }, "◐")),
      el("div", { class: "principal" }, el("span", { class: "titre" }, el("b", { class: "nx-prive", style: "font-weight:600" }, m.de), " · ", el("span", { class: "nx-prive" }, m.resume)),
        /^rien/i.test(m.action || "") ? null : el("span", { class: "sous" }, "À faire : " + m.action)))))
      : el("div", { class: "nt-vide" }, duJour ? "Aucun mail ne demande d'action." : "Le briefing du jour n'est pas encore prêt."),
    piedCarte("Ouvrir la boîte", "hermes", duJour ? "Briefing · préparé par l'IA" : "", duJour ? "ok" : "inconnu"));
}
// Soir : tâches bouclées aujourd'hui (passage du serveur + coches faites sur cet appareil depuis).
function carteBilanJour(d) {
  const auj = jourParis(new Date()), bilan = d.hermes.bilan || {};
  const serveur = (bilan.recentes || []).filter((t) => t.fermee === auj).map((t) => t.titre);
  const faites = lireFaites(), titres = new Map(d.hermes.taches.map((t) => [t.id, t.titre]));
  const locales = Object.entries(faites).filter(([id, quandFait]) => jourParis(new Date(quandFait)) === auj && titres.has(id)).map(([id]) => titres.get(id));
  const toutes = [...new Set([...serveur, ...locales])];
  return carte("hermes", "taches", "Bouclé aujourd'hui",
    el("div", { class: "nx-titre-sante" }, el("span", { class: "nx-grand" }, String(toutes.length)), el("span", null, toutes.length > 1 ? "tâches bouclées" : "tâche bouclée")),
    toutes.length ? el("ul", { class: "nt-liste" }, toutes.slice(0, 5).map((t) => el("li", null, el("span", { class: "nt-etat ok", style: "margin-top:2px" }, el("span", { class: "signe" }, "●")), el("div", { class: "principal" }, el("span", { class: "titre" }, t)))))
      : el("div", { class: "nt-vide" }, "Rien de coché aujourd'hui.", el("span", { class: "sous" }, "Coche une tâche quand elle est faite.")),
    piedCarte("Bilan des tâches", "hermes", "Gmail " + sync(d)));
}
function carteDemain(d) {
  const demain = jourParis(new Date(Date.now() + 864e5));
  const evts = d.chronos.bientot.filter((e) => e.date === demain);
  const ech = d.hermes.taches.filter((t) => t.echeance === demain);
  return carte("chronos", "chronos", "Demain",
    evts.length ? liste(evts, "", ligneEvenement) : el("div", { class: "nt-vide" }, "Aucun rendez-vous demain."),
    ech.length ? el("div", { class: "nx-ligne", style: "margin-top:10px" }, el("span", null, "À rendre demain"), el("span", null, ech.map((t) => t.titre).join(", "))) : null,
    piedCarte("Voir la semaine", "chronos", "Google Agenda " + sync(d)));
}
/* Budget : les chiffres du mois viennent de PLOUTOS, déchiffré sur cet appareil. Sans lui : « non disponible ». */
function carteBudget(d) {
  const j = joursEntre(d.ploutos.point_budget_date);
  const r = window.Ploutos && window.Ploutos.resume ? window.Ploutos.resume() : null;
  const eur = (x) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(x / 100);
  const nd = (pourquoi) => el("span", { class: "nt-etat inconnu" }, el("span", { class: "signe" }, "○"), "non disponible", pourquoi ? " : " + pourquoi : "");
  const mois = fmtMois.format(new Date());
  return carte("ploutos", "ploutos", "Budget",
    el("div", { style: "font-size:12px;color:var(--nt-texte-2)" }, "Dépensé en " + mois),
    r ? el("div", { class: "nx-grand", style: "margin:2px 0 12px" }, eur(r.depenses)) : el("div", { style: "margin:6px 0 12px" }, nd("ouvre PLOUTOS une fois sur cet appareil")),
    el("div", { class: "nx-ligne" }, el("span", null, "Reçu ce mois"),
      r ? (r.revenus ? el("span", { class: "num", style: "color:var(--nt-ploutos)" }, eur(r.revenus)) : el("span", { class: "nt-etat inconnu" }, el("span", { class: "signe" }, "○"), "rien d'importé pour l'instant")) : nd()),
    r && r.aValider ? el("div", { class: "nx-ligne" }, el("span", null, "À classer"), el("span", { class: "num", style: "color:var(--nt-alerte)" }, String(r.aValider))) : null,
    el("div", { class: "nx-ligne" }, el("span", null, "Point budget"), el("span", null, j > 0 ? d.ploutos.point_budget + " · J-" + j : j === 0 ? "aujourd'hui" : d.ploutos.point_budget)),
    piedCarte("Voir le budget", "ploutos", r ? "Relevés importés" : "", r ? "ok" : "inconnu"));
}
/* État du système : nombre de points OK sur le total, jamais un pourcentage global. */
function carteSysteme(b) {
  const ok = b.points.filter((p) => p.etat === "ok").length, soucis = b.points.filter((p) => p.etat !== "ok");
  const signe = { ok: "●", alerte: "◐", panne: "✕" };
  const pts = (soucis.length ? soucis : b.points).slice(0, 3);
  return carte("nexus", "systeme", "État du système",
    el("div", { class: "nx-titre-sante" }, el("span", { class: "nx-grand" }, ok + " sur " + b.points.length), el("span", null, "points OK")),
    el("ul", { class: "nt-liste" }, pts.map((p) => el("li", null, el("span", { class: "nt-etat " + p.etat, style: "margin-top:2px" }, el("span", { class: "signe" }, signe[p.etat])),
      el("div", { class: "principal" }, el("span", { class: "titre" }, p.nom), el("span", { class: "sous" }, p.detail))))),
    piedCarte("Détail (H)", ouvrirSante, b.connu ? "" : "en attente du prochain passage", "inconnu"));
}
function allerPheme(vue) { garderPref("nexus-pheme-vue", vue); vuePx = vue; aller("pheme"); }
function carteThemesPheme(d) {
  const parTheme = {};
  for (const b of d.pheme || []) for (const a of b.articles) { const t = themeArticle(a, b.theme).theme; (parTheme[t] ||= []).push({ ...a, source: b.source }); }
  const themes = Object.entries(parTheme).sort((a, b) => b[1].length - a[1].length).slice(0, 4);
  return carte("pheme", "pheme", "Titres par thème",
    themes.length ? el("ul", { class: "nt-liste" }, themes.map(([t, xs]) => el("li", null, el("div", { class: "principal" },
      el("span", { class: "titre" }, el("b", { style: "font-weight:600" }, t + " · " + xs.length), " ", xs.sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0].titre)))))
      : el("div", { class: "nt-indispo" }, "Aucun titre reçu au dernier passage."),
    piedCarte("Tout le fil", () => allerPheme("fil"), "Thèmes par mots-clés", "ok"));
}
function carteVeilleAccueil(d) {
  const regles = lireJson("nexus-veille", []).filter((r) => r.active), vus = lireJson("nexus-veille-vus", {}), arts = articlesDe(d);
  const lignes = regles.map((r) => ({ r, n: arts.filter((a) => correspond(r, a) && !(vus[r.id] || []).includes(a.lien)).length }));
  return carte("pheme", "pheme", "Veille",
    !regles.length ? el("div", { class: "nt-vide" }, "Aucune règle de veille active.", el("span", { class: "sous" }, "Crée-en une dans PHÉMÈ, onglet Veille."))
      : el("ul", { class: "nt-liste" }, lignes.map((x) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, x.r.sujet)), el("span", { class: "nt-etat " + (x.n ? "alerte" : "ok") }, x.n ? x.n + " nouveau" + (x.n > 1 ? "x" : "") : "rien de nouveau")))),
    piedCarte("Ouvrir la veille", () => allerPheme("veille"), "Règles sur cet appareil", "ok"));
}
function carteAgendaEco(d) {
  const c = d.calendrier_eco, auj = jourParis(new Date());
  if (!c || c.erreur) return carte("pheme", "pheme", "Publications économiques", el("div", { class: "nt-indispo" }, c ? "Non disponible : la source n'a pas répondu au dernier passage." : "Non disponible pour l'instant."), piedCarte("Calendrier éco", () => allerPheme("calendrier"), c ? c.source || "Eurostat" : "Eurostat", c ? "panne" : "inconnu"));
  const prochains = c.evenements.filter((e) => e.principal && e.date >= auj).slice(0, 4);
  return carte("pheme", "pheme", "Publications économiques",
    prochains.length ? el("ul", { class: "nt-liste" }, prochains.map((e) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, e.titre), el("span", { class: "sous" }, fmtJour.format(new Date(e.date + "T12:00:00")) + (e.heure ? " · " + e.heure : ""))))))
      : el("div", { class: "nt-vide" }, "Aucune publication principale à venir dans le calendrier reçu."),
    piedCarte("Calendrier éco", () => allerPheme("calendrier"), c.source || "Eurostat", fraicheur().etat === "ok" ? "ok" : "alerte"));
}
function carteMacroAccueil(d) {
  const m = d.macro;
  if (!m) return carte("pheme", "pheme", "Indicateurs macro", el("div", { class: "nt-indispo" }, "Non disponible pour l'instant."), piedCarte("Macro", () => allerPheme("macro"), "Eurostat · BCE", "inconnu"));
  const zone = lirePref("nexus-macro-zone", "toutes"), liste = m.indicateurs.filter((i) => zone === "toutes" || i.zone === zone).slice(0, 4);
  return carte("pheme", "pheme", "Indicateurs macro",
    el("ul", { class: "nt-liste" }, liste.map((i) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, i.nom + (i.zone ? " · " + i.zone : "")),
      el("span", { class: "sous" }, i.erreur ? "non disponible" : periodeMacro(i.periode))), el("b", { class: "num" }, i.erreur ? "—" : fmtMacro(i.valeur, i.unite))))),
    piedCarte("Macro", () => allerPheme("macro"), "Eurostat · BCE", m.indicateurs.some((i) => i.erreur) ? "alerte" : "ok"));
}
function carteActualites(d) {
  const fil = articles(d).slice(0, 3);
  const pannes = (d.pheme || []).filter((x) => x.erreur).length;
  return carte("pheme", "pheme", "Actualités",
    fil.length ? el("div", { class: "nx-news" }, fil.map((a) => lien(a.lien, null, el("span", null, el("span", { class: "t" }, a.titre), el("span", { class: "s" }, [a.rubrique, a.source].filter(Boolean).join(" · "))), el("span", { class: "q" }, a.date ? ilYa(a.date) : ""))))
      : el("div", { class: "nt-indispo" }, "Aucun titre reçu au dernier passage."),
    piedCarte("Tout le fil", "pheme", "Flux RSS " + sync(d), pannes ? "alerte" : fraicheur().etat === "ok" ? "ok" : "alerte"));
}
function carteEntrainement(d) {
  const a = d.ares;
  if (!a || a.erreur) return carte("ares", "ares", "Entraînement",
    el("div", { class: "nt-indispo" }, el("span", { style: "color:var(--nt-erreur);font-family:var(--nt-mono)" }, "✕"),
      el("div", null, a ? "Séances indisponibles : Hevy n'a pas répondu au dernier passage." : "Hevy n'est pas connecté.", el("br"),
        el("span", { style: "font-size:12px;color:var(--nt-texte-3)" }, "On n'affiche pas « 0 séance » : la donnée manque, ce n'est pas un zéro."))),
    piedCarte("Voir ARÈS", "ares", "Hevy", a ? "panne" : "inconnu"));
  const sem = a.semaine, derniere = a.dernieres && a.dernieres[0];
  return carte("ares", "ares", "Entraînement",
    el("div", { class: "nx-anneau" }, anneau(sem.seances, a.objectif, "var(--nt-ares)"),
      el("div", { class: "ch" },
        el("div", null, el("b", null, (sem.volume / 1000).toFixed(1).replace(".", ",") + " t"), el("span", null, "volume cette semaine")),
        el("div", null, el("b", null, Math.floor(sem.minutes / 60) + " h " + String(sem.minutes % 60).padStart(2, "0")), el("span", null, "durée totale")),
        derniere ? el("div", null, el("b", { style: "font-family:var(--nt-police)" }, derniere.titre), el("span", null, "dernière séance")) : null)),
    piedCarte("Voir ARÈS", "ares", "Hevy " + sync(d)));
}
const sync = (d) => "· " + quand(d.maj);
function lienModule(id, texte) {
  return el("button", { class: "cmd", type: "button", style: "margin-top:14px", onclick: () => aller(id) }, texte.toUpperCase() + " →");
}
function taper(cible, texte) {
  if (CALME || briefingTape) { cible.textContent = texte; return; }
  briefingTape = true;
  let i = 0;
  const curseur = el("span", { class: "curseur" });
  const pas = () => {
    if (!cible.isConnected && i > 0) return;
    i = Math.min(texte.length, i + 2);
    cible.replaceChildren(texte.slice(0, i), curseur);
    if (i < texte.length) setTimeout(pas, 18); else setTimeout(() => curseur.remove(), 1600);
  };
  pas();
}

/* --- HERMÈS --- */
const ACTIONS_TACHE = [
  { action: "jour", cle: "P", titre: "Repousser d'un jour", texte: "+1J", faire: (t) => repousser(t, 1) },
  { action: "semaine", cle: "Maj+P", titre: "Repousser d'une semaine", texte: "+7J", faire: (t) => repousser(t, 7) },
  { action: "modifier", cle: "M", titre: "Modifier", icone: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", faire: ouvrirEdition },
];
function formEdition(t) {
  const titre = el("input", { type: "text", name: "titre", value: t.titre, "aria-label": "Titre de la tâche", maxlength: "200", autocomplete: "off" });
  const date = el("input", { type: "date", name: "echeance", value: t.echeance || "", "aria-label": "Échéance (vide : sans date)" });
  const fermer = () => { edition = null; rendre(); };
  const f = el("form", { class: "edition-tache", onsubmit: async (ev) => {
      ev.preventDefault();
      f.querySelectorAll("input, button").forEach((x) => { x.disabled = true; });
      if (await modifierTache(t, titre.value, date.value)) { edition = null; rendre(); } else f.querySelectorAll("input, button").forEach((x) => { x.disabled = false; });
    }, onkeydown: (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermer(); } } },
    titre, date, el("button", { class: "cmd", type: "submit" }, "OK"), el("button", { class: "cmd", type: "button", onclick: fermer }, "ANNULER"));
  return el("div", { class: "rangee tache", "data-tache": t.id }, el("span", { class: "case", "aria-hidden": "true" }), f, el("span"));
}
function ligneTache(t) {
  if (edition === t.id) return formEdition(t);
  const restant = t.echeance ? joursEntre(t.echeance) : null;
  const teinte = t.retard ? "rouge" : restant != null && restant <= 1 ? "ambre" : "";
  const plein = restant == null ? 0 : t.retard ? 100 : Math.max(6, 100 - restant / 14 * 100);
  const actions = t.id ? ACTIONS_TACHE.map((a) => el("button", { class: "action-mail", type: "button", "data-action": a.action,
      title: a.titre + " (" + a.cle + ")", "aria-label": a.titre + " : " + t.titre, onclick: (ev) => { ev.preventDefault(); a.faire(t); } },
    a.icone ? s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, s("path", { d: a.icone })) : el("span", { class: "texte-action" }, a.texte))) : [];
  const plus = t.id ? el("button", { class: "plus-actions", type: "button", "aria-label": "Actions : " + t.titre, onclick: () => feuilleTache(t) }, "⋯") : null;
  return el("div", { class: "rangee tache", "data-tache": t.id || "" },
    el("button", { class: "case", type: "button", title: "Marquer comme faite", "aria-label": "Marquer comme faite : " + t.titre, onclick: (ev) => cocher(t, ev.currentTarget) }),
    (t.lien ? (...x) => lien(t.lien, ...x) : (...x) => el("span", ...x))({ class: "principal" }, t.titre, el("span", { class: "secondaire" }, (t.quand ? t.quand.toLowerCase() : "sans échéance") + (t.manuelle ? " · ajoutée à la main" : "") + etiquettesTache(t)),
      t.manuelle && t.id ? badgeEspace(espaceTache(t), (v) => { const m2 = espacesTaches(); if (v) m2[t.id] = v; else delete m2[t.id]; garderJson("nexus-espaces-taches", m2); rendre(); }, "la tâche " + t.titre) : null),
    el("span", { class: "fin-mail" }, el("span", { class: "actions-mail" }, actions),
      el("span", { class: "echeance" }, el("span", { class: "temps" }, restant == null ? "—" : t.retard ? "RETARD" : restant === 0 ? "JOUR J" : "J-" + restant),
        el("span", { class: "barre " + teinte }, el("i", { style: `width:${plein}%` })))), plus);
}
/* Cocher une tâche : la console lance le workflow « Tâche faite » du dépôt olympe, qui retire le
   libellé « À traiter » dans Gmail et ferme la tâche. En attendant la mise à jour des données
   (une à deux minutes), la tâche est retenue sur l'appareil et masquée. */
function lireFaites() { try { return JSON.parse(localStorage.getItem("nexus-faites") || "{}"); } catch { return {}; } }
function garderFaites(f) { try { localStorage.setItem("nexus-faites", JSON.stringify(f)); } catch {} }
/* Modifier ou repousser une tâche : workflow « Tâche faite » avec action « modifier ». En attendant les
   nouvelles données, la modification est gardée sur l'appareil (nexus-modifiees) et appliquée. */
function lireModifiees() { try { return JSON.parse(localStorage.getItem("nexus-modifiees") || "{}"); } catch { return {}; } }
function garderModifiees(m) { try { localStorage.setItem("nexus-modifiees", JSON.stringify(m)); } catch {} }
function appliquerModifiees(d) {
  const mods = lireModifiees();
  for (const [id, m] of Object.entries(mods)) {
    const t = d.hermes.taches.find((x) => x.id === id);
    const recu = t && t.titre === m.titre && (t.echeance || "") === m.echeance;
    if (!t || recu || Date.now() - m.t > 864e5) { delete mods[id]; continue; }
    Object.assign(t, { titre: m.titre, echeance: m.echeance || null, quand: quandLocal(m.echeance), retard: !!m.echeance && joursEntre(m.echeance) < 0 });
  }
  garderModifiees(mods);
  trierTaches(d);
}
async function modifierTache(t, titre, echeance, texte) {
  titre = (titre || "").replace(/\s+/g, " ").trim().slice(0, 200) || t.titre;
  echeance = echeance || "";
  const avant = { titre: t.titre, echeance: t.echeance || "" };
  if (titre === avant.titre && echeance === avant.echeance) return true;
  const envoyer = (de, vers) => lancerTache({ email_id: t.id, action: "modifier", titre: vers.titre !== de.titre ? vers.titre : "",
    echeance: vers.echeance !== de.echeance ? (vers.echeance || "-") : "" });
  const garder = (v) => {
    const mods = lireModifiees(); mods[t.id] = { ...v, t: Date.now() }; garderModifiees(mods);
    const a = lireAjoutees(); if (a[t.id]) { a[t.id].titre = v.titre; a[t.id].echeance = v.echeance; garderAjoutees(a); }
    Object.assign(t, { titre: v.titre, echeance: v.echeance || null, quand: quandLocal(v.echeance), retard: !!v.echeance && joursEntre(v.echeance) < 0 });
    trierTaches(donnees);
  };
  try { await envoyer(avant, { titre, echeance }); }
  catch (e) { avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); return false; }
  garder({ titre, echeance });
  proposerAnnulation(texte || "Tâche modifiée : " + titre, async () => { await envoyer({ titre, echeance }, avant); garder(avant); avis("Modification annulée : " + avant.titre); });
  rendre();
  return true;
}
function repousser(t, jours) {
  const base = t.echeance && joursEntre(t.echeance) > 0 ? new Date(t.echeance + "T12:00:00") : new Date();
  base.setDate(base.getDate() + jours);
  const iso = jourParis(base);
  return modifierTache(t, t.titre, iso, "Repoussée " + (jours === 1 ? "d'un jour" : "d'une semaine") + " (" + quandLocal(iso) + ") : " + t.titre);
}
let edition = null;  // identifiant de la tâche en cours de modification
function tacheChoisie() {
  const r = ligneChoisie(), id = r && r.dataset.tache;
  return id ? donnees.hermes.taches.find((t) => t.id === id) : null;
}
function ouvrirEdition(t) { edition = t.id; rendre(); const champ = document.querySelector(".edition-tache input"); if (champ) { champ.focus(); champ.select(); } }
function appliquerFaites(d) {
  appliquerEvenements(d);
  appliquerAjoutees(d);
  appliquerModifiees(d);
  appliquerDetails(d);
  appliquerMails(d);
  const faites = lireFaites(), ids = new Set(d.hermes.taches.map((t) => t.id));
  for (const id of Object.keys(faites)) if (!ids.has(id) || Date.now() - faites[id] > 864e5) delete faites[id];
  garderFaites(faites);
  d.hermes.taches = d.hermes.taches.filter((t) => !faites[t.id]);
  return d;
}
/* Ajouter une tâche à la main : la console choisit l'identifiant (m + lettres et chiffres) et lance le
   workflow « Tâche faite » avec un titre. En attendant la mise à jour des données, la tâche est gardée
   sur l'appareil et affichée tout de suite ; on peut même déjà la cocher. */
function lireAjoutees() { try { return JSON.parse(localStorage.getItem("nexus-ajoutees") || "{}"); } catch { return {}; } }
function garderAjoutees(a) { try { localStorage.setItem("nexus-ajoutees", JSON.stringify(a)); } catch {} }
function quandLocal(echeance) {
  if (!echeance) return "";
  const n = joursEntre(echeance), j = fmtJour.format(new Date(echeance + "T12:00:00"));
  return n < 0 ? "en retard (depuis " + j + ")" : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : "dans " + n + " jours (" + j + ")";
}
function appliquerAjoutees(d) {
  d.hermes.taches = d.hermes.taches.filter((t) => !t.attente);  // on repart des données reçues
  const ajoutees = lireAjoutees(), ids = new Set(d.hermes.taches.map((t) => t.id));
  for (const [id, t] of Object.entries(ajoutees)) {
    if (ids.has(id) || Date.now() - t.cree > 864e5) { delete ajoutees[id]; continue; }
    d.hermes.taches.push({ id, titre: t.titre, echeance: t.echeance || null, quand: quandLocal(t.echeance), retard: !!t.echeance && joursEntre(t.echeance) < 0, lien: t.lien || null, manuelle: !t.lien, attente: true });
  }
  garderAjoutees(ajoutees);
  d.hermes.taches.sort((a, b) => (!a.echeance - !b.echeance) || (a.echeance || "").localeCompare(b.echeance || ""));
  return d;
}
/* Agir sur un mail : A en fait une tâche, U le marque comme lu, E l'archive. La console lance le
   workflow « Mail » du dépôt olympe, qui agit dans Gmail. En attendant la mise à jour des données,
   l'action est retenue sur l'appareil : le mail archivé disparaît, le mail lu perd son losange plein,
   la tâche apparaît tout de suite dans « À traiter ». */
const ACTIONS_MAIL = [
  { action: "brouillon", cle: "B", titre: "Brouillon de réponse dans Gmail", icone: "M9 8 4 12l5 4M4 12h10a6 6 0 0 1 6 6" },
  { action: "agenda", cle: "C", titre: "Ajouter à l'agenda", icone: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M12 13v5M9.5 15.5h5" },
  { action: "tache", cle: "A", titre: "En faire une tâche", icone: "M5 12l4 4L19 6" },
  { action: "lu", cle: "U", titre: "Marquer comme lu", icone: "M3 7l9 6 9-6M3 7v10h18V7" },
  { action: "archiver", cle: "E", titre: "Archiver", icone: "M4 8h16M6 8v11h12V8M10 12h4M3 4h18v4H3z" },
];
function lireMails() { try { return JSON.parse(localStorage.getItem("nexus-mails") || "{}"); } catch { return {}; } }
function garderMails(m) { try { localStorage.setItem("nexus-mails", JSON.stringify(m)); } catch {} }
function appliquerMails(d) {
  const faits = lireMails(), h = d.hermes, ids = new Set(h.mails.map((m) => m.id));
  for (const id of Object.keys(faits)) if (!ids.has(id) || Date.now() - faits[id].t > 864e5) delete faits[id];
  garderMails(faits);
  h.mails = h.mails.filter((m) => !(faits[m.id] && faits[m.id].archiver));
  for (const m of h.mails) if (faits[m.id] && (faits[m.id].lu || faits[m.id].archiver) && m.non_lu) m.non_lu = false;
  h.non_lus = h.mails.filter((m) => m.non_lu).length;
  return d;
}
/* Brouillon de réponse (touche B) : une consigne facultative, puis le workflow « Mail » fait rédiger la
   réponse par Haiku et la dépose en brouillon dans le fil Gmail. Une notification prévient quand elle est prête. */
let brouillonPour = null;
const LIEN_BROUILLONS_GMAIL = "https://mail.google.com/mail/u/0/#drafts";
function ouvrirBrouillon(m) {
  brouillonPour = m.id; rendre();
  const champ = document.querySelector(".form-brouillon input"); if (champ) champ.focus();
}
const TONS_STUDIO = [["neutre", "Neutre"], ["chaleureux", "Chaleureux"], ["formel", "Formel"], ["direct", "Direct"]];
const LONGUEURS_STUDIO = [["courte", "Courte"], ["moyenne", "Moyenne"], ["detaillee", "Détaillée"]];
const lireStudio = () => ({ ton: "neutre", longueur: "moyenne", ...lireJson("nexus-studio", {}) });
const lireAttenteBrouillons = () => lireJson("nexus-brouillons-attente", {});
/* Demande un brouillon (nouveau ou régénéré) : le workflow « Mail » le rédige, le dépose dans Gmail
   (en remplaçant l'ancien du même mail) puis relance le tableau de bord pour l'aperçu ici. Rien n'est envoyé. */
async function demanderBrouillon(m, o) {
  await lancerTache({ email_id: m.id, action: "brouillon", titre: JSON.stringify({ consigne: (o.consigne || "").replace(/\s+/g, " ").trim().slice(0, 500), ton: o.ton, longueur: o.longueur }) }, "mail.yml");
  const at = lireAttenteBrouillons(); at[m.id] = { t: Date.now(), a: m.de || m.a || "", objet: m.objet || "" }; garderJson("nexus-brouillons-attente", at);
  garderJson("nexus-studio", { ton: o.ton, longueur: o.longueur });
  if (!DEMO) guetter();
}
function choixStudio(o, rendreForm) {
  return el("div", { class: "studio-choix" },
    el("div", { class: "studio-ligne" }, el("span", { class: "studio-lib" }, "Ton"), segment(TONS_STUDIO, o.ton, (v) => { o.ton = v; rendreForm(); }, "Ton du brouillon")),
    el("div", { class: "studio-ligne" }, el("span", { class: "studio-lib" }, "Longueur"), segment(LONGUEURS_STUDIO, o.longueur, (v) => { o.longueur = v; rendreForm(); }, "Longueur du brouillon")));
}
function formBrouillon(m) {
  const o = { ...lireStudio(), consigne: "" };
  const boite = el("div", { class: "rangee mail studio-rangee", "data-mail": m.id });
  const fermer = () => { brouillonPour = null; rendre(); };
  const dessiner = () => {
    const consigne = el("input", { type: "text", name: "consigne", maxlength: "500", autocomplete: "off", value: o.consigne,
      placeholder: "Ce que tu veux répondre (facultatif) : « oui pour jeudi », « décline poliment »…", "aria-label": "Consigne pour le brouillon",
      oninput: (ev) => { o.consigne = ev.target.value; } });
    const f = el("form", { class: "edition-tache form-brouillon", onsubmit: async (ev) => {
        ev.preventDefault();
        f.querySelectorAll("input, button").forEach((x) => { x.disabled = true; });
        try {
          await demanderBrouillon(m, o);
          brouillonPour = null; rendre();
          avis("Brouillon en préparation pour " + m.de + " : il sera dans Gmail et dans le Studio d'ici 2 à 4 minutes.");
        } catch (e) {
          f.querySelectorAll("input, button").forEach((x) => { x.disabled = false; });
          avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true);
        }
      }, onkeydown: (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermer(); } } },
      el("span", { class: "secondaire", style: "grid-column:1/-1;margin:0" }, "Studio de réponse · " + m.de + " · " + m.objet),
      el("div", { style: "grid-column:1/-1" }, choixStudio(o, () => { dessiner(); boite.querySelector(".form-brouillon input[name=consigne]")?.focus(); })),
      consigne, el("span"), el("button", { class: "cmd", type: "submit" }, "RÉDIGER"), el("button", { class: "cmd", type: "button", onclick: fermer }, "ANNULER"),
      el("span", { class: "secondaire", style: "grid-column:1/-1;margin:0" }, "Rédigé par l'IA (Claude Haiku), déposé en brouillon dans Gmail. Rien n'est envoyé : tu relis et tu envoies toi-même."));
    boite.replaceChildren(el("span", { class: "losange plein" }), f, el("span"));
  };
  dessiner();
  return boite;
}
/* Studio de réponse : les brouillons rédigés (14 jours), leur texte modifiable, Régénérer avec un autre ton,
   les versions précédentes. Modifier ici remplace le texte du brouillon dans Gmail ; l'envoi reste dans Gmail. */
const studioEdits = {};
let studioRegen = null;
function carteStudio(d) {
  const brouillons = d.hermes.brouillons;
  const at = lireAttenteBrouillons();
  for (const [id, x] of Object.entries(at)) {
    const recu = (brouillons || []).find((b) => b.email_id === id && new Date(b.modifie || b.cree) > new Date(x.t));
    if (recu || Date.now() - x.t > 864e5) delete at[id];
  }
  garderJson("nexus-brouillons-attente", at);
  const attente = Object.entries(at).map(([id, x]) => el("div", { class: "studio-attente" },
    el("span", { class: "nt-etat inconnu" }, el("span", { class: "signe" }, "◌")),
    el("span", null, "En préparation : réponse à " + (x.a || "?") + " · " + x.objet + " (demandé " + ilYa(new Date(x.t).toISOString()) + ")"),
    Date.now() - x.t > 15 * 6e4 ? el("span", { class: "secondaire" }, " Toujours pas reçu : touche ACTUALISER, ou regarde dans Gmail.") : null));
  const fiche = (b) => {
    const ed = studioEdits[b.email_id] ?? b.texte;
    const zone = el("textarea", { class: "studio-texte", rows: "8", maxlength: "6000", "aria-label": "Texte du brouillon pour " + b.a,
      oninput: (ev) => { studioEdits[b.email_id] = ev.target.value; const btn = ev.target.closest(".studio-fiche").querySelector(".studio-garder"); if (btn) btn.disabled = ev.target.value.trim() === (b.texte || "").trim(); } }, ed);
    zone.value = ed;
    const garder = el("button", { type: "button", class: "nt-btn studio-garder", disabled: ed.trim() === (b.texte || "").trim() ? "" : null, onclick: async (ev) => {
      const bt = ev.currentTarget; bt.disabled = true;
      try {
        await lancerTache({ email_id: b.email_id, action: "brouillon_maj", titre: JSON.stringify({ texte: zone.value.slice(0, 6000) }) }, "mail.yml");
        b.texte = zone.value.trim(); b.edite = true; delete studioEdits[b.email_id];
        avis("Texte enregistré dans le brouillon Gmail. Rien n'est envoyé."); rendre();
      } catch (e) { bt.disabled = false; avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); }
    } }, "Enregistrer dans Gmail");
    const regen = studioRegen && studioRegen.id === b.email_id ? studioRegen : null;
    const blocRegen = regen ? el("div", { class: "studio-regen" }, choixStudio(regen.o, () => rendre()),
      el("input", { type: "text", maxlength: "500", value: regen.o.consigne || "", placeholder: "Nouvelle consigne (facultatif)", "aria-label": "Nouvelle consigne", oninput: (ev) => { regen.o.consigne = ev.target.value; } }),
      el("div", { class: "studio-actions" },
        el("button", { type: "button", class: "nt-btn", onclick: async (ev) => {
          ev.currentTarget.disabled = true;
          try { await demanderBrouillon({ id: b.email_id, a: b.a, objet: b.objet }, regen.o); studioRegen = null; avis("Nouvelle version demandée : l'ancien brouillon sera remplacé dans Gmail."); rendre(); }
          catch (e) { ev.currentTarget.disabled = false; avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); }
        } }, "Rédiger la nouvelle version"),
        el("button", { type: "button", class: "nt-lien", onclick: () => { studioRegen = null; rendre(); } }, "Annuler"))) : null;
    const nomTon = (TONS_STUDIO.find(([v]) => v === b.ton) || [0, "ton par défaut"])[1], nomLong = (LONGUEURS_STUDIO.find(([v]) => v === b.longueur) || [0, "longueur par défaut"])[1];
    return el("div", { class: "studio-fiche", "data-brouillon": b.email_id },
      el("div", { class: "studio-tete" }, el("strong", null, b.a || "?"), el("span", { class: "secondaire" }, " · " + (b.objet || "(sans objet)")),
        el("span", { class: "studio-meta" }, nomTon + " · " + nomLong + (b.edite ? " · modifié à la main" : "") + " · " + quand(b.modifie || b.cree))),
      b.consigne ? el("p", { class: "hx-note", style: "margin:4px 0" }, "Consigne : " + b.consigne) : null,
      zone,
      el("div", { class: "studio-actions" }, garder,
        el("button", { type: "button", class: "nt-btn", onclick: () => { studioRegen = { id: b.email_id, o: { ton: b.ton || lireStudio().ton, longueur: b.longueur || lireStudio().longueur, consigne: b.consigne || "" } }; rendre(); } }, "Régénérer"),
        lien(LIEN_BROUILLONS_GMAIL, { class: "nt-lien" }, "Relire et envoyer dans Gmail ↗")),
      blocRegen,
      (b.versions || []).length ? el("details", { class: "studio-versions" }, el("summary", null, b.versions.length + " version" + (b.versions.length > 1 ? "s" : "") + " précédente" + (b.versions.length > 1 ? "s" : "")),
        b.versions.map((v, i) => el("div", { class: "studio-version" },
          el("div", { class: "studio-meta" }, ((TONS_STUDIO.find(([x]) => x === v.ton) || [0, "ton par défaut"])[1]) + " · " + quand(v.cree)),
          el("pre", null, v.texte || ""),
          el("button", { type: "button", class: "nt-lien", onclick: () => { studioEdits[b.email_id] = v.texte || ""; rendre(); avis("Texte repris : enregistre-le dans Gmail pour remplacer le brouillon."); } }, "Reprendre ce texte")))) : null);
  };
  const corps = brouillons === undefined ? el("div", { class: "nt-vide" }, "Studio non disponible : données d'avant la mise à jour, touche ACTUALISER.")
    : !brouillons.length && !attente.length ? el("div", { class: "nt-vide" }, "Aucun brouillon sur 14 jours. Sur un mail : B ouvre le Studio (ton, longueur, consigne).")
    : el("div", null, attente, brouillons.map(fiche));
  return carte("hermes", "pheme", "Studio de réponse",
    el("div", { style: "font-size:12px;color:var(--nt-texte-3);margin-top:-4px" }, "Brouillons rédigés par l'IA · jamais envoyés sans toi"),
    corps,
    el("div", { class: "nt-carte-pied" }, el("span", { class: "nx-pied-info" }, "Source : brouillons Gmail créés depuis NEXUS"), el("span")));
}
/* Favoris (étoile Gmail) : l'état choisi ici s'affiche tout de suite, en attendant le prochain relevé. */
const lireFavoris = () => lireJson("nexus-mails-favoris", {});
function estFavori(m) { const f = lireFavoris()[m.id]; return f && Date.now() - f.t < 864e5 ? f.v : !!m.favori; }
async function basculerFavori(m, bouton) {
  if (bouton) bouton.disabled = true;
  const v = !estFavori(m);
  try { await lancerTache({ email_id: m.id, action: v ? "favori" : "non_favori", titre: "" }, "mail.yml"); }
  catch (e) { if (bouton) bouton.disabled = false; return avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); }
  const f = lireFavoris(); f[m.id] = { v, t: Date.now() };
  for (const [id, x] of Object.entries(f)) if (Date.now() - x.t > 864e5) delete f[id];
  garderJson("nexus-mails-favoris", f);
  avis(v ? "Ajouté aux favoris : " + m.objet : "Retiré des favoris : " + m.objet); rendre();
}
function taillePiece(o) { return o >= 1048576 ? (o / 1048576).toFixed(1).replace(".", ",") + " Mo" : o >= 1024 ? Math.round(o / 1024) + " Ko" : o > 0 ? o + " o" : "taille inconnue"; }
/* Boîte de réception (§5) : dossiers Réception / Archivés / Favoris, recherche dans les mails relevés,
   regroupement par fil, extrait et pièces jointes listées (nom et taille, jamais le contenu). */
function carteBoite(d) {
  const h = d.hermes, archives = h.archives;
  const tous = [...h.mails, ...(archives || []).filter((m) => !h.mails.some((x) => x.id === m.id))];
  const favoris = tous.filter(estFavori);
  const dossiers = [["boite", "Réception", h.mails.length], ["archive", "Archivés", archives ? archives.length : null], ["favoris", "Favoris", favoris.length || null]];
  if (!dossiers.some(([v]) => v === dossierMails)) dossierMails = "boite";
  const base = dossierMails === "boite" ? h.mails : dossierMails === "archive" ? (archives || []) : favoris;
  const libelles = {};
  for (const m of base) for (const l of m.libelles) libelles[l] = (libelles[l] || 0) + 1;
  const filtres = [["tous", "Tous", base.length], ["non-lus", "Non lus", base.filter((m) => m.non_lu).length],
    ...Object.entries(libelles).sort((a, b) => b[1] - a[1]).map(([l, n]) => ["l:" + l, l, n])];
  if (!filtres.some(([v]) => v === filtreMails)) filtreMails = "tous";
  const q = sansAccent(rechercheMails.trim().toLowerCase());
  const visibles = base.filter((m) => (filtreMails === "tous" || (filtreMails === "non-lus" ? m.non_lu : m.libelles.includes(filtreMails.slice(2))))
    && (!q || sansAccent([m.de, m.adresse, m.objet, m.extrait, ...(m.libelles || []), ...(m.pieces || []).map((p) => p.nom)].join(" ").toLowerCase()).includes(q)));
  // Regroupement par fil : le message le plus récent représente le fil, les autres s'ouvrent à la demande.
  const parFil = new Map();
  for (const m of [...visibles].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = m.fil || m.id; if (!parFil.has(k)) parFil.set(k, []); parFil.get(k).push(m);
  }
  const rangs = [];
  for (const [fil, ms] of parFil) {
    rangs.push({ m: ms[0], fil, n: ms.length });
    if (ms.length > 1 && filsOuverts.has(fil)) for (const x of ms.slice(1)) rangs.push({ m: x, fil, n: 0, suite: true });
  }
  const champ = el("input", { type: "search", class: "hx-recherche-mails", value: rechercheMails, placeholder: "Chercher (expéditeur, objet, extrait, libellé, pièce jointe)", "aria-label": "Chercher dans les mails",
    oninput: (ev) => { rechercheMails = ev.target.value; const pos = ev.target.selectionStart; rendre(); const c = document.querySelector(".hx-recherche-mails"); if (c) { c.focus(); c.setSelectionRange(pos, pos); } } });
  const indispo = dossierMails === "archive" && !archives;
  const vide = indispo ? "Archivés non disponibles : " + (archives === null ? "le dernier relevé Gmail a échoué pour ce dossier." : "données d'avant la mise à jour, touche ACTUALISER.")
    : q ? "Aucun mail ne correspond à « " + rechercheMails.trim() + " »." : filtreMails !== "tous" ? "Aucun mail dans ce filtre."
    : dossierMails === "favoris" ? "Aucun favori parmi les mails relevés (7 jours)." : dossierMails === "archive" ? "Aucun mail archivé sur 7 jours." : "Boîte vide sur 7 jours.";
  return carte("hermes", "hermes", "Boîte de réception",
    el("div", { class: "hx-barre" }, segment(dossiers, dossierMails, (v) => { dossierMails = v; filtreMails = "tous"; selection.index = -1; rendre(); }, "Dossier de mails")),
    el("div", { class: "hx-barre" }, segment(filtres, filtreMails, (v) => { filtreMails = v; selection.index = -1; rendre(); }, "Filtrer les mails")),
    champ,
    liste(rangs, vide, (r) => ligneMailBoite(r)),
    el("p", { class: "hx-note" }, "Sur un mail choisi : B brouillon de réponse dans Gmail, C ajouter à l'agenda, A en faire une tâche, U marquer lu, E archiver, ☆ favori. La recherche porte sur les mails relevés (7 jours), pas sur tout Gmail."),
    el("div", { class: "nt-carte-pied" }, el("span", { class: "nx-pied-info" }, "Source : Gmail · " + h.mails.length + " reçus" + (archives ? " · " + archives.length + " archivés" : "")),
      el("span", { class: "nt-etat " + (fraicheur().etat === "ok" ? "ok" : "alerte") }, el("span", { class: "signe" }, fraicheur().etat === "ok" ? "●" : "◐"), "Gmail " + sync(d))));
}
function ligneMailBoite(r) {
  const m = r.m, ligne = ligneMail(m, true);
  if (!m.id || ligne.querySelector("form, .edition-mail")) return ligne;
  if (r.suite) ligne.classList.add("suite-fil");
  const principal = ligne.querySelector(".principal");
  if (principal) {
    if (m.extrait) principal.append(el("span", { class: "extrait-mail" }, m.extrait));
    if ((m.pieces || []).length) principal.append(el("span", { class: "pieces-mail" }, m.pieces.map((p) =>
      el("span", { class: "piece", title: p.type || "" }, "📎 " + p.nom + " · " + taillePiece(p.taille)))));
  }
  const fin = ligne.querySelector(".fin-mail");
  if (fin) {
    const fav = estFavori(m);
    fin.prepend(el("button", { class: "favori-mail" + (fav ? " actif" : ""), type: "button", "aria-pressed": fav ? "true" : "false",
      "aria-label": (fav ? "Retirer des favoris : " : "Ajouter aux favoris : ") + m.objet, title: fav ? "Retirer des favoris" : "Ajouter aux favoris",
      onclick: (ev) => { ev.preventDefault(); basculerFavori(m, ev.currentTarget); } }, fav ? "★" : "☆"));
    if (r.n > 1) fin.prepend(el("button", { class: "fil-mail", type: "button", "aria-expanded": filsOuverts.has(r.fil) ? "true" : "false",
      "aria-label": r.n + " messages dans ce fil", onclick: () => { filsOuverts.has(r.fil) ? filsOuverts.delete(r.fil) : filsOuverts.add(r.fil); rendre(); } }, r.n + " msg"));
    if (m.dossier === "archive") ligne.querySelector('[data-action="archiver"]')?.remove();
  }
  return ligne;
}
function ligneMail(m, libelles) {
  if (brouillonPour && brouillonPour === m.id) return formBrouillon(m);
  if (agendaPour && agendaPour === m.id) return el("div", { class: "rangee mail", "data-mail": m.id }, el("span", { class: "losange plein" }),
    el("div", { class: "edition-mail" }, el("span", { class: "secondaire" }, "Agenda · d'après le mail de " + m.de),
      formEvenement({ titre: m.objet, email_id: m.id }, () => { agendaPour = null; rendre(); })), el("span"));
  const suivi = m.id && Object.values(lireAjoutees()).some((t) => t.mail === m.id);
  const boutons = m.id ? ACTIONS_MAIL.filter((a) => !(a.action === "lu" && !m.non_lu) && !(a.action === "tache" && suivi)).map((a) =>
    el("button", { class: "action-mail", type: "button", "data-action": a.action, title: a.titre + " (" + a.cle + ")", "aria-label": a.titre + " : " + m.objet,
      onclick: (ev) => { ev.preventDefault(); a.action === "brouillon" ? ouvrirBrouillon(m) : a.action === "agenda" ? ouvrirAgendaMail(m) : agirMail(m, a.action, ev.currentTarget); } },
      s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, s("path", { d: a.icone })))) : [];
  return el("div", { class: "rangee mail", "data-mail": m.id || "" },
    el("span", { class: "losange" + (m.non_lu ? " plein" : "") }),
    lien(m.lien, { class: "principal" }, el("strong", null, m.de), el("span", { class: "secondaire" }, m.objet),
      libelles ? m.libelles.map((l) => el("span", { class: "etiquette" }, l)) : null),
    el("span", { class: "fin-mail" }, el("span", { class: "actions-mail" }, boutons), el("span", { class: "temps" }, quand(m.date))),
    m.id ? el("button", { class: "plus-actions", type: "button", "aria-label": "Actions : " + m.objet, onclick: () => feuilleMail(m) }, "⋯") : null);
}
async function agirMail(m, action, bouton) {
  if (bouton && bouton.disabled) return;
  if (!m.id) return avis("Données d'avant la mise à jour : touche ACTUALISER, puis réessaie.", true);
  if (bouton) bouton.disabled = true;
  try {
    await lancerTache({ email_id: m.id, action, titre: action === "tache" ? (m.objet || "").slice(0, 200) : "" }, "mail.yml");
  } catch (e) {
    if (bouton) bouton.disabled = false;
    return avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true);
  }
  if (action === "tache") {
    const ajoutees = lireAjoutees();
    ajoutees[m.id] = { titre: m.objet || "(sans objet)", echeance: "", cree: Date.now(), lien: m.lien, mail: m.id };
    garderAjoutees(ajoutees);
    proposerAnnulation("Tâche créée : " + (m.objet || m.de), () => oublierTache(m.id, m.objet || m.de));
  } else {
    const faits = lireMails(); faits[m.id] = { ...(faits[m.id] || {}), [action]: true, t: Date.now() }; garderMails(faits);
    const etaitNonLu = m.non_lu;
    proposerAnnulation(action === "archiver" ? "Mail archivé : " + m.de : "Mail marqué comme lu : " + m.de, async () => {
      await lancerTache({ email_id: m.id, action: action === "archiver" ? "desarchiver" : "non_lu", titre: "" }, "mail.yml");
      const f = lireMails(); delete f[m.id]; garderMails(f);
      if (action === "archiver") { remettre(donnees.hermes.mails, m); donnees.hermes.mails.sort((a, b) => b.date.localeCompare(a.date)); }
      m.non_lu = etaitNonLu || action === "lu";
      donnees.hermes.non_lus = donnees.hermes.mails.filter((x) => x.non_lu).length;
      avis(action === "archiver" ? "Mail remis dans la boîte : " + m.de : "Mail marqué non lu : " + m.de);
    });
  }
  const garde = selection.index;
  appliquerFaites(donnees); rendre();
  if (garde < 0) return;
  // On reste sur le même mail (ou sur le suivant s'il vient d'être archivé), même si une tâche s'est ajoutée au-dessus.
  const ici = lignes().findIndex((r) => r.dataset.mail === m.id);
  choisirLigne(ici >= 0 ? ici : garde, false);
}
function agirMailChoisi(action) {
  const r = ligneChoisie(), b = r && r.querySelector(`button.action-mail[data-action="${action}"]`);
  if (b) b.click();
  else avis(!r ? "Choisis d'abord un mail avec J ou K." : !r.classList.contains("mail") ? "Cette ligne n'est pas un mail."
    : action === "lu" ? "Ce mail est déjà lu." : action === "tache" ? "Ce mail est déjà une tâche." : "Action indisponible sur ce mail.", true);
}
async function lancerTache(inputs, workflow = "tache.yml") {
  if (DEMO) return;
  if (!navigator.onLine) throw new Error("Hors connexion : l'action n'est pas partie. Réessaie quand le réseau sera revenu.");
  const a = donnees.actions;
  if (!a) throw new Error("Pour agir depuis la console, ajoute le jeton NEXUS_ACTIONS_TOKEN (étape 8 du guide).");
  const r = await fetch(`https://api.github.com/repos/${a.depot}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { authorization: "Bearer " + a.jeton, accept: "application/vnd.github+json", "content-type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs }),
  });
  if (!r.ok) throw new Error(r.status === 401 || r.status === 403 || r.status === 404
    ? "GitHub refuse le jeton : vérifie le secret NEXUS_ACTIONS_TOKEN." : "GitHub ne répond pas (" + r.status + "). Réessaie.");
}
async function oublierTache(id, titre) {
  await lancerTache({ email_id: id, action: "supprimer" });
  const a = lireAjoutees(); delete a[id]; garderAjoutees(a);
  donnees.hermes.taches = donnees.hermes.taches.filter((t) => t.id !== id);
  avis("Tâche retirée : " + titre);
}
async function ajouterTache(titre, echeance) {
  titre = (titre || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!titre) return false;
  const alea = crypto.getRandomValues(new Uint8Array(6));
  const id = "m" + Array.from(alea, (o) => o.toString(36).padStart(2, "0")).join("");
  try {
    await lancerTache({ email_id: id, titre, echeance: echeance || "" });
  } catch (e) {
    avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true);
    return false;
  }
  const ajoutees = lireAjoutees(); ajoutees[id] = { titre, echeance: echeance || "", cree: Date.now() }; garderAjoutees(ajoutees);
  appliquerAjoutees(donnees);
  proposerAnnulation("Tâche ajoutée : " + titre, () => oublierTache(id, titre));
  rendre();
  return true;
}
function formNouvelleTache() {
  const titre = el("input", { type: "text", name: "titre", placeholder: "Nouvelle tâche…", "aria-label": "Nouvelle tâche", autocomplete: "off", maxlength: "200" });
  const date = el("input", { type: "date", name: "echeance", "aria-label": "Échéance (facultative)", title: "Échéance (facultative)" });
  const bouton = el("button", { class: "cmd", type: "submit" }, "AJOUTER");
  const f = el("form", { class: "nouvelle-tache", onsubmit: async (ev) => {
    ev.preventDefault();
    if (!titre.value.trim() || bouton.disabled) return titre.focus();
    bouton.disabled = true;
    const ok = await ajouterTache(titre.value, date.value);
    bouton.disabled = false;
    if (ok) setTimeout(() => document.querySelector(".nouvelle-tache input")?.focus(), 50);
  } }, titre, date, bouton);
  titre.addEventListener("keydown", (ev) => { if (ev.key === "Escape") titre.blur(); });
  return f;
}
function allerSemaine() {
  decalageSemaine = 0;
  if (courant !== "chronos") aller("chronos"); else rendre();
  setTimeout(() => montrer("semaine")?.scrollIntoView({ block: "start", behavior: CALME ? "auto" : "smooth" }), 60);
}
function nouvelleTache() {
  const go = () => { const i = document.querySelector(".nouvelle-tache input"); if (i) { i.scrollIntoView({ block: "center" }); i.focus(); } };
  if (courant !== "nexus" && courant !== "hermes") { aller("hermes"); setTimeout(go, 60); } else go();
}
/* Notifications (Web Push) : l'appareil s'abonne avec la clé publique reçue dans les données chiffrées,
   puis le workflow « Notifications - abonnement » l'enregistre et envoie un message d'essai.
   Sur iPhone, il faut ouvrir NEXUS depuis l'icône de l'écran d'accueil (iOS 16.4 ou plus récent). */
const notifsPossibles = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const notifsActives = () => notifsPossibles() && Notification.permission === "granted" && lirePref("nexus-notifs", "0") === "1";
function majBoutonNotifs() {
  const b = $("bouton-notifs");
  if (!b) return;
  const n = notifsNonLues().length;
  b.setAttribute("aria-pressed", String(notifsActives()));
  $("libelle-notifs").textContent = "Notifications" + (n ? " · " + n + " non lue" + (n > 1 ? "s" : "") : notifsActives() ? "" : " · à activer");
}
/* Centre de notifications : les rappels réellement envoyés (historique tenu par le robot), leur origine,
   leur état, et ce qui est non lu sur cet appareil. Les règles d'envoi ne changent pas ici (7 h – 22 h). */
const ORIGINES_NOTIF = { briefing: ["Briefing", "hermes"], hermes: ["HERMÈS", "hermes"], chronos: ["CHRONOS", "chronos"], ploutos: ["PLOUTOS", "ploutos"], plusieurs: ["Plusieurs", "nexus"], nexus: ["NEXUS", "nexus"] };
const historiqueNotifs = () => (donnees && donnees.notifications && Array.isArray(donnees.notifications.historique)) ? donnees.notifications.historique : null;
function notifsNonLues() {
  const vues = lirePref("nexus-notifs-vues", ""), h = historiqueNotifs() || [];
  return h.filter((x) => !vues || new Date(x.quand) > new Date(vues));
}
let filtreNotifs = "toutes";
function ouvrirNotifs() {
  filtreNotifs = "toutes";
  const h = historiqueNotifs(), nonLues = new Set(notifsNonLues());
  const rendreCentre = () => {
    const liste = (h || []).filter((x) => filtreNotifs === "toutes" || nonLues.has(x));
    $("notifs-corps").replaceChildren(
      el("div", { class: "nf-tete" },
        el("span", { class: "nt-etat " + (notifsActives() ? "ok" : "inconnu") }, el("span", { class: "signe" }, notifsActives() ? "●" : "○"), notifsActives() ? "Actives sur cet appareil" : "Pas activées sur cet appareil"),
        notifsActives() ? null : el("button", { class: "nt-btn", type: "button", onclick: () => activerNotifs().then(rendreCentre) }, "Activer"),
        segment([["toutes", "Toutes", h ? h.length : null], ["non-lues", "Non lues", nonLues.size]], filtreNotifs, (v) => { filtreNotifs = v; rendreCentre(); }, "Filtre des notifications")),
      h == null ? el("div", { class: "nt-indispo" }, "L'historique des notifications arrive au prochain passage du tableau de bord.")
        : !liste.length ? el("div", { class: "nt-vide" }, filtreNotifs === "non-lues" ? "Tout est lu." : "Aucune notification envoyée pour l'instant.")
        : el("ul", { class: "nf-liste" }, liste.map((x) => {
          const [nom, mod] = ORIGINES_NOTIF[x.origine] || ORIGINES_NOTIF.nexus, ok = x.etat === "envoyee";
          const cible = (x.url || "").split("#")[1];
          return el("li", { class: nonLues.has(x) ? "non-lue" : "" },
            el("button", { type: "button", class: "nf-ligne", onclick: () => { fermerNotifs(); if (cible && MODULES.some((m) => m.id === cible)) aller(cible); } },
              el("span", { class: "nx-cat", style: `color:var(--nt-${mod})` }, nom),
              el("span", { class: "nf-texte" }, el("b", null, x.titre), el("span", { class: "nx-prive" }, x.corps)),
              el("span", { class: "nf-meta" }, quand(x.quand), el("br"),
                el("span", { class: "nt-etat " + (ok ? "ok" : "erreur") }, el("span", { class: "signe" }, ok ? "●" : "✕"), ok ? "envoyée à " + x.appareils + " appareil" + (x.appareils > 1 ? "s" : "") : "échec d'envoi"))));
        })));
  };
  rendreCentre();
  $("notifs-pied").textContent = "Envoyées par le robot NEXUS entre 7 h et 22 h, une seule fois par rappel. Historique des 60 derniers envois.";
  $("fenetre-notifs").hidden = false; $("notifs-fermer").focus();
}
/* Bilans transversaux (spec 4.12) : jour, mois, trimestre, année ou dates choisies. Seulement des chiffres vérifiés,
   chacun avec sa source ; ce qui n'existe pas pour la période est dit « non disponible », jamais 0. */
const PERIODES_BILAN = [["jour", "Aujourd'hui"], ["mois", "Ce mois"], ["trimestre", "Ce trimestre"], ["annee", "Cette année"], ["perso", "Dates choisies"]];
let bilanChoix = { periode: "mois", du: "", au: "" };
function bornesBilan(choix, auj) {
  const [a, m] = auj.split("-").map(Number), fin = (an, mo) => new Date(Date.UTC(an, mo, 0)).toISOString().slice(0, 10);
  if (choix.periode === "jour") return { du: auj, au: auj, nom: "aujourd'hui" };
  if (choix.periode === "mois") return { du: auj.slice(0, 8) + "01", au: fin(a, m), nom: fmtMoisAnnee(auj) };
  if (choix.periode === "trimestre") { const t = Math.floor((m - 1) / 3); return { du: `${a}-${String(t * 3 + 1).padStart(2, "0")}-01`, au: fin(a, t * 3 + 3), nom: (t + 1) + "e trimestre " + a }; }
  if (choix.periode === "annee") return { du: `${a}-01-01`, au: `${a}-12-31`, nom: "année " + a };
  const du = choix.du || auj, au = choix.au && choix.au >= du ? choix.au : du;
  return { du, au, nom: "du " + fmtJour.format(new Date(du + "T12:00:00")) + " au " + fmtJour.format(new Date(au + "T12:00:00")) };
}
function fmtMoisAnnee(iso) { return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso.slice(0, 7) + "-15T12:00:00Z")); }
function donneesBilan(d, du, au) {
  const dans = (iso) => iso && iso >= du && iso <= au, auj = jourParis(new Date());
  const fmtMin = (m) => Math.floor(m / 60) + " h " + String(Math.round(m % 60)).padStart(2, "0");
  const sections = [];
  // HERMÈS : tâches bouclées (30 derniers jours publiés), décisions et relances.
  const bil = d.hermes.bilan, recentes = (bil && bil.recentes) || [], depuisTaches = jourParis(new Date(Date.now() - 30 * 864e5));
  const decisions = lireJson("nexus-decisions", []).filter((x) => dans(x.date));
  sections.push({ module: "hermes", nom: "HERMÈS", lignes: [
    bil ? ["Tâches bouclées", du >= depuisTaches ? String(recentes.filter((t) => dans(t.fermee)).length) : recentes.filter((t) => dans(t.fermee)).length + " depuis le " + fmtJour.format(new Date(depuisTaches + "T12:00:00")),
      "Tâches suivies par le robot (30 derniers jours publiés)" + (du < depuisTaches ? " : période plus ancienne non disponible" : ""), () => aller("hermes")] : ["Tâches bouclées", null, "Bilan des tâches non publié"],
    ["Tâches ouvertes aujourd'hui", String(d.hermes.taches.length) + (d.hermes.taches.filter((t) => t.retard).length ? " dont " + d.hermes.taches.filter((t) => t.retard).length + " en retard" : ""), "État actuel, pas historique", () => aller("hermes")],
    ["Décisions notées", String(decisions.length), "Journal des décisions, sur cet appareil", () => { aller("hermes"); setTimeout(() => montrer("decisions")?.scrollIntoView({ block: "start" }), 60); }],
  ] });
  // CHRONOS : sessions focus, routines.
  const focus = lireJson("nexus-focus-historique", []).filter((s) => dans(jourParis(new Date(s.debut))));
  let prevu = 0, fait = 0;
  const routines = lireRoutines();
  for (let x = du; x <= au && x <= auj; x = decalerJour(x, 1)) for (const o of occurrencesRoutines(x, routines)) { if (o.etat === "annule" || o.etat === "reporte") continue; prevu++; if (o.etat === "fait") fait++; }
  sections.push({ module: "chronos", nom: "CHRONOS", lignes: [
    ["Sessions focus", focus.length ? focus.length + " · " + fmtMin(focus.reduce((t2, s) => t2 + (s.effective || 0), 0)) + " effectives" : "0", "Chronomètre focus, sur cet appareil (100 dernières)", () => { aller("chronos"); setTimeout(() => montrer("focus-sessions")?.scrollIntoView({ block: "start" }), 60); }],
    routines.length ? ["Routines réalisées", fait + " / " + prevu, "Prévu hors annulations et reports, sur cet appareil", () => { aller("chronos"); setTimeout(() => montrer("routines")?.scrollIntoView({ block: "start" }), 60); }] : ["Routines réalisées", null, "Aucune routine créée"],
    dans(auj) ? ["Rendez-vous aujourd'hui", String(d.chronos.aujourdhui.length), "Google Agenda " + sync(d), () => aller("chronos")] : null,
  ].filter(Boolean) });
  // ARÈS : calendrier Hevy (12 mois).
  const cal = d.ares && !d.ares.erreur && d.ares.calendrier;
  if (cal) {
    const jours = cal.jours.filter((j) => dans(j.date)), partiel = du < cal.depuis;
    const seances = jours.reduce((t2, j) => t2 + j.seances, 0);
    sections.push({ module: "ares", nom: "ARÈS", lignes: [
      ["Séances", String(seances) + (partiel ? " depuis le " + fmtJour.format(new Date(cal.depuis + "T12:00:00")) : ""), "Hevy " + sync(d) + (partiel ? " · historique lu à partir de cette date" : ""), () => aller("ares")],
      ["Temps d'entraînement", seances ? fmtMin(jours.reduce((t2, j) => t2 + (j.minutes || 0), 0)) : "—", "Hevy, durée des séances", () => aller("ares")],
      ["Volume soulevé", seances ? Math.round(jours.reduce((t2, j) => t2 + (j.volume || 0), 0)).toLocaleString("fr-FR") + " kg" : "—", "Hevy, charge × répétitions", () => aller("ares")],
    ] });
  } else sections.push({ module: "ares", nom: "ARÈS", lignes: [["Séances", null, d.ares && !d.ares.erreur ? "Historique Hevy pas encore publié" : "Hevy non connecté"]] });
  // PLOUTOS : seulement si le coffre est ouvert sur cet appareil.
  const pl = window.Ploutos && window.Ploutos.bilan ? window.Ploutos.bilan(du, au) : null;
  const eur = (c) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  sections.push({ module: "ploutos", nom: "PLOUTOS", lignes: pl ? [
    ["Dépenses", eur(pl.depenses), "Relevés importés, par date de débit" + (du < pl.depuis ? " · relevés à partir du " + fmtJour.format(new Date(pl.depuis + "T12:00:00")) : ""), () => { aller("ploutos"); setTimeout(() => window.Ploutos.voirPeriode(du, au), 80); }],
    ["Revenus", eur(pl.revenus) + (pl.salaire ? " dont salaire " + eur(pl.salaire) : ""), "Mêmes règles que PLOUTOS", () => { aller("ploutos"); setTimeout(() => window.Ploutos.voirPeriode(du, au), 80); }],
    ["Résultat", eur(pl.resultat), "Revenus − dépenses", null],
    ["Mis de côté", pl.misDeCote == null ? null : eur(pl.misDeCote), pl.misDeCote == null ? "Aucun relevé de compte d'épargne importé" : "Comptes d'épargne", null],
    pl.aVerifier ? ["À vérifier", String(pl.aVerifier) + " opération" + (pl.aVerifier > 1 ? "s" : ""), "Doublons possibles ou à valider", () => aller("ploutos")] : null,
  ].filter(Boolean) : [["Budget", null, "Non disponible : ouvre PLOUTOS une fois sur cet appareil pour déverrouiller le coffre", () => aller("ploutos")]] });
  // PHÉMÈ : lectures et bibliothèque (sur cet appareil).
  const lus = lireJson("nexus-lus", []).filter((x) => dans(jourParis(new Date(x.t))));
  const gardes = lireBiblio().filter((x) => x.ajoute ? dans(jourParis(new Date(x.ajoute))) : false);
  sections.push({ module: "pheme", nom: "PHÉMÈ", lignes: [
    ["Articles ouverts", String(lus.length), "Historique de lecture, sur cet appareil (100 derniers)", () => aller("pheme")],
    ["Articles gardés", String(gardes.length), "Bibliothèque, sur cet appareil", () => aller("pheme")],
  ] });
  return sections;
}
function ouvrirBilans() {
  const dessiner = () => {
    const auj = jourParis(new Date()), b = bornesBilan(bilanChoix, auj), sections = donneesBilan(donnees, b.du, b.au);
    $("bilans-corps").replaceChildren(
      el("div", { class: "bl-tete" },
        segment(PERIODES_BILAN, bilanChoix.periode, (v) => { bilanChoix.periode = v; if (v === "perso" && !bilanChoix.du) { bilanChoix.du = decalerJour(auj, -6); bilanChoix.au = auj; } dessiner(); }, "Période du bilan"),
        bilanChoix.periode === "perso" ? el("span", { class: "bl-dates" },
          el("input", { type: "date", value: b.du, "aria-label": "Du", onchange: (e) => { bilanChoix.du = e.target.value; dessiner(); } }),
          el("input", { type: "date", value: b.au, "aria-label": "Au", onchange: (e) => { bilanChoix.au = e.target.value; dessiner(); } })) : null),
      el("h3", { class: "bl-titre" }, "Bilan · " + b.nom),
      el("div", { class: "bl-grille" }, sections.map((sct) => el("section", { class: "bl-section", style: `--m:var(--nt-${sct.module})`, "aria-label": sct.nom },
        el("h4", null, sct.nom),
        el("dl", null, sct.lignes.map(([nom, valeur, source, aller_a]) => [
          el("dt", null, nom),
          el("dd", null, valeur == null ? el("span", { class: "bl-nd" }, "non disponible") : aller_a ? el("button", { type: "button", class: "nt-lien bl-valeur", title: "Voir dans le module", onclick: () => { fermerBilans(); aller_a(); } }, valeur) : el("span", { class: "bl-valeur" }, valeur),
            el("small", null, source))]).flat())))));
  };
  dessiner();
  $("fenetre-bilans").hidden = false; $("bilans-fermer").focus();
}
function fermerBilans() { $("fenetre-bilans").hidden = true; }
function fermerNotifs() {
  $("fenetre-notifs").hidden = true;
  const h = historiqueNotifs();
  if (h && h.length) garderPref("nexus-notifs-vues", h[0].quand);
  majBoutonNotifs();
}
async function activerNotifs() {
  if (!notifsPossibles()) {
    const ios = /iphone|ipad/i.test(navigator.userAgent);
    return avis(ios ? "Sur iPhone : ouvre NEXUS depuis son icône sur l'écran d'accueil (pas depuis Safari), puis réessaie." : "Ce navigateur ne gère pas les notifications.", true);
  }
  if (!donnees.notifications || !donnees.notifications.cle) return avis("Les notifications arrivent à la prochaine mise à jour des données (moins de 2 h).", true);
  try {
    if (await Notification.requestPermission() !== "granted") return avis("Notifications refusées. Autorise-les dans les réglages de l'appareil, puis réessaie.", true);
    const reg = await navigator.serviceWorker.ready;
    const cle = Uint8Array.from(atob(donnees.notifications.cle.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    let abo = await reg.pushManager.getSubscription();
    if (abo && abo.options && abo.options.applicationServerKey && new Uint8Array(abo.options.applicationServerKey).join() !== cle.join()) { await abo.unsubscribe(); abo = null; }
    abo = abo || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
    const appareil = /iphone/i.test(navigator.userAgent) ? "iPhone" : /ipad/i.test(navigator.userAgent) ? "iPad" : /android/i.test(navigator.userAgent) ? "Android" : /windows/i.test(navigator.userAgent) ? "PC Windows" : "Ordinateur";
    await lancerTache({ abonnement: JSON.stringify(abo), appareil }, "abonnement.yml");
    garderPref("nexus-notifs", "1"); majBoutonNotifs(); if (courant === "nexus") rendre();
    avis("C'est noté : une notification d'essai arrive dans une minute.");
  } catch (e) {
    avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message || "Impossible d'activer les notifications.", true);
  }
}
function avis(texte, erreur, annulable) {
  const a = $("avis");
  a.replaceChildren(texte);
  if (annulable) a.append(el("button", { class: "cmd annuler", type: "button", onclick: annuler }, "ANNULER", el("kbd", null, "Ctrl Z")));
  a.classList.toggle("erreur", !!erreur); a.hidden = false;
  clearTimeout(avis.minuteur); avis.minuteur = setTimeout(() => { a.hidden = true; }, annulable ? 9000 : 4200);
}
/* Annuler la dernière action (Ctrl+Z ou bouton ANNULER, pendant une dizaine de secondes) : la console
   lance l'action inverse (rouvrir, supprimer, désarchiver, marquer non lu, remettre l'ancienne échéance). */
const annulation = { faire: null, t: 0 };
function proposerAnnulation(texte, faire) { annulation.faire = faire; annulation.t = Date.now(); avis(texte, false, true); }
async function annuler() {
  const faire = annulation.faire;
  if (!faire || Date.now() - annulation.t > 12000) return avis("Rien à annuler.", true);
  annulation.faire = null;
  $("avis").hidden = true;
  try { await faire(); rendre(); }
  catch (e) { avis(e instanceof TypeError ? "Pas de connexion : rien n'a été annulé." : e.message, true); }
}
function remettre(liste, x) { if (!liste.some((y) => y.id === x.id)) liste.push(x); }
function trierTaches(d) { d.hermes.taches.sort((a, b) => (!a.echeance - !b.echeance) || (a.echeance || "").localeCompare(b.echeance || "")); }
async function cocher(t, bouton) {
  if (bouton.disabled) return;
  if (!t.id) return avis("Données d'avant la mise à jour : touche ACTUALISER, puis réessaie.", true);
  const rangee = bouton.closest(".rangee");
  bouton.disabled = true; rangee.classList.add("faite");
  try {
    await lancerTache({ email_id: t.id });
    const faites = lireFaites(); faites[t.id] = Date.now(); garderFaites(faites);
    proposerAnnulation("Tâche faite : " + t.titre, async () => {
      await lancerTache({ email_id: t.id, action: "rouvrir" });
      const f = lireFaites(); delete f[t.id]; garderFaites(f);
      remettre(donnees.hermes.taches, t); trierTaches(donnees);
      avis("Tâche rouverte : " + t.titre);
    });
    setTimeout(() => { appliquerFaites(donnees); rendre(); }, 700);
  } catch (e) {
    bouton.disabled = false; rangee.classList.remove("faite");
    avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true);
  }
}
/* HERMÈS en NOIR TECH : tes tâches à gauche (trois vues sur la même liste : Toutes, Aujourd'hui, Échéances),
   la boîte de réception à droite avec des filtres par libellé, puis le résumé du briefing et le bilan.
   Touche V : vue suivante. Pas d'IA ici en dehors de ce qui existait (brouillon B, tri du briefing). */
const VUES_TACHES = [["traiter", "À traiter"], ["toutes", "Toutes"], ["aujourdhui", "Aujourd'hui"], ["echeances", "Échéances"], ["priorites", "Priorités"], ["kanban", "Kanban"], ["calendrier", "Calendrier"], ["attente", "En attente"]];
/* Détails d'une tâche (spec 5.8) : description, durée estimée, catégorie, récurrence, statut, et l'historique
   tenu par olympe. Envoyé au workflow « Tâche faite » (action details) ; en attendant les nouvelles données,
   le changement est gardé sur l'appareil (nexus-details-taches) et appliqué. */
const STATUTS_TACHE = [["a_faire", "À faire"], ["en_cours", "En cours"], ["en_attente", "En attente"]];
const RECURRENCES_TACHE = [["", "Aucune"], ["quotidienne", "Chaque jour"], ["hebdomadaire", "Chaque semaine"], ["mensuelle", "Chaque mois"]];
const CHAMPS_DETAILS = ["description", "duree", "categorie", "recurrence", "statut"];
const valeurDetail = (t, k) => k === "statut" ? t.statut || "a_faire" : k === "duree" ? t.duree || null : t[k] || "";
function appliquerDetails(d) {
  const x = lireJson("nexus-details-taches", {});
  for (const [id, m] of Object.entries(x)) {
    const t = d.hermes.taches.find((y) => y.id === id);
    if (!t || Date.now() - m.t > 864e5 || Object.entries(m.d).every(([k, v]) => valeurDetail(t, k) === v)) { delete x[id]; continue; }
    Object.assign(t, m.d);
  }
  garderJson("nexus-details-taches", x);
}
async function changerDetails(t, changes, texte) {
  const avant = Object.fromEntries(Object.keys(changes).map((k) => [k, valeurDetail(t, k)]));
  if (Object.entries(changes).every(([k, v]) => avant[k] === v)) return true;
  if (changes.recurrence && !t.echeance) { avis("Une tâche récurrente a besoin d'une échéance : ajoute-la d'abord (M).", true); return false; }
  const envoyer = (v) => lancerTache({ email_id: t.id, action: "details", details: JSON.stringify(v) });
  const garder = (v) => { const x = lireJson("nexus-details-taches", {}); x[t.id] = { d: { ...((x[t.id] || {}).d || {}), ...v }, t: Date.now() }; garderJson("nexus-details-taches", x); Object.assign(t, v); };
  try { await envoyer(changes); } catch (e) { avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); return false; }
  garder(changes);
  proposerAnnulation(texte || "Tâche mise à jour : " + t.titre, async () => { await envoyer(avant); garder(avant); rendre(); });
  rendre();
  return true;
}
function ouvrirDetailsTache(t) {
  const fermer = () => { voile.remove(); };
  const desc = el("textarea", { maxlength: 500, rows: 3, "aria-label": "Description" }, t.description || "");
  const duree = el("input", { type: "number", min: 1, max: 1440, value: t.duree || "", "aria-label": "Durée estimée en minutes" });
  const cat = el("input", { type: "text", maxlength: 40, value: t.categorie || "", "aria-label": "Catégorie", list: "categories-taches" });
  const cats = [...new Set(donnees.hermes.taches.map((x) => x.categorie).filter(Boolean))].sort();
  const rec = el("select", { "aria-label": "Récurrence" }, RECURRENCES_TACHE.map(([v, n]) => el("option", { value: v, selected: (t.recurrence || "") === v }, n)));
  const statut = el("select", { "aria-label": "Statut" }, STATUTS_TACHE.map(([v, n]) => el("option", { value: v, selected: (t.statut || "a_faire") === v }, n)));
  const histo = (t.historique || []).slice().reverse();
  const f = el("form", { class: "td-form", onsubmit: async (ev) => {
      ev.preventDefault();
      const d = Number(duree.value);
      if (duree.value && !(Number.isInteger(d) && d >= 1 && d <= 1440)) return avis("Durée : un nombre entier de minutes, de 1 à 1440.", true);
      const changes = {};
      const v = { description: desc.value.replace(/\s+/g, " ").trim(), duree: duree.value ? d : null, categorie: cat.value.replace(/\s+/g, " ").trim(), recurrence: rec.value, statut: statut.value };
      for (const k of CHAMPS_DETAILS) if (v[k] !== valeurDetail(t, k)) changes[k] = v[k];
      if (await changerDetails(t, changes)) fermer();
    }, onkeydown: (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermer(); } } },
    el("label", null, "Description", desc),
    el("div", { class: "td-ligne" }, el("label", null, "Durée estimée (min)", duree), el("label", null, "Catégorie", cat, el("datalist", { id: "categories-taches" }, cats.map((c) => el("option", { value: c }))))),
    el("div", { class: "td-ligne" }, el("label", null, "Statut", statut), el("label", null, "Récurrence", rec)),
    el("p", { class: "td-note" }, t.echeance ? "Récurrence : quand tu coches la tâche, la suivante est créée avec l'échéance suivante." : "Pas d'échéance : la récurrence demande une date (M pour en ajouter une)."),
    el("div", { class: "td-boutons" }, el("button", { class: "nt-btn", type: "submit" }, "Enregistrer"), el("button", { class: "nt-lien", type: "button", onclick: fermer }, "Annuler")),
    el("h3", { class: "td-h" }, "Historique"),
    histo.length ? el("ul", { class: "td-histo" }, histo.map((h) => el("li", null, el("span", null, fmtJour.format(new Date(h.date + "T12:00:00"))), " ", h.quoi)))
      : el("p", { class: "td-note" }, "Rien de noté pour l'instant" + (t.creee ? " (créée le " + fmtJour.format(new Date(t.creee + "T12:00:00")) + ")" : "") + "."));
  const voile = el("div", { class: "voile", onclick: (ev) => { if (ev.target === voile) fermer(); } },
    el("div", { class: "fenetre", role: "dialog", "aria-modal": "true", "aria-label": "Détails : " + t.titre },
      el("div", { class: "fenetre-tete" }, el("b", null, "DÉTAILS DE LA TÂCHE"), el("button", { class: "cmd", type: "button", "aria-label": "Fermer", onclick: fermer }, "✕")),
      el("p", { class: "td-titre" }, t.titre, t.lien ? el("span", null, " · ", lien(t.lien, null, "mail source")) : null), f));
  document.body.append(voile);
  desc.focus();
}
function etiquettesTache(t) {
  const duree = (m) => m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : "");
  const x = [t.duree ? duree(t.duree) : null, t.categorie || null, t.recurrence ? (RECURRENCES_TACHE.find(([v]) => v === t.recurrence) || [, ""])[1].toLowerCase() : null,
    t.statut && t.statut !== "a_faire" ? STATUTS_TACHE.find(([v]) => v === t.statut)[1].toLowerCase() : null].filter(Boolean);
  return x.length ? " · " + x.join(" · ") : "";
}
function kanbanTaches(taches) {
  return el("div", null, el("div", { class: "hx-colonnes hx-kanban" }, STATUTS_TACHE.map(([v, nom], i) => {
    const ts = taches.filter((t) => (t.statut || "a_faire") === v);
    return el("div", { class: "hx-colonne", "data-statut": v, style: `--t:${["var(--nt-titane)", "var(--nt-hermes)", "var(--nt-alerte)"][i]}` },
      el("div", { class: "hx-colonne-tete" }, el("span", null, nom), el("span", { class: "n" }, String(ts.length))),
      ts.length ? el("ul", { class: "liste" }, ts.map((t) => el("li", { class: "hx-kb" }, ligneTache(t),
        el("div", { class: "hx-kb-actions" }, STATUTS_TACHE.filter(([w]) => w !== v).map(([w, n]) =>
          el("button", { type: "button", class: "nt-lien", onclick: () => changerDetails(t, { statut: w }, n + " : " + t.titre) }, "→ " + n)),
          el("button", { type: "button", class: "nt-lien", onclick: () => ouvrirDetailsTache(t) }, "Détails")))))
        : el("div", { class: "hx-vide" }, "Rien"));
  })), el("p", { class: "hx-note" }, "Le statut est le même dans toutes les vues. Une tâche cochée sort du tableau."));
}
let moisTaches = 0;
function calendrierTaches(taches) {
  const auj = jourParis(new Date()), base = new Date(auj.slice(0, 7) + "-01T12:00:00Z");
  base.setUTCMonth(base.getUTCMonth() + moisTaches);
  const ym = base.toISOString().slice(0, 7), premier = jourSemaine(ym + "-01"), nb = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  const parJour = {};
  for (const t of taches) if (t.echeance && t.echeance.startsWith(ym)) (parJour[t.echeance] ||= []).push(t);
  const sans = taches.filter((t) => !t.echeance), autres = taches.filter((t) => t.echeance && !t.echeance.startsWith(ym)).length;
  const cases = [];
  for (let i = 1; i < premier; i++) cases.push(el("div", { class: "hx-cal-case vide", "aria-hidden": "true" }));
  for (let j = 1; j <= nb; j++) {
    const iso = ym + "-" + String(j).padStart(2, "0"), ts = parJour[iso] || [];
    cases.push(el("div", { class: "hx-cal-case" + (iso === auj ? " aujourdhui" : "") + (iso < auj && ts.length ? " retard" : ""), "aria-label": fmtJourLong.format(new Date(iso + "T12:00:00")) + " : " + (ts.length ? ts.map((t) => t.titre).join(", ") : "rien") },
      el("span", { class: "hx-cal-n" }, String(j)),
      ts.map((t) => el("button", { type: "button", class: "hx-cal-t", title: t.titre + etiquettesTache(t), onclick: () => ouvrirDetailsTache(t) }, t.titre))));
  }
  const nomMois = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(base);
  const nav = (n) => { moisTaches = n; rendre(); };
  return el("div", null,
    el("div", { class: "hx-cal-nav" }, el("button", { type: "button", class: "nt-lien", onclick: () => nav(moisTaches - 1), "aria-label": "Mois précédent" }, "‹"),
      el("b", null, nomMois.replace(/^./, (c) => c.toUpperCase())), el("button", { type: "button", class: "nt-lien", onclick: () => nav(moisTaches + 1), "aria-label": "Mois suivant" }, "›"),
      moisTaches ? el("button", { type: "button", class: "nt-lien", onclick: () => nav(0) }, "Ce mois-ci") : null),
    el("div", { class: "hx-cal" }, ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."].map((j) => el("div", { class: "hx-cal-jour", "aria-hidden": "true" }, j)), cases),
    el("p", { class: "hx-note" }, (sans.length ? sans.length + " tâche" + (sans.length > 1 ? "s" : "") + " sans échéance (vue Toutes). " : "") + (autres ? autres + " avec une échéance un autre mois." : "")));
}
function attenteTaches(d, taches) {
  const ts = taches.filter((t) => t.statut === "en_attente"), fils = etatsAttente(d).filter((x) => x.statut !== "clos");
  return el("div", null,
    ts.length ? liste(ts, "", ligneTache) : el("div", { class: "nt-vide" }, "Aucune tâche en attente.", el("span", { class: "sous" }, "Passe une tâche en « En attente » dans ses détails ou dans le Kanban.")),
    el("p", { class: "hx-note" }, fils.length ? fils.length + " mail" + (fils.length > 1 ? "s" : "") + " envoyé" + (fils.length > 1 ? "s" : "") + " suivi" + (fils.length > 1 ? "s" : "") + " dans « En attente de » " : "Aucun mail suivi dans « En attente de ». ",
      el("button", { type: "button", class: "nt-lien", onclick: () => montrer("en-attente")?.scrollIntoView({ block: "start" }) }, "Voir")));
}

/* « À traiter » : une seule liste de ce qui demande une action maintenant, sans IA ni score.
   Règles affichées : tâche en retard ou pour aujourd'hui, relance de mail due, mail non lu, engagement dépassé. */
function aTraiter(d, duJour) {
  const h = d.hermes, relances = relancesDues(d), nonLus = h.mails.filter((m) => m.non_lu);
  const engs = lireEngagements().filter((e) => dansEspace(e.espace || "") && etatEngagement(e) === "depasse");
  const groupe = (id, nom, regle, items, rendu, vers) => items.length ? el("section", { class: "at-groupe", "data-groupe": id },
    el("div", { class: "at-tete" }, el("b", null, nom), el("span", { class: "n" }, String(items.length)), el("small", null, regle),
      vers ? el("button", { type: "button", class: "nt-lien", onclick: () => $(vers)?.scrollIntoView({ block: "start" }) }, "Ouvrir") : null),
    el("ul", { class: "liste" }, items.map((x) => el("li", null, rendu(x))))) : null;
  const g = [
    groupe("taches", "Tâches", "en retard ou pour aujourd'hui", duJour, ligneTache),
    groupe("relances", "Relances", "délai passé sans réponse (rien n'est envoyé)", relances, (x) => el("div", { class: "at-ligne" }, el("b", null, x.f.a), " · ", x.f.objet, el("small", null, " due depuis le " + fmtJour.format(new Date(x.relance + "T12:00:00")))), "en-attente"),
    groupe("mails", "Mails non lus", "boîte de réception, 7 derniers jours", nonLus, (m) => ligneMail(m, true)),
    groupe("engagements", "Engagements dépassés", "échéance passée, pas encore réalisés", engs, (e) => el("div", { class: "at-ligne" }, el("b", null, e.texte || "Engagement"), e.personne ? " · " + e.personne : null, e.echeance ? el("small", null, " échéance " + fmtJour.format(new Date(e.echeance + "T12:00:00"))) : null), "engagements"),
  ].filter(Boolean);
  return g.length ? el("div", { class: "at" }, g) : el("div", { class: "nt-vide" }, "Rien à traiter maintenant.", el("span", { class: "sous" }, "Ni tâche du jour, ni relance due, ni mail non lu."));
}
/* Filtres des vues de tâches : statut, catégorie, projet (gardés sur l'appareil). L'espace perso/pro reste
   le sélecteur général en haut de la console. */
const lireFiltresTaches = () => ({ statut: "", categorie: "", projet: "", ...lireJson("nexus-filtres-taches", {}) });
function filtrerTaches(taches) {
  const f = lireFiltresTaches(), projet = f.projet ? lireProjets().find((p) => p.id === f.projet) : null;
  return taches.filter((t) => (!f.statut || (t.statut || "a_faire") === f.statut) && (!f.categorie || t.categorie === f.categorie)
    && (!f.projet || (projet && (projet.taches || []).includes(t.id))));
}
function barreFiltresTaches(taches) {
  const f = lireFiltresTaches(), cats = [...new Set(taches.map((t) => t.categorie).filter(Boolean))].sort(), projets = lireProjets().filter((p) => dansEspace(p.espace || "") && p.statut !== "termine" && p.statut !== "abandonne");
  if (f.categorie && !cats.includes(f.categorie)) f.categorie = "";
  if (f.projet && !projets.some((p) => p.id === f.projet)) f.projet = "";
  const changer = (k) => (e) => { garderJson("nexus-filtres-taches", { ...lireFiltresTaches(), [k]: e.target.value }); selection.index = -1; rendre(); };
  const sel = (k, nom, opts) => el("select", { class: "hx-filtre", "aria-label": "Filtrer par " + nom, onchange: changer(k) },
    el("option", { value: "" }, nom + " : tous"), opts.map(([v, n]) => el("option", { value: v, selected: f[k] === v }, n)));
  const actifs = ["statut", "categorie", "projet"].filter((k) => f[k]).length;
  return el("div", { class: "hx-filtres" }, sel("statut", "Statut", STATUTS_TACHE), cats.length ? sel("categorie", "Catégorie", cats.map((c) => [c, c])) : null,
    projets.length ? sel("projet", "Projet", projets.map((p) => [p.id, p.nom])) : null,
    actifs ? el("button", { type: "button", class: "nt-lien", onclick: () => { garderJson("nexus-filtres-taches", {}); rendre(); } }, "Effacer les filtres") : null);
}

/* Matrice d'Eisenhower : « importante » est choisi par Louis (étoile, touche I), « urgente » vient de l'échéance
   (en retard, aujourd'hui ou demain). Le choix part dans etat/taches.json ; en attendant, il est gardé sur l'appareil. */
function lireImportantes() { try { return JSON.parse(localStorage.getItem("nexus-importantes") || "{}"); } catch { return {}; } }
function garderImportantes(x) { try { localStorage.setItem("nexus-importantes", JSON.stringify(x)); } catch {} }
function estImportante(t) {
  const o = lireImportantes()[t.id];
  return o && Date.now() - o.t < 864e5 ? o.v : !!t.importante;
}
const estUrgente = (t) => t.retard || (t.echeance && joursEntre(t.echeance) <= 1);
async function basculerImportante(t) {
  const vers = !estImportante(t);
  const envoyer = (v) => lancerTache({ email_id: t.id, action: v ? "importante" : "normale" });
  const garder = (v) => { const x = lireImportantes(); x[t.id] = { v, t: Date.now() }; garderImportantes(x); };
  try { await envoyer(vers); } catch (e) { return avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); }
  garder(vers);
  proposerAnnulation((vers ? "Importante : " : "Plus importante : ") + t.titre, async () => { await envoyer(!vers); garder(!vers); rendre(); });
  rendre();
}
function etoile(t) {
  const oui = estImportante(t);
  return el("button", { class: "hx-etoile" + (oui ? " oui" : ""), type: "button", "aria-pressed": String(oui), title: (oui ? "Retirer l'importance" : "Marquer importante") + " (I)",
    "aria-label": (oui ? "Retirer l'importance : " : "Marquer importante : ") + t.titre, onclick: () => basculerImportante(t) }, oui ? "★" : "☆");
}
function matriceTaches(taches) {
  const cases = [
    ["faire", "Faire maintenant", "Importante et urgente", (t) => estImportante(t) && estUrgente(t), "var(--nt-erreur)"],
    ["planifier", "Planifier", "Importante, pas urgente", (t) => estImportante(t) && !estUrgente(t), "var(--nt-hermes)"],
    ["expedier", "Expédier", "Urgente, peu importante", (t) => !estImportante(t) && estUrgente(t), "var(--nt-alerte)"],
    ["plus-tard", "Plus tard ou laisser", "Ni urgente ni importante", (t) => !estImportante(t) && !estUrgente(t), "var(--nt-titane)"],
  ];
  return el("div", null,
    el("div", { class: "hx-matrice" }, cases.map(([k, nom, sous, test, teinte]) => {
      const ts = taches.filter(test);
      return el("div", { class: "hx-quadrant", "data-quadrant": k, style: `--t:${teinte}` },
        el("div", { class: "hx-colonne-tete" }, el("span", null, nom, el("small", null, sous)), el("span", { class: "n" }, String(ts.length))),
        ts.length ? el("ul", { class: "liste" }, ts.map((t) => el("li", { class: "hx-mx" }, etoile(t), ligneTache(t)))) : el("div", { class: "hx-vide" }, "Rien"));
    })),
    el("p", { class: "hx-note" }, "Urgente : en retard, pour aujourd'hui ou pour demain. Importante : c'est toi qui choisis, avec l'étoile ou la touche I sur la tâche choisie."));
}
let vueTaches = "toutes", filtreMails = "tous", dossierMails = "boite", rechercheMails = "", filsOuverts = new Set();
function colonneTache(t) {
  if (t.retard) return "retard";
  if (!t.echeance) return "sans";
  const j = joursEntre(t.echeance);
  return j < 0 ? "retard" : j === 0 ? "aujourdhui" : j <= 7 ? "semaine" : "plus-tard";
}
function changerVueTaches(v) {
  vueTaches = v || VUES_TACHES[(VUES_TACHES.findIndex(([x]) => x === vueTaches) + 1) % VUES_TACHES.length][0];
  garderPref("nexus-vue-taches", vueTaches); selection.index = -1;
  if (courant !== "hermes") aller("hermes"); else rendre();
}
function segment(options, actif, choisir, libelle) {
  return el("div", { class: "hx-segment", role: "tablist", "aria-label": libelle }, options.map(([v, nom, n]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(v === actif), onclick: () => choisir(v) }, nom, n != null ? el("span", { class: "n" }, String(n)) : null)));
}
/* Onglets de HERMÈS et CHRONOS : « Vue d'ensemble » montre tout (comme avant) ; les autres onglets n'affichent
   qu'une partie. Gardé sur cet appareil (nexus-hermes-onglet, nexus-chronos-onglet). Une action qui mène à une
   section cachée revient d'abord à la vue d'ensemble (montrer). */
const ONGLETS_MODULE = { hermes: ["tout", "taches", "mails", "suivi", "projets", "contacts"], chronos: ["tout", "jour", "semaine", "calendrier", "temps"] };
const ongletModule = (m) => { const v = lirePref("nexus-" + m + "-onglet", "tout"); return ONGLETS_MODULE[m].includes(v) ? v : "tout"; };
function barreOngletsModule(m, onglets) {
  return el("div", { class: "hx-barre mo-onglets" }, segment(onglets, ongletModule(m), (v) => { garderPref("nexus-" + m + "-onglet", v); selection.index = -1; rendre(); scrollTo({ top: 0 }); }, "Sections de " + MODULES.find((x) => x.id === m).nom));
}
function montrer(id) {
  let n = $(id);
  if (!n && (courant === "hermes" || courant === "chronos") && ongletModule(courant) !== "tout") { garderPref("nexus-" + courant + "-onglet", "tout"); rendre(); n = $(id); }
  return n;
}
function montrerSel(sel) {
  let n = document.querySelector(sel);
  if (!n && (courant === "hermes" || courant === "chronos") && ongletModule(courant) !== "tout") { garderPref("nexus-" + courant + "-onglet", "tout"); rendre(); n = document.querySelector(sel); }
  return n;
}
function vueHermes(d) {
  const h0 = d.hermes;
  vueTaches = lirePref("nexus-vue-taches", vueTaches);
  const filtrees = vueTaches === "traiter" ? h0.taches : filtrerTaches(h0.taches), masquees = h0.taches.length - filtrees.length;
  const h = { ...h0, taches: filtrees };
  const par = { retard: [], aujourdhui: [], semaine: [], "plus-tard": [], sans: [] };
  for (const t of h.taches) par[colonneTache(t)].push(t);
  const duJour = [...par.retard, ...par.aujourdhui];

  let corpsTaches;
  if (vueTaches === "traiter") {
    corpsTaches = aTraiter(d, duJour);
  } else if (vueTaches === "echeances") {
    const cols = [["retard", "En retard", "var(--nt-erreur)"], ["aujourdhui", "Aujourd'hui", "var(--nt-chronos)"], ["semaine", "7 prochains jours", "var(--nt-hermes)"], ["plus-tard", "Plus tard ou sans date", "var(--nt-titane)"]];
    par["plus-tard"].push(...par.sans);
    corpsTaches = el("div", { class: "hx-colonnes" }, cols.map(([k, nom, teinte]) => el("div", { class: "hx-colonne", style: `--t:${teinte}` },
      el("div", { class: "hx-colonne-tete" }, el("span", null, nom), el("span", { class: "n" }, String(par[k].length))),
      par[k].length ? el("ul", { class: "liste" }, par[k].map((t) => el("li", null, ligneTache(t)))) : el("div", { class: "hx-vide" }, "Rien"))));
  } else if (vueTaches === "kanban") {
    corpsTaches = h.taches.length ? kanbanTaches(h.taches) : el("div", { class: "nt-vide" }, "Aucune tâche ouverte.");
  } else if (vueTaches === "calendrier") {
    corpsTaches = calendrierTaches(h.taches);
  } else if (vueTaches === "attente") {
    corpsTaches = attenteTaches(d, h.taches);
  } else if (vueTaches === "priorites") {
    corpsTaches = h.taches.length ? matriceTaches(h.taches) : el("div", { class: "nt-vide" }, "Aucune tâche ouverte.");
  } else if (vueTaches === "aujourdhui") {
    const reste = h.taches.length - duJour.length;
    corpsTaches = duJour.length ? liste(duJour, "", ligneTache)
      : el("div", { class: "nt-vide" }, "Rien pour aujourd'hui.", el("span", { class: "sous" }, reste ? reste + " tâche" + (reste > 1 ? "s" : "") + " pour plus tard : vue Échéances." : "Aucune tâche ouverte."));
  } else {
    corpsTaches = liste(h.taches, "Rien à traiter. Ajoute une tâche ci-dessus, ou elles arriveront avec le briefing du matin.", ligneTache);
  }
  const taches = carte("hermes", "taches", "Tâches",
    el("div", { class: "hx-barre" }, segment(VUES_TACHES.map(([v, nom]) => [v, nom, v === "traiter" ? duJour.length + relancesDues(d).length + h.mails.filter((m) => m.non_lu).length || null : v === "toutes" ? h.taches.length : v === "aujourdhui" ? duJour.length : v === "attente" ? h.taches.filter((t) => t.statut === "en_attente").length || null : null]), vueTaches, changerVueTaches, "Vue des tâches"),
      el("span", { class: "hx-astuce" }, el("kbd", null, "V"), " change de vue")),
    formNouvelleTache(), vueTaches === "traiter" ? null : barreFiltresTaches(h0.taches),
    masquees ? el("p", { class: "hx-note" }, masquees + " tâche" + (masquees > 1 ? "s" : "") + " masquée" + (masquees > 1 ? "s" : "") + " par les filtres.") : null, corpsTaches,
    el("p", { class: "hx-note" }, "Coche une tâche quand elle est faite : celles qui viennent d'un mail se ferment aussi dans Gmail. J/K pour choisir, X cocher, P repousser, M modifier."),
    el("p", { class: "aide-gestes" }, "Sur iPhone : balaie une tâche vers la droite pour la cocher, vers la gauche pour la repousser d'un jour. Sur un mail : droite archive, gauche en fait une tâche. Le bouton ⋯ montre toutes les actions."));

  const boite = carteBoite(d);
  const studio = el("div", { id: "studio-reponse" }, carteStudio(d));

  const mailsBriefing = d.briefing ? d.briefing.mails.filter((m) => m.genre !== "securite") : [];
  const briefing = carte("hermes", "pheme", "Résumé du briefing",
    el("div", { style: "font-size:12px;color:var(--nt-texte-3);margin-top:-4px" }, d.briefing ? "Préparé par l'IA · " + d.briefing.titre : "Aucun briefing reçu"),
    mailsBriefing.length ? el("ul", { class: "nt-liste" }, mailsBriefing.map((m) => el("li", null,
      el("span", { class: "nt-etat " + (m.genre === "action" ? "alerte" : "inconnu"), style: "margin-top:2px" }, el("span", { class: "signe" }, m.genre === "action" ? "◐" : "○")),
      el("div", { class: "principal" }, el("span", { class: "titre" }, el("b", { style: "font-weight:600" }, m.de), " · ", m.resume),
        /^rien/i.test(m.action) ? null : el("span", { class: "sous" }, "À faire : " + m.action)))))
      : el("div", { class: "nt-vide" }, "Rien d'important dans le dernier briefing."));

  const o = ongletModule("hermes"), voir = (...k) => o === "tout" || k.includes(o);
  const nbRelances = relancesDues(d).length;
  return el("div", { class: "hx" },
    barreOngletsModule("hermes", [["tout", "Vue d'ensemble"], ["taches", "Tâches", h.taches.length || null], ["mails", "Mails", h.non_lus || null], ["suivi", "Suivi", nbRelances || null], ["projets", "Projets"], ["contacts", "Contacts"]]),
    voir("taches", "mails") ? el("div", { class: "hx-grille" + (o === "tout" ? "" : " seul") }, voir("taches") ? taches : null, voir("mails") ? el("div", { class: "nx-colonne" }, boite, studio, briefing) : null) : null,
    voir("suivi") ? el("div", { class: "hx-grille hx-bas" }, el("div", { id: "en-attente" }, carteAttente(d)), el("div", { id: "decisions" }, carteDecisions())) : null,
    voir("suivi") ? el("div", { id: "engagements", style: "margin-top:18px" }, carteEngagements(d)) : null,
    voir("projets") ? el("div", { id: "projets", style: o === "tout" ? "margin-top:18px" : "" }, carteProjets(d)) : null,
    voir("contacts") ? el("div", { id: "contacts", style: o === "tout" ? "margin-top:18px" : "" }, carteContacts(d)) : null,
    voir("taches") && h.bilan ? el("div", { class: "s12", style: "margin-top:18px" }, panneau("Bilan des tâches", el("span", { class: "meta" }, h.bilan.faites_total + " BOUCLÉES AU TOTAL"), "", bilanTaches(h.bilan), analyseHermes(d))) : null);
}

/* « En attente de » (§5.11) : les conversations où j'attends une réponse. Les fils viennent de Gmail
   (en-têtes de mes messages envoyés, 30 jours) ; le suivi, le délai et les relances sont gardés sur cet appareil.
   Règles simples, sans IA : relance due quand le délai est passé depuis mon dernier message ou ma dernière relance.
   Rien n'est jamais envoyé automatiquement. */
const DELAIS_ATTENTE = [2, 3, 5, 7, 14];
let vueAttente = "suivies";
const lireAttente = () => lireJson("nexus-attente", {});
function ajouterJours(iso, n) { const x = new Date(iso.slice(0, 10) + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function etatsAttente(d) {
  const suivis = lireAttente(), fils = ((d.hermes.envoyes || {}).fils) || [];
  const parFil = Object.fromEntries(fils.map((f) => [f.fil, f]));
  return Object.entries(suivis).map(([fil, s]) => {
    const f = parFil[fil] || null, base = f ? f : s.instantane;
    const dernier = [jourParis(new Date(base.envoye)), ...(s.relances || [])].sort().pop();
    const relance = ajouterJours(dernier, s.delai || 3);
    const statut = s.clos ? "clos" : !f ? "hors-fenetre" : f.repondu && new Date(f.reponse) > new Date(base.envoye) ? "repondu" : joursEntre(relance) <= 0 ? "relancer" : "attente";
    return { fil, s, f: base, vu: !!f, relance, statut };
  }).sort((a, b) => a.relance.localeCompare(b.relance));
}
function relancesDues(d) { return d.hermes.envoyes ? etatsAttente(d).filter((x) => x.statut === "relancer") : []; }
function carteAttente(d) {
  const env = d.hermes.envoyes;
  const changer = (f) => { const x = lireAttente(); f(x); garderJson("nexus-attente", x); const z = $("en-attente"); if (z) z.replaceChildren(carteAttente(d)); };
  if (!env) return carte("hermes", "hermes", "En attente de", el("div", { class: "nt-vide" }, "Non disponible.",
    el("span", { class: "sous" }, "Les mails envoyés arrivent avec la prochaine mise à jour du tableau de bord.")));
  const etats = etatsAttente(d), suivis = lireAttente();
  const candidats = (env.fils || []).filter((f) => !f.repondu && !suivis[f.fil]);
  const ouverts = etats.filter((x) => x.statut !== "clos"), clos = etats.filter((x) => x.statut === "clos");
  const NOMS = { relancer: "À relancer", attente: "En attente", repondu: "Répondu", "hors-fenetre": "Hors fenêtre", clos: "Clos" };
  const SIGNES = { relancer: "◐", attente: "○", repondu: "●", "hors-fenetre": "?", clos: "✓" };
  const ligne = (x) => {
    const hist = ["envoyé " + fmtJour.format(new Date(x.f.envoye)), "suivi depuis " + fmtJour.format(new Date(x.s.suivi + "T12:00:00")),
      ...(x.s.relances || []).map((r) => "relancé " + fmtJour.format(new Date(r + "T12:00:00"))),
      x.statut === "repondu" && x.vu ? "réponse de " + (d.hermes.envoyes.fils.find((f) => f.fil === x.fil).de_reponse || "?") + " " + quand(d.hermes.envoyes.fils.find((f) => f.fil === x.fil).reponse) : null].filter(Boolean);
    return el("li", { class: "wa-ligne " + x.statut, "data-fil": x.fil },
      el("span", { class: "wa-statut" }, el("span", { "aria-hidden": "true" }, SIGNES[x.statut]), " ", NOMS[x.statut]),
      el("div", { class: "wa-corps" },
        el("b", null, x.f.a), el("span", { class: "wa-objet" }, x.f.objet),
        el("small", null, x.statut === "relancer" || x.statut === "attente" ? "Relance " + (joursEntre(x.relance) <= 0 ? "due depuis le " : "prévue le ") + fmtJour.format(new Date(x.relance + "T12:00:00")) + " · " : x.statut === "hors-fenetre" ? "Plus dans les 30 derniers jours lus : statut inconnu · " : "", hist.join(" · "))),
      el("div", { class: "wa-actions" },
        lien(x.f.lien, { class: "nt-lien" }, "Gmail"),
        x.statut === "clos" ? el("button", { type: "button", class: "nt-lien", onclick: () => changer((a) => { delete a[x.fil].clos; }) }, "Rouvrir")
          : [el("label", { class: "wa-delai" }, "Délai ", el("select", { "aria-label": "Délai de relance pour " + x.f.a, onchange: (e) => changer((a) => { a[x.fil].delai = +e.target.value; }) },
              DELAIS_ATTENTE.map((n) => el("option", { value: n, selected: (x.s.delai || 3) === n }, n + " j")))),
            x.statut === "repondu" ? null : el("button", { type: "button", class: "nt-lien", onclick: () => { changer((a) => { (a[x.fil].relances ||= []).push(jourParis(new Date())); }); avis("Relance notée. Prochaine dans " + (x.s.delai || 3) + " jours."); } }, "J'ai relancé"),
            el("button", { type: "button", class: "nt-lien", onclick: () => changer((a) => { a[x.fil].clos = jourParis(new Date()); }) }, "Clore")],
        el("button", { type: "button", class: "nt-lien", "aria-label": "Ne plus suivre " + x.f.a, onclick: () => changer((a) => { delete a[x.fil]; }) }, "✕")));
  };
  const corps = vueAttente === "sans-reponse"
    ? (candidats.length ? el("ul", { class: "wa-liste" }, candidats.map((f) => el("li", { class: "wa-ligne", "data-fil": f.fil },
        el("span", { class: "wa-statut" }, el("span", { "aria-hidden": "true" }, "○"), " ", "Sans réponse"),
        el("div", { class: "wa-corps" }, el("b", null, f.a), el("span", { class: "wa-objet" }, f.objet), el("small", null, "envoyé " + quand(f.envoye) + (f.messages > 1 ? " · " + f.messages + " messages dans le fil" : ""))),
        el("div", { class: "wa-actions" }, lien(f.lien, { class: "nt-lien" }, "Gmail"),
          el("button", { type: "button", class: "nt-btn", onclick: () => { changer((a) => { a[f.fil] = { suivi: jourParis(new Date()), delai: 3, relances: [], instantane: { a: f.a, objet: f.objet, envoye: f.envoye, lien: f.lien } }; }); avis("Conversation suivie : relance dans 3 jours sans réponse."); } }, "Suivre")))))
      : el("div", { class: "nt-vide" }, "Aucun envoi sans réponse à suivre."))
    : vueAttente === "clos" ? (clos.length ? el("ul", { class: "wa-liste" }, clos.map(ligne)) : el("div", { class: "nt-vide" }, "Aucune conversation close."))
    : (ouverts.length ? el("ul", { class: "wa-liste" }, ouverts.map(ligne)) : el("div", { class: "nt-vide" }, "Aucune conversation suivie.", el("span", { class: "sous" }, "Onglet « Sans réponse » : choisis celles où tu attends un retour.")));
  const dues = ouverts.filter((x) => x.statut === "relancer").length;
  return carte("hermes", "hermes", "En attente de",
    el("div", { class: "hx-barre" }, segment([["suivies", "Suivies", ouverts.length], ["sans-reponse", "Sans réponse", candidats.length], ["clos", "Clos", clos.length]], vueAttente,
      (v) => { vueAttente = v; const z = $("en-attente"); if (z) z.replaceChildren(carteAttente(d)); }, "Conversations en attente")),
    env.erreur ? el("p", { class: "hx-note" }, "Lecture des mails envoyés en échec (" + env.erreur + ") : liste incomplète.") : null,
    corps,
    el("p", { class: "hx-note" }, "Rien n'est envoyé automatiquement : la relance se fait dans Gmail. « Répondu » veut dire que le dernier message du fil n'est pas de toi."),
    piedInfo(dues ? dues + " relance" + (dues > 1 ? "s" : "") + " due" + (dues > 1 ? "s" : "") : "Mails envoyés sur 30 jours", "Gmail " + sync(d) + " · suivi sur cet appareil", fraicheur().etat === "ok" ? "ok" : "alerte"));
}

/* Projets (§5.10) : description, objectif, statut, échéance, jalons, sous-tâches avec dépendances, tâches HERMÈS liées,
   décisions liées (champ Projet du journal), historique et frise. Pas de pourcentage : seulement des comptes
   (jalons franchis, sous-tâches faites, bloquées). Gardé sur cet appareil (nexus-projets). */
const STATUTS_PROJET = [["actif", "Actif"], ["pause", "En pause"], ["termine", "Terminé"], ["abandonne", "Abandonné"]];
const lireProjets = () => lireJson("nexus-projets", []);
let projetOuvert = null, filtreProjets = "actifs", vueProjets = null;
/* Modèles de projets : jalons et sous-tâches placés en jours avant l'échéance (dépendances comprises).
   Modèles fournis + « Enregistrer comme modèle » depuis un projet (pref nexus-modeles-projets). Tout reste modifiable. */
const MODELES_PROJET = [
  { id: "m-candidature", nom: "Candidature (stage ou emploi)", jalons: [["Candidature envoyée", 21], ["Entretien", 7]], taches: [["CV mis à jour", 35, 28], ["Lettre de motivation", 30, 24, [0]], ["Recherche sur l'entreprise", 30, 22], ["Envoi de la candidature", 22, 21, [0, 1]], ["Relance", 14, 14, [3]], ["Préparation de l'entretien", 10, 8, [2]]] },
  { id: "m-examen", nom: "Examen ou partiel", jalons: [["Fin des fiches", 7], ["Examen", 0]], taches: [["Rassembler les cours", 28, 26], ["Fiches de révision", 25, 8, [0]], ["Exercices et annales", 14, 3, [1]], ["Révision finale", 3, 1, [2]]] },
  { id: "m-demenagement", nom: "Déménagement", jalons: [["Préavis donné", 60], ["Jour J", 0]], taches: [["Préavis au propriétaire", 62, 60], ["Devis déménageurs ou location", 45, 30], ["Cartons", 14, 1], ["Changements d'adresse", 10, 0, [0]], ["Résiliation et ouverture énergie, internet", 21, 7], ["État des lieux de sortie", 0, 0, [0]]] },
  { id: "m-voyage", nom: "Voyage", jalons: [["Réservations faites", 30], ["Départ", 0]], taches: [["Budget et dates", 60, 50], ["Transport", 50, 30, [0]], ["Logement", 50, 30, [0]], ["Papiers et assurance", 30, 10], ["Valise", 2, 1]] },
  { id: "m-lancement", nom: "Projet personnel (lancement)", jalons: [["Cadrage validé", 45], ["Lancement", 0]], taches: [["Objectif et périmètre", 60, 50], ["Plan et calendrier", 50, 45, [0]], ["Réalisation", 44, 10, [1]], ["Tests et retours", 10, 3, [2]], ["Mise en ligne ou présentation", 2, 0, [3]]] },
];
const lireModelesPerso = () => lireJson("nexus-modeles-projets", []);
const tousModelesProjet = () => [...MODELES_PROJET, ...lireModelesPerso().map((m) => ({ ...m, perso: true }))];
function appliquerModele(p, m) {
  const date = (j) => decalerJour(p.echeance, -j), base = Date.now().toString(36);
  p.jalons = m.jalons.map(([titre, j], i) => ({ id: "j" + base + i, titre, date: date(j), fait: false }));
  const ids = m.taches.map((_, i) => "s" + base + i);
  p.sousTaches = m.taches.map(([titre, d, f, apres], i) => ({ id: ids[i], titre, debut: date(d), echeance: date(f), fait: false, apres: (apres || []).map((k) => ids[k]).filter(Boolean) }));
  p.modele = m.nom;
}
function enregistrerModele(p) {
  const jours = (iso) => Math.max(0, Math.round((Date.parse(p.echeance) - Date.parse(iso)) / 864e5));
  const st = p.sousTaches || [];
  const m = { id: "mp" + Date.now().toString(36), nom: p.nom,
    jalons: (p.jalons || []).filter((j) => j.date).map((j) => [j.titre, jours(j.date)]),
    taches: st.map((x) => [x.titre, jours(x.debut || x.echeance || p.echeance), jours(x.echeance || p.echeance), (x.apres || []).map((id) => st.findIndex((y) => y.id === id)).filter((k) => k >= 0)]) };
  garderJson("nexus-modeles-projets", [...lireModelesPerso().filter((x) => x.nom !== m.nom), m].slice(-20));
  avis("Modèle enregistré : " + m.nom + " (dates relatives à l'échéance).");
}
/* Vue Gantt (spec 5.x) : une ligne par projet et par sous-tâche. Barre = début → échéance saisis ; sans début,
   seule l'échéance est marquée (jamais de durée inventée). Jalons en losange, dépendances listées, ligne d'aujourd'hui. */
function ganttProjets(projets) {
  const auj = jourParis(new Date());
  const dates = projets.flatMap((p) => [p.cree.slice(0, 10), p.echeance, ...(p.jalons || []).map((j) => j.date), ...(p.sousTaches || []).flatMap((x) => [x.debut, x.echeance])]).filter(Boolean);
  if (!projets.length) return el("div", { class: "nt-vide" }, "Aucun projet dans ce filtre.");
  if (dates.length < 2) return el("div", { class: "nt-vide" }, "Gantt non disponible : ajoute des dates (échéance, jalons, sous-tâches).");
  const d0 = [auj, ...dates].sort()[0], d1 = [auj, ...dates].sort().pop(), n = Math.max(1, (Date.parse(d1) - Date.parse(d0)) / 864e5);
  const pc = (iso) => ((Date.parse(iso) - Date.parse(d0)) / 864e5 / n * 100).toFixed(2) + "%";
  const larg = (a, b) => (Math.max(0.6, (Date.parse(b) - Date.parse(a)) / 864e5 / n * 100)).toFixed(2) + "%";
  const jl = (iso) => fmtJour.format(new Date(iso + "T12:00:00"));
  const lignes = [];
  const trait = () => auj >= d0 && auj <= d1 ? el("span", { class: "gt-trait-auj", style: `left:${pc(auj)}`, "aria-hidden": "true" }) : null;
  for (const p of projets) {
    const st = p.sousTaches || [];
    const debutP = [p.cree.slice(0, 10), ...st.map((x) => x.debut).filter(Boolean)].sort()[0];
    lignes.push(el("div", { class: "gt-ligne gt-projet", role: "row" },
      el("div", { class: "gt-nom", role: "rowheader" }, el("b", null, p.nom), el("small", null, STATUTS_PROJET.find(([v]) => v === p.statut)[1])),
      el("div", { class: "gt-piste", role: "cell" }, trait(),
        p.echeance ? el("span", { class: "gt-barre projet", style: `left:${pc(debutP)};width:${larg(debutP, p.echeance)}`, title: p.nom + " : du " + jl(debutP) + " au " + jl(p.echeance) }) : el("span", { class: "gt-sans" , style: `left:${pc(debutP)}` }, "échéance non fixée"),
        (p.jalons || []).filter((j) => j.date).map((j) => el("span", { class: "gt-jalon" + (j.fait ? " fait" : ""), style: `left:${pc(j.date)}`, title: "Jalon : " + j.titre + " · " + jl(j.date) }, el("span", { class: "nt-saut" }, "Jalon " + j.titre + " le " + jl(j.date)))))));
    for (const x of st) {
      const e = etatSousTache(x, st), avant = (x.apres || []).map((id) => (st.find((z) => z.id === id) || {}).titre).filter(Boolean);
      const texte = x.titre + (x.debut && x.echeance ? " : du " + jl(x.debut) + " au " + jl(x.echeance) : x.echeance ? " : échéance " + jl(x.echeance) + " (début non saisi)" : " : sans date") + (avant.length ? " · après " + avant.join(", ") : "");
      lignes.push(el("div", { class: "gt-ligne", role: "row" },
        el("div", { class: "gt-nom", role: "rowheader" }, el("span", null, x.titre), avant.length ? el("small", null, "après " + avant.join(", ")) : null),
        el("div", { class: "gt-piste", role: "cell", title: texte }, trait(),
          x.debut && x.echeance ? el("span", { class: "gt-barre " + e, style: `left:${pc(x.debut)};width:${larg(x.debut, x.echeance)}` })
            : x.echeance ? el("span", { class: "gt-point " + e, style: `left:${pc(x.echeance)}` }) : el("span", { class: "gt-sans" }, "sans date"),
          el("span", { class: "nt-saut" }, texte + (e === "fait" ? ", faite" : e === "bloquee" ? ", bloquée" : "")))));
    }
  }
  return el("div", { class: "gt", role: "table", "aria-label": "Gantt des projets du " + jl(d0) + " au " + jl(d1) },
    el("div", { class: "gt-ligne gt-entete", role: "row" }, el("div", { class: "gt-nom", role: "columnheader" }, "Projet / sous-tâche"),
      el("div", { class: "gt-piste", role: "columnheader" }, el("span", { class: "gt-borne", style: "left:0" }, jl(d0)), el("span", { class: "gt-borne fin", style: "right:0" }, jl(d1)),
        auj >= d0 && auj <= d1 && parseFloat(pc(auj)) > 12 && parseFloat(pc(auj)) < 88 ? el("span", { class: "gt-auj", style: `left:${pc(auj)}` }, "auj.") : null)),
    lignes,
    el("p", { class: "hx-note" }, "Barre = début et échéance saisis ; point = échéance seule (début non saisi, aucune durée devinée). Losange = jalon. Rouge = bloquée par une sous-tâche non faite."));
}
function etatSousTache(st, toutes) {
  if (st.fait) return "fait";
  const bloquantes = (st.apres || []).map((id) => toutes.find((x) => x.id === id)).filter((x) => x && !x.fait);
  return bloquantes.length ? "bloquee" : "a-faire";
}
function frisesProjet(p) {
  const items = [...(p.jalons || []).filter((j) => j.date).map((j) => ({ date: j.date, titre: j.titre, type: "jalon", fait: j.fait })),
    ...(p.sousTaches || []).filter((x) => x.echeance).map((x) => ({ date: x.echeance, titre: x.titre, type: "tache", fait: x.fait, etat: etatSousTache(x, p.sousTaches) }))];
  if (p.echeance) items.push({ date: p.echeance, titre: "Échéance du projet", type: "fin" });
  if (!items.length) return null;
  const auj = jourParis(new Date()), debut = [p.cree.slice(0, 10), auj, ...items.map((x) => x.date)].sort()[0], fin = [auj, ...items.map((x) => x.date)].sort().pop();
  const W = 1000, G = 14, n = Math.max(1, (Date.parse(fin) - Date.parse(debut)) / 864e5), X = (iso) => G + (Date.parse(iso) - Date.parse(debut)) / 864e5 / n * (W - 2 * G);
  const lignes = items.sort((a, b) => a.date.localeCompare(b.date));
  const H = 30 + lignes.length * 22;
  return s("svg", { viewBox: `0 0 ${W} ${H}`, class: "pj-frise", role: "img", "aria-label": "Frise du projet : " + lignes.map((x) => x.titre + " le " + fmtJour.format(new Date(x.date + "T12:00:00"))).join(", ") },
    s("line", { x1: G, x2: W - G, y1: 14, y2: 14, stroke: "var(--nt-bord)" }),
    s("line", { x1: X(auj), x2: X(auj), y1: 6, y2: H, stroke: "var(--nt-erreur)", "stroke-width": 1, "stroke-dasharray": "3 3", opacity: .55 }),
    s("text", { x: X(auj) + 4, y: 10, fill: "var(--nt-erreur)", style: "font:500 9px var(--nt-mono)" }, "AUJ."),
    s("text", { x: G, y: 10, fill: "var(--nt-texte-3)", style: "font:500 9px var(--nt-mono)" }, fmtJour.format(new Date(debut + "T12:00:00"))),
    lignes.map((x, i) => {
      const y = 32 + i * 22, cx = X(x.date), couleur = x.type === "fin" ? "var(--nt-texte)" : x.fait ? "var(--nt-ok)" : x.etat === "bloquee" ? "var(--nt-erreur)" : "var(--nt-hermes)";
      return s("g", null,
        s("line", { x1: cx, x2: cx, y1: 10, y2: 18, stroke: couleur }),
        x.type === "jalon" || x.type === "fin" ? s("path", { d: `M${cx} ${y - 6} l6 6 -6 6 -6 -6z`, fill: x.fait || x.type === "fin" ? couleur : "none", stroke: couleur }) : s("circle", { cx, cy: y, r: 4.5, fill: x.fait ? couleur : "none", stroke: couleur }),
        s("text", { x: cx > W * .7 ? cx - 10 : cx + 10, y: y + 4, "text-anchor": cx > W * .7 ? "end" : "start", fill: "var(--nt-texte-2)", style: "font:400 12px var(--nt-police)", "paint-order": "stroke", stroke: "var(--nt-graphite)", "stroke-width": 4 },
          x.titre + " · " + fmtJour.format(new Date(x.date + "T12:00:00")) + (x.etat === "bloquee" ? " · bloquée" : "")));
    }));
}
function carteProjets(d) {
  if (!vueProjets) vueProjets = lirePref("nexus-projets-vue", "liste") === "gantt" ? "gantt" : "liste";
  const projets = lireProjets(), auj = jourParis(new Date());
  const redessiner = () => { const z = $("projets"); if (z) z.replaceChildren(carteProjets(d)); };
  const modifier = (id, f, trace) => {
    const l = lireProjets(), p = l.find((x) => x.id === id); if (!p) return;
    f(p); if (trace) (p.historique ||= []).unshift({ t: new Date().toISOString(), texte: trace }); p.modifie = new Date().toISOString();
    garderJson("nexus-projets", l); redessiner();
  };
  const decisions = lireJson("nexus-decisions", []);
  const visibles = projets.filter((p) => dansEspace(p.espace || "")).filter((p) => filtreProjets === "tous" || (filtreProjets === "actifs" ? ["actif", "pause"].includes(p.statut) : ["termine", "abandonne"].includes(p.statut)));
  const nom = el("input", { type: "text", maxlength: 80, placeholder: "Nom du nouveau projet", "aria-label": "Nom du projet" });
  const echeance = el("input", { type: "date", "aria-label": "Échéance du projet" });
  const modeles = tousModelesProjet();
  const modele = el("select", { class: "hx-filtre", "aria-label": "Modèle de projet" }, el("option", { value: "" }, "Projet vide"), modeles.map((m) => el("option", { value: m.id }, (m.perso ? "Mon modèle · " : "Modèle · ") + m.nom)));
  const form = el("form", { class: "pj-nouveau", onsubmit: (e) => {
    e.preventDefault();
    const m = modeles.find((x) => x.id === modele.value);
    if (!nom.value.trim() && !m) return;
    if (m && !echeance.value) return avis("Un modèle place les jalons et sous-tâches avant l'échéance : indique l'échéance du projet.", true);
    const p = { id: "pj" + Date.now().toString(36), nom: nom.value.trim() || m.nom, description: "", objectif: "", statut: "actif", echeance: echeance.value || null,
      jalons: [], sousTaches: [], taches: [], cree: new Date().toISOString(), historique: [{ t: new Date().toISOString(), texte: m ? "Projet créé depuis le modèle « " + m.nom + " »" : "Projet créé" }], espace: espaceActif() === "tout" ? "" : espaceActif() };
    if (m) appliquerModele(p, m);
    garderJson("nexus-projets", [...lireProjets(), p]); projetOuvert = p.id; redessiner(); avis("Projet créé : " + p.nom + (m ? " (" + p.jalons.length + " jalons, " + p.sousTaches.length + " sous-tâches à ajuster)" : "") + ".");
  } }, nom, echeance, modele, el("button", { class: "nt-btn", type: "submit" }, "Créer"));
  const resume = (p) => {
    const st = p.sousTaches || [], bloquees = st.filter((x) => etatSousTache(x, st) === "bloquee").length, j = p.jalons || [];
    const prochain = j.filter((x) => !x.fait && x.date).sort((a, b) => a.date.localeCompare(b.date))[0];
    return [j.length ? j.filter((x) => x.fait).length + " / " + j.length + " jalons franchis" : "aucun jalon",
      st.length ? st.filter((x) => x.fait).length + " / " + st.length + " sous-tâches faites" : null,
      bloquees ? bloquees + " bloquée" + (bloquees > 1 ? "s" : "") : null,
      prochain ? "prochain jalon : " + prochain.titre + " " + fmtJour.format(new Date(prochain.date + "T12:00:00")) : null,
      p.echeance ? (p.echeance < auj && !["termine", "abandonne"].includes(p.statut) ? "échéance dépassée " : "échéance ") + fmtJour.format(new Date(p.echeance + "T12:00:00")) : null].filter(Boolean).join(" · ");
  };
  const detail = (p) => {
    const st = p.sousTaches || [];
    const champ = (cle, libelle, multi) => el(multi ? "textarea" : "input", { class: "pj-champ", "aria-label": libelle, placeholder: libelle, rows: multi ? 2 : null, value: multi ? null : p[cle] || "",
      onchange: (e) => modifier(p.id, (x) => { x[cle] = e.target.value.trim(); }, libelle + " modifié") }, multi ? p[cle] || "" : null);
    const jTitre = el("input", { type: "text", maxlength: 80, placeholder: "Nouveau jalon", "aria-label": "Titre du jalon" }), jDate = el("input", { type: "date", "aria-label": "Date du jalon" });
    const sTitre = el("input", { type: "text", maxlength: 100, placeholder: "Nouvelle sous-tâche", "aria-label": "Titre de la sous-tâche" }), sDebut = el("input", { type: "date", "aria-label": "Début de la sous-tâche (facultatif)", title: "Début (facultatif, pour le Gantt)" }), sDate = el("input", { type: "date", "aria-label": "Échéance de la sous-tâche" });
    const sApres = el("select", { "aria-label": "Bloquée par" }, el("option", { value: "" }, "sans dépendance"), st.map((x) => el("option", { value: x.id }, "après : " + x.titre)));
    const liees = decisions.filter((x) => x.projet && sansAccent(x.projet) === sansAccent(p.nom));
    const tachesHermes = d.hermes.taches;
    return el("div", { class: "pj-detail" },
      el("div", { class: "pj-champs" },
        el("label", null, "Statut ", el("select", { "aria-label": "Statut", onchange: (e) => modifier(p.id, (x) => { x.statut = e.target.value; }, "Statut : " + STATUTS_PROJET.find(([v]) => v === e.target.value)[1]) },
          STATUTS_PROJET.map(([v, n]) => el("option", { value: v, selected: p.statut === v }, n)))),
        el("label", null, "Échéance ", el("input", { type: "date", value: p.echeance || "", "aria-label": "Échéance", onchange: (e) => modifier(p.id, (x) => { x.echeance = e.target.value || null; }, "Échéance modifiée") })),
        el("label", null, "Espace ", el("select", { "aria-label": "Espace du projet", onchange: (e) => modifier(p.id, (x) => { x.espace = e.target.value; }, "Espace : " + BADGE_ESPACE[e.target.value]) },
          Object.entries(BADGE_ESPACE).map(([v, n]) => el("option", { value: v, selected: (p.espace || "") === v }, n)))),
        champ("objectif", "Objectif"), champ("description", "Description", true), champ("contacts", "Contacts"), champ("liens", "Mails, documents (liens)")),
      frisesProjet(p),
      el("div", { class: "pj-colonnes" },
        el("section", { "aria-label": "Jalons" }, el("h4", null, "Jalons"),
          (p.jalons || []).length ? el("ul", { class: "pj-liste" }, p.jalons.map((j) => el("li", { class: j.fait ? "fait" : "" },
            el("input", { type: "checkbox", checked: !!j.fait, "aria-label": "Jalon franchi : " + j.titre, onchange: (e) => modifier(p.id, (x) => { x.jalons.find((y) => y.id === j.id).fait = e.target.checked; }, (e.target.checked ? "Jalon franchi : " : "Jalon rouvert : ") + j.titre) }),
            el("span", null, j.titre, j.date ? el("small", null, fmtJour.format(new Date(j.date + "T12:00:00"))) : null),
            el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer le jalon " + j.titre, onclick: () => modifier(p.id, (x) => { x.jalons = x.jalons.filter((y) => y.id !== j.id); }, "Jalon retiré : " + j.titre) }, "✕")))) : el("p", { class: "pj-vide" }, "Aucun jalon."),
          el("form", { class: "pj-ajout", onsubmit: (e) => { e.preventDefault(); if (!jTitre.value.trim()) return; modifier(p.id, (x) => { (x.jalons ||= []).push({ id: "j" + Date.now().toString(36), titre: jTitre.value.trim(), date: jDate.value || null, fait: false }); }, "Jalon ajouté : " + jTitre.value.trim()); } },
            jTitre, jDate, el("button", { type: "submit", class: "nt-lien" }, "+ Jalon"))),
        el("section", { "aria-label": "Sous-tâches" }, el("h4", null, "Sous-tâches"),
          st.length ? el("ul", { class: "pj-liste" }, st.map((x) => { const e = etatSousTache(x, st); return el("li", { class: e },
            el("input", { type: "checkbox", checked: !!x.fait, disabled: e === "bloquee", "aria-label": "Sous-tâche faite : " + x.titre, onchange: (ev) => modifier(p.id, (y) => { y.sousTaches.find((z) => z.id === x.id).fait = ev.target.checked; }, (ev.target.checked ? "Sous-tâche faite : " : "Sous-tâche rouverte : ") + x.titre) }),
            el("span", null, x.titre, el("small", null, [x.echeance ? fmtJour.format(new Date(x.echeance + "T12:00:00")) : null, e === "bloquee" ? "bloquée par " + x.apres.map((id) => (st.find((z) => z.id === id) || {}).titre).filter(Boolean).join(", ") : null].filter(Boolean).join(" · "))),
            el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer la sous-tâche " + x.titre, onclick: () => modifier(p.id, (y) => { y.sousTaches = y.sousTaches.filter((z) => z.id !== x.id).map((z) => ({ ...z, apres: (z.apres || []).filter((a) => a !== x.id) })); }, "Sous-tâche retirée : " + x.titre) }, "✕")); })) : el("p", { class: "pj-vide" }, "Aucune sous-tâche."),
          el("form", { class: "pj-ajout", onsubmit: (e) => { e.preventDefault(); if (!sTitre.value.trim()) return; modifier(p.id, (x) => { if (sDebut.value && sDate.value && sDebut.value > sDate.value) return avis("Le début doit précéder l'échéance.", true); (x.sousTaches ||= []).push({ id: "s" + Date.now().toString(36), titre: sTitre.value.trim(), debut: sDebut.value || null, echeance: sDate.value || null, fait: false, apres: sApres.value ? [sApres.value] : [] }); }, "Sous-tâche ajoutée : " + sTitre.value.trim()); } },
            sTitre, sDebut, sDate, sApres, el("button", { type: "submit", class: "nt-lien" }, "+ Sous-tâche"))),
        el("section", { "aria-label": "Liens" }, el("h4", null, "Tâches HERMÈS liées"),
          el("ul", { class: "pj-liste" }, (p.taches || []).map((id) => { const t2 = tachesHermes.find((x) => x.id === id); return el("li", null, el("span", null, t2 ? t2.titre : "Tâche close ou introuvable", t2 && t2.quand ? el("small", null, t2.quand) : null),
            el("button", { type: "button", class: "nt-lien", "aria-label": "Délier", onclick: () => modifier(p.id, (x) => { x.taches = x.taches.filter((y) => y !== id); }, "Tâche déliée") }, "✕")); })),
          tachesHermes.filter((x) => !(p.taches || []).includes(x.id)).length ? el("select", { class: "pj-champ", "aria-label": "Lier une tâche", onchange: (e) => { const id = e.target.value; if (id) modifier(p.id, (x) => { (x.taches ||= []).push(id); }, "Tâche liée : " + tachesHermes.find((y) => y.id === id).titre); } },
            el("option", { value: "" }, "Lier une tâche ouverte…"), tachesHermes.filter((x) => !(p.taches || []).includes(x.id)).map((x) => el("option", { value: x.id }, x.titre))) : null,
          el("h4", null, "Décisions"),
          liees.length ? el("ul", { class: "pj-liste" }, liees.map((x) => el("li", null, el("span", null, x.titre, el("small", null, fmtJour.format(new Date(x.date + "T12:00:00"))))))) : el("p", { class: "pj-vide" }, "Aucune : indique « " + p.nom + " » dans le champ Projet d'une décision."),
          el("h4", null, "Historique"),
          el("ul", { class: "pj-hist" }, (p.historique || []).slice(0, 8).map((h2) => el("li", null, quand(h2.t) + " · " + h2.texte))))),
      el("div", { class: "pj-pied" }, p.echeance ? el("button", { type: "button", class: "nt-lien", onclick: () => { enregistrerModele(p); redessiner(); } }, "Enregistrer comme modèle") : null, el("button", { type: "button", class: "nt-lien danger", onclick: () => { if (lireProjets().some((x) => x.id === p.id)) { garderJson("nexus-projets", lireProjets().filter((x) => x.id !== p.id)); projetOuvert = null; redessiner(); avis("Projet supprimé."); } } }, "Supprimer le projet")));
  };
  return carte("hermes", "taches", "Projets",
    el("div", { class: "hx-barre" }, segment([["actifs", "En cours", projets.filter((p) => ["actif", "pause"].includes(p.statut)).length], ["clos", "Clos", projets.filter((p) => ["termine", "abandonne"].includes(p.statut)).length], ["tous", "Tout", projets.length]],
      filtreProjets, (v) => { filtreProjets = v; redessiner(); }, "Filtre des projets"),
      segment([["liste", "Liste"], ["gantt", "Gantt"]], vueProjets, (v) => { vueProjets = v; garderPref("nexus-projets-vue", v); redessiner(); }, "Vue des projets"), form),
    vueProjets === "gantt" ? ganttProjets(visibles) : null,
    vueProjets === "gantt" ? null : visibles.length ? el("ul", { class: "pj-projets" }, visibles.map((p) => el("li", { class: "pj-projet" + (projetOuvert === p.id ? " ouvert" : ""), "data-projet": p.id },
      el("button", { type: "button", class: "pj-tete", "aria-expanded": String(projetOuvert === p.id), onclick: () => { projetOuvert = projetOuvert === p.id ? null : p.id; redessiner(); } },
        el("b", null, p.nom), el("span", { class: "pj-statut " + p.statut }, STATUTS_PROJET.find(([v]) => v === p.statut)[1]), el("small", null, resume(p))),
      projetOuvert === p.id ? detail(p) : null)))
      : el("div", { class: "nt-vide" }, projets.length ? "Aucun projet dans ce filtre." : "Aucun projet.", el("span", { class: "sous" }, projets.length ? "" : "Crée un projet pour suivre ses jalons, sous-tâches et décisions, ou pars d'un modèle.")),
    piedInfo(projets.length + " projet" + (projets.length > 1 ? "s" : ""), "Sur cet appareil", "inconnu"));
}

/* Journal des décisions (§5.15) : saisi à la main, modifiable, gardé sur cet appareil. */
const lireDecisions = () => lireJson("nexus-decisions", []);
let decisionEditee = null;
const CHAMPS_DECISION = [["contexte", "Contexte"], ["participants", "Participants"], ["alternatives", "Alternatives considérées"], ["justification", "Justification"],
  ["mails", "Mails sources (liens)"], ["projet", "Projet"], ["suivi", "Actions de suivi"]];
function carteDecisions() {
  const toutes = lireDecisions().sort((a, b) => b.date.localeCompare(a.date));
  const redessiner = () => { const z = $("decisions"); if (z) z.replaceChildren(carteDecisions()); };
  const enCours = decisionEditee ? toutes.find((x) => x.id === decisionEditee) : null;
  const v = enCours || {};
  const ch = {
    titre: el("input", { type: "text", name: "titre", required: true, maxlength: 120, placeholder: "Intitulé de la décision", "aria-label": "Intitulé", value: v.titre || "" }),
    retenue: el("input", { type: "text", name: "retenue", maxlength: 200, placeholder: "Décision retenue", "aria-label": "Décision retenue", value: v.retenue || "" }),
    date: el("input", { type: "date", name: "date", required: true, "aria-label": "Date", value: v.date || jourParis(new Date()) }),
    reevaluation: el("input", { type: "date", name: "reevaluation", "aria-label": "Réévaluer le", value: v.reevaluation || "" }),
  };
  const zones = Object.fromEntries(CHAMPS_DECISION.map(([k, n]) => [k, el("textarea", { name: k, rows: k === "contexte" || k === "justification" ? 2 : 1, "aria-label": n, placeholder: n }, v[k] || "")]));
  const form = el("form", { class: "dl-form", onsubmit: (e) => {
    e.preventDefault(); if (!ch.titre.value.trim()) return;
    const l = lireDecisions(), x = { id: enCours ? enCours.id : "d" + Date.now().toString(36), titre: ch.titre.value.trim(), retenue: ch.retenue.value.trim(),
      date: ch.date.value, reevaluation: ch.reevaluation.value || null, ...Object.fromEntries(CHAMPS_DECISION.map(([k]) => [k, zones[k].value.trim()])) };
    if (enCours) { x.cree = enCours.cree; x.modifiee = new Date().toISOString(); l.splice(l.findIndex((y) => y.id === enCours.id), 1, x); } else { x.cree = new Date().toISOString(); l.push(x); }
    garderJson("nexus-decisions", l); decisionEditee = null; redessiner(); avis(enCours ? "Décision modifiée." : "Décision ajoutée au journal.");
  } },
    el("div", { class: "dl-ligne" }, ch.titre, ch.date),
    ch.retenue,
    el("details", { open: !!enCours }, el("summary", null, "Contexte, alternatives, suivi…"),
      el("div", { class: "dl-details" }, CHAMPS_DECISION.map(([k]) => zones[k]), el("label", { class: "dl-reeval" }, "Réévaluer le ", ch.reevaluation))),
    el("div", { class: "dl-boutons" }, el("button", { class: "nt-btn", type: "submit" }, enCours ? "Enregistrer" : "Ajouter"),
      enCours ? el("button", { class: "nt-lien", type: "button", onclick: () => { decisionEditee = null; redessiner(); } }, "Annuler") : null));
  return carte("hermes", "taches", "Journal des décisions", form,
    toutes.length ? el("ul", { class: "dl-liste" }, toutes.map((x) => {
      const reev = x.reevaluation ? joursEntre(x.reevaluation) : null;
      return el("li", null,
        el("details", null,
          el("summary", null, el("span", { class: "dl-date" }, fmtJour.format(new Date(x.date + "T12:00:00"))), el("b", null, x.titre),
            reev !== null && reev <= 0 ? el("span", { class: "dl-reev" }, "◐ À réévaluer") : reev !== null ? el("span", { class: "dl-prevue" }, "réévaluation " + fmtJour.format(new Date(x.reevaluation + "T12:00:00"))) : null),
          el("dl", null, [["retenue", "Retenue"], ...CHAMPS_DECISION].filter(([k]) => x[k]).map(([k, n]) => [el("dt", null, n),
            el("dd", null, k === "mails" ? x[k].split(/\s+/).filter(Boolean).map((u) => /^https:\/\//.test(u) ? lien(u, { class: "nt-lien" }, "Mail source") : u + " ") : x[k])]).flat()),
          el("div", { class: "dl-boutons" },
            el("button", { class: "nt-lien", type: "button", onclick: () => { decisionEditee = x.id; redessiner(); setTimeout(() => document.querySelector("#decisions input[name=titre]")?.focus(), 0); } }, "Modifier"),
            el("button", { class: "nt-lien", type: "button", onclick: () => { garderJson("nexus-decisions", lireDecisions().filter((y) => y.id !== x.id)); redessiner(); avis("Décision supprimée."); } }, "Supprimer"),
            x.modifiee ? el("small", null, "modifiée " + quand(x.modifiee)) : null)));
    })) : el("div", { class: "nt-vide" }, "Aucune décision notée.", el("span", { class: "sous" }, "Note ce qui a été décidé, pourquoi et quand y revenir.")),
    piedInfo(toutes.length + " décision" + (toutes.length > 1 ? "s" : ""), "Sur cet appareil", "inconnu"));
}

/* Engagements (§5.12) : ce que j'ai promis et ce qu'on m'a promis. Saisis à la main, éventuellement depuis un mail
   (alors « potentiel » tant que je ne l'ai pas validé). Dépassé = échéance passée sans être réalisé. Aucune détection
   automatique dans le texte des mails : seulement ce que je note. Gardé sur cet appareil (nexus-engagements). */
const lireEngagements = () => lireJson("nexus-engagements", []);
let vueEngagements = "moi", engagementEdite = null;
function etatEngagement(x, auj = jourParis(new Date())) {
  if (x.statut === "realise") return "realise";
  if (x.echeance && x.echeance < auj) return "depasse";
  return x.statut === "potentiel" ? "potentiel" : "confirme";
}
const NOMS_ENGAGEMENT = { potentiel: "Potentiel", confirme: "Confirmé", realise: "Réalisé", depasse: "Dépassé" };
function sourcesMail(d) {
  const h = d.hermes, out = [];
  for (const m of h.mails || []) out.push({ cle: "m:" + m.id, nom: m.de, adresse: m.adresse || null, objet: m.objet, lien: m.lien, sens: "reçu" });
  for (const f of ((h.envoyes || {}).fils) || []) out.push({ cle: "f:" + f.fil, nom: f.a, adresse: f.a_adresse || null, objet: f.objet, lien: f.lien, sens: "envoyé" });
  return out;
}
function carteEngagements(d) {
  const tous = lireEngagements(), auj = jourParis(new Date());
  const redessiner = () => { const z = $("engagements"); if (z) z.replaceChildren(carteEngagements(d)); };
  const modifier = (id, f, trace) => { const l = lireEngagements(), x = l.find((y) => y.id === id); if (!x) return; f(x); (x.historique ||= []).push({ t: new Date().toISOString(), texte: trace }); garderJson("nexus-engagements", l); redessiner(); };
  const filtres = { moi: (x) => x.qui === "moi" && etatEngagement(x, auj) !== "realise", eux: (x) => x.qui === "eux" && etatEngagement(x, auj) !== "realise",
    potentiel: (x) => etatEngagement(x, auj) === "potentiel", depasse: (x) => etatEngagement(x, auj) === "depasse", realise: (x) => etatEngagement(x, auj) === "realise" };
  const visibles = tous.filter((x) => dansEspace(x.espace || "")).filter(filtres[vueEngagements]).sort((a, b) => (a.echeance || "9999").localeCompare(b.echeance || "9999"));
  const v = engagementEdite ? tous.find((x) => x.id === engagementEdite) || {} : {};
  const sources = sourcesMail(d);
  const texte = el("input", { type: "text", maxlength: 160, required: true, placeholder: "Engagement (ex. envoyer le devis)", "aria-label": "Engagement", value: v.texte || "" });
  const qui = el("select", { "aria-label": "Qui s'engage" }, el("option", { value: "moi", selected: v.qui !== "eux" }, "Moi"), el("option", { value: "eux", selected: v.qui === "eux" }, "Mon interlocuteur"));
  const personne = el("input", { type: "text", maxlength: 80, placeholder: "Envers / de qui", "aria-label": "Personne", value: v.personne || "" });
  const echeance = el("input", { type: "date", "aria-label": "Échéance", value: v.echeance || "" });
  const statut = el("select", { "aria-label": "Statut" }, el("option", { value: "confirme", selected: v.statut !== "potentiel" }, "Confirmé"), el("option", { value: "potentiel", selected: v.statut === "potentiel" }, "Potentiel (à valider)"));
  const source = el("select", { "aria-label": "Mail source", onchange: (e) => { const s2 = sources.find((x) => x.cle === e.target.value); if (s2) { if (!personne.value) personne.value = s2.nom; statut.value = "potentiel"; } } },
    el("option", { value: "" }, "Sans mail source"), sources.map((s2) => el("option", { value: s2.cle, selected: v.source && v.source.cle === s2.cle }, (s2.sens === "reçu" ? "De " : "À ") + s2.nom + " · " + s2.objet)));
  const form = el("form", { class: "eg-form", onsubmit: (e) => {
    e.preventDefault(); if (!texte.value.trim()) return;
    const s2 = sources.find((x) => x.cle === source.value) || (v.source && v.source.cle === source.value ? v.source : null);
    const x = { texte: texte.value.trim(), qui: qui.value, personne: personne.value.trim(), adresse: s2 ? s2.adresse : v.adresse || (/@/.test(personne.value) ? personne.value.trim().toLowerCase() : null),
      echeance: echeance.value || null, statut: statut.value, source: s2 ? { cle: s2.cle, objet: s2.objet, lien: s2.lien, nom: s2.nom } : null };
    if (engagementEdite) modifier(engagementEdite, (y) => Object.assign(y, x), "Modifié");
    else { garderJson("nexus-engagements", [...lireEngagements(), { id: "e" + Date.now().toString(36), cree: new Date().toISOString(), espace: espaceActif() === "tout" ? "" : espaceActif(), historique: [{ t: new Date().toISOString(), texte: "Noté" + (x.source ? " depuis un mail" : "") }], ...x }]); redessiner(); }
    avis(engagementEdite ? "Engagement modifié." : "Engagement noté."); engagementEdite = null; redessiner();
  } }, el("div", { class: "eg-ligne" }, texte, qui), el("div", { class: "eg-ligne" }, personne, echeance, statut), source,
    el("div", { class: "dl-boutons" }, el("button", { class: "nt-btn", type: "submit" }, engagementEdite ? "Enregistrer" : "Noter"),
      engagementEdite ? el("button", { class: "nt-lien", type: "button", onclick: () => { engagementEdite = null; redessiner(); } }, "Annuler") : null));
  const n = (k) => tous.filter((x) => dansEspace(x.espace || "")).filter(filtres[k]).length;
  return carte("hermes", "taches", "Engagements",
    el("div", { class: "hx-barre" }, segment([["moi", "Mes engagements", n("moi")], ["eux", "Leurs engagements", n("eux")], ["potentiel", "Potentiels", n("potentiel")], ["depasse", "Dépassés", n("depasse")], ["realise", "Réalisés", n("realise")]],
      vueEngagements, (x) => { vueEngagements = x; redessiner(); }, "Filtre des engagements")),
    form,
    visibles.length ? el("ul", { class: "eg-liste" }, visibles.map((x) => { const e = etatEngagement(x, auj); return el("li", { class: "eg " + e, "data-engagement": x.id },
      el("span", { class: "eg-statut" }, NOMS_ENGAGEMENT[e]),
      el("div", { class: "eg-corps" }, el("b", null, x.texte),
        el("small", null, [x.qui === "moi" ? "moi → " + (x.personne || "?") : (x.personne || "?") + " → moi", x.echeance ? (e === "depasse" ? "échéance dépassée " : "échéance ") + fmtJour.format(new Date(x.echeance + "T12:00:00")) : "sans échéance",
          x.source ? "mail : " + x.source.objet : null].filter(Boolean).join(" · "))),
      el("div", { class: "wa-actions" }, badgeEspace(x.espace || "", (v) => modifier(x.id, (y) => { y.espace = v; }, "Espace : " + BADGE_ESPACE[v]), "l'engagement " + x.texte),
        x.source && x.source.lien ? lien(x.source.lien, { class: "nt-lien" }, "Gmail") : null,
        x.statut === "potentiel" ? el("button", { type: "button", class: "nt-lien", onclick: () => { modifier(x.id, (y) => { y.statut = "confirme"; }, "Validé"); avis("Engagement validé."); } }, "Valider") : null,
        x.statut !== "realise" ? el("button", { type: "button", class: "nt-lien", onclick: () => { modifier(x.id, (y) => { y.statut = "realise"; y.realise = jourParis(new Date()); }, "Réalisé"); avis("Engagement réalisé."); } }, "Réalisé")
          : el("button", { type: "button", class: "nt-lien", onclick: () => modifier(x.id, (y) => { y.statut = "confirme"; delete y.realise; }, "Rouvert") }, "Rouvrir"),
        el("button", { type: "button", class: "nt-lien", onclick: () => { engagementEdite = x.id; redessiner(); setTimeout(() => document.querySelector("#engagements .eg-form input")?.focus(), 0); } }, "Modifier"),
        el("button", { type: "button", class: "nt-lien", "aria-label": "Supprimer l'engagement " + x.texte, onclick: () => { garderJson("nexus-engagements", lireEngagements().filter((y) => y.id !== x.id)); redessiner(); avis("Engagement supprimé."); } }, "✕"))); }))
      : el("div", { class: "nt-vide" }, tous.length ? "Rien dans ce filtre." : "Aucun engagement noté.", el("span", { class: "sous" }, tous.length ? "" : "Note ce que tu as promis et ce qu'on t'a promis, avec une échéance.")),
    el("p", { class: "hx-note" }, "Aucune détection automatique : un engagement noté depuis un mail reste « potentiel » tant que tu ne l'as pas validé."),
    piedInfo(n("depasse") ? n("depasse") + " dépassé" + (n("depasse") > 1 ? "s" : "") : tous.length + " engagement" + (tous.length > 1 ? "s" : ""), "Sur cet appareil", n("depasse") ? "alerte" : "inconnu"));
}

/* Contacts (§5.13) : une fiche par personne, à partir des adresses vues dans les données (mails reçus 3 jours,
   envoyés 30 jours, invités d'agenda) et des fiches enregistrées sur cet appareil (nexus-contacts).
   Moteur sans IA dans contacts-moteur.js. Espace perso / pro choisi à la main, jamais deviné ;
   les doublons sont proposés, fusionnés seulement après confirmation, et la fusion s'annule. */
const lireContacts = () => lireJson("nexus-contacts", { fiches: [], pasDoublons: [], ignorees: [] });
let contactsChoix = { espace: "tous", recherche: "", ouvert: null, edition: false, nouveau: false, fusion: null, suppression: null };
// Aperçu avant fusion : ce qui sera gardé, ce qui sera réuni.
function apercuFusion(x, confirmer, annuler) {
  const a = x.a, b = x.b, adresses = [...new Set([...a.adresses, ...b.adresses])];
  return el("div", { class: "ct-apercu", role: "group", "aria-label": "Aperçu de la fusion" },
    el("p", null, "Après fusion : ", el("b", null, a.nom), " · " + adresses.join(", ")),
    el("ul", null, el("li", null, "Entreprise : " + (a.entreprise || b.entreprise || "non renseignée")), el("li", null, "Espace : " + ESPACES_CONTACT[a.espace || b.espace || ""]),
      el("li", null, "Historique : " + (a.echanges.length + b.echanges.length) + " échange(s), " + (a.rendezVous.length + b.rendezVous.length) + " rendez-vous"),
      el("li", null, "Notes : " + ([a.notes, b.notes].filter(Boolean).length ? "les deux sont gardées, l'une après l'autre" : "aucune"))),
    el("div", { class: "dl-boutons" }, el("button", { type: "button", class: "nt-btn", onclick: confirmer }, "Confirmer la fusion"), el("button", { type: "button", class: "nt-lien", onclick: annuler }, "Annuler")),
    el("small", { class: "pr-regle" }, "La fusion s'annule à tout moment avec « Séparer » sur la fiche."));
}
const ESPACES_CONTACT = { pro: "Pro", perso: "Perso", "": "Non classé" };
function sourcesContacts(d) {
  const sem = d.chronos.semaine, vus = new Set(), evenements = [];
  for (const e of [...d.chronos.aujourdhui, ...d.chronos.bientot, ...(sem && !sem.erreur ? sem.evenements || [] : [])]) {
    if (!(e.participants || []).length) continue; const k = (e.debut || e.date) + "|" + e.titre; if (vus.has(k)) continue; vus.add(k); evenements.push(e);
  }
  return { mails: d.hermes.mails || [], envoyes: ((d.hermes.envoyes || {}).fils) || [], evenements, projets: lireProjets(), engagements: lireEngagements(), decisions: lireDecisions(), maintenant: new Date().toISOString() };
}
function carteContacts(d) {
  const C = window.NexusContacts, ch = contactsChoix, store = lireContacts();
  const redessiner = () => { const z = $("contacts"); if (z) z.replaceChildren(carteContacts(d)); };
  const garder = (s2) => { garderJson("nexus-contacts", s2); redessiner(); };
  const tous = C.annuaire(sourcesContacts(d), store).filter((c) => dansEspace(c.espace || "")), doubles = C.doublons(tous, store);
  const q = C.sansAccent(ch.recherche);
  const filtre = (c) => (ch.espace === "tous" || (ch.espace === "detectes" ? !c.fiche : (c.espace || "") === (ch.espace === "nonclasse" ? "" : ch.espace)))
    && (!q || C.sansAccent([c.nom, c.entreprise, c.fonction, ...c.adresses].join(" ")).includes(q));
  const visibles = tous.filter(filtre);
  const n = (k) => k === "tous" ? tous.length : k === "detectes" ? tous.filter((c) => !c.fiche).length : tous.filter((c) => (c.espace || "") === (k === "nonclasse" ? "" : k)).length;
  const derniere = (c) => c.derniere ? (c.derniere.genre === "reçu" ? "mail reçu " : c.derniere.genre === "envoyé" ? "mail envoyé " : "rendez-vous ") + quand(c.derniere.quand) : "aucune interaction dans les données lues";
  const recherche = el("input", { type: "search", placeholder: "Chercher un nom, une adresse, une entreprise", "aria-label": "Chercher un contact", value: ch.recherche,
    oninput: (e) => { ch.recherche = e.target.value; const pos = e.target.selectionStart; redessiner(); const r = document.querySelector("#contacts input[type=search]"); if (r) { r.focus(); r.setSelectionRange(pos, pos); } } });
  const ouvert = ch.ouvert && tous.find((c) => c.id === ch.ouvert);
  return carte("hermes", "hermes", "Contacts",
    el("div", { class: "hx-barre" }, segment([["tous", "Carnet complet", n("tous")], ["pro", "Pro", n("pro")], ["perso", "Perso", n("perso")], ["nonclasse", "Non classés", n("nonclasse")], ["detectes", "Détectés", n("detectes")]],
      ch.espace, (v) => { ch.espace = v; redessiner(); }, "Espace des contacts"),
      el("button", { type: "button", class: "nt-lien", onclick: () => { ch.nouveau = true; ch.ouvert = null; redessiner(); } }, "+ Nouvelle fiche")),
    recherche,
    doubles.length ? el("div", { class: "ct-doublons", role: "group", "aria-label": "Doublons possibles" }, doubles.slice(0, 5).map((x) => el("div", { class: "ct-doublon" },
      el("span", null, "Doublon possible (" + x.raison + ") : ", el("b", null, x.a.nom), " ", el("small", null, x.a.adresses.join(", ")), " et ", el("b", null, x.b.nom), " ", el("small", null, x.b.adresses.join(", "))),
      x.bloque ? el("small", { class: "ct-bloque" }, x.bloque) : el("button", { type: "button", class: "nt-lien", onclick: () => { ch.fusion = C.clePaire(x.a.id, x.b.id); redessiner(); } }, "Fusionner…"),
      el("button", { type: "button", class: "nt-lien", onclick: () => { garder({ ...store, pasDoublons: [...(store.pasDoublons || []), C.clePaire(x.a.id, x.b.id)] }); avis("Noté : ce ne sont pas les mêmes personnes."); } }, "Pas la même personne"),
      ch.fusion === C.clePaire(x.a.id, x.b.id) && !x.bloque ? apercuFusion(x, () => { ch.fusion = null; garder(C.fusionner(store, x.a, x.b)); avis("Contacts fusionnés. « Séparer » sur la fiche annule la fusion."); }, () => { ch.fusion = null; redessiner(); }) : null))) : null,
    ch.nouveau ? formContact(null, store, garder) : null,
    visibles.length ? el("ul", { class: "ct-liste" }, visibles.slice(0, 60).map((c) => el("li", { class: "ct" + (ouvert && ouvert.id === c.id ? " ouvert" : ""), "data-contact": c.id },
      el("button", { type: "button", class: "ct-tete", "aria-expanded": String(!!(ouvert && ouvert.id === c.id)), onclick: () => { ch.ouvert = ch.ouvert === c.id ? null : c.id; ch.edition = false; ch.nouveau = false; redessiner(); } },
        el("span", { class: "ct-initiales", "aria-hidden": "true" }, c.nom.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join("")),
        el("span", { class: "ct-nom" }, el("b", null, c.nom), el("small", null, [c.entreprise, c.fonction].filter(Boolean).join(" · ") || c.adresses[0] || "sans adresse")),
        el("span", { class: "ct-espace " + (c.fiche ? c.espace || "nonclasse" : "detecte") }, c.fiche ? ESPACES_CONTACT[c.espace || ""] : "Détecté"),
        el("small", { class: "ct-derniere" }, derniere(c))),
      ouvert && ouvert.id === c.id ? ficheContact(c, store, garder) : null)))
      : el("div", { class: "nt-vide" }, tous.length ? "Aucun contact dans ce filtre." : "Aucun contact pour l'instant.", el("span", { class: "sous" }, tous.length ? "" : "Les adresses des mails et des invitations apparaîtront ici ; tu peux aussi créer une fiche.")),
    visibles.length > 60 ? el("p", { class: "hx-note" }, (visibles.length - 60) + " autres : affine la recherche.") : null,
    el("p", { class: "hx-note" }, "Rien n'est classé perso ou pro automatiquement, et rien n'est fusionné sans ta confirmation. L'entreprise n'est jamais devinée : le domaine de l'adresse n'est qu'un indice."),
    piedInfo(tous.filter((c) => c.fiche).length + " fiche" + (tous.filter((c) => c.fiche).length > 1 ? "s" : "") + " · " + n("detectes") + " détecté" + (n("detectes") > 1 ? "s" : ""),
      "Gmail et Google Agenda " + sync(d) + " · fiches sur cet appareil", doubles.length ? "alerte" : "inconnu"));
}
function formContact(c, store, garder) {
  const C = window.NexusContacts, ch = contactsChoix;
  const champ = (nom, etiquette, valeur, attrs = {}) => el("label", { class: "ct-champ" }, etiquette, el("input", { name: nom, value: valeur || "", ...attrs }));
  const espace = el("select", { name: "espace" }, Object.entries(ESPACES_CONTACT).map(([v, t]) => el("option", { value: v, selected: (c ? c.espace || "" : espaceActif() === "tout" ? "" : espaceActif()) === v }, t)));
  return el("form", { class: "ct-form", "aria-label": c ? "Modifier la fiche" : "Nouvelle fiche", onsubmit: (e) => {
    e.preventDefault(); const f = new FormData(e.target), nom = f.get("nom").trim(); if (!nom) return;
    const champs = { nom, entreprise: f.get("entreprise").trim(), fonction: f.get("fonction").trim(), espace: f.get("espace"), notes: f.get("notes").trim(), adresses: f.get("adresses").split(/[\s,;]+/) };
    const r = C.enregistrer(store, c || { fiche: false, nom, adresses: [] }, champs);
    ch.ouvert = r.id; ch.edition = false; ch.nouveau = false; garder(r.store); avis("Fiche enregistrée.");
  } },
    el("div", { class: "ct-grille" }, champ("nom", "Nom", c && c.nom, { required: true, maxlength: 80 }), champ("adresses", "Adresses mail (séparées par des virgules)", c && c.adresses.join(", "), { maxlength: 300 }),
      champ("entreprise", "Entreprise", c && c.entreprise, { maxlength: 80, placeholder: c && c.indice ? "indice : " + c.indice : "" }), champ("fonction", "Fonction", c && c.fonction, { maxlength: 80 }),
      el("label", { class: "ct-champ" }, "Espace", espace)),
    el("label", { class: "ct-champ" }, "Notes", el("textarea", { name: "notes", rows: 3, maxlength: 2000 }, (c && c.notes) || "")),
    el("div", { class: "dl-boutons" }, el("button", { class: "nt-btn", type: "submit" }, "Enregistrer"),
      el("button", { class: "nt-lien", type: "button", onclick: () => { ch.edition = false; ch.nouveau = false; garder(lireContacts()); } }, "Annuler")));
}
function ficheContact(c, store, garder) {
  const C = window.NexusContacts, ch = contactsChoix;
  if (ch.edition) return el("div", { class: "ct-fiche" }, formContact(c, store, garder));
  const section = (titre, regle, items, vide) => el("section", { class: "ct-section", "aria-label": titre }, el("h4", null, titre),
    items.length ? el("ul", { class: "pr-liste" }, items) : el("p", { class: "pr-vide" }, vide), el("small", { class: "pr-regle" }, regle));
  const ligne = (x) => el("li", null, x.lien ? lien(x.lien, { class: "nt-lien" }, x.titre || "(sans objet)") : el("span", null, x.titre || "(sans objet)"), el("small", null, x.genre + " · " + quand(x.quand) + (x.aVenir ? " · à venir" : "")));
  return el("div", { class: "ct-fiche" },
    el("dl", { class: "ct-identite" },
      el("dt", null, "Adresse" + (c.adresses.length > 1 ? "s" : "")), el("dd", null, c.adresses.length ? c.adresses.map((a) => el("a", { href: "mailto:" + a, class: "nt-lien" }, a)) : "aucune"),
      el("dt", null, "Entreprise"), el("dd", null, c.entreprise || (c.indice ? el("span", { class: "ct-indice" }, "non renseignée (domaine : " + c.indice + ")") : "non renseignée")),
      el("dt", null, "Fonction"), el("dd", null, c.fonction || "non renseignée"),
      el("dt", null, "Espace"), el("dd", null, c.fiche ? ESPACES_CONTACT[c.espace || ""] : "non classé (contact détecté, pas encore enregistré)"),
      el("dt", null, "Dernière interaction"), el("dd", null, c.derniere ? c.derniere.genre + " · " + quand(c.derniere.quand) + " · " + c.derniere.source : "aucune dans les données lues")),
    c.notes ? el("p", { class: "ct-notes" }, c.notes) : null,
    el("div", { class: "bl-grille" },
      section("Échanges", "mails reçus (3 derniers jours) et envoyés (30 jours) avec une de ses adresses", c.echanges.slice(0, 10).map(ligne), "Aucun échange dans les mails lus."),
      section("Rendez-vous", "invitations Google Agenda (semaine en cours et 7 prochains jours) où il est invité", c.rendezVous.slice(0, 8).map(ligne), "Aucun rendez-vous dans l'agenda lu."),
      section("Projets associés", "projets dont le champ « contacts » cite son nom ou son adresse", c.projets.map((p) => el("li", null, el("b", null, p.nom), el("small", null, p.statut || ""))), "Aucun projet ne le cite."),
      section("Engagements", "engagements notés avec son adresse ou son nom", c.engagements.map((x) => el("li", null, el("span", null, x.texte), el("small", null, (x.qui === "moi" ? "promis par moi" : "promis par lui ou elle") + " · " + NOMS_ENGAGEMENT[etatEngagement(x)]))), "Aucun engagement noté."),
      section("Décisions", "décisions du journal dont les participants le citent", c.decisions.map((x) => el("li", null, el("span", null, x.titre), el("small", null, x.date || ""))), "Aucune décision ne le cite.")),
    el("div", { class: "dl-boutons" },
      el("button", { type: "button", class: "nt-btn", onclick: () => { ch.edition = true; garder(lireContacts()); } }, c.fiche ? "Modifier la fiche" : "Enregistrer en fiche"),
      c.fusion ? el("button", { type: "button", class: "nt-lien", onclick: () => { garder(C.separer(store, c.id)); avis("Fusion annulée."); } }, "Séparer (annuler la fusion du " + fmtJour.format(new Date(c.fusion.t)) + ")") : null,
      c.fiche ? (ch.suppression === c.id
        ? el("span", { class: "ct-confirme" }, "Ses notes seront perdues. ", el("button", { type: "button", class: "nt-lien danger", onclick: () => { ch.ouvert = null; ch.suppression = null; garder({ ...store, fiches: store.fiches.filter((f) => f.id !== c.id) }); avis("Fiche supprimée."); } }, "Confirmer la suppression"),
          el("button", { type: "button", class: "nt-lien", onclick: () => { ch.suppression = null; garder(lireContacts()); } }, "Annuler"))
        : el("button", { type: "button", class: "nt-lien danger", onclick: () => { ch.suppression = c.id; garder(lireContacts()); } }, "Supprimer la fiche"))
        : el("button", { type: "button", class: "nt-lien", onclick: () => { ch.ouvert = null; garder({ ...store, ignorees: [...(store.ignorees || []), ...c.adresses] }); avis("Adresse masquée des contacts."); } }, "Masquer cette adresse")));
}

/* Préparation d'un rendez-vous (§5.14) : uniquement par associations et règles, sans synthèse générée.
   Chaque section dit la règle utilisée. Participants, documents et visio viennent de l'invitation Google Agenda. */
const MOTS_VIDES = new Set(["avec", "pour", "point", "reunion", "rendez", "vous", "call", "appel", "meeting", "rdv", "visio", "entretien", "dans", "chez", "sur", "des", "les", "une", "the", "and"]);
const motsCles = (t) => sansAccent(t || "").split(/[^a-z0-9]+/).filter((m) => m.length >= 4 && !MOTS_VIDES.has(m));
const cleEvenement = (e) => (e.debut || e.date) + "|" + e.titre;
function rendezVousAVenir(d) {
  const vus = new Set(), maintenant = Date.now();
  return [...d.chronos.aujourdhui, ...d.chronos.bientot].filter((e) => !e.journee_entiere && e.debut && new Date(e.fin || e.debut).getTime() > maintenant)
    .filter((e) => { const k = cleEvenement(e); if (vus.has(k)) return false; vus.add(k); return true; })
    .sort((a, b) => a.debut.localeCompare(b.debut)).slice(0, 10);
}
function preparation(d, e) {
  const parts = e.participants || [], adresses = new Set(parts.map((p) => p.adresse)), noms = parts.map((p) => sansAccent(p.nom)).filter((n) => n.length >= 3);
  const mots = motsCles(e.titre), contient = (texte, liste) => { const t = sansAccent(texte || ""); return liste.some((m) => t.includes(m)); };
  const parPersonne = (adr, nom) => (adr && adresses.has(adr.toLowerCase())) || (!adr && nom && noms.includes(sansAccent(nom)));
  const mails = (d.hermes.mails || []).filter((m) => parPersonne(m.adresse, m.de)).map((m) => ({ sens: "reçu", qui: m.de, objet: m.objet, quand: m.date, lien: m.lien }));
  const fils = (((d.hermes.envoyes || {}).fils) || []).filter((f) => parPersonne(f.a_adresse, f.a)).map((f) => ({ sens: "envoyé", qui: f.a, objet: f.objet, quand: f.envoye, lien: f.lien }));
  const projets = lireProjets().filter((p) => !["termine", "abandonne"].includes(p.statut) && ((mots.length && (contient(p.nom, mots) || motsCles(p.nom).some((m) => sansAccent(e.titre).includes(m))))
    || (p.contacts && (contient(p.contacts, noms) || [...adresses].some((a) => (p.contacts || "").toLowerCase().includes(a))))));
  const idsProjets = new Set(projets.flatMap((p) => p.taches || []));
  const taches = d.hermes.taches.filter((t) => idsProjets.has(t.id) || (mots.length && contient(t.titre, mots)) || (noms.length && contient(t.titre, noms)));
  const engagements = lireEngagements().filter((x) => x.statut !== "realise" && ((x.adresse && adresses.has(x.adresse)) || (x.personne && noms.includes(sansAccent(x.personne)))));
  const nomsProjets = projets.map((p) => sansAccent(p.nom));
  const decisions = lireDecisions().filter((x) => (x.projet && nomsProjets.includes(sansAccent(x.projet))) || (noms.length && contient(x.participants, noms)) || (mots.length && contient(x.titre, mots)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const documents = [...(e.documents || []).map((x) => ({ titre: x.titre, lien: x.lien, source: "invitation" })),
    ...projets.flatMap((p) => (p.liens || "").split(/\s+/).filter((u) => /^https:\/\//.test(u)).map((u) => ({ titre: u.replace(/^https:\/\//, "").slice(0, 60), lien: u, source: "projet " + p.nom })))];
  return { parts, echanges: [...mails, ...fils].sort((a, b) => b.quand.localeCompare(a.quand)), projets, taches, engagements, decisions, documents };
}
function ouvrirPreparation(e) {
  const p = preparation(donnees, e);
  const section = (titre, regle, contenu, vide) => el("section", { class: "bl-section pr-section", style: "--m:var(--nt-hermes)", "aria-label": titre },
    el("h4", null, titre), contenu && (!Array.isArray(contenu) || contenu.length) ? contenu : el("p", { class: "pr-vide" }, vide), el("small", { class: "pr-regle" }, "Règle : " + regle));
  const REPONSES = { accepted: "a accepté", declined: "a refusé", tentative: "peut-être", needsAction: "sans réponse" };
  $("prep-titre").textContent = "PRÉPARER · " + e.titre.toUpperCase();
  $("prep-corps").replaceChildren(
    el("p", { class: "pr-quand" }, (e.jour || "") + " · " + (e.horaire || "") + (e.lieu ? " · " + e.lieu : ""), e.visio ? lien(e.visio, { class: "nt-lien" }, "Rejoindre la visio") : null),
    el("div", { class: "bl-grille" },
      section("Participants", "invités de l'invitation Google Agenda (toi exclu)", p.parts.length ? el("ul", { class: "pr-liste" }, p.parts.map((x) => el("li", null, el("b", null, x.nom), el("small", null, x.adresse + " · " + (REPONSES[x.reponse] || x.reponse))))) : null,
        e.participants ? "Aucun invité sur cette invitation." : "Non disponible : les invités arrivent avec la prochaine mise à jour des données."),
      section("Derniers échanges", "mails reçus (3 jours) et envoyés (30 jours) avec l'adresse exacte d'un participant", p.echanges.length ? el("ul", { class: "pr-liste" }, p.echanges.slice(0, 8).map((x) => el("li", null,
        lien(x.lien, { class: "nt-lien" }, x.objet), el("small", null, (x.sens === "reçu" ? "de " : "à ") + x.qui + " · " + quand(x.quand))))) : null, "Aucun échange récent avec les participants."),
      section("Projets associés", "nom du projet présent dans le titre (ou l'inverse), ou participant cité dans les contacts du projet", p.projets.length ? el("ul", { class: "pr-liste" }, p.projets.map((x) => el("li", null, el("b", null, x.nom), el("small", null, STATUTS_PROJET.find(([v]) => v === x.statut)[1] + (x.echeance ? " · échéance " + fmtJour.format(new Date(x.echeance + "T12:00:00")) : ""))))) : null, "Aucun projet associé."),
      section("Tâches ouvertes", "tâches liées à un projet associé, ou dont le titre cite un mot du rendez-vous ou un participant", p.taches.length ? el("ul", { class: "pr-liste" }, p.taches.map((t) => el("li", null, el("span", null, t.titre), el("small", null, t.quand || "sans échéance")))) : null, "Aucune tâche ouverte associée."),
      section("Engagements", "engagements non réalisés envers ou de la part d'un participant", p.engagements.length ? el("ul", { class: "pr-liste" }, p.engagements.map((x) => el("li", null, el("span", null, x.texte), el("small", null, (x.qui === "moi" ? "promis par moi" : "promis par " + x.personne) + " · " + NOMS_ENGAGEMENT[etatEngagement(x)])))) : null, "Aucun engagement en cours avec les participants."),
      section("Décisions précédentes", "décisions du journal liées à un projet associé, citant un participant ou un mot du titre", p.decisions.length ? el("ul", { class: "pr-liste" }, p.decisions.slice(0, 6).map((x) => el("li", null, el("span", null, x.titre + (x.retenue ? " : " + x.retenue : "")), el("small", null, fmtJour.format(new Date(x.date + "T12:00:00")))))) : null, "Aucune décision associée."),
      section("Documents", "pièces jointes de l'invitation et liens des projets associés", p.documents.length ? el("ul", { class: "pr-liste" }, p.documents.map((x) => el("li", null, lien(x.lien, { class: "nt-lien" }, x.titre), el("small", null, x.source)))) : null, "Aucun document joint.")));
  $("fenetre-prep").hidden = false; $("prep-fermer").focus();
}
function fermerPreparation() { $("fenetre-prep").hidden = true; }
function cartePreparation(d) {
  const rdv = rendezVousAVenir(d);
  return carte("chronos", "chronos", "Préparer un rendez-vous",
    rdv.length ? el("ul", { class: "pr-rdv" }, rdv.map((e) => el("li", null,
      el("span", { class: "pr-rdv-h num" }, e.jour + " · " + e.horaire),
      el("span", { class: "pr-rdv-t" }, e.titre, (e.participants || []).length ? el("small", null, e.participants.length + " participant" + (e.participants.length > 1 ? "s" : "")) : null),
      el("button", { type: "button", class: "nt-lien", onclick: () => ouvrirPreparation(e) }, "Préparer"))))
      : el("div", { class: "nt-vide" }, "Aucun rendez-vous à venir dans les 7 jours."),
    piedInfo("Par associations, sans IA", "Google Agenda " + sync(d), fraicheur().etat === "ok" ? "ok" : "alerte"));
}

/* --- CHRONOS --- */
/* CHRONOS en NOIR TECH : le cadran 24 h et la journée heure par heure côte à côte (rendez-vous,
   créneaux libres, échéances du jour), puis la planification, la création d'événement et la semaine. */
function horloge24(evenements) {
  const g = s("svg", { viewBox: "-20 -20 340 340", role: "img", "aria-label": "La journée sur 24 heures" });
  const cx = 150, cy = 150;
  g.append(s("circle", { cx, cy, r: 132, fill: "none", stroke: "var(--nt-bord)", "stroke-width": 1 }));
  g.append(s("circle", { cx, cy, r: 98, fill: "none", stroke: "var(--nt-surface)", "stroke-width": 26 }));
  for (let i = 0; i < 96; i++) {
    const pleine = i % 4 === 0, [x0, y0] = point(cx, cy, 132, i * 3.75), [x1, y1] = point(cx, cy, pleine ? 123 : 128, i * 3.75);
    g.append(s("line", { x1: x0, y1: y0, x2: x1, y2: y1, stroke: pleine ? "var(--nt-titane)" : "var(--nt-bord)", "stroke-width": pleine ? 1.2 : .8 }));
  }
  for (let hh = 0; hh < 24; hh += 3) {
    const [x, y] = point(cx, cy, 145, hh * 15);
    g.append(s("text", { x, y: y + 3.5, "text-anchor": "middle" }, String(hh).padStart(2, "0")));
  }
  // La nuit (22 h à 7 h) en plus sombre.
  g.append(s("path", { d: arc(cx, cy, 98, 22 * 15, 360 + 7 * 15 - 0.01), fill: "none", stroke: "var(--nt-noir)", "stroke-width": 26 }));
  for (const e of evenements.filter((x) => !x.journee_entiere && x.debut)) {
    const h0 = heureParis(new Date(e.debut));
    const h1 = jourParis(new Date(e.fin)) > jourParis(new Date(e.debut)) ? 24 : Math.max(h0 + .25, heureParis(new Date(e.fin)));
    g.append(s("path", { d: arc(cx, cy, 98, h0 * 15, h1 * 15), fill: "none", stroke: "var(--nt-chronos)", "stroke-width": 22 }, s("title", null, e.horaire + " " + e.titre)));
  }
  const [xa, ya] = point(cx, cy, 136, heureParis(new Date()) * 15);
  g.append(s("line", { x1: cx, y1: cy, x2: xa, y2: ya, stroke: "var(--nt-argent)", "stroke-width": 1.5 }));
  g.append(s("circle", { cx: xa, cy: ya, r: 4, fill: "var(--nt-argent)" }));
  g.append(s("circle", { cx, cy, r: 62, fill: "var(--nt-noir)", stroke: "var(--nt-bord)", "stroke-width": 1 }));
  g.append(s("text", { x: cx, y: cy + 6, "text-anchor": "middle", style: "font:300 30px var(--nt-police);fill:var(--nt-texte)" }, fmtHeure.format(new Date())));
  g.append(s("text", { x: cx, y: cy + 24, "text-anchor": "middle", style: "font:500 9px var(--nt-police);letter-spacing:1.5px;fill:var(--nt-texte-3)" }, "PARIS"));
  return el("div", { class: "horloge-24" }, g);
}
/* Cadran 24 h interactif (spec 6.4 et 6.5). Navigation sur les jours que les données couvrent (lundi de la
   semaine en cours jusqu'à J+7). Trois anneaux masquables : planifié (agenda Google + créneaux libres),
   mesuré (séances Hevy et sessions focus, seules sources avec un horaire), tâches et échéances (celles qui ont
   une heure ; les autres sont listées). Un événement qui traverse minuit est coupé au bord du jour. Alternative
   textuelle : la liste sous le cadran. Rien n'est écrit dans Google Agenda : « Créer ici » remplit le formulaire. */
let cadranDecalage = 0, cadranSel = null;
const ANNEAUX_CADRAN = [["plan", "Planifié"], ["mesure", "Mesuré"], ["taches", "Tâches et échéances"]];
const lireAnneaux = () => ({ plan: true, mesure: true, taches: true, ...lireJson("nexus-cadran-anneaux", {}) });
function bornesCadran(d) {
  const auj = jourParis(new Date()), sem = d.chronos.semaine;
  const debut = sem && !sem.erreur && sem.lundi && sem.lundi < auj ? sem.lundi : auj;
  return [joursEntre(debut), 7];
}
function evenementsJour(d, jour) {
  const c = d.chronos, a = dateParis(jour + "T00:00"), b = dateParis(decalerJour(jour, 1) + "T00:00"), vus = new Set(), evts = [], journee = [];
  for (const e of [...(c.aujourdhui || []), ...(c.bientot || []), ...((c.semaine && !c.semaine.erreur && c.semaine.evenements) || [])]) {
    if (!e.debut) continue;
    const k = (e.uid || e.titre) + "|" + e.debut;
    if (vus.has(k)) continue;
    vus.add(k);
    if (e.journee_entiere || e.debut.length <= 10) { const f = (e.fin || e.debut).slice(0, 10); if (e.debut.slice(0, 10) <= jour && (f > jour || f === e.debut.slice(0, 10) && f === jour)) journee.push(e); continue; }
    const x0 = new Date(e.debut), x1 = new Date(e.fin || e.debut);
    if (x0 < b && x1 > a) evts.push({ ...e, coupeAvant: x0 < a, coupeApres: x1 > b, h0: x0 < a ? 0 : heureParis(x0), h1: x1 > b ? 24 : Math.max(heureParis(x0) + .25, heureParis(x1)) });
  }
  return { evts: evts.sort((p, q) => p.h0 - q.h0), journee };
}
function libresJour(evts, jour) {
  const auj = jourParis(new Date()), maintenant = heureParis(new Date());
  let depart = jour === auj ? Math.max(8, Math.ceil(maintenant * 2) / 2) : 8;
  const libres = [];
  for (const e of evts) { const f = Math.min(e.h0, 21); if (f - depart >= .5) libres.push([depart, f]); depart = Math.max(depart, e.h1); }
  if (21 - depart >= .5) libres.push([depart, 21]);
  return jour < auj ? [] : libres;
}
function mesuresJour(d, jour) {
  const x = [];
  if (d.ares && !d.ares.erreur && d.ares.journal) for (const s2 of d.ares.journal.seances || []) if (s2.date === jour && s2.debut) { const h0 = heureParis(new Date(s2.debut)); x.push({ h0, h1: Math.min(24, h0 + (s2.minutes || 0) / 60), titre: s2.titre, source: "Hevy", minutes: s2.minutes }); }
  for (const s2 of lireJson("nexus-focus-historique", [])) if (s2.debut && jourParis(new Date(s2.debut)) === jour && s2.effective > 0) { const h0 = heureParis(new Date(s2.debut)); x.push({ h0, h1: Math.min(24, h0 + s2.effective / 60), titre: "Session focus" + (s2.tache ? " · " + s2.tache : ""), source: "focus", minutes: s2.effective }); }
  const rec = lireJson("nexus-ares-recup", null), sommeil = rec && rec.jours && rec.jours[jour] && typeof rec.jours[jour].sommeil === "number" ? rec.jours[jour].sommeil : null;
  return { blocs: x, sommeil };
}
function reperesJour(d, jour) {
  return elementsFrise(d).filter((x) => x.date === jour && x.module !== "chronos").map((x) => {
    const m = /T(\d\d):(\d\d)/.exec(x.heure || "");
    return { ...x, h: m ? +m[1] + +m[2] / 60 : x.heure && x.heure.length > 10 ? heureParis(new Date(x.heure)) : null };
  });
}
function cadranInteractif(d) {
  const [min, max] = bornesCadran(d);
  cadranDecalage = Math.max(min, Math.min(max, cadranDecalage));
  const auj = jourParis(new Date()), jour = decalerJour(auj, cadranDecalage), an = lireAnneaux();
  const { evts, journee } = evenementsJour(d, jour), libres = libresJour(evts, jour), mes = mesuresJour(d, jour), rep = reperesJour(d, jour);
  const redessiner = () => { const z = $("cadran-24"); if (z) z.replaceChildren(cadranInteractif(d)); };
  const choisir = (x) => { cadranSel = x; redessiner(); const b = document.querySelector('#cadran-24 [data-sel="' + x.cle + '"]'); if (b) b.focus(); };
  const g = s("svg", { viewBox: "-20 -20 340 340", class: "cd-svg", role: "group", "aria-label": "Cadran 24 heures du " + fmtJourLong.format(new Date(jour + "T12:00:00")) });
  const cx = 150, cy = 150;
  g.append(s("circle", { cx, cy, r: 132, fill: "none", stroke: "var(--nt-bord)", "stroke-width": 1 }));
  for (let i = 0; i < 96; i++) {
    const pleine = i % 4 === 0, [x0, y0] = point(cx, cy, 132, i * 3.75), [x1, y1] = point(cx, cy, pleine ? 124 : 128, i * 3.75);
    g.append(s("line", { x1: x0, y1: y0, x2: x1, y2: y1, stroke: pleine ? "var(--nt-titane)" : "var(--nt-bord)", "stroke-width": pleine ? 1.2 : .8 }));
  }
  for (let hh = 0; hh < 24; hh += 3) { const [x, y] = point(cx, cy, 145, hh * 15); g.append(s("text", { x, y: y + 3.5, "text-anchor": "middle" }, String(hh).padStart(2, "0"))); }
  const segment2 = (r, w, h0, h1, couleur, x, extra = {}) => {
    const p = s("path", { d: arc(cx, cy, r, h0 * 15, Math.max(h0 + .05, h1) * 15 - .01), fill: "none", stroke: couleur, "stroke-width": w, class: "cd-seg" + (cadranSel && cadranSel.cle === x.cle ? " choisi" : ""),
      tabindex: "0", role: "button", "data-sel": x.cle, "aria-label": x.label, onclick: () => choisir(x), onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choisir(x); } }, ...extra }, s("title", null, x.label));
    g.append(p);
  };
  if (an.plan) {
    g.append(s("circle", { cx, cy, r: 110, fill: "none", stroke: "var(--nt-surface)", "stroke-width": 18 }));
    for (const [a, b] of libres) segment2(110, 6, a, b, "var(--nt-titane)", { cle: "l" + a, type: "libre", de: a, a: b, label: "Libre " + hhmmH(a) + " à " + hhmmH(b) }, { "stroke-dasharray": "3 3" });
    evts.forEach((e, i) => segment2(110, 16, e.h0, e.h1, "var(--nt-chronos)", { cle: "e" + i, type: "evt", e, label: (e.coupeAvant ? "(depuis la veille) " : "") + (e.horaire || hhmmH(e.h0) + " à " + hhmmH(e.h1)) + " " + e.titre + (e.coupeApres ? " (continue le lendemain)" : "") }));
  }
  if (an.mesure) {
    g.append(s("circle", { cx, cy, r: 90, fill: "none", stroke: "var(--nt-surface)", "stroke-width": 10 }));
    mes.blocs.forEach((m, i) => segment2(90, 8, m.h0, m.h1, m.source === "Hevy" ? "var(--nt-ares)" : "var(--nt-hermes)", { cle: "m" + i, type: "mesure", m, label: m.titre + " · " + m.minutes + " min mesurées (" + m.source + ")" }));
  }
  if (an.taches) {
    g.append(s("circle", { cx, cy, r: 76, fill: "none", stroke: "var(--nt-bord-doux)", "stroke-width": 1 }));
    rep.filter((x) => x.h != null).forEach((x, i) => { const [px, py] = point(cx, cy, 76, x.h * 15);
      g.append(s("circle", { cx: px, cy: py, r: 4.5, fill: "var(--nt-" + (x.module === "ares" ? "ares" : x.module === "ploutos" ? "ploutos" : x.module === "pheme" ? "pheme" : "hermes") + ")", class: "cd-seg", tabindex: "0", role: "button", "data-sel": "r" + i,
        "aria-label": hhmmH(x.h) + " " + x.titre, onclick: () => choisir({ cle: "r" + i, type: "repere", x, label: x.titre }), onkeydown: (ev) => { if (ev.key === "Enter") choisir({ cle: "r" + i, type: "repere", x, label: x.titre }); } }, s("title", null, hhmmH(x.h) + " " + x.titre))); });
  }
  if (jour === auj) { const [xa, ya] = point(cx, cy, 136, heureParis(new Date()) * 15); g.append(s("line", { x1: cx, y1: cy, x2: xa, y2: ya, stroke: "var(--nt-argent)", "stroke-width": 1.5, class: "cd-maintenant" })); g.append(s("circle", { cx: xa, cy: ya, r: 3.5, fill: "var(--nt-argent)" })); }
  g.append(s("circle", { cx, cy, r: 60, fill: "var(--nt-noir)", stroke: "var(--nt-bord)", "stroke-width": 1 }));
  g.append(s("text", { x: cx, y: cy + (jour === auj ? 6 : 2), "text-anchor": "middle", style: "font:300 " + (jour === auj ? 28 : 18) + "px var(--nt-police);fill:var(--nt-texte)" }, jour === auj ? fmtHeure.format(new Date()) : fmtJour.format(new Date(jour + "T12:00:00"))));
  const sansHeure = rep.filter((x) => x.h == null).length;
  g.append(s("text", { x: cx, y: cy + 22, "text-anchor": "middle", style: "font:500 9px var(--nt-police);letter-spacing:1px;fill:var(--nt-texte-3)" }, jour === auj ? "PARIS" : sansHeure ? sansHeure + " SANS HEURE" : "PARIS"));
  // Détail de la sélection.
  let detail = el("p", { class: "cd-aide" }, "Choisis un bloc du cadran (clic ou Tab puis Entrée) pour voir le détail.");
  const sel = cadranSel && [...g.querySelectorAll("[data-sel]")].some((n) => n.getAttribute("data-sel") === cadranSel.cle) ? cadranSel : null;
  const creerIci = (date, h, duree, titre) => { const f = montrer("nouvel-evenement"); if (!f) return; const t = f.querySelector('input[name="titre"]'), dt = f.querySelector('input[type="date"]'), hr = f.querySelector('input[type="time"]'), du = f.querySelector('select[name="duree"]');
    if (titre && t && !t.value) t.value = titre; if (dt) dt.value = date; if (hr) hr.value = hhmmH(h);
    if (du) { const opts = [...du.options].map((o) => +o.value), best = opts.reduce((p, q) => Math.abs(q - duree) < Math.abs(p - duree) ? q : p, opts[0]); du.value = String(best); }
    f.scrollIntoView({ block: "center" }); (t || dt)?.focus(); avis("Formulaire rempli : vérifie puis ajoute. Rien n'est créé tant que tu n'as pas validé."); };
  const gcal = (j) => "https://calendar.google.com/calendar/r/day/" + j.replace(/-/g, "/");
  if (sel && sel.type === "evt") { const e = sel.e;
    detail = el("div", { class: "cd-detail" }, el("b", null, e.titre), el("span", null, (e.horaire || hhmmH(e.h0) + " à " + hhmmH(e.h1)) + (e.coupeAvant ? " · commencé la veille" : "") + (e.coupeApres ? " · continue le lendemain" : "")),
      e.lieu ? el("span", null, e.lieu) : null, (e.participants || []).length ? el("span", null, e.participants.length + " participant" + (e.participants.length > 1 ? "s" : "")) : null,
      el("div", { class: "cd-actions" }, e.horaire ? el("button", { type: "button", class: "nt-lien", onclick: () => ouvrirPreparation(e) }, "Préparer") : null,
        el("button", { type: "button", class: "nt-lien", onclick: () => creerIci(jour, e.h0, Math.round((e.h1 - e.h0) * 60), e.titre) }, "Dupliquer ce créneau"),
        lien(gcal(jour), null, "Modifier dans Google Agenda")),
      el("small", null, "Modifier un événement existant demande l'accès en écriture à Google Agenda, pas encore autorisé : la modification se fait dans Google Agenda.")); }
  else if (sel && sel.type === "libre") detail = el("div", { class: "cd-detail" }, el("b", null, "Libre " + hhmmH(sel.de) + " à " + hhmmH(sel.a)), el("span", null, Math.round((sel.a - sel.de) * 60) + " min entre 8 h et 21 h"),
    el("div", { class: "cd-actions" }, el("button", { type: "button", class: "nt-lien", onclick: () => creerIci(jour, sel.de, Math.round((sel.a - sel.de) * 60)) }, "Créer un événement ici")));
  else if (sel && sel.type === "mesure") detail = el("div", { class: "cd-detail" }, el("b", null, sel.m.titre), el("span", null, hhmmH(sel.m.h0) + " à " + hhmmH(sel.m.h1) + " · " + sel.m.minutes + " min"), el("small", null, "Source : " + sel.m.source + " (temps mesuré, pas planifié)"));
  else if (sel && sel.type === "repere") detail = el("div", { class: "cd-detail" }, el("b", null, sel.x.titre), el("span", null, sel.x.sous || ""), el("small", null, "Module : " + sel.x.module.toUpperCase()));
  const nav = (n) => { cadranDecalage = n; cadranSel = null; redessiner(); };
  const bascule = (k) => { const a2 = lireAnneaux(); a2[k] = !a2[k]; garderJson("nexus-cadran-anneaux", a2); redessiner(); };
  const texte = el("details", { class: "cd-texte" }, el("summary", null, "Version texte de la journée"),
    el("ul", null, journee.map((e) => el("li", null, "Toute la journée · " + e.titre)),
      evts.map((e) => el("li", null, (e.horaire || hhmmH(e.h0) + " à " + hhmmH(e.h1)) + " · " + e.titre + (e.coupeAvant ? " (depuis la veille)" : "") + (e.coupeApres ? " (continue le lendemain)" : ""))),
      libres.map(([a, b]) => el("li", null, "Libre " + hhmmH(a) + " à " + hhmmH(b))),
      mes.blocs.map((m) => el("li", null, "Mesuré · " + hhmmH(m.h0) + " " + m.titre + " · " + m.minutes + " min (" + m.source + ")")),
      mes.sommeil != null ? el("li", null, "Sommeil importé de Garmin : " + Math.floor(mes.sommeil / 60) + " h " + String(mes.sommeil % 60).padStart(2, "0") + " (sans horaire, hors cadran)") : null,
      rep.map((x) => el("li", null, (x.h != null ? hhmmH(x.h) + " · " : "Sans heure · ") + x.titre + (x.sous ? " (" + x.sous + ")" : "")))));
  return el("div", { class: "cd" },
    el("div", { class: "cd-nav" }, el("button", { type: "button", class: "nt-lien", disabled: cadranDecalage <= min, "aria-label": "Jour précédent", onclick: () => nav(cadranDecalage - 1) }, "‹"),
      el("b", null, jour === auj ? "Aujourd'hui" : fmtJourLong.format(new Date(jour + "T12:00:00"))),
      el("button", { type: "button", class: "nt-lien", disabled: cadranDecalage >= max, "aria-label": "Jour suivant", onclick: () => nav(cadranDecalage + 1) }, "›"),
      cadranDecalage ? el("button", { type: "button", class: "nt-lien", onclick: () => nav(0) }, "Aujourd'hui") : null),
    el("div", { class: "cd-anneaux", role: "group", "aria-label": "Anneaux affichés" }, ANNEAUX_CADRAN.map(([k, n]) => el("label", null, el("input", { type: "checkbox", checked: an[k], onchange: () => bascule(k) }), " ", n))),
    el("div", { class: "horloge-24" }, g),
    journee.length ? el("p", { class: "cd-aide" }, "Toute la journée : " + journee.map((e) => e.titre).join(", ")) : null,
    detail, texte,
    el("p", { class: "cd-aide" }, "Agenda : du lundi de cette semaine à J+7 (au-delà, non disponible). Mesuré : séances Hevy et sessions focus" + (an.taches && rep.some((x) => x.h == null) ? " · " + rep.filter((x) => x.h == null).length + " échéance(s) sans heure dans la version texte" : "") + "."));
}
const hhmmH = (h) => { const m = Math.round(h * 60); return String(Math.floor(m / 60) % 25).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
function ligneEvenement(e) {
  return el("div", { class: "rangee" }, el("span", { class: "horaire" }, e.horaire),
    el("span", { class: "principal" }, e.titre, e.lieu ? el("span", { class: "secondaire" }, e.lieu) : null), el("span"));
}
/* La journée heure par heure : rendez-vous en ambre, créneaux libres en pointillés, trait de l'heure actuelle. */
function journee(d) {
  const c = d.chronos, auj = jourParis(new Date());
  const evts = c.aujourdhui.filter((e) => !e.journee_entiere && e.debut);
  const h = (x) => jourParis(x) < auj ? 0 : jourParis(x) > auj ? 24 : heureParis(x);
  // Les heures déjà passées n'occupent pas l'écran : on commence une heure avant maintenant (7 h au plus tôt).
  let debut = Math.max(7, Math.min(Math.floor(heureParis(new Date())) - 1, 21)), fin = 22;
  for (const e of evts) if (h(new Date(e.fin || e.debut)) > debut) debut = Math.min(debut, Math.floor(h(new Date(e.debut))));
  for (const e of evts) fin = Math.max(fin, Math.ceil(h(new Date(e.fin || e.debut))));
  const PX = 52, haut = (x) => (x - debut) * PX;
  const zone = el("div", { class: "cx-jour", style: `height:${(fin - debut) * PX}px` });
  for (let x = debut; x <= fin; x++) zone.append(el("div", { class: "cx-heure", style: `top:${haut(x)}px` }, el("span", null, String(x).padStart(2, "0") + ":00")));
  for (const [a, b] of creneauxLibres(d)) {
    const ha = h(a), hb = h(b);
    if (hb - ha < .5) continue;
    zone.append(el("div", { class: "cx-libre", style: `top:${haut(ha)}px;height:${(hb - ha) * PX}px`, title: "Créneau libre" },
      "Libre · " + fmtHeure.format(a) + " – " + fmtHeure.format(b)));
  }
  for (const e of evts) {
    const a = h(new Date(e.debut)), b = Math.max(a + .5, h(new Date(e.fin || e.debut)));
    zone.append(el("div", { class: "cx-evt", style: `top:${haut(a)}px;height:${(b - a) * PX - 3}px` },
      el("b", null, e.titre), el("span", null, e.horaire + (e.lieu ? " · " + e.lieu : ""))));
  }
  const maintenant = heureParis(new Date());
  if (maintenant >= debut && maintenant <= fin) zone.append(el("div", { class: "cx-maintenant", style: `top:${haut(maintenant)}px` }, el("span", null, fmtHeure.format(new Date()))));
  const journees = c.aujourdhui.filter((e) => e.journee_entiere);
  const echeances = d.hermes.taches.filter((t) => t.retard || t.echeance === auj);
  return carte("chronos", "chronos", "Aujourd'hui",
    journees.length || echeances.length ? el("div", { class: "cx-bandeau" },
      journees.map((e) => el("span", { class: "cx-puce", style: "--t:var(--nt-chronos)" }, "Toute la journée · " + e.titre)),
      echeances.map((t) => el("span", { class: "cx-puce", style: `--t:${t.retard ? "var(--nt-erreur)" : "var(--nt-hermes)"}` }, (t.retard ? "En retard · " : "Échéance · ") + t.titre))) : null,
    evts.length ? null : el("div", { class: "nt-vide", style: "padding:6px 0 12px" }, "Aucun rendez-vous aujourd'hui."),
    zone,
    el("div", { class: "nt-carte-pied" }, el("span"), el("span", { class: "nt-etat " + (fraicheur().etat === "ok" ? "ok" : "alerte") }, el("span", { class: "signe" }, fraicheur().etat === "ok" ? "●" : "◐"), "Google Agenda " + sync(d))));
}
/* Vue semaine unifiée : du lundi au dimanche, l'agenda, les tâches à échéance, le point budget
   et les séances de sport déjà faites, chacun dans la couleur de son module. */
let decalageSemaine = 0;
function vueSemaine(d) {
  const c = d.chronos, auj = jourParis(new Date());
  const ajouterJours = (iso, n) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const jourSemaine = (new Date(auj + "T12:00:00Z").getUTCDay() + 6) % 7;  // 0 = lundi
  const lundi = ajouterJours(auj, -jourSemaine + 7 * decalageSemaine);
  const limite = ajouterJours(auj, 7);  // l'agenda est chargé sur 7 jours
  const seances = d.ares && !d.ares.erreur ? d.ares.dernieres : [];
  const jours = [];
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const iso = ajouterJours(lundi, i), passe = iso < auj;
    const items = [];
    const evts = iso === auj ? c.aujourdhui : c.bientot.filter((e) => e.date === iso);
    for (const e of evts) items.push(el("div", { class: "evt", style: "--m:var(--chronos)" }, el("b", null, e.journee_entiere ? "JOURNÉE" : e.horaire), e.titre));
    for (const t of d.hermes.taches.filter((t) => (t.echeance === iso && !t.retard) || (iso === auj && t.retard)))
      items.push(el("div", { class: "evt", style: "--m:var(" + (t.retard ? "--alerte" : "--hermes") + ")" }, el("b", null, t.retard ? "EN RETARD" : "ÉCHÉANCE"), t.titre));
    if (d.ploutos.point_budget_date === iso) items.push(el("div", { class: "evt", style: "--m:var(--ploutos)" }, el("b", null, "PLOUTOS"), "Point budget"));
    for (const x of seances.filter((x) => x.date.slice(0, 10) === iso))
      items.push(el("div", { class: "evt", style: "--m:var(--ares)" }, el("b", null, "SÉANCE · " + x.minutes + " MIN"), x.titre));
    total += items.length;
    const vide = iso > limite ? "pas encore chargé" : passe ? "—" : "libre";
    jours.push(el("div", { class: "jour" + (iso === auj ? " aujourdhui" : "") + (passe ? " passe" : "") },
      el("h4", null, iso === auj ? "Aujourd'hui" : fmtJour.format(new Date(iso + "T12:00:00"))),
      items.length ? items : el("span", { class: "secondaire" }, vide)));
  }
  const bouton = (texte, n) => el("button", { class: "filtre", type: "button", "aria-pressed": String(decalageSemaine === n), onclick: () => { decalageSemaine = n; rendre(); } }, texte);
  return panneau("Semaine", el("span", { class: "meta" }, total + " ÉLÉMENTS"), "",
    el("div", { class: "filtres" }, bouton("CETTE SEMAINE", 0), bouton("SEMAINE PROCHAINE", 1),
      el("span", { class: "legende" }, [["chronos", "Agenda"], ["hermes", "Échéances"], ["ploutos", "Budget"], ["ares", "Sport"]].map(([m, l]) => el("span", null, el("i", { style: `background:var(--${m})` }), l)))),
    el("div", { class: "semaine" }, jours));
}
/* Ajouter à l'agenda (lot « agenda ») : workflow « Agenda » du dépôt olympe. L'événement s'affiche tout
   de suite (gardé sur l'appareil dans nexus-evenements) en attendant la mise à jour des données. */
function dateParis(local) {  // "AAAA-MM-JJTHH:MM" à l'heure de Paris → Date
  const t = new Date(local + ":00Z");
  const decalage = new Date(t.toLocaleString("en-US", { timeZone: FUSEAU })) - new Date(t.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(t - decalage);
}
const hhmm = (d) => fmtHeure.format(d);
function lireEvenements() { try { return JSON.parse(localStorage.getItem("nexus-evenements") || "[]"); } catch { return []; } }
function garderEvenements(e) { try { localStorage.setItem("nexus-evenements", JSON.stringify(e)); } catch {} }
function vueEvenementLocal(e) {
  const debut = dateParis(e.debut), fin = new Date(+debut + e.duree * 6e4);
  return { titre: e.titre, lieu: e.lieu || "", debut: debut.toISOString(), fin: fin.toISOString(), journee_entiere: false,
    date: e.debut.slice(0, 10), jour: fmtJour.format(debut), horaire: hhmm(debut) + " – " + hhmm(fin), attente: true, tache: !!e.tache };
}
function appliquerEvenements(d) {
  const c = d.chronos, auj = jourParis(new Date());
  c.aujourdhui = c.aujourdhui.filter((e) => !e.attente); c.bientot = c.bientot.filter((e) => !e.attente);
  const tous = [...c.aujourdhui, ...c.bientot];
  const restants = lireEvenements().filter((e) => {
    const v = vueEvenementLocal(e);
    const recu = tous.some((x) => x.titre === v.titre && x.debut && +new Date(x.debut) === +new Date(v.debut));
    if (recu || Date.now() - e.cree > 864e5 || new Date(v.fin) < Date.now() - 36e5 * 12) return false;
    (v.date === auj ? c.aujourdhui : c.bientot).push(v);
    return true;
  });
  garderEvenements(restants);
  c.aujourdhui.sort((a, b) => +new Date(a.debut) - +new Date(b.debut)); c.bientot.sort((a, b) => +new Date(a.debut) - +new Date(b.debut));
  return d;
}
async function ajouterEvenement(e) {
  e = { ...e, titre: (e.titre || "").replace(/\s+/g, " ").trim().slice(0, 200), duree: +e.duree || 60 };
  if (!e.titre || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.debut)) { avis("Il faut un titre, une date et une heure.", true); return false; }
  try {
    await lancerTache({ titre: e.titre, debut: e.debut, duree: String(e.duree), lieu: e.lieu || "", email_id: e.email_id || "", tache: e.tache ? "oui" : "" }, "agenda.yml");
  } catch (er) { avis(er instanceof TypeError ? "Pas de connexion. Réessaie." : er.message, true); return false; }
  garderEvenements([...lireEvenements(), { ...e, cree: Date.now() }]);
  appliquerEvenements(donnees);
  const v = vueEvenementLocal(e);
  avis("Ajouté à l'agenda : " + v.titre + ", " + v.jour.toLowerCase() + " " + v.horaire);
  rendre();
  return true;
}
function formEvenement(init, apres) {
  const demain = new Date(); demain.setDate(demain.getDate() + 1);
  const titre = el("input", { type: "text", name: "titre", value: init.titre || "", placeholder: "Titre de l'événement", "aria-label": "Titre de l'événement", maxlength: "200", autocomplete: "off" });
  const date = el("input", { type: "date", name: "date", value: init.date || jourParis(demain), "aria-label": "Date" });
  const heure = el("input", { type: "time", name: "heure", value: init.heure || "09:00", step: "900", "aria-label": "Heure" });
  const duree = el("select", { name: "duree", "aria-label": "Durée" }, [15, 30, 45, 60, 90, 120, 180].map((m) =>
    el("option", { value: String(m), selected: m === (init.duree || 60) ? "" : null }, m < 60 ? m + " min" : (m / 60 + " h").replace(".5", " h 30").replace(" h h", " h"))));
  const lieu = el("input", { type: "text", name: "lieu", placeholder: "Lieu (facultatif)", "aria-label": "Lieu", maxlength: "200", autocomplete: "off" });
  const f = el("form", { class: "form-evenement", onsubmit: async (ev) => {
      ev.preventDefault();
      f.querySelectorAll("input, select, button").forEach((x) => { x.disabled = true; });
      const ok = await ajouterEvenement({ titre: titre.value, debut: date.value + "T" + heure.value, duree: duree.value, lieu: lieu.value, email_id: init.email_id });
      f.querySelectorAll("input, select, button").forEach((x) => { x.disabled = false; });
      if (ok) { titre.value = ""; lieu.value = ""; if (apres) apres(); }
    }, onkeydown: (ev) => { if (ev.key === "Escape" && apres) { ev.preventDefault(); ev.stopPropagation(); apres(); } } },
    titre, date, heure, duree, lieu, el("button", { class: "cmd", type: "submit" }, "AJOUTER"),
    apres ? el("button", { class: "cmd", type: "button", onclick: apres }, "ANNULER") : null);
  return f;
}
let agendaPour = null;  // mail en cours d'ajout à l'agenda (touche C)
function ouvrirAgendaMail(m) { agendaPour = m.id; brouillonPour = null; rendre(); const c = document.querySelector(".rangee.mail .form-evenement input"); if (c) c.focus(); }
function nouvelEvenement() {
  aller("chronos");
  setTimeout(() => { const c = montrerSel("#nouvel-evenement input"); if (c) { c.focus(); c.scrollIntoView({ block: "center" }); } }, 60);
}

/* Planifier la journée : les créneaux libres d'aujourd'hui (8 h à 21 h, au moins 30 min) ; on y pose une
   tâche, en la glissant ou en la choisissant puis en touchant le créneau, et un événement la réserve. */
let tachePlanifiee = null, dureePlan = 60;
function creneauxLibres(d) {
  const auj = jourParis(new Date());
  const ouverture = dateParis(auj + "T08:00"), fermeture = dateParis(auj + "T21:00");
  let depart = new Date(Math.max(+ouverture, Math.ceil(Date.now() / 18e5) * 18e5));
  const pris = d.chronos.aujourdhui.filter((e) => !e.journee_entiere && e.debut && e.fin)
    .map((e) => [new Date(e.debut), new Date(e.fin)]).sort((a, b) => a[0] - b[0]);
  const libres = [];
  for (const [a, b] of pris) {
    if (a - depart >= 18e5) libres.push([depart, a]);
    if (b > depart) depart = b;
  }
  if (fermeture - depart >= 18e5) libres.push([depart, fermeture]);
  return libres.filter(([a, b]) => b > a && a < fermeture);
}
function planifier(t, [a, b]) {
  const duree = Math.min(dureePlan, Math.round((b - a) / 6e4));
  const debut = jourParis(a) + "T" + hhmm(a);
  tachePlanifiee = null;
  return ajouterEvenement({ titre: t.titre, debut, duree, email_id: t.lien && /^[A-Za-z0-9]+$/.test(t.id) && !t.manuelle ? t.id : "", tache: true });
}
function panneauPlanifier(d) {
  const libres = creneauxLibres(d);
  const taches = d.hermes.taches.slice(0, 8);
  const longueur = ([a, b]) => { const m = Math.round((b - a) / 6e4); return m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : "") : m + " min"; };
  const choixDuree = el("select", { "aria-label": "Durée réservée", onchange: (ev) => { dureePlan = +ev.target.value; } },
    [30, 60, 90, 120].map((m) => el("option", { value: String(m), selected: m === dureePlan ? "" : null }, m < 60 ? m + " min" : (m / 60 + " h").replace(".5 h", " h 30"))));
  const colTaches = liste(taches, "Aucune tâche ouverte.", (t) => el("div", { class: "rangee planif-tache" + (tachePlanifiee === t.id ? " prise" : ""), draggable: "true",
      ondragstart: (ev) => { ev.dataTransfer.setData("text/plain", t.id); ev.dataTransfer.effectAllowed = "copy"; },
      onclick: () => { tachePlanifiee = tachePlanifiee === t.id ? null : t.id; rendre(); } },
    el("span", { class: "poignee", "aria-hidden": "true" }, "⋮⋮"), el("span", { class: "principal" }, t.titre, el("span", { class: "secondaire" }, t.quand ? t.quand.toLowerCase() : "sans échéance")), el("span")));
  const colCreneaux = liste(libres, "Plus de créneau libre aujourd'hui (8 h à 21 h).", (c) => {
    const poser = (id) => { const t = d.hermes.taches.find((x) => x.id === id); if (t) planifier(t, c); };
    return el("button", { class: "rangee creneau", type: "button",
        ondragover: (ev) => { ev.preventDefault(); ev.currentTarget.classList.add("survol"); },
        ondragleave: (ev) => ev.currentTarget.classList.remove("survol"),
        ondrop: (ev) => { ev.preventDefault(); ev.currentTarget.classList.remove("survol"); poser(ev.dataTransfer.getData("text/plain")); },
        onclick: () => tachePlanifiee ? poser(tachePlanifiee) : avis("Choisis d'abord une tâche à gauche, ou glisse-la ici.", true) },
      el("span", { class: "horaire" }, hhmm(c[0]) + " – " + hhmm(c[1])), el("span", { class: "principal" }, longueur(c) + " libres"), el("span", { class: "temps" }, "POSER ICI"));
  });
  return panneau("Planifier la journée", el("span", { class: "meta" }, "GLISSE UNE TÂCHE SUR UN CRÉNEAU"), "",
    el("div", { class: "grille-plan" },
      el("div", null, el("h3", { class: "sous-titre" }, "Tâches"), colTaches),
      el("div", null, el("h3", { class: "sous-titre" }, "Créneaux libres aujourd'hui", el("span", { class: "duree-plan" }, "Réserver ", choixDuree)), colCreneaux)));
}
/* Disponibilités, conflits et temps de trajet (spec 6.9, 6.10, 6.16). Moteur déterministe dans chronos-dispo.js.
   Règles et trajets gardés sur cet appareil (nexus-dispo-regles, nexus-trajets). Rien n'est écrit dans Google Agenda :
   un créneau proposé se copie, ou ouvre le formulaire « Nouvel événement » pré-rempli, et tu décides. */
const JOURS_DISPO = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
let rechercheDispo = { duree: 60, plage: "pro", jours: 7, tache: "", resultats: null };
const reglesDispo = () => window.ChronosDispo.regles(lireJson("nexus-dispo-regles", null));
const trajetsDispo = () => lireJson("nexus-trajets", {});
const evenementsDispo = (d) => [...(d.chronos.aujourdhui || []), ...(d.chronos.bientot || [])];
function rafraichirDispo() { const z = $("disponibilites"); if (z) z.replaceChildren(carteDisponibilites(donneesEspace(donnees))); }
function carteDisponibilites(d) {
  const D = window.ChronosDispo;
  if (!D) return carte("chronos", "chronos", "Disponibilités", el("div", { class: "nt-vide" }, "Non disponible : le moteur de disponibilités n'a pas pu être chargé."));
  const R = reglesDispo(), T = trajetsDispo(), evs = evenementsDispo(d), st = rechercheDispo;
  const libelleJour = (date) => fmtJourLong.format(new Date(date + "T12:00:00"));
  const taches = (d.hermes.taches || []).filter((t) => t.echeance && !t.retard);
  const duree = el("select", { "aria-label": "Durée", onchange: (e) => { st.duree = +e.target.value; } }, [30, 45, 60, 90, 120, 180].map((m) => el("option", { value: String(m), selected: m === st.duree }, m < 60 ? m + " min" : (m / 60 + " h").replace(".5 h", " h 30"))));
  const plage = el("select", { "aria-label": "Horaires", onchange: (e) => { st.plage = e.target.value; } }, el("option", { value: "pro", selected: st.plage === "pro" }, "Horaires pro"), el("option", { value: "perso", selected: st.plage === "perso" }, "Horaires perso"));
  const tache = el("select", { "aria-label": "Avant l'échéance de", onchange: (e) => { st.tache = e.target.value; } }, el("option", { value: "" }, "Sans échéance (7 jours)"),
    taches.map((t) => el("option", { value: t.id, selected: st.tache === t.id }, "Avant : " + t.titre.slice(0, 40) + " (" + t.echeance.slice(8, 10) + "/" + t.echeance.slice(5, 7) + ")")));
  const chercher = (e) => {
    e.preventDefault();
    const t = taches.find((x) => x.id === st.tache);
    st.resultats = D.chercher({ evenements: evs, regles: R, trajets: T, duree: st.duree, plage: st.plage, jours: 7, avant: t ? t.echeance : null, max: 5 });
    st.titre = t ? t.titre : "";
    rafraichirDispo();
  };
  const proposer = (c) => {
    const f = montrer("nouvel-evenement");
    if (!f) return;
    const titre = f.querySelector('input[aria-label="Titre"], input[name="titre"]'), date = f.querySelector('input[type="date"]'), heure = f.querySelector('input[type="time"]');
    if (titre && st.titre && !titre.value) titre.value = st.titre;
    if (date) date.value = c.date;
    if (heure) heure.value = D.texteHeure(c.de);
    const duree = f.querySelector('select[aria-label="Durée"]');
    if (duree && [...duree.options].some((o) => +o.value === st.duree)) duree.value = String(st.duree);
    f.scrollIntoView({ block: "center" });
    avis("Créneau reporté dans « Nouvel événement ». Rien n'est créé tant que tu ne valides pas.");
  };
  const res = st.resultats;
  const resultats = res == null ? null : res.length ? el("ul", { class: "dp-liste" }, res.map((c) => el("li", null,
      el("span", { class: "dp-h" }, D.texteHeure(c.de) + " – " + D.texteHeure(c.a)), el("span", { class: "dp-j" }, libelleJour(c.date), el("small", null, "libre jusqu'à " + D.texteHeure(c.libreJusqua))),
      el("button", { type: "button", class: "nt-lien", onclick: () => proposer(c) }, "Utiliser"))))
    : el("div", { class: "nt-vide" }, "Aucun créneau compatible.", el("span", { class: "sous" }, "Essaie une durée plus courte, d'autres horaires, ou assouplis les règles."));
  // Conflits (6.10) : agenda + échéances dépassées ; jamais de déplacement automatique.
  const conflits = D.conflits({ evenements: evs, regles: R, trajets: T });
  for (const t of (d.hermes.taches || []).filter((x) => x.retard)) conflits.push({ type: "echeance", date: t.echeance || "", texte: "Échéance dépassée : " + t.titre, regle: "Tâche ouverte dont l'échéance est passée." });
  const NOMS_C = { chevauchement: "Chevauchement", trajet: "Trajet", protegee: "Plage protégée", limite: "Journée chargée", echeance: "Échéance" };
  // Temps de trajet (6.16) : seulement une durée saisie ; jamais estimée.
  const avenir = D.evenements(evs).filter((e, i, l) => l.findIndex((x) => x.cle === e.cle) === i && e.t > Date.now() - 36e5).slice(0, 12);
  const brut = evs.reduce((m, e) => (m[D.cle(e)] = e, m), {});
  const changerTrajet = (cle, v) => { const t = trajetsDispo(); const n = Math.round(+String(v).replace(",", ".")); if (n > 0 && n <= 600) t[cle] = { minutes: n, source: "saisie" }; else delete t[cle]; garderJson("nexus-trajets", t); rafraichirDispo(); };
  return carte("chronos", "chronos", "Disponibilités",
    el("form", { class: "cr-form dp-form", onsubmit: chercher }, duree, plage, tache, el("button", { class: "nt-btn", type: "submit" }, "Trouver des créneaux")),
    resultats,
    el("h3", { class: "sous-titre" }, "Conflits détectés", el("span", { class: "meta" }, " " + (conflits.length || "aucun"))),
    conflits.length ? el("ul", { class: "dp-conflits" }, conflits.map((c) => el("li", null, el("b", null, NOMS_C[c.type] + (c.date ? " · " + c.date.slice(8, 10) + "/" + c.date.slice(5, 7) : "")), " ", c.texte, el("small", null, c.regle))))
      : el("div", { class: "nt-vide" }, "Aucun conflit dans les 7 prochains jours."),
    el("details", { class: "dp-details" }, el("summary", null, "Temps de trajet des prochains événements"),
      avenir.length ? el("ul", { class: "dp-trajets" }, avenir.map((e) => { const t = T[e.cle], b = brut[e.cle] || {};
        return el("li", null, el("span", null, el("b", null, e.titre), el("small", null, JOURS_DISPO[D.jourSemaine(e.date) - 1] + " " + e.date.slice(8, 10) + "/" + e.date.slice(5, 7) + " · " + D.texteHeure(e.de) + (b.lieu ? " · " + b.lieu : ""))),
          el("label", null, el("input", { type: "text", inputmode: "numeric", value: t ? String(t.minutes) : "", placeholder: "—", "aria-label": "Trajet pour " + e.titre + " (minutes)", onchange: (ev) => changerTrajet(e.cle, ev.target.value) }), " min"),
          el("small", null, t ? "saisi" : "non renseigné")); }))
        : el("div", { class: "nt-vide" }, "Aucun événement avec horaire à venir."),
      el("p", { class: "dp-note" }, "Durée saisie à la main seulement : aucune intégration de trajet n'est branchée, donc aucune durée n'est estimée ni mesurée.")),
    reglagesDispo(R),
    el("p", { class: "dp-note" }, "Règles appliquées : horaires choisis, marge de " + R.marge + " min autour de chaque événement, trajet saisi avant l'événement" + (R.pause.active ? ", pause " + R.pause.de + " – " + R.pause.a : "") + (R.protegees.length ? ", " + R.protegees.length + " plage(s) protégée(s)" : "") + (R.limiteJour ? ", journées au-delà de " + R.limiteJour + " h d'événements exclues" : "") + ". Un seul agenda Google est relié. Les événements « toute la journée » ne bloquent pas de créneau. Tu gardes la décision : rien n'est déplacé ni créé tout seul."));
}
function reglagesDispo(R) {
  const garder = (f) => { const r = reglesDispo(); f(r); garderJson("nexus-dispo-regles", r); rafraichirDispo(); };
  const heure = (v, onchange, label) => el("input", { type: "time", value: v, "aria-label": label, onchange: (e) => e.target.value && onchange(e.target.value) });
  const jours = (sel, onchange, label) => el("span", { class: "dp-jours", role: "group", "aria-label": label }, JOURS_DISPO.map((n, i) => el("label", null, el("input", { type: "checkbox", checked: sel.includes(i + 1), onchange: (e) => onchange(i + 1, e.target.checked) }), n)));
  const basculer = (liste, j, oui) => { const s = new Set(liste); oui ? s.add(j) : s.delete(j); return [...s].sort(); };
  const nomP = el("input", { type: "text", maxlength: 40, placeholder: "ex. Sport", "aria-label": "Nom de la plage protégée" }), deP = el("input", { type: "time", value: "18:00", "aria-label": "Début de la plage protégée" }), aP = el("input", { type: "time", value: "19:30", "aria-label": "Fin de la plage protégée" });
  return el("details", { class: "dp-details" }, el("summary", null, "Règles"),
    el("div", { class: "dp-regles" },
      ["pro", "perso"].map((k) => el("div", { class: "dp-ligne" }, el("b", null, k === "pro" ? "Horaires pro" : "Horaires perso"),
        heure(R[k].de, (v) => garder((r) => { r[k].de = v; }), "Début " + k), "à", heure(R[k].a, (v) => garder((r) => { r[k].a = v; }), "Fin " + k),
        jours(R[k].jours, (j, oui) => garder((r) => { r[k].jours = basculer(r[k].jours, j, oui); }), "Jours " + k))),
      el("div", { class: "dp-ligne" }, el("b", null, "Marge"), el("input", { type: "number", min: 0, max: 120, step: 5, value: R.marge, "aria-label": "Marge en minutes", onchange: (e) => garder((r) => { r.marge = Math.max(0, Math.min(120, +e.target.value || 0)); }) }), "min avant et après chaque événement"),
      el("div", { class: "dp-ligne" }, el("label", null, el("input", { type: "checkbox", checked: R.pause.active, onchange: (e) => garder((r) => { r.pause.active = e.target.checked; }) }), el("b", null, "Pause")),
        heure(R.pause.de, (v) => garder((r) => { r.pause.de = v; }), "Début de la pause"), "à", heure(R.pause.a, (v) => garder((r) => { r.pause.a = v; }), "Fin de la pause")),
      el("div", { class: "dp-ligne" }, el("b", null, "Limite"), el("input", { type: "number", min: 0, max: 24, step: 1, value: R.limiteJour, "aria-label": "Limite d'heures par jour", onchange: (e) => garder((r) => { r.limiteJour = Math.max(0, Math.min(24, +e.target.value || 0)); }) }), "h d'événements par jour (0 = aucune)"),
      el("div", { class: "dp-ligne" }, el("b", null, "Plages protégées"),
        R.protegees.length ? el("ul", { class: "dp-protegees" }, R.protegees.map((p, i) => el("li", null, (p.nom || "Sans nom") + " · " + p.de + " – " + p.a + (p.jours && p.jours.length && p.jours.length < 7 ? " · " + p.jours.map((j) => JOURS_DISPO[j - 1]).join(" ") : " · tous les jours"),
          el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer la plage " + (p.nom || ""), onclick: () => garder((r) => { r.protegees.splice(i, 1); }) }, "✕")))) : el("small", null, "aucune")),
      el("form", { class: "cr-form", onsubmit: (e) => { e.preventDefault(); if (!deP.value || !aP.value || aP.value <= deP.value) return avis("Plage invalide : la fin doit suivre le début.", true);
        garder((r) => { r.protegees = [...(r.protegees || []), { nom: nomP.value.trim(), de: deP.value, a: aP.value, jours: [] }]; }); } }, nomP, deP, aP, el("button", { class: "nt-btn", type: "submit" }, "Protéger"))));
}
/* Scénarios de semaine (spec 6.15) : copies isolées de la semaine, sur cet appareil (nexus-scenarios-agenda).
   On y déplace des événements, on ajoute des blocs fictifs ou des tâches, on applique une semaine idéale, on compare.
   « Appliquer » ne fait qu'afficher, après validation, la liste des changements à reporter soi-même dans l'agenda. */
const ORIGINES_SC = { agenda: ["Agenda", "var(--nt-texte-2)"], fictif: ["Fictif", "var(--nt-chronos)"], modele: ["Semaine idéale", "var(--nt-argent)"], tache: ["Tâche", "var(--nt-hermes)"] };
let scenarioUi = { apercu: false, confirmer: null };
const lireScenarios = () => { const x = lireJson("nexus-scenarios-agenda", null); return x && Array.isArray(x.liste) ? x : { actif: null, liste: [] }; };
function rafraichirScenarios() { const z = $("scenarios"); if (z) z.replaceChildren(carteScenarios(donneesEspace(donnees))); }
function carteScenarios(d) {
  const D = window.ChronosDispo;
  if (!D) return carte("chronos", "chronos", "Scénarios de semaine", el("div", { class: "nt-vide" }, "Non disponible : le moteur n'a pas pu être chargé."));
  const etat = lireScenarios(), sem = d.chronos.semaine && !d.chronos.semaine.erreur ? d.chronos.semaine : null;
  const lundi = sem ? sem.lundi : (() => { const a = jourParis(new Date()); return D.plusJours(a, 1 - D.jourSemaine(a)); })();
  const reels = sem ? D.depuisSemaine(sem) : [];
  const sc = etat.liste.find((x) => x.id === etat.actif) || etat.liste[0] || null;
  const garder = (f) => { const e = lireScenarios(); f(e); garderJson("nexus-scenarios-agenda", e); rafraichirScenarios(); };
  const modif = (f) => garder((e) => { const x = e.liste.find((y) => y.id === sc.id); if (x) { f(x); x.modifie = new Date().toISOString(); delete x.applique; } });
  const R = reglesDispo();
  // Création
  const nom = el("input", { type: "text", maxlength: 50, placeholder: "Nom du scénario (ex. Sport le matin)", "aria-label": "Nom du scénario" });
  const base = el("select", { "aria-label": "Point de départ" }, el("option", { value: "agenda", disabled: !sem }, sem ? "Copie de l'agenda de la semaine" : "Agenda de la semaine non disponible"), el("option", { value: "vide", selected: !sem }, "Semaine vide"));
  const modeles = lireSemaines();
  const modele = el("select", { "aria-label": "Semaine idéale à appliquer" }, el("option", { value: "" }, "Sans semaine idéale"), modeles.map((m) => el("option", { value: m.id }, "+ " + m.nom)));
  const creer = (e) => {
    e.preventDefault();
    if (!nom.value.trim()) return avis("Donne un nom au scénario.", true);
    const evenements = base.value === "agenda" ? reels.map((x) => ({ ...x })) : [];
    const m = modeles.find((x) => x.id === modele.value);
    if (m) m.blocs.forEach((b, i) => evenements.push({ id: "m" + i, titre: b.titre || "Bloc", jour: b.jour, debut: b.debut, fin: b.fin, origine: "modele" }));
    const id = "sc" + Date.now().toString(36);
    garder((x) => { x.liste.push({ id, nom: nom.value.trim(), cree: new Date().toISOString(), lundi, evenements }); x.actif = id; });
    scenarioUi.apercu = false;
  };
  const formCreer = el("form", { class: "cr-form", onsubmit: creer }, nom, base, modele, el("button", { class: "nt-btn", type: "submit" }, "Créer"));
  if (!sc) return carte("chronos", "chronos", "Scénarios de semaine", formCreer,
    el("div", { class: "nt-vide" }, "Aucun scénario.", el("span", { class: "sous" }, "Un scénario est une copie isolée de ta semaine : tu peux tout y déplacer sans toucher à l'agenda.")));
  const an = D.analyser(sc, lundi, R);
  // Grille de la semaine (6 h – 24 h)
  const H0 = 6, H1 = 24, W = 700, G = 34, LJ = (W - G) / 7, PH = 14, H = (H1 - H0) * PH + 20;
  const Y = (min) => 20 + Math.max(0, min / 60 - H0) * PH;
  const grille = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "sc-grille", role: "img", "aria-label": "Scénario « " + sc.nom + " » : " + an.nombre + " événements, " + Math.round(an.minutes / 6) / 10 + " h" },
    JOURS_DISPO.map((j, i) => s("text", { x: G + i * LJ + LJ / 2, y: 13, "text-anchor": "middle", class: "sc-j" }, j)),
    [8, 12, 16, 20].map((h) => [s("line", { x1: G, x2: W, y1: Y(h * 60), y2: Y(h * 60), class: "sc-h" }), s("text", { x: G - 6, y: Y(h * 60) + 4, "text-anchor": "end", class: "sc-j" }, h + "h")]),
    sc.evenements.filter((e) => D.hm(e.fin) > D.hm(e.debut)).map((e) => {
      const [n, c] = ORIGINES_SC[e.origine] || ORIGINES_SC.fictif, plein = e.origine !== "agenda";
      return s("rect", { x: G + (e.jour - 1) * LJ + 2, y: Y(D.hm(e.debut)), width: LJ - 4, height: Math.max(3, Y(D.hm(e.fin)) - Y(D.hm(e.debut))), rx: 3,
        fill: plein ? c : "none", "fill-opacity": plein ? 0.35 : null, stroke: c, "stroke-width": 1.2 }, s("title", null, e.titre + " · " + n + " · " + e.debut + "–" + e.fin));
    }));
  const ligneEv = (e) => el("li", null,
    el("i", { class: "sc-pt", style: "background:" + (ORIGINES_SC[e.origine] || ORIGINES_SC.fictif)[1] }),
    el("span", { class: "sc-t" }, e.titre, el("small", null, (ORIGINES_SC[e.origine] || ORIGINES_SC.fictif)[0])),
    el("select", { "aria-label": "Jour de " + e.titre, onchange: (ev) => modif((x) => { x.evenements.find((y) => y.id === e.id).jour = +ev.target.value; }) }, JOURS_DISPO.map((j, i) => el("option", { value: String(i + 1), selected: e.jour === i + 1 }, j))),
    el("input", { type: "time", value: e.debut, step: 900, "aria-label": "Début de " + e.titre, onchange: (ev) => ev.target.value && modif((x) => { const y = x.evenements.find((z) => z.id === e.id), duree = D.hm(y.fin) - D.hm(y.debut), deb = D.hm(ev.target.value); y.debut = ev.target.value; y.fin = D.texteHeure(Math.min(1439, deb + Math.max(15, duree))); }) }),
    el("input", { type: "time", value: e.fin, step: 900, "aria-label": "Fin de " + e.titre, onchange: (ev) => ev.target.value && modif((x) => { x.evenements.find((y) => y.id === e.id).fin = ev.target.value; }) }),
    el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer " + e.titre + " du scénario", onclick: () => modif((x) => { x.evenements = x.evenements.filter((y) => y.id !== e.id); }) }, "✕"));
  const titreF = el("input", { type: "text", maxlength: 60, placeholder: "Bloc fictif", "aria-label": "Titre du bloc" });
  const jourF = el("select", { "aria-label": "Jour du bloc" }, JOURS_DISPO.map((j, i) => el("option", { value: String(i + 1) }, j)));
  const debF = el("input", { type: "time", value: "18:00", step: 900, "aria-label": "Début du bloc" }), finF = el("input", { type: "time", value: "19:00", step: 900, "aria-label": "Fin du bloc" });
  const tacheF = el("select", { "aria-label": "Tâche à poser" }, el("option", { value: "" }, "— ou une tâche ouverte —"), (d.hermes.taches || []).slice(0, 20).map((t) => el("option", { value: t.id }, t.titre.slice(0, 50))));
  const ajouter = (e) => {
    e.preventDefault();
    const t = (d.hermes.taches || []).find((x) => x.id === tacheF.value);
    const titre = t ? t.titre : titreF.value.trim();
    if (!titre || !debF.value || !finF.value || finF.value <= debF.value) return avis("Titre ou horaires invalides.", true);
    modif((x) => x.evenements.push({ id: "f" + Date.now().toString(36), titre, jour: +jourF.value, debut: debF.value, fin: finF.value, origine: t ? "tache" : "fictif" }));
  };
  // Comparaison : l'agenda réel et chaque scénario, mêmes règles.
  const lignesComp = [...(sem ? [{ nom: "Agenda réel", evenements: reels, reel: true }] : []), ...etat.liste].map((x) => ({ x, a: D.analyser(x, lundi, R) }));
  const fmtH = (m) => (Math.round(m / 6) / 10 + " h").replace(".", ",");
  const ecarts = sem ? D.ecarts(sc, reels) : null;
  const conf = scenarioUi.confirmer === sc.id ? el("span", null, "Supprimer « " + sc.nom + " » ? ",
    el("button", { type: "button", class: "nt-lien", onclick: () => { scenarioUi.confirmer = null; garder((e) => { e.liste = e.liste.filter((y) => y.id !== sc.id); e.actif = e.liste[0] ? e.liste[0].id : null; }); } }, "Oui"),
    el("button", { type: "button", class: "nt-lien", onclick: () => { scenarioUi.confirmer = null; rafraichirScenarios(); } }, "Non")) : null;
  return carte("chronos", "chronos", "Scénarios de semaine",
    el("div", { class: "sc-tete" },
      el("select", { "aria-label": "Scénario affiché", onchange: (e) => { scenarioUi.apercu = false; garder((x) => { x.actif = e.target.value; }); } }, etat.liste.map((x) => el("option", { value: x.id, selected: x.id === sc.id }, x.nom))),
      el("span", { class: "sc-meta" }, "semaine du " + lundi.slice(8, 10) + "/" + lundi.slice(5, 7) + (sc.lundi && sc.lundi !== lundi ? " · créé pour la semaine du " + sc.lundi.slice(8, 10) + "/" + sc.lundi.slice(5, 7) : "") + (sc.applique ? " · reporté à la main le " + fmtJour.format(new Date(sc.applique)) : "")),
      conf || el("button", { type: "button", class: "nt-lien", onclick: () => { scenarioUi.confirmer = sc.id; rafraichirScenarios(); } }, "Supprimer")),
    grille,
    el("div", { class: "sc-legende" }, Object.values(ORIGINES_SC).map(([n, c]) => el("span", null, el("i", { class: "sc-pt", style: "background:" + c }), n))),
    el("div", { class: "sc-chiffres" }, el("span", null, an.nombre + " événements"), el("span", null, fmtH(an.minutes) + " au total"), el("span", null, an.jourMax ? "jour le plus chargé : " + JOURS_DISPO[an.jourMax - 1] + " (" + fmtH(an.minutesMax) + ")" : "semaine vide"),
      el("span", { class: an.conflits.length ? "sc-alerte" : "" }, an.conflits.length + " conflit" + (an.conflits.length > 1 ? "s" : ""))),
    an.conflits.length ? el("ul", { class: "dp-conflits" }, an.conflits.map((c) => el("li", null, el("b", null, JOURS_DISPO[D.jourSemaine(c.date) - 1]), " ", c.texte, el("small", null, c.regle)))) : null,
    el("details", { class: "dp-details", open: scenarioUi.liste || null }, el("summary", { onclick: (e) => { scenarioUi.liste = !e.currentTarget.parentNode.open; } }, "Événements du scénario (" + sc.evenements.length + ")"),
      el("ul", { class: "sc-liste" }, sc.evenements.slice().sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut)).map(ligneEv)),
      el("form", { class: "cr-form", onsubmit: ajouter }, titreF, tacheF, jourF, debF, finF, el("button", { class: "nt-btn", type: "submit" }, "Ajouter"))),
    el("h3", { class: "sous-titre" }, "Comparaison"),
    el("div", { class: "sc-table" }, el("table", null, el("thead", null, el("tr", null, ["", "Événements", "Heures", "Jour le plus chargé", "Conflits"].map((h) => el("th", null, h)))),
      el("tbody", null, lignesComp.map(({ x, a }) => el("tr", { class: x.id === sc.id ? "actif" : x.reel ? "reel" : "" }, el("td", null, x.nom), el("td", null, String(a.nombre)), el("td", null, fmtH(a.minutes)),
        el("td", null, a.jourMax ? JOURS_DISPO[a.jourMax - 1] + " " + fmtH(a.minutesMax) : "—"), el("td", null, String(a.conflits.length))))))),
    el("h3", { class: "sous-titre" }, "Appliquer"),
    !sem ? el("div", { class: "nt-vide" }, "Non disponible : l'agenda de la semaine n'est pas dans les données, impossible de calculer les écarts.")
      : !scenarioUi.apercu ? el("button", { type: "button", class: "nt-btn", onclick: () => { scenarioUi.apercu = true; rafraichirScenarios(); } }, "Préparer l'application…")
      : el("div", { class: "sc-apercu" },
          ecarts.length ? el("ol", null, ecarts.map((x) => el("li", null, x.texte))) : el("p", null, "Aucun écart avec l'agenda réel."),
          el("p", { class: "dp-note" }, "NEXUS n'écrit rien dans Google Agenda. Reporte ces changements toi-même, puis confirme pour garder la trace."),
          el("div", { class: "sc-btns" }, ecarts.length ? el("button", { type: "button", class: "nt-btn", onclick: () => { scenarioUi.apercu = false; garder((e) => { e.liste.find((y) => y.id === sc.id).applique = new Date().toISOString(); }); avis("Noté : changements reportés à la main."); } }, "J'ai reporté ces changements") : null,
            el("button", { type: "button", class: "nt-lien", onclick: () => { scenarioUi.apercu = false; rafraichirScenarios(); } }, "Annuler"))),
    el("details", { class: "dp-details" }, el("summary", null, "Nouveau scénario"), formCreer),
    el("p", { class: "dp-note" }, "Simulation isolée : modifier un scénario ne change ni l'agenda, ni les tâches, ni la semaine idéale. Conflits calculés avec les règles de Disponibilités (sans trajets). Gardé sur cet appareil."));
}
function vueChronos(d) {
  const c = d.chronos, prochain = prochainEvenement(d);
  const libres = creneauxLibres(d).reduce((t, [a, b]) => t + (b - a) / 36e5, 0);
  const fmtH = (x) => { const m = Math.round(x * 60); return Math.floor(m / 60) + " h" + (m % 60 ? " " + String(m % 60).padStart(2, "0") : ""); };
  let dans = "";
  if (prochain) { const [n, u] = rebours(prochain.t); dans = u === "MIN" ? "dans " + n + " min" : u === "JOURS" ? "dans " + n + " jours" : "dans " + n.replace("h", " h "); }
  const cadran = carte("chronos", "chronos", "Cadran 24 h", el("div", { id: "cadran-24" }, cadranInteractif(d)),
    el("div", { class: "nx-ligne" }, el("span", null, "Prochain"), el("span", null, prochain ? prochain.titre + " · " + dans : "rien dans les 7 jours")),
    el("div", { class: "nx-ligne" }, el("span", null, "Occupé aujourd'hui"), el("span", { class: "num" }, fmtH(c.heures_occupees))),
    el("div", { class: "nx-ligne" }, el("span", null, "Libre d'ici 21 h"), el("span", { class: "num" }, fmtH(libres))),
    (c.conflits || []).length ? el("div", { class: "nt-attention", style: "margin-top:10px" }, el("span", { class: "titre" }, icone("alerte", ""), "Conflit"), el("ul", { class: "texte" }, c.conflits.map((x) => el("li", null, x)))) : null);
  const o = ongletModule("chronos"), voir = (...k) => o === "tout" || k.includes(o);
  const bloc = (classe, id, contenu, ...k) => voir(...k) ? el("div", { class: o === "tout" ? classe : "s12", id }, contenu()) : null;
  return el("div", { class: "cx" },
    barreOngletsModule("chronos", [["tout", "Vue d'ensemble"], ["jour", "Aujourd'hui"], ["semaine", "Semaine"], ["calendrier", "Mois et année"], ["temps", "Temps"]]),
    voir("jour") ? el("div", { class: "cx-grille" }, cadran, journee(d)) : null,
    el("div", { class: "grille", style: voir("jour") ? "margin-top:18px" : "" },
      bloc("s12", "preparation", () => cartePreparation(d), "jour"),
      voir("jour") ? el("div", { class: o === "tout" ? "s7" : "s7" }, panneauPlanifier(d)) : null,
      bloc("s12", "disponibilites", () => carteDisponibilites(d), "semaine"),
      voir("jour") ? el("div", { class: "s5", id: "nouvel-evenement" }, panneau("Nouvel événement", el("span", { class: "meta" }, "AGENDA GOOGLE"), "", formEvenement({}))) : null,
      bloc("s12", "semaine", () => vueSemaine(d), "semaine"),
      bloc("s12", "calendrier-chronos", () => carteCalendrierChronos(d), "calendrier"),
      bloc("s7", "focus-sessions", () => carteFocus(d), "temps"),
      bloc("s5", "comptes-rebours", () => carteRebours(), "temps"),
      bloc("s12", "routines", () => carteRoutines(), "temps"),
      bloc("s12", "budget-temps", () => carteBudgetTemps(d), "temps"),
      bloc("s12", "rapport-temps", () => carteRapportTemps(d), "temps"),
      bloc("s12", "semaine-ideale", () => carteSemaineIdeale(d), "semaine"),
      bloc("s12", "scenarios", () => carteScenarios(d), "semaine"),
      bloc("s12", "frise", () => carteFrise(d), "calendrier")));
}
/* Budget temps (spec 6.12) : les 168 heures de la semaine réparties en catégories personnalisables.
   Cible = choisie ici. Planifié = événements de l'agenda de la semaine (lundi à dimanche), classés par mots-clés du titre.
   Mesuré = seulement là où une source existe : séances Hevy (ARÈS) et sessions focus. Ailleurs : « non mesuré », jamais 0. */
const BUDGET_TEMPS_DEFAUT = { focus: "travail", categories: [
  { id: "sommeil", nom: "Sommeil", cible: 56, mots: "" },
  { id: "travail", nom: "Travail", cible: 35, mots: "travail, reunion, client, call, boulot" },
  { id: "sport", nom: "Sport", cible: 5, mots: "sport, salle, muscu, course, footing, yoga" },
  { id: "apprentissage", nom: "Apprentissage", cible: 6, mots: "cours, ecole, bachelor, formation, examen" },
  { id: "projets", nom: "Projets", cible: 5, mots: "projet" },
  { id: "quotidien", nom: "Vie quotidienne", cible: 14, mots: "courses, menage, medecin, dentiste, banque" },
  { id: "deplacements", nom: "Déplacements", cible: 5, mots: "train, vol, trajet, aeroport" },
  { id: "loisirs", nom: "Loisirs", cible: 8, mots: "cine, concert, diner, resto, apero, match" },
  { id: "libre", nom: "Temps libre", cible: 34, mots: "" },
] };
const lireBudgetTemps = () => { const b = lireJson("nexus-budget-temps", null); return b && Array.isArray(b.categories) ? b : JSON.parse(JSON.stringify(BUDGET_TEMPS_DEFAUT)); };
let budgetTempsEdition = false;
function classerEvenement(titre, categories) {
  const t = sansAccent(titre);
  for (const c of categories) for (const m of (c.mots || "").split(",").map((x) => sansAccent(x.trim())).filter(Boolean)) if (t.includes(m)) return c.id;
  return null;
}
function calculBudgetTemps(d, b) {
  const sem = d.chronos.semaine, lundi = sem && sem.lundi;
  const planifie = {}, nonClasses = [];
  for (const e of (sem && sem.evenements) || []) {
    const c = classerEvenement(e.titre, b.categories);
    if (c) planifie[c] = (planifie[c] || 0) + e.minutes; else nonClasses.push(e);
  }
  const fin = lundi ? decalerJour(lundi, 6) : null;
  const mt = lundi ? mesuresTemps(d, lundi, fin, b) : { parCat: {}, exclus: [] };
  const mesure = {};
  for (const [k, v] of Object.entries(mt.parCat)) mesure[k] = { minutes: v.minutes, source: Object.keys(v.sources).join(" + ") };
  // Sans journal Hevy publié, la semaine Hevy reste la source du sport (comme avant).
  if (!mesure.sport && lundi && d.ares && !d.ares.erreur && !d.ares.journal && d.ares.semaine && d.ares.semaine.minutes != null && b.categories.some((c) => c.id === "sport")) mesure.sport = { minutes: d.ares.semaine.minutes, source: "Hevy" };
  return { sem, planifie, nonClasses, mesure, exclus: mt.exclus, totalCible: b.categories.reduce((t2, c) => t2 + (+c.cible || 0), 0),
    totalPlanifie: Object.values(planifie).reduce((t2, x) => t2 + x, 0) + nonClasses.reduce((t2, e) => t2 + e.minutes, 0) };
}
/* Suivi du temps (spec 6.19) : temps mesuré par catégorie sur une période, source par source.
   Hevy (séances du journal) → sport ; sessions focus → catégorie choisie ; sommeil importé de Garmin (ARÈS) → sommeil ;
   saisies à la main (nexus-temps-saisi). Une saisie « sport » le jour d'une séance Hevy n'est pas comptée tant
   qu'elle n'est pas confirmée (doublon possible). Ce qui n'a pas de source reste « non mesuré ». */
const lireTempsSaisi = () => lireJson("nexus-temps-saisi", []);
function mesuresTemps(d, du, au, b) {
  const parCat = {}, exclus = [], cats = new Set(b.categories.map((c) => c.id));
  const ajouter = (cat, minutes, source, date) => { if (!cats.has(cat) || !(minutes > 0)) return; const x = parCat[cat] ||= { minutes: 0, sources: {}, jours: new Set() }; x.minutes += minutes; x.sources[source] = (x.sources[source] || 0) + minutes; if (date) x.jours.add(date); };
  const dans = (date) => date >= du && date <= au;
  const joursHevy = new Set();
  if (d.ares && !d.ares.erreur && d.ares.journal) for (const s of d.ares.journal.seances || []) if (dans(s.date)) { ajouter("sport", s.minutes, "Hevy", s.date); joursHevy.add(s.date); }
  if (b.focus) for (const s of lireJson("nexus-focus-historique", [])) { const j = jourParis(new Date(s.debut)); if (dans(j)) ajouter(b.focus, s.effective || 0, "sessions focus", j); }
  const rec = lireJson("nexus-ares-recup", null);
  if (rec && rec.jours) for (const [j, v] of Object.entries(rec.jours)) if (dans(j) && v && typeof v.sommeil === "number") ajouter("sommeil", v.sommeil, "Garmin (import)", j);
  for (const e of lireTempsSaisi()) {
    if (!dans(e.date)) continue;
    if (e.categorie === "sport" && joursHevy.has(e.date) && !e.confirme) { exclus.push(e); continue; }
    ajouter(e.categorie, e.minutes, "saisie", e.date);
  }
  const total = Object.values(parCat).reduce((s, x) => s + x.minutes, 0);
  return { parCat, exclus, total };
}
function carteBudgetTemps(d) {
  const b = lireBudgetTemps(), r = calculBudgetTemps(d, b);
  const redessiner = () => { const z = $("budget-temps"); if (z) z.replaceChildren(carteBudgetTemps(d)); };
  const garder = (x) => { garderJson("nexus-budget-temps", x); redessiner(); };
  const h = (min) => { const hh = Math.floor(min / 60), mm = Math.round(min % 60); return hh + " h" + (mm ? " " + String(mm).padStart(2, "0") : ""); };
  const echelle = Math.max(1, ...b.categories.map((c) => Math.max(+c.cible || 0, (r.planifie[c.id] || 0) / 60)));
  const lignes = el("div", { class: "bt-table", role: "table", "aria-label": "Budget temps de la semaine" },
    el("div", { class: "bt-ligne bt-entete", role: "row" }, ["Catégorie", "Cible", "Planifié", "Mesuré", "Pointillé : cible · barre : planifié"].map((x, i) => el("span", { role: "columnheader", class: i && i < 4 ? "num" : i === 4 ? "bt-legende" : null }, x))),
    b.categories.map((c) => {
      const p = r.planifie[c.id] || 0, m = r.mesure[c.id];
      return el("div", { class: "bt-ligne", role: "row" },
        el("span", { role: "cell", class: "bt-nom" }, c.nom),
        el("span", { role: "cell", class: "num" }, (+c.cible || 0).toLocaleString("fr-FR") + " h"),
        el("span", { role: "cell", class: "num" }, r.sem && !r.sem.erreur ? h(p) : "—"),
        el("span", { role: "cell", class: "num" + (m ? "" : " bt-nm") }, m ? h(m.minutes) : "non mesuré", m ? el("small", null, m.source) : null),
        el("span", { role: "cell", class: "bt-barres", "aria-hidden": "true" },
          el("span", { class: "bt-cible", style: "width:" + ((+c.cible || 0) / echelle * 100).toFixed(1) + "%" }),
          el("span", { class: "bt-plan", style: "width:" + (p / 60 / echelle * 100).toFixed(1) + "%" })));
    }));
  const reste = 168 - r.totalCible;
  const edition = budgetTempsEdition ? el("div", { class: "bt-edition" },
    b.categories.map((c, i) => el("div", { class: "bt-edit-ligne" },
      el("input", { type: "text", value: c.nom, maxlength: 30, "aria-label": "Nom de la catégorie", onchange: (e) => { b.categories[i].nom = e.target.value.trim() || c.nom; garder(b); } }),
      el("input", { type: "number", min: 0, max: 168, step: 0.5, value: c.cible, "aria-label": "Cible en heures pour " + c.nom, onchange: (e) => { b.categories[i].cible = Math.max(0, Math.min(168, +e.target.value || 0)); garder(b); } }),
      el("input", { type: "text", value: c.mots, placeholder: "mots-clés du titre, séparés par des virgules", "aria-label": "Mots-clés pour " + c.nom, onchange: (e) => { b.categories[i].mots = e.target.value; garder(b); } }),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer " + c.nom, onclick: () => { b.categories.splice(i, 1); garder(b); } }, "✕"))),
    el("div", { class: "bt-edit-pied" },
      el("button", { type: "button", class: "nt-lien", onclick: () => { b.categories.push({ id: "c" + Date.now().toString(36), nom: "Nouvelle catégorie", cible: 0, mots: "" }); garder(b); } }, "+ Ajouter une catégorie"),
      el("label", null, "Les sessions focus comptent pour ", el("select", { "aria-label": "Catégorie des sessions focus", onchange: (e) => { b.focus = e.target.value; garder(b); } },
        el("option", { value: "" }, "aucune catégorie"), b.categories.map((c) => el("option", { value: c.id, selected: b.focus === c.id }, c.nom)))),
      el("button", { type: "button", class: "nt-lien", onclick: () => { localStorage.removeItem("nexus-budget-temps"); redessiner(); } }, "Revenir aux catégories d'exemple"))) : null;
  return carte("chronos", "chronos", "Budget temps · 168 h",
    el("p", { class: "hx-note bt-resume" }, "Cibles : " + r.totalCible.toLocaleString("fr-FR") + " h sur 168" + (reste > 0 ? " (" + reste.toLocaleString("fr-FR") + " h non attribuées)" : reste < 0 ? " · dépasse de " + (-reste).toLocaleString("fr-FR") + " h" : "") +
      (r.sem && !r.sem.erreur ? " · planifié cette semaine : " + h(r.totalPlanifie) + " dans l'agenda" : " · agenda de la semaine non disponible")
      + " · mesuré : " + h(Object.values(r.mesure).reduce((s2, x) => s2 + x.minutes, 0)) + " sur 168 h (" + Object.keys(r.mesure).length + " catégorie" + (Object.keys(r.mesure).length > 1 ? "s" : "") + " sur " + b.categories.length + " avec une source), le reste n'est pas mesuré"),
    lignes,
    r.nonClasses.length ? el("details", { class: "bt-nc" }, el("summary", null, "Non classé : " + h(r.nonClasses.reduce((t2, e) => t2 + e.minutes, 0)) + " (" + r.nonClasses.length + " événement" + (r.nonClasses.length > 1 ? "s" : "") + ")"),
      el("ul", null, r.nonClasses.map((e) => el("li", null, e.titre + " · " + h(e.minutes)))), el("p", { class: "hx-note" }, "Ajoute un mot de leur titre à une catégorie pour les classer.")) : null,
    saisieTemps(b, r, redessiner),
    edition,
    el("div", { class: "nt-carte-pied" },
      el("button", { type: "button", class: "nt-lien nx-lien", "aria-expanded": String(budgetTempsEdition), onclick: () => { budgetTempsEdition = !budgetTempsEdition; redessiner(); } }, budgetTempsEdition ? "Terminer" : "Personnaliser les catégories"),
      el("span", { class: "nt-etat " + (r.sem && !r.sem.erreur ? "ok" : "inconnu") }, el("span", { class: "signe" }, r.sem && !r.sem.erreur ? "●" : "○"), "Google Agenda " + sync(d) + " · cibles sur cet appareil")));
}
/** Saisie manuelle de temps passé (source « saisie »), et doublons possibles avec Hevy à confirmer. */
function saisieTemps(b, r, redessiner) {
  const changer = (f) => { const l = lireTempsSaisi(); f(l); garderJson("nexus-temps-saisi", l); redessiner(); const z = $("rapport-temps"); if (z) z.replaceChildren(carteRapportTemps(donneesEspace(donnees))); };
  const date = el("input", { type: "date", value: jourParis(new Date()), "aria-label": "Date du temps saisi" });
  const cat = el("select", { "aria-label": "Catégorie du temps saisi" }, b.categories.map((c) => el("option", { value: c.id }, c.nom)));
  const minutes = el("input", { type: "number", min: 5, max: 1440, step: 5, placeholder: "min", "aria-label": "Minutes" });
  const note = el("input", { type: "text", maxlength: 60, placeholder: "Note (facultatif)", "aria-label": "Note" });
  const recentes = lireTempsSaisi().slice(-6).reverse();
  const nomCat = (id) => (b.categories.find((c) => c.id === id) || { nom: id }).nom;
  return el("details", { class: "dp-details", open: saisieTempsOuverte || null }, el("summary", { onclick: (e) => { saisieTempsOuverte = !e.currentTarget.parentNode.open; } }, "Saisir du temps passé"),
    el("form", { class: "cr-form", onsubmit: (e) => { e.preventDefault(); const m = Math.round(+minutes.value); if (!date.value || !(m >= 1 && m <= 1440)) return avis("Date ou durée invalide.", true);
      changer((l) => l.push({ id: "t" + Date.now().toString(36), date: date.value, categorie: cat.value, minutes: m, note: note.value.trim() })); } }, date, cat, minutes, note, el("button", { class: "nt-btn", type: "submit" }, "Ajouter")),
    r.exclus && r.exclus.length ? el("div", { class: "nt-attention" }, el("span", { class: "titre" }, icone("alerte", ""), "Doublon possible"),
      el("ul", { class: "texte" }, r.exclus.map((x) => el("li", null, "Saisie sport du " + x.date.slice(8, 10) + "/" + x.date.slice(5, 7) + " (" + x.minutes + " min) : une séance Hevy existe ce jour-là, elle n'est pas comptée. ",
        el("button", { type: "button", class: "nt-lien", onclick: () => changer((l) => { const y = l.find((z) => z.id === x.id); if (y) y.confirme = true; }) }, "Compter quand même"))))) : null,
    recentes.length ? el("ul", { class: "dp-protegees" }, recentes.map((x) => el("li", null, x.date.slice(8, 10) + "/" + x.date.slice(5, 7) + " · " + nomCat(x.categorie) + " · " + x.minutes + " min" + (x.note ? " · " + x.note : ""),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer la saisie du " + x.date, onclick: () => changer((l) => { const i = l.findIndex((z) => z.id === x.id); if (i > -1) l.splice(i, 1); }) }, "✕")))) : null,
    el("p", { class: "dp-note" }, "Une saisie s'ajoute aux sources automatiques (Hevy, sessions focus, sommeil importé de Garmin). Gardé sur cet appareil."));
}
let saisieTempsOuverte = false;
/* Rapports du temps (spec 6.20) : semaine, mois, trimestre, année (en cours ou précédents). Mesuré par source, couverture,
   temps non mesuré (jamais compté comme libre), sessions focus, routines prévu / fait. Planifié seulement pour la semaine
   en cours : l'agenda publié ne couvre que celle-là. */
let rapportTemps = { type: "semaine", decalage: 0 };
function periodeRapportTemps(type, decalage) {
  const auj = jourParis(new Date()), [a, m] = [+auj.slice(0, 4), +auj.slice(5, 7)];
  const iso = (y, mo, j) => new Date(Date.UTC(y, mo - 1, j)).toISOString().slice(0, 10);
  if (type === "semaine") { const l = decalerJour(auj, 1 - jourSemaine(auj) + 7 * decalage); return { du: l, au: decalerJour(l, 6), nom: "Semaine du " + l.slice(8, 10) + "/" + l.slice(5, 7) }; }
  if (type === "mois") { const du = iso(a, m + decalage, 1); return { du, au: iso(+du.slice(0, 4), +du.slice(5, 7) + 1, 0), nom: new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(du + "T12:00:00Z")).replace(/^./, (c) => c.toUpperCase()) }; }
  if (type === "trimestre") { const q = Math.floor((m - 1) / 3) + decalage, y = a + Math.floor(q / 4), qq = ((q % 4) + 4) % 4; return { du: iso(y, qq * 3 + 1, 1), au: iso(y, qq * 3 + 4, 0), nom: "T" + (qq + 1) + " " + y }; }
  return { du: iso(a + decalage, 1, 1), au: iso(a + decalage, 12, 31), nom: "Année " + (a + decalage) };
}
function carteRapportTemps(d) {
  const b = lireBudgetTemps(), p = periodeRapportTemps(rapportTemps.type, rapportTemps.decalage), auj = jourParis(new Date());
  const fin = p.au < auj ? p.au : auj, jours = Math.max(0, Math.round((Date.parse(fin) - Date.parse(p.du)) / 864e5) + 1);
  const mt = mesuresTemps(d, p.du, fin, b), heures = jours * 24 * 60;
  const h = (min) => { const hh = Math.floor(min / 60), mm = Math.round(min % 60); return hh ? hh + " h" + (mm ? " " + String(mm).padStart(2, "0") : "") : mm + " min"; };
  const redessiner = () => { const z = $("rapport-temps"); if (z) z.replaceChildren(carteRapportTemps(d)); };
  const focus = lireJson("nexus-focus-historique", []).filter((s) => { const j = jourParis(new Date(s.debut)); return j >= p.du && j <= fin; });
  let prevu = 0, fait = 0;
  const routines = lireRoutines(), journal = lireJournalRoutines();
  if (routines.length) for (let k = 0; k < jours; k++) for (const o of occurrencesRoutines(decalerJour(p.du, k), routines, journal)) { if (o.etat === "annule" || o.etat === "reporte") continue; prevu++; if (o.etat === "fait") fait++; }
  const sem = d.chronos.semaine, planifiable = rapportTemps.type === "semaine" && sem && !sem.erreur && sem.lundi === p.du;
  const planifie = planifiable ? calculBudgetTemps(d, b) : null;
  const ligne = (n, v, sous) => el("div", { class: "nx-ligne" }, el("span", null, n), el("span", { class: "num" }, v, sous ? el("small", { class: "rt-sous" }, " " + sous) : null));
  return carte("chronos", "chronos", "Rapport du temps",
    el("div", { class: "sc-tete" },
      segment([["semaine", "Semaine"], ["mois", "Mois"], ["trimestre", "Trimestre"], ["annee", "Année"]], rapportTemps.type, (v) => { rapportTemps = { type: v, decalage: 0 }; redessiner(); }, "Période du rapport"),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Période précédente", onclick: () => { rapportTemps.decalage--; redessiner(); } }, "‹"),
      el("b", { class: "rt-nom" }, p.nom),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Période suivante", disabled: rapportTemps.decalage >= 0 || null, onclick: () => { rapportTemps.decalage++; redessiner(); } }, "›")),
    jours === 0 ? el("div", { class: "nt-vide" }, "Période à venir.") : el("div", null,
      ligne("Temps mesuré", h(mt.total), "sur " + h(heures) + " (" + Math.round(mt.total / heures * 100) + " %)"),
      ligne("Non mesuré", h(heures - mt.total), "inconnu, pas compté comme libre"),
      ligne("Temps planifié", planifie ? h(planifie.totalPlanifie) : "non disponible", planifie ? "agenda Google" : "l'agenda publié ne couvre que la semaine en cours"),
      el("h3", { class: "sous-titre" }, "Par activité"),
      b.categories.map((c) => { const x = mt.parCat[c.id], pl = planifie ? planifie.planifie[c.id] || 0 : null;
        return ligne(c.nom, x ? h(x.minutes) : "non mesuré", (x ? Object.entries(x.sources).map(([s2, m]) => s2 + " " + h(m)).join(" · ") + " · " + x.jours.size + " j sur " + jours : "") + (pl != null ? (x ? " · " : "") + "planifié " + h(pl) : "") + (rapportTemps.type === "semaine" && +c.cible ? " · cible " + c.cible + " h" : "")); }),
      el("h3", { class: "sous-titre" }, "Focus et routines"),
      ligne("Sessions focus", focus.length ? focus.length + " · " + h(focus.reduce((s2, x) => s2 + (x.effective || 0), 0)) : "aucune", "sur cet appareil"),
      ligne("Routines", prevu ? fait + " faites sur " + prevu + " prévues (" + Math.round(fait / prevu * 100) + " %)" : "aucune prévue", prevu ? "annulées et reportées exclues" : ""),
      mt.exclus.length ? el("p", { class: "dp-note" }, mt.exclus.length + " saisie(s) sport non comptée(s) : séance Hevy le même jour (à confirmer dans Budget temps).") : null),
    el("p", { class: "dp-note" }, "Sources : séances Hevy (journal publié), sessions focus et saisies de cet appareil, sommeil importé de Garmin dans ARÈS. Une catégorie sans source reste « non mesuré », jamais 0."));
}
/* Semaine idéale (spec 6.11) : modèles de semaine en blocs (jour, heures, catégorie du budget temps), comparés à
   l'agenda réel de la semaine. Simulation seulement : rien n'est écrit dans Google Agenda. « Appliquer » reporte les
   heures du modèle dans les cibles du budget temps, après un aperçu avant / après. Gardé sur cet appareil. */
const TEINTES_CATEGORIES = ["var(--nt-hermes)", "var(--nt-chronos)", "var(--nt-ares)", "var(--nt-pheme)", "var(--nt-ploutos)", "var(--nt-info)", "var(--nt-argent)", "var(--nt-titane)", "var(--nt-alerte)"];
const MODELES_SEMAINE = () => {
  const b = (jours, debut, fin, categorie, titre) => jours.map((jour) => ({ jour, debut, fin, categorie, titre }));
  const ouvres = [1, 2, 3, 4, 5];
  return [
    { id: "classique", nom: "Semaine classique", exemple: true, blocs: [...b(ouvres, "09:00", "12:30", "travail", "Travail"), ...b(ouvres, "14:00", "18:00", "travail", "Travail"), ...b([2, 4], "18:30", "20:00", "sport", "Sport"), ...b([6], "10:00", "12:00", "quotidien", "Courses, maison"), ...b([7], "18:00", "19:00", "projets", "Revue de la semaine")] },
    { id: "intensive", nom: "Semaine intensive", exemple: true, blocs: [...b(ouvres, "08:00", "13:00", "travail", "Travail"), ...b(ouvres, "14:00", "19:30", "travail", "Travail"), ...b([6], "09:00", "12:00", "travail", "Rattrapage"), ...b([3], "19:30", "20:30", "sport", "Sport")] },
    { id: "vacances", nom: "Semaine de vacances", exemple: true, blocs: [...b([1, 2, 3, 4, 5, 6, 7], "10:00", "12:00", "loisirs", "Sortie"), ...b([1, 3, 5], "17:00", "18:00", "sport", "Sport")] },
    { id: "deplacement", nom: "Semaine de déplacement", exemple: true, blocs: [...b([1], "07:00", "10:00", "deplacements", "Trajet aller"), ...b([2, 3, 4], "09:00", "18:00", "travail", "Sur place"), ...b([5], "16:00", "19:00", "deplacements", "Trajet retour")] },
    { id: "sport", nom: "Semaine orientée sport", exemple: true, blocs: [...b(ouvres, "09:00", "17:00", "travail", "Travail"), ...b([1, 2, 4, 5], "18:00", "19:30", "sport", "Séance"), ...b([6], "10:00", "12:00", "sport", "Sortie longue")] },
  ];
};
const lireSemaines = () => { const x = lireJson("nexus-semaines-ideales", null); return Array.isArray(x) && x.length ? x : MODELES_SEMAINE(); };
let semaineIdeale = { modele: null, apercu: false };
const minutesDe = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
function heuresModele(m) { const r = {}; for (const b of m.blocs) r[b.categorie] = (r[b.categorie] || 0) + Math.max(0, minutesDe(b.fin) - minutesDe(b.debut)); return r; }
function carteSemaineIdeale(d) {
  const modeles = lireSemaines(), bt = lireBudgetTemps();
  const m = modeles.find((x) => x.id === (semaineIdeale.modele || lirePref("nexus-semaine-modele", modeles[0].id))) || modeles[0];
  const redessiner = () => { const z = $("semaine-ideale"); if (z) z.replaceChildren(carteSemaineIdeale(d)); };
  const garder = (l) => { garderJson("nexus-semaines-ideales", l); redessiner(); };
  const changerModele = (f) => { const l = lireSemaines(), x = l.find((y) => y.id === m.id); f(x); delete x.exemple; garder(l); };
  const couleur = (cat) => TEINTES_CATEGORIES[Math.max(0, bt.categories.findIndex((c) => c.id === cat)) % TEINTES_CATEGORIES.length];
  const nomCat = (cat) => (bt.categories.find((c) => c.id === cat) || { nom: "Sans catégorie" }).nom;
  // Grille de la semaine, 6 h à 24 h : blocs du modèle en aplat, événements réels en contour.
  const H0 = 6, H1 = 24, W = 980, G = 36, LJ = (W - G) / 7, PH = 22, H = (H1 - H0) * PH + 24;
  const y = (min) => 24 + (min / 60 - H0) * PH;
  const sem = d.chronos.semaine, reels = sem && !sem.erreur ? sem.evenements : null;
  const grille = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "si-grille", role: "img", "aria-label": "Semaine idéale « " + m.nom + " » comparée à l'agenda : " + m.blocs.length + " blocs, " + (reels ? reels.length + " événements réels" : "agenda non disponible") },
    JOURS_COURTS.map((j, i) => s("text", { x: G + i * LJ + LJ / 2, y: 14, "text-anchor": "middle", fill: "var(--nt-texte-3)", style: "font:500 11px var(--nt-mono)" }, j.toUpperCase())),
    Array.from({ length: H1 - H0 + 1 }, (_, k) => [s("line", { x1: G, x2: W, y1: 24 + k * PH, y2: 24 + k * PH, stroke: "var(--nt-bord-doux)" }),
      (k % 2 === 0 && k < H1 - H0) ? s("text", { x: G - 6, y: 28 + k * PH, "text-anchor": "end", fill: "var(--nt-texte-3)", style: "font:400 9.5px var(--nt-mono)" }, String(H0 + k).padStart(2, "0")) : null]).flat(),
    m.blocs.map((b) => s("rect", { x: G + (b.jour - 1) * LJ + 3, y: y(minutesDe(b.debut)), width: LJ - 6, height: Math.max(3, y(minutesDe(b.fin)) - y(minutesDe(b.debut))), rx: 4, fill: couleur(b.categorie), opacity: .28 })),
    (reels || []).map((e) => {
      const dt = new Date(e.debut), jour = jourParis(dt), j = Math.round((Date.parse(jour) - Date.parse(sem.lundi)) / 864e5);
      if (j < 0 || j > 6) return null;
      const debutMin = Math.round(heureParis(dt) * 60);
      return s("rect", { x: G + j * LJ + 8, y: y(Math.max(H0 * 60, debutMin)), width: LJ - 16, height: Math.max(3, e.minutes / 60 * PH), rx: 3, fill: "none", stroke: "var(--nt-texte)", "stroke-width": 1.2, "stroke-dasharray": "4 2" });
    }));
  // Comparaison par catégorie : modèle contre agenda réel (classé par les mots-clés du budget temps).
  const hm = heuresModele(m), reel = reels ? calculBudgetTemps(d, bt).planifie : null;
  const cats = [...new Set([...Object.keys(hm), ...Object.keys(reel || {})])];
  const h = (min) => (Math.round(min / 6) / 10).toLocaleString("fr-FR") + " h";
  const comparaison = el("div", { class: "si-comp", role: "table", "aria-label": "Modèle comparé à l'agenda" },
    el("div", { class: "si-comp-l si-comp-t", role: "row" }, ["Catégorie", "Modèle", "Agenda", "Écart"].map((x) => el("span", { role: "columnheader" }, x))),
    cats.map((c) => { const a = hm[c] || 0, b2 = reel ? reel[c] || 0 : null; return el("div", { class: "si-comp-l", role: "row" },
      el("span", { role: "cell" }, el("i", { style: "background:" + couleur(c), "aria-hidden": "true" }), nomCat(c)), el("span", { role: "cell" }, h(a)),
      el("span", { role: "cell" }, b2 == null ? "—" : h(b2)), el("span", { role: "cell", class: b2 == null ? "" : b2 - a > 30 ? "plus" : a - b2 > 30 ? "moins" : "" }, b2 == null ? "non disponible" : (b2 - a >= 0 ? "+" : "−") + h(Math.abs(b2 - a)))); }));
  // Aperçu avant application aux cibles du budget temps.
  const apercu = semaineIdeale.apercu ? el("div", { class: "si-apercu", role: "region", "aria-label": "Aperçu avant application" },
    el("b", null, "Aperçu : cibles du budget temps"),
    el("ul", null, bt.categories.filter((c) => hm[c.id] != null).map((c) => el("li", null, c.nom + " : " + (+c.cible).toLocaleString("fr-FR") + " h → " + (Math.round(hm[c.id] / 30) / 2).toLocaleString("fr-FR") + " h"))),
    el("p", { class: "hx-note" }, "Les autres catégories ne changent pas. Google Agenda n'est pas modifié."),
    el("div", { class: "si-boutons" },
      el("button", { class: "nt-btn", type: "button", onclick: () => { const b3 = lireBudgetTemps(); for (const c of b3.categories) if (hm[c.id] != null) c.cible = Math.round(hm[c.id] / 30) / 2; garderJson("nexus-budget-temps", b3); semaineIdeale.apercu = false; const z = $("budget-temps"); if (z) z.replaceChildren(carteBudgetTemps(d)); redessiner(); avis("Cibles du budget temps mises à jour depuis « " + m.nom + " »."); } }, "Appliquer aux cibles"),
      el("button", { class: "nt-lien", type: "button", onclick: () => { semaineIdeale.apercu = false; redessiner(); } }, "Annuler"))) : null;
  // Édition des blocs.
  const jour = el("select", { "aria-label": "Jour du bloc" }, JOURS_COURTS.map((j, i) => el("option", { value: i + 1 }, j)));
  const debut = el("input", { type: "time", value: "09:00", "aria-label": "Début du bloc" }), fin = el("input", { type: "time", value: "10:00", "aria-label": "Fin du bloc" });
  const cat = el("select", { "aria-label": "Catégorie du bloc" }, bt.categories.map((c) => el("option", { value: c.id }, c.nom)));
  const titre = el("input", { type: "text", maxlength: 40, placeholder: "Libellé (facultatif)", "aria-label": "Libellé du bloc" });
  const form = el("form", { class: "si-form", onsubmit: (e) => { e.preventDefault(); if (fin.value <= debut.value) return avis("La fin doit suivre le début (même jour).", true);
    changerModele((x) => x.blocs.push({ jour: +jour.value, debut: debut.value, fin: fin.value, categorie: cat.value, titre: titre.value.trim() || nomCat(cat.value) })); } },
    jour, debut, fin, cat, titre, el("button", { class: "nt-lien", type: "submit" }, "+ Bloc"));
  const blocs = el("ul", { class: "si-blocs" }, m.blocs.map((b, i) => ({ b, i })).sort((a, c) => a.b.jour - c.b.jour || a.b.debut.localeCompare(c.b.debut)).map(({ b, i }) => el("li", null,
    el("i", { style: "background:" + couleur(b.categorie), "aria-hidden": "true" }), JOURS_COURTS[b.jour - 1] + " " + b.debut + "–" + b.fin + " · " + b.titre,
    el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer le bloc " + JOURS_COURTS[b.jour - 1] + " " + b.debut, onclick: () => changerModele((x) => x.blocs.splice(i, 1)) }, "✕"))));
  return carte("chronos", "chronos", "Semaine idéale",
    el("div", { class: "hx-barre si-barre" },
      el("select", { "aria-label": "Modèle de semaine", onchange: (e) => { semaineIdeale.modele = e.target.value; garderPref("nexus-semaine-modele", e.target.value); semaineIdeale.apercu = false; redessiner(); } },
        modeles.map((x) => el("option", { value: x.id, selected: x.id === m.id }, x.nom + (x.exemple ? " (exemple)" : "")))),
      el("button", { class: "nt-lien", type: "button", onclick: () => { const nom = "Copie de " + m.nom; const l = lireSemaines(); const c = { ...JSON.parse(JSON.stringify(m)), id: "si" + Date.now().toString(36), nom }; delete c.exemple; l.push(c); semaineIdeale.modele = c.id; garderPref("nexus-semaine-modele", c.id); garder(l); } }, "Dupliquer"),
      el("button", { class: "nt-lien", type: "button", onclick: () => { semaineIdeale.apercu = true; redessiner(); } }, "Appliquer aux cibles…"),
      m.exemple ? null : el("input", { type: "text", class: "si-nom", value: m.nom, "aria-label": "Nom du modèle", onchange: (e) => changerModele((x) => { x.nom = e.target.value.trim() || x.nom; }) })),
    el("p", { class: "hx-note" }, "Aplats : le modèle. Contours pointillés : l'agenda réel de la semaine. Simulation seulement, Google Agenda n'est jamais modifié ici."),
    grille, apercu,
    el("div", { class: "si-bas" }, comparaison, el("div", null, el("h4", { class: "si-h4" }, "Blocs du modèle (" + m.blocs.length + ")"), blocs, form)),
    piedInfo(h(Object.values(hm).reduce((a, b) => a + b, 0)) + " planifiées dans le modèle", reels ? "Google Agenda " + sync(d) + " · modèles sur cet appareil" : "Agenda de la semaine non disponible", reels ? "ok" : "inconnu"));
}
/* Routines (spec 6.14) : quotidiennes, hebdomadaires, mensuelles ou tous les N jours. Chaque occurrence peut être
   faite, annulée (exception) ou reportée à une autre date. Le prévu et le réalisé sont comptés séparément.
   Gardé sur cet appareil (nexus-routines, nexus-routines-journal). */
const FREQ_ROUTINES = [["quotidienne", "Chaque jour"], ["hebdomadaire", "Certains jours de la semaine"], ["mensuelle", "Chaque mois"], ["intervalle", "Tous les N jours"]];
const JOURS_COURTS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
const lireRoutines = () => lireJson("nexus-routines", []);
let routinesGerer = false;
const lireJournalRoutines = () => lireJson("nexus-routines-journal", {});
function jourSemaine(iso) { return (new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7 + 1; }
function decalerJour(iso, n) { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function routinePrevue(r, iso) {
  if (iso < r.debut) return false;
  if (r.frequence === "quotidienne") return true;
  if (r.frequence === "hebdomadaire") return (r.jours || []).includes(jourSemaine(iso));
  if (r.frequence === "mensuelle") {
    const dernier = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).getUTCDate();
    return +iso.slice(8, 10) === Math.min(r.jourMois || 1, dernier);
  }
  if (r.frequence === "intervalle") return Math.round((Date.parse(iso) - Date.parse(r.debut)) / 864e5) % Math.max(1, r.n || 1) === 0;
  return false;
}
function descRoutine(r) {
  return r.frequence === "quotidienne" ? "chaque jour" : r.frequence === "hebdomadaire" ? (r.jours || []).map((j) => JOURS_COURTS[j - 1]).join(", ")
    : r.frequence === "mensuelle" ? "le " + (r.jourMois || 1) + " de chaque mois" : "tous les " + (r.n || 1) + " jours";
}
// Occurrences d'un jour : celles prévues ce jour-là, plus celles reportées vers lui. État : fait, annule, reporte ou a-faire.
function occurrencesRoutines(iso, routines = lireRoutines(), journal = lireJournalRoutines()) {
  const out = [];
  for (const r of routines) {
    const j = (journal[iso] || {})[r.id];
    if (routinePrevue(r, iso)) out.push({ r, iso, origine: iso, etat: j ? j.etat : "a-faire", vers: j && j.vers });
  }
  for (const [jour, entrees] of Object.entries(journal)) for (const [rid, e] of Object.entries(entrees))
    if (e.etat === "reporte" && e.vers === iso) { const r = routines.find((x) => x.id === rid); if (r) out.push({ r, iso, origine: jour, reportee: true, etat: (e.suite || "a-faire") }); }
  return out;
}
function bilanRoutine(r, fin, jours = 28) {
  let prevu = 0, fait = 0;
  for (let k = 0; k < jours; k++) {
    const iso = decalerJour(fin, -k);
    for (const o of occurrencesRoutines(iso, [r])) {
      if (o.etat === "annule" || o.etat === "reporte") continue;
      prevu++; if (o.etat === "fait") fait++;
    }
  }
  return { prevu, fait };
}
function carteRoutines(accueil = false) {
  const auj = jourParis(new Date()), routines = lireRoutines();
  const redessiner = () => { if (courant === "nexus") rendre(); else { const z = $("routines"); if (z) z.replaceChildren(carteRoutines()); } };
  const noter = (o, etat, vers) => {
    const j = lireJournalRoutines();
    if (o.reportee) { const e = j[o.origine][o.r.id]; if (etat === "a-faire") delete e.suite; else e.suite = etat; }
    else { j[o.iso] ||= {}; if (etat === "a-faire") delete j[o.iso][o.r.id]; else j[o.iso][o.r.id] = vers ? { etat, vers } : { etat }; }
    garderJson("nexus-routines-journal", j); redessiner();
  };
  const occ = occurrencesRoutines(auj, routines);
  const NOMS = { fait: "Fait", annule: "Annulée aujourd'hui", reporte: "Reportée", "a-faire": "À faire" };
  const lignes = occ.length ? el("ul", { class: "rt-liste" }, occ.map((o) => el("li", { class: "rt-ligne " + o.etat },
    el("button", { type: "button", class: "rt-coche", role: "checkbox", "aria-checked": String(o.etat === "fait"), "aria-label": o.r.titre + " : fait",
      disabled: o.etat === "annule" || o.etat === "reporte", onclick: () => noter(o, o.etat === "fait" ? "a-faire" : "fait") }, o.etat === "fait" ? "✓" : ""),
    el("span", { class: "rt-corps" }, el("b", null, o.r.titre), el("small", null, (o.reportee ? "reportée du " + fmtJour.format(new Date(o.origine + "T12:00:00")) : descRoutine(o.r)) + (o.r.heure ? " · " + o.r.heure : "") + " · " + NOMS[o.etat] + (o.etat === "reporte" ? " au " + fmtJour.format(new Date(o.vers + "T12:00:00")) : ""))),
    accueil ? null : el("span", { class: "rt-actions" },
      o.etat === "a-faire" && !o.reportee ? el("button", { type: "button", class: "nt-lien", onclick: () => noter(o, "reporte", decalerJour(auj, 1)) }, "Reporter à demain") : null,
      o.etat === "a-faire" ? el("button", { type: "button", class: "nt-lien", onclick: () => noter(o, "annule") }, "Annuler aujourd'hui") : null,
      o.etat === "annule" || o.etat === "reporte" ? el("button", { type: "button", class: "nt-lien", onclick: () => noter(o, "a-faire") }, "Rétablir") : null))))
    : el("div", { class: "nt-vide" }, routines.length ? "Aucune routine prévue aujourd'hui." : "Aucune routine.", el("span", { class: "sous" }, routines.length || accueil ? "" : "Crée-en une ci-dessous : chaque jour, certains jours, chaque mois ou tous les N jours."));
  if (accueil) return carte("chronos", "taches", "Routines du jour", lignes,
    piedCarte("Gérer", () => { aller("chronos"); setTimeout(() => montrer("routines")?.scrollIntoView({ block: "start" }), 60); }, "Sur cet appareil", "inconnu"));
  // Création
  const titre = el("input", { type: "text", maxlength: 60, required: true, placeholder: "ex. Lecture 20 min, revue du dimanche", "aria-label": "Nom de la routine" });
  const freq = el("select", { "aria-label": "Fréquence", onchange: () => majChamps() }, FREQ_ROUTINES.map(([v, n]) => el("option", { value: v }, n)));
  const jours = el("span", { class: "rt-jours", role: "group", "aria-label": "Jours" }, JOURS_COURTS.map((n, i) => el("label", null, el("input", { type: "checkbox", value: i + 1, checked: i < 5 }), n)));
  const jourMois = el("input", { type: "number", min: 1, max: 31, value: 1, "aria-label": "Jour du mois" });
  const n = el("input", { type: "number", min: 2, max: 60, value: 2, "aria-label": "Nombre de jours" });
  const heure = el("input", { type: "time", "aria-label": "Heure (facultative)" });
  const majChamps = () => { jours.hidden = freq.value !== "hebdomadaire"; jourMois.hidden = freq.value !== "mensuelle"; n.hidden = freq.value !== "intervalle"; };
  majChamps();
  const form = el("form", { class: "rt-form", onsubmit: (e) => {
    e.preventDefault(); if (!titre.value.trim()) return;
    const r = { id: "rt" + Date.now().toString(36), titre: titre.value.trim(), frequence: freq.value, debut: auj, heure: heure.value || null };
    if (r.frequence === "hebdomadaire") { r.jours = [...jours.querySelectorAll("input:checked")].map((x) => +x.value); if (!r.jours.length) return avis("Choisis au moins un jour.", true); }
    if (r.frequence === "mensuelle") r.jourMois = Math.min(31, Math.max(1, +jourMois.value || 1));
    if (r.frequence === "intervalle") r.n = Math.max(2, +n.value || 2);
    garderJson("nexus-routines", [...lireRoutines(), r]); redessiner(); avis("Routine créée : " + r.titre + ".");
  } }, titre, freq, jours, jourMois, n, heure, el("button", { class: "nt-btn", type: "submit" }, "Créer"));
  const toutes = routines.length ? el("ul", { class: "rt-toutes" }, routines.map((r) => {
    const b = bilanRoutine(r, auj);
    return el("li", null, el("span", { class: "rt-corps" }, el("b", null, r.titre), el("small", null, descRoutine(r) + (r.heure ? " · " + r.heure : "") + " · depuis le " + fmtJour.format(new Date(r.debut + "T12:00:00")))),
      el("span", { class: "rt-bilan", title: "Réalisé sur prévu, 28 derniers jours (annulées et reportées non comptées)" }, b.prevu ? b.fait + " / " + b.prevu + " réalisées" : "rien de prévu encore"),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Supprimer " + r.titre, onclick: () => { garderJson("nexus-routines", lireRoutines().filter((x) => x.id !== r.id)); redessiner(); avis("Routine supprimée."); } }, "Supprimer"));
  })) : null;
  return carte("chronos", "taches", "Routines", lignes,
    el("details", { class: "rt-gerer", open: !routines.length || routinesGerer, ontoggle: (e) => { routinesGerer = e.target.open; } }, el("summary", null, "Gérer les routines (" + routines.length + ")"), form, toutes,
      el("p", { class: "hx-note" }, "Prévu et réalisé sont comptés à part : une occurrence annulée ou reportée ne compte pas comme manquée. Le bilan couvre les 28 derniers jours.")),
    piedInfo(occ.length ? occ.filter((o) => o.etat === "fait").length + " / " + occ.filter((o) => o.etat !== "annule" && o.etat !== "reporte").length + " faites aujourd'hui" : "Aujourd'hui", "Sur cet appareil", "inconnu"));
}
/* Sessions focus (spec 6.13) : chronomètre avec pause, reprise, fin et annulation, liées à une tâche si on veut.
   Le temps enregistré exclut les pauses ; une session n'est jamais comptée comme « productive ». Gardé sur cet appareil. */
const lireJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } };
const garderJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const sessionFocus = () => lireJson("nexus-session-focus", null);
function tempsEffectif(sf, maintenant = Date.now()) {
  const pauses = sf.pauses.reduce((t, p) => t + ((p.fin || maintenant) - p.debut), 0);
  return Math.max(0, maintenant - sf.debut - pauses);
}
function finirSession(issue) {
  const sf = sessionFocus(); if (!sf) return;
  const maintenant = Date.now();
  if (sf.pauses.length && !sf.pauses[sf.pauses.length - 1].fin) sf.pauses[sf.pauses.length - 1].fin = maintenant;
  if (issue !== "annulee") {
    const h = lireJson("nexus-focus-historique", []);
    h.unshift({ debut: sf.debut, fin: maintenant, prevue: sf.duree, effective: Math.round(tempsEffectif(sf, maintenant) / 60000), tache: sf.tache || "", issue });
    garderJson("nexus-focus-historique", h.slice(0, 100));
  }
  localStorage.removeItem("nexus-session-focus");
  avis(issue === "annulee" ? "Session annulée, rien n'est enregistré." : "Session enregistrée : " + Math.round(tempsEffectif(sf, maintenant) / 60000) + " min.");
  majFocus();
}
function demarrerSession(duree, tache) {
  garderJson("nexus-session-focus", { debut: Date.now(), duree, tache, pauses: [] });
  majFocus();
}
function basculerPause() {
  const sf = sessionFocus(); if (!sf) return;
  const der = sf.pauses[sf.pauses.length - 1];
  if (der && !der.fin) der.fin = Date.now(); else sf.pauses.push({ debut: Date.now(), fin: null });
  garderJson("nexus-session-focus", sf); majFocus();
}
function majFocus() { suivreFocus(); const z = $("focus-sessions"); if (z && donnees) z.replaceChildren(carteFocus(donnees)); majPastilleFocus(); }
function majPastilleFocus() {
  const sf = sessionFocus(), z = document.querySelector("#focus-sessions .cf-temps");
  if (!sf) return;
  const reste = sf.duree * 60000 - tempsEffectif(sf);
  if (reste <= 0) { finirSession("terminee"); if (notifsActives && notifsActives() && navigator.serviceWorker) navigator.serviceWorker.ready.then((r) => r.showNotification("Session focus terminée", { body: sf.tache || "Pause méritée.", icon: "icone-192.png" })).catch(() => {}); return; }
  if (z) { const m = Math.floor(reste / 60000), s2 = Math.floor(reste / 1000) % 60; z.textContent = String(m).padStart(2, "0") + ":" + String(s2).padStart(2, "0"); }
}
// Le chronomètre ne tourne que pendant une session (pas de minuterie permanente).
let minuterieFocus = null;
function suivreFocus() {
  if (sessionFocus() && !minuterieFocus) minuterieFocus = setInterval(majPastilleFocus, 1000);
  if (!sessionFocus() && minuterieFocus) { clearInterval(minuterieFocus); minuterieFocus = null; }
}
setTimeout(suivreFocus, 0);
function carteFocus(d) {
  const sf = sessionFocus(), h = lireJson("nexus-focus-historique", []);
  const lundi = new Date(); lundi.setHours(0, 0, 0, 0); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const semaine = h.filter((x) => x.debut >= +lundi).reduce((t, x) => t + x.effective, 0);
  let corps;
  if (sf) {
    const enPause = sf.pauses.length && !sf.pauses[sf.pauses.length - 1].fin;
    corps = el("div", { class: "cf-encours" + (enPause ? " pause" : "") },
      el("div", { class: "cf-temps", "aria-live": "off" }, "--:--"),
      el("div", { class: "cf-sous" }, (enPause ? "En pause · " : "") + sf.duree + " min prévues" + (sf.tache ? " · " + sf.tache : "")),
      el("div", { class: "cf-actions" },
        el("button", { class: "nt-btn", type: "button", onclick: basculerPause }, enPause ? "Reprendre" : "Pause"),
        el("button", { class: "nt-btn", type: "button", onclick: () => finirSession("arretee") }, "Terminer"),
        el("button", { class: "nt-lien", type: "button", onclick: () => finirSession("annulee") }, "Annuler")));
  } else {
    const duree = el("select", { "aria-label": "Durée" }, [25, 50, 90].map((m) => el("option", { value: m }, m + " min")), el("option", { value: "autre" }, "Autre…"));
    const autre = el("input", { type: "number", min: 5, max: 240, value: 45, hidden: true, "aria-label": "Durée en minutes", class: "cf-autre" });
    duree.onchange = () => { autre.hidden = duree.value !== "autre"; };
    const tache = el("select", { "aria-label": "Tâche liée" }, el("option", { value: "" }, "Sans tâche"), d.hermes.taches.map((t) => el("option", { value: t.titre }, t.titre.slice(0, 60))));
    corps = el("form", { class: "cf-form", onsubmit: (e) => { e.preventDefault(); const m = duree.value === "autre" ? Math.max(5, Math.min(240, +autre.value || 45)) : +duree.value; demarrerSession(m, tache.value); } },
      duree, autre, tache, el("button", { class: "nt-btn", type: "submit" }, "Démarrer"));
  }
  const issues = { terminee: "terminée", arretee: "arrêtée avant la fin" };
  const r = carte("chronos", "chronos", "Sessions focus", corps,
    el("div", { class: "nx-ligne" }, el("span", null, "Temps enregistré cette semaine"), el("span", { class: "num" }, Math.floor(semaine / 60) + " h " + String(semaine % 60).padStart(2, "0"))),
    h.length ? el("ul", { class: "nt-liste cf-histo" }, h.slice(0, 5).map((x) => el("li", null, el("div", { class: "principal" },
      el("span", { class: "titre" }, x.effective + " min" + (x.tache ? " · " + x.tache : "")),
      el("span", { class: "sous" }, new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: FUSEAU }).format(new Date(x.debut)) + " · " + x.prevue + " min prévues, " + issues[x.issue])))))
      : el("div", { class: "nt-vide" }, "Aucune session pour l'instant."),
    el("p", { class: "ax-mu-note", style: "margin:8px 0 0" }, "Temps enregistré = durée moins les pauses. Une session lancée n'est pas comptée comme du travail productif. Gardé sur cet appareil."));
  if (sf) requestAnimationFrame(majPastilleFocus);
  return r;
}
/* Comptes à rebours (spec 6.17) : échéances, voyages, jalons ; épinglables sur l'accueil. Gardés sur cet appareil. */
const TYPES_REBOURS = [["projet", "Projet"], ["evenement", "Événement"], ["vacances", "Vacances"], ["jalon", "Jalon"], ["objectif", "Objectif"], ["finance", "Finance"]];
const lireRebours = () => lireJson("nexus-rebours", []);
const reboursEpingles = () => lireRebours().filter((x) => x.accueil && x.date >= jourParis(new Date()));
function carteRebours(accueil = false) {
  const tous = lireRebours().sort((a, b) => a.date.localeCompare(b.date));
  const liste = accueil ? reboursEpingles() : tous;
  const changer = (f) => { const l = lireRebours(); f(l); garderJson("nexus-rebours", l); if (courant === "nexus") rendre(); else { const z = $("comptes-rebours"); if (z) z.replaceChildren(carteRebours()); } };
  const titre = el("input", { type: "text", placeholder: "Titre (ex. Vacances au Japon)", maxlength: 80, required: true, "aria-label": "Titre" });
  const date = el("input", { type: "date", required: true, "aria-label": "Date" });
  const type = el("select", { "aria-label": "Type" }, TYPES_REBOURS.map(([v, n]) => el("option", { value: v }, n)));
  const form = accueil ? null : el("form", { class: "cr-form", onsubmit: (e) => { e.preventDefault(); if (!titre.value.trim() || !date.value) return;
    changer((l) => l.push({ id: "r" + Date.now().toString(36), titre: titre.value.trim(), date: date.value, type: type.value, accueil: true })); } },
    titre, date, type, el("button", { class: "nt-btn", type: "submit" }, "Ajouter"));
  const nom = Object.fromEntries(TYPES_REBOURS);
  return carte("chronos", "chronos", "Comptes à rebours", form,
    liste.length ? el("ul", { class: "cr-liste" }, liste.map((x) => {
      const j = joursEntre(x.date);
      return el("li", { class: j < 0 ? "passe" : "" },
        el("span", { class: "cr-j" }, j < 0 ? "passé" : j === 0 ? "J" : "J-" + j),
        el("span", { class: "cr-t" }, el("b", null, x.titre), el("small", null, nom[x.type] + " · " + fmtJourLong.format(new Date(x.date + "T12:00:00")))),
        accueil ? null : el("span", { class: "cr-actions" },
          el("button", { type: "button", class: "nt-lien", "aria-pressed": String(!!x.accueil), title: "Afficher sur l'accueil", onclick: () => changer((l) => { const y = l.find((z) => z.id === x.id); y.accueil = !y.accueil; }) }, x.accueil ? "Sur l'accueil" : "Épingler"),
          el("button", { type: "button", class: "nt-lien", "aria-label": "Supprimer " + x.titre, onclick: () => changer((l) => l.splice(l.findIndex((z) => z.id === x.id), 1)) }, "✕")));
    })) : el("div", { class: "nt-vide" }, accueil ? "" : "Aucun compte à rebours.", el("span", { class: "sous" }, accueil ? "" : "Ajoute une échéance, un voyage ou un jalon.")),
    accueil ? piedCarte("Gérer", () => { aller("chronos"); setTimeout(() => montrer("comptes-rebours")?.scrollIntoView({ block: "center" }), 60); }, "Sur cet appareil", "inconnu") : null);
}
/* Frise de vie : ce qui a eu lieu et ce qui est prévu, tous modules confondus, jour par jour.
   Seulement des faits connus : tâches bouclées, séances Hevy, rendez-vous, échéances, point budget.
   Aucun élément « estimé » ou « annulé » n'est inventé : ces états apparaîtront avec des sources qui les fournissent. */
const PERIODES_FRISE = [["14", "± 7 jours", 7], ["60", "± 30 jours", 30], ["tout", "Tout", 3650]];
let filtreFrise = { periode: "14", module: "tous" };
function elementsFrise(d) {
  const auj = jourParis(new Date()), maintenant = Date.now(), items = [];
  for (const t of (d.hermes.bilan && d.hermes.bilan.recentes) || []) if (t.fermee) items.push({ date: t.fermee, module: "hermes", etat: "fait", titre: t.titre, sous: "Tâche bouclée" });
  const faites = lireFaites(), titres = new Map(d.hermes.taches.map((t) => [t.id, t.titre]));
  for (const [id, q] of Object.entries(faites)) if (titres.has(id)) items.push({ date: jourParis(new Date(q)), module: "hermes", etat: "fait", titre: titres.get(id), sous: "Tâche cochée sur cet appareil" });
  for (const t of d.hermes.taches) if (t.echeance && !faites[t.id]) items.push({ date: t.echeance, module: "hermes", etat: t.retard ? "retard" : "prevu", titre: t.titre, sous: t.retard ? "Échéance dépassée" : "Échéance" });
  for (const e of [...d.chronos.aujourdhui, ...d.chronos.bientot]) {
    const passe = e.fin && new Date(e.fin) < maintenant;
    items.push({ date: e.date, module: "chronos", etat: passe ? "passe" : "prevu", titre: e.titre, sous: e.journee_entiere ? "Toute la journée" : e.horaire, heure: e.debut || "" });
  }
  if (d.ares && !d.ares.erreur) {
    if (d.ares.journal) for (const x of d.ares.journal.seances) items.push({ date: x.date, module: "ares", etat: "fait", titre: x.titre, sous: "Séance Hevy · " + x.minutes + " min", heure: x.debut || "" });
    else for (const x of d.ares.dernieres || []) items.push({ date: jourParis(new Date(x.date)), module: "ares", etat: "fait", titre: x.titre, sous: "Séance · " + x.minutes + " min", heure: x.date });
    // Séances prévues dans ARÈS (planning sur cet appareil), associées aux séances Hevy : une séance faite n'apparaît qu'une fois.
    const plan = lireJson("nexus-ares-plan", null);
    if (plan && window.AresMoteur && (plan.versions.length || plan.ponctuels.length)) for (const y of AresMoteur.associer(plan, parJourAres(d.ares), decalerJour(auj, -60), decalerJour(auj, 60), auj))
      if (y.statut === "a_venir") items.push({ date: y.date, module: "ares", etat: "prevu", titre: "Séance prévue", sous: "Planning ARÈS" });
      else if (y.statut === "manque") items.push({ date: y.date, module: "ares", etat: "passe", titre: "Séance prévue", sous: "Planning ARÈS · pas de séance Hevy cette semaine-là pour la remplacer" });
    for (const c of lireJson("nexus-ares-cycles", [])) { items.push({ date: c.du, module: "ares", etat: c.du <= auj ? "passe" : "prevu", titre: "Début du cycle " + c.nom, sous: "Cycle physique" });
      if (c.au) items.push({ date: c.au, module: "ares", etat: c.au < auj ? "passe" : "prevu", titre: "Fin du cycle " + c.nom, sous: "Cycle physique" }); }
  }
  // Échéances PLOUTOS estimées (récurrences détectées), seulement si le coffre est ouvert sur cet appareil.
  const ech = window.Ploutos && window.Ploutos.echeances ? window.Ploutos.echeances(45) : null;
  for (const x of ech || []) items.push({ date: x.date, module: "ploutos", etat: "estime", titre: x.tiers, sous: (x.abonnement ? "Abonnement" : "Récurrent") + " · " + new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(x.montant / 100) + " · date estimée" });
  // PHÉMÈ (spec 11.6) : publications économiques principales à venir, et jalons des événements suivis.
  for (const e of (d.calendrier_eco && !d.calendrier_eco.erreur ? d.calendrier_eco.evenements : []).filter((x) => x.principal))
    items.push({ date: e.date, module: "pheme", etat: e.date < auj ? "passe" : "prevu", titre: e.titre, sous: "Publication " + (d.calendrier_eco.source || "Eurostat") + (e.heure ? " · " + e.heure : ""), heure: e.heure ? e.date + "T" + e.heure : "" });
  for (const sv of lireSuivis()) for (const j of sv.jalons || []) items.push({ date: j.date, module: "pheme", etat: j.date < auj ? "passe" : "prevu", titre: j.texte, sous: "Jalon du suivi « " + sv.nom + " »" });
  const cal = window.Ploutos && window.Ploutos.calendrier ? window.Ploutos.calendrier(45) : null;
  for (const x of cal || []) items.push({ date: x.date, module: "ploutos", etat: x.nature === "estime" ? "estime" : x.date < auj ? "passe" : "prevu", titre: x.titre, sous: x.sous });
  if (d.ploutos && d.ploutos.point_budget_date) items.push({ date: d.ploutos.point_budget_date, module: "ploutos", etat: d.ploutos.point_budget_date < auj ? "passe" : "prevu", titre: "Point budget du mois", sous: "Rendez-vous PLOUTOS" });
  // Sans doublon : une même chose vue par deux sources (ex. tâche bouclée côté serveur et cochée ici) n'apparaît qu'une fois.
  const vus = new Set();
  return items.filter((x) => { const k = x.date + "|" + x.module + "|" + sansAccent(x.titre); if (vus.has(k)) return false; vus.add(k); return true; })
    .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.heure || "").localeCompare(b.heure || ""));
}
/* CHRONOS vues Mois et Année (spec 6.7) : tout ce que la frise de vie connaît (agenda, échéances, séances,
   PLOUTOS, PHÉMÈ, cycles), par jour. L'agenda Google ne couvre que du lundi de cette semaine à J+7 : les autres
   jours sont marqués « agenda non disponible », jamais vides par défaut. Pas de compteur à 0 inventé. */
let calChronos = { vue: "mois", decalage: 0, an: 0, jour: null };
function carteCalendrierChronos(d) {
  const auj = jourParis(new Date()), items = elementsFrise(d), parJour = {};
  for (const x of items) (parJour[x.date] ||= []).push(x);
  const sem = d.chronos.semaine, agendaDe = sem && !sem.erreur && sem.lundi && sem.lundi < auj ? sem.lundi : auj, agendaA = decalerJour(auj, 7);
  const horsAgenda = (iso) => iso < agendaDe || iso > agendaA;
  const redessiner = () => { const z = $("calendrier-chronos"); if (z) z.replaceChildren(carteCalendrierChronos(d)); };
  const maj = (x) => { calChronos = { ...calChronos, ...x }; redessiner(); };
  const nomMois = (ym) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(ym + "-15T12:00:00Z")).replace(/^./, (c) => c.toUpperCase());
  const decalerMois = (ym, n) => { const x = new Date(ym + "-15T12:00:00Z"); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 7); };
  const nbJours = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
  const modules = (l) => [...new Set(l.map((x) => x.module))];
  let corps;
  if (calChronos.vue === "mois") {
    const ym = decalerMois(auj.slice(0, 7), calChronos.decalage), cases = [];
    for (let i = 1; i < jourSemaine(ym + "-01"); i++) cases.push(el("div", { class: "cm-case vide", "aria-hidden": "true" }));
    for (let j = 1; j <= nbJours(ym); j++) {
      const iso = ym + "-" + String(j).padStart(2, "0"), l = parJour[iso] || [], hors = horsAgenda(iso);
      cases.push(el("button", { type: "button", class: "cm-case" + (iso === auj ? " aujourdhui" : "") + (iso < auj ? " passe" : "") + (hors ? " hors" : "") + (calChronos.jour === iso ? " choisi" : ""), "data-jour": iso,
        onclick: () => maj({ jour: calChronos.jour === iso ? null : iso }) },
        el("span", { class: "cm-n" }, String(j)),
        el("span", { class: "nt-saut" }, " " + fmtJourLong.format(new Date(iso + "T12:00:00")) + " : " + (l.length ? l.length + " élément" + (l.length > 1 ? "s" : "") : "rien de connu") + (hors ? ", agenda non disponible" : "") + ". "),
        l.slice(0, 3).map((x) => el("span", { class: "cm-item", style: `--m:var(--nt-${x.module})` }, x.titre)),
        l.length > 3 ? el("span", { class: "cm-plus" }, "+" + (l.length - 3)) : null));
    }
    const jl = calChronos.jour && calChronos.jour.startsWith(ym) ? parJour[calChronos.jour] || [] : null;
    corps = el("div", null,
      el("div", { class: "cm-nav" }, el("button", { type: "button", class: "nt-lien", "aria-label": "Mois précédent", onclick: () => maj({ decalage: calChronos.decalage - 1, jour: null }) }, "‹"),
        el("b", null, nomMois(ym)), el("button", { type: "button", class: "nt-lien", "aria-label": "Mois suivant", onclick: () => maj({ decalage: calChronos.decalage + 1, jour: null }) }, "›"),
        calChronos.decalage ? el("button", { type: "button", class: "nt-lien", onclick: () => maj({ decalage: 0, jour: null }) }, "Ce mois-ci") : null),
      el("div", { class: "cm-grille" }, ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."].map((x) => el("div", { class: "cm-jour", "aria-hidden": "true" }, x)), cases),
      jl ? el("div", { class: "cm-detail" }, el("b", null, fmtJourLong.format(new Date(calChronos.jour + "T12:00:00")).replace(/^./, (c) => c.toUpperCase())),
        horsAgenda(calChronos.jour) ? el("small", null, "Agenda Google non disponible ce jour-là (hors de la période lue).") : null,
        jl.length ? el("ul", null, jl.map((x) => el("li", { style: `--m:var(--nt-${x.module})` }, el("span", { class: "cm-pastille" }), x.titre, el("small", null, " · " + MODULES.find((m) => m.id === x.module).nom + " · " + x.sous)))) : el("p", { class: "hx-note" }, "Rien de connu ce jour-là.")) : null);
  } else {
    const an = +auj.slice(0, 4) + calChronos.an;
    corps = el("div", null,
      el("div", { class: "cm-nav" }, el("button", { type: "button", class: "nt-lien", "aria-label": "Année précédente", onclick: () => maj({ an: calChronos.an - 1 }) }, "‹"), el("b", null, String(an)),
        el("button", { type: "button", class: "nt-lien", "aria-label": "Année suivante", onclick: () => maj({ an: calChronos.an + 1 }) }, "›"),
        calChronos.an ? el("button", { type: "button", class: "nt-lien", onclick: () => maj({ an: 0 }) }, "Cette année") : null),
      el("div", { class: "ca-mois" }, Array.from({ length: 12 }, (_, i) => {
        const ym = an + "-" + String(i + 1).padStart(2, "0"), cs = [];
        let n = 0; const mods = new Set();
        for (let k = 1; k < jourSemaine(ym + "-01"); k++) cs.push(el("span", { class: "ca-j vide" }));
        for (let j = 1; j <= nbJours(ym); j++) { const iso = ym + "-" + String(j).padStart(2, "0"), l = parJour[iso] || []; n += l.length; l.forEach((x) => mods.add(x.module));
          cs.push(el("span", { class: "ca-j" + (iso === auj ? " aujourdhui" : "") + (l.length ? " n" + Math.min(3, l.length) : ""), title: iso + (l.length ? " · " + l.length : "") })); }
        const ecart = (an - +auj.slice(0, 4)) * 12 + i - (+auj.slice(5, 7) - 1);
        return el("button", { type: "button", class: "ca-bloc" + (ym === auj.slice(0, 7) ? " courant" : ""), "data-mois": ym, "aria-label": nomMois(ym) + " : " + (n ? n + " élément" + (n > 1 ? "s" : "") : "rien de connu") + ". Ouvrir le mois.",
          onclick: () => maj({ vue: "mois", decalage: ecart, jour: null }) },
          el("span", { class: "ca-nom" }, nomMois(ym).split(" ")[0], n ? el("small", null, String(n)) : null), el("span", { class: "ca-grille" }, cs),
          el("span", { class: "ca-mods" }, [...mods].map((m) => el("span", { class: "cm-pastille", style: `--m:var(--nt-${m})`, title: MODULES.find((x) => x.id === m).nom }))));
      })));
  }
  return carte("chronos", "chronos", calChronos.vue === "mois" ? "Mois" : "Année",
    el("div", { class: "hx-barre" }, segment([["mois", "Mois"], ["annee", "Année"]], calChronos.vue, (v) => maj({ vue: v, jour: null }), "Vue du calendrier"),
      el("span", { class: "fr-legende" }, modules(items).map((m) => el("span", null, el("span", { class: "cm-pastille", style: `--m:var(--nt-${m})` }), MODULES.find((x) => x.id === m).nom)))),
    corps,
    el("p", { class: "hx-note" }, "Sources : celles de la frise de vie. Agenda Google lu du " + fmtJour.format(new Date(agendaDe + "T12:00:00")) + " au " + fmtJour.format(new Date(agendaA + "T12:00:00")) + " ; ailleurs, case hachurée : agenda non disponible."));
}
function carteFrise(d) {
  const auj = jourParis(new Date()), jours = PERIODES_FRISE.find((p) => p[0] === filtreFrise.periode)[2];
  const borne = (n) => jourParis(new Date(Date.now() + n * 864e5));
  const tous = elementsFrise(d).filter((x) => x.date >= borne(-jours) && x.date <= borne(jours));
  const liste = tous.filter((x) => filtreFrise.module === "tous" || x.module === filtreFrise.module);
  const modules = ["hermes", "chronos", "ares", "ploutos", "pheme"].filter((m) => tous.some((x) => x.module === m));
  const etats = { fait: ["●", "Réalisé"], passe: ["◌", "Passé"], prevu: ["○", "Prévu"], estime: ["◇", "Estimé"], retard: ["◐", "En retard"] };
  const parJour = new Map();
  for (const x of liste) (parJour.get(x.date) || parJour.set(x.date, []).get(x.date)).push(x);
  if (!parJour.has(auj)) parJour.set(auj, []);
  const ordre = [...parJour.keys()].sort();
  const changer = (k, v) => { filtreFrise = { ...filtreFrise, [k]: v }; const n = $("frise"); if (n) n.replaceChildren(carteFrise(donnees)); };
  const nomJour = (iso) => { const n = joursEntre(iso); return n === 0 ? "Aujourd'hui" : n === -1 ? "Hier" : n === 1 ? "Demain" : fmtJourLong.format(new Date(iso + "T12:00:00")).replace(/^./, (c) => c.toUpperCase()); };
  return carte("chronos", "chronos", "Frise de vie",
    el("div", { class: "fr-filtres" },
      segment(PERIODES_FRISE.map(([v, nom]) => [v, nom]), filtreFrise.periode, (v) => changer("periode", v), "Période"),
      segment([["tous", "Tous", tous.length], ...modules.map((m) => [m, MODULES.find((x) => x.id === m).nom, tous.filter((x) => x.module === m).length])], filtreFrise.module, (v) => changer("module", v), "Module"),
      el("span", { class: "fr-legende" }, Object.values(etats).map(([sg, nom]) => el("span", null, el("b", null, sg), nom)))),
    el("ol", { class: "fr-jours" }, ordre.map((j) => el("li", { class: "fr-jour" + (j === auj ? " aujourdhui" : j < auj ? " passe" : "") },
      el("div", { class: "fr-date" }, nomJour(j)),
      el("ul", { class: "fr-items" }, (parJour.get(j) || []).length ? parJour.get(j).map((x) => el("li", { class: "fr-item " + x.etat, style: `--m:var(--nt-${x.module})` },
        el("span", { class: "fr-signe", title: etats[x.etat][1] }, etats[x.etat][0]),
        el("span", { class: "fr-texte" }, el("b", null, x.titre), el("span", null, MODULES.find((m) => m.id === x.module).nom + " · " + x.sous))))
        : [el("li", { class: "fr-item vide" }, j === auj ? "Rien de noté pour aujourd'hui." : "")])))),
    piedCarte("Voir la semaine", allerSemaine, "Gmail, Google Agenda, Hevy, PLOUTOS " + sync(d)));
}

/* --- PLOUTOS : module chargé à la demande (ploutos-moteur.js, ploutos-coffre.js, ploutos.js, ploutos.css) --- */
const CLE_COFFRE = "ploutos:coffre";
let paquetCourant = null, ploutosPromesse = null, cleCoffreEnCours = null;
function chargerPloutos() {
  return ploutosPromesse ||= (async () => {
    const charger = (src) => new Promise((ok, ko) => {
      const e = /\.css(\?|$)/.test(src) ? el("link", { rel: "stylesheet", href: src }) : el("script", { src });
      e.onload = ok; e.onerror = () => ko(new Error("Fichier introuvable : " + src)); document.head.append(e);
    });
    await Promise.all([charger("ploutos.css?v=18"), charger("ploutos-moteur.js?v=15"), charger("ploutos-coffre.js?v=6"), charger("ploutos-simulateur.js?v=2")]);
    await charger("ploutos.js?v=22");
    if (!window.Ploutos || !window.PloutosMoteur || !window.PloutosCoffre) throw new Error("PLOUTOS n'a pas pu démarrer");
  })().catch((e) => { ploutosPromesse = null; throw e; });
}
/* Clé du coffre PLOUTOS, tirée de la même phrase secrète mais distincte de celle des données (sel propre, chiffre et déchiffre). */
async function preparerCleCoffre(mdp) {
  const sel = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ploutos-coffre|" + mdp))).slice(0, 16);
  const brut = await crypto.subtle.importKey("raw", new TextEncoder().encode(mdp), "PBKDF2", false, ["deriveKey"]);
  const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations: 600000 }, brut, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  try { const db = await base(); db.transaction("cles", "readwrite").objectStore("cles").put(k, CLE_COFFRE); } catch {}
  return k;
}
function vuePloutos() {
  if (window.Ploutos) return window.Ploutos.vue();
  const attente = el("div", { class: "vide" }, "Chargement de PLOUTOS…");
  chargerPloutos().then(() => { if (courant === "ploutos") rendre(); })
    .catch((e) => attente.replaceWith(panneau("PLOUTOS indisponible", null, "alerte", el("p", null, e.message + ". Vérifie ta connexion puis recharge la page."))));
  return attente;
}

/* --- PHÉMÈ --- */
let filtreSource = "Tout";
function articles(d) {
  const vus = new Set();
  return (d.pheme || []).flatMap((b) => b.articles.map((a) => ({ ...a, rubrique: b.rubrique })))
    .filter((a) => !vus.has(a.lien) && vus.add(a.lien))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}
/* PHÉMÈ en NOIR TECH : une newsroom. La plus récente en grand, puis une colonne par flux (source · rubrique),
   chacune avec son état. Filtres par source et par langue. Titres seulement : l'article s'ouvre chez l'éditeur. */
let filtreLangue = "toutes";
const LANGUE_SOURCE = { "Le Monde": "fr" };  // les autres flux configurés (FT, BBC) sont en anglais
const langueDe = (source) => LANGUE_SOURCE[source] || "en";
/* PHÉMÈ : vues Fil, Veille (règles par mots-clés, testables avant activation) et Bibliothèque (articles gardés :
   titre, lien, source, tags, notes ; jamais le contenu de l'article). Gardé sur cet appareil. */
let vuePx = "fil";
const lireBiblio = () => lireJson("nexus-biblio", []);
function noterLecture(a) {
  const h = lireJson("nexus-lus", []).filter((x) => x.lien !== a.lien);
  h.unshift({ lien: a.lien, titre: a.titre, source: a.source, t: Date.now() });
  garderJson("nexus-lus", h.slice(0, 100));
  const b = lireBiblio(), x = b.find((y) => y.lien === a.lien); if (x) { x.lu = true; garderJson("nexus-biblio", b); }
}
function boutonGarder(a) {
  const garde = lireBiblio().some((x) => x.lien === a.lien);
  return el("button", { type: "button", class: "px-garder" + (garde ? " oui" : ""), "aria-pressed": String(garde), title: garde ? "Dans la bibliothèque" : "Garder dans la bibliothèque",
    "aria-label": (garde ? "Retirer de la bibliothèque : " : "Garder : ") + a.titre, onclick: () => {
      const b = lireBiblio(), i = b.findIndex((x) => x.lien === a.lien);
      if (i >= 0) b.splice(i, 1); else b.unshift({ lien: a.lien, titre: a.titre, source: a.source, rubrique: a.rubrique || "", date: a.date || "", ajoute: Date.now(), tags: [], note: "", dossier: "", favori: false, archive: false, lu: false });
      garderJson("nexus-biblio", b); avis(i >= 0 ? "Retiré de la bibliothèque." : "Gardé dans la bibliothèque."); rendre(); } }, garde ? "★" : "☆");
}
const articlesDe = (d) => { const vus = new Set(); return (d.pheme || []).flatMap((b) => b.articles.map((a) => ({ ...a, source: b.source, rubrique: b.rubrique }))).filter((a) => !vus.has(a.lien) && vus.add(a.lien)); };
const motsListe = (t) => (t || "").split(",").map((x) => sansAccent(x.trim())).filter(Boolean);
function correspond(regle, a) {
  const texte = sansAccent(a.titre + " " + (a.resume || ""));
  const mots = motsListe(regle.mots), exclus = motsListe(regle.exclus);
  if (!mots.length || !mots.some((m) => texte.includes(m)) || exclus.some((m) => texte.includes(m))) return false;
  if (regle.source && regle.source !== "Tout" && a.source !== regle.source) return false;
  if (regle.langue && regle.langue !== "toutes" && langueDe(a.source) !== regle.langue) return false;
  return true;
}
function vueVeille(d) {
  const regles = lireJson("nexus-veille", []), arts = articlesDe(d), vus = lireJson("nexus-veille-vus", {});
  const changer = (f) => { const l = lireJson("nexus-veille", []); f(l); garderJson("nexus-veille", l); rendre(); };
  const sujet = el("input", { type: "text", placeholder: "Sujet (ex. Banque centrale)", required: true, maxlength: 60 });
  const mots = el("input", { type: "text", placeholder: "Mots-clés, séparés par des virgules", required: true });
  const exclus = el("input", { type: "text", placeholder: "Mots exclus (facultatif)" });
  const dossier = el("input", { type: "text", placeholder: "Dossier (facultatif)", maxlength: 40 });
  const source = el("select", { "aria-label": "Source" }, el("option", { value: "Tout" }, "Toutes les sources"), [...new Set((d.pheme || []).map((b) => b.source))].map((x) => el("option", { value: x }, x)));
  const langue = el("select", { "aria-label": "Langue" }, [["toutes", "Toutes langues"], ["fr", "Français"], ["en", "Anglais"]].map(([v, n]) => el("option", { value: v }, n)));
  const essai = el("div", { class: "px-essai" });
  const brouillon = () => ({ sujet: sujet.value.trim(), mots: mots.value, exclus: exclus.value, dossier: dossier.value.trim(), source: source.value, langue: langue.value });
  const form = el("form", { class: "px-regle-form", onsubmit: (e) => { e.preventDefault(); const r = brouillon(); if (!r.sujet || !motsListe(r.mots).length) return;
      changer((l) => l.push({ id: "v" + Date.now().toString(36), ...r, active: true })); avis("Règle de veille activée : " + r.sujet); } },
    sujet, mots, exclus, source, langue, dossier,
    el("div", { class: "px-regle-actions" },
      el("button", { type: "button", class: "nt-btn", onclick: () => { const r = brouillon(), m = arts.filter((a) => correspond(r, a));
        essai.replaceChildren(el("p", { class: "ax-mu-note" }, motsListe(r.mots).length ? "Essai sur les " + arts.length + " titres du dernier passage : " + m.length + " correspondance" + (m.length > 1 ? "s" : "") + "." : "Ajoute au moins un mot-clé."),
          m.length ? el("ul", { class: "liste" }, m.slice(0, 5).map((a) => el("li", null, lien(a.lien, { class: "rangee" }, el("span", { class: "principal" }, a.titre, el("span", { class: "secondaire" }, a.source)))))) : null); } }, "Tester"),
      el("button", { type: "submit", class: "nt-btn" }, "Activer")));
  const parDossier = {};
  for (const r of regles) (parDossier[r.dossier || "Sans dossier"] ||= []).push(r);
  const blocs = Object.entries(parDossier).map(([dos, rs]) => el("div", { class: "px-dossier" }, el("h3", null, dos), rs.map((r) => {
    const m = arts.filter((a) => correspond(r, a)), nouveaux = m.filter((a) => !(vus[r.id] || []).includes(a.lien));
    return el("section", { class: "px-regle" + (r.active ? "" : " inactive") },
      el("div", { class: "px-regle-tete" }, el("b", null, r.sujet), nouveaux.length && r.active ? el("span", { class: "px-nouveau" }, nouveaux.length + " nouveau" + (nouveaux.length > 1 ? "x" : "")) : null,
        el("span", { class: "px-regle-meta" }, motsListe(r.mots).join(", ") + (r.exclus ? " · sans " + motsListe(r.exclus).join(", ") : "") + (r.source !== "Tout" ? " · " + r.source : "") + (r.langue !== "toutes" ? " · " + r.langue.toUpperCase() : "")),
        el("span", { class: "px-regle-boutons" },
          el("button", { type: "button", class: "nt-lien", onclick: () => changer((l) => { const x = l.find((y) => y.id === r.id); x.active = !x.active; }) }, r.active ? "Mettre en pause" : "Réactiver"),
          nouveaux.length ? el("button", { type: "button", class: "nt-lien", onclick: () => { const v = lireJson("nexus-veille-vus", {}); v[r.id] = [...new Set([...(v[r.id] || []), ...m.map((a) => a.lien)])].slice(-300); garderJson("nexus-veille-vus", v); rendre(); } }, "Marquer vu") : null,
          el("button", { type: "button", class: "nt-lien", "aria-label": "Supprimer la règle " + r.sujet, onclick: () => changer((l) => l.splice(l.findIndex((y) => y.id === r.id), 1)) }, "✕"))),
      m.length ? el("ul", { class: "liste" }, m.slice(0, 6).map((a) => el("li", { class: "px-art" + ((vus[r.id] || []).includes(a.lien) ? "" : " neuf") }, lien(a.lien, { class: "rangee", onclick: () => noterLecture(a) },
        el("span", { class: "principal" }, a.titre, el("span", { class: "secondaire" }, a.source + (a.date ? " · " + ilYa(a.date) : "")))), boutonGarder(a))))
        : el("div", { class: "nt-vide" }, "Rien pour l'instant dans les titres reçus."));
  })));
  return el("div", { class: "px-veille" },
    carte("pheme", "pheme", "Nouvelle règle de veille", form, essai, el("p", { class: "ax-mu-note" }, "Une règle cherche ses mots-clés dans les titres et résumés des flux RSS (sans accents ni majuscules). Un article déjà vu ne se signale qu'une fois. Gardé sur cet appareil.")),
    regles.length ? el("div", { class: "px-regles" }, blocs) : el("div", { class: "nt-vide", style: "margin-top:12px" }, "Aucune règle de veille pour l'instant."));
}
let filtreBiblio = "tous", tagBiblio = "";
function vueBibliotheque() {
  const b = lireBiblio(), lus = lireJson("nexus-lus", []);
  const changer = (lienA, f) => { const l = lireBiblio(), x = l.find((y) => y.lien === lienA); if (x) f(x); garderJson("nexus-biblio", l); rendre(); };
  const tags = [...new Set(b.flatMap((x) => x.tags))].sort();
  const vue = b.filter((x) => filtreBiblio === "archives" ? x.archive : !x.archive && (filtreBiblio === "tous" || (filtreBiblio === "favoris" && x.favori) || (filtreBiblio === "alire" && !x.lu)))
    .filter((x) => !tagBiblio || x.tags.includes(tagBiblio));
  const compte = (f) => b.filter(f).length;
  return el("div", { class: "px-biblio" },
    el("div", { class: "hx-barre", style: "margin-bottom:14px" },
      segment([["tous", "Gardés", compte((x) => !x.archive)], ["alire", "À lire", compte((x) => !x.archive && !x.lu)], ["favoris", "Favoris", compte((x) => !x.archive && x.favori)], ["archives", "Archivés", compte((x) => x.archive)]], filtreBiblio, (v) => { filtreBiblio = v; rendre(); }, "Filtre de la bibliothèque"),
      tags.length ? segment([["", "Tous les tags"], ...tags.map((t) => [t, "#" + t])], tagBiblio, (v) => { tagBiblio = v; rendre(); }, "Tag") : null),
    vue.length ? el("ul", { class: "px-biblio-liste" }, vue.map((x) => el("li", { class: "nt-carte", style: "--m:var(--nt-pheme)" },
      el("div", { class: "px-b-tete" }, lien(x.lien, { class: "px-b-titre", onclick: () => noterLecture(x) }, x.titre), x.lu ? null : el("span", { class: "px-nouveau" }, "à lire")),
      el("div", { class: "px-b-meta" }, [x.source, x.rubrique, x.date ? ilYa(x.date) : "", "gardé " + ilYa(new Date(x.ajoute).toISOString())].filter(Boolean).join(" · ")),
      el("div", { class: "px-b-tags" }, x.tags.map((t) => el("span", { class: "etiquette" }, "#" + t)),
        el("input", { type: "text", placeholder: "+ tag", maxlength: 24, "aria-label": "Ajouter un tag", onkeydown: (e) => { if (e.key === "Enter" && e.target.value.trim()) { const t = e.target.value.trim().toLowerCase().replace(/\s+/g, "-"); changer(x.lien, (y) => { if (!y.tags.includes(t)) y.tags.push(t); }); } } })),
      el("textarea", { class: "px-b-note", rows: 2, placeholder: "Note personnelle", "aria-label": "Note sur " + x.titre, onchange: (e) => changer(x.lien, (y) => { y.note = e.target.value.slice(0, 1000); }) }, x.note),
      el("div", { class: "px-b-actions" },
        el("button", { type: "button", class: "nt-lien", "aria-pressed": String(x.favori), onclick: () => changer(x.lien, (y) => { y.favori = !y.favori; }) }, x.favori ? "★ Favori" : "☆ Favori"),
        el("button", { type: "button", class: "nt-lien", onclick: () => changer(x.lien, (y) => { y.lu = !y.lu; }) }, x.lu ? "Marquer à lire" : "Marquer lu"),
        el("button", { type: "button", class: "nt-lien", onclick: () => changer(x.lien, (y) => { y.archive = !y.archive; }) }, x.archive ? "Désarchiver" : "Archiver"),
        el("button", { type: "button", class: "nt-lien", onclick: () => { garderJson("nexus-biblio", lireBiblio().filter((y) => y.lien !== x.lien)); rendre(); } }, "Retirer")))))
      : el("div", { class: "nt-vide" }, b.length ? "Rien dans ce filtre." : "Ta bibliothèque est vide.", el("span", { class: "sous" }, b.length ? "" : "L'étoile ☆ à côté d'un titre le garde ici.")),
    carte("pheme", "pheme", "Historique de lecture",
      lus.length ? el("ul", { class: "liste" }, lus.slice(0, 10).map((x) => el("li", null, lien(x.lien, { class: "rangee" }, el("span", { class: "principal" }, x.titre, el("span", { class: "secondaire" }, x.source)), el("span", { class: "temps" }, ilYa(new Date(x.t).toISOString()))))))
        : el("div", { class: "nt-vide" }, "Aucun article ouvert depuis la console."),
      el("p", { class: "ax-mu-note" }, "Seuls le titre, le lien et la source sont gardés, jamais le contenu de l'article. Sur cet appareil.")));
}
/* Calendrier économique : publications officielles d'Eurostat (iCalendar public, lu par olympe), sans IA,
   dates et intitulés seulement ; jamais de prévision ni de valeur inventée. */
function vueCalendrierEco(d) {
  const c = d.calendrier_eco, tout = lirePref("nexus-calendrier-eco", "principales") === "toutes";
  if (!c) return carte("pheme", "pheme", "Calendrier économique", el("div", { class: "nt-vide" }, "Non disponible pour l'instant.", el("span", { class: "sous" }, "Le calendrier arrive avec la prochaine mise à jour des données.")));
  const pied = piedInfo(c.source + " · calendrier officiel des publications", "mis à jour " + sync(d), c.erreur ? "alerte" : fraicheur().etat === "ok" ? "ok" : "alerte");
  if (c.erreur) return carte("pheme", "pheme", "Calendrier économique", el("div", { class: "nt-vide" }, c.source + " n'a pas répondu lors de la dernière mise à jour.", el("span", { class: "sous" }, "Rien n'est affiché plutôt qu'un calendrier vide trompeur ; nouvel essai à la prochaine mise à jour.")), pied);
  const evs = c.evenements.filter((e) => tout || e.principal), parJour = new Map();
  for (const e of evs) { if (!parJour.has(e.date)) parJour.set(e.date, []); parJour.get(e.date).push(e); }
  const nPrincipales = c.evenements.filter((e) => e.principal).length;
  return carte("pheme", "pheme", "Calendrier économique",
    el("div", { class: "hx-barre" }, segment([["principales", "Principales", nPrincipales], ["toutes", "Toutes", c.evenements.length]], tout ? "toutes" : "principales",
      (v) => { garderPref("nexus-calendrier-eco", v); rendre(); }, "Publications affichées")),
    evs.length ? el("div", { class: "ce-jours" }, [...parJour].map(([jour, l]) => el("section", { class: "ce-jour", "aria-label": fmtJour.format(new Date(jour + "T12:00:00")) },
      el("h4", null, jour === jourParis(new Date()) ? "Aujourd'hui" : fmtJour.format(new Date(jour + "T12:00:00"))),
      el("ul", { class: "ce-liste" }, l.map((e) => el("li", { class: "ce" + (e.principal ? " principal" : "") },
        el("span", { class: "ce-heure num" }, e.heure || "journée"),
        e.lien ? lien(e.lien, { class: "nt-lien" }, e.titre) : el("span", null, e.titre),
        e.principal ? el("span", { class: "ce-badge" }, "principal") : null))))))
      : el("div", { class: "nt-vide" }, tout ? "Aucune publication dans les " + c.jours + " prochains jours." : "Aucune publication principale dans les " + c.jours + " prochains jours.", el("span", { class: "sous" }, tout ? "" : "Affiche « Toutes » pour voir les autres.")),
    el("p", { class: "hx-note" }, "Dates et intitulés seulement, sans prévision ni résultat. Zone euro (Eurostat) ; les réunions des banques centrales ne sont pas incluses faute de source officielle ouverte.",
      c.page ? [" ", lien(c.page, { class: "nt-lien" }, "Page Eurostat")] : null),
    pied);
}
/* Observatoire macroéconomique (spec 8.13) : indicateurs publiés par Eurostat et la BCE, lus par le robot.
   Chaque carte dit la période de référence, la source, la mise à jour et les révisions repérées. Rien n'est estimé. */
const fmtMacro = (v, unite) => (v == null ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: unite === "USD" ? 4 : 1, maximumFractionDigits: unite === "USD" ? 4 : 2 }) + (unite === "%" ? " %" : unite === "USD" ? " $" : " " + (unite || "")));
const MOIS_MACRO = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
function periodeMacro(p) {
  if (!p) return "";
  let m;
  if ((m = /^(\d{4})-Q([1-4])$/.exec(p))) return "T" + m[2] + " " + m[1];
  if ((m = /^(\d{4})-(\d{2})$/.exec(p))) return MOIS_MACRO[+m[2] - 1] + " " + m[1];
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p))) return +m[3] + " " + MOIS_MACRO[+m[2] - 1] + " " + m[1];
  return p;
}
/** Vrai si la dernière période d'une série mensuelle ou trimestrielle a plus de 5 mois (7 pour un trimestre). */
function ancienneMacro(p) {
  const auj = jourParis(new Date()), mois = (+auj.slice(0, 4)) * 12 + (+auj.slice(5, 7));
  let m;
  if ((m = /^(\d{4})-Q([1-4])$/.exec(p || ""))) return mois - (+m[1] * 12 + +m[2] * 3) > 7;
  if ((m = /^(\d{4})-(\d{2})$/.exec(p || ""))) return mois - (+m[1] * 12 + +m[2]) > 5;
  return false;
}
function courbeMacro(serie) {
  const v = serie.map((x) => x.valeur);
  if (v.length < 2) return null;
  const W = 220, H = 44, min = Math.min(...v), max = Math.max(...v), e = max - min || 1;
  const pts = v.map((x, i) => (i / (v.length - 1) * W).toFixed(1) + "," + (H - 4 - (x - min) / e * (H - 8)).toFixed(1)).join(" ");
  return s("svg", { viewBox: `0 0 ${W} ${H}`, class: "mo-courbe", role: "img", "aria-label": "Évolution de " + periodeMacro(serie[0].periode) + " à " + periodeMacro(serie.at(-1).periode) + " : de " + v[0].toLocaleString("fr-FR") + " à " + v.at(-1).toLocaleString("fr-FR") },
    s("polyline", { points: pts, fill: "none", stroke: "var(--nt-pheme)", "stroke-width": 1.6, "stroke-linejoin": "round" }));
}
function vueMacro(d) {
  const m = d.macro;
  if (!m) return carte("pheme", "pheme", "Observatoire macro", el("div", { class: "nt-vide" }, "Non disponible pour l'instant.", el("span", { class: "sous" }, "Les indicateurs arrivent avec la prochaine mise à jour des données.")));
  const zone = lirePref("nexus-macro-zone", "toutes"), zones = [...new Set(m.indicateurs.map((i) => i.zone).filter(Boolean))];
  const liste = m.indicateurs.filter((i) => zone === "toutes" || i.zone === zone);
  const ko = m.indicateurs.filter((i) => i.erreur).length;
  return carte("pheme", "pheme", "Observatoire macro",
    el("div", { class: "hx-barre" }, segment([["toutes", "Toutes"], ...zones.map((z) => [z, z])], zone, (v) => { garderPref("nexus-macro-zone", v); rendre(); }, "Zone")),
    el("div", { class: "mo-grille" }, liste.map((i) => {
      if (i.erreur) return el("article", { class: "mo erreur" }, el("header", null, el("span", { class: "mo-theme" }, (i.theme || "") + " · " + (i.zone || "")), el("h4", null, i.nom)),
        el("div", { class: "nt-vide" }, "Non disponible : " + i.source + " n'a pas répondu lors de la dernière mise à jour."));
      const ecart = i.precedent ? i.valeur - i.precedent.valeur : null;
      return el("article", { class: "mo" },
        el("header", null, el("span", { class: "mo-theme" }, (i.theme || "") + " · " + (i.zone || "")), el("h4", null, i.nom)),
        el("div", { class: "mo-valeur num" }, fmtMacro(i.valeur, i.unite)),
        el("div", { class: "mo-periode" }, periodeMacro(i.periode) + (ecart != null ? " · " + (ecart > 0 ? "+" : ecart < 0 ? "−" : "±") + Math.abs(ecart).toLocaleString("fr-FR", { maximumFractionDigits: i.unite === "USD" ? 4 : 2 }) + (i.unite === "%" ? " pt" : "") + " vs " + periodeMacro(i.precedent.periode) : "")),
        courbeMacro(i.serie || []),
        ancienneMacro(i.periode) ? el("div", { class: "mo-rev" }, "Dernière période ancienne : la série est peut-être arrêtée ou en retard à la source.") : null,
        (i.revisions || []).length ? el("div", { class: "mo-rev" }, "Révisé : " + i.revisions.map((r) => periodeMacro(r.periode) + " " + fmtMacro(r.avant, i.unite) + " → " + fmtMacro(r.apres, i.unite) + " (vu le " + r.vu.slice(8, 10) + "/" + r.vu.slice(5, 7) + ")").join(" ; ")) : null,
        el("footer", null, i.page ? lien(i.page, { class: "nt-lien" }, i.source) : i.source, i.mise_a_jour ? " · mis à jour le " + fmtJour.format(new Date(i.mise_a_jour)) : " · date de publication non fournie"));
    })),
    el("p", { class: "hx-note" }, "Sources institutionnelles ouvertes (Eurostat, BCE), lues à chaque mise à jour du tableau de bord. Période de référence ≠ date de publication. Une révision est repérée quand une valeur déjà vue change.",
      (m.non_couverts || []).length ? el("span", null, " Non couverts : " + m.non_couverts.join(" ")) : null),
    piedInfo("Eurostat · BCE", "lu " + sync(d) + (ko ? " · " + ko + " en panne" : ""), ko ? "alerte" : fraicheur().etat === "ok" ? "ok" : "alerte"));
}
/* Suivi d'événements (spec 8.10) : un sujet suivi dans le temps. Les articles du fil et de la bibliothèque qui
   contiennent ses mots-clés sont proposés, jamais ajoutés d'office : un rapprochement reste une proposition tant
   qu'il n'est pas accepté, et peut être retiré. Jalons datés et notes saisis à la main. Sur cet appareil (nexus-suivis). */
const lireSuivis = () => lireJson("nexus-suivis", []);
let suiviOuvert = null;
function vueSuivis(d) {
  const suivis = lireSuivis();
  const changer = (id, f) => { const l = lireSuivis(), x = l.find((y) => y.id === id); if (x) f(x); garderJson("nexus-suivis", l); rendre(); };
  const nom = el("input", { type: "text", maxlength: 60, placeholder: "Événement à suivre (ex. Budget 2027)", "aria-label": "Événement à suivre" });
  const mots = el("input", { type: "text", maxlength: 200, placeholder: "Mots-clés, séparés par des virgules", "aria-label": "Mots-clés du suivi" });
  const creer = el("form", { class: "cr-form", onsubmit: (e) => { e.preventDefault(); if (!nom.value.trim() || !motsListe(mots.value).length) return avis("Nom et au moins un mot-clé.", true);
    const id = "s" + Date.now().toString(36); garderJson("nexus-suivis", [...lireSuivis(), { id, nom: nom.value.trim(), mots: mots.value, cree: jourParis(new Date()), articles: [], ignores: [], jalons: [], note: "" }]); suiviOuvert = id; rendre(); } },
    nom, mots, el("button", { class: "nt-btn", type: "submit" }, "Suivre"));
  const sv = suivis.find((x) => x.id === suiviOuvert) || suivis[0];
  if (!sv) return carte("pheme", "pheme", "Suivi d'événements", creer, el("div", { class: "nt-vide" }, "Aucun événement suivi.", el("span", { class: "sous" }, "Un suivi regroupe dans le temps les articles, dates et notes d'un même sujet.")));
  const regle = { mots: sv.mots };
  const deja = new Set(sv.articles.map((a) => a.lien)), ignores = new Set(sv.ignores || []);
  const candidats = [...articlesDe(d), ...lireBiblio()].filter((a, i, l) => l.findIndex((b) => b.lien === a.lien) === i)
    .filter((a) => !deja.has(a.lien) && !ignores.has(a.lien) && correspond(regle, a));
  const accepter = (a) => changer(sv.id, (x) => x.articles.push({ lien: a.lien, titre: a.titre, source: a.source, date: a.date || "", ajoute: jourParis(new Date()), mots: motsListe(sv.mots).filter((m) => sansAccent(a.titre + " " + (a.resume || "")).includes(m)) }));
  const texteJ = el("input", { type: "text", maxlength: 120, placeholder: "Jalon (ex. Vote à l'Assemblée)", "aria-label": "Texte du jalon" });
  const dateJ = el("input", { type: "date", value: jourParis(new Date()), "aria-label": "Date du jalon" });
  const frise = [...sv.articles.map((a) => ({ type: "article", date: (a.date || a.ajoute || "").slice(0, 10), a })), ...(sv.jalons || []).map((j) => ({ type: "jalon", date: j.date, j }))]
    .sort((x, y) => (y.date || "").localeCompare(x.date || ""));
  return carte("pheme", "pheme", "Suivi d'événements",
    el("div", { class: "sc-tete" },
      el("select", { "aria-label": "Événement suivi", onchange: (e) => { suiviOuvert = e.target.value; rendre(); } }, suivis.map((x) => el("option", { value: x.id, selected: x.id === sv.id }, x.nom + " (" + x.articles.length + ")"))),
      el("span", { class: "sc-meta" }, "mots-clés : " + motsListe(sv.mots).join(", ") + " · suivi depuis le " + sv.cree.slice(8, 10) + "/" + sv.cree.slice(5, 7)),
      el("button", { type: "button", class: "nt-lien", onclick: () => { const l = lireSuivis().filter((y) => y.id !== sv.id); garderJson("nexus-suivis", l); suiviOuvert = null; avis("Suivi supprimé."); rendre(); } }, "Ne plus suivre")),
    el("h3", { class: "sous-titre" }, "Proposés", el("span", { class: "meta" }, " " + (candidats.length || "aucun"))),
    candidats.length ? el("ul", { class: "sv-liste" }, candidats.slice(0, 12).map((a) => el("li", null,
      el("span", { class: "sv-t" }, lien(a.lien, { class: "nt-lien" }, a.titre), el("small", null, [a.source, a.date ? ilYa(a.date) : "", "rapprochement par mots-clés, à confirmer"].filter(Boolean).join(" · "))),
      el("button", { type: "button", class: "nt-lien", onclick: () => accepter(a) }, "Ajouter"),
      el("button", { type: "button", class: "nt-lien", onclick: () => changer(sv.id, (x) => { x.ignores = [...(x.ignores || []), a.lien].slice(-300); }) }, "Ignorer"))))
      : el("div", { class: "nt-vide" }, "Aucun nouvel article du fil ou de la bibliothèque ne contient ces mots-clés."),
    el("h3", { class: "sous-titre" }, "Chronologie"),
    frise.length ? el("ol", { class: "sv-frise" }, frise.map((x) => el("li", { class: x.type },
      el("span", { class: "sv-date num" }, x.date ? x.date.slice(8, 10) + "/" + x.date.slice(5, 7) + "/" + x.date.slice(2, 4) : "sans date"),
      x.type === "article" ? el("span", { class: "sv-t" }, lien(x.a.lien, { class: "nt-lien" }, x.a.titre), el("small", null, x.a.source + (x.a.mots && x.a.mots.length ? " · mots : " + x.a.mots.join(", ") : " · ajouté à la main")))
        : el("span", { class: "sv-t" }, el("b", null, x.j.texte), el("small", null, "jalon saisi")),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Retirer de la chronologie", onclick: () => changer(sv.id, (s2) => { if (x.type === "article") { s2.articles = s2.articles.filter((y) => y.lien !== x.a.lien); s2.ignores = [...(s2.ignores || []), x.a.lien]; } else s2.jalons = s2.jalons.filter((y) => y !== s2.jalons.find((z) => z.date === x.j.date && z.texte === x.j.texte)); }) }, "✕"))))
      : el("div", { class: "nt-vide" }, "Chronologie vide : ajoute des articles proposés ou un jalon."),
    el("form", { class: "cr-form", onsubmit: (e) => { e.preventDefault(); if (!texteJ.value.trim() || !dateJ.value) return; changer(sv.id, (x) => { x.jalons = [...(x.jalons || []), { date: dateJ.value, texte: texteJ.value.trim() }]; }); } },
      dateJ, texteJ, el("button", { class: "nt-btn", type: "submit" }, "Ajouter un jalon")),
    el("textarea", { class: "px-b-note", rows: 3, placeholder: "Notes personnelles sur cet événement", "aria-label": "Notes du suivi", onchange: (e) => changer(sv.id, (x) => { x.note = e.target.value.slice(0, 4000); }) }, sv.note || ""),
    el("details", { class: "dp-details" }, el("summary", null, "Suivre un autre événement"), creer),
    el("p", { class: "hx-note" }, "Seuls le titre, le lien, la source et la date des articles sont gardés, jamais leur contenu. Les propositions viennent du fil et de la bibliothèque actuels ; un article ignoré n'est plus proposé. Sur cet appareil."));
}
/* PHÉMÈ : thèmes (donnés par la configuration d'olympe ou par Louis pour ses flux), recherche dans les titres
   lus, flux RSS personnels (ajoutés par le workflow « PHÉMÈ - flux » : la console ne lit pas les flux elle-même),
   briefing sans IA (règles affichées). */
let filtreTheme = "tous", recherchePx = "";
const themeDe = (b) => b.theme || "Sans thème";
const langueBloc = (b) => b.perso ? "?" : langueDe(b.source);
function rechercherPheme(d, q) {
  const mots = sansAccent(q).split(/\s+/).filter((m) => m.length > 1);
  if (!mots.length) return null;
  const ok = (t) => { const x = sansAccent(t || ""); return mots.every((m) => x.includes(m)); };
  const vus = new Set(), res = [];
  for (const a of articlesDe(d)) if (ok(a.titre + " " + (a.resume || "")) && !vus.has(a.lien) && vus.add(a.lien)) res.push({ ...a, ou: "Fil" });
  for (const a of lireBiblio()) if (ok(a.titre + " " + (a.note || "") + " " + (a.tags || []).join(" ")) && !vus.has(a.lien) && vus.add(a.lien)) res.push({ ...a, ou: "Bibliothèque" });
  for (const a of lireJson("nexus-lus", [])) if (ok(a.titre) && !vus.has(a.lien) && vus.add(a.lien)) res.push({ ...a, ou: "Déjà lu" });
  return res;
}
function carteMesFlux(d) {
  const perso = (d.pheme || []).filter((b) => b.perso), attente = lireJson("nexus-flux-attente", []).filter((x) => Date.now() - x.t < 6 * 36e5
    && (x.action === "ajouter" ? !perso.some((b) => b.url === x.url) : perso.some((b) => b.url === x.url)));
  garderJson("nexus-flux-attente", attente);
  const envoyer = async (action, url, nom, theme) => {
    try { await lancerTache({ action, url, nom: nom || "", theme: theme || "" }, "pheme.yml"); }
    catch (e) { avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); return false; }
    garderJson("nexus-flux-attente", [...lireJson("nexus-flux-attente", []).filter((x) => x.url !== url), { action, url, nom, t: Date.now() }]);
    avis(action === "ajouter" ? "Flux envoyé : il apparaîtra à la prochaine mise à jour du tableau de bord." : "Retrait envoyé.");
    rendre(); return true;
  };
  const url = el("input", { type: "url", name: "url", required: true, placeholder: "https://exemple.fr/rss.xml", "aria-label": "Adresse du flux", maxlength: 500 });
  const nom = el("input", { type: "text", name: "nom", required: true, placeholder: "Nom", "aria-label": "Nom du flux", maxlength: 60 });
  const theme = el("input", { type: "text", name: "theme", placeholder: "Thème (facultatif)", "aria-label": "Thème du flux", maxlength: 40, list: "themes-pheme" });
  const themes = [...new Set((d.pheme || []).map((b) => b.theme).filter(Boolean))].sort();
  const form = el("form", { class: "px-flux-form", onsubmit: async (ev) => {
      ev.preventDefault();
      const u = url.value.trim();
      if (!/^https:\/\/[^\s/:@]+\.[^\s/:@]+/i.test(u)) return avis("Adresse https d'un site public, par exemple https://exemple.fr/rss.xml.", true);
      if (perso.length + attente.filter((x) => x.action === "ajouter").length >= 20) return avis("20 flux personnels au plus.", true);
      if (await envoyer("ajouter", u, nom.value.trim(), theme.value.trim())) { url.value = ""; nom.value = ""; theme.value = ""; }
    } }, url, nom, theme, el("datalist", { id: "themes-pheme" }, themes.map((t) => el("option", { value: t }))), el("button", { class: "nt-btn", type: "submit" }, "Ajouter"));
  return carte("pheme", "pheme", "Mes flux",
    el("p", { class: "hx-note" }, "Flux RSS ou Atom en https. Olympe les lit à chaque mise à jour (titres et liens seulement) ; 20 au plus."),
    form,
    perso.length || attente.length ? el("ul", { class: "nt-liste px-mes-flux" },
      perso.map((b) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, b.source, b.theme ? el("small", null, " · " + b.theme) : null),
        el("span", { class: "sous" }, b.erreur ? "indisponible au dernier passage" : b.articles.length + " titre" + (b.articles.length > 1 ? "s" : "") + " · " + b.url)),
        attente.some((x) => x.url === b.url) ? el("small", null, "retrait en cours") : el("button", { type: "button", class: "nt-lien", onclick: () => envoyer("retirer", b.url, b.source) }, "Retirer"))),
      attente.filter((x) => x.action === "ajouter").map((x) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, x.nom), el("span", { class: "sous" }, "ajout en cours : apparaîtra à la prochaine mise à jour · " + x.url)))))
      : el("div", { class: "nt-vide" }, "Aucun flux personnel."));
}
/* Briefing PHÉMÈ, sans IA : des règles, pas un résumé. Par thème, les 3 titres les plus récents de la période ;
   les nouveautés des règles de veille actives ; les publications économiques principales d'aujourd'hui et demain ;
   les jalons des suivis dans les 7 jours. */
let periodeBriefingPx = 24;
function vueBriefingPheme(d) {
  const maintenant = Date.now(), depuis = maintenant - periodeBriefingPx * 36e5, auj = jourParis(new Date()), demain = decalerJour(auj, 1);
  const parTheme = {};
  for (const b of d.pheme || []) for (const a of b.articles) if (a.date && Date.parse(a.date) >= depuis) (parTheme[themeDe(b)] ||= []).push({ ...a, source: b.source, rubrique: b.rubrique });
  const sansDate = (d.pheme || []).reduce((t, b) => t + b.articles.filter((a) => !a.date).length, 0);
  const regles = lireJson("nexus-veille", []).filter((r) => r.active), vus = lireJson("nexus-veille-vus", {}), arts = articlesDe(d);
  const veille = regles.map((r) => [r, arts.filter((a) => correspond(r, a) && !(vus[r.id] || []).includes(a.lien))]).filter(([, l]) => l.length);
  const pubs = d.calendrier_eco && !d.calendrier_eco.erreur ? d.calendrier_eco.evenements.filter((e) => e.principal && (e.date === auj || e.date === demain)) : null;
  const jalons = lireSuivis().flatMap((sv) => (sv.jalons || []).filter((j) => j.date >= auj && j.date <= decalerJour(auj, 7)).map((j) => ({ ...j, suivi: sv.nom })));
  const section = (titre, regle, contenu) => el("section", { class: "px-bf" }, el("div", { class: "at-tete" }, el("b", null, titre), el("small", null, regle)), contenu);
  const ligneArt = (a) => el("li", { class: "px-art" }, lien(a.lien, { class: "rangee", onclick: () => noterLecture(a) }, el("span", { class: "principal" }, a.titre, el("span", { class: "secondaire" }, a.source + (a.date ? " · " + ilYa(a.date) : ""))) ), boutonGarder(a));
  const themes = Object.keys(parTheme).sort((a, b) => a === "Sans thème" ? 1 : b === "Sans thème" ? -1 : a.localeCompare(b));
  return el("div", null,
    el("div", { class: "hx-barre" }, segment([[12, "12 h"], [24, "24 h"], [72, "3 jours"]], periodeBriefingPx, (v) => { periodeBriefingPx = v; rendre(); }, "Période du briefing"),
      el("span", { class: "hx-astuce" }, "Sans IA : uniquement des règles, affichées à chaque section")),
    el("div", { class: "grille" },
      el("div", { class: "s7" }, carte("pheme", "pheme", "Par thème",
        themes.length ? themes.map((t) => section(t, parTheme[t].length + " titre" + (parTheme[t].length > 1 ? "s" : "") + " · les 3 plus récents", el("ul", { class: "liste" }, parTheme[t].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map(ligneArt))))
          : el("div", { class: "nt-vide" }, "Aucun titre daté dans la période.", sansDate ? el("span", { class: "sous" }, sansDate + " titre(s) sans date ne sont pas comptés.") : null))),
      el("div", { class: "s5" },
        carte("pheme", "pheme", "Veille", veille.length ? veille.map(([r, l]) => section(r.nom || r.mots, l.length + " nouveau" + (l.length > 1 ? "x" : "") + " · mots : " + r.mots, el("ul", { class: "liste" }, l.slice(0, 3).map(ligneArt))))
          : el("div", { class: "nt-vide" }, regles.length ? "Rien de nouveau pour tes règles actives." : "Aucune règle de veille active.")),
        carte("pheme", "pheme", "Agenda économique", pubs == null ? el("div", { class: "nt-vide" }, "Calendrier économique non disponible.")
          : pubs.length ? el("ul", { class: "nt-liste" }, pubs.map((e) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, e.titre), el("span", { class: "sous" }, (e.date === auj ? "Aujourd'hui" : "Demain") + (e.heure ? " · " + e.heure : "") + " · " + (d.calendrier_eco.source || "Eurostat"))))))
          : el("div", { class: "nt-vide" }, "Aucune publication principale aujourd'hui ni demain.")),
        carte("pheme", "pheme", "Suivis", jalons.length ? el("ul", { class: "nt-liste" }, jalons.map((j) => el("li", null, el("div", { class: "principal" }, el("span", { class: "titre" }, j.texte), el("span", { class: "sous" }, fmtJour.format(new Date(j.date + "T12:00:00")) + " · suivi « " + j.suivi + " »")))))
          : el("div", { class: "nt-vide" }, "Aucun jalon dans les 7 jours.")))));
}
/* PHÉMÈ : carte du monde (spec 10.x). Pays repérés dans les titres par mots (pheme-monde.js, sans IA), géométrie
   Natural Earth chargée à l'ouverture de l'onglet. Couleur = nombre de titres ; clic = les titres du pays. */
let mondePromesse = null, mondeGeo = null, paysChoisi = null;
function chargerMonde() {
  if (!mondePromesse) mondePromesse = Promise.all([
    window.PhemeMonde ? Promise.resolve() : new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "pheme-monde.js?v=1"; sc.onload = ok; sc.onerror = () => ko(new Error("script")); document.head.append(sc); }),
    fetch("pheme-monde.json?v=1").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
  ]).then(([, g]) => { mondeGeo = g; return g; }).catch((e) => { mondePromesse = null; throw e; });
  return mondePromesse;
}
function vueCartePheme(d) {
  if (!mondeGeo || !window.PhemeMonde) {
    chargerMonde().then(() => { if (vuePx === "carte") rendre(); }, () => { const z = document.querySelector(".px-carte-chargement"); if (z) z.textContent = "Carte non disponible (fichier non chargé). Réessaie plus tard."; });
    return carte("pheme", "pheme", "Carte du monde", el("div", { class: "nt-vide px-carte-chargement" }, "Chargement de la carte…"));
  }
  const arts = articlesDe(d), { parPays, sans } = PhemeMonde.reperer(arts);
  const max = Math.max(1, ...Object.values(parPays).map((x) => x.articles.length));
  if (paysChoisi && !parPays[paysChoisi]) paysChoisi = null;
  const g = s("svg", { viewBox: `0 0 ${mondeGeo.largeur} ${mondeGeo.hauteur}`, class: "px-monde", role: "group", "aria-label": "Carte du monde des titres" });
  for (const p of mondeGeo.pays) {
    const x = parPays[p.id], n = x ? x.articles.length : 0;
    const attrs = { d: p.d, class: "px-pays" + (n ? " actif" : "") + (paysChoisi === p.id ? " choisi" : ""), "data-pays": p.id };
    if (n) Object.assign(attrs, { style: `--i:${(25 + 75 * n / max).toFixed(0)}%`, tabindex: "0", role: "button", "aria-label": x.nom + " : " + n + " titre" + (n > 1 ? "s" : ""),
      onclick: () => { paysChoisi = paysChoisi === p.id ? null : p.id; rendre(); }, onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); paysChoisi = paysChoisi === p.id ? null : p.id; rendre(); } } });
    g.append(s("path", attrs, s("title", null, x ? x.nom + " · " + n : p.nom)));
  }
  const classement = Object.entries(parPays).sort((a, b) => b[1].articles.length - a[1].articles.length);
  const choisi = paysChoisi ? parPays[paysChoisi] : null;
  const ligneArt = (a) => el("li", { class: "px-art" }, lien(a.lien, { class: "rangee", onclick: () => noterLecture(a) }, el("span", { class: "principal" }, a.titre,
    el("span", { class: "secondaire" }, a.source + (a.date ? " · " + ilYa(a.date) : "") + " · repéré par « " + a.mot + " »"))), boutonGarder(a));
  return el("div", { class: "grille" },
    el("div", { class: "s8" }, carte("pheme", "pheme", "Carte du monde", el("div", { class: "px-monde-cadre" }, g),
      el("p", { class: "hx-note" }, arts.length + " titres du dernier passage · " + (arts.length - sans.length) + " rattachés à un pays · " + sans.length + " sans pays repéré. Règle : nom du pays, capitale ou habitants dans le titre ou le résumé (français ou anglais, mots entiers). Elle peut se tromper (homonymes, pays cité en passant)."),
      el("p", { class: "hx-note" }, "Fond de carte : " + mondeGeo.source + "."))),
    el("div", { class: "s4" }, carte("pheme", "pheme", choisi ? choisi.nom : "Pays cités",
      choisi ? el("div", null, el("ul", { class: "liste" }, choisi.articles.map(ligneArt)), el("button", { type: "button", class: "nt-lien", onclick: () => { paysChoisi = null; rendre(); } }, "Tous les pays"))
        : classement.length ? el("ul", { class: "nt-liste px-classement" }, classement.slice(0, 15).map(([id, x]) => el("li", null,
          el("button", { type: "button", class: "nt-lien", onclick: () => { paysChoisi = id; rendre(); } }, x.nom), el("span", { class: "num" }, String(x.articles.length)))))
        : el("div", { class: "nt-vide" }, "Aucun pays repéré dans les titres."))));
}
/* Thème par article (spec 8.x) : déduit des mots du titre, sans IA, ou choisi à la main (gardé sur l'appareil).
   Le thème de la source sert quand aucun mot-clé ne correspond. L'origine est toujours affichée. */
const THEMES_ARTICLE = [
  ["Marchés", ["bourse", "marche", "marches", "action", "actions", "obligation", "taux", "cac", "nasdaq", "dow", "s&p", "stocks", "shares", "bond", "bonds", "yields", "investors", "markets", "bitcoin", "crypto", "petrole", "oil", "brent", "dollar", "euro"]],
  ["Économie", ["economie", "inflation", "croissance", "pib", "chomage", "emploi", "budget", "dette", "banque", "bce", "fed", "economy", "gdp", "jobs", "unemployment", "tariff", "tariffs", "trade", "recession", "prices", "salaires", "entreprise", "entreprises"]],
  ["Politique", ["gouvernement", "president", "ministre", "assemblee", "senat", "election", "elections", "vote", "parti", "loi", "government", "parliament", "minister", "congress", "senate", "policy", "white house"]],
  ["International", ["guerre", "ukraine", "russie", "chine", "gaza", "israel", "iran", "onu", "otan", "war", "russia", "china", "nato", "ceasefire", "sanctions", "diplomatie", "diplomatic"]],
  ["Tech", ["ia", "intelligence artificielle", "ai", "tech", "apple", "google", "microsoft", "nvidia", "openai", "meta", "amazon", "semiconducteur", "chips", "chip", "startup", "logiciel", "software", "cyber"]],
  ["Climat et énergie", ["climat", "climate", "energie", "energy", "nucleaire", "nuclear", "renouvelable", "renewable", "carbone", "carbon", "emissions", "meteo", "tempete", "storm", "inondation", "flood"]],
  ["Santé", ["sante", "health", "hopital", "hospital", "vaccin", "vaccine", "virus", "epidemie", "cancer", "medicament", "drug"]],
  ["Sport", ["football", "rugby", "tennis", "jeux olympiques", "olympics", "match", "ligue", "league", "coupe", "cup", "champion"]],
  ["Culture", ["film", "cinema", "musique", "music", "livre", "book", "expo", "exposition", "festival", "art", "serie"]],
];
const lireThemesChoisis = () => lireJson("nexus-pheme-themes", {});
function themeArticle(a, themeSource) {
  const choisi = lireThemesChoisis()[a.lien];
  if (choisi) return { theme: choisi, origine: "choisi" };
  const t = " " + sansAccent(a.titre || "").replace(/[^a-z0-9&]+/g, " ") + " ";
  let meilleur = null, n = 0;
  for (const [nom, mots] of THEMES_ARTICLE) {
    const k = mots.filter((m) => t.includes(" " + m + " ")).length;
    if (k > n) { n = k; meilleur = nom; }
  }
  if (meilleur) return { theme: meilleur, origine: "mots-clés" };
  return { theme: themeSource || "Sans thème", origine: themeSource ? "source" : "aucun" };
}
let themeEnChoix = null;
function puceTheme(a, themeSource) {
  const t = themeArticle(a, themeSource);
  if (themeEnChoix === a.lien) return el("select", { class: "hx-filtre px-theme-choix", "aria-label": "Thème de l'article", onchange: (e) => {
      const c = lireThemesChoisis(); if (e.target.value === "_auto") delete c[a.lien]; else c[a.lien] = e.target.value;
      const cles = Object.keys(c); if (cles.length > 300) for (const k of cles.slice(0, cles.length - 300)) delete c[k];
      garderJson("nexus-pheme-themes", c); themeEnChoix = null; rendre(); }, onblur: () => { themeEnChoix = null; rendre(); } },
    el("option", { value: "_auto" }, "Automatique (mots-clés)"), THEMES_ARTICLE.map(([n]) => el("option", { value: n, selected: t.origine === "choisi" && t.theme === n }, n)));
  return el("button", { type: "button", class: "px-theme" + (t.origine === "choisi" ? " choisi" : ""), title: "Thème " + (t.origine === "choisi" ? "choisi à la main" : t.origine === "mots-clés" ? "déduit des mots du titre" : "de la source") + " · changer",
    "aria-label": "Thème : " + t.theme + ", changer", onclick: (e) => { e.preventDefault(); e.stopPropagation(); themeEnChoix = a.lien; rendre(); setTimeout(() => document.querySelector(".px-theme-choix")?.focus(), 0); } }, t.theme);
}
/* Historique des titres (14 jours, gardé par le tableau de bord) : au-delà du dernier passage, jamais le contenu. */
let rechercheHisto = "";
function vueHistoriquePheme(d) {
  const h = d.pheme_historique;
  if (h === undefined) return carte("pheme", "pheme", "Historique des titres", el("div", { class: "nt-vide" }, "Non disponible : données d'avant la mise à jour, touche ACTUALISER."));
  if (h === null) return carte("pheme", "pheme", "Historique des titres", el("div", { class: "nt-vide" }, "Non disponible : l'historique n'a pas pu être lu au dernier passage."));
  const q = sansAccent(rechercheHisto.trim()), mots = q.split(/\s+/).filter(Boolean);
  const liste = h.map((a) => ({ ...a, t: themeArticle(a, a.theme) })).filter((a) => (filtreTheme === "tous" || a.t.theme === filtreTheme) && mots.every((m) => sansAccent(a.titre + " " + a.source).includes(m)));
  const themes = [...new Set(h.map((a) => themeArticle(a, a.theme).theme))].sort();
  const parJour = {};
  for (const a of liste) (parJour[(a.date || a.vu).slice(0, 10)] ||= []).push(a);
  const champ = el("input", { type: "search", class: "px-recherche", value: rechercheHisto, placeholder: "Chercher dans 14 jours de titres", "aria-label": "Chercher dans l'historique",
    oninput: (e) => { rechercheHisto = e.target.value; const p = e.target.selectionStart; rendre(); const c = document.querySelector(".px-recherche"); if (c) { c.focus(); c.setSelectionRange(p, p); } } });
  return carte("pheme", "pheme", "Historique des titres · " + h.length,
    el("div", { class: "hx-barre" }, themes.length > 1 ? segment([["tous", "Tous les thèmes"], ...themes.map((t) => [t, t])], themes.includes(filtreTheme) ? filtreTheme : "tous", (v) => { filtreTheme = v; rendre(); }, "Filtrer par thème") : null),
    champ,
    liste.length ? Object.entries(parJour).sort((a, b) => b[0].localeCompare(a[0])).map(([j, xs]) => el("div", { class: "px-histo-jour" },
      el("h3", null, fmtJourLong.format(new Date(j + "T12:00:00")) + " · " + xs.length),
      el("ul", { class: "liste" }, xs.map((a) => el("li", { class: "px-art" }, lien(a.lien, { class: "rangee", onclick: () => noterLecture(a) },
        el("span", { class: "principal" }, a.titre, el("span", { class: "secondaire" }, a.source + " · " + a.t.theme + (a.t.origine === "mots-clés" ? " (mots-clés)" : ""))),
        el("span", { class: "temps" }, a.date ? fmtHeure.format(new Date(a.date)) : "")), boutonGarder(a))))))
      : el("div", { class: "nt-vide" }, h.length ? "Aucun titre ne correspond." : "Aucun titre gardé pour l'instant : l'historique se remplit à chaque passage."),
    el("p", { class: "hx-note" }, "Titres vus par le tableau de bord sur 14 jours (600 au plus) : titre, lien, source. Le contenu des articles n'est jamais gardé."));
}
function vuePheme(d) {
  vuePx = lirePref("nexus-pheme-vue", vuePx);
  const regles = lireJson("nexus-veille", []), vus = lireJson("nexus-veille-vus", {}), arts = articlesDe(d);
  const nouveaux = regles.filter((r) => r.active).reduce((t, r) => t + arts.filter((a) => correspond(r, a) && !(vus[r.id] || []).includes(a.lien)).length, 0);
  const onglets = el("div", { class: "hx-barre", style: "margin-bottom:14px" }, segment([["fil", "Fil"], ["briefing", "Briefing"], ["veille", "Veille", nouveaux || null], ["biblio", "Bibliothèque", lireBiblio().filter((x) => !x.archive).length || null], ["suivis", "Suivis", lireSuivis().length || null], ["historique", "Historique"], ["calendrier", "Calendrier éco"], ["macro", "Macro"], ["carte", "Carte"]], vuePx, (v) => { vuePx = v; garderPref("nexus-pheme-vue", v); rendre(); }, "Vue de PHÉMÈ"));
  if (vuePx === "carte") return el("div", { class: "px" }, onglets, vueCartePheme(d));
  if (vuePx === "briefing") return el("div", { class: "px" }, onglets, vueBriefingPheme(d));
  if (vuePx === "veille") return el("div", { class: "px" }, onglets, vueVeille(d));
  if (vuePx === "biblio") return el("div", { class: "px" }, onglets, vueBibliotheque());
  if (vuePx === "calendrier") return el("div", { class: "px" }, onglets, vueCalendrierEco(d));
  if (vuePx === "macro") return el("div", { class: "px" }, onglets, vueMacro(d));
  if (vuePx === "suivis") return el("div", { class: "px" }, onglets, vueSuivis(d));
  if (vuePx === "historique") return el("div", { class: "px" }, onglets, vueHistoriquePheme(d));
  return el("div", { class: "px" }, onglets, vueFil(d));
}
function vueFil(d) {
  const themeDeA = (a, b) => themeArticle(a, b.theme).theme;
  const themesPx = [...new Set((d.pheme || []).flatMap((b) => b.articles.map((a) => themeDeA(a, b))))].sort();
  if (filtreTheme !== "tous" && !themesPx.includes(filtreTheme)) filtreTheme = "tous";
  const flux = (d.pheme || []).filter((b) => (filtreSource === "Tout" || b.source === filtreSource) && (filtreLangue === "toutes" || langueBloc(b) === filtreLangue))
    .map((b) => filtreTheme === "tous" ? b : { ...b, articles: b.articles.filter((a) => themeDeA(a, b) === filtreTheme) })
    .filter((b) => filtreTheme === "tous" || b.articles.length);
  const resultats = rechercherPheme(d, recherchePx);
  const vus = new Set();
  const tous = flux.flatMap((b) => b.articles.map((a) => ({ ...a, source: b.source, rubrique: b.rubrique })))
    .filter((a) => !vus.has(a.lien) && vus.add(a.lien)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const une = tous[0];
  const sources = [["Tout", "Toutes les sources"], ...[...new Set((d.pheme || []).map((b) => b.source))].map((x) => [x, x])];
  const langues = [["toutes", "Toutes"], ["fr", "Français"], ["en", "Anglais"]];
  const barre = el("div", { class: "hx-barre", style: "margin-bottom:18px" },
    segment(sources, filtreSource, (v) => { filtreSource = v; selection.index = -1; rendre(); }, "Filtrer par source"),
    segment(langues, filtreLangue, (v) => { filtreLangue = v; selection.index = -1; rendre(); }, "Filtrer par langue"),
    themesPx.length > 1 ? segment([["tous", "Tous les thèmes"], ...themesPx.map((t) => [t, t])], filtreTheme, (v) => { filtreTheme = v; selection.index = -1; rendre(); }, "Filtrer par thème") : null,
    el("input", { type: "search", class: "px-recherche", value: recherchePx, placeholder: "Rechercher dans les titres, la bibliothèque, les lus", "aria-label": "Rechercher dans PHÉMÈ",
      oninput: (e) => { recherchePx = e.target.value; clearTimeout(rechercherPheme.t); rechercherPheme.t = setTimeout(() => { rendre(); const c = document.querySelector(".px-recherche"); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, 250); } }));
  const etat = fraicheur().etat === "ok" ? "ok" : "alerte";
  const hero = une ? el("section", { class: "nt-carte px-une", style: "--m:var(--nt-pheme)" },
    el("div", { class: "nt-carte-tete" }, icone("pheme"), el("h2", null, "À la une"), el("span", { class: "module" }, une.source)),
    lien(une.lien, { class: "rangee px-titre-une" }, el("span", { class: "principal" }, une.titre,
      une.resume ? el("span", { class: "secondaire" }, une.resume) : null,
      el("span", { class: "secondaire px-meta" }, [une.rubrique, une.date ? ilYa(une.date) : ""].filter(Boolean).join(" · "))))) : null;
  const colonnes = flux.map((b) => el("section", { class: "nt-carte px-flux", style: "--m:var(--nt-pheme)", "aria-label": b.source + " " + (b.rubrique || "") },
    el("div", { class: "nt-carte-tete" }, el("h2", null, b.source), el("span", { class: "module" }, [b.rubrique, b.theme, b.perso ? "PERSO" : langueDe(b.source).toUpperCase()].filter(Boolean).join(" · "))),
    b.erreur ? el("div", { class: "nt-indispo" }, el("span", { style: "color:var(--nt-erreur);font-family:var(--nt-mono)" }, "✕"), "Flux indisponible au dernier passage.")
      : b.articles.length ? el("ul", { class: "liste" }, b.articles.slice(0, 6).map((a) => el("li", { class: "px-art" }, lien(a.lien, { class: "rangee", onclick: () => noterLecture({ ...a, source: b.source }) },
          el("span", { class: "principal" }, a.titre), el("span", { class: "temps" }, a.date ? ilYa(a.date) : "")), puceTheme(a, b.theme), boutonGarder({ ...a, source: b.source, rubrique: b.rubrique }))))
      : el("div", { class: "nt-vide" }, "Aucun titre dans ce flux."),
    el("div", { class: "nt-carte-pied" }, el("span"), el("span", { class: "nt-etat " + (b.erreur ? "panne" : etat) }, el("span", { class: "signe" }, b.erreur ? "✕" : etat === "ok" ? "●" : "◐"), "RSS " + sync(d)))));
  if (resultats) return el("div", { class: "px" }, barre, carte("pheme", "pheme", "Recherche · " + resultats.length + " résultat" + (resultats.length > 1 ? "s" : ""),
    resultats.length ? el("ul", { class: "liste" }, resultats.slice(0, 60).map((a) => el("li", { class: "px-art" }, lien(a.lien, { class: "rangee", onclick: () => noterLecture(a) },
      el("span", { class: "principal" }, a.titre, el("span", { class: "secondaire" }, [a.source, a.ou, a.date ? ilYa(a.date) : ""].filter(Boolean).join(" · ")))), boutonGarder(a))))
      : el("div", { class: "nt-vide" }, "Aucun résultat.", el("span", { class: "sous" }, "La recherche porte sur les titres du dernier passage, ta bibliothèque et tes 100 dernières lectures.")),
    el("p", { class: "hx-note" }, "Tous les mots doivent apparaître (accents ignorés). Le contenu des articles n'est jamais stocké.")));
  return el("div", { class: "px" }, barre,
    flux.length ? null : el("div", { class: "nt-vide" }, (d.pheme || []).length ? "Aucun flux pour ces filtres." : "Pas d'actualité chargée au dernier passage."),
    hero, el("div", { class: "px-grille" }, colonnes), el("div", { id: "mes-flux", style: "margin-top:18px" }, carteMesFlux(d)));
}

/* --- ARÈS : entraînements (Hevy) --- */
const kg = (n) => Math.round(n).toLocaleString("fr-FR");
function courbe(points) {
  const w = 120, h = 32, min = Math.min(...points), max = Math.max(...points), etendue = max - min || 1;
  const xy = points.map((p, i) => [points.length > 1 ? i / (points.length - 1) * w : w, h - 4 - (p - min) / etendue * (h - 8)]);
  const g = s("svg", { viewBox: `-4 0 ${w + 8} ${h}`, style: "width:120px;height:32px;overflow:visible", "aria-hidden": "true" });
  g.append(s("path", { d: "M" + xy.map(([x, y]) => x.toFixed(1) + " " + y.toFixed(1)).join("L") + `L${w} ${h}L0 ${h}Z`, fill: "color-mix(in srgb, var(--m) 14%, transparent)" }));
  g.append(s("path", { d: "M" + xy.map(([x, y]) => x.toFixed(1) + " " + y.toFixed(1)).join("L"), fill: "none", stroke: "var(--m)", "stroke-width": 1.5 }));
  const [lx, ly] = xy[xy.length - 1];
  g.append(s("circle", { cx: lx, cy: ly, r: 3, fill: "var(--m)" }));
  return g;
}
/* Bilan des tâches (HERMÈS) : bouclées par semaine, ajoutées (trait), délai moyen, retards. Les tâches
   cochées sur cet appareil et pas encore remontées comptent déjà dans la semaine en cours. */
function bilanTaches(bilan) {
  const semaines = bilan.semaines.map((x) => ({ ...x }));
  const enAttente = Object.keys(lireFaites()).length;
  if (semaines.length) semaines[semaines.length - 1].faites += enAttente;
  const cette = semaines[semaines.length - 1] || { faites: 0, ajoutees: 0 };
  const w = 420, h = 150, bas = 118, max = Math.max(1, ...semaines.map((x) => Math.max(x.faites, x.ajoutees)));
  const g = s("svg", { viewBox: `0 0 ${w} ${h}`, style: "width:100%;height:auto;display:block;margin-top:14px", role: "img",
    "aria-label": "Tâches bouclées et ajoutées sur les " + semaines.length + " dernières semaines" });
  g.append(s("line", { x1: 0, x2: w, y1: bas, y2: bas, stroke: "rgba(127,152,171,.25)" }));
  const pas = w / Math.max(1, semaines.length);
  semaines.forEach((x, i) => {
    const cx = i * pas + pas / 2, derniere = i === semaines.length - 1, hb = x.faites / max * 92, ha = x.ajoutees / max * 92;
    g.append(s("rect", { x: cx - pas * .26, y: bas - hb, width: pas * .52, height: Math.max(hb, 1), fill: derniere ? "var(--m)" : "color-mix(in srgb, var(--m) 45%, transparent)" },
      s("title", null, `${x.faites} bouclée(s), ${x.ajoutees} ajoutée(s)`)));
    if (x.faites) g.append(s("text", { x: cx, y: bas - Math.max(hb, ha) - 7, "text-anchor": "middle", style: "font:600 11px var(--mono);fill:" + (derniere ? "var(--m)" : "var(--doux)") }, String(x.faites)));
    g.append(s("line", { x1: cx - pas * .34, x2: cx + pas * .34, y1: bas - ha, y2: bas - ha, stroke: "var(--ambre)", "stroke-width": 2 }));
    const l = new Date(x.lundi + "T12:00:00Z");
    g.append(s("text", { x: cx, y: bas + 20, "text-anchor": "middle", style: "font:400 10px var(--mono);fill:" + (derniere ? "var(--m)" : "var(--doux)") },
      derniere ? "CETTE SEM." : l.getUTCDate() + "/" + (l.getUTCMonth() + 1)));
  });
  const legende = el("div", { class: "legende-bilan" },
    el("span", null, el("i", { style: "background:var(--m)" }), "Bouclées"), el("span", null, el("i", { class: "trait" }), "Ajoutées"));
  const delai = bilan.delai_moyen == null ? "—" : String(bilan.delai_moyen).replace(".", ",") + " j";
  const recentes = bilan.recentes || [];
  return el("div", { class: "grille-bilan" },
    el("div", null,
      el("div", { class: "chiffres quatre" },
        el("div", { class: "chiffre" }, el("b", { style: "color:var(--m)" }, String(cette.faites)), el("span", null, "Bouclées cette semaine")),
        el("div", { class: "chiffre" }, el("b", null, String(cette.ajoutees)), el("span", null, "Ajoutées cette semaine")),
        el("div", { class: "chiffre" }, el("b", null, delai), el("span", null, "Délai moyen (30 j)")),
        el("div", { class: "chiffre" }, el("b", { style: bilan.en_retard ? "color:var(--alerte)" : "" }, String(bilan.en_retard)), el("span", null, "En retard"))),
      g, legende),
    el("div", null,
      el("h3", { class: "sous-titre" }, "Bouclées récemment"),
      liste(recentes, "Rien de bouclé ces 30 derniers jours. Coche une tâche quand elle est faite.", (t) => el("div", { class: "rangee faite" },
        el("span", { class: "case" }), el("span", { class: "principal" }, t.titre),
        el("span", { class: "temps" }, (() => { const n = joursEntre(t.fermee); return n === 0 ? "aujourd'hui" : n === -1 ? "hier" : fmtJour.format(new Date(t.fermee + "T12:00:00")); })()))),
      bilan.plus_ancienne ? el("p", { class: "secondaire", style: "margin:12px 0 0" },
        "La plus ancienne encore ouverte : « " + bilan.plus_ancienne.titre + " », depuis " + bilan.plus_ancienne.depuis + " jour" + (bilan.plus_ancienne.depuis > 1 ? "s" : "") + ".") : null));
}
/* Analyse de la productivité (spec 5.17) : des comptes, jamais de score. Chaque chiffre dit d'où il vient. */
function analyseHermes(d) {
  const h = d.hermes, b = h.bilan, auj = jourParis(new Date());
  const ouvertes = h.taches.length, retard = h.taches.filter((x) => x.retard).length;
  const sept = h.taches.filter((x) => x.echeance && x.echeance >= auj && joursEntre(x.echeance) <= 7).length;
  const attente = h.envoyes ? etatsAttente(d).filter((x) => x.statut === "attente" || x.statut === "relancer") : null;
  const projets = lireProjets().filter((p) => p.statut === "actif");
  const st = projets.flatMap((p) => p.sousTaches || []), bloquees = projets.reduce((n, p) => n + (p.sousTaches || []).filter((x) => etatSousTache(x, p.sousTaches) === "bloquee").length, 0);
  const complet = b.semaines.every((x) => x.restantes != null);
  const chiffre = (valeur, nom, sous) => el("div", { class: "an-chiffre" }, el("b", null, valeur), el("span", null, nom), sous ? el("small", null, sous) : null);
  return el("div", { class: "an-hermes" },
    el("h3", { class: "sous-titre" }, "Analyse"),
    el("div", { class: "an-chiffres" },
      chiffre(String(ouvertes), "Tâches ouvertes", retard ? retard + " en retard" : "aucune en retard"),
      chiffre(String(sept), "Échéances sous 7 jours", "charge estimée en nombre de tâches"),
      chiffre(b.delai_moyen == null ? "—" : String(b.delai_moyen).replace(".", ",") + " j", "Durée moyenne de traitement", "tâches bouclées sur 30 jours"),
      chiffre(attente == null ? "—" : String(attente.length), "Réponses attendues", attente == null ? "mails envoyés non disponibles" : "conversations suivies sans réponse"),
      chiffre(String(projets.length), "Projets actifs", projets.length ? st.filter((x) => x.fait).length + " / " + st.length + " sous-tâches faites" + (bloquees ? " · " + bloquees + " bloquée" + (bloquees > 1 ? "s" : "") : "") : "sur cet appareil")),
    complet ? el("div", { class: "an-table", role: "table", "aria-label": "Tâches par semaine" },
      el("div", { class: "an-l an-t", role: "row" }, ["Semaine", "Ajoutées", "Bouclées", "Dans les délais", "Après l'échéance", "Restantes"].map((x) => el("span", { role: "columnheader" }, x))),
      b.semaines.map((x, i) => el("div", { class: "an-l" + (i === b.semaines.length - 1 ? " courante" : ""), role: "row" },
        el("span", { role: "cell" }, i === b.semaines.length - 1 ? "Cette semaine" : "Sem. du " + fmtJour.format(new Date(x.lundi + "T12:00:00"))),
        el("span", { role: "cell" }, String(x.ajoutees)), el("span", { role: "cell" }, String(x.faites)), el("span", { role: "cell" }, String(x.a_temps)),
        el("span", { role: "cell", class: x.en_retard ? "alerte" : "" }, String(x.en_retard)),
        el("span", { role: "cell" }, String(x.restantes), i ? el("small", null, x.restantes > b.semaines[i - 1].restantes ? " ▲" : x.restantes < b.semaines[i - 1].restantes ? " ▼" : " =") : null))))
      : el("p", { class: "hx-note" }, "Détail dans les délais / backlog par semaine : non disponible, arrive avec la prochaine mise à jour du tableau de bord."),
    el("p", { class: "hx-note" }, "Pas de score de productivité. « Dans les délais » ne compte que les tâches qui avaient une échéance ; « Restantes » = tâches encore ouvertes le dimanche soir."));
}
function histogramme(semaines, objectif) {
  const w = 560, h = 190, bas = 160, max = Math.max(1, ...semaines.map((x) => x.volume));
  const g = s("svg", { viewBox: `0 0 ${w} ${h}`, style: "width:100%;height:auto;display:block", role: "img", "aria-label": "Volume et séances des 8 dernières semaines" });
  for (const f of [0.5, 1]) g.append(s("line", { x1: 0, x2: w, y1: bas - f * 130, y2: bas - f * 130, stroke: "var(--nt-bord)", "stroke-dasharray": "3 4" }));
  g.append(s("text", { x: 0, y: bas - 134, style: "font:400 10px var(--mono);fill:var(--nt-texte-3)" }, kg(max) + " kg"));
  const pas = w / semaines.length;
  semaines.forEach((x, i) => {
    const hb = x.volume / max * 130, cx = i * pas + pas / 2, derniere = i === semaines.length - 1;
    g.append(s("rect", { x: cx - pas * .28, y: bas - hb, width: pas * .56, height: Math.max(hb, 1), fill: derniere ? "var(--m)" : "color-mix(in srgb, var(--nt-titane) 32%, transparent)" }, s("title", null, `${x.seances} séance(s), ${kg(x.volume)} kg`)));
    for (let k = 0; k < objectif; k++) g.append(s("rect", { x: cx - 13 + k * (26 / objectif), y: bas + 8, width: 26 / objectif - 2, height: 5, fill: k < x.seances ? (derniere ? "var(--m)" : "var(--nt-titane)") : "var(--nt-bord)" }));
    const l = new Date(x.lundi + "T12:00:00Z");
    g.append(s("text", { x: cx, y: bas + 26, "text-anchor": "middle", style: "font:400 10px var(--mono);fill:" + (derniere ? "var(--m)" : "var(--doux)") }, derniere ? "CETTE SEM." : l.getUTCDate() + "/" + (l.getUTCMonth() + 1)));
  });
  return g;
}
/* Groupes musculaires (Hevy) : séries de travail de la semaine par muscle, 1 pour le principal et 0,5 par
   secondaire, face à la moyenne des 4 semaines d'avant. Pas de niveau ni de classement inventé. */
const REGIONS_MUSCLES = [
  ["Haut du corps", [["chest", "Pectoraux"], ["shoulders", "Épaules"], ["triceps", "Triceps"], ["biceps", "Biceps"], ["forearms", "Avant-bras"]]],
  ["Dos", [["lats", "Dorsaux"], ["upper_back", "Haut du dos"], ["traps", "Trapèzes"], ["lower_back", "Lombaires"], ["neck", "Cou"]]],
  ["Jambes", [["quadriceps", "Quadriceps"], ["hamstrings", "Ischio-jambiers"], ["glutes", "Fessiers"], ["calves", "Mollets"], ["abductors", "Abducteurs"], ["adductors", "Adducteurs"]]],
  ["Tronc et autres", [["abdominals", "Abdominaux"], ["full_body", "Corps entier"], ["cardio", "Cardio"], ["other", "Autres"]]],
];
/* Silhouette anatomique : face et dos, formes simples. Chaque zone prend l'intensité de ses séries de la semaine ;
   une zone sans donnée reste neutre. Survol ou appui : nom et chiffres. */
const CORPS = {
  face: [
    ["neutre", "e", 60, 18, 11, 13], ["neck", "r", 55, 30, 10, 8, 3],
    ["shoulders", "e", 37, 46, 9, 8], ["chest", "r", 42, 40, 17, 20, 5],
    ["biceps", "e", 31, 66, 5.5, 12], ["forearms", "e", 27, 92, 5, 13], ["neutre", "e", 25, 111, 4, 5],
    ["abdominals", "r", 46, 62, 28, 34, 6], ["abductors", "e", 40, 108, 3.5, 9],
    ["quadriceps", "r", 43, 104, 12, 44, 6], ["adductors", "r", 55.5, 106, 4, 30, 2],
    ["neutre", "e", 49, 153, 5, 4], ["calves", "r", 44, 159, 10, 40, 5], ["neutre", "e", 49, 204, 6, 3.5],
  ],
  dos: [
    ["neutre", "e", 60, 18, 11, 13], ["traps", "p", [[49, 31], [60, 30], [60, 52], [40, 44]]],
    ["shoulders", "e", 37, 46, 9, 8], ["upper_back", "r", 45, 46, 15, 14, 4],
    ["lats", "p", [[44, 60], [59, 62], [59, 84], [49, 82], [42, 68]]], ["lower_back", "r", 52, 85, 8, 14, 4],
    ["triceps", "e", 31, 66, 5.5, 12], ["forearms", "e", 27, 92, 5, 13], ["neutre", "e", 25, 111, 4, 5],
    ["glutes", "e", 51, 108, 9, 9], ["hamstrings", "r", 43, 119, 13, 34, 6],
    ["calves", "e", 49, 172, 6, 15], ["neutre", "e", 49, 204, 6, 3.5],
  ],
};
function silhouette(m, noms) {
  const max = Math.max(1, ...Object.values(m.semaine));
  const forme = (z, miroir) => {
    const [g, type, ...v] = z, X = (x) => miroir ? 120 - x : x;
    const val = m.semaine[g] || 0, connu = g in m.semaine || g in m.moyenne;
    const attrs = g === "neutre" ? { class: "ax-zone neutre" }
      : { class: "ax-zone" + (val ? " active" : connu ? " zero" : ""), "data-muscle": g, style: val ? `fill-opacity:${(0.25 + 0.75 * val / max).toFixed(2)}` : "" };
    const f = type === "e" ? s("ellipse", { ...attrs, cx: X(v[0]), cy: v[1], rx: v[2], ry: v[3] })
      : type === "r" ? s("rect", { ...attrs, x: miroir ? 120 - v[0] - v[2] : v[0], y: v[1], width: v[2], height: v[3], rx: v[4] })
      : s("polygon", { ...attrs, points: v[0].map(([x, y]) => X(x) + "," + y).join(" ") });
    if (g !== "neutre") f.append(s("title", null, (noms[g] || g) + " : " + String(val).replace(".", ",") + " série" + (val > 1 ? "s" : "") + (m.moyenne[g] ? ", moy. " + String(m.moyenne[g]).replace(".", ",") : "")));
    return f;
  };
  const vue = (cote, titre) => el("figure", { class: "ax-vue" },
    s("svg", { viewBox: "0 0 120 212", role: "img", "aria-label": "Muscles travaillés cette semaine, vue de " + titre },
      ...CORPS[cote].flatMap((z) => z[2] === 60 && z[1] === "e" ? [forme(z, false)] : [forme(z, false), forme(z, true)])),
    el("figcaption", null, titre));
  return el("div", { class: "ax-silhouette" }, vue("face", "face"), vue("dos", "dos"));
}
/* Organisation (split) : choisie par Louis, jamais imposée ; on montre la fréquence réelle par muscle. */
const SPLITS = [["ppl", "Push / Pull / Legs"], ["ul", "Upper / Lower"], ["full", "Full body"], ["perso", "Personnalisé"]];
function splitEtFrequence(m) {
  const split = lirePref("nexus-split", "");
  const freq = Object.entries(m.seances_28j).map(([g, n]) => [g, n / 4]).sort((x, y) => y[1] - x[1]);
  const noms = Object.fromEntries(REGIONS_MUSCLES.flatMap(([, gs]) => gs));
  return el("div", { class: "ax-split" },
    el("label", { class: "ax-choix" }, "Mon organisation ", el("select", { onchange: (e) => { garderPref("nexus-split", e.target.value); rendre(); } },
      el("option", { value: "", selected: !split }, "Non précisée"), SPLITS.map(([v, n]) => el("option", { value: v, selected: v === split }, n)))),
    el("span", { class: "ax-mu-note", style: "margin:0" }, "Fréquence réelle sur 4 semaines : " + (freq.length ? freq.slice(0, 6).map(([g, f]) => (noms[g] || g) + " " + nbFr(f.toFixed(1).replace(/\.0$/, "")) + "×/sem.").join(", ") : "aucune donnée")));
}
function carteMuscles(a, d) {
  const m = a.muscles;
  if (m === undefined) return carte("ares", "ares", "Groupes musculaires", el("div", { class: "nt-indispo" }, "Les groupes musculaires arrivent au prochain passage du tableau de bord."), piedCarte("Actualiser (R)", () => $("rafraichir").click(), "Hevy", "inconnu"));
  if (m === null) return carte("ares", "ares", "Groupes musculaires", el("div", { class: "nt-indispo" }, el("span", { style: "color:var(--nt-erreur);font-family:var(--nt-mono)" }, "✕"), "Hevy n'a pas donné les exercices au dernier passage."), piedCarte("Réessayer (R)", () => $("rafraichir").click(), "Hevy", "panne"));
  const connus = new Set([...Object.keys(m.semaine), ...Object.keys(m.moyenne)]);
  const max = Math.max(1, ...[...connus].map((g) => Math.max(m.semaine[g] || 0, m.moyenne[g] || 0)));
  const nb = (x) => String(x).replace(".", ",");
  const regions = REGIONS_MUSCLES.map(([nom, gs]) => [nom, gs.filter(([g]) => connus.has(g))]).filter(([, gs]) => gs.length);
  const autres = [...connus].filter((g) => !REGIONS_MUSCLES.some(([, gs]) => gs.some(([x]) => x === g)));
  if (autres.length) regions.push(["Autres", autres.map((g) => [g, g])]);
  return carte("ares", "ares", "Groupes musculaires",
    el("p", { class: "ax-mu-note" }, "Séries de travail cette semaine (barre) et moyenne des " + m.semaines_moyenne + " semaines d'avant (trait). Muscle principal : 1 série, secondaire : 0,5." + (m.derniere ? " « Dernière fois » est le temps écoulé, pas une mesure de récupération." : "")),
    m.seances_28j ? splitEtFrequence(m) : null,
    regions.length ? el("div", { class: "ax-mu-corps" }, silhouette(m, Object.fromEntries(REGIONS_MUSCLES.flatMap(([, gs]) => gs))), el("div", { class: "ax-muscles" }, regions.map(([nom, gs]) => el("div", { class: "ax-region" },
      el("h3", null, nom),
      el("ul", null, gs.map(([g, lib]) => {
        const v = m.semaine[g] || 0, moy = m.moyenne[g] || 0;
        return el("li", { class: "ax-mu" + (v === 0 ? " zero" : "") },
          el("span", { class: "nom" }, lib),
          el("span", { class: "barre", "aria-hidden": "true" }, el("i", { style: `width:${(v / max * 100).toFixed(1)}%` }), moy ? el("b", { style: `left:${(moy / max * 100).toFixed(1)}%` }) : null),
          el("span", { class: "num" }, nb(v), el("small", null, " / moy. " + nb(moy))),
          m.derniere ? el("span", { class: "ax-mu-freq" }, m.derniere[g] ? "dernière fois " + quandJour(m.derniere[g]) + " · " + (m.seances_28j[g] || 0) + " séance" + ((m.seances_28j[g] || 0) > 1 ? "s" : "") + " sur 28 j" : "pas sollicité dans l'historique lu") : null);
      })))))) : el("div", { class: "nt-vide" }, "Aucune série ces 5 dernières semaines."),
    m.series_sans_muscle ? el("p", { class: "ax-mu-note" }, m.series_sans_muscle + " série(s) d'exercices sans groupe musculaire connu cette semaine.") : null,
    piedCarte("Actualiser (R)", () => $("rafraichir").click(), "Hevy, modèles d'exercices " + sync(d)));
}
/* ---------- ARÈS : Muscle Intelligence (spec 9.6 à 9.15) ----------
   Calculs dans ares-moteur.js (AresMoteur), à partir du journal Hevy. Réglages sur cet appareil :
   nexus-ares-config (objectifs par muscle avec historique, seuils, poids des secondaires, dépassement),
   nexus-ares-attribution (corrections manuelles des muscles d'un exercice). */
const AX = () => window.AresMoteur;
const cfgAres = () => AX().config(lireJson("nexus-ares-config", null));
const attrAres = (j) => AX().attribution(j, lireJson("nexus-ares-attribution", {}));
const MODES_MUSCLES = [["classement", "Classement"], ["volume", "Volume"], ["intensite", "Intensité"], ["frequence", "Fréquence"], ["derniere", "Dernière séance"], ["temps", "Temps écoulé"]];
const PERIODES_MUSCLES = [["semaine", "Cette semaine"], ["precedente", "Semaine dernière"], ["4sem", "4 semaines"], ["mois", "Ce mois"]];
let musclesChoix = { isole: false, mode: "classement", periode: "semaine", choisi: null, histo: "niveau", histoSemaines: 12, reglages: false, attribution: false };
const COULEUR_NIVEAU = () => Object.fromEntries(AX().NIVEAUX.map(([k, , c]) => [k, c]));
function bornesMuscles(p, auj) {
  const A = AX(), l = A.lundi(auj);
  if (p === "precedente") return { du: A.plusJours(l, -7), au: A.plusJours(l, -1), nom: "semaine dernière" };
  if (p === "4sem") return { du: A.plusJours(l, -21), au: auj, nom: "4 dernières semaines" };
  if (p === "mois") return { du: auj.slice(0, 8) + "01", au: auj, nom: "ce mois-ci" };
  return { du: l, au: auj, nom: "cette semaine" };
}
// Échelle neutre pour les modes sans objectif (pas de rouge monochrome, pas de niveaux).
const echelleNeutre = (v, max) => v ? `color-mix(in srgb, #38C8EF ${Math.round(20 + 80 * v / (max || 1))}%, #20242b)` : null;
function couleursCarte(j, attr, cfg, auj) {
  const A = AX(), ch = musclesChoix, b = bornesMuscles(ch.periode, auj);
  const out = {}, titres = {}, cl = A.classement(j, attr, cfg, b.du, b.au), parM = Object.fromEntries(cl.lignes.map((x) => [x.muscle, x]));
  const st = A.stats(j, attr, cfg, b.du, b.au).muscles;
  if (ch.mode === "classement") {
    const c = COULEUR_NIVEAU();
    for (const x of cl.lignes) { out[x.muscle] = x.niveau ? c[x.niveau] : null; titres[x.muscle] = x.nom + " : " + (x.niveau ? AX().NIVEAUX.find(([k]) => k === x.niveau)[1] + " · " + nbFr(x.series) + " / " + nbFr(x.objectif) + " séries" : "sans objectif"); }
  } else if (ch.mode === "volume" || ch.mode === "frequence") {
    const v = (m) => st[m] ? (ch.mode === "volume" ? st[m].series : st[m].seances) : 0, max = Math.max(1, ...A.CLASSABLES.map(v));
    for (const m of A.CLASSABLES) { out[m] = echelleNeutre(v(m), max); titres[m] = A.NOMS[m] + " : " + nbFr(v(m)) + (ch.mode === "volume" ? " séries pondérées" : " séance(s)"); }
  } else if (ch.mode === "intensite") {
    for (const m of A.CLASSABLES) { const x = st[m], r = x && (x.rpe ? x.rpe.moyenne / 10 : x.pct1rm ? x.pct1rm.moyenne / 100 : null);
      out[m] = r != null ? echelleNeutre(r, 1) : null; titres[m] = A.NOMS[m] + " : " + (x && x.rpe ? "RPE moyen " + nbFr(x.rpe.moyenne) : x && x.pct1rm ? x.pct1rm.moyenne + " % du 1RM estimé" : "intensité non disponible"); }
  } else if (ch.mode === "derniere") {
    const ds = A.derniereSeance(j, attr), set = new Set(ds ? ds.muscles : []);
    for (const m of A.CLASSABLES) { out[m] = set.has(m) ? "#38C8EF" : null; titres[m] = A.NOMS[m] + (set.has(m) ? " : sollicité" : " : pas sollicité") + " à la dernière séance"; }
  } else {
    const tout = A.stats(j, attr, cfg, "0000-01-01", auj).muscles;
    for (const m of A.CLASSABLES) { const d0 = tout[m] && tout[m].derniere, n = d0 ? -joursEntre(d0) : null;
      out[m] = n == null ? null : `color-mix(in srgb, #A7B3C4 ${Math.max(15, 100 - n * 10)}%, #20242b)`; titres[m] = A.NOMS[m] + " : " + (n == null ? "jamais dans l'historique lu" : quandJour(d0)); }
  }
  return { out, titres, cl, parM, b, st };
}
/* Carte musculaire 2D : contours réels tirés du modèle anatomique 3D (ares-carte.js, BodyParts3D, CC BY-SA),
   ombrage précalculé (ares-ombre-*.webp). Chaque partie visible de muscle est cliquable ; un seul arrêt clavier par groupe et par vue. */
let idCarte = 0;
// ares-carte.js (116 Ko) n'est chargé qu'à l'affichage de la première carte musculaire.
let aresCartePromesse = null;
function chargerAresCarte() {
  if (!aresCartePromesse) aresCartePromesse = new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "ares-carte.js?v=1"; sc.onload = ok; sc.onerror = () => { aresCartePromesse = null; ko(new Error("ares-carte.js")); }; document.head.append(sc); });
  return aresCartePromesse;
}
function carteMusculaire(couleurs, titres, choisi, choisir) {
  if (!window.AresCarte) {
    chargerAresCarte().then(() => rendre(), () => { document.querySelectorAll(".ax-carte-chargement").forEach((z) => { z.textContent = "Carte musculaire non disponible (fichier non chargé)."; }); });
    return el("div", { class: "nt-vide ax-carte-chargement" }, "Chargement de la carte musculaire…");
  }
  const C = window.AresCarte, realiste = lirePref("nexus-ares-style", "tech") === "realiste", n = ++idCarte;
  const teinte = realiste ? { corps: "#2c1a18", neutres: "#7a3a31", os: "#d6c9b2", muscle: "#9a4237", trait: "#2a110e" } : { corps: "#101317", neutres: "#424852", os: "#2a2e35", muscle: "#68717e", trait: "#07080a" };
  const vue = (cote, titre) => {
    const V = C.vues[cote], id = "ax" + n + cote + "-corps", vus = new Set();
    const fond = s("g", { "aria-hidden": "true" },
      s("path", { d: V.silhouette, fill: teinte.corps }),
      s("path", { d: V.neutres, fill: teinte.neutres, stroke: teinte.trait, "stroke-width": 0.35 }),
      s("path", { d: V.os, fill: teinte.os, stroke: teinte.trait, "stroke-width": 0.35 }));
    const muscles = V.muscles.map(([g, k, gauche, d]) => {
      const c = couleurs[g], premier = !vus.has(g); vus.add(g);
      return s("g", { class: "ax-zone mi" + (c ? " colore" : "") + (choisi === g ? " choisi" : ""), "data-muscle": g, "data-cote": gauche ? "gauche" : "droit", role: premier ? "button" : null, tabindex: premier ? "0" : null,
        "aria-label": premier ? (titres[g] || g) : null, onclick: () => choisir(g), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(g); } } },
        s("title", null, (titres[g] || g) + " · " + C.noms[k]),
        s("path", { d, class: "ax-m-fond", fill: c || teinte.muscle, stroke: teinte.trait, "stroke-width": 0.45 }),
        s("path", { d, class: "ax-m-trait", fill: "none", "pointer-events": "none" }));
    });
    // Ombrage du modèle 3D (gris neutre) posé sur les couleurs : relief réel des muscles et des os.
    const ombre = s("image", { href: "ares-ombre-" + cote + ".webp?v=1", x: 0, y: 0, width: C.largeur, height: C.hauteur, class: "ax-ombre", preserveAspectRatio: "none", "pointer-events": "none", "aria-hidden": "true" });
    const traits = s("g", { "aria-hidden": "true", "pointer-events": "none" }, V.muscles.filter(([g]) => g === choisi).map(([, , , d]) => s("path", { d, class: "ax-choix" })));
    return el("figure", { class: "ax-vue" }, s("svg", { viewBox: "0 0 " + C.largeur + " " + C.hauteur, role: "group", "aria-label": "Carte musculaire, vue de " + titre }, fond, muscles, ombre, traits), el("figcaption", null, titre));
  };
  return el("div", { class: "ax-silhouette ax-anat" + (realiste ? " realiste" : "") }, vue("face", "face"), vue("dos", "dos"));
}
/* Mode 3D chargé à la demande (three.js ~140 ko compressé + modèle anatomique ~1 Mo), seulement si on le choisit. */
let troisDPromesse = null;
function chargerTroisD() {
  return troisDPromesse ||= new Promise((ok, ko) => {
    const charger = (src) => new Promise((o, k) => { const e = el("script", { src }); e.onload = o; e.onerror = () => k(new Error(src)); document.head.append(e); });
    charger("vendor/three-ares.min.js?v=3").then(() => charger("ares-3d.js?v=3")).then(() => AresTroisD.disponible() ? AresTroisD.charger("ares-corps.bin?v=1") : null).then(ok, (e) => { troisDPromesse = null; ko(e); });
  });
}
function zoneCarteMuscles(out, titres, ch, choisir, redessiner) {
  const mode = lirePref("nexus-ares-carte", "2d"), style = lirePref("nexus-ares-style", "tech");
  const barre = el("div", { class: "ax-carte-barre" },
    segment([["2d", "2D"], ["3d", "3D"]], mode, (v) => { garderPref("nexus-ares-carte", v); redessiner(); }, "Mode de la carte"),
    segment([["tech", "Technologique"], ["realiste", "Réaliste"]], style, (v) => { garderPref("nexus-ares-style", v); redessiner(); }, "Style anatomique"));
  if (mode !== "3d") return el("div", null, barre, carteMusculaire(out, titres, ch.choisi, choisir));
  if (!window.AresTroisD) {
    chargerTroisD().then(redessiner, () => { avis("Le modèle 3D n'a pas pu se charger ; carte 2D affichée.", true); garderPref("nexus-ares-carte", "2d"); redessiner(); });
    return el("div", null, barre, el("div", { class: "ax-3d" }, el("div", { class: "ax-3d-attente" }, "Chargement du modèle 3D…")));
  }
  if (!AresTroisD.disponible()) return el("div", null, barre, el("p", { class: "ax-mu-note" }, "Cet appareil ne permet pas le rendu 3D (WebGL) : carte 2D affichée."), carteMusculaire(out, titres, ch.choisi, choisir));
  const zone = el("div", { class: "ax-3d" });
  AresTroisD.monter(zone, { couleurs: out, titres, choisi: ch.choisi, choisir, style, isole: ch.isole });
  return el("div", null, barre, zone,
    el("div", { class: "ax-3d-actions" },
      segment([["face", "Face"], ["dos", "Dos"], ["profil", "Profil"]], null, (v) => AresTroisD.orienter(v), "Orientation du modèle"),
      el("button", { type: "button", class: "nt-lien", onclick: () => AresTroisD.reinitialiser() }, "Revenir à la vue de face"),
      el("button", { type: "button", class: "nt-lien", "aria-pressed": String(!!ch.isole), disabled: !ch.choisi, onclick: () => { ch.isole = !ch.isole; redessiner(); } }, ch.isole ? "Afficher tous les muscles" : "Isoler le muscle choisi"),
      el("span", { class: "ax-src" }, ch.choisi ? "Choisi : " + AX().NOMS[ch.choisi] : "Glisser pour tourner, molette ou pincement pour zoomer, clic sur un muscle pour le choisir.")),
    el("p", { class: "ax-src" }, "Anatomie réelle : modèle BodyParts3D (© The Database Center for Life Science, licence CC BY-SA 2.1 Japon), simplifié pour ARÈS. Les chefs d'un muscle (deltoïdes, quadriceps, ischio-jambiers, triceps, mollets) sont des pièces séparées mais comptées dans leur groupe Hevy. Ce n'est pas un outil médical."));
}
function vueMuscles(a, d) {
  const j = a.journal;
  if (!j || !j.seances) return el("div", null, carteMuscles(a, d), el("p", { class: "hx-note" }, "Le classement par objectif arrive avec la prochaine mise à jour des données (détail des séries Hevy)."));
  const A = AX(), auj = jourParis(new Date()), cfg = cfgAres(), attr = attrAres(j), ch = musclesChoix;
  const redessiner = () => { const z = $("ax-muscles"); if (z) z.replaceChildren(vueMuscles(a, d)); };
  const { out, titres, cl, parM, b, st } = couleursCarte(j, attr, cfg, auj);
  const choisir = (m) => { ch.choisi = ch.choisi === m ? null : m; redessiner(); setTimeout(() => $("ax-detail")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0); };
  const NIV = Object.fromEntries(A.NIVEAUX.map(([k, n, c]) => [k, [n, c]]));
  const badge = (niv) => niv ? el("span", { class: "ax-niv", style: "--c:" + NIV[niv][1] }, NIV[niv][0]) : el("span", { class: "ax-niv sans" }, "sans objectif");
  const legende = ch.mode === "classement" ? el("div", { class: "ax-legende" }, A.NIVEAUX.map(([k, n, c], i) => el("span", null, el("i", { style: "background:" + c }), n,
      el("small", null, i === 0 ? " 0 %" : i === 5 ? " ≥ " + cfg.seuils[3] + " %" : " " + (i === 1 ? "> 0" : cfg.seuils[i - 2]) + "–" + cfg.seuils[i - 1] + " %"))),
      el("span", null, el("i", { class: "vide" }), "sans objectif"))
    : el("p", { class: "ax-mu-note" }, { volume: "Séries de travail pondérées (secondaires × " + nbFr(cfg.poidsSecondaire) + "). Plus clair = plus de séries. Pas de niveau : ce mode n'a pas d'objectif.",
      intensite: "RPE moyen quand Hevy en a, sinon % moyen du meilleur 1RM estimé de l'exercice à la date de la séance. Gris = intensité non disponible.",
      frequence: "Nombre de séances qui ont sollicité le muscle (principal ou secondaire).", derniere: "Muscles sollicités à la dernière séance enregistrée.",
      temps: "Temps écoulé depuis la dernière sollicitation. Ce n'est pas une mesure de la récupération musculaire." }[ch.mode]);
  const lignes = cl.lignes.slice().sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1));
  const tableau = el("div", { class: "ax-classement", role: "table", "aria-label": "Classement par muscle" },
    el("div", { class: "ax-cl-l ax-cl-t", role: "row" }, ["Muscle", "Niveau", "Séries", "Objectif", "%"].map((x) => el("span", { role: "columnheader" }, x))),
    lignes.map((x) => el("button", { type: "button", class: "ax-cl-l" + (ch.choisi === x.muscle ? " choisi" : ""), role: "row", onclick: () => choisir(x.muscle) },
      el("span", { role: "cell" }, x.nom), el("span", { role: "cell" }, badge(x.niveau)),
      el("span", { role: "cell", class: "num" }, nbFr(x.series), x.stats && x.stats.secondaires ? el("small", null, " dont " + nbFr(x.stats.secondaires) + " pond.") : null),
      el("span", { role: "cell", class: "num" }, x.objectif != null ? nbFr(x.objectif) : "—"),
      el("span", { role: "cell", class: "num" }, x.pct != null ? x.pct + " %" : "—", x.depasse ? el("b", { class: "ax-dep", title: "Au-dessus de " + cfg.depassement + " % de l'objectif" }, " ▲") : null))));
  const propose = cfg.objectifs.length === 1 && cfg.objectifs[0].propose;
  return el("div", { class: "ax-mi" },
    carte("ares", "ares", "Carte musculaire",
      el("div", { class: "hx-barre ap-barre" }, segment(MODES_MUSCLES, ch.mode, (v) => { ch.mode = v; redessiner(); }, "Mode d'analyse"),
        ["derniere", "temps"].includes(ch.mode) ? null : segment(PERIODES_MUSCLES, ch.periode, (v) => { ch.periode = v; redessiner(); }, "Période")),
      propose ? el("p", { class: "ax-propose" }, "Objectifs par muscle : proposition de départ (séries de travail par semaine). Modifie-les dans « Objectifs et seuils » : le classement dépend de tes objectifs.") : null,
      el("div", { class: "ax-mu-corps" }, el("div", null, zoneCarteMuscles(out, titres, ch, choisir, redessiner), legende), tableau),
      cl.nonClassees || cl.incertaines ? el("p", { class: "ax-mu-note" }, [cl.nonClassees ? cl.nonClassees + " série(s) d'exercices non classifiés, non évaluées" : null, cl.incertaines ? cl.incertaines + " série(s) à classification incertaine (Hevy : « autre »)" : null].filter(Boolean).join(" · ") + ". Corrige-les dans « Muscles des exercices ».") : null,
      el("p", { class: "ax-mu-note" }, "Période : " + b.nom + " (" + fmtJour.format(new Date(b.du + "T12:00:00")) + " – " + fmtJour.format(new Date(b.au + "T12:00:00")) + "). Un niveau élevé ne dit rien de la récupération ni de la santé ; ▲ = plus de " + cfg.depassement + " % de l'objectif."),
      piedInfo("Calculé sur cet appareil", "Hevy " + sync(d), fraicheur().etat === "ok" ? "ok" : "alerte")),
    ch.choisi ? el("div", { id: "ax-detail", style: "margin-top:18px" }, detailMuscle(a, d, ch.choisi, cfg, attr, auj)) : null,
    el("div", { style: "margin-top:18px" }, carteHistoriqueMuscles(a, d, cfg, attr, auj, redessiner)),
    el("div", { style: "margin-top:18px" }, carteAttribution(j, attr, redessiner)),
    el("div", { style: "margin-top:18px" }, carteReglagesMuscles(cfg, redessiner)));
}
function detailMuscle(a, d, m, cfg, attr, auj) {
  const A = AX(), j = a.journal, b = bornesMuscles(musclesChoix.periode, auj);
  const st = A.stats(j, attr, cfg, b.du, b.au).muscles[m], objectif = A.objectifPeriode(cfg, m, b.du, b.au);
  const niv = A.niveau(st ? st.series : 0, objectif, cfg), NIV = Object.fromEntries(A.NIVEAUX.map(([k, n, c]) => [k, [n, c]]));
  const h = A.historique(j, attr, cfg, 12, auj).map((w) => ({ l: w.lundi, x: w.muscles[m] }));
  const tout = A.stats(j, attr, cfg, "0000-01-01", auj).muscles[m];
  const p4 = A.stats(j, attr, cfg, A.plusJours(A.lundi(auj), -28), A.plusJours(A.lundi(auj), -1)).muscles[m];
  const p8 = A.stats(j, attr, cfg, A.plusJours(A.lundi(auj), -56), A.plusJours(A.lundi(auj), -29)).muscles[m];
  const max = Math.max(1, ...h.map((w) => w.x ? w.x.series : 0));
  const seances = j.seances.filter((x) => st && st.idsSeances.includes(x.id)).sort((x, y) => y.date.localeCompare(x.date));
  const ligne = (n, v) => el("li", null, el("span", null, n), el("b", null, v));
  return carte("ares", "ares", A.NOMS[m],
    el("div", { class: "ax-det" },
      el("ul", { class: "ax-exo-chiffres" },
        ligne("Classement (" + b.nom + ")", niv ? NIV[niv][0] : "sans objectif"),
        ligne("Objectif de la période", objectif != null ? nbFr(objectif) + " séries" : "non défini"),
        ligne("Séries pondérées", st ? nbFr(st.series) + " (" + st.directes + " directes + " + nbFr(st.secondaires) + " en secondaire)" : "0"),
        ligne("Répétitions (directes)", st ? String(st.reps) : "0"),
        ligne("Volume de charge (direct)", st && st.volume ? kg(st.volume) + " kg" : "non disponible"),
        ligne("Fréquence", st ? st.seances + " séance(s) sur la période" : "0"),
        ligne("Intensité", st && st.rpe ? "RPE " + nbFr(st.rpe.moyenne) + " (" + st.rpe.n + " séries)" : st && st.pct1rm ? st.pct1rm.moyenne + " % du 1RM estimé" : "non disponible"),
        ligne("Dernière sollicitation", tout && tout.derniere ? quandJour(tout.derniere) : "jamais dans l'historique lu"),
        ligne("4 dernières semaines / 4 d'avant", (p4 ? nbFr(p4.series) : "0") + " / " + (p8 ? nbFr(p8.series) : "0") + " séries")),
      el("div", null,
        el("h4", { class: "ax-h4" }, "12 dernières semaines (séries pondérées)"),
        el("div", { class: "ax-histo-m", role: "img", "aria-label": "Séries par semaine sur 12 semaines" }, h.map((w) => el("span", { title: "Sem. du " + fmtJour.format(new Date(w.l + "T12:00:00")) + " : " + (w.x ? nbFr(w.x.series) + " séries" : "non lue") },
          el("i", { style: w.x ? `height:${Math.max(2, w.x.series / max * 100)}%;background:${w.x.niveau ? NIV[w.x.niveau][1] : "#7d8794"}` : "height:100%", class: w.x ? "" : "nl" })))),
        el("h4", { class: "ax-h4" }, "Exercices associés"),
        st && st.exercices.length ? el("ul", { class: "ax-liste-s" }, st.exercices.map(([n, v]) => el("li", null, el("span", null, n), el("b", null, nbFr(v) + " séries")))) : el("p", { class: "pj-vide" }, "Aucun sur la période."),
        el("h4", { class: "ax-h4" }, "Séances sources"),
        seances.length ? el("ul", { class: "ax-liste-s" }, seances.map((x) => el("li", null, el("span", null, x.titre), el("b", null, fmtJour.format(new Date(x.date + "T12:00:00")))))) : el("p", { class: "pj-vide" }, "Aucune sur la période."))),
    el("p", { class: "ax-mu-note" }, "Les séries en secondaire sont une estimation (× " + nbFr(cfg.poidsSecondaire) + "), pas des séries mesurées. Le volume de charge ne compte que les séries où ce muscle est principal."),
    el("div", { class: "nt-carte-pied" }, el("button", { type: "button", class: "nt-lien", onclick: () => { musclesChoix.choisi = null; $("ax-muscles").replaceChildren(vueMuscles(a, d)); } }, "Fermer"), el("span")));
}
function carteHistoriqueMuscles(a, d, cfg, attr, auj, redessiner) {
  const A = AX(), ch = musclesChoix, h = A.historique(a.journal, attr, cfg, ch.histoSemaines, auj), NIV = Object.fromEntries(A.NIVEAUX.map(([k, n, c]) => [k, [n, c]]));
  const metr = ch.histo, val = (x) => !x ? null : metr === "volume" ? x.volume : metr === "seances" ? x.seances : x.series;
  const max = Math.max(1, ...h.flatMap((w) => A.CLASSABLES.map((m) => val(w.muscles[m]) || 0)));
  const grille = el("div", { class: "ax-hm", style: `grid-template-columns: 9.5em repeat(${h.length}, minmax(14px, 1fr))`, role: "table", "aria-label": "Historique par muscle et par semaine" },
    el("span", { class: "ax-hm-t" }),
    h.map((w, i) => el("span", { class: "ax-hm-t", role: "columnheader" }, i % 2 === (h.length - 1) % 2 ? fmtJour.format(new Date(w.lundi + "T12:00:00")).replace(/^\S+ /, "") : "")),
    A.CLASSABLES.flatMap((m) => [el("span", { class: "ax-hm-n", role: "rowheader" }, A.NOMS[m]),
      ...h.map((w) => { const x = w.muscles[m], v = val(x);
        const fond = !x ? null : metr === "niveau" ? (x.niveau ? NIV[x.niveau][1] : null) : v ? echelleNeutre(v, max) : null;
        return el("span", { class: "ax-hm-c" + (!x ? " nl" : "") + (w.partielle ? " partielle" : ""), role: "cell", style: fond ? "background:" + fond : "",
          title: A.NOMS[m] + ", sem. du " + fmtJour.format(new Date(w.lundi + "T12:00:00")) + " : " + (!x ? "non lue" : nbFr(x.series) + " séries, " + kg(x.volume) + " kg, " + x.seances + " séance(s)" + (x.niveau ? ", " + NIV[x.niveau][0] : "")) }); })]));
  return carte("ares", "chronos", "Historique par muscle",
    el("div", { class: "hx-barre ap-barre" }, segment([["niveau", "Classement"], ["series", "Séries"], ["volume", "Volume"], ["seances", "Fréquence"]], metr, (v) => { ch.histo = v; redessiner(); }, "Mesure"),
      segment([["12", "12 sem."], ["26", "26 sem."], ["52", "52 sem."]], String(ch.histoSemaines), (v) => { ch.histoSemaines = +v; redessiner(); }, "Durée")),
    el("div", { class: "ax-hm-cadre" }, grille),
    el("p", { class: "ax-mu-note" }, "Chaque semaine est classée avec l'objectif qui s'appliquait à ce moment. Hachuré = semaine non lue (avant l'historique Hevy disponible), ce n'est pas du repos. La semaine en cours est partielle."),
    piedInfo(h.length + " semaines", "Hevy " + sync(d), "ok"));
}
function carteAttribution(j, attr, redessiner) {
  const A = AX(), corr = lireJson("nexus-ares-attribution", {});
  const liste = Object.entries(attr).sort((x, y) => ({ inconnu: 0, incertain: 1, corrige: 2, hevy: 3 }[x[1].source] - { inconnu: 0, incertain: 1, corrige: 2, hevy: 3 }[y[1].source]) || x[1].titre.localeCompare(y[1].titre));
  const SOURCES = { hevy: "Hevy", corrige: "Corrigé", incertain: "Incertain", inconnu: "Non classifié" };
  const garder = (id, v) => { const c = lireJson("nexus-ares-attribution", {}); if (v) c[id] = v; else delete c[id]; garderJson("nexus-ares-attribution", c); redessiner(); avis(v ? "Muscles corrigés pour cet exercice." : "Classification Hevy rétablie."); };
  return el("details", { class: "nt-carte ax-details", style: "--m:var(--nt-ares)", open: musclesChoix.attribution, ontoggle: (e) => { musclesChoix.attribution = e.target.open; } },
    el("summary", null, el("h2", null, "Muscles des exercices"), el("span", { class: "module" }, liste.filter(([, x]) => x.source === "inconnu" || x.source === "incertain").length + " à vérifier")),
    el("p", { class: "ax-mu-note" }, "Classification Hevy par défaut. Une correction s'applique à tout l'historique de cet exercice, sur cet appareil."),
    el("div", { class: "ax-attr", role: "table" },
      liste.map(([id, x]) => { const c = corr[id] || { p: x.p || "", s: x.s || [] };
        const prin = el("select", { "aria-label": "Muscle principal de " + x.titre, onchange: (e) => garder(id, e.target.value ? { p: e.target.value, s: c.s.filter((g) => g !== e.target.value) } : null) },
          el("option", { value: "" }, "—"), A.GROUPES.map(([g, n]) => el("option", { value: g, selected: c.p === g }, n)));
        return el("div", { class: "ax-attr-l " + x.source, role: "row" },
          el("span", { role: "cell", class: "t" }, x.titre, el("small", null, SOURCES[x.source] + (x.type ? " · " + x.type.replace(/_/g, " ") : ""))),
          el("span", { role: "cell" }, prin),
          el("span", { role: "cell", class: "sec" }, (c.p ? A.GROUPES.filter(([g]) => g !== c.p && !["full_body", "cardio", "other"].includes(g)) : []).map(([g, n]) => el("label", null,
            el("input", { type: "checkbox", checked: c.s.includes(g), onchange: (e) => garder(id, { p: c.p, s: e.target.checked ? [...c.s, g] : c.s.filter((y) => y !== g) }) }), n))),
          el("span", { role: "cell" }, corr[id] ? el("button", { type: "button", class: "nt-lien", onclick: () => garder(id, null) }, "Revenir à Hevy") : null));
      })));
}
function carteReglagesMuscles(cfg, redessiner) {
  const A = AX(), auj = jourParis(new Date());
  const courant = Object.fromEntries(A.CLASSABLES.map((m) => [m, A.objectifAu(cfg, m, auj)]));
  const garder = (c) => { garderJson("nexus-ares-config", c); redessiner(); };
  const depuis = el("input", { type: "date", value: auj, "aria-label": "Nouveaux objectifs à partir du" });
  const champs = Object.fromEntries(A.CLASSABLES.map((m) => [m, el("input", { type: "number", min: 0, max: 60, step: 0.5, value: courant[m] ?? "", placeholder: "—", "aria-label": "Objectif " + A.NOMS[m] })]));
  return el("details", { class: "nt-carte ax-details", style: "--m:var(--nt-ares)", open: musclesChoix.reglages, ontoggle: (e) => { musclesChoix.reglages = e.target.open; } },
    el("summary", null, el("h2", null, "Objectifs et seuils"), el("span", { class: "module" }, "Sur cet appareil")),
    el("h4", { class: "ax-h4" }, "Séries de travail visées par semaine"),
    el("div", { class: "ax-obj-grille" }, A.CLASSABLES.map((m) => el("label", null, A.NOMS[m], champs[m]))),
    el("div", { class: "ax-obj-pied" }, el("label", null, "À partir du ", depuis),
      el("button", { type: "button", class: "nt-btn", onclick: () => {
        const muscles = {}; for (const m of A.CLASSABLES) { const v = parseFloat(champs[m].value); if (v > 0) muscles[m] = v; }
        const d0 = depuis.value || auj, base = cfg.objectifs.length === 1 && cfg.objectifs[0].propose ? [] : cfg.objectifs.filter((x) => x.depuis !== d0);
        garder({ ...cfg, objectifs: [...(base.length ? base : [{ depuis: null, muscles }]), ...(base.length ? [{ depuis: d0, muscles }] : [])] });
        avis("Objectifs enregistrés" + (base.length ? " à partir du " + fmtJour.format(new Date(d0 + "T12:00:00")) + " ; les semaines d'avant gardent les anciens." : "."));
      } }, "Enregistrer les objectifs")),
    el("p", { class: "ax-mu-note" }, "Historique : " + cfg.objectifs.map((x) => (x.depuis ? "depuis le " + fmtJour.format(new Date(x.depuis + "T12:00:00")) : "au départ") + (x.propose ? " (proposition)" : "")).join(" · ") + ". Un changement ne modifie jamais les semaines passées. Un muscle sans objectif n'est pas classé."),
    el("h4", { class: "ax-h4" }, "Seuils du classement (% de l'objectif)"),
    el("div", { class: "ax-obj-grille" }, ["Silver", "Gold", "Diamond", "Master"].map((n, i) => el("label", null, n + " à partir de", el("input", { type: "number", min: 1, max: 300, value: cfg.seuils[i], "aria-label": "Seuil " + n,
      onchange: (e) => { const s2 = [...cfg.seuils]; s2[i] = +e.target.value; if (s2.every((v, k) => !k || v > s2[k - 1])) garder({ ...cfg, seuils: s2 }); else avis("Les seuils doivent être croissants.", true); } })))),
    el("div", { class: "ax-obj-grille" },
      el("label", null, "Poids d'une série en secondaire", el("select", { onchange: (e) => garder({ ...cfg, poidsSecondaire: +e.target.value }) }, [0, 0.25, 0.5, 0.75, 1].map((v) => el("option", { value: v, selected: cfg.poidsSecondaire === v }, nbFr(v))))),
      el("label", null, "Signaler au-dessus de (%)", el("input", { type: "number", min: 100, max: 400, step: 10, value: cfg.depassement, onchange: (e) => garder({ ...cfg, depassement: Math.max(100, +e.target.value || 150) }) }))),
    el("p", { class: "ax-mu-note" }, "Bronze : au-dessus de 0 % et sous le seuil Silver. Master : seuil atteint. Méthode : séries de travail (travail, échec, drop set ; échauffements exclus), muscle principal = 1, secondaire = poids choisi. Tonnage seulement pour les exercices à charge soulevée (pas poids du corps, assisté, durée)."),
    el("button", { type: "button", class: "nt-lien", onclick: () => { garder(null); avis("Réglages musculaires remis à la proposition de départ."); } }, "Revenir aux réglages de départ"));
}
/* ---------- ARÈS : Nutrition, Récupération et corps (spec 9.20 à 9.22) ----------
   Pas d'API publique MyFitnessPal ni d'accès API Garmin ouvert ici : on importe les exports officiels (CSV ou JSON),
   colonnes devinées puis confirmées à la main. Stockage sur cet appareil : nexus-ares-nutrition, nexus-ares-recup,
   nexus-ares-corps. Un jour sans donnée n'est jamais compté à zéro. Pas de score de récupération, pas de diagnostic. */
let importsAres = {};
const nbArr = (x, n = 0) => x == null ? "—" : (Math.round(x * 10 ** n) / 10 ** n).toLocaleString("fr-FR", { maximumFractionDigits: n });
const jourCourt = (iso) => fmtJour.format(new Date(iso + "T12:00:00"));
const dureeFr = (min) => min == null ? "—" : Math.floor(min / 60) + " h " + String(Math.round(min % 60)).padStart(2, "0");
function importeurAres(o, redessiner) {
  const A = AX(), etat = importsAres[o.cle];
  const lire = (f) => { const r = new FileReader(); r.onload = () => {
    try { const tab = A.lireTabulaire(r.result); if (!tab.entetes.length || !tab.lignes.length) throw new Error("vide");
      importsAres[o.cle] = { fichier: f.name, tab, map: A.detecter(tab.entetes, o.champs), phases: o.phases ? A.phasesSommeil(tab.entetes) : null, unite: "auto" };
    } catch (e) { importsAres[o.cle] = null; avis("Fichier illisible : il faut un CSV ou un JSON exporté par " + o.source + ".", true); }
    redessiner(); }; r.readAsText(f); };
  const champ = el("input", { type: "file", accept: ".csv,.json,.txt", "aria-label": "Fichier " + o.source, onchange: (e) => e.target.files[0] && lire(e.target.files[0]) });
  const corps = [el("p", { class: "ax-mu-note" }, o.aide), el("label", { class: "nt-btn ax-fichier" }, "Choisir un fichier " + o.source, champ)];
  if (etat) {
    const res = A.agreger(etat.tab, etat.map, o.champs, o.mode, { phases: etat.phases, uniteSommeil: etat.unite });
    corps.push(el("div", { class: "ax-map" },
      el("h4", { class: "ax-h4" }, "Colonnes de « " + etat.fichier + " » (" + etat.tab.lignes.length + " lignes)"),
      el("div", { class: "ax-obj-grille" }, o.champs.map(([c, nom]) => el("label", null, nom,
        el("select", { "aria-label": "Colonne " + nom, onchange: (e) => { if (e.target.value === "") delete etat.map[c]; else etat.map[c] = +e.target.value; redessiner(); } },
          el("option", { value: "" }, c === "sommeil" && etat.phases ? "phases additionnées" : "— absente"), etat.tab.entetes.map((h, i) => el("option", { value: i, selected: etat.map[c] === i }, h)))))),
      o.champs.some(([c]) => c === "sommeil") && etat.map.sommeil != null ? el("label", { class: "ax-choix" }, "Unité du sommeil ",
        el("select", { onchange: (e) => { etat.unite = e.target.value; redessiner(); } }, [["auto", "automatique"], ["s", "secondes"], ["min", "minutes"], ["h", "heures"]].map(([v, n]) => el("option", { value: v, selected: etat.unite === v }, n)))) : null,
      etat.map.sommeil == null && etat.phases ? el("p", { class: "ax-mu-note" }, "Sommeil = profond + léger + paradoxal (calcul ARÈS, éveils exclus).") : null,
      el("p", { class: "ax-mu-note" }, etat.map.date == null ? "Choisis la colonne de date." : res.n ? res.n + " jour(s) du " + jourCourt(res.du) + " au " + jourCourt(res.au) + (o.mode === "somme" ? ", lignes du même jour additionnées (repas)" : "") + (res.ignorees ? ". " + res.ignorees + " ligne(s) sans date lisible ignorée(s)" : "") + ". Les jours déjà présents sur cette période seront remplacés." : "Aucune ligne exploitable avec ces colonnes."),
      el("div", { class: "ax-obj-pied" },
        el("button", { type: "button", class: "nt-btn", disabled: etat.map.date == null || !res.n, onclick: () => {
          const meta = { id: "i" + Date.now().toString(36), source: o.source, fichier: etat.fichier, importe: new Date().toISOString() };
          garderJson(o.cle, A.fusionnerImport(lireJson(o.cle, null), res, meta)); importsAres[o.cle] = null; redessiner(); avis(res.n + " jour(s) importé(s) depuis " + o.source + ".");
        } }, "Importer"),
        el("button", { type: "button", class: "nt-lien", onclick: () => { importsAres[o.cle] = null; redessiner(); } }, "Annuler"))));
  }
  const base = lireJson(o.cle, null);
  if (base && base.imports.length) corps.push(el("h4", { class: "ax-h4" }, "Imports"), el("ul", { class: "ax-liste-s" }, base.imports.slice().reverse().map((x) => el("li", null,
    el("span", null, x.fichier, el("small", { class: "ax-src" }, " " + x.source + " · importé le " + jourCourt(x.importe.slice(0, 10)) + " · " + (x.du ? jourCourt(x.du) + " – " + jourCourt(x.au) : "") + " · " + x.jours + " j")),
    el("button", { type: "button", class: "nt-lien", onclick: () => { garderJson(o.cle, A.retirerImport(lireJson(o.cle, base), x.id)); redessiner(); avis("Import retiré ; ses jours encore présents sont supprimés."); } }, "Retirer")))));
  return el("details", { class: "nt-carte ax-details", style: "--m:var(--nt-ares)", open: !base || !!etat },
    el("summary", null, el("h2", null, "Importer depuis " + o.source), el("span", { class: "module" }, "Sur cet appareil")), ...corps);
}
/* Barres par jour, les jours sans données hachurés (pas de zéro). */
function barresJours(jours, champ, dates, objectifDe, fmt) {
  const v = dates.map((d) => jours[d] && jours[d][champ] != null ? jours[d][champ] : null), obj = dates.map(objectifDe);
  const max = Math.max(1, ...v.filter((x) => x != null), ...obj.filter((x) => x != null));
  return el("div", { class: "ax-barres", style: `grid-template-columns:repeat(${dates.length},1fr)`, role: "img", "aria-label": "Valeurs par jour, jours sans données hachurés" },
    dates.map((d, i) => el("span", { title: jourCourt(d) + " : " + (v[i] == null ? "pas de données" : fmt(v[i])) + (obj[i] != null ? " (objectif " + fmt(obj[i]) + ")" : "") },
      v[i] == null ? el("i", { class: "nl", style: "height:100%" }) : el("i", { style: `height:${Math.max(2, v[i] / max * 100)}%` }),
      obj[i] != null ? el("b", { style: `bottom:${obj[i] / max * 100}%` }) : null,
      el("small", null, jourCourt(d).split(" ")[1]))));
}
const CHAMPS_N = [["cal", "Calories", "kcal", 0], ["prot", "Protéines", "g", 0], ["gluc", "Glucides", "g", 0], ["lip", "Lipides", "g", 0], ["eau", "Eau", "ml", 0]];
let nutritionChoix = { periode: "semaine" };
function vueNutrition(a, d) {
  const A = AX(), auj = jourParis(new Date()), base = lireJson("nexus-ares-nutrition", null);
  const redessiner = () => { const z = $("ax-nutrition"); if (z) z.replaceChildren(vueNutrition(a, d)); };
  const imp = importeurAres({ cle: "nexus-ares-nutrition", source: "MyFitnessPal", champs: A.CHAMPS_NUTRITION, mode: "somme",
    aide: "MyFitnessPal n'a pas d'API publique. Exporte tes données depuis le site MyFitnessPal (Rapports ou Paramètres > Exporter les données ; l'export peut demander Premium), puis choisis le fichier « Nutrition Summary » (CSV). Rien n'est envoyé ailleurs : les chiffres restent sur cet appareil." }, redessiner);
  if (!base || !Object.keys(base.jours).length) return el("div", null,
    carte("ares", "ares", "Nutrition", el("div", { class: "nt-indispo" }, el("span", { style: "font-family:var(--nt-mono);color:var(--nt-texte-3)" }, "○"),
      el("div", null, "Aucune donnée nutritionnelle importée. ARÈS n'affiche ni calories ni macros tant qu'il n'a pas de données : un jour sans donnée n'est pas un jour à zéro."))),
    el("div", { style: "margin-top:18px" }, imp));
  const objs = base.objectifs || [], objDe = (c) => (iso) => { const o = A.objectifDate(objs, iso); return o && o[c] != null ? o[c] : null; };
  const dates = Array.from({ length: 14 }, (_, i) => decalerJour(auj, i - 13));
  const champsPresents = CHAMPS_N.filter(([c]) => Object.values(base.jours).some((j) => j[c] != null));
  const m7 = A.moyennes(base.jours, CHAMPS_N.map(([c]) => c), decalerJour(auj, -6), auj);
  const recents = carte("ares", "ares", "14 derniers jours",
    el("div", { class: "ax-n-kpi" }, champsPresents.map(([c, nom, u]) => { const o = objDe(c)(auj), x = m7[c];
      return el("div", null, el("span", null, nom + " · moy. 7 j"), el("b", { class: "num" }, x ? nbArr(x.moyenne) + " " + u : "non disponible"),
        el("small", null, x ? x.n + " jour(s) renseigné(s) sur 7" + (o != null ? " · objectif " + nbArr(o) + " " + u + " (" + (x.moyenne - o >= 0 ? "+" : "") + nbArr(x.moyenne - o) + ")" : "") : "aucun jour renseigné")); })),
    el("h4", { class: "ax-h4" }, "Calories par jour (trait = objectif)"),
    barresJours(base.jours, "cal", dates, objDe("cal"), (v) => nbArr(v) + " kcal"),
    el("p", { class: "ax-mu-note" }, "Hachuré = pas de données ce jour-là (non saisi ou non importé), ce n'est pas zéro."),
    piedInfo("Source : MyFitnessPal (import)", "dernier import " + jourCourt(base.imports[base.imports.length - 1].importe.slice(0, 10)), "ok"));
  const per = A.parPeriode(base.jours, CHAMPS_N.map(([c]) => c), nutritionChoix.periode, nutritionChoix.periode === "semaine" ? 8 : 6, auj).reverse();
  const ecartMoyen = (p, c) => { const v = Object.entries(base.jours).filter(([j, x]) => j >= p.du && j <= p.au && x[c] != null && objDe(c)(j) != null).map(([j, x]) => x[c] - objDe(c)(j)); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const moyennes = carte("ares", "ploutos", "Moyennes",
    el("div", { class: "hx-barre ap-barre" }, segment([["semaine", "Par semaine"], ["mois", "Par mois"]], nutritionChoix.periode, (v) => { nutritionChoix.periode = v; redessiner(); }, "Période")),
    el("div", { class: "ax-tab-cadre" }, el("table", { class: "ax-tab" },
      el("thead", null, el("tr", null, el("th", null, "Période"), el("th", null, "Jours renseignés"), champsPresents.map(([, nom, u]) => el("th", null, nom + " (" + u + ")")), el("th", null, "Écart kcal / objectif"))),
      el("tbody", null, per.map((p) => { const e = ecartMoyen(p, "cal");
        return el("tr", { class: p.joursRenseignes ? "" : "vide" }, el("td", null, nutritionChoix.periode === "semaine" ? "Sem. du " + jourCourt(p.du) : fmtMois.format(new Date(p.du + "T12:00:00")) + " " + p.du.slice(0, 4), p.partielle ? el("small", null, " en cours") : null),
          el("td", { class: "num" }, p.joursRenseignes + " / " + p.joursPeriode),
          champsPresents.map(([c]) => el("td", { class: "num" }, p[c] ? nbArr(p[c].moyenne) : "—")),
          el("td", { class: "num" }, e == null ? "—" : (e >= 0 ? "+" : "") + nbArr(e))); })))),
    el("p", { class: "ax-mu-note" }, "Moyennes calculées par ARÈS sur les seuls jours renseignés. L'écart compare chaque jour à l'objectif qui s'appliquait ce jour-là."));
  return el("div", null, el("div", { class: "ax-grille" }, recents, moyennes),
    el("div", { style: "margin-top:18px" }, carteObjectifsDates("nexus-ares-nutrition", base, CHAMPS_N, "Objectifs nutritionnels", redessiner)),
    el("div", { style: "margin-top:18px" }, imp));
}
/* Objectifs avec historique « à partir du » (jamais rétroactif). */
function carteObjectifsDates(cleStock, base, champs, titre, redessiner) {
  const A = AX(), auj = jourParis(new Date()), o = A.objectifDate(base.objectifs, auj) || {};
  const ent = Object.fromEntries(champs.map(([c, nom, u]) => [c, el("input", { type: "number", min: 0, step: "any", value: o[c] ?? "", placeholder: "—", "aria-label": "Objectif " + nom })]));
  const depuis = el("input", { type: "date", value: auj, "aria-label": "Objectif à partir du" });
  return el("details", { class: "nt-carte ax-details", style: "--m:var(--nt-ares)" },
    el("summary", null, el("h2", null, titre), el("span", { class: "module" }, (base.objectifs || []).length ? "actuel : " + champs.filter(([c]) => o[c] != null).map(([c, , u]) => nbArr(o[c]) + " " + u).join(" · ") || "aucun" : "aucun objectif")),
    el("div", { class: "ax-obj-grille" }, champs.map(([c, nom, u]) => el("label", null, nom + " (" + u + "/jour)", ent[c]))),
    el("div", { class: "ax-obj-pied" }, el("label", null, "À partir du ", depuis), el("button", { type: "button", class: "nt-btn", onclick: () => {
      const x = { depuis: (base.objectifs || []).length ? depuis.value || auj : null }; for (const [c] of champs) { const v = parseFloat(ent[c].value); if (v > 0) x[c] = v; }
      const b = lireJson(cleStock, base); b.objectifs = [...(b.objectifs || []).filter((y) => y.depuis !== x.depuis), x].sort((p, q) => (p.depuis || "").localeCompare(q.depuis || ""));
      garderJson(cleStock, b); redessiner(); avis("Objectifs enregistrés ; les jours d'avant gardent leurs anciens objectifs.");
    } }, "Enregistrer")),
    el("p", { class: "ax-mu-note" }, (base.objectifs || []).length ? "Historique : " + base.objectifs.map((y) => (y.depuis ? "depuis le " + jourCourt(y.depuis) : "au départ") + " (" + champs.filter(([c]) => y[c] != null).map(([c, , u]) => nbArr(y[c]) + " " + u).join(", ") + ")").join(" · ") : "Aucun objectif : les écarts ne sont pas calculés."));
}
/* Récupération (Garmin) et corps (saisie). */
const CHAMPS_R = [["sommeil", "Sommeil", "", 0], ["fcRepos", "FC au repos", "bpm", 0], ["vfc", "VFC", "ms", 0], ["pas", "Pas", "", 0]];
const TYPES_CORPS = [["poids", "Poids", "kg"], ["masse_grasse", "Masse grasse", "%"], ["masse_musculaire", "Masse musculaire", "kg"], ["taille", "Tour de taille", "cm"], ["hanches", "Tour de hanches", "cm"], ["poitrine", "Tour de poitrine", "cm"], ["bras", "Tour de bras", "cm"], ["cuisse", "Tour de cuisse", "cm"]];
function vueRecup(a, d) {
  const A = AX(), auj = jourParis(new Date()), base = lireJson("nexus-ares-recup", null);
  const redessiner = () => { const z = $("ax-recup"); if (z) z.replaceChildren(vueRecup(a, d)); };
  const imp = importeurAres({ cle: "nexus-ares-recup", source: "Garmin", champs: A.CHAMPS_RECUP, mode: "dernier", phases: true,
    aide: "Pas de connexion directe à Garmin ici. Importe un rapport exporté de Garmin Connect (Sommeil, Pas, Fréquence cardiaque au repos, VFC : bouton Exporter en CSV) ou un fichier JSON de l'export complet de tes données Garmin. Une valeur absente reste absente." }, redessiner);
  const fmt = { sommeil: dureeFr, fcRepos: (v) => nbArr(v) + " bpm", vfc: (v) => nbArr(v) + " ms", pas: (v) => kg(v) };
  const derniere = a.derniere_seance ? -joursEntre(a.derniere_seance) : null;
  let recup;
  if (!base || !Object.keys(base.jours).length) recup = carte("ares", "ares", "Récupération",
    el("div", { class: "nt-indispo" }, el("span", { style: "font-family:var(--nt-mono);color:var(--nt-texte-3)" }, "○"), el("div", null, "Aucune donnée Garmin importée : sommeil, FC au repos, VFC et pas sont non disponibles.")),
    el("ul", { class: "ax-exo-chiffres" }, el("li", null, el("span", null, "Temps depuis le dernier entraînement (Hevy)"), el("b", null, derniere == null ? "non disponible" : derniere === 0 ? "aujourd'hui" : derniere + " j"))));
  else {
    const dates = Array.from({ length: 14 }, (_, i) => decalerJour(auj, i - 13)), presents = CHAMPS_R.filter(([c]) => Object.values(base.jours).some((j) => j[c] != null));
    const m7 = A.moyennes(base.jours, presents.map(([c]) => c), decalerJour(auj, -6), auj), m28 = A.moyennes(base.jours, presents.map(([c]) => c), decalerJour(auj, -27), auj);
    const dernierJour = (c) => Object.keys(base.jours).sort().reverse().find((j) => base.jours[j][c] != null);
    const reg = A.ecartType(Object.entries(base.jours).filter(([j, x]) => j > decalerJour(auj, -28) && x.sommeil != null).map(([, x]) => x.sommeil));
    recup = carte("ares", "ares", "Récupération",
      el("div", { class: "ax-tab-cadre" }, el("table", { class: "ax-tab" },
        el("thead", null, el("tr", null, el("th", null, "Mesure"), el("th", null, "Dernière valeur (Garmin)"), el("th", null, "Moy. 7 j (ARÈS)"), el("th", null, "Moy. 28 j (ARÈS)"))),
        el("tbody", null, presents.map(([c, nom]) => { const j = dernierJour(c);
          return el("tr", null, el("td", null, nom), el("td", { class: "num" }, j ? fmt[c](base.jours[j][c]) : "—", j ? el("small", null, " " + jourCourt(j)) : null),
            el("td", { class: "num" }, m7[c] ? fmt[c](m7[c].moyenne) : "—", m7[c] ? el("small", null, " n=" + m7[c].n) : null),
            el("td", { class: "num" }, m28[c] ? fmt[c](m28[c].moyenne) : "—", m28[c] ? el("small", null, " n=" + m28[c].n) : null)); })))),
      presents.some(([c]) => c === "sommeil") ? [el("h4", { class: "ax-h4" }, "Sommeil, 14 dernières nuits"), barresJours(base.jours, "sommeil", dates, () => null, dureeFr)] : null,
      el("ul", { class: "ax-exo-chiffres", style: "margin-top:12px" },
        el("li", null, el("span", null, "Régularité de la durée de sommeil (écart-type 28 j, calcul ARÈS)"), el("b", null, reg == null ? "non disponible" : "± " + nbArr(reg) + " min")),
        el("li", null, el("span", null, "Temps depuis le dernier entraînement (Hevy)"), el("b", null, derniere == null ? "non disponible" : derniere === 0 ? "aujourd'hui" : derniere + " j"))),
      el("p", { class: "ax-mu-note" }, "Valeurs Garmin telles qu'importées ; moyennes et régularité calculées par ARÈS sur les jours renseignés (n). Pas de score de récupération et rien de médical : ce sont des tendances personnelles."),
      piedInfo("Source : Garmin (import)", "dernier import " + jourCourt(base.imports[base.imports.length - 1].importe.slice(0, 10)), "ok"));
  }
  return el("div", null, el("div", { class: "ax-grille" }, recup, carteCorps(redessiner)), el("div", { style: "margin-top:18px" }, imp));
}
function courbePoids(mm) {
  if (mm.length < 2) return null;
  const w = 520, h = 140, t0 = Date.parse(mm[0].date), t1 = Date.parse(mm[mm.length - 1].date) || t0 + 1, v = mm.flatMap((x) => [x.valeur, x.moyenne]);
  const min = Math.min(...v) - 0.5, max = Math.max(...v) + 0.5, X = (dt) => 8 + (Date.parse(dt) - t0) / (t1 - t0 || 1) * (w - 16), Y = (x) => h - 14 - (x - min) / (max - min) * (h - 28);
  return s("svg", { viewBox: `0 0 ${w} ${h}`, class: "ax-poids", role: "img", "aria-label": "Poids mesuré (points) et moyenne mobile 7 jours (ligne)" },
    s("polyline", { points: mm.map((x) => X(x.date) + "," + Y(x.moyenne)).join(" "), fill: "none", stroke: "var(--nt-titane)", "stroke-width": 2 }),
    ...mm.map((x) => s("circle", { cx: X(x.date), cy: Y(x.valeur), r: 2.6, fill: "var(--nt-ares)" }, s("title", null, jourCourt(x.date) + " : " + nbArr(x.valeur, 1) + " kg (moyenne 7 j " + nbArr(x.moyenne, 1) + ")"))),
    s("text", { x: 8, y: 10, class: "ax-poids-t" }, nbArr(max - 0.5, 1) + " kg"), s("text", { x: 8, y: h - 2, class: "ax-poids-t" }, nbArr(min + 0.5, 1) + " kg"));
}
function carteCorps(redessiner) {
  const A = AX(), auj = jourParis(new Date()), base = lireJson("nexus-ares-corps", { mesures: [] });
  const type = el("select", { "aria-label": "Type de mesure" }, TYPES_CORPS.map(([v, n, u]) => el("option", { value: v }, n + " (" + u + ")")));
  const valeur = el("input", { type: "number", step: "0.1", min: 0, "aria-label": "Valeur", placeholder: "valeur" }), date = el("input", { type: "date", value: auj, "aria-label": "Date de la mesure" });
  const methode = el("select", { "aria-label": "Nature" }, el("option", { value: "mesure" }, "mesure directe"), el("option", { value: "estimation" }, "estimation (ex. balance à impédance)"));
  const source = el("input", { type: "text", maxlength: 40, placeholder: "source (balance, mètre ruban…)", "aria-label": "Source" });
  const poids = A.moyenneMobile(base.mesures.filter((x) => x.type === "poids"), 7);
  const dernieres = TYPES_CORPS.map(([t, n, u]) => [n, u, base.mesures.filter((x) => x.type === t).sort((p, q) => q.date.localeCompare(p.date))[0]]).filter((x) => x[2]);
  return carte("ares", "ares", "Corps",
    dernieres.length ? el("ul", { class: "ax-exo-chiffres" }, dernieres.map(([n, u, x]) => el("li", null, el("span", null, n, el("small", { class: "ax-src" }, " " + jourCourt(x.date) + " · " + (x.methode === "estimation" ? "estimation" : "mesure") + (x.source ? " · " + x.source : ""))), el("b", { class: "num" }, nbArr(x.valeur, 1) + " " + u))))
      : el("div", { class: "nt-vide" }, "Aucune mesure. Le suivi du corps est facultatif."),
    poids.length ? [el("h4", { class: "ax-h4" }, "Poids et moyenne mobile 7 jours (calcul ARÈS)"), courbePoids(poids.slice(-60)) || el("p", { class: "ax-mu-note" }, "Une deuxième pesée affichera la courbe.")] : null,
    el("form", { class: "ax-corps-form", onsubmit: (e) => { e.preventDefault(); const v = parseFloat(valeur.value); if (!(v > 0) || !date.value) return avis("Indique une valeur et une date.", true);
      const b = lireJson("nexus-ares-corps", { mesures: [] }); b.mesures.push({ id: "c" + Date.now().toString(36), date: date.value, type: type.value, valeur: v, methode: methode.value, source: source.value.trim() || null });
      garderJson("nexus-ares-corps", b); redessiner(); avis("Mesure ajoutée."); } },
      type, valeur, date, methode, source, el("button", { type: "submit", class: "nt-btn" }, "Ajouter")),
    base.mesures.length ? el("details", { class: "ax-corps-liste" }, el("summary", null, base.mesures.length + " mesure(s) enregistrée(s)"),
      el("ul", { class: "ax-liste-s" }, base.mesures.slice().sort((p, q) => q.date.localeCompare(p.date)).slice(0, 40).map((x) => { const t = TYPES_CORPS.find(([k]) => k === x.type);
        return el("li", null, el("span", null, jourCourt(x.date) + " · " + t[1], el("small", { class: "ax-src" }, " " + (x.methode === "estimation" ? "estimation" : "mesure") + (x.source ? " · " + x.source : ""))),
          el("span", null, el("b", null, nbArr(x.valeur, 1) + " " + t[2]), " ", el("button", { type: "button", class: "nt-lien", "aria-label": "Supprimer la mesure", onclick: () => { const b = lireJson("nexus-ares-corps", base); b.mesures = b.mesures.filter((y) => y.id !== x.id); garderJson("nexus-ares-corps", b); redessiner(); } }, "✕"))); }))) : null,
    el("p", { class: "ax-mu-note" }, "Saisie manuelle, sur cet appareil. Les estimations (balance à impédance, formules) sont marquées comme telles. Les photos de progression ne sont pas proposées : elles ne seraient pas assez protégées ici."));
}
/* ---------- ARÈS : accueil personnalisable (spec 9.5) et cycles physiques (9.23) ----------
   nexus-ares-accueil : { actif, configs: [{ id, nom, widgets: [...] }] } ; par défaut, peu de cartes.
   nexus-ares-cycles : [{ id, nom, type, du, au, versions: [{ depuis, poids, calories, proteines, seances, performance }], notes }].
   Les objectifs d'un cycle sont versionnés : une modification s'applique à partir du jour choisi, jamais au passé. */
const TYPES_CYCLE = [["masse", "Prise de masse"], ["seche", "Perte de masse grasse"], ["recompo", "Recomposition"], ["maintien", "Maintien"], ["force", "Force"], ["performance", "Performance"], ["perso", "Objectif personnalisé"]];
const accueilAresDefaut = () => ({ actif: "standard", configs: [{ id: "standard", nom: "Standard", widgets: ["semaine", "historique", "records", "seances"] }] });
let accueilAresEdition = false;
function cyclesAres() { return lireJson("nexus-ares-cycles", []); }
function cycleAu(iso) { return cyclesAres().filter((c) => c.du <= iso && (!c.au || c.au >= iso)).sort((x, y) => y.du.localeCompare(x.du))[0] || null; }
const versionCycle = (c, iso) => AX().objectifDate(c.versions, iso) || c.versions[0] || {};
/** Bilan d'un cycle : séances (Hevy) vs fréquence visée au prorata des jours, poids début/fin, calories moyennes vs objectif du jour. */
function bilanCycle(a, c, auj) {
  const A = AX(), fin = c.au && c.au < auj ? c.au : auj, jours = [];
  for (let x = c.du; x <= fin; x = decalerJour(x, 1)) jours.push(x);
  const seancesJour = {};
  if (a.journal) for (const s2 of a.journal.seances) seancesJour[s2.date] = (seancesJour[s2.date] || 0) + 1;
  else if (a.calendrier) for (const j of a.calendrier.jours) seancesJour[j.date] = j.seances;
  const depuisLu = a.journal ? a.journal.depuis : a.calendrier ? a.calendrier.depuis : null;
  const lus = jours.filter((x) => depuisLu && x >= depuisLu);
  const seances = lus.reduce((t, x) => t + (seancesJour[x] || 0), 0);
  const vise = lus.reduce((t, x) => { const v = versionCycle(c, x).seances; return v ? t + v / 7 : t; }, 0);
  const poids = (lireJson("nexus-ares-corps", { mesures: [] }).mesures || []).filter((m) => m.type === "poids" && m.date >= c.du && m.date <= fin).sort((x, y) => x.date.localeCompare(y.date));
  const nut = lireJson("nexus-ares-nutrition", null), cal = [], ecarts = [];
  if (nut) for (const x of jours) { const v = nut.jours[x] && nut.jours[x].cal; if (v == null) continue; cal.push(v); const o = versionCycle(c, x).calories; if (o) ecarts.push(v - o); }
  const moy = (v) => v.length ? v.reduce((t, x) => t + x, 0) / v.length : null;
  return { jours: jours.length, lus: lus.length, seances, vise: Math.round(vise * 10) / 10, poidsDebut: poids[0] || null, poidsFin: poids.length > 1 ? poids[poids.length - 1] : null,
    calories: moy(cal), joursNutrition: cal.length, ecartCalories: moy(ecarts), enCours: !c.au || c.au >= auj };
}
function carteCycles(a, d, redessiner) {
  const auj = jourParis(new Date()), cycles = cyclesAres().sort((x, y) => y.du.localeCompare(x.du)), courant = cycleAu(auj);
  const garder = (c) => { garderJson("nexus-ares-cycles", c); redessiner(); };
  const champ = (type, nom, val, extra = {}) => el("input", { type, value: val ?? "", "aria-label": nom, placeholder: extra.placeholder || "—", step: "any", min: type === "number" ? 0 : null, ...extra });
  const formulaire = (c) => {
    const v = c ? versionCycle(c, auj) : {};
    const nom = champ("text", "Nom du cycle", c ? c.nom : "", { placeholder: "ex. Prise de masse hiver", maxlength: 60 });
    const type = el("select", { "aria-label": "Type de cycle" }, TYPES_CYCLE.map(([k, n]) => el("option", { value: k, selected: c ? c.type === k : k === "masse" }, n)));
    const du = champ("date", "Début du cycle", c ? c.du : auj), au = champ("date", "Fin du cycle", c ? c.au : "");
    const poids = champ("number", "Poids visé (kg)", v.poids), calories = champ("number", "Calories visées par jour", v.calories), proteines = champ("number", "Protéines visées (g par jour)", v.proteines);
    const seances = champ("number", "Séances visées par semaine", v.seances), perf = champ("text", "Objectif de performance", v.performance, { placeholder: "ex. squat 120 kg × 5", maxlength: 80 });
    const depuis = champ("date", "Nouveaux objectifs à partir du", auj);
    return el("form", { class: "ax-cycle-form", onsubmit: (e) => { e.preventDefault();
      if (!du.value) return avis("Indique la date de début.", true);
      if (au.value && au.value < du.value) return avis("La fin doit suivre le début.", true);
      const ver = { poids: parseFloat(poids.value) || null, calories: parseFloat(calories.value) || null, proteines: parseFloat(proteines.value) || null, seances: parseFloat(seances.value) || null, performance: perf.value.trim() || null };
      const liste = cyclesAres();
      if (c) { const x = liste.find((y) => y.id === c.id); x.nom = nom.value.trim() || x.nom; x.type = type.value; x.au = au.value || null;
        const d0 = depuis.value && depuis.value > x.du ? depuis.value : null; x.versions = [...x.versions.filter((y) => (y.depuis || null) !== d0), { depuis: d0, ...ver }].sort((p, q) => (p.depuis || "").localeCompare(q.depuis || "")); }
      else liste.push({ id: "y" + Date.now().toString(36), nom: nom.value.trim() || TYPES_CYCLE.find(([k]) => k === type.value)[1], type: type.value, du: du.value, au: au.value || null, versions: [{ depuis: null, ...ver }] });
      cycleEdition = null; garder(liste); avis(c ? "Cycle mis à jour ; les jours d'avant gardent leurs objectifs." : "Cycle créé.");
    } },
      el("div", { class: "ax-obj-grille" }, el("label", null, "Nom", nom), el("label", null, "Type", type), c ? null : el("label", null, "Début", du), el("label", null, "Fin (facultatif)", au),
        el("label", null, "Poids visé (kg)", poids), el("label", null, "Calories / jour", calories), el("label", null, "Protéines (g / jour)", proteines), el("label", null, "Séances / semaine", seances), el("label", null, "Performance", perf),
        c ? el("label", null, "Objectifs valables à partir du", depuis) : null),
      el("div", { class: "ax-obj-pied" }, el("button", { type: "submit", class: "nt-btn" }, c ? "Enregistrer" : "Créer le cycle"), el("button", { type: "button", class: "nt-lien", onclick: () => { cycleEdition = null; redessiner(); } }, "Annuler")));
  };
  const ligne = (c) => { const b = bilanCycle(a, c, auj), v = versionCycle(c, b.enCours ? auj : c.au);
    return el("li", { class: "ax-cycle" + (b.enCours ? " courant" : "") },
      el("div", { class: "ax-cycle-t" }, el("b", null, c.nom), el("small", null, TYPES_CYCLE.find(([k]) => k === c.type)[1] + " · du " + jourCourt(c.du) + (c.au ? " au " + jourCourt(c.au) : ", sans date de fin") + (b.enCours ? " · en cours" : " · terminé"))),
      el("ul", { class: "ax-exo-chiffres" },
        el("li", null, el("span", null, "Séances (Hevy)"), el("b", { class: "num" }, b.lus ? b.seances + (b.vise ? " / " + nbFr(b.vise) + " visées" : "") : "non disponible")),
        el("li", null, el("span", null, "Poids"), el("b", { class: "num" }, b.poidsDebut ? nbArr(b.poidsDebut.valeur, 1) + " kg" + (b.poidsFin ? " → " + nbArr(b.poidsFin.valeur, 1) + " kg" : "") + (v.poids ? " (visé " + nbArr(v.poids, 1) + ")" : "") : "aucune pesée")),
        el("li", null, el("span", null, "Calories moyennes"), el("b", { class: "num" }, b.calories != null ? nbArr(b.calories) + " kcal (" + b.joursNutrition + " j)" + (b.ecartCalories != null ? ", écart " + (b.ecartCalories >= 0 ? "+" : "") + nbArr(b.ecartCalories) : "") : "non disponible")),
        v.performance ? el("li", null, el("span", null, "Performance visée"), el("b", null, v.performance)) : null),
      c.versions.length > 1 ? el("p", { class: "ax-mu-note" }, "Objectifs modifiés : " + c.versions.filter((x) => x.depuis).map((x) => "le " + jourCourt(x.depuis)).join(", ") + ". Chaque jour est comparé à l'objectif valable ce jour-là.") : null,
      el("div", { class: "ax-obj-pied" }, b.enCours ? el("button", { type: "button", class: "nt-lien", onclick: () => { cycleEdition = c.id; redessiner(); } }, "Modifier") : null,
        b.enCours ? el("button", { type: "button", class: "nt-lien", onclick: () => { const l = cyclesAres(); l.find((y) => y.id === c.id).au = auj; garder(l); avis("Cycle terminé aujourd'hui."); } }, "Terminer aujourd'hui") : null,
        el("button", { type: "button", class: "nt-lien", onclick: () => { garder(cyclesAres().filter((y) => y.id !== c.id)); avis("Cycle supprimé."); } }, "Supprimer")),
      cycleEdition === c.id ? formulaire(c) : null); };
  return carte("ares", "ares", "Cycles physiques",
    cycles.length ? el("ul", { class: "ax-cycles" }, cycles.map(ligne)) : el("div", { class: "nt-vide" }, "Aucun cycle. Un cycle fixe une période et ses objectifs (poids, calories, fréquence, performance)."),
    cycleEdition === "nouveau" ? formulaire(null) : el("button", { type: "button", class: "nt-btn", style: "margin-top:12px;align-self:flex-start;width:fit-content", onclick: () => { cycleEdition = "nouveau"; redessiner(); } }, "Nouveau cycle"),
    el("p", { class: "ax-mu-note" }, "Un cycle terminé n'est plus modifiable : ses bilans restent ceux de l'époque. Les cycles sont gardés sur cet appareil" + (courant ? "." : " ; aucun n'est en cours.")));
}
let cycleEdition = null;
function zoneCycles(a, d) { return carteCycles(a, d, () => { const z = $("ax-cycles"); if (z) z.replaceChildren(zoneCycles(a, d)); }); }
/* Widgets de l'accueil : chacun dit sa source et n'affiche rien d'inventé. */
function widgetsAres(a, d, base) {
  const A = AX(), auj = jourParis(new Date());
  const indispo = (titre, texte) => carte("ares", "ares", titre, el("div", { class: "nt-indispo" }, el("span", { style: "font-family:var(--nt-mono);color:var(--nt-texte-3)" }, "○"), texte));
  const nut = lireJson("nexus-ares-nutrition", null), rec = lireJson("nexus-ares-recup", null), corps = lireJson("nexus-ares-corps", { mesures: [] });
  const moy7 = (b, c) => b ? A.moyennes(b.jours, [c], decalerJour(auj, -6), auj)[c] : null;
  return [
    ["semaine", "Objectif hebdomadaire, volume et temps", () => base.semaine],
    ["historique", "Historique 8 semaines", () => base.tendance],
    ["records", "Records", () => base.records],
    ["seances", "Dernières séances", () => base.seances],
    ["muscles", "Carte musculaire", () => { if (!a.journal) return indispo("Carte musculaire", "Classement non disponible : détail des séries Hevy absent.");
      const cfg = cfgAres(), attr = attrAres(a.journal), cl = A.classement(a.journal, attr, cfg, A.lundi(auj), auj), c = COULEUR_NIVEAU();
      const out = {}, titres = {}; for (const x of cl.lignes) { out[x.muscle] = x.niveau ? c[x.niveau] : null; titres[x.muscle] = x.nom; }
      return carte("ares", "ares", "Carte musculaire", el("div", { class: "ax-mini-carte" }, carteMusculaire(out, titres, null, () => { garderPref("nexus-ares-onglet", "muscles"); rendre(); })),
        piedCarte("Voir les muscles", () => { garderPref("nexus-ares-onglet", "muscles"); rendre(); }, "Classement, cette semaine", "ok")); }],
    ["progression", "Progression", () => { if (!a.journal) return indispo("Progression", "Non disponible sans le détail des séances Hevy.");
      const cfg = cfgAres(), attr = attrAres(a.journal), l = A.lundi(auj), p = (du, au) => Object.values(A.stats(a.journal, attr, cfg, du, au).muscles).reduce((t, x) => t + x.directes, 0);
      const ton = (du, au) => a.journal.seances.filter((x) => x.date >= du && x.date <= au).reduce((t, x) => t + A.tonnage(x, attr), 0);
      const r = [A.plusJours(l, -28), A.plusJours(l, -1)], v = [A.plusJours(l, -56), A.plusJours(l, -29)], lu = a.journal.depuis <= v[0];
      return carte("ares", "ploutos", "Progression", el("ul", { class: "ax-exo-chiffres" },
        el("li", null, el("span", null, "Séries de travail, 4 sem. / 4 d'avant"), el("b", { class: "num" }, p(...r) + " / " + (lu ? p(...v) : "non lu"))),
        el("li", null, el("span", null, "Tonnage, 4 sem. / 4 d'avant"), el("b", { class: "num" }, kg(ton(...r)) + " / " + (lu ? kg(ton(...v)) + " kg" : "non lu")))),
        el("p", { class: "ax-mu-note" }, "Semaines complètes seulement. Plus de volume n'est pas un objectif en soi.")); }],
    ["nutrition", "Nutrition", () => { const x = moy7(nut, "cal"), o = nut && A.objectifDate(nut.objectifs, auj);
      return x ? carte("ares", "ares", "Nutrition", el("div", { class: "ax-n-kpi" }, el("div", null, el("span", null, "Calories · moy. 7 j"), el("b", { class: "num" }, nbArr(x.moyenne) + " kcal"), el("small", null, x.n + " j renseignés" + (o && o.cal ? " · objectif " + nbArr(o.cal) : "")))),
        piedCarte("Nutrition", () => { garderPref("nexus-ares-onglet", "nutrition"); rendre(); }, "MyFitnessPal (import)", "ok")) : indispo("Nutrition", "Aucune donnée MyFitnessPal sur 7 jours."); }],
    ["sommeil", "Sommeil", () => { const x = moy7(rec, "sommeil");
      return x ? carte("ares", "ares", "Sommeil", el("div", { class: "ax-n-kpi" }, el("div", null, el("span", null, "Durée · moy. 7 j (ARÈS)"), el("b", { class: "num" }, dureeFr(x.moyenne)), el("small", null, x.n + " nuit(s) renseignée(s)"))),
        piedCarte("Récupération", () => { garderPref("nexus-ares-onglet", "recup"); rendre(); }, "Garmin (import)", "ok")) : indispo("Sommeil", "Aucune nuit importée de Garmin sur 7 jours."); }],
    ["recuperation", "Récupération", () => { const f = moy7(rec, "fcRepos"), v = moy7(rec, "vfc"), dj = a.derniere_seance ? -joursEntre(a.derniere_seance) : null;
      return carte("ares", "ares", "Récupération", el("ul", { class: "ax-exo-chiffres" },
        el("li", null, el("span", null, "FC au repos · moy. 7 j"), el("b", { class: "num" }, f ? nbArr(f.moyenne) + " bpm" : "non disponible")),
        el("li", null, el("span", null, "VFC · moy. 7 j"), el("b", { class: "num" }, v ? nbArr(v.moyenne) + " ms" : "non disponible")),
        el("li", null, el("span", null, "Depuis la dernière séance"), el("b", null, dj == null ? "non disponible" : dj + " j"))),
        el("p", { class: "ax-mu-note" }, "Pas de score de récupération.")); }],
    ["poids", "Poids", () => { const mm = A.moyenneMobile(corps.mesures.filter((x) => x.type === "poids"), 7), x = mm[mm.length - 1];
      return x ? carte("ares", "ares", "Poids", el("div", { class: "ax-n-kpi" }, el("div", null, el("span", null, "Dernière pesée · " + jourCourt(x.date)), el("b", { class: "num" }, nbArr(x.valeur, 1) + " kg"), el("small", null, "moyenne mobile 7 j : " + nbArr(x.moyenne, 1) + " kg (" + x.n + " pesée(s))"))),
        mm.length > 1 ? courbePoids(mm.slice(-30)) : null) : indispo("Poids", "Aucune pesée enregistrée."); }],
    ["cycle", "Cycle physique", () => { const c = cycleAu(auj); if (!c) return indispo("Cycle physique", "Aucun cycle en cours.");
      const b = bilanCycle(a, c, auj);
      return carte("ares", "ares", "Cycle : " + c.nom, el("ul", { class: "ax-exo-chiffres" },
        el("li", null, el("span", null, "Période"), el("b", null, "jour " + b.jours + (c.au ? " · fin " + jourCourt(c.au) : ""))),
        el("li", null, el("span", null, "Séances"), el("b", { class: "num" }, b.seances + (b.vise ? " / " + nbFr(b.vise) : "")))),
        piedCarte("Cycles", () => { garderPref("nexus-ares-onglet", "entrainement"); rendre(); setTimeout(() => $("ax-cycles")?.scrollIntoView({ block: "start" }), 50); }, "ARÈS", "ok")); }],
  ];
}
function vueAccueilAres(a, d, base) {
  const conf = lireJson("nexus-ares-accueil", null) || accueilAresDefaut(), W = widgetsAres(a, d, base);
  const actif = conf.configs.find((c) => c.id === conf.actif) || conf.configs[0];
  const garder = (c) => { garderJson("nexus-ares-accueil", c); rendre(); };
  const cartes = actif.widgets.map((id) => W.find(([k]) => k === id)).filter(Boolean).map(([, , f]) => f());
  const barre = el("div", { class: "hx-barre ap-barre" },
    conf.configs.length > 1 ? segment(conf.configs.map((c) => [c.id, c.nom]), actif.id, (v) => garder({ ...conf, actif: v }), "Configuration de l'accueil") : null,
    el("button", { type: "button", class: "nt-lien", "aria-expanded": String(accueilAresEdition), onclick: () => { accueilAresEdition = !accueilAresEdition; rendre(); } }, accueilAresEdition ? "Terminer" : "Personnaliser"));
  let edition = null;
  if (accueilAresEdition) {
    const maj = (f) => { const c = JSON.parse(JSON.stringify(conf)); f(c, c.configs.find((x) => x.id === actif.id)); garder(c); };
    const nom = el("input", { type: "text", value: actif.nom, maxlength: 30, "aria-label": "Nom de la configuration", onchange: (e) => maj((c, x) => { x.nom = e.target.value.trim() || x.nom; }) });
    edition = el("div", { class: "nt-carte ax-accueil-ed", style: "--m:var(--nt-ares)" },
      el("div", { class: "ax-obj-pied" }, el("label", null, "Configuration ", nom),
        el("button", { type: "button", class: "nt-btn", onclick: () => maj((c, x) => { const id = "c" + Date.now().toString(36); c.configs.push({ id, nom: x.nom + " (copie)", widgets: [...x.widgets] }); c.actif = id; }) }, "Dupliquer"),
        conf.configs.length > 1 ? el("button", { type: "button", class: "nt-lien", onclick: () => maj((c) => { c.configs = c.configs.filter((y) => y.id !== actif.id); c.actif = c.configs[0].id; }) }, "Supprimer cette configuration") : null),
      el("ul", { class: "ax-wid-liste" }, [...actif.widgets.map((id) => W.find(([k]) => k === id)).filter(Boolean), ...W.filter(([k]) => !actif.widgets.includes(k))].map(([k, n]) => { const i = actif.widgets.indexOf(k);
        return el("li", null, el("label", null, el("input", { type: "checkbox", checked: i >= 0, onchange: (e) => maj((c, x) => { x.widgets = e.target.checked ? [...x.widgets, k] : x.widgets.filter((y) => y !== k); }) }), n),
          i >= 0 ? el("span", null, el("button", { type: "button", class: "nt-lien", disabled: i === 0, "aria-label": "Monter " + n, onclick: () => maj((c, x) => { [x.widgets[i - 1], x.widgets[i]] = [x.widgets[i], x.widgets[i - 1]]; }) }, "↑"),
            el("button", { type: "button", class: "nt-lien", disabled: i === actif.widgets.length - 1, "aria-label": "Descendre " + n, onclick: () => maj((c, x) => { [x.widgets[i + 1], x.widgets[i]] = [x.widgets[i], x.widgets[i + 1]]; }) }, "↓")) : null); })),
      el("p", { class: "ax-mu-note" }, "Sur cet appareil. Par défaut, l'accueil montre peu de cartes : ajoute seulement ce qui te sert."));
  }
  return el("div", null, barre, edition, cartes.length ? el("div", { class: "ax-widgets" }, cartes) : el("div", { class: "nt-vide" }, "Aucune carte dans cette configuration. « Personnaliser » pour en ajouter."));
}
/* ---------- ARÈS : planning (9.25), rapports (9.26), analyses croisées (9.24) ----------
   Séances comptées depuis Hevy seulement (les activités Garmin ne sont pas importées) : pas de double compte.
   Planning sur cet appareil (nexus-ares-plan) : jours de la semaine versionnés, séances ponctuelles, annulations. */
function seancesAres(a) {
  if (a.journal) { const attr = attrAres(a.journal); return a.journal.seances.map((x) => ({ id: x.id, date: x.date, titre: x.titre, minutes: x.minutes, tonnage: AX().tonnage(x, attr) })); }
  if (a.calendrier) return a.calendrier.jours.flatMap((j) => Array.from({ length: j.seances }, (_, i) => ({ date: j.date, minutes: i ? 0 : j.minutes, tonnage: i ? 0 : j.volume })));
  return (a.dernieres || []).map((x) => ({ date: jourParis(new Date(x.date)), titre: x.titre, minutes: x.minutes, tonnage: x.volume }));
}
const debutLuAres = (a) => a.journal ? a.journal.depuis : a.calendrier ? a.calendrier.depuis : null;
function parJourAres(a) { const m = {}; for (const x of seancesAres(a)) m[x.date] = (m[x.date] || 0) + 1; return m; }
const JOURS_SEM = [[1, "lun."], [2, "mar."], [3, "mer."], [4, "jeu."], [5, "ven."], [6, "sam."], [7, "dim."]];
const STATUTS_PLAN = { realise: ["●", "réalisée"], deplace: ["◑", "déplacée"], manque: ["○", "non réalisée"], a_venir: ["◌", "à venir"], en_plus: ["+", "en plus"] };
function cartePlanAres(a, d) {
  const A = AX(), auj = jourParis(new Date()), plan = lireJson("nexus-ares-plan", { versions: [], ponctuels: [], annules: [] });
  const garder = (p) => { garderJson("nexus-ares-plan", p); const z = $("ax-plan"); if (z) z.replaceChildren(cartePlanAres(a, d)); };
  const v = A.objectifDate(plan.versions, auj), actuels = new Set(v ? v.jours : []);
  const choix = JOURS_SEM.map(([k, n]) => el("label", null, el("input", { type: "checkbox", checked: actuels.has(k), value: k }), n));
  const lu = debutLuAres(a), l = A.lundi(auj), du = lu && lu > A.plusJours(l, -49) ? lu : A.plusJours(l, -49);
  const asso = plan.versions.length || plan.ponctuels.length ? A.associer(plan, parJourAres(a), du, A.plusJours(l, 13), auj) : [];
  const semaines = []; for (let k = -7; k <= 1; k++) { const x = A.plusJours(l, 7 * k); semaines.push([x, asso.filter((y) => A.lundi(y.date) === x)]); }
  const ponctuel = el("input", { type: "date", "aria-label": "Séance ponctuelle le", min: auj });
  return carte("ares", "chronos", "Planning des séances",
    el("div", { class: "ax-obj-pied" }, el("span", null, "Jours d'entraînement "), el("span", { class: "ax-plan-jours" }, choix),
      el("button", { type: "button", class: "nt-btn", onclick: () => { const jours = choix.map((c) => c.firstChild).filter((c) => c.checked).map((c) => +c.value);
        const d0 = plan.versions.length ? auj : null; garder({ ...plan, versions: [...plan.versions.filter((x) => x.depuis !== d0), { depuis: d0, jours }].sort((p, q) => (p.depuis || "").localeCompare(q.depuis || "")) });
        avis(plan.versions.length ? "Planning modifié à partir d'aujourd'hui ; les semaines passées gardent l'ancien." : "Planning enregistré."); } }, "Enregistrer")),
    el("div", { class: "ax-obj-pied" }, el("label", null, "Ajouter une séance ponctuelle le ", ponctuel),
      el("button", { type: "button", class: "nt-lien", onclick: () => { if (!ponctuel.value) return; garder({ ...plan, ponctuels: [...plan.ponctuels, { date: ponctuel.value }], annules: plan.annules.filter((x) => x !== ponctuel.value) }); } }, "Ajouter")),
    asso.length ? el("div", { class: "ax-tab-cadre" }, el("table", { class: "ax-tab ax-plan" },
      el("thead", null, el("tr", null, el("th", null, "Semaine"), el("th", null, "Prévues"), el("th", null, "Réalisées"), el("th", null, "Détail"))),
      el("tbody", null, semaines.filter(([, x]) => x.length).reverse().map(([lu2, x]) => { const prev = x.filter((y) => y.statut !== "en_plus");
        return el("tr", { class: lu2 === l ? "courante" : "" }, el("td", null, "Sem. du " + jourCourt(lu2), lu2 === l ? el("small", null, " en cours") : lu2 > l ? el("small", null, " prochaine") : null),
          el("td", { class: "num" }, String(prev.length)), el("td", { class: "num" }, prev.filter((y) => y.statut === "realise" || y.statut === "deplace").length + (x.some((y) => y.statut === "en_plus") ? " + " + x.filter((y) => y.statut === "en_plus").length : "")),
          el("td", { class: "ax-plan-detail" }, x.map((y) => el("span", { class: "st " + y.statut, title: STATUTS_PLAN[y.statut][1] + (y.fait ? ", faite le " + jourCourt(y.fait) : "") },
            STATUTS_PLAN[y.statut][0] + " " + jourCourt(y.date).split(" ").slice(0, 2).join(" "),
            y.statut === "a_venir" ? el("button", { type: "button", class: "nt-lien", "aria-label": "Annuler la séance du " + jourCourt(y.date), onclick: () => garder({ ...plan, annules: [...plan.annules, y.date], ponctuels: plan.ponctuels.filter((z) => z.date !== y.date) }) }, "✕") : null)))); })))) : el("div", { class: "nt-vide" }, "Aucune séance prévue. Coche tes jours d'entraînement."),
    el("p", { class: "ax-mu-note" }, Object.values(STATUTS_PLAN).map(([sg, n]) => sg + " " + n).join(" · ") + ". Réalisé = séance Hevy ce jour-là ; déplacée = faite un autre jour de la même semaine. Les séances prévues apparaissent dans la frise de CHRONOS. Rien n'est écrit dans Google Agenda."));
}
/* Rapports : une période et la précédente de même nature, mêmes calculs des deux côtés. */
let rapportAres = { periode: "mois", decalage: 0, du: "", au: "" }, croiseSemaines = 26;
function indicateursAres(a, du, au, auj) {
  const A = AX(), fin = au < auj ? au : auj, lu = debutLuAres(a), ok = lu && lu <= du, partiel = lu && lu > du && lu <= fin;
  const s = seancesAres(a).filter((x) => x.date >= du && x.date <= fin), jours = Math.round((Date.parse(fin) - Date.parse(du)) / 864e5) + 1;
  const r = {}, nd = !lu || lu > fin;
  r.seances = nd ? null : s.length; r.jours = nd ? null : new Set(s.map((x) => x.date)).size;
  r.minutes = nd ? null : s.reduce((t, x) => t + (x.minutes || 0), 0); r.tonnage = nd ? null : s.reduce((t, x) => t + (x.tonnage || 0), 0);
  r.frequence = nd ? null : Math.round(s.length / (jours / 7) * 10) / 10;
  if (a.journal && !nd) { const attr = attrAres(a.journal), cfg = cfgAres(), rec = A.recordsParSeance(a.journal, attr), cl = A.classement(a.journal, attr, cfg, du, fin);
    r.records = Object.values(rec).filter((x) => x.date >= du && x.date <= fin).reduce((t, x) => t + x.n, 0);
    r.series = Object.values(A.stats(a.journal, attr, cfg, du, fin).muscles).reduce((t, x) => t + x.directes, 0);
    r.niveaux = Object.fromEntries(A.NIVEAUX.map(([k]) => [k, cl.lignes.filter((x) => x.niveau === k).length])); }
  const nut = lireJson("nexus-ares-nutrition", null), rec = lireJson("nexus-ares-recup", null);
  const mn = nut ? A.moyennes(nut.jours, ["cal", "prot"], du, fin) : null, mr = rec ? A.moyennes(rec.jours, ["sommeil", "fcRepos", "vfc"], du, fin) : null;
  r.cal = mn && mn.cal; r.prot = mn && mn.prot; r.sommeil = mr && mr.sommeil; r.fcRepos = mr && mr.fcRepos; r.vfc = mr && mr.vfc;
  const p = (lireJson("nexus-ares-corps", { mesures: [] }).mesures || []).filter((x) => x.type === "poids" && x.date >= du && x.date <= fin).sort((x, y) => x.date.localeCompare(y.date));
  r.poids = p.length ? { debut: p[0], fin: p[p.length - 1], n: p.length } : null;
  r.cycles = cyclesAres().filter((c) => c.du <= fin && (!c.au || c.au >= du)).map((c) => c.nom);
  const plan = lireJson("nexus-ares-plan", null);
  if (plan && (plan.versions.length || plan.ponctuels.length) && !nd) { const x = A.associer(plan, parJourAres(a), du, fin, auj).filter((y) => y.statut !== "en_plus" && y.statut !== "a_venir"); r.plan = { prevues: x.length, faites: x.filter((y) => y.statut !== "manque").length }; }
  return { r, du, au: fin, partiel, lu, ok, jours };
}
function vueRapportsAres(a, d) {
  const auj = jourParis(new Date()), ch = rapportAres;
  const redessiner = () => { const z = $("ax-rapports"); if (z) z.replaceChildren(vueRapportsAres(a, d)); };
  const b = bornesAres(ch, auj);
  let bp; if (ch.periode === "perso") { const n = Math.round((Date.parse(b.au) - Date.parse(b.du)) / 864e5) + 1; bp = { du: decalerJour(b.du, -n), au: decalerJour(b.du, -1) }; } else bp = bornesAres({ ...ch, decalage: ch.decalage - 1 }, auj);
  const I = indicateursAres(a, b.du, b.au, auj), P = indicateursAres(a, bp.du, bp.au, auj);
  const nomP = (x) => jourCourt(x.du) + " – " + jourCourt(x.au);
  const NIV = AX().NIVEAUX;
  const lignes = [
    ["Séances", (x) => x.seances, (v) => String(v), "Hevy"], ["Jours d'entraînement", (x) => x.jours, (v) => String(v), "Hevy"],
    ["Séances par semaine", (x) => x.frequence, (v) => nbFr(v), "calcul ARÈS"], ["Durée totale", (x) => x.minutes, (v) => dureeFr(v), "Hevy"],
    ["Tonnage", (x) => x.tonnage, (v) => kg(v) + " kg", "Hevy, charges soulevées"], ["Séries de travail", (x) => x.series, (v) => String(v), "Hevy"],
    ["Records (1RM estimé)", (x) => x.records, (v) => String(v), "calcul ARÈS, Epley"],
    ["Muscles Master / Diamond / Gold", (x) => x.niveaux ? x.niveaux.master + x.niveaux.diamond + x.niveaux.gold : null, (v) => String(v), "classement ARÈS, objectifs de la période"],
    ["Séances prévues faites", (x) => x.plan ? x.plan.faites : null, (v, x) => v + " / " + x.plan.prevues, "planning ARÈS"],
    ["Calories (moy./jour)", (x) => x.cal && x.cal.moyenne, (v, x) => nbArr(v) + " kcal (" + x.cal.n + " j)", "MyFitnessPal"], ["Protéines (moy./jour)", (x) => x.prot && x.prot.moyenne, (v, x) => nbArr(v) + " g (" + x.prot.n + " j)", "MyFitnessPal"],
    ["Sommeil (moy.)", (x) => x.sommeil && x.sommeil.moyenne, (v, x) => dureeFr(v) + " (" + x.sommeil.n + " n.)", "Garmin"], ["FC au repos (moy.)", (x) => x.fcRepos && x.fcRepos.moyenne, (v, x) => nbArr(v) + " bpm (" + x.fcRepos.n + " j)", "Garmin"],
    ["VFC (moy.)", (x) => x.vfc && x.vfc.moyenne, (v, x) => nbArr(v) + " ms (" + x.vfc.n + " j)", "Garmin"],
    ["Poids (première → dernière pesée)", (x) => x.poids ? x.poids.fin.valeur - x.poids.debut.valeur : null, (v, x) => nbArr(x.poids.debut.valeur, 1) + " → " + nbArr(x.poids.fin.valeur, 1) + " kg", "saisie"],
  ];
  const cell = (f, g, x) => { const v = f(x.r); return v == null ? el("td", { class: "nd" }, "non disponible") : el("td", { class: "num" }, g(v, x.r)); };
  const ecart = (f, i) => { const v1 = f(I.r), v0 = f(P.r); if (v1 == null || v0 == null) return el("td", { class: "nd" }, "—"); const e = Math.round((v1 - v0) * 10) / 10, u = { 9: " kcal", 10: " g", 11: " min", 12: " bpm", 13: " ms", 14: " kg" }[i] || "";
    return el("td", { class: "num" }, e === 0 ? "=" : (e > 0 ? "+" : "") + (i === 4 ? kg(e) + " kg" : i === 3 ? (e < 0 ? "-" : "") + dureeFr(Math.abs(e)) : nbArr(e, 1) + u)); };
  return el("div", null, carte("ares", "ploutos", "Rapport ARÈS",
    el("div", { class: "hx-barre ap-barre" }, segment([["semaine", "Semaine"], ["mois", "Mois"], ["trimestre", "Trimestre"], ["annee", "Année"], ["perso", "Dates choisies"]], ch.periode, (v) => { ch.periode = v; ch.decalage = 0; redessiner(); }, "Période du rapport"),
      ch.periode === "perso" ? el("span", { class: "ax-obj-pied", style: "margin:0" }, el("input", { type: "date", value: b.du, "aria-label": "Du", onchange: (e) => { ch.du = e.target.value; redessiner(); } }), el("input", { type: "date", value: b.au, "aria-label": "Au", onchange: (e) => { ch.au = e.target.value; redessiner(); } }))
        : el("span", { class: "ax-nav" }, el("button", { type: "button", class: "nt-lien", "aria-label": "Période précédente", onclick: () => { ch.decalage--; redessiner(); } }, "‹"), el("button", { type: "button", class: "nt-lien", "aria-label": "Période suivante", disabled: ch.decalage >= 0, onclick: () => { ch.decalage++; redessiner(); } }, "›"))),
    el("div", { class: "ax-tab-cadre" }, el("table", { class: "ax-tab ax-rapport" },
      el("thead", null, el("tr", null, el("th", null, "Indicateur"), el("th", null, nomP(I)), el("th", null, "Précédente (" + nomP(P) + ")"), el("th", null, "Écart"), el("th", null, "Source"))),
      el("tbody", null, lignes.map(([n, f, g, src], i) => el("tr", null, el("td", null, n), cell(f, g, I), cell(f, g, P), ecart(f, i), el("td", { class: "src" }, src)))))),
    I.r.niveaux ? el("p", { class: "ax-mu-note" }, "Classement de la période : " + NIV.filter(([k]) => I.r.niveaux[k]).map(([k, nom]) => I.r.niveaux[k] + " " + nom).join(", ") + ". Chaque période utilise les objectifs musculaires qui s'appliquaient à ses dates.") : null,
    el("p", { class: "ax-mu-note" }, [I.r.cycles.length ? "Cycle(s) sur la période : " + I.r.cycles.join(", ") + "." : "Aucun cycle sur la période.",
      I.partiel || P.partiel ? "Historique Hevy lu à partir du " + jourCourt(I.lu || P.lu) + " : la période " + (I.partiel ? "choisie" : "précédente") + " n'est que partiellement couverte." : null,
      b.au > auj ? "Période en cours : comparée à une période complète, les totaux sont naturellement plus bas." : null,
      "Moyennes sur les seuls jours renseignés. Séances comptées depuis Hevy uniquement (pas de double compte avec Garmin)."].filter(Boolean).join(" ")),
    piedInfo("Calculé sur cet appareil", "Hevy " + sync(d), fraicheur().etat === "ok" ? "ok" : "alerte")),
    el("div", { style: "margin-top:18px" }, carteCroisee(a, d, redessiner)));
}
function nuage(paires, nx, ny) {
  const w = 220, h = 120, xs = paires.map((p) => p[0]), ys = paires.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const X = (v) => 10 + (v - x0) / ((x1 - x0) || 1) * (w - 20), Y = (v) => h - 10 - (v - y0) / ((y1 - y0) || 1) * (h - 20);
  return s("svg", { viewBox: `0 0 ${w} ${h}`, class: "ax-nuage", role: "img", "aria-label": paires.length + " points : " + nx + " en abscisse, " + ny + " en ordonnée" },
    s("line", { x1: 10, y1: h - 10, x2: w - 10, y2: h - 10, class: "ax-grille-l" }), s("line", { x1: 10, y1: 10, x2: 10, y2: h - 10, class: "ax-grille-l" }),
    ...paires.map(([x, y]) => s("circle", { cx: X(x), cy: Y(y), r: 3, fill: "var(--nt-titane)", "fill-opacity": .8 })));
}
function carteCroisee(a, d, redessiner) {
  const A = AX(), auj = jourParis(new Date()), N = croiseSemaines, l = A.lundi(auj);
  const lundis = Array.from({ length: N }, (_, i) => A.plusJours(l, -7 * (N - i)));  // semaines complètes seulement
  const lu = debutLuAres(a), seances = seancesAres(a), nut = lireJson("nexus-ares-nutrition", null), rec = lireJson("nexus-ares-recup", null);
  const poids = (lireJson("nexus-ares-corps", { mesures: [] }).mesures || []).filter((x) => x.type === "poids");
  const recs = a.journal ? A.recordsParSeance(a.journal, attrAres(a.journal)) : null;
  const sem = lundis.map((x) => { const f = A.plusJours(x, 6), lus = lu && lu <= x, ss = seances.filter((y) => y.date >= x && y.date <= f);
    const pm = (u, v) => { const p = poids.filter((y) => y.date >= u && y.date <= v); return p.length ? p.reduce((t, y) => t + y.valeur, 0) / p.length : null; };
    return { l: x, seances: lus ? ss.length : null, tonnage: lus ? ss.reduce((t, y) => t + (y.tonnage || 0), 0) : null,
      records: lus && recs ? Object.values(recs).filter((y) => y.date >= x && y.date <= f).reduce((t, y) => t + y.n, 0) : null,
      cal: nut ? (A.moyennes(nut.jours, ["cal"], x, f).cal || {}).moyenne ?? null : null,
      dPoids: pm(A.plusJours(x, 7), A.plusJours(x, 13)) != null && pm(x, f) != null ? pm(A.plusJours(x, 7), A.plusJours(x, 13)) - pm(x, f) : null,
      fcSuiv: rec ? (A.moyennes(rec.jours, ["fcRepos"], A.plusJours(x, 7), A.plusJours(x, 13)).fcRepos || {}).moyenne ?? null : null }; });
  const parSeance = rec ? seances.filter((y) => y.date >= lundis[0] && rec.jours[y.date] && rec.jours[y.date].sommeil != null && y.tonnage).map((y) => [rec.jours[y.date].sommeil / 60, y.tonnage]) : [];
  const ANALYSES = [
    ["Nutrition et poids", "calories moyennes d'une semaine", "variation du poids moyen la semaine suivante (kg)", sem.map((x) => [x.cal, x.dPoids]), "MyFitnessPal, pesées"],
    ["Volume et progression", "tonnage de la semaine (kg)", "records de 1RM estimé la même semaine", sem.map((x) => [x.tonnage, x.records]), "Hevy"],
    ["Sommeil et performances", "sommeil de la nuit (h, date Garmin du jour de séance)", "tonnage de la séance (kg)", parSeance, "Garmin, Hevy"],
    ["Régularité et progression", "séances de la semaine", "records de la semaine", sem.map((x) => [x.seances, x.records]), "Hevy"],
    ["Charge et récupération", "tonnage de la semaine (kg)", "FC au repos moyenne la semaine suivante (bpm)", sem.map((x) => [x.tonnage, x.fcSuiv]), "Hevy, Garmin"],
  ];
  return carte("ares", "ares", "Analyses croisées",
    el("div", { class: "hx-barre ap-barre" }, segment([["12", "12 sem."], ["26", "26 sem."], ["52", "52 sem."]], String(N), (v) => { croiseSemaines = +v; redessiner(); }, "Durée analysée")),
    el("div", { class: "ax-croise" }, ANALYSES.map(([t, nx, ny, brut, src]) => { const p = brut.filter(([x, y]) => x != null && y != null), c = A.pearson(p);
      return el("div", { class: "ax-croise-c" }, el("h3", null, t),
        p.length >= 3 ? nuage(p, nx, ny) : el("div", { class: "ax-croise-vide" }, "Données insuffisantes"),
        el("p", { class: "ax-croise-l" }, el("b", null, c.r == null ? "r non calculable" : "r = " + nbFr(c.r)), " · n = " + c.n + (t === "Sommeil et performances" ? " séances" : " semaines")),
        el("p", { class: "ax-mu-note", style: "margin:0" }, A.lectureCorrelation(c) + "."),
        el("p", { class: "ax-src" }, "x : " + nx + " ; y : " + ny + ". " + src + ".")); })),
    el("p", { class: "ax-mu-note" }, "Semaines complètes du " + jourCourt(lundis[0]) + " au " + jourCourt(A.plusJours(l, -1)) + ", seulement celles où les deux données existent. Une corrélation n'est jamais une causalité : d'autres facteurs (stress, maladie, programme, saisie incomplète) peuvent expliquer un lien ou le masquer. Rien sous 8 paires n'est interprété."));
}
function vueAres(d) {
  const a = d.ares;
  if (!a || a.erreur) return el("div", { class: "ax" }, carte("ares", "ares", "Entraînement",
    el("div", { class: "nt-indispo" }, el("span", { style: "font-family:var(--nt-mono);color:" + (a ? "var(--nt-erreur)" : "var(--nt-texte-3)") }, a ? "✕" : "○"),
      el("div", null, a ? "Hevy n'a pas répondu au dernier passage. Vérifie que ta clé Hevy est toujours valable." : "Hevy n'est pas connecté. Ajoute ta clé Hevy (secret HEVY_API_KEY) pour voir tes séances, ton volume et tes records.",
        el("br"), el("span", { style: "font-size:12px;color:var(--nt-texte-3)" }, "Rien n'est affiché à zéro : sans données, ARÈS ne montre pas de chiffres."))),
    el("div", { class: "nt-carte-pied" }, el("span"), el("span", { class: "nt-etat " + (a ? "panne" : "inconnu") }, el("span", { class: "signe" }, a ? "✕" : "○"), "Hevy"))));
  const sem = a.semaine;
  const ilYaJours = a.derniere_seance ? -joursEntre(a.derniere_seance) : null;
  const auBut = a.semaines.filter((x) => x.seances >= a.objectif).length;
  const pied = el("div", { class: "nt-carte-pied" }, el("span"), el("span", { class: "nt-etat " + (fraicheur().etat === "ok" ? "ok" : "alerte") }, el("span", { class: "signe" }, fraicheur().etat === "ok" ? "●" : "◐"), "Hevy " + sync(d)));
  const semaine = carte("ares", "ares", "Cette semaine",
    el("div", { class: "nx-anneau" }, anneau(sem.seances, a.objectif, "var(--nt-ares)"),
      el("div", { class: "ch" },
        el("div", null, el("b", null, (sem.volume / 1000).toFixed(1).replace(".", ",") + " t"), el("span", null, "volume soulevé")),
        el("div", null, el("b", null, Math.floor(sem.minutes / 60) + " h " + String(sem.minutes % 60).padStart(2, "0")), el("span", null, "durée totale")),
        el("div", null, el("b", null, auBut + " / " + a.semaines.length), el("span", null, "semaines à l'objectif (" + a.objectif + " séances)")))),
    el("div", { class: "nx-ligne" }, el("span", null, "Dernière séance"), el("span", null, ilYaJours == null ? "aucune" : ilYaJours === 0 ? "aujourd'hui" : ilYaJours === 1 ? "hier" : "il y a " + ilYaJours + " jours")),
    pied);
  const tendance = carte("ares", "ploutos", "8 dernières semaines", histogramme(a.semaines, a.objectif),
    el("div", { class: "legende-bilan" }, el("span", null, el("i", { style: "background:var(--nt-titane)" }), "Volume (cette semaine en rouge)"), el("span", null, el("i", { style: "height:5px;background:var(--nt-ares)" }), "Séances (sous chaque barre)")));
  const records = carte("ares", "taches", "Records estimés",
    el("div", { style: "font-size:12px;color:var(--nt-texte-3);margin-top:-4px" }, "1RM estimé avec la formule d'Epley, d'après tes séries Hevy"),
    a.records.length ? el("ul", { class: "liste" }, a.records.map((r) => el("li", null, el("div", { class: "rangee ax-record" },
      el("span", { class: "principal" }, r.exercice, el("span", { class: "secondaire" }, "dernière : " + r.derniere.charge + " kg × " + r.derniere.reps)),
      courbe(r.points),
      el("span", { class: "ax-valeur" }, el("b", null, String(r.record).replace(".", ",") + " kg"),
        el("span", { class: r.progression > 0 ? "positif" : r.progression < 0 ? "negatif" : "" }, (r.progression > 0 ? "+" : "") + String(r.progression).replace(".", ",") + " kg"))))))
      : el("div", { class: "nt-vide" }, "Pas encore assez de séances."));
  const seances = carte("ares", "chronos", "Dernières séances",
    a.dernieres.length ? el("ul", { class: "liste" }, a.dernieres.map((x) => el("li", null, el("div", { class: "rangee" }, el("span", { class: "losange plein" }),
      el("span", { class: "principal" }, x.titre, el("span", { class: "secondaire" }, x.exercices.join(" · "))),
      el("span", { class: "temps" }, quand(x.date), el("br"), x.minutes + " min · " + kg(x.volume) + " kg")))))
      : el("div", { class: "nt-vide" }, "Aucune séance."));
  const onglet = ONGLETS_ARES.some(([v]) => v === lirePref("nexus-ares-onglet", "")) ? lirePref("nexus-ares-onglet", "") : "ensemble";
  const changer = (v) => { garderPref("nexus-ares-onglet", v); rendre(); };
  let corps;
  if (onglet === "muscles") corps = [
    a.muscles && a.muscles.seances_28j ? splitEtFrequence(a.muscles) : null,
    el("div", { id: "ax-muscles" }, vueMuscles(a, d))];
  else if (onglet === "entrainement") corps = [
    a.exercices ? el("div", { id: "ax-exercices" }, carteExercices(a, d)) : null,
    a.calendrier ? el("div", { style: "margin-top:18px", id: "ax-regularite" }, carteRegularite(a, d)) : null,
    a.calendrier ? el("div", { style: "margin-top:18px", id: "ax-periodes" }, carteAnalyseAres(a, d)) : null,
    el("div", { style: "margin-top:18px", id: "ax-plan" }, cartePlanAres(a, d)),
    el("div", { style: "margin-top:18px", id: "ax-cycles" }, zoneCycles(a, d)),
    !a.exercices && !a.calendrier ? el("div", { class: "nt-vide" }, "Le détail par exercice arrive au prochain passage du tableau de bord.") : null];
  else if (onglet === "nutrition") corps = [el("div", { id: "ax-nutrition" }, vueNutrition(a, d))];
  else if (onglet === "recup") corps = [el("div", { id: "ax-recup" }, vueRecup(a, d))];
  else if (onglet === "rapports") corps = [el("div", { id: "ax-rapports" }, vueRapportsAres(a, d))];
  else corps = [vueAccueilAres(a, d, { semaine, tendance, records, seances })];
  return el("div", { class: "ax" },
    el("div", { class: "ax-onglets" }, segment(ONGLETS_ARES, onglet, changer, "Sections d'ARÈS")),
    ...corps);
}
const ONGLETS_ARES = [["ensemble", "Vue d'ensemble"], ["muscles", "Muscles"], ["entrainement", "Entraînement"], ["nutrition", "Nutrition"], ["recup", "Récupération et corps"], ["rapports", "Rapports"]];
/* Analyse périodique ARÈS (spec 9.14) : dernière séance, semaine, mois, trimestre, année, dates choisies.
   L'objectif d'une période est calculé semaine par semaine avec l'objectif applicable à chaque semaine, au prorata
   des jours exacts couverts (jamais « objectif × 4 » pour un mois). L'historique des objectifs est noté sur cet appareil
   à chaque changement ; avant la première valeur notée, l'objectif actuel est appliqué et c'est dit. */
let analyseAres = { periode: "mois", decalage: 0, du: "", au: "" };
function objectifsAres(a) {
  const h = lireJson("nexus-ares-objectifs", []);
  if (a.objectif != null && (!h.length || h[h.length - 1].objectif !== a.objectif)) { h.push({ depuis: h.length ? jourParis(new Date()) : null, objectif: a.objectif }); garderJson("nexus-ares-objectifs", h); }
  return h;
}
function objectifAu(h, iso) { let o = null; for (const x of h) if (!x.depuis || x.depuis <= iso) o = x.objectif; return o; }
function bornesAres(choix, auj) {
  const [a, m] = auj.split("-").map(Number), fin = (an, mo) => new Date(Date.UTC(an, mo, 0)).toISOString().slice(0, 10), k = choix.decalage;
  if (choix.periode === "semaine") { const l = decalerJour(auj, -(jourSemaine(auj) - 1) + 7 * k); return { du: l, au: decalerJour(l, 6) }; }
  if (choix.periode === "mois") { const x = new Date(Date.UTC(a, m - 1 + k, 1)); return { du: x.toISOString().slice(0, 10), au: fin(x.getUTCFullYear(), x.getUTCMonth() + 1) }; }
  if (choix.periode === "trimestre") { const x = new Date(Date.UTC(a, Math.floor((m - 1) / 3) * 3 + 3 * k, 1)); return { du: x.toISOString().slice(0, 10), au: fin(x.getUTCFullYear(), x.getUTCMonth() + 3) }; }
  if (choix.periode === "annee") return { du: `${a + k}-01-01`, au: `${a + k}-12-31` };
  const du = choix.du || decalerJour(auj, -29), au = choix.au && choix.au >= du ? choix.au : auj;
  return { du, au };
}
function statsAres(a, h, du, au, auj) {
  const fin = au < auj ? au : auj, jours = a.calendrier.jours.filter((j) => j.date >= du && j.date <= fin);
  const depuis = a.calendrier.depuis, debutLu = depuis && depuis > du ? depuis : du;
  // Objectif : pour chaque semaine (lundi-dimanche) touchée, objectif applicable × jours couverts / 7.
  let objectif = 0, semainesPleines = 0, aLObjectif = 0, sansObjectif = false;
  for (let l = decalerJour(debutLu, -(jourSemaine(debutLu) - 1)); l <= fin; l = decalerJour(l, 7)) {
    const d1 = l < debutLu ? debutLu : l, d2 = decalerJour(l, 6) > fin ? fin : decalerJour(l, 6);
    const n = Math.round((Date.parse(d2) - Date.parse(d1)) / 864e5) + 1, o = objectifAu(h, l);
    if (o == null) { sansObjectif = true; continue; }
    objectif += o * n / 7;
    if (n === 7) { semainesPleines++; if (a.calendrier.jours.filter((j) => j.date >= l && j.date <= decalerJour(l, 6)).reduce((t2, j) => t2 + j.seances, 0) >= o) aLObjectif++; }
  }
  return { seances: jours.reduce((t2, j) => t2 + j.seances, 0), joursActifs: jours.length, minutes: jours.reduce((t2, j) => t2 + (j.minutes || 0), 0),
    volume: jours.reduce((t2, j) => t2 + (j.volume || 0), 0), objectif: Math.round(objectif * 10) / 10, semainesPleines, aLObjectif, sansObjectif,
    partiel: depuis && depuis > du, futur: au > auj, debutLu };
}
function carteAnalyseAres(a, d) {
  const auj = jourParis(new Date()), h = objectifsAres(a);
  const redessiner = () => { const z = $("ax-periodes"); if (z) z.replaceChildren(carteAnalyseAres(a, d)); };
  const ch = analyseAres;
  const PERIODES = [["derniere", "Dernière séance"], ["semaine", "Semaine"], ["mois", "Mois"], ["trimestre", "Trimestre"], ["annee", "Année"], ["perso", "Dates choisies"]];
  const barre = el("div", { class: "hx-barre ap-barre" },
    segment(PERIODES, ch.periode, (v) => { ch.periode = v; ch.decalage = 0; redessiner(); }, "Période d'analyse"),
    ["semaine", "mois", "trimestre", "annee"].includes(ch.periode) ? el("span", { class: "ap-nav" },
      el("button", { type: "button", class: "nt-lien", "aria-label": "Période précédente", onclick: () => { ch.decalage--; redessiner(); } }, "‹"),
      el("button", { type: "button", class: "nt-lien", "aria-label": "Période suivante", disabled: ch.decalage >= 0, onclick: () => { ch.decalage++; redessiner(); } }, "›")) : null,
    ch.periode === "perso" ? el("span", { class: "ap-dates" },
      el("input", { type: "date", value: bornesAres(ch, auj).du, "aria-label": "Du", onchange: (e) => { ch.du = e.target.value; redessiner(); } }),
      el("input", { type: "date", value: bornesAres(ch, auj).au, "aria-label": "Au", onchange: (e) => { ch.au = e.target.value; redessiner(); } })) : null);
  const fmtMin = (m) => Math.floor(m / 60) + " h " + String(Math.round(m % 60)).padStart(2, "0");
  let corps;
  if (ch.periode === "derniere") {
    const x = a.dernieres && a.dernieres[0];
    corps = x ? el("div", { class: "ap-derniere" }, el("b", null, x.titre), el("span", null, fmtJourLong.format(new Date(x.date)) + " · " + x.minutes + " min · " + kg(x.volume) + " kg"),
      el("span", { class: "ap-exos" }, (x.exercices || []).join(" · ") || "exercices non détaillés"),
      el("small", null, "Il y a " + -joursEntre(jourParis(new Date(x.date))) + " jour(s)."))
      : el("div", { class: "nt-vide" }, "Aucune séance lue.");
  } else {
    const b = bornesAres(ch, auj), st = statsAres(a, h, b.du, b.au, auj);
    const nb = Math.round((Date.parse(b.au) - Date.parse(b.du)) / 864e5) + 1, pd = decalerJour(b.du, -nb), pa = decalerJour(b.du, -1);
    const prec = statsAres(a, h, pd, pa, auj);
    const cmp = (v, p) => p == null || prec.partiel && prec.seances === 0 ? "" : v > p ? " ▲ " + (v - p) : v < p ? " ▼ " + (p - v) : " =";
    const nomP = (ch.periode === "perso" ? "Du " : "") + fmtJour.format(new Date(b.du + "T12:00:00")) + " au " + fmtJour.format(new Date(b.au + "T12:00:00"));
    corps = el("div", null,
      el("h3", { class: "ap-titre" }, nomP),
      st.partiel ? el("p", { class: "hx-note" }, "Historique Hevy lu à partir du " + fmtJour.format(new Date(st.debutLu + "T12:00:00")) + " : avant, la donnée n'est pas disponible (ce n'est pas du repos).") : null,
      el("div", { class: "an-chiffres" },
        el("div", { class: "an-chiffre" }, el("b", null, String(st.seances)), el("span", null, "Séances" + cmp(st.seances, prec.seances)), el("small", null, st.objectif ? "objectif " + String(st.objectif).replace(".", ",") + " sur la période" : "objectif non disponible")),
        el("div", { class: "an-chiffre" }, el("b", null, String(st.joursActifs)), el("span", null, "Jours actifs")),
        el("div", { class: "an-chiffre" }, el("b", null, fmtMin(st.minutes)), el("span", null, "Temps d'entraînement")),
        el("div", { class: "an-chiffre" }, el("b", null, kg(st.volume) + " kg"), el("span", null, "Volume")),
        el("div", { class: "an-chiffre" }, el("b", null, st.semainesPleines ? st.aLObjectif + " / " + st.semainesPleines : "—"), el("span", null, "Semaines complètes à l'objectif"))),
      el("p", { class: "hx-note" }, "Objectif = pour chaque semaine, l'objectif applicable × jours couverts ÷ 7." +
        (h.length && !h[0].depuis ? " Objectif actuel (" + h[0].objectif + " séances / semaine) appliqué à tout l'historique : aucun changement enregistré avant." : "") +
        (st.futur ? " La période n'est pas finie : comptée jusqu'à aujourd'hui, objectif sur toute la période." : "") + " Comparaison avec la période précédente de même durée."));
  }
  return carte("ares", "ares", "Analyse périodique", barre, corps, piedInfo("Séances notées dans Hevy", "Hevy " + sync(d), fraicheur().etat === "ok" ? "ok" : "alerte"));
}
/* Régularité (heatmap) : un carré par jour. Plein = entraînement, vide = pas de séance notée dans Hevy,
   pointillés = avant la période lue (donnée indisponible, pas un jour de repos). */
let vueRegularite = "annee";
function carteRegularite(a, d) {
  const c = a.calendrier, parJour = new Map(c.jours.map((j) => [j.date, j]));
  const auj = new Date(jourParis(new Date()) + "T12:00:00");
  const lundiDe = (x) => { const l = new Date(x); l.setDate(l.getDate() - ((l.getDay() + 6) % 7)); return l; };
  const debut = new Date(auj); debut.setDate(debut.getDate() - (vueRegularite === "annee" ? 364 : 34));
  debut.setTime(lundiDe(debut).getTime());
  const maxVol = Math.max(1, ...c.jours.map((j) => j.volume));
  const cell = 12, pas = 15, semaines = [];
  for (let x = new Date(debut); x <= auj; x.setDate(x.getDate() + 1)) {
    const iso = jourParis(x), k = Math.floor((x - debut) / (7 * 864e5)), jd = (x.getDay() + 6) % 7;
    (semaines[k] ||= []).push({ iso, jd });
  }
  const g = s("svg", { viewBox: `0 0 ${semaines.length * pas + 30} ${7 * pas + 18}`, class: "ax-heat", role: "img", "aria-label": "Calendrier des entraînements" });
  ["L", "", "M", "", "V", "", "D"].forEach((t, i) => t && g.append(s("text", { x: 0, y: 18 + i * pas + 9, class: "ax-heat-l" }, t)));
  let moisPrec = -1;
  semaines.forEach((sem, k) => sem.forEach(({ iso, jd }) => {
    const j = parJour.get(iso), x = 22 + k * pas, y = 18 + jd * pas;
    const m = +iso.slice(5, 7);
    if (jd === 0 && m !== moisPrec) { moisPrec = m; g.append(s("text", { x, y: 10, class: "ax-heat-l" }, fmtMoisCourt(iso))); }
    const indispo = c.depuis && iso < c.depuis;
    const r = s("rect", { x, y, width: cell, height: cell, rx: 2.5, class: "ax-jour" + (j ? " fait" : indispo ? " indispo" : ""),
      style: j ? `fill-opacity:${(0.35 + 0.65 * j.volume / maxVol).toFixed(2)}` : "" });
    r.append(s("title", null, fmtJourLong.format(new Date(iso + "T12:00:00")) + " : " + (j ? j.seances + " séance" + (j.seances > 1 ? "s" : "") + ", " + j.minutes + " min, " + kg(j.volume) + " kg" : indispo ? "donnée non lue" : "pas de séance")));
    g.append(r);
  }));
  const borne = jourParis(debut), dans = c.jours.filter((j) => j.date >= borne);
  const nbSem = Math.ceil((auj - debut) / (7 * 864e5));
  const parSem = new Map();
  for (const j of c.jours) { const kk = jourParis(lundiDe(new Date(j.date + "T12:00:00"))); parSem.set(kk, (parSem.get(kk) || 0) + j.seances); }
  const auBut = [...parSem.entries()].filter(([l, n]) => l >= borne && n >= a.objectif).length;
  // Semaines d'affilée à l'objectif, en remontant ; la semaine en cours ne casse pas la série tant qu'elle n'est pas finie.
  let serie = 0;
  for (let l = lundiDe(auj), k = 0; k < 60; k++, l.setDate(l.getDate() - 7)) {
    const n = parSem.get(jourParis(l)) || 0;
    if (n >= a.objectif) serie++; else if (k > 0) break;
  }
  const changer = (v) => { vueRegularite = v; $("ax-regularite").replaceChildren(carteRegularite(a, d)); };
  return carte("ares", "chronos", "Régularité",
    el("div", { class: "fr-filtres" }, segment([["annee", "12 mois"], ["mois", "5 semaines"]], vueRegularite, changer, "Période"),
      el("span", { class: "fr-legende" }, el("span", null, el("i", { class: "ax-l fait" }), "séance"), el("span", null, el("i", { class: "ax-l" }), "pas de séance"), c.depuis ? el("span", null, el("i", { class: "ax-l indispo" }), "non lu") : null)),
    el("div", { class: "ax-heat-cadre" }, g),
    el("div", { class: "ax-stats" },
      el("div", null, el("b", null, String(dans.length)), el("span", null, "jours d'entraînement")),
      el("div", null, el("b", null, String(dans.reduce((t, j) => t + j.seances, 0))), el("span", null, "séances")),
      el("div", null, el("b", null, auBut + " / " + nbSem), el("span", null, "semaines à l'objectif (" + a.objectif + ")")),
      el("div", null, el("b", null, String(serie)), el("span", null, "semaines d'affilée à l'objectif"))),
    c.depuis ? el("p", { class: "ax-mu-note" }, "Historique lu depuis le " + fmtJourLong.format(new Date(c.depuis + "T12:00:00")) + ". Avant, les cases en pointillés ne veulent pas dire repos : la donnée n'a pas été lue.") : null,
    piedCarte("Actualiser (R)", () => $("rafraichir").click(), "Hevy " + sync(d)));
}
const fmtMoisCourt = (iso) => new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(new Date(iso + "T12:00:00")).replace(".", "");
/* Fiche exercice : charges réellement soulevées et 1RM estimé (Epley : charge × (1 + reps / 30)), séparés. */
let exerciceChoisi = null, periodeExo = "90";
function carteExercices(a, d) {
  const fs = a.exercices;
  if (!fs.length) return carte("ares", "taches", "Exercices", el("div", { class: "nt-vide" }, "Aucun exercice avec charge pour l'instant."));
  const f = fs.find((x) => x.exercice === exerciceChoisi) || fs[0];
  const changer = (k, v) => { if (k === "exo") exerciceChoisi = v; else periodeExo = v; $("ax-exercices").replaceChildren(carteExercices(a, d)); };
  const limite = periodeExo === "tout" ? "" : jourParis(new Date(Date.now() - +periodeExo * 864e5));
  const pts = f.historique.filter((p) => p.date >= limite);
  const W = 640, H = 190, pg = 40, pd = 12, ph = 14, pb = 26;
  const vals = pts.flatMap((p) => [p.un_rm, p.charge_max]);
  const lo = Math.floor(Math.min(...vals) * 0.95), hi = Math.ceil(Math.max(...vals) * 1.03);
  const t0 = pts.length ? +new Date(pts[0].date) : 0, t1 = pts.length ? +new Date(pts[pts.length - 1].date) : 1;
  const X = (p) => pg + (t1 === t0 ? (W - pg - pd) / 2 : (+new Date(p.date) - t0) / (t1 - t0) * (W - pg - pd));
  const Y = (v) => ph + (hi === lo ? (H - ph - pb) / 2 : (1 - (v - lo) / (hi - lo)) * (H - ph - pb));
  const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "ax-exo-graphe", role: "img", "aria-label": "Évolution de " + f.exercice });
  if (pts.length) {
    [lo, (lo + hi) / 2, hi].forEach((v) => { g.append(s("line", { x1: pg, x2: W - pd, y1: Y(v), y2: Y(v), class: "ax-grille-l" })); g.append(s("text", { x: pg - 6, y: Y(v) + 4, "text-anchor": "end", class: "ax-heat-l" }, Math.round(v) + "")); });
    const ligne = (cle, cls) => s("polyline", { points: pts.map((p) => X(p).toFixed(1) + "," + Y(p[cle]).toFixed(1)).join(" "), class: cls });
    g.append(ligne("un_rm", "ax-l-estime"), ligne("charge_max", "ax-l-reel"));
    pts.forEach((p) => { const c = s("circle", { cx: X(p), cy: Y(p.charge_max), r: 3, class: "ax-pt-reel" }); c.append(s("title", null, p.date + " : " + p.charge_max + " kg max, meilleure série " + p.meilleure.charge + " × " + p.meilleure.reps + ", 1RM estimé " + nbFr(p.un_rm) + " kg")); g.append(c); });
    g.append(s("text", { x: pg, y: H - 6, class: "ax-heat-l" }, fmtJour.format(new Date(pts[0].date + "T12:00:00"))), s("text", { x: W - pd, y: H - 6, "text-anchor": "end", class: "ax-heat-l" }, fmtJour.format(new Date(pts[pts.length - 1].date + "T12:00:00"))));
  }
  const tend = { hausse: ["en hausse", "positif"], baisse: ["en baisse", "negatif"], stable: ["stable", ""] };
  const dern = f.historique[f.historique.length - 1];
  return carte("ares", "taches", "Exercices",
    el("div", { class: "fr-filtres" },
      el("label", { class: "ax-choix" }, "Exercice ", el("select", { onchange: (e) => changer("exo", e.target.value) }, fs.map((x) => el("option", { value: x.exercice, selected: x === f }, x.exercice + " (" + x.historique.length + ")")))),
      segment([["30", "30 j"], ["60", "60 j"], ["90", "90 j"], ["tout", "Tout"]], periodeExo, (v) => changer("p", v), "Période")),
    el("div", { class: "ax-exo" },
      el("div", null, pts.length ? g : el("div", { class: "nt-vide" }, "Pas de séance sur cette période."),
        el("div", { class: "legende-bilan" }, el("span", null, el("i", { style: "background:var(--nt-ares)" }), "Charge max réellement soulevée"), el("span", null, el("i", { class: "trait" }), "1RM estimé (Epley)"))),
      el("ul", { class: "ax-exo-chiffres" },
        el("li", null, el("span", null, "Charge max réalisée"), el("b", null, nbFr(f.charge_max_realisee) + " kg")),
        el("li", null, el("span", null, "1RM estimé record"), el("b", null, nbFr(f.un_rm_record) + " kg")),
        el("li", null, el("span", null, "Dernière fois"), el("b", null, quandJour(f.derniere))),
        el("li", null, el("span", null, "Dernière séance"), el("b", null, dern.series + " séries · " + dern.reps + " reps · " + kg(dern.volume) + " kg")),
        el("li", null, el("span", null, "Séances 30 / 60 / 90 j"), el("b", null, f.frequence["30"] + " / " + f.frequence["60"] + " / " + f.frequence["90"])),
        el("li", null, el("span", null, "Force (1RM estimé)"), f.tendance_force ? el("b", { class: tend[f.tendance_force][1] }, tend[f.tendance_force][0]) : el("b", { class: "nd" }, "historique trop court")),
        el("li", null, el("span", null, "Volume par séance"), f.tendance_volume ? el("b", { class: tend[f.tendance_volume][1] }, tend[f.tendance_volume][0]) : el("b", { class: "nd" }, "historique trop court")))),
    el("p", { class: "ax-mu-note" }, "Tendance : moyenne des 3 dernières séances face aux 3 précédentes, ±2 % = stable (6 séances minimum). 1RM estimé = charge × (1 + répétitions / 30). Aucun programme n'est proposé."),
    piedCarte("Actualiser (R)", () => $("rafraichir").click(), "Hevy " + sync(d)));
}
const nbFr = (x) => String(x).replace(".", ",");
function quandJour(iso) { const n = -joursEntre(iso); return n === 0 ? "aujourd'hui" : n === 1 ? "hier" : "il y a " + n + " j"; }

/* ---------- JARVIS : la voix ----------
   Écoute : reconnaissance vocale du navigateur. Réflexion : Claude, appelé directement depuis la page
   avec la clé dédiée qui voyage dans les données chiffrées. Parole : synthèse vocale du navigateur,
   phrase par phrase pendant que la réponse arrive. Réglages gardés sur l'appareil. */
const PERSONNALITES = {
  majordome: "majordome britannique façon J.A.R.V.I.S. : courtois, précis, flegmatique, avec un humour pince-sans-rire très discret.",
  coach: "coach énergique : direct, motivant, pousse à l'action et ne laisse rien filer, surtout sur l'entraînement et les priorités.",
  pote: "pote de confiance : décontracté, familier, une pointe d'humour, mais toujours utile et précis.",
};
const REGLAGES_DEFAUT = { personnalite: "majordome", langue: "fr", adresse: "tu", vitesse: 1.05, voix: "", parole: true };
const TARIF = { entree: 0.10, cache_lu: 0.01, cache_ecrit: 0.125, sortie: 0.50 };  // $ par million de jetons (Haiku 5.5)
const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const SYNTHESE = "speechSynthesis" in window ? speechSynthesis : null;
const jarvis = { etat: "repos", historique: [], ecoute: null, requete: null, cout: 0, ouvert: false };
let reglages = lireReglages();

function lireReglages() {
  try { return { ...REGLAGES_DEFAUT, ...JSON.parse(localStorage.getItem("nexus-jarvis") || "{}") }; } catch { return { ...REGLAGES_DEFAUT }; }
}
function garderReglages() { try { localStorage.setItem("nexus-jarvis", JSON.stringify(reglages)); } catch {} }
const anglais = () => reglages.langue === "en";
const tr = (fr, en) => (anglais() ? en : fr);
const salutEn = () => { const h = heureParis(new Date()); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const normaliser = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function etatJarvis(etat) {
  jarvis.etat = etat;
  $("jarvis").dataset.etat = etat;
  $("j-etat").textContent = { repos: tr("EN VEILLE", "STANDBY"), ecoute: tr("À L'ÉCOUTE", "LISTENING"), reflexion: tr("RÉFLEXION", "THINKING"), parole: tr("PAROLE", "SPEAKING") }[etat];
  $("j-aide").textContent = {
    repos: Reconnaissance ? tr("Touche le réacteur et parle", "Tap the reactor and speak") : tr("Dictée indisponible ici : écris ta question", "No dictation here: type your question"),
    ecoute: tr("Je t'écoute… touche pour arrêter", "Listening… tap to stop"),
    reflexion: tr("Touche pour annuler", "Tap to cancel"),
    parole: tr("Touche pour m'interrompre", "Tap to interrupt"),
  }[etat];
}

/* --- Fil de la conversation --- */
function bulle(qui, texte, classe) {
  const p = el("p", null, texte);
  const m = el("div", { class: "j-msg " + (qui === "moi" ? "moi" : "lui") + (classe ? " " + classe : "") }, el("b", null, qui === "moi" ? donnees.prenom.toUpperCase() : "JARVIS"), p);
  if (qui === "moi") $("j-fil").querySelector(".j-suggestions")?.remove();
  $("j-fil").append(m);
  $("j-fil").scrollTop = $("j-fil").scrollHeight;
  return p;
}
function accueilJarvis() {
  const fil = $("j-fil");
  fil.replaceChildren();
  const prenom = donnees.prenom;
  const vous = reglages.adresse === "vous";
  bulle("jarvis", !DEMO && !donnees.jarvis
    ? tr("Ma voix n'est pas encore branchée : il manque la clé Claude (secret JARVIS_API_KEY, voir le guide). Je peux déjà ouvrir les modules : dis « ouvre l'agenda ».",
      "My voice isn't connected yet: the Claude key is missing (JARVIS_API_KEY secret, see the guide). I can already open modules: say \"open the calendar\".")
    : tr(`${salutation()}, ${prenom}. ${vous ? "Que puis-je faire pour vous ?" : "Que puis-je faire pour toi ?"}`, `${salutEn()}, ${prenom}. How can I help?`));
  const idees = anglais()
    ? ["What's on today?", "Anything urgent in my mail?", "How's my training week?", "What's new in the world?"]
    : vous ? ["Qu'ai-je aujourd'hui ?", "Des mails urgents ?", "Où en est mon entraînement ?", "Quoi de neuf dans le monde ?"]
      : ["J'ai quoi aujourd'hui ?", "Des mails urgents ?", "Où en est mon entraînement ?", "Quoi de neuf dans le monde ?"];
  fil.append(el("div", { class: "j-suggestions" }, idees.map((q) => el("button", { type: "button", onclick: () => demander(q) }, q))));
}
function afficherCout() {
  $("j-cout").textContent = jarvis.cout ? tr("SESSION ≈ ", "SESSION ≈ ") + jarvis.cout.toFixed(4).replace(".", anglais() ? "." : ",") + " $" : "";
}

/* --- Ouvrir, fermer --- */
function ouvrirJarvis(ecouterDirect) {
  if (!jarvis.ouvert) {
    jarvis.ouvert = true;
    $("jarvis").hidden = false;
    $("jarvis-bouton").hidden = true;
    if (!$("j-fil").children.length) accueilJarvis();
    etatJarvis(jarvis.etat);
  }
  if (ecouterDirect) basculerMicro();
}
function fermerJarvis() {
  arreterTout();
  jarvis.ouvert = false;
  $("jarvis").hidden = true;
  $("jarvis-bouton").hidden = false;
}
function arreterTout() {
  jarvis.ecoute?.abort();
  jarvis.requete?.abort();
  SYNTHESE?.cancel();
  $("j-provisoire").textContent = "";
  etatJarvis("repos");
}

/* --- Écoute --- */
function basculerMicro() {
  if (jarvis.etat === "ecoute") return jarvis.ecoute?.stop();
  if (jarvis.etat === "reflexion") return arreterTout();
  if (jarvis.etat === "parole") arreterTout();  // on coupe la parole pour écouter aussitôt
  if (!Reconnaissance) { $("j-question").focus(); return; }
  debloquerParole();
  const r = new Reconnaissance();
  r.lang = anglais() ? "en-GB" : "fr-FR";
  r.interimResults = true;
  r.continuous = false;
  let final = "";
  r.onresult = (ev) => {
    const texte = Array.from(ev.results, (x) => x[0].transcript).join("");
    $("j-provisoire").textContent = texte;
    if (ev.results[ev.results.length - 1].isFinal) final = texte;
  };
  r.onerror = (ev) => {
    final = "";
    if (ev.error === "not-allowed" || ev.error === "service-not-allowed")
      bulle("jarvis", tr("Le micro est bloqué : autorise-le pour ce site dans le navigateur, ou écris ta question.", "The microphone is blocked: allow it for this site, or type your question."), "erreur");
    else if (ev.error === "no-speech") $("j-provisoire").textContent = tr("Je n'ai rien entendu.", "I didn't hear anything.");
  };
  r.onend = () => {
    jarvis.ecoute = null;
    if (final.trim()) { $("j-provisoire").textContent = ""; demander(final.trim()); }
    else if (jarvis.etat === "ecoute") etatJarvis("repos");
  };
  jarvis.ecoute = r;
  etatJarvis("ecoute");
  try { r.start(); } catch { jarvis.ecoute = null; etatJarvis("repos"); }
}

/* --- Parole --- */
let paroleDebloquee = false;
function debloquerParole() {
  // iPhone et Safari ne parlent qu'après un geste : on lance une phrase vide au premier toucher.
  if (paroleDebloquee || !SYNTHESE) return;
  paroleDebloquee = true;
  SYNTHESE.speak(new SpeechSynthesisUtterance(""));
}
const scoreVoix = (v) => (/natural|neural|premium|enhanced|online|google/i.test(v.name) ? 4 : 0)
  + (anglais() && /en-GB/i.test(v.lang) ? 2 : 0) + (!anglais() && /fr-FR/i.test(v.lang) ? 1 : 0) + (v.localService ? 0 : 1);
function voixDisponibles() {
  if (!SYNTHESE) return [];
  return SYNTHESE.getVoices().filter((v) => v.lang.toLowerCase().startsWith(reglages.langue)).sort((a, b) => scoreVoix(b) - scoreVoix(a));
}
function voixChoisie() {
  const vs = voixDisponibles();
  return vs.find((v) => v.voiceURI === reglages.voix) || vs[0] || null;
}
function dire(phrase) {
  phrase = phrase.replace(/[*_#`>]/g, "").trim();
  if (!reglages.parole || !SYNTHESE || !phrase) return;
  const u = new SpeechSynthesisUtterance(phrase);
  const v = voixChoisie();
  if (v) u.voice = v;
  u.lang = v ? v.lang : anglais() ? "en-GB" : "fr-FR";
  u.rate = Number(reglages.vitesse) || 1;
  u.onstart = () => { if (jarvis.etat !== "ecoute") etatJarvis("parole"); };
  u.onend = u.onerror = () => setTimeout(() => {
    if (jarvis.etat === "parole" && !jarvis.requete && !SYNTHESE.speaking && !SYNTHESE.pending) etatJarvis("repos");
  }, 60);
  SYNTHESE.speak(u);
}
/* Découpe le flux en phrases pour commencer à parler dès la première. */
function decoupeur() {
  let tampon = "";
  return {
    ajouter(morceau) {
      tampon += morceau;
      let m;
      while ((m = tampon.match(/^([\s\S]*?[.!?…:;])(\s+)/)) && m[1].trim().length > 1) {
        dire(m[1]);
        tampon = tampon.slice(m[0].length);
      }
    },
    finir() { dire(tampon); tampon = ""; },
  };
}

/* --- Commandes gérées par la console, sans appel à Claude --- */
function commandeLocale(question) {
  const t = normaliser(question);
  if (!/\b(ouvre|ouvrir|affiche|afficher|montre|montrer|va|aller|open|show|go)\b/.test(t)) return null;
  const cibles = [
    ["hermes", /mail|tache|hermes|messag|inbox|task/], ["chronos", /agenda|calendrier|chronos|planning|calendar|schedule/],
    ["ploutos", /budget|ploutos|argent|finance|money/], ["pheme", /actu|info|nouvelles|monde|pheme|news/],
    ["ares", /entrainement|sport|muscu|seance|ares|training|workout|gym/], ["nexus", /accueil|nexus|tableau|home|dashboard/],
  ];
  return cibles.find(([, re]) => re.test(t))?.[0] || null;
}

/* --- Les données envoyées à Claude : tout le tableau de bord, sans liens ni clés --- */
function contexte() {
  const propre = JSON.stringify(donnees, (k, v) => (k === "jarvis" || k === "actions" || k === "coffre" || k === "lien" || k === "points" ? undefined : v));
  return "Données NEXUS, synchronisées " + quand(donnees.maj) + " :\n" + propre;
}
function consignes() {
  const p = donnees.prenom;
  return [
    `Tu es JARVIS, l'assistant personnel de ${p}, au cœur de sa console NEXUS : HERMÈS (mails et tâches), CHRONOS (agenda), PLOUTOS (budget, point le 5 du mois), PHÉMÈ (actualité) et ARÈS (entraînement, depuis l'application Hevy).`,
    `Ta personnalité : ${PERSONNALITES[reglages.personnalite] || PERSONNALITES.majordome}`,
    anglais() ? `Always answer in English, even if ${p} speaks French.`
      : `Réponds en français et ${reglages.adresse === "vous" ? "vouvoie" : "tutoie"} ${p}.`,
    "Tes réponses sont lues à voix haute : une à trois phrases courtes, sauf si on te demande des détails. Pas de markdown, de listes, d'émojis ni d'adresses web. Écris les heures et les nombres comme on les prononce.",
    "Appuie-toi sur les données NEXUS ci-dessous et sur la conversation. Si une information n'y figure pas, dis-le simplement au lieu d'inventer. Tu ne peux pas encore agir (envoyer un mail, créer un événement, modifier une séance) : dis ce que tu ferais ou ce que " + p + " peut faire.",
    "Pour l'actualité, tu n'as que les titres : ne prétends pas avoir lu les articles.",
  ].join("\n");
}

class ErreurJarvis extends Error {}
function messageErreur(statut, texte) {
  if (statut === 401 || statut === 403) return tr("Ma clé Claude est refusée. Vérifie le secret JARVIS_API_KEY.", "My Claude key was rejected. Check the JARVIS_API_KEY secret.");
  if (/credit|billing|spend|limit/i.test(texte)) return tr("Le plafond de dépense de ma clé est atteint. Tu peux le relever dans la console Anthropic.", "My key's spend limit is reached. You can raise it in the Anthropic console.");
  if (statut === 429 || statut === 529 || statut >= 500) return tr("Les serveurs de Claude sont saturés. Réessaie dans un instant.", "Claude's servers are busy. Try again in a moment.");
  return tr("Je n'ai pas pu répondre", "I couldn't answer") + (texte ? " (" + texte + ")." : ".");
}
async function appelerClaude(surMorceau) {
  const j = donnees.jarvis;
  jarvis.requete = new AbortController();
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal: jarvis.requete.signal,
    headers: { "content-type": "application/json", "x-api-key": j.cle, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify({
      model: j.modele, max_tokens: j.max_tokens, stream: true,
      thinking: { type: "disabled" }, output_config: { effort: "low" },
      system: [
        { type: "text", text: consignes() },
        { type: "text", text: contexte(), cache_control: { type: "ephemeral" } },
        { type: "text", text: "Nous sommes le " + fmtJourLong.format(new Date()) + ", il est " + fmtHeure.format(new Date()) + " à Paris." },
      ],
      messages: jarvis.historique,
    }),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new ErreurJarvis(messageErreur(r.status, e.error?.message || ""));
  }
  const lecteur = r.body.getReader(), decodeur = new TextDecoder();
  let tampon = "", texte = "";
  for (;;) {
    const { value, done } = await lecteur.read();
    if (done) break;
    tampon += decodeur.decode(value, { stream: true });
    let i;
    while ((i = tampon.indexOf("\n\n")) >= 0) {
      const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2);
      const data = bloc.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (!data) continue;
      const ev = JSON.parse(data);
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { texte += ev.delta.text; surMorceau(ev.delta.text); }
      else if (ev.type === "message_start") compter(ev.message.usage);
      else if (ev.type === "message_delta") compter({ output_tokens: ev.usage?.output_tokens });
      else if (ev.type === "error") throw new ErreurJarvis(messageErreur(529, ev.error?.message || ""));
    }
  }
  return texte;
}
function compter(u) {
  if (!u) return;
  jarvis.cout += ((u.input_tokens || 0) * TARIF.entree + (u.cache_read_input_tokens || 0) * TARIF.cache_lu
    + (u.cache_creation_input_tokens || 0) * TARIF.cache_ecrit + (u.output_tokens || 0) * TARIF.sortie) / 1e6;
  afficherCout();
}

/* Démo et clé absente : réponses tirées des données, sans Claude. */
function reponseLocale(question) {
  if (!DEMO) return tr("Pour répondre à ça, il me faut ma clé Claude : ajoute le secret JARVIS_API_KEY (étape 7 du guide).", "To answer that I need my Claude key: add the JARVIS_API_KEY secret (step 7 of the guide).");
  const t = normaliser(question), d = donnees;
  if (/agenda|aujourd|rendez|reunion|journee|today|schedule/.test(t)) {
    const e = d.chronos.aujourdhui;
    return e.length ? `Tu as ${e.length} rendez-vous aujourd'hui. Le premier : ${e[0].titre}, ${e[0].horaire}.` : "Rien à l'agenda aujourd'hui.";
  }
  if (/mail|urgent|tache|inbox/.test(t)) {
    const r = d.hermes.taches.filter((x) => x.retard);
    return `${d.hermes.non_lus} mails non lus et ${d.hermes.taches.length} tâches ouvertes` + (r.length ? `, dont une en retard : ${r[0].titre}.` : ".");
  }
  if (/entrainement|seance|sport|muscu|training/.test(t) && d.ares && !d.ares.erreur) {
    const s = d.ares.semaine;
    return `Cette semaine : ${s.seances} séances sur ${d.ares.objectif}, ${Math.round(s.minutes)} minutes au total. Continue comme ça.`;
  }
  if (/monde|actu|news|info/.test(t)) {
    const a = articles(d)[0];
    return a ? `À la une de ${a.source} : ${a.titre}.` : "Pas d'actualité chargée.";
  }
  return "Mode démonstration : avec la clé Claude, je réponds à n'importe quelle question sur tes mails, ton agenda, ton entraînement et l'actualité.";
}

/* --- Une question, une réponse --- */
async function demander(question) {
  question = question.trim();
  if (!question || jarvis.etat === "reflexion") return;
  SYNTHESE?.cancel();
  debloquerParole();
  bulle("moi", question);
  const module = commandeLocale(question);
  if (module) {
    const nom = MODULES.find((m) => m.id === module).nom;
    const texte = tr("Voici " + nom + ".", "Here's " + nom + ".");
    bulle("jarvis", texte);
    etatJarvis("repos"); dire(texte);
    aller(module);
    if (innerWidth <= 760) setTimeout(fermerJarvis, 700);
    return;
  }
  etatJarvis("reflexion");
  const p = bulle("jarvis", "");
  const curseur = el("span", { class: "curseur" });
  p.append(curseur);
  const phrases = decoupeur();
  let recu = "";
  const ecrire = (morceau) => {
    recu += morceau;
    p.replaceChildren(recu, curseur);
    $("j-fil").scrollTop = $("j-fil").scrollHeight;
    phrases.ajouter(morceau);
  };
  try {
    if (!donnees.jarvis) {
      for (const mot of reponseLocale(question).split(/(?<= )/)) { ecrire(mot); await new Promise((r) => setTimeout(r, 28)); }
    } else {
      jarvis.historique.push({ role: "user", content: question });
      try { jarvis.historique.push({ role: "assistant", content: await appelerClaude(ecrire) || "…" }); }
      catch (e) { jarvis.historique.pop(); throw e; }
      while (jarvis.historique.length > 16) jarvis.historique.splice(0, 2);
    }
    phrases.finir();
    p.replaceChildren(recu);
  } catch (e) {
    p.remove();
    if (e.name !== "AbortError") bulle("jarvis", e instanceof ErreurJarvis ? e.message : tr("Pas de connexion à Claude. Vérifie le réseau.", "No connection to Claude. Check the network."), "erreur");
  } finally {
    jarvis.requete = null;
    if (jarvis.etat === "reflexion" || jarvis.etat === "parole") etatJarvis(SYNTHESE?.speaking || SYNTHESE?.pending ? "parole" : "repos");
  }
}

/* --- Réglages --- */
function remplirVoix() {
  const f = $("j-reglages"), vs = voixDisponibles();
  f.voix.replaceChildren(el("option", { value: "" }, tr("Automatique (la plus naturelle)", "Automatic (most natural)")),
    ...vs.map((v) => el("option", { value: v.voiceURI }, v.name + " · " + v.lang)));
  f.voix.value = vs.some((v) => v.voiceURI === reglages.voix) ? reglages.voix : "";
}
function preparerJarvis() {
  const f = $("j-reglages");
  for (const k of ["personnalite", "langue", "adresse", "vitesse"]) f[k].value = reglages[k];
  f.parole.checked = reglages.parole;
  remplirVoix();
  SYNTHESE?.addEventListener?.("voiceschanged", remplirVoix);
  f.onchange = (ev) => {
    const n = ev.target.name;
    reglages[n] = n === "parole" ? ev.target.checked : ev.target.value;
    if (n === "langue") { reglages.voix = ""; remplirVoix(); }
    garderReglages();
    if (n === "voix" || n === "vitesse") { SYNTHESE?.cancel(); dire(tr("Voici ma voix.", "This is my voice.")); }
    if (n === "langue" || n === "adresse") { jarvis.historique = []; accueilJarvis(); etatJarvis(jarvis.etat); }
  };
  $("j-bouton-reglages").onclick = () => {
    f.hidden = !f.hidden;
    $("j-bouton-reglages").setAttribute("aria-expanded", String(!f.hidden));
  };
  $("j-effacer").onclick = () => { arreterTout(); jarvis.historique = []; accueilJarvis(); };
  $("j-fermer").onclick = fermerJarvis;
  $("j-micro").onclick = basculerMicro;
  $("jarvis-bouton").onclick = () => ouvrirJarvis(true);  // un toucher : la console s'ouvre et écoute
  $("j-saisie").onsubmit = (ev) => { ev.preventDefault(); const q = $("j-question").value; $("j-question").value = ""; demander(q); };
  addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && jarvis.ouvert) fermerJarvis();
    if (ev.key === "j" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !jarvis.ouvert && !/input|select|textarea/i.test(document.activeElement?.tagName || "")) ouvrirJarvis(false);
  });
  const actif = () => (jarvis.etat === "repos" ? 0 : jarvis.etat === "ecoute" ? 1 : .6);
  const teinte = () => couleur(jarvis.etat === "reflexion" ? "pheme" : jarvis.etat === "parole" ? "ploutos" : "nexus");
  reacteur($("jarvis-bouton").querySelector("canvas"));
  reacteur($("j-micro").querySelector("canvas"), { teinte, activite: actif });
  $("jarvis-bouton").hidden = false;
}

/* ---------- Ordinateur : clavier, barre de commande, focus, thème ---------- */
const JARVIS_EN_PAUSE = true;  // Jarvis (la voix) est en pause à la demande de Louis : ni bouton ni raccourci.
const lirePref = (k, defaut) => { try { return localStorage.getItem(k) ?? defaut; } catch { return defaut; } };
const garderPref = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let modeFocus = lirePref("nexus-focus", "0") === "1";
/* Mode discret : masque à l'écran montants, expéditeurs et objets, contacts, chiffres physiques. Rien n'est effacé. */
function appliquerDiscret(oui) {
  document.documentElement.classList.toggle("prive", oui);
  const b = document.getElementById("bouton-prive"); if (b) b.setAttribute("aria-pressed", String(oui));
}
function basculerDiscret() {
  const oui = !document.documentElement.classList.contains("prive");
  garderPref("nexus-prive", oui ? "1" : "0"); appliquerDiscret(oui);
  avis(oui ? "Mode discret : montants, mails et chiffres masqués. D pour les revoir." : "Mode discret désactivé.");
}
const selection = { index: -1 };

function appliquerTheme(theme) {
  const clair = theme === "clair";
  if (clair) document.documentElement.dataset.theme = "clair"; else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]').content = clair ? "#f4f6f8" : "#08090b";
  $("bouton-theme").setAttribute("aria-pressed", String(clair));
}
function basculerTheme() {
  const t = document.documentElement.dataset.theme === "clair" ? "sombre" : "clair";
  garderPref("nexus-theme", t); appliquerTheme(t);
  avis(t === "clair" ? "Thème clair." : "Thème sombre.");
}
function basculerFocus() {
  modeFocus = !modeFocus; garderPref("nexus-focus", modeFocus ? "1" : "0");
  $("bouton-focus").setAttribute("aria-pressed", String(modeFocus));
  if (courant !== "nexus") aller("nexus"); else rendre();
  avis(modeFocus ? "Mode focus : seulement les priorités du jour. F pour quitter." : "Mode focus désactivé.");
}

/* J / K : ligne suivante ou précédente dans la vue, X : cocher la tâche choisie, Entrée : ouvrir. */
function lignes() { return [...$("vue").querySelectorAll(".rangee")].filter((r) => r.offsetParent && !r.closest(".palette-liste")); }
function choisirLigne(i, defiler = true) {
  const ls = lignes();
  $("vue").querySelectorAll(".rangee.choisie").forEach((r) => r.classList.remove("choisie"));
  if (!ls.length) { selection.index = -1; return; }
  selection.index = Math.max(0, Math.min(ls.length - 1, i));
  const r = ls[selection.index];
  r.classList.add("choisie");
  if (!r.matches("a, button")) r.tabIndex = -1;
  if (defiler) { r.focus({ preventScroll: true }); r.scrollIntoView({ block: "nearest", behavior: CALME ? "auto" : "smooth" }); }
}
function ligneChoisie() { return selection.index >= 0 ? lignes()[selection.index] : null; }
function cocherChoisie() {
  const r = ligneChoisie(), c = r && r.querySelector("button.case");
  if (c) c.click(); else avis(r ? "Cette ligne n'est pas une tâche." : "Choisis d'abord une tâche avec J ou K.", true);
}
function ouvrirChoisie() {
  const r = ligneChoisie();
  if (!r) return false;
  const a = r.matches("a") ? r : r.querySelector("a");
  if (a) { a.click(); return true; }
  return false;
}

/* Barre de commande (Ctrl+K) : modules, actions, tâches, mails, événements, articles. */
const sansAccent = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ouvrirLien = (url) => window.open(url, "_blank", "noopener");
const palette = { choix: [], actif: 0, retour: null };
/* Transverse : menu latéral repliable (touche [ , pref nexus-rail), page Paramètres (tout ce qui se règle sur cet
   appareil, au même endroit), éléments récents dans Ctrl K (nexus-palette-recents, 8 au plus, sur cet appareil). */
function appliquerRail(replie) {
  document.documentElement.classList.toggle("rail-replie", replie);
  const b = $("bouton-rail"); if (b) { b.setAttribute("aria-pressed", String(replie)); b.setAttribute("aria-label", replie ? "Déplier le menu ([)" : "Replier le menu ([)"); b.title = b.getAttribute("aria-label"); }
}
function basculerRail() { const r = !document.documentElement.classList.contains("rail-replie"); garderPref("nexus-rail", r ? "replie" : "deplie"); appliquerRail(r); }
const cleRecent = (x) => x.groupe + "|" + x.titre;
function noterRecent(x) {
  if (!x || x.groupe === "Créer" || x.groupe === "Récents" && !x.origine) return;
  const cle = x.origine || cleRecent(x), l = lireJson("nexus-palette-recents", []).filter((k) => k !== cle);
  l.unshift(cle); garderJson("nexus-palette-recents", l.slice(0, 8));
}
function recentsPalette(items) {
  const par = new Map(items.map((x) => [cleRecent(x), x]));
  return lireJson("nexus-palette-recents", []).map((k) => par.get(k)).filter(Boolean).slice(0, 5).map((x) => ({ ...x, groupe: "Récents", origine: cleRecent(x) }));
}
function tailleDonneesLocales() {
  let n = 0, octets = 0;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^nexus-|^ploutos/.test(k)) { n++; octets += (k.length + (localStorage.getItem(k) || "").length) * 2; } } } catch {}
  return { n, octets };
}
let voileParametres = null;
function fermerParametres() { if (voileParametres) { voileParametres.remove(); voileParametres = null; $("bouton-parametres")?.focus(); } }
function ouvrirParametres() {
  fermerParametres();
  const html = document.documentElement;
  const ligne = (nom, aide, controle) => el("div", { class: "pm-ligne" }, el("div", null, el("b", null, nom), aide ? el("small", null, aide) : null), controle);
  const interrupteur = (actif, faire, nom) => el("button", { type: "button", class: "pm-inter", role: "switch", "aria-checked": String(actif), "aria-label": nom, onclick: () => { faire(); ouvrirParametres(); } }, el("span"));
  const choix = (valeur, options, faire, nom) => el("select", { class: "hx-filtre", "aria-label": nom, onchange: (e) => { faire(e.target.value); ouvrirParametres(); } }, options.map(([v, n]) => el("option", { value: v, selected: v === valeur }, n)));
  const t = tailleDonneesLocales();
  const corps = el("div", { class: "pm" },
    el("section", null, el("h3", null, "Apparence"),
      ligne("Thème clair", "touche T", interrupteur(html.dataset.theme === "clair", basculerTheme, "Thème clair")),
      ligne("Texte plus grand", "accessibilité", interrupteur(html.classList.contains("texte-grand"), basculerTexte, "Texte plus grand")),
      ligne("Mode discret", "masque montants, mails et chiffres (touche D)", interrupteur(html.classList.contains("prive"), basculerDiscret, "Mode discret")),
      ligne("Menu replié", "icônes seulement, sur PC (touche [)", interrupteur(html.classList.contains("rail-replie"), basculerRail, "Menu replié"))),
    el("section", null, el("h3", null, "Accueil et espace"),
      ligne("Mode de l'accueil", "Auto : matin 5 h-11 h, soir dès 18 h", choix(lirePref("nexus-mode", "auto"), [["auto", "Auto"], ...MODES_ACCUEIL.filter((m) => m.id !== "auto").map((m) => [m.id, m.nom])], (v) => { garderPref("nexus-mode", v); rendre(); }, "Mode de l'accueil")),
      ligne("Espace affiché", "perso, pro ou tout (classement à la main)", choix(espaceActif(), Object.entries(NOMS_ESPACE), changerEspace, "Espace affiché")),
      ligne("Cartes de l'accueil", "ordre, taille, cartes par mode", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); if (courant !== "nexus") aller("nexus"); if (!studioOuvert) basculerStudio(); } }, "Personnaliser"))),
    el("section", null, el("h3", null, "Notifications"),
      ligne("Sur cet appareil", notifsActives() ? "activées" : "non activées (sur iPhone : depuis l'icône de l'écran d'accueil)", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); activerNotifs(); } }, notifsActives() ? "Réactiver" : "Activer")),
      ligne("Historique", "envois récents et non lus", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirNotifs(); } }, "Ouvrir"))),
    el("section", null, el("h3", null, "Données et système"),
      ligne("Gardé sur cet appareil", t.n + " réglages et listes · " + (t.octets / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 0 }) + " Ko", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirIntegrations(); setTimeout(() => document.querySelector("#fenetre-integrations [data-sauvegarde]")?.scrollIntoView({ block: "start" }), 60); } }, "Sauvegarder ou restaurer")),
      ligne("Intégrations", "sources, autorisations, état, limites", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirIntegrations(); } }, "Registre")),
      ligne("Calculs", "formules de PLOUTOS et ARÈS", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirCalculs(); } }, "Ouvrir")),
      ligne("Règles", "signaux et suggestions, sans IA", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirRegles(); } }, "Ouvrir")),
      ligne("Santé du système", libelleSante(bilanSante()), el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirSante(); } }, "Ouvrir")),
      ligne("Raccourcis clavier", "touche ?", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerParametres(); ouvrirAide(); } }, "Voir"))),
    el("p", { class: "hx-note" }, "Ces réglages restent sur cet appareil. Rien n'est envoyé ailleurs."));
  voileParametres = el("div", { class: "voile", id: "fenetre-parametres", onclick: (ev) => { if (ev.target === voileParametres) fermerParametres(); },
    onkeydown: (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermerParametres(); } } },
    el("div", { class: "fenetre pm-fenetre", role: "dialog", "aria-modal": "true", "aria-label": "Paramètres" },
      el("div", { class: "fenetre-tete" }, el("b", null, "PARAMÈTRES"), el("button", { class: "cmd", type: "button", "aria-label": "Fermer", onclick: fermerParametres }, "✕")), corps));
  document.body.append(voileParametres);
  (voileParametres.querySelector(".pm-inter") || voileParametres.querySelector("button")).focus();
}
/* Page « Calculs » : toutes les formules de PLOUTOS et d'ARÈS, en clair, avec un exemple calculé ici même
   (mêmes formules que les moteurs). Sert à vérifier un chiffre à la main. Aucun score, aucune donnée inventée. */
const eurC = (v) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(v);
const nbC = (v, d = 1) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
function calculsExemples() {
  const t = 0.035 / 12, n = 240, mens = 200000 * t / (1 - Math.pow(1 + t, -n));
  const fv = (c, v, r, a) => { const m = Math.pow(1 + r, 1 / 12) - 1, k = a * 12; return c * Math.pow(1 + m, k) + v * (Math.pow(1 + m, k) - 1) / m; };
  const effort = (cible, deja, r, mois) => { const m = Math.pow(1 + r, 1 / 12) - 1, f = Math.pow(1 + m, mois); return (cible - deja * f) * m / (f - 1); };
  return [
    { module: "ploutos", titre: "Dépenses, revenus, résultat du mois", formule: "Résultat = revenus − dépenses ; dépenses = débits classés en dépense − remboursements reçus",
      detail: "Les virements entre tes comptes (liés) ne comptent ni en dépense ni en revenu ; un virement « à rapprocher » est exclu en attendant l'autre côté. Une opération est rangée dans le mois de sa date de débit.",
      exemple: "Revenus 1 800 €, dépenses 1 450 € dont un remboursement de 50 € reçu : dépenses 1 400 €, résultat " + eurC(1800 - 1400) + "." },
    { module: "ploutos", titre: "Mois de rattachement du salaire", formule: "Salaire reçu à partir du 25 (réglable) → compté le mois suivant",
      detail: "Le salaire versé le 27 novembre finance décembre : il est compté en décembre. Tu peux forcer le mois d'une opération dans son détail.",
      exemple: "Paie du 27/11 : comptée en décembre ; paie du 3/12 : comptée en décembre." },
    { module: "ploutos", titre: "Salaire attendu (frise)", formule: "Fenêtre du 25 au 5 du mois suivant, si une paie est arrivée dans au moins 2 des 3 fenêtres précédentes et aucune dans celle-ci",
      detail: "Le montant affiché est le dernier salaire reçu, jamais une prévision. Marqué « estimé ».", exemple: "Paies les 26/09 et 27/10 : salaire attendu du 25/11 au 5/12." },
    { module: "ploutos", titre: "Solde calculé", formule: "Solde = dernier solde de référence + opérations depuis cette date",
      detail: "Un solde de référence vient d'un relevé (solde de clôture) ou d'une saisie. Sans référence : non disponible, jamais 0. Le contrôle compare le solde calculé au solde du relevé suivant.",
      exemple: "Référence 1 000 € au 1/12, puis −120 € et +50 € : " + eurC(1000 - 120 + 50) + "." },
    { module: "ploutos", titre: "Patrimoine net", formule: "Comptes + actifs valorisés − capital restant dû des crédits, à une date",
      detail: "Partiel (et appelé « Total partiel ») dès qu'un compte, un actif ou un crédit suivi n'a pas de valeur à cette date. Sans aucune valeur : non disponible.",
      exemple: "Comptes 3 000 € + PEA 5 000 € − prêt 12 000 € : " + eurC(3000 + 5000 - 12000) + "." },
    { module: "ploutos", titre: "Budget consommé et report (enveloppes)", formule: "Consommé = dépenses de la catégorie et de ses sous-catégories (sauf celles qui ont leur budget) ; reste = budget − consommé",
      detail: "Un budget de groupe ne recompte pas les catégories qui ont leur propre budget. En méthode enveloppes, seul un reste positif est reporté au mois suivant.",
      exemple: "Budget courses 250 €, courses 200 € + bio 30 € : consommé 230 €, reste " + eurC(20) + ", report " + eurC(20) + "." },
    { module: "ploutos", titre: "Méthode 50/30/20", formule: "Besoins ≤ 50 %, envies ≤ 30 %, épargne ≥ 20 % des revenus du mois (pourcentages datés, modifiables)",
      detail: "Chaque groupe de dépenses est affecté à la main à besoins ou envies ; un groupe non affecté reste à part.", exemple: "Revenus 2 000 € : besoins " + eurC(1000) + ", envies " + eurC(600) + ", épargne " + eurC(400) + "." },
    { module: "ploutos", titre: "Mensualité d'un crédit", formule: "M = C × t ÷ (1 − (1 + t)^−n), t = taux annuel ÷ 12, n = nombre de mois",
      detail: "Capital restant et intérêts sont calculés échéance par échéance d'après le contrat saisi ; compare avec le tableau d'amortissement de ta banque.",
      exemple: "200 000 € à 3,5 % sur 240 mois : " + eurC(Math.round(mens * 100) / 100) + " par mois, assurance en plus." },
    { module: "ploutos", titre: "Placement avec versements", formule: "V = C × (1 + m)^k + v × ((1 + m)^k − 1) ÷ m, m = (1 + r)^(1/12) − 1",
      detail: "r = rendement annuel net de frais : (1 + rendement) × (1 − frais) − 1. Valeur réelle = nominale ÷ (1 + inflation)^années.",
      exemple: "1 000 € + 100 €/mois à 5 % pendant 10 ans : " + eurC(Math.round(fv(1000, 100, 0.05, 10))) + "." },
    { module: "ploutos", titre: "Effort d'épargne pour un objectif", formule: "v = (cible − déjà × (1 + m)^k) × m ÷ ((1 + m)^k − 1) ; sans rendement : (cible − déjà) ÷ mois",
      detail: "Un même montant affecté à deux objectifs est signalé.", exemple: "5 000 € visés, 1 000 € déjà, 24 mois à 2 % : " + eurC(Math.round(effort(5000, 1000, 0.02, 24))) + " par mois." },
    { module: "ploutos", titre: "Indépendance financière", formule: "Capital cible = (dépenses annuelles − revenus passifs) ÷ taux de retrait",
      detail: "En euros d'aujourd'hui ; le taux de retrait (4 % par défaut) est une hypothèse, pas une garantie.", exemple: "24 000 €/an de dépenses à 4 % : " + eurC(24000 / 0.04) + "." },
    { module: "ploutos", titre: "Prix de revient et plus-values", formule: "PRU = (achats + frais d'achat − coût des parts vendues) ÷ parts détenues ; latente = valeur − coût des parts détenues",
      detail: "Coût moyen pondéré. Réalisée = vente nette de frais − PRU × parts vendues. Latente non disponible si la dernière valeur saisie est antérieure au dernier mouvement.",
      exemple: "10 parts à 100 € + 2 € de frais, valeur 1 200 € : PRU " + eurC(100.2) + ", latente " + eurC(1200 - 1002) + "." },
    { module: "ploutos", titre: "Prévision de trésorerie", formule: "Solde prévu = solde des comptes courants + flux confirmés + attendus + estimés + hypothèse de dépenses courantes",
      detail: "Natures séparées : confirmé (programmé par toi), attendu (récurrent régulier), estimé (récurrent irrégulier), hypothèse (moyenne 90 jours ÷ 90 × 7 par semaine, ou montant fixe).",
      exemple: "1 500 € + salaire 1 800 € − loyer 600 € − hypothèse 450 € : " + eurC(1500 + 1800 - 600 - 450) + "." },
    { module: "ares", titre: "1RM estimé (Epley)", formule: "1RM = charge × (1 + répétitions ÷ 30)",
      detail: "Sur les séries de travail chargées. Sert aux records et à l'intensité (% du meilleur 1RM connu à cette date).", exemple: "80 kg × 8 répétitions : " + nbC(80 * (1 + 8 / 30)) + " kg." },
    { module: "ares", titre: "Volume de charge", formule: "Tonnage = Σ charge × répétitions des séries de travail",
      detail: "Échauffements exclus. Seulement pour les exercices où la charge est soulevée (pas poids du corps, assisté, durée, distance). Le tonnage d'une séance n'est jamais la somme des volumes attribués aux muscles.",
      exemple: "3 séries de 10 à 60 kg : " + nbC(3 * 10 * 60, 0) + " kg." },
    { module: "ares", titre: "Séries par muscle", formule: "Muscle principal = 1 série ; chaque muscle secondaire = 0,5 série (réglable)",
      detail: "Les séries pondérées sont une estimation, toujours affichées à part des séries directes.", exemple: "4 séries de développé couché : pectoraux 4, triceps 2, épaules 2." },
    { module: "ares", titre: "Classement Bronze à Master", formule: "Taux = séries pondérées de la période ÷ objectif de la période ; paliers 25 / 50 / 75 / 100 % (réglables)",
      detail: "Objectif hebdomadaire appliqué au prorata des jours exacts ; jamais rétroactif (historique « à partir du »). Sans objectif : pas de classement. Au-delà de 150 % : signalé.",
      exemple: "Objectif 12 séries par semaine, 10 faites : " + nbC(10 / 12 * 100, 0) + " %, palier 75 %." },
    { module: "ares", titre: "Analyses croisées", formule: "Corrélation de Pearson r sur n jours appariés ; aucune lecture sous 8 paires",
      detail: "Une corrélation n'est pas une cause. Valeurs Garmin et MyFitnessPal reprises telles quelles, sans score maison.", exemple: "n = 6 : « pas assez de données » ; n = 20, r = 0,45 : lien modéré." },
    { module: "ares", titre: "Moyenne mobile du poids", formule: "Moyenne des mesures des 7 derniers jours",
      detail: "Mesure (balance) et estimation sont distinguées.", exemple: "70,2 · 70,0 · 69,8 kg : " + nbC((70.2 + 70 + 69.8) / 3) + " kg." },
  ];
}
let voileCalculs = null, filtreCalculs = "tout", rechercheCalculs = "";
function fermerCalculs() { if (voileCalculs) { voileCalculs.remove(); voileCalculs = null; } }
function ouvrirCalculs() {
  fermerCalculs();
  const q = sansAccent(rechercheCalculs.trim());
  const liste = calculsExemples().filter((c) => (filtreCalculs === "tout" || c.module === filtreCalculs) && (!q || sansAccent(c.titre + " " + c.formule + " " + c.detail).includes(q)));
  const champ = el("input", { type: "search", class: "hx-recherche-mails", value: rechercheCalculs, placeholder: "Chercher une formule", "aria-label": "Chercher une formule",
    oninput: (ev) => { rechercheCalculs = ev.target.value; const p = ev.target.selectionStart; ouvrirCalculs(); const c = voileCalculs.querySelector("input[type=search]"); c.focus(); c.setSelectionRange(p, p); } });
  const corps = el("div", { class: "pm calculs" },
    el("div", { class: "hx-barre" }, segment([["tout", "Tout"], ["ploutos", "PLOUTOS"], ["ares", "ARÈS"]], filtreCalculs, (v) => { filtreCalculs = v; ouvrirCalculs(); }, "Module des calculs")),
    champ,
    liste.length ? liste.map((c) => el("section", { class: "calcul", "data-module": c.module },
      el("h3", null, el("span", { class: "calcul-module", style: `color:var(--nt-${c.module})` }, c.module === "ares" ? "ARÈS" : "PLOUTOS"), " ", c.titre),
      el("code", { class: "calcul-formule" }, c.formule),
      el("p", null, c.detail),
      el("p", { class: "calcul-exemple" }, el("b", null, "Exemple : "), c.exemple)))
      : el("div", { class: "nt-vide" }, "Aucune formule ne correspond."),
    el("p", { class: "hx-note" }, "Les exemples sont recalculés ici avec les mêmes formules que PLOUTOS et ARÈS. Aucune de ces valeurs ne vient de tes données."));
  voileCalculs = el("div", { class: "voile", id: "fenetre-calculs", onclick: (ev) => { if (ev.target === voileCalculs) fermerCalculs(); },
    onkeydown: (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fermerCalculs(); } } },
    el("div", { class: "fenetre pm-fenetre", role: "dialog", "aria-modal": "true", "aria-label": "Calculs" },
      el("div", { class: "fenetre-tete" }, el("b", null, "CALCULS"), el("button", { class: "cmd", type: "button", "aria-label": "Fermer", onclick: fermerCalculs }, "✕")), corps));
  document.body.append(voileCalculs);
  if (!rechercheCalculs) voileCalculs.querySelector("button").focus();
}
function elementsPalette() {
  const d = donnees, items = [];
  MODULES.forEach((m, i) => items.push({ groupe: "Modules", titre: m.nom, sous: m.epithete, c: `var(--${m.id})`, cle: String(i + 1), faire: () => aller(m.id) }));
  items.push(
    { groupe: "Actions", titre: modeFocus ? "Quitter le mode focus" : "Mode focus", sous: "priorités du jour", cle: "F", faire: basculerFocus },
    { groupe: "Actions", titre: document.documentElement.dataset.theme === "clair" ? "Thème sombre" : "Thème clair", cle: "T", faire: basculerTheme },
    { groupe: "Actions", titre: document.documentElement.classList.contains("prive") ? "Quitter le mode discret" : "Mode discret", sous: "masquer montants, mails, chiffres", cle: "D", faire: basculerDiscret },
    ...MODES_ACCUEIL.map((m) => ({ groupe: "Actions", titre: "Accueil : mode " + m.nom.toLowerCase(), sous: m.aide || "selon l'heure", faire: () => { if (courant !== "nexus") aller("nexus"); choisirMode(m.id); } })),
    { groupe: "Actions", titre: "Bilans", sous: "jour, mois, trimestre, année, dates choisies", faire: ouvrirBilans },
    { groupe: "Actions", titre: "Personnaliser l'accueil", sous: "cartes, ordre, taille", faire: () => { if (courant !== "nexus") aller("nexus"); if (!studioOuvert) basculerStudio(); } },
    { groupe: "Actions", titre: document.documentElement.classList.contains("texte-grand") ? "Texte de taille normale" : "Texte plus grand", sous: "accessibilité, gardé sur cet appareil", faire: basculerTexte },
    { groupe: "Actions", titre: "Centre de notifications", sous: "envois récents, non lus, état", faire: ouvrirNotifs },
    { groupe: "Actions", titre: "Frise de vie", sous: "fait et prévu, tous modules", faire: () => { aller("chronos"); setTimeout(() => montrer("frise")?.scrollIntoView({ block: "start" }), 60); } },
    { groupe: "Actions", titre: "Vue semaine", sous: "agenda, échéances, budget, sport", cle: "S", faire: allerSemaine },
    { groupe: "Actions", titre: "Nouvelle tâche", sous: "avec une échéance", cle: "N", faire: nouvelleTache },
    { groupe: "Actions", titre: "Nouvel événement", sous: "dans l'agenda Google", faire: nouvelEvenement },
    { groupe: "Actions", titre: "Planifier la journée", sous: "poser des tâches sur les créneaux libres", faire: () => { aller("chronos"); setTimeout(() => montrerSel(".grille-plan")?.scrollIntoView({ block: "center" }), 60); } },
    { groupe: "Actions", titre: "Actualiser les données", cle: "R", faire: () => $("rafraichir").click() },
    { groupe: "Actions", titre: notifsActives() ? "Réactiver les notifications" : "Activer les notifications", sous: "iPhone et PC", faire: activerNotifs },
    { groupe: "Actions", titre: "Santé du système", sous: libelleSante(bilanSante()), cle: "H", faire: ouvrirSante },
    { groupe: "Actions", titre: "Règles et automatisations", sous: "signaux et suggestions dans Attention, sans IA", faire: ouvrirRegles },
    { groupe: "Actions", titre: "Registre des intégrations", sous: "sources, autorisations, état, limites, coût", faire: ouvrirIntegrations },
    { groupe: "Actions", titre: "Sauvegarder cet appareil", sous: "exporter ou restaurer les données gardées ici", faire: ouvrirIntegrations },
    { groupe: "Actions", titre: "Paramètres", sous: "apparence, accueil, notifications, données", faire: ouvrirParametres },
    { groupe: "Actions", titre: "Calculs", sous: "formules de PLOUTOS et ARÈS, avec exemples", faire: ouvrirCalculs },
    { groupe: "Actions", titre: document.documentElement.classList.contains("rail-replie") ? "Déplier le menu" : "Replier le menu", sous: "menu latéral, sur PC", cle: "[", faire: basculerRail },
    { groupe: "Actions", titre: "Raccourcis clavier", cle: "?", faire: ouvrirAide },
    { groupe: "Actions", titre: "Verrouiller la console", faire: () => $("verrouiller").click() });
  for (const t of d.hermes.taches) items.push({ groupe: "Tâches", titre: t.titre, sous: t.quand || "sans échéance", c: t.retard ? "var(--alerte)" : "var(--hermes)", faire: () => ouvrirLien(t.lien) });
  for (const m of d.hermes.mails) items.push({ groupe: "Mails", titre: m.objet, sous: m.de + " · " + quand(m.date), c: "var(--hermes)", faire: () => ouvrirLien(m.lien) });
  for (const e of [...d.chronos.aujourdhui.map((x) => ({ ...x, jour: "Aujourd'hui" })), ...d.chronos.bientot])
    items.push({ groupe: "Agenda", titre: e.titre, sous: e.jour + " · " + e.horaire, c: "var(--chronos)", faire: () => aller("chronos") });
  for (const a of articles(d).slice(0, 40)) items.push({ groupe: "Actualité", titre: a.titre, sous: a.source, c: "var(--pheme)", faire: () => ouvrirLien(a.lien) });
  return items;
}
function filtrerPalette() {
  const q = sansAccent($("palette-saisie").value).split(/\s+/).filter(Boolean);
  let items = elementsPalette();
  if (q.length) items = items.filter((x) => { const t = sansAccent(x.titre + " " + (x.sous || "") + " " + x.groupe); return q.every((m) => t.includes(m)); });
  else { const rec = recentsPalette(items); items = [...rec, ...items.filter((x) => x.groupe === "Modules" || x.groupe === "Actions" || x.groupe === "Tâches")]; }
  const brut = $("palette-saisie").value.trim();
  if (brut) items.push({ groupe: "Créer", titre: "Nouvelle tâche : « " + brut + " »", sous: "sans échéance", c: "var(--hermes)", faire: () => ajouterTache(brut, "") });
  palette.choix = items.slice(0, 60); palette.actif = 0;
  dessinerPalette();
}
function dessinerPalette() {
  const ul = $("palette-liste"), enfants = [];
  let groupe = "";
  palette.choix.forEach((x, i) => {
    if (x.groupe !== groupe) { groupe = x.groupe; enfants.push(el("li", { class: "palette-groupe", role: "presentation" }, groupe)); }
    enfants.push(el("li", {
      class: "palette-choix", role: "option", id: "choix-" + i, "aria-selected": String(i === palette.actif), style: x.c ? "--c:" + x.c : null,
      onmousemove: () => { if (palette.actif !== i) { palette.actif = i; marquerPalette(); } },
      onclick: () => validerPalette(i),
    }, el("span", { class: "losange" }), el("span", { class: "principal" }, x.titre, x.sous ? el("span", { class: "secondaire" }, x.sous) : null),
      x.cle ? el("kbd", null, x.cle) : el("span")));
  });
  if (!palette.choix.length) enfants.push(el("li", { class: "palette-vide" }, "Rien ne correspond."));
  ul.replaceChildren(...enfants);
  marquerPalette();
}
function marquerPalette() {
  $("palette-liste").querySelectorAll(".palette-choix").forEach((li) => li.setAttribute("aria-selected", String(li.id === "choix-" + palette.actif)));
  $("palette-saisie").setAttribute("aria-activedescendant", palette.choix.length ? "choix-" + palette.actif : "");
  $("choix-" + palette.actif)?.scrollIntoView({ block: "nearest" });
}
function ouvrirPalette() {
  if (!donnees) return;
  palette.retour = document.activeElement;
  $("palette").hidden = false;
  $("palette-saisie").value = "";
  filtrerPalette();
  $("palette-saisie").focus();
}
function fermerPalette() {
  $("palette").hidden = true;
  palette.retour?.focus?.({ preventScroll: true });
  // Sans élément où revenir (body), le champ caché garderait le focus et bloquerait les raccourcis.
  if ($("palette").contains(document.activeElement)) document.activeElement.blur();
}
function validerPalette(i) {
  const x = palette.choix[i];
  if (!x) return;
  noterRecent(x);
  fermerPalette();
  x.faire();
}
/* Santé du système (touche H) : les points de contrôle publiés par le tableau de bord, plus l'âge des
   données vu d'ici (si le tableau de bord lui-même ne tourne plus, c'est la seule chose qui le montre). */
function bilanSante() {
  const s = donnees.sante || { points: [] };
  const f = fraicheur();
  const donneesPoint = { nom: "Fraîcheur des données", etat: f.etat, detail: f.detail, date: donnees.maj };
  const points = [donneesPoint, ...s.points];
  const ordre = { panne: 0, alerte: 1, ok: 2 };
  points.sort((a, b) => ordre[a.etat] - ordre[b.etat]);
  return { etat: points[0].etat, points, connu: !!donnees.sante };
}
function libelleSante(b) {
  const n = (e) => b.points.filter((p) => p.etat === e).length;
  return b.etat === "ok" ? "tout fonctionne" : [n("panne") && n("panne") + " en panne", n("alerte") && n("alerte") + " à surveiller"].filter(Boolean).join(", ");
}
function majSante() {
  const b = bilanSante();
  $("voyant-sante").className = "voyant " + b.etat;
  const n = b.points.filter((p) => p.etat === b.etat).length;
  $("libelle-sante").textContent = b.etat === "ok" ? "Système OK" : "Système : " + n + (b.etat === "panne" ? " en panne" : " à surveiller");
  $("bouton-sante").title = "Santé du système (H)";
}
/* Registre des intégrations (spec 13.4) : chaque source de NEXUS, ce qu'elle autorise, sa fréquence, ses limites,
   son coût, ses données, et son état tel que connu au dernier passage. Ce qui n'est pas connu est dit « inconnu ». */
function pointSante(d, nom) { return ((d.sante && d.sante.points) || []).find((p) => p.nom === nom) || null; }
function dernierImport(cle) { const b = lireJson(cle, null); return b && b.imports && b.imports.length ? b.imports[b.imports.length - 1].importe : null; }
function registreIntegrations(d) {
  const maj = d.maj || null, sp = (n) => pointSante(d, n);
  const etatSante = (p) => (p ? [p.etat, p.detail] : ["inconnu", "pas de point de santé à ce passage"]);
  const pl = window.Ploutos && window.Ploutos._etat ? window.Ploutos._etat() : null;
  const plImports = pl && pl.etat ? pl.etat.imports : null;
  const meteo = lireJson("nexus-meteo-cache", null), m = d.macro, ce = d.calendrier_eco;
  const flux = d.pheme || [], fluxKo = flux.filter((b) => b.erreur).length;
  return [
    { nom: "Google (Gmail et Agenda)", type: "API OAuth", comptes: "1 compte (principal), espace perso", autorisations: "Gmail : lecture, libellés, brouillons ; Agenda : lecture (+ création d'événements après nouvelle autorisation)",
      synchro: maj, frequence: "toutes les 2 h de 7 h à 23 h", etat: etatSante(sp("Google (Gmail et agenda)")), version: "Gmail API v1, Calendar API v3", limites: "quotas Google, jeton à renouveler si révoqué", cout: "gratuit", donnees: "mails, envoyés, événements, invités" },
    { nom: "Claude (Anthropic)", type: "API", comptes: "clé de l'organisation", autorisations: "HERMÈS seulement : briefing, brouillons de réponse", synchro: null, frequence: "briefing en semaine à 7 h, brouillons à la demande",
      etat: etatSante(sp("Briefing du matin")), version: "Haiku", limites: "aucune IA hors HERMÈS", cout: "quelques centimes par mois", donnees: "texte des mails envoyés pour le briefing et les brouillons" },
    { nom: "Hevy", type: "API (clé)", comptes: "1 compte Hevy Pro", autorisations: "lecture des séances et des modèles d'exercices", synchro: d.ares ? maj : null, frequence: "à chaque passage",
      etat: !d.ares ? ["inconnu", "non connecté (secret HEVY_API_KEY absent)"] : d.ares.erreur ? ["alerte", "n'a pas répondu au dernier passage"] : ["ok", "séances lues"], version: "API v1", limites: "réservée à Hevy Pro", cout: "abonnement Hevy Pro", donnees: "séances, exercices, séries, muscles" },
    { nom: "Garmin", type: "import de fichier", comptes: "export manuel", autorisations: "aucune (fichier choisi par toi)", synchro: dernierImport("nexus-ares-recup"), frequence: "à la main",
      etat: dernierImport("nexus-ares-recup") ? ["ok", "dernier import sur cet appareil"] : ["inconnu", "aucun import sur cet appareil"], version: "CSV / JSON d'export", limites: "pas d'API ouverte utilisée", cout: "gratuit", donnees: "sommeil, FC repos, VFC, pas, activités" },
    { nom: "MyFitnessPal", type: "import de fichier", comptes: "export manuel", autorisations: "aucune", synchro: dernierImport("nexus-ares-nutrition"), frequence: "à la main",
      etat: dernierImport("nexus-ares-nutrition") ? ["ok", "dernier import sur cet appareil"] : ["inconnu", "aucun import sur cet appareil"], version: "CSV d'export", limites: "pas d'API publique", cout: "export réservé à Premium", donnees: "calories, protéines, glucides, lipides" },
    { nom: "Banques (relevés)", type: "import de fichier", comptes: plImports ? new Set(plImports.map((i) => i.banque)).size + " banque(s)" : "coffre PLOUTOS fermé", autorisations: "aucune (fichier choisi par toi)",
      synchro: plImports && plImports.length ? plImports.map((i) => i.t).sort().at(-1) : null, frequence: "à la main", etat: plImports ? (plImports.length ? ["ok", plImports.length + " import(s)"] : ["inconnu", "aucun import"]) : ["inconnu", "ouvre PLOUTOS pour le savoir"],
      version: "CSV / Excel", limites: "pas d'agrégateur bancaire (inscriptions fermées)", cout: "gratuit", donnees: "opérations, soldes" },
    { nom: "Flux RSS (FT, Le Monde, BBC)", type: "RSS", comptes: "aucun (articles FT ouverts avec ton abonnement)", autorisations: "titres et liens publics", synchro: maj, frequence: "à chaque passage",
      etat: !flux.length ? ["inconnu", "aucun flux"] : fluxKo === flux.length ? ["panne", "aucun flux n'a répondu"] : fluxKo ? ["alerte", fluxKo + " flux en panne"] : ["ok", flux.length + " flux lus"], version: "RSS 2.0", limites: "titres seulement, jamais le contenu", cout: "gratuit", donnees: "titres, liens, dates" },
    { nom: "Eurostat (calendrier)", type: "iCalendar", comptes: "aucun", autorisations: "public", synchro: ce ? maj : null, frequence: "à chaque passage", etat: !ce ? ["inconnu", "pas encore publié"] : ce.erreur ? ["alerte", "n'a pas répondu"] : ["ok", ce.evenements.length + " publications"],
      version: "eventsIcal", limites: "dates et intitulés seulement", cout: "gratuit", donnees: "calendrier des publications" },
    { nom: "Eurostat et BCE (indicateurs)", type: "API publique", comptes: "aucun", autorisations: "public", synchro: m ? maj : null, frequence: "à chaque passage",
      etat: !m ? ["inconnu", "pas encore publié"] : m.indicateurs.some((i) => i.erreur) ? ["alerte", m.indicateurs.filter((i) => i.erreur).length + " indicateur(s) en panne"] : ["ok", m.indicateurs.length + " indicateurs"], version: "Eurostat JSON-stat 2.0, BCE SDMX (CSV)", limites: "pas de PMI ni d'INSEE / FRED (clé)", cout: "gratuit", donnees: "inflation, PIB, chômage, taux, change" },
    { nom: "Open-Meteo", type: "API publique (depuis le navigateur)", comptes: "aucun", autorisations: "ville choisie sur cet appareil, coordonnées arrondies", synchro: meteo ? new Date(meteo.t).toISOString() : null, frequence: "cache de 30 min",
      etat: meteo ? ["ok", "dernière lecture sur cet appareil"] : ["inconnu", "aucune ville choisie ou pas encore lue"], version: "v1 forecast", limites: "usage non commercial", cout: "gratuit", donnees: "météo du jour et prévisions" },
    { nom: "GitHub (Actions, Pages, coffre)", type: "plateforme", comptes: "1 compte", autorisations: "jetons à portée limitée (Pages, Actions, coffre PLOUTOS)", synchro: maj, frequence: "déclenché toutes les 2 h par cron-job.org",
      etat: etatSante(sp("Rythme des mises à jour") || sp("Workflows GitHub")), version: "REST API 2022-11-28", limites: "expiration des jetons à surveiller (Santé)", cout: "gratuit", donnees: "données chiffrées, coffre chiffré, documents chiffrés" },
    { nom: "Notifications Web Push", type: "Web Push (VAPID)", comptes: "appareils abonnés", autorisations: "autorisation du navigateur", synchro: maj, frequence: "envoyées pendant les passages, 7 h à 22 h",
      etat: etatSante(sp("Notifications")), version: "RFC 8291", limites: "iPhone : depuis l'icône d'accueil seulement", cout: "gratuit", donnees: "rappels courts" },
  ];
}
function ouvrirIntegrations() {
  const d = donnees, mots = { ok: "OK", alerte: "À SURVEILLER", panne: "EN PANNE", inconnu: "INCONNU" };
  const r = registreIntegrations(d);
  $("integrations-corps").replaceChildren(el("div", { class: "ir-table" }, el("table", null,
    el("thead", null, el("tr", null, ["Intégration", "État", "Dernière synchro", "Fréquence", "Autorisations", "Données", "Limites", "Coût"].map((h) => el("th", null, h)))),
    el("tbody", null, r.map((x) => el("tr", { class: x.etat[0] },
      el("td", null, el("b", null, x.nom), el("small", null, x.type + " · " + x.comptes + (x.version ? " · " + x.version : ""))),
      el("td", null, el("span", { class: "ir-etat" }, mots[x.etat[0]] || x.etat[0]), el("small", null, x.etat[1])),
      el("td", null, x.synchro ? quand(x.synchro) : "inconnue"), el("td", null, x.frequence), el("td", null, x.autorisations), el("td", null, x.donnees), el("td", null, x.limites), el("td", null, x.cout)))))),
    sectionVerite(), sectionSauvegarde());
  $("fenetre-integrations").hidden = false; $("integrations-fermer").focus();
}
function fermerIntegrations() { $("fenetre-integrations").hidden = true; }
/* Sources de vérité (spec 11.9) : qui fait autorité pour chaque type de donnée, et ce que NEXUS y ajoute.
   NEXUS n'écrit jamais dans une source quand une annotation gardée chez lui suffit. */
const SOURCES_VERITE = [
  ["Mails", "Gmail", "libellés et archivage demandés par toi ; tâches tirées des mails, suivi « En attente de », espaces perso / pro gardés dans NEXUS"],
  ["Événements externes", "Google Agenda", "aucune écriture sans ton clic (création seulement après nouvelle autorisation) ; préparation, scénarios et trajets gardés dans NEXUS"],
  ["Entraînements saisis", "Hevy", "lecture seule ; objectifs, planning, cycles, correction exercice → muscle gardés dans NEXUS"],
  ["Nutrition", "MyFitnessPal (export)", "lecture d'un fichier ; objectifs datés gardés dans NEXUS"],
  ["Sommeil, FC, pas", "Garmin (export)", "lecture d'un fichier ; aucune valeur recalculée à la place de Garmin"],
  ["Opérations financières", "Banques (relevés importés)", "jamais modifiées ; catégories, justifications, budgets, crédits et documents gardés dans le coffre PLOUTOS chiffré"],
  ["Indicateurs et calendrier économiques", "Eurostat, BCE", "lecture seule ; révisions repérées et gardées par NEXUS"],
  ["Actualités", "Flux RSS des éditeurs", "titres et liens seulement ; veille, suivis et bibliothèque gardés dans NEXUS"],
  ["Préférences, associations, entités propres", "NEXUS", "tâches manuelles, projets, engagements, contacts, routines, règles : NEXUS fait autorité"],
];
function sectionVerite() {
  return el("details", { class: "ir-verite" }, el("summary", null, "Sources de vérité : qui fait autorité"),
    el("div", { class: "ir-table" }, el("table", null, el("thead", null, el("tr", null, ["Donnée", "Fait autorité", "Ce que NEXUS ajoute, et où"].map((h) => el("th", null, h)))),
      el("tbody", null, SOURCES_VERITE.map(([a, b2, c]) => el("tr", null, el("td", null, a), el("td", { class: "ir-autorite" }, b2), el("td", null, c)))))));
}
/* Règles et automatisations (spec 11.8). Moteur déterministe dans regles-moteur.js ; ici, les faits lus dans les
   modules et l'affichage. Une règle ne fait qu'afficher (signal) ou proposer (suggestion) : rien n'est envoyé, créé
   ni modifié sans un clic. Prefs : nexus-regles (règles), nexus-regles-etat (sorties montrées, écartées, reportées),
   nexus-regles-journal (200 dernières entrées). */
const lireRegles = () => lireJson("nexus-regles", null) || NexusRegles.DEFAUT.map((r) => ({ ...r, conditions: r.conditions.map((c) => ({ ...c })) }));
function faitsRegles(d) {
  const f = {}, faites = lireFaites(), jourFr = (iso) => fmtJour.format(new Date(iso.slice(0, 10) + "T12:00:00"));
  f["tache-echeance"] = d.hermes.taches.filter((t) => t.echeance && !faites[t.id]).map((t) => ({ cle: t.id + "|" + t.echeance, texte: t.titre,
    origine: "HERMÈS · échéance " + jourFr(t.echeance), module: "hermes", champs: { titre: t.titre, jours: joursEntre(t.echeance), importante: estImportante(t), espace: espaceTache(t) || "" } }));
  const cal = window.Ploutos && window.Ploutos.calendrier ? window.Ploutos.calendrier(45) : null, ech = window.Ploutos && window.Ploutos.echeances ? window.Ploutos.echeances(45) : null;
  f["finance-echeance"] = [...(cal || []).map((x) => ({ date: x.date, titre: x.titre, nature: { confirme: "confirmée", calcule: "calculée", rappel: "rappel", estime: "estimée" }[x.nature] || x.nature })),
    ...(ech || []).map((x) => ({ date: x.date, titre: x.tiers, nature: "estimée" }))].map((x) => ({ cle: x.date + "|" + x.titre, texte: x.titre, origine: "PLOUTOS · " + x.nature + " · " + jourFr(x.date),
    module: "ploutos", champs: { titre: x.titre, jours: joursEntre(x.date), nature: x.nature } }));
  f["seance-importee"] = d.ares && !d.ares.erreur && d.ares.journal ? d.ares.journal.seances.map((x) => ({ cle: x.id || x.date + "|" + x.titre, texte: x.titre + " · " + x.minutes + " min",
    origine: "ARÈS · Hevy · " + jourFr(x.date), module: "ares", champs: { titre: x.titre, age: -joursEntre(x.date), minutes: x.minutes } })) : [];
  f["donnee-obsolete"] = registreIntegrations(d).map((x) => ({ cle: x.nom + "|" + (x.synchro || "jamais"), texte: x.nom + " : dernière synchro " + (x.synchro ? quand(x.synchro) : "inconnue"),
    origine: "NEXUS · registre des intégrations", module: "nexus", champs: { nom: x.nom, heures: x.synchro ? Math.floor((Date.now() - Date.parse(x.synchro)) / 36e5) : null, etat: x.etat[0] } }));
  f["mail-sans-reponse"] = ((d.hermes.envoyes || {}).fils || []).filter((x) => !x.repondu).map((x) => ({ cle: x.fil, texte: "Sans réponse : " + x.objet + " (" + x.a + ")",
    origine: "HERMÈS · envoyé " + jourFr(x.envoye), module: "hermes", champs: { a: x.a, objet: x.objet, jours: -joursEntre(jourParis(new Date(x.envoye))) } }));
  f["evenement-agenda"] = [...d.chronos.aujourdhui, ...d.chronos.bientot].filter((e) => e.date).map((e) => ({ cle: (e.debut || e.date) + "|" + e.titre, texte: e.titre + (e.horaire ? " · " + e.horaire : ""),
    origine: "CHRONOS · Google Agenda · " + jourFr(e.date), module: "chronos", champs: { titre: e.titre, jours: joursEntre(e.date), participants: (e.participants || []).length } }));
  f["publication-eco"] = (d.calendrier_eco && !d.calendrier_eco.erreur ? d.calendrier_eco.evenements : []).map((e) => ({ cle: e.date + "|" + e.titre, texte: e.titre,
    origine: "PHÉMÈ · " + (d.calendrier_eco.source || "Eurostat") + " · " + jourFr(e.date), module: "pheme", champs: { titre: e.titre, jours: joursEntre(e.date), principal: !!e.principal } }));
  const pos = window.Ploutos && window.Ploutos.positions ? window.Ploutos.positions() : null;
  f["position-ploutos"] = (pos || []).filter((a) => !a.veille).map((a) => ({ cle: a.id, texte: "Suivre l'actualité de " + a.nom + " dans la veille PHÉMÈ ?", origine: "PLOUTOS · actif suivi",
    module: "ploutos", champs: { nom: a.nom, type: a.type }, appliquer: () => { aller("ploutos"); setTimeout(() => window.Ploutos.suivreActif(a.id), 60); } }));
  // Ce qui n'a pas pu être lu sur cet appareil (affiché dans la fenêtre des règles).
  f._indisponibles = { "finance-echeance": cal ? null : "coffre PLOUTOS fermé sur cet appareil", "position-ploutos": pos ? null : "coffre PLOUTOS fermé sur cet appareil",
    "seance-importee": d.ares && !d.ares.erreur && d.ares.journal ? null : "journal Hevy non disponible", "mail-sans-reponse": d.hermes.envoyes ? null : "mails envoyés non disponibles",
    "publication-eco": d.calendrier_eco && !d.calendrier_eco.erreur ? null : "calendrier économique non disponible" };
  return f;
}
let derniersFaits = null;
/** Évalue les règles, garde l'état et le journal, renvoie les sorties (avec leurs faits pour les actions). */
function sortiesRegles(d) {
  if (!window.NexusRegles) return [];
  const faits = derniersFaits = faitsRegles(d), regles = lireRegles();
  const r = NexusRegles.evaluer(regles, faits, lireJson("nexus-regles-etat", {}), Date.now());
  garderJson("nexus-regles-etat", NexusRegles.nettoyer(r.etat, Date.now()));
  if (r.journal.length) garderJson("nexus-regles-journal", [...lireJson("nexus-regles-journal", []), ...r.journal].slice(-200));
  return r.sorties.map((s) => ({ ...s, fait: faits[s.declencheur].find((x) => x.cle === s.cle) }));
}
function marquerSortie(s, quoi) {
  const jusqua = quoi === "reporte" ? new Date(Date.now() + 864e5).toISOString() : undefined;
  garderJson("nexus-regles-etat", NexusRegles.marquer(lireJson("nexus-regles-etat", {}), s.regle, s.cle, quoi, Date.now(), jusqua));
  const mots = { ecarte: "écarté par toi", reporte: "reporté à demain par toi", applique: "suggestion ouverte par toi" };
  garderJson("nexus-regles-journal", [...lireJson("nexus-regles-journal", []), { t: new Date().toISOString(), regle: s.regle, nom: s.nom, cle: s.cle, texte: s.texte, quoi: mots[quoi] }].slice(-200));
}
function actionsSortie(s) {
  const b = (texte, fn, titre) => el("button", { type: "button", class: "nt-lien nx-sig-action", title: titre || "", onclick: fn }, texte);
  return el("span", { class: "rg-actions" },
    s.type === "suggestion" && s.fait && s.fait.appliquer ? b("Ouvrir", () => { marquerSortie(s, "applique"); s.fait.appliquer(); }, "Ouvre la proposition : rien n'est créé sans ta validation") : null,
    b("Demain", () => { marquerSortie(s, "reporte"); rendre(); }, "Reporter de 24 h"),
    b("Écarter", () => { marquerSortie(s, "ecarte"); rendre(); avis("Écarté. Il ne reviendra pas tant que la donnée ne change pas."); }));
}
function ouvrirRegles() { dessinerRegles(); $("fenetre-regles").hidden = false; $("regles-fermer").focus(); }
function fermerRegles() { $("fenetre-regles").hidden = true; }
let regleEditee = null;
function dessinerRegles() {
  const R = NexusRegles, regles = lireRegles();
  if (!derniersFaits) derniersFaits = faitsRegles(donnees);
  const garder = (l) => { garderJson("nexus-regles", l); dessinerRegles(); rendre(); };
  const sorties = sortiesRegles(donnees);
  const lignes = regles.map((r, i) => {
    const n = (derniersFaits[r.declencheur] || []).filter((f) => R.correspond(r, f)).length, ind = derniersFaits._indisponibles[r.declencheur];
    const montrees = sorties.filter((s) => s.regle === r.id).length;
    return el("li", { class: "rg-regle" + (r.actif ? "" : " inactive") },
      el("label", { class: "rg-inter" }, el("input", { type: "checkbox", checked: r.actif, "aria-label": "Activer « " + r.nom + " »",
        onchange: (e) => { const l = lireRegles(); l[i].actif = e.target.checked; garder(l); } }), el("span", null, r.actif ? "Active" : "Inactive")),
      el("div", { class: "rg-t" }, el("b", null, r.nom), el("small", null, R.decrire(r)),
        el("small", { class: "rg-etat" }, ind ? "Non évaluable ici : " + ind + "." : n + " fait" + (n > 1 ? "s" : "") + " correspond" + (n > 1 ? "ent" : "") + " maintenant" + (r.actif ? ", " + montrees + " affiché" + (montrees > 1 ? "s" : "") + " dans Attention" : "") + ".")),
      el("button", { type: "button", class: "nt-lien", onclick: () => { regleEditee = JSON.parse(JSON.stringify(r)); dessinerRegles(); } }, "Modifier"),
      el("button", { type: "button", class: "nt-lien", onclick: () => { const l = lireRegles(); l.splice(i, 1); garder(l); avis("Règle supprimée."); } }, "Supprimer"));
  });
  const journal = lireJson("nexus-regles-journal", []).slice(-30).reverse();
  $("regles-corps").replaceChildren(
    el("p", { class: "rg-note" }, "Une règle lit les données déjà présentes dans NEXUS et ne fait qu'afficher un signal ou une suggestion dans Attention, sur l'accueil. Rien n'est envoyé, créé ni modifié sans ton clic, et une règle ne peut pas en déclencher une autre."),
    el("ul", { class: "rg-liste" }, lignes.length ? lignes : el("li", { class: "nt-vide" }, "Aucune règle.")),
    el("div", { class: "rg-boutons" }, el("button", { type: "button", class: "nt-btn", onclick: () => { regleEditee = { id: "r" + Date.now().toString(36), nom: "", declencheur: "tache-echeance", conditions: [], action: "signal", delaiHeures: 0, actif: true, neuve: true }; dessinerRegles(); } }, "Nouvelle règle"),
      el("button", { type: "button", class: "nt-lien", onclick: () => { if (!confirmerRemise()) return; localStorage.removeItem("nexus-regles"); dessinerRegles(); rendre(); } }, "Revenir aux règles d'exemple")),
    regleEditee ? editeurRegle(regleEditee, (r) => { const l = lireRegles(), i = l.findIndex((x) => x.id === r.id); delete r.neuve; if (i >= 0) l[i] = r; else l.push(r); regleEditee = null; garder(l); avis("Règle enregistrée."); }) : null,
    el("h3", { class: "rg-h" }, "Historique"),
    journal.length ? el("ul", { class: "rg-journal" }, journal.map((j) => el("li", null, el("span", { class: "rg-quand" }, quand(j.t)), el("span", null, el("b", null, j.quoi), " · " + j.texte), el("small", null, j.nom))))
      : el("div", { class: "nt-vide" }, "Rien pour l'instant."));
}
let remiseDemandee = 0;
function confirmerRemise() { if (Date.now() - remiseDemandee < 5000) return true; remiseDemandee = Date.now(); avis("Tes règles seront remplacées par les exemples. Clique à nouveau pour confirmer."); return false; }
function editeurRegle(r, enregistrer) {
  const R = NexusRegles, dec = () => R.DECLENCHEURS[r.declencheur];
  const redessiner = () => dessinerRegles();
  const ligneCond = (c, i) => {
    const ch = dec().champs[c.champ] || Object.values(dec().champs)[0];
    return el("div", { class: "rg-cond" },
      el("select", { "aria-label": "Champ", onchange: (e) => { c.champ = e.target.value; c.op = R.OPERATEURS_PAR_TYPE[dec().champs[c.champ][1]][0]; c.valeur = ""; redessiner(); } },
        Object.entries(dec().champs).map(([k, v]) => el("option", { value: k, selected: k === c.champ }, v[0]))),
      el("select", { "aria-label": "Opérateur", onchange: (e) => { c.op = e.target.value; } }, R.OPERATEURS_PAR_TYPE[ch[1]].map((o) => el("option", { value: o, selected: o === c.op }, R.OPERATEURS[o][0]))),
      ch[1] === "oui-non" ? el("select", { "aria-label": "Valeur", onchange: (e) => { c.valeur = e.target.value; } }, ["oui", "non"].map((v) => el("option", { value: v, selected: c.valeur === v }, v)))
        : el("input", { type: ch[1] === "nombre" ? "number" : "text", value: c.valeur, "aria-label": "Valeur", oninput: (e) => { c.valeur = e.target.value; } }),
      el("button", { type: "button", class: "nt-lien", onclick: () => { r.conditions.splice(i, 1); redessiner(); } }, "Retirer"));
  };
  const apercu = () => { const n = (derniersFaits[r.declencheur] || []).filter((f) => R.verifier({ ...r, nom: r.nom || "x" }).length === 0 && R.correspond(r, f)); return n; };
  const ap = apercu();
  return el("form", { class: "rg-editeur", "aria-label": "Modifier la règle", onsubmit: (e) => { e.preventDefault(); const p = R.verifier(r); if (p.length) return avis("À corriger : " + p.join(", ") + ".", true); enregistrer(r); } },
    el("label", null, "Nom", el("input", { type: "text", value: r.nom, maxlength: 80, required: true, oninput: (e) => { r.nom = e.target.value; } })),
    el("label", null, "Déclencheur", el("select", { onchange: (e) => { r.declencheur = e.target.value; r.conditions = []; if (!dec().actions.includes(r.action)) r.action = dec().actions[0]; redessiner(); } },
      Object.entries(R.DECLENCHEURS).map(([k, v]) => el("option", { value: k, selected: k === r.declencheur }, v.module + " · " + v.nom)))),
    el("fieldset", null, el("legend", null, "Conditions (toutes doivent être vraies)"), r.conditions.map(ligneCond),
      el("button", { type: "button", class: "nt-lien", onclick: () => { const k = Object.keys(dec().champs)[0]; r.conditions.push({ champ: k, op: R.OPERATEURS_PAR_TYPE[dec().champs[k][1]][0], valeur: "" }); redessiner(); } }, "Ajouter une condition")),
    el("label", null, "Action", el("select", { onchange: (e) => { r.action = e.target.value; } }, dec().actions.map((a) => el("option", { value: a, selected: a === r.action }, R.ACTIONS[a])))),
    el("label", null, "Attendre avant d'afficher (heures, 0 = tout de suite)", el("input", { type: "number", min: 0, max: 720, value: r.delaiHeures || 0, oninput: (e) => { r.delaiHeures = Math.max(0, +e.target.value || 0); } })),
    el("p", { class: "rg-apercu" }, derniersFaits._indisponibles[r.declencheur] ? "Aperçu non disponible : " + derniersFaits._indisponibles[r.declencheur] + "."
      : "Aperçu avec les données actuelles : " + ap.length + " fait" + (ap.length > 1 ? "s" : "") + (ap.length ? " (" + ap.slice(0, 3).map((f) => f.texte).join(" ; ") + (ap.length > 3 ? "…" : "") + ")" : "") + ".",
      " ", el("button", { type: "button", class: "nt-lien", onclick: redessiner }, "Recalculer")),
    el("div", { class: "rg-boutons" }, el("button", { type: "submit", class: "nt-btn" }, "Enregistrer"), el("button", { type: "button", class: "nt-lien", onclick: () => { regleEditee = null; redessiner(); } }, "Annuler")));
}
/* Sauvegarde et restauration de cet appareil (spec 14.5) : tout ce que la console garde ici (préférences nexus-*,
   routines, scénarios, contacts, imports ARÈS…). Le coffre PLOUTOS a ses propres copies chiffrées. Avant toute
   restauration : vérification du fichier (format, empreinte), aperçu clé par clé, et copie de l'état actuel. */
const CLES_PASSAGERES = new Set(["nexus-demarre", "nexus-meteo-cache", "nexus-demande-passage"]);
const clesAppareil = () => Object.keys(localStorage).filter((k) => k.startsWith("nexus-") && !CLES_PASSAGERES.has(k)).sort();
async function empreinte(texte) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte)))].map((x) => x.toString(16).padStart(2, "0")).join(""); }
async function paquetSauvegarde() {
  const cles = {};
  for (const k of clesAppareil()) cles[k] = localStorage.getItem(k);
  const contenu = JSON.stringify(cles);
  return { format: "nexus-appareil", version: 1, exporte: new Date().toISOString(), nombre: Object.keys(cles).length, empreinte: await empreinte(contenu), cles };
}
function telechargerJson(objet, nom) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(objet, null, 1)], { type: "application/json" }));
  const a = el("a", { href: url, download: nom }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function exporterAppareil(prefixe = "nexus-sauvegarde") {
  const p = await paquetSauvegarde();
  telechargerJson(p, prefixe + "-" + jourParis(new Date()) + ".json");
  return p;
}
/** Vérifie un fichier de sauvegarde ; renvoie { erreur } ou { paquet, apercu: [{ cle, etat: nouveau | remplace | identique }] }. */
async function verifierSauvegarde(texte) {
  let p;
  try { p = JSON.parse(texte); } catch { return { erreur: "Fichier illisible : ce n'est pas du JSON." }; }
  if (!p || p.format !== "nexus-appareil" || !p.cles || typeof p.cles !== "object") return { erreur: "Ce fichier n'est pas une sauvegarde de la console NEXUS." };
  if (p.version !== 1) return { erreur: "Version de sauvegarde inconnue (" + p.version + ")." };
  if (await empreinte(JSON.stringify(p.cles)) !== p.empreinte) return { erreur: "Empreinte invalide : le fichier a été modifié ou abîmé. Rien n'est restauré." };
  const invalides = Object.entries(p.cles).filter(([k, v]) => !k.startsWith("nexus-") || typeof v !== "string");
  if (invalides.length) return { erreur: "Clés inattendues dans le fichier : " + invalides.map(([k]) => k).slice(0, 3).join(", ") + "." };
  const apercu = Object.entries(p.cles).map(([cle, v]) => ({ cle, etat: localStorage.getItem(cle) == null ? "nouveau" : localStorage.getItem(cle) === v ? "identique" : "remplace" }));
  return { paquet: p, apercu };
}
let restauration = null;
function sectionSauvegarde() {
  const zone = el("div", { class: "sv-zone" });
  const dessinerZone = () => {
    if (!restauration) return zone.replaceChildren();
    if (restauration.erreur) return zone.replaceChildren(el("div", { class: "nt-attention" }, el("span", { class: "titre" }, icone("alerte", ""), "Restauration impossible"), el("span", { class: "texte" }, restauration.erreur)));
    const n = (e) => restauration.apercu.filter((x) => x.etat === e).length;
    zone.replaceChildren(el("div", { class: "sv-apercu" },
      el("p", null, "Sauvegarde du " + fmtJour.format(new Date(restauration.paquet.exporte)) + " · " + restauration.paquet.nombre + " éléments · empreinte vérifiée."),
      el("p", null, n("remplace") + " remplacé(s), " + n("nouveau") + " nouveau(x), " + n("identique") + " identique(s). Les éléments absents du fichier restent tels quels."),
      el("ul", { class: "dp-protegees" }, restauration.apercu.filter((x) => x.etat !== "identique").slice(0, 40).map((x) => el("li", null, x.cle + " · " + (x.etat === "nouveau" ? "nouveau" : "remplacé")))),
      el("div", { class: "sc-btns" },
        el("button", { type: "button", class: "nt-btn", onclick: async () => {
          await exporterAppareil("nexus-avant-restauration");   // retour arrière : l'état actuel est d'abord téléchargé
          for (const [k, v] of Object.entries(restauration.paquet.cles)) localStorage.setItem(k, v);
          const ok = Object.entries(restauration.paquet.cles).every(([k, v]) => localStorage.getItem(k) === v);
          restauration = null; avis(ok ? "Restauré et vérifié. Rechargement…" : "Restauration incomplète : recharge et réessaie.", !ok);
          if (ok) setTimeout(() => location.reload(), 900);
        } }, "Restaurer (copie de l'état actuel téléchargée d'abord)"),
        el("button", { type: "button", class: "nt-lien", onclick: () => { restauration = null; dessinerZone(); } }, "Annuler"))));
  };
  const fichier = el("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (!f) return; restauration = await verifierSauvegarde(await f.text()); dessinerZone(); e.target.value = ""; } });
  dessinerZone();
  return el("section", { class: "sv-sauvegarde" },
    el("h3", { class: "sous-titre", "data-sauvegarde": "" }, "Sauvegarde de cet appareil"),
    el("p", { class: "dp-note" }, clesAppareil().length + " éléments gardés dans ce navigateur (routines, scénarios, contacts, suivis, imports ARÈS, réglages…). Le fichier exporté est en clair : garde-le en lieu sûr. Le coffre PLOUTOS n'est pas dedans : il a ses propres copies chiffrées."),
    el("div", { class: "sc-btns" },
      el("button", { type: "button", class: "nt-btn", onclick: async () => { const p = await exporterAppareil(); avis(p.nombre + " éléments exportés."); } }, "Exporter"),
      el("button", { type: "button", class: "nt-btn", onclick: () => fichier.click() }, "Restaurer depuis un fichier…"), fichier),
    zone,
    el("details", { class: "dp-details" }, el("summary", null, "Comment restaurer"),
      el("ol", { class: "sv-doc" }, el("li", null, "Ouvre la console sur l'appareil à restaurer, puis ce registre (Ctrl K, « Registre des intégrations »)."),
        el("li", null, "« Restaurer depuis un fichier… » : choisis la sauvegarde. Le format et l'empreinte SHA-256 sont vérifiés ; un fichier modifié est refusé."),
        el("li", null, "Relis l'aperçu, puis restaure. L'état actuel est d'abord téléchargé (nexus-avant-restauration-…) : pour revenir en arrière, restaure ce fichier."),
        el("li", null, "Après le rechargement, chaque élément restauré a été relu et comparé au fichier."))));
}
function ouvrirSante() {
  const b = bilanSante();
  const mots = { ok: "OK", alerte: "À SURVEILLER", panne: "EN PANNE" };
  $("sante-liste").replaceChildren(...b.points.map((p) => el("li", { class: p.etat },
    (p.lien ? (...x) => lien(p.lien, ...x) : (...x) => el("div", ...x))({ class: "rangee" },
      el("span", { class: "losange plein" }),
      el("span", { class: "principal" }, el("strong", null, p.nom), el("span", { class: "secondaire" }, p.detail)),
      el("span", { class: "temps" }, mots[p.etat], p.date ? el("br") : null, p.date ? quand(p.date) : null)))));
  $("sante-pied").textContent = b.connu ? "Mis à jour à chaque passage du tableau de bord (prévu toutes les 2 heures de 7 h à 23 h, et à l'ouverture de la console si les données ont plus de 2 h). Un point avec lien ouvre le passage sur GitHub."
    : "Le détail arrivera au prochain passage du tableau de bord.";
  $("sante-pied").append(" ", el("button", { type: "button", class: "nt-lien", onclick: () => { fermerSante(); ouvrirIntegrations(); } }, "Registre des intégrations"));
  $("fenetre-sante").hidden = false; $("sante-fermer").focus();
}
function fermerSante() { $("fenetre-sante").hidden = true; }
/* Version iPhone : feuille d'actions (bouton ⋯), gestes de balayage sur les lignes (droite : fait ou
   archiver ; gauche : +1 jour ou en faire une tâche), bouton + flottant, tirer vers le bas pour actualiser. */
function feuille(titre, actions) {
  const fermer = () => voile.remove();
  const voile = el("div", { class: "feuille-voile", onclick: (ev) => { if (ev.target === voile) fermer(); } },
    el("div", { class: "feuille", role: "dialog", "aria-modal": "true", "aria-label": titre },
      el("div", { class: "titre-feuille" }, titre),
      actions.filter(Boolean).map((a) => a.lien ? lien(a.lien, { onclick: fermer }, a.texte)
        : el("button", { type: "button", class: a.danger ? "danger" : "", onclick: () => { fermer(); a.faire(); } }, a.texte)),
      el("button", { class: "annuler-feuille", type: "button", onclick: fermer }, "Fermer")));
  document.body.append(voile);
}
function feuilleTache(t) {
  feuille(t.titre, [
    { texte: "✓  Fait", faire: () => { const b = document.querySelector(`.rangee.tache[data-tache="${t.id}"] button.case`); if (b) b.click(); } },
    { texte: "+1 jour", faire: () => repousser(t, 1) },
    { texte: "+1 semaine", faire: () => repousser(t, 7) },
    { texte: "Modifier le titre ou l'échéance", faire: () => ouvrirEdition(t) },
    { texte: "Détails (durée, catégorie, statut, récurrence, historique)", faire: () => ouvrirDetailsTache(t) },
    { texte: estImportante(t) ? "☆  Retirer l'importance" : "★  Marquer importante", faire: () => basculerImportante(t) },
    { texte: "Planifier aujourd'hui (CHRONOS)", faire: () => { tachePlanifiee = t.id; aller("chronos"); setTimeout(() => montrerSel(".grille-plan")?.scrollIntoView({ block: "center" }), 60); } },
    t.lien ? { texte: "Ouvrir le mail", lien: t.lien } : null,
  ]);
}
function feuilleMail(m) {
  const suivi = Object.values(lireAjoutees()).some((t) => t.mail === m.id);
  feuille(m.de + " · " + m.objet, [
    { texte: "Ouvrir dans Gmail", lien: m.lien },
    { texte: "Brouillon de réponse", faire: () => ouvrirBrouillon(m) },
    { texte: "Ajouter à l'agenda", faire: () => ouvrirAgendaMail(m) },
    suivi ? null : { texte: "En faire une tâche", faire: () => agirMail(m, "tache") },
    m.non_lu ? { texte: "Marquer comme lu", faire: () => agirMail(m, "lu") } : null,
    { texte: "Archiver", faire: () => agirMail(m, "archiver"), danger: true },
  ]);
}
function gesteSur(r, sens) {
  if (r.dataset.tache) {
    const t = donnees.hermes.taches.find((x) => x.id === r.dataset.tache);
    if (!t) return;
    if (sens === "droite") r.querySelector("button.case")?.click(); else repousser(t, 1);
  } else if (r.dataset.mail) {
    const m = donnees.hermes.mails.find((x) => x.id === r.dataset.mail);
    if (!m) return;
    if (sens === "droite") agirMail(m, "archiver");
    else if (!Object.values(lireAjoutees()).some((t) => t.mail === m.id)) agirMail(m, "tache");
    else avis("Ce mail est déjà une tâche.", true);
  }
}
function preparerTactile() {
  const vue = $("vue");
  let r = null, x0 = 0, y0 = 0, dx = 0, glisse = false, bloquerClic = 0;
  const libelles = (ligne, sens) => ligne.dataset.tache ? (sens === "droite" ? ["FAIT", "var(--ploutos)"] : ["+1 JOUR", "var(--ambre)"])
    : (sens === "droite" ? ["ARCHIVER", "var(--alerte)"] : ["TÂCHE", "var(--hermes)"]);
  const remettre = () => {
    if (!r) return;
    r.style.transform = ""; const li = r.parentElement;
    if (li) { delete li.dataset.geste; li.classList.remove("geste-pret"); li.style.removeProperty("--geste"); }
  };
  vue.addEventListener("touchstart", (ev) => {
    const ligne = ev.target.closest(".rangee.tache[data-tache], .rangee.mail[data-mail]");
    if (!ligne || !ligne.dataset.tache && !ligne.dataset.mail || ev.touches.length > 1 || ev.target.closest("input, select, form, .plus-actions")) { r = null; return; }
    if (!matchMedia("(max-width: 760px)").matches) { r = null; return; }
    r = ligne; x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; dx = 0; glisse = false;
  }, { passive: true });
  vue.addEventListener("touchmove", (ev) => {
    if (!r) return;
    const t = ev.touches[0], ddx = t.clientX - x0, ddy = t.clientY - y0;
    if (!glisse) {
      if (Math.abs(ddy) > 10 && Math.abs(ddy) > Math.abs(ddx)) { r = null; return; }
      if (Math.abs(ddx) < 12) return;
      glisse = true;
    }
    dx = Math.max(-150, Math.min(150, ddx));
    const sens = dx > 0 ? "droite" : "gauche", [texte, teinte] = libelles(r, sens), li = r.parentElement;
    r.style.transform = `translateX(${dx}px)`;
    li.dataset.geste = sens; li.dataset.libelle = texte; li.style.setProperty("--geste", teinte);
    li.classList.toggle("geste-pret", Math.abs(dx) > 96);
  }, { passive: true });
  const fin = () => {
    if (!r) return;
    const ligne = r, fait = glisse && Math.abs(dx) > 96, sens = dx > 0 ? "droite" : "gauche";
    if (glisse) bloquerClic = Date.now();
    remettre(); r = null; glisse = false;
    if (fait) gesteSur(ligne, sens);
  };
  vue.addEventListener("touchend", fin); vue.addEventListener("touchcancel", () => { remettre(); r = null; });
  // Un balayage ne doit pas ouvrir le lien de la ligne.
  vue.addEventListener("click", (ev) => { if (ev.isTrusted && Date.now() - bloquerClic < 400 && ev.target.closest(".rangee")) { ev.preventDefault(); ev.stopPropagation(); } }, true);

  // Tirer vers le bas, en haut de la page, pour actualiser (l'appli installée n'a pas ce geste d'elle-même).
  let yTirer = null, tire = 0;
  addEventListener("touchstart", (ev) => { yTirer = scrollY <= 0 && !ev.target.closest(".feuille, .fenetre, .rangee") ? ev.touches[0].clientY : null; tire = 0; }, { passive: true });
  addEventListener("touchmove", (ev) => {
    if (yTirer == null) return;
    tire = Math.max(0, ev.touches[0].clientY - yTirer);
    $("tirer").style.transform = `translate(-50%, ${Math.min(tire, 110) - 60}px)`;
    $("tirer").textContent = tire > 90 ? "RELÂCHE POUR ACTUALISER" : "TIRE POUR ACTUALISER";
  }, { passive: true });
  addEventListener("touchend", () => {
    if (yTirer == null) return;
    $("tirer").style.transform = "";
    if (tire > 90) $("rafraichir").click();
    yTirer = null;
  });
  // Bouton + : actions rapides, à portée de pouce (créer, puis réglages du moment).
  $("fab").onclick = () => {
    const mode = lirePref("nexus-mode", "auto"), prive = document.documentElement.classList.contains("prive");
    const suivant = { auto: "matin", matin: "journee", journee: "soir", soir: "auto" }[mode] || "auto";
    feuille("Actions rapides", [
      { texte: "Nouvelle tâche", faire: nouvelleTache },
      { texte: "Nouvel événement", faire: nouvelEvenement },
      { texte: "Planifier la journée", faire: () => { aller("chronos"); setTimeout(() => montrerSel(".grille-plan")?.scrollIntoView({ block: "center" }), 60); } },
      { texte: "Accueil : mode " + MODES_ACCUEIL.find((m) => m.id === suivant).nom.toLowerCase(), faire: () => { if (courant !== "nexus") aller("nexus"); choisirMode(suivant); } },
      { texte: prive ? "Quitter le mode discret" : "Mode discret", faire: basculerDiscret },
      { texte: "Actualiser les données", faire: () => $("rafraichir").click() },
    ]);
  };
}
function ouvrirAide() { $("aide-clavier").hidden = false; $("aide-fermer").focus(); }
function fermerAide() { $("aide-clavier").hidden = true; }

function preparerClavier() {
  const saisie = $("palette-saisie");
  saisie.oninput = filtrerPalette;
  saisie.onkeydown = (ev) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      const n = palette.choix.length;
      if (n) { palette.actif = (palette.actif + (ev.key === "ArrowDown" ? 1 : -1) + n) % n; marquerPalette(); }
    } else if (ev.key === "Enter") { ev.preventDefault(); validerPalette(palette.actif); }
    else if (ev.key === "Escape") { ev.preventDefault(); fermerPalette(); }
  };
  $("palette").onclick = (ev) => { if (ev.target === $("palette")) fermerPalette(); };
  $("aide-clavier").onclick = (ev) => { if (ev.target === $("aide-clavier")) fermerAide(); };
  $("aide-fermer").onclick = fermerAide;
  $("ouvrir-palette").onclick = ouvrirPalette;
  $("bouton-focus").onclick = basculerFocus;
  $("bouton-theme").onclick = basculerTheme;
  $("bouton-prive").onclick = basculerDiscret;
  appliquerDiscret(lirePref("nexus-prive", "0") === "1");
  document.documentElement.classList.toggle("texte-grand", lirePref("nexus-texte", "normal") === "grand");
  $("bouton-aide").onclick = ouvrirAide;
  $("bouton-parametres").onclick = ouvrirParametres;
  $("bouton-rail").onclick = basculerRail;
  appliquerRail(lirePref("nexus-rail", "deplie") === "replie");
  $("bouton-sante").onclick = ouvrirSante;
  $("sante-fermer").onclick = fermerSante;
  $("integrations-fermer").onclick = fermerIntegrations;
  $("regles-fermer").onclick = fermerRegles;
  $("fenetre-regles").onclick = (ev) => { if (ev.target === $("fenetre-regles")) fermerRegles(); };
  $("fenetre-integrations").onclick = (ev) => { if (ev.target === $("fenetre-integrations")) fermerIntegrations(); };
  $("fenetre-sante").onclick = (ev) => { if (ev.target === $("fenetre-sante")) fermerSante(); };
  $("bouton-notifs").onclick = ouvrirNotifs;
  $("notifs-fermer").onclick = fermerNotifs;
  $("bilans-fermer").onclick = fermerBilans;
  $("prep-fermer").onclick = fermerPreparation;
  $("fenetre-prep").onclick = (ev) => { if (ev.target === $("fenetre-prep")) fermerPreparation(); };
  $("fenetre-bilans").onclick = (ev) => { if (ev.target === $("fenetre-bilans")) fermerBilans(); };
  $("fenetre-notifs").onclick = (ev) => { if (ev.target === $("fenetre-notifs")) fermerNotifs(); };
  majBoutonNotifs();
  $("bouton-focus").setAttribute("aria-pressed", String(modeFocus));

  addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === "z" && !$("appli").hidden
        && !/^(input|select|textarea)$/i.test(document.activeElement?.tagName || "") && annulation.faire) {
      ev.preventDefault(); annuler(); return;
    }
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "k") {
      if ($("appli").hidden) return;
      ev.preventDefault();
      $("palette").hidden ? ouvrirPalette() : fermerPalette();
      return;
    }
    if ($("appli").hidden || !$("palette").hidden || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    if (!$("fenetre-notifs").hidden) { if (ev.key === "Escape") { ev.preventDefault(); fermerNotifs(); } return; }
    if (!$("fenetre-bilans").hidden) { if (ev.key === "Escape") { ev.preventDefault(); fermerBilans(); } return; }
    if (!$("fenetre-prep").hidden) { if (ev.key === "Escape") { ev.preventDefault(); fermerPreparation(); } return; }
    if (!$("fenetre-regles").hidden) { if (ev.key === "Escape") { ev.preventDefault(); if (regleEditee) { regleEditee = null; dessinerRegles(); } else fermerRegles(); } return; }
    if (!$("fenetre-integrations").hidden) { if (ev.key === "Escape") { ev.preventDefault(); fermerIntegrations(); } return; }
    if (!$("fenetre-sante").hidden) { if (ev.key === "Escape" || ev.key === "h" || ev.key === "H") { ev.preventDefault(); fermerSante(); } return; }
    if (!$("aide-clavier").hidden) { if (ev.key === "Escape" || ev.key === "?") { ev.preventDefault(); fermerAide(); } return; }
    if (/^(input|select|textarea)$/i.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable) return;
    if (document.querySelector(".pl-voile")) return;  // une fenêtre de PLOUTOS est ouverte
    const listes = courant !== "ploutos";  // PLOUTOS a ses propres listes et raccourcis
    const k = ev.key;
    let fait = true;
    if (k === "/") ouvrirPalette();
    else if (k === "?") ouvrirAide();
    else if (/^[1-9]$/.test(k) && MODULES[+k - 1]) aller(MODULES[+k - 1].id);
    else if (k === "f" || k === "F") basculerFocus();
    else if (k === "t" || k === "T") basculerTheme();
    else if (k === "d" || k === "D") basculerDiscret();
    else if (k === "r" || k === "R") $("rafraichir").click();
    else if (k === "n" || k === "N") nouvelleTache();
    else if (k === "s" || k === "S") allerSemaine();
    else if (k === "h" || k === "H") ouvrirSante();
    else if (k === "[") basculerRail();
    else if (k === "v" || k === "V") changerVueTaches();
    else if (listes && (k === "j" || k === "J" || k === "ArrowDown" && selection.index >= 0)) choisirLigne(selection.index + 1);
    else if (listes && (k === "k" || k === "K" || k === "ArrowUp" && selection.index >= 0)) choisirLigne(selection.index < 0 ? 0 : selection.index - 1);
    else if (listes && (k === "x" || k === "X")) cocherChoisie();
    else if (listes && (k === "p" || k === "P")) { const t = tacheChoisie(); t ? repousser(t, ev.shiftKey ? 7 : 1) : avis("Choisis d'abord une tâche avec J ou K.", true); }
    else if (listes && (k === "i" || k === "I")) { const t = tacheChoisie(); t ? basculerImportante(t) : avis("Choisis d'abord une tâche avec J ou K.", true); }
    else if (listes && (k === "m" || k === "M")) { const t = tacheChoisie(); t ? ouvrirEdition(t) : avis("Choisis d'abord une tâche avec J ou K.", true); }
    else if (listes && (k === "b" || k === "B")) agirMailChoisi("brouillon");
    else if (listes && (k === "c" || k === "C")) agirMailChoisi("agenda");
    else if (listes && (k === "a" || k === "A")) agirMailChoisi("tache");
    else if (listes && (k === "u" || k === "U")) agirMailChoisi("lu");
    else if (listes && (k === "e" || k === "E")) agirMailChoisi("archiver");
    else if (listes && k === "Enter" && selection.index >= 0 && !document.activeElement?.matches("a, button")) fait = ouvrirChoisie();
    else if (k === "Escape" && selection.index >= 0) { $("vue").querySelectorAll(".rangee.choisie").forEach((r) => r.classList.remove("choisie")); selection.index = -1; }
    else fait = false;
    if (fait) ev.preventDefault();
  });
}
appliquerTheme(lirePref("nexus-theme", "sombre"));

/* ---------- Démarrage ---------- */
function horloge() { const h = $("horloge"); if (h) h.textContent = fmtHeure.format(new Date()); }
async function sequenceDemarrage() {
  let deja = false;
  try { deja = sessionStorage.getItem("nexus-demarre") === "1"; sessionStorage.setItem("nexus-demarre", "1"); } catch {}
  if (CALME || deja) return;
  const lignes = ["> NEXUS // OLYMPE", "> déchiffrement ............ OK", "> HERMÈS ................... EN LIGNE",
    "> CHRONOS .................. EN LIGNE", "> PHÉMÈ .................... EN LIGNE", "> PLOUTOS .................. VEILLE", "> ARÈS ..................... " + (donnees.ares && !donnees.ares.erreur ? "EN LIGNE" : "NON CONNECTÉ"), "> bienvenue, " + donnees.prenom.toLowerCase()];
  const ecran = $("demarrage"), pre = $("journal-demarrage");
  ecran.hidden = false;
  for (const l of lignes) { pre.textContent += l + "\n"; await new Promise((r) => setTimeout(r, 140)); }
  await new Promise((r) => setTimeout(r, 250));
  ecran.classList.add("fini");
  setTimeout(() => { ecran.hidden = true; }, 500);
}
async function ouvrir(d) {
  donnees = appliquerFaites(d);
  $("verrou").hidden = true;
  $("appli").hidden = false;
  aller((location.hash || "#nexus").slice(1), true);
  if (!ouvrir.pret) { ouvrir.pret = true; preparerClavier(); preparerTactile(); if (!JARVIS_EN_PAUSE) preparerJarvis(); }
  demanderPassage(false);
  await sequenceDemarrage();
}
async function demarrer() {
  setInterval(horloge, 10000);
  setInterval(majPastilleEtTitre, 60000);
  requestAnimationFrame(boucle);
  if (DEMO) { $("verrouiller").hidden = true; return ouvrir(DEMO); }
  let paquet;
  try { paquet = await telecharger(); }
  catch { return montrerVerrou("Impossible de charger les données. Vérifie ta connexion puis recharge la page."); }
  paquetCourant = paquet;
  cle = await lireCle(paquet.sel);
  if (cle) {
    try { return await ouvrir(await dechiffrer(paquet, cle)); } catch { cle = null; await oublierCle(); }
  }
  montrerVerrou("");
  $("formulaire").onsubmit = async (ev) => {
    ev.preventDefault();
    message("Vérification…", false);
    try {
      const k = await deriver($("mdp").value, paquet);
      const d = await dechiffrer(paquet, k);
      const mdp = $("mdp").value;
      cle = k; await garderCle(paquet.sel, k); $("mdp").value = "";
      cleCoffreEnCours = preparerCleCoffre(mdp).catch(() => null);
      ouvrir(d);
    } catch { message("Mot de passe incorrect.", true); }
  };
}
function message(t, erreur) { $("message-verrou").textContent = t; $("message-verrou").classList.toggle("erreur", erreur); }
function montrerVerrou(t) { $("appli").hidden = true; $("verrou").hidden = false; message(t, !!t); $("mdp").focus(); }

/* ---------- Fraîcheur et mise à jour à la demande ----------
   GitHub ne lance pas toujours les passages planifiés (2 par jour au lieu de 9 en novembre 2026). La console
   demande donc elle-même un passage du tableau de bord (workflow tableau.yml, même jeton que les actions)
   quand on l'ouvre avec des données de plus de 2 h, ou sur Actualiser (R, tirer vers le bas) dès 10 min.
   Puis elle guette la nouvelle version publiée (passage + publication du site : 1 à 3 min). */
const AGE_AUTO_H = 2, AGE_MANUEL_H = 1 / 6, PAUSE_DEMANDES_MS = 5 * 6e4, GUET_MS = 20000, GUET_MAX_MS = 6 * 6e4;
const majEnCours = { depuis: 0, minuteur: null };
function fraicheur() {
  const age = (Date.now() - new Date(donnees.maj)) / 36e5, h = heureParis(new Date());
  // La nuit (23 h à 7 h), aucun passage n'est prévu : des données de la veille au soir sont normales.
  const etat = age > 12 ? "panne" : age > (h >= 7 && h < 23 ? 3 : 9) ? "alerte" : "ok";
  const detail = "Données de " + quand(donnees.maj) + (etat === "ok" ? "" : " (" + ilYa(donnees.maj) + ") : les passages planifiés sont en retard. "
    + (donnees.actions ? "Actualiser (R) en demande un tout de suite." : "Ajoute le jeton NEXUS_ACTIONS_TOKEN pour pouvoir en demander un."));
  return { age, etat, detail };
}
async function demanderPassage(manuel) {
  if (DEMO || !donnees?.actions || majEnCours.depuis) return;
  const age = (Date.now() - new Date(donnees.maj)) / 36e5;
  if (age < (manuel ? AGE_MANUEL_H : AGE_AUTO_H)) return;
  if (Date.now() - Number(lirePref("nexus-demande-passage", "0")) < PAUSE_DEMANDES_MS) { if (manuel) guetter(); return; }
  try {
    await lancerTache({}, "tableau.yml");
    garderPref("nexus-demande-passage", String(Date.now()));
    if (manuel) avis("Nouvelles données demandées : elles arrivent dans 1 à 3 minutes.");
    guetter();
  } catch (e) { if (manuel) avis(e instanceof TypeError ? "Pas de connexion. Réessaie." : e.message, true); }
}
function guetter() {
  if (majEnCours.depuis) return;
  majEnCours.depuis = Date.now(); etat();
  const fin = () => { clearTimeout(majEnCours.minuteur); majEnCours.depuis = 0; etat(); };
  const tour = async () => {
    try {
      const p = await telecharger();
      if (p.iv !== paquetCourant?.iv) {
        donnees = appliquerFaites(await dechiffrer(p, cle)); paquetCourant = p; fin(); rendre();
        avis("Données à jour (" + quand(donnees.maj) + ").");
        return;
      }
    } catch {}
    if (Date.now() - majEnCours.depuis > GUET_MAX_MS) { fin(); avis("Le passage prend plus de temps que prévu : les données arriveront au prochain affichage.", true); return; }
    majEnCours.minuteur = setTimeout(tour, GUET_MS);
  };
  majEnCours.minuteur = setTimeout(tour, GUET_MS);
}
async function recharger() {
  if (DEMO) return rendre();
  try { const p = await telecharger(); donnees = appliquerFaites(await dechiffrer(p, cle)); paquetCourant = p; rendre(); return true; }
  catch { location.reload(); return false; }
}
$("rafraichir").onclick = async () => { if (!navigator.onLine) return avis("Hors connexion : tu vois les données gardées sur l'appareil.", true); if (await recharger()) demanderPassage(true); };
/* Connectivité : bandeau discret quand le réseau tombe ; les données affichées restent celles gardées sur l'appareil. */
function majConnexion() {
  const hors = !navigator.onLine;
  document.documentElement.classList.toggle("sans-reseau", hors);
  $("hors-ligne").hidden = !hors;
  $("hors-ligne").textContent = hors ? "Hors connexion · données de " + (donnees ? quand(donnees.maj) : "la dernière visite") + " gardées sur l'appareil. Les actions reprendront avec le réseau." : "";
}
addEventListener("offline", () => { majConnexion(); });
addEventListener("online", () => { majConnexion(); avis("Connexion retrouvée."); if (donnees && !DEMO) recharger(); });
majConnexion();
$("verrouiller").onclick = async () => { await oublierCle(); location.reload(); };
addEventListener("hashchange", () => aller(location.hash.slice(1), true));
document.addEventListener("visibilitychange", async () => { if (!document.hidden && cle && await recharger()) demanderPassage(false); });
if (!DEMO && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
demarrer();
