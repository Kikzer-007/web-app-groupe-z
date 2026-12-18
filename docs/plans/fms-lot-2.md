# FMS, lot 2 — Opérations et temps : tâches enrichies, processus, saisie du temps, exports — plan

Statut : **validé le 18.12.2026 ; réalisé et recetté le 18.12.2026** (`docs/recette/fms-lot-2.md`) ; L2-2, L2-3, L2-4 et L2-8 tranchées le 18.12.2026, autres questions ouvertes (§ 10). Conception d'ensemble : `evolutions/fms-conception.md` (lot 2 dans la partie E ; D7, D11, D14 encore ouvertes). Pistes de départ : `evolutions/gestion-taches-asana.md` (option D retenue le 09.12.2026 : la web-app remplace Asana).

## 1. Point de départ (18.12.2026)

- **Tâches** (phase 1, étape 6 ; rattachées au mandat au lot 1, étape 1.6) : titre, description, échéance, priorité, responsable, entité, client, mandat ; quatre statuts (`a_faire`, `en_cours`, `terminee`, `annulee`) ; liste « Mes tâches », onglet de la fiche client et de la fiche mandat ; tâches créées par les règles et par les relances d'échéances. Ni dépendance, ni commentaire, ni temps, ni vue tableau.
- **Collaborateurs** (lot 0) : fiche, équipe, absences (saisies dans la web-app, D12 de fait), coût horaire isolé (direction).
- **Mandats** (lot 1) : équipe avec rôles (responsable, gestionnaire, collaborateur, contrôleur), prestations réalisées par nous, par le client ou par un tiers.
- **Exports** : seulement le portefeuille des mandats (CSV), la revue des accès (CSV) et les déclenchements d'une règle (CSV). Aucun export Excel.

## 2. Objectif du lot

Remplacer Asana pour la fiduciaire (pilote) et **accumuler les heures** dont le lot 3 (rentabilité) aura besoin. Et, demande du 18.12.2026, **pouvoir exporter en CSV et en Excel** les listes où c'est utile, partout dans l'application.

## 3. Principes

1. **Socle commun au groupe** (D1) : tâches, processus et temps servent les trois entités ; seuls les modèles de processus par prestation sont d'abord fiduciaires.
2. **Codes fixes, libellés modifiables** (D14 recommandée) pour les nouveaux statuts.
3. **Le temps est une donnée sensible interne** : chacun voit le sien ; le responsable d'un mandat voit les heures de son mandat ; la direction voit tout. Le coût horaire reste invisible hors direction (lot 0) ; la valorisation en francs arrive au lot 3.
4. **Pas de notification par e-mail** dans ce lot (la boîte d'envoi, Q30 et D13, n'est pas choisie) : les tâches débloquées apparaissent dans _Mes tâches_ et sur l'accueil.
5. Comme aux lots 0 et 1 : RLS, triggers d'audit, tests d'intégration « refusé » pour chaque permission, export et effacement nLPD de toute donnée rattachée à un client, accessibilité vérifiée (axe), refonte UX direction A sur chaque nouvel écran.

## 4. Droits

Nouveau module **`temps`** (« Temps »). Les tâches et processus restent dans le module **`historique_taches`**.

| Permission          | Action      | Rôles de départ proposés                              |
| ------------------- | ----------- | ----------------------------------------------------- |
| `tache.gerer`       | modifier    | inchangé                                              |
| `tache.exporter`    | exporter    | tous les rôles métier, direction                      |
| `processus.gerer`   | administrer | direction (modèles de processus)                      |
| `processus.lancer`  | créer       | fiduciaire, direction ; membres du mandat             |
| `temps.saisir`      | créer       | tous les rôles métier, back-office, direction         |
| `temps.valider`     | valider     | direction ; responsable du mandat pour son mandat     |
| `temps.consulter`   | consulter   | direction (tout) ; responsable du mandat (son mandat) |
| `temps.exporter`    | exporter    | direction                                             |
| `temps.verrouiller` | administrer | direction                                             |

Et, pour les exports des listes existantes (§ 7) : `client.exporter`, `echeance.exporter`, `opportunite.exporter`, `collaborateur.exporter`, `audit.exporter`. Chaque export est journalisé ; le test de non-régression des droits reçoit une nouvelle référence datée.

## 5. Schéma de données

### 5.1 Tâches enrichies

