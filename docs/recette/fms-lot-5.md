# Recette — FMS, lot 5 « Qualité, demandes clients et CRM »

Les quinze critères ci-dessous reprennent le plan `docs/plans/fms-lot-5.md` : principes (§ 3), droits (§ 4), schéma (§ 5), écrans (§ 6), alertes (§ 7), exports (§ 8), nLPD (§ 9) et données fictives (§ 10). Ils tiennent compte des réponses de la direction du 22.12.2026 (L5-1 à L5-8). Chaque critère a sa preuve automatisée et la façon de le vérifier à la main. Comptes et données fictifs uniquement.

## Préparation

Comme pour les lots précédents (`docs/recette/fms-lot-1.md`). Le seed fournit :

- deux listes de contrôle, une tâche en attente de contrôle, une « à corriger » avec ses anomalies, deux tâches contrôlées et terminées ;
- sept demandes, de chaque catégorie et de chaque statut, dont deux en retard ;
- six prospects d'origines différentes, dont un converti et un en retard ;
- une offre par statut, dont une à relancer.

| Compte                        | Rôle           | Sert à vérifier                                                         |
| ----------------------------- | -------------- | ----------------------------------------------------------------------- |
| `direction@groupe-z.test`     | direction      | contrôles, page Qualité, référentiels, indicateurs commerciaux, Cockpit |
| `fiduciaire@groupe-z.test`    | fiduciaire     | auteur d'un travail contrôlé, demandes, offres, mandat préparé          |
| `courtier@groupe-z.test`      | courtier       | prospects, ouverture du client ; ni page Qualité, ni indicateurs        |
| `informaticien@groupe-z.test` | informaticien  | ne voit pas les opportunités des autres entités                         |
| `admin@groupe-z.test`         | administrateur | modules, nLPD ; ni demandes, ni prospects, ni offres                    |

## Critères

### 1. Modules et permissions (§ 4)

- **Automatique** :
  - permissions par rôle : `tests/integration/roles-en-base.test.ts` ; menus : `tests/unit/navigation.test.ts`, `tests/e2e/menus.spec.ts` ;
  - module fermé : « module Qualité fermé : contrôles illisibles, plus de blocage » (`qualite.test.ts`), « module fermé : plus rien de lisible » (`demandes.test.ts`), « module fermé : plus rien n'est visible » (`prospects.test.ts`), « module Prospects fermé : plus d'offre lisible, plus de nouvelle offre » (`offres.test.ts`, ajouté pour cette recette).
- **À la main** : en `admin`, Administration → Modules, fermer « Qualité ». En `direction`, le menu Qualité disparaît et une tâche « contrôle requis » peut être terminée. Rouvrir le module.

### 2. Contrôle requis et quatre yeux (§ 3.1, § 3.2, L5-1, L5-2)

- **Automatique** (`qualite.test.ts`) :
  - « qui contrôle : contrôleur, responsable du mandat, niveau « Peut contrôler », direction ; jamais l'auteur » ;
  - « ne se termine pas sans contrôle validé ; l'auteur ne se contrôle pas lui-même » ;
  - « « contrôle requis » : le responsable du mandat ou la direction le change, pas l'auteur » ;
  - « écriture directe refusée ; une étape transmet le contrôle à sa tâche » ;
  - écran : « contrôle à quatre yeux : l'auteur attend, la direction valide, l'auteur termine » (`qualite.spec.ts`, avec axe).
- **À la main** : en `fiduciaire`, ouvrir « Comptes annuels à établir (exemple) ». Le bandeau « Prochaine étape » remplace « Terminer », et la liste des tâches propose « Voir le contrôle ». En `direction`, répondre à chaque point puis « Valider ». En `fiduciaire`, terminer.

### 3. Un contrôle vaut pour le travail contrôlé (§ 5.1) — corrigé pendant la recette

- **Règle** : rouvrir la tâche, changer son responsable, son titre ou sa description périme les contrôles déjà faits. L'échéance et la priorité ne comptent pas.
- **Automatique** : « un contrôle validé clôt la demande ; le travail repris demande un nouveau contrôle » (`qualite.test.ts`) ; « état du contrôle… » (`tests/unit/qualite.test.ts`) ; écran : la fin de « contrôle à quatre yeux… » (`qualite.spec.ts`).
- **À la main** : rouvrir la tâche du critère 2. L'encart dit « Le travail a repris depuis le dernier contrôle validé », et « Terminer » a de nouveau disparu.

### 4. Contrôleurs possibles (§ 6) — ajouté pendant la recette

