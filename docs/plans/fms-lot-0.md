# FMS, lot 0 — Socle : droits v2, référentiels, collaborateurs — plan

Statut : **validé le 14.12.2026**. Conception d'ensemble : `evolutions/fms-conception.md` (décisions D1 à D5 du 14.12.2026). Prolonge `evolutions/gestion-utilisateurs.md` (GU-1 à GU-3).

Objectif : mettre en place la couche transversale que tous les modules du FMS utiliseront (modules activables, rôles administrables et multiples, permissions par action, restrictions, périmètres de données, super-administrateur) ainsi que les référentiels et la fiche collaborateur dont dépendent les lots 1 et 2. **À la fin du lot, chaque utilisateur actuel a exactement les mêmes droits qu'avant** ; seules les possibilités d'administration changent.

Hors périmètre : mandats (lot 1), tâches et temps (lot 2), coûts et rentabilité calculés (lot 3), types d'échéance configurables (lot 2), espace client.

## 1. Point de départ (audit du 14.12.2026)

- **Rôles figés** : énumération `RoleCode` (6 valeurs), un seul rôle par utilisateur (`utilisateur.role_id`), matrice rôle → permissions dans le code (`MATRICE`, `src/lib/authz/permissions.ts`), entités du rôle (`role_entite`).
- **Permissions individuelles** : `permission_utilisateur` (octroi seulement, motif obligatoire).
- **Décision** : fonction pure `decider()` ; permissions effectives posées dans le contexte RLS (`app.permissions`) à chaque transaction ; la base applique `app_a_permission()`, `app_entite_autorisee()`.
- **Noms de rôle lus par la base** : `app_est_administrateur()` (24 usages dans les politiques : « l'administrateur ne lit pas les données clients ») et `app_est_direction()` (5 usages : lecture des utilisateurs, des permissions individuelles, du journal et des suppressions). C'est le principal point délicat de la migration (§ 5.3).
- **Contrôles** : page (`exiger`), action (`avecAutorisation`), API (`withAuthz`, imposé par une règle ESLint), puis RLS. Le menu est calculé côté serveur (`construireMenu`).

## 2. Principes

1. **Le catalogue des permissions reste dans le code** ; les **rôles et les attributions sont en base**. Une permission n'a de sens que si un écran ou une règle RLS la vérifie : c'est le code qui la déclare. Ce qu'on en fait (qui l'a) devient administrable sans déploiement.
2. **Aucun accès par défaut.** Un compte sans rôle ne voit que l'accueil ; un module désactivé est refusé à tous, super-administrateur compris (hors Administration, jamais désactivable).
3. **Priorité (D5)** : restriction individuelle > octroi individuel > union des rôles. Une restriction n'est jamais levée par un autre rôle.
4. **La base reste la dernière barrière.** Tout nouveau droit est vérifié en RLS ; chaque permission a son test d'intégration « refusé ».
5. **Migration à droits constants**, prouvée par un test qui compare, pour chaque utilisateur du jeu de test, les permissions et entités effectives avant et après.
6. **Tout changement de droit est journalisé** (triggers existants sur les nouvelles tables) et **prend effet à la requête suivante** : les droits sont relus à chaque requête, comme aujourd'hui ; la désactivation d'un compte ferme en plus ses sessions.

## 3. Modèle de droits

### 3.1 Les quatre couches

| Couche                            | Où                                          | Effet                                                                                                           |
| --------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Module activé pour l'organisation | `module.actif`                              | Désactivé : menu masqué, pages et API refusées (403 journalisé), permissions du module retirées du contexte RLS |
| Module attribué                   | par rôle ou individuellement                | Un module est attribué dès qu'au moins une de ses permissions l'est                                             |
| Permissions du module             | `role_permission`, `permission_utilisateur` | Actions : consulter, créer, modifier, supprimer, exporter, valider, attribuer, administrer                      |
| Périmètre des données             | `role_perimetre`, `utilisateur_perimetre`   | Par module : tout, entité, équipe, clients attribués, mandats attribués (lot 1), ses propres données            |

### 3.2 Calcul des droits effectifs (fonction pure `calculerDroits`)

Entrée : rôles actifs de l'utilisateur, octrois et restrictions individuels, entités ajoutées, périmètres, modules actifs, statut super-administrateur. Sortie : permissions, entités, périmètre par module.

