# Décisions techniques

Chaque entrée : date, décision, raison, alternatives écartées.

## 08.12.2026 — Next.js 16 sans Cache Components

**Décision :** `cacheComponents: false`, rendu dynamique classique.
**Raison :** l'application est entièrement authentifiée ; chaque page dépend de la session, du cloisonnement par entité et doit journaliser ses lectures. Un rendu statique partiel n'apporte rien ici et introduit des contraintes (Suspense obligatoire autour de toute lecture de cookie, directives `use cache`) qui compliquent la sécurité.
**Écarté :** Cache Components activé (défaut de create-next-app).

## 08.12.2026 — Polices système, pas de Google Fonts

**Décision :** pile de polices système dans `globals.css`.
**Raison :** aucun appel réseau vers Google au build ni à l'exécution ; build reproductible hors ligne et en CI restreinte.
**Écarté :** `next/font/google` (Geist) ajouté par shadcn.

## 08.12.2026 — shadcn/ui sur base Radix, préréglage Nova

**Décision :** `components.json` avec `style: radix-nova`, variables CSS, icônes lucide. La couleur primaire est le vert-bleu des actions principales ; les couleurs d'entité sont des jetons dédiés (`--color-courtage`, `--color-fiduciaire`, `--color-informatique`).
**Raison :** imposé par les instructions ; Radix pour l'accessibilité des primitives.

## 08.12.2026 — TypeScript 5.9 strict, Prisma 7, ESLint 10

**Décision :** TypeScript 5.9 avec `noUncheckedIndexedAccess`, Prisma 7 stable, ESLint 10 en flat config.
**Raison :** TypeScript 7 et Prisma 8 ne sont pas encore stables ; on ne pose pas un socle de production sur des release candidates.

## 08.12.2026 — eslint-plugin-jsx-a11y via eslint-config-next

**Décision :** on durcit les règles jsx-a11y fournies par `eslint-config-next` (warn → error) au lieu d'installer le plugin séparément.
**Raison :** la version publiée du plugin ne déclare pas ESLint 10 en pair dependency ; eslint-config-next l'embarque dans une version compatible.

## 08.12.2026 — Hébergement provisoire Supabase + Vercel

**Décision :** environnement de test sur Supabase (PostgreSQL, région Zurich `eu-central-2`) et Vercel (fonctions en région Francfort `fra1`). Le Dockerfile reste livré pour un hébergeur suisse ultérieur.
**Raison :** choix du client « pour l'instant ». Les deux régions respectent la contrainte Suisse ou UE ; aucune donnée réelle n'y transite en phase 0.

## 08.12.2026 — Deux rôles PostgreSQL, RLS sans FORCE

**Décision :** `groupez_migrator` (propriétaire, migrations et seed) et `groupez_app` (exécution, `NOBYPASSRLS`). Les politiques RLS ne sont pas forcées sur le propriétaire.
**Raison :** le propriétaire ne sert jamais à l'application ; forcer RLS sur lui obligerait à écrire des politiques pour les migrations et le seed sans gain de sécurité. Le rôle applicatif, lui, ne peut pas contourner RLS.
**Écarté :** un seul rôle avec `FORCE ROW LEVEL SECURITY`.

## 08.12.2026 — Contexte d'accès par `SET LOCAL` dans chaque transaction

**Décision :** `dbPour(ctx)` enveloppe chaque opération Prisma dans une transaction `[set_config(app.*), opération]` ; `transactionPour(ctx, fn)` fait de même pour une transaction interactive. Sans contexte, les politiques RLS refusent tout.
**Raison :** compatible avec un pooler en mode transaction (Supabase Supavisor) ; impossible d'oublier le contexte puisque le client brut est interdit par ESLint hors de `src/lib/db`.
**Écarté :** une connexion par utilisateur (`SET ROLE`), inadaptée au pooling.

## 08.12.2026 — Le journal d'audit est en ajout seul pour l'application

**Décision :** le rôle `groupez_app` n'a que `SELECT, INSERT` sur `journal_audit`.
**Raison :** un journal modifiable par l'application qui l'alimente n'a pas de valeur probante.

## 08.12.2026 — Le cloisonnement découle du rôle (table `role_entite`)

**Décision :** les entités accessibles à un utilisateur sont celles de son rôle (`role_entite`), chargées à l'ouverture de session et posées dans `app.entites`. `Affectation` reste le lien collaborateur × client × entité prévu par le modèle.
**Raison :** une seule source pour le cloisonnement, lisible en SQL comme en TypeScript ; pas de table d'appartenance redondante.

## 08.12.2026 — Politiques RLS en fonctions SQL `STABLE`, une `SECURITY DEFINER`

**Décision :** les politiques appellent des fonctions `app_*()` qui lisent `current_setting('app.*')`. `app_partage_entite_avec()` est `SECURITY DEFINER` avec `search_path` fixé.
**Raison :** lisibilité et réutilisation des politiques ; la fonction qui lit `utilisateur` depuis la politique de `utilisateur` déclencherait sinon une récursion infinie (erreur `stack depth limit exceeded`, constatée en test).
**Écarté :** dupliquer la logique dans chaque politique.

## 08.12.2026 — Audit des modifications par triggers PostgreSQL, lectures par l'application

**Décision :** un trigger `AFTER INSERT/UPDATE/DELETE` sur chaque table métier écrit dans `journal_audit` (état avant/après, acteur, requête lus dans `app.*`). Les lectures de fiche et les événements de session passent par `src/lib/audit`.
**Raison :** atomique avec la modification, impossible à oublier, valable pour du SQL direct et pour Windmill ; un hook Prisma ne couvre ni les requêtes brutes ni les écritures hors ORM, et ne peut pas lire l'état avant de façon atomique dans un pool en mode transaction.
**Point d'attention :** les futures tables à sensibilité santé, salaire ou fiscal devront masquer ces colonnes dans `avant`/`apres` (à traiter dans la migration qui les crée).
**Écarté :** extension Prisma `$allOperations` pour l'audit.

## 08.12.2026 — better-auth : tables `auth_*` séparées, liées à `Utilisateur` par l'identifiant

**Décision :** better-auth gère ses propres tables (`auth_user`, `auth_session`, `auth_account`, `auth_verification`), sans RLS ni trigger d'audit. `auth_user.id = utilisateur.id` : au premier SSO, si un collaborateur du même e-mail existe déjà (créé par un administrateur), le compte reprend son identifiant ; sinon une fiche inactive et sans rôle est créée.
**Raison :** séparer l'authentification (bibliothèque) du modèle métier (notre responsabilité) ; aucun écran d'administration en phase 0, donc l'arrivée « inactif jusqu'à activation » protège par défaut.
**Écarté :** faire de `Utilisateur` la table utilisateur de better-auth (couplage des colonnes au schéma de la bibliothèque).

## 08.12.2026 — Vérification MFA par la revendication `amr`

**Décision :** `user.validateUserInfo` refuse toute création, liaison ou connexion dont le jeton ne contient pas une méthode forte (`mfa`, `ngcmfa`, `fido`). Refus journalisé `connexion_refusee`, page d'erreur en français. `AUTH_MFA_EXIGER=false` ne doit servir qu'à un diagnostic documenté.
**Raison :** la MFA est imposée par Entra (accès conditionnel) ; la web-app ne fait pas confiance à la configuration du tenant et exige la preuve dans le jeton.
**Point ouvert :** s'assurer que l'application Entra émet `amr` (jeton v1 ou revendication optionnelle), voir docs/questions.md Q9.

## 08.12.2026 — Serveur OIDC fictif pour le développement et les tests

**Décision :** `oauth2-mock-server` (découverte, JWKS, PKCE, nonce, id_token signé) avec des comptes fictifs alignés sur le seed, piloté par une route `/_connexion-sous`. Interdit si `APP_ENV=production` (validation au démarrage).
**Raison :** tests Playwright reproductibles sans tenant Entra ni comptes réels ; le même code de connexion sert en test et en production, seule la découverte change.

## 08.12.2026 — Sessions : 8 h glissantes, 12 h absolues, en base

**Décision :** sessions better-auth en base (révocables), rafraîchies toutes les 30 min, expirant après 8 h d'inactivité ; `getSession()` révoque toute session créée depuis plus de 12 h. Jetons OAuth chiffrés en base.
**Raison :** compromis entre confort (journée de travail) et exposition d'une session volée.

## 08.12.2026 — `output: standalone` réservé à l'image Docker

**Décision :** activé uniquement avec `BUILD_STANDALONE=1`.
**Raison :** `next start` (Vercel, tests e2e) ne fonctionne pas avec le mode standalone.

## 08.12.2026 — Un seul module `authz`, décideur pur, enveloppes par type de point d'entrée

**Décision :** `src/lib/authz` expose `decider()` (fonction pure, matrice rôle → permissions + entités du rôle), puis `exiger()` pour les pages, `avecAutorisation()` pour les Server Actions et `withAuthz()` pour les Route Handlers. Tout refus est journalisé (`acces_refuse`) avant d'être signalé (redirection 403, exception ou réponse JSON 403). Une règle ESLint locale (`regles-eslint/route-protegee.mjs`) refuse toute route API qui n'importe ni `withAuthz` ni `withServiceToken`.
**Raison :** une seule source de vérité testable unitairement ; l'oubli de protection devient une erreur de lint, pas un incident. RLS reste la seconde barrière en base.
**Écarté :** vérifications dispersées dans les pages ; bibliothèque d'autorisation externe (CASL) jugée surdimensionnée pour six rôles.

## 08.12.2026 — CSP avec nonce pour les scripts, styles inline tolérés

**Décision :** `src/proxy.ts` pose une CSP par requête : `script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'self' 'unsafe-inline'`, `frame-ancestors 'none'`, `form-action 'self' https://login.microsoftonline.com`.
**Raison :** les attributs `style` rendus côté serveur par React et Radix seraient bloqués par un `style-src` strict ; autoriser les styles inline n'ouvre pas d'exécution de code, contrairement aux scripts, qui restent strictement nonce-és.

## 08.12.2026 — Mise en page commune : menu construit depuis la matrice d'autorisation

