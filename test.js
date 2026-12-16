// Tests de la logique de index.html — exécution : node test.js
// Aucune dépendance : le bloc logique est extrait de index.html et exécuté avec le module vm de Node,
// pour tester exactement le code qui tourne sur le terminal.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const debut = html.indexOf("/* LOGIQUE-DEBUT");
const fin = html.indexOf("/* LOGIQUE-FIN */");
if (debut === -1 || fin === -1 || fin < debut) {
  console.error("Marqueurs LOGIQUE-DEBUT / LOGIQUE-FIN introuvables dans index.html");
  process.exit(1);
}
const logique = html.slice(debut, fin);
const L = vm.runInNewContext(
  logique + "\n;({ PREFIXES_COLIS, isValidEan13, hasColisPrefix, classifyScan, localDayKey," +
  " messageScan, attribuerNumero, corrigerCompteur, libererNumero, parseNumeroDepart, exportFileName, exportContent });",
  {}
);

let total = 0;
let echecs = 0;
function test(nom, fn) {
  total++;
  try {
    fn();
    console.log("  ok    " + nom);
  } catch (err) {
    echecs++;
    console.log("  ÉCHEC " + nom + "\n        " + err.message);
  }
}
function egal(obtenu, attendu) {
  if (obtenu !== attendu) {
    throw new Error("attendu " + JSON.stringify(attendu) + ", obtenu " + JSON.stringify(obtenu));
  }
}

const CEGID = ["8900087071011", "8900087072018", "8900087073015", "8900087074012", "8900087075019"];
const COLIS = ["8400523111016", "8400523071013", "8400522661017", "8400523121015"];

console.log("Validation EAN-13");
CEGID.concat(COLIS).forEach(function (c) {
  test(c + " est valide", function () { egal(L.isValidEan13(c), true); });
});
test("clé fausse (8900087071012) refusée", function () { egal(L.isValidEan13("8900087071012"), false); });
test("clé fausse (8400523111017) refusée", function () { egal(L.isValidEan13("8400523111017"), false); });
test("12 chiffres refusé", function () { egal(L.isValidEan13("890008707101"), false); });
test("14 chiffres refusé", function () { egal(L.isValidEan13("89000870710110"), false); });
test("lettres refusées", function () { egal(L.isValidEan13("89000870710AB"), false); });
test("lettres seules refusées", function () { egal(L.isValidEan13("ABCDEFGHIJKLM"), false); });
test("chaîne vide refusée", function () { egal(L.isValidEan13(""), false); });
test("espaces autour refusés (le nettoyage est fait avant)", function () { egal(L.isValidEan13(" 8400523111016"), false); });

console.log("Préfixes colis");
test('PREFIXES_COLIS vaut ["8400"]', function () { egal(JSON.stringify(L.PREFIXES_COLIS), '["8400"]'); });
COLIS.forEach(function (c) {
  test('avec ["8400"] : ' + c + " accepté", function () { egal(L.classifyScan(c, [], ["8400"]), "ok"); });
});
test('avec ["8400"] : 8900087071011 refusé (préfixe)', function () {
  egal(L.classifyScan("8900087071011", [], ["8400"]), "prefixe");
});
test("3858123456788 (format article) est un EAN-13 valide", function () {
  egal(L.isValidEan13("3858123456788"), true);
});
test('avec ["8400"] : article 3858123456788 refusé « Étiquette article ou transporteur ? »', function () {
  egal(L.classifyScan("3858123456788", [], ["8400"]), "prefixe");
  egal(L.messageScan("3858123456788", [], ["8400"]).replace(/\u00a0/g, " "), "Étiquette article ou transporteur ?");
});
test("avec [] : article 3858123456788 accepté", function () {
  egal(L.classifyScan("3858123456788", [], []), "ok");
});
test("message des codes invalides", function () {
  egal(L.messageScan("8400523111017", [], ["8400"]).replace(/\u00a0/g, " "), "Code non reconnu — étiquette transporteur ?");
});
test("avec [] : 8900087071011 accepté", function () { egal(L.classifyScan("8900087071011", [], []), "ok"); });
test("clé fausse -> invalide, avant le contrôle du préfixe", function () {
  egal(L.classifyScan("8900087071012", [], ["8400"]), "invalide");
});
test("code déjà scanné -> doublon", function () {
  egal(L.classifyScan("8400523111016", ["8400523071013", "8400523111016"], ["8400"]), "doublon");
});

console.log("Nom du fichier");
test("16/12/2026 + départ 1 -> 1612202601.txt", function () {
  egal(L.exportFileName(new Date(2026, 11, 16), 1), "1612202601.txt");
});
test("05/01/2027 + départ 12 -> 0501202712.txt", function () {
  egal(L.exportFileName(new Date(2027, 0, 5), 12), "0501202712.txt");
});
test("clé de jour AAAA-MM-JJ acceptée", function () { egal(L.exportFileName("2026-12-16", 1), "1612202601.txt"); });
test("date locale (23:59) -> clé du jour local", function () {
  egal(L.localDayKey(new Date(2026, 11, 16, 23, 59, 59)), "2026-12-16");
});

