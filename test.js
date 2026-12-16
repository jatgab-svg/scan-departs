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
const NOMS = ["PREFIXES_COLIS", "TRANSPORTEURS", "JOURS_CONSERVATION", "MESSAGES_SCAN", "isValidEan13",
  "classifierCode", "extraireBP", "localDayKey", "joursEntre", "etatVide", "trouverDepart", "prochainNumero",
  "creerDepart", "purger", "estEnRetard", "trouverDoublon", "ajouterScan", "supprimerScan", "supprimerDepart",
  "parseNumeroDepart", "numeroDisponible", "exportFileName", "exportContent", "contenuDepart", "fichierExport", "cloturer",
  "migrerV1"];
const L = vm.runInNewContext(html.slice(debut, fin) + "\n;({ " + NOMS.join(", ") + " });", {});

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
function sansInsecable(s) { return s.replace(/ /g, " "); }
// Date locale : le(2026, 12, 16, 10) = 16/12/2026 à 10 h
function le(a, m, j, h) { return new Date(a, m - 1, j, h === undefined ? 10 : h, 0, 0); }

const CEGID = ["8900087071011", "8900087072018", "8900087073015", "8900087074012", "8900087075019"];
const COLIS = ["8400523111016", "8400523071013", "8400522661017", "8400523121015"];
const PUB = "8100123451016";
const ARTICLE = "3858123456788";

console.log("Validation EAN-13");
CEGID.concat(COLIS, [PUB, ARTICLE]).forEach(function (c) {
  test(c + " est un EAN-13 valide", function () { egal(L.isValidEan13(c), true); });
});
test("clé fausse (8900087071012) refusée", function () { egal(L.isValidEan13("8900087071012"), false); });
test("clé fausse (8400523111017) refusée", function () { egal(L.isValidEan13("8400523111017"), false); });
test("12 chiffres refusé", function () { egal(L.isValidEan13("890008707101"), false); });
test("14 chiffres refusé", function () { egal(L.isValidEan13("89000870710110"), false); });
test("lettres refusées", function () { egal(L.isValidEan13("89000870710AB"), false); });
test("chaîne vide refusée", function () { egal(L.isValidEan13(""), false); });

console.log("Préfixes colis");
test('PREFIXES_COLIS vaut ["81","84"]', function () { egal(JSON.stringify(L.PREFIXES_COLIS), '["81","84"]'); });
COLIS.concat([PUB]).forEach(function (c) {
  test(c + " accepté", function () { egal(L.classifierCode(c, L.PREFIXES_COLIS), "ok"); });
});
[ARTICLE, "8900087071011"].forEach(function (c) {
  test(c + " refusé « Étiquette article ou transporteur ? »", function () {
    egal(L.classifierCode(c, L.PREFIXES_COLIS), "prefixe");
    egal(sansInsecable(L.MESSAGES_SCAN.prefixe), "Étiquette article ou transporteur ?");
  });
});
test("avec une liste vide : 3858123456788 accepté", function () { egal(L.classifierCode(ARTICLE, []), "ok"); });
test("clé fausse -> « Code non reconnu — étiquette transporteur ? »", function () {
  egal(L.classifierCode("8400523111017", L.PREFIXES_COLIS), "invalide");
  egal(sansInsecable(L.MESSAGES_SCAN.invalide), "Code non reconnu — étiquette transporteur ?");
});

console.log("Numéro de BP");
test("8400522661017 -> BP 40052266", function () { egal(L.extraireBP("8400522661017"), "40052266"); });
test("8100123451016 -> BP 10012345", function () { egal(L.extraireBP(PUB), "10012345"); });
test("BP des 3 autres codes réels", function () {
  egal(L.extraireBP("8400523071013"), "40052307");
  egal(L.extraireBP("8400523111016"), "40052311");
  egal(L.extraireBP("8400523121015"), "40052312");
});

console.log("Transporteurs");
test("ordre et codes : DPD, DSV, Dachser (DAC), La Poste (PTT), Eux-mêmes (EUX)", function () {
  egal(L.TRANSPORTEURS.map(function (t) { return t.nom + ":" + t.code; }).join(","),
    "DPD:DPD,DSV:DSV,Dachser:DAC,La Poste:PTT,Eux-mêmes:EUX");
});

