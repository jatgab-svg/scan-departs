// Tests navigateur de l'envoi au PC (partage Android) — exécution : npm run test:navigateur
// Nécessite Playwright et Chromium (voir README). N'est pas lancé par « node test.js ».
// navigator.share et navigator.canShare sont simulés : chaque appel est enregistré dans la page.
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const FICHIERS = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/manifest.json": ["manifest.json", "application/manifest+json"],
  "/icon-192.png": ["icon-192.png", "image/png"],
  "/icon-512.png": ["icon-512.png", "image/png"],
};

const PUB = "8100123451016";
const COLIS = "8400523111016";
const COLIS2 = "8400523071013";
const CONTENU_ATTENDU = PUB + "\r\n" + COLIS + "\r\n"; // trié : la pub (81…) avant les vêtements (84…)

function pad2(n) { return String(n).padStart(2, "0"); }
function nomAttendu(transporteur, numero) {
  const d = new Date();
  return pad2(d.getDate()) + pad2(d.getMonth() + 1) + String(d.getFullYear()).slice(2) + transporteur + pad2(numero) + ".txt";
}

let total = 0;
let echecs = 0;
function verifier(nom, condition, detail) {
  total++;
  if (condition) {
    console.log("  ok    " + nom);
  } else {
    echecs++;
    console.log("  ÉCHEC " + nom + (detail !== undefined ? "\n        obtenu : " + JSON.stringify(detail) : ""));
  }
}

// Simulation du partage, injectée avant le chargement de la page.
// mode "partage" : share + canShare vrais ; "refus" : canShare renvoie false ; "absent" : pas d'API.
function simulerPartage(mode) {
  window.__appelsPartage = [];
  window.__resultatPartage = "ok";
  if (mode === "absent") {
    delete Navigator.prototype.share;
    delete Navigator.prototype.canShare;
    return;
  }
  Object.defineProperty(Navigator.prototype, "canShare", {
    configurable: true,
    value: function () { return mode !== "refus"; },
  });
  Object.defineProperty(Navigator.prototype, "share", {
    configurable: true,
    value: async function (donnees) {
      const fichiers = await Promise.all((donnees.files || []).map(async function (f) {
        return { estFile: f instanceof File, nom: f.name, type: f.type, contenu: await f.text() };
      }));
      window.__appelsPartage.push({ cles: Object.keys(donnees), fichiers: fichiers });
      if (window.__resultatPartage === "annule") throw new DOMException("Share canceled", "AbortError");
      if (window.__resultatPartage === "erreur") throw new DOMException("Échec du partage", "NotAllowedError");
    },
  });
}

async function nouvellePage(navigateur, url, mode) {
  const ctx = await navigateur.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  await ctx.addInitScript(simulerPartage, mode);
  const page = await ctx.newPage();
  page.erreurs = [];
  page.on("pageerror", function (e) { page.erreurs.push(e.message); });
  await page.goto(url);
  await page.evaluate(function () { localStorage.clear(); });
  await page.reload();
  return { ctx: ctx, page: page };
}

async function scanner(page, code) {
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
}

// Crée un départ DPD avec un colis de vêtements puis un colis de pub, et ouvre la fenêtre d'export.
async function preparerExport(page) {
  await page.locator("#btn-nouveau").tap();
  await page.locator("#choix-transporteurs button", { hasText: "DPD" }).tap();
  await page.waitForTimeout(100);
  await scanner(page, COLIS);
  await scanner(page, PUB);
  await page.locator("#btn-export").tap();
  await page.waitForTimeout(100);
}

const etatDepart = (page) => page.evaluate(function () {
  const d = JSON.parse(localStorage.getItem("scan-departs-v2")).departs[0];
  return { exporte: d.export !== null, nom: d.export && d.export.nom, scans: d.scans.length };
});
const appels = (page) => page.evaluate(function () { return window.__appelsPartage; });
const dialogueExportOuvert = (page) => page.evaluate(function () { return document.getElementById("dlg-export").open; });
const ecran = (page) => page.evaluate(function () { return document.getElementById("ecran-scan").hidden ? "accueil" : "scan"; });

async function telechargement(page, locator) {
  const [dl] = await Promise.all([page.waitForEvent("download"), locator.tap()]);
  return { nom: dl.suggestedFilename(), contenu: fs.readFileSync(await dl.path(), "latin1") };
}

function verifierAppel(prefixe, appel, nom) {
  verifier(prefixe + " : l'objet partagé ne contient que files", appel && JSON.stringify(appel.cles) === '["files"]', appel && appel.cles);
  verifier(prefixe + " : un seul fichier, objet File", appel && appel.fichiers.length === 1 && appel.fichiers[0].estFile);
  const f = appel && appel.fichiers[0];
  verifier(prefixe + " : nom " + nom, f && f.nom === nom, f && f.nom);
  verifier(prefixe + " : type text/plain", f && f.type === "text/plain", f && f.type);
  verifier(prefixe + " : contenu trié, CRLF, CRLF final", f && f.contenu === CONTENU_ATTENDU, f && f.contenu);
}

