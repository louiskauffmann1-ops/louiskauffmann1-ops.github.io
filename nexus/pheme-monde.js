/* PHÉMÈ : carte du monde de l'actualité, sans IA et sans réseau.
   Un titre est rattaché à un pays quand il contient un de ses mots repères (nom du pays en français ou en anglais,
   capitale, habitants), comparés sans accents et en mots entiers. Règle simple, affichée : elle peut se tromper
   (homonymes, sujet cité en passant). La géométrie (Natural Earth 1:110m, domaine public) est dans pheme-monde.json,
   chargée seulement à l'ouverture de la carte. */
(function (racine) {
"use strict";
const sansAccent = (t) => (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Identifiant = code ISO 3166 numérique (celui de la géométrie). Mots repères séparés par des virgules.
const PAYS = {
  "250": ["France", "france, francais, francaise, paris, elysee, matignon, french"],
  "276": ["Allemagne", "allemagne, allemand, allemande, berlin, germany, german, bundestag"],
  "380": ["Italie", "italie, italien, italienne, rome, italy, italian"],
  "724": ["Espagne", "espagne, espagnol, espagnole, madrid, spain, spanish"],
  "620": ["Portugal", "portugal, portugais, lisbonne, lisbon, portuguese"],
  "826": ["Royaume-Uni", "royaume-uni, britannique, londres, angleterre, ecosse, uk, britain, british, london, england, scotland, downing street"],
  "372": ["Irlande", "irlande, irlandais, dublin, ireland, irish"],
  "056": ["Belgique", "belgique, belge, bruxelles, belgium, belgian, brussels"],
  "528": ["Pays-Bas", "pays-bas, neerlandais, amsterdam, la haye, netherlands, dutch, hague"],
  "442": ["Luxembourg", "luxembourg, luxembourgeois"],
  "756": ["Suisse", "suisse, berne, geneve, zurich, switzerland, swiss, geneva"],
  "040": ["Autriche", "autriche, autrichien, vienne, austria, austrian, vienna"],
  "616": ["Pologne", "pologne, polonais, varsovie, poland, polish, warsaw"],
  "203": ["Tchéquie", "tchequie, tcheque, prague, czech, czechia"],
  "348": ["Hongrie", "hongrie, hongrois, budapest, hungary, hungarian, orban"],
  "642": ["Roumanie", "roumanie, roumain, bucarest, romania, romanian, bucharest"],
  "100": ["Bulgarie", "bulgarie, bulgare, sofia, bulgaria, bulgarian"],
  "300": ["Grèce", "grece, grec, grecque, athenes, greece, greek, athens"],
  "752": ["Suède", "suede, suedois, stockholm, sweden, swedish"],
  "578": ["Norvège", "norvege, norvegien, oslo, norway, norwegian"],
  "208": ["Danemark", "danemark, danois, copenhague, denmark, danish, copenhagen"],
  "246": ["Finlande", "finlande, finlandais, helsinki, finland, finnish"],
  "352": ["Islande", "islande, islandais, reykjavik, iceland, icelandic"],
  "304": ["Groenland", "groenland, greenland"],
  "804": ["Ukraine", "ukraine, ukrainien, ukrainienne, kiev, kyiv, ukrainian, zelensky"],
  "643": ["Russie", "russie, russe, moscou, kremlin, poutine, russia, russian, moscow, putin"],
  "112": ["Biélorussie", "bielorussie, belarus, minsk, loukachenko, lukashenko"],
  "498": ["Moldavie", "moldavie, moldova, chisinau"],
  "688": ["Serbie", "serbie, serbe, belgrade, serbia, serbian"],
  "191": ["Croatie", "croatie, croate, zagreb, croatia, croatian"],
  "792": ["Turquie", "turquie, turc, turque, ankara, istanbul, erdogan, turkey, turkish, turkiye"],
  "268": ["Géorgie", "georgie, tbilissi, tbilisi"],
  "051": ["Arménie", "armenie, armenien, erevan, armenia, armenian, yerevan"],
  "031": ["Azerbaïdjan", "azerbaidjan, bakou, azerbaijan, baku"],
  "376": ["Israël", "israel, israelien, israelienne, tel-aviv, netanyahou, israeli, netanyahu"],
  "275": ["Palestine", "palestine, palestinien, palestinienne, gaza, cisjordanie, hamas, palestinian, west bank"],
  "422": ["Liban", "liban, libanais, beyrouth, hezbollah, lebanon, lebanese, beirut"],
  "760": ["Syrie", "syrie, syrien, damas, syria, syrian, damascus"],
  "400": ["Jordanie", "jordanie, amman, jordan"],
  "368": ["Irak", "irak, irakien, bagdad, iraq, iraqi, baghdad"],
  "364": ["Iran", "iran, iranien, iranienne, teheran, iranian, tehran"],
  "682": ["Arabie saoudite", "arabie saoudite, saoudien, riyad, saudi, riyadh"],
  "784": ["Émirats arabes unis", "emirats, dubai, abou dhabi, emirates, uae, abu dhabi"],
  "634": ["Qatar", "qatar, doha"],
  "887": ["Yémen", "yemen, houthis, sanaa"],
  "818": ["Égypte", "egypte, egyptien, le caire, egypt, egyptian, cairo"],
  "434": ["Libye", "libye, libyen, tripoli, libya, libyan"],
  "788": ["Tunisie", "tunisie, tunisien, tunis, tunisia, tunisian"],
  "012": ["Algérie", "algerie, algerien, alger, algeria, algerian, algiers"],
  "504": ["Maroc", "maroc, marocain, rabat, casablanca, morocco, moroccan"],
  "686": ["Sénégal", "senegal, senegalais, dakar"],
  "466": ["Mali", "mali, malien, bamako"],
  "562": ["Niger", "niger, nigerien, niamey"],
  "854": ["Burkina Faso", "burkina, ouagadougou"],
  "566": ["Nigeria", "nigeria, nigerian, abuja, lagos"],
  "384": ["Côte d'Ivoire", "cote d'ivoire, ivoirien, abidjan, ivory coast"],
  "288": ["Ghana", "ghana, accra"],
  "120": ["Cameroun", "cameroun, yaounde, cameroon"],
  "180": ["RD Congo", "rdc, kinshasa, congolais, drc"],
  "231": ["Éthiopie", "ethiopie, addis-abeba, ethiopia, ethiopian, addis ababa"],
  "404": ["Kenya", "kenya, nairobi, kenyan"],
  "729": ["Soudan", "soudan, khartoum, sudan, sudanese"],
  "706": ["Somalie", "somalie, mogadiscio, somalia, mogadishu"],
  "710": ["Afrique du Sud", "afrique du sud, sud-africain, pretoria, johannesburg, south africa, south african"],
  "450": ["Madagascar", "madagascar, malgache, antananarivo"],
  "840": ["États-Unis", "etats-unis, americain, americaine, washington, maison blanche, trump, us, usa, america, american, white house, wall street, fed"],
  "124": ["Canada", "canada, canadien, canadienne, ottawa, canadian"],
  "484": ["Mexique", "mexique, mexicain, mexico, mexican"],
  "076": ["Brésil", "bresil, bresilien, brasilia, brazil, brazilian, lula"],
  "032": ["Argentine", "argentine, argentin, buenos aires, argentina, milei"],
  "152": ["Chili", "chili, chilien, santiago, chile, chilean"],
  "170": ["Colombie", "colombie, colombien, bogota, colombia, colombian"],
  "862": ["Venezuela", "venezuela, venezuelien, caracas, venezuelan, maduro"],
  "604": ["Pérou", "perou, peruvien, lima, peru, peruvian"],
  "192": ["Cuba", "cuba, cubain, la havane, havana, cuban"],
  "332": ["Haïti", "haiti, haitien, port-au-prince"],
  "156": ["Chine", "chine, chinois, chinoise, pekin, xi jinping, china, chinese, beijing, shanghai"],
  "158": ["Taïwan", "taiwan, taiwanais, taipei, taiwanese"],
  "392": ["Japon", "japon, japonais, tokyo, japan, japanese"],
  "410": ["Corée du Sud", "coree du sud, sud-coreen, seoul, south korea, south korean"],
  "408": ["Corée du Nord", "coree du nord, nord-coreen, pyongyang, north korea, north korean, kim jong"],
  "356": ["Inde", "inde, indien, indienne, new delhi, modi, india, indian, mumbai"],
  "586": ["Pakistan", "pakistan, pakistanais, islamabad, pakistani"],
  "004": ["Afghanistan", "afghanistan, afghan, kaboul, kabul, taliban"],
  "050": ["Bangladesh", "bangladesh, dacca, dhaka"],
  "144": ["Sri Lanka", "sri lanka, colombo"],
  "764": ["Thaïlande", "thailande, thailandais, bangkok, thailand, thai"],
  "704": ["Viêt Nam", "vietnam, viet nam, vietnamien, hanoi, vietnamese"],
  "104": ["Birmanie", "birmanie, myanmar, rangoun, naypyidaw"],
  "116": ["Cambodge", "cambodge, phnom penh, cambodia"],
  "458": ["Malaisie", "malaisie, kuala lumpur, malaysia, malaysian"],
  "360": ["Indonésie", "indonesie, indonesien, jakarta, indonesia, indonesian"],
  "608": ["Philippines", "philippines, philippin, manille, manila, filipino"],
  "036": ["Australie", "australie, australien, canberra, sydney, australia, australian"],
  "554": ["Nouvelle-Zélande", "nouvelle-zelande, wellington, new zealand"],
  "398": ["Kazakhstan", "kazakhstan, astana"],
  "496": ["Mongolie", "mongolie, oulan-bator, mongolia"],
  "540": ["Nouvelle-Calédonie", "nouvelle-caledonie, noumea, new caledonia"],
};
const echapper = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Mots courts ambigus en majuscules seulement dans le texte d'origine (US, UK, UAE, DRC, Fed, RDC).
const SIGLES = new Set(["us", "uk", "usa", "uae", "drc", "fed", "rdc"]);
const MOTIFS = Object.entries(PAYS).map(([id, [nom, mots]]) => {
  const liste = mots.split(",").map((m) => m.trim()).filter(Boolean);
  const normaux = liste.filter((m) => !SIGLES.has(m)), sigles = liste.filter((m) => SIGLES.has(m));
  return { id, nom, re: normaux.length ? new RegExp("(^|[^a-z0-9])(" + normaux.map((m) => echapper(sansAccent(m))).join("|") + ")(?=$|[^a-z0-9])") : null,
    sig: sigles.length ? new RegExp("(^|[^A-Za-z0-9])(" + sigles.map((m) => m === "fed" ? "Fed" : m.toUpperCase()).join("|") + ")(?=$|[^A-Za-z0-9])") : null };
});
/** Les pays repérés dans un texte : [{ id, nom, mot }]. */
function paysDe(texte) {
  const t = sansAccent(texte), res = [];
  for (const m of MOTIFS) {
    const a = m.re && m.re.exec(t), b = !a && m.sig && m.sig.exec(texte || "");
    if (a || b) res.push({ id: m.id, nom: m.nom, mot: (a || b)[2] });
  }
  return res;
}
/** Articles regroupés par pays : { id: { nom, articles: [{...article, mot}] } } et les articles sans pays. */
function reperer(articles) {
  const parPays = {}, sans = [];
  for (const a of articles || []) {
    const p = paysDe((a.titre || "") + " " + (a.resume || ""));
    if (!p.length) { sans.push(a); continue; }
    for (const x of p) (parPays[x.id] ||= { nom: x.nom, articles: [] }).articles.push({ ...a, mot: x.mot });
  }
  return { parPays, sans };
}
const api = { PAYS, paysDe, reperer, sansAccent };
if (typeof module !== "undefined" && module.exports) module.exports = api; else racine.PhemeMonde = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
