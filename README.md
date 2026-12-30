# HORIZON

Trois étoiles se sont éteintes autour d'un trou noir. Pour les rallumer, il faut trois gardiens, et tu es seul : coopère avec tes propres échos.

Jeu 3D dans le navigateur, fait avec [Three.js](https://threejs.org). Aucun modèle, image ou fichier audio : tout est généré par le code.

## Lancer le jeu

Il faut [Node.js](https://nodejs.org) 22.12 ou plus récent.

```bash
npm install
npm run dev
```

Autres commandes : `npm test` (tests de la logique, avec un joueur simulé sur les 12 combinaisons), `npm run build` (version à publier, dans `dist/`).

## Choisir sa partie

Le menu propose de 2 à 5 planètes (Cendre, Sève, Spore, Givre, Soufre) et trois difficultés. Le meilleur temps de chaque combinaison est gardé dans le navigateur.

| | Facile | Moyen | Difficile |
|---|---|---|---|
| Tolérance d'un accord | 1,3 s | 0,9 s | 0,7 s |
| Croissance du trou noir | ×0,4 | ×1 | ×1,8 |
| Zones dorées | non | oui | oui |
| Accords de suite (dernière étoile) | 2 | 3 | 4 |
| Guide au départ | affiché | affiché | masqué |

Avec 2 planètes, la dernière étoile demande un accord de plus.

## Règles

- **Échos** : `R` enregistre tes gestes (20 s locales au maximum), puis un clone les rejoue en boucle. Un seul écho par planète.
- **Temps local** : plus une planète est proche du trou noir, plus son temps est lent. Changer son orbite change la vitesse de son écho.
- **Accord** : les cristaux demandés doivent sonner presque en même temps. La partition en bas de l'écran montre les frappes à venir ; un cercle se referme sur le cristal au bon moment.
- **Paradoxe** : si tu frappes un cristal juste avant ton écho, il se brise et une ombre te poursuit.
- **Horizon** : le trou noir grandit. Quand l'anneau du planétaire rougit, éloigne la planète menacée. Chaque étoile rallumée le fait reculer.

## Guide intégré

Un encart montre à tout moment la prochaine touche à presser, et une flèche dorée indique où aller. Il s'adapte à ta partie, même après une erreur.

## Commandes

| Touche | Action |
|---|---|
| Z Q S D (ou W A S D), Maj, Espace | marcher, courir, sauter |
| Souris | regarder |
| E ou clic | frapper le cristal |
| R | démarrer ou finir un écho |
| 1 à 5, puis F | choisir une planète, puis s'y catapulter |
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
