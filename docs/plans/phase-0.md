# Phase 0 — Fondations : plan

Statut : **proposé, en attente de validation**. Aucun code n'est écrit avant votre accord.

Objectif de la phase : un projet vide mais prêt pour la production. Aucune fonctionnalité métier.

## 1. Choix techniques proposés

| Brique              | Choix                                                                                           | Version visée     | Raison                                                                                                                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework           | Next.js App Router, `output: standalone`                                                        | 16.x              | Imposé. Standalone pour une image Docker légère.                                                                                                                                                           |
| Langage             | TypeScript `strict`, `noUncheckedIndexedAccess`                                                 | 5.9               | TS 7 est trop récent pour un socle de production.                                                                                                                                                          |
| UI                  | Tailwind CSS 4 + shadcn/ui, lucide-react                                                        | 4.x               | Imposé.                                                                                                                                                                                                    |
| Base                | PostgreSQL 17 + Prisma ORM                                                                      | Prisma 7.x stable | Prisma 8 est en release candidate ; on reste sur 7.                                                                                                                                                        |
| Auth collaborateurs | **better-auth** avec fournisseur Microsoft Entra ID (OIDC), sessions en base, adaptateur Prisma | 1.7               | Stable, sessions révocables, un seul moteur réutilisable en phase 3 pour l'espace client (plugin 2FA TOTP, lien magique, multi-espaces). Alternative écartée : Auth.js v5, encore en bêta après trois ans. |
| Validation          | zod                                                                                             | 4.x               | Imposé.                                                                                                                                                                                                    |
| Tests               | Vitest (unitaires, intégration Prisma), Playwright (bout en bout)                               | 5.x / 1.65        | Standards.                                                                                                                                                                                                 |
| Qualité             | ESLint 10 (flat config) + typescript-eslint + eslint-plugin-jsx-a11y, Prettier 3                |                   | jsx-a11y pour WCAG.                                                                                                                                                                                        |
| Données fictives    | @faker-js/faker, locale `fr_CH`                                                                 | 10.x              | Noms, adresses et IDE plausibles, jamais réels.                                                                                                                                                            |
| OIDC en dev et test | `oauth2-mock-server` lancé en local                                                             | 9.x               | Permet à Playwright de se connecter sans tenant Entra ni comptes réels.                                                                                                                                    |
| Conteneurs          | Dockerfile multi-étapes (node:22-alpine), docker compose dev et test                            | Node 22 LTS       |                                                                                                                                                                                                            |
| CI                  | GitHub Actions                                                                                  |                   | Imposé.                                                                                                                                                                                                    |

## 2. Structure du dépôt

```
.
├── .github/workflows/ci.yml, deploy-test.yml
├── docker/            Dockerfile, compose.dev.yml, compose.test.yml, compose.prod.yml, init-roles.sql
├── docs/              plans/, decisions.md, questions.md, idees.md, (esquisses à déposer)
├── prisma/            schema.prisma, migrations/, seed.ts, sql/ (RLS, triggers, versionnés dans les migrations)
├── src/
│   ├── app/
│   │   ├── (auth)/connexion, deconnexion, acces-refuse
│   │   ├── (app)/layout.tsx (menu latéral + en-tête), page.tsx (accueil vide)
│   │   ├── api/auth/[...all]/route.ts
│   │   ├── api/integration/health/route.ts
│   │   ├── error.tsx, not-found.tsx, global-error.tsx
│   ├── components/ui (shadcn), components/layout (Sidebar, Header, EntityBadge)
│   ├── lib/
│   │   ├── auth/        configuration better-auth, vérification de la revendication MFA, mapping Entra → Utilisateur
│   │   ├── authz/       LE module de contrôle d'accès (voir §5)
│   │   ├── audit/       journal d'audit (extension Prisma + API explicite)
│   │   ├── db/          client Prisma, contexte RLS par requête
│   │   ├── integration/ vérification du jeton de service
│   │   ├── security/    en-têtes, CSRF, limitation de débit
│   │   └── format/      dates JJ.MM.AAAA, CHF 1'250.00
│   ├── middleware.ts
│   └── env.ts           variables d'environnement validées par zod au démarrage
├── tests/unit, tests/integration, tests/e2e
├── README.md, .env.example, .nvmrc, package.json
```

## 3. Schéma de données (phase 0)

Noms de modèles en français comme dans les instructions, colonnes en camelCase, tables en snake_case via `@@map`.

