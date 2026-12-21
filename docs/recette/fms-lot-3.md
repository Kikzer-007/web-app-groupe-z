# Recette — FMS, lot 3 « Finances internes »

Les douze critères ci-dessous reprennent l'objectif (§ 2), les principes (§ 3), les droits (§ 4), les écrans (§ 6), les dépassements (§ 7), les exports (§ 8), la nLPD (§ 9) et les données fictives (§ 10) du plan `docs/plans/fms-lot-3.md`. Ils tiennent compte des réponses de la direction du 20.12.2026 (L3-1 à L3-7). Chaque critère a sa preuve automatisée et la façon de le vérifier à la main. Comptes et données fictifs uniquement.

L'étape 3.2 (import des honoraires depuis Odoo) est **reportée**, faute d'exemple d'export : elle n'est pas recettée ici. Les honoraires se saisissent à la main en attendant.

## Préparation

Comme pour les lots 1 et 2 (`docs/recette/fms-lot-1.md`). Le seed fournit :

- des budgets 2026 sur les mandats fiduciaires ;
- des honoraires ;
- des coûts horaires complets pour les membres des mandats, sauf un, pour montrer l'alerte « sans coût » ;
- des heures validées allant de 50 % à 120 % du budget, plus quelques heures soumises.

Les dépassements ne sont pas écrits par le seed : ils apparaissent au premier passage de la détection quotidienne.

| Compte                     | Rôle        | Sert à vérifier                                                              |
| -------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `direction@groupe-z.test`  | direction   | budgets, rentabilité avec coût et marge, seuils, exports, annulation         |
| `backoffice@groupe-z.test` | back-office | saisie des honoraires ; responsable de mandats en dépassement (carte, tâche) |
| `fiduciaire@groupe-z.test` | fiduciaire  | membre d'un mandat : ni budget en francs, ni honoraires                      |
| `courtier@groupe-z.test`   | courtier    | ni menu, ni liste, ni export                                                 |

Le cron des dépassements (`/api/cron/depassements`) ne répond qu'avec `CRON_SECRET` ; en développement, il est désactivé (variable absente).

## Critères

### 1. Budgets par mandat, année civile et prestation (L3-4)

- **Automatique** : `tests/integration/finances.test.ts` :
  - « le responsable tient le budget ; un membre ne le voit ni ne l'écrit » ;
  - « la direction lit et modifie tous les budgets ; la liste et le total suivent » ;
  - « refuse une prestation hors du mandat, un doublon et un montant illisible » ;
  - « reprend un budget d'une année sur l'autre, sans doublon » ;
  - « le journal garde qui a changé quelle ligne, sans le montant » ;
  - « un mandat terminé est figé ; un module fermé cache et refuse tout ».

  Règles : `tests/unit/finances.test.ts`. Écran : « la direction tient le budget d'un mandat et le retrouve dans la liste » (`tests/e2e/finances.spec.ts`, avec axe).

- **À la main** : en `direction`, ouvrir l'onglet Finances de la fiche d'un mandat.
  1. Ajouter une ligne : prestation, heures « 12,5 », honoraires prévus « 3'200 ».
  2. Modifier la ligne, puis la supprimer.
  3. Utiliser « Reprendre le budget » de l'année précédente.
  4. Vérifier que Finances internes → Budgets montre la ligne et le total.

### 2. Tarif horaire de vente de la prestation

