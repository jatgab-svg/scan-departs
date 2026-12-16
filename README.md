# scan-departs

Page web de scan des colis au départ, pour terminaux Zebra TC22 (Android 13, Chrome, DataWedge en sortie clavier + Entrée).
Elle produit le fichier texte intégré dans Cegid Orli (programme XC20B, provenance TEXTE, origine EXP).

Toute l'application tient dans `index.html` : pas de dépendance, pas d'appel réseau, pas de serveur. Les données restent sur le terminal (`localStorage`, clé `scan-departs-v1`).

`manifest.json`, `icon-192.png` et `icon-512.png` permettent d'installer la page comme une application (plein écran, portrait) : dans Chrome, menu ⋮ → *Ajouter à l'écran d'accueil* → *Installer*.

## Utilisation

- **Scanner** : chaque code est contrôlé à la volée.
  - EAN-13 valide, préfixe colis, nouveau → ajouté (flash vert).
  - Déjà dans la liste → « Déjà scanné » (flash orange, vibration courte).
  - Pas un EAN-13 valide → « Code non reconnu — étiquette transporteur ? » (flash rouge, vibration longue).
  - EAN-13 valide mais sans préfixe colis → « Étiquette article ou transporteur ? » (flash rouge, vibration longue).
- **✕** sur une ligne : supprime ce colis (après confirmation).
- **Exporter** : télécharge `JJMMAAAANN.txt` (ex. `1612202601.txt`) dans *Téléchargements*. Le numéro de départ peut être corrigé avant le téléchargement. La liste n'est pas vidée.
- **Nouvelle tournée** : vide la liste (après confirmation) ; le numéro suivant est attribué au premier scan.

### Numéro de départ

- Attribué au premier scan d'une tournée : 01, 02, 03… selon la date locale du terminal ; repart à 01 chaque jour.
- Une tournée qui passe minuit garde la date et le numéro de son premier scan.
- Un numéro corrigé à l'export devient le dernier numéro du jour : la tournée suivante prend le numéro d'après.
- Une tournée vidée sans avoir été exportée rend son numéro (pas de trou dans la numérotation).

### Format du fichier

ASCII, un code-barre par ligne, fin de ligne CRLF après chaque ligne (y compris la dernière), sans en-tête ni ligne vide, codes dans l'ordre de scan.

## Modifier les préfixes des colis

Les étiquettes colis commencent par `8400` (contrairement aux étiquettes articles). Si la numérotation change, ouvrir `index.html`, chercher cette ligne dans le bloc `LOGIQUE-DEBUT` :

```js
const PREFIXES_COLIS = ["8400"];
```

et la remplacer, par exemple :

- plusieurs préfixes : `const PREFIXES_COLIS = ["8400", "8401"];`
- plus de contrôle de préfixe (tout EAN-13 valide est accepté) : `const PREFIXES_COLIS = [];`

Mettre ensuite à jour le test `PREFIXES_COLIS vaut ["8400"]` dans `test.js`, lancer `node test.js`, puis committer sur `main` : GitHub Pages republie la page en une à deux minutes. Sur les terminaux, recharger la page (les scans en cours sont conservés).

## Tests

```bash
node test.js
```

Aucune dépendance (Node 16 ou plus). `test.js` extrait le bloc entre `/* LOGIQUE-DEBUT` et `/* LOGIQUE-FIN */` de `index.html` et le teste directement : validation EAN-13, préfixes, messages, nom de fichier, numérotation, contenu exact de l'export. Il contrôle aussi le manifeste et les dimensions des icônes.
