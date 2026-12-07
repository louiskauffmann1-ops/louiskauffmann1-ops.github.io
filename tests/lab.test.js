// Tests du Design Lab NOIR TECH (/nexus/lab/) dans un vrai navigateur (Playwright), données fictives uniquement.
// Lancer : node --test tests/*.test.js
// Vérifie : ouverture sans erreur, les 5 scénarios, jamais de faux zéro, les raccourcis, la version téléphone.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

let playwright;
try { playwright = require("playwright"); } catch { playwright = null; }

const RACINE = path.join(__dirname, "..", "nexus");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };

function serveur() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      let chemin = path.join(RACINE, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, ""));
      if (fs.existsSync(chemin) && fs.statSync(chemin).isDirectory()) chemin = path.join(chemin, "index.html");
      if (!chemin.startsWith(RACINE) || !fs.existsSync(chemin)) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(chemin)] || "application/octet-stream" });
      fs.createReadStream(chemin).pipe(res);
    }).listen(0, "127.0.0.1", () => ok(s));
  });
}

async function ouvrir(navigateur, adresse, options = {}) {
  const page = await navigateur.newPage(options);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Les polices Google ne sont pas nécessaires aux tests : on les coupe pour rester hors ligne.
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/api\.github\.com/, (r) => { erreurs.push("appel GitHub " + r.request().url()); r.abort(); });
  await page.goto(adresse + "/lab/");
  await page.waitForSelector(".nt-carte");
  return { page, erreurs };
}

// « 0,00 € » isolé = faux zéro (mais « 1 600,00 € » est un vrai montant).
const FAUX_ZERO = /(^|[^0-9\s  ])\s*0,00\s*€/m;

test("Design Lab : scénarios, données manquantes et raccourcis", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const { page, erreurs } = await ouvrir(navigateur, `http://127.0.0.1:${s.address().port}`, { viewport: { width: 1440, height: 900 } });
    assert.equal(await page.locator(".nt-carte").count(), 7, "7 cartes sur l'accueil");
    assert.equal(await page.locator(".nt-attention").count(), 0, "pas de bandeau quand tout va bien");

    const scenarios = await page.locator("#scenarios button").evaluateAll((b) => b.map((x) => x.dataset.s));
    assert.deepEqual(scenarios, ["normal", "calme", "ancien", "panne", "budget"]);
    for (const sc of scenarios) {
      await page.click(`#scenarios button[data-s="${sc}"]`);
      const texte = await page.innerText("#vue");
      assert.doesNotMatch(texte, FAUX_ZERO, `faux zéro dans le scénario ${sc}`);
      assert.doesNotMatch(texte, /%\s*(opérationnel|santé)/i, "pas de score global en pourcentage");
      if (sc === "ancien") assert.match(texte, /Attention/, "bandeau si données anciennes");
      if (sc === "panne") { assert.match(texte, /indisponible/i); assert.doesNotMatch(texte, /\b0\s*\/\s*4\b/, "pas de 0/4 quand Hevy est en panne"); }
      if (sc === "budget") assert.match(texte, /Revenus du mois\s*○?\s*non disponible/);
    }
    await page.click('#scenarios button[data-s="normal"]');

    // Raccourcis : palette, santé, aide, modules, thème, menu réduit.
    await page.keyboard.press("Control+k");
    assert.equal(await page.isHidden("#palette"), false, "Ctrl+K ouvre la palette");
    await page.keyboard.press("Escape");
    assert.equal(await page.isHidden("#palette"), true);
    await page.keyboard.press("h");
    assert.match(await page.innerText("#fenetre"), /État du système/);
    await page.keyboard.press("Escape");
    await page.keyboard.press("?");
    assert.match(await page.innerText("#fenetre"), /Ctrl/);
    await page.keyboard.press("Escape");
    await page.keyboard.press("4");
    assert.match(await page.innerText("#vue"), /PLOUTOS arrive à l'étape 3/);
    await page.keyboard.press("1");
    assert.equal(await page.locator(".nt-carte").count(), 7);
    const theme = await page.evaluate(() => document.documentElement.dataset.theme || "");
    await page.keyboard.press("t");
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme || ""), theme, "T change le thème");
    await page.keyboard.press("t");
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});

test("Design Lab : version téléphone", { skip: !playwright && "Playwright absent" }, async () => {
  const s = await serveur();
  const navigateur = await playwright.chromium.launch();
  try {
    const { page, erreurs } = await ouvrir(navigateur, `http://127.0.0.1:${s.address().port}`, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    assert.equal(await page.isVisible(".rail"), false, "barre latérale cachée sur téléphone");
    assert.equal(await page.isVisible("#onglets"), true, "barre d'onglets en bas");
    const largeur = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeur <= 390, `pas de défilement horizontal (${largeur}px)`);
    await page.click('#onglets a[href="#chronos"]');
    await page.waitForFunction(() => /CHRONOS arrive/.test(document.getElementById("vue").innerText));
    assert.match(await page.innerText("#vue"), /CHRONOS arrive à l'étape 3/);
    assert.deepEqual(erreurs, []);
  } finally { await navigateur.close(); s.close(); }
});
