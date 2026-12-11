// Tests de la console NEXUS dans un vrai navigateur (Playwright), avec des données fictives (mode démo).
// Lancer : node --test tests/*.test.js   (Playwright et Chromium doivent être installés).
// Vérifie que la page s'ouvre sans erreur, que les raccourcis historiques répondent, et l'indicateur de fraîcheur.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

let playwright;
try { playwright = require("playwright"); } catch { playwright = null; }

const RACINE = path.join(__dirname, "..", "nexus");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };

// L'horloge de la page est simulée : on attend côté Node, avec de vraies minuteries.
async function attendre(page, condition, delai = 15000) {
  const fin = Date.now() + delai;
  while (Date.now() < fin) {
    if (await page.evaluate(condition)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Condition jamais remplie : " + condition);
}

function serveur() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const chemin = path.join(RACINE, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html");
      if (!chemin.startsWith(RACINE) || !fs.existsSync(chemin) || fs.statSync(chemin).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(chemin)] || "application/octet-stream" });
      fs.createReadStream(chemin).pipe(res);
    }).listen(0, "127.0.0.1", () => ok(s));
  });
}

// Lundi 7 décembre 2026, 15 h à Paris (14 h UTC). Données publiées il y a 5 h : au-delà du seuil de jour (3 h).
const MAINTENANT = "2026-12-07T14:00:00Z";
function donnees(maj = "2026-12-07T10:00+01:00") {
  const semaines = [0, 1, 2, 3, 4, 5].map((k) => ({ lundi: `2026-11-${String(2 + 7 * k).padStart(2, "0")}`, faites: k, ajoutees: k + 1 }));
  return {
    prenom: "Louis", maj, aujourdhui: "lundi 7 décembre",
    briefing: { date: "2026-12-07", titre: "lundi 7 décembre", en_bref: "Journée d'exemple.", priorites: ["Tâche d'exemple"], mails: [], attention: [] },
    hermes: {
      non_lus: 1,
      mails: [
        { id: "m1", de: "Expéditeur fictif", objet: "Objet d'exemple", date: "2026-12-07T09:00:00+00:00", non_lu: true, libelles: ["Perso"], lien: "https://mail.google.com/mail/u/0/#all/m1" },
        { id: "m2", de: "Autre expéditeur", objet: "Deuxième objet", date: "2026-12-06T09:00:00+00:00", non_lu: false, libelles: [], lien: "https://mail.google.com/mail/u/0/#all/m2" },
      ],
      taches: [
        { id: "t1", titre: "Tâche en retard", quand: "hier", echeance: "2026-12-06", retard: true, lien: null, manuelle: true },
        { id: "t2", titre: "Tâche sans date", quand: "", echeance: "", retard: false, lien: null, manuelle: true },
      ],
      bilan: { semaines, faites_total: 15, delai_moyen: 2.5, en_retard: 1, expirees_semaine: 0, plus_ancienne: { titre: "Tâche sans date", depuis: 3 } },
    },
    chronos: {
      aujourdhui: [{ titre: "Rendez-vous fictif", jour: "lun. 7 déc.", date: "2026-12-07", horaire: "16:00 – 17:00", lieu: "", debut: "2026-12-07T16:00:00+01:00", fin: "2026-12-07T17:00:00+01:00", journee_entiere: false }],
      heures_occupees: 1, conflits: [],
      bientot: [{ titre: "Événement fictif", jour: "mar. 8 déc.", date: "2026-12-08", horaire: "10:00 – 11:00", lieu: "", debut: "2026-12-08T10:00:00+01:00", fin: "2026-12-08T11:00:00+01:00", journee_entiere: false }],
    },
    pheme: [{ source: "Financial Times", rubrique: "À la une", articles: [{ titre: "Titre fictif", lien: "https://example.com/a", date: "2026-12-07T08:00+00:00", resume: "" }], erreur: false }],
    ares: null,
    ploutos: { point_budget: "mar. 5 janv.", point_budget_date: "2027-01-05", aujourdhui: false, coffre: null },
    jarvis: null, actions: null, notifications: null,
    sante: { etat: "ok", points: [{ nom: "Google (Gmail et agenda)", etat: "ok", detail: "2 mails", lien: null, date: null }] },
  };
}