console.log("Nom du fichier");
test("16/12/2026 + DPD + 1 -> 161226DPD01.txt", function () {
  egal(L.exportFileName(le(2026, 12, 16), "DPD", 1), "161226DPD01.txt");
});
test("05/01/2027 + PTT + 12 -> 050127PTT12.txt", function () {
  egal(L.exportFileName(le(2027, 1, 5), "PTT", 12), "050127PTT12.txt");
});
test("la date du fichier est celle de la création du départ", function () {
  const e = L.etatVide();
  const d = L.creerDepart(e, "DPD", le(2026, 12, 15, 23));
  L.ajouterScan(e, d.id, COLIS[0], le(2026, 12, 15, 23));
  egal(L.cloturer(e, d.id, 1, le(2026, 12, 16, 7)).nom, "151226DPD01.txt");
});

console.log("Numérotation des départs");
test("même jour : DSV 01, puis DPD 01, puis DPD 02", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DSV", le(2026, 12, 16, 8));
  const b = L.creerDepart(e, "DPD", le(2026, 12, 16, 9));
  const c = L.creerDepart(e, "DPD", le(2026, 12, 16, 10));
  egal([a.transporteur + a.numero, b.transporteur + b.numero, c.transporteur + c.numero].join(","), "DSV1,DPD1,DPD2");
});
test("le lendemain, chaque transporteur repart à 01", function () {
  const e = L.etatVide();
  L.creerDepart(e, "DSV", le(2026, 12, 16));
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  egal(L.creerDepart(e, "DPD", le(2026, 12, 17)).numero, 1);
  egal(L.creerDepart(e, "DSV", le(2026, 12, 17)).numero, 1);
});
test("un départ exporté compte pour la numérotation", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16, 8));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16, 8));
  L.cloturer(e, a.id, 1, le(2026, 12, 16, 9));
  egal(L.creerDepart(e, "DPD", le(2026, 12, 16, 10)).numero, 2);
});
test("supprimer le dernier départ DPD du jour rend son numéro", function () {
  const e = L.etatVide();
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  const b = L.creerDepart(e, "DPD", le(2026, 12, 16));
  egal(L.supprimerDepart(e, b.id), true);
  egal(L.creerDepart(e, "DPD", le(2026, 12, 16)).numero, 2);
});
test("supprimer un départ intermédiaire ne rend pas son numéro", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.supprimerDepart(e, a.id);
  egal(L.creerDepart(e, "DPD", le(2026, 12, 16)).numero, 3);
});
test("un départ exporté ne peut pas être supprimé", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  L.cloturer(e, a.id, 1, le(2026, 12, 16));
  egal(L.supprimerDepart(e, a.id), false);
  egal(e.departs.length, 1);
});
test("numéro corrigé à 05 à l'export -> départ DPD suivant 06", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  const r = L.cloturer(e, a.id, 5, le(2026, 12, 16));
  egal(r.nom, "161226DPD05.txt");
  egal(L.creerDepart(e, "DPD", le(2026, 12, 16)).numero, 6);
});
test("correction vers un numéro déjà pris refusée (« DPD 01 existe déjà »)", function () {
  const e = L.etatVide();
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  const b = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, b.id, COLIS[0], le(2026, 12, 16));
  egal(L.numeroDisponible(e.departs, b, 1), false);
  const r = L.cloturer(e, b.id, 1, le(2026, 12, 16));
  egal(r.ok, false);
  egal(r.erreur, "DPD 01 existe déjà");
  egal(b.export, null);
});
test("le même numéro est libre pour un autre transporteur", function () {
  const e = L.etatVide();
  L.creerDepart(e, "DPD", le(2026, 12, 16));
  const b = L.creerDepart(e, "DSV", le(2026, 12, 16));
  egal(L.numeroDisponible(e.departs, b, 1), true);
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

console.log("Doublons");
function deuxDeparts(exporter) {
  const e = L.etatVide();
  const dpd = L.creerDepart(e, "DPD", le(2026, 12, 16, 8));
  L.ajouterScan(e, dpd.id, COLIS[0], le(2026, 12, 16, 8));
  if (exporter) L.cloturer(e, dpd.id, 1, le(2026, 12, 16, 9));
  const dsv = L.creerDepart(e, "DSV", le(2026, 12, 16, 10));
  return { e: e, dsv: dsv };
}
test("code présent dans DPD 01 ouvert -> refusé dans DSV 01 « Déjà scanné — DPD 01 »", function () {
  const x = deuxDeparts(false);
  const r = L.ajouterScan(x.e, x.dsv.id, COLIS[0], le(2026, 12, 16, 11));
  egal(r.resultat, "doublon");
  egal(r.message, "Déjà scanné — DPD 01");
  egal(x.dsv.scans.length, 0);
});
test("code présent dans DPD 01 exporté -> refusé dans DSV 01 « Déjà scanné — DPD 01 »", function () {
  const x = deuxDeparts(true);
  const r = L.ajouterScan(x.e, x.dsv.id, COLIS[0], le(2026, 12, 16, 11));
  egal(r.resultat, "doublon");
  egal(r.message, "Déjà scanné — DPD 01");
});
test("doublon dans le même départ -> « Déjà scanné — DPD 01 »", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  egal(L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16)).message, "Déjà scanné — DPD 01");
  egal(a.scans.length, 1);
});
test("code exporté la veille dans DPD 01 -> refusé aujourd'hui dans DSV 01 « Déjà exporté le 15/12 — DPD 01 »", function () {
  const e = L.etatVide();
  const dpd = L.creerDepart(e, "DPD", le(2026, 12, 15, 8));
  L.ajouterScan(e, dpd.id, COLIS[0], le(2026, 12, 15, 8));
  L.cloturer(e, dpd.id, 1, le(2026, 12, 15, 16));
  const dsv = L.creerDepart(e, "DSV", le(2026, 12, 16, 8));
  const r = L.ajouterScan(e, dsv.id, COLIS[0], le(2026, 12, 16, 9));
  egal(r.resultat, "doublon");
  egal(r.message, "Déjà exporté le 15/12 — DPD 01");
});
test("code dans un départ ouvert de la veille -> « Déjà scanné le 15/12 — DPD 01 »", function () {
  const e = L.etatVide();
  const dpd = L.creerDepart(e, "DPD", le(2026, 12, 15, 8));
  L.ajouterScan(e, dpd.id, COLIS[0], le(2026, 12, 15, 8));
  const dsv = L.creerDepart(e, "DSV", le(2026, 12, 16, 8));
  egal(L.ajouterScan(e, dsv.id, COLIS[0], le(2026, 12, 16, 9)).message, "Déjà scanné le 15/12 — DPD 01");
});
test("code exporté il y a 8 jours (départ purgé) -> de nouveau accepté", function () {
  const e = L.etatVide();
  const dpd = L.creerDepart(e, "DPD", le(2026, 12, 8));
  L.ajouterScan(e, dpd.id, COLIS[0], le(2026, 12, 8));
  L.cloturer(e, dpd.id, 1, le(2026, 12, 8));
  const dsv = L.creerDepart(e, "DSV", le(2026, 12, 16));
  egal(L.ajouterScan(e, dsv.id, COLIS[0], le(2026, 12, 16)).resultat, "ok");
});