1. Compte inactif → aucun droit.
2. Permissions = union des permissions des rôles actifs ∪ octrois individuels − restrictions individuelles − permissions des modules désactivés.
3. Entités = union des entités des rôles ∪ entités ajoutées (GU-1).
4. Périmètre d'un module = le plus large accordé par les rôles, **sauf** périmètre individuel, qui l'emporte (élargir ou restreindre, avec motif).
5. Super-administrateur : toutes les permissions des modules actifs, périmètre « tout », mais **pas** l'accès aux données clients par défaut (même règle qu'aujourd'hui pour l'administrateur : séparation des tâches ; nLPD inchangée).

Testée unitairement de façon exhaustive (combinaisons rôle multiple × octroi × restriction × module désactivé × périmètre).

### 3.3 Règles d'administration (D5)

- **Super-administrateur** : crée, modifie, duplique, désactive les rôles ; active les modules ; nomme les administrateurs ; seul à pouvoir donner ou retirer le statut de super-administrateur (jamais à lui-même s'il est le dernier) ; toutes les actions journalisées.
- **Administrateur** (`acces.administrer`) : crée et active des comptes, attribue des **rôles existants**, des entités, des octrois, restrictions et périmètres, **dans la limite de ses propres droits** (il ne peut accorder une permission qu'il n'a pas, ni un périmètre plus large que le sien). Il ne voit ni ne modifie un super-administrateur. Il ne crée pas de rôle.
- Ces règles sont dans une fonction pure (`peutAttribuer`) et **en base** (politiques des tables d'attribution), pour qu'un appel direct à l'API ne les contourne pas.
- **Super-administrateurs à désigner** (D5b, plus tard) : le statut se donne par un script d'exploitation (`npm run acces:super-admin -- <email>`), exécuté avec le rôle de migration. La mise en production du lot 0 exige au moins deux titulaires.

## 4. Schéma de données

Conventions habituelles : UUID v7, `created_at`, `updated_at`, auteur, trigger d'audit, RLS, motif obligatoire sur toute attribution individuelle.

### 4.1 Droits

| Table                               | Champs                                                                                            | Remarques                                                                                                                                                                                                                                          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module`                            | `code` (clé), `libelle`, `description`, `ordre`, `actif`, `systeme`                               | Alimentée depuis le catalogue du code à chaque déploiement (ajout, jamais suppression) ; `systeme` = non désactivable (Administration)                                                                                                             |
| `permission`                        | `code` (clé), `module`, `action`, `libelle`, `sensible`, `reservee_super_admin`                   | Miroir du catalogue du code, pour les clés étrangères et l'écran de matrice. Les 32 codes actuels sont **conservés tels quels** (aucune politique RLS réécrite) et rangés dans les 13 modules de GU-2 ; les nouveaux codes suivent `module.action` |
| `role` (modifiée)                   | `code` devient un texte (fin de l'énumération `RoleCode`), + `actif`, `systeme`, `modifie_par_id` | Les 6 rôles actuels deviennent des lignes `systeme` (non supprimables, modifiables par le super-administrateur)                                                                                                                                    |
| `role_permission`                   | `role_id`, `permission`                                                                           | Rempli depuis `MATRICE`, qui ne sert plus ensuite qu'au seed                                                                                                                                                                                       |
| `role_perimetre`                    | `role_id`, `module`, `perimetre`                                                                  | Par défaut « entité » partout : c'est le comportement actuel                                                                                                                                                                                       |
| `utilisateur_role`                  | `utilisateur_id`, `role_id`, `motif`, `attribue_par_id`                                           | n‑n ; reprend `utilisateur.role_id`, colonne supprimée à l'étape suivante                                                                                                                                                                          |
| `permission_utilisateur` (modifiée) | + `effet` (`octroi` \| `restriction`)                                                             | Les lignes existantes deviennent des octrois                                                                                                                                                                                                       |
| `utilisateur_entite`                | `utilisateur_id`, `entite_id`, `motif`, `attribue_par_id`                                         | GU-1 : entités ajoutées au rôle                                                                                                                                                                                                                    |
| `utilisateur_perimetre`             | `utilisateur_id`, `module`, `perimetre`, `motif`                                                  | Prime sur les rôles (§ 3.2)                                                                                                                                                                                                                        |
| `utilisateur` (modifiée)            | + `super_admin`                                                                                   | Modifiable seulement par la fonction `app_definir_super_admin` (`SECURITY DEFINER`, vérifie l'appelant)                                                                                                                                            |

Énumérations : `ActionPermission` (8 actions), `Perimetre` (`tout`, `entite`, `equipe`, `clients_attribues`, `mandats_attribues`, `propre`).

### 4.2 Référentiels (lot 0)

| Table                          | Champs                                                                                                           | Remarques                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `equipe`                       | `entite_id`, `libelle`, `responsable_id`, `actif`                                                                | Département = entité (D4) ; liste réelle à fournir (L0-2)                                               |
| `prestation`                   | `code`, `libelle`, `entite_id`, `unite` (heure, forfait), `tarif_horaire_vente` (CHF), `ordre`, `actif`          | Utilisée par les compétences (lot 0), puis mandats, temps et budgets ; liste et tarifs à fournir (L0-3) |
| `niveau_competence`            | `code`, `libelle`, `rang`, `actif`                                                                               | Seed : ne maîtrise pas, en formation, avec supervision, autonome, peut contrôler                        |
| `canton`                       | `code` (ZH, BE…), `libelle`                                                                                      | Les 26 cantons ; + colonne facultative `canton` sur `client`                                            |
| `FormeJuridique` (énumération) | + société coopérative, société en commandite, société en commandite par actions, succursale, entreprise publique | Formes du Code des obligations : stables, une énumération suffit                                        |

Les autres référentiels (types d'échéance, statuts de tâche, étapes CRM, catégories de demandes) arrivent avec leur module.

### 4.3 Collaborateurs

| Table                   | Champs                                                                                                           | Visibilité (permission)                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `collaborateur`         | `utilisateur_id` (unique), `fonction`, `equipe_id`, `superieur_id`, `statut` (actif, absent longue durée, sorti) | **Annuaire** : tous les collaborateurs actifs (`collaborateur.consulter`)                                                      |
| `collaborateur_contrat` | `collaborateur_id`, `date_entree`, `date_sortie`, `taux_activite` (%), `heures_hebdo`                            | RH : `collaborateur.rh.consulter` / `.modifier`, dans le périmètre ; chacun voit le sien                                       |
| `cout_horaire`          | `collaborateur_id`, `valeur` (CHF), `valable_du`, `valable_au`, `motif`                                          | `cout_horaire.consulter` / `.modifier` (direction) ; **chaque lecture journalisée** ; jamais dans le contexte d'une autre page |
| `competence`            | `collaborateur_id`, `prestation_id`, `niveau_id`, `evalue_par_id`, `evalue_le`                                   | `competence.consulter` (tous), `competence.modifier` (responsable d'équipe, direction)                                         |
| `absence`               | `collaborateur_id`, `du`, `au`, `taux`, `type` (vacances, formation, service, maladie, autre)                    | Les collègues voient « absent » ; le **type** est réservé au RH (une maladie est une donnée de santé)                          |

Coût horaire : la valeur est saisie telle que la direction la calcule ; la méthode (coût complet ou salarial, D10) n'influence pas le stockage et sera documentée au lot 3.

## 5. Base de données : contexte et RLS

### 5.1 Contexte de session

Variables ajoutées à `SET LOCAL` : `app.perimetres` (`module:perimetre,…`), `app.equipes` (équipes de l'utilisateur et équipes qu'il dirige), `app.super_admin`. `app.role` disparaît (un utilisateur a plusieurs rôles) ; `app.permissions` et `app.entites` gardent leur sens.

### 5.2 Fonctions

- `app_perimetre(module)` → périmètre effectif.
- `app_dans_perimetre(module, entite_id, client_id, proprietaire_id)` → vrai si la ligne entre dans le périmètre : `tout` ; `entite` (comportement actuel) ; `equipe` (propriétaire dans une de mes équipes) ; `clients_attribues` (affectation sur le client) ; `propre` (propriétaire = moi).
- `app_est_super_admin()`.

### 5.3 Fin de la dépendance aux noms de rôle

- `app_est_administrateur()` signifie aujourd'hui « ne lit pas les données clients ». Elle est réécrite **une fois** (`CREATE OR REPLACE`) sur la base des permissions : `NOT app_a_permission('client.lire')`, sans toucher aux 24 politiques qui l'appellent. Le rôle administrateur n'ayant pas `client.lire`, rien ne change ; un rôle personnalisé suit désormais ses permissions.
- `app_est_direction()` (5 usages) est réécrite de la même façon sur la permission que ces politiques vérifient réellement (`audit.lire_tout`, `utilisateur.lire` selon le cas), politique par politique, chacune couverte par un test.
- Côté code : les comparaisons `role === "…"` (une dizaine de fichiers) sont remplacées par des permissions ; une règle ESLint interdit d'en réintroduire.

### 5.4 Application des périmètres dans le lot 0

Le mécanisme est livré complet ; il s'applique dès le lot 0 à **Clients** (liste et fiche), **Historique et tâches** et **Collaborateurs**. Périmètre par défaut de tous les rôles actuels : `entite`, soit le comportement d'aujourd'hui. Les modules suivants l'utiliseront dès leur création.

## 6. Écrans

Tous sous **Administration** (module système), avec les composants existants (listes compactes à pictos, panneau latéral `Sheet`).

1. **Matrice des accès** (`/administration/acces`) : utilisateurs en lignes, modules en colonnes ; case = niveau (—, lecture, gestion, personnalisé) + picto de périmètre ; filtre par entité, équipe, rôle ; clic → panneau de la fiche.
2. **Fiche d'accès d'un utilisateur** : rôles (ajout, retrait), entités ajoutées, octrois et restrictions par module (cases), périmètres, **droits effectifs calculés** avec leur origine (« par le rôle Fiduciaire », « octroi du 14.12.2026 par … », « restreint »), historique ; **dupliquer vers un autre utilisateur** (copie rôles, entités, octrois, restrictions, périmètres, avec motif).
3. **Rôles** (super-administrateur) : liste, création, duplication, désactivation ; permissions par module en cases ; périmètre par module ; entités.
4. **Modules** (super-administrateur) : activer, désactiver, avec confirmation et nombre d'utilisateurs concernés.
5. **Comptes** : créer un compte (e-mail, nom, rôles, entités ; repris au premier SSO), activer, désactiver (ferme les sessions ouvertes).
6. **Revue des accès** : export CSV « qui a accès à quoi », comptes sans connexion depuis 90 jours.
7. **Référentiels** : équipes, prestations, niveaux de compétence.
8. **Collaborateurs** (nouveau menu) : annuaire, fiche (fonction, équipe, supérieur, compétences, absences ; onglet RH et coût horaire selon les droits), matrice des compétences (collaborateurs × prestations).

## 7. Étapes et branches

Chaque étape : migration (avec SQL manuel), seed, tests unitaires et d'intégration (refus compris), documentation, recette, fusion dans `main`.

| Étape | Branche                   | Contenu                                                                                                                                                                                             | Dépend de                                          |
| ----- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 0.1   | `fms/l0-catalogue`        | Tables `module`, `permission` ; catalogue du code rangé en modules et actions ; synchronisation par migration, contrôlée par un test (**fait le 14.12.2026**)                                       | —                                                  |
| 0.2   | `fms/l0-roles`            | Rôles en base et multiples (`role_permission`, `utilisateur_role`), fin de `RoleCode` et de `utilisateur.role_id`, `calculerDroits`, **test de non-régression des droits** (**fait le 14.12.2026**) | 0.1                                                |
| 0.3   | `fms/l0-exceptions`       | Restrictions, entités ajoutées, périmètres, contexte RLS, `app_dans_perimetre`, réécriture de `app_est_administrateur`, règle ESLint « pas de nom de rôle » (**fait le 14.12.2026**)                | 0.2                                                |
| 0.4   | `fms/l0-super-admin`      | Statut, fonction protégée, script d'exploitation, `peutAttribuer` en code et en base (**fait le 15.12.2026**)                                                                                       | 0.3                                                |
| 0.5   | `fms/l0-admin-ui`         | Écrans 1 à 6 (**fait le 15.12.2026**)                                                                                                                                                               | 0.4                                                |
| 0.6   | `fms/l0-referentiels`     | Équipes, prestations, niveaux, cantons, formes juridiques, écran 7 (**fait le 15.12.2026**)                                                                                                         | 0.1 (peut avancer en parallèle de 0.2–0.5)         |
| 0.7   | `fms/l0-collaborateurs`   | Tables collaborateurs, écran 8, périmètre `equipe` (**fait le 15.12.2026**)                                                                                                                         | 0.3, 0.6                                           |
| 0.8   | `fms/l0-connexion-locale` | Compte local avec double authentification (GU-3) (**fait le 15.12.2026**, envoi réel des invitations après Q30)                                                                                     | **conditionnelle** : Q30 (envoi d'e-mails) et GU-6 |

## 8. Recette

Recette faite le 15.12.2026 : `docs/recette/fms-lot-0.md` (l'écart du critère 3, lecture en base, corrigé le même jour).

1. Les 6 rôles actuels donnent exactement les mêmes permissions, entités et menus qu'avant la migration (test automatique sur le jeu fictif complet + contrôle manuel des 6 comptes du serveur OIDC fictif).
2. Un utilisateur avec deux rôles reçoit l'union ; une restriction individuelle retire la permission même si un second rôle la donne ; vérifié dans l'interface, par appel direct de la Server Action et en base.
3. Un module désactivé disparaît du menu ; son URL et son API répondent 403 (journalisé) ; ses données sont refusées en base.
4. Un administrateur ne peut ni accorder une permission qu'il n'a pas, ni élargir un périmètre au-delà du sien, ni créer un rôle, ni voir un super-administrateur ; un appel direct est refusé par la base.
5. Le dernier super-administrateur ne peut pas se retirer le statut.
6. Périmètre `clients_attribues` sur Clients : la liste et la fiche n'affichent que les clients affectés ; une URL de fiche hors périmètre répond comme un client inexistant.
7. Un compte désactivé perd l'accès à la requête suivante, sessions ouvertes comprises.
8. Chaque changement de droit apparaît dans le journal avec son auteur et son motif ; la revue des accès s'exporte en CSV.
9. Coût horaire : invisible sans permission (écran, API, base) ; chaque lecture est journalisée.
10. Absence pour maladie : les collègues voient « absent », pas le motif.
11. Tous les tests existants passent sans modification de leurs attentes, hormis les libellés de menu ajoutés.

## 9. Risques

| Risque                                                                | Parade                                                                                                                     |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Ouverture involontaire d'un droit pendant la migration                | Test de non-régression des droits (§ 8.1) exécuté en CI ; migration en deux temps (copie, puis suppression de `role_id`)   |
| Politique RLS oubliée qui dépend encore d'un nom de rôle              | Recherche automatique dans les migrations (`app_role()`) en test ; règle ESLint côté code                                  |
| Performances : calcul des droits à chaque requête                     | Une seule requête de chargement (rôles, octrois, restrictions, périmètres) ; mesurée sur le jeu fictif ; cache par requête |
| Administration trop complexe à l'usage                                | Matrice lisible par module ; droits effectifs affichés avec leur origine ; duplication de profil                           |
| Aucun super-administrateur désigné au moment de la mise en production | Blocage explicite : le déploiement refuse de démarrer sans au moins deux titulaires en production                          |

## 10. Questions ouvertes pour ce lot

- **L0-1** : noms des super-administrateurs (D5b) : au moins deux, avant la mise en production. Pour l'instant : Killian (15.12.2026).
- **L0-2** : liste des équipes de chaque entité et leur responsable.
- **L0-3** : liste des prestations fiduciaires et tarif horaire de vente par défaut de chacune.
- **L0-4** : qui gère les fiches collaborateurs et les coûts horaires : direction seule, ou aussi un responsable RH ? Pour l'instant : la direction seule (15.12.2026).
- **L0-5** : un responsable d'équipe voit-il le taux d'activité et les absences (sans motif) de son équipe ? (Proposition : oui, pour la capacité.) Réponse : oui (15.12.2026).
- **L0-6** : GU-4 et GU-6 : la création de compte par l'administrateur suffit-elle ? Un collaborateur Microsoft peut-il aussi avoir un mot de passe local ? (Conditionne l'étape 0.8.) Réponse (15.12.2026) : une seule méthode par compte (Microsoft pour toute adresse du tenant, compte local sinon) ; l'administrateur seul crée les comptes et envoie l'invitation ; l'étape 0.8 est codée et testée en local, l'envoi réel attend Q30.