- **Automatique** : `tests/integration/referentiels.test.ts` (tarif enregistré, refusé s'il est négatif ou si un courtier le modifie). Écran : `tests/e2e/prestations.spec.ts`.
- **À la main** : Mandats → Prestations : le tarif se lit dans le catalogue et se modifie dans le formulaire.

### 3. Honoraires : saisie, annulation, note de crédit (L3-2)

- **Automatique** : `tests/integration/honoraires.test.ts` :
  - « le back-office saisit par numéro de mandat ; la base pose l'entité et l'auteur » ;
  - « refuse une prestation hors du mandat, un numéro de facture en double, un montant nul » ;
  - « une facture annulée reste visible et sort du total ; le journal masque le montant ».

  Écran : « le back-office saisit un honoraire ; la direction l'annule et l'exporte » (`finances.spec.ts`, avec axe).

- **À la main** : en `backoffice`, Finances internes → Honoraires.
  1. Saisir une facture, puis une note de crédit en montant négatif.
  2. Saisir une deuxième fois le même numéro de facture : la saisie est refusée.
  3. En `direction`, annuler une facture : elle reste visible, barrée, et sort du total.

### 4. Qui voit quoi : coût interne et marge pour la direction seule (L3-3)

- **Automatique** :
  - `tests/integration/rentabilite.test.ts` : « la direction voit les heures validées valorisées, le coût, la marge et l'état du budget » ; « le responsable voit tout sauf le coût et la marge ; un membre ne voit rien » ;
  - `honoraires.test.ts` : « le responsable lit les honoraires de son mandat sans pouvoir en saisir ; un membre et un courtier ne voient rien » ;
  - `tests/integration/collaborateurs.test.ts` : « le coût horaire : direction seule, valeur masquée dans le journal » ;
  - écran : « le responsable voit ses mandats en dépassement et leur rentabilité, sans coût ni marge » (`finances.spec.ts`, ajouté pour cette recette).
- **À la main** :
  - en `backoffice`, sur un mandat dont il est responsable, la carte Rentabilité montre la valeur du temps, les honoraires et le taux de réalisation, sans coût interne ni marge ;
  - en `fiduciaire`, membre non responsable, l'onglet Finances n'apparaît pas ;
  - en `direction`, la même carte affiche aussi le coût interne et la marge.

### 5. Calcul de la rentabilité : heures validées seulement (L3-6), trois montants séparés

- **Automatique** : `rentabilite.test.ts` (premier test) :
  - les heures soumises sont comptées à part ; brouillons et heures refusées sont ignorés ;
  - le tarif de la ligne de budget prime, puis celui de la ligne « tout le mandat », puis celui de la prestation ;
  - le coût est celui du collaborateur à la date de la saisie ;
  - les heures sans tarif et les heures sans coût sont signalées.

  Indicateurs : `tests/unit/finances.test.ts` (« rentabilité : consommation, marge, réalisation et seuils de 80 % et 100 % »).

- **À la main** : en `direction`, sur la carte Rentabilité d'un mandat, vérifier :
  - l'alerte « heures en attente de validation » quand des heures sont soumises ;
  - l'alerte « sans coût » sur le mandat dont un membre n'a pas de coût horaire ;
  - les jauges en heures et en francs.

### 6. Liste Rentabilité et ses filtres

- **Automatique** : « la direction tient le budget d'un mandat et le retrouve dans la liste » (`finances.spec.ts`, page d'arrivée Rentabilité, avec axe) ; filtres : `tests/unit/finances.test.ts`.
- **À la main** : en `direction`, Finances internes → Rentabilité.
  1. Changer l'année et l'entité.
  2. Cocher « À 80 % du budget ou plus » ; les tuiles de total suivent.
  3. Vérifier qu'un mandat rentable, un mandat en avertissement et un mandat dépassé figurent dans la liste (§ 10).

### 7. Seuils administrables (L3-5)

- **Automatique** :
  - `tests/integration/depassements.test.ts` : « la direction règle les seuils ; la base refuse l'avertissement au-dessus du dépassement » ; un autre rôle est refusé et chaque réglage est journalisé ;
  - règles : « dépassements : seuils franchis, libellés et réglage » (`tests/unit/finances.test.ts`) ;
  - écran : « le cron note les dépassements ; la direction règle les seuils » (`finances.spec.ts`, avec axe).
- **À la main** : en `direction`, aller à Rentabilité → Seuils de dépassement.
  1. Saisir 100 / 100 : l'enregistrement est refusé avec un message.
  2. Saisir 75 / 100 : le filtre devient « À 75 % du budget ou plus ».
  3. Remettre 80 / 100.

### 8. Détection quotidienne et tâche au responsable, une seule fois

- **Automatique** : `depassements.test.ts` :
  - « sous le seuil : rien ; à 80 % : une alerte et une tâche au responsable, une seule fois » ;
  - « au-delà de 100 % : la tâche du dépassement, prioritaire ; le responsable voit ses mandats, un membre non ».

  Écran : le cron refuse sans secret ; avec le secret, un second passage ne crée rien (`finances.spec.ts`).

- **À la main** : non vérifiable par le cron en développement sans `CRON_SECRET`. Lancée par script sur la base de développement le 21.12.2026 : 29 alertes et 29 tâches au premier passage, rien au second. Sur le serveur du pilote, contrôler le journal du cron, qui donne le bilan des mandats, alertes, tâches et erreurs.

