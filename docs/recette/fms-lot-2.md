# Recette — FMS, lot 2 « Opérations et temps »

Le plan (`docs/plans/fms-lot-2.md`) n'a pas de liste de critères : les quatorze critères ci-dessous reprennent ses objectifs (§ 2), ses principes (§ 3), ses droits (§ 4), ses écrans (§ 6) et ses exports (§ 7), avec les réponses de la direction du 18.12.2026 (L2-2, L2-3, L2-4, L2-8). Chacun a sa preuve automatisée et la façon de le vérifier à la main. Comptes et données fictifs uniquement.

## Préparation

Comme pour le lot 1 (`docs/recette/fms-lot-1.md`). Le seed fournit trois modèles de processus d'exemple (bouclement « après la fin de la période », salaires « au début », TVA à la main) et les quatre activités internes.

| Compte                     | Rôle       | Sert à vérifier                                                 |
| -------------------------- | ---------- | --------------------------------------------------------------- |
| `fiduciaire@groupe-z.test` | fiduciaire | tâches, lancement d'un processus, Ma semaine                    |
| `courtier@groupe-z.test`   | courtier   | vues de tâches, exports permis et refusés, pas de temps         |
| `direction@groupe-z.test`  | direction  | modèles, avancement, validation, verrouillage, export des temps |

Le cron des processus (`/api/cron/processus`) ne répond qu'avec `CRON_SECRET` ; en développement, il est désactivé (variable absente).

## Critères

### 1. Statuts « en attente » et « en attente du client », dépendances et déblocage

- **Automatique** : `tests/integration/taches-enrichies.test.ts` : « une tâche bloquée passe en attente, sort de « Mes tâches » et se débloque à la fin de l'autre », « attend toutes les tâches bloquantes ; une annulation débloque aussi », « refuse les boucles, l'auto-blocage, les doublons et une tâche close », « débloque la tâche d'un collègue, même invisible pour celui qui termine », « horodate l'attente du client et l'efface à la reprise » ; écran : `tests/e2e/taches-fiche.spec.ts`.
- **À la main** : sur la fiche d'une tâche, « Ajouter une tâche bloquante » ; elle passe « En attente » et quitte Mes tâches ; terminer la tâche bloquante la remet « À faire ».

### 2. Fiche d'une tâche : commentaires, réassignation

- **Automatique** : « réassigne une tâche à un collègue visible, pas à un collaborateur hors de portée », « commentaires : visibles avec la tâche, modifiables par l'auteur 15 minutes, texte hors du journal » (`taches-enrichies.test.ts`) ; `taches-fiche.spec.ts` (avec axe).
- **À la main** : commenter une tâche, modifier le commentaire, réassigner la tâche à un collègue de l'entité.

### 3. Mes tâches : quatre vues mémorisées, filtres, export

- **Automatique** : `tests/integration/taches-vues.test.ts` (« portées : les miennes, confiées, mon équipe, toutes celles que je vois », « filtres : responsable, retard, statut, client, mandat inconnu », « le tableau ajoute les terminées récentes, le calendrier se borne au mois ») ; écran : « un courtier passe d'une vue à l'autre ; la vue est mémorisée et l'export la suit » (`tests/e2e/taches-vues.spec.ts`, avec axe).
- **À la main** : passer de la liste au tableau, à la vue par personne et au calendrier ; revenir sur Mes tâches : la dernière vue est gardée ; « Exporter » reprend les filtres.

### 4. Modèles de processus et lancement depuis le mandat

- **Automatique** : `tests/integration/processus.test.ts` : « seule la direction tient les modèles ; la base refuse une boucle entre étapes », « un membre lance le processus : tâches confiées par rôle, enchaînées, l'étape non réalisée sautée », « hors de l'équipe du mandat, on ne lance pas ; l'annulation clôt les tâches ouvertes » ; écran : « la direction complète un modèle fictif puis le lance sur un mandat » (`tests/e2e/processus.spec.ts`, avec axe).
- **À la main** : en `direction`, Gestion → Modèles de processus, ajouter une étape ; fiche d'un mandat → « Tâches et échéances » → Processus : choisir le modèle et la période, relire l'aperçu, lancer ; les tâches apparaissent chez les membres selon leur rôle.