console.log("Clôture");
test("un départ exporté refuse tout nouveau scan", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  L.cloturer(e, a.id, 1, le(2026, 12, 16));
  const r = L.ajouterScan(e, a.id, COLIS[1], le(2026, 12, 16));
  egal(r.resultat, "cloture");
  egal(a.scans.length, 1);
});
test("un départ exporté refuse la suppression d'une ligne", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  L.cloturer(e, a.id, 1, le(2026, 12, 16));
  egal(L.supprimerScan(e, a.id, 0), false);
  egal(a.scans.length, 1);
});
test("un départ vide ne peut pas être exporté", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  egal(L.cloturer(e, a.id, 1, le(2026, 12, 16)).ok, false);
  egal(a.export, null);
});
test("un départ ne peut pas être exporté deux fois", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  L.ajouterScan(e, a.id, COLIS[0], le(2026, 12, 16));
  L.cloturer(e, a.id, 1, le(2026, 12, 16));
  egal(L.cloturer(e, a.id, 1, le(2026, 12, 16)).ok, false);
});

console.log("Contenu de l'export");
test("codes triés : un 81… scanné après des 84… sort en premier", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  COLIS.concat([PUB]).forEach(function (c) { L.ajouterScan(e, a.id, c, le(2026, 12, 16)); });
  const r = L.cloturer(e, a.id, 1, le(2026, 12, 16));
  egal(r.contenu, PUB + "\r\n8400522661017\r\n8400523071013\r\n8400523111016\r\n8400523121015\r\n");
  egal(a.scans[a.scans.length - 1].code, PUB); // l'ordre de scan est conservé dans le départ
});
test("CRLF partout, CRLF final, aucun LF ni CR seul", function () {
  const s = L.exportContent(COLIS.concat([PUB]));
  egal(s.slice(-2), "\r\n");
  egal(/[^\r]\n/.test(s) || /^\n/.test(s), false);
  egal(/\r(?!\n)/.test(s), false);
});
test("aucune ligne vide : une ligne par code", function () {
  const codes = COLIS.concat([PUB]);
  const s = L.exportContent(codes);
  const lignes = s.split("\r\n");
  egal(lignes.length, codes.length + 1); // le morceau après le CRLF final est vide
  egal(lignes[lignes.length - 1], "");
  egal(lignes.slice(0, -1).every(function (l) { return /^[0-9]{13}$/.test(l); }), true);
  egal(s.indexOf("\r\n\r\n"), -1);
});
test("un seul code -> code + CRLF", function () { egal(L.exportContent([PUB]), PUB + "\r\n"); });
test("ASCII pur, sans BOM", function () {
  const s = L.exportContent(COLIS);
  egal(/^[\x00-\x7F]*$/.test(s), true);
  egal(s.charCodeAt(0) === 0xfeff, false);
});
test("retéléchargement : même nom, même contenu", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  [COLIS[2], PUB, COLIS[0]].forEach(function (c) { L.ajouterScan(e, a.id, c, le(2026, 12, 16)); });
  const r = L.cloturer(e, a.id, 1, le(2026, 12, 16));
  const copie = JSON.parse(JSON.stringify(e)); // comme après un rechargement de la page
  const b = L.trouverDepart(copie, a.id);
  egal(b.export.nom, r.nom);
  egal(L.contenuDepart(b), r.contenu);
});