### 9. Pastilles et carte d'accueil

- **Automatique** :
  - pastilles dans le portefeuille des mandats : `finances.spec.ts` (cron) ;
  - carte « Mes mandats en dépassement » et pastille de la fiche : « le responsable voit ses mandats en dépassement et leur rentabilité, sans coût ni marge » (ajouté pour cette recette, avec axe).
- **À la main** :
  - en `direction`, Mandats → Tous les mandats : les pastilles « Budget à surveiller » et « Budget dépassé » s'affichent ;
  - en `backoffice`, l'accueil montre la carte, avec un lien vers l'onglet Finances du mandat ;
  - les tâches « Budget 2026 dépassé : mandat M-… » apparaissent en priorité haute dans Mes tâches.

### 10. Exports CSV et Excel

- **Automatique** :
  - budgets, honoraires et rentabilité passent par la brique commune et sont journalisés et plafonnés (`tests/unit/export.test.ts`) ;
  - « chaque export refuse un rôle sans la permission » couvre les trois routes des finances (`tests/e2e/exports.spec.ts`) ;
  - export des honoraires : `finances.spec.ts`.
- **À la main** : en `direction`, exporter la liste Rentabilité en Excel. La colonne « Budget » suit les seuils réglés. Les colonnes « Coût interne » et « Marge » sont vides sans `rentabilite.consulter` (la base les retient), et aucun coût individuel n'est exporté.

### 11. nLPD : budgets, honoraires détachés (L3-7), dépassements

- **Automatique** : `tests/integration/nlpd.test.ts`, complété le 21.12.2026 pour cette recette :
  - l'export contient les budgets, les honoraires et les **dépassements** du mandat ;
  - l'effacement retire budgets et dépassements ;
  - l'honoraire reste, détaché : sans mandat, numéro ni remarque, avec son montant ;
  - le rapport compte chaque table (`alerte_budget` compris).
- **À la main** : en `admin`, ouvrir l'aperçu d'effacement d'un client fiduciaire. Les lignes « Budgets des mandats », « Dépassements de budget » et « Honoraires facturés (détachés du client, sans numéro de facture) » figurent avec leur nombre.

### 12. Droits, module et tests existants

- **Automatique** :
  - `roles-en-base.test.ts` : la référence figée du 14.12.2026 est inchangée, et les permissions du lot 3 s'y ajoutent rôle par rôle (`budget.gerer`, `honoraire.saisir`, `rentabilite.consulter`, `finances.exporter`, `finances.parametrer`) ;
  - `administration-acces.test.ts` : « chaque table de module a sa politique de lecture liée au module » couvre `budget_mandat`, `honoraire` et `alerte_budget` ;
  - module Finances fermé : rien n'est lisible, rien ne s'écrit (`finances`, `honoraires`, `rentabilite`) ;
  - menus : « un courtier n'a ni le menu ni la liste des budgets » (`finances.spec.ts`).
- **Constat** : toutes les suites passent. Les attentes ont changé pendant le lot là où le lot change le comportement : permissions par rôle, nombre de tables de module, nombre de tables de l'effacement nLPD.

## Résultats (21.12.2026)

| Suite                 | Résultat    |
| --------------------- | ----------- |
| `npm run check`       | sans erreur |
| Tests unitaires       | 459 réussis |
| Tests d'intégration   | 284 réussis |
| Build (`.env.test`)   | réussi      |
| Tests de bout en bout | 87 réussis  |

Critères 1 à 7 et 9 à 12 : remplis. Critère 8 : rempli par les tests et par un passage sur la base de développement ; la vérification par le cron attend le serveur du pilote.

## Points ouverts

- **Étape 3.2** : import des honoraires depuis l'export Odoo, en attente d'un exemple d'export avec des valeurs inventées (L3-1).
- **Pas encore faits** (plan § 5.4, § 6 et § 8) :
  - période libre (année civile seule) ;
  - regroupements par prestation, responsable ou client ;
  - détail traçable des saisies valorisées, et son export.
- **Réserve du plan** : écrans et seuils à revoir avec les premiers chiffres réels du pilote.
- **Erreur journalisée hors lot 3** : au démarrage du serveur des tests de bout en bout, une écriture dans `journal_audit` est refusée par la RLS. Elle apparaissait déjà avant le lot et ne fait échouer aucun test ; elle reste à identifier.