async function main() {
  const serveur = http.createServer(function (req, res) {
    const entree = FICHIERS[req.url.split("?")[0]];
    if (!entree) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": entree[1] });
    res.end(fs.readFileSync(path.join(__dirname, entree[0])));
  });
  await new Promise(function (r) { serveur.listen(0, "127.0.0.1", r); });
  const url = "http://localhost:" + serveur.address().port + "/";
  const navigateur = await chromium.launch();
  const nom = nomAttendu("DPD", 1);
  const pages = [];

  try {
    console.log("Partage réussi");
    {
      const { ctx, page } = await nouvellePage(navigateur, url, "partage");
      pages.push(page);
      await preparerExport(page);
      verifier("« Envoyer au PC » affiché", await page.locator("#exp-envoyer").isVisible());
      await page.locator("#exp-envoyer").tap();
      await page.waitForTimeout(250);
      const a = await appels(page);
      verifier("navigator.share appelé une fois", a.length === 1, a.length);
      verifierAppel("Envoyer", a[0], nom);
      const e = await etatDepart(page);
      verifier("départ clôturé", e.exporte && e.nom === nom, e);
      verifier("fenêtre fermée, retour à l'accueil", !(await dialogueExportOuvert(page)) && (await ecran(page)) === "accueil");
      verifier("message « Envoyé : " + nom + " »", (await page.locator("#msg-accueil").innerText()).includes("Envoyé : " + nom));
      verifier("le départ est dans « Exportés aujourd'hui »", (await page.locator("#liste-exportes").innerText()).includes(nom));

      const dl = await telechargement(page, page.locator("#liste-exportes button.retelecharger").first());
      verifier("Retélécharger : même nom que le fichier envoyé", dl.nom === a[0].fichiers[0].nom, dl.nom);
      verifier("Retélécharger : mêmes octets que le fichier envoyé", dl.contenu === a[0].fichiers[0].contenu, dl.contenu);

      await page.locator("#liste-exportes button.renvoyer").first().tap();
      await page.waitForTimeout(250);
      const a2 = await appels(page);
      verifier("Renvoyer : navigator.share rappelé", a2.length === 2, a2.length);
      verifierAppel("Renvoyer", a2[1], nom);
      verifier("message « Renvoyé : " + nom + " »", (await page.locator("#msg-accueil").innerText()).includes("Renvoyé : " + nom));
      await ctx.close();
    }

    console.log("Partage annulé (menu fermé sans destination)");
    {
      const { ctx, page } = await nouvellePage(navigateur, url, "partage");
      pages.push(page);
      await preparerExport(page);
      await page.evaluate(function () { window.__resultatPartage = "annule"; });
      await page.locator("#exp-envoyer").tap();
      await page.waitForTimeout(250);
      verifier("navigator.share appelé", (await appels(page)).length === 1);
      verifier("la fenêtre d'export reste affichée", await dialogueExportOuvert(page));
      verifier("aucun message d'erreur", (await page.locator("#exp-erreur").innerText()) === "");
      verifier("le départ reste ouvert", !(await etatDepart(page)).exporte);
      verifier("« Envoyer au PC » de nouveau utilisable", await page.locator("#exp-envoyer").isEnabled());
      await page.locator("#dlg-export .annuler").tap();
      await page.waitForTimeout(150);
      await scanner(page, COLIS2);
      verifier("on peut encore scanner dans le départ", (await etatDepart(page)).scans === 3);
      await ctx.close();
    }

    console.log("Partage en erreur");
    {
      const { ctx, page } = await nouvellePage(navigateur, url, "partage");
      pages.push(page);
      await preparerExport(page);
      await page.evaluate(function () { window.__resultatPartage = "erreur"; });
      await page.locator("#exp-envoyer").tap();
      await page.waitForTimeout(250);
      verifier("message « Envoi impossible — utilisez Télécharger »",
        (await page.locator("#exp-erreur").innerText()) === "Envoi impossible — utilisez Télécharger",
        await page.locator("#exp-erreur").innerText());
      verifier("la fenêtre d'export reste affichée", await dialogueExportOuvert(page));
      verifier("le départ reste ouvert", !(await etatDepart(page)).exporte);
      const tentative = (await appels(page))[0];
      const dl = await telechargement(page, page.locator("#exp-telecharger"));
      await page.waitForTimeout(200);
      verifier("Télécharger fonctionne ensuite : " + nom, dl.nom === nom, dl.nom);
      verifier("Télécharger : mêmes octets que le fichier d'Envoyer", dl.contenu === tentative.fichiers[0].contenu, dl.contenu);
      verifier("départ clôturé après Télécharger", (await etatDepart(page)).exporte);
      await ctx.close();
    }

    for (const mode of ["absent", "refus"]) {
      console.log(mode === "absent" ? "navigator.share / canShare absents" : "canShare renvoie false");
      const { ctx, page } = await nouvellePage(navigateur, url, mode);
      pages.push(page);
      await preparerExport(page);
      verifier("« Envoyer au PC » masqué", !(await page.locator("#exp-envoyer").isVisible()));
      verifier("« Télécharger » visible et bouton principal",
        (await page.locator("#exp-telecharger").isVisible()) && (await page.getAttribute("#exp-telecharger", "class")) === "valider");
      const dl = await telechargement(page, page.locator("#exp-telecharger"));
      await page.waitForTimeout(200);
      verifier("Télécharger : nom et contenu", dl.nom === nom && dl.contenu === CONTENU_ATTENDU, dl);
      verifier("départ clôturé", (await etatDepart(page)).exporte);
      verifier("« Renvoyer » masqué dans les exportés", (await page.locator("button.renvoyer").count()) === 0);
      verifier("« Retélécharger » présent", (await page.locator("#liste-exportes button.retelecharger").count()) === 1);
      verifier("aucun appel à navigator.share", (await appels(page)).length === 0);
      await ctx.close();
    }

    const erreurs = pages.flatMap(function (p) { return p.erreurs; });
    verifier("aucune erreur JavaScript dans la page", erreurs.length === 0, erreurs);
  } finally {
    await navigateur.close();
    serveur.close();
  }

  console.log("\n" + (total - echecs) + "/" + total + " vérifications OK");
  process.exit(echecs === 0 ? 0 : 1);
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
