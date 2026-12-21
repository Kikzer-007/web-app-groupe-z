# Recette — FMS, lot 4 « Cockpit : indicateurs, capacité, aide à l'affectation »

Les quatorze critères ci-dessous reprennent l'objectif (§ 2), les principes (§ 3), les droits (§ 4), le schéma et les calculs (§ 5), les écrans (§ 6), les alertes (§ 7), les exports (§ 8), la nLPD (§ 9) et les données fictives (§ 10) du plan `docs/plans/fms-lot-4.md`. Ils tiennent compte des réponses de la direction du 21.12.2026 (L4-1 à L4-8). Chaque critère a sa preuve automatisée et la façon de le vérifier à la main. Comptes et données fictifs uniquement.

## Préparation

Comme pour les lots précédents (`docs/recette/fms-lot-1.md`). Le seed fournit :

- un contrat pour chaque collaborateur fictif, à 100 %, 80 % ou 60 % ;
- des vacances à venir ;
- un temps prévu sur une tâche ouverte sur deux, et une semaine chargée pour le back-office ;
- 8 semaines passées d'heures internes validées, à des taux différents, dont une personne sous-occupée ;
- les jours fériés publics vaudois et fédéraux de l'année en cours et de la suivante.

| Compte                     | Rôle           | Sert à vérifier                                                                  |
| -------------------------- | -------------- | -------------------------------------------------------------------------------- |
| `direction@groupe-z.test`  | direction      | Cockpit complet, grille, seuils, exports, jours fériés, aide à l'affectation     |
| `fiduciaire@groupe-z.test` | fiduciaire     | « Ma capacité » à l'accueil ; responsable d'équipe (Comptabilité PME, Fiscalité) |
| `backoffice@groupe-z.test` | back-office    | semaine chargée ; propositions de responsable sur une tâche                      |
| `courtier@groupe-z.test`   | courtier       | responsable de l'équipe Courtage particuliers ; ni Cockpit du groupe, ni export  |
| `admin@groupe-z.test`      | administrateur | jours fériés, sans le Cockpit                                                    |

## Critères

### 1. Module Cockpit et permissions (§ 4)

- **Automatique** :
  - `roles-en-base.test.ts` : la référence figée du 14.12.2026 est inchangée, et les permissions du lot 4 s'y ajoutent rôle par rôle (`cockpit.consulter`, `cockpit.parametrer`, `capacite.consulter`, `capacite.exporter` pour la direction ; `jour_ferie.gerer` pour la direction et l'administrateur) ;
  - module fermé : « module fermé : ni capacité ni carte, même pour la direction » (`capacite.test.ts`), « module fermé : aucun cockpit, même pour la direction » (`cockpit.test.ts`), « module fermé : le classement reste, sans disponibilité ; le calcul brut est fermé » (`affectation.test.ts`) ;
  - menus : `tests/unit/navigation.test.ts` et `tests/e2e/menus.spec.ts` (Cockpit, Capacité et Jours fériés pour la direction).
- **À la main** : en `admin`, Administration → Modules : fermer « Cockpit ». En `direction`, le menu Cockpit et Capacité disparaissent, et la carte « Ma capacité » aussi. Rouvrir le module.

### 2. Jours fériés (§ 5.1, L4-1)

- **Automatique** :
  - « jours fériés : la direction les tient, un fiduciaire non ; préremplir ne double rien » (`capacite.test.ts`) ;
  - « calcule Pâques et les jours fériés vaudois » (`tests/unit/capacite.test.ts`) ;
  - écran : « la direction tient les jours fériés » (`tests/e2e/cockpit.spec.ts`, avec axe et export).
- **À la main** : en `direction`, Gestion → Jours fériés.
  1. Passer à l'année suivante.
  2. Cliquer « Ajouter les jours fériés vaudois ». Le Lundi du Jeûne fédéral apparaît ; un deuxième clic n'ajoute rien.
  3. Ajouter un jour, le modifier, le supprimer.
  4. Exporter la liste en Excel.

### 3. Capacité calculée en base (§ 3.4, § 5.2)

- **Automatique** : « capacité : contrat, jours fériés du canton et absences ; heures et charge prévue » (`capacite.test.ts`). Un jour férié d'un autre canton ne compte pas ; une absence à 50 % retire une demi-journée.
- **À la main** : en `fiduciaire`, la carte « Ma capacité » de l'accueil montre la capacité de la semaine. Une semaine avec un jour férié a un jour de moins.

### 4. Deux taux, jamais confondus ; période close (§ 3.5, L4-2)

- **Automatique** :
  - « deux taux jamais confondus ; validées seules pour une période close » (`tests/unit/capacite.test.ts`) ;
  - « période close : heures validées seules ; ouverte : en attente comprises » (`tests/unit/cockpit.test.ts`).