### 5. Lancement automatique par le cron

- **Automatique** : « le cron lance la période écoulée une seule fois, sur les mandats qui ont la prestation » (`processus.test.ts`) ; fenêtre de 31 jours et calcul des périodes : `tests/unit/processus-avancement.test.ts`.
- **À la main** : non vérifiable en développement sans `CRON_SECRET` ; à contrôler sur le serveur du pilote (journal du cron, bilan lancés, ignorés, erreurs).

### 6. Avancement des processus et son export

- **Automatique** : `tests/unit/processus-avancement.test.ts` (états des étapes, filtres) ; `processus.spec.ts` (grille, pastilles, export CSV).
- **À la main** : menu Avancement : une ligne par mandat et période, une pastille par étape ; filtrer « en retard seulement » ; une pastille ouvre la tâche ; Exporter.

### 7. Ma semaine : saisie au quart d'heure, fenêtre ouverte, 24 heures

- **Automatique** : `tests/integration/temps.test.ts` : « enregistre la grille, refuse plus de 24 heures par jour », « refuse un jour hors de la fenêtre et un mois fermé », « soumet la semaine ; une saisie soumise ne se modifie plus, sauf retrait », « saisit depuis une tâche, en cumulant la journée » ; règles : `tests/unit/temps.test.ts` ; écran : « un fiduciaire saisit sa semaine puis la soumet » (`tests/e2e/temps.spec.ts`, avec axe).
- **À la main** : en `fiduciaire`, Ma semaine : ajouter une activité et un client, saisir « 1,5 » et « 1:30 », enregistrer, soumettre ; « 1,1 » est refusé avec un message ; une cellule de la semaine prochaine n'est pas modifiable. Depuis une tâche : « Saisir du temps ».

### 8. Visibilité des heures (L2-8) et droit de saisir (L2-2)

- **Automatique** : « chacun ses heures ; le responsable du mandat et la direction voient l'équipe (L2-8) », « refuse la saisie sans la permission et pour quelqu'un d'autre » (`temps.test.ts`) ; menus : `navigation.test.ts`, `menus.spec.ts` (« Ma semaine » pour la fiduciaire et la direction seulement).
- **À la main** : en `courtier`, pas de « Ma semaine » et `/temps` est refusé ; sur la fiche mandat, un membre voit « Vos heures », le responsable et la direction « Toutes les heures ».

### 9. Validation, refus et verrouillage du mois (L2-2, L2-3)

- **Automatique** : « le responsable valide les heures de son mandat, pas les activités ni les siennes », « verrouille un mois fermé, sans heure en attente ; plus rien n'y bouge » (`temps.test.ts`) ; écran : « la direction valide la semaine soumise d'un fiduciaire puis voit les mois » (`temps.spec.ts`, avec axe).
- **À la main** : en `fiduciaire`, soumettre une semaine ; en `direction`, Ma semaine → À valider : refuser sans motif (refusé), refuser avec motif ; le fiduciaire voit le motif dans Ma semaine, corrige et soumet à nouveau ; valider. Mois et export : le mois en cours affiche « Saisie encore ouverte » ; un mois passé se verrouille, puis se déverrouille.

### 10. Heures sur la fiche mandat

- **Automatique** : « les heures du mandat : l'équipe pour le responsable, les siennes pour un membre » (`temps.test.ts`).
- **À la main** : fiche d'un mandat → « Tâches et échéances » : carte Heures (saisies, validées, prévues, écart ; par prestation et par personne), en heures.

### 11. Exports CSV et Excel des douze listes