- `tache` gagne :
  - deux statuts : **`en_attente`** (bloquée par d'autres tâches, hors de _Mes tâches_) et **`attente_client`** (le client doit fournir quelque chose ; compte les jours d'attente, ne compte pas dans le retard du collaborateur) ;
  - `duree_prevue_minutes` (temps prévu, multiple de 15) ;
  - `processus_id` et `etape_id` (tâche née d'un processus) ;
  - `debloquee_le`.
- **`tache_dependance`** (`tache_id`, `bloquee_par_id`) : plusieurs blocages par tâche. Les boucles sont refusées en base (trigger). Quand la dernière tâche bloquante se termine, la tâche passe `a_faire` et reçoit son échéance relative (par exemple 5 jours ouvrables).
- **`tache_commentaire`** (`tache_id`, auteur, texte, date) : visibles par ceux qui voient la tâche ; modifiables par leur auteur pendant 15 minutes ; effacés avec le client (nLPD).

### 5.2 Processus

- **`modele_processus`** (libellé, entité, prestation liée facultative, récurrence `aucune` / `mensuelle` / `trimestrielle` / `semestrielle` / `annuelle`, actif).
- **`modele_etape`** (modèle, ordre, titre, description, rôle d'équipe du mandat qui la fait, délai relatif en jours ouvrables, durée prévue, étapes dont elle dépend).
- **`processus`** (instance : modèle, mandat, période `2026-T4` ou `2026`, statut `en_cours` / `termine` / `annule`, lancé par, lancé le). Au plus un processus par modèle, mandat et période.
- Au lancement, une tâche par étape, avec ses dépendances et son responsable : le membre du mandat qui a le rôle de l'étape. Une étape dont la prestation n'est pas « réalisée par nous » n'est pas créée.
- **Récurrence** : le cron existant (`/api/cron`) crée le processus de la période suivante pour chaque mandat actif qui a la prestation liée ; il ne recrée jamais un processus existant.

### 5.3 Temps

- **`saisie_temps`** (collaborateur, date, minutes multiples de 15, client et mandat facultatifs, tâche facultative, prestation facultative, **activité interne** quand il n'y a pas de client : formation, administration, vacances exclues car ce sont des absences, facturable oui ou non, commentaire, statut `brouillon` / `soumis` / `valide` / `refuse`, motif du refus, validé par et le).
- **`activite_interne`** : référentiel (formation, administration interne, séance, développement commercial…), tenu dans Référentiels.
- **`periode_temps`** (mois, verrouillé le, par) : une fois le mois verrouillé, plus aucune saisie ni modification n'est possible dessus, en base.
- **Contrôles en base** : pas de saisie dans le futur au-delà de la semaine courante ; une saisie ne se modifie plus après validation ; total d'une journée de 24 h au plus.

## 6. Écrans

1. **Mes tâches**, quatre vues au choix, mémorisées :
   - liste (actuelle) ;
   - **tableau** (colonnes par statut, glisser-déposer et menu « Déplacer vers », comme le pipeline) ;
   - **par personne** (pour un responsable : charge de son équipe, tâches ouvertes et temps prévu par semaine) ;
   - **calendrier** (mois, comme les échéances).

   Filtres : entité, responsable, client, mandat, processus, statut, en retard.

2. **Fiche d'une tâche** (`/taches/[id]`) : détail, modification et réassignation, dépendances (« bloquée par », « débloque »), commentaires, temps saisi sur la tâche et bouton « Saisir du temps ».
3. **Modèles de processus** (Administration → Processus) : liste, éditeur d'étapes (ordre, rôle, délai, dépendances), aperçu du déroulé.
4. **Lancer un processus** depuis la fiche mandat (onglet « Tâches et échéances ») : choix du modèle et de la période, aperçu des tâches créées, confirmation dans une fenêtre guidée.
5. **Avancement d'un processus** (`/processus`) : une ligne par client, une colonne par étape, pastille par état (fait, en cours, en attente, en retard, chez le client). Filtres modèle, période, responsable. C'est la vue « qui en est où » qui manque dans Asana.
6. **Ma semaine** (`/temps`) : grille de la semaine (lignes = client, mandat ou activité ; colonnes = jours), saisie au quart d'heure, copie de la semaine précédente, total par jour et par semaine, bouton « Soumettre la semaine ». Saisie rapide aussi depuis une tâche.
7. **Validation des temps** (`/temps/validation`) : pour le responsable du mandat et la direction, les semaines soumises, à valider ou à refuser (avec motif), en lot.
8. **Verrouillage du mois** (direction) : contrôle des semaines non soumises, puis verrouillage.
9. Sur la **fiche mandat** : heures saisies par prestation et par personne (en heures, pas en francs), comparées au temps prévu des tâches.

## 7. Exports CSV et Excel (demande du 18.12.2026)

**Une brique commune** (`src/lib/export`) :

- une description de colonnes par liste (libellé, valeur, type texte / nombre / date / montant) ;
- deux formats : **CSV** (point-virgule, UTF-8 avec BOM, comme aujourd'hui) et **Excel `.xlsx`** (colonnes typées, dates et montants reconnus par Excel, première ligne figée, filtres activés) ;
- un composant **« Exporter »** (menu CSV ou Excel) qui reprend les filtres de l'écran ;
- chaque export vérifie sa permission, est **journalisé** (qui, quoi, combien de lignes, filtres) et plafonné à 5 000 lignes (dit dans le fichier et dans le journal) ;
- aucune donnée sensible (santé, salaire, fiscal, coût horaire) n'est exportée sans sa permission dédiée.

Bibliothèque Excel : choisie à l'étape 2.0, voir docs/decisions.md (18.12.2026).

**Listes exportables :**

| Liste                                        | Aujourd'hui | Après le lot 2 |
| -------------------------------------------- | ----------- | -------------- |
| Clients (liste filtrée)                      | —           | CSV, Excel     |
| Portefeuille des mandats                     | CSV         | CSV, Excel     |
| Mes tâches et tâches de l'équipe             | —           | CSV, Excel     |
| Avancement d'un processus                    | —           | CSV, Excel     |
| Échéances (liste)                            | —           | CSV, Excel     |
| Pipeline et opportunités perdues             | —           | CSV, Excel     |
| Annuaire des collaborateurs                  | —           | CSV, Excel     |
| Matrice des compétences                      | —           | CSV, Excel     |
| Temps saisis (par personne, mandat, période) | —           | CSV, Excel     |
| Revue des accès                              | CSV         | CSV, Excel     |
| Journal d'audit (filtré, direction)          | —           | CSV, Excel     |
| Déclenchements d'une règle                   | CSV         | CSV, Excel     |

Les lots 3 à 5 suivront la même règle : chaque nouvelle liste naît avec son export.

## 8. Étapes et branches

| Étape | Branche             | Contenu                                                                                                                   |
| ----- | ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 2.0   | `fms/l2-exports`    | Brique d'export CSV et Excel, composant « Exporter », permissions, exports des listes existantes (**fait le 18.12.2026**) |
| 2.1   | `fms/l2-taches`     | Nouveaux statuts, dépendances, déblocage, commentaires, fiche d'une tâche, réassignation (**fait le 18.12.2026**)         |
| 2.2   | `fms/l2-vues`       | Vues tableau, par personne et calendrier de _Mes tâches_ ; export des tâches (**fait le 18.12.2026**)                     |
| 2.3   | `fms/l2-processus`  | Modèles de processus, lancement depuis le mandat (**fait le 18.12.2026**)                                                 |
| 2.4   | `fms/l2-avancement` | Récurrence par le cron, vue d'avancement, export (**fait le 18.12.2026**)                                                 |
| 2.5   | `fms/l2-temps`      | Saisie du temps (semaine, depuis la tâche), activités internes (**fait le 18.12.2026**)                                   |
| 2.6   | `fms/l2-validation` | Validation, refus, verrouillage du mois, heures sur la fiche mandat, export des temps (**fait le 18.12.2026**)            |
| 2.7   | `fms/l2-recette`    | Recette du lot 2, et recette du lot 1 qui n'a pas encore été rédigée (**fait le 18.12.2026**)                             |

Chaque étape est fusionnée seule, avec ses tests (unitaires, intégration, bout en bout) et sa mise à jour de `docs/decisions.md`.

## 9. Hors lot (et où ça va)

- Notifications par e-mail des tâches débloquées : quand la boîte d'envoi sera choisie (Q30, D13).
- Déblocage automatique par les pièces reçues du client : avec l'espace client (3B) ou le module Pièces manquantes.
- Retard propagé jusqu'à la date finale, contrôle à quatre yeux : lot 5 (qualité).
- Valorisation des heures en francs, budgets, rentabilité : lot 3.
- Import de l'historique Asana : non (D7 recommandée), seulement la reprise des modèles de processus.

## 10. Questions ouvertes pour ce lot

- **L2-1** (D14) : les statuts de tâche proposés (à faire, en cours, en attente, en attente du client, terminée, annulée) conviennent-ils ?
- **L2-2** (D11) : saisie au quart d'heure, hebdomadaire, validation par le responsable du mandat, verrouillage mensuel par la direction : d'accord ? Saisie obligatoire pour tous, ou seulement pour la fiduciaire au début ? Réponse (18.12.2026) : d'accord, la fiduciaire d'abord.
- **L2-3** : jusqu'à quel jour du mois suivant peut-on encore saisir avant le verrouillage (proposition : le 5) ? Réponse (18.12.2026) : le 5.
- **L2-4** : liste des activités internes (sans client) à prévoir. Réponse (18.12.2026) : formation, administration interne, séances internes, développement commercial ; les vacances et la maladie restent des absences.
- **L2-5** (TA-7) : **deux ou trois processus réels** (par exemple bouclement annuel, TVA trimestrielle, salaires mensuels) avec leurs étapes, qui fait quoi et les délais, pour créer les premiers modèles. Un exemple Asana anonymisé suffit.
- **L2-6** (TA-8) : délais entre étapes fixes (N jours après l'étape précédente) ou calés sur une date finale (délai TVA, délai fiscal) ? Le plan propose « fixes » au lot 2, la date finale au lot 5.
- **L2-7** (D7) : pas d'import de l'historique Asana, d'accord ? Quelle équipe pilote ?
- **L2-8** : les collaborateurs voient-ils les heures saisies par leurs collègues sur un mandat dont ils sont membres, ou seulement le responsable ? Réponse (18.12.2026) : le responsable seul (et la direction) ; chacun voit les siennes.
- **L2-9** : exports Excel au format `.xlsx` (Excel 2007 et suivants) : suffisant ?