- **Entite** : `id`, `code` (`courtage` | `fiduciaire` | `informatique`, unique), `nom`, `couleur`.
- **Role** : `id`, `code` (`courtier` | `fiduciaire` | `informaticien` | `back_office` | `direction` | `administrateur`, unique), `libelle`, `description`.
- **Utilisateur** : `id`, `email` (unique), `nom`, `prenom`, `entraObjectId` (unique, identifiant Entra `oid`), `roleId`, `actif`, `derniereConnexion`, `mfaVerifie`, `createdAt`, `updatedAt`.
- **Affectation** : `id`, `utilisateurId`, `entiteId`, `roleEntite` (ex. `conseiller_principal`, texte libre contraint par zod pour l'instant), `createdAt`. Contrainte unique `(utilisateurId, entiteId)`. **Le lien vers le client est ajouté en phase 1** quand la table `Client` existe (voir question Q1).
- **JournalAudit** : `id`, `horodatage`, `utilisateurId` (nullable : actions système et Windmill), `acteurType` (`utilisateur` | `service` | `systeme`), `action` (`connexion`, `deconnexion`, `connexion_refusee`, `acces_refuse`, `lecture`, `creation`, `modification`, `suppression`), `ressource` (nom de table ou route), `ressourceId`, `clientId` (nullable en phase 0), `entiteId` (nullable), `avant` (jsonb), `apres` (jsonb), `ip`, `userAgent`, `requeteId`. Index sur `horodatage`, `utilisateurId`, `(ressource, ressourceId)`.
- Tables techniques de better-auth : `Session`, `Compte` (lien OIDC), `Verification`. Préfixées `auth_` en base.

Deux rôles PostgreSQL, créés par `docker/init-roles.sql` et documentés dans le README :

- `groupez_migrator` : propriétaire des tables, utilisé uniquement par `prisma migrate`.
- `groupez_app` : rôle d'exécution de la web-app, **non propriétaire**, donc soumis à RLS. Aucun droit `UPDATE`/`DELETE` sur `journal_audit` (journal en ajout seul).

## 4. Row Level Security

- Chaque requête applicative s'exécute dans une transaction qui pose d'abord `SET LOCAL app.utilisateur_id`, `app.role`, `app.entites` (liste des codes d'entités de l'utilisateur). Implémenté par une extension Prisma `$extends` dans `src/lib/db` ; il est impossible d'obtenir un client Prisma sans contexte en dehors des scripts de migration et de seed.
- `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` et `FORCE ROW LEVEL SECURITY` sur toute table portant `entiteId` (phase 0 : `affectation`, `journal_audit`), politiques SQL versionnées dans les migrations Prisma.
- Politique type : visible si `entite_id` ∈ `app.entites`, ou si `app.role` ∈ (`direction`, `administrateur`) selon la matrice §5.
- Les tables de référence (`entite`, `role`) sont lisibles par tous les utilisateurs connectés.
- Un test d'intégration vérifie le comportement **directement en SQL** avec le rôle `groupez_app`, indépendamment du code TypeScript.

## 5. Module `authz`

Un seul module, `src/lib/authz`, et aucune vérification de droit ailleurs.

- `Permission` : union typée, ex. `utilisateur.lire`, `utilisateur.gerer`, `audit.lire`, `entite.<code>.acceder`.
- `matrice.ts` : rôle → permissions. Proposition à valider (voir Q2) :
  - `courtier` : entité courtage uniquement.
  - `fiduciaire` : entité fiduciaire uniquement.
  - `informaticien` : entité informatique uniquement.
  - `back_office` : les trois entités en lecture, écriture limitée (à préciser).
  - `direction` : les trois entités en lecture, journal d'audit en lecture.
  - `administrateur` : gestion des utilisateurs, rôles, affectations, journal d'audit ; **pas d'accès aux données clients** par défaut.
- `getSession()` : session courante ou `null`. `requireUser()` : session ou redirection vers la connexion.
- `authorize(user, permission, contexte?)` : renvoie `{ ok: true }` ou `{ ok: false, raison }`. Tout refus est **journalisé** (`acces_refuse`) avant d'être renvoyé.
- `withAuthz(permission, handler)` : enveloppe obligatoire pour les Route Handlers et les Server Actions. Une règle ESLint maison (`no-restricted-imports` sur le client Prisma hors `lib/db`, et contrôle que tout `route.ts` importe `withAuthz` ou `withServiceToken`) empêche d'oublier.
- Les permissions sensibles (santé, salaire, fiscal) sont déjà réservées dans l'union de types, sans implémentation.

## 6. Authentification SSO et 2FA

- Flux OIDC Authorization Code + PKCE vers Entra ID. Revendications demandées : `openid profile email`, et `amr` via claims optionnels de l'application Entra.
- **La 2FA est appliquée par Entra ID** (politique d'accès conditionnel). La web-app **vérifie** la revendication `amr` : si elle ne contient ni `mfa` ni une méthode forte, la connexion est refusée et journalisée `connexion_refusee`. Voir Q3.
- Premier login : si l'`oid` est inconnu, l'utilisateur est créé avec `actif = false` et sans rôle, puis redirigé vers une page « compte en attente d'activation ». Un administrateur active et affecte via le script d'administration (écran d'admin hors périmètre, proposé dans `idees.md`). Voir Q4.
- Sessions en base, durée 8 h glissantes, 12 h absolues ; cookie `Secure`, `HttpOnly`, `SameSite=Lax`.
- Chaque connexion, déconnexion et refus est écrit dans `JournalAudit` avec IP et user agent.
- En dev et en test, `oauth2-mock-server` joue le rôle d'Entra avec trois comptes fictifs (un par entité) ; le choix du fournisseur se fait par `AUTH_OIDC_ISSUER`.

## 7. Journal d'audit automatique

- Extension Prisma sur `create`, `update`, `delete`, `upsert`, `deleteMany`, `updateMany` : écrit `avant`/`apres` (lecture préalable dans la même transaction) pour tous les modèles sauf les tables techniques d'auth et `JournalAudit` elle-même.
- Lecture de fiche : fonction explicite `audit.lecture(ressource, id, clientId?)` appelée par les chargeurs de page de fiche. En phase 0, la seule fiche existante est la fiche utilisateur (lecture de son propre profil) ; la convention est posée et testée.
- Contexte de requête (utilisateur, IP, requête) transporté par `AsyncLocalStorage`, posé dans le middleware.
- Un test unitaire vérifie que modification et lecture produisent chacune une entrée, et qu'un refus d'accès en produit une.

## 8. Mise en page commune

- Menu latéral avec sections par entité, visibles uniquement si l'utilisateur a la permission `entite.<code>.acceder`. Couleurs : courtage bleu, fiduciaire orange, informatique violet ; actions principales vert-bleu, définies comme jetons Tailwind (`--color-courtage`, etc.) avec contraste AA vérifié.
- En-tête : nom de l'utilisateur, rôle, badge d'entité, déconnexion (vrai bouton dans un `<form>`).
- Accueil vide avec un simple message de bienvenue. Pages `not-found`, `error`, `global-error`, `acces-refuse` (403).
- Navigation au clavier, `aria-current` sur l'élément actif, lien d'évitement « Aller au contenu ».
- **Les esquisses de `docs/` ne sont pas dans le dépôt** (Q5). Sans elles, je pose une mise en page sobre et facile à ajuster.

## 9. Docker, environnements, CI/CD

- `Dockerfile` multi-étapes : deps → build → runner (`node:22-alpine`, utilisateur non root, `HEALTHCHECK` sur `/api/health`).
- `compose.dev.yml` : PostgreSQL 17, mock OIDC, MinIO réservé pour la phase documents (non démarré). `compose.test.yml` et `compose.prod.yml` : app + Postgres ou Postgres managé selon Q6.
- Environnements `development`, `test`, `production` : fichiers `.env.example` documentés, validés au démarrage par `src/env.ts` (l'app refuse de démarrer si une variable manque).
- `ci.yml` sur pull request et `main` : install, lint, typecheck, tests unitaires, tests d'intégration contre un service Postgres, build, puis tests Playwright contre le build.
- `deploy-test.yml` sur `main` : construit l'image, la pousse sur GitHub Container Registry, puis déploie sur l'environnement de test. **Le mécanisme de déploiement dépend de l'hébergeur** (Q6). Par défaut : SSH vers un hôte Docker suisse, `docker compose pull && up -d`, puis `prisma migrate deploy`.
- Secrets de CI dans GitHub Environments (`test`, `production`), jamais dans le dépôt.

## 10. Données fictives

- `prisma/seed.ts` avec faker `fr_CH` et graine fixe (reproductible) : 3 entités, 6 rôles, 12 collaborateurs (au moins un par rôle, dont les trois comptes du mock OIDC), affectations.
- Les « clients » demandés ne peuvent être générés que si une table `Client` existe en phase 0 (Q1). Sinon, le générateur de clients est écrit mais branché en phase 1.
- Le seed refuse de tourner si `NODE_ENV=production`.

## 11. API interne `/api/integration/*`

- `withServiceToken(handler)` : exige `Authorization: Bearer <jeton>`, comparaison à temps constant avec le hachage SHA-256 de `INTEGRATION_SERVICE_TOKEN` ; refus journalisé `acces_refuse` avec `acteurType = service`.
- `GET /api/integration/health` : `{ statut: "ok", version, horodatage, base: "ok" }` (ping Prisma). Pas de détails d'infrastructure.
- `GET /api/health` public et minimal pour le `HEALTHCHECK` Docker.
- Limitation de débit sur `/api/integration/*` et `/api/auth/*` (fenêtre glissante en mémoire par instance en phase 0 ; passage à Postgres ou Redis noté dans `idees.md`).
- Rotation du jeton : deux variables acceptées pendant une rotation (`INTEGRATION_SERVICE_TOKEN`, `INTEGRATION_SERVICE_TOKEN_PRECEDENT`).

## 12. Sécurité transversale

- En-têtes : CSP avec nonce par requête, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`.
- CSRF : Server Actions protégées par Next.js (vérification d'origine) ; Route Handlers mutables exigent un en-tête `Origin` conforme ; better-auth gère le state et le PKCE.
- Toutes les entrées validées par zod, y compris les paramètres de route et les variables d'environnement.
- Aucun secret dans le dépôt ; `gitleaks` en pré-commit et en CI.

## 13. Étapes et branches

Chaque étape : une branche, un commit clair, des tests, puis fusion dans `main`.

| #   | Branche                   | Contenu                                                                                                       | Tests                                        |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1   | `phase-0/init-projet`     | Next.js, TS strict, Tailwind, shadcn, ESLint, Prettier, `env.ts`, README initial                              | lint, typecheck, test de fumée               |
| 2   | `phase-0/base-prisma`     | Compose Postgres, deux rôles SQL, schéma, première migration, client Prisma avec contexte                     | intégration : connexion, migration à blanc   |
| 3   | `phase-0/rls`             | Politiques RLS, extension `SET LOCAL`, tests SQL de cloisonnement                                             | intégration : courtage ne lit pas fiduciaire |
| 4   | `phase-0/audit`           | Extension d'audit, `audit.lecture`, contexte de requête                                                       | unitaires + intégration                      |
| 5   | `phase-0/auth-sso`        | better-auth, Entra ID, mock OIDC, vérification MFA, création d'utilisateur en attente, journal des connexions | unitaires (mapping, amr), e2e connexion      |
| 6   | `phase-0/authz`           | Matrice, `authorize`, `withAuthz`, règle ESLint, pages 403                                                    | unitaires sur la matrice, e2e refus          |
| 7   | `phase-0/layout`          | Menu latéral, en-tête, accueil, pages d'erreur, jetons de couleur, a11y                                       | e2e : trois rôles voient leur menu, axe-core |
| 8   | `phase-0/integration-api` | `withServiceToken`, `/api/integration/health`, limitation de débit                                            | unitaires + e2e API                          |
| 9   | `phase-0/seed`            | Générateur faker fr_CH                                                                                        | test de reproductibilité                     |
| 10  | `phase-0/docker-ci`       | Dockerfile, compose test et prod, `ci.yml`, `deploy-test.yml`                                                 | la CI passe sur la PR                        |
| 11  | `phase-0/docs`            | README complet, `decisions.md`, recette documentée                                                            | relecture                                    |

Ordre volontaire : la base et RLS avant l'authentification, pour que la couche d'accès soit testée sans dépendre du SSO.

## 14. Recette (reprise du prompt, avec le test associé)

| Critère                                                                                   | Preuve                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Courtier, fiduciaire, informaticien se connectent en SSO + 2FA et voient chacun leur menu | Playwright `tests/e2e/connexion-menus.spec.ts` avec le mock OIDC émettant `amr: ["mfa"]` ; capture d'écran par rôle                                                                         |
| Un utilisateur courtage ne peut pas lire une donnée fiduciaire même via l'API             | `tests/integration/rls.test.ts` (SQL direct avec `groupez_app`) et `tests/e2e/api-cloisonnement.spec.ts` (appel HTTP avec un cookie courtage → 403 ou liste vide, et entrée `acces_refuse`) |
| Chaque connexion et chaque refus apparaissent dans le journal                             | Assertions sur `journal_audit` dans les deux tests ci-dessus                                                                                                                                |
| Un commit sur `main` se déploie seul sur l'environnement de test                          | `deploy-test.yml` ; vérifié par un déploiement réel une fois l'hébergeur connu (Q6)                                                                                                         |

## 15. Risques et points d'attention

- **Hébergeur inconnu** : le job de déploiement ne peut être prouvé qu'avec un environnement de test réel. Tant qu'il n'existe pas, je livre le workflow avec un déploiement SSH générique et un test à blanc.
- **Tenant Entra ID** : sans application Entra enregistrée, seul le mock OIDC est testable. La configuration Entra (redirect URI, claim `amr`, app roles éventuels) sera documentée pas à pas dans le README.
- **better-auth vs Auth.js** : choix structurant ; à confirmer avant l'étape 5.
- **Prisma et RLS** : la transaction par requête ajoute un aller-retour ; acceptable en phase 0, mesuré au passage.
- **Table `Client` absente** : plusieurs livrables y touchent (Affectation, seed, test de cloisonnement). Voir Q1.
- Aucune donnée réelle, jamais : le seed est le seul chemin d'alimentation en dev et test.

## 16. Hors périmètre, noté dans `docs/idees.md`

Écran d'administration des utilisateurs et affectations ; limitation de débit distribuée ; export du journal d'audit ; stockage S3 (phase documents).