console.log("Fichier envoyé / téléchargé (fonction unique fichierExport)");
function departAExporter() {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 12, 16));
  [COLIS[2], PUB, COLIS[0]].forEach(function (c) { L.ajouterScan(e, a.id, c, le(2026, 12, 16)); });
  return { e: e, a: a };
}
test("fichierExport : nom, contenu trié CRLF, type text/plain", function () {
  const x = departAExporter();
  const f = L.fichierExport(x.a, 1);
  egal(f.nom, "161226DPD01.txt");
  egal(f.contenu, PUB + "\r\n" + COLIS[2] + "\r\n" + COLIS[0] + "\r\n");
  egal(f.type, "text/plain");
  egal(JSON.stringify(Object.keys(f)), '["nom","contenu","type"]');
});
test("même fichier avant clôture (Envoyer / Télécharger) et après (Renvoyer / Retélécharger)", function () {
  const x = departAExporter();
  const avant = L.fichierExport(x.a, 3);           // fenêtre d'export, numéro corrigé à 03
  const r = L.cloturer(x.e, x.a.id, 3, le(2026, 12, 16));
  const apres = L.fichierExport(x.a, x.a.numero);   // départ exporté
  const recharge = JSON.parse(JSON.stringify(x.e)); // après rechargement de la page
  const apresRecharge = L.fichierExport(L.trouverDepart(recharge, x.a.id), 3);
  [r.fichier, apres, apresRecharge].forEach(function (f) {
    egal(f.nom, avant.nom);
    egal(f.contenu, avant.contenu);
    egal(f.type, avant.type);
  });
  egal(r.nom, avant.nom);
  egal(r.contenu, avant.contenu);
  egal(x.a.export.nom, "161226DPD03.txt");
});
test("le fichier ne dépend pas de l'ordre de scan", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DSV", le(2026, 12, 16));
  [COLIS[0], PUB, COLIS[2]].forEach(function (c) { L.ajouterScan(e, a.id, c, le(2026, 12, 16)); });
  egal(L.fichierExport(a, 1).contenu, L.fichierExport(departAExporter().a, 1).contenu);
});