**Décision :** `src/components/layout/navigation.ts` construit le menu latéral à partir du décideur `authz` (une entrée par entité accessible, « Journal d'audit » si `audit.lire_tout`, « Administration » si `utilisateur.gerer`). Le menu n'est jamais écrit à la main par rôle. Chaque entité porte sa couleur (bleu courtage, orange fiduciaire, violet informatique) en bordure et en badge dans l'en-tête, jamais la couleur seule : le libellé est toujours présent.
**Raison :** un menu dérivé des permissions ne peut pas diverger de ce que le serveur autorise ; un écran caché mais accessible (ou l'inverse) devient impossible. Les volets d'entité sont de simples pages protégées par `exiger()` : le menu est un confort, pas une sécurité.

## 08.12.2026 — Accessibilité WCAG 2.1 AA vérifiée automatiquement

**Décision :** `@axe-core/playwright` analyse les écrans de la phase 0 (connexion, accueil, volet d'entité, 403) avec les règles WCAG 2 A/AA et 2.1 A/AA ; toute violation fait échouer la suite e2e. Lien d'évitement « Aller au contenu » premier élément focalisable, `aria-current="page"` sur l'entrée active, menu mobile dans un `dialog` Radix utilisable au clavier, règles `jsx-a11y` en erreur au lint.
**Raison :** l'exigence AA de l'instruction permanente se vérifie à chaque commit plutôt qu'à la recette ; l'analyse automatique ne couvre pas tout (contraste des couleurs d'entité vérifié à la main, ordre de lecture), elle fixe un plancher.

## 08.12.2026 — API interne Windmill : jeton de service porteur, rotation à deux jetons

**Décision :** les routes `/api/integration/*` sont enveloppées par `withServiceToken()` (`src/lib/integration`). Le jeton (`Authorization: Bearer …`, ≥ 32 caractères, variable `INTEGRATION_SERVICE_TOKEN`) est comparé en temps constant sur empreinte SHA-256. Un second jeton (`INTEGRATION_SERVICE_TOKEN_PRECEDENT`) reste accepté pendant une rotation ; la réponse de santé indique quelle génération a servi, pour vérifier la bascule avant de retirer l'ancien. Les cookies de session sont ignorés sur ces routes. Tout refus est journalisé avec l'acteur `service` « windmill ». Sans jeton configuré, les routes répondent 503.
**Raison :** un seul appelant (Windmill) et un canal serveur-à-serveur : un jeton porteur suffit, un OAuth client-credentials ajouterait un fournisseur sans gain. La rotation à deux jetons évite toute coupure. La règle ESLint `groupez/route-protegee` impose `withServiceToken` ou `withAuthz` sur chaque route.
**Écarté :** mTLS (hébergement Vercel), signature HMAC des corps (à reconsidérer si Windmill envoie des écritures en phase 2 : horodatage + nonce contre le rejeu).

## 08.12.2026 — Limitation de débit en mémoire par instance, interface stable

**Décision :** `src/lib/securite/limiteur.ts` (fenêtre fixe par clé, en-têtes `RateLimit-*` et `Retry-After`) limite `/api/integration/*` par adresse IP (`INTEGRATION_LIMITE_PAR_MINUTE`, 120 par défaut). Les routes `/api/auth/*` sont limitées par better-auth (`AUTH_LIMITE_PAR_MINUTE`, 30 requêtes / 60 s par défaut ; la suite e2e, qui enchaîne toutes ses connexions depuis une seule adresse, relève le seuil dans `.env.test`). Le dépassement est journalisé (`debit_depasse`).
**Raison :** en phase 0 un compteur par instance suffit ; il protège déjà d'un script emballé ou d'une force brute sur le jeton. Sur Vercel, chaque instance compte séparément : la protection reste par instance.
**Ouvert :** le portail client (phase 3) exige une limite partagée entre instances ; prévoir une table PostgreSQL ou Redis derrière la même interface `Limiteur`.

## 08.12.2026 — Données fictives déterministes, générateur pur séparé du seed

**Décision :** `prisma/donnees-fictives.ts` génère collaborateurs, clients et affectations avec faker (`fr_CH`) et une graine fixe, sans toucher la base ; `prisma/seed.ts` les charge par upsert sur clé naturelle (e-mail, numéro groupe) et recalcule les affectations en bloc. Testé unitairement : reproductibilité, unicité des e-mails (domaine réservé `groupe-z.test`), cohérence rôle ↔ entité des affectations.
**Raison :** l'instruction permanente interdit toute donnée réelle hors production ; un jeu identique à chaque exécution rend les tests e2e et les démonstrations prévisibles, et le générateur pur se teste sans base. Les six comptes du serveur OIDC fictif restent fixes pour les tests.

## 08.12.2026 — Compte d'authentification et fiche Utilisateur : même identifiant, jamais vidés séparément

**Décision :** une fiche Utilisateur supprimée alors que le compte better-auth subsiste est recréée inactive et sans rôle à la connexion suivante (hook `session.create.after`) ; si l'e-mail existe déjà sous un autre identifiant, la connexion échoue avec une erreur explicite plutôt que de fusionner. Les outils de test vident toujours les tables `auth_*` avec les tables métier.
**Raison :** découvert en test : vider `utilisateur` sans `auth_user` laissait des comptes orphelins et toute connexion échouait. En production, le même cas survient si un administrateur supprime une fiche : la personne doit retomber sur « compte en attente », pas sur une erreur 500.

## 08.12.2026 — Une seule chaîne CI, déploiement de test conditionné par une variable de dépôt

**Décision :** `.github/workflows/ci.yml` tourne sur chaque branche : détection de secrets (gitleaks), lint + types + format, tests unitaires, tests d'intégration contre un PostgreSQL 16 de service (rôles créés par `docker/init-roles.sql`, comme en local), build, tests Playwright, audit des dépendances de production, construction de l'image Docker et démarrage de la sonde. Sur `main` seulement, et si la variable de dépôt `DEPLOIEMENT_TEST_ACTIF` vaut `true`, le workflow réutilisable `deploy-test.yml` applique les migrations sur la base de test (Supabase), charge les données fictives, déploie sur Vercel (`fra1`) et vérifie `/api/health` puis `/api/integration/health`.
**Raison :** la recette exige qu'un commit sur `main` se déploie seul ; la variable permet de garder la chaîne verte tant que les comptes Supabase et Vercel ne sont pas créés, puis d'activer le déploiement sans toucher au code. Les mêmes valeurs de développement (mots de passe des rôles, secret de test) servent en CI : elles sont publiques et sans usage réel.
**Écarté :** l'intégration Git native de Vercel (déploierait avant les tests et sans migrations) ; des migrations exécutées au démarrage du conteneur (une seule exécution contrôlée, par la CI, est plus sûre).

## 08.12.2026 — Image Docker : build avec variables factices, exécution sans privilège

**Décision :** `docker/Dockerfile` en trois étapes (dépendances, build `standalone`, exécution `node:22-alpine` sous l'utilisateur `node`, `HEALTHCHECK` sur `/api/health`), plus une étape `migrateur` pour `prisma migrate deploy`. Le build reçoit des variables factices (base inexistante, secret sans usage) parce que `next build` évalue la validation zod de `src/env.ts` pour chaque route ; aucune n'entre dans le bundle, et toutes sont écrasées à l'exécution. `compose.test.yml` et `compose.prod.yml` décrivent un hébergement suisse auto-hébergé ; en production le conteneur est en lecture seule, sans nouveaux privilèges.
**Raison :** l'hébergement cible est suisse (instruction permanente) ; Vercel + Supabase ne sont que la solution provisoire validée pour la phase 0. L'image Docker est construite et démarrée à chaque CI pour rester prête.

## 08.12.2026 — Fiche client unique pour le groupe, données d'entité cloisonnées

**Décision :** la fiche `client` et ses satellites (affectations par entité, liens, identifiants externes, consentements, durées de conservation, effacements) sont des **données groupe** : lisibles par tout collaborateur ayant accès à au moins une entité (`app_peut_lire_client()`), modifiables avec `client.ecrire`. Les activités, tâches et documents sont des **données d'entité** : chaque ligne porte un `entite_id` et n'est visible que depuis cette entité (`app_ligne_entite_visible()`), une tâche l'étant aussi pour son responsable et son auteur.
**Raison :** la phase 1 vise « une fiche unique pour le groupe » tout en gardant le cloisonnement de la phase 0 : ce que la fiduciaire écrit sur un client (activités, documents comptables) ne doit pas apparaître au courtage. La frontière se lit dans le schéma : si une table a un `entite_id` obligatoire ou nullable, elle est cloisonnée.
**Écarté :** une fiche par entité fusionnée à l'affichage (doublons, synchronisation), un cloisonnement par affectation nominative (un collègue absent rendrait le client invisible).

## 08.12.2026 — Les permissions effectives descendent dans la base (`app.permissions`)

**Décision :** `permissionsEffectives()` (rôle + permissions individuelles) est posée sur chaque transaction dans `app.permissions`. Les politiques RLS appellent `app_a_permission('sensibilite.salaire.lire')`, `app_est_nlpd()` etc. : un document `salaire` est invisible en base pour qui n'a pas la permission, même via SQL direct. Si le contexte ne porte pas de permissions (tâches internes, hook de session), la matrice du rôle seule s'applique.
**Raison :** recette phase 1 : « un document salaire n'est visible que par un utilisateur qui a la permission dédiée ». Le contrôle applicatif seul ne suffit pas à la démontrer ; la base doit refuser. La répartition validée (Q14) : santé pour les courtiers, salaire et fiscal pour la fiduciaire, rien pour direction, back-office et administration sans permission individuelle.

## 08.12.2026 — Consentement signé sur papier, statut tenu dans l'application

**Décision :** pas de signature électronique en phase 1 (Q11). Le texte de consentement est versionné (`texte_consentement`, code + version, empreinte stockée sur chaque `consentement`), imprimable en PDF ; le collaborateur enregistre le statut (`a_signer`, `signe`, `refuse`, `revoque`) avec dates et motif, et peut rattacher le document scanné.
**Raison :** demande du client ; l'empreinte du texte garantit qu'on sait toujours quelle version a été signée, condition de la révocation et du droit d'accès nLPD. Le point d'intégration d'un prestataire de signature (phase ultérieure) est la transition `a_signer → signe`.

## 08.12.2026 — Export et effacement nLPD réservés au rôle administrateur

**Décision :** `nlpd.exporter` et `nlpd.effacer` ne sont portées que par le rôle `administrateur` (Q18), qui, pour cela, peut lire les fiches clients et leurs satellites mais ni les affectations ni les données d'entité, hors procédure d'effacement. Les durées de conservation (`duree_conservation`, par catégorie de document, point de départ fin de relation ou date du document) sont contrôlées avant tout effacement ; un rapport est conservé dans `effacement_client`.
**Raison :** opération rare, irréversible, soumise à des délais légaux (comptabilité 10 ans) : la concentrer sur un rôle technique évite les effacements par erreur, et le rapport prouve ce qui a été fait et ce qui a été retenu pour obligation légale.

## 08.12.2026 — Numéro IDE validé par chiffre de contrôle, recherche sans accents

**Décision :** `src/lib/clients/ide.ts` valide le format `CHE-123.456.789` et son chiffre de contrôle (modulo 11, pondérations 5-4-3-2-7-6-5-4) ; les données fictives produisent des IDE valides. Les extensions PostgreSQL `pg_trgm` et `unaccent` et la fonction immuable `app_normaliser()` permettent une recherche par nom tolérante aux accents et aux fautes, indexée (GIN trigramme).
**Raison :** le contrôle des doublons à la saisie (recette) exige qu'un IDE faux soit refusé avant la recherche, et qu'un « Muller » trouve « Müller ». Les deux extensions sont disponibles sur Supabase et sur un PostgreSQL auto-hébergé.

## 08.12.2026 — Migrations écrites par `prisma migrate diff`, puis complétées à la main

**Décision :** en environnement non interactif, `prisma migrate dev` refuse de créer une migration ; on génère le script avec `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, on y ajoute la partie SQL que Prisma ne décrit pas (politiques RLS, fonctions, triggers, extensions, index fonctionnels), puis `prisma migrate deploy`. Une migration qui ne change qu'une fonction (`20261208171500_audit_client_lien`) reste séparée plutôt que de réécrire une migration déjà appliquée.
**Raison :** la source de vérité du schéma reste `schema.prisma` ; le SQL manuel est relu dans le même fichier et testé par les tests d'intégration. Réécrire une migration appliquée casserait les bases de développement existantes.

## 08.12.2026 — Permissions individuelles par collaborateur, en plus du rôle

**Décision :** la table `permission_utilisateur` (collaborateur, permission, motif obligatoire, auteur, date) complète la matrice des rôles. `getSession()` la charge, `permissionsEffectives()` l'ajoute aux permissions du rôle, et le résultat descend dans `app.permissions` : la base applique la permission individuelle comme celle du rôle. Écran `/administration/utilisateurs` réservé à `utilisateur.gerer`. Règles : pas d'auto-désactivation ni d'auto-retrait du rôle administrateur ; pas de permission nLPD ni d'accès à une entité à l'unité ; une permission déjà dans le rôle est refusée (elle n'apporterait rien et brouillerait le journal).
**Raison :** demande du client (Q14, « comme Odoo ») : un remplacement ou un dossier particulier exige parfois d'ouvrir une donnée sensible à une personne précise, sans changer son rôle. Le motif obligatoire et la journalisation par trigger permettent de répondre à la question « qui a vu les salaires et pourquoi ». L'accès aux entités reste porté par le rôle : une entité supplémentaire se donne par changement de rôle (back-office, direction), pas par permission.
**Écarté :** des rôles personnalisés (explosion combinatoire, matrice illisible), une permission à durée limitée (à ajouter si le besoin se confirme : colonne `jusqua` et filtre dans `getSession()`, noté dans docs/idees.md).

## 08.12.2026 — Liste des clients : une seule zone de recherche, interprétée, filtrée en SQL

**Décision :** la liste n'a qu'un champ de recherche. L'application devine le type de saisie (n° groupe, IDE, e-mail, texte) et la base fait le reste : `app_normaliser()` (unaccent + lower) et l'opérateur de similarité `%` de `pg_trgm` sur le nom et la localité, tri par similarité quand on cherche un texte. Les filtres (entité, conseiller, statut) et la pagination sont dans l'URL. Les clients effacés (nLPD) n'apparaissent que si on les demande explicitement.
**Raison :** recette « ouvrir un client en moins de 3 minutes » : le collaborateur tape ce qu'il a sous la main sans choisir un champ. La recherche en SQL reste sous RLS (la requête brute passe par `transactionPour`), et l'index trigramme la garde rapide au-delà de quelques milliers de fiches.
**Écarté :** un moteur de recherche externe (une dépendance de plus, des données clients à répliquer), le filtrage côté client (impossible de paginer, données hors écran chargées pour rien).

## 08.12.2026 — Ouverture d'un client : validation serveur unique, doublons pendant la saisie, IDE bloquant

**Décision :** un seul schéma zod valide la saisie, côté serveur ; le formulaire (composant client contrôlé) n'ajoute que le confort HTML (`required`, types). Le contrôle des doublons est une Server Action appelée 400 ms après la dernière frappe, exécutée sous RLS : IDE identique → création bloquée ; e-mail identique, nom + date de naissance identiques (personnes) ou raison sociale similaire à 85 % (sociétés, comparées sans espaces ni ponctuation) → avertissement, création possible avec un motif journalisé dans `journal_audit` (`client_doublon_assume`). Le serveur refait le contrôle à la création. Le numéro groupe vient d'une séquence PostgreSQL. La création écrit en une transaction la fiche, ses entités, l'affectation du collaborateur (conseiller principal pour ses entités seulement), le consentement à signer et une activité.
**Raison :** recette « détecte un doublon volontaire » : un IDE est un identifiant officiel unique, le refuser est sans risque ; un e-mail ou un nom partagé peut être légitime (couple, holding), d'où l'avertissement avec motif. Le contrôle côté serveur seul garantit qu'un appel direct de l'action ne contourne rien. La séquence évite deux fiches au même numéro en cas d'ouvertures simultanées.
**Écarté :** la fusion de fiches existantes (docs/idees.md), un identifiant AVS pour les personnes (donnée sensible, hors besoin), la saisie de l'IDE obligatoire (associations et indépendants n'en ont pas toujours).

## 08.12.2026 — Fiche client : onglets dans l'URL, cloisonnement par la permission d'entité

**Décision :** la fiche est une page serveur ; l'onglet courant est un paramètre d'URL (`?onglet=`), les onglets sont des liens réels avec `aria-current`. Les onglets d'entité n'apparaissent que pour les entités de l'utilisateur, et leur ouverture directe passe par `exiger(permissionEntite(code))` : refus journalisé, redirection « accès refusé ». Les liens entre clients se saisissent par numéro groupe de l'autre fiche (visible sous RLS) et s'affichent dans les deux sens avec un libellé inverse ; les identifiants externes saisis à la main se distinguent de ceux qui viendront des synchronisations (`source`), seuls les premiers se suppriment depuis la fiche.
**Raison :** une URL par onglet se partage et se met en favori ; sans JavaScript la fiche reste utilisable ; le contrôle d'accès se fait là où la donnée est lue, pas dans un composant client. Le numéro groupe comme clé de lien évite un sélecteur de recherche supplémentaire tout en restant lisible (il figure dans la liste et l'en-tête).
**Écarté :** onglets JavaScript (Radix Tabs) avec chargement de toutes les sections d'un coup (données d'entité chargées inutilement, cloisonnement moins lisible).

## 08.12.2026 — Consentement papier : cycle de vie fermé, texte figé, PDF généré côté serveur

**Décision :** un consentement passe par `a_signer → signe | refuse` puis `signe → revoque` (motif obligatoire) ; un consentement refusé ou révoqué ne revient jamais en arrière, on en crée un nouveau. La ligne fige la version du texte et l'empreinte SHA-256 de son contenu au moment de la création ; une nouvelle version du texte signale « à renouveler » sans invalider l'ancien consentement. Le PDF est généré côté serveur (`@react-pdf/renderer`, polices intégrées) par une route `GET /api/clients/[id]/consentements/[consentementId]/pdf` enveloppée par `withAuthz("consentement.gerer")`, qui journalise la lecture et horodate la première impression. Les consentements sont une donnée de groupe : visibles de toutes les entités du client, modifiables par les rôles opérationnels (politique RLS `consentement.gerer`).
**Raison :** la preuve nLPD tient à la version signée, pas au texte courant ; un cycle sans retour arrière garde l'historique lisible et le journal d'audit suffisant. Générer le PDF au serveur évite toute dépendance au poste et permet de journaliser chaque impression comme une lecture. Le suffixe `.pdf` prévu dans le plan devient un segment `/pdf` : Next.js n'accepte pas un segment dynamique partiel (`[id].pdf`).
**Écarté :** une signature électronique (Q11, docs/idees.md), une mise en page HTML imprimée par le navigateur (rendu variable, pas d'empreinte), une table de « motifs de refus » (le refus n'a pas besoin de motif, la révocation oui).

## 08.12.2026 — Module courriel livré sans envoi, Microsoft Graph prêt à configurer

**Décision :** `src/lib/courriel` expose une interface unique `Courriel` et deux implémentations : `journal` (défaut : rien n'est envoyé, log sans le corps du message) et `microsoft-graph` (`client_credentials`, `Mail.Send` depuis une boîte dédiée). Le choix se fait par `COURRIEL_FOURNISSEUR` ; `src/env.ts` exige les variables Graph quand il est sélectionné.
**Raison :** Q13 veut la place pour l'envoi sans l'activer ; Microsoft 365 est déjà le tenant du groupe (SSO Entra), donc Graph évite un prestataire supplémentaire et un transfert hors du périmètre existant. L'implémentation est testée avec un `fetch` injecté, sans appel réseau.
**Écarté :** SMTP (identifiants de boîte en clair, MFA contournée), un prestataire d'envoi transactionnel (données client vers un tiers hors Suisse/UE sans accord écrit).

## 09.12.2026 — Tâches : statuts à transitions fermées, tri « échues d'abord », formulaires sans JavaScript

**Décision :** une tâche passe par `a_faire → en_cours | terminee | annulee`, `en_cours → terminee | annulee | a_faire`, et se réouvre depuis `terminee` ou `annulee` ; `terminee_le` est posé à la fin et effacé à la réouverture. « Mes tâches » trie les échues en premier, puis par échéance, priorité et ancienneté. Les boutons de transition sont des formulaires `POST` vers une Server Action commune aux deux écrans, avec un chemin de retour relatif validé (`schemaRetour`). Le responsable d'une tâche se choisit parmi les collaborateurs que RLS laisse voir (même entité, ou tous pour la direction) ; une activité ou une tâche d'entité ne peut viser qu'une entité de l'auteur, et la base le revérifie.
**Raison :** un cycle borné garde l'historique (journal d'audit par trigger) lisible et évite les états incohérents ; le tri « échues d'abord » est la demande du brief pour l'accueil ; les formulaires serveur restent accessibles au clavier et testables sans dépendre d'un état client. La saisie d'heure locale (`datetime-local`) est convertie en UTC côté serveur avec le fuseau Europe/Zurich, sans bibliothèque de dates.
**Écarté :** glisser-déposer entre colonnes (Kanban), édition en ligne des tâches (phase ultérieure, docs/idees.md), rappels par e-mail (module courriel inactif en phase 1).

## 09.12.2026 — Documents : type réel par signature binaire, stockage derrière une interface, S3 signé sans SDK, 404 pour l'invisible

**Décision :** un fichier déposé est accepté seulement si sa signature binaire correspond à son extension (PDF, JPEG, PNG, WebP, Office, texte, CSV ; 25 Mo au plus) ; la sensibilité ne descend jamais sous celle de la catégorie ; le fichier est écrit dans le stockage à l'intérieur de la transaction qui crée la ligne. Le stockage est une interface à deux implémentations (disque local, objet compatible S3) avec signature AWS SigV4 implémentée dans le projet (vérifiée contre les vecteurs de test AWS) plutôt qu'un SDK. `GET /api/documents/[id]` répond 404 pour un document invisible comme pour un identifiant inconnu, le refus étant journalisé ; l'aperçu se limite aux PDF et images, dans un cadre de même origine, avec une CSP `sandbox` sur la réponse.
**Raison :** l'extension et le type annoncé par le navigateur sont sous le contrôle de l'expéditeur ; la signature binaire ne l'est pas. Trois opérations S3 (PUT, GET, DELETE) sur des clés simples ne justifient pas une dépendance de plusieurs dizaines de paquets dans une application qui minimise sa surface (audit des dépendances en CI). Répondre 403 à un document d'une autre entité révélerait son existence ; 404 ne révèle rien et le journal garde la trace. Écrire le fichier dans la transaction évite les fichiers orphelins quand la base refuse (RLS) et les lignes sans fichier quand le stockage est indisponible.
**Écarté :** `@aws-sdk/client-s3` (surface, taille) ; URL signées directes vers le stockage (le téléchargement doit passer par l'application pour être journalisé et soumis à RLS) ; aperçu des documents Office (conversion serveur, docs/idees.md) ; suppression physique immédiate (purge différée par la procédure nLPD ou l'échéance de conservation).

## 09.12.2026 — nLPD : écran sous Administration, pseudonymisation du journal par fonction SQL, ZIP sans dépendance

**Décision :** l'export et l'effacement nLPD vivent sous `/administration/nlpd` (recherche par n° groupe) et non sous la fiche client, car l'administrateur, seul habilité (Q18), n'a pas `client.lire`. Le journal d'audit est pseudonymisé par une fonction `SECURITY DEFINER` qui vérifie `nlpd.effacer` dans le contexte, plutôt que par un `GRANT UPDATE` au rôle applicatif ; la fonction est appelée en fin de transaction puis une seconde fois après l'écriture du rapport, pour couvrir les lignes produites par l'effacement lui-même. Les fichiers des documents effacés sont supprimés du stockage après validation de la transaction. L'archive ZIP est écrite par le projet (« stored », CRC-32), sans bibliothèque.
**Raison :** garder le journal en ajout seul pour l'application est la garantie d'intégrité de la phase 0 ; une fonction ciblée (un client, une permission) la préserve. Supprimer les fichiers avant validation perdrait des documents si la base refusait la transaction. Un ZIP sans compression de PDF et de JSON courts ne justifie pas une dépendance ; `unzip -t` et un lecteur de test valident l'archive.
**Écarté :** effacement depuis la fiche (visible des métiers, qui ne peuvent pas l'exécuter) ; suppression physique du journal (perte de la preuve des accès, Q15) ; URL signée vers le stockage pour l'export (doit passer par l'application pour être journalisé) ; validation à deux personnes (refusée en Q18).

## 09.12.2026 — Derniers clients consultés tirés du journal ; requêtes SQL brutes sous contexte

**Décision :** l'accueil calcule « Derniers clients consultés » depuis `journal_audit` (lignes `lecture` / `client` de l'utilisateur) plutôt que depuis une table `consultation` dédiée. Par la même occasion, le client Prisma contextuel (`dbPour`) enveloppe désormais aussi `$queryRaw` / `$executeRaw` (et leurs variantes `Unsafe`) dans la transaction qui pose le contexte RLS, comme il le faisait déjà pour les opérations de modèle.
**Raison :** le journal existe déjà, est obligatoire (chaque ouverture de fiche y laisse une ligne) et est protégé par RLS (chacun ne lit que ses lignes) : une table de plus serait une seconde vérité à tenir à jour. Une requête brute hors contexte ne lève aucune erreur : RLS retourne simplement zéro ligne, ce qui est un piège silencieux ; un test d'intégration vérifie désormais que le contexte est posé.
**Écarté :** table `consultation` (doublon du journal) ; stockage côté navigateur (perdu entre postes, invisible aux tests) ; tri des tâches en SQL (la règle « échues en premier » vit déjà dans `trierTaches`, testée).

## 09.12.2026 — Phase 3 : les événements métier sont une donnée de la web-app, le moteur de règles aussi

**Contexte :** les intégrations (phase 2) sont reportées ; sept des douze règles de vente croisée dépendent d'événements de la paie Abacus, de Brokinsoft, d'Odoo ou de Zammad.
**Décision :** une table `evenement_metier` reçoit les événements de trois origines (la web-app elle-même, une saisie sur la fiche, la route `/api/integration/evenements` pour Windmill plus tard), chaque type ayant son schéma zod (`src/lib/regles/evenements.ts`). Le moteur de règles vit dans la web-app (acteur `systeme`, libellé `moteur-regles`) et ne sera qu'ordonnancé par Windmill à la reprise (Q33). Le catalogue des règles de départ (`src/lib/regles/catalogue.ts`, dix-sept lignes pour les douze règles du brief : les règles « entrée ou sortie », « souscrite ou renouvelée », « société ou mandat » et « matériel → courtage et fiduciaire » sont dédoublées pour garder une source, une cible et un type d'événement par règle) est chargé par le seed par code ; l'activation et les seuils réglés en production ne sont jamais écrasés par un nouveau seed.
**Cloisonnement :** un événement est visible par son entité source, et par une entité cible seulement quand une règle lui a créé quelque chose (`declenchement_regle.statut = cree`), via des fonctions `SECURITY DEFINER` qui évitent la récursion entre politiques. Les déclenchements ne sont écrits que par le moteur. Une opportunité est une donnée d'entité ; le collaborateur d'une autre entité qui la recommande peut la créer et la lire (l'écran ne lui montrera que le statut), jamais la modifier. L'administrateur règle le responsable par défaut de chaque entité (Q31).
**Conséquences :** la saisie manuelle d'un événement n'est permise qu'avec `source = saisie` (la base le vérifie) ; un événement reçu d'un système maître porte sa clé externe et ne se rejoue pas. Les contraintes SQL imposent un motif aux opportunités perdues et un résultat aux déclenchements « créés ».

## 09.12.2026 — Phase 3, étape 2 : moteur de règles pur, acteur système dans la requête, cron sous enveloppe

- **Évaluation pure, exécution à part.** `evaluer()` ne touche pas la base : elle reçoit la règle (paramètres en JSON validés par le schéma zod du code), l'événement et un contexte chargé avant (consentement, services actifs, événements antérieurs, jour courant). Chaque règle du catalogue est donc testable en isolation (48 cas unitaires) et l'écran des règles pourra simuler une règle sans rien écrire.
- **Ordre fixe et consentement d'abord.** Règle connue et paramètres valides, type d'événement attendu, consentement « partage intra-groupe » signé, puis condition. Sans consentement, le déclenchement est `ignore_sans_consentement` avant toute lecture des données : rien ne circule entre entités. Le consentement signé plus tard ne rejoue pas les événements passés (idée notée dans docs/idees.md).
- **L'acteur `systeme` « moteur-regles » est le seul auteur des déclenchements**, y compris dans une requête HTTP (saisie, API d'intégration, ouverture d'un client) : il tourne après le contrôle d'accès de la requête, hors de sa transaction, et le journal d'audit l'identifie. Le commentaire de `ContexteAcces` est mis à jour en ce sens. Une tâche automatique n'a pas d'auteur humain (`tache.cree_par_id` facultatif) mais porte `tache.declenchement_id` ; la contrainte `tache_origine_connue` exige l'un ou l'autre.
- **Destinataire : affectation, puis responsable par défaut, sinon erreur visible.** Conseiller principal du client dans l'entité cible, à défaut une autre affectation, à défaut `entite.responsable_defaut_id` (posé par le seed sur les comptes fictifs, à régler en production dans l'administration), sinon déclenchement `erreur` « aucun destinataire » que la reprise rejoue dès qu'un destinataire existe.
- **Une transaction par règle, jamais une par événement.** L'échec d'une règle (action indisponible, destinataire absent, violation de contrainte) est consigné et n'empêche pas les autres règles du même événement. L'événement est `erreur` si une règle a échoué ; la reprise supprime les déclenchements en erreur et réévalue ces règles seulement, les décisions définitives (créé, ignoré) restant uniques par (règle, événement).
- **Alerte = tâche haute échue le jour même.** Pas d'activité en plus : une activité exige un auteur humain et répéterait la tâche. Le titre commence par « Alerte », ce qui suffit aux écrans ; un type d'activité « alerte » reste possible plus tard.
- **Règle « prime facturée » livrée désactivée** (`activeParDefaut: false` dans le catalogue, respecté par le seed) tant que la file de validation n'existe pas ; activée trop tôt, elle produit un déclenchement en erreur explicite plutôt qu'une pièce perdue.
- **Cron Vercel sous `withCronSecret()`**, dans `src/lib/integration` à côté de `withServiceToken()`, avec la même comparaison en temps constant et la même journalisation des refus ; la règle ESLint `groupez/route-protegee` reconnaît cette enveloppe, pas de liste blanche. Windmill dispose de l'équivalent `POST /api/integration/regles/executer`.

## 09.12.2026 — Phase 3, étape 3 : saisie d'événement sans JavaScript, formulaires générés depuis les schémas

- **Le type d'événement est un paramètre d'URL, pas un état côté client.** Le formulaire « Signaler un événement » se fait en deux temps (choix du type par un formulaire GET, puis champs du type rendus par le serveur) : il fonctionne sans JavaScript, chaque étape a une URL partageable et le retour d'erreur renvoie sur le bon type. Le même choix vaut pour l'écran des règles.
- **Les champs des formulaires sont décrits à côté des schémas zod** (`CHAMPS_SAISIE` pour les événements, `champsParametres()` dérivé du schéma de chaque règle) et un test unitaire vérifie que la description et le schéma portent exactement les mêmes clés : un champ ajouté au schéma sans son libellé fait échouer la suite.
- **Un collaborateur ne signale que les événements produits par ses entités** (`typesSaisissablesPour`), contrôle applicatif doublé par la politique RLS d'insertion (`source = 'saisie'`, entité source autorisée, `evenement.saisir`). Les événements nés dans la web-app (société créée, mandat) ne se saisissent pas à la main.
- **Les compteurs de l'écran des règles sont ceux que RLS laisse voir** : un courtier compte les déclenchements vers le courtage, la direction tout. Pas de vue privilégiée : l'écran dit la vérité du point de vue de celui qui le lit.
- **Accès direct aux règles pour la direction et le back-office** par une entrée de menu « Règles d'automatisation », car l'index de l'administration reste réservé à `utilisateur.gerer`.

## 09.12.2026 — Phase 3, étape 4 : pipeline servi par le serveur, glisser-déposer en complément, recommandation réduite au statut

- **Le pipeline fonctionne entièrement sans JavaScript.** Colonnes, filtres (formulaire GET), création, menu « Déplacer vers » (un formulaire par transition) et réouverture sont rendus par le serveur ; le glisser-déposer (API HTML5 native, sans bibliothèque) n'est qu'un raccourci à la souris qui appelle la même Server Action, actif une fois le tableau hydraté (attribut `data-glisser`). Le clavier et le lecteur d'écran passent par le menu, ce que le test e2e exerce ; « Perdue » exige un motif et n'est donc accessible que par le menu.
- **Transitions fermées, fixées dans un module pur** (`src/lib/opportunites/regles.ts`) : un pas en avant, un pas en arrière, perte depuis tout statut ouvert, réouverture en « détectée », « signée » figée. L'application vérifie la transition ; la base garde la contrainte « perdue ⇒ motif ».
- **Une recommandation est une opportunité de l'entité cible, créée par un tiers.** Même table, même pipeline pour le destinataire ; le recommandant est désigné par `recommande_par_id` et la politique RLS lui laisse la lecture sans la modification. L'écran ne lui montre que client, entité, statut et date (`chargerMesRecommandations` ne sélectionne rien d'autre), et l'entité cible voit « Collaborateur d'une autre entité » faute de pouvoir lire son nom (RLS sur `utilisateur`). Le destinataire est choisi comme pour une règle (`trouverDestinataire`, affectation puis responsable par défaut) sous l'acteur système, puisque le recommandant ne voit pas les affectations de l'autre entité ; sans destinataire, la recommandation est refusée avec le message explicite plutôt que créée orpheline.
- **La signature peut faire passer la relation d'entité à « actif »** (`client_entite`, service ajouté, date du jour), avec la permission `client.ecrire` ; sans elle, le statut change et le message dit que le service n'a pas été ajouté. C'est ce passage qui émet enfin l'événement interne « nouveau mandat fiduciaire » (hors transaction, comme « société créée »), jusqu'ici sans émetteur.
- **Le pipeline ne montre que les entités du collaborateur**, même quand RLS lui laisse lire une opportunité qu'il a recommandée : la séparation « mon pipeline » / « mes recommandations » est applicative en plus d'être en base.
- **Écarté :** bibliothèque de glisser-déposer (poids, accessibilité à refaire) ; colonne « Perdue » déplaçable (le motif serait perdu) ; notification du recommandant à chaque changement de statut (idée notée).

## 09.12.2026 — Phase 3, étape 5 : relances calculées en pur, envoyées par un acteur système, pièces jointes depuis les documents

- **La planification des relances est une fonction pure** (`planifierRelances`, `recalculerRelances`) appliquée à la création, à la modification et par le seed : mêmes jours (J-30, J-10, J-3 client ; J-7, J collaborateur), mêmes règles (une relance passée n'est pas créée, une envoyée n'est jamais touchée, une annulée est réactivée si elle redevient voulue). Les tests unitaires fixent ces règles ; la base garantit l'unicité (échéance, destinataire, délai).
- **L'envoi est un traitement à part, sous l'acteur `systeme` « relances »**, par le cron Vercel ou Windmill, jamais dans une requête utilisateur : une relance par transaction, un échec consigné sur la relance (`message`, jamais le contenu du courriel) sans bloquer les autres, idempotent (une relance envoyée ne l'est plus). Le courriel passe par le module `Courriel` existant ; en l'absence de boîte (Q13/Q30), le fournisseur `journal` trace l'envoi sans l'effectuer, ce qui suffit aux tests.
- **La relance au collaborateur est une tâche**, pas un courriel : elle entre dans « Mes tâches » et sur la fiche, échue le jour J, haute ce jour-là, avec `tache.relance_id` (la contrainte « origine connue » accepte désormais humain, règle ou relance). Le client, lui, reçoit un courriel ; le portail prendra le relais au lot 3B (canal `portail`).
- **Le calendrier est une table HTML servie par le serveur** (une ligne par semaine, dates complètes pour les lecteurs d'écran), sans bibliothèque de calendrier ni JavaScript : navigable au clavier, imprimable, testable. La vue liste répond au besoin « que dois-je faire dans les prochaines semaines ».
- **Une pièce demandée se rattache à un document existant** de la fiche (même client, catégorie attendue, un document pour une seule demande) plutôt que d'ouvrir un second circuit de dépôt : le document garde ses règles de phase 1 (types vérifiés, sensibilité, RLS) et le dépôt par le client au lot 3B créera ce document puis le rattachera de la même manière.
- **Nouvelles permissions `echeance.gerer` et `piece.demander`** données aux rôles métier (et attribuables à l'unité), avec politiques RLS d'entité ; les relances suivent leur échéance via `app_echeance_autorisee()` (SECURITY DEFINER, comme pour les événements).
- **Écarté :** relance par SMS (service externe, souveraineté à vérifier) ; modèles de courriel modifiables par la direction (idée notée) ; échéances groupe sans entité (chaque échéance appartient à l'entité qui la suit).

## 09.12.2026 — Phase 3, étape 6 : file de validation livrée jusqu'à la porte d'Abacus, ordres figés, échec qui revient dans la file

- **Un seul schéma zod par type d'élément** (`SCHEMAS_DONNEES_ELEMENT`) lit la proposition d'une règle, la saisie manuelle et la correction du valideur ; les formulaires sont générés depuis une description des champs, comme pour les événements. Les données proposées ne sont jamais modifiées : la correction va dans `donnees_corrigees`, et le diff se recalcule à l'affichage (pas de colonne de diff à maintenir).
- **La charge utile d'un ordre est figée à la validation** (`charge_utile` : système, type, client avec son identifiant Abacus, données, élément d'origine, version du format). Windmill n'a rien à recalculer ni à relire dans la web-app : ce que le fiduciaire a validé est exactement ce qui part. Le valideur et l'horodatage sont sur l'ordre, pas seulement sur l'élément.
- **L'ordre appartient à l'acteur de service une fois créé** : la politique RLS n'autorise sa mise à jour qu'aux acteurs internes (service, système) ; le collaborateur l'insère (`approuve_par_id` = lui-même, statut `en_attente`) et le lit. Transitions fermées : en attente → pris en charge → confirmé | échec ; confirmé et échec sont terminaux (409 sinon). Un nouvel essai est une nouvelle validation, donc un nouvel ordre : l'historique des tentatives reste lisible.
- **Un échec ramène l'élément dans la file** (statut `a_traiter`, valideur effacé, message du système maître affiché) plutôt que de le laisser « validé » avec un ordre en échec : c'est la fiduciaire qui décide de corriger ou de rejeter. Une correction antérieure devient la proposition courante pour ne pas la perdre.
- **Les valeurs de salaire suivent la sensibilité « salaire »** jusque dans la politique RLS de la table (lecture et écriture) : un fiduciaire privé de cette permission ne voit pas ces éléments, même dans la file de son entité.
- **Adresse et débiteur Abacus se proposent depuis la fiche, pas depuis un formulaire** : la Server Action ne reçoit que le type ; les données viennent de la base (coordonnées de la fiche, identifiant Abacus connu) puis passent par la file comme tout le reste. Une proposition en attente du même type bloque la suivante.
- **La règle « prime facturée » est désormais active par défaut** : son action existait depuis l'étape 2 avec un déclenchement en erreur ; elle crée maintenant l'élément sans chercher de destinataire (la file est commune à l'entité cible). Le déclenchement garde `resultat_type = element_validation` et l'identifiant de l'élément.
- **Permissions** : `validation.traiter` au rôle fiduciaire, `sync.lire` à l'administrateur (plan §10), toutes deux attribuables à l'unité. L'écran des ordres vit sous `/validation/ordres` en attendant l'écran des synchronisations (phase 2).
- **Écarté :** écrire dans Abacus depuis la web-app (règle d'architecture : tout passe par Windmill) ; un ordre modifiable par le collaborateur après validation (annuler = laisser Windmill échouer ou rejeter à la prochaine itération) ; des types `doublon_probable` et `fusion` (phase 2, Q34).

## 09.12.2026 — Phase 3, étape 7 : potentiel groupe calculé en pur, pondérations dans un fichier de paramètres, filtre de liste en mémoire

- **Le score est une fonction pure** (`calculerPotentiel(profil, relations, opportunités)`) sans colonne en base ni tâche de recalcul : il se dérive des services actifs de `client_entite`, déjà chargés pour la liste et la fiche. Un score stocké aurait exigé une invalidation à chaque changement de relation, de forme juridique ou de pondération.
- **Les pondérations sont des données, pas du code** : une table société, une table personne physique et des ajustements par forme juridique (`src/lib/potentiel/parametres.ts`), avec quatre valeurs seulement (0, 0.25, 0.5, 1). Un service n'entre dans le dénominateur et dans les manquants qu'à partir de 0.5 ; en dessous, il est détenu ou non sans peser. Les tests unitaires garantissent que chaque service du catalogue a une pertinence pour chaque profil.
- **Le niveau dépend du nombre de services manquants pertinents** (≥ 4 élevé, ≥ 1 moyen), pas d'un pourcentage : une personne physique avec six services pertinents et un client société avec douze sont comparés sur ce qui reste à proposer, ce qui correspond à l'usage (« à qui parler ? »).
- **Le filtre « potentiel élevé » de la liste se calcule en TypeScript** sur les identifiants retenus par SQL (jusqu'à 2'000, dans l'ordre demandé), puis pagine en mémoire. Reporter les pondérations en SQL aurait doublé la logique ; au-delà du plafond, les autres filtres restreignent d'abord. La pagination et le total restent exacts dans la limite du plafond.
- **Le panneau de l'en-tête est un `<details>` natif** : replié par défaut, ouvert sans JavaScript, accessible au clavier ; les opportunités ouvertes qu'il liste sont celles que RLS laisse lire (statuts détectée, proposée, offre en cours), le lien vers le pipeline n'apparaît qu'avec `opportunite.gerer`.
- **Écarté :** un score pondéré en pourcentage (moins lisible qu'un « 3 / 7 ») ; des pondérations réglables par la direction dans l'écran d'administration (idée notée) ; un score par entité séparé du score groupe.

## 09.12.2026 — Phase 3, étape 8 : recette du lot 3A, nLPD étendue aux tables de la phase 3

- **Les huit tables de la phase 3 entrent dans l'export et l'effacement nLPD** (`TABLES_EFFACEES`) : événements métier, déclenchements, opportunités, échéances, relances, demandes de pièces, éléments de validation, ordres externes. Elles sont toutes des données du client (`client_id` ou échéance du client) et sont donc exportées (`client.json`, section par section dans `client.pdf`) et supprimées à l'effacement, en comptant explicitement les relances et les déclenchements avant les suppressions en cascade pour que le rapport soit exact. Les règles d'automatisation restent : ce sont des réglages du groupe, pas des données du client.
- **Un ordre externe confirmé est effacé comme le reste** : sa charge utile contient l'identité du client. La trace de l'écriture dans Abacus vit dans Abacus et dans le journal d'audit pseudonymisé (événement conservé, contenu remplacé par son empreinte), ce qui suffit à prouver qui a validé quoi sans garder l'identité.
- **Aucune migration** : les politiques RLS des tables de la phase 3 laissaient déjà la lecture et la suppression au titulaire de `nlpd.exporter` / `nlpd.effacer` (`app_est_nlpd()`), ce que le test d'intégration vérifie en exécutant l'effacement sous le contexte de l'administrateur.
- **La recette 3A rejoue le brief critère par critère** (`docs/recette/phase-3a.md`) et dit lesquels seront rejoués à la reprise de la phase 2 (saisie réelle dans la paie Abacus de test, script Windmill d'écriture) ; le rapport intermédiaire (`docs/rapports/phase-3a.md`) tient lieu de point d'avancement avant le lot 3B, qui attend Q30.

## 14.12.2026 — Dossier permanent dans l'onglet Fiduciaire, liste des pièces tenue par la direction

- **Dans l'onglet Fiduciaire plutôt qu'un onglet à part** : l'onglet affichait seulement « Données disponibles en phase 2 », il est déjà réservé aux collaborateurs de l'entité, et le volet « Mandat » prévu ira au même endroit. Un onglet de plus aurait demandé un second contrôle d'entité dans la navigation de la fiche.
- **Données structurées, pas un formulaire PDF** : les numéros et les affiliations sont des champs, pour être relus, filtrés et réutilisés (salaires, potentiel groupe), et ils entrent dans l'export nLPD. Plusieurs affiliations du même type sont permises, comme les lignes (1) et (2) du formulaire.
- **« Externe » est mis en avant, sans automatisme** (décision du 14.12.2026) : un bandeau et une ligne colorée, aucune opportunité ni événement. Le jour où on le voudra, le placement est déjà une colonne que le moteur de règles pourra lire.
- **Les taux ne sont pas une donnée sensible « salaire »** : ce sont les taux de cotisation de l'entreprise, pas le salaire d'une personne. Le cloisonnement par entité suffit.
- **« À vérifier » = pas de ligne** : une fiche n'a rien à créer quand la direction ajoute une rubrique ; elle apparaît « à vérifier » partout. Remettre une pièce « à vérifier » efface sa ligne (journalisé).
- **Une liste propre, sans la numérotation des dossiers du serveur** (décision du 14.12.2026) : onze rubriques de départ, ordonnées par un champ `ordre` que la direction règle. Une rubrique retirée est désactivée, jamais supprimée, pour garder l'historique des fiches.
- **Permissions** : `dossier.gerer` (fiduciaire, back-office) et `rubrique.gerer` (direction, administrateur), toutes deux attribuables à l'unité. La direction lit le dossier sans pouvoir l'écrire.
- **Écarté :** stocker le formulaire rempli comme document ; un dossier par entité (seule la fiduciaire tient ces pièces aujourd'hui) ; montrer les affiliations au courtier (à décider avec l'automatisme sur « externe »).

## 14.12.2026 — Accès en ligne : liens vers Bitwarden, aucun mot de passe dans la web-app

- **Coffre externe** : les mots de passe restent dans Bitwarden (coffres par entité). Une web-app qui les stockerait deviendrait la cible : piratée, elle livrerait tous les accès des clients. Bitwarden assure partage, révocation, double authentification et historique.
- **L'identifiant est noté** dans la web-app (décision du 14.12.2026), pour le retrouver et le copier vite ; le mot de passe jamais. La remarque refuse un texte qui ressemble à un secret.
- **Liens contrôlés** : site en http ou https, fiche du coffre en https sur `vault.bitwarden.com` ou `vault.bitwarden.eu` ; contraintes en base en plus du formulaire.
- **Qui écrit** : le responsable du mandat (conseiller principal du client dans l'entité) ou la direction et l'administrateur (`acces.gerer`). La règle est en base (`app_responsable_mandat`, `SECURITY DEFINER`) et dans le service. Les collègues de l'entité lisent.
- **Accès du groupe** : `acces.interne`, portée par l'administrateur et attribuable à l'unité aux « personnes autorisées » (décision du 14.12.2026).
- **Écarté :** un coffre chiffré dans la web-app ; l'intégration à l'API Bitwarden (à revoir si on veut créer la fiche du coffre depuis la web-app).

## 14.12.2026 — FMS : périmètre, client et société, mandat global, équipes, priorité des droits

Conception dans `evolutions/fms-conception.md` (D1 à D5).

- **Périmètre mixte** : modules métier fiduciaires, socle commun au groupe (accès, collaborateurs, temps, tâches, cockpit), pour ne pas construire deux fois.
- **Client = personne ou société facturable** : pas de table « société » séparée, qui aurait cassé la fiche groupe, l'IDE unique, les identifiants Abacus et la nLPD ; table `contact` ajoutée.
- **Un mandat global** par client et par entité, prestations en lignes ; les affectations fiduciaires deviennent l'équipe du mandat.
- **Département = entité**, équipes administrables dans chaque entité.
- **Droits** : restriction > octroi individuel > rôles ; l'administrateur attribue, seul le super-administrateur crée ou modifie un rôle ; titulaires du super-administrateur à désigner.

## 14.12.2026 — FMS lot 0, étape 0.1 : catalogue des accès synchronisé par migration

- **Le code déclare, la base reflète.** Modules et permissions sont définis dans `src/lib/authz/catalogue.ts` ; les tables `module` et `permission` en sont le miroir, pour les clés étrangères (dès maintenant `permission_utilisateur`, à l'étape 0.2 `role_permission`) et pour l'écran de matrice.
- **Synchronisation par migration plutôt qu'au démarrage** : le déploiement (image `migrateur`, Vercel) ne lance que `prisma migrate deploy`. Chaque changement du catalogue ajoute à une migration le SQL produit par `npm run acces:catalogue-sql` ; le test d'intégration `catalogue-acces` échoue si la base et le code divergent. Rien à ajouter au déploiement, et l'historique des changements du catalogue est dans les migrations.
- **Jamais de suppression automatique** : une permission retirée du code se retire par une migration écrite à la main, après revue de ses attributions.
- **15 modules** : les 13 de GU-2, plus le dossier permanent et les accès en ligne codés le 14.12.2026. Les codes de permission existants sont conservés (les politiques RLS les lisent).
- Le modèle Prisma s'appelle `PermissionCatalogue` (table `permission`) pour ne pas se confondre avec le type `Permission` du code.

## 14.12.2026 — FMS lot 0, étape 0.2 : rôles en base, plusieurs rôles par utilisateur

- **Rôles administrables** : l'énumération `RoleCode` et la colonne `utilisateur.role_id` disparaissent. Un rôle est une ligne de `role` (code, libellé, `actif`, `systeme`) ; ses permissions sont dans `role_permission` (clé étrangère vers le catalogue), ses entités dans `role_entite`. Les six rôles existants deviennent les rôles `systeme`.
- **Plusieurs rôles** (`utilisateur_role`, avec auteur et motif facultatif) : permissions et entités s'additionnent ; un rôle désactivé ne donne plus rien. `calculerDroits()` est la seule règle, utilisée par la session, la connexion et l'administration.
- **Droits constants** : la migration reprend le rôle de chacun et recopie la matrice du code dans `role_permission`. Le test `roles-en-base` compare le code, la migration et la base à la matrice figée au 14.12.2026 (`tests/integration/droits-reference-2026-12-14.json`) ; sur la base de développement, les 18 utilisateurs gardent exactement leurs droits.
- **Contexte RLS** : `app.roles` (liste) remplace `app.role`. `app_est_administrateur()` et `app_est_direction()` gardent leur sens (le rôle figure parmi ceux de l'utilisateur) jusqu'à leur remplacement par des permissions à l'étape 0.3.
- **Compte en attente sans aucun droit** : auparavant, un compte inactif ou sans rôle recevait en base un contexte « administrateur » sans entité (jamais utilisé pour lire des données, mais trop large). Il reçoit désormais un contexte vide : il ne voit que sa propre fiche et peut écrire son événement de connexion au journal.
- La matrice du code (`ROLES_DE_DEPART`) ne sert plus qu'au seed, à la migration de reprise et aux tests. Créer ou modifier un rôle à l'écran viendra aux étapes 0.4 (réservé au super-administrateur) et 0.5.

## 14.12.2026 — FMS lot 0, étape 0.3 : restrictions, entités ajoutées, périmètres

- **Exceptions individuelles** : `permission_utilisateur.effet` vaut `octroi` (comme avant) ou `restriction`. Une restriction retire la permission même si un rôle ou un octroi la donne. `utilisateur_entite` ajoute une entité à un collaborateur. Les permissions d'un module désactivé sont retirées à tous. Toute exception porte un motif d'au moins 3 caractères, son auteur et sa date ; elle est journalisée.
- **Périmètres** : `role_perimetre` et `utilisateur_perimetre` donnent, par module, l'étendue des données visibles. Sans ligne, le périmètre est `entite` (le comportement d'avant). Entre plusieurs rôles, le plus large l'emporte ; un périmètre individuel remplace celui des rôles. La session pose `app.perimetres`. Une contrainte CHECK refuse pour l'instant `equipe` (étape 0.7) et `mandats_attribues` (lot 1).
- **Périmètre des clients en base** : `app_client_dans_perimetre(client)` s'applique aux fiches clients et à toutes les tables qui en dépendent (affectations, documents, échéances, tâches, etc.). `clients_attribues` = les clients où l'on est affecté ; `propre` = ceux que l'on a créés. Les tâches dont on est responsable ou auteur restent visibles et modifiables.
- **Règles d'écriture comprises** : une règle PostgreSQL `FOR ALL` vaut aussi pour la lecture. Le périmètre est donc ajouté aussi à la condition `USING` des règles d'écriture (migration `20261214203000_perimetres_ecriture`), sinon un collaborateur restreint relisait les affectations des autres clients. `WITH CHECK` garde la condition d'avant, pour qu'une fiche que l'on vient de créer reste enregistrable.
- **Plus aucun nom de rôle dans les règles** : `app_est_direction()` et `app_role()` disparaissent. Le journal complet se lit par `audit.lire_tout`, le registre des effacements par `client.supprimer`, l'annuaire complet par le périmètre `administration: tout` (donné à la direction et à l'administrateur de départ).
- **Écart au plan, `app_est_administrateur()`** : le plan prévoyait « n'a pas `client.lire` ». Un compte en attente serait alors devenu administrateur. La fonction vérifie donc `utilisateur.gerer`.
- **Correction d'un défaut de l'étape 0.2** : en base, un compte en attente pouvait lire toutes les fiches clients, car `app_peut_lire_client()` signifiait « n'est pas administrateur ». L'application ne le permettait pas (redirection et décideur), mais RLS doit tenir seule. La fonction exige désormais `client.lire` ou une permission nLPD. Un test le vérifie avec des clients présents.
- **Dans le code** : se retirer soi-même l'administration et choisir le responsable d'une tâche se décident par permission (`utilisateur.gerer`, `tache.gerer`). La règle ESLint `roles/pas-de-nom-de-role` refuse un nom de rôle de départ et `roles.includes(...)` dans `src/`, hors `src/lib/authz/permissions.ts`. « fiduciaire » n'est pas visé, car c'est aussi le code d'une entité.
- **Droits constants** : avec les seuls rôles de départ, chacun garde exactement ses permissions et ce qu'il voit. Saisir les exceptions et les périmètres à l'écran viendra à l'étape 0.5.

## 15.12.2026 — FMS lot 0, étape 0.4 : super-administrateur et règles d'attribution

- **Titulaire (L0-1)** : pour l'instant Killian. La mise en production en exige au moins deux ; le script le rappelle tant qu'il y en a moins.
- **Statut** : `utilisateur.super_admin`, avec un motif. Le rôle de l'application ne peut pas le modifier (trigger) ; seuls `app_definir_super_admin()` (appelée par un super-administrateur, motif obligatoire) et le rôle de migration le peuvent. Le dernier super-administrateur actif ne peut ni perdre son statut ni être désactivé, même par le rôle de migration. Chaque changement est journalisé.
- **Script d'exploitation** : `npm run acces:super-admin -- <email> --motif "…"` (ajouter `--retirer` pour retirer le statut, ou `--liste` pour lister les titulaires). Il s'exécute avec `DATABASE_URL_MIGRATION`. La fiche doit exister, c'est-à-dire que la personne s'est connectée une fois. Donner le statut active le compte.
- **Droits du statut** : toutes les permissions des modules Administration, Journal et Règles, et le périmètre `administration: tout`, même sans rôle. Pas d'accès aux données clients par le statut (séparation des tâches). Un super-administrateur peut en plus avoir un rôle métier.
- **Permission réservée** (`role.gerer`) : elle ne vient que du statut, jamais d'un rôle ni d'un octroi. Le rôle Administrateur de départ la perd ; elle ne servait encore à aucun écran. C'est le seul écart admis avec la référence des droits du 14.12.2026.
- **Règles d'attribution** (`peutAttribuer`, et les mêmes règles en base) :
  - rôles, modules et statut : super-administrateur seulement ;
  - la fiche et les attributions d'un super-administrateur : un super-administrateur seulement. Un administrateur ne le voit pas dans l'administration des collaborateurs ;
  - octroi : seulement une permission que l'on détient, jamais une permission réservée. Lever une restriction rend la permission : même règle. Restreindre est toujours permis ;
  - périmètre : pas plus large que le sien. Retirer un périmètre individuel n'est permis que si le périmètre des rôles qui le remplace n'est pas plus large que le sien ;
  - rôle existant et entité : toujours permis.
- **Conséquence acceptée** : le rôle Administrateur n'a aucune permission métier. Il ne peut donc plus accorder individuellement une permission métier, par exemple les données sensibles. C'est désormais le super-administrateur qui le fait.
- **Écarts au plan** :
  - le statut est lu dans la fiche, en base (`app_est_super_admin()`), et non dans une variable de contexte `app.super_admin` : il ne dépend ainsi que de la fiche ;
  - un super-administrateur reste visible dans l'annuaire (tâches, collègues) ; il est seulement masqué dans l'administration des collaborateurs.
- **Développement** : compte fictif « Sam Super » (`superadmin@groupe-z.test`), super-administrateur sans rôle, dans le serveur OIDC fictif et le seed.

## 15.12.2026 — FMS lot 0, étape 0.5 : écrans d'administration des accès

- **Écrans** :
  - matrice des accès `/administration/acces` : collaborateurs en lignes, modules actifs en colonnes, niveau (aucun, lecture, gestion), marque d'exception individuelle et de périmètre, filtres par entité et par rôle ;
  - fiche d'accès `/administration/utilisateurs/[id]` : droits effectifs avec leur origine, restrictions, entités ajoutées, périmètres, duplication des accès d'un collègue, historique ;
  - rôles `/administration/roles` : création (vide ou copiée d'un rôle), modification, activation ; pas de suppression ;
  - modules `/administration/modules` : activation et désactivation avec confirmation et nombre de collaborateurs concernés ;
  - création d'un compte à l'avance, sur la liste des collaborateurs : la fiche est reprise à la première connexion Microsoft de la même adresse ;
  - revue des accès `/administration/revue` : comptes actifs sans connexion depuis 90 jours, export CSV « qui a accès à quoi », journalisé.
- **Désactiver un compte ferme ses sessions ouvertes.**
- **Écarts au plan** :
  - la matrice renvoie vers la fiche d'accès par un lien, et non vers un panneau latéral (Sheet) : la fiche est longue, et une page a sa propre adresse ;
  - un seul choix de périmètre par module sur la fiche (« module : périmètre »), et non une grille ;
  - le filtre par équipe arrivera avec les équipes (étape 0.7).

## 15.12.2026 — FMS lot 0, étape 0.6 : référentiels

- **Tables** : `equipe` (par entité, responsable facultatif), `prestation` (code stable, entité, unité heure ou forfait, tarif horaire de vente en CHF), `niveau_competence` (rang croissant), `canton` (les 26 cantons). Colonne facultative `canton` sur `client`, saisie à l'ouverture et à la modification, vidée par l'effacement nLPD.
- **Formes juridiques** : ajout de la société en commandite, de la société en commandite par actions, de la société coopérative, de la succursale et de l'entreprise publique. Le score de potentiel les aligne sur la forme la plus proche (révision).
- **Droits** : nouvelle permission `referentiel.gerer` (module Administration), donnée aux rôles Direction et Administrateur. La lecture est ouverte à tout collaborateur, car l'annuaire et les compétences (étape 0.7) en auront besoin. Les cantons ne se modifient que par migration.
- **Données** : les niveaux de compétence de départ et les cantons sont posés par la migration, en production aussi. Les équipes (L0-2) et les prestations avec leurs tarifs (L0-3) restent à fournir : elles partent vides en production et se saisissent à l'écran Référentiels ; le seed de développement n'en contient que des fictives.
- **Rien ne se supprime** : une équipe, une prestation ou un niveau qui ne sert plus se désactive. Le code d'une prestation ou d'un niveau ne change plus une fois créé.
- **Écart au plan** : la Direction, qui n'a pas l'administration complète, ouvre l'écran par une entrée « Référentiels » de son menu (comme les pièces du dossier permanent).

## 15.12.2026 — FMS lot 0, étape 0.7 : collaborateurs

- **Tables** : `collaborateur` (une fiche par utilisateur, créée par trigger à la création du compte), `collaborateur_contrat`, `cout_horaire`, `competence`, `absence`.
- **Module « Collaborateurs »** et huit permissions :
  - `collaborateur.consulter` et `competence.consulter` : les six rôles de départ ;
  - `collaborateur.modifier`, `collaborateur.rh.consulter`, `collaborateur.rh.modifier`, `cout_horaire.consulter`, `cout_horaire.modifier`, `competence.modifier` : la direction seule (L0-4).
- **Périmètre du module** : « entité » par défaut (les collègues de ses entités, comme l'annuaire actuel), « tout » pour la direction et l'administrateur ; « équipe » et « ses propres données » sont admis. Un rôle mis à « tout » ouvre aussi les noms des collaborateurs de tout le groupe.
- **Responsable d'équipe** (L0-5) : il voit le contrat (taux d'activité) et les absences de son équipe, sans le motif, et il évalue leurs compétences, sans permission particulière. C'est la base qui le reconnaît (`equipe.responsable_id`).
- **Absences** : la ligne complète, motif compris, n'est lisible que par l'intéressé et les RH. Les autres passent par `app_absences_publiques()`, qui ne rend que les dates et le taux : une maladie est une donnée de santé.
- **Coût horaire** : lisible avec `cout_horaire.consulter` seulement, l'intéressé compris ; chargé uniquement sur la fiche, chaque lecture est journalisée.
- **Journal d'audit** : `audit_modification` accepte des colonnes à masquer. Le coût horaire (`valeur`), le taux et les heures du contrat et le type d'absence y apparaissent « (masqué) » : le journal, lisible par l'administrateur, garde qui a changé quoi et quand, sans la valeur.
- **Périmètre « équipe »** : ajouté à `app_dans_perimetre` (le propriétaire est soi-même ou dans une de ses équipes). Les équipes de l'utilisateur sont lues en base (`app_mes_equipes()`) et non dans une variable `app.equipes` (écart au plan, même raison qu'à l'étape 0.4).

## 15.12.2026 — FMS lot 0, étape 0.8 : compte local avec double authentification

- **Une seule méthode par compte (GU-6)**, déduite du domaine à la création : les domaines de `AUTH_DOMAINES_MICROSOFT` passent par Microsoft, les autres adresses reçoivent un compte local. La colonne `utilisateur.methode_connexion` est figée par trigger. Le crochet `account.create.before` de better-auth refuse un mot de passe pour un compte Microsoft et une liaison Microsoft pour un compte local ; c'est le point de passage obligé de toute création d'accès. Sans domaine configuré, tout reste Microsoft (comportement d'avant).
- **L'administrateur seul crée les comptes et envoie l'invitation (GU-4)**, avec la permission `utilisateur.gerer`.
- **Invitation = jeton de réinitialisation better-auth valable 72 heures**, consommé par `/reset-password` comme le lien « mot de passe oublié » (1 heure). On n'ajoute pas de table d'invitations : `utilisateur.invitation_expire_le` suffit à l'écran, et le journal garde l'historique. Les jetons de vérification sont désormais stockés hachés (`storeIdentifier: "hashed"`).
- **Double authentification par le plugin `two-factor` de better-auth** : TOTP et 10 codes de secours chiffrés. Elle est obligatoire dès la première connexion : tant qu'elle n'est pas configurée, `getSession` rend une session sans aucun droit, renvoyée vers `/compte/double-authentification`. Pas d'« appareil de confiance » : le code est demandé à chaque connexion. L'utilisateur ne peut pas désactiver sa double authentification ; seul l'administrateur réinitialise l'accès.
- **Points d'entrée fermés** : inscription libre, désactivation de la 2FA, codes par e-mail, changement d'adresse, suppression de compte (403, y compris en appel direct de `/api/auth`).
- **Verrouillage** : 5 mots de passe faux en 15 minutes bloquent l'adresse 15 minutes, compte connu ou non (même réponse) ; le compte est lu dans le journal par `app_echecs_connexion_locale()`. Cinq codes faux bloquent le compte 15 minutes (plugin). S'y ajoute la limite de débit par IP.
- **Mots de passe compromis** : API Have I Been Pwned en k-anonymat (5 caractères de l'empreinte SHA-1, réponses remplies). En cas de panne de l'API, la vérification est ignorée avec un avertissement : un service tiers ne doit pas empêcher d'activer un compte. Désactivée dans les tests.
- **Messages des pages publiques par code** (`?erreur=court`), jamais en texte libre dans l'URL : un lien piégé ne peut pas afficher un message inventé.
- **Courriels en développement** : nouveau fournisseur `fichier`, interdit en production. L'envoi réel attend la boîte Microsoft Graph (Q30).
- **QR code** : dessiné en SVG à partir de la matrice calculée par `uqr` (petite bibliothèque, sans dépendance), dans le navigateur, sans HTML injecté ni service externe. La clé et un lien `otpauth://` restent affichés pour la saisie manuelle.

## 15.12.2026 — FMS lot 0, recette : un module désactivé ferme aussi la lecture en base

- **Constat** (recette § 8.3) : désactiver un module retirait ses permissions, donc l'écriture, mais la lecture de certaines tables (opportunités, échéances…) ne dépendait que de l'entité de la ligne.
- **Décision** : une politique **restrictive** de lecture par table de module (`<table>_module_actif`), ajoutée sans réécrire les politiques existantes, appelle `app_module_ouvert(code)` : module actif, ou traitement interne (moteur de règles, relances), ou droits nLPD (l'export et l'effacement doivent couvrir toutes les données d'une personne). Les déclenchements de règles exigent aussi le module Événements (chaque déclenchement porte son événement).
- **Hors champ** : Clients (socle de tous les modules), journal d'audit, administration (module système), données sensibles (déjà gardées par leurs permissions).
- **Conséquence** : l'historique de la fiche (`activite`) écrit depuis l'ouverture d'un client et les consentements passe par `createMany`, qui ne relit pas la ligne : il reste alimenté même si le module Historique et tâches est désactivé.

## 15.12.2026 — FMS lot 1 (Mandats) : plan et premières réponses

- Plan détaillé : `docs/plans/fms-lot-1.md` (7 étapes, reprise des clients fiduciaires, 12 critères de recette).
- **L1-1** : numéro de mandat `M-` + 6 chiffres, séquence simple.
- **L1-2** : statuts en préparation, actif, suspendu, en résiliation, terminé (codes fixes, libellés modifiables).
- **L1-4** : l'équipe du mandat le modifie ; le responsable et la direction changent l'équipe et clôturent ; contrôlé en base.
- **L1-5** : les prestations du mandat remplacent les services texte de la fiduciaire ; la liste réelle des prestations et la correspondance pour la reprise restent à fournir.
- Ouvertes : L1-3, L1-6 à L1-10 (réponses par défaut proposées dans le plan).

## 15.12.2026 — FMS lot 1, étape 1.1 : module Mandats

- Module `mandats` (ordre 15, entre Clients et Historique) et cinq permissions : `mandat.consulter` (fiduciaire, back-office, direction), `mandat.creer` et `mandat.modifier` (fiduciaire, direction), `mandat.attribuer` et `mandat.cloturer` (direction).
- **L1-4 en base** : le fiduciaire n'a pas `mandat.attribuer` ni `mandat.cloturer` ; les politiques de l'étape 1.2 lui permettront de modifier les mandats dont il est membre, et au responsable de changer l'équipe et de clôturer le sien. La direction le fait sur tous les mandats (périmètre `tout`).
- Périmètres admis sur Mandats : `mandats_attribues`, `equipe`, `entite` (défaut), `tout`. Un test d'intégration vérifie désormais, pour chaque module et chaque périmètre, que la base admet exactement ce que le code admet.
- La référence des droits du 14.12.2026 reste inchangée ; les nouvelles permissions sont listées comme ajouts admis dans `roles-en-base.test.ts`.

## 15.12.2026 — FMS lot 1, étape 1.2 : tables du mandat

- Tables `mandat`, `mandat_prestation`, `mandat_membre` (migration `20261215200000_mandats`), RLS, audit par trigger, lecture fermée si le module Mandats est désactivé.
- **Garde-fous en base** : numéro `M-000123` par séquence ; un seul mandat non terminé par client et entité ; création en préparation ; transitions admises (en préparation → actif ou terminé ; actif → suspendu, en résiliation ou terminé ; suspendu → actif, en résiliation ou terminé ; en résiliation → actif ou terminé) ; motif obligatoire pour suspendre, résilier, terminer ; un mandat terminé est figé (sauf nLPD) ; client, entité et numéro immuables ; un mandat en cours a un responsable, qui se remplace mais ne se retire pas ; un membre est un collaborateur actif de l'entité ; une prestation est de l'entité du mandat ; TVA décrite seulement pour un assujetti.
- **L1-4 en base** : `app_peut_modifier_mandat` (membres, périmètre « tout », créateur pendant la préparation), `app_peut_attribuer_mandat` (`mandat.attribuer` dans le périmètre, responsable, créateur pendant la préparation) ; terminer exige `mandat.cloturer` ou d'être le responsable.
- **Périmètres** : `app_mandat_dans_perimetre` (tout, entité, équipe, mandats attribués ; le créateur voit le mandat qu'il prépare) ; `app_dans_perimetre` gagne le cas « mandats attribués » pour les modules suivants. La fonction reçoit les colonnes de la ligne plutôt que son id : une fonction STABLE ne voit pas la ligne qu'insère la requête en cours.
- **Relation client ↔ entité** : suit le statut du mandat par trigger (préparation : « souhaité » si absente ; en cours : « actif » ; terminé : « terminé » avec date de fin).
- **nLPD** : mandats, prestations et équipes dans l'export (JSON et PDF), l'aperçu et l'effacement. Le journal des prestations et de l'équipe porte le client et l'entité du mandat (`audit_modification` les retrouve par `mandat_id`) : il entre dans le journal exporté du client.
- Seed : 8 mandats fictifs (dont un suspendu et un en préparation), équipe reprise des affectations fiduciaires.

## 15.12.2026 — FMS lot 1, étape 1.3 : création et fiche du mandat

- **Création** depuis l'onglet Fiduciaire de la fiche client (`/mandats/nouveau?client=…`, `mandat.creer`) : responsable (par défaut soi-même), premières prestations « réalisées par nous », remarques ; toujours en préparation. Si un mandat est déjà ouvert, la page renvoie vers lui.
- **Fiche** `/mandats/[id]` (`mandat.consulter`, périmètre en base) : onglets Aperçu, Prestations, Équipe, Historique ; l'onglet « Tâches et échéances » arrive avec les rattachements (étape 1.6), le portefeuille et le menu avec l'étape 1.5.
- **Droits à l'écran** : les formulaires suivent un miroir des fonctions de la base (`app_peut_modifier_mandat`, `app_peut_attribuer_mandat`) ; la base tranche toujours. Les refus des triggers, rédigés pour l'utilisateur, sont repris tels quels (`src/lib/mandats/erreurs.ts`).
- **Statut** : un formulaire par transition admise (motif, date de début ou de fin selon le cas) ; « Terminer » n'apparaît qu'au responsable et aux titulaires de `mandat.cloturer`.
- **Responsable** : le désigner remplace la personne sur la ligne du responsable (jamais de mandat sans responsable) ; l'ancien reste dans l'équipe comme gestionnaire.
- **Historique** : journal du mandat, de ses prestations et de son équipe, avec les champs changés ; il suit les droits du journal (ses propres lignes, ou tout pour l'audit), comme l'historique de la fiche client.
- **Choix des personnes** : collaborateurs actifs dont un rôle donne accès à l'entité ; une entité ajoutée à titre individuel n'est pas lisible par les collègues (RLS de `utilisateur_entite`), ces personnes n'apparaissent donc pas dans la liste.

## 15.12.2026 — FMS lot 1, étape 1.4 : affectations dérivées de l'équipe

- Migration `20261215210000_affectations_derivees` : tant qu'un client a un mandat non terminé (préparation comprise) dans une entité, ses affectations dans cette entité sont celles de l'équipe du mandat (L1-3 : responsable → conseiller principal, gestionnaire → gestionnaire, collaborateur et contrôleur → conseiller). Trigger sur `mandat_membre` ; la synchronisation est `SECURITY DEFINER` (ce n'est pas une saisie de l'utilisateur).
- Tout ce qui lit `affectation` suit sans changement : périmètre « clients attribués », filtre « conseiller » de la liste, destinataires des règles, potentiel.
- **Saisie manuelle refusée** (trigger `affectation_garde`) pour un client sous mandat en cours, sauf la synchronisation, les acteurs internes (seed, intégrations) et l'effacement nLPD. Sans mandat (clients pas encore repris, courtage, Netzys), rien ne change.
- **Mandat terminé** : les dernières affectations restent (le dossier d'un ancien client reste lisible par son équipe) ; un nouveau mandat les recalcule.
- Le périmètre `mandats_attribues` des autres modules (`app_dans_perimetre`) existe depuis l'étape 1.2 ; il servira aux tâches (lot 2).
- Écran : les affectations fiduciaires s'affichent en lecture dans le résumé de l'onglet Fiduciaire ; on les change par l'onglet Équipe du mandat. Il n'existait pas d'écran de saisie des affectations à remplacer.
- Seed : affectations recalculées après la création des mandats fictifs.

## 15.12.2026 — FMS lot 1, étape 1.5 : portefeuille des mandats

- Menu « Mandats » (`mandat.consulter`) après « Clients » ; page `/mandats` : onglets « Mes mandats » (membre de l'équipe, par défaut) et « Tous les mandats » (tout le périmètre, la base filtre).
- Filtres dans l'URL, valeurs invalides ignorées : client (nom, n° groupe) ou numéro de mandat (« M-12 », « m12 », « M-000012 »), statut (non terminés par défaut, tous, ou un statut), responsable, membre, équipe (équipe du collaborateur membre), prestation et « réalisée par », canton du client, mode de facturation, mois de début d'exercice. Tri par client ; 50 par page. Requête Prisma, pas de SQL : le volume reste modeste (quelques milliers de mandats).
- Prestations en badges : « nous » en plein, les autres en contour, le détail lu par les lecteurs d'écran.
- Export CSV `/api/mandats/export` : mêmes filtres, sans pagination (plafond 5000), une ligne par mandat (responsable, équipe, nos prestations, autres prestations, facturation, exercice, dates) ; chaque export est journalisé avec ses filtres.
- Accueil : carte « Mes mandats » (nombre en cours, dont comme responsable ; liste de ceux en préparation ou en résiliation).

## 15.12.2026 — FMS lot 1, étape 1.6 : rattachements et reprise

- Migration `20261215220000_rattachements` : `tache.mandat_id`, `echeance.mandat_id` (facultatifs, `ON DELETE SET NULL`). Trigger : à la création, ou si le client ou l'entité change, rattachement au mandat non terminé du client dans l'entité s'il existe ; un rattachement explicite doit viser le même client et la même entité. Les tâches des règles et des relances sont donc rattachées sans changer leur code.
- Fiche mandat : onglet « Tâches et échéances » (lecture, selon les droits de chacune).
- **Reprise** (`src/lib/mandats/reprise.ts`, script `npm run mandats:reprise`) en deux temps : plan calculé sans écrire (mode à blanc, aucun numéro de mandat consommé), puis application en une transaction, rôle de migration, journal sous « script mandats:reprise ». Idempotente (client déjà sous mandat : ignoré).
  - Relation active → mandat actif depuis `client_entite.depuis` (sinon `--date`) ; souhaitée → en préparation (L1-9, proposition retenue en attendant la réponse) ; terminée → rien.
  - Prestations par la table de correspondance (L1-5) ; un service sans correspondance ou une prestation absente du référentiel sont signalés, jamais inventés. En développement, une correspondance fictive ; en production, `--correspondance` avec la table validée par la fiduciaire.
  - Équipe = affectations fiduciaires (conseiller principal → responsable, gestionnaire → gestionnaire, conseiller → collaborateur). Un collaborateur inactif ou sans accès est écarté et signalé (son affectation disparaît avec la dérivation de l'étape 1.4). Sans conseiller principal : responsable par défaut de l'entité, signalé ; à défaut, mandat laissé en préparation et signalé.
  - Tâches et échéances fiduciaires non rattachées de tous les clients sous mandat ouvert : rattachées (aussi celles des mandats créés avant la reprise).
  - TVA, logiciels, assurances : vides ; la remarque du mandat le rappelle.
- Exécutée sur la base de développement (jeu fictif) : 21 mandats créés (11 actifs, 10 en préparation), 25 échéances rattachées, aucun cas à revoir. Pas dans le seed : les tests e2e gardent des clients sans mandat.
- Reste de L1-5 : la saisie des services fiduciaires (texte) sur la fiche client n'est pas encore retirée ; elle le sera une fois la reprise faite en production.

## 15.12.2026 — FMS lot 1, étape 1.7 : contacts des clients

- Migration `20261215230000_contacts` : `contact` (nom, prénom, fonction, e-mail, téléphone, mobile, langue, remarque ; créateur) et `contact_client` (rôle : comptabilité, salaires, sinistres, direction, autre ; `principal`). Un lien par contact et client ; **un seul contact principal par client** (index unique partiel). Le rôle « principal » du plan (§ 4.4) est porté par le drapeau `principal`, pas par la liste des rôles.
- **L1-6, proposition appliquée en attendant la réponse** : un contact se partage entre plusieurs clients (n‑n) et se voit de toutes les entités, comme la fiche. RLS : un lien se lit si son client se lit (`app_client_lisible`, même règle que la fiche, périmètre compris) ; un contact se lit s'il est lié à un client lisible (fonction SECURITY DEFINER, sans récursion entre politiques) ou, juste après sa création, par son créateur.
- Permission `contact.gerer` (module Clients, action « modifier ») : rôles métier (courtier, fiduciaire, informaticien, back-office, direction), pas l'administrateur, qui lit les contacts comme les fiches (nLPD) sans les gérer.
- Un contact qui n'est plus lié à aucun client est **effacé par la base** (trigger `contact_client_orphelin`) : retrait du dernier lien sur la fiche, ou effacement nLPD. Personne n'a le droit de supprimer directement un contact, hors nLPD.
- Fiche client, onglet Aperçu : bloc « Contacts » (liste, principal d'abord, autres clients du contact ; ajout ; lien d'un contact existant par recherche parmi les contacts visibles ; rôle ; principal ; modification ; retrait). Chaque action en une transaction ; journal par trigger (`contact_client` porte le client).
- nLPD : liens et contacts dans l'export (JSON et PDF) ; à l'effacement, les liens sont supprimés et les contacts devenus orphelins effacés (comptés « Contacts sans autre client »).
- Seed : deux contacts fictifs, dont une fiduciaire précédente partagée par Z-000006 et Z-000007.
- Les relances viseront le contact principal (RC-5) dans un lot ultérieur.

## 15.12.2026 — FMS lot 1 : catalogue des prestations dans le menu Mandats

Réponses du 15.12.2026 aux questions sur la saisie des prestations réelles (L1-5) :

- **Emplacement** : page « Prestations » du menu Mandats (`/mandats/prestations`, sous-navigation Portefeuille · Prestations), pas un module à part. La section Prestations de Administration → Référentiels y renvoie (l'administrateur n'a pas le menu Mandats).
- **Droits** : inchangés, `referentiel.gerer` (direction, administrateur) modifie ; la page se consulte avec `mandat.consulter` (fiduciaire, back-office) ou `referentiel.gerer`.
- **Suppression** : aucune ; une prestation se désactive et reste sur les mandats qui l'utilisent.
- **Nouveaux champs** (migration `20261215233000_catalogue_prestations`) : `famille` (texte libre, suggestions parmi les familles existantes, 60 caractères), `description` (1000), `periodicite` (mensuelle, trimestrielle, semestrielle, annuelle ; vide = ponctuelle ou variable). La liste est regroupée par famille.
- **Entités** : catalogue commun aux trois entités (sélecteur d'entité) ; seule la fiduciaire est à remplir pour l'instant.
- **Correspondance des anciens services** (`correspondance_service` : entité, service, prestation ; même entité contrôlée par trigger ; RLS et journal comme le référentiel) : saisie sur la même page, une liste de cases par service. La reprise (`npm run mandats:reprise`) la lit en base et refuse de tourner si elle est vide ; `--correspondance fichier.json` reste possible pour la remplacer. Le seed pose la correspondance fictive.
- Saisie de la liste réelle : à la main dans l'écran (pas d'import).

## 15.12.2026 — FMS lot 1 : finitions (mandats à compléter, module désactivé)

- **Mandats à compléter** (plan § 8, point 5) : un mandat non terminé est « à compléter » s'il lui manque le mode de facturation, la TVA (assujettissement inconnu, ou méthode ou périodicité manquante pour un assujetti), les logiciels (ni celui du client ni celui de tenue) ou les assurances (« inconnu »). Règle unique en code (`aCompleter`) et en filtre Prisma (`FILTRE_A_COMPLETER`), vérifiées d'accord par un test. Affichage : case « À compléter seulement » et mention par ligne dans le portefeuille (`?incomplets=1`), encart sur l'aperçu du mandat, lien « N mandats à compléter » sur la carte d'accueil (mandats dont on est responsable).
- **Module Mandats désactivé** (recette, point 11) : vérifié en base (mandats, prestations et équipes illisibles, permissions `mandat.*` retirées ; fiche client et tâches lisibles, rattachement conservé) et à l'écran (menu, carte d'accueil et résumé de l'onglet Fiduciaire masqués, `/mandats` refusé, fiche client normale).

## 15.12.2026 — Refonte UX : direction A « Épurée », fondations

- Maquettes : deux directions (A épurée, B guidée et colorée) sur l'accueil, la fiche client, la fiche mandat et le portefeuille (`docs/maquettes/refonte-ux.html`). **Direction A retenue.**
- Fondations (branche `ux/fondations`) : charte du groupe (anthracite, rouge réservé à la marque et aux alertes, Montserrat et Fira Sans en polices locales, logo officiel), une couleur par module dans le menu, boutons arrondis, cartes plus aérées, fond gris clair. Les entités perdent leur couleur propre (pastille neutre) pour ne pas se confondre avec les modules. Détails : `docs/design/guide-de-style.md`.
- Suite prévue, écran par écran : accueil, fiche client (5 onglets, « Prochaine étape », fenêtres guidées), fiche mandat, portefeuille (filtres rapides).
- **Accueil** (`ux/accueil`) : date et résumé, actions rapides aux couleurs des modules, cartes à pastilles.
- **Fiche client** (`ux/fiche-client`) : en-tête avec avatar ; 5 onglets (Aperçu, Services, Activité, Documents, Confidentialité) avec sous-sections, l'URL garde l'onglet fin (`?onglet=taches`) ; bandeau « Prochaine étape » (consentement, puis mandat à compléter, puis contact d'une société ; `src/lib/clients/prochaine-etape.ts`) ; ajout d'un contact par une fenêtre guidée en trois étapes (`FenetreGuidee`, réutilisable).
- **Fiche mandat** (`ux/mandats`) : en-tête avec parcours (en préparation → actif → terminé), carte de complétude (anneau « 3/4 », question et bouton « Compléter » par information manquante, vers le champ du formulaire), onglets en pastilles.
- **Portefeuille** (`ux/mandats`) : recherche et statut en évidence, filtres rapides (mes mandats, tous, à compléter, en préparation, en résiliation), autres filtres repliés dans « Plus de filtres » (ouvert d'office s'ils sont utilisés), tableau plus lisible (client en premier, responsable avec avatar). URL et paramètres inchangés.
- **Écrans restants** (`ux/ecrans-restants`) : en-tête de module commun (`EnTeteModule`, pastille, titre, explication, action principale) et chiffres clés (`ChiffreCle`). Tâches : chiffres (à faire, en retard, du jour, confiées), lignes avec icône de statut, échéance colorée (en retard, aujourd'hui), « Terminer » en bouton principal. Échéances : barre de filtres, calendrier aéré (jour courant marqué, échéances en pastilles), liste avec bloc date. Pipeline : colonnes à pastille d'avancement, nombre et total estimé par colonne, cartes blanches. Collaborateurs : chiffres de présence, avatars, pastille « Présent ». Administration : tuiles regroupées (collaborateurs et accès, paramètres métier, protection des données) ; titres agrandis sur les autres pages de gestion. Les couleurs d'entité étant passées à l'anthracite, l'entité s'affiche en texte plutôt qu'en liseré.

## 18.12.2026 — FMS lot 2, étape 2.0 : exports CSV et Excel

- **Plan du lot 2** validé (`docs/plans/fms-lot-2.md`) ; ordre retenu : lot 2 complet, puis les prérequis du pilote, puis les lots 3 à 5. Chaque nouvelle liste naît avec son export.
- **Excel sans bibliothèque lourde** : exceljs n'est plus maintenu (dernière version 2024) et tire de nombreuses dépendances ; un petit générateur `.xlsx` maison (`src/lib/export`) s'appuie sur `fflate` (compression, maintenu, sans dépendance, déjà présent via @react-pdf). Cellules typées (texte, entier, montant `#,##0.00`, date `dd.mm.yyyy`, date et heure à l'heure de Zurich), en-tête en gras, première ligne figée, filtres activés. Un texte n'est jamais une formule (cellule texte en Excel ; en CSV, apostrophe devant `= + - @`).
- **CSV inchangé** pour les habitués : point-virgule, UTF-8 avec BOM, CRLF ; format choisi par `?format=csv|xlsx` (CSV par défaut). Les colonnes du portefeuille des mandats restent celles du lot 1.
- **Règles communes** (`repondreExport`) : permission vérifiée par la route, RLS en plus, 5000 lignes au plus (au-delà, une ligne l'indique dans le fichier), chaque export journalisé (format, nombre de lignes, troncature, filtres).
- **Permissions d'export** (migration `20261218090000_permissions_export`) : `tache.exporter`, `echeance.exporter`, `opportunite.exporter` pour tous les rôles métier ; `client.exporter` pour le back-office et la direction ; `collaborateur.exporter` (annuaire et matrice des compétences, sans donnée RH) et `audit.exporter` pour la direction ; `audit.exporter` pour l'administrateur. Le portefeuille, la revue des accès et les déclenchements gardent leur permission de lecture.
- **Écrans** : menu « Exporter » commun (`Exporter`, sans JavaScript) avec Excel et CSV, reprenant les filtres affichés, sur Clients, Mandats, Mes tâches, Échéances (mois affiché ou liste), Pipeline (colonnes et perdues), Collaborateurs, Matrice des compétences, Revue des accès et Déclenchements d'une règle. Journal d'audit : formulaire d'export par période et action, métadonnées seulement (pas les valeurs avant / après).

## 18.12.2026 — FMS lot 2, étape 2.1 : tâches enrichies

- **Statuts** (L2-1, proposition du plan appliquée en attendant la réponse) : `a_faire`, `en_cours`, **`en_attente`** (bloquée par d'autres tâches), **`attente_client`** (libellé « Chez le client »), `terminee`, `annulee`. « En attente » est posé et levé par la base, jamais à la main : une tâche bloquée ne peut qu'être annulée. « Chez le client » est horodaté (`attente_client_depuis`, jours affichés) et ne compte pas dans le retard ; il reste dans _Mes tâches_. Les tâches en attente ont leur propre carte, hors de « À faire ».
- **Dépendances** (`tache_dependance`, migration `20261218120436_taches_enrichies`) : plusieurs tâches bloquantes ; boucle, auto-blocage et blocage d'une tâche close refusés par trigger. La fin **ou l'annulation** de la dernière tâche bloquante remet la tâche « à faire » (`debloquee_le`), même si elle appartient à un collègue qui ne voit pas la tâche terminée (fonction `SECURITY DEFINER`). Si un délai est fixé (`delai_deblocage_jours`), l'échéance devient ce nombre de jours ouvrables (lundi à vendredi, sans jours fériés pour l'instant) après le déblocage. Une tâche close rouverte ne rebloque pas celles qu'elle avait débloquées. Une dépendance se crée entre tâches visibles, du même client ou, sans client, du même responsable (choix de l'écran ; la base n'exige que la visibilité).
- **Commentaires** (`tache_commentaire`) : visibles par ceux qui voient la tâche, modifiables et effaçables par leur auteur pendant 15 minutes (contrôlé en base) ; tâche, auteur et date figés. Le texte n'est pas recopié dans le journal d'audit (masqué) : l'effacement nLPD l'atteint donc entièrement. Effacés avec le client (nouvelle ligne du rapport, « Commentaires des tâches ») et inclus dans l'export nLPD.
- **Durée prévue** (`duree_prevue_minutes`, multiple de 15 contrôlé en base) : saisie en heures (« 1,5 », « 1:30 », « 45 min ») à la création et sur la fiche ; affichée dans les listes et exportée en heures.
- **Fiche d'une tâche** (`/taches/[id]`) : statut et transitions, détail, commentaires, modification et réassignation (responsable possible : compte actif visible qui détient `tache.gerer`), dépendances (« Bloquée par », « Débloque »). Les titres de tâche deviennent des liens partout (Mes tâches, fiche client, fiche mandat, accueil).
- Les colonnes `processus_id` et `etape_id` prévues au plan arrivent avec les processus (étape 2.3).

## 18.12.2026 — FMS lot 2, étape 2.2 : vues de « Mes tâches »

- **Quatre vues** : liste (inchangée sans filtre), **tableau** (colonnes à faire, en cours, chez le client, en attente, terminées des 14 derniers jours ; glisser-déposer et menu « Déplacer vers » comme le pipeline, la colonne « En attente » n'accepte rien), **par personne** (tâches non closes, en retard, chez le client, en attente, et temps prévu en heures : en retard, par semaine d'échéance sur 4 semaines, sans échéance ; chaque nom ouvre la liste de ses tâches), **calendrier** (mois, tâches à leur échéance).
- **Vue mémorisée** dans un cookie (`taches_vue`, un an) posé par `/api/taches/vue`, qui renvoie ensuite vers `/taches` avec les mêmes filtres (un composant serveur ne peut pas écrire de cookie).
- **Filtres communs** (URL, sans JavaScript) : tâches (les miennes, confiées à d'autres, mon équipe, toutes celles que je vois), responsable, entité, statut (non closes par défaut), n° client, n° mandat, en retard seulement. Le filtre « processus » viendra avec les processus (2.3).
- **Mon équipe** : responsables et membres des équipes dont je suis membre ou responsable (référentiel des équipes du lot 0), moi compris. « Par personne » regarde l'équipe par défaut. Partout la RLS borne le résultat : la tâche personnelle (sans client) d'un collègue reste invisible.
- **Export** : le menu « Exporter » transmet la vue et les filtres ; sans filtre, l'export reste celui de l'étape 2.0 (mes tâches et celles confiées, non closes). L'ancien paramètre `vue=toutes` de l'export disparaît (remplacé par le filtre de statut).

## 18.12.2026 — FMS lot 2, étape 2.3 : processus

- **Modèles fictifs** en attendant les vrais processus de la fiduciaire (L2-5) : « Bouclement annuel (exemple) » (6 étapes, dont une liée au conseil fiscal), « Décompte TVA trimestriel (exemple) » (3 étapes), « Salaires mensuels (exemple) » (4 étapes), chargés par le seed. Les vrais modèles se saisiront dans _Modèles de processus_ (menu Gestion, direction).
- **Tables** (migration `20261218150000_processus`) : `modele_processus` (entité, libellé unique par entité, prestation liée facultative, rythme : ponctuel, mensuel, trimestriel, semestriel, annuel, actif), `modele_etape` (ordre, titre, consignes, rôle dans l'équipe du mandat, délai en jours ouvrables, durée prévue, prestation conditionnelle), `modele_etape_dependance` (même modèle, sans boucle, contrôlé en base), `processus` (modèle, mandat, période, statut en cours / terminé / annulé ; un seul par modèle, mandat et période). Les tâches portent `processus_id` et `etape_id`.
- **Périodes** écrites « 2026-12 », « 2026-T4 », « 2026-S2 », « 2026 », ou la date pour un ponctuel ; forme contrôlée selon le rythme du modèle. Au lancement, l'écran propose la période précédente, la courante (par défaut) et la suivante.
- **Lancement** (fiche du mandat, onglet _Tâches et échéances_, en trois temps : modèle, période, aperçu puis confirmation) : une tâche par étape, avec client, entité et mandat. La tâche revient au membre de l'équipe qui a le rôle de l'étape, sinon au responsable du mandat (l'aperçu le signale), sinon à celui qui lance. Une étape liée à une prestation que le mandat n'a pas « réalisée par nous » n'est pas créée, et ses suivantes dépendent de ce dont elle dépendait. Les étapes sans dépendance reçoivent leur échéance (jours ouvrables après le lancement) ; les autres attendent (statut « en attente » de l'étape 2.1) et reçoivent la leur à leur déblocage.
- **Droits** : `processus.gerer` (direction) pour les modèles ; `processus.lancer` (fiduciaire, direction) pour lancer et annuler, réservé à l'équipe du mandat (ou au périmètre « tout » des mandats), sur un mandat ni suspendu ni terminé (fonction `app_processus_lancable`, reprise par l'écran et le service). Modèles lisibles dans ses entités ; processus visibles avec leur mandat. Module _Historique et tâches_. Tout est journalisé.
- **Avancement** : le processus passe « terminé » quand toutes ses tâches sont closes (trigger) et repart si l'une est rouverte. L'annulation clôt aussi ses tâches ouvertes. Un lien ouvre ses tâches dans _Mes tâches_ (nouveau filtre `processus`, tâches closes comprises) ; la fiche d'une tâche indique son processus.
- **Modifier un modèle** ne touche pas les tâches déjà créées. Le déroulé prévisionnel (jour ouvrable de l'échéance de chaque étape, plus long chemin des délais) s'affiche sur la fiche du modèle.
- **nLPD** : les processus des mandats du client sont effacés avec lui (nouvelle ligne du rapport, « Processus des mandats »).
- Limites connues : jours ouvrables sans jours fériés (comme en 2.1) ; le lancement automatique selon le rythme viendra avec l'étape 2.4.

## 18.12.2026 — FMS lot 2, étape 2.4 : lancement automatique et avancement

- **Lancement d'un modèle** (nouveau champ, migration `20261218170000_processus_lancement_auto`) : « à la main » (par défaut), « automatique, au début de chaque période » (salaires du mois) ou « automatique, après la fin de chaque période » (bouclement, TVA : la période écoulée). Un lancement automatique demande un rythme périodique et une prestation liée (contrôlé en base) : il vise les mandats actifs de l'entité qui ont cette prestation « réalisée par nous » et qui avaient commencé avant la fin de la période. Exemples fictifs : bouclement « après la fin », salaires « au début », TVA à la main (pas de prestation TVA au référentiel).
- **Cron quotidien** `/api/cron/processus` (4 h 30, `vercel.json`, protégé par `CRON_SECRET` comme les autres) : idempotent, un processus existant (même annulé) n'est jamais recréé ; une transaction par mandat, une erreur n'arrête pas les autres et figure dans le bilan. Il ne lance que pendant les **31 premiers jours** de la période en cours : un jour manqué se rattrape, mais un modèle passé en automatique ne crée pas d'arriéré (pas de bouclement 2025 lancé en décembre 2026).
- **Sans auteur** : un processus lancé par le cron est marqué `automatique` (« Lancé automatiquement » sur la fiche du mandat) ; ses tâches n'ont pas de créateur, ce que la contrainte d'origine des tâches admet désormais pour une tâche de processus (« Processus » dans l'export des tâches). Les tâches vont au membre qui a le rôle de l'étape, sinon au responsable du mandat, sinon au premier membre ; un mandat sans équipe est ignoré.
- **Avancement** (`/processus`, menu « Avancement » sous Mandats, permission `mandat.consulter`) : pour un modèle, une ligne par mandat et période, une colonne par étape, une pastille par état (fait, en cours, à faire, en retard, chez le client, en attente, annulée, non prévue), avec symbole et texte pour lecteur d'écran ; chaque pastille ouvre la tâche. Filtres : modèle, période, responsable du mandat, en retard seulement, terminés et annulés compris (en cours par défaut). Visible comme le mandat (RLS) : un collègue de l'entité lit la ligne, une autre entité non.
- **Export** `/api/processus/export` (permission `tache.exporter`, journalisé) : mêmes filtres ; client, mandat, période, statut, responsable, étapes faites et prévues, puis l'état et l'échéance de chaque étape.

## 18.12.2026 — FMS lot 2, étape 2.5 : saisie du temps

- **Réponses de la direction (18.12.2026)** :
  - **L2-2** : le temps est obligatoire d'abord pour la fiduciaire, les autres entités ensuite. `temps.saisir` est donnée aux rôles fiduciaire et direction ; les autres rôles la recevront par l'écran des rôles.
  - **L2-3** : un mois reste ouvert jusqu'au 5 du mois suivant ; la direction le verrouille ensuite (étape 2.6).
  - **L2-4** : quatre activités internes au départ (Formation, Administration interne, Séances internes, Développement commercial). Elles se tiennent dans Référentiels. Les vacances et la maladie sont des absences, pas des activités.
  - **L2-8** : chacun voit ses heures ; le responsable du mandat voit celles du mandat, la direction (`temps.consulter`) celles de ses entités.
- **Module « Temps »** (migration `20261218190000_temps`) :
  - Tables `activite_interne` et `saisie_temps`, avec RLS, politique de module et journal (le commentaire, qui peut nommer le client, est masqué dans le journal).
  - Une saisie porte sur une journée et un objet : un client (avec mandat, tâche ou prestation facultatifs) ou une activité interne, jamais les deux. Elle compte en minutes, au quart d'heure.
  - La tâche donne le client, le mandat et l'entité ; le mandat donne le client et l'entité. Une activité interne n'est jamais facturable.
- **Contrôles en base** :
  - Jours ouverts : au plus tard le dimanche de la semaine en cours ; au plus tôt le 1er du mois, ou du mois précédent jusqu'au 5 (heure de Zurich).
  - 24 heures au plus par personne et par jour, vérifié en fin de transaction pour qu'une grille entière s'enregistre.
  - Une saisie soumise ou validée ne se modifie ni ne se supprime. L'auteur ne peut que soumettre, retirer sa soumission ou reprendre un refus, qui redevient alors un brouillon. Valider et refuser arrivent à l'étape 2.6.
  - Une saisie reste à son auteur : personne ne saisit pour un autre.
- **Ma semaine** (`/temps`, menu « Ma semaine ») :
  - Une grille par semaine ISO : une ligne par client, mandat, tâche ou activité, une colonne par jour. Les heures se saisissent en décimal ou en h:mm (« 1,5 », « 1:30 »).
  - Lignes ajoutées depuis ses mandats (et leurs prestations réalisées par nous), un numéro de client, ou une activité ; « Reprendre les lignes de la semaine précédente ».
  - Totaux par ligne, par jour et par semaine.
  - « Enregistrer et soumettre la semaine » soumet les brouillons ; « Retirer la soumission » permet de corriger avant validation. Les cellules soumises, validées ou fermées s'affichent en lecture seule.
- **Depuis une tâche** : la fiche d'une tâche montre mes heures sur la tâche face au temps prévu. Le bouton « Saisir du temps » ajoute du temps au jour choisi, cumulé avec ce qui est déjà saisi.
- **nLPD** : à l'effacement d'un client, ses heures sont détachées du client, du mandat, de la tâche, de la prestation et du commentaire, mais gardées comme temps de travail du collaborateur (`client_efface`). L'export nLPD les contient.
- **Plus tard** :
  - Étape 2.6 : validation et refus par le responsable du mandat ou la direction, verrouillage du mois (`periode_temps`), heures sur la fiche mandat, export CSV et Excel des temps (`temps.exporter`).
  - Lot 3 : valorisation des heures en francs.

## 18.12.2026 — FMS lot 2, étape 2.6 : validation des temps et verrouillage du mois

- **Droits** (migration `20261218210000_temps_validation`) : `temps.valider`, `temps.verrouiller` et `temps.exporter` sont donnés à la direction.
- **Qui valide quoi** (fonction `app_temps_validable`, contrôlée en base) :
  - Jamais ses propres heures (quatre yeux). La direction voit donc ses heures validées par un autre membre de la direction.
  - Le responsable du mandat valide les heures du mandat (L2-2), sans permission supplémentaire.
  - La direction (`temps.valider`) valide toutes les heures de ses entités, y compris les activités internes et les clients sans mandat, que personne d'autre ne valide.
- **Règles de statut** :
  - Un validateur ne change que le statut : de soumis à validé ou refusé, ou de validé à soumis pour annuler une validation. Il ne touche jamais au contenu.
  - Validé par et validé le sont posés par la base.
  - Un refus exige un motif. L'auteur corrige l'heure refusée, qui redevient un brouillon, puis la soumet à nouveau ; Ma semaine affiche les refus avec leur motif.
  - La validation reste possible après la fermeture de la saisie (le 5), tant que le mois n'est pas verrouillé.
- **Écrans** :
  - **À valider** (`/temps/validation`, onglet du module Temps) : les heures soumises, par personne et par semaine. On coche, puis on valide ou on refuse en lot.
  - **Mois et export** (`/temps/mois`, direction) : pour le mois en cours et les six précédents, les heures en brouillon, refusées, soumises et validées, la liste de qui n'a pas soumis, puis « Verrouiller » ou « Déverrouiller ».
- **Verrouillage** (table `periode_temps`, un mois par ligne, journalisée) :
  - Possible dès le 6 du mois suivant (L2-3), et seulement si plus aucune heure n'attend de validation.
  - Un mois verrouillé n'accepte plus aucune saisie, modification ou validation sur ses jours. Seul l'effacement nLPD y touche encore.
  - Le déverrouillage reste possible pour corriger une erreur. Il est journalisé.
- **Fiche mandat**, onglet « Tâches et échéances » :
  - Une carte « Heures » montre les heures saisies, la part validée, le temps prévu des tâches et l'écart, puis le détail par prestation (celle de la saisie, sinon celle de l'étape du processus) et par personne.
  - Les montants restent en heures ; les francs arrivent au lot 3.
  - Le responsable et la direction voient toute l'équipe ; un membre ne voit que ses heures, et la carte le dit.
- **Export des temps** (`/api/temps/export`) :
  - CSV ou Excel, un par mois depuis Mois et export, filtres du, au, personne, statut.
  - Permission `temps.exporter`, journalisé, borné par la RLS.
  - Colonnes : date, collaborateur, entité, client, mandat, prestation, tâche, activité, heures (décimales), facturable, statut, validé ou refusé par et le, motif, commentaire.

## 18.12.2026 — FMS lot 2, étape 2.7 : recette des lots 2 et 1

- **Recettes rédigées** : `docs/recette/fms-lot-1.md` (les douze critères du plan du lot 1, rédigés après coup sur le code actuel) et `docs/recette/fms-lot-2.md` (quatorze critères tirés des objectifs, droits, écrans et exports du plan du lot 2, qui n'avait pas de liste). Chaque critère a sa preuve automatisée et sa vérification à la main, sur les comptes fictifs.
- **Trous comblés par la recette** :
  - l'export nLPD n'avait pas de preuve pour le mandat (lot 1, critère 10) ni pour les heures (lot 2). `tests/integration/nlpd.test.ts` crée désormais un mandat avec prestation et responsable, et une heure saisie : l'export les contient ; l'effacement efface le mandat et détache l'heure ; le rapport compte chaque table ;
  - un test de bout en bout passe sur les onze routes d'export, en CSV et en Excel : un courtier exporte ses tâches, ses échéances, son pipeline et l'avancement, et reçoit 403 partout ailleurs.
- **Reste à vérifier sur le serveur du pilote** : le lancement automatique des processus par le cron (désactivé en développement sans `CRON_SECRET`).
- **Plans** : lot 1 réalisé et recetté ; lot 2 validé, réalisé et recetté, réponses L2-2, L2-3, L2-4 et L2-8 reportées dans son § 10.

## 20.12.2026 — Prérequis du pilote (plan) et FMS lot 3, étape 3.0 : budgets des mandats

- **Plan des prérequis du pilote** (`docs/plans/pilote-restreint.md`) : rédigé, en attente. P-5 (import des clients par fichier), P-6 (tous les modules ouverts) et P-7 (règles désactivées au départ) tranchées ; P-1 (hébergement) en suspens : Vercel et Supabase gratuits pour l'instant, Infomaniak à la mise en service, à trancher avant le premier vrai client. La suite retenue : les lots 3 à 5, avant le pilote.
- **Plan du lot 3** (`docs/plans/fms-lot-3.md`) validé, L3-1 à L3-7 tranchées : honoraires importés de l'export d'Odoo ; saisis par la direction et le back-office ; coût horaire complet, coût interne et marge pour la direction seule ; budgets par année civile ; heures validées seulement ; seuils de 80 % et 100 % avec une tâche au responsable ; honoraires détachés à l'effacement nLPD.
- **Étape 3.0** :
  - module **Finances internes** (`finances`) et permissions `budget.gerer`, `rentabilite.consulter`, `finances.exporter` (direction) ;
  - table `budget_mandat` : une ligne par mandat, année civile et prestation (ou pour tout le mandat), heures, honoraires prévus (le forfait pour un mandat au forfait), tarif horaire facultatif. **Écart au plan** : tarif et forfait vivent dans la ligne de budget, pas dans `mandat_prestation` (ils changent chaque année et restent dans le module) ;
  - la base décide qui tient le budget (`app_peut_gerer_budget`) : le responsable du mandat sans permission du module, ou `budget.gerer` dans le périmètre des mandats ; jamais un mandat terminé ni un module fermé. Lecture : le responsable, et qui a `budget.gerer` ou `rentabilite.consulter` ; les autres membres ne voient pas les montants ;
  - journal : montant, tarif et remarque masqués, parce que l'historique du client se lit au-delà du responsable ;
  - écrans : onglet **Finances** de la fiche mandat (budget de l'année, navigation entre années, reprise d'une autre année), menu **Finances internes** → **Budgets des mandats** avec export CSV et Excel ;
  - nLPD : budgets dans l'export du client, effacés avec ses mandats et comptés dans le rapport ;
  - seed : budgets fictifs de l'année en cours, et de l'année précédente pour un mandat.
- **Corrigé pendant l'étape** : sans utilisateur dans le contexte (scripts), l'auteur d'une ligne recevait un identifiant vide ; la base pose maintenant NULL.

## 20.12.2026 — FMS lot 3, étape 3.1 : honoraires facturés

- **Table `honoraire`** : une ligne par facture ou note de crédit (montant négatif), hors TVA, avec date de facture, période facturée facultative, prestation facultative (du mandat, vérifiée en base), numéro de facture (unique par entité), statut facturé / encaissé / annulé, source saisie / import (l'import arrive à l'étape 3.2, avec sa clé `cle_import`). L'entité est posée par la base depuis le mandat.
- **Droits** : nouvelle permission `honoraire.saisir` (direction et back-office, L3-2). Lecture : le responsable du mandat (sans saisie), qui saisit et qui a `rentabilite.consulter`, sur les mandats qu'il voit. Une ligne ne se supprime pas : on l'annule ; elle reste visible, barrée, et sort des totaux. Module Finances fermé : rien n'est lu ni saisi, sauf par l'effacement nLPD.
- **Écrans** : menu **Finances internes** ouvert au back-office (il arrive sur **Honoraires**, la direction sur **Budgets**, avec un sélecteur entre les deux) ; liste des honoraires de l'année, filtres entité et statut, totaux facturé et encaissé, saisie par numéro de mandat, encaisser / annuler / rétablir ; export CSV et Excel (`finances.exporter`) ; onglet **Finances** du mandat : honoraires de l'année avec saisie, correction et statut. Le back-office voit l'onglet avec les seuls honoraires (pas le budget).
- **Journal** : montant et remarque masqués, comme les budgets.
- **nLPD** (L3-7) : les honoraires partent dans l'export du client ; à l'effacement, ils sont **détachés** (sans mandat, numéro de facture ni remarque ; date, montant, entité et prestation gardés), comptés dans le rapport. La pièce légale reste dans le logiciel de facturation.
- **Seed** : 61 honoraires fictifs pour 2026 (de 40 % à 120 % du budget selon le mandat), dont des encaissés, un annulé et une note de crédit.
- **Corrigé pendant l'étape** :
  - la migration générée par `prisma migrate diff` supprimait l'index unique `budget_mandat_ligne` de l'étape 3.0 (absent du schéma Prisma, car partiel). Ligne retirée, index recréé sur les deux bases. **À vérifier à chaque migration générée** : aucun `DROP INDEX` d'un index posé à la main ;
  - une date facultative laissée vide était refusée (le `preprocess` doit envelopper l'`optional`, pas l'inverse) ;
  - le message « mandat introuvable » ne se reconnaît plus au texte de l'erreur (Prisma cite le code source voisin dans ses messages) mais à sa classe.

## 21.12.2026 — FMS lot 3, étape 3.3 : rentabilité des mandats (3.2 reportée)

- **Étape 3.2 (import Odoo) reportée** à la demande de la direction : elle attend un exemple d'export Odoo. La saisie manuelle des honoraires (3.1) suffit d'ici là.
- **Calcul en base** : `app_rentabilite_mandats(mandats[], du, au)`, par mandat, sur l'année civile :
  - heures **validées** (L3-6) ; les soumises à part, « en attente de validation » ; brouillons et refusées ignorées ;
  - valeur du temps = heures × tarif retenu : ligne de budget de l'année pour la prestation, sinon ligne « tout le mandat », sinon tarif de la prestation. Les heures sans tarif sont comptées et signalées, jamais valorisées à zéro en silence ;
  - coût interne = heures × coût horaire complet du collaborateur **à la date** de la saisie (le coût déjà saisi par la direction sur la fiche collaborateur) ; heures sans coût comptées et signalées ;
  - honoraires facturés de l'année, hors annulés.
- **Qui voit quoi** : la fonction décide elle-même (SECURITY DEFINER, pour lire les coûts et les heures de toute l'équipe) : une ligne pour le responsable du mandat, ou avec `rentabilite.consulter` dans les entités et le périmètre de l'utilisateur ; **coût interne et marge vides sans `rentabilite.consulter`** (L3-3) ; jamais de coût par personne ; module fermé : rien. Un membre non responsable ne reçoit rien, même en appelant la fonction directement (testé).
- **Indicateurs** (règles pures) : consommation du budget en heures et en francs, marge et marge en % des honoraires, taux de réalisation (honoraires ÷ valeur du temps), état : dans le budget, 80 % atteints, dépassé (seuils de L3-5, administrables à l'étape 3.4).
- **Écrans** : carte **Rentabilité** en tête de l'onglet Finances (responsable et direction ; jauges ; alertes heures soumises, sans tarif, sans coût) ; page **Finances internes → Rentabilité** (direction, page d'arrivée du menu) : un mandat par ligne, totaux, filtres année, entité, « à 80 % du budget ou plus » ; export CSV et Excel.
- **Reste pour plus tard** (noté au plan § 5.4) : période libre, regroupements par prestation / responsable / client, détail traçable des saisies valorisées.
- **Seed** : coûts horaires complets fictifs pour les membres des mandats (sauf un, pour montrer l'alerte « sans coût ») et 952 h validées sur les mandats budgétés (50 % à 120 % du budget), plus quelques heures soumises. Les heures sont insérées dans une transaction qui porte le contexte du seed : posé hors transaction, il se perd d'une connexion à l'autre et les règles de saisie s'appliquent.

## 21.12.2026 — FMS lot 3, étape 3.4 : dépassements de budget

- **Seuils administrables** (L3-5) : table `seuil_budget`, deux lignes, avertissement (80 %) et dépassement (100 %), chacune avec « créer une tâche ». Réglés par la direction (nouvelle permission `finances.parametrer`, section « Seuils de dépassement » de la page Rentabilité ; les autres voient les valeurs). La base refuse un avertissement égal ou supérieur au dépassement et journalise chaque réglage. Pastilles, jauges, filtre et export suivent les seuils réglés.
- **Détection quotidienne** : cron `/api/cron/depassements` (chaque matin, 4 h 45 UTC, contexte système). Mandats non terminés budgétés pour l'année en cours ; un seuil est franchi quand les heures validées **ou** la valeur du temps atteignent le seuil du budget (la mesure la plus consommée est retenue).
- **Une seule fois** par mandat, année et seuil : table `alerte_budget` (clé unique), écrite par le cron seul ; la tâche au responsable (avertissement : priorité normale ; dépassement : haute ; échéance à 7 jours) porte son alerte comme origine (`tache.alerte_budget_id`). Le cron se relance sans doublon. Un seuil relevé plus tard ne recrée pas de tâche pour une alerte déjà notée ; une alerte n'est jamais retirée si le budget est augmenté (elle reste un fait daté).
- **Qui voit** : les alertes se lisent comme les budgets (responsable du mandat, direction ; module Finances ouvert).
- **Écrans** : pastille « Budget à surveiller » / « Budget dépassé » dans le portefeuille des mandats ; carte d'accueil **Mes mandats en dépassement** pour le responsable (rien s'il n'y en a pas).
- **nLPD** : les alertes du client sont exportées, comptées et effacées avec ses mandats.
- **Seed** : pas d'alerte écrite par le seed ; le cron les note au premier passage (l'e2e l'appelle).
- `app_rentabilite_mandats` accepte désormais le contexte interne (cron), avec coût interne complet.

## 21.12.2026 — FMS lot 3, étape 3.5 : recette du lot 3

- **Recette rédigée** : `docs/recette/fms-lot-3.md`, douze critères tirés du plan (budgets, tarif de la prestation, honoraires, qui voit quoi, calcul, liste, seuils, détection, pastilles et carte, exports, nLPD, droits). Chacun a sa preuve automatisée et sa vérification à la main, sur les comptes fictifs. L'import Odoo (3.2, reporté) n'est pas recetté.
- **Trous comblés par la recette** :
  - l'export et l'effacement nLPD n'avaient pas de preuve pour les dépassements : `tests/integration/nlpd.test.ts` crée désormais une alerte de budget ; l'export la contient, l'effacement la compte et la retire ;
  - la carte d'accueil « Mes mandats en dépassement » et la vue du responsable (rentabilité sans coût ni marge) n'avaient pas de test d'écran : un test de bout en bout les couvre, avec axe.
- **Reste à vérifier sur le serveur du pilote** : la détection quotidienne par le cron (désactivé en développement sans `CRON_SECRET`).
- **Pas encore faits** (notés au plan et à la recette) : période libre, regroupements, détail traçable des saisies valorisées et son export.
- **Plan** : lot 3 réalisé et recetté, sauf l'étape 3.2.

## 22.12.2026 — FMS lot 4, étape 4.0 : capacité, jours fériés, « Ma capacité »

- **Plan du lot 4 validé** (`docs/plans/fms-lot-4.md`). Réponses L4-1 à L4-8 du 21.12.2026 :
  - jours fériés du canton de Vaud pour les trois entités ;
  - deux taux, avec une cible de 75 % sur le taux productif ;
  - le responsable d'équipe voit la capacité et les opérations de son équipe, pas les finances ;
  - la charge prévue vient des tâches seules ;
  - surcharge à 110 % et sous-occupation à 60 %, en pastilles, sans tâche ;
  - aide à l'affectation : la même équipe d'abord ;
  - périodes mois, trimestre et année, avec comparaison à l'année précédente ;
  - la direction arrive sur l'accueil ; le Cockpit est au menu.
- **Module Cockpit** et ses permissions : `cockpit.consulter`, `cockpit.parametrer`, `capacite.consulter` et `capacite.exporter` pour la direction ; `jour_ferie.gerer` pour la direction et l'administrateur.
- **Jours fériés** :
  - table `jour_ferie` (date, libellé, canton facultatif ; sans canton, le jour vaut pour toutes les entités), un seul par date et canton, journalisée ;
  - chaque entité a un canton de travail (`entite.canton`), Vaud pour les trois ;
  - page **Jours fériés** (dans l'Administration, ou au menu Gestion pour la direction) : liste par année, ajout, modification, suppression ;
  - un bouton « Ajouter les jours fériés vaudois » calcule ceux de l'année (Pâques, Ascension, Pentecôte, Jeûne fédéral…). Le 1er août est le seul jour fédéral ;
  - le seed charge l'année en cours et la suivante.
- **Capacité, calculée en base** par `app_capacite(utilisateurs, du, au)`, par personne et par semaine, en minutes :
  - capacité = heures hebdomadaires du contrat, déjà au taux d'activité (à défaut 42 h × taux), ÷ 5 par jour ouvré ; jours fériés et absences déduits, sans jamais le type d'absence ;
  - heures saisies sur un client ou en interne, validées ou non ; les heures refusées sont exclues ;
  - charge prévue = temps prévu des tâches ouvertes, sur leur semaine d'échéance ; les tâches sans temps prévu sont comptées à part ;
  - qui voit qui : soi-même, le responsable de l'équipe (L0-5), ou `capacite.consulter` dans le périmètre des collaborateurs. Module fermé : rien.
- **Seuils de charge** : table `seuil_charge` (surcharge 110 %, sous-occupation 60 %, cible du taux productif 75 %). La base garde la sous-occupation sous la surcharge ; l'écran de réglage arrive à l'étape 4.1.
- **Accueil, « Mon cockpit »** : carte **Ma capacité** pour qui saisit du temps :
  - la semaine : heures saisies face à la capacité, charge prévue, et une alerte au-delà du seuil de surcharge ;
  - le mois : taux d'occupation et taux productif, avec la cible ;
  - les prochains jours non travaillés (absences, jours fériés).

  Le mois en cours est ouvert : les heures en attente de validation comptent, et la carte le dit.

- **Contrat** : le libellé devient « Heures par semaine (au taux d'activité) » ; laissé vide, la capacité prend 42 h × taux.
- **Seed** : un contrat pour chaque collaborateur qui n'en avait pas (100, 80 ou 60 %), des vacances à venir, un temps prévu sur une tâche ouverte sur deux, une semaine chargée pour le back-office.

## 22.12.2026 — FMS lot 4, étape 4.1 : grille de capacité, seuils, export

- **Page Collaborateurs → Capacité** (`/collaborateurs/capacite`) : une grille personnes × semaines, 12 semaines (par défaut 4 passées et 8 à venir), filtres entité et équipe, navigation par 4 semaines.
  - Semaine passée : taux d'occupation (heures saisies ÷ capacité). Si la semaine finit avant le mois en cours, seules les heures validées comptent.
  - Semaine en cours et à venir : charge prévue des tâches ÷ capacité ; en rouge au-delà du seuil de surcharge.
  - Pastille « Sous-occupé en {mois} » : taux d'occupation du dernier mois clos (heures validées) sous le seuil de sous-occupation (L4-5).
  - Une case sans capacité (absence, jours fériés, sans contrat) affiche « — ».
- **Qui la voit** : la direction (`capacite.consulter`, menu « Le groupe ») ; un responsable d'équipe active pour son équipe (L4-3), par un bouton « Capacité » dans l'annuaire. `app_capacite` filtre les personnes en base. Module Cockpit fermé : accès refusé.
- **Détail d'une case** : capacité, jours fériés et absences déduits (jamais le motif), heures clients et internes (validées ou en attente), charge prévue, et les tâches ouvertes de la semaine **que le lecteur peut ouvrir**. Les règles des tâches ne changent pas : une tâche sans client reste à son responsable et à son auteur ; sa charge est donnée en bloc (« Charge d'autres tâches, non listées »), sans titre.
- **Seuils de charge** : formulaire sur la même page pour `cockpit.parametrer` (surcharge, sous-occupation, cible du taux productif, en %) ; les autres lisent les valeurs. L'ordre des écritures évite que la base refuse un passage valide (sous-occupation toujours sous la surcharge) ; journalisé.
- **Export** `/api/cockpit/capacite/export` (`capacite.exporter`, CSV ou Excel, journalisé) : une ligne par personne et par semaine, en heures décimales, avec la mesure (occupation ou charge prévue), le taux et la surcharge ; aucun motif d'absence.
- **Seed** : 8 semaines passées d'heures internes validées, à des taux différents (une personne sous-occupée), pour que la grille ait un passé.

## 22.12.2026 — FMS lot 4, étape 4.2 : Cockpit

- **Calcul en base** : `app_indicateurs_cockpit(entités, personnes, du, au, aujourd'hui)` renvoie des totaux seulement (code, valeur), jamais une ligne. Elle décide elle-même de la portée :
  - **direction** (`cockpit.consulter`) : ses entités autorisées (toutes, ou celle filtrée), et les personnes d'une équipe si la direction en choisit une. Finances (avec `rentabilite.consulter`, reprises de `app_rentabilite_mandats`), opérations, capacité (reprise de `app_capacite`), portefeuille et actions ;
  - **responsable d'équipe** (L4-3) : les membres de ses équipes actives, et personne d'autre (un appel qui ajoute une personne hors de son équipe ne renvoie rien). Opérations et capacité seulement ;
  - module Cockpit fermé ou appelant sans droit : rien.
- **Périodes** (L4-7) : mois, trimestre ou année civile, avec navigation ; chaque indicateur de période est comparé à la même période de l'année précédente (écart en % ; en points pour un taux). Les chiffres « Aujourd'hui » (tâches ouvertes et en retard, échéances, semaines à valider, portefeuille) sont l'état du jour, sans comparaison. Période close : seules les heures validées comptent ; période en cours : les heures en attente aussi (§ 3.5).
- **Définitions** :
  - tâche en retard : à faire ou en cours, échéance passée (comme « Mes tâches » ; ni bloquée ni en attente du client) ; processus en retard : en cours, avec une telle tâche ;
  - échéances : à venir ou en cours, dans les 30 jours, ou dépassées ;
  - semaines à valider : une par personne et par semaine soumise ;
  - mandat à compléter : la même définition que le portefeuille (un test le vérifie) ; sans budget : en cours, sans budget pour l'année de la période ;
  - mandats en avertissement et en dépassement : les alertes de l'année de la période (lot 3) ;
  - capacité : personnes en surcharge sur une des 4 semaines à venir, et sous-occupées le dernier mois clos (grille de l'étape 4.1).
- **Liens** : chaque chiffre ouvre la liste existante filtrée (tâches en retard, processus en retard, échéances, validation des temps, rentabilité en dépassement, honoraires, budgets, mandats à compléter, grille de capacité). La liste applique ses propres droits : une tâche sans client reste à son responsable et à son auteur, la liste peut donc en montrer moins que le chiffre.
- **À décider** (direction) : semaines soumises depuis plus de 7 jours, mois passés (12 derniers) non verrouillés, mandats en cours sans responsable, mandats à compléter, mandats en dépassement dont la tâche est encore ouverte, collaborateurs actifs sans contrat ou sans coût horaire. Seuls les comptes non nuls s'affichent.
- **Accès** : menu « Cockpit » (Gestion) pour la direction ; la direction arrive toujours sur l'accueil (L4-8). Le responsable d'équipe ouvre « Cockpit de l'équipe » depuis l'annuaire ; s'il tient plusieurs équipes, il les voit ensemble ou en choisit une.
- **Export** `/api/cockpit/export` (`cockpit.consulter`, CSV ou Excel, journalisé) : une ligne par indicateur, avec la période et l'année précédente, puis les actions. Écart au plan : pas de permission d'export dédiée ; le cockpit ne contient que des totaux que la direction voit déjà.
- **Écart au plan** : sans `rentabilite.consulter`, le plan montrait les honoraires sans coût ni marge ; aucun rôle n'a le cockpit sans cette permission, la tuile Finances est donc masquée dans ce cas.

## 22.12.2026 — FMS lot 4, étape 4.3 : aide à l'affectation

- **Classement** (L4-6) : les personnes qui maîtrisent la prestation (niveau 1 « En formation » ou plus ; jamais « Ne maîtrise pas »), collaborateurs actifs. Les membres de l'équipe du responsable du mandat d'abord ; puis le niveau ; puis les heures libres des 4 semaines à venir (une personne sans capacité, absente ou sans contrat, passe après les autres du même niveau) ; puis le nom. Sans prestation connue : les membres de l'équipe, par disponibilité. Six propositions au plus dans un formulaire.
- **Disponibilité** : `app_disponibilite(personnes, du, au)` donne un seul nombre par personne, les heures libres (capacité − charge prévue des tâches), arrondies à l'heure, et si la personne a de la capacité. Jamais le détail ni le motif d'une absence. Ouverte à qui consulte les compétences (`competence.consulter`), module Cockpit ouvert ; sinon le classement reste, sans disponibilité.
- **Calcul** : `app_capacite_calcul` est une copie du calcul de `app_capacite`, sans contrôle de visibilité, fermée à l'application (REVOKE). Faire appeler `app_capacite` par cette fonction la rendait dix fois plus lente sur une base fraîche ; les deux restent donc distinctes, et un test vérifie qu'elles donnent les mêmes heures. Toute modification du calcul se fait dans les deux.
- **Trois endroits, rien d'automatique** (principe 7) :
  - fiche du mandat, onglet Équipe : sous « Ajouter un membre », pour les prestations que nous réalisons, hors membres actuels ;
  - fiche d'une tâche ouverte : sous la modification, pour la prestation de son étape de processus, sinon celles de son mandat, hors responsable actuel ;
  - matrice des compétences : un lien « Disponibles » par prestation ouvre « Qui est disponible pour … ? », avec une équipe à mettre en tête.

  « Proposer » ne fait que présélectionner la personne dans le formulaire ; l'utilisateur valide lui-même.

## 22.12.2026 — FMS lot 4, étape 4.4 : recette du lot 4

- **Recette** : `docs/recette/fms-lot-4.md`, quatorze critères, chacun avec sa preuve automatisée et sa vérification à la main.
- **Export des jours fériés**, prévu au plan (§ 8) et resté à faire : `/api/administration/jours-feries/export` (`jour_ferie.gerer`, CSV ou Excel, journalisé), bouton « Exporter » sur la page, pour l'année affichée.
- **Tests ajoutés** :
  - les trois exports du lot (cockpit, capacité, jours fériés) dans « chaque export refuse un rôle sans la permission » ;
  - nLPD : aucune fonction de calcul du lot ne rend le type ou le motif d'une absence.
- **Temps de réponse** (§ 5.2) : mesurés sur la base de développement, avec une année d'heures ajoutée puis retirée. Le Cockpit sur un an répond en 226 ms ; la capacité et la disponibilité de tout le monde en moins de 80 ms. Aucun index ajouté ; à remesurer avec le volume du pilote.
- **Tables sans politique liée au module** : `jour_ferie` et `seuil_charge` restent lisibles module fermé. Ce sont des référentiels sans donnée personnelle ; les calculs qui s'en servent, eux, sont fermés avec le module.

## 22.12.2026 — FMS lot 5 : plan validé (qualité, demandes clients, CRM)

- **Plan du lot 5 validé** (`docs/plans/fms-lot-5.md`). Réponses L5-1 à L5-8 du 22.12.2026 :
  - le contrôle à quatre yeux bloque seulement les tâches marquées « contrôle requis » ; la clôture du mandat n'est pas bloquée ;
  - contrôle possible par un membre du mandat au rôle contrôleur ou responsable, une personne au niveau « Peut contrôler » sur la prestation, ou la direction ; jamais l'auteur ;
  - un contrôle « à corriger » renvoie la tâche en cours et crée une tâche de correction pour son responsable ;
  - les demandes clients sont un suivi à part, pour tout le groupe, avec une tâche liée seulement si du travail suit ;
  - offres chiffrées par lignes, avec un PDF simple ; pour la fiduciaire, l'offre acceptée crée un mandat en préparation ;
  - le numéro de groupe d'un prospect est attribué seulement à la conversion ; ceux déjà donnés restent réservés ;
  - un prospect sans suite est effacé 24 mois après sa dernière activité ;
  - ordre : qualité (5.0, 5.1), demandes (5.2), CRM (5.3 à 5.5), puis la recette (5.6).

## 22.12.2026 — FMS lot 5, étape 5.0 : contrôle à quatre yeux

- **Module Qualité** et ses permissions `qualite.consulter`, `qualite.parametrer` et `qualite.exporter`, données à la direction.
- **Listes de contrôle** : tables `checklist_modele` et `checklist_point`.
  - Une liste se rattache à une prestation, ou vaut pour toutes ; chaque point est obligatoire ou facultatif.
  - Page **Listes de contrôle** (menu Gestion, `qualite.parametrer`).
  - Les points sont copiés dans chaque contrôle : modifier une liste ne change pas les contrôles déjà faits.
- **« Contrôle requis »** (L5-1) :
  - posé sur une étape de processus, avec sa liste ; la tâche générée en hérite, par la base ;
  - posé sur une tâche à la main par le responsable du mandat, s'il ne fait pas la tâche, ou par la direction ;
  - la base refuse de terminer une telle tâche tant que son dernier contrôle n'est pas « validé » ;
  - module Qualité fermé : plus de contrôle possible, donc plus de blocage.
- **Quatre yeux, en base** (L5-2) : `app_peut_controler`.
  - Peuvent contrôler : un membre du mandat au rôle contrôleur ou responsable, une personne au niveau « Peut contrôler » (rang 4 ou plus) sur la prestation de l'étape ou du mandat, ou la direction (`qualite.consulter`).
  - Ne peuvent jamais contrôler : le responsable de la tâche, ni quelqu'un qui y a saisi des heures. Ajout au plan : sans cette règle, il suffisait de réassigner la tâche pour contrôler son propre travail.
- **Écriture d'un contrôle** : une seule voie, `app_enregistrer_controle`, sans écriture directe.
  - Chaque point de la liste reçoit une réponse : conforme, non conforme ou sans objet.
  - Un point obligatoire non conforme interdit de valider.
  - « À corriger » demande un point non conforme ou un commentaire. Il remet la tâche « en cours » et efface la demande de contrôle.
- **Fiche d'une tâche**, encart Contrôle :
  - l'état ;
  - « Demander le contrôle » pour le responsable ;
  - le formulaire du contrôleur ;
  - l'historique, avec les points ;
  - le réglage du « contrôle requis ».

  Le bouton « Terminer » reste grisé avec sa raison, et le refus de la base s'affiche comme un message.

- **nLPD** : l'export du client contient les contrôles de ses tâches. À l'effacement, un contrôle reste pour les statistiques, sans tâche, mandat ni commentaire.
- **Reporté à l'étape 5.1**, comme prévu au plan : la tâche de correction (L5-3), les anomalies, la page Qualité et les exports. Aussi reportée : l'aide à l'affectation pour proposer un contrôleur.
- **Seed** :
  - deux listes d'exemple (bouclement, décompte TVA) ;
  - une étape « contrôle requis » dans deux modèles ;
  - deux tâches du compte fiduciaire, l'une en attente de contrôle, l'autre renvoyée « à corriger ».

## 22.12.2026 — FMS lot 5, étape 5.1 : anomalies et tâche de correction

- **Causes d'anomalie** : un référentiel (`cause_anomalie`), tenu par la direction (`qualite.parametrer`) sur une page Administration, accessible aussi depuis les listes de contrôle.
  - La migration pose six causes d'exemple : erreur de saisie, pièce manquante, mauvaise imputation, délai non tenu, erreur de calcul, autre.
  - Une cause déjà utilisée ne s'efface pas : elle se désactive.
- **Anomalies** (`anomalie`) : relevées avec le contrôle, par `app_enregistrer_controle`, qui prend maintenant un cinquième paramètre.
  - Chaque point non conforme devient une anomalie et demande une cause. Le champ Cause n'apparaît que si le point est coché « non conforme » ; c'est du CSS (`:has`), sans JavaScript.
  - La gravité par défaut suit le point : majeure s'il est obligatoire, mineure sinon. Le contrôleur peut la changer.
  - Une anomalie libre, hors liste, peut s'ajouter.
  - Une anomalie majeure interdit « Valider ».
  - Les anomalies d'un contrôle validé sont « acceptées ». Un contrôle validé clôt aussi, comme « corrigées », les anomalies encore ouvertes des contrôles précédents de la même tâche.
  - Pas d'écriture directe : la RLS lit à travers le contrôle ; seule l'effacement nLPD peut modifier une anomalie.
- **Tâche de correction** (L5-3), créée par la base pour un contrôle « à corriger » :
  - pour le responsable de la tâche, priorité haute, échéance à trois jours ouvrables ;
  - titre « Corriger : … », avec le commentaire et la liste des anomalies dans sa description ;
  - liée au contrôle (`controle.tache_correction_id`).

  La terminer marque ses anomalies ouvertes « corrigées ». Sa fiche montre un encart Correction, avec la tâche d'origine et les anomalies.

- **Traiter une anomalie à la main** (`app_traiter_anomalie`) : « corrigée » ou « acceptée telle quelle ». Réservé à la direction (`qualite.consulter`) et au contrôleur qui l'a relevée ; jamais à l'auteur du travail.
- **Prestation du contrôle** (`controle.prestation_id`) : celle de l'étape, sinon celle de la liste. Elle sert aux filtres et aux statistiques ; les contrôles déjà faits ont été repris.
- **Page Qualité** (menu Gestion, `qualite.consulter`, direction), sur une période (mois, trimestre, année) avec des filtres prestation et contrôleur :
  - les tâches qui attendent un contrôle, les plus anciennes d'abord, avec le nombre de jours ;
  - les anomalies par cause et par mois, avec le nombre de majeures et d'ouvertes ;
  - les anomalies ouvertes, à traiter ;
  - les contrôles faits.

  La page ne classe aucune personne (principe 3).

  **Écart au plan** : le responsable de mandat n'a pas encore cette page pour ses mandats. Il voit les contrôles et les anomalies sur les fiches des tâches. Sa vue d'équipe viendra avec la tuile Qualité du Cockpit (étape 5.5).

- **Exports** CSV et Excel des contrôles et des anomalies (`qualite.exporter`), journalisés et plafonnés. L'export des anomalies n'a aucune colonne de personne.
- **nLPD** : les anomalies entrent dans l'export du client. À l'effacement, elles restent pour les statistiques par cause, sans description. La tâche de correction s'efface avec les tâches du client.
- **Seed** :
  - les anomalies du contrôle « à corriger » d'exemple et sa tâche de correction ;
  - deux tâches contrôlées et terminées les mois passés, avec des anomalies corrigées et acceptées.

## 22.12.2026 — FMS lot 5, étape 5.2 : demandes clients

- **Module `demandes`** (« Demandes clients »), activable, avec trois permissions :
  - `demande.saisir` : tous les rôles métier ;
  - `demande.consulter_tout` et `demande.parametrer` : la direction.
- **Catégories** (`categorie_demande`), par entité, chacune avec un délai de réponse en jours ouvrables. Cinq exemples par entité : pièce à fournir (5 j), question (3 j), attestation (5 j), changement d'adresse ou de données (2 j), autre (5 j).
  - La migration les crée pour les entités déjà là. Le seed les recrée (upsert) pour une base neuve ou vidée.
  - La direction les tient sur une page Administration, aussi au menu Gestion. Une catégorie utilisée ne s'efface pas : elle se désactive.
  - La saisie ne propose que les catégories des entités de l'utilisateur. L'entité de la demande suit sa catégorie.
- **Demandes** (`demande_client`) : client, entité, mandat facultatif, catégorie, objet, détail, canal, reçue le, responsable, priorité, échéance, statut, répondue le, réponse, tâche liée.
  - L'échéance par défaut vaut « reçue le » plus le délai de la catégorie, en jours ouvrables. Elle est modifiable, jamais avant la réception.
  - La base tient la date de réponse : posée au statut « répondue », effacée sinon.
  - La base refuse aussi un changement de client, une catégorie inactive, un responsable inactif et une tâche liée d'un autre client.
  - Le mandat ouvert du client dans l'entité se rattache seul, comme pour les tâches.
- **Qui voit quoi**, en base (RLS) :
  - le responsable et l'auteur voient toujours leur demande ;
  - dans ses entités, chacun voit les demandes des clients de son périmètre ;
  - `demande.consulter_tout` voit tout.

  Pour écrire, il faut `demande.saisir` et voir la demande. L'administrateur lit les demandes pour l'effacement nLPD, sans aucun écran de demandes.

- **Écrans** :
  - **Demandes** (menu Mon travail) : « Mes demandes » et « Toutes », les ouvertes par échéance, donc les retards en tête ; filtres état, catégorie, retard. La saisie tient en une ligne : n° client (« 123 » suffit), catégorie, objet, canal. Le reste est prérempli, avec un dépli « Détail et dates ».
  - **Fiche de la demande** : suivi (statut, échéance, responsable, réponse donnée) et « Créer la tâche ». La tâche reprend le client, l'entité, le mandat, le responsable et l'échéance ; une demande « nouvelle » passe « en cours » (principe 4).
  - **Onglet Demandes** sur la fiche client (groupe Activité) et sur la fiche mandat, avec la même saisie, client connu.
  - **Accueil** : la carte « Mes demandes en retard » n'apparaît que s'il y en a. Pas de tâche ni d'e-mail.
- **Export** CSV et Excel de la liste affichée (`demande.saisir`), journalisé et plafonné.
- **nLPD** : les demandes entrent dans l'export du client et s'effacent avec lui.
- **Seed** : sept demandes fictives sur les derniers clients (le bout en bout efface le premier) : chaque catégorie, chaque statut, deux en retard (fiduciaire et courtage), une avec sa tâche liée.
- **Pas fait, comme prévu** : la réception des e-mails (D13). La tuile « demandes en retard de l'équipe » du Cockpit viendra à l'étape 5.5.

## 22.12.2026 — FMS lot 5, étape 5.3 : prospects

- **Module `prospects`** (« Prospects et offres »), activable. Une permission, `prospect.gerer`, pour tous les rôles métier, comme le pipeline.
- **Prospects** (`prospect`), séparés des clients : sans numéro de groupe ni consentement (principe 5).
  - Données minimales : type, nom (calculé par la base), contact, e-mail, téléphone, localité, entité intéressée, origine, recommandé par, responsable, prochaine action et sa date, notes.
  - Statut : nouveau, en contact, converti, sans suite (avec un motif).
  - **Origines** (`origine_prospect`) : six au départ (recommandation, réseau, salon, site web, appel entrant, règle de vente croisée). Elles se lisent partout ; leur édition (`crm.parametrer`) vient à l'étape 5.4.
  - La base calcule le nom, met l'e-mail en minuscules et pose le créateur. Elle refuse :
    - un responsable inactif ou une origine inactive ;
    - un « converti » sans client ;
    - la sortie du statut « converti ».
- **Qui voit quoi**, en base (RLS) :
  - avec `prospect.gerer`, chacun voit les prospects de ses entités, ceux dont il est responsable, et ceux qui ont une opportunité dans ses entités ;
  - l'administrateur les lit pour la nLPD seulement.
- **Pipeline** : une opportunité porte un client **ou** un prospect (contrainte en base).
  - La carte d'un prospect porte un badge « Prospect » et renvoie à sa fiche.
  - Elle ne peut pas passer « signée » : la base le refuse, et le menu « Déplacer vers » propose à la place « Signée : ouvrir le client ».
  - Export : colonnes « Client ou prospect » et « Prospect ».
- **Conversion** à la signature : « Ouvrir le client » sur la fiche du prospect ouvre le formulaire d'ouverture prérempli (identité, coordonnées, entités et services des opportunités).
  - Les doublons et le consentement se contrôlent comme pour toute ouverture.
  - Dans la même transaction, le prospect devient « converti » et ses opportunités passent au client. On les signe ensuite sur le client, avec l'ajout du service.
  - Un numéro réservé (voir reprise) est repris.
- **Statut du client déduit des services**, par la base :
  - actif dès qu'un service est actif ;
  - inactif si tous sont terminés ;
  - sinon « Sans service actif » (nouveau libellé de l'ancien statut « prospect », valeur gardée).
  - Un client effacé le reste.
- **Reprise (L5-6)** des fiches « prospect » existantes, par une fonction idempotente :
  - Est reprise une fiche sans service actif ni terminé, et sans rien de ce qui fait un client : mandat, document, tâche, activité, contact, demande, identifiant externe, consentement signé, échéance, pièce, temps, opportunité signée.
  - Elle devient un prospect qui **garde son numéro réservé**, puis la fiche client est retirée. Ses opportunités suivent.
- **nLPD et conservation (L5-7)** :
  - Administration → nLPD retrouve un prospect par son nom ou son e-mail : export JSON avec motif (journalisé) et effacement confirmé (`nlpd.effacer`). L'effacement retire la fiche, ses opportunités et le contenu de leur journal (remplacé par une empreinte).
  - Le prospect converti s'efface avec son client et figure dans l'export du client.
  - **Tâche de conservation** (`/api/cron/conservation`, chaque nuit) : elle efface les prospects non convertis sans activité depuis 24 mois. Toute modification et toute opportunité relancent ce délai.
- **Écrans** :
  - **Prospects** (menu Mon travail, après Pipeline) : « Mes prospects » et « Tous » ; filtres état, entité, origine. Colonnes : origine, responsable, ancienneté, prochaine action. Les retards d'abord.
  - « Nouveau prospect » sur la liste et depuis le pipeline.
  - **Fiche du prospect** : modification, « Nouvelle opportunité », « Sans suite » / « Reprendre le contact », « Ouvrir le client », date d'effacement prévue.
- **Export** CSV et Excel de la liste affichée (`prospect.gerer`), journalisé et plafonné.
- **Seed** : six prospects fictifs d'origines différentes (un en retard, un sans suite, un converti, deux avec une opportunité), puis la reprise. Deux ajustements du seed :
  - il rétablit le client fictif que le test nLPD de bout en bout efface (un effacé le reste désormais en base) ;
  - la numérotation des factures fictives reprend après le dernier numéro.
- **Écarts au plan** :
  - Un identifiant externe (Odoo, Abacus, Brokinsoft) empêche la reprise : la fiche reste client, pour garder la correspondance avec l'outil métier.
  - Les liens d'une fiche reprise sont recopiés dans les notes du prospect (« Lien (dirigeant) avec … (Z-…) »), car un prospect n'a pas de liens.
  - On ne signe pas une opportunité de prospect : on passe par l'ouverture du client.
  - Les origines ne se modifient qu'à l'étape 5.4.

## 22.12.2026 — FMS lot 5, étape 5.4 : offres et référentiels du pipeline

- **Permissions** :
  - `offre.gerer` (module Prospects, « créer ») pour les rôles métier, comme les prospects ;
  - `crm.parametrer` (module Pipeline, « modifier ») pour la direction : étapes, origines, motifs de perte.
- **Offres** (`offre`), nées d'une opportunité ouverte, client ou prospect.
  - La base attribue le numéro (O-AAAA-0001, suite par année), recopie l'entité de l'opportunité et tient le total, qui ne se saisit jamais.
  - En-tête : date, validité (30 jours par défaut), responsable, introduction imprimée.
  - **Lignes** (`offre_ligne`) : prestation de l'entité (ou texte libre), quantité, unité (heure ou forfait), prix unitaire, remarque. Montant calculé par la base. On ne les modifie qu'en brouillon.
  - **Cycle de vie**, contrôlé par la base : brouillon → envoyée → acceptée, refusée ou expirée ; une envoyée ou une expirée revient au brouillon pour être corrigée.
    - Envoyer demande une ligne ; la date d'envoi et la relance (10 jours plus tard par défaut) se posent seules.
    - Refuser demande un motif du référentiel, avec une précision libre.
    - Accepter demande un client : l'offre d'un prospect s'accepte après l'ouverture du client.
  - **L'opportunité suit** :
    - la création fait passer une opportunité détectée ou proposée « offre en cours » ;
    - l'envoi lui donne le montant de l'offre ;
    - l'acceptation la signe et ajoute le service au client, comme une signature dans le pipeline ;
    - le refus la rend perdue avec le même motif, si la case est cochée et qu'aucune autre offre n'est en cours.
  - **Expiration** : la tâche de conservation de la nuit (`/api/cron/conservation`) marque « expirées » les offres envoyées dont la validité est passée.
- **« Préparer le mandat »** (fiduciaire, offre acceptée, `mandat.creer`) :
  - crée un mandat en préparation avec le responsable de l'offre et les prestations de ses lignes ;
  - si le client a déjà un mandat en cours, y ajoute les prestations manquantes ;
  - reprend le budget de l'année depuis les lignes, si le mandat n'en a pas encore et si l'auteur peut gérer le budget : minutes et tarif horaire pour les lignes à l'heure, montant pour toutes ;
  - rien ne s'active seul : le responsable relit, puis active le mandat.
  - Les autres entités gardent l'ajout du service.
- **PDF simple** (L5-5) : en-tête du groupe et de l'entité, destinataire, lignes, total, validité, interlocuteur ; sans logo. Lecture journalisée ; l'envoi au client reste manuel.
- **Qui voit quoi**, en base (RLS) : les offres des entités du collaborateur et celles qu'il suit, si l'opportunité lui est visible. Un brouillon s'efface ; une offre envoyée reste pour l'historique.
- **Référentiels du pipeline** (plan § 5.5) :
  - **étapes** (`etape_pipeline`) : libellé et probabilité par entité (10/30/60/100/0 par défaut ; « signée » vaut toujours 100, « perdue » 0 ; probabilités croissantes) ;
  - **motifs de perte** (`motif_perte`) : prix, concurrent choisi, pas de besoin, sans réponse, autre ;
  - **origines des prospects**, désormais modifiables ;
  - une valeur utilisée ne s'efface pas, elle se désactive ; la base refuse un motif inactif.
- **Pipeline** :
  - libellés des colonnes réglés pour les entités affichées ;
  - montant pondéré par colonne et pour l'ensemble des opportunités ouvertes ;
  - « Perdue » se choisit dans les motifs, avec une précision ;
  - lien « Offres » sur les cartes proposées et en offre.
- **Écrans** :
  - **Offres** (menu Mon travail, après Prospects) : « Mes offres » et « Toutes » ; filtres état (dont « À relancer ») et entité ; les relances d'abord. « Nouvelle offre » choisit une opportunité ouverte.
  - **Fiche de l'offre** : lignes, en-tête, suivi (envoyer, relancer, accepter, refuser, expirer, revenir au brouillon), PDF, « Préparer le mandat ».
  - Fiche du prospect : les offres de chaque opportunité et « Créer l'offre ».
  - **Paramètres commerciaux** (menu Gestion, direction) : étapes par entité, origines, motifs de perte.
- **Exports** CSV et Excel (`offre.gerer`) : une ligne par offre, ou une ligne par ligne d'offre ; journalisés et plafonnés.
- **nLPD** : les offres appartiennent au client ; elles figurent dans l'export du client et du prospect. À l'effacement, elles partent avec les opportunités et leur journal ne garde qu'une empreinte.
- **Seed** : les étapes par défaut de chaque entité et une offre fictive par statut (brouillon d'un prospect, envoyée à relancer, acceptée au mandat à préparer, refusée pour le prix, expirée).
- **Écarts au plan** :
  - L'alerte « À décider » du Cockpit pour les offres à relancer vient à l'étape 5.5 ; d'ici là, elles sont en tête de la liste des offres.
  - Une offre acceptée s'efface avec le client, comme ses mandats : ses durées de conservation sont celles du dossier.
  - Le texte libre du motif de perte reste, comme précision du motif choisi.

## 22.12.2026 — FMS lot 5, étape 5.5 : indicateurs commerciaux et Cockpit

- **Permission** `crm.consulter` (module Pipeline, « consulter », sensible) pour la direction.
- **Indicateurs commerciaux** (menu Mon travail, après Offres) :
  - période (mois, trimestre, année) et entité, comparées à la même période de l'année précédente (L4-7) ;
  - nouveaux prospects, en tout et par origine ;
  - taux de conversion : parmi les prospects de la période, la part devenue cliente depuis ;
  - offres envoyées, acceptées et refusées, en nombre et en montant ; taux d'acceptation (acceptées ÷ répondues) ;
  - opportunités signées et délai moyen de la détection à la signature ;
  - pertes par motif, avec leur montant ;
  - pipeline ouvert du jour par étape et montant pondéré (probabilités de l'entité).
  - La base calcule et vérifie le droit et les entités (`app_indicateurs_commerciaux`) ; sans droit, rien ne sort.
- **Export** CSV et Excel : une ligne par indicateur et par détail, avec l'année précédente ; taux en pour cent, délai en jours ; journalisé.
- **Cockpit** (état du jour, `app_indicateurs_cockpit_lot5`, même portée que le Cockpit du lot 4) :
  - tuile **Qualité** : contrôles en attente, anomalies ouvertes ;
  - tuile **Commercial** : pipeline pondéré, offres en attente de réponse et leur montant ;
  - **Demandes en retard** parmi les opérations ;
  - « À décider » : les offres envoyées à relancer ;
  - le responsable d'équipe voit les contrôles en attente et les demandes en retard de son équipe, sans le commercial ni les anomalies.
- **Accueil** : carte « Contrôles à faire » (ceux que la base me laisse faire, jamais mon propre travail), seulement si elle n'est pas vide. La carte « Mes demandes en retard » existait depuis l'étape 5.2.
- **Offres** : nouvel état de liste « Envoyées, sans réponse », ouvert depuis la tuile Commercial.
- **Correction de l'étape 5.4** : la base exigeait encore un motif de perte en texte ; marquer une opportunité perdue avec le seul motif du référentiel échouait. La contrainte accepte désormais le motif du référentiel ou le texte.
- **Écarts au plan** :
  - le taux de conversion suit la cohorte des prospects de la période (pas les conversions de la période), pour rester entre 0 et 100 % ;
  - le pipeline pondéré est l'état du jour, sans comparaison à l'année précédente (pas d'historique des étapes).

## 22.12.2026 — FMS lot 5, étape 5.6 : recette du lot 5

- **Recette** : `docs/recette/fms-lot-5.md`, quinze critères, chacun avec sa preuve automatisée et sa vérification à la main.
- **Corrigé : un contrôle vaut pour le travail contrôlé** (plan § 5.1). Une tâche validée puis rouverte pouvait être terminée sans nouveau contrôle. Rouvrir la tâche, changer son responsable, son titre ou sa description périme désormais les contrôles déjà faits (`tache.controle_perime_le`, tenu par la base). L'échéance et la priorité ne comptent pas. Une tâche rouverte avant cette correction n'est pas concernée.
- **Corrigé : un contrôle validé clôt la demande**. Une tâche validée mais pas encore terminée restait « en attente de contrôle » sur la page Qualité, le Cockpit et l'accueil.
- **Ajouté : contrôleurs possibles** (plan § 6, reporté à l'étape 5.0 et resté à faire), sur la fiche d'une tâche. La base dit qui (`app_controleurs_possibles`, mêmes règles que `app_peut_controler`) ; la direction, qui peut toujours contrôler, n'est pas listée.
- **Tests ajoutés** : refus des exports du CRM, module Prospects fermé pour les offres, effacement nLPD des offres, perte avec le seul motif de la liste.
- **Temps de réponse** : indicateurs commerciaux et tuiles du Cockpit en moins de 40 ms, « Contrôles à faire » en 238 ms avec 1 000 contrôles en attente. Aucun index ajouté.
- **Reste à décider** : la page Qualité pour le responsable de mandat, limitée à ses mandats (plan § 6), n'est pas faite.

## 22.12.2026 — Listes de tâches : « Voir le contrôle » avant « Terminer »

**Décision :** une tâche dont le contrôle à quatre yeux n'est pas validé ne propose plus « Terminer » dans les listes (Mes tâches, accueil, fiche client) ni dans le tableau (menu et glisser-déposer). Un lien « Voir le contrôle » mène à l'encart Contrôle de la fiche.
**Raison :** la base refusait déjà l'action ; le bouton ne menait qu'à un message d'erreur. L'état est calculé avec `etatControle`, comme sur la fiche, et suit le module Qualité (fermé : « Terminer » revient).
**Écarté :** griser le bouton : il n'explique pas quoi faire, et la fiche ne le fait plus.