- **À la main** : sur la carte « Ma capacité », le mois montre le taux d'occupation et le taux productif, avec la cible de 75 %. La carte dit que les heures en attente comptent pour le mois en cours.

### 5. Charge prévue, une estimation (§ 3.6, L4-4)

- **Automatique** : la charge prévue et les tâches sans temps prévu (`capacite.test.ts`, premier test) ; « semaine passée : occupation… ; à venir : charge » (`tests/unit/capacite.test.ts`).
- **À la main** : sur une tâche ouverte, saisir un temps prévu. La case de sa semaine d'échéance augmente dans la grille de capacité.

### 6. Seuils de charge et pastilles (§ 5.3, § 7, L4-5)

- **Automatique** :
  - « seuils de charge : la sous-occupation reste sous la surcharge ; la direction seule les règle » et « seuils : la direction les règle dans les deux sens ; un fiduciaire est refusé » (`capacite.test.ts`) ;
  - « surcharge au-delà de 110 % … ; sous-occupation sous 60 % » et « seuils saisis : entiers… » (`tests/unit/capacite.test.ts`).
- **À la main** : en `direction`, Capacité. Une case est en rouge (surcharge) et une personne porte « Sous-occupé en {mois} ». Baisser la surcharge à 90 % : d'autres cases passent en rouge. Remettre 110 %. Aucune tâche n'est créée.

### 7. Accueil « Mon cockpit » (§ 6, L4-8)

- **Automatique** : « ma capacité : la semaine, le mois, les prochains jours non travaillés » (`capacite.test.ts`) ; « un fiduciaire voit sa capacité à l'accueil ; un courtier non » (`cockpit.spec.ts`, avec axe).
- **À la main** : en `fiduciaire`, la carte est en tête de la colonne de droite, avec les prochaines absences et jours fériés et un lien vers Ma semaine. La direction arrive sur l'accueil, pas sur le Cockpit.

### 8. Grille de capacité et détail d'une case (§ 6)

- **Automatique** :
  - « grille : la direction voit tout le monde, le responsable son équipe, un collègue rien » (`capacite.test.ts`) ;
  - « par défaut : 4 semaines passées, 12 en tout ; filtres invalides ignorés » (`tests/unit/capacite.test.ts`) ;
  - écrans : « la direction lit la grille de capacité, ouvre une case, règle les seuils et exporte » et « un responsable d'équipe voit la capacité de son équipe, sans export ni seuils » (`cockpit.spec.ts`, avec axe).
- **À la main** : en `direction`, Le groupe → Capacité.
  1. Filtrer par entité, puis par équipe ; avancer de 4 semaines.
  2. Ouvrir une case : capacité, jours fériés et absences déduits, heures et tâches prévues. Le motif d'une absence n'apparaît pas.
  3. Une tâche sans client d'un autre collaborateur n'est pas listée ; sa charge figure sous « Charge d'autres tâches, non listées ».

### 9. Cockpit : tuiles, périodes, comparaison, liens (§ 6, L4-7, C.5)

- **Automatique** :
  - « direction : toutes ses entités, finances et portefeuille compris ; comparaison N-1 » (`cockpit.test.ts`) ;
  - `tests/unit/cockpit.test.ts` : périodes, année précédente, écarts, formats, « chaque chiffre lié ouvre une liste filtrée » ;
  - écran : « la direction ouvre le Cockpit : tuiles, année précédente, période, export » (`cockpit.spec.ts`, avec axe).
- **À la main** : en `direction`, Gestion → Cockpit.
  1. Passer de mois à trimestre puis à année ; reculer d'une période.
  2. Chaque indicateur de période montre l'écart avec l'année précédente.
  3. Cliquer « Tâches en retard », puis un chiffre de la tuile Finances : la liste ouverte est filtrée de la même façon.

### 10. Actions de la direction (§ 6, § 7)

- **Automatique** : les comptes des actions dans « direction : toutes ses entités… » (`cockpit.test.ts`), et leur absence pour le responsable d'équipe.
- **À la main** : sur le Cockpit, la liste « À décider » ne montre que les comptes non nuls, chacun avec son lien. Rien n'est envoyé.

### 11. Responsable d'équipe (L4-3)

- **Automatique** :
  - « responsable d'équipe : opérations et capacité de son équipe, ni finances ni portefeuille » et « refus : un collègue n'a pas de cockpit ; la base ne répond pas à un appel direct » (`cockpit.test.ts`) ;
  - « qui voit qui : soi-même, le responsable d'équipe, la direction ; pas un collègue » (`capacite.test.ts`) ;
  - écran : « un responsable d'équipe voit le cockpit de son équipe, sans finances ; les autres non » (`cockpit.spec.ts`).
