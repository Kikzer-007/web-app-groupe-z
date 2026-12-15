# Web-app groupe Z

Application interne du groupe Z (courtage en assurances, fiduciaire, Netzys informatique) : fiche client unique, automatisations entre entités, espace client. Elle ne remplace ni Brokinsoft, ni Abacus, ni Odoo, ni Zammad : chaque donnée a un seul logiciel maître et la web-app n'en reçoit que des copies en lecture seule via Windmill.

## Prérequis

- Node.js 22 (voir `.nvmrc`)
- npm 10
- Docker (base PostgreSQL locale) ou un PostgreSQL 16 installé

## Installation

```bash
npm install
cp .env.example .env.local
```

Base PostgreSQL locale (Docker) avec les deux rôles et les bases `groupez` et `groupez_test` :

```bash
docker compose -f docker/compose.dev.yml up -d
```

Sans Docker, exécuter `docker/init-roles.sql` sur un PostgreSQL 16+ local avec `psql -U postgres -f docker/init-roles.sql`.

Puis :

```bash
npm run db:migrate
npm run dev
```

L'application est servie sur http://localhost:3000.

## Base de données

Deux rôles PostgreSQL, créés par `docker/init-roles.sql` :

| Rôle               | Usage                                                       | RLS                       |
| ------------------ | ----------------------------------------------------------- | ------------------------- |
| `groupez_migrator` | propriétaire du schéma, `prisma migrate` et seed uniquement | contournée (propriétaire) |
| `groupez_app`      | connexion de l'application (`DATABASE_URL`)                 | appliquée, `NOBYPASSRLS`  |

Chaque création, modification et suppression est journalisée par un trigger PostgreSQL dans `journal_audit` (état avant/après, acteur, requête). Les lectures de fiche et les événements de session sont journalisés par `src/lib/audit` (`journaliserLecture`, `journaliserEvenement`).

Le code applicatif n'utilise jamais le client Prisma brut : il passe par `dbPour(contexte)` ou `transactionPour(contexte, fn)` (`src/lib/db`), qui posent le contexte d'accès (`SET LOCAL app.*`) sur chaque transaction. Une règle ESLint interdit l'import direct ailleurs.

### Modèle de la fiche client (phase 1)

La fiche client est **unique pour le groupe** : `client` (identité, IDE, adresse, langue) et ses tables satellites `client_entite` (services souhaités ou actifs par entité), `client_lien` (liens entre clients), `identifiant_externe` (Brokinsoft, Abacus, Odoo, Zammad), `consentement` + `texte_consentement` (versions du texte), `duree_conservation` et `effacement_client` (nLPD). Elles sont visibles par tout collaborateur ayant accès à au moins une entité, et par l'administrateur pour l'export et l'effacement nLPD.

Les données **d'entité** restent cloisonnées : `activite`, `tache` et `document` portent un `entite_id` et ne sont visibles que par les collaborateurs de cette entité (une tâche est aussi visible par son responsable et son auteur). Un document porte en plus une `sensibilite` (`normale`, `sante`, `salaire`, `fiscal`) : la base exige la permission `sensibilite.<x>.lire` correspondante, posée dans le contexte `app.permissions`.

La recherche s'appuie sur les extensions `pg_trgm` et `unaccent` (fonction `app_normaliser`, index trigramme sur le nom). Les numéros IDE sont validés avec leur chiffre de contrôle (`src/lib/clients/ide.ts`).

### Événements, règles et opportunités (phase 3)

`evenement_metier` reçoit les événements qui font travailler une autre entité (entrée d'un salarié, sinistre, prime facturée, société créée…) : chaque type a son schéma zod (`src/lib/regles/evenements.ts`) et une clé d'idempotence par source (`webapp`, `saisie`, `abacus`, `brokinsoft`, `odoo`, `zammad`). `regle` porte les règles d'automatisation (code stable, type d'événement, entité source, entité cible, action, seuils dans `parametres`, activation) ; les règles de départ sont dans `src/lib/regles/catalogue.ts` et chargées par le seed sans écraser les réglages faits en production. `declenchement_regle` consigne chaque évaluation (créé, ignoré et pourquoi, erreur) ; seul le moteur (acteur `systeme`) y écrit. `opportunite` est une donnée d'entité (pipeline) ; le collaborateur d'une autre entité qui l'a recommandée n'en lit que le statut. Un événement n'est visible que par son entité source, puis par l'entité cible d'une règle qui s'est déclenchée. `entite.responsable_defaut_id` désigne qui reçoit les tâches et opportunités automatiques quand le client n'a pas d'affectation dans l'entité cible. `echeance` (donnée d'entité : type, date, statut, responsable, relances voulues), `relance` (destinataire, jours avant, date prévue, canal, statut, unique par échéance, destinataire et délai) et `demande_piece` (catégorie attendue, échéance liée, statut, document joint, commentaire de refus) complètent le modèle à l'étape 5 ; une tâche peut désormais naître d'une relance (`tache.relance_id`). `element_validation` (étape 6) est une donnée de la fiduciaire : type (`piece_comptable`, `adresse_abacus`, `debiteur_abacus`, `valeur_salaire`), origine (`regle` avec son déclenchement, `manuelle` avec son auteur), `donnees` validées par le schéma zod du type, `donnees_corrigees` quand le valideur a modifié la proposition, statut (`a_traiter`, `valide`, `modifie`, `rejete`), valideur, horodatage, motif de rejet, dernier `ordre_externe`. `ordre_externe` est la file de sortie vers les systèmes maîtres : système (`abacus`, `zammad`), type, `charge_utile` figée à la validation, `approuve_par_id`, `approuve_le`, statut (`en_attente`, `pris_en_charge`, `confirme`, `echec`), tentatives, réponse du système maître, identifiant du job Windmill. Les contraintes SQL garantissent qu'un rejet est motivé, qu'un élément validé a un ordre et qu'un ordre confirmé est daté ; seul l'acteur de service met un ordre à jour.

**Moteur de règles** (`src/lib/regles`) : `moteur.ts` est pur (`evaluer(règle, événement, contexte) → décision`), une condition et une action par code de règle ; `parametres.ts` donne le schéma zod des seuils de chaque règle (CHF, %, jours, listes) ; `executer.ts` tourne sous l'acteur `systeme` « moteur-regles », évalue les règles actives du type de l'événement, écrit un déclenchement par règle (`cree`, `ignore_sans_consentement`, `ignore_condition`, `erreur`) et crée la tâche (`tache.declenchement_id`, sans auteur humain) ou les opportunités chez l'entité cible, pour le conseiller principal du client dans cette entité, sinon n'importe quelle affectation, sinon le responsable par défaut de l'entité, sinon le déclenchement est en erreur « aucun destinataire ». Une alerte est une tâche de priorité haute dont le titre commence par « Alerte », échue le jour même. Ordre fixe : règle connue et paramètres valides, consentement « partage intra-groupe » signé (sinon rien, quelle que soit la règle), puis condition. L'événement passe `traite`, ou `erreur` si une règle a échoué ; une reprise ne rejoue que les déclenchements en erreur (le couple règle-événement est unique). La règle « prime facturée → pièce comptable » propose une pièce dans la file de validation de la fiduciaire (étape 6) au lieu d'une tâche : aucun destinataire n'est cherché, l'élément est commun à l'entité. Les événements internes (`src/lib/regles/internes.ts`) : « société créée » est émis à l'ouverture d'un client société, hors de la transaction utilisateur ; « nouveau mandat fiduciaire » attend l'écran qui fera passer une relation d'entité à « actif ».

