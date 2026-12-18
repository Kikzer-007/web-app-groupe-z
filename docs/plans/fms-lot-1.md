# FMS, lot 1 — Mandats : fiche mandat, prestations, équipe, portefeuille, contacts — plan

Statut : **réalisé le 15.12.2026, recetté le 18.12.2026** (`docs/recette/fms-lot-1.md`) ; L1-1, L1-2, L1-4 et L1-5 tranchées le 15.12.2026, autres questions ouvertes (§ 10). Conception d'ensemble : `evolutions/fms-conception.md` (D1 à D5, lot 1 en partie E). Reprend le volet « Mandat » et les contacts de `evolutions/fiche-mandat-et-polices.md` (FM-1 à FM-5). S'appuie sur le lot 0 (`docs/plans/fms-lot-0.md`) : modules, permissions, périmètres, référentiel des prestations, fiches collaborateurs.

Objectif : faire du **mandat** le pivot du travail fiduciaire. Chaque client suivi par la fiduciaire a un mandat qui dit **ce que nous faisons pour lui** (prestations, et qui fait quoi), **qui s'en occupe** (équipe) et **dans quel cadre** (exercice, TVA, logiciels, statut). Les tâches et les échéances s'y rattachent ; le portefeuille se filtre par responsable, prestation, statut. À la fin du lot, la fiduciaire peut tenir tous ses mandats dans l'application ; le temps (lot 2) et la rentabilité (lot 3) s'y brancheront sans changer le modèle.

Hors périmètre : temps, budgets et honoraires chiffrés (lots 2 et 3), processus récurrents et tâches enrichies (lot 2), types d'échéance configurables (lot 2), offres et CRM (lot 5), mandats du courtage et de Netzys (D1).

## 1. Point de départ (15.12.2026)

- **Pas d'objet « mandat ».** Le lien fiduciaire ↔ client est `client_entite` (statut souhaité, actif, terminé ; services en texte libre, `services String[]`) ; l'équipe est `affectation` (conseiller principal, conseiller, gestionnaire), commune aux trois entités.
- **`affectation` sert ailleurs** : périmètre `clients_attribues` (lot 0), filtre « conseiller » de la liste des clients, destinataire des relances et des tâches générées par les règles, potentiel groupe. On ne peut pas la supprimer sans casser ces usages.
- **Référentiels du lot 0** : `prestation` (par entité, tarif horaire de vente), `equipe`, `canton` (colonne `client.canton`), fiches `collaborateur`. Les prestations réelles restent à fournir (L0-3) ; le seed n'en contient que des fictives.
- **Tâches et échéances** : rattachées au client et à l'entité, sans mandat.
- **Dossier permanent** (fiduciaire) : numéros RC, REE, caisse AVS, pièces permanentes. Le numéro TVA est l'IDE de la fiche client.
- **Accès** : périmètre `mandats_attribues` déjà dans l'énumération `Perimetre`, refusé tant qu'aucun module ne l'applique ; un module désactivé ferme lecture et écriture en base (recette du lot 0).

## 2. Principes

1. **Un mandat global par client et par entité** (D3), prestations en lignes. Au plus un mandat **en cours** par couple client × entité (index unique partiel) ; les mandats terminés restent consultables.
2. **Le mandat est une donnée de l'entité** : RLS par entité comme les autres données fiduciaires, plus le périmètre du module Mandats (`entite`, `equipe`, `mandats_attribues`, `tout`). Le courtage ne voit pas les mandats fiduciaires ; la direction voit tout.
3. **L'équipe du mandat devient la source** pour la fiduciaire (D3) ; les affectations fiduciaires en sont **dérivées par trigger**, pour que tout ce qui lit `affectation` continue de fonctionner sans modification. Courtage et Netzys gardent leurs affectations saisies à la main.
4. **Pas de montant au lot 1.** Mode de facturation oui ; heures budgétées, honoraires prévus et réalisés arrivent avec le temps et les budgets (lots 2 et 3), dans des tables gardées par leurs propres permissions.
5. **Codes fixes, libellés modifiables** (D14 recommandée) pour les statuts : les calculs et les tests reposent sur les codes.
6. Comme au lot 0 : triggers d'audit, tests d'intégration « refusé » pour chaque permission, export et effacement nLPD de toute donnée rattachée à un client, accessibilité vérifiée (axe) sur chaque nouvel écran.

