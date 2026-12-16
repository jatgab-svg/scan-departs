# scan-departs

Page web de scan des colis au départ, pour terminaux Zebra TC22 (Android 13, Chrome, DataWedge en sortie clavier + Entrée).
Elle produit les fichiers texte intégrés dans Cegid Orli (programme XC20B, provenance TEXTE, origine EXP), un fichier par départ et par transporteur.

Toute l'application tient dans `index.html` : pas de dépendance, pas d'appel réseau, pas de serveur. Les données restent sur le terminal (`localStorage`, clé `scan-departs-v2`).

`manifest.json`, `icon-192.png` et `icon-512.png` permettent d'installer la page comme une application (plein écran, portrait) : dans Chrome, menu ⋮ → *Ajouter à l'écran d'accueil* → *Installer*.

## Utilisation

### Accueil

- **Départs ouverts** : un départ par carte (transporteur, numéro, date, nombre de colis). Toucher une carte pour y scanner. **✕** supprime le départ (après confirmation). Un départ ouvert d'un jour précédent est signalé en rouge (« Départ du 15/12 non exporté »).
- **+ Nouveau départ** : choisir le transporteur (DPD, DSV, Dachser, La Poste, Eux-mêmes). Le départ reçoit le numéro suivant du jour pour ce transporteur (DPD 01, DPD 02, DSV 01…) ; la numérotation repart à 01 chaque jour.
- **Exportés aujourd'hui** et **Jours précédents (N)** : fichiers déjà exportés, avec **Renvoyer** (menu de partage) et **Retélécharger**, toujours avec le même nom et le même contenu.
- Un scan sur l'accueil est refusé : « Ouvrez un départ avant de scanner ».

### Écran de scan

- Bandeau aux couleurs du transporteur : « DPD », puis « Départ 01 — 16/12/2026 ».
- Chaque code est contrôlé à la volée :
  - EAN-13 valide, préfixe colis, nouveau → ajouté (flash vert) ;
  - déjà présent dans un départ conservé → « Déjà scanné — DPD 01 », ou « Déjà exporté le 15/12 — DPD 01 » si le départ n'est pas du jour (flash orange, vibration courte) ;
  - pas un EAN-13 valide → « Code non reconnu — étiquette transporteur ? » (flash rouge, vibration longue) ;
  - EAN-13 valide sans préfixe colis (articles 3858…, 89…) → « Étiquette article ou transporteur ? » (flash rouge, vibration longue).
- Chaque ligne affiche le code, le n° de BP (caractères 2 à 9 du code) et l'heure ; **✕** supprime la ligne (après confirmation).
- **◀ Départs** (ou la touche Retour) revient à l'accueil. On peut revenir dans un départ tant qu'il n'est pas exporté.
- **Exporter** ouvre la fenêtre d'export. Le numéro peut y être corrigé, s'il n'est pas déjà pris.
  - **Envoyer au PC** (bouton principal) ouvre le menu de partage Android avec le seul fichier (sans titre ni texte, sinon Quick Share peut envoyer le texte au lieu du fichier) ; choisir le PC du poste dans Quick Share. Le départ est clôturé dès qu'une destination est choisie. Si le menu est fermé sans choisir, rien ne change ; en cas d'erreur : « Envoi impossible — utilisez Télécharger ».
  - **Télécharger** (secours) enregistre le fichier dans *Téléchargements* et clôture le départ.
  - Un départ clôturé n'accepte plus aucun scan. Pour des colis oubliés, créer un nouveau départ.
  - Si le navigateur ne sait pas partager de fichier, « Envoyer au PC » et « Renvoyer » sont masqués : seul « Télécharger » reste.

### Fichier exporté

- Nom : `JJMMAA` + code transporteur + numéro sur 2 chiffres, avec la date de création du départ. Exemple : `161226DPD01.txt`. Codes transporteurs : DPD, DSV, DAC (Dachser), PTT (La Poste), EUX (Eux-mêmes).
- Contenu : ASCII, un code-barre par ligne, CRLF après chaque ligne (y compris la dernière), sans en-tête ni ligne vide, **codes triés par ordre croissant** : les colis de pub (81…) passent avant les colis de vêtements (84…), pour que le BP père soit traité en premier.

### Conservation

- Un départ ouvert est conservé tant qu'il n'est ni exporté ni supprimé, même d'un jour sur l'autre.
- Un départ exporté est conservé 7 jours (retéléchargement, contrôle des doublons), puis purgé automatiquement.
- À la première ouverture de la v2, une tournée v1 non exportée est reprise en départ DPD ouvert (même numéro, même date).

## Modifier les préfixes des colis

Le code-barre colis vaut « 8 » + n° de BP sur 8 chiffres + 3 chiffres + clé. Les BP de vêtements commencent par 4, ceux de pub par 1 : les colis commencent donc par `84` ou `81`. Si la numérotation change, ouvrir `index.html`, chercher cette ligne dans le bloc `LOGIQUE-DEBUT` :

```js
const PREFIXES_COLIS = ["81", "84"];
```

et la remplacer, par exemple :

- un préfixe de plus : `const PREFIXES_COLIS = ["81", "82", "84"];`
- plus de contrôle de préfixe (tout EAN-13 valide est accepté) : `const PREFIXES_COLIS = [];`

Mettre ensuite à jour le test `PREFIXES_COLIS vaut ["81","84"]` dans `test.js`, lancer `node test.js`, puis committer sur `main` : GitHub Pages republie la page en une à deux minutes. Sur les terminaux, recharger la page (les départs en cours sont conservés).

## Tests

```bash
node test.js
```

Tests navigateur de l'envoi au PC (partage simulé dans Chromium) — installer Playwright et Chromium, puis lancer :

```bash
npm install
```

```bash
npx playwright install chromium
```

```bash
npm run test:navigateur
```

`package.json`, `test.js` et `test-navigateur.js` ne servent qu'aux tests : `index.html` ne charge aucun de ces fichiers.

Aucune dépendance (Node 16 ou plus). `test.js` extrait le bloc entre `/* LOGIQUE-DEBUT` et `/* LOGIQUE-FIN */` de `index.html` et le teste directement : validation EAN-13, préfixes, n° de BP, nom de fichier, numérotation par transporteur, doublons, clôture, contenu trié de l'export, conservation, migration v1 → v2, fichier identique pour l'envoi et le téléchargement. Il contrôle aussi que `index.html` reste autonome, le manifeste et les dimensions des icônes.