| Commande             | Rôle                                            |
| -------------------- | ----------------------------------------------- |
| `npm run db:migrate` | crée et applique une migration en développement |
| `npm run db:deploy`  | applique les migrations (CI, test, production)  |
| `npm run db:reset`   | réinitialise la base de développement           |
| `npm run db:seed`    | données fictives                                |
| `npm run db:studio`  | Prisma Studio                                   |

## Scripts

| Commande                                  | Rôle                                            |
| ----------------------------------------- | ----------------------------------------------- |
| `npm run dev`                             | serveur de développement                        |
| `npm run build` / `npm start`             | build et serveur de production                  |
| `npm run lint` / `npm run lint:fix`       | ESLint (règles Next, TypeScript, accessibilité) |
| `npm run format` / `npm run format:check` | Prettier                                        |
| `npm run typecheck`                       | `tsc --noEmit`                                  |
| `npm test`                                | tests unitaires (Vitest)                        |
| `npm run test:integration`                | tests d'intégration (base de données requise)   |
| `npm run test:e2e`                        | tests Playwright                                |
| `npm run check`                           | lint + typecheck + format, comme en CI          |
| `npm run audit:prod`                      | vulnérabilités des dépendances de production    |

## Variables d'environnement

Validées au démarrage par `src/env.ts` (zod). L'application refuse de démarrer si une variable obligatoire manque.