## 3. Droits

Nouveau module **`mandats`** (« Mandats », ordre 15). Les contacts sont une donnée du client : leur permission rejoint le module **`clients`** (§ 4.4).

| Permission         | Action    | Rôles de départ proposés                                    |
| ------------------ | --------- | ----------------------------------------------------------- |
| `mandat.consulter` | consulter | fiduciaire, back-office, direction                          |
| `mandat.creer`     | créer     | fiduciaire, direction                                       |
| `mandat.modifier`  | modifier  | fiduciaire (membres du mandat), direction                   |
| `mandat.attribuer` | attribuer | direction ; responsable du mandat                           |
| `mandat.cloturer`  | valider   | direction ; responsable du mandat                           |
| `contact.gerer`    | modifier  | courtier, fiduciaire, informaticien, back-office, direction |

- **Règle de modification (L1-4, 15.12.2026)** : un mandat se modifie par **son équipe** (membres, `mandat.modifier`) ou par la direction (`mandat.modifier` avec périmètre `tout`) ; l'équipe se change et le mandat se clôture par **son responsable** ou par la direction (`mandat.attribuer`, `mandat.cloturer`). Ces règles sont en base (politiques d'écriture), pas seulement à l'écran. Les autres collaborateurs de la fiduciaire consultent.
- Périmètres admis pour `mandats` : `tout`, `entite` (défaut), `equipe` (un membre du mandat est dans mon équipe), `mandats_attribues` (je suis membre du mandat). `app_dans_perimetre` gagne le cas `mandats_attribues`.
- Le **test de non-régression des droits** du lot 0 est mis à jour une fois, explicitement : les six rôles gardent leurs droits existants et reçoivent seulement les nouvelles permissions ci-dessus (nouvelle référence datée).
- L'administrateur ne lit pas les mandats (même règle que pour les données clients) ; la nLPD les exporte et les efface.

## 4. Schéma de données

Conventions : UUID v7, `created_at`, `updated_at`, `modifie_par_id`, trigger d'audit, RLS (lecture : entité + module ouvert + périmètre ; écriture : permission + entité + périmètre).

### 4.1 Mandat

| Table    | Champs                                                                                                                                                                                                                                                                                                                          | Remarques                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mandat` | `numero` (unique, séquence, L1-1), `client_id`, `entite_id`, `statut`, `debut`, `fin`, `motif_fin`, `mode_facturation` (forfait, temps passé, mixte), `exercice_mois_debut` (1–12, défaut 1), `frequence_comptable` (mensuelle, trimestrielle, semestrielle, annuelle), `remarques`                                             | Index unique partiel (`client_id`, `entite_id`) tant que le statut n'est pas `termine` ; `fin` obligatoire et ≥ `debut` quand le statut est `termine`     |
| (volet)  | **TVA** : `tva_assujetti`, `tva_methode` (effective, TDFN, taux forfaitaire), `tva_contre_prestations` (convenues, reçues), `tva_periodicite` (trimestrielle, semestrielle, annuelle) ; **Logiciels** : `logiciel_client`, `logiciel_tenue`, `logiciels_remarque` ; **Assurances** : `assurances` (chez nous, externe, inconnu) | Reprend le volet de `fiche-mandat-et-polices.md` § 1. « Externe » pourra nourrir le potentiel groupe et proposer une opportunité au courtage (hors lot 1) |

**Cycle de vie** (L1-2) : `en_preparation` → `actif` → `suspendu` ↔ `actif` → `en_resiliation` → `termine`. Chaque changement de statut est journalisé avec son motif ; `termine` exige `mandat.cloturer`. Le statut `actif` du mandat met `client_entite.statut` à `actif` ; `termine` le met à `termine` (trigger), pour que la liste des clients et le potentiel groupe restent justes.

### 4.2 Prestations du mandat

| Table               | Champs                                                                                                   | Remarques                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mandat_prestation` | `mandat_id`, `prestation_id`, `realise_par` (nous, client, tiers, non concerné), `frequence`, `remarque` | Unique (`mandat_id`, `prestation_id`). La prestation doit être de la même entité que le mandat (trigger). Répond à FM-1/FM-2 : « qui la fait » par prestation |

