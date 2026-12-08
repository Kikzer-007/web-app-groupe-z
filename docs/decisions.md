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

**Décision :** `src/lib/securite/limiteur.ts` (fenêtre fixe par clé, en-têtes `RateLimit-*` et `Retry-After`) limite `/api/integration/*` par adresse IP (`INTEGRATION_LIMITE_PAR_MINUTE`, 120 par défaut). Les routes `/api/auth/*` sont limitées par better-auth (30 requêtes / 60 s). Le dépassement est journalisé (`debit_depasse`).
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
