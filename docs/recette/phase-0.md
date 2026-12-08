# Recette — Phase 0 « Fondations »

Chaque critère du prompt de phase est repris avec sa preuve automatisée et la manière de le vérifier à la main. Les comptes fictifs viennent du seed (`prisma/seed.ts`) et du serveur OIDC fictif (`scripts/oidc-mock.ts`) ; aucune donnée réelle.

## Préparation

```bash
docker compose -f docker/compose.dev.yml up -d
npm install && cp .env.example .env.local      # AUTH_OIDC_FOURNISSEUR=mock, INTEGRATION_SERVICE_TOKEN à renseigner
npm run db:migrate && npm run db:seed
npm run oidc:mock                              # terminal 1
npm run dev                                    # terminal 2 → http://localhost:3000
```

Choisir le compte que le serveur fictif « connectera » (avec MFA) :

```bash
curl "http://localhost:9400/_connexion-sous?email=courtier@groupe-z.test&mfa=1"
```

Puis ouvrir http://localhost:3000 et cliquer « Se connecter avec Microsoft ».

## Critères

### 1. Un courtier, un fiduciaire et un informaticien Netzys se connectent avec SSO + 2FA et voient chacun leur menu

| Compte                         | Attendu                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `courtier@groupe-z.test`       | accueil « Bonjour Claire », menu Accueil + Courtage, badge bleu Courtage                   |
| `fiduciaire@groupe-z.test`     | menu Accueil + Fiduciaire, badge orange                                                    |
| `informaticien@groupe-z.test`  | menu Accueil + Informatique, badge violet                                                  |
| `direction@groupe-z.test`      | les trois entités + Journal d'audit                                                        |
| `admin@groupe-z.test`          | Journal d'audit + Administration, aucune entité                                            |
| `nouveau@groupe-z.test`        | page « compte en attente d'activation », fiche créée inactive et sans rôle                 |
| n'importe quel compte, `mfa=0` | page « Connexion impossible » (authentification à deux facteurs requise), refus journalisé |

Preuves : `tests/e2e/connexion.spec.ts` (6 tests), `tests/e2e/menus.spec.ts` (7 tests), `tests/unit/mfa.test.ts`, `tests/unit/navigation.test.ts`.

### 2. Un test prouve qu'un utilisateur courtage ne peut pas lire une donnée fiduciaire, même en appelant l'API directement

À la main, connecté comme courtier :

- ouvrir `/courtage` : la page s'affiche ; ouvrir `/fiduciaire` : redirection vers `/acces-refuse` (403) ;
- dans la console du navigateur : `fetch("/api/entites/fiduciaire/affectations").then(r => r.status)` → `403`, corps `{ "erreur": "acces_refuse", "raison": "entite_non_autorisee" }` ; `/api/entites/courtage/affectations` → `200`.

Preuves :

- `tests/e2e/cloisonnement-api.spec.ts` : appels HTTP avec le cookie d'une courtière (200 courtage, 403 fiduciaire, 404 entité inconnue, 401 sans session ; administrateur refusé partout ; direction acceptée partout) ;
- `tests/integration/rls.test.ts` : SQL direct avec le rôle `groupez_app` et un contexte courtage : les lignes fiduciaires sont invisibles, les écritures hors entité refusées, le contournement par jointure impossible ;
- `tests/unit/authz.test.ts` : matrice et décideur.

### 3. Chaque connexion et chaque refus d'accès apparaissent dans le journal d'audit

Après les manipulations ci-dessus :

```sql
SELECT created_at, acteur_type, acteur_libelle, action, ressource, ip, apres
FROM journal_audit WHERE action IN ('connexion','deconnexion','connexion_refusee','acces_refuse')
ORDER BY created_at DESC LIMIT 20;
```

Attendu : une ligne `connexion` par ouverture de session (avec `ip` et `apres.role`), `connexion_refusee` pour le test sans MFA (`apres.raison = "mfa_absente"`), `acces_refuse` pour `/fiduciaire` et pour l'appel API (`apres.permission = "entite.fiduciaire.acceder"`), `deconnexion` à la sortie. Les refus de l'API d'intégration (jeton absent, invalide, débit dépassé) apparaissent avec `acteur_type = 'service'`.

Preuves : assertions sur `journal_audit` dans `tests/e2e/cloisonnement-api.spec.ts`, `tests/e2e/integration-api.spec.ts`, `tests/integration/audit.test.ts` (triggers création / modification / suppression, lecture de fiche, acteur et requête).

### 4. Un commit sur `main` se déploie seul sur l'environnement de test

`.github/workflows/ci.yml` : chaque poussée exécute gitleaks, lint, types, format, tests unitaires, d'intégration, build, Playwright, audit des dépendances, construction et démarrage de l'image Docker. Sur `main`, si la variable de dépôt `DEPLOIEMENT_TEST_ACTIF` vaut `true`, `deploy-test.yml` applique les migrations et le seed sur Supabase, déploie sur Vercel et vérifie `/api/health` et `/api/integration/health`.

État : la chaîne CI est verte sur `main` (voir l'onglet Actions). Le déploiement attend la création des comptes Supabase et Vercel et les secrets GitHub décrits dans le README (section Déploiement). Il reste à prouver par un premier déploiement réel.

## Hors recette, vérifié aussi

- Accessibilité WCAG 2.1 AA : `tests/e2e/accessibilite.spec.ts` (axe-core, zéro violation sur connexion, accueil, volet d'entité, 403 ; lien d'évitement premier focus).
- API interne Windmill : `tests/e2e/integration-api.spec.ts` (401, rotation de jeton, 429, session de collaborateur refusée).
- Données fictives reproductibles : `tests/unit/donnees-fictives.test.ts`.
- Variables d'environnement : `tests/unit/env.test.ts` (fournisseur fictif interdit en production).

## Tout lancer

```bash
npm run check && npm run test:unit && npm run test:integration && npm run build && npm run test:e2e
```
