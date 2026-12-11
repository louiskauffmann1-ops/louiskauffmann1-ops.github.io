const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../nexus/pheme-monde.js");
const fs = require("node:fs");

test("pays repérés par mots entiers, accents ignorés, français et anglais", () => {
  assert.deepEqual(M.paysDe("Le Kremlin répond à Kyiv").map((x) => x.id).sort(), ["643", "804"]);
  assert.deepEqual(M.paysDe("Élection en Équateur ? Non : à Pékin").map((x) => x.id), ["156"]);
  assert.deepEqual(M.paysDe("Germany's exports fall").map((x) => x.id), ["276"]);
  // Pas de faux positif dans un mot plus long : « Niger » ≠ « Nigeria », « Inde » ≠ « indemnité ».
  assert.deepEqual(M.paysDe("Nigeria : la banque centrale").map((x) => x.id), ["566"]);
  assert.deepEqual(M.paysDe("Une indemnité versée"), []);
});

test("sigles seulement en majuscules (US, UK, Fed)", () => {
  assert.deepEqual(M.paysDe("US jobs report beats forecasts").map((x) => x.id), ["840"]);
  assert.deepEqual(M.paysDe("Les us et coutumes"), []);
  assert.deepEqual(M.paysDe("Fed holds rates").map((x) => x.id), ["840"]);
  assert.deepEqual(M.paysDe("UK inflation slows").map((x) => x.id), ["826"]);
});

test("reperer regroupe par pays et garde les articles sans pays", () => {
  const r = M.reperer([{ titre: "Paris et Berlin s'accordent", lien: "a" }, { titre: "Marchés calmes", lien: "b" }]);
  assert.deepEqual(Object.keys(r.parPays).sort(), ["250", "276"]);
  assert.equal(r.parPays["250"].articles[0].mot, "paris");
  assert.deepEqual(r.sans.map((a) => a.lien), ["b"]);
});

test("chaque pays du dictionnaire existe dans la géométrie", () => {
  const g = JSON.parse(fs.readFileSync(__dirname + "/../nexus/pheme-monde.json", "utf8"));
  const ids = new Set(g.pays.map((p) => p.id));
  for (const id of Object.keys(M.PAYS)) assert.ok(ids.has(id), "pays absent de la carte : " + id + " " + M.PAYS[id][0]);
});
