const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../nexus/contacts-moteur.js");

const sources = {
  maintenant: "2026-12-07T14:00:00Z",
  mails: [
    { de: "Claire Martin", adresse: "Claire.Martin@acme.fr", objet: "Devis", date: "2026-12-06T09:00:00Z", lien: "https://mail.google.com/x" },
    { de: "Banque", adresse: "noreply@banque.fr", objet: "Relevé", date: "2026-12-05T09:00:00Z" },
    { de: "claire.martin@gmail.com", adresse: "claire.martin@gmail.com", objet: "Ce week-end", date: "2026-12-04T09:00:00Z" },
  ],
  envoyes: [{ a: "Claire Martin", a_adresse: "claire.martin@acme.fr", objet: "Re: Devis", envoye: "2026-12-06T10:00:00Z" }],
  evenements: [
    { titre: "Point devis", debut: "2026-12-09T10:00:00+01:00", participants: [{ nom: "Claire Martin", adresse: "claire.martin@acme.fr" }] },
    { titre: "Point devis", debut: "2026-12-09T10:00:00+01:00", participants: [{ nom: "Claire Martin", adresse: "claire.martin@acme.fr" }] },
    { titre: "Café", debut: "2026-12-02T08:00:00+01:00", participants: [{ nom: "Paul Durand", adresse: "paul@durand.io" }] },
  ],
  projets: [{ nom: "Refonte", contacts: "Claire Martin (Acme)" }],
  engagements: [{ texte: "Envoyer le devis", qui: "moi", personne: "Claire", adresse: "claire.martin@acme.fr" }],
  decisions: [{ titre: "Choix du prestataire", participants: "Paul Durand, moi" }],
};

test("annuaire : une adresse = un contact détecté, historique, rendez-vous, projets, engagements, dernière interaction", () => {
  const l = C.annuaire(sources, null);
  const claire = l.find((c) => c.id === "d:claire.martin@acme.fr");
  assert.equal(claire.fiche, false);
  assert.equal(claire.nom, "Claire Martin");
  assert.equal(claire.echanges.length, 2);
  assert.equal(claire.rendezVous.length, 1, "rendez-vous en double compté une fois");
  assert.equal(claire.rendezVous[0].aVenir, true);
  assert.equal(claire.projets.length, 1);
  assert.equal(claire.engagements.length, 1);
  assert.equal(claire.derniere.genre, "envoyé", "un rendez-vous à venir n'est pas une interaction passée");
  assert.equal(claire.indice, "acme.fr");
  const perso = l.find((c) => c.id === "d:claire.martin@gmail.com");
  assert.equal(perso.nom, "claire.martin", "nom tiré de l'adresse quand l'en-tête n'en donne pas");
  assert.equal(perso.indice, null, "pas d'entreprise devinée sur une messagerie grand public");
  const paul = l.find((c) => c.nom === "Paul Durand");
  assert.equal(paul.decisions.length, 1);
  assert.equal(paul.derniere.genre, "rendez-vous");
  assert.equal(l[0].id, claire.id, "trié par dernière interaction");
});

test("doublons proposés, jamais fusionnés d'office ; refus mémorisé ; espaces différents bloquent", () => {
  let store = { fiches: [] };
  let l = C.annuaire(sources, store);
  let d = C.doublons(l, store);
  assert.equal(d.length, 1);
  assert.equal(d[0].raison, "même identifiant avant @");
  assert.equal(C.annuaire(sources, store).length, l.length, "rien n'a bougé");
  // Espaces différents : fusion refusée.
  const a = l.find((c) => c.id === "d:claire.martin@acme.fr"), b = l.find((c) => c.id === "d:claire.martin@gmail.com");
  let r = C.enregistrer(store, a, { espace: "pro" }, "2026-12-07T14:00:00Z"); store = r.store;
  r = C.enregistrer(store, b, { espace: "perso" }, "2026-12-07T14:01:00Z"); store = r.store;
  l = C.annuaire(sources, store); d = C.doublons(l, store);
  assert.match(d[0].bloque, /Espaces différents/);
  assert.throws(() => C.fusionner(store, d[0].a, d[0].b));
  // « Ce ne sont pas les mêmes » : la paire n'est plus proposée.
  store.pasDoublons = [C.clePaire(d[0].a.id, d[0].b.id)];
  assert.equal(C.doublons(C.annuaire(sources, store), store).length, 0);
});

test("fusion contrôlée puis séparation : retour exact à l'état d'avant", () => {
  let store = { fiches: [] };
  const l = C.annuaire(sources, store), a = l.find((c) => c.id === "d:claire.martin@acme.fr"), b = l.find((c) => c.id === "d:claire.martin@gmail.com");
  let r = C.enregistrer(store, a, { entreprise: "Acme", notes: "Rencontrée au salon" }, "2026-12-07T14:00:00Z"); store = r.store;
  const a2 = C.annuaire(sources, store).find((c) => c.id === r.id);
  store = C.fusionner(store, a2, b, "2026-12-07T15:00:00Z");
  const apres = C.annuaire(sources, store);
  const f = apres.find((c) => c.adresses.length === 2);
  assert.equal(f.nom, "Claire Martin"); assert.equal(f.entreprise, "Acme");
  assert.equal(f.echanges.length, 3, "historique des deux adresses");
  assert.equal(apres.length, l.length - 1);
  store = C.separer(store, f.id);
  const retour = C.annuaire(sources, store);
  assert.equal(retour.length, l.length);
  assert.equal(retour.find((c) => c.id === r.id).notes, "Rencontrée au salon");
  assert.ok(retour.some((c) => c.id === "d:claire.martin@gmail.com"), "le contact détecté redevient détecté");
});

test("fiche manuelle : adresses nettoyées, espace limité à perso / pro, adresse ignorée", () => {
  let { store, id } = C.enregistrer({}, { fiche: false, nom: "Léa", adresses: [] }, { nom: "Léa Petit", adresses: [" Lea@Exemple.org ", "pas une adresse"], espace: "autre" }, "2026-12-07T14:00:00Z");
  const f = store.fiches.find((x) => x.id === id);
  assert.deepEqual(f.adresses, ["lea@exemple.org"]); assert.equal(f.espace, "");
  store.ignorees = ["noreply@banque.fr"];
  assert.ok(!C.annuaire(sources, store).some((c) => c.adresses.includes("noreply@banque.fr")));
});