console.log("Numérotation des départs");
test("premier départ du jour (compteur vierge) -> 01", function () {
  egal(L.attribuerNumero({ jour: null, dernierNumero: 0 }, "2026-12-16").numero, 1);
});
test("même jour : 01 puis 02 puis 03", function () {
  let c = { jour: null, dernierNumero: 0 };
  const nums = [];
  for (let i = 0; i < 3; i++) {
    const a = L.attribuerNumero(c, "2026-12-16");
    nums.push(a.numero);
    c = { jour: a.jour, dernierNumero: a.dernierNumero };
  }
  egal(nums.join(","), "1,2,3");
});
test("changement de jour -> le compteur repart à 01", function () {
  const a = L.attribuerNumero({ jour: "2026-12-16", dernierNumero: 4 }, "2026-12-17");
  egal(a.numero, 1);
  egal(a.jour, "2026-12-17");
});
test("changement de jour -> nom 1712202601.txt", function () {
  const a = L.attribuerNumero({ jour: "2026-12-16", dernierNumero: 4 }, "2026-12-17");
  egal(L.exportFileName(a.jour, a.numero), "1712202601.txt");
});
test("numéro corrigé à 03 -> départ suivant 04", function () {
  const c = L.corrigerCompteur({ jour: "2026-12-16", dernierNumero: 1 }, "2026-12-16", 3);
  egal(L.attribuerNumero(c, "2026-12-16").numero, 4);
});
test("correction d'une tournée de la veille -> n'affecte pas le compteur du jour", function () {
  const c = L.corrigerCompteur({ jour: "2026-12-17", dernierNumero: 2 }, "2026-12-16", 7);
  egal(c.dernierNumero, 2);
});
test("tournée vide jamais exportée -> son numéro est rendu", function () {
  const c = L.libererNumero({ jour: "2026-12-16", dernierNumero: 2 },
    { numero: 2, date: "2026-12-16", scans: [], nomExporte: null });
  egal(c.dernierNumero, 1);
});
test("tournée exportée -> son numéro n'est pas rendu", function () {
  const c = L.libererNumero({ jour: "2026-12-16", dernierNumero: 2 },
    { numero: 2, date: "2026-12-16", scans: [{ code: COLIS[0] }], nomExporte: "1612202602.txt" });
  egal(c.dernierNumero, 2);
});
test("saisie du numéro : 1, 01, 99 acceptés ; 0, 100, a1, vide refusés", function () {
  egal(L.parseNumeroDepart("1"), 1);
  egal(L.parseNumeroDepart("01"), 1);
  egal(L.parseNumeroDepart("99"), 99);
  egal(L.parseNumeroDepart("0"), null);
  egal(L.parseNumeroDepart("100"), null);
  egal(L.parseNumeroDepart("a1"), null);
  egal(L.parseNumeroDepart(""), null);
});

console.log("Contenu de l'export");
test("contenu exact, ordre de scan, CRLF partout et CRLF final", function () {
  egal(L.exportContent(CEGID),
    "8900087071011\r\n8900087072018\r\n8900087073015\r\n8900087074012\r\n8900087075019\r\n");
});
test("aucun LF seul, aucun CR seul", function () {
  const s = L.exportContent(COLIS);
  egal(/[^\r]\n/.test(s) || /^\n/.test(s), false);
  egal(/\r(?!\n)/.test(s), false);
});
test("aucune ligne vide : une ligne par code", function () {
  const s = L.exportContent(COLIS);
  const lignes = s.split("\r\n");
  egal(lignes.length, COLIS.length + 1); // le dernier morceau, après le CRLF final, est vide
  egal(lignes[lignes.length - 1], "");
  egal(lignes.slice(0, -1).every(function (l) { return /^[0-9]{13}$/.test(l); }), true);
  egal(s.indexOf("\r\n\r\n"), -1);
});
test("un seul code -> code + CRLF", function () { egal(L.exportContent(["8400523111016"]), "8400523111016\r\n"); });
test("ASCII pur, sans BOM", function () {
  const s = L.exportContent(COLIS);
  egal(/^[\x00-\x7F]*$/.test(s), true);
  egal(s.charCodeAt(0) === 0xfeff, false);
});

console.log("Manifeste (application installable)");
let manifeste = null;
test("manifest.json est un JSON valide", function () {
  manifeste = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"));
});
test("index.html référence manifest.json", function () {
  egal(/<link rel="manifest" href="manifest\.json">/.test(html), true);
});
test("nom, affichage, orientation, couleurs", function () {
  egal(manifeste.name, "Scan départs");
  egal(manifeste.display, "standalone");
  egal(manifeste.orientation, "portrait");
  egal(manifeste.start_url, "./");
  egal(manifeste.background_color, "#111111");
  egal(manifeste.theme_color, "#111111");
  egal(/<meta name="theme-color" content="#111111">/.test(html), true);
});
[192, 512].forEach(function (taille) {
  test("icône PNG " + taille + "x" + taille + " déclarée et présente", function () {
    const icone = manifeste.icons.find(function (i) { return i.sizes === taille + "x" + taille && i.type === "image/png"; });
    if (!icone) throw new Error("icône " + taille + " absente du manifeste");
    const png = fs.readFileSync(path.join(__dirname, icone.src));
    egal(png.slice(1, 4).toString("ascii"), "PNG");
    egal(png.readUInt32BE(16), taille); // largeur (en-tête IHDR)
    egal(png.readUInt32BE(20), taille); // hauteur
  });
});

console.log("\n" + (total - echecs) + "/" + total + " tests OK");
process.exit(echecs === 0 ? 0 : 1);