« Pour ce mandat, nous nous occupons de : … » se lit directement (prestations `realise_par = nous`). Les `services` texte de `client_entite` fiduciaire sont **remplacés** par ces lignes (L1-5, 15.12.2026) : la saisie des services fiduciaires disparaît de la fiche client au profit du mandat ; ils restent pour le courtage et Netzys.

### 4.3 Équipe du mandat

| Table           | Champs                                                                                                 | Remarques                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `mandat_membre` | `mandat_id`, `utilisateur_id`, `role` (responsable, gestionnaire, collaborateur, controleur), `depuis` | Unique (`mandat_id`, `utilisateur_id`) ; **exactement un responsable** par mandat non terminé (index unique partiel + contrôle à l'activation) |

Dérivation des affectations (trigger sur `mandat_membre`, mandats non terminés) : responsable → `conseiller_principal`, gestionnaire → `gestionnaire`, collaborateur et contrôleur → `conseiller` (L1-3). Les affectations fiduciaires ne se saisissent plus à la main : l'écran d'affectation renvoie vers l'équipe du mandat.

### 4.4 Contacts (toutes entités)

| Table            | Champs                                                                                                          | Remarques                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `contact`        | `nom`, `prenom`, `fonction`, `email`, `telephone`, `mobile`, `langue`, `remarque`                               | Personne qui n'est pas cliente (comptable du client, gérant, fiduciaire précédente…). Donnée du groupe   |
| `contact_client` | `contact_id`, `client_id`, `role` (principal, comptabilité, salaires, sinistres, direction, autre), `principal` | n‑n (un même contact pour plusieurs sociétés d'un groupe, L1-6) ; un seul contact `principal` par client |

Visibles par toutes les entités du client (comme la fiche) ; modifiables avec `contact.gerer`. nLPD : un contact suit l'export de chaque client auquel il est lié ; à l'effacement d'un client, ses liens sont supprimés et un contact qui n'est plus lié à personne est effacé. Les relances au client viseront le contact principal (RC-5), dans un lot ultérieur.

### 4.5 Rattachements

- `tache.mandat_id` et `echeance.mandat_id` (facultatifs) ; contrainte : même client et même entité que le mandat (trigger). À la création, rempli automatiquement quand le client a un seul mandat en cours dans l'entité.
- Reprise : les tâches et échéances fiduciaires existantes sont rattachées au mandat créé pour leur client (§ 7, étape 1.6).

## 5. Base de données

- Nouvelles politiques RLS de `mandat`, `mandat_prestation`, `mandat_membre` (entité, périmètre `mandats`, module ouvert) et de `contact`, `contact_client` (client visible).
- `app_dans_perimetre` : cas `mandats_attribues` (je suis membre d'un mandat du client, dans l'entité) et `equipe` pour le module Mandats.
- Triggers : cohérence entité prestation ↔ mandat, un responsable, synchronisation `affectation` et `client_entite.statut`, cohérence des rattachements tâche/échéance.
- `app_module_ouvert('mandats')` sur les trois tables du mandat (politiques restrictives, comme au lot 0).
- nLPD : `mandat*`, `contact_client` et les contacts orphelins dans l'export ZIP et l'effacement ; les durées de conservation actuelles portent sur les documents : celle des mandats terminés est à fixer (L1-10).

## 6. Écrans

1. **Portefeuille** (`/mandats`, nouveau menu « Mandats ») : liste compacte (numéro, client, statut, responsable, prestations en pictos, canton, début) ; filtres : responsable, membre, équipe, statut, prestation, réalisé par, canton, mode de facturation, exercice ; recherche par client ou numéro ; « mes mandats » par défaut ; export CSV (`mandat.consulter`).
2. **Fiche mandat** (`/mandats/[id]`) : en-tête (client, numéro, statut, responsable, actions de cycle de vie) ; onglets **Aperçu** (« nous nous occupons de… », volet TVA, logiciels, assurances, exercice), **Prestations** (lignes, qui la fait), **Équipe** (membres et rôles), **Tâches et échéances** (rattachées), **Historique** (journal du mandat).
3. **Créer un mandat** : depuis la fiche client (onglet Fiduciaire) ou le portefeuille ; client, prestations, responsable ; statut `en_preparation`.
4. **Onglet Fiduciaire de la fiche client** : résumé du mandat en cours (statut, responsable, « nous nous occupons de… ») et lien vers la fiche ; les affectations fiduciaires s'y affichent en lecture.
5. **Contacts** : bloc « Contacts » de la fiche client (toutes entités) : liste, ajout, lien d'un contact existant, contact principal.
6. **Accueil** : carte « Mes mandats » (mandats dont je suis responsable ou membre, statuts à surveiller : en préparation, en résiliation).

## 7. Étapes et branches

| Étape | Branche                | Contenu                                                                                                                                                           | Dépend de                                  |
| ----- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1.1   | `fms/l1-catalogue`     | Module `mandats`, permissions, périmètres admis, nouvelle référence des droits (**fait le 15.12.2026**)                                                           | —                                          |
| 1.2   | `fms/l1-mandats`       | Tables `mandat`, `mandat_prestation`, `mandat_membre`, RLS, triggers (responsable, entité, `client_entite`), audit, nLPD, seed fictif (**fait le 15.12.2026**)    | 1.1                                        |
| 1.3   | `fms/l1-fiche-mandat`  | Création, fiche mandat (Aperçu, Prestations, Équipe, Historique), cycle de vie, résumé dans l'onglet Fiduciaire (**fait le 15.12.2026**)                          | 1.2                                        |
| 1.4   | `fms/l1-equipe`        | Dérivation des affectations fiduciaires, périmètre `mandats_attribues`, écran d'affectation fiduciaire en lecture (**fait le 15.12.2026**)                        | 1.2                                        |
| 1.5   | `fms/l1-portefeuille`  | Portefeuille filtrable, export CSV, carte « Mes mandats » de l'accueil (**fait le 15.12.2026**)                                                                   | 1.3                                        |
| 1.6   | `fms/l1-rattachements` | `mandat_id` sur tâches et échéances, remplissage automatique, onglet « Tâches et échéances » ; **reprise** des clients fiduciaires (§ 8) (**fait le 15.12.2026**) | 1.3, 1.4                                   |
| 1.7   | `fms/l1-contacts`      | Tables `contact`, `contact_client`, bloc Contacts de la fiche client, nLPD (**fait le 15.12.2026**)                                                               | 1.1 (peut avancer en parallèle de 1.2–1.6) |

Chaque étape : migration (SQL manuel), seed, tests unitaires et d'intégration (refus compris), documentation, recette, fusion dans `main`.

## 8. Reprise des données existantes

Script de migration idempotent, exécuté avec le rôle de migration, rapport en sortie (nombre de mandats créés, cas à revoir) :

1. Pour chaque `client_entite` fiduciaire au statut `actif` : un mandat `actif`, début = `client_entite.depuis` (sinon date de reprise), prestations déduites des `services` par une **table de correspondance** service → prestation validée par la fiduciaire (L1-5) ; services sans correspondance listés dans le rapport, pas inventés.
2. Équipe = affectations fiduciaires du client (correspondance inverse de § 4.3) ; un client sans conseiller principal reçoit le responsable par défaut de l'entité (`entite.responsable_defaut_id`) et apparaît dans le rapport.
3. `client_entite` fiduciaire `souhaite` : mandat `en_preparation` ; `termine` : pas de mandat.
4. Tâches et échéances fiduciaires du client : rattachées au mandat créé.
5. Volet TVA, logiciels, assurances : vides, à compléter par les responsables (liste « mandats incomplets » dans le portefeuille).

En développement et en test, la reprise tourne sur le jeu fictif ; en production, elle s'exécute une fois, après validation de la table de correspondance.

## 9. Recette

1. Un fiduciaire crée un mandat pour un client de son entité, y ajoute des prestations et une équipe ; un courtier ne voit ni le mandat ni son existence (écran, action, base).
2. Un deuxième mandat en cours pour le même client et la même entité est refusé ; après `termine`, un nouveau mandat est possible.
3. Un mandat sans responsable ne peut pas être activé ; une prestation d'une autre entité est refusée en base.
4. Changer l'équipe d'un mandat met à jour les affectations : le filtre « conseiller » de la liste des clients, le périmètre `clients_attribues` et le destinataire des tâches générées suivent.
5. Périmètre `mandats_attribues` : le portefeuille et la fiche n'affichent que les mandats dont on est membre ; une URL hors périmètre répond comme un mandat inexistant.
6. Le cycle de vie suit les transitions admises, chaque changement est journalisé avec son motif ; `termine` exige `mandat.cloturer` et met `client_entite` à `termine`.
7. Une tâche ou une échéance créée pour un client qui a un seul mandat fiduciaire en cours y est rattachée ; un rattachement à un mandat d'un autre client est refusé en base.
8. La reprise sur le jeu fictif crée un mandat par client fiduciaire actif, avec son équipe ; le rapport liste les services sans correspondance ; relancée, elle ne crée rien de plus.
9. Contacts : un contact lié à deux clients apparaît sur les deux fiches, toutes entités ; l'effacement nLPD d'un client retire ses liens et efface le contact devenu orphelin.
10. Export nLPD d'un client : mandat, prestations, équipe et contacts présents.
11. Module Mandats désactivé : menu, pages et données refusés ; les autres écrans (fiche client, tâches) fonctionnent sans le mandat.
12. Tous les tests existants passent ; seules la référence des droits (nouvelles permissions) et les libellés de menu changent.

## 10. Questions ouvertes pour ce lot

- **L1-1** : format du numéro de mandat. Réponse (15.12.2026) : `M-` + 6 chiffres (`M-000123`), séquence simple comme le numéro groupe.
- **L1-2** (D14) : liste des statuts du mandat. Réponse (15.12.2026) : en préparation, actif, suspendu, en résiliation, terminé ; codes fixes, libellés modifiables.
- **L1-3** : correspondance des rôles d'équipe et des affectations (responsable → conseiller principal, gestionnaire → gestionnaire, collaborateur et contrôleur → conseiller). Le rôle « contrôleur » est-il utile dès maintenant (il servira au lot 5, qualité) ?
- **L1-4** (FM-3) : qui modifie un mandat ? Réponse (15.12.2026) : l'équipe du mandat le modifie ; le responsable et la direction changent l'équipe et le clôturent ; les autres consultent.
- **L1-5** (FM-1, FM-2, L0-3) : les prestations du mandat remplacent les services texte de la fiduciaire (réponse du 15.12.2026). **Reste à fournir** (à saisir dans Mandats → Prestations, écran livré le 15.12.2026) : la liste réelle des prestations fiduciaires et la correspondance service → prestation pour la reprise en production.
- **L1-6** : un contact peut-il être partagé entre plusieurs clients (n‑n, proposé) ? Les contacts sont-ils visibles par toutes les entités du client (proposé) ? _Étape 1.7 réalisée selon la proposition, à confirmer._
- **L1-7** : exercice comptable : un mois de début suffit-il, ou faut-il gérer un premier exercice décalé (date de début et de fin du premier exercice) ?
- **L1-8** : le mode de facturation (forfait, temps passé, mixte) au lot 1 suffit-il, les montants (forfait annuel, honoraires prévus) attendant les budgets du lot 3 ?
- **L1-9** : la reprise crée-t-elle aussi un mandat `en_preparation` pour les clients fiduciaires au statut « souhaité » (proposé), ou seulement pour les actifs ?
- **L1-10** : combien de temps garder un mandat terminé (et ses prestations, son équipe) avant effacement, quand le client n'est pas effacé ? Proposition : 10 ans après la fin, comme les pièces comptables (art. 958f CO).
