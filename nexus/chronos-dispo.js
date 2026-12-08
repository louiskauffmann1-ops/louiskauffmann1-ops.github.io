/* CHRONOS : moteur de disponibilités et de conflits (spec 6.9, 6.10, 6.16). Déterministe, sans IA.
   Travaille en minutes de la journée, heure de Paris. Ne déplace et n'écrit jamais rien dans l'agenda :
   il propose des créneaux et signale des conflits, chacun avec la règle qui l'explique.
   Testé par tests/chronos-dispo.test.js. */
(function (racine) {
"use strict";
const D = {};
const FMT = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Date (AAAA-MM-JJ) et minute de la journée à Paris d'un instant. */
D.paris = function (instant) {
  const p = Object.fromEntries(FMT.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
};
const hm = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
D.hm = hm;
D.texteHeure = (min) => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
const jourSemaine = (date) => { const j = new Date(date + "T12:00:00Z").getUTCDay(); return j === 0 ? 7 : j; };  // 1 = lundi
D.jourSemaine = jourSemaine;
D.plusJours = (date, n) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

D.REGLES_DEFAUT = {
  pro: { jours: [1, 2, 3, 4, 5], de: "09:00", a: "18:00" },
  perso: { jours: [1, 2, 3, 4, 5, 6, 7], de: "08:00", a: "21:00" },
  marge: 15,                                   // minutes laissées libres avant et après chaque événement
  pause: { active: true, de: "12:30", a: "13:30" },
  protegees: [],                               // [{ nom, jours: [1..7], de, a }]
  limiteJour: 8,                               // heures d'événements au-delà desquelles une journée est signalée (0 = aucune)
};
D.regles = (r) => ({ ...D.REGLES_DEFAUT, ...(r || {}), pro: { ...D.REGLES_DEFAUT.pro, ...((r || {}).pro || {}) }, perso: { ...D.REGLES_DEFAUT.perso, ...((r || {}).perso || {}) },
  pause: { ...D.REGLES_DEFAUT.pause, ...((r || {}).pause || {}) }, protegees: ((r || {}).protegees || []).filter((p) => hm(p.de) != null && hm(p.a) != null) });

/** Clé stable d'un événement (pour lui associer un temps de déplacement). */
D.cle = (e) => (e.titre || "") + "|" + (e.debut || "");
/** Événements avec horaire, dédoublonnés, triés, découpés par jour de Paris. Les journées entières ne bloquent pas de créneau. */
D.evenements = function (liste) {
  const vus = new Set(), res = [];
  for (const e of liste || []) {
    if (!e || e.journee_entiere || !e.debut || !e.fin) continue;
    const k = D.cle(e);
    if (vus.has(k)) continue;
    vus.add(k);
    const a = D.paris(e.debut), b = D.paris(e.fin);
    if (+new Date(e.fin) <= +new Date(e.debut)) continue;
    // Un événement sur plusieurs jours est coupé à minuit.
    for (let d = a.date; d <= b.date; d = D.plusJours(d, 1)) {
      const de = d === a.date ? a.min : 0, fin = d === b.date ? b.min : 1440;
      if (fin > de) res.push({ cle: k, titre: e.titre || "Sans titre", date: d, de, a: fin, t: +new Date(e.debut) });
    }
  }
  return res.sort((x, y) => x.date.localeCompare(y.date) || x.de - y.de);
};
/** Temps de déplacement d'un événement : { minutes, source: "saisie" } ou null. Jamais inventé. */
const trajet = (trajets, cle) => { const t = trajets && trajets[cle]; return t && t.minutes > 0 ? t : null; };

/** Plages occupées d'une journée : événements élargis de la marge et du trajet aller, plus la pause et les plages protégées. */
D.occupe = function (date, evs, regles, trajets, { pause = true, protegees = true } = {}) {
  const r = D.regles(regles), j = jourSemaine(date), bloc = [];
  for (const e of evs) if (e.date === date) {
    const t = trajet(trajets, e.cle);
    bloc.push({ de: e.de - r.marge - (t ? t.minutes : 0), a: e.a + r.marge, motif: e.titre + (t ? " (avec " + t.minutes + " min de trajet)" : "") });
  }
  if (pause && r.pause.active) bloc.push({ de: hm(r.pause.de), a: hm(r.pause.a), motif: "pause" });
  if (protegees) for (const p of r.protegees) if (!p.jours || !p.jours.length || p.jours.includes(j)) bloc.push({ de: hm(p.de), a: hm(p.a), motif: "plage protégée « " + (p.nom || "sans nom") + " »" });
  return bloc.filter((b) => b.a > b.de).sort((x, y) => x.de - y.de);
};

/** Créneaux libres compatibles. options : duree (min), plage ("pro" | "perso"), depuis (instant), jours (nombre de jours),
 *  avant (AAAA-MM-JJ, échéance incluse), max (nombre de propositions). Une proposition par jour d'abord, puis les suivantes. */
D.chercher = function ({ evenements, regles, trajets, duree = 60, plage = "perso", depuis = Date.now(), jours = 7, avant = null, max = 5, pas = 15 }) {
  const r = D.regles(regles), p = r[plage] || r.perso, evs = D.evenements(evenements);
  const maintenant = D.paris(depuis);
  const parJour = [];
  for (let i = 0; i < jours; i++) {
    const date = D.plusJours(maintenant.date, i);
    if (avant && date > avant) break;
    if (!p.jours.includes(jourSemaine(date))) continue;
    let debut = hm(p.de), fin = hm(p.a);
    if (debut == null || fin == null || fin <= debut) continue;
    if (i === 0) debut = Math.max(debut, Math.ceil(maintenant.min / pas) * pas);
    const charge = evs.filter((e) => e.date === date).reduce((t, e) => t + e.a - e.de, 0);
    if (r.limiteJour > 0 && charge + duree > r.limiteJour * 60) continue;
    const libres = [];
    let curseur = debut;
    for (const b of D.occupe(date, evs, r, trajets)) {
      if (b.de - curseur >= duree) libres.push([curseur, b.de]);
      curseur = Math.max(curseur, Math.ceil(b.a / pas) * pas);
    }
    if (fin - curseur >= duree) libres.push([curseur, fin]);
    parJour.push(libres.filter(([a, b]) => b - a >= duree).map(([a, b]) => ({ date, de: a, a: a + duree, libreJusqua: b })));
  }
  const res = [];
  for (let rang = 0; res.length < max && parJour.some((l) => l.length > rang); rang++)
    for (const l of parJour) if (l[rang] && res.length < max) res.push(l[rang]);
  return res.sort((x, y) => x.date.localeCompare(y.date) || x.de - y.de);
};

/** Conflits détectés, chacun avec sa règle. Rien n'est déplacé. */
D.conflits = function ({ evenements, regles, trajets }) {
  const r = D.regles(regles), evs = D.evenements(evenements), res = [];
  const dates = [...new Set(evs.map((e) => e.date))];
  for (const date of dates) {
    const du = evs.filter((e) => e.date === date), j = jourSemaine(date);
    for (let i = 0; i < du.length; i++) for (let k = i + 1; k < du.length; k++) {
      const a = du[i], b = du[k];
      if (b.de < a.a && a.de < b.a) res.push({ type: "chevauchement", date, texte: `« ${a.titre} » et « ${b.titre} » se chevauchent (${D.texteHeure(Math.max(a.de, b.de))} – ${D.texteHeure(Math.min(a.a, b.a))})`, regle: "Deux événements avec horaire sur le même moment." });
    }
    for (let i = 0; i < du.length; i++) {
      const e = du[i], t = trajet(trajets, e.cle);
      if (!t) continue;
      const avantE = du.filter((x, k) => k !== i && x.a <= e.de).sort((x, y) => y.a - x.a)[0];
      if (avantE && e.de - avantE.a < t.minutes) res.push({ type: "trajet", date, texte: `Trajet pour « ${e.titre} » : ${t.minutes} min prévues, ${e.de - avantE.a} min après « ${avantE.titre} »`, regle: "Temps de déplacement saisi plus long que l'écart avec l'événement précédent." });
    }
    for (const p of r.protegees) if (!p.jours || !p.jours.length || p.jours.includes(j))
      for (const e of du) if (e.de < hm(p.a) && hm(p.de) < e.a) res.push({ type: "protegee", date, texte: `« ${e.titre} » empiète sur la plage protégée « ${p.nom || "sans nom"} » (${p.de} – ${p.a})`, regle: "Plage protégée configurée dans les règles." });
    const charge = du.reduce((t, e) => t + e.a - e.de, 0);
    if (r.limiteJour > 0 && charge > r.limiteJour * 60) res.push({ type: "limite", date, texte: `${Math.round(charge / 6) / 10} h d'événements, au-delà de la limite de ${r.limiteJour} h`.replace(".", ","), regle: "Limite d'heures par jour configurée dans les règles." });
  }
  return res;
};

/* ---------------------------------------------------------------- Scénarios de semaine (spec 6.15)
   Un scénario est une copie isolée : événements { id, titre, jour (1 = lundi), debut, fin (HH:MM), origine
   agenda | fictif | modele | tache, ref (clé de l'événement réel d'origine) }. Rien n'est jamais écrit dans l'agenda. */
/** Instant ISO d'une heure de Paris (gère l'heure d'été). */
D.isoParis = function (date, min) {
  const [a, m, j] = date.split("-").map(Number);
  for (const decalage of [60, 120]) {
    const t = Date.UTC(a, m - 1, j, 0, min) - decalage * 6e4, p = D.paris(t);
    if (p.date === date && p.min === min) return new Date(t).toISOString();
  }
  return new Date(Date.UTC(a, m - 1, j, 0, min) - 36e5).toISOString();
};
/** Copie des événements réels d'une semaine ({ lundi, evenements: [{ titre, debut, minutes }] }) dans un scénario. */
D.depuisSemaine = function (semaine) {
  if (!semaine || !semaine.lundi || !Array.isArray(semaine.evenements)) return [];
  return semaine.evenements.filter((e) => e.debut && e.minutes > 0).map((e, i) => {
    const p = D.paris(e.debut), jour = Math.round((new Date(p.date + "T12:00:00Z") - new Date(semaine.lundi + "T12:00:00Z")) / 864e5) + 1;
    const fin = Math.min(1440, p.min + e.minutes);
    return { id: "g" + i, titre: e.titre || "Sans titre", jour, debut: D.texteHeure(p.min), fin: D.texteHeure(fin === 1440 ? 1439 : fin), origine: "agenda", ref: (e.titre || "") + "|" + e.debut };
  }).filter((e) => e.jour >= 1 && e.jour <= 7);
};
/** Événements datés d'un scénario pour la semaine commençant `lundi`, au format du moteur de conflits. */
D.evenementsScenario = (sc, lundi) => (sc.evenements || []).filter((e) => hm(e.debut) != null && hm(e.fin) != null && hm(e.fin) > hm(e.debut)).map((e) => {
  const date = D.plusJours(lundi, e.jour - 1);
  return { titre: e.titre, debut: D.isoParis(date, hm(e.debut)), fin: D.isoParis(date, hm(e.fin)), journee_entiere: false };
});
/** Chiffres d'un scénario : heures totales et par jour, jour le plus chargé, conflits (avec leurs règles). */
D.analyser = function (sc, lundi, regles) {
  const evs = D.evenementsScenario(sc, lundi), parJour = [0, 0, 0, 0, 0, 0, 0];
  for (const e of sc.evenements || []) { const d = hm(e.fin) - hm(e.debut); if (d > 0 && e.jour >= 1 && e.jour <= 7) parJour[e.jour - 1] += d; }
  const total = parJour.reduce((a, b) => a + b, 0), max = Math.max(...parJour);
  return { minutes: total, parJour, jourMax: max ? parJour.indexOf(max) + 1 : null, minutesMax: max, conflits: D.conflits({ evenements: evs, regles, trajets: {} }), nombre: evs.length };
};
/** Écarts entre un scénario et l'agenda réel : ce qu'il faudrait faire à la main pour l'appliquer. */
D.ecarts = function (sc, reels) {
  const res = [], parRef = new Map((sc.evenements || []).filter((e) => e.ref).map((e) => [e.ref, e]));
  for (const r of reels) {
    const e = parRef.get(r.ref);
    if (!e) res.push({ type: "retirer", texte: `Retirer ou annuler « ${r.titre} » (jour ${r.jour}, ${r.debut})`, origine: r });
    else if (e.jour !== r.jour || e.debut !== r.debut || e.fin !== r.fin) res.push({ type: "deplacer", texte: `Déplacer « ${r.titre} » : ${r.debut}–${r.fin} jour ${r.jour} → ${e.debut}–${e.fin} jour ${e.jour}`, origine: r, cible: e });
  }
  for (const e of sc.evenements || []) if (!e.ref) res.push({ type: "ajouter", texte: `Ajouter « ${e.titre} » jour ${e.jour}, ${e.debut}–${e.fin}`, cible: e });
  return res;
};

if (typeof module !== "undefined" && module.exports) module.exports = D;
else racine.ChronosDispo = D;
})(typeof globalThis !== "undefined" ? globalThis : this);