test("console : ouverture, raccourcis et fraîcheur", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], versGitHub = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) versGitHub.push(r.url()); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((d) => { window.NEXUS_DEMO = d; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");

    // Pastille de fraîcheur : données de 5 h en pleine journée = à surveiller.
    await page.waitForSelector("#puce-synchro.vieux");

    // Accueil NOIR TECH : six cartes, bandeau Attention (données en retard), aucun faux zéro ni score global.
    assert.equal(await page.locator("#vue .nt-carte").count(), 7);
    const accueil = await page.innerText("#vue");
    assert.match(accueil, /Attention/);
    assert.match(accueil, /non disponible/, "budget sans PLOUTOS ouvert : non disponible, pas 0 €");
    assert.doesNotMatch(accueil, /(^|[^0-9\s\u00a0\u202f])\s*0,00\s*€/m);
    assert.doesNotMatch(accueil, /\d+\s*%/, "pas de pourcentage global");
    assert.doesNotMatch(accueil, /\b0\s*\/\s*\d+\s*séances/, "Hevy absent : pas de 0 séance");

    // H : santé du système, avec la fraîcheur en tête.
    await page.keyboard.press("h");
    await page.waitForSelector("#fenetre-sante:not([hidden])");
    const sante = await page.textContent("#sante-liste");
    assert.match(sante, /Fraîcheur des données/);
    assert.match(sante, /passages planifiés sont en retard/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#fenetre-sante[hidden]", { state: "attached" });

    // T : thème clair puis sombre.
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme || document.body.className);
    const avant = await theme();
    await page.keyboard.press("t");
    assert.notEqual(await theme(), avant);
    await page.keyboard.press("t");
    assert.equal(await theme(), avant);

    // Ctrl+K : palette de commandes.
    await page.keyboard.press("Control+k");
    await page.waitForSelector("#palette:not([hidden])");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#palette[hidden]", { state: "attached" });

    // ? : fiche des raccourcis.
    await page.keyboard.press("?");
    await page.waitForSelector("#aide-clavier:not([hidden])");
    await page.keyboard.press("Escape");

    // S : vue semaine de CHRONOS.
    await page.keyboard.press("s");
    await attendre(page, () => location.hash === "#chronos");
    // CHRONOS : la journée heure par heure, avec le rendez-vous, les créneaux libres et l'échéance en retard.
    assert.equal(await page.locator(".cx-evt").count(), 1);
    assert.ok(await page.locator(".cx-libre").count() >= 1);
    assert.match(await page.innerText(".cx-bandeau"), /En retard · Tâche en retard/);

    // HERMÈS : V change la vue des tâches (Toutes → Aujourd'hui → Échéances → Priorités), filtres de la boîte.
    await page.keyboard.press("2");
    await attendre(page, () => location.hash === "#hermes");
    const vue = () => page.evaluate(() => document.querySelector('[aria-label="Vue des tâches"] [aria-selected="true"]')?.textContent);
    if (!/^Toutes/.test(await vue())) { await page.evaluate(() => [...document.querySelectorAll('[aria-label="Vue des tâches"] button')].find((b) => /^Toutes/.test(b.textContent)).click()); }
    assert.match(await vue(), /^Toutes/);
    await page.keyboard.press("v");
    assert.match(await vue(), /^Aujourd'hui/);
    assert.equal(await page.locator(".hx .rangee.tache").count(), 1, "aujourd'hui : seulement la tâche en retard");
    await page.keyboard.press("v");
    assert.equal(await page.locator(".hx-colonne").count(), 4);
    // Priorités (Eisenhower) : la tâche en retard est urgente ; I sur la tâche choisie la rend importante.
    await page.keyboard.press("v");
    assert.match(await vue(), /^Priorités/);
    assert.equal(await page.locator('[data-quadrant="expedier"] .rangee.tache').count(), 1);
    assert.equal(await page.locator('[data-quadrant="plus-tard"] .rangee.tache').count(), 1);
    await page.click('[data-quadrant="expedier"] .hx-etoile');
    await page.waitForSelector('[data-quadrant="faire"] .rangee.tache');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-importantes")).t1.v), true);
    await page.keyboard.press("v");
    assert.match(await vue(), /^Kanban/);
    for (let i = 0; i < 3; i++) await page.keyboard.press("v");
    assert.match(await vue(), /^À traiter/);
    // À traiter : la tâche en retard et le mail non lu, chaque groupe avec sa règle.
    assert.equal(await page.locator('.at-groupe[data-groupe="taches"] .rangee.tache').count(), 1);
    assert.match(await page.innerText('.at-groupe[data-groupe="taches"]'), /en retard ou pour aujourd'hui/);
    await page.keyboard.press("v");
    assert.match(await vue(), /^Toutes/);
    await page.getByRole("tab", { name: /Non lus/ }).click();
    assert.equal(await page.locator(".hx .rangee.mail").count(), 1);
    await page.getByRole("tab", { name: /^Tous/ }).click();

    // PHÉMÈ : une colonne par flux, filtre par langue.
    await page.keyboard.press("5");
    await attendre(page, () => location.hash === "#pheme");
    assert.equal(await page.locator(".px-flux").count(), 1);
    await page.getByRole("tab", { name: "Français" }).click();
    assert.match(await page.innerText("#vue"), /Aucun flux pour ces filtres/);
    await page.getByRole("tab", { name: "Toutes", exact: true }).click();
    assert.equal(await page.locator(".px-flux").count(), 1);

    // ARÈS sans Hevy : « non connecté », aucun chiffre inventé.
    await page.keyboard.press("6");
    await attendre(page, () => location.hash === "#ares");
    const ares = await page.innerText("#vue");
    assert.match(ares, /Hevy n'est pas connecté/);
    assert.doesNotMatch(ares, /\b0\s*\/\s*\d|0 séance|0,0 t/);

    // 1 : retour à NEXUS ; un raccourci tapé dans un champ ne déclenche rien.
    await page.keyboard.press("1");
    await attendre(page, () => location.hash === "#nexus");
    await page.keyboard.press("n");
    const champ = await page.evaluate(() => document.activeElement?.tagName);
    assert.equal(champ, "INPUT");
    await page.keyboard.type("h");
    assert.ok(await page.isHidden("#fenetre-sante"));

    // Mode démo : jamais d'appel à GitHub, même avec des données anciennes.
    assert.deepEqual(versGitHub, []);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

// Chiffre comme le tableau de bord (AES-256-GCM, PBKDF2-SHA256), avec peu d'itérations pour aller vite.
async function chiffrer(d, motDePasse) {
  const { subtle } = require("node:crypto").webcrypto;
  // Sel fixe pour un mot de passe donné, comme tableau.py : la clé gardée par la page reste valable.
  const sel = require("node:crypto").createHash("sha256").update("olympe-tableau|" + motDePasse).digest().subarray(0, 16);
  const iv = require("node:crypto").randomBytes(12);
  const brut = await subtle.importKey("raw", Buffer.from(motDePasse), "PBKDF2", false, ["deriveKey"]);
  const k = await subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sel, iterations: 1000 }, brut, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const c = await subtle.encrypt({ name: "AES-GCM", iv }, k, Buffer.from(JSON.stringify(d)));
  return { v: 1, iterations: 1000, sel: sel.toString("base64"), iv: iv.toString("base64"), donnees: Buffer.from(c).toString("base64") };
}

test("console : demande un passage quand les données sont anciennes, puis affiche les nouvelles", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" });
    const erreurs = [], demandes = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const mdp = "phrase secrete de test";
    const actions = { jeton: "jeton-fictif", depot: "exemple/olympe" };
    let paquet = await chiffrer({ ...donnees("2026-12-07T08:00+01:00"), actions }, mdp);
    await page.route("**/donnees.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(paquet) }));
    await page.route("https://api.github.com/**", (r) => { demandes.push({ url: r.request().url(), corps: r.request().postData() }); r.fulfill({ status: 204 }); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript(() => sessionStorage.setItem("nexus-demarre", "1"));
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.fill("#mdp", mdp);
    await page.press("#mdp", "Enter");
    await page.waitForSelector("#appli:not([hidden])");

    // Données de 7 h : la console demande tout de suite un passage du tableau de bord, une seule fois.
    await attendre(page, () => document.querySelector("#puce-synchro")?.textContent.includes("MISE À JOUR"));
    assert.equal(demandes.length, 1);
    assert.match(demandes[0].url, /exemple\/olympe\/actions\/workflows\/tableau\.yml\/dispatches$/);
    assert.equal(JSON.parse(demandes[0].corps).ref, "main");

    // Le passage publie de nouvelles données : la console les affiche au tour de guet suivant.
    paquet = await chiffrer({ ...donnees("2026-12-07T14:59+01:00"), actions }, mdp);
    await page.clock.runFor(21000);
    await attendre(page, () => !document.querySelector("#puce-synchro")?.textContent.includes("MISE À JOUR"));
    assert.match(await page.textContent("#puce-synchro"), /SYNCHRO 14:59/);
    assert.ok(!(await page.getAttribute("#puce-synchro", "class")).includes("vieux"));

    // Actualiser juste après : données fraîches, aucune nouvelle demande.
    await page.keyboard.press("r");
    await page.clock.runFor(2000);
    assert.equal(demandes.length, 1);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("accueil : modes matin et soir, centre d'attention, mode discret", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.briefing.mails = [{ de: "Banque fictive", resume: "Document à signer", action: "Signer avant vendredi", genre: "action" }];
    d.briefing.attention = ["Point d'exemple du briefing"];
    d.hermes.bilan.recentes = [{ titre: "Tâche bouclée fictive", fermee: "2026-12-07" }, { titre: "Ancienne", fermee: "2026-11-30" }];
    d.hermes.taches.push({ id: "t3", titre: "À rendre demain fictif", quand: "demain", echeance: "2026-12-08", retard: false, lien: null, manuelle: true });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");

    // 15 h à Paris : le mode auto donne la journée complète.
    assert.match(await page.innerText(".nx-modes"), /journée d'après l'heure/);
    // Centre d'attention : catégorie et origine pour chaque point.
    const attention = await page.innerText(".nx-attention");
    assert.match(attention, /DONNÉES/i);
    assert.match(attention, /BRIEFING/i);
    assert.match(attention, /préparé par l'IA/);

    await page.click('.nx-modes [role="tab"]:has-text("Matin")');
    await page.waitForSelector(".nx-mode-matin");
    const matin = await page.innerText("#vue");
    assert.match(matin, /Priorités du jour/);
    assert.match(matin, /Tâche d'exemple/);
    assert.match(matin, /Document à signer/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-mode")), "matin");

    await page.click('.nx-modes [role="tab"]:has-text("Soir")');
    await page.waitForSelector(".nx-mode-soir");
    const soir = await page.innerText("#vue");
    assert.match(soir, /Bouclé aujourd'hui/);
    assert.match(soir, /Tâche bouclée fictive/);
    assert.doesNotMatch(soir, /Ancienne/);
    assert.match(soir, /Demain/);
    assert.match(soir, /Événement fictif/);
    assert.match(soir, /À rendre demain fictif/);

    // D : mode discret, gardé d'une visite à l'autre, montants et mails flous.
    await page.click('.nx-modes [role="tab"]:has-text("Journée")');
    await page.keyboard.press("d");
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("prive")), true);
    const flou = await page.evaluate(() => getComputedStyle(document.querySelector(".rangee.mail .principal")).filter);
    assert.match(flou, /blur/);
    await page.reload();
    await page.waitForSelector("#appli:not([hidden])");
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("prive")), true);
    await page.keyboard.press("d");
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("prive")), false);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("iPhone : actions rapides, hors connexion, cibles tactiles", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const contexte = await navigateur.newContext({ ...playwright.devices["iPhone 13"] });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");

    // Bouton + : actions rapides, dont le mode discret.
    await page.tap("#fab");
    const feuille = await page.innerText(".feuille");
    assert.match(feuille, /Nouvelle tâche/);
    assert.match(feuille, /Accueil : mode/);
    await page.tap('.feuille button:has-text("Mode discret")');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("prive")), true);

    // Sélecteur de modes : boutons d'au moins 44 px de haut.
    const h = await page.evaluate(() => Math.min(...[...document.querySelectorAll(".nx-modes button")].map((b) => b.getBoundingClientRect().height)));
    assert.ok(h >= 43.5, "cible tactile " + h + " px (arrondi sous-pixel toléré)");

    // Hors connexion : bandeau, et Actualiser ne tente rien.
    await contexte.setOffline(true);
    await page.waitForSelector("#hors-ligne:not([hidden])");
    assert.match(await page.innerText("#hors-ligne"), /Hors connexion/);
    await contexte.setOffline(false);
    await page.waitForSelector("#hors-ligne[hidden]", { state: "attached" });
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("centre de notifications : historique, origine, état, non lues", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.notifications = { cle: null, historique: [
      { quand: "2026-12-07T13:00+01:00", titre: "Dans 120 min", corps: "16:00 – 17:00 · Rendez-vous fictif", url: "./#chronos", origine: "chronos", appareils: 1, etat: "envoyee" },
      { quand: "2026-12-07T09:00+01:00", titre: "Tâche en retard", corps: "Tâche en retard", url: "./#hermes", origine: "hermes", appareils: 0, etat: "echec" },
    ] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-notifs-vues", "2026-12-07T10:00+01:00"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    assert.match(await page.innerText("#libelle-notifs"), /1 non lue/);

    await page.click("#bouton-notifs");
    await page.waitForSelector("#fenetre-notifs:not([hidden])");
    const centre = await page.innerText("#notifs-corps");
    assert.match(centre, /CHRONOS/);
    assert.match(centre, /envoyée à 1 appareil/);
    assert.match(centre, /échec d'envoi/);
    assert.equal(await page.locator(".nf-liste li.non-lue").count(), 1);
    await page.click('#notifs-corps [role="tab"]:has-text("Non lues")');
    assert.equal(await page.locator(".nf-liste li").count(), 1);

    // Fermer marque tout comme lu ; un clic sur une notification ouvre son module.
    await page.keyboard.press("Escape");
    await page.waitForSelector("#fenetre-notifs[hidden]", { state: "attached" });
    assert.doesNotMatch(await page.innerText("#libelle-notifs"), /non lue/);
    await page.click("#bouton-notifs");
    await page.click('.nf-ligne:has-text("Tâche en retard")');
    await page.waitForSelector(".hx");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("frise de vie : fait et prévu, filtres, sans doublon", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.bilan.recentes = [{ titre: "Bouclée fictive", fermee: "2026-12-05" }, { titre: "Très ancienne", fermee: "2026-10-01" }];
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [{ titre: "Séance fictive", exercices: [], date: "2026-12-06T17:00:00+00:00", minutes: 60, volume: 5000 }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#frise .fr-jours");
    const frise = await page.innerText("#frise");
    for (const t of ["Bouclée fictive", "Séance fictive", "Rendez-vous fictif", "Événement fictif", "Tâche en retard", "Aujourd'hui"]) assert.match(frise, new RegExp(t));
    assert.doesNotMatch(frise, /Très ancienne/, "hors de la période ± 7 jours");
    assert.doesNotMatch(frise, /Point budget/, "le 5 janvier est hors période");
    await page.click('#frise [role="tab"]:has-text("± 30 jours")');
    assert.match(await page.innerText("#frise"), /Point budget du mois/);
    await page.click('#frise [aria-label="Module"] [role="tab"]:has-text("ARÈS")');
    const ares = await page.innerText("#frise .fr-jours");
    assert.match(ares, /Séance fictive/);
    assert.doesNotMatch(ares, /Rendez-vous fictif/);
    assert.equal(await page.locator("#frise .fr-item.prevu").count(), 0);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : groupes musculaires, moyenne, sans muscle inventé", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      muscles: { semaine: { chest: 6, triceps: 3 }, moyenne: { chest: 8, lats: 5 }, semaines_moyenne: 4, series_sans_muscle: 2 } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.click('.ax-onglets [role="tab"]:has-text("Muscles")');
    await page.waitForSelector(".ax-muscles");
    const t = await page.innerText(".ax-muscles");
    assert.match(t, /Pectoraux\s*6\s*\/ moy\. 8/);
    assert.match(t, /Dorsaux\s*0\s*\/ moy\. 5/);
    assert.doesNotMatch(t, /Mollets|Biceps/, "seulement les muscles travaillés récemment");
    assert.match(await page.innerText("#vue"), /2 série\(s\) d'exercices sans groupe musculaire connu/);
    // Silhouette : pectoraux colorés (face, deux côtés), dorsaux connus mais à zéro, mollets neutres.
    assert.equal(await page.locator('.ax-zone.active[data-muscle="chest"]').count(), 2);
    assert.equal(await page.locator('.ax-zone.zero[data-muscle="lats"]').count(), 2);
    assert.equal(await page.locator('.ax-zone.active[data-muscle="calves"], .ax-zone.zero[data-muscle="calves"]').count(), 0);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : régularité, fiche exercice, fréquence par muscle", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const h = (date, c, r) => ({ date, series: 3, reps: 15, volume: c * r * 3, charge_max: c, meilleure: { charge: c, reps: r }, un_rm: Math.round(c * (1 + r / 30) * 10) / 10 });
    d.ares = { objectif: 2, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      calendrier: { depuis: "2026-09-01", jours: [{ date: "2026-11-23", seances: 1, volume: 5000, minutes: 60 }, { date: "2026-11-25", seances: 1, volume: 4000, minutes: 50 }, { date: "2026-11-30", seances: 1, volume: 4000, minutes: 50 }, { date: "2026-12-02", seances: 1, volume: 4000, minutes: 50 }, { date: "2026-12-07", seances: 1, volume: 5000, minutes: 60 }] },
      exercices: [{ exercice: "Squat fictif", historique: [h("2026-11-02", 100, 5), h("2026-11-09", 102, 5), h("2026-11-16", 104, 5)], charge_max_realisee: 104, un_rm_record: 121.3, derniere: "2026-11-16", frequence: { 30: 2, 60: 3, 90: 3 }, tendance_force: null, tendance_volume: null }],
      muscles: { semaine: { chest: 6 }, moyenne: { chest: 8 }, semaines_moyenne: 4, series_sans_muscle: 0, derniere: { chest: "2026-12-05" }, seances_28j: { chest: 8 } } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.click('.ax-onglets [role="tab"]:has-text("Entraînement")');
    await page.waitForSelector("#ax-regularite .ax-heat");
    assert.equal(await page.locator("#ax-regularite .ax-jour.fait").count(), 5);
    assert.ok(await page.locator("#ax-regularite .ax-jour.indispo").count() > 100, "avant le 1er septembre : non lu, pas repos");
    const reg = await page.innerText("#ax-regularite");
    assert.match(reg, /2\s*semaines d'affilée/);
    assert.match(reg, /Historique lu depuis/);
    const exo = await page.innerText("#ax-exercices");
    assert.match(exo, /104 kg/);
    assert.match(exo, /121,3 kg/);
    assert.match(exo, /historique trop court/);
    await page.click('.ax-onglets [role="tab"]:has-text("Muscles")');
    assert.match(await page.innerText(".ax-muscles"), /dernière fois il y a 2 j · 8 séances sur 28 j/);
    await page.selectOption(".ax-split select", "ppl");
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-split")), "ppl");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : récurrents, abonnements et échéances estimées dans la frise", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.evaluate(async () => {
      const M = window.PloutosMoteur, P = window.Ploutos._etat();
      const l = ["01/06/2026;0,00;;01234 567890A"];
      for (let m = 6; m <= 11; m++) { const mm = String(m).padStart(2, "0"); l.push(`05/${mm}/2026;-13,49;Prélèvement;;PRLV SEPA STREAMFLIX FICTIF;;0;Divers`); l.push(`28/${mm}/2026;2000;Virement;;;VIR INST EMPLOYEUR FICTIF;;`); }
      await P.coffre.faire({ ...M.actionImport(M.lireReleve(M.lireCsv(l.join("\n")), { nomFichier: "x.csv" }), "i1"), id: "a1", t: "2026-12-07T10:00:00Z" });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Récurrents")');
    await page.waitForSelector(".pl-recs");
    const v = await page.innerText(".pl-corps");
    assert.match(v, /Streamflix/i);
    assert.match(v, /Confiance forte/);
    assert.match(v, /Dates estimées/);
    assert.match(v, /161,88/, "13,49 × 12 = 161,88 € par an");
    await page.click('.pl-rec:has-text("Streamflix") button:has-text("J\'ai résilié")');
    await page.waitForSelector('.pl-rec.resiliee');
    // Frise CHRONOS : le salaire attendu apparaît comme estimé.
    await page.keyboard.press("3");
    await page.waitForSelector("#frise");
    await page.click('#frise [role="tab"]:has-text("± 30 jours")');
    const f = await page.innerText("#frise");
    assert.match(f, /Employeur Fictif/i);
    assert.match(f, /date estimée/);
    assert.ok(await page.locator("#frise .fr-item.estime").count() >= 1);
    assert.doesNotMatch(f, /Streamflix/i, "abonnement résilié : plus d'échéance");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : session focus (pause exclue, annulation) et comptes à rebours épinglés", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#focus-sessions .cf-form");
    await page.selectOption("#focus-sessions .cf-form select >> nth=1", "Tâche sans date");
    await page.click('#focus-sessions button:has-text("Démarrer")');
    await page.click('#focus-sessions button:has-text("Pause")');
    assert.match(await page.innerText("#focus-sessions"), /En pause/);
    await page.click('#focus-sessions button:has-text("Reprendre")');
    // Session commencée il y a 17 min, dont 5 min de pause : 12 min effectives, 13 min restantes.
    await page.evaluate(() => { const sf = JSON.parse(localStorage.getItem("nexus-session-focus")), n = Date.now();
      sf.debut = n - 17 * 60000; sf.pauses = [{ debut: n - 7 * 60000, fin: n - 2 * 60000 }]; localStorage.setItem("nexus-session-focus", JSON.stringify(sf)); majFocus(); });
    assert.match(await page.innerText("#focus-sessions .cf-temps"), /^1[23]:\d\d$/, "25 − 12 min effectives");
    await page.click('#focus-sessions button:has-text("Terminer")');
    const h = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-focus-historique")));
    assert.equal(h.length, 1);
    assert.equal(h[0].effective, 12);
    assert.equal(h[0].tache, "Tâche sans date");
    assert.match(await page.innerText("#focus-sessions"), /0 h 12/);
    // Une session annulée n'est pas enregistrée.
    await page.click('#focus-sessions button:has-text("Démarrer")');
    await page.click('#focus-sessions button:has-text("Annuler")');
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-focus-historique")))).length, 1);

    // Compte à rebours, épinglé sur l'accueil par défaut.
    await page.fill('#comptes-rebours input[type="text"]', "Vacances fictives");
    await page.fill('#comptes-rebours input[type="date"]', "2026-12-20");
    await page.click('#comptes-rebours button:has-text("Ajouter")');
    assert.match(await page.innerText("#comptes-rebours"), /J-13\s*Vacances fictives/);
    await page.keyboard.press("1");
    await attendre(page, () => location.hash === "#nexus");
    assert.match(await page.innerText("#vue"), /Comptes à rebours[\s\S]*J-13/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PHÉMÈ : veille testable avant activation, bibliothèque, historique de lecture", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.pheme = [{ source: "Le Monde", rubrique: "À la une", erreur: false, articles: [
      { titre: "La Banque centrale européenne relève ses taux", lien: "https://example.com/1", date: "2026-12-07T08:00+00:00", resume: "" },
      { titre: "Football : résultats du week-end", lien: "https://example.com/2", date: "2026-12-07T07:00+00:00", resume: "" },
      { titre: "Taux immobiliers : la banque ralentit", lien: "https://example.com/3", date: "2026-12-07T06:00+00:00", resume: "" }] }];
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("5");
    await page.waitForSelector(".px-flux");
    // Garder un article depuis le fil.
    await page.click('.px-art:has-text("Football") .px-garder');
    await page.click('[aria-label="Vue de PHÉMÈ"] [role="tab"]:has-text("Veille")');
    await page.fill('.px-regle-form input >> nth=0', "BCE");
    await page.fill('.px-regle-form input >> nth=1', "banque centrale, taux");
    await page.fill('.px-regle-form input >> nth=2', "immobilier");
    await page.click('.px-regle-form button:has-text("Tester")');
    assert.match(await page.innerText(".px-essai"), /3 titres du dernier passage : 1 correspondance/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-veille")), null, "le test n'active rien");
    await page.click('.px-regle-form button:has-text("Activer")');
    await page.waitForSelector(".px-regle");
    assert.match(await page.innerText(".px-regle"), /1 nouveau/i);
    assert.match(await page.innerText('[aria-label="Vue de PHÉMÈ"]'), /Veille\s*1/);
    await page.click('.px-regle button:has-text("Marquer vu")');
    assert.doesNotMatch(await page.innerText(".px-regle"), /nouveau/i);
    // Bibliothèque : tag, favori, archive.
    await page.click('[aria-label="Vue de PHÉMÈ"] [role="tab"]:has-text("Bibliothèque")');
    await page.waitForSelector(".px-biblio-liste");
    await page.fill('.px-b-tags input', "sport");
    await page.press('.px-b-tags input', "Enter");
    await page.click('.px-b-actions button:has-text("Favori")');
    const b = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-biblio")));
    assert.deepEqual(b[0].tags, ["sport"]);
    assert.equal(b[0].favori, true);
    assert.ok(!("contenu" in b[0]), "jamais le contenu de l'article");
    await page.click('.px-b-actions button:has-text("Archiver")');
    assert.match(await page.innerText(".px-biblio"), /Rien dans ce filtre/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Accueil personnalisable : ajouter, déplacer, étendre, retirer, rétablir ; accessibilité de base", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-mode", "journee"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    // Sans disposition enregistrée, la mise en page par défaut reste en place.
    assert.equal(await page.locator(".nx-perso").count(), 0);
    await page.click(".nx-perso-btn");
    await page.waitForSelector("#studio");
    assert.equal(await page.evaluate(() => document.activeElement.id), "studio");
    const noms = async () => page.$$eval("#studio .nx-studio-liste li", (l) => l.map((x) => x.dataset.w));
    assert.deepEqual(await noms(), ["agenda", "taches", "mails", "budget", "systeme", "actualites", "entrainement", "rebours"]);
    await page.click('#studio button:has-text("+ Prochain rendez-vous")');
    await page.click('#studio [aria-label="Monter Prochain rendez-vous"]');
    assert.deepEqual((await noms()).slice(-2), ["prochain", "rebours"]);
    await page.click('#studio [aria-label="Retirer Derniers mails"]');
    await page.click('#studio li[data-w="agenda"] button:has-text("Étendu")');
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-accueil")).journee);
    assert.equal(d.find((w) => w.id === "agenda").taille, "etendu");
    assert.ok(!d.some((w) => w.id === "mails"));
    await page.click('#studio button:has-text("Terminer")');
    assert.equal(await page.locator("#studio").count(), 0);
    assert.equal(await page.locator('.nx-perso [data-widget="agenda"].etendu').count(), 1);
    assert.equal(await page.locator('.nx-perso [data-widget="mails"]').count(), 0);
    assert.match(await page.innerText('.nx-perso [data-widget="prochain"]'), /Prochain rendez-vous/);
    assert.match(await page.innerText(".nx-perso-btn"), /personnalisé/);
    // Les autres modes gardent leur disposition par défaut.
    await page.click('.nx-modes button:has-text("Soir")');
    assert.equal(await page.locator(".nx-perso").count(), 0);
    await page.click('.nx-modes button:has-text("Journée")');
    await page.click(".nx-perso-btn");
    await page.click('#studio button:has-text("Rétablir la disposition par défaut")');
    assert.equal(await page.locator(".nx-perso").count(), 0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-accueil")).journee), undefined);
    // Lien d'évitement et boutons à icône nommés.
    assert.equal(await page.getAttribute(".nt-saut", "href"), "#vue");
    assert.equal(await page.getAttribute("#rafraichir", "aria-label"), "Actualiser");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : cadran interactif (sélection, anneaux, jour suivant, minuit, créneau libre)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.chronos.aujourdhui.push({ titre: "Nuit fictive", jour: "lun. 7 déc.", date: "2026-12-07", horaire: "23:00 – 01:00 (+1 j)", lieu: "", debut: "2026-12-07T23:00:00+01:00", fin: "2026-12-08T01:00:00+01:00", journee_entiere: false });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-focus-historique", JSON.stringify([{ debut: "2026-12-07T09:00:00+01:00", fin: "2026-12-07T09:50:00+01:00", prevue: 50, effective: 45, tache: "", issue: "terminee" }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#cadran-24 .cd-svg");
    assert.equal(await page.locator('#cadran-24 [data-sel^="e"]').count(), 2);
    assert.equal(await page.locator('#cadran-24 [data-sel^="m"]').count(), 1, "session focus mesurée");
    assert.equal(await page.locator('#cadran-24 [data-sel^="l"]').count(), 2, "libre 15 h-16 h et 17 h-21 h");
    await page.locator('#cadran-24 [data-sel="e0"]').click();
    assert.match(await page.innerText("#cadran-24 .cd-detail"), /Rendez-vous fictif[\s\S]*16:00 – 17:00[\s\S]*Modifier dans Google Agenda/);
    // Créneau libre → remplit le formulaire, ne crée rien.
    await page.locator('#cadran-24 [data-sel^="l"]').first().click();
    await page.click('#cadran-24 button:has-text("Créer un événement ici")');
    assert.equal(await page.inputValue('#nouvel-evenement input[type="date"]'), "2026-12-07");
    assert.equal(await page.inputValue('#nouvel-evenement input[type="time"]'), "15:00");
    // Anneau mesuré masqué, gardé sur l'appareil.
    await page.click('#cadran-24 .cd-anneaux label:has-text("Mesuré") input');
    assert.equal(await page.locator('#cadran-24 [data-sel^="m"]').count(), 0);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-cadran-anneaux")).mesure), false);
    // Jour suivant : l'événement de la veille continue jusqu'à 1 h, puis l'événement du 8.
    await page.click('#cadran-24 button[aria-label="Jour suivant"]');
    assert.match(await page.innerText("#cadran-24 .cd-nav"), /mardi 8 décembre/);
    assert.equal(await page.locator('#cadran-24 [data-sel^="e"]').count(), 2);
    await page.click("#cadran-24 .cd-texte summary");
    assert.match(await page.innerText("#cadran-24 .cd-texte"), /Nuit fictive \(depuis la veille\)[\s\S]*Événement fictif/);
    // Vue Mois : décembre 2026, rendez-vous du 7 et événement du 8 ; hors période lue = agenda non disponible.
    assert.match(await page.innerText("#calendrier-chronos .cm-nav"), /Décembre 2026/);
    assert.match(await page.innerText('#calendrier-chronos [data-jour="2026-12-07"]'), /Rendez-vous fictif/);
    assert.match(await page.innerText('#calendrier-chronos [data-jour="2026-12-08"]'), /Événement fictif/);
    assert.match(await page.textContent('#calendrier-chronos [data-jour="2026-12-20"] .nt-saut'), /agenda non disponible/);
    assert.doesNotMatch(await page.textContent('#calendrier-chronos [data-jour="2026-12-10"] .nt-saut'), /agenda non disponible/);
    await page.click('#calendrier-chronos [data-jour="2026-12-07"]');
    assert.match(await page.innerText("#calendrier-chronos .cm-detail"), /Rendez-vous fictif · CHRONOS/);
    // Vue Année : clic sur janvier → mois de janvier 2027 (point budget du 5).
    await page.click('#calendrier-chronos button[role="tab"]:has-text("Année")');
    assert.equal(await page.locator("#calendrier-chronos .ca-bloc").count(), 12);
    await page.click('#calendrier-chronos .ca-bloc[data-mois="2026-01"]');
    assert.match(await page.innerText("#calendrier-chronos .cm-nav"), /Janvier 2026/);
    for (let i = 0; i < 6; i++) await page.click('#cadran-24 button[aria-label="Jour suivant"]');
    assert.equal(await page.locator('#cadran-24 button[aria-label="Jour suivant"]').isDisabled(), true, "pas au-delà de J+7");
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("PHÉMÈ : thèmes, recherche, mes flux et briefing sans IA", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.pheme[0].theme = "Économie";
    d.pheme.push({ source: "Blog fictif", rubrique: "", theme: "Tech", perso: true, url: "https://exemple.fr/rss.xml", erreur: false,
      articles: [{ titre: "Puces et semi-conducteurs", lien: "https://exemple.fr/1", date: "2026-12-07T10:00+00:00", resume: "" }, { titre: "Accord fictif à Berlin", lien: "https://exemple.fr/3", date: "2026-12-06T10:00+00:00", resume: "" }, { titre: "Vieux billet", lien: "https://exemple.fr/2", date: "2026-12-01T10:00+00:00", resume: "" }] });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("5");
    await page.waitForSelector(".px-flux");
    assert.equal(await page.locator(".px-flux").count(), 2);
    await page.getByRole("tab", { name: "Tech", exact: true }).click();
    assert.equal(await page.locator(".px-flux").count(), 1);
    assert.match(await page.innerText(".px-flux"), /Blog fictif[\s\S]*Tech · PERSO/);
    await page.getByRole("tab", { name: "Tous les thèmes" }).click();
    // Recherche : tous les mots, accents ignorés.
    await page.fill(".px-recherche", "semi conducteurs");
    await page.waitForSelector("text=Recherche · 1 résultat");
    assert.match(await page.innerText("#vue"), /Puces et semi-conducteurs[\s\S]*Blog fictif · Fil/);
    await page.fill(".px-recherche", "");
    await page.waitForSelector(".px-flux");
    // Mes flux : ajout envoyé (aucune requête en démo), visible en attente.
    await page.fill('#mes-flux input[name="url"]', "https://autre.fr/feed");
    await page.fill('#mes-flux input[name="nom"]', "Autre");
    await page.click('#mes-flux button:has-text("Ajouter")');
    await page.waitForSelector("#mes-flux >> text=ajout en cours");
    assert.match(await page.innerText("#mes-flux"), /Blog fictif[\s\S]*Retirer/);
    // Briefing : par thème sur 24 h, le vieux billet est exclu.
    await page.getByRole("tab", { name: "Briefing" }).click();
    const b = await page.innerText("#vue");
    assert.match(b, /Tech[\s\S]*Puces et semi-conducteurs/);
    assert.doesNotMatch(b, /Vieux billet/);
    assert.match(b, /Aucune règle de veille active/);
    // Carte : chargée à l'ouverture ; « Berlin » rattache le titre à l'Allemagne.
    await page.getByRole("tab", { name: "Carte" }).click();
    await page.waitForSelector(".px-monde");
    await page.screenshot({ path: process.env.CAPTURE_CARTE || "/dev/null" }).catch(() => {});
    assert.ok(await page.locator(".px-pays").count() > 150);
    assert.equal(await page.locator(".px-pays.actif").count(), 1);
    await page.click('.px-pays[data-pays="276"]');
    assert.match(await page.innerText("#vue"), /Allemagne[\s\S]*Accord fictif à Berlin[\s\S]*repéré par « berlin »/);
    await page.getByRole("tab", { name: "Fil" }).click();
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("Transverse : menu repliable, Paramètres, récents dans Ctrl K, carte musculaire chargée à la demande", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], scripts = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (/\.js(\?|$)/.test(r.url())) scripts.push(r.url()); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    assert.ok(!scripts.some((u) => /ares-carte\.js/.test(u)), "ares-carte.js n'est pas chargé à l'ouverture");
    // Menu replié : touche [ , gardé sur l'appareil, libellés masqués.
    const largeur = () => page.evaluate(() => document.getElementById("rail").getBoundingClientRect().width);
    const avant = await largeur();
    await page.keyboard.press("[");
    assert.ok(await largeur() < avant / 2);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-rail")), "replie");
    assert.equal(await page.locator(".onglet .libelle").first().isVisible(), false);
    await page.click("#bouton-rail");
    assert.ok(await largeur() >= avant - 1);
    // Paramètres : interrupteurs reflètent l'état et le changent.
    await page.click("#bouton-parametres");
    await page.waitForSelector("#fenetre-parametres");
    const inter = page.locator('#fenetre-parametres [role="switch"][aria-label="Texte plus grand"]');
    assert.equal(await inter.getAttribute("aria-checked"), "false");
    await inter.click();
    assert.equal(await page.locator('#fenetre-parametres [role="switch"][aria-label="Texte plus grand"]').getAttribute("aria-checked"), "true");
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains("texte-grand")), true);
    assert.match(await page.innerText("#fenetre-parametres"), /Gardé sur cet appareil[\s\S]*Ko/);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#fenetre-parametres").count(), 0);
    // Ctrl K : l'élément choisi revient en tête dans « Récents ».
    await page.keyboard.press("Control+k");
    await page.fill("#palette-saisie", "frise de vie");
    await page.keyboard.press("Enter");
    await attendre(page, () => location.hash === "#chronos");
    await page.keyboard.press("Control+k");
    assert.match(await page.innerText("#palette-liste"), /^\s*RÉCENTS\s*Frise de vie/i);
    await page.keyboard.press("Escape");
    // Onglets HERMÈS : « Suivi » n'affiche que le suivi ; une action vers une section cachée revient à la vue d'ensemble.
    await page.keyboard.press("2");
    await page.click('.mo-onglets button:has-text("Suivi")');
    assert.equal(await page.locator("#en-attente").count(), 1);
    assert.equal(await page.locator('[aria-label="Vue des tâches"]').count(), 0, "pas de liste de tâches dans Suivi");
    await page.click('.mo-onglets button:has-text("Tâches")');
    assert.equal(await page.locator("#en-attente").count(), 0);
    assert.equal(await page.locator('[aria-label="Vue des tâches"]').count(), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-hermes-onglet")), "tache".concat("s"));
    // Onglets CHRONOS : « Temps » ; la frise via Ctrl K revient à la vue d'ensemble.
    await page.keyboard.press("3");
    await page.click('.mo-onglets button:has-text("Temps")');
    assert.equal(await page.locator("#budget-temps").count(), 1);
    assert.equal(await page.locator("#cadran-24").count(), 0);
    await page.keyboard.press("Control+k");
    await page.fill("#palette-saisie", "frise de vie");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#frise");
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-chronos-onglet")), "tout");
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("HERMÈS : détails d'une tâche, Kanban, Calendrier et En attente", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.taches[0].historique = [{ date: "2026-12-01", quoi: "créée" }];
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-vue-taches", "kanban"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector(".hx-segment");
    await page.evaluate(() => [...document.querySelectorAll(".hx-segment button")].find((b) => /^Kanban/.test(b.textContent)).click());
    await page.waitForSelector(".hx-kanban");
    const n = d.hermes.taches.length;
    assert.equal(await page.locator('.hx-kanban [data-statut="a_faire"] .rangee.tache').count(), n, "sans statut = à faire");
    const t0 = d.hermes.taches[0];
    await page.locator('.hx-kanban [data-statut="a_faire"] .hx-kb').first().locator('button:has-text("→ En cours")').click();
    await page.waitForSelector('.hx-kanban [data-statut="en_cours"] .rangee.tache');
    const garde = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-details-taches")));
    assert.equal(garde[Object.keys(garde)[0]].d.statut, "en_cours");

    // Détails : durée, catégorie, statut en attente ; l'historique est affiché.
    await page.locator('.hx-kanban [data-statut="en_cours"] .hx-kb button:has-text("Détails")').click();
    await page.waitForSelector(".td-form");
    assert.match(await page.innerText(".td-histo"), /créée/);
    await page.fill('.td-form input[aria-label="Durée estimée en minutes"]', "90");
    await page.fill('.td-form input[aria-label="Catégorie"]', "Admin");
    await page.selectOption('.td-form select[aria-label="Statut"]', "en_attente");
    await page.click('.td-form button:has-text("Enregistrer")');
    await page.waitForSelector(".td-form", { state: "detached" });
    assert.match(await page.innerText('.hx-kanban [data-statut="en_attente"]'), /1 h 30 · Admin · en attente/);

    // En attente : la tâche y figure ; Calendrier : les tâches avec échéance ce mois-ci.
    await page.evaluate(() => [...document.querySelectorAll(".hx-segment button")].find((b) => /^En attente/.test(b.textContent)).click());
    assert.equal(await page.locator(".hx .rangee.tache").count(), 1);
    await page.evaluate(() => [...document.querySelectorAll(".hx-segment button")].find((b) => /^Calendrier/.test(b.textContent)).click());
    await page.waitForSelector(".hx-cal");
    assert.match(await page.innerText(".hx-cal-nav"), /Décembre 2026/);
    const avecEcheance = d.hermes.taches.filter((t) => t.echeance && t.echeance.startsWith("2026-12")).length;
    assert.equal(await page.locator(".hx-cal-t").count(), avecEcheance);
    await page.click('.hx-cal-nav button[aria-label="Mois suivant"]');
    assert.match(await page.innerText(".hx-cal-nav"), /Janvier 2027/);
    // Filtres : statut en attente → seule la tâche modifiée ; effacer rend tout.
    await page.evaluate(() => [...document.querySelectorAll(".hx-segment button")].find((b) => /^Toutes/.test(b.textContent)).click());
    await page.selectOption('select[aria-label="Filtrer par Statut"]', "en_attente");
    assert.equal(await page.locator(".hx .hx-grille .rangee.tache").count(), 1);
    assert.match(await page.innerText("#vue"), /1 tâche masquée par les filtres/);
    await page.selectOption('select[aria-label="Filtrer par Catégorie"]', "Admin");
    assert.equal(await page.locator(".hx .hx-grille .rangee.tache").count(), 1);
    await page.click('button:has-text("Effacer les filtres")');
    assert.equal(await page.locator(".hx .hx-grille .rangee.tache").count(), n);
    assert.equal(t0.id.length > 0, true);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("HERMÈS : En attente de (suivre, relance due, répondu) et journal des décisions", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const g = (id) => "https://mail.google.com/mail/u/0/#all/" + id;
    d.hermes.envoyes = { fenetre: "in:sent newer_than:30d", fils: [
      { fil: "f1", id: "s1", a: "Contact fictif", objet: "Devis d'exemple", envoye: "2026-12-02T09:00:00+00:00", messages: 1, repondu: false, reponse: null, de_reponse: null, lien: g("s1") },
      { fil: "f2", id: "s2", a: "Autre contact", objet: "Question d'exemple", envoye: "2026-12-06T09:00:00+00:00", messages: 1, repondu: false, reponse: null, de_reponse: null, lien: g("s2") },
      { fil: "f3", id: "s3", a: "Troisième", objet: "Déjà répondu", envoye: "2026-12-01T09:00:00+00:00", messages: 2, repondu: true, reponse: "2026-12-03T09:00:00+00:00", de_reponse: "Troisième", lien: g("s3") },
    ] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-attente", JSON.stringify({ f3: { suivi: "2026-12-01", delai: 3, relances: [], instantane: { a: "Troisième", objet: "Déjà répondu", envoye: "2026-12-01T09:00:00+00:00", lien: "" } } })); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector("#en-attente");
    assert.match(await page.innerText("#en-attente"), /Répondu[\s\S]*réponse de Troisième/);
    await page.click('#en-attente button:has-text("Sans réponse")');
    assert.equal(await page.locator("#en-attente .wa-ligne").count(), 2, "le fil déjà répondu n'est pas proposé");
    await page.click('#en-attente li[data-fil="f1"] button:has-text("Suivre")');
    await page.click('#en-attente li[data-fil="f2"] button:has-text("Suivre")');
    await page.click('#en-attente button:has-text("Suivies")');
    // f1 envoyé le 2 déc., délai 3 j : relance due depuis le 5 ; f2 envoyé le 6 : prévue le 9.
    assert.match(await page.innerText('#en-attente li[data-fil="f1"]'), /À relancer[\s\S]*due depuis le sam\. 5 déc\./);
    assert.match(await page.innerText('#en-attente li[data-fil="f2"]'), /En attente[\s\S]*prévue le mer\. 9 déc\./);
    await page.keyboard.press("1");
    assert.match(await page.innerText(".nx-attention"), /RELANCE[\s\S]*Relancer Contact fictif/i);
    await page.keyboard.press("2");
    await page.waitForSelector("#en-attente");
    await page.click('#en-attente li[data-fil="f1"] button:has-text("J\'ai relancé")');
    assert.match(await page.innerText('#en-attente li[data-fil="f1"]'), /En attente[\s\S]*prévue le jeu\. 10 déc\.[\s\S]*relancé lun\. 7 déc\./);
    await page.click('#en-attente li[data-fil="f2"] button:has-text("Clore")');
    assert.equal(await page.locator('#en-attente li[data-fil="f2"]').count(), 0);

    // Journal des décisions : ajout, détail, modification, réévaluation due.
    await page.fill('#decisions input[name="titre"]', "Décision fictive");
    await page.fill('#decisions input[name="retenue"]', "Option B");
    await page.click("#decisions .dl-form summary");
    await page.fill('#decisions textarea[name="alternatives"]', "Option A");
    await page.fill('#decisions input[name="reevaluation"]', "2026-12-07");
    await page.click('#decisions button:has-text("Ajouter")');
    assert.match(await page.innerText("#decisions .dl-liste"), /Décision fictive[\s\S]*À réévaluer/);
    await page.click("#decisions .dl-liste summary");
    assert.match(await page.innerText("#decisions .dl-liste"), /Alternatives considérées\s*Option A/);
    await page.click('#decisions .dl-liste button:has-text("Modifier")');
    await page.fill('#decisions input[name="titre"]', "Décision fictive modifiée");
    await page.click('#decisions button:has-text("Enregistrer")');
    const l = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-decisions")));
    assert.equal(l.length, 1);
    assert.equal(l[0].titre, "Décision fictive modifiée");
    assert.equal(l[0].retenue, "Option B");
    assert.ok(l[0].modifiee);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : objectifs d'épargne (création, effort mensuel, alerte de double affectation)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.evaluate(async () => {
      const P = window.Ploutos._etat();
      await P.coffre.faire({ type: "solde", compte: "revolut-epargne", date: "2026-12-01", montant: 100000, inclutJour: true });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Épargne")');
    await page.click('button:has-text("Nouvel objectif")');
    await page.fill('[aria-label="Nom"]', "Voyage fictif");
    await page.fill('[aria-label="Montant cible"]', "1 800");
    await page.fill('[aria-label="Montant affecté"]', "600");
    await page.fill('[aria-label="Échéance"]', "2027-05-31");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-obj:has-text("Voyage fictif")');
    const t = await page.innerText('.pl-obj:has-text("Voyage fictif")');
    assert.match(t, /33 %/);
    assert.match(t, /effort théorique 200,00\s*€ \/ mois sur 6 mois/);
    assert.match(t, /Revolut épargne/);
    await page.click('button:has-text("Nouvel objectif")');
    await page.fill('[aria-label="Nom"]', "Urgence fictive");
    await page.fill('[aria-label="Montant cible"]', "1000");
    await page.fill('[aria-label="Montant affecté"]', "500");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-obj:has-text("Urgence fictive")');
    assert.match(await page.innerText(".pl-corps"), /Capital affecté deux fois[\s\S]*100,00\s*€ sont affectés à plusieurs objectifs/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : prévision de trésorerie (paliers, flux programmé, hypothèses, découvert)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.click('.pl-onglet:has-text("Prévision")');
    assert.match(await page.innerText(".pl-corps"), /Non disponible : aucun solde connu/);
    await page.evaluate(async () => {
      const P = window.Ploutos._etat();
      await P.coffre.faire({ type: "solde", compte: "lcl-courant", date: "2026-12-07", montant: 50000, inclutJour: true });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Prévision")');
    await page.waitForSelector(".pl-prev-form");
    await page.fill('.pl-prev-form [aria-label="Libellé"]', "Achat fictif");
    await page.fill('.pl-prev-form [aria-label="Date"]', "2026-12-20");
    await page.fill('.pl-prev-form [aria-label="Montant (€)"]', "800");
    await page.click('.pl-prev-form button:has-text("Ajouter")');
    await page.waitForSelector('.pl-ech li:has-text("Achat fictif")');
    const v = await page.innerText(".pl-corps");
    assert.match(v, /Dans 30 jours/);
    assert.match(v, /Découvert prévu le 20 déc\./);
    assert.match(v, /Confirmé/);
    await page.click('.pl-ech li:has-text("Achat fictif") button:has-text("Retirer")');
    await page.waitForSelector('.pl-ech li:has-text("Achat fictif")', { state: "detached" });
    await page.click('.pl-prev-hyp input[type="radio"] >> nth=2');
    await attendre(page, () => window.Ploutos._etat().etat.config.hypotheses?.depensesCourantes === "aucune");
    assert.ok(await page.locator(".pl-prev-courbe").count() === 1);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : simulateurs (calcul en direct, scénarios favorable / défavorable, enregistrement, comparaison, comptes intacts)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    const avant = await page.evaluate(() => { const e = window.Ploutos._etat().etat; return JSON.stringify([e.operations, e.config.soldes, e.config.comptes]); });
    await page.click('.pl-onglet:has-text("Simulations")');
    await page.waitForSelector(".pl-sim-res");
    let v = await page.innerText(".pl-corps");
    assert.match(v, /Valeur finale/);
    assert.match(v, /Défavorable[\s\S]*Central[\s\S]*Favorable/);
    assert.ok(await page.locator(".pl-sim-courbe").count() === 1);
    // Crédit : 200 000 € à 3,5 % sur 240 mois = 1 159,92 € par mois.
    await page.click('.pl-sim-types button:has-text("Crédit")');
    await page.waitForSelector(".pl-sim-res");
    assert.match(await page.innerText(".pl-sim-res"), /1\s159,92/);
    await page.fill('.pl-sim-champ:has-text("Taux nominal") input', "abc");
    await page.waitForSelector('.pl-sim-zone [role="alert"]');
    await page.fill('.pl-sim-champ:has-text("Taux nominal") input', "3,5");
    await page.fill('[aria-label="Nom du scénario"]', "Prêt fictif A");
    await page.click('button:has-text("Enregistrer le scénario")');
    await page.waitForSelector('.pl-sim-liste li:has-text("Prêt fictif A")');
    await page.fill('.pl-sim-champ:has-text("Durée") input', "300");
    await page.click('button:has-text("Enregistrer une copie")');
    await attendre(page, () => (window.Ploutos._etat().etat.config.simulations || []).length === 2);
    await page.waitForSelector('.pl-sim-liste li:has-text("Prêt fictif A (copie)")');
    await page.click('.pl-sim-liste li:nth-child(1) input[type="checkbox"]');
    await page.click('.pl-sim-liste li:nth-child(2) input[type="checkbox"]');
    await page.waitForSelector(".pl-sim-compare");
    v = await page.innerText(".pl-sim-compare");
    assert.match(v, /Durée[\s\S]*240 mois[\s\S]*300 mois/);
    assert.match(v, /Total des intérêts/);
    // Suppression avec confirmation dans la ligne.
    await page.click('.pl-sim-liste li:nth-child(2) button:has-text("Supprimer")');
    await page.click('.pl-sim-liste li:nth-child(2) button:has-text("Oui, supprimer")');
    await attendre(page, () => (window.Ploutos._etat().etat.config.simulations || []).length === 1);
    const apres = await page.evaluate(() => { const e = window.Ploutos._etat().etat; return JSON.stringify([e.operations, e.config.soldes, e.config.comptes]); });
    assert.equal(apres, avant, "les simulations ne touchent pas aux comptes");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : crédits et actifs suivis (contrat, capital restant estimé, remboursement, simulation pré-remplie, capital de départ)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.click('.pl-onglet:has-text("Comptes")');
    await page.waitForSelector('.pl-suivis');
    assert.match(await page.innerText(".pl-suivis"), /Aucun crédit suivi/);
    await page.click('.pl-carte:has-text("Crédits suivis") button:has-text("Ajouter")');
    const f = (n) => `.pl-form label:has-text("${n}") input`;
    await page.fill(f("Nom"), "Prêt fictif");
    await page.fill(f("Capital emprunté"), "200000");
    await page.fill(f("Taux nominal"), "3,5");
    await page.fill(f("Durée"), "240");
    await page.fill(f("Première échéance"), "2024-01");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector(".pl-credit");
    let v = await page.innerText(".pl-credit");
    assert.match(v, /Calculé d'après le contrat/i);
    assert.match(v, /1\s159,92/);
    assert.match(v, /décembre 2043/);
    assert.match(v, /204 échéances restantes/);
    await page.click('.pl-credit button:has-text("Noter un remboursement")');
    await page.fill('.pl-form label:has-text("Mois") input', "2025-06");
    await page.fill('.pl-form label:has-text("Montant") input', "20000");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-credit dt:has-text("Remboursé par anticipation")');
    assert.match(await page.innerText(".pl-credit"), /Remboursé par anticipation[\s\S]*20\s000,00/);
    // Actif suivi au cours × quantité.
    await page.click('.pl-carte:has-text("Autres actifs") button:has-text("Ajouter")');
    await page.fill(f("Nom"), "ETF fictif");
    await page.selectOption('.pl-form label:has-text("Méthode") select', "cours");
    await page.fill(f("Quantité"), "10");
    await page.fill(f("Cours unitaire"), "150");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-suivis li:has-text("ETF fictif")');
    assert.match(await page.innerText('.pl-suivis li:has-text("ETF fictif")'), /1\s500,00[\s\S]*Cours × quantité/);
    // Patrimoine net : comptes + actifs − capital restant dû, partiel s'il manque une valeur.
    // Démo : comptes sans solde connu, donc « partiel », jamais un faux 0 sur les comptes courants.
    const pn = await page.evaluate(() => window.Ploutos.patrimoineNet());
    assert.equal(pn.complet, false);
    assert.equal(pn.actifs, 150000);
    assert.equal(pn.net, pn.actifs - pn.dettes);
    assert.ok(pn.dettes > 15000000 && pn.dettes < 20000000, "capital restant dû calculé d'après le contrat");
    const tete = await page.innerText('.pl-carte:has(.pl-pn)');
    assert.match(tete, /Patrimoine \(partiel\)/);
    assert.doesNotMatch(tete, /Patrimoine net\n/, "une somme partielle n'est pas appelée patrimoine net");
    assert.match(tete, /Comptes courants\s+non disponible/);
    assert.match(tete, /Investissements\s+aucun suivi/);
    assert.match(tete, /Partiel : il manque solde de LCL compte courant/);
    // Simulation pré-remplie depuis le contrat : échéances de janvier 2024 à décembre 2026 comptées payées (36).
    await page.click('.pl-credit button:has-text("Simuler un remboursement anticipé")');
    await page.waitForSelector('.pl-sim-res');
    assert.match(await page.innerText(".pl-corps"), /Pré-rempli avec le contrat « Prêt fictif »/);
    assert.equal(await page.inputValue('.pl-sim-champ:has-text("Après combien") input'), "36");
    // Indépendance financière : capital de départ = actifs suivis (pas de compte d'épargne avec solde).
    await page.click('.pl-sim-types button:has-text("Indépendance")');
    await page.click('button:has-text("Partir de mes données")');
    await page.waitForSelector('.pl-encart:has-text("Capital pré-rempli")');
    assert.equal(await page.inputValue('.pl-sim-champ:has-text("Capital investi") input'), "1500");
    // Tous les comptes avec un solde : complet, appelé « Patrimoine net ».
    await page.evaluate(async () => { const P = window.Ploutos._etat();
      for (const c of P.etat.config.comptes) await P.coffre.faire({ type: "solde", compte: c.id, date: "2026-12-07", montant: 100000 });
      P.etat = P.coffre.etat; });
    await page.click('.pl-onglet:has-text("Comptes")');
    const complet = await page.evaluate(() => window.Ploutos.patrimoineNet());
    assert.equal(complet.complet, true);
    assert.equal(complet.liquidites, 200000);
    assert.equal(complet.epargne, 250000);
    assert.equal(complet.net, 450000 - complet.dettes);
    await page.waitForSelector('.pl-carte h2:text-is("Patrimoine net")');
    assert.match(await page.innerText('.pl-carte:has(.pl-pn)'), /Comptes courants\s+2\s000,00[\s\S]*= Patrimoine net/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : disponibilités (créneaux selon les règles, trajet saisi, plage protégée, conflits, rien d'écrit)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], versGitHub = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) versGitHub.push(r.url()); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#disponibilites");
    // Lundi 15 h à Paris : rendez-vous 16–17 h, mardi 10–11 h. Horaires pro 9–18 h, marge 15 min, pause 12 h 30–13 h 30.
    await page.click('#disponibilites button:has-text("Trouver des créneaux")');
    await page.waitForSelector(".dp-liste");
    let v = await page.innerText(".dp-liste");
    assert.match(v.split("\n")[0], /11:15 – 12:15/);
    assert.match(v, /mardi 8 décembre/);
    assert.doesNotMatch(v, /lundi 7 décembre/, "lundi : 45 min libres seulement autour du rendez-vous");
    // Trajet saisi pour l'événement de mardi : 90 min → le créneau de 9 h n'existe toujours pas, rien d'estimé.
    await page.click('#disponibilites summary:has-text("Temps de trajet")');
    await page.fill('[aria-label="Trajet pour Événement fictif (minutes)"]', "90");
    await page.press('[aria-label="Trajet pour Événement fictif (minutes)"]', "Enter");
    await attendre(page, () => JSON.parse(localStorage.getItem("nexus-trajets") || "{}")["Événement fictif|2026-12-08T10:00:00+01:00"]?.minutes === 90);
    // Plage protégée qui croise le rendez-vous de lundi → conflit signalé avec sa règle.
    await page.click('#disponibilites summary:has-text("Règles")');
    await page.fill('[aria-label="Nom de la plage protégée"]', "Sport fictif");
    await page.fill('[aria-label="Début de la plage protégée"]', "16:30");
    await page.fill('[aria-label="Fin de la plage protégée"]', "18:00");
    await page.click('#disponibilites button:has-text("Protéger")');
    await page.waitForSelector('.dp-conflits li:has-text("Sport fictif")');
    assert.match(await page.innerText(".dp-conflits"), /Plage protégée[\s\S]*Rendez-vous fictif[\s\S]*règles/);
    // Utiliser un créneau remplit le formulaire, sans rien créer.
    await page.click('#disponibilites button:has-text("Trouver des créneaux")');
    await page.click('.dp-liste li >> nth=0 >> button:has-text("Utiliser")');
    assert.equal(await page.inputValue('#nouvel-evenement input[type="date"]'), "2026-12-08");
    assert.equal(await page.inputValue('#nouvel-evenement input[type="time"]'), "11:15");
    assert.deepEqual(versGitHub, []);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : scénarios de semaine (copie isolée, déplacement, bloc fictif, conflit, comparaison, écarts à reporter)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], versGitHub = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) versGitHub.push(r.url()); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.chronos.semaine = { lundi: "2026-12-07", evenements: [{ titre: "Réunion fictive", debut: "2026-12-08T10:00:00+01:00", minutes: 60 }, { titre: "Dîner fictif", debut: "2026-12-10T20:00:00+01:00", minutes: 120 }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#scenarios");
    assert.match(await page.innerText("#scenarios"), /Aucun scénario/);
    await page.fill('#scenarios [aria-label="Nom du scénario"]', "Scénario fictif");
    await page.click('#scenarios button:has-text("Créer")');
    await page.waitForSelector("#scenarios .sc-grille");
    assert.match(await page.innerText("#scenarios .sc-chiffres"), /2 événements[\s\S]*3 h au total[\s\S]*0 conflit/);
    // Déplacer la réunion au jeudi 20 h 30 : chevauche le dîner.
    await page.click('#scenarios summary:has-text("Événements du scénario")');
    await page.selectOption('[aria-label="Jour de Réunion fictive"]', "4");
    await page.waitForFunction(() => document.querySelector('[aria-label="Jour de Réunion fictive"]')?.value === "4");
    await page.waitForSelector('[aria-label="Début de Réunion fictive"]', { state: "visible" });
    await page.fill('[aria-label="Début de Réunion fictive"]', "20:30");
    await page.press('[aria-label="Début de Réunion fictive"]', "Tab");
    await page.waitForSelector('#scenarios .dp-conflits li:has-text("se chevauchent")');
    // Bloc fictif ajouté (la liste reste ouverte après chaque modification).
    await page.fill('#scenarios [aria-label="Titre du bloc"]', "Sport fictif");
    await page.click('#scenarios .sc-liste ~ form button:has-text("Ajouter")');
    await page.waitForFunction(() => document.querySelector("#scenarios .sc-chiffres").innerText.includes("3 événements"));
    const comp = await page.innerText("#scenarios .sc-table");
    assert.match(comp, /Agenda réel\s+2\s+3 h[\s\S]*0/);
    assert.match(comp, /Scénario fictif\s+3\s+4 h\s+jeu\.\s+3 h\s+1/);
    // Application : liste des écarts, rien n'est envoyé.
    await page.click('#scenarios button:has-text("Préparer l\'application")');
    const ap = await page.innerText("#scenarios .sc-apercu");
    assert.match(ap, /Déplacer « Réunion fictive »/);
    assert.match(ap, /Ajouter « Sport fictif »/);
    await page.click('#scenarios button:has-text("J\'ai reporté ces changements")');
    await page.waitForSelector('#scenarios .sc-meta:has-text("reporté à la main")');
    assert.deepEqual(versGitHub, []);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : documents chiffrés (ajout, lien, rappel, ouverture) et calendrier financier dans la frise", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    // Un crédit avec jour de prélèvement : sa mensualité du 10 décembre va dans le calendrier.
    await page.evaluate(async () => {
      const P = window.Ploutos._etat();
      await P.coffre.faire({ type: "credit", credit: { id: "c1", nom: "Prêt fictif", capital: 1200000, taux: 0, dureeMois: 12, debut: "2026-06", assurance: 0, jour: 10, remboursements: [] } });
      await P.coffre.faire({ type: "programme", programme: { id: "p1", libelle: "Taxe fictive", date: "2026-12-12", montant: -30000 } });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Documents")');
    assert.match(await page.innerText(".pl-corps"), /Aucun document/);
    await page.click('.pl-carte:has-text("Documents") button:has-text("Ajouter")');
    await page.setInputFiles('.pl-dialogue input[type="file"]', { name: "contrat-fictif.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 contrat fictif") });
    assert.equal(await page.inputValue('.pl-form label:has-text("Nom") input'), "contrat-fictif");
    await page.selectOption('.pl-form label:has-text("Catégorie") select', "credit");
    await page.selectOption('.pl-form label:has-text("Relié à") select', "credit:c1");
    await page.fill('.pl-form label:has-text("Rappel le") input', "2026-12-09");
    await page.fill('.pl-form label:has-text("Texte du rappel") input', "Relire le contrat fictif");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-docs li:has-text("contrat-fictif")');
    const v = await page.innerText(".pl-corps");
    assert.match(v, /Contrat de crédit/);
    assert.match(v, /Crédit · Prêt fictif/);
    assert.match(v, /Rappels[\s\S]*Relire le contrat fictif/);
    // Le fichier relu est identique, et rien n'est en clair dans le stockage.
    const relu = await page.evaluate(async () => { const P = window.Ploutos._etat(); const id = P.etat.config.documents[0].id; return new TextDecoder().decode(await P.coffre.lireDocument(id)); });
    assert.equal(relu, "%PDF-1.4 contrat fictif");
    const [telechargement] = await Promise.all([page.waitForEvent("download"), page.click('.pl-docs li button:has-text("Télécharger")')]);
    assert.equal(telechargement.suggestedFilename(), "contrat-fictif.pdf");
    // Frise CHRONOS : mensualité calculée, flux confirmé, rappel.
    await page.keyboard.press("3");
    await page.waitForSelector("#frise .fr-jours");
    const frise = await page.innerText("#frise");
    assert.match(frise, /Mensualité · Prêt fictif/);
    assert.match(frise, /calculée d'après le contrat/);
    assert.match(frise, /Taxe fictive/);
    assert.match(frise, /Relire le contrat fictif/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : suivi du temps (sources mesurées, saisie, doublon Hevy, couverture) et rapports semaine / mois", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.chronos.semaine = { lundi: "2026-12-07", evenements: [{ titre: "Réunion client", debut: "2026-12-08T10:00:00+01:00", minutes: 60 }] };
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 75 }, semaines: [], records: [], dernieres: [],
      journal: { depuis: "2026-10-01", complet: false, modeles: {}, seances: [{ id: "a", titre: "Séance fictive", date: "2026-12-07", debut: "2026-12-07T07:00:00Z", minutes: 75, exercices: [] }, { id: "b", titre: "Séance fictive 2", date: "2026-11-20", debut: "2026-11-20T07:00:00Z", minutes: 50, exercices: [] }] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-ares-recup", JSON.stringify({ imports: [], jours: { "2026-12-07": { sommeil: 420, src: "Garmin" }, "2026-11-30": { sommeil: 400, src: "Garmin" } } }));
      localStorage.setItem("nexus-focus-historique", JSON.stringify([{ debut: "2026-12-07T09:00:00Z", effective: 25 }]));
    }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#budget-temps");
    const ligneBt = (n) => page.innerText(`#budget-temps .bt-ligne:has(.bt-nom:text-is("${n}"))`);
    assert.match(await ligneBt("Sommeil"), /7 h[\s\S]*Garmin \(import\)/);
    assert.match(await ligneBt("Sport"), /1 h 15[\s\S]*Hevy/);
    assert.match(await ligneBt("Travail"), /25[\s\S]*sessions focus/);
    assert.match(await ligneBt("Loisirs"), /non mesuré/);
    assert.match(await page.innerText("#budget-temps .bt-resume"), /mesuré : 8 h 40 sur 168 h \(3 catégories sur 9 avec une source\)/);
    // Saisie sport le jour de la séance Hevy : non comptée tant qu'elle n'est pas confirmée.
    await page.click('#budget-temps summary:has-text("Saisir du temps passé")');
    await page.fill('[aria-label="Date du temps saisi"]', "2026-12-07");
    await page.selectOption('[aria-label="Catégorie du temps saisi"]', "sport");
    await page.fill('[aria-label="Minutes"]', "30");
    await page.click('#budget-temps .cr-form button:has-text("Ajouter")');
    await page.waitForSelector('#budget-temps .nt-attention:has-text("Doublon possible")');
    assert.match(await ligneBt("Sport"), /1 h 15/);
    await page.click('#budget-temps button:has-text("Compter quand même")');
    await page.waitForFunction(() => /1 h 45/.test(document.querySelector('#budget-temps').innerText));
    assert.match(await ligneBt("Sport"), /1 h 45[\s\S]*Hevy \+ saisie/);
    // Rapport de la semaine : planifié connu, couverture, non mesuré jamais compté comme libre.
    let r = await page.innerText("#rapport-temps");
    assert.match(r, /Semaine du 07\/12/);
    assert.match(r, /Temps planifié\s+1 h/);
    assert.match(r, /Non mesuré/);
    assert.match(r, /Sessions focus\s+1 · 25/);
    // Mois de novembre : planifié non disponible, séance Hevy et sommeil du 30 comptés.
    await page.click('#rapport-temps [role="tab"]:has-text("Mois")');
    await page.click('#rapport-temps [aria-label="Période précédente"]');
    r = await page.innerText("#rapport-temps");
    assert.match(r, /novembre 2026/i);
    assert.match(r, /Temps planifié\s+non disponible/);
    assert.match(r, /Sport\s+50 min/);
    assert.match(r, /Sommeil\s+6 h 40/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PHÉMÈ : observatoire macro (valeur, période, source, révision, panne, série ancienne, zone)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const serie = (vals, p0) => vals.map((v, i) => ({ periode: p0(i), valeur: v }));
    d.macro = { lu: "2026-12-07", non_couverts: ["PMI : sous licence."], indicateurs: [
      { id: "hicp_fr", nom: "Inflation fictive", zone: "France", theme: "Inflation", unite: "%", source: "BCE", page: "https://example.com/i", periode: "2026-10", valeur: 0.9, precedent: { periode: "2026-09", valeur: 1.2 },
        serie: serie([1.1, 1.2, 0.9], (i) => "2026-0" + (8 + i)).map((x, i) => ({ ...x, periode: ["2026-08", "2026-09", "2026-10"][i] })), mise_a_jour: null, revisions: [{ periode: "2026-09", avant: 1.0, apres: 1.2, vu: "2026-11-30" }], erreur: false },
      { id: "pib_fr", nom: "PIB fictif", zone: "France", theme: "Croissance", unite: "%", source: "Eurostat", page: null, periode: "2025-Q1", valeur: -0.2, precedent: null, serie: [], mise_a_jour: "2026-11-28T11:00:00+0100", revisions: [], erreur: false },
      { id: "dfr", nom: "Taux fictif", zone: "Zone euro", theme: "Taux directeurs", unite: "%", source: "BCE", erreur: true },
    ] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("5");
    await page.click('[role="tab"]:has-text("Macro")');
    await page.waitForSelector(".mo-grille");
    const v = await page.innerText(".mo-grille");
    assert.match(v, /Inflation fictive\s+0,9 %\s+oct\. 2026 · −0,3 pt vs sept\. 2026/);
    assert.match(v, /Révisé : sept\. 2026 1,0 % → 1,2 %/);
    assert.match(v, /date de publication non fournie/);
    assert.match(v, /PIB fictif[\s\S]*T1 2025[\s\S]*Dernière période ancienne/);
    assert.match(v, /mis à jour le/);
    assert.match(v, /Taux fictif[\s\S]*Non disponible : BCE n'a pas répondu/);
    assert.match(await page.innerText("#vue"), /Non couverts : PMI/);
    await page.click('[role="tab"]:has-text("Zone euro")');
    assert.equal(await page.locator(".mo").count(), 1);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PHÉMÈ : suivi d'événements (propositions par mots-clés, ajout, ignorer, jalon, chronologie, note)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.pheme = [{ source: "Le Monde", rubrique: "À la une", erreur: false, articles: [
      { titre: "Budget fictif : le vote approche", lien: "https://example.com/b1", date: "2026-12-06T08:00+00:00", resume: "" },
      { titre: "Budget fictif, la réforme des retraites en débat", lien: "https://example.com/b2", date: "2026-12-07T08:00+00:00", resume: "" },
      { titre: "Météo fictive", lien: "https://example.com/m", date: "2026-12-07T08:00+00:00", resume: "" }] }];
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("5");
    await page.click('[role="tab"]:has-text("Suivis")');
    await page.fill('[aria-label="Événement à suivre"]', "Budget fictif");
    await page.fill('[aria-label="Mots-clés du suivi"]', "budget fictif");
    await page.click('button:has-text("Suivre")');
    await page.waitForSelector(".sv-liste");
    let v = await page.innerText(".sv-liste");
    assert.match(v, /le vote approche[\s\S]*à confirmer/);
    assert.doesNotMatch(v, /Météo/);
    await page.click('.sv-liste li:has-text("le vote approche") button:has-text("Ajouter")');
    await page.click('.sv-liste li:has-text("retraites") button:has-text("Ignorer")');
    await page.waitForSelector('.nt-vide:has-text("Aucun nouvel article")');
    await page.fill('[aria-label="Date du jalon"]', "2026-12-15");
    await page.fill('[aria-label="Texte du jalon"]', "Vote fictif");
    await page.click('button:has-text("Ajouter un jalon")');
    await page.waitForSelector('.sv-frise li.jalon');
    v = await page.innerText(".sv-frise");
    assert.match(v, /15\/12\/26\s+Vote fictif[\s\S]*06\/12\/26\s+Budget fictif : le vote approche/);
    await page.fill('[aria-label="Notes du suivi"]', "Note fictive");
    await page.press('[aria-label="Notes du suivi"]', "Tab");
    await attendre(page, () => JSON.parse(localStorage.getItem("nexus-suivis"))[0].note === "Note fictive");
    const sv = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-suivis"))[0]);
    assert.equal(sv.articles.length, 1);
    assert.deepEqual(sv.ignores, ["https://example.com/b2"]);
    assert.ok(!JSON.stringify(sv).includes("resume"), "pas de contenu d'article gardé");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("NEXUS : registre des intégrations (état, synchro, limites, coût ; inconnu quand on ne sait pas)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.pheme.push({ source: "BBC", rubrique: "World", articles: [], erreur: true });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("h");
    await page.click('#sante-pied button:has-text("Registre des intégrations")');
    await page.waitForSelector("#fenetre-integrations:not([hidden]) .ir-table");
    const ligne = (n) => page.innerText(`#integrations-corps tr:has(b:text-is("${n}"))`);
    assert.match(await ligne("Google (Gmail et Agenda)"), /OK[\s\S]*2 mails/);
    assert.match(await ligne("Hevy"), /INCONNU[\s\S]*non connecté/);
    assert.match(await ligne("Flux RSS (FT, Le Monde, BBC)"), /À SURVEILLER[\s\S]*1 flux en panne/);
    assert.match(await ligne("Banques (relevés)"), /ouvre PLOUTOS/);
    assert.match(await ligne("Garmin"), /aucun import sur cet appareil[\s\S]*inconnue/);
    assert.match(await ligne("Claude (Anthropic)"), /aucune IA hors HERMÈS/);
    await page.click(".ir-verite summary");
    assert.match(await page.innerText(".ir-verite"), /Opérations financières\s+Banques \(relevés importés\)\s+jamais modifiées/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#fenetre-integrations", { state: "hidden" });
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("NEXUS : sauvegarde de l'appareil (export vérifié, fichier modifié refusé, aperçu, copie avant restauration)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      if (!sessionStorage.getItem("init")) { sessionStorage.setItem("init", "1"); localStorage.setItem("nexus-routines", JSON.stringify([{ id: "r1", titre: "Routine fictive", frequence: "quotidienne", debut: "2026-12-01" }])); } }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.evaluate(() => ouvrirIntegrations());
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('.sv-sauvegarde button:has-text("Exporter")')]);
    assert.match(dl.suggestedFilename(), /^nexus-sauvegarde-2026-12-07\.json$/);
    const paquet = JSON.parse(require("fs").readFileSync(await dl.path(), "utf8"));
    assert.equal(paquet.format, "nexus-appareil");
    assert.ok(paquet.cles["nexus-routines"].includes("Routine fictive"));
    assert.ok(!("nexus-demarre" in paquet.cles), "clés passagères exclues");
    // Fichier modifié : refusé.
    const abime = { ...paquet, cles: { ...paquet.cles, "nexus-routines": "[]" } };
    await page.setInputFiles('.sv-sauvegarde input[type="file"]', { name: "abime.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(abime)) });
    await page.waitForSelector('.sv-zone:has-text("Empreinte invalide")');
    // On change l'état, puis on restaure le bon fichier : aperçu, copie de l'état actuel, rechargement.
    await page.evaluate(() => localStorage.setItem("nexus-routines", "[]"));
    await page.setInputFiles('.sv-sauvegarde input[type="file"]', { name: "ok.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(paquet)) });
    await page.waitForSelector('.sv-apercu:has-text("1 remplacé(s)")');
    const [avant] = await Promise.all([page.waitForEvent("download"), page.click('.sv-apercu button:has-text("Restaurer")')]);
    assert.match(avant.suggestedFilename(), /^nexus-avant-restauration-/);
    await page.waitForFunction(() => (localStorage.getItem("nexus-routines") || "").includes("Routine fictive"));
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Interconnexions : publications et jalons PHÉMÈ dans la frise, repère d'inflation dans PLOUTOS, actif vers la veille", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.calendrier_eco = { source: "Eurostat", jours: 14, evenements: [{ date: "2026-12-09", heure: "11:00", titre: "Inflation fictive - flash", principal: true, lien: null }, { date: "2026-12-09", heure: null, titre: "Tourisme fictif", principal: false, lien: null }] };
    d.macro = { indicateurs: [{ id: "hicp_fr", nom: "Inflation", zone: "France", unite: "%", source: "BCE", periode: "2026-10", valeur: 0.9, serie: [], revisions: [], erreur: false }], non_couverts: [] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-suivis", JSON.stringify([{ id: "s1", nom: "Suivi fictif", mots: "fictif", cree: "2026-12-01", articles: [], ignores: [], jalons: [{ date: "2026-12-10", texte: "Jalon fictif" }], note: "" }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#frise .fr-jours");
    const frise = await page.innerText("#frise");
    assert.match(frise, /Inflation fictive - flash[\s\S]*PHÉMÈ · Publication Eurostat · 11:00/);
    assert.doesNotMatch(frise, /Tourisme fictif/, "seulement les publications principales");
    assert.match(frise, /Jalon fictif[\s\S]*Jalon du suivi « Suivi fictif »/);
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.click('.pl-onglet:has-text("Simulations")');
    await page.waitForSelector(".pl-sim-repere");
    assert.match(await page.innerText(".pl-sim-repere"), /inflation France 0,9 % sur un an \(oct\. 2026, BCE\)/);
    await page.click('.pl-sim-repere button:has-text("Utiliser")');
    await page.waitForFunction(() => document.querySelector('.pl-sim-champ:has(.pl-sim-repere) input').value === "0,9");
    await page.evaluate(async () => { const P = window.Ploutos._etat(); await P.coffre.faire({ type: "actif", actif: { id: "x1", nom: "ETF fictif Monde", type: "etf", valeurs: [{ date: "2026-12-01", montant: 100000, methode: "releve" }] } }); P.etat = P.coffre.etat; });
    await page.click('.pl-onglet:has-text("Comptes")');
    await page.click('.pl-suivis li:has-text("ETF fictif Monde") button:has-text("Suivre l\'actualité")');
    await page.fill('[aria-label="Mots-clés de la règle"]', "ETF fictif Monde, FR0000000000");
    await page.click('.pl-dialogue button:has-text("Créer la règle")');
    await page.waitForSelector('.pl-suivis li:has-text("Dans la veille PHÉMÈ")');
    const regle = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-veille"))[0]);
    assert.equal(regle.active, false);
    assert.equal(regle.dossier, "Patrimoine");
    assert.ok(!JSON.stringify(regle).includes("1000"), "aucun montant dans la règle");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Règles et automatisations : signal dans Attention, écarter, nouvelle règle avec aperçu, historique", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], ecritures = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (r.method() !== "GET" && r.url().startsWith("https://")) ecritures.push(r.url()); });
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((d) => { window.NEXUS_DEMO = d; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    // Règle d'exemple active : la tâche en retard apparaît dans Attention, avec son origine et sa règle.
    const sig = page.locator('.nx-signal:has-text("Tâche en retard")');
    await sig.waitFor();
    assert.match(await sig.innerText(), /RÈGLE[\s\S]*HERMÈS · échéance[\s\S]*règle « Tâche qui arrive à échéance »/);
    await sig.locator('button:has-text("Écarter")').click();
    await page.waitForFunction(() => !document.querySelector('.nx-signal') || ![...document.querySelectorAll(".nx-signal")].some((x) => x.textContent.includes("Tâche en retard")));
    // La fenêtre des règles : exemples, état, historique (signalé puis écarté).
    await page.click('button.nx-bilans-btn:has-text("Règles")');
    await page.waitForSelector("#fenetre-regles:not([hidden])");
    const corps = await page.innerText("#regles-corps");
    assert.match(corps, /Active\nTâche qui arrive à échéance/);
    assert.match(corps, /Échéance financière proche[\s\S]*Non évaluable ici : coffre PLOUTOS fermé/);
    assert.match(corps, /écarté par toi · Tâche en retard/);
    assert.match(corps, /signalé · Tâche en retard/);
    // Nouvelle règle : événement de l'agenda dont le titre contient « fictif », avec aperçu.
    await page.click('#regles-corps button:has-text("Nouvelle règle")');
    await page.fill('.rg-editeur input[type="text"]', "Rendez-vous fictifs");
    await page.selectOption(".rg-editeur > label:nth-of-type(2) select", "evenement-agenda");
    await page.click('.rg-editeur button:has-text("Ajouter une condition")');
    await page.fill('.rg-cond input', "rendez-vous");
    await page.click('.rg-editeur button:has-text("Recalculer")');
    assert.match(await page.innerText(".rg-apercu"), /1 fait \(Rendez-vous fictif · 16:00/);
    await page.click('.rg-editeur button:has-text("Enregistrer")');
    await page.waitForSelector('.rg-regle:has-text("Rendez-vous fictifs")');
    assert.match(await page.innerText('.rg-regle:has-text("Rendez-vous fictifs")'), /si titre contient rendez-vous → signal dans Attention/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#fenetre-regles[hidden]", { state: "attached" });
    await page.waitForSelector('.nx-signal:has-text("Rendez-vous fictif")');
    // Désactiver la règle retire le signal ; rien n'est écrit ailleurs que sur l'appareil.
    await page.click('button.nx-bilans-btn:has-text("Règles")');
    await page.uncheck('.rg-regle:has-text("Rendez-vous fictifs") input[type="checkbox"]');
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => ![...document.querySelectorAll(".nx-signal")].some((x) => x.textContent.includes("Rendez-vous fictif")));
    assert.deepEqual(ecritures, []);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : routines (prévue, faite, reportée, annulée, bilan prévu / réalisé)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    // Lundi 7 décembre. Une routine quotidienne créée il y a 3 jours, faite 2 fois, une fois annulée.
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-routines", JSON.stringify([
        { id: "r1", titre: "Lecture fictive", frequence: "quotidienne", debut: "2026-12-04" },
        { id: "r2", titre: "Revue du week-end", frequence: "hebdomadaire", jours: [6, 7], debut: "2026-11-01" },
        { id: "r3", titre: "Loyer fictif", frequence: "mensuelle", jourMois: 31, debut: "2026-11-01" }]));
      localStorage.setItem("nexus-routines-journal", JSON.stringify({ "2026-12-04": { r1: { etat: "fait" } }, "2026-12-05": { r1: { etat: "annule" } }, "2026-12-06": { r1: { etat: "fait" } } })); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#routines");
    const z = () => page.innerText("#routines");
    assert.match(await z(), /Lecture fictive[\s\S]*À faire/);
    assert.doesNotMatch(await z().then((t) => t.split("Gérer")[0]), /Revue du week-end|Loyer fictif/, "rien d'autre prévu un lundi 7");
    await page.click("#routines summary");
    // 4 jours : 1 annulée non comptée, aujourd'hui pas encore fait → 2 / 3.
    assert.match(await page.innerText('#routines .rt-toutes li:has-text("Lecture fictive")'), /2 \/ 3 réalisées/);
    await page.click('#routines [aria-label="Lecture fictive : fait"]');
    assert.match(await page.innerText('#routines .rt-toutes li:has-text("Lecture fictive")'), /3 \/ 3 réalisées/);
    await page.click('#routines [aria-label="Lecture fictive : fait"]');
    await page.click('#routines button:has-text("Reporter à demain")');
    assert.match(await z(), /Reportée au mar\. 8 déc\./);
    // Demain : l'occurrence reportée s'ajoute à celle du jour.
    const demain = await page.evaluate(() => occurrencesRoutines("2026-12-08").map((o) => o.r.id + (o.reportee ? "+report" : "")));
    assert.deepEqual(demain.sort(), ["r1", "r1+report"]);
    await page.click('#routines button:has-text("Rétablir")');
    await page.click('#routines button:has-text("Annuler aujourd\'hui")');
    assert.match(await z(), /Annulée aujourd'hui/);
    // Mensuelle le 31 : tombe le 30 en novembre (mois plus court).
    assert.equal(await page.evaluate(() => routinePrevue({ frequence: "mensuelle", jourMois: 31, debut: "2026-01-01" }, "2026-11-30")), true);
    // Création d'une routine hebdomadaire.
    await page.fill('#routines [aria-label="Nom de la routine"]', "Sport fictif");
    await page.selectOption('#routines [aria-label="Fréquence"]', "hebdomadaire");
    await page.click('#routines button:has-text("Créer")');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-routines")).find((r) => r.titre === "Sport fictif").jours.join()), "1,2,3,4,5");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : budget temps (cible, planifié par mots-clés, mesuré seulement avec une source)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.chronos.semaine = { lundi: "2026-12-07", evenements: [
      { titre: "École – bachelor", debut: "2026-12-07T09:30:00+01:00", minutes: 480 },
      { titre: "Séance de sport", debut: "2026-12-08T18:00:00+01:00", minutes: 90 },
      { titre: "Rendez-vous mystère", debut: "2026-12-09T12:00:00+01:00", minutes: 60 }] };
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 75 }, semaines: [], records: [], dernieres: [] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-focus-historique", JSON.stringify([{ debut: Date.parse("2026-12-07T10:00:00Z"), fin: Date.parse("2026-12-07T10:50:00Z"), prevue: 50, effective: 45, tache: "", issue: "terminee" },
        { debut: Date.parse("2026-12-04T10:00:00Z"), fin: 0, prevue: 25, effective: 25, tache: "", issue: "terminee" }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("3");
    await page.waitForSelector("#budget-temps");
    const ligne = (n) => page.innerText(`#budget-temps .bt-ligne:has(.bt-nom:text-is("${n}"))`);
    assert.match(await ligne("Apprentissage"), /6 h\s+8 h\s+non mesuré/);
    assert.match(await ligne("Sport"), /1 h 30\s+1 h 15\s+Hevy/);
    assert.match(await ligne("Travail"), /0 h\s+0 h 45\s+sessions focus/, "seule la session de cette semaine compte");
    assert.match(await ligne("Sommeil"), /56 h\s+0 h\s+non mesuré/);
    assert.match(await page.innerText("#budget-temps"), /Non classé : 1 h \(1 événement\)/);
    assert.match(await page.innerText("#budget-temps"), /Cibles : 168 h sur 168/);
    // Ajouter un mot-clé classe l'événement.
    await page.click('#budget-temps button:has-text("Personnaliser les catégories")');
    await page.fill('#budget-temps [aria-label="Mots-clés pour Loisirs"]', "mystere");
    await page.press('#budget-temps [aria-label="Mots-clés pour Loisirs"]', "Tab");
    assert.match(await ligne("Loisirs"), /8 h\s+1 h/);
    assert.doesNotMatch(await page.innerText("#budget-temps"), /Non classé/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("NEXUS : bilans transversaux (périodes, sources, non disponible, lien vers le module)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.bilan.recentes = [{ titre: "Tâche fictive", fermee: "2026-12-03" }, { titre: "Autre fictive", fermee: "2026-11-20" }];
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      calendrier: { depuis: "2026-09-01", jours: [{ date: "2026-11-25", seances: 1, volume: 4000, minutes: 50 }, { date: "2026-12-02", seances: 1, volume: 4500, minutes: 55 }, { date: "2026-12-07", seances: 1, volume: 5000, minutes: 60 }] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-mode", "journee");
      localStorage.setItem("nexus-decisions", JSON.stringify([{ id: "d1", date: "2026-12-02", titre: "Décision fictive" }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.click(".nx-bilans-btn");
    await page.waitForSelector("#fenetre-bilans:not([hidden])");
    const sec = (m) => page.innerText(`#bilans-corps .bl-section[aria-label="${m}"]`);
    assert.match(await page.innerText("#bilans-corps"), /Bilan · décembre 2026/);
    assert.match(await sec("HERMÈS"), /Tâches bouclées\s*1\b/);
    assert.match(await sec("HERMÈS"), /Décisions notées\s*1\b/);
    assert.match(await sec("ARÈS"), /Séances\s*2\b[\s\S]*1 h 55/);
    assert.match(await sec("PLOUTOS"), /non disponible[\s\S]*ouvre PLOUTOS/);
    // Trimestre : la tâche du 20 novembre compte, ARÈS 3 séances.
    await page.click('#bilans-corps [role="tab"]:has-text("Ce trimestre")');
    assert.match(await page.innerText("#bilans-corps"), /4e trimestre 2026/);
    assert.match(await sec("ARÈS"), /Séances\s*3\b/);
    // Année : période plus ancienne que l'historique publié, dit tel quel.
    await page.click('#bilans-corps [role="tab"]:has-text("Cette année")');
    assert.match(await sec("ARÈS"), /depuis le mar\. 1 sept\./);
    assert.match(await sec("HERMÈS"), /période plus ancienne non disponible/);
    // Un chiffre mène à son module.
    await page.click('#bilans-corps .bl-section[aria-label="ARÈS"] button.bl-valeur >> nth=0');
    await attendre(page, () => location.hash === "#ares");
    assert.equal(await page.isHidden("#fenetre-bilans"), true);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("HERMÈS : projets (jalons, sous-tâche bloquée par une dépendance, décision liée, historique)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-decisions", JSON.stringify([{ id: "d1", date: "2026-12-02", titre: "Choix fictif", projet: "Projet fictif" }])); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.keyboard.press("2");
    await page.waitForSelector("#projets");
    await page.fill('#projets [aria-label="Nom du projet"]', "Projet fictif");
    await page.fill('#projets [aria-label="Échéance du projet"]', "2027-01-31");
    await page.click('#projets button:has-text("Créer")');
    await page.waitForSelector("#projets .pj-detail");
    await page.fill('#projets [aria-label="Titre du jalon"]', "Jalon fictif");
    await page.fill('#projets [aria-label="Date du jalon"]', "2026-12-20");
    await page.click('#projets button:has-text("+ Jalon")');
    await page.fill('#projets [aria-label="Titre de la sous-tâche"]', "Étape A");
    await page.click('#projets button:has-text("+ Sous-tâche")');
    await page.fill('#projets [aria-label="Titre de la sous-tâche"]', "Étape B");
    await page.selectOption('#projets [aria-label="Bloquée par"]', { label: "après : Étape A" });
    await page.click('#projets button:has-text("+ Sous-tâche")');
    assert.match(await page.innerText('#projets .pj-liste li:has-text("Étape B")'), /bloquée par Étape A/);
    assert.equal(await page.isDisabled('#projets [aria-label="Sous-tâche faite : Étape B"]'), true);
    assert.match(await page.innerText("#projets .pj-tete"), /0 \/ 1 jalons franchis · 0 \/ 2 sous-tâches faites · 1 bloquée/);
    await page.check('#projets [aria-label="Sous-tâche faite : Étape A"]');
    assert.equal(await page.isDisabled('#projets [aria-label="Sous-tâche faite : Étape B"]'), false, "débloquée quand A est faite");
    assert.match(await page.innerText('#projets section[aria-label="Liens"]'), /Choix fictif/);
    await page.selectOption('#projets [aria-label="Lier une tâche"]', { label: "Tâche en retard" });
    assert.match(await page.innerText('#projets section[aria-label="Liens"]'), /Tâche en retard[\s\S]*HISTORIQUE[\s\S]*Tâche liée/i);
    assert.ok(await page.locator("#projets .pj-frise").count() === 1);
    assert.doesNotMatch(await page.innerText("#projets"), /\d+ ?%/, "aucun pourcentage de progression");
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("CHRONOS : semaine idéale (modèle, comparaison à l'agenda, aperçu puis application aux cibles)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.chronos.semaine = { lundi: "2026-12-07", evenements: [{ titre: "Séance de sport", debut: "2026-12-08T18:30:00+01:00", minutes: 120 }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.keyboard.press("3");
    await page.waitForSelector("#semaine-ideale");
    const ligne = (n) => page.innerText(`#semaine-ideale .si-comp-l:has(span:text-is("${n}"))`);
    // Classique : travail 7 h 30 × 5 = 37,5 h ; sport 2 × 1,5 = 3 h, l'agenda en a 2 h → −1 h.
    assert.match(await ligne("Travail"), /37,5 h\s+0 h\s+−37,5 h/);
    assert.match(await ligne("Sport"), /3 h\s+2 h\s+−1 h/);
    assert.equal(await page.locator("#semaine-ideale .si-grille rect[stroke-dasharray]").count(), 1, "l'événement réel est dessiné");
    // Aperçu, puis application aux cibles du budget temps.
    await page.click('#semaine-ideale button:has-text("Appliquer aux cibles…")');
    assert.match(await page.innerText("#semaine-ideale .si-apercu"), /Travail : 35 h → 37,5 h/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-budget-temps")), null, "rien n'est changé avant validation");
    await page.click('#semaine-ideale .si-apercu button.nt-btn');
    const bt = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-budget-temps")));
    assert.equal(bt.categories.find((c) => c.id === "travail").cible, 37.5);
    assert.equal(bt.categories.find((c) => c.id === "sommeil").cible, 56, "catégorie absente du modèle inchangée");
    assert.match(await page.innerText('#budget-temps .bt-ligne:has(.bt-nom:text-is("Travail"))'), /37,5 h/);
    // Modèle personnalisé : dupliquer puis ajouter un bloc.
    await page.click('#semaine-ideale button:has-text("Dupliquer")');
    await page.selectOption('#semaine-ideale [aria-label="Jour du bloc"]', "7");
    await page.fill('#semaine-ideale [aria-label="Début du bloc"]', "10:00");
    await page.fill('#semaine-ideale [aria-label="Fin du bloc"]', "11:00");
    await page.selectOption('#semaine-ideale [aria-label="Catégorie du bloc"]', "loisirs");
    await page.click('#semaine-ideale button:has-text("+ Bloc")');
    const l = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-semaines-ideales")));
    assert.equal(l.length, 6);
    assert.ok(l[5].blocs.some((b) => b.jour === 7 && b.categorie === "loisirs"));
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : revue financière (période précédente, navigation, anomalies justifiables)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.evaluate(async () => {
      const M = window.PloutosMoteur, P = window.Ploutos._etat();
      const l = ["01/06/2026;0,00;;01234 567890A"];
      for (let m = 6; m <= 11; m++) l.push(`10/${String(m).padStart(2, "0")}/2026;-50,00;Carte;;CB MONOPRIX FICTIF;;`);
      l.push("20/11/2026;-600,00;Carte;;CB MONOPRIX FICTIF;;");
      await P.coffre.faire({ ...M.actionImport(M.lireReleve(M.lireCsv(l.join("\n")), { nomFichier: "x.csv" }), "i1"), id: "a1", t: "2026-12-07T10:00:00Z" });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Revue")');
    await page.waitForSelector(".pl-revue-nav");
    assert.match(await page.innerText(".pl-revue-nav"), /Décembre 2026/);
    await page.click('[aria-label="Période précédente"]');
    const v = await page.innerText(".pl-corps");
    assert.match(v, /Novembre 2026/);
    assert.match(v, /Dépenses\s*650,00\s*€\s*\+600,00\s*€ vs précédente/);
    assert.match(v, /Dépense inhabituelle : .*600,00 €/i);
    await page.click('.pl-revue-anom button:has-text("Dépense inhabituelle")');
    await attendre(page, () => window.Ploutos._etat().onglet === "operations" && window.Ploutos._etat().filtres.ids?.length === 1);
    await page.click('.pl-onglet:has-text("Revue")');
    await page.click('.pl-segment:has-text("Année")');
    assert.match(await page.innerText(".pl-corps"), /Période couverte en partie/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("HERMÈS : analyse (comptes sans score, dans les délais, backlog par semaine)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    // Sans les nouveaux champs : le détail est annoncé non disponible.
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.keyboard.press("2");
    await page.waitForSelector(".an-hermes");
    assert.match(await page.innerText(".an-hermes"), /par semaine : non disponible/);
    assert.match(await page.innerText(".an-hermes"), /2\s*Tâches ouvertes\s*1 en retard/);
    await page.close();
    const p2 = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    p2.on("pageerror", (e) => erreurs.push(e.message));
    await p2.clock.install({ time: new Date(MAINTENANT) });
    d.hermes.bilan.semaines = d.hermes.bilan.semaines.map((x, k) => ({ ...x, a_temps: k ? 1 : 0, en_retard: k === 5 ? 2 : 0, restantes: [4, 5, 5, 3, 3, 2][k] }));
    await p2.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await p2.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await p2.keyboard.press("2");
    await p2.waitForSelector(".an-table");
    const l = await p2.innerText(".an-l.courante");
    assert.match(l, /Cette semaine\s+6\s+5\s+1\s+2\s+2\s*▼/);
    assert.doesNotMatch(await p2.innerText(".an-hermes"), /score\s*:|\d+\s*\/\s*100/i);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : analyse périodique (objectif au prorata des jours exacts, historique des objectifs, période partielle)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [],
      dernieres: [{ titre: "Séance fictive", exercices: ["Squat"], date: "2026-12-05T17:00:00+00:00", minutes: 60, volume: 5000 }],
      calendrier: { depuis: "2026-11-10", jours: [["2026-11-10", 50], ["2026-11-12", 50], ["2026-11-16", 60], ["2026-11-18", 60], ["2026-11-20", 60], ["2026-11-21", 60], ["2026-12-05", 60]].map(([date, minutes]) => ({ date, seances: 1, volume: 4000, minutes })) } };
    // Objectif de 3 séances jusqu'au 15 novembre, puis 4.
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-ares-objectifs", JSON.stringify([{ depuis: null, objectif: 3 }, { depuis: "2026-11-16", objectif: 4 }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.keyboard.press("6");
    await page.click('.ax-onglets [role="tab"]:has-text("Entraînement")');
    await page.waitForSelector("#ax-periodes");
    await page.click('#ax-periodes [aria-label="Période précédente"]');
    const t = await page.innerText("#ax-periodes");
    // Novembre lu depuis le 10 : sem. du 9 (10-15, 6 j × 3/7) + sem. du 16 (7 j × 4/7 = 4) + 23 (4) + 30 (1 j × 4/7).
    // 18/7 + 4 + 4 + 4/7 = 22/7 + 8 = 11,1.
    assert.match(t, /6\s*Séances/);
    assert.match(t, /objectif 11,1 sur la période/);
    assert.match(t, /Historique Hevy lu à partir du mar\. 10 nov\./);
    assert.match(t, /1 \/ 2\s*Semaines complètes à l'objectif/, "sem. du 16 : 4 séances ≥ 4 ; sem. du 23 : 0");
    await page.click('#ax-periodes [role="tab"]:has-text("Dernière séance")');
    assert.match(await page.innerText("#ax-periodes"), /Séance fictive[\s\S]*Squat/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Météo : aucun appel sans ville, recherche, coordonnées arrondies, prévisions, source et heure, panne sans zéro", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [], appels = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    let enPanne = false;
    await page.route("https://geocoding-api.open-meteo.com/**", (r) => { appels.push(r.request().url()); r.fulfill({ contentType: "application/json",
      body: JSON.stringify({ results: [{ name: "Lyon", admin1: "Auvergne-Rhône-Alpes", country: "France", latitude: 45.74846, longitude: 4.84671 }] }) }); });
    await page.route("https://api.open-meteo.com/**", (r) => { appels.push(r.request().url());
      if (enPanne) return r.fulfill({ status: 503, body: "" });
      r.fulfill({ contentType: "application/json", body: JSON.stringify({
        current: { temperature_2m: 6.4, apparent_temperature: 3.2, weather_code: 3, wind_speed_10m: 14.6 },
        daily: { time: ["2026-12-07", "2026-12-08", "2026-12-09"], weather_code: [3, 61, 0], temperature_2m_min: [2.1, 4, -1.4],
          temperature_2m_max: [8.6, 9.2, 5], precipitation_probability_max: [10, 80, null] } }) }); });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-mode", "matin"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("[data-meteo]");
    assert.deepEqual(appels, [], "aucun appel tant qu'aucune ville n'est choisie");
    await page.fill("[data-meteo] input", "Lyon");
    await page.click('[data-meteo] button:has-text("Chercher")');
    await page.click('[data-meteo] .mt-resultats button:has-text("Lyon")');
    await page.waitForSelector("[data-meteo] .mt-temp");
    assert.match(appels.at(-1), /latitude=45\.75&longitude=4\.85/, "coordonnées arrondies");
    const t = await page.innerText("[data-meteo]");
    assert.match(t, /Météo · Lyon/);
    assert.match(t, /6\u202f°C/);
    assert.match(t, /Couvert/);
    assert.match(t, /Demain[\s\S]*Pluie faible[\s\S]*4° \/ 9°[\s\S]*pluie 80 %/);
    assert.match(t, /pluie non disponible/, "probabilité absente : pas de 0 %");
    assert.match(t, /Open-Meteo · à l'instant/);
    // Panne : on garde la dernière mesure, marquée comme telle.
    enPanne = true;
    await page.click('[data-meteo] button:has-text("Actualiser")');
    await page.waitForSelector("[data-meteo] .nt-etat.alerte");
    assert.match(await page.innerText("[data-meteo]"), /6\u202f°C[\s\S]*open-meteo injoignable/);
    // Studio : la carte fait partie de la bibliothèque.
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PLOUTOS : budgets (création avec moyenne réelle, consommé, restant, hors budget, carte en vue globale, méthode enveloppes)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.evaluate(async () => {
      const M = window.PloutosMoteur, P = window.Ploutos._etat();
      const l = ["01/06/2026;0,00;;01234 567890A", "10/09/2026;-50,00;Carte;;CB MONOPRIX FICTIF;;", "10/10/2026;-50,00;Carte;;CB MONOPRIX FICTIF;;",
        "10/11/2026;-650,00;Carte;;CB MONOPRIX FICTIF;;", "05/12/2026;-80,00;Carte;;CB MONOPRIX FICTIF;;", "06/12/2026;-30,00;Carte;;CB FNAC FICTIF;;"];
      await P.coffre.faire({ ...M.actionImport(M.lireReleve(M.lireCsv(l.join("\n")), { nomFichier: "x.csv" }), "i1"), id: "a1", t: "2026-12-07T10:00:00Z" });
      P.etat = P.coffre.etat;
    });
    await page.click('.pl-onglet:has-text("Budgets")');
    await page.click('button:has-text("Créer un budget")');
    const cat = await page.evaluate(() => window.Ploutos._etat().etat.operations[Object.keys(window.Ploutos._etat().etat.operations).find((k) => window.Ploutos._etat().etat.operations[k].montant === -8000)].categorie);
    await page.selectOption('.pl-dialogue select[aria-label="Catégorie ou groupe"]', cat);
    assert.match(await page.innerText(".pl-dialogue"), /Moyenne réelle des 3 mois précédents : 250,00\s*€/);
    await page.fill('.pl-dialogue input[aria-label="Montant mensuel"]', "100");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    await page.waitForSelector(".pl-bud");
    const v = await page.innerText(".pl-corps");
    assert.match(v, /Budget du mois\s*100,00\s*€/);
    assert.match(v, /Consommé\s*80,00\s*€\s*80 % du budget/);
    assert.match(v, /Restant\s*20,00\s*€/);
    assert.match(v, /Hors budget\s*30,00\s*€/);
    // Novembre : pas de budget (il commence en décembre).
    await page.click('[aria-label="Mois précédent"]');
    assert.match(await page.innerText(".pl-corps"), /Aucun budget actif ce mois-ci/);
    await page.click('button:has-text("Revenir à")');
    // Enveloppes à partir de décembre : la méthode est datée et listée.
    await page.click('.pl-segment:has-text("Enveloppes")');
    await page.waitForSelector('.pl-segment[aria-selected="true"]:has-text("Enveloppes")');
    assert.match(await page.innerText(".pl-corps"), /Historique : Enveloppes depuis décembre 2026/);
    // 50/30/20 sans revenu importé : non disponible, jamais calculé sur zéro ; réglages validés à 100 %.
    await page.click('.pl-segment:has-text("50/30/20")');
    await page.waitForSelector('.pl-segment[aria-selected="true"]:has-text("50/30/20")');
    assert.match(await page.innerText(".pl-corps"), /Non disponible : aucun revenu importé sur ce mois/);
    await page.click('.pl-corps button:has-text("Régler")');
    await page.fill('.pl-dialogue input[aria-label="Besoins (%)"]', "60");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    assert.match(await page.innerText("body"), /La répartition doit faire 100 % \(actuellement 110 %\)/);
    await page.fill('.pl-dialogue input[aria-label="Envies (%)"]', "20");
    await page.locator('.pl-dialogue select[data-groupe]').first().selectOption("besoins");
    await page.click('.pl-dialogue button:has-text("Enregistrer")');
    await page.waitForSelector(".pl-dialogue", { state: "detached" });
    await page.waitForFunction(() => { const r = window.Ploutos._etat().etat.config.repartition; return r && r.groupes; });
    const cfg = await page.evaluate(() => window.Ploutos._etat().etat.config.repartition);
    assert.equal(cfg.historique[0].besoins, 60); assert.equal(Object.values(cfg.groupes)[0], "besoins");
    await page.click('.pl-segment:has-text("Base zéro")');
    await page.waitForSelector('.pl-segment[aria-selected="true"]:has-text("Base zéro")');
    assert.match(await page.innerText(".pl-corps"), /Base zéro[\s\S]*Non disponible/);
    assert.match(await page.innerText(".pl-corps"), /Historique : Base zéro depuis décembre 2026/, "la dernière méthode choisie pour un mois remplace la précédente pour ce mois");
    await page.click('.pl-onglet:has-text("Vue globale")');
    assert.match(await page.innerText(".pl-corps"), /Budget de décembre[\s\S]*80,00\s*€ \/ 100,00\s*€/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Préparation de rendez-vous par associations et engagements (potentiel, validé, dépassé, réalisé)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.mails[0] = { ...d.hermes.mails[0], de: "Alice Fictive", adresse: "alice@exemple.fr", objet: "Devis Atlas" };
    d.hermes.envoyes = { fils: [{ fil: "f1", id: "x1", a: "Alice Fictive", a_adresse: "alice@exemple.fr", objet: "Planning Atlas", envoye: "2026-12-05T10:00:00+00:00", messages: 1, repondu: false, reponse: null, lien: "https://mail.google.com/mail/u/0/#all/x1" },
      { fil: "f2", id: "x2", a: "Quelqu'un d'autre", a_adresse: "autre@exemple.fr", objet: "Sans rapport", envoye: "2026-12-05T10:00:00+00:00", messages: 1, repondu: false, reponse: null, lien: "https://mail.google.com/mail/u/0/#all/x2" }] };
    d.hermes.taches.push({ id: "t3", titre: "Relire la maquette Atlas", quand: "demain", echeance: "2026-12-08", retard: false, lien: null, manuelle: true });
    d.chronos.bientot[0] = { ...d.chronos.bientot[0], titre: "Point projet Atlas", participants: [{ nom: "Alice Fictive", adresse: "alice@exemple.fr", reponse: "accepted" }],
      documents: [{ titre: "Ordre du jour", lien: "https://docs.example/odj" }], visio: "https://visio.example/abc" };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-projets", JSON.stringify([{ id: "pj1", nom: "Atlas", statut: "actif", jalons: [], sousTaches: [], taches: [], cree: "2026-12-01T10:00:00Z", historique: [] },
        { id: "pj2", nom: "Autre chose", statut: "actif", jalons: [], sousTaches: [], taches: [], cree: "2026-12-01T10:00:00Z", historique: [] }]));
      localStorage.setItem("nexus-decisions", JSON.stringify([{ id: "d1", titre: "Choix du prestataire", retenue: "Studio B", date: "2026-11-20", projet: "Atlas" }, { id: "d2", titre: "Sans lien", date: "2026-11-21" }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    // Engagements : noté depuis un mail → potentiel ; validé ; un autre dépassé ; puis réalisé.
    await page.keyboard.press("2");
    await page.waitForSelector("#engagements");
    await page.fill('#engagements input[aria-label="Engagement"]', "Envoyer le planning");
    await page.selectOption('#engagements select[aria-label="Mail source"]', "m:m1");
    assert.equal(await page.inputValue('#engagements input[aria-label="Personne"]'), "Alice Fictive");
    await page.fill('#engagements input[aria-label="Échéance"]', "2026-12-10");
    await page.click('#engagements button:has-text("Noter")');
    await page.click('#engagements [role="tab"]:has-text("Potentiels")');
    assert.match(await page.innerText("#engagements"), /Potentiel\s*Envoyer le planning[\s\S]*mail : Devis Atlas/i);
    await page.click('#engagements .eg button:has-text("Valider")');
    await page.fill('#engagements input[aria-label="Engagement"]', "Rendre le rapport");
    await page.fill('#engagements input[aria-label="Personne"]', "Prof fictif");
    await page.fill('#engagements input[aria-label="Échéance"]', "2026-12-01");
    await page.click('#engagements button:has-text("Noter")');
    await page.click('#engagements [role="tab"]:has-text("Dépassés")');
    assert.match(await page.innerText("#engagements"), /Dépassé\s*Rendre le rapport/i);
    await page.click('#engagements .eg button:has-text("Réalisé")');
    await page.click('#engagements [role="tab"]:has-text("Réalisés")');
    assert.match(await page.innerText("#engagements"), /Rendre le rapport/);
    // Préparation du rendez-vous Atlas.
    await page.keyboard.press("3");
    await page.waitForSelector("#preparation");
    await page.click('#preparation li:has-text("Point projet Atlas") button:has-text("Préparer")');
    await page.waitForSelector("#fenetre-prep:not([hidden])");
    const p = await page.innerText("#prep-corps");
    assert.match(p, /Rejoindre la visio/);
    assert.match(p, /Participants\s*Alice Fictive\s*alice@exemple\.fr · a accepté/);
    assert.match(p, /Derniers échanges[\s\S]*Devis Atlas[\s\S]*Planning Atlas/);
    assert.doesNotMatch(p, /Sans rapport/);
    assert.match(p, /Projets associés\s*Atlas/);
    assert.doesNotMatch(p, /Autre chose/);
    assert.match(p, /Tâches ouvertes\s*Relire la maquette Atlas/);
    assert.match(p, /Engagements\s*Envoyer le planning/);
    assert.match(p, /Décisions précédentes\s*Choix du prestataire : Studio B/);
    assert.doesNotMatch(p, /Sans lien/);
    assert.match(p, /Documents\s*Ordre du jour\s*invitation/);
    assert.match(p, /Règle : /);
    await page.keyboard.press("Escape");
    assert.equal(await page.isHidden("#fenetre-prep"), true);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : onglets, classement par muscle, fiche, historique des objectifs, correction des muscles", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const t = (kg, reps) => ["t", kg, reps, null, null, null];
    const S = (id, date, exos) => ({ id, titre: "Séance " + id, date, debut: date + "T17:00:00Z", minutes: 60, exercices: exos.map(([m, n, series]) => ({ m, n, s: series })) });
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      journal: { depuis: "2026-11-02", complet: false,
        modeles: { DC: { p: "chest", s: ["triceps"], type: "weight_reps", titre: "Développé couché" }, TR: { p: "lats", s: ["biceps"], type: "bodyweight_reps", titre: "Tractions" } },
        seances: [S("a", "2026-12-02", [["DC", "Développé couché", [["e", 40, 10, null, null, null], t(80, 5), t(80, 5), t(80, 5), t(80, 5)]], ["TR", "Tractions", [t(0, 8), t(0, 8)]], ["ZZ", "Exercice perso", [t(10, 10)]]]),
          S("b", "2026-11-18", [["DC", "Développé couché", [t(75, 5)]]])] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-ares-config", JSON.stringify({ objectifs: [{ depuis: null, muscles: { chest: 8, lats: 4 } }, { depuis: "2026-11-30", muscles: { chest: 4, lats: 4 } }] })); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    assert.match(await page.innerText(".ax-onglets"), /Vue d'ensemble[\s\S]*Muscles[\s\S]*Entraînement/);
    await page.click('.ax-onglets [role="tab"]:has-text("Muscles")');
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-ares-onglet")), "muscles");
    await page.waitForSelector("#ax-muscles .ax-classement");
    await page.click('#ax-muscles [role="tab"]:has-text("Semaine dernière")');
    const cl = await page.innerText("#ax-muscles .ax-classement");
    // Semaine du 30 nov. : objectif 4 (changé ce jour-là) ; 4 séries de travail, échauffement exclu = 100 % = Master.
    assert.match(cl, /Pectoraux\s*Master\s*4\s*4\s*100 %/);
    assert.match(cl, /Dorsaux\s*Gold\s*2\s*4\s*50 %/);
    assert.match(cl, /Triceps\s*sans objectif\s*2/, "secondaire pondéré 4 × 0,5, mais pas de classement sans objectif");
    assert.match(await page.innerText("#ax-muscles"), /1 série\(s\) d'exercices non classifiés, non évaluées/);
    // Silhouette colorée selon le niveau ; clic = fiche du muscle.
    const pecs = await page.locator('.ax-zone.mi[data-muscle="chest"]').count();
    assert.ok(pecs >= 2); assert.equal(await page.locator('.ax-zone.mi.colore[data-muscle="chest"]').count(), pecs);
    await page.locator('.ax-zone.mi[data-muscle="lats"]').last().click();
    const fiche = await page.innerText("#ax-detail");
    assert.match(fiche, /Dorsaux[\s\S]*Gold[\s\S]*Tractions/);
    // Semaine d'avant (objectif 8) : 1 série = 12,5 % = Bronze dans l'historique, sans réécrire le passé.
    assert.ok(await page.locator("#ax-muscles .ax-hm-c.nl").count() > 0, "semaines non lues hachurées");
    // Nouvel objectif à partir d'aujourd'hui : la semaine dernière reste Master.
    await page.click('summary:has-text("Objectifs et seuils")');
    await page.fill('[aria-label="Objectif Pectoraux"]', "8");
    await page.click('button:has-text("Enregistrer les objectifs")');
    const cfg = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-ares-config")));
    assert.equal(cfg.objectifs.length, 3);
    assert.equal(cfg.objectifs[2].depuis, "2026-12-07");
    assert.match(await page.innerText("#ax-muscles .ax-classement"), /Pectoraux\s*Master/);
    // Correction manuelle d'un exercice non classifié.
    await page.click('summary:has-text("Muscles des exercices")');
    await page.selectOption('[aria-label="Muscle principal de Exercice perso"]', "biceps");
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-ares-attribution"))), { ZZ: { p: "biceps", s: [] } });
    assert.doesNotMatch(await page.innerText("#ax-muscles"), /non classifiés, non évaluées/);
    // Modes sans objectif : pas de niveaux.
    await page.click('#ax-muscles [role="tab"]:has-text("Volume")');
    assert.match(await page.innerText("#ax-muscles"), /Pas de niveau : ce mode n'a pas d'objectif/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : import MyFitnessPal et Garmin, jours vides jamais à zéro, mesures du corps", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.ares = { objectif: 4, derniere_seance: "2026-12-05", semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-ares-onglet", "nutrition"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.waitForSelector("#ax-nutrition");
    assert.match(await page.innerText("#ax-nutrition"), /Aucune donnée nutritionnelle importée/);
    assert.doesNotMatch(await page.innerText("#ax-nutrition"), /0 kcal/);
    const csv = "Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g)\n2026-12-05,Lunch,1000,30,100,60\n2026-12-05,Dinner,1200,40,120,80\n2026-12-07,Lunch,900,20,90,50\n";
    await page.setInputFiles('[aria-label="Fichier MyFitnessPal"]', { name: "Nutrition-Summary.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.waitForSelector("#ax-nutrition .ax-map");
    assert.match(await page.innerText("#ax-nutrition .ax-map"), /2 jour\(s\) du sam\. 5 déc\. au lun\. 7 déc\., lignes du même jour additionnées/);
    await page.click('#ax-nutrition button:has-text("Importer")');
    await page.waitForSelector("#ax-nutrition .ax-n-kpi");
    const n = await page.innerText("#ax-nutrition");
    // Moyenne sur 7 jours = (2 200 + 900) / 2 jours renseignés, pas / 7.
    assert.match(n, /1\s*550 kcal\s*2 jour\(s\) renseigné\(s\) sur 7/);
    assert.equal(await page.locator("#ax-nutrition .ax-barres i.nl").count(), 12, "14 jours dont 2 renseignés");
    assert.match(await page.textContent("#ax-nutrition"), /Nutrition-Summary\.csv/);
    // Objectif : écart calculé.
    await page.click('summary:has-text("Objectifs nutritionnels")');
    await page.fill('[aria-label="Objectif Calories"]', "2000");
    await page.click('#ax-nutrition button:has-text("Enregistrer")');
    assert.match(await page.innerText("#ax-nutrition .ax-n-kpi"), /objectif 2\s*000 kcal \(-450\)/);
    // Récupération : JSON Garmin avec phases de sommeil.
    await page.click('.ax-onglets [role="tab"]:has-text("Récupération et corps")');
    await page.waitForSelector("#ax-recup");
    assert.match(await page.innerText("#ax-recup"), /Aucune donnée Garmin importée[\s\S]*dernier entraînement \(Hevy\)\s*2 j/);
    const json = JSON.stringify([{ calendarDate: "2026-12-06", deepSleepSeconds: 3600, lightSleepSeconds: 14400, remSleepSeconds: 7200, restingHeartRate: 52 }]);
    await page.setInputFiles('[aria-label="Fichier Garmin"]', { name: "sleepData.json", mimeType: "application/json", buffer: Buffer.from(json) });
    await page.waitForSelector("#ax-recup .ax-map");
    assert.match(await page.innerText("#ax-recup .ax-map"), /profond \+ léger \+ paradoxal/);
    await page.click('#ax-recup button:has-text("Importer")');
    const r = await page.innerText("#ax-recup");
    assert.match(r, /Sommeil\s*7 h 00/);
    assert.match(r, /FC au repos\s*52 bpm/);
    assert.doesNotMatch(r.replace("Pas de score de récupération", ""), /score/i);
    // Corps : deux pesées, moyenne mobile.
    for (const [v, dt] of [["80", "2026-12-01"], ["79", "2026-12-05"]]) {
      await page.fill('[aria-label="Valeur"]', v); await page.fill('[aria-label="Date de la mesure"]', dt);
      await page.click('.ax-corps-form button[type="submit"]');
    }
    assert.match(await page.innerText("#ax-recup"), /Poids\s*sam\. 5 déc\. · mesure\s*79 kg/);
    assert.equal(await page.locator("#ax-recup svg.ax-poids circle").count(), 2);
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("nexus-ares-corps"))).mesures.length, 2);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : accueil personnalisable (plusieurs configurations) et cycles physiques versionnés", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const S = (id, date) => ({ id, titre: "S" + id, date, debut: date + "T17:00:00Z", minutes: 60, exercices: [{ m: "DC", n: "Développé couché", s: [["t", 80, 5, null, null, null]] }] });
    d.ares = { objectif: 4, derniere_seance: "2026-12-05", semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      journal: { depuis: "2026-10-01", complet: false, modeles: { DC: { p: "chest", s: [], type: "weight_reps" } }, seances: [S("a", "2026-12-02"), S("b", "2026-12-05"), S("c", "2026-11-20")] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.waitForSelector(".ax-widgets");
    assert.equal(await page.locator(".ax-widgets > .nt-carte").count(), 4, "peu de cartes par défaut");
    await page.click('button:has-text("Personnaliser")');
    await page.click('.ax-wid-liste label:has-text("Nutrition") input');
    assert.match(await page.innerText(".ax-widgets"), /Aucune donnée MyFitnessPal sur 7 jours/);
    await page.click('.ax-accueil-ed button:has-text("Dupliquer")');
    await page.click('.ax-wid-liste label:has-text("Records") input');
    let conf = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-ares-accueil")));
    assert.equal(conf.configs.length, 2);
    assert.deepEqual(conf.configs[0].widgets, ["semaine", "historique", "records", "seances", "nutrition"]);
    assert.deepEqual(conf.configs[1].widgets, ["semaine", "historique", "seances", "nutrition"]);
    await page.click('[aria-label="Configuration de l\'accueil"] [role="tab"]:has-text("Standard")');
    assert.equal(await page.locator(".ax-widgets > .nt-carte").count(), 5);
    // Cycles : créés dans l'onglet Entraînement.
    await page.click('.ax-onglets [role="tab"]:has-text("Entraînement")');
    await page.click('#ax-cycles button:has-text("Nouveau cycle")');
    await page.fill('[aria-label="Nom du cycle"]', "Prise de masse test");
    await page.fill('[aria-label="Début du cycle"]', "2026-11-30");
    await page.fill('[aria-label="Séances visées par semaine"]', "4");
    await page.click('#ax-cycles button:has-text("Créer le cycle")');
    let c = await page.innerText("#ax-cycles");
    // 30 nov.–7 déc. = 8 jours × 4/7 = 4,6 séances visées ; 2 réalisées (Hevy).
    assert.match(c, /Prise de masse test[\s\S]*Séances \(Hevy\)\s*2 \/ 4,6 visées/);
    // Nouvel objectif à partir d'aujourd'hui : 7/sem. Passé inchangé : 7 j × 4/7 + 1 j × 7/7 = 5.
    await page.click('#ax-cycles button:has-text("Modifier")');
    await page.fill('[aria-label="Séances visées par semaine"]', "7");
    await page.click('#ax-cycles button:has-text("Enregistrer")');
    c = await page.innerText("#ax-cycles");
    assert.match(c, /2 \/ 5 visées/);
    assert.match(c, /Objectifs modifiés : le lun\. 7 déc\./);
    // Widget cycle sur l'accueil.
    await page.click('.ax-onglets [role="tab"]:has-text("Vue d\'ensemble")');
    assert.equal(await page.locator(".ax-wid-liste").count(), 1, "le mode personnalisation reste ouvert");
    await page.click('.ax-wid-liste label:has-text("Cycle physique") input');
    assert.match(await page.innerText(".ax-widgets"), /Cycle : Prise de masse test[\s\S]*jour 8/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : planning associé aux séances Hevy et visible dans CHRONOS, rapports comparés, analyses croisées prudentes", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    const S = (id, date, kg) => ({ id, titre: "Séance " + id, date, debut: date + "T17:00:00Z", minutes: 60, exercices: [{ m: "DC", n: "Développé couché", s: [["t", kg, 5, null, null, null], ["t", kg, 5, null, null, null]] }] });
    d.ares = { objectif: 4, derniere_seance: "2026-12-05", semaine: { seances: 0, volume: 0, minutes: 0 }, semaines: [], records: [], dernieres: [],
      journal: { depuis: "2026-10-01", complet: false, modeles: { DC: { p: "chest", s: [], type: "weight_reps" } },
        seances: [S("o1", "2026-11-02", 70), S("o2", "2026-11-04", 72), S("n1", "2026-11-30", 80), S("n2", "2026-12-03", 85), S("n3", "2026-12-05", 82)] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-ares-onglet", "entrainement");
      localStorage.setItem("nexus-ares-plan", JSON.stringify({ versions: [{ depuis: null, jours: [1, 3, 5] }], ponctuels: [], annules: [] })); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.waitForSelector("#ax-plan .ax-plan");
    const plan = await page.innerText("#ax-plan");
    // Sem. du 30 nov. : lun. fait, mer. 2 déplacée (faite jeu. 3), ven. 4 non réalisée... ven. 5 = sam. : déplacée aussi.
    assert.match(plan, /Sem\. du lun\. 30 nov\.\s*3\s*3/);
    assert.match(plan, /◑ mer\. 2/);
    assert.match(plan, /Sem\. du lun\. 7 déc\. en cours\s*3\s*0/);
    // Frise CHRONOS : séances Hevy du journal et séances prévues.
    await page.keyboard.press("3");
    await page.waitForSelector("#frise");
    await page.click('#frise [role="tab"]:has-text("ARÈS")');
    const fr = await page.innerText("#frise .fr-jours");
    assert.match(fr, /Séance n3/);
    assert.match(fr, /Séance prévue[\s\S]*Planning ARÈS/);
    // Rapports : mois en cours comparé à novembre.
    await page.keyboard.press("6");
    await page.click('.ax-onglets [role="tab"]:has-text("Rapports")');
    await page.waitForSelector("#ax-rapports .ax-rapport");
    await page.click('#ax-rapports [aria-label="Période précédente"]');
    const r = await page.innerText("#ax-rapports .ax-rapport");
    // Novembre : 3 séances (2, 4, 30) ; octobre : 0 séance lue depuis le 1er.
    assert.match(r, /Séances\s*3\s*0\s*\+3\s*Hevy/);
    assert.match(r, /Calories \(moy\.\/jour\)\s*non disponible\s*non disponible/);
    assert.match(r, /Records \(1RM estimé\)\s*2/, "72 > 70, puis 80 > 72");
    const c = await page.innerText("#ax-rapports");
    assert.match(c, /Analyses croisées/);
    assert.match(c, /trop peu de données pour conclure/);
    assert.match(c, /n'est jamais une causalité/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("ARÈS : carte 3D interactive (choix au clic, isolation, retour), styles réaliste et technologique, 2D de secours", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.ares = { objectif: 4, semaine: { seances: 1, volume: 5000, minutes: 60 }, semaines: [], records: [], dernieres: [],
      journal: { depuis: "2026-10-01", complet: false, modeles: { SQ: { p: "quadriceps", s: ["glutes"], type: "weight_reps" } },
        seances: [{ id: "a", titre: "Jambes", date: "2026-12-02", debut: "2026-12-02T17:00:00Z", minutes: 60, exercices: [{ m: "SQ", n: "Squat", s: [["t", 100, 5, null, null, null]] }] }] } };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-ares-onglet", "muscles"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("6");
    await page.waitForSelector("#ax-muscles .ax-carte-barre");
    // Style réaliste en 2D : filtre de fibres.
    await page.click('[aria-label="Style anatomique"] [role="tab"]:has-text("Réaliste")');
    assert.equal(await page.locator(".ax-anat.realiste").count(), 1);
    assert.equal(await page.locator(".ax-anat image.ax-ombre").count(), 2, "relief du modèle 3D posé sur la carte");
    // Anatomie réelle : chefs séparés mais même groupe (quadriceps : droit fémoral, vastes, des deux côtés), un seul arrêt clavier par groupe et par vue.
    assert.ok(await page.locator('.ax-anat .ax-zone[data-muscle="quadriceps"]').count() >= 6);
    assert.ok(await page.locator('.ax-anat .ax-zone[data-muscle="quadriceps"][data-cote="gauche"]').count() >= 3, "côté gauche obtenu par symétrie");
    assert.deepEqual(await page.$$eval(".ax-anat .ax-vue", (vs) => vs.map((v) => v.querySelectorAll('.ax-zone[data-muscle="quadriceps"][tabindex="0"]').length)), [1, 1]);
    await page.locator('.ax-anat .ax-zone[data-muscle="glutes"]').last().click();
    await page.waitForSelector("#ax-detail");
    assert.match(await page.innerText("#ax-detail"), /Fessiers/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-ares-style")), "realiste");
    await page.click('[aria-label="Mode de la carte"] [role="tab"]:has-text("3D")');
    await page.waitForSelector(".ax-3d canvas.ax-3d-canvas", { timeout: 15000 });
    if (!(await page.evaluate(() => window.AresTroisD.disponible()))) return;  // pas de WebGL : la 2D de secours est couverte ailleurs
    await page.click('[aria-label="Style anatomique"] [role="tab"]:has-text("Technologique")');
    await page.waitForSelector(".ax-3d canvas.ax-3d-canvas");
    assert.match(await page.evaluate(() => window.AresTroisD.source()), /BodyParts3D/);
    const p = await page.evaluate(() => window.AresTroisD.position("quadriceps"));
    assert.ok(p, "un point visible du quadriceps");
    await page.mouse.click(p.x, p.y);
    await page.waitForSelector("#ax-detail");
    assert.match(await page.innerText("#ax-detail"), /Quadriceps/);
    assert.match(await page.innerText("#ax-muscles .ax-3d-actions"), /Choisi : Quadriceps/);
    await page.click('button:has-text("Isoler le muscle choisi")');
    assert.equal(await page.getAttribute('.ax-3d-actions button[aria-pressed]', "aria-pressed"), "true");
    // Une seule toile WebGL réutilisée.
    assert.equal(await page.locator("canvas.ax-3d-canvas").count(), 1);
    await page.click('[aria-label="Orientation du modèle"] [role="tab"]:has-text("Dos")');
    await page.click('button:has-text("Revenir à la vue de face")');
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("HERMÈS : contacts détectés, fiche, espace manuel, doublon avec aperçu, fusion puis séparation", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.mails[0] = { ...d.hermes.mails[0], de: "Alice Fictive", adresse: "alice.fictive@atlas-exemple.fr", objet: "Devis Atlas" };
    d.hermes.mails[1] = { ...d.hermes.mails[1], de: "alice.fictive@gmail.com", adresse: "alice.fictive@gmail.com", objet: "Dîner samedi" };
    d.hermes.envoyes = { fils: [{ fil: "f1", id: "x1", a: "Alice Fictive", a_adresse: "alice.fictive@atlas-exemple.fr", objet: "Planning Atlas", envoye: "2026-12-05T10:00:00+00:00", messages: 1, repondu: false, reponse: null, lien: "https://mail.google.com/mail/u/0/#all/f1" }] };
    d.chronos.bientot[0] = { ...d.chronos.bientot[0], titre: "Point projet Atlas", participants: [{ nom: "Alice Fictive", adresse: "alice.fictive@atlas-exemple.fr", reponse: "accepted" }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-projets", JSON.stringify([{ id: "pj1", nom: "Atlas", statut: "actif", contacts: "Alice Fictive", jalons: [], sousTaches: [], taches: [], cree: "2026-12-01T10:00:00Z", historique: [] }])); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector("#contacts .ct-liste");
    // Deux adresses détectées, rien de classé ni de fusionné d'office.
    assert.equal(await page.locator("#contacts .ct").count(), 2);
    assert.equal(await page.locator("#contacts .ct-espace.detecte").count(), 2);
    assert.match(await page.innerText("#contacts .ct-doublons"), /Doublon possible \(même identifiant avant @\)/);
    // Fiche : échanges, rendez-vous à venir, projet associé, indice de domaine (jamais pour gmail).
    await page.click('#contacts [data-contact="d:alice.fictive@atlas-exemple.fr"] .ct-tete');
    const fiche = await page.innerText("#contacts .ct-fiche");
    assert.match(fiche, /non renseignée \(domaine : atlas-exemple\.fr\)/);
    assert.match(fiche, /Devis Atlas/); assert.match(fiche, /Planning Atlas/);
    assert.match(fiche, /Point projet Atlas[\s\S]*à venir/);
    assert.match(fiche, /Projets associés\s*Atlas/);
    // Enregistrer en fiche, espace Pro choisi à la main.
    await page.click('#contacts button:has-text("Enregistrer en fiche")');
    await page.fill('#contacts .ct-form input[name="entreprise"]', "Atlas");
    await page.selectOption('#contacts .ct-form select[name="espace"]', "pro");
    await page.fill('#contacts .ct-form textarea[name="notes"]', "Interlocutrice principale");
    await page.click('#contacts .ct-form button[type="submit"]');
    assert.equal(await page.locator("#contacts .ct-espace.pro").count(), 1);
    await page.click('#contacts [role="tab"]:has-text("Pro")');
    assert.equal(await page.locator("#contacts .ct").count(), 1);
    await page.click('#contacts [role="tab"]:has-text("Carnet complet")');
    // Fusion : aperçu, confirmation, puis séparation.
    await page.click('#contacts button:has-text("Fusionner…")');
    assert.match(await page.innerText("#contacts .ct-apercu"), /alice\.fictive@atlas-exemple\.fr, alice\.fictive@gmail\.com/);
    assert.equal(await page.locator("#contacts .ct").count(), 2, "rien n'a bougé avant confirmation");
    await page.click('#contacts button:has-text("Confirmer la fusion")');
    assert.equal(await page.locator("#contacts .ct").count(), 1);
    // La fiche fusionnée reste ouverte : l'historique des deux adresses est réuni.
    assert.match(await page.innerText("#contacts .ct-fiche"), /Dîner samedi/);
    await page.click('#contacts button:has-text("Séparer")');
    assert.equal(await page.locator("#contacts .ct").count(), 2);
    const store = JSON.parse(await page.evaluate(() => localStorage.getItem("nexus-contacts")));
    assert.equal(store.fiches.length, 1); assert.equal(store.fiches[0].notes, "Interlocutrice principale");
    // Recherche.
    await page.fill("#contacts input[type=search]", "gmail");
    assert.equal(await page.locator("#contacts .ct").count(), 1);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("PHÉMÈ : calendrier économique (principales, toutes, source en panne, non disponible)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.calendrier_eco = { source: "Eurostat", page: "https://ec.europa.eu/eurostat/news/release-calendar", jours: 14, evenements: [
      { date: "2026-12-07", heure: "11:00", titre: "Euro area GDP (exemple)", principal: true, lien: "https://ec.europa.eu/x" },
      { date: "2026-12-07", heure: null, titre: "Tourism statistics (exemple)", principal: false, lien: null },
      { date: "2026-12-10", heure: "11:00", titre: "Euro area inflation flash (exemple)", principal: true, lien: null }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-pheme-vue", "calendrier"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("5");
    await page.waitForSelector(".ce-jours");
    let t = await page.innerText(".px");
    assert.match(t, /Aujourd'hui[\s\S]*11:00\s*Euro area GDP/i);
    assert.doesNotMatch(t, /Tourism/);
    await page.click('[aria-label="Publications affichées"] [role="tab"]:has-text("Toutes")');
    t = await page.innerText(".px");
    assert.match(t, /journée\s*Tourism statistics/);
    assert.match(t, /Eurostat · calendrier officiel des publications/);
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-calendrier-eco")), "toutes");
    // Source en panne : message, pas de calendrier vide.
    await page.evaluate(() => { donnees.calendrier_eco = { source: "Eurostat", jours: 14, evenements: [], erreur: true }; rendre(); });
    assert.match(await page.innerText(".px"), /Eurostat n'a pas répondu lors de la dernière mise à jour/);
    await page.evaluate(() => { donnees.calendrier_eco = undefined; rendre(); });
    assert.match(await page.innerText(".px"), /Non disponible pour l'instant/);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("Espaces perso / pro : Google = perso, classement à la main, vue Pro sans données perso, Tout consolidé", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1");
      localStorage.setItem("nexus-projets", JSON.stringify([{ id: "pj1", nom: "Projet client", statut: "actif", espace: "pro", jalons: [], sousTaches: [], taches: [], cree: "2026-12-01T10:00:00Z", historique: [] },
        { id: "pj2", nom: "Vacances", statut: "actif", espace: "perso", jalons: [], sousTaches: [], taches: [], cree: "2026-12-01T10:00:00Z", historique: [] }])); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector("#projets");
    // Tout : rien n'est masqué.
    assert.equal(await page.inputValue("#choix-espace"), "tout");
    assert.equal(await page.locator(".esp-bandeau").count(), 0);
    let t = await page.innerText(".vue");
    assert.match(t, /Projet client/); assert.match(t, /Vacances/); assert.match(t, /Objet d'exemple/);
    // Les tâches ajoutées à la main se classent ; les données Google sont personnelles.
    await page.click('[data-tache="t1"] .esp-badge');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-espaces-taches")).t1), "perso");
    await page.click('[data-tache="t1"] .esp-badge');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-espaces-taches")).t1), "pro");
    // Pro : mails Gmail et agenda masqués, projet perso masqué, tâche non classée masquée et comptée.
    await page.selectOption("#choix-espace", "pro");
    t = await page.innerText(".vue");
    assert.match(t, /Espace Pro : seulement ce que tu as classé Pro/);
    assert.match(t, /1 tâche non classée masquée/);
    assert.match(t, /Projet client/); assert.doesNotMatch(t, /Vacances/); assert.doesNotMatch(t, /Objet d'exemple/);
    assert.match(t, /Tâche en retard/); assert.doesNotMatch(t, /Tâche sans date/);
    await page.keyboard.press("3");
    assert.doesNotMatch(await page.innerText(".vue"), /Rendez-vous fictif/);
    // Perso : Google revient.
    await page.selectOption("#choix-espace", "perso");
    assert.match(await page.innerText(".vue"), /Rendez-vous fictif/);
    await page.click('.esp-bandeau button:has-text("Tout afficher")');
    assert.equal(await page.evaluate(() => localStorage.getItem("nexus-espace")), "tout");
    // Aucune donnée n'a été déplacée ni recopiée.
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem("nexus-projets"))).length, 2);
    assert.deepEqual(erreurs, []);
  } finally {
    await navigateur.close();
    s.close();
  }
});

test("HERMÈS : boîte complète (dossiers, recherche, fils, extrait, pièces jointes, favoris, archivés indisponibles)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.mails[0] = { ...d.hermes.mails[0], fil: "f1", extrait: "Voici le devis &amp; le planning", pieces: [{ nom: "devis.pdf", type: "application/pdf", taille: 2048 }] };
    d.hermes.mails[1] = { ...d.hermes.mails[1], fil: "f1", favori: true };
    d.hermes.mails.push({ id: "m3", fil: "f3", de: "Banque fictive", objet: "Relevé", date: "2026-12-05T09:00:00+00:00", non_lu: false, favori: false, libelles: [], extrait: "", pieces: [], lien: "https://mail.google.com/mail/u/0/#all/m3" });
    d.hermes.archives = [{ id: "a1", fil: "fa", de: "Club fictif", objet: "Inscription", date: "2026-12-04T09:00:00+00:00", non_lu: false, favori: true, dossier: "archive", libelles: [], extrait: "", pieces: [], lien: "https://mail.google.com/mail/u/0/#all/a1" }];
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-hermes-onglet", "mails"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector(".hx-recherche-mails");
    // Fil de 2 messages regroupé : 2 lignes (f1 + m3), puis 3 une fois ouvert.
    assert.equal(await page.locator(".rangee.mail").count(), 2);
    await page.click(".fil-mail");
    assert.equal(await page.locator(".rangee.mail").count(), 3);
    assert.equal(await page.locator(".rangee.mail.suite-fil").count(), 1);
    assert.match(await page.innerText('[data-mail="m1"]'), /devis\.pdf · 2 Ko/);
    // Recherche dans l'extrait et les pièces jointes.
    await page.fill(".hx-recherche-mails", "devis");
    assert.equal(await page.locator(".rangee.mail").count(), 1);
    await page.fill(".hx-recherche-mails", "introuvable");
    assert.match(await page.innerText(".hx"), /Aucun mail ne correspond/);
    await page.fill(".hx-recherche-mails", "");
    // Favoris : m2 (reçu) et a1 (archivé) ; on ajoute m3 en favori.
    await page.click('[aria-label="Dossier de mails"] [role="tab"]:has-text("Favoris")');
    assert.equal(await page.locator(".rangee.mail").count(), 2);
    await page.click('[aria-label="Dossier de mails"] [role="tab"]:has-text("Réception")');
    await page.click('[data-mail="m3"] .favori-mail');
    assert.equal(await page.getAttribute('[data-mail="m3"] .favori-mail', "aria-pressed"), "true");
    await page.click('[aria-label="Dossier de mails"] [role="tab"]:has-text("Favoris")');
    assert.equal(await page.locator(".rangee.mail").count(), 3);
    // Archivés : pas de bouton Archiver.
    await page.click('[aria-label="Dossier de mails"] [role="tab"]:has-text("Archivés")');
    assert.equal(await page.locator('[data-mail="a1"]').count(), 1);
    assert.equal(await page.locator('[data-mail="a1"] [data-action="archiver"]').count(), 0);
    // Relevé des archivés en échec : « non disponible », pas une liste vide.
    d.hermes.archives = null;
    await page.evaluate((x) => { donnees.hermes.archives = null; rendre(); }, null);
    assert.match(await page.innerText(".hx"), /Archivés non disponibles/);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("HERMÈS : Studio de réponse (ton et longueur, en préparation, modifier, régénérer, versions)", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.hermes.brouillons = [{ email_id: "m2", fil: "f2", objet: "Deuxième objet", a: "Autre expéditeur", draft_id: "d1", texte: "Bonjour,\nC'est noté.\nLouis",
      ton: "formel", longueur: "courte", consigne: "accepte", cree: "2026-12-07T12:00:00+00:00", modifie: "2026-12-07T12:00:00+00:00",
      versions: [{ texte: "Salut, ok pour moi. Louis", ton: "direct", longueur: "courte", consigne: "", cree: "2026-12-07T11:00:00+00:00" }] }];
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-hermes-onglet", "mails"); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector("#studio-reponse .studio-fiche");
    assert.match(await page.innerText("#studio-reponse"), /Formel · Courte/);
    // Ouvrir le Studio sur m1 : ton Chaleureux, longueur Détaillée, consigne.
    await page.locator('[data-mail="m1"] [data-action="brouillon"]').dispatchEvent("click");
    await page.click('[aria-label="Ton du brouillon"] [role="tab"]:has-text("Chaleureux")');
    await page.click('[aria-label="Longueur du brouillon"] [role="tab"]:has-text("Détaillée")');
    await page.fill(".form-brouillon input[name=consigne]", "oui pour jeudi");
    await page.click(".form-brouillon button[type=submit]");
    await page.waitForSelector("#studio-reponse .studio-attente");
    assert.match(await page.innerText("#studio-reponse .studio-attente"), /En préparation : réponse à Expéditeur fictif/);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-studio"))), { ton: "chaleureux", longueur: "detaillee" });
    // Modifier le texte : le bouton s'active, puis enregistre.
    assert.equal(await page.isDisabled("#studio-reponse .studio-garder"), true);
    await page.fill("#studio-reponse .studio-texte", "Bonjour,\nParfait pour jeudi.\nLouis");
    assert.equal(await page.isDisabled("#studio-reponse .studio-garder"), false);
    await page.click("#studio-reponse .studio-garder");
    assert.match(await page.innerText("#studio-reponse"), /modifié à la main/);
    // Versions : reprendre l'ancien texte.
    await page.click("#studio-reponse .studio-versions summary");
    await page.click('#studio-reponse .studio-version button:has-text("Reprendre ce texte")');
    assert.equal(await page.inputValue("#studio-reponse .studio-texte"), "Salut, ok pour moi. Louis");
    // Régénérer avec un autre ton.
    await page.click('#studio-reponse button:has-text("Régénérer")');
    await page.click('#studio-reponse .studio-regen [aria-label="Ton du brouillon"] [role="tab"]:has-text("Direct")');
    await page.click('#studio-reponse button:has-text("Rédiger la nouvelle version")');
    assert.equal(await page.locator("#studio-reponse .studio-attente").count(), 2);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("PLOUTOS : placements (mouvements, prix de revient, latente), répartition, tags, sous-catégories, échéances fiscales et salaire attendu dans la frise", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("4");
    await page.waitForSelector(".pl-onglet");
    await page.evaluate(async () => { const P = window.Ploutos._etat();
      await P.coffre.faire({ type: "actif", actif: { id: "a1", nom: "ETF fictif", type: "etf", valeurs: [{ date: "2026-12-01", montant: 120000, methode: "cours" }], mouvements: [] } });
      await P.coffre.faire({ type: "actif", actif: { id: "a2", nom: "Assurance vie fictive", type: "assurance-vie", valeurs: [] } }); });
    await page.click('.pl-onglet:has-text("Comptes")');
    await page.waitForSelector('.pl-suivis li:has-text("ETF fictif")');
    // Achat de 10 parts à 100 € + 2 € de frais.
    await page.click('.pl-suivis li:has-text("ETF fictif") button:has-text("Ajouter un mouvement")');
    await page.fill('.pl-form label:has-text("Date") input', "2026-11-02");
    await page.fill('.pl-form label:has-text("Quantité") input', "10");
    await page.fill('.pl-form label:has-text("Montant payé") input', "1000");
    await page.fill('.pl-form label:has-text("Frais de l") input', "2");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-suivis li:has-text("ETF fictif") .pl-perf');
    const perf = await page.innerText('.pl-suivis li:has-text("ETF fictif") .pl-perf summary');
    assert.match(perf, /latente \+198,00/);
    await page.click('.pl-suivis li:has-text("ETF fictif") .pl-perf summary');
    assert.match(await page.innerText('.pl-suivis li:has-text("ETF fictif") .pl-perf'), /Prix de revient unitaire\s+100,20/);
    // Vente impossible refusée.
    await page.click('.pl-suivis li:has-text("ETF fictif") button:has-text("Ajouter un mouvement")');
    await page.selectOption('.pl-form label:has-text("Type") select', "vente");
    await page.fill('.pl-form label:has-text("Date") input', "2026-11-20");
    await page.fill('.pl-form label:has-text("Quantité") input', "50");
    await page.fill('.pl-form label:has-text("Montant reçu") input', "5000");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector('text=Cette vente dépasse les parts détenues');
    await page.click('button:has-text("Annuler")');
    // Répartition partielle : l'assurance vie n'a pas de valeur.
    const rep = await page.innerText('.pl-carte:has-text("Répartition des placements")');
    assert.match(rep, /Partielle/);
    assert.match(rep, /ETF\s+100,0 %/);
    assert.match(rep, /Sans valeur, donc absents de la répartition : Assurance vie fictive/);
    // Tags et sous-catégories (moteur) ; nom affiché « Parent › Sous ».
    const r = await page.evaluate(async () => { const P = window.Ploutos._etat(), e = P.etat;
      const cat = e.config.categories.find((c) => c.nom === "Restaurants");
      await P.coffre.faire({ type: "categorie", categorie: { id: "resto-midi", groupe: cat.groupe, parent: cat.id, nom: "Midi" } });
      e.operations.opx = { id: "opx", compte: e.config.comptes[0].id, date: "2026-12-03", dateValeur: "2026-12-03", montant: -1850, libelle: "CB BRASSERIE FICTIVE", commercant: "brasserie fictive", categorie: null, source: null, imports: [] };
      const op = e.operations.opx;
      await P.coffre.faire({ type: "categoriser", ids: [op.id], categorie: "resto-midi" });
      await P.coffre.faire({ type: "tags", ids: [op.id], tags: ["#Été 2026"] });
      return { tags: P.etat.operations[op.id].tags, id: op.id };
    });
    assert.deepEqual(r.tags, ["ete-2026"]);
    await page.click('.pl-onglet:has-text("Opérations")');
    await page.fill('.pl-recherche input, input[type=search]', "#ete-2026");
    await page.waitForFunction(() => document.querySelectorAll('.pl-op, .pl-ligne-op, tr[data-id]').length >= 1 || /Midi/.test(document.querySelector(".pl-corps")?.innerText || ""));
    assert.match(await page.innerText(".pl-corps"), /Restaurants › Midi/);
    // Échéance fiscale saisie → frise CHRONOS.
    await page.click('.pl-onglet:has-text("Prévision")');
    await page.click('.pl-carte:has-text("Échéances fiscales") button:has-text("Ajouter")');
    await page.selectOption('.pl-form label:has-text("Nature") select', "taxe-fonciere");
    await page.fill('.pl-form label:has-text("Date limite") input', "2026-12-15");
    await page.fill('.pl-form label:has-text("Montant") input', "650");
    await page.click('button:has-text("Enregistrer")');
    await page.waitForSelector('.pl-carte:has-text("Échéances fiscales") li:has-text("Taxe foncière")');
    assert.match(await page.innerText('.pl-carte:has-text("Échéances fiscales")'), /Taxe foncière[\s\S]*Avis[\s\S]*dans 8 j[\s\S]*650,00/);
    const cal = await page.evaluate(() => window.Ploutos.calendrier(45));
    assert.ok(cal.some((x) => x.titre === "Impôts · Taxe foncière" && x.date === "2026-12-15" && x.nature === "confirme"));
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("Qualité : iPhone 390 px sans débordement horizontal dans chaque module, patrimoine sans faux zéro", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const cas = [["1", {}], ["2", { "nexus-hermes-onglet": "tout" }], ["2", { "nexus-hermes-onglet": "contacts" }], ["3", { "nexus-chronos-onglet": "tout" }], ["3", { "nexus-chronos-onglet": "temps" }],
      ["4", {}], ["5", { "nexus-pheme-vue": "fil" }], ["6", { "nexus-ares-onglet": "ensemble" }]];
    for (const [touche, prefs] of cas) {
      const page = await navigateur.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const erreurs = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.clock.install({ time: new Date(MAINTENANT) });
      await page.addInitScript(([d, p]) => { window.NEXUS_DEMO = d; sessionStorage.setItem("nexus-demarre", "1"); for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v); }, [donnees(), prefs]);
      await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
      await page.waitForSelector("#appli:not([hidden])");
      await page.evaluate((t) => document.dispatchEvent(new KeyboardEvent("keydown", { key: t, bubbles: true })), touche);
      await page.waitForTimeout(400);
      const onglets = touche === "4" ? ["Budgets", "Comptes"] : [null];
      for (const o of onglets) {
        if (o) { await page.click(`.pl-onglet[aria-label="${o}"]`); await page.waitForTimeout(300); }
        const l = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        assert.ok(l[0] <= l[1], `module ${touche} ${JSON.stringify(prefs)} ${o || ""} : la page fait ${l[0]} px pour ${l[1]} px`);
        if (o === "Comptes") assert.match(await page.innerText('.pl-carte:has(.pl-pn) .pl-pn-total'), /non disponible/);
      }
      assert.deepEqual(erreurs, []);
      await page.close();
    }
  } finally { await navigateur.close(); s.close(); }
});

test("Calculs : formules PLOUTOS et ARÈS avec exemples recalculés, filtre et recherche, depuis Ctrl K", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("Control+k");
    await page.keyboard.type("Calculs");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#fenetre-calculs");
    const t = await page.innerText("#fenetre-calculs");
    assert.match(t, /1RM = charge × \(1 \+ répétitions ÷ 30\)/);
    assert.match(t, /80 kg × 8 répétitions : 101,3 kg/);
    assert.match(t, /3,5 % sur 240 mois : 1\s159,92\s€/);
    await page.click('#fenetre-calculs [aria-label="Module des calculs"] [role="tab"]:has-text("ARÈS")');
    assert.equal(await page.locator('#fenetre-calculs .calcul[data-module="ploutos"]').count(), 0);
    await page.click('#fenetre-calculs [aria-label="Module des calculs"] [role="tab"]:has-text("Tout")');
    await page.fill('#fenetre-calculs input[type=search]', "pearson");
    assert.equal(await page.locator("#fenetre-calculs .calcul").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#fenetre-calculs").count(), 0);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("PHÉMÈ : thème par article (mots-clés puis choix à la main), historique 14 jours, widgets d'accueil", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    const d = donnees();
    d.pheme = [{ source: "Financial Times", rubrique: "Marchés", theme: "Finance", articles: [
      { titre: "Stocks rally as bond yields fall", lien: "https://example.com/m1", date: "2026-12-07T09:00+00:00", resume: "" },
      { titre: "Inflation et croissance : la BCE prudente", lien: "https://example.com/e1", date: "2026-12-07T08:00+00:00", resume: "" },
      { titre: "Un titre sans mot connu", lien: "https://example.com/x1", date: "2026-12-07T07:00+00:00", resume: "" }], erreur: false }];
    d.pheme_historique = [
      { titre: "Stocks rally as bond yields fall", lien: "https://example.com/m1", source: "Financial Times", date: "2026-12-07T09:00+00:00", theme: "Finance", vu: "2026-12-07T10:00+00:00" },
      { titre: "Ancien titre sur le climat et l'énergie", lien: "https://example.com/old", source: "Le Monde", date: "2026-12-01T09:00+00:00", theme: "", vu: "2026-12-01T10:00+00:00" }];
    d.calendrier_eco = { source: "Eurostat", evenements: [{ date: "2026-12-16", heure: "11:00", titre: "Inflation zone euro (fictif)", principal: true }] };
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-pheme-vue", "fil");
      localStorage.setItem("nexus-mode", "journee"); localStorage.setItem("nexus-accueil", JSON.stringify({ journee: [{ id: "pheme-themes" }, { id: "pheme-agenda" }, { id: "pheme-veille" }, { id: "pheme-macro" }] })); }, d);
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    // Widgets d'accueil.
    const accueil = await page.innerText("#vue");
    assert.match(accueil, /Titres par thème[\s\S]*Marchés · 1/);
    assert.match(accueil, /Publications économiques[\s\S]*Inflation zone euro \(fictif\)/);
    assert.match(accueil, /Veille[\s\S]*Aucune règle de veille active/);
    assert.match(accueil, /Indicateurs macro[\s\S]*Non disponible pour l'instant/);
    await page.keyboard.press("5");
    await page.waitForSelector(".px-theme");
    const themes = await page.$$eval(".px-theme", (b) => b.map((x) => x.textContent));
    assert.deepEqual(themes, ["Marchés", "Économie", "Finance"]);
    // Filtre par thème d'article.
    await page.click('[aria-label="Filtrer par thème"] [role="tab"]:has-text("Économie")');
    assert.equal(await page.locator(".px-flux .px-art").count(), 1);
    await page.click('[aria-label="Filtrer par thème"] [role="tab"]:has-text("Tous les thèmes")');
    // Choix à la main.
    await page.click('.px-flux .px-art:has-text("sans mot connu") .px-theme');
    await page.selectOption(".px-theme-choix", "Politique");
    await page.waitForSelector('.px-flux .px-art:has-text("sans mot connu") .px-theme.choisi');
    assert.equal(await page.textContent('.px-flux .px-art:has-text("sans mot connu") .px-theme'), "Politique");
    // Historique.
    await page.click('[aria-label="Vue de PHÉMÈ"] [role="tab"]:has-text("Historique")');
    const h = await page.innerText(".px");
    assert.match(h, /Historique des titres · 2/);
    assert.match(h, /Ancien titre sur le climat[\s\S]*Climat et énergie \(mots-clés\)/);
    await page.fill(".px-recherche", "climat");
    assert.equal(await page.locator(".px-histo-jour .px-art").count(), 1);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("HERMÈS : projets depuis un modèle (dates relatives à l'échéance), vue Gantt, enregistrer comme modèle", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.clock.install({ time: new Date(MAINTENANT) });
    await page.addInitScript((x) => { window.NEXUS_DEMO = x; sessionStorage.setItem("nexus-demarre", "1"); localStorage.setItem("nexus-hermes-onglet", "projets"); }, donnees());
    await page.goto(`http://127.0.0.1:${s.address().port}/index.html`);
    await page.waitForSelector("#appli:not([hidden])");
    await page.keyboard.press("2");
    await page.waitForSelector("#projets .pj-nouveau");
    // Modèle sans échéance : refusé.
    await page.selectOption('#projets [aria-label="Modèle de projet"]', "m-examen");
    await page.click('#projets .pj-nouveau button[type=submit]');
    await page.waitForSelector("text=indique l'échéance du projet");
    await page.fill('#projets [aria-label="Échéance du projet"]', "2027-01-15");
    await page.fill('#projets [aria-label="Nom du projet"]', "Partiel de finance");
    await page.click('#projets .pj-nouveau button[type=submit]');
    const p = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-projets"))[0]);
    assert.equal(p.nom, "Partiel de finance");
    assert.deepEqual(p.jalons.map((j) => [j.titre, j.date]), [["Fin des fiches", "2027-01-08"], ["Examen", "2027-01-15"]]);
    assert.deepEqual(p.sousTaches.map((x) => [x.titre, x.debut, x.echeance]), [["Rassembler les cours", "2026-12-18", "2026-12-20"], ["Fiches de révision", "2026-12-21", "2027-01-07"], ["Exercices et annales", "2027-01-01", "2027-01-12"], ["Révision finale", "2027-01-12", "2027-01-14"]]);
    assert.equal(p.sousTaches[1].apres[0], p.sousTaches[0].id);
    // Gantt.
    await page.click('#projets [aria-label="Vue des projets"] [role="tab"]:has-text("Gantt")');
    await page.waitForSelector("#projets .gt");
    assert.equal(await page.locator("#projets .gt .gt-barre").count(), 5, "1 projet + 4 sous-tâches");
    assert.equal(await page.locator("#projets .gt .gt-jalon").count(), 2);
    assert.equal(await page.locator("#projets .gt .gt-barre.bloquee").count(), 3, "les sous-tâches qui en attendent une autre sont bloquées");
    assert.match(await page.innerText("#projets .gt"), /après Rassembler les cours/);
    // Retour à la liste, enregistrer comme modèle.
    await page.click('#projets [aria-label="Vue des projets"] [role="tab"]:has-text("Liste")');
    await page.click('#projets button:has-text("Enregistrer comme modèle")');
    const m = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus-modeles-projets")));
    assert.equal(m[0].nom, "Partiel de finance");
    assert.deepEqual(m[0].taches[1], ["Fiches de révision", 25, 8, [0]]);
    assert.ok(await page.locator('#projets [aria-label="Modèle de projet"] option:has-text("Mon modèle · Partiel de finance")').count());
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});
