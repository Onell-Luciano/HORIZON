# HORIZON

Trois étoiles se sont éteintes autour d'un trou noir. Pour les rallumer, il faut trois gardiens, et tu es seul : coopère avec tes propres échos.

Jeu 3D dans le navigateur, fait avec [Three.js](https://threejs.org). Aucun modèle, image ou fichier audio : tout est généré par le code.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
npm install
npm run dev
```

Autres commandes : `npm test` (tests de la logique), `npm run build` (version à publier, dans `dist/`).

## Règles

- **Échos** : `R` enregistre tes gestes (20 s locales au maximum), puis un clone les rejoue en boucle. Un seul écho par planète.
- **Temps local** : plus une planète est proche du trou noir, plus son temps est lent. Changer son orbite change la vitesse de son écho.
- **Accord** : les cristaux demandés doivent sonner à moins de 0,9 s d'intervalle. La frise en bas de l'écran montre les frappes à venir.
- **Paradoxe** : si tu frappes un cristal juste avant ton écho, il se brise et une ombre te poursuit.
- **Horizon** : le trou noir grandit. Éloigne les planètes menacées. Chaque étoile rallumée le fait reculer.

## Guide intégré

Un encart montre à tout moment la prochaine touche à presser, et une flèche dorée indique où aller. Il s'adapte à ta partie, même après une erreur.

## Commandes

| Touche | Action |
|---|---|
| Z Q S D (ou W A S D), Maj, Espace | marcher, courir, sauter |
| Souris | regarder |
| E ou clic | frapper le cristal |
| R | démarrer ou finir un écho |
| 1 2 3, puis F | choisir une planète, puis s'y catapulter |
| Molette ou ↑ ↓ | changer l'orbite de la planète choisie |
| T | relancer tous les échos ensemble |
| X | dissoudre l'écho de la planète choisie |
| G | montrer ou cacher le guide |
| H ou Échap, M | aide et pause, son |

## Organisation du code

| Dossier | Contenu |
|---|---|
| `src/core/` | règles pures, sans 3D : temps, échos, résonance, étoiles, guide |
| `src/world/` | trou noir (shader), planètes, personnages, effets |
| `src/game.js` | déroulement de la partie, mouvements, caméra |
| `src/main.js` | rendu, post-traitement, qualité, menus |

Pour équilibrer ou ajouter une étoile, commence par `src/core/stages.js`.