- **Automatique** : brique commune : `tests/unit/export.test.ts` (CSV au point-virgule avec BOM, formules neutralisées, classeur valide avec ligne figée et filtres, note d'export tronqué) ; écrans et journal : `tests/e2e/exports.spec.ts` ; **chaque route refuse un rôle sans sa permission**, en CSV et en Excel : « chaque export refuse un rôle sans la permission » (ajouté pour cette recette) ; temps : « l'export suit les filtres et la RLS » (`temps.test.ts`).
- **Couverture** : clients, portefeuille des mandats, tâches, avancement, échéances, pipeline, annuaire des collaborateurs, matrice des compétences, temps, revue des accès, journal d'audit, déclenchements d'une règle : les douze listes du § 7 ont leur export CSV et Excel, journalisé, plafonné à 5 000 lignes.
- **À la main** : en `direction`, ouvrir un export Excel dans Excel ou LibreOffice : dates et nombres reconnus, première ligne figée, filtres actifs ; le journal d'audit montre l'export (ressource, format, nombre de lignes, filtres).

### 12. nLPD : processus, heures

- **Automatique** : `tests/integration/nlpd.test.ts`, complété le 18.12.2026 pour cette recette : l'export contient les heures saisies sur le client (commentaire compris) ; l'effacement efface les processus du mandat et garde les heures du collaborateur sans client, mandat, prestation ni commentaire (`client_efface`) ; le rapport d'effacement compte chaque table.
- **À la main** : en `admin`, aperçu d'effacement d'un client fiduciaire : les lignes « Processus des mandats » et « Heures saisies (détachées du client, sans commentaire) » figurent avec leur nombre.

### 13. Accessibilité des nouveaux écrans

- **Automatique** : axe (WCAG 2.1 AA) sur la fiche d'une tâche, les quatre vues de Mes tâches, les modèles de processus, l'avancement, Ma semaine, À valider, Mois et export (`taches-fiche`, `taches-vues`, `processus`, `temps`), sans violation.
- **À la main** : Ma semaine au clavier seul : chaque cellule porte un nom (« Heures : client, jour ») ; les cellules soumises sont lues avec leur statut.

### 14. Droits et tests existants

- **Automatique** : `roles-en-base.test.ts` : la référence figée du 14.12.2026 est inchangée ; les permissions du lot 2 (`tache.exporter`, exports des listes, `processus.*`, `temps.*`) s'y ajoutent rôle par rôle ; « chaque table de module a sa politique de lecture liée au module » couvre `saisie_temps` (module Temps) et les tables des processus (module Historique et tâches).
- **Constat** : toutes les suites passent. Attentes changées pendant le lot, là où le lot change le comportement : permissions par rôle, menus (« Avancement », « Ma semaine »), nombre de tables de module, nombre de tables de l'effacement nLPD, affectations dérivées d'un mandat dans les données nLPD.

## Résultats (18.12.2026)

| Suite                 | Résultat    |
| --------------------- | ----------- |
| `npm run check`       | sans erreur |
| Tests unitaires       | 448 réussis |
| Tests d'intégration   | 267 réussis |
| Build (`.env.test`)   | réussi      |
| Tests de bout en bout | 82 réussis  |

Critères 1 à 4 et 6 à 14 : remplis. Critère 5 : rempli par les tests ; la vérification à la main attend le serveur du pilote (cron).

## Points ouverts

- **L2-1** : statuts de tâche à confirmer par les utilisateurs du pilote.
- **L2-5** : deux ou trois processus réels (bouclement, TVA, salaires) pour remplacer les modèles d'exemple.
- **L2-6** : délais fixes entre étapes au lot 2 ; calage sur une date finale au lot 5.
- **L2-7** : pas d'import de l'historique Asana ; équipe pilote à désigner.
- **L2-9** : `.xlsx` jugé suffisant, à confirmer.
- **Écran manquant** : annuler une validation (validé → soumis) est permis en base mais n'a pas encore de bouton.
- **Saisie obligatoire** pour les autres entités (L2-2, « plus tard ») : donner `temps.saisir` aux rôles concernés depuis l'écran des rôles.