- **Automatique** : « contrôleurs possibles : ceux que la base laisse contrôler, jamais l'auteur » (`qualite.test.ts`).
- **À la main** : sur une tâche « contrôle requis » ouverte, l'encart Contrôle liste les contrôleurs et le responsable du mandat, puis les personnes au niveau « Peut contrôler », avec leurs heures libres. Rien n'est attribué.

### 5. À corriger, anomalies et causes (§ 3.3, § 5.1, L5-3)

- **Automatique** :
  - `qualite.test.ts` : « à corriger, puis validé : chaque point répondu, une cause par point non conforme, une tâche de correction » et « la tâche de correction terminée corrige ses anomalies ; le traitement à la main est réservé » ;
  - écran : « à corriger : la cause apparaît pour un point non conforme, la tâche de correction suit » (`qualite.spec.ts`, avec axe).
- **À la main** : en `direction`, contrôler « Décompte TVA à revoir (exemple) », un point non conforme avec sa cause, puis « À corriger ». La tâche de correction arrive chez le responsable.

### 6. Page Qualité (§ 6)

- **Automatique** : « page Qualité : en attente, anomalies par cause et par mois ; causes tenues par la direction » (`qualite.test.ts`) ; « page Qualité : attente, causes, anomalies ouvertes ; exports et causes pour la direction » et « un fiduciaire n'a ni la page Qualité ni ses exports » (`qualite.spec.ts`).
- **À la main** : en `direction`, Gestion → Qualité. Changer de période, filtrer par prestation et par contrôleur. Aucune statistique ne porte sur une personne.

### 7. Demandes clients (§ 3.4, § 5.2, L5-4)

- **Automatique** : `demandes.test.ts` (saisie en une ligne, échéance, refus, visibilité, date de réponse, tâche liée, catégories) ; écrans dans `demandes.spec.ts` (liste, onglet de la fiche client, catégories, avec axe).
- **À la main** : en `fiduciaire`, Demandes. Saisir une demande avec un numéro de client seul, l'ouvrir, « Créer la tâche », puis « répondue ». Les retards sont en tête, et sur l'accueil.

### 8. Prospects (§ 3.5, § 5.3)