- **À la main** : en `fiduciaire`, Collaborateurs.
  1. « Cockpit de l'équipe » : opérations et capacité, ni finances ni portefeuille. Choisir une des deux équipes.
  2. « Capacité » : seuls les membres de ses équipes, sans export ni seuils.

### 12. Aide à l'affectation (L4-6, principe 7)

- **Automatique** :
  - `affectation.test.ts` : « l'équipe d'abord, puis le niveau, puis les heures libres ; jamais « ne maîtrise pas » », « les choix possibles et les exclusions sont respectés », « même calcul que la capacité : heures libres = capacité − charge prévue » ;
  - `tests/unit/affectation.test.ts` : le classement et les libellés de disponibilité ;
  - écran : « l'aide à l'affectation propose sans décider : matrice, équipe d'un mandat, tâche » (`cockpit.spec.ts`, avec axe).
- **À la main** : en `direction`.
  1. Fiche du mandat Geisendorf et Funk SA, onglet Équipe : la liste « Propositions » est sous « Ajouter un membre ». « Proposer » présélectionne la personne ; rien n'est ajouté avant « Ajouter ».
  2. Fiche d'une tâche ouverte : « Propositions de responsable », sous la modification.
  3. Collaborateurs → Compétences : « Disponibles » sous une prestation ouvre « Qui est disponible pour … ? ». Choisir une équipe à mettre en tête.

### 13. Exports CSV et Excel (§ 8)

- **Automatique** :
  - capacité, cockpit (avec les actions) et jours fériés passent par la brique commune, journalisés et plafonnés (`tests/unit/export.test.ts`) ;
  - « chaque export refuse un rôle sans la permission » couvre les trois routes du lot 4, ajoutées pour cette recette (`tests/e2e/exports.spec.ts`) ;
  - exports de la direction : `cockpit.spec.ts` (capacité, cockpit, jours fériés).
- **À la main** : en `direction`, exporter la grille de capacité en Excel. Une ligne par personne et par semaine, en heures ; aucune colonne ne donne un motif d'absence ou un coût individuel.

### 14. nLPD (§ 9) et temps de réponse (§ 5.2)

- **nLPD** :
  - le lot n'ajoute aucune donnée de client ; `jour_ferie` et `seuil_charge` ne contiennent pas de données personnelles ;
  - **Automatique**, ajouté pour cette recette : aucune des fonctions `app_capacite`, `app_capacite_calcul`, `app_disponibilite` et `app_indicateurs_cockpit` n'a de colonne de type ou de motif, et le résultat ne contient pas le type de l'absence saisie (`capacite.test.ts`, premier test) ;
  - `app_capacite_calcul`, sans contrôle de visibilité, est fermée à l'application (`affectation.test.ts`).
- **Temps de réponse**, mesurés le 22.12.2026 sur la base de développement (20 collaborateurs). Une année d'heures a été ajoutée dans une transaction annulée ensuite, soit 5 362 saisies.

  | Calcul                                   | Temps  |
  | ---------------------------------------- | ------ |
  | Cockpit, une année                       | 226 ms |
  | Capacité, 12 semaines, tout le monde     | 76 ms  |
  | Disponibilité, 4 semaines, tout le monde | 62 ms  |

  Aucun index ajouté. À remesurer avec le volume du pilote (§ 12 du plan).

## Résultats (22.12.2026)

| Suite                 | Résultat    |
| --------------------- | ----------- |
| `npm run check`       | sans erreur |
| Tests unitaires       | 476 réussis |
| Tests d'intégration   | 300 réussis |
| Build (`.env.test`)   | réussi      |
| Tests de bout en bout | 94 réussis  |

Critères 1 à 14 : remplis par les tests. Vérifié en partie à la main sur la base de développement : l'export des jours fériés (critère 2), les pastilles de surcharge et de sous-occupation de la grille (critères 6 et 8), les propositions de l'onglet Équipe d'un mandat (critère 12). Les autres vérifications à la main restent à faire par la direction.

## Points ouverts

- **Écarts au plan, acceptés aux étapes** :
  - pas de permission d'export dédiée au Cockpit (étape 4.2) ;
  - tuile Finances masquée sans `rentabilite.consulter` (étape 4.2) ;
  - jours fériés : « Ajouter les jours fériés vaudois » de l'année remplace la copie d'une année sur l'autre (étape 4.0).
- **Deux copies du calcul de capacité** (`app_capacite`, `app_capacite_calcul`, étape 4.3) : toute modification du calcul se fait dans les deux ; un test vérifie qu'elles donnent les mêmes heures.
- **Réserve du plan** : cibles et seuils (75 %, 110 %, 60 %) à revoir avec les premiers chiffres réels du pilote.
- **Erreur journalisée hors lot 4** (déjà notée au lot 3) : au démarrage du serveur des tests de bout en bout, une écriture dans `journal_audit` est refusée par la RLS. Elle ne fait échouer aucun test ; elle reste à identifier.
