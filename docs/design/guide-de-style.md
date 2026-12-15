# Guide de style · direction A « Épurée »

Référence de la refonte UX (décision du 15.12.2026). La maquette cliquable est
`docs/maquettes/refonte-ux.html`. La charte du groupe (V1, 03.2026) prime sur ce guide.

## Principes

1. **Une action principale par écran**, en anthracite. Les autres actions sont secondaires (contour).
2. **Une couleur par module**, toujours la même, pour savoir où l'on est.
3. **Guider** : un bandeau « Prochaine étape » en haut des fiches, des fenêtres guidées
   (une question à la fois) pour les créations, des bulles « ? » sur les termes métier.
4. **Moins d'informations à la fois** : 5 onglets au plus, 5 filtres rapides, le reste dans
   « Plus de filtres ».
5. **Confirmer chaque action** par un message clair (« Contact ajouté »).

## Charte

| Élément                                      | Valeur                                               |
| -------------------------------------------- | ---------------------------------------------------- |
| Anthracite (texte, actions principales)      | `#393939`                                            |
| Rouge (marque, alertes et retards seulement) | `#D10F34`                                            |
| Gris                                         | `#EFEFEF`                                            |
| Fond des pages                               | `#F5F5F7`                                            |
| Titres                                       | Montserrat semi-bold (`font-heading`)                |
| Texte                                        | Fira Sans regular / medium (`font-sans`)             |
| Logo                                         | `public/logo-groupe-z.svg`, officiel, jamais modifié |

## Couleurs des modules

Jetons `--module-<nom>` (pleine) et `--module-<nom>-teinte` (fond d'icône) dans
`src/app/globals.css`. Contraste texte blanc sur la couleur pleine ≥ 4.5:1.

| Module                  | Couleur             |
| ----------------------- | ------------------- |
| Clients                 | bleu `#2563EB`      |
| Mandats (et validation) | violet `#7C3AED`    |
| Tâches                  | orange `#B45309`    |
| Échéances               | vert-bleu `#0F766E` |
| Pipeline                | vert `#15803D`      |
| Collaborateurs          | rose `#BE185D`      |
| Entités, gestion        | neutre              |

Les entités (courtage, fiduciaire, informatique) n'ont plus de couleur propre : leur
libellé suffit, sur une pastille neutre. Cela évite la confusion avec les modules.

## Composants

- **Boutons** : arrondis complets (`rounded-full`), hauteur 36 px (40 px pour `lg`).
- **Cartes** : blanches, coins de 16 px, ombre très légère, marge intérieure de 20 px.
- **Menu** : sections « Mon travail », « Le groupe », « Entités », « Gestion » ; chaque
  entrée a une pastille de la couleur du module.
- **Focus clavier** : contour bleu de 3 px, partout.