| Variable                                                    | Obligatoire      | Description                                                                            |
| ----------------------------------------------------------- | ---------------- | -------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                  | non              | `development`, `test` ou `production`                                                  |
| `APP_ENV`                                                   | non              | environnement logique, mêmes valeurs                                                   |
| `APP_URL`                                                   | non              | URL publique de l'application                                                          |
| `NEXT_TELEMETRY_DISABLED`                                   | non              | `1` pour couper la télémétrie Next.js                                                  |
| `DATABASE_URL`                                              | oui              | connexion du rôle d'exécution `groupez_app` (soumis à RLS)                             |
| `DATABASE_URL_MIGRATION`                                    | migrations, seed | connexion du rôle propriétaire `groupez_migrator`                                      |
| `DATABASE_POOL_MAX`                                         | non              | taille du pool de connexions (10)                                                      |
| `AUTH_SECRET`                                               | oui              | secret de signature et de chiffrement des sessions (≥ 32 caractères)                   |
| `AUTH_OIDC_FOURNISSEUR`                                     | non              | `entra` (défaut) ou `mock` (interdit si `APP_ENV=production`)                          |
| `AUTH_MFA_EXIGER`                                           | non              | exiger la revendication `amr` forte (`true`)                                           |
| `AUTH_LIMITE_PAR_MINUTE`                                    | non              | requêtes par minute et par IP sur `/api/auth/*` (30 ; 1000 dans `.env.test`)           |
| `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET` | avec `entra`     | application Entra ID                                                                   |
| `OIDC_MOCK_ISSUER`                                          | avec `mock`      | émetteur du serveur OIDC fictif (`http://localhost:9400`)                              |
| `INTEGRATION_SERVICE_TOKEN`                                 | non              | jeton de service Windmill (≥ 32 caractères) ; absent : routes d'intégration en 503     |
| `INTEGRATION_SERVICE_TOKEN_PRECEDENT`                       | non              | ancien jeton accepté pendant une rotation                                              |
| `INTEGRATION_LIMITE_PAR_MINUTE`                             | non              | requêtes par minute et par IP sur `/api/integration/*` (120)                           |
| `CRON_SECRET`                                               | non              | secret du planificateur Vercel pour `GET /api/cron/*` (≥ 32 caractères) ; absent : 503 |
| `APP_VERSION`                                               | non              | version affichée par la sonde d'intégration (défaut : commit Vercel ou `dev`)          |
| `COURRIEL_FOURNISSEUR`                                      | non              | `journal` (défaut, rien n'est envoyé) ou `microsoft-graph`                             |
| `COURRIEL_EXPEDITEUR`                                       | avec Graph       | boîte Microsoft 365 dédiée à l'envoi                                                   |
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | avec Graph       | application Entra ID autorisée à envoyer depuis cette boîte (`Mail.Send`)              |
| `DOCUMENTS_STOCKAGE`                                        | non              | fichiers des documents : `local` (défaut, disque) ou `s3` (stockage objet)             |
| `DOCUMENTS_RACINE`                                          | avec `local`     | dossier du stockage local (`./stockage-documents`, hors dépôt ; volume Docker)         |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`                     | avec `s3`        | point d'accès S3 compatible (Supabase Storage en test, stockage suisse en prod.)       |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                  | avec `s3`        | identifiants S3 du bucket (secrets, jamais dans le dépôt)                              |

## Données fictives

`npm run db:seed` charge les référentiels (entités, rôles), les six comptes alignés sur le serveur OIDC fictif, puis un jeu généré par `prisma/donnees-fictives.ts` : faker (locale `fr_CH`) avec **graine fixe**, douze collaborateurs supplémentaires couvrant tous les rôles (dont quelques inactifs), soixante clients (sociétés et personnes, numéros `Z-000001`…), leurs affectations par entité, des consentements (la plupart des clients actifs ont signé le partage intra-groupe, quelques-uns l'ont refusé) et une vingtaine d'événements métier fictifs tels qu'Abacus, Brokinsoft, Odoo ou Zammad les enverraient, ainsi que les dix-sept règles d'automatisation de départ. Le seed est idempotent (mise à jour par e-mail ou numéro groupe) et refuse de tourner en production. Aucune donnée réelle n'est jamais utilisée en développement ni en test.

## Authentification des collaborateurs

SSO OpenID Connect (code + PKCE) avec Microsoft Entra ID via better-auth. La 2FA est imposée par Entra ; la web-app vérifie la revendication `amr` et refuse toute connexion sans méthode forte (`mfa`, `ngcmfa`, `fido`), avec journalisation.

- Premier SSO d'un e-mail inconnu : fiche créée **inactive, sans rôle** ; page « compte en attente d'activation » jusqu'à ce qu'un administrateur l'active (phase 0 : via le seed ou SQL).
- Premier SSO d'un e-mail déjà présent (créé par un administrateur) : le compte reprend la fiche existante.
- Sessions en base : 8 h glissantes, 12 h absolues.
- Routes : `/connexion`, `/connexion/erreur`, `/compte-en-attente`, `/api/auth/*`.

### Développement : serveur OIDC fictif

```bash
npm run oidc:mock
```

Dans `.env.local`, `AUTH_OIDC_FOURNISSEUR=mock`. Comptes fictifs (mêmes e-mails que le seed) : `courtier@`, `fiduciaire@`, `informaticien@`, `backoffice@`, `direction@`, `admin@groupe-z.test`, et `nouveau@groupe-z.test` (inconnu). Choisir le compte « connecté » :

```bash
curl "http://localhost:9400/_connexion-sous?email=courtier@groupe-z.test&mfa=1"
```

`mfa=0` simule une connexion sans second facteur (refusée par la web-app).

### Entra ID (test, production)

Enregistrer une application dans le tenant : redirect URI `https://<hôte>/api/auth/callback/microsoft-entra-id`, scopes `openid profile email`, secret client. Renseigner `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `AUTH_OIDC_FOURNISSEUR=entra`. S'assurer que la politique d'accès conditionnel impose la MFA et que le jeton contient `amr` (docs/questions.md Q9).

## Contrôle d'accès

Module unique `src/lib/authz` :

| Point d'entrée           | Fonction                                                    | Refus                       |
| ------------------------ | ----------------------------------------------------------- | --------------------------- |
| page (composant serveur) | `const { db, utilisateur } = await exiger("client.lire")`   | redirection `/acces-refuse` |
| Server Action            | `avecAutorisation("client.ecrire", async ({ db }) => …)`    | exception `AccesRefuse`     |
| Route Handler            | `export const GET = withAuthz("utilisateur.lire", handler)` | 401 sans session, 403 sinon |

Un collaborateur peut avoir plusieurs rôles (`utilisateur_role`). Les rôles et leurs permissions sont en base (`role_permission`, `role_entite`) : l'accès aux entités (`entite.<code>.acceder`) découle des entités de ses rôles actifs, les autres permissions sont l'union de celles de ses rôles, complétée par des octrois individuels et diminuée des restrictions individuelles (`permission_utilisateur.effet`) ; une entité peut être ajoutée à un collaborateur (`utilisateur_entite`), et les permissions d'un module désactivé sont retirées ; la base en ferme aussi la lecture (politiques `<table>_module_actif`), sauf pour les traitements internes et la nLPD. Le périmètre (`role_perimetre`, `utilisateur_perimetre`, `entite` par défaut) limite les données d'un module, par exemple les clients attribués. Le super-administrateur (`utilisateur.super_admin`) gère seul les rôles et les modules ; il se nomme par `npm run acces:super-admin -- <email> --motif "…"`. Un administrateur n'accorde que ce qu'il détient (`peutAttribuer`, mêmes règles en base). Les écrans d'administration des accès (étape 0.5) : matrice (`/administration/acces`), fiche d'accès de chaque collaborateur (droits effectifs et leur origine, restrictions, entités, périmètres, duplication, historique), rôles et modules (super-administrateur), création de compte à l'avance et revue des accès avec export CSV (`/administration/revue`). Les référentiels (étape 0.6, `/administration/referentiels`, permission `referentiel.gerer` : direction et administrateur) tiennent les équipes de chaque entité, les prestations avec leur tarif horaire de vente et les niveaux de compétence ; les 26 cantons et les niveaux de départ sont posés par migration, les équipes et prestations réelles restent à saisir (le seed n'en met que des fictives). Le module Collaborateurs (étape 0.7, menu « Collaborateurs ») offre l'annuaire, la fiche (fonction, équipe, supérieur, statut), les compétences et leur matrice, les absences, le contrat et le coût horaire ; chaque utilisateur a sa fiche (créée par trigger). La visibilité suit le périmètre du module (entité par défaut, tout pour la direction et l'administrateur, équipe possible) ; le motif d'une absence reste à l'intéressé et aux RH, le coût horaire à la direction, et chaque lecture du coût est journalisée. Le module Mandats (FMS lot 1, `docs/plans/fms-lot-1.md`) est déclaré à l'étape 1.1 : permissions `mandat.consulter`, `.creer`, `.modifier` (fiduciaire, direction ; consultation pour le back-office), `.attribuer` et `.cloturer` (direction), périmètres `mandats_attribues`, `equipe`, `entite` (défaut) et `tout` (direction) ; ses tables (étape 1.2) : `mandat` (numéro `M-000123` par séquence, statut et cycle de vie contrôlés en base, volet TVA, logiciels, assurances), `mandat_prestation` (prestation de l'entité, réalisée par nous, le client ou un tiers) et `mandat_membre` (un seul responsable, obligatoire dès l'activation) ; l'équipe modifie le mandat, le responsable et la direction changent l'équipe et le clôturent ; la relation client ↔ entité suit le statut du mandat ; mandats compris dans l'export et l'effacement nLPD. Écrans (étape 1.3) : création depuis l'onglet Fiduciaire de la fiche client (`/mandats/nouveau?client=…` : responsable, premières prestations), fiche mandat `/mandats/[id]` (Aperçu avec « nous nous occupons de… », TVA, logiciels, assurances, exercice et changements de statut motivés ; Prestations ; Équipe et désignation du responsable ; Historique), résumé du mandat en cours dans l'onglet Fiduciaire. Depuis l'étape 1.4, les affectations fiduciaires d'un client sous mandat non terminé sont dérivées de l'équipe du mandat (responsable → conseiller principal, gestionnaire → gestionnaire, collaborateur et contrôleur → conseiller) et ne se saisissent plus à la main ; elles s'affichent en lecture dans l'onglet Fiduciaire. Le portefeuille (étape 1.5, menu « Mandats », `/mandats`) liste « mes mandats » par défaut ou tous ceux du périmètre, avec filtres (client ou numéro, statut, responsable, membre, équipe, prestation, réalisée par, canton, facturation, exercice) et export CSV (`/api/mandats/export`, journalisé) ; l'accueil montre la carte « Mes mandats » (en préparation et en résiliation à surveiller, mandats à compléter) ; filtre « À compléter seulement » (facturation, TVA, logiciels, assurances manquants). Les tâches et échéances portent un `mandat_id` (étape 1.6), rempli automatiquement quand le client a un mandat ouvert dans l'entité ; onglet « Tâches et échéances » de la fiche mandat. Catalogue des prestations : menu Mandats → Prestations (`/mandats/prestations`), commun aux trois entités, regroupé par famille (famille, description, périodicité, unité, tarif) ; consulté avec `mandat.consulter`, tenu avec `referentiel.gerer` (direction, administrateur ; Référentiels y renvoie) ; une prestation se désactive, ne se supprime pas. La même page tient la correspondance des anciens services texte vers les prestations (`correspondance_service`). Reprise des clients fiduciaires existants : `npm run mandats:reprise` (à blanc, rapport) puis `npm run mandats:reprise -- --executer` ; elle lit la correspondance saisie (`--correspondance fichier.json` la remplace au besoin). Contacts (étape 1.7) : bloc « Contacts » dans l'aperçu de la fiche client, commun à toutes les entités (`contact`, personne non cliente, partageable entre clients ; `contact_client`, rôle et contact principal, un seul par client) ; permission `contact.gerer` (rôles métier) ; un contact qui n'est plus lié à aucun client est effacé par la base ; compris dans l'export et l'effacement nLPD. Aucune règle, ni en code ni en base, ne dépend du nom d'un rôle (règle ESLint `roles/pas-de-nom-de-role`). `calculerDroits()` (`src/lib/authz/decider.ts`) calcule le résultat, posé dans la session PostgreSQL (`app.roles`, `app.entites`, `app.permissions`, `app.perimetres`) : les politiques RLS de sensibilité et nLPD l'appliquent elles-mêmes, en plus du décideur applicatif. Chaque refus est journalisé.

**Catalogue des modules et permissions** (FMS, lot 0, étape 0.1) : `src/lib/authz/catalogue.ts` range chaque permission dans un **module** (15 modules, dont l'administration, module système non désactivable) avec une **action** (consulter, créer, modifier, supprimer, exporter, valider, attribuer, administrer), un libellé et ses drapeaux (sensible, attribuable à l'unité, réservée au super-administrateur). Les listes `PERMISSIONS`, `LIBELLES_PERMISSIONS` et `PERMISSIONS_INDIVIDUELLES` en dérivent. La base en garde un miroir, les tables `module` et `permission` (lecture pour tout contexte, écriture par migration seulement, journalisées) ; `permission_utilisateur` ne peut plus référencer une permission inconnue. **Quand un module ou une permission change dans le code**, ajouter à une migration le SQL produit par `npm run acces:catalogue-sql` : le test d'intégration `catalogue-acces` échoue tant que la base et le code divergent. Le déploiement ne change pas (migrations seulement).

### Accueil collaborateur

`/` : « Bonjour Prénom » et le résumé des tâches (« 3 tâches ouvertes, dont 1 échue »), recherche rapide (formulaire GET vers `/clients?q=`), bouton « Ouvrir un client » (`client.ecrire`), **Mes tâches** (les 10 plus urgentes, échues en premier, boutons de transition qui ramènent sur l'accueil) et **Derniers clients consultés** (8 au plus). Les derniers consultés viennent du journal d'audit (lignes `lecture` / `client` de l'utilisateur), pas d'une table dédiée : RLS limite le journal à ses propres lignes et les fiches à celles qu'il peut encore voir ; une fiche effacée (nLPD) n'y figure plus. Règles pures dans `src/lib/accueil/regles.ts` (tests unitaires). Chaque bloc n'apparaît que si la permission correspondante est accordée ; l'administrateur n'y voit qu'un renvoi vers le menu.

### Liste des clients

`/clients` (permission `client.lire`) : recherche unique interprétée par `src/lib/clients/recherche.ts` (n° groupe « Z-123 » ou « 123 », IDE avec chiffre de contrôle, e-mail, sinon texte tolérant aux accents et aux fautes via `pg_trgm`), filtres entité / conseiller / statut / potentiel, tri, 25 lignes par page. Les paramètres vivent dans l'URL. La colonne _Potentiel_ affiche le score « détenus / pertinents » de chaque ligne (voir « Potentiel groupe » ci-dessous) ; le filtre « Potentiel élevé » se calcule en TypeScript sur les 2'000 premiers clients de l'ordre demandé, puis pagine. La requête SQL (`src/lib/clients/liste.ts`) s'exécute sous le contexte RLS de l'appelant : les conseillers affichés sont ceux des entités qu'il peut voir.

### Ouverture d'un client

`/clients/nouveau` (permission `client.ecrire`) : identité (société ou personne), services souhaités par entité, consentement. Le schéma zod `src/lib/clients/schema-ouverture.ts` est la seule validation (serveur) ; le formulaire est un composant client contrôlé qui garde la saisie en cas d'erreur. **Doublons** : pendant la frappe (délai de 400 ms), une Server Action cherche sous RLS les fiches ayant le même IDE (bloquant), le même e-mail, le même nom et date de naissance, ou une raison sociale similaire à 85 % (trigrammes, sans espaces ni ponctuation). La création malgré des fiches semblables exige un motif, journalisé (`client_doublon_assume`). La création est transactionnelle : numéro groupe par séquence (`app_prochain_numero_groupe()`), fiche, entités souhaitées, affectation du collaborateur comme conseiller principal pour ses entités, consentement « à signer » (empreinte SHA-256 du texte en vigueur), activité « Ouverture du client ».

### Fiche client groupe

`/clients/[id]` (permission `client.lire`, lecture journalisée) : en-tête (numéro, statut, entités, identifiants externes, conseillers des entités visibles, état du consentement au traitement des données), puis onglets dans l'URL (`?onglet=`) : _Aperçu_ (coordonnées, services par entité, liens entre clients, identifiants externes, avec formulaires pour `client.ecrire`), _Courtage_ / _Fiduciaire_ / _Informatique_ (un onglet par entité accessible ; un onglet étranger tapé dans l'URL redirige vers « accès refusé » et journalise le refus ; contenu « données disponibles en phase 2 »), _Historique_ (activités visibles et modifications du journal d'audit), _Documents_, _Consentements_.

**Potentiel groupe** (phase 3) : l'en-tête porte une pastille « Potentiel groupe : n / m » (services pertinents détenus sur services pertinents) ; son panneau `<details>`, sans JavaScript, liste les services détenus par entité, les services manquants pertinents (avec « (secondaire) » pour une pertinence de 0.5 et « (opportunité ouverte) » quand une opportunité vise déjà le service) et les opportunités ouvertes du client (liens vers le pipeline pour `opportunite.gerer`). Le calcul est pur (`src/lib/potentiel/score.ts`) ; les pondérations (0, 0.25, 0.5, 1 par service selon le type de client et, pour une société, sa forme juridique) et les seuils de niveau (faible / moyen / élevé selon le nombre de services manquants) sont dans `src/lib/potentiel/parametres.ts`. Seules les relations d'entité au statut « actif » comptent. `/clients/[id]/modifier` réutilise le formulaire d'ouverture, pré-rempli, avec le même contrôle des doublons (la fiche elle-même exclue).

### Activités et tâches

Les **activités** (note, appel, courriel, rendez-vous, courrier) se saisissent dans l'onglet _Historique_ de la fiche (permission `activite.gerer`) avec une visibilité **groupe** ou limitée à **une entité de l'utilisateur** ; la base refuse une entité étrangère même si l'application était contournée (RLS). Les **tâches** (titre, échéance, priorité, responsable, description) vivent dans l'onglet _Tâches_ d'une fiche ou dans `/taches` « Mes tâches » (permission `tache.gerer`, entrée de menu) : mes tâches ouvertes avec les **échues en premier**, celles confiées à d'autres collaborateurs, les closes récentes, et une création rapide (client par numéro groupe, responsable parmi les collaborateurs visibles). Statuts `a_faire → en_cours | terminee | annulee`, `en_cours → terminee | annulee | a_faire`, réouverture depuis `terminee` ou `annulee` ; chaque bouton est un formulaire (fonctionne sans JavaScript). Règles pures dans `src/lib/taches/regles.ts` (transitions, tri, conversion de l'heure de Zurich), écritures sous RLS dans `src/lib/taches/service.ts`. Une tâche sans client n'est visible que par son responsable et son auteur ; une tâche d'entité sur un client par les collaborateurs de cette entité.

### Événements et règles d'automatisation (phase 3)

L'onglet _Événements_ de la fiche liste les faits métier du client que l'entité du collaborateur peut voir (entité source, puis entité cible d'une règle déclenchée) avec, pour chacun, les règles évaluées et leur sort (déclenchée, ignorée et pourquoi, erreur). **Signaler un événement** (permission `evenement.saisir`) : le type se choisit parmi ceux que produisent les entités du collaborateur (un fiduciaire signale une entrée de salarié, pas un sinistre), les champs sont ceux du schéma du type (`src/lib/regles/saisie.ts`), l'événement est enregistré avec la source `saisie` et son auteur, puis traité tout de suite ; le bandeau rappelle que la synchronisation (Abacus, Brokinsoft, Odoo, Zammad) automatisera ce type plus tard. Tout fonctionne sans JavaScript : le type est un paramètre d'URL, les champs sont rendus côté serveur.

**Règles d'automatisation** (`/administration/regles`, lecture `regle.lire` : back-office, direction, administrateur ; réglage `regle.gerer` : direction, administrateur) : liste des règles (événement, entité source → cible, action, paramètres, état, déclenchements sur 30 jours et au total, dernier déclenchement), page d'une règle avec l'activation, le formulaire de seuils généré depuis le schéma de paramètres de la règle (CHF, %, jours, listes à virgules, cases à cocher) et les derniers déclenchements (client, événement, statut, détails), export CSV (`/api/regles/<code>/declenchements`, point-virgule, UTF-8 avec BOM). Chaque modification est journalisée avec son auteur (`regle.modifiee_par_id`). La direction et le back-office ont une entrée de menu directe « Règles d'automatisation » ; l'administrateur y accède depuis l'administration.

### Pipeline des opportunités (phase 3)

**Pipeline** (`/pipeline`, permission `opportunite.gerer`, portée par les rôles opérationnels) : les opportunités des entités du collaborateur en quatre colonnes (_Détectée_, _Proposée_, _Offre en cours_, _Signée_) et une liste repliée des _Perdues_ avec leur motif ; filtres entité, responsable, service et origine (règle, manuelle, recommandation) ; carte = client (lien vers la fiche), titre, service, montant estimé, responsable, âge en jours, origine, règle ou recommandant. **Déplacement** par glisser-déposer (souris, une fois la page hydratée) ou par le menu « Déplacer vers » de chaque carte (un formulaire par transition autorisée : clavier, lecteur d'écran, sans JavaScript) ; les deux appellent la même Server Action. Transitions (`src/lib/opportunites/regles.ts`, testées unitairement) : détectée → proposée → offre en cours → signée, retour d'une étape possible, perte depuis tout statut ouvert avec motif obligatoire, réouverture d'une perdue en détectée, signée figée. Le passage à **signée** propose d'**ajouter le service à la fiche** : le lien client-entité passe « actif » avec le service (créé s'il n'existe pas ; exige `client.ecrire`) ; si la relation fiduciaire devient active, l'événement interne « nouveau mandat fiduciaire » est émis.

**Création et recommandation interne** depuis le même formulaire : un service d'une entité du collaborateur crée une opportunité _manuelle_ dans son pipeline (responsable au choix) ; un service d'une autre entité devient une _recommandation_ dont le responsable est trouvé comme pour une règle (conseiller du client dans l'entité cible, sinon responsable par défaut de l'entité, sinon refus). Le recommandant ne voit ensuite, dans **Mes recommandations** (accueil et pipeline), que le client, l'entité, le statut et la date : jamais le titre ni le montant ; la politique RLS lui interdit toute modification. L'entité cible voit la carte avec la mention « Collaborateur d'une autre entité » comme recommandant. Les opportunités créées par les règles arrivent dans la colonne _Détectée_ avec le nom de la règle.

### Échéances, relances et collecte de pièces (phase 3)

**Échéances** (`/echeances`, permission `echeance.gerer`, rôles opérationnels) : les échéances des entités du collaborateur (police, délai de résiliation, TVA, bouclement, déclaration fiscale, renouvellement ou fin de contrat, autre) en **vue mois** (table calendaire, navigation par mois) ou **vue liste** (à venir, par date), filtres entité, type, responsable et statut ; création pour une de ses entités ; détail avec modification (libellé, date, statut, responsable, notes), état des relances et pièces liées. Les **relances** sont planifiées à la création (`src/lib/echeances/regles.ts`, testé) : J-30, J-10, J-3 au client par courriel, J-7 et jour J au collaborateur responsable par tâche ; celles déjà passées ne sont pas créées ; un changement de date déplace les relances encore prévues (les envoyées restent), une échéance traitée ou annulée annule les siennes. L'**envoi** (`GET /api/cron/relances` chaque matin, ou `POST /api/integration/relances/envoyer` pour Windmill) tourne sous l'acteur `systeme` « relances », une relance par transaction : courriel au client par le module `Courriel` (fournisseur `journal` tant que la boîte Microsoft Graph n'existe pas, Q13/Q30), échec consigné « Le client n'a pas d'adresse e-mail » sinon ; tâche pour le collaborateur (`tache.relance_id`, priorité haute le jour J). Les échéances issues des synchronisations (phase 2) arriveront avec `source = synchronisation`. Tout fonctionne sans JavaScript.

**Collecte de pièces** (onglet _Pièces_ de la fiche, lecture avec `client.lire` pour les entités du collaborateur, demande et traitement avec `piece.demander`) : demander une pièce (libellé, catégorie de document attendue, date attendue, échéance liée facultative), puis **joindre** un document déposé dans l'onglet Documents (même client, même catégorie sauf « autre », un document ne répond qu'à une demande), **valider** ou **refuser** avec commentaire (la demande repasse « à déposer »). Transitions : demandée → déposée → validée | refusée → déposée. Le dépôt par le client lui-même arrive avec l'espace client (lot 3B) et fera passer la demande « déposée ».

### File de validation et ordres externes (phase 3)

**File de validation** (`/validation`, permission `validation.traiter`, rôle fiduciaire) : rien n'est écrit dans Abacus sans la validation d'un fiduciaire. Les éléments viennent des règles (pièce comptable proposée par « prime facturée », avec la règle et l'événement d'origine) ou d'une saisie manuelle (pièce comptable, valeur de salaire depuis l'écran ; adresse et débiteur Abacus depuis la fiche, carte _Abacus_ de l'onglet Aperçu, préremplis avec les coordonnées de la fiche et l'identifiant Abacus connu). Liste filtrée par statut, type et origine, avec client, entité, origine, âge et résumé ; détail avec les données proposées modifiables (champs générés depuis le schéma zod du type, `src/lib/validation/regles.ts`, testé). **Valider** fige un ordre externe `en_attente` avec la charge utile, le valideur et l'horodatage ; **Modifier et valider** envoie les données corrigées et conserve le diff (proposé / envoyé) sur l'élément ; **Rejeter** exige un motif et ne crée jamais d'ordre. Les valeurs de salaire ne sont visibles et traitables qu'avec `sensibilite.salaire.lire` (politique RLS). Une pièce dont l'ordre échoue revient dans la file avec le message d'Abacus ; sa correction devient la nouvelle proposition. Tout fonctionne sans JavaScript ; chaque écriture est journalisée.

**Ordres externes** (`/validation/ordres`, permission `sync.lire`, administrateur ; carte dans l'administration et lien depuis la file) : ordres en attente, pris en charge, confirmés (identifiant créé) ou en échec (message), avec le valideur, le nombre de tentatives et le job Windmill. L'écran rejoindra les synchronisations à la reprise de la phase 2.

### Dossier permanent (fiduciaire)

L'onglet _Fiduciaire_ de la fiche affiche le **dossier permanent** (évolution du 14.12.2026, `evolutions/fiche-mandat-et-polices.md`). Il remplace le formulaire « Données d'entreprise » et le dossier `0_Permanent` du serveur :

- **Numéros d'entreprise** (`donnees_entreprise`, une ligne par client) : registre du commerce, REE, caisse de compensation AVS et n° de membre, commune du lieu de travail. L'IDE reste sur la fiche.
- **Assurances sociales** (`affiliation_sociale`) : LAA, LAA complémentaire, indemnités journalières, allocations familiales, LPP. Chaque ligne porte l'assureur, les numéros d'assureur, de client et de contrat, les taux employé et employeur (en %) et le placement : _chez nous_, _externe_ ou _non renseigné_. Une assurance **externe** est seulement mise en avant (bandeau et ligne colorée) : aucune opportunité n'est créée.
- **Pièces permanentes** (`piece_permanente`) : une ligne par rubrique de la liste, à l'état _à vérifier_ (pas de ligne), _fournie_ (avec un document de la fiche si on l'a), _manquante_ ou _non concernée_. « Demander au client » crée une demande de pièce (onglet _Pièces_).

Ces données appartiennent à la fiduciaire : RLS les limite aux collaborateurs de l'entité, et l'écriture exige `dossier.gerer` (fiduciaire, back-office). La **liste des pièces** (`rubrique_permanente`) est tenue par la direction sur `/administration/rubriques` (`rubrique.gerer`, direction et administrateur). Une rubrique retirée est désactivée, jamais supprimée : les fiches qui la portent la gardent. Le seed charge une liste de départ de onze rubriques (`RUBRIQUES_DEPART`) sans écraser les changements de la direction, et des dossiers fictifs pour huit sociétés suivies par la fiduciaire. Les trois tables du client entrent dans l'export et l'effacement nLPD. Chaque assurance peut porter un **lien** vers le portail de l'assureur (↗, nouvel onglet ; http ou https seulement, vérifié aussi en base).

### Accès en ligne et Bitwarden

Évolution du 14.12.2026 (`evolutions/acces-et-coffre.md`) : **aucun mot de passe dans la web-app**. Ils restent dans **Bitwarden** ; la table `acces` garde la catégorie, le libellé, l'**identifiant** de connexion (picto copier), le lien du site (↗) et le lien de la fiche Bitwarden (🔑, `https://vault.bitwarden.com` ou `.eu` seulement). La remarque refuse un texte qui ressemble à un mot de passe ou à un code.

- **Onglet _Accès_ de la fiche** : un accès appartient à une entité et n'est lu que par elle (RLS). Il est écrit par le **responsable du mandat** (conseiller principal du client dans l'entité, vérifié en base par `app_responsable_mandat`) ou par `acces.gerer` (direction, administrateur). Un accès lié à une assurance sociale affiche aussi le 🔑 dans le dossier permanent.
- **Accès du groupe** (`/acces`, menu _Gestion_) : comptes internes sans client, réservés à `acces.interne` (administrateur, et toute personne à qui il l'accorde individuellement).
- Les accès d'un client entrent dans l'export et l'effacement nLPD ; chaque écriture est journalisée.

### Consentements (signature sur papier)

Décision Q11 : pas de signature électronique en phase 1. Depuis l'onglet _Consentements_ de la fiche (permission `consentement.gerer`, portée par tous les rôles opérationnels), le collaborateur crée un consentement sur le **texte en vigueur** (`texte_consentement`, versionné ; empreinte SHA-256 du contenu figée dans la ligne), imprime le PDF (`GET /api/clients/[id]/consentements/[consentementId]/pdf`, enveloppé par `withAuthz`, lecture journalisée, première impression horodatée), le fait signer, puis enregistre le résultat : **signé le** JJ.MM.AAAA, **refusé le**, et plus tard **révoqué le** avec motif obligatoire. Les transitions sont fixées dans `src/lib/consentements/regles.ts` (à signer → signé | refusé ; signé → révoqué ; testées unitairement) ; les écritures passent par `src/lib/consentements/service.ts` sous RLS (la politique d'écriture exige `consentement.gerer`) et laissent une activité dans l'historique. L'en-tête de la fiche affiche l'état du consentement au traitement des données ; une nouvelle version du texte signale « à renouveler » sans invalider l'ancien consentement, et le texte est proposé de nouveau. Le PDF (`@react-pdf/renderer`, polices intégrées, aucune ressource externe) porte l'identité du client, le texte, la version, l'empreinte et les zones de signature. Le scan du document signé se joint depuis l'onglet _Documents_ (catégorie « Consentement », champ « Scan d'un consentement »).

### Documents

L'onglet _Documents_ de la fiche liste les documents **visibles** : la politique RLS exige l'accès à l'entité du document (ou un document « groupe ») et, pour une sensibilité `sante`, `salaire` ou `fiscal`, la permission `sensibilite.<x>.lire` ; un document « salaire » déposé par la fiduciaire n'apparaît donc ni au courtier ni à la direction (sauf permission individuelle). Le **dépôt** (permission `document.ecrire`) passe par une Server Action : 25 Mo au plus (`next.config.ts` relève la limite des Server Actions à 26 Mo), types acceptés PDF, JPEG, PNG, WebP, Word, Excel, PowerPoint, texte et CSV, **détectés par signature binaire** et confrontés à l'extension (`src/lib/documents/regles.ts`, testé unitairement) ; nom nettoyé, empreinte SHA-256, catégorie obligatoire, sensibilité déduite de la catégorie et jamais abaissée en dessous (un document « salaire » reste « salaire »), visibilité groupe ou une entité de l'utilisateur, rattachement facultatif à un consentement signé (catégorie « Consentement », une seule fois). Le fichier est écrit dans le stockage **à l'intérieur de la transaction** qui crée la ligne : refus de la base, aucun fichier ; stockage indisponible, aucune ligne.

Le **stockage** est une interface (`src/lib/documents/stockage`) à deux implémentations choisies par `DOCUMENTS_STOCKAGE` : disque local (`DOCUMENTS_RACINE`, volume `groupez-documents` dans `docker/compose.prod.yml`) et objet compatible S3 (Supabase Storage à Zurich en test, stockage objet suisse en production) avec signature AWS SigV4 calculée sans SDK et vérifiée contre les vecteurs de test AWS. Les clés sont opaques (`clients/<uuid client>/<uuid document>`), validées contre un motif strict (aucune traversée), jamais le nom d'origine.

Le **téléchargement** passe par `GET /api/documents/[id]` (`withAuthz("document.lire")` : 401 sans session, 403 journalisé sans la permission), puis par RLS : un document invisible répond **404 comme un identifiant inconnu**, sans révéler son existence, et le refus est journalisé (`acces_refuse`, ressource `document`). Chaque lecture réussie est journalisée (`lecture`, ressource `document`, client et entité). Réponse `Cache-Control: private, no-store`, type figé, `Content-Disposition` avec le nom d'origine (RFC 5987). L'**aperçu** des PDF et images (`?disposition=inline`) s'affiche dans un cadre de même origine (CSP `frame-src 'self'`) ; la réponse porte sa propre CSP (`sandbox`, aucune ressource). La **suppression** (`document.supprimer` : back-office, direction) est logique (`supprime_le`) et détache le scan de consentement ; le fichier reste jusqu'à la purge nLPD ou l'échéance de conservation.

### nLPD : export et effacement (administrateur)

Décision Q18 : réservé au rôle administrateur, sans double validation ; chaque export et chaque effacement est journalisé avec son motif. Comme l'administrateur n'a pas accès à la liste des clients, l'écran vit sous _Administration → nLPD_ (`/administration/nlpd`) : saisir le n° groupe ouvre le dossier (`/administration/nlpd/[id]`, ouverture journalisée). Les permissions `nlpd.exporter` / `nlpd.effacer` ouvrent au titulaire, en base (`app_est_nlpd()`), la lecture complète du client : toutes entités et sensibilités, le temps de l'opération.

- **Export** (`GET /api/nlpd/[id]/export?motif=…`, `withAuthz("nlpd.exporter")`, motif de 10 caractères au moins) : archive ZIP écrite sans dépendance (`src/lib/nlpd/zip.ts`, méthode « stored », CRC-32, noms UTF-8) contenant `client.json` (fiche, entités, affectations, identifiants, liens, consentements, activités, tâches, documents avec métadonnées, et depuis la phase 3 événements métier, déclenchements de règles, opportunités, échéances avec leurs relances, demandes de pièces, éléments de validation et ordres externes, puis le journal d'audit du client), `client.pdf` (lecture humaine, `@react-pdf/renderer`) et les fichiers des documents sous `documents/`. Le test de recette vérifie que chaque ligne exportée appartient au client et que les données d'un autre client n'y figurent pas.
- **Effacement** (`nlpd.effacer`) : l'écran montre d'abord l'**aperçu** calculé par `src/lib/nlpd/regles.ts` (testé unitairement) : fiche anonymisée ; activités, tâches, consentements, liens, identifiants externes, affectations, et depuis la phase 3 événements, déclenchements, opportunités, échéances, relances, demandes de pièces, éléments de validation et ordres externes effacés (les règles elles-mêmes restent) ; chaque document **effacé** ou **conservé jusqu'au JJ.MM.AAAA (base légale)** selon `duree_conservation` (point de départ : date du document ou fin de la relation, celle-ci valant la date d'effacement si la relation court encore) ; journal pseudonymisé. L'exécution (motif et case de confirmation obligatoires) tient dans une transaction : rapport créé, lignes supprimées, documents hors conservation supprimés (fichiers effacés du stockage après validation), documents conservés renommés `document-conserve-<catégorie>-NN` et datés de leur échéance, fiche réduite à « Client effacé Z-000123 » (statut `efface`, relations d'entité closes), puis **pseudonymisation du journal** par la fonction SQL `app_pseudonymiser_journal_client` (`SECURITY DEFINER`, permission vérifiée ; `avant` / `apres` remplacés par leur empreinte SHA-256, événements conservés ; le rôle applicatif n'a toujours aucun droit `UPDATE` sur le journal). Si une conservation court encore, l'effacement est `partiel` et une tâche de purge est créée pour l'administrateur à la première échéance. Le rapport (`effacement_client.rapport`) est affiché sur le dossier et dans l'historique des effacements.
- **Durées de conservation** (`/administration/conservation`, `nlpd.effacer`) : durée en mois, point de départ et base légale par catégorie, valeurs par défaut de Q15 chargées par le seed, modifications journalisées et appliquées immédiatement aux aperçus.

### Administration des collaborateurs

`/administration/utilisateurs` (permission `utilisateur.gerer`, rôle administrateur) liste les comptes et ouvre la fiche d'un collaborateur : rôle, activation, et **permissions individuelles** (table `permission_utilisateur`, motif obligatoire, auteur et date conservés). Un administrateur ne peut ni se désactiver ni se retirer son rôle ; les permissions nLPD ne s'accordent pas individuellement (Q18) ; une permission déjà portée par le rôle est refusée. Les règles sont dans `src/lib/administration/regles.ts` (testées unitairement) ; chaque octroi et retrait est journalisé par trigger. Une règle ESLint locale impose `withAuthz` ou `withServiceToken` sur toute route API (liste blanche : `/api/auth`, `/api/health`).

## Mise en page et navigation

Toutes les pages connectées vivent sous `src/app/(app)/` et partagent `layout.tsx` : menu latéral (`src/components/layout/menu-lateral.tsx`, version mobile dans un panneau), en-tête avec badges d'entités, nom, rôle et déconnexion. Le menu est **dérivé des permissions** (`src/components/layout/navigation.ts`) : une entrée par entité accessible, puis « Journal d'audit » et « Administration » selon le rôle. Les pages d'erreur (`not-found.tsx`, `error.tsx`, `global-error.tsx`, `/acces-refuse`) sont en français.

Accessibilité : lien d'évitement, `aria-current`, menu mobile au clavier, analyse axe-core (WCAG 2.1 AA) dans `tests/e2e/accessibilite.spec.ts`.

## Envoi d'e-mails

Aucun e-mail n'est envoyé en phase 1 (Q13), mais l'emplacement est livré : `src/lib/courriel/` expose une interface `Courriel` (`envoyer({ a, sujet, texte, html? })`) et une fabrique `courriel()` qui choisit l'implémentation selon `COURRIEL_FOURNISSEUR` :

- `journal` (défaut) : rien n'est envoyé ; une ligne de log indique destinataires, sujet et taille du message, jamais son contenu ;
- `fichier` (développement et tests de bout en bout, interdit en production) : chaque message est écrit en JSON dans `COURRIEL_DOSSIER` (`./courriels-dev`, ignoré par git). C'est là qu'on ouvre un lien d'invitation ou de réinitialisation tant que la boîte d'envoi n'existe pas (Q30) ;
- `microsoft-graph` : envoi depuis une boîte Microsoft 365 dédiée (`COURRIEL_EXPEDITEUR`) avec une application Entra ID en `client_credentials` (permission d'application `Mail.Send`, à restreindre à cette boîte par une _application access policy_ Exchange). Variables `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` ; `src/env.ts` refuse de démarrer si l'une manque.

Pour activer l'envoi : créer la boîte partagée, enregistrer l'application dans Entra ID (secret dans les variables d'environnement, jamais dans le dépôt), poser les cinq variables, redéployer. Les messages transitent alors par Microsoft 365 (tenant du groupe) : à inscrire dans le registre des traitements. Les appels à `courriel().envoyer()` viendront des fonctionnalités qui en auront besoin (rappels de tâches, notifications).

## Compte local (e-mail, mot de passe et double authentification)

Étape 0.8 du lot 0 (GU-3, GU-6). Une adresse des domaines du tenant (`AUTH_DOMAINES_MICROSOFT`, ex. `groupe-z.ch`) se connecte avec Microsoft ; toute autre adresse reçoit un **compte local**. La méthode est fixée à la création et ne change plus.

- **Création** : l'administrateur crée le compte (Administration › Collaborateurs) ; une invitation valable 72 heures part par e-mail. La fiche affiche l'état du compte et propose « Renvoyer l'invitation » ou « Réinitialiser l'accès » (retire mot de passe, double authentification et sessions, puis renvoie une invitation).
- **Activation** : le lien ouvre `/activer`, où la personne choisit son mot de passe (12 caractères au moins, refus des mots de passe connus comme compromis : API Have I Been Pwned en k-anonymat, désactivable par `AUTH_VERIFIER_FUITES=false`).
- **Première connexion** : la double authentification (application TOTP, 10 codes de secours) est obligatoire avant tout accès ; la session n'a aucun droit d'ici là.
- **Connexions suivantes** : mot de passe, puis code (`/connexion/code`). Cinq mots de passe faux en quinze minutes bloquent l'adresse quinze minutes ; cinq codes faux bloquent le compte quinze minutes. Chaque connexion et chaque échec sont journalisés.
- **Mot de passe oublié** et **Mon compte** (changement de mot de passe, autres sessions fermées).

En développement, `COURRIEL_FOURNISSEUR=fichier` écrit l'invitation dans `./courriels-dev`. En production, l'envoi réel attend la boîte Microsoft Graph (Q30) : sans elle, aucun compte local ne peut être activé.

## API interne pour Windmill

Les routes `src/app/api/integration/*` sont réservées aux automatisations Windmill et protégées par `withServiceToken()` (`src/lib/integration`) : jeton porteur `Authorization: Bearer <INTEGRATION_SERVICE_TOKEN>`, comparaison en temps constant, rotation possible via `INTEGRATION_SERVICE_TOKEN_PRECEDENT`, limitation de débit par IP (`INTEGRATION_LIMITE_PAR_MINUTE`). Chaque refus (401, 429, 503) est journalisé avec l'acteur `service`.

```bash
curl -H "Authorization: Bearer $INTEGRATION_SERVICE_TOKEN" http://localhost:3000/api/integration/health
```

Réponse : `{ "statut": "ok", "version": "…", "environnement": "development", "horodatage": "…", "base": "ok", "jeton": "courant" }`.

Rotation du jeton : copier l'ancien dans `INTEGRATION_SERVICE_TOKEN_PRECEDENT`, poser le nouveau dans `INTEGRATION_SERVICE_TOKEN`, redéployer, basculer Windmill, vérifier que `jeton` vaut `courant`, puis retirer la variable `…_PRECEDENT`.

La sonde publique `/api/health` (sans jeton) ne révèle que `{ "statut": "ok" }`.

### Événements métier et moteur de règles (phase 3)

`POST /api/integration/evenements` reçoit un événement ou une liste (100 au plus) depuis un système maître. Le client est désigné par `numeroGroupe` ou par un identifiant externe de la fiche (`{ "systeme": "abacus", "identifiant": "…" }`) ; `source` vaut `abacus`, `brokinsoft`, `odoo` ou `zammad` ; `cleExterne` rend l'envoi idempotent (un événement déjà connu est renvoyé `doublon`, jamais rejoué) ; `donnees` suit le schéma du type (`src/lib/regles/evenements.ts`, dates `JJ.MM.AAAA` ou `AAAA-MM-JJ`). Chaque événement nouveau est traité tout de suite ; la réponse contient le bilan par règle.

```bash
curl -X POST -H "Authorization: Bearer $INTEGRATION_SERVICE_TOKEN" -H "Content-Type: application/json" \
  -d '{"type":"salarie_entree","client":{"numeroGroupe":"Z-000012"},"source":"abacus","cleExterne":"paie:2026-11:42","donnees":{"nom":"Anna Exemple","dateEntree":"20.11.2026","nombreSalariesApres":1},"survenuLe":"2026-11-20"}' \
  http://localhost:3000/api/integration/evenements
```

Réponse : `{ "recus": 1, "crees": 1, "doublons": 0, "clientsInconnus": 0, "resultats": [{ "cleExterne": "…", "statut": "cree", "evenementId": "…", "bilan": { "statut": "traite", "declenchements": [{ "regle": "premier_salarie_assurances", "statut": "cree" }, …] } }] }` ; 400 (`corps_invalide`, `donnees_invalides`, `cle_externe_dupliquee`, avec `details` par champ), 404 si aucun client n'est reconnu.

`POST /api/integration/regles/executer` (corps facultatif `{ "limite": 100 }`) reprend les événements `a_traiter` et `erreur`, les plus anciens d'abord : c'est l'appel d'un planning Windmill. `GET /api/cron/regles` fait le même travail pour le planificateur Vercel (`vercel.json`, toutes les 10 minutes, en-tête `Authorization: Bearer <CRON_SECRET>` posé par Vercel ; sans la variable, 503 ; les refus sont journalisés sous l'acteur `systeme` « moteur-regles »). Le plan Hobby de Vercel limite les crons à une exécution par jour : en test, préférer le planning Windmill. Les événements du seed restent `a_traiter` jusqu'au premier passage.

`GET /api/integration/ordres?statut=en_attente` (aussi `systeme`, `limite` ≤ 500) renvoie les ordres externes à exécuter : `{ "total", "ordres": [{ "id", "systeme", "type", "statut", "tentatives", "client": { "id", "numeroGroupe", "nom" }, "entite", "approuveLe", "approuvePar", "chargeUtile": { "version": 1, "systeme", "type", "client": { …, "identifiantAbacus" }, "donnees", "element" }, "reponse", "windmillJobId", "confirmeLe", "elements" }] }`. Le script Windmill `abacus/ecrire.ts` (phase 2 reportée, Q34) écrit dans Abacus avec un utilisateur de service distinct de celui de lecture, puis répond par `PATCH /api/integration/ordres/[id]` : `{ "statut": "pris_en_charge", "windmillJobId" }` (compte une tentative), `{ "statut": "confirme", "identifiant": "…" }` (identifiant créé dans le système maître, `details` facultatif) ou `{ "statut": "echec", "message": "…" }` (l'élément revient dans la file de validation avec ce message). Réponses : 200 avec `{ id, statut, tentatives }`, 400 `corps_invalide` (avec `details`), 404 `introuvable`, 409 `transition_interdite` (confirmé et échec sont terminaux).

```bash
curl -X PATCH -H "Authorization: Bearer $INTEGRATION_SERVICE_TOKEN" -H "Content-Type: application/json" \
  -d '{"statut":"confirme","identifiant":"P-2026-0042","windmillJobId":"0193…"}' \
  http://localhost:3000/api/integration/ordres/<id>
```

`POST /api/integration/relances/envoyer` (corps facultatif `{ "limite": 100 }`) envoie les relances d'échéances dues ; `GET /api/cron/relances` fait de même pour le planificateur Vercel (chaque matin à 05:00 UTC, acteur `systeme` « relances »). Réponse : `{ dues, envoyees, echecs }`.

## Tests

```bash
npm test                 # unitaires
npm run test:integration # base groupez_test (RLS, audit, droits SQL)
npm run build && npm run test:e2e   # Playwright : serveur OIDC fictif + application sur le port 3100
```

Dans l'environnement cloud de développement, préciser le navigateur : `PW_CHROMIUM=/opt/pw-browsers/chromium npm run test:e2e`.

## Déploiement

### Intégration continue

`.github/workflows/ci.yml` tourne sur chaque branche : gitleaks, `npm run check`, tests unitaires, tests d'intégration (PostgreSQL 16 de service, rôles créés par `docker/init-roles.sql`), build, tests Playwright, `npm run audit:prod` (dépendances de production, exceptions justifiées dans `audit-ci.jsonc`), construction et démarrage de l'image Docker.

### Image Docker (hébergement suisse)

```bash
docker build -f docker/Dockerfile -t groupez-webapp .
```

Déploiement auto-hébergé : `docker/compose.test.yml` (avec une base locale) et `docker/compose.prod.yml` (base PostgreSQL gérée, externe). Les variables viennent d'un fichier `--env-file` hors dépôt. Le service `migrations` applique les migrations avant le démarrage de l'application. Un reverse proxy TLS doit transmettre `X-Forwarded-For`.

### Environnement de test provisoire : Supabase (Zurich) + Vercel (Francfort)

Un commit sur `main` se déploie seul une fois la variable de dépôt `DEPLOIEMENT_TEST_ACTIF` à `true`. Mise en place, une seule fois :

1. **Supabase** : créer un projet dans la région `eu-central-2` (Zurich). Dans l'éditeur SQL, créer les deux rôles avec des mots de passe forts (adapter `docker/init-roles.sql` : rôles seulement, pas les `CREATE DATABASE`), puis `GRANT ALL ON DATABASE postgres TO groupez_migrator` et `GRANT groupez_migrator TO postgres` ; `ALTER SCHEMA public OWNER TO groupez_migrator`. Noter l'URL de connexion **directe** (port 5432) pour `groupez_migrator` et l'URL du **pooler** (port 6543, mode transaction) pour `groupez_app`. Dans **Storage**, créer un bucket privé `documents`, activer l'accès S3 (Settings → Storage → S3 connection) et générer une paire de clés d'accès.
2. **Vercel** : créer le projet (framework Next.js, racine du dépôt, région `fra1` via `vercel.json`), sans connecter le dépôt Git (la CI déploie). Variables d'environnement du projet : `APP_ENV=test`, `APP_URL`, `DATABASE_URL` (pooler, `groupez_app`), `AUTH_SECRET`, `AUTH_OIDC_FOURNISSEUR=entra`, `ENTRA_*`, `INTEGRATION_SERVICE_TOKEN`, `AUTH_MFA_EXIGER=true`. Documents : `DOCUMENTS_STOCKAGE=s3`, `S3_ENDPOINT` (`https://<ref>.storage.supabase.co/storage/v1/s3`), `S3_REGION=eu-central-2`, `S3_BUCKET=documents`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (Vercel n'a pas de disque persistant).
3. **GitHub** : environnement `test` avec les secrets `TEST_DATABASE_URL_MIGRATION`, `TEST_INTEGRATION_SERVICE_TOKEN`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_TEST` ; variable de dépôt `DEPLOIEMENT_TEST_ACTIF=true`.
4. **Entra ID** : ajouter `https://<domaine-test>/api/auth/callback/microsoft-entra-id` aux URI de redirection de l'application.

`deploy-test.yml` applique alors les migrations, charge les données fictives, déploie et vérifie `/api/health` et `/api/integration/health`. Il se lance aussi à la main (Actions → Déploiement test → Run workflow).

## Documentation

- `docs/plans/` : plan de chaque phase
- `docs/recette/` : recette de chaque phase, critère par critère
- `docs/rapports/` : rapport de fin de phase (livré, comment tester, points ouverts)
- `docs/decisions.md` : choix techniques et leurs raisons
- `docs/questions.md` : questions ouvertes et réponses
- `docs/idees.md` : idées hors périmètre
- `evolutions/` : idées d'évolution détaillées, une fiche par idée, pas encore décidées
- `docs/esquisses/` : esquisses d'écrans