console.log("Conservation");
function exporteLe(e, jourExport, code) {
  const d = L.creerDepart(e, "DPD", jourExport);
  L.ajouterScan(e, d.id, code || COLIS[0], jourExport);
  if (!L.cloturer(e, d.id, d.numero, jourExport).ok) throw new Error("clôture impossible");
  return d;
}
test("exporté il y a 8 jours -> purgé ; il y a 7 ou 6 jours -> conservé", function () {
  const e = L.etatVide();
  const a = exporteLe(e, le(2026, 12, 8), COLIS[0]);
  const b = exporteLe(e, le(2026, 12, 9), COLIS[1]);
  const c = exporteLe(e, le(2026, 12, 10), COLIS[2]);
  egal(Boolean(b.export && c.export), true);
  L.purger(e, "2026-12-16");
  egal(L.trouverDepart(e, a.id), null);
  egal(L.trouverDepart(e, b.id) !== null, true);
  egal(L.trouverDepart(e, c.id) !== null, true);
});
test("un départ ouvert ancien n'est jamais purgé", function () {
  const e = L.etatVide();
  const a = L.creerDepart(e, "DPD", le(2026, 11, 1));
  L.purger(e, "2026-12-16");
  egal(L.trouverDepart(e, a.id) !== null, true);
});
test("départ ouvert de la veille signalé ; du jour ou exporté, non", function () {
  const e = L.etatVide();
  const veille = L.creerDepart(e, "DPD", le(2026, 12, 15));
  const jour = L.creerDepart(e, "DSV", le(2026, 12, 16));
  const exp = exporteLe(e, le(2026, 12, 15));
  egal(L.estEnRetard(veille, "2026-12-16"), true);
  egal(L.estEnRetard(jour, "2026-12-16"), false);
  egal(L.estEnRetard(exp, "2026-12-16"), false);
});
test("écart en jours à travers un changement d'heure et d'année", function () {
  egal(L.joursEntre("2026-03-28", "2026-03-30"), 2);
  egal(L.joursEntre("2026-12-30", "2027-01-02"), 3);
});

console.log("Migration v1 -> v2");
const V1_OUVERTE = {
  compteur: { jour: "2026-12-16", dernierNumero: 2 },
  tournee: {
    numero: 2, date: "2026-12-16", modifieDepuisExport: true, nomExporte: null,
    scans: [{ code: COLIS[0], heure: "2026-12-16T08:00:00.000Z" }, { code: COLIS[1], heure: "2026-12-16T08:01:00.000Z" }],
  },
};
test("tournée v1 non exportée -> départ DPD ouvert, même numéro, date et scans", function () {
  const e = L.migrerV1(JSON.parse(JSON.stringify(V1_OUVERTE)), le(2026, 12, 16));
  egal(e.version, 2);
  egal(e.departs.length, 1);
  const d = e.departs[0];
  egal(d.transporteur, "DPD");
  egal(d.numero, 2);
  egal(d.date, "2026-12-16");
  egal(d.export, null);
  egal(d.scans.map(function (s) { return s.code; }).join(","), COLIS[0] + "," + COLIS[1]);
  egal(d.scans[1].heure, "2026-12-16T08:01:00.000Z");
});
test("après migration : on peut y scanner, et le départ DPD suivant prend 03", function () {
  const e = L.migrerV1(JSON.parse(JSON.stringify(V1_OUVERTE)), le(2026, 12, 16));
  egal(L.ajouterScan(e, e.departs[0].id, COLIS[2], le(2026, 12, 16)).resultat, "ok");
  egal(L.creerDepart(e, "DPD", le(2026, 12, 16)).numero, 3);
});
test("tournée v1 exportée (non modifiée depuis) -> ignorée", function () {
  const v1 = JSON.parse(JSON.stringify(V1_OUVERTE));
  v1.tournee.modifieDepuisExport = false;
  v1.tournee.nomExporte = "1612202602.txt";
  egal(L.migrerV1(v1, le(2026, 12, 16)).departs.length, 0);
});
test("tournée v1 vide -> ignorée", function () {
  const v1 = { compteur: { jour: "2026-12-16", dernierNumero: 1 },
    tournee: { numero: 1, date: "2026-12-16", scans: [], modifieDepuisExport: true } };
  egal(L.migrerV1(v1, le(2026, 12, 16)).departs.length, 0);
});
test("état v1 absent ou illisible -> état v2 vide", function () {
  egal(L.migrerV1(null, le(2026, 12, 16)).departs.length, 0);
  egal(L.migrerV1("n'importe quoi", le(2026, 12, 16)).departs.length, 0);
  egal(L.migrerV1({ tournee: { numero: "x", date: 3, scans: [{}], modifieDepuisExport: true } }, le(2026, 12, 16)).departs.length, 0);
});

console.log("Page autonome");
test("index.html ne charge aucun script, style ou fichier de test externe", function () {
  egal(/<script[^>]+src=/i.test(html), false);
  egal(/<link[^>]+rel="stylesheet"/i.test(html), false);
  egal(/https?:\/\//i.test(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "")), false);
  egal(/test-navigateur|package\.json|node_modules/.test(html), false);
});
test("le partage ne contient que files (pas de title ni de text)", function () {
  egal(/navigator\.share\(\{ files: \[versFichier\(f\)\] \}\)/.test(html), true);
  egal((html.match(/navigator\.share\(/g) || []).length, 1);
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