- **Automatique** : `prospects.test.ts` (création, refus d'une autre entité, visibilité, sans suite et reprise) ; « le courtier saisit un prospect, lui ouvre une opportunité, puis ouvre le client » (`prospects.spec.ts`, avec axe).
- **À la main** : en `courtier`, Prospects. Le prospect en retard est en tête. Créer un prospect : aucun numéro de groupe ne lui est donné.

### 9. Conversion, numéro réservé, statut du client déduit (§ 5.3, L5-6)

- **Automatique** (`prospects.test.ts`) : « l'ouverture du client convertit le prospect et lui passe ses opportunités », « le statut du client se déduit de ses services », « reprend une fiche « prospect » vide : numéro réservé, réutilisé à l'ouverture ».
- **À la main** : en `courtier`, sur un prospect avec une opportunité, « Ouvrir le client ». Le formulaire est prérempli ; le prospect devient « converti ».

### 10. Offres (§ 3.6, § 5.4, L5-5)

- **Automatique** : `offres.test.ts` (numéro, total calculé, cycle de vie, visibilité, acceptation et mandat préparé avec son budget, refus, expiration) ; écrans dans `offres.spec.ts` (offre depuis un prospect, PDF, refus ; relances).
- **À la main** : en `fiduciaire`, ouvrir l'offre acceptée d'exemple, « Préparer le mandat ». Le mandat est en préparation, avec ses prestations et son budget ; rien n'est actif.

### 11. Pipeline : étapes, origines, motifs (§ 3.7, § 5.5)

- **Automatique** :
  - `tests/unit/crm.test.ts` ; « la direction règle les étapes et les motifs ; un collaborateur non » (`offres.test.ts`) ; `pipeline.spec.ts` ;
  - une perte avec le seul motif de la liste, sans précision : `opportunites.test.ts`, ajouté pour cette recette. La base la refusait avant la correction de l'étape 5.5, depuis le pipeline comme depuis une offre.
- **À la main** : en `direction`, Paramètres commerciaux : changer un libellé et une probabilité. Le pipeline et son montant pondéré suivent.

### 12. Indicateurs commerciaux (§ 6)

- **Automatique** : « indicateurs commerciaux : la direction les voit, un fiduciaire non » (`indicateurs-lot5.test.ts`) ; `tests/unit/indicateurs-commerciaux.test.ts` ; `indicateurs-commerciaux.spec.ts` (avec axe).
- **À la main** : en `direction`, Indicateurs commerciaux. Passer de mois à année, filtrer par entité, comparer avec les listes Prospects et Offres.

### 13. Cockpit, accueil et alertes (§ 6, § 7)

- **Automatique** (`indicateurs-lot5.test.ts`) : « direction : tuiles Qualité et Commercial, offres à relancer à décider », « responsable d'équipe : contrôles et demandes de son équipe, rien de commercial », « contrôles à faire : jamais son propre travail » ; accueil : `demandes.spec.ts`.
- **À la main** : en `direction`, Cockpit : « À décider » mène aux offres à relancer. Accueil : la carte « Contrôles à faire » n'apparaît que s'il y en a. Une tâche validée mais pas encore terminée n'y figure plus (corrigé pendant la recette).

### 14. Exports CSV et Excel (§ 8)

- **Automatique** : « chaque export refuse un rôle sans la permission » couvre maintenant prospects, offres et indicateurs ; « un administrateur n'exporte ni demandes, ni prospects, ni offres » (`exports.spec.ts`, ajoutés pour cette recette). Plafond et journal : `tests/unit/export.test.ts`.
- **À la main** : en `direction`, exporter les contrôles, les anomalies, les demandes, les prospects, les offres (par offre et par ligne) et les indicateurs en Excel. L'export des anomalies n'a aucune colonne de personne.

### 15. nLPD et conservation (§ 9, L5-7), temps de réponse

- **Automatique** :
  - client effacé : les demandes et les offres partent, le contrôle et ses anomalies restent sans tâche, commentaire ni description (`nlpd.test.ts` ; offres ajoutées pour cette recette) ;
  - « efface sur demande nLPD, contenu du journal compris ; refuse un converti » et « la tâche de conservation efface les prospects inactifs depuis 24 mois » (`prospects.test.ts`).
- **À la main** : en `admin`, Administration → nLPD, chercher un prospect par son nom, l'exporter avec un motif, puis l'effacer.
- **Temps de réponse**, mesurés le 22.12.2026 sur la base de développement. Volume ajouté dans une transaction annulée ensuite : 2 000 prospects, 4 000 opportunités, 4 000 offres et 8 000 tâches, dont 1 000 en attente de contrôle.

  | Calcul                                | Temps  |
  | ------------------------------------- | ------ |
  | Indicateurs commerciaux, une année    | 33 ms  |
  | Tuiles du lot 5 dans le Cockpit       | 28 ms  |
  | « Contrôles à faire » de la direction | 238 ms |

  Aucun index ajouté. À remesurer avec le volume du pilote.

## Résultats (22.12.2026)

| Suite                 | Résultat    |
| --------------------- | ----------- |
| `npm run check`       | sans erreur |
| Tests unitaires       | 515 réussis |
| Tests d'intégration   | 340 réussis |
| Build (`.env.test`)   | réussi      |
| Tests de bout en bout | 108 réussis |

Critères 1 à 15 : remplis par les tests, sauf le manque noté ci-dessous. Vérifié à l'écran sur la base de développement : les contrôleurs possibles (critère 4). Les autres vérifications à la main restent à faire par la direction.

## Points ouverts

- **Manque par rapport au plan (§ 6)** : le responsable de mandat n'a pas la page Qualité pour ses mandats. Il voit les contrôles sur les fiches des tâches, et ceux qu'il peut faire sur l'accueil. À décider par la direction.
- **Écarts au plan** :
  - page Qualité sans filtre par entité : la qualité est propre à la fiduciaire (D1) ;
  - taux de conversion par cohorte, pipeline pondéré sans comparaison avec l'année précédente (étape 5.5) ;
  - une offre acceptée s'efface avec le client (étape 5.4) ;
  - la reprise laisse en client une fiche qui a un identifiant externe (étape 5.3).
- **Contrôleurs possibles et droit de contrôler** : deux fonctions en base portent la même règle (`app_controleurs_possibles`, `app_peut_controler`). Toute modification se fait dans les deux ; un test vérifie que chaque personne proposée peut contrôler.
- **Réserve du plan** : listes de contrôle, causes, catégories, origines et motifs sont des exemples fictifs. La fiduciaire fournit les siens au pilote.
- **Erreur journalisée hors lot 5** (déjà notée aux lots 3 et 4) : pendant les tests de bout en bout, une écriture dans `journal_audit` est refusée par la RLS. Aucun test n'échoue.
