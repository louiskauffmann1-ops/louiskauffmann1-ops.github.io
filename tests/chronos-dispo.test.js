// Tests du moteur de disponibilités CHRONOS (node --test tests/). Événements fictifs, heure de Paris (UTC+1 en décembre).
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../nexus/chronos-dispo.js");
const ev = (titre, date, de, a) => ({ titre, debut: `${date}T${de}:00+01:00`, fin: `${date}T${a}:00+01:00`, journee_entiere: false });
const LUNDI = "2026-12-07";
const depuis = new Date("2026-12-07T08:00:00+01:00").getTime();

test("paris : date et minute locales, jour de semaine", () => {
  assert.deepEqual(D.paris("2026-12-07T23:30:00Z"), { date: "2026-12-08", min: 30 });
  assert.equal(D.jourSemaine(LUNDI), 1);
  assert.equal(D.jourSemaine("2026-12-13"), 7);
});

test("chercher : horaires pro, marge, pause, durée, une proposition par jour d'abord", () => {
  const evs = [ev("Réunion fictive", LUNDI, "09:00", "11:00"), ev("Point fictif", LUNDI, "14:00", "17:00")];
  const r = D.chercher({ evenements: evs, regles: {}, duree: 60, plage: "pro", depuis, jours: 2, max: 3 });
  // Lundi : 11:15 (marge 15) jusqu'à 12:30 (pause) ; puis 13:30–13:45 trop court ; 17:15–18:00 trop court. Mardi : 09:00.
  assert.deepEqual(r.map((c) => c.date + " " + D.texteHeure(c.de)), ["2026-12-07 11:15", "2026-12-08 09:00", "2026-12-08 13:30"]);
  // Le week-end n'est pas dans les horaires pro.
  const samedi = new Date("2026-12-12T08:00:00+01:00").getTime();
  assert.equal(D.chercher({ evenements: [], regles: {}, plage: "pro", depuis: samedi, jours: 2 }).length, 0);
  assert.ok(D.chercher({ evenements: [], regles: {}, plage: "perso", depuis: samedi, jours: 2 }).length > 0);
});

test("chercher : trajet, plage protégée, échéance, limite par jour, heure courante", () => {
  const regles = { protegees: [{ nom: "Sport", jours: [1], de: "18:00", a: "19:30" }], pause: { active: false } };
  const evs = [ev("Rendez-vous fictif", LUNDI, "11:00", "12:00")];
  const sans = D.chercher({ evenements: evs, regles, duree: 90, plage: "pro", depuis, jours: 1, max: 5 });
  assert.equal(D.texteHeure(sans[0].de), "09:00");
  const avec = D.chercher({ evenements: evs, regles, trajets: { [D.cle(evs[0])]: { minutes: 45, source: "saisie" } }, duree: 90, plage: "pro", depuis, jours: 1, max: 5 });
  assert.equal(D.texteHeure(avec[0].de), "12:15", "09:00–10:00 libre seulement 60 min avant marge + trajet");
  const soir = D.chercher({ evenements: [], regles, duree: 60, plage: "perso", depuis: new Date("2026-12-07T17:40:00+01:00").getTime(), jours: 1, max: 5 });
  assert.deepEqual(soir.map((c) => D.texteHeure(c.de)), ["19:30"]);
  assert.equal(D.chercher({ evenements: [], regles, plage: "perso", depuis, jours: 7, avant: "2026-12-08", max: 10 }).every((c) => c.date <= "2026-12-08"), true);
  const charge = [ev("Longue journée fictive", LUNDI, "08:00", "15:30")];
  assert.equal(D.chercher({ evenements: charge, regles: { limiteJour: 8 }, duree: 60, plage: "perso", depuis, jours: 1 }).length, 0);
});

test("conflits : chevauchement, trajet insuffisant, plage protégée, limite", () => {
  const a = ev("A fictif", LUNDI, "09:00", "10:30"), b = ev("B fictif", LUNDI, "10:00", "11:00"), c = ev("C fictif", LUNDI, "11:10", "12:00");
  const regles = { protegees: [{ nom: "Déjeuner", de: "11:30", a: "13:00" }], limiteJour: 2 };
  const res = D.conflits({ evenements: [a, b, c, a], regles, trajets: { [D.cle(c)]: { minutes: 30, source: "saisie" } } });
  const types = res.map((x) => x.type).sort();
  assert.deepEqual(types, ["chevauchement", "limite", "protegee", "trajet"]);
  assert.match(res.find((x) => x.type === "trajet").texte, /30 min prévues, 10 min après « B fictif »/);
  assert.ok(res.every((x) => x.regle));
  assert.deepEqual(D.conflits({ evenements: [{ titre: "Férié", journee_entiere: true, debut: LUNDI, fin: "2026-12-08" }], regles: {} }), []);
});

test("scénarios de semaine : copie de l'agenda, conflits, écarts à appliquer à la main, heure d'été", () => {
  assert.equal(D.isoParis("2026-12-08", 600), "2026-12-08T09:00:00.000Z");
  assert.equal(D.isoParis("2026-07-08", 600), "2026-07-08T08:00:00.000Z");
  const semaine = { lundi: LUNDI, evenements: [{ titre: "Réunion fictive", debut: "2026-12-08T10:00:00+01:00", minutes: 60 }, { titre: "Sport fictif", debut: "2026-12-10T18:30:00+01:00", minutes: 90 }] };
  const base = D.depuisSemaine(semaine);
  assert.deepEqual(base.map((e) => [e.jour, e.debut, e.fin]), [[2, "10:00", "11:00"], [4, "18:30", "20:00"]]);
  const sc = { evenements: base.map((e) => ({ ...e })) };
  sc.evenements[0].debut = "14:00"; sc.evenements[0].fin = "15:00";             // déplacé
  sc.evenements.splice(1, 1);                                                    // retiré
  sc.evenements.push({ id: "f1", titre: "Bloc fictif", jour: 2, debut: "14:30", fin: "16:00", origine: "fictif" });
  const a = D.analyser(sc, LUNDI, {});
  assert.equal(a.minutes, 150);
  assert.equal(a.jourMax, 2);
  assert.equal(a.conflits.filter((c) => c.type === "chevauchement").length, 1);
  const ecarts = D.ecarts(sc, base).map((x) => x.type).sort();
  assert.deepEqual(ecarts, ["ajouter", "deplacer", "retirer"]);
  assert.deepEqual(D.ecarts({ evenements: base }, base), []);
});
