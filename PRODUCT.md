# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Collaborateurs internes du groupe Z, sur ordinateur, avec une aisance numérique très variable : certains sont très à l'aise, d'autres beaucoup moins. L'application doit convenir aux deux sans ralentir les premiers ni perdre les seconds.

- **Collaborateurs métier** (courtage en assurances, fiduciaire, Netzys informatique) : gestionnaires et conseillers qui traitent toute la journée clients, tâches, échéances, mandats, offres, pièces et temps.
- **Direction** : pilotage (cockpit, finances, budgets, honoraires, rentabilité, capacité, qualité).
- **Back-office et administration** : validation des éléments et ordres externes, rôles et accès, utilisateurs, référentiels, règles d'automatisation, nLPD.

L'espace client (dépôt de pièces par le client final, lot 3B) est prévu mais n'est pas un public actuel.

## Product Purpose

Application interne du groupe Z : une fiche client unique pour tout le groupe, des automatisations entre entités (un événement dans une entité fait travailler une autre entité) et, à terme, un espace client. Elle ne remplace ni Brokinsoft, ni Abacus, ni Odoo, ni Zammad : chaque donnée a un seul logiciel maître, la web-app n'en reçoit que des copies en lecture seule via Windmill et renvoie ses ordres validés aux systèmes maîtres.

Réussite : un collaborateur sait toujours où il est, ce qu'il doit faire ensuite et comment le faire, sans se perdre dans les menus ni dans la quantité d'informations.

## Positioning

La seule vue transversale du client à l'échelle du groupe, qui relie courtage, fiduciaire et informatique tout en respectant le cloisonnement des données de chaque entité.

## Operating Context

- Travail de bureau sur ordinateur, en parallèle des logiciels maîtres (Brokinsoft, Abacus, Odoo, Zammad).
- Le cloisonnement par entité et par rôle détermine ce que chacun voit ; les documents sensibles (santé, salaire, fiscal) demandent une permission dédiée.
- Chaque lecture de fiche et chaque modification est journalisée (audit, nLPD).

## Capabilities and Constraints

- Modules : cockpit, clients et prospects, mandats et prestations, offres, pipeline, tâches, échéances et relances, demandes et pièces, validation et ordres, temps, collaborateurs (capacité, compétences), finances, qualité, processus, journal, administration.
- Stack existant : Next.js 16, shadcn/ui (Radix), Tailwind, icônes lucide, Prisma et PostgreSQL avec RLS.
- Interface en français.
- Douleurs prioritaires signalées par l'équipe (12.2026) :
  - l'application paraît trop complexe : trop d'écrans, de menus et d'informations à la fois ;
  - on se perd : on ne sait pas où l'on est ni où trouver une fonction ;
  - les nombreux blocs d'ajout affichés en ligne dans les pages devraient passer en fenêtres (pop-up) ;
  - il manque des pictogrammes qui allégeraient les écrans.

## Brand Commitments

- Charte du groupe Z (V1, 03.2026), qui prime sur tout guide.
- Logo officiel `public/logo-groupe-z.svg`, jamais modifié.
- Refonte UX en cours, direction A « Épurée », décidée le 15.12.2026 : `docs/design/guide-de-style.md` et la maquette `docs/maquettes/refonte-ux.html`.

## Evidence on Hand

- Guide de style : `docs/design/guide-de-style.md`.
- Maquette cliquable de la refonte : `docs/maquettes/refonte-ux.html`.
- Écrans exportés : `~/Downloads/Groupe Z – Écrans de la web-app-png` (hors dépôt).
- Recettes par lot : `docs/recette/`.
- Évolutions prévues : `evolutions/`.
- Aucune donnée réelle en environnement de test ; ne pas inventer de chiffres ni de témoignages.

## Product Principles

1. Savoir où l'on est et quelle est la prochaine étape, sur chaque écran.
2. Montrer moins à la fois : l'essentiel d'abord, le détail à la demande.
3. Ajouter et créer dans une fenêtre dédiée, pas dans des blocs qui encombrent la page.
4. Servir autant le débutant que l'expert : guider sans freiner.
5. Respecter le cloisonnement : ne jamais laisser croire qu'une donnée est accessible quand elle ne l'est pas.

## Accessibility & Inclusion

Règles jsx-a11y en erreur dans ESLint et focus clavier visible partout (guide de style). Aucune norme formelle n'est encore exigée ; WCAG 2.2 AA sert de référence.
